import {
  UNTRUSTED_ORIGIN,
  checkBearerChallenge,
  fetchJsonDoc,
  fetchManual,
  isLoopbackHost,
  isNonEmpty,
  makeFinding,
  readJsonSafe,
} from "./common.mjs";

/** Audit HTTPS transport, OAuth 2.1 discovery, CIMD vs DCR policy, preflights, and negative boundaries. */
export async function auditOAuth(endpointUrl, opts = {}) {
  const findings = [];
  const parsed = new URL(endpointUrl);
  const loopback = isLoopbackHost(parsed.hostname);
  const isHttps = parsed.protocol === "https:";
  const timeoutMs = opts.timeoutMs;

  if (!isHttps && !loopback) {
    findings.push(makeFinding("oauth-https", "oauth", "FAIL", "high", "Public MCP URL is not HTTPS", `${parsed.origin} must use https://.`));
  } else {
    findings.push(makeFinding("oauth-https", "oauth", "PASS", "none", "HTTPS scheme check", `Target uses ${parsed.protocol}//${parsed.host}.`));
  }

  if (opts.skipOAuth) {
    findings.push(makeFinding("oauth-discovery", "oauth", "SKIP", "none", "OAuth discovery skipped", "Skipped via --skip-oauth."));
    return { findings, protectedResource: null, authorizationServer: null };
  }

  let challengeRes;
  try {
    challengeRes = await fetchManual(parsed.href, { method: "GET" }, timeoutMs);
    await challengeRes.body?.cancel();
  } catch (err) {
    findings.push(makeFinding("oauth-challenge", "oauth", "FAIL", "high", "Endpoint unreachable for OAuth probe", `${parsed.href}: ${err.message}`));
    return { findings, protectedResource: null, authorizationServer: null };
  }

  const { ok: hasChallenge, bearer } = checkBearerChallenge(challengeRes.status, challengeRes.headers);
  if (!hasChallenge) {
    findings.push(
      makeFinding(
        "oauth-challenge",
        "oauth",
        "FAIL",
        "high",
        "Missing 401 Bearer resource_metadata challenge",
        `GET ${parsed.pathname} returned HTTP ${challengeRes.status} without WWW-Authenticate Bearer resource_metadata.`,
      ),
    );
    return { findings, protectedResource: null, authorizationServer: null };
  }

  let prmUrl;
  try {
    prmUrl = new URL(bearer.resourceMetadata, parsed);
  } catch {
    findings.push(makeFinding("oauth-challenge", "oauth", "FAIL", "high", "Invalid resource_metadata URL", `Challenge advertised invalid URL "${bearer.resourceMetadata}".`));
    return { findings, protectedResource: null, authorizationServer: null };
  }

  findings.push(
    prmUrl.origin !== parsed.origin
      ? makeFinding("oauth-challenge", "oauth", "FAIL", "medium", "Protected resource metadata points to another origin", `Expected ${parsed.origin}, got ${prmUrl.origin}.`)
      : makeFinding("oauth-challenge", "oauth", "PASS", "none", "Anonymous 401 Bearer challenge", `Advertised ${prmUrl.pathname}.`),
  );

  const expectedResource = opts.expectedResource || parsed.href;
  const prmTargets = [prmUrl.href, ...(opts.extraProtectedResourcePaths || []).map((p) => new URL(p, parsed.origin).href)];
  const prmDocs = await Promise.all([...new Set(prmTargets)].map((u) => fetchJsonDoc(u, timeoutMs).then((r) => ({ u, ...r }))));
  const primaryPrm = prmDocs[0]?.doc;

  const prmFailures = [];
  for (const item of prmDocs) {
    if (!item.ok || !item.doc) {
      prmFailures.push(`${new URL(item.u).pathname} returned HTTP ${item.status} or non-JSON`);
      continue;
    }
    if (item.doc.resource !== expectedResource) {
      prmFailures.push(`${new URL(item.u).pathname} resource="${item.doc.resource}" != "${expectedResource}"`);
    }
    if (!Array.isArray(item.doc.authorization_servers) || !item.doc.authorization_servers.some(isNonEmpty)) {
      prmFailures.push(`${new URL(item.u).pathname} missing authorization_servers`);
    }
  }

  findings.push(
    prmFailures.length > 0
      ? makeFinding("oauth-prm", "oauth", "FAIL", "high", "RFC 9728 protected resource metadata invalid", prmFailures.join(", "))
      : makeFinding("oauth-prm", "oauth", "PASS", "none", "RFC 9728 protected resource metadata", `Verified ${prmDocs.length} metadata path(s) for ${expectedResource}.`),
  );

  if (primaryPrm && (!Array.isArray(primaryPrm.bearer_methods_supported) || !primaryPrm.bearer_methods_supported.includes("header"))) {
    findings.push(makeFinding("oauth-prm-header", "oauth", "WARN", "low", "PRM omits bearer_methods_supported header", 'Include "bearer_methods_supported": ["header"] in RFC 9728 metadata.'));
  }

  const issuer = opts.expectedIssuer || primaryPrm?.authorization_servers?.[0];
  if (!isNonEmpty(issuer)) {
    findings.push(makeFinding("oauth-asm", "oauth", "FAIL", "high", "No authorization server issuer", "PRM did not name an authorization server."));
    return { findings, protectedResource: primaryPrm, authorizationServer: null };
  }
  if (opts.expectedIssuer && Array.isArray(primaryPrm?.authorization_servers) && !primaryPrm.authorization_servers.includes(opts.expectedIssuer)) {
    findings.push(makeFinding("oauth-issuer-match", "oauth", "FAIL", "high", "PRM issuer mismatch", `Expected ${opts.expectedIssuer} in authorization_servers.`));
  }

  const issuerUrl = new URL(issuer);
  const asmUrl = new URL(`/.well-known/oauth-authorization-server${issuerUrl.pathname.replace(/\/$/, "")}`, issuerUrl);
  const oidcUrl = opts.checkOpenIDConfig
    ? new URL(`${issuerUrl.pathname.replace(/\/$/, "")}/.well-known/openid-configuration`, issuerUrl)
    : null;

  const [asmRes, oidcRes] = await Promise.all([
    fetchJsonDoc(asmUrl.href, timeoutMs),
    oidcUrl ? fetchJsonDoc(oidcUrl.href, timeoutMs) : Promise.resolve(null),
  ]);

  if (!asmRes.ok || !asmRes.doc) {
    findings.push(makeFinding("oauth-asm", "oauth", "FAIL", "high", "RFC 8414 metadata unavailable", `${asmUrl.href} returned HTTP ${asmRes.status}.`));
    return { findings, protectedResource: primaryPrm, authorizationServer: null };
  }
  const asm = asmRes.doc;

  const asmErrors = [];
  if (asm.issuer !== issuer) asmErrors.push(`issuer="${asm.issuer}" != "${issuer}"`);
  if (!isNonEmpty(asm.authorization_endpoint) || !isNonEmpty(asm.token_endpoint)) asmErrors.push("missing authorization_endpoint or token_endpoint");
  if (!Array.isArray(asm.code_challenge_methods_supported) || !asm.code_challenge_methods_supported.includes("S256")) {
    asmErrors.push("code_challenge_methods_supported must include S256");
  }
  findings.push(
    asmErrors.length > 0
      ? makeFinding("oauth-asm", "oauth", "FAIL", "high", "RFC 8414 authorization metadata invalid", asmErrors.join(", "))
      : makeFinding("oauth-asm", "oauth", "PASS", "none", "RFC 8414 authorization metadata", `S256 PKCE verified for ${issuer}.`),
  );

  if (asm.authorization_response_iss_parameter_supported !== true) {
    findings.push(
      makeFinding("oauth-rfc9207", "oauth", "WARN", "low", "RFC 9207 iss parameter not advertised", 'Set "authorization_response_iss_parameter_supported": true and include iss on auth redirects.'),
    );
  }

  evaluateClientRegistration(findings, asm);

  if (oidcRes && oidcUrl) {
    const parityOk =
      oidcRes.ok &&
      oidcRes.doc &&
      oidcRes.doc.issuer === asm.issuer &&
      oidcRes.doc.authorization_endpoint === asm.authorization_endpoint &&
      oidcRes.doc.token_endpoint === asm.token_endpoint;
    findings.push(
      parityOk
        ? makeFinding("oauth-oidc-parity", "oauth", "PASS", "none", "OpenID configuration parity", `${oidcUrl.pathname} matches RFC 8414 metadata.`)
        : makeFinding("oauth-oidc-parity", "oauth", "FAIL", "medium", "OpenID configuration parity mismatch", `${oidcUrl.pathname} failed or diverged from RFC 8414.`),
    );
  }

  await Promise.all([
    opts.checkPreflight ? checkCorsPreflights(findings, [prmUrl.href, asmUrl.href], opts.preflightOrigin || UNTRUSTED_ORIGIN, timeoutMs) : null,
    opts.checkNegativeOAuth ? runNegativeOAuthChecks(findings, parsed, primaryPrm, asm, timeoutMs) : null,
  ]);

  return { findings, protectedResource: primaryPrm, authorizationServer: asm };
}

function evaluateClientRegistration(findings, asm) {
  const hasDcr = isNonEmpty(asm.registration_endpoint);
  const hasCimd = asm.client_id_metadata_document_supported === true;
  if (hasDcr && !hasCimd) {
    findings.push(
      makeFinding(
        "oauth-client-registration",
        "oauth",
        "WARN",
        "medium",
        "Deprecated DCR exposed without CIMD",
        "Dynamic Client Registration is deprecated in MCP 2026-07-28. Advertise client_id_metadata_document_supported: true and retire registration_endpoint.",
      ),
    );
  } else if (hasDcr && hasCimd) {
    findings.push(
      makeFinding("oauth-client-registration", "oauth", "WARN", "low", "CIMD enabled alongside legacy DCR endpoint", "CIMD is active. Plan removal of deprecated registration_endpoint once clients migrate."),
    );
  } else if (hasCimd) {
    findings.push(makeFinding("oauth-client-registration", "oauth", "PASS", "none", "CIMD client registration", "CIMD supported without deprecated DCR."));
  } else {
    findings.push(
      makeFinding("oauth-client-registration", "oauth", "WARN", "low", "Client registration support not advertised", 'Advertise "client_id_metadata_document_supported": true for HTTPS Client ID Metadata Documents.'),
    );
  }
}

async function checkCorsPreflights(findings, targets, origin, timeoutMs) {
  const results = await Promise.all(
    targets.map(async (target) => {
      const pre = await fetchManual(target, { method: "OPTIONS", headers: { origin, "access-control-request-method": "GET" } }, timeoutMs);
      await pre.body?.cancel();
      const allowed = pre.headers.get("access-control-allow-origin");
      return pre.ok && ["*", origin].includes(allowed) ? "" : `${new URL(target).pathname} status=${pre.status} acao=${allowed || "none"}`;
    }),
  );
  const failures = results.filter(Boolean);
  findings.push(
    failures.length > 0
      ? makeFinding("oauth-preflight", "oauth", "FAIL", "medium", "CORS metadata preflight failed", failures.join(", "))
      : makeFinding("oauth-preflight", "oauth", "PASS", "none", "CORS metadata preflight", `Accepted OPTIONS for ${origin}.`),
  );
}

async function runNegativeOAuthChecks(findings, parsed, prm, asm, timeoutMs) {
  const resource = prm?.resource || parsed.href;
  const authUrl = new URL(asm.authorization_endpoint, parsed.origin);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", "remote-mcp-audit-invalid");
  authUrl.searchParams.set("redirect_uri", `${UNTRUSTED_ORIGIN}/callback`);
  authUrl.searchParams.set("resource", resource);

  const dcrPromise = isNonEmpty(asm.registration_endpoint)
    ? fetchManual(
        new URL(asm.registration_endpoint, parsed.origin).href,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ client_name: "Remote MCP Audit Invalid", redirect_uris: [`${UNTRUSTED_ORIGIN}/callback#fragment`] }),
        },
        timeoutMs,
      ).then(async (res) => ({ status: res.status, body: await readJsonSafe(res) }))
    : Promise.resolve(null);

  const authPromise = fetchManual(authUrl.href, { method: "GET" }, timeoutMs).then(async (res) => {
    await res.body?.cancel();
    return { status: res.status, location: res.headers.get("location") || "" };
  });

  const grantSpecs = [
    ["password", {}, "unsupported_grant_type"],
    ["authorization_code", { code: "audit-invalid-code" }, "invalid_grant"],
    ["refresh_token", { refresh_token: "audit-invalid-refresh" }, "invalid_grant"],
  ];
  const tokenPromise = Promise.all(
    grantSpecs.map(async ([grant, extra, expectedErr]) => {
      const res = await fetchManual(
        new URL(asm.token_endpoint, parsed.origin).href,
        {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ grant_type: grant, client_id: "remote-mcp-audit-invalid", resource, ...extra }),
        },
        timeoutMs,
      );
      const body = (await readJsonSafe(res)) || {};
      const ok = [400, 401].includes(res.status) && !body.access_token && !body.refresh_token && ["invalid_client", expectedErr].includes(body.error);
      return ok ? "" : `${grant}->${res.status}:${body.error || "no-error"}`;
    }),
  );

  const [dcrRes, authRes, tokenResults] = await Promise.all([dcrPromise, authPromise, tokenPromise]);

  if (dcrRes) {
    const regErr = dcrRes.body?.error || "";
    findings.push(
      dcrRes.status === 400 && regErr === "invalid_redirect_uri"
        ? makeFinding("oauth-negative-dcr", "oauth", "PASS", "none", "DCR rejects unsafe redirect URI", "Returned 400 invalid_redirect_uri.")
        : makeFinding("oauth-negative-dcr", "oauth", "FAIL", "medium", "DCR accepted or mishandled invalid redirect", `HTTP ${dcrRes.status} error="${regErr}".`),
    );
  }

  findings.push(
    authRes.status === 400 && !authRes.location
      ? makeFinding("oauth-negative-authorize", "oauth", "PASS", "none", "Authorization blocks unknown client redirect", "Returned HTTP 400 without Location.")
      : makeFinding("oauth-negative-authorize", "oauth", "FAIL", "high", "Authorization endpoint redirected or failed wrong", `HTTP ${authRes.status} location=${authRes.location || "none"}.`),
  );

  const tokenFailures = tokenResults.filter(Boolean);
  findings.push(
    tokenFailures.length === 0
      ? makeFinding("oauth-negative-token", "oauth", "PASS", "none", "Token endpoint rejects bogus grants", "Rejected password, fake code, and fake refresh without issuing tokens.")
      : makeFinding("oauth-negative-token", "oauth", "FAIL", "high", "Token endpoint negative check failed", tokenFailures.join(", ")),
  );
}
