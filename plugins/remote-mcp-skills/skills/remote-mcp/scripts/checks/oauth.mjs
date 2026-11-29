import {
  UNTRUSTED_ORIGIN,
  checkBearerChallenge,
  fetchJsonDoc,
  isLoopbackHost,
  isNonEmpty,
  makeFinding,
  probeManual,
  readJsonSafe,
  safeHttpUrl,
  safeSameOriginUrl,
  safeUrl,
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

  const challengeRes = await probeManual(parsed.href, { method: "GET" }, timeoutMs);
  if (challengeRes.error) {
    findings.push(makeFinding("oauth-challenge", "oauth", "FAIL", "high", "Endpoint unreachable for OAuth probe", `${parsed.href}: ${challengeRes.error}`));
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

  const prmUrl = safeUrl(bearer.resourceMetadata, parsed);
  if (!prmUrl) {
    findings.push(makeFinding("oauth-challenge", "oauth", "FAIL", "high", "Invalid resource_metadata URL", `Challenge advertised invalid URL "${bearer.resourceMetadata}".`));
    return { findings, protectedResource: null, authorizationServer: null };
  }

  findings.push(
    prmUrl.origin !== parsed.origin
      ? makeFinding("oauth-challenge", "oauth", "FAIL", "medium", "Protected resource metadata points to another origin", `Expected ${parsed.origin}, got ${prmUrl.origin}.`)
      : makeFinding("oauth-challenge", "oauth", "PASS", "none", "Anonymous 401 Bearer challenge", `Advertised ${prmUrl.pathname}.`),
  );

  const expectedResource = opts.expectedResource || parsed.href;
  const prmFailures = [];
  const prmTargets = [prmUrl.href];
  for (const extra of opts.extraProtectedResourcePaths || []) {
    const extraUrl = safeSameOriginUrl(extra, parsed.origin);
    if (!extraUrl) {
      prmFailures.push(`invalid or cross-origin PRM path "${extra}"`);
    } else {
      prmTargets.push(extraUrl.href);
    }
  }

  const prmDocs = await Promise.all([...new Set(prmTargets)].map((u) => fetchJsonDoc(u, timeoutMs).then((r) => ({ u, ...r }))));
  const primaryPrm = prmDocs[0]?.doc;

  for (const item of prmDocs) {
    const label = new URL(item.u).pathname;
    if (!item.ok || !item.doc) {
      prmFailures.push(`${label} returned HTTP ${item.status} or non-JSON`);
      continue;
    }
    if (item.doc.resource !== expectedResource) {
      prmFailures.push(`${label} resource="${item.doc.resource}" != "${expectedResource}"`);
    }
    if (!Array.isArray(item.doc.authorization_servers) || !item.doc.authorization_servers.some(isNonEmpty)) {
      prmFailures.push(`${label} missing authorization_servers`);
    } else if (opts.expectedIssuer && !item.doc.authorization_servers.includes(opts.expectedIssuer)) {
      prmFailures.push(`${label} missing expected issuer ${opts.expectedIssuer}`);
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

  const fallbackIssuer = prmDocs.find((item) => Array.isArray(item.doc?.authorization_servers) && item.doc.authorization_servers.some(isNonEmpty))?.doc.authorization_servers[0];
  const issuer = opts.expectedIssuer || primaryPrm?.authorization_servers?.[0] || fallbackIssuer;
  if (!isNonEmpty(issuer)) {
    findings.push(makeFinding("oauth-asm", "oauth", "FAIL", "high", "No authorization server issuer", "PRM did not name an authorization server."));
    return { findings, protectedResource: primaryPrm, authorizationServer: null };
  }

  const issuerUrl = safeHttpUrl(issuer);
  if (!issuerUrl) {
    findings.push(makeFinding("oauth-asm", "oauth", "FAIL", "high", "Invalid authorization server issuer URL", `Issuer "${issuer}" is not a valid HTTP(S) URL.`));
    return { findings, protectedResource: primaryPrm, authorizationServer: null };
  }

  const asmUrl = new URL(`/.well-known/oauth-authorization-server${issuerUrl.pathname.replace(/\/$/, "")}`, issuerUrl);
  const oidcUrl = opts.checkOpenIDConfig
    ? new URL(`${issuerUrl.pathname.replace(/\/$/, "")}/.well-known/openid-configuration`, issuerUrl)
    : null;

  const [asmRes, oidcRes] = await Promise.all([
    fetchJsonDoc(asmUrl.href, timeoutMs),
    oidcUrl ? fetchJsonDoc(oidcUrl.href, timeoutMs) : Promise.resolve(null),
  ]);

  if (!asmRes.ok || !asmRes.doc) {
    findings.push(makeFinding("oauth-asm", "oauth", "FAIL", "high", "RFC 8414 metadata unavailable", `${asmUrl.href} returned HTTP ${asmRes.status}${asmRes.error ? ` (${asmRes.error})` : ""}.`));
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
      const label = new URL(target).pathname;
      const pre = await probeManual(target, { method: "OPTIONS", headers: { origin, "access-control-request-method": "GET" } }, timeoutMs);
      if (pre.error) return `${label} error=${pre.error}`;
      const allowed = pre.headers.get("access-control-allow-origin");
      return pre.ok && ["*", origin].includes(allowed) ? "" : `${label} status=${pre.status} acao=${allowed || "none"}`;
    }),
  );
  const failures = results.filter(Boolean);
  findings.push(
    failures.length > 0
      ? makeFinding("oauth-preflight", "oauth", "FAIL", "medium", "CORS metadata preflight failed", failures.join(", "))
      : makeFinding("oauth-preflight", "oauth", "PASS", "none", "CORS metadata preflight", `Accepted OPTIONS for ${origin}.`),
  );
}

async function probeNegativeDcr(regEndpoint, origin, timeoutMs) {
  if (!isNonEmpty(regEndpoint)) return null;
  const regUrl = safeHttpUrl(regEndpoint, origin);
  if (!regUrl) return { error: `invalid URL "${regEndpoint}"` };
  const probe = await probeManual(
    regUrl.href,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ client_name: "Remote MCP Audit Invalid", redirect_uris: [`${UNTRUSTED_ORIGIN}/callback#fragment`] }),
    },
    timeoutMs,
    { cancelBody: false },
  );
  if (probe.error) return { error: probe.error };
  return { status: probe.status, body: await readJsonSafe(probe.response) };
}

async function probeNegativeAuth(authEndpoint, resource, origin, timeoutMs) {
  const authUrl = safeHttpUrl(authEndpoint, origin);
  if (!authUrl) return { error: `invalid URL "${authEndpoint || ""}"` };
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", "remote-mcp-audit-invalid");
  authUrl.searchParams.set("redirect_uri", `${UNTRUSTED_ORIGIN}/callback`);
  authUrl.searchParams.set("resource", resource);
  const probe = await probeManual(authUrl.href, { method: "GET" }, timeoutMs);
  if (probe.error) return { error: probe.error };
  return { status: probe.status, location: probe.headers.get("location") || "" };
}

async function probeNegativeTokens(tokenEndpoint, resource, origin, timeoutMs) {
  const tokenUrl = safeHttpUrl(tokenEndpoint, origin);
  if (!tokenUrl) return [`invalid token_endpoint "${tokenEndpoint || ""}"`];
  const grantSpecs = [
    ["password", {}, ["unsupported_grant_type"]],
    ["authorization_code", { code: "audit-invalid-code" }, ["invalid_grant", "invalid_request"]],
    ["refresh_token", { refresh_token: "audit-invalid-refresh" }, ["invalid_grant"]],
  ];
  return Promise.all(
    grantSpecs.map(async ([grant, extra, expectedErrors]) => {
      const probe = await probeManual(
        tokenUrl.href,
        {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ grant_type: grant, client_id: "remote-mcp-audit-invalid", resource, ...extra }),
        },
        timeoutMs,
        { cancelBody: false },
      );
      if (probe.error) return `${grant}->error:${probe.error}`;
      const body = (await readJsonSafe(probe.response)) || {};
      const allowedErrors = ["invalid_client", ...expectedErrors];
      const ok = [400, 401].includes(probe.status) && !body.access_token && !body.refresh_token && allowedErrors.includes(body.error);
      return ok ? "" : `${grant}->${probe.status}:${body.error || "no-error"}`;
    }),
  );
}

async function runNegativeOAuthChecks(findings, parsed, prm, asm, timeoutMs) {
  const resource = prm?.resource || parsed.href;
  const [dcrRes, authRes, tokenResults] = await Promise.all([
    probeNegativeDcr(asm.registration_endpoint, parsed.origin, timeoutMs),
    probeNegativeAuth(asm.authorization_endpoint, resource, parsed.origin, timeoutMs),
    probeNegativeTokens(asm.token_endpoint, resource, parsed.origin, timeoutMs),
  ]);

  if (dcrRes) {
    const regErr = dcrRes.body?.error || "";
    findings.push(
      !dcrRes.error && dcrRes.status === 400 && regErr === "invalid_redirect_uri"
        ? makeFinding("oauth-negative-dcr", "oauth", "PASS", "none", "DCR rejects unsafe redirect URI", "Returned 400 invalid_redirect_uri.")
        : makeFinding("oauth-negative-dcr", "oauth", "FAIL", "medium", "DCR accepted or mishandled invalid redirect", dcrRes.error || `HTTP ${dcrRes.status} error="${regErr}".`),
    );
  }

  findings.push(
    !authRes.error && authRes.status === 400 && !authRes.location
      ? makeFinding("oauth-negative-authorize", "oauth", "PASS", "none", "Authorization blocks unknown client redirect", "Returned HTTP 400 without Location.")
      : makeFinding("oauth-negative-authorize", "oauth", "FAIL", "high", "Authorization endpoint redirected or failed wrong", authRes.error || `HTTP ${authRes.status} location=${authRes.location || "none"}.`),
  );

  const tokenFailures = tokenResults.filter(Boolean);
  findings.push(
    tokenFailures.length === 0
      ? makeFinding("oauth-negative-token", "oauth", "PASS", "none", "Token endpoint rejects bogus grants", "Rejected password, fake code, and fake refresh without issuing tokens.")
      : makeFinding("oauth-negative-token", "oauth", "FAIL", "high", "Token endpoint negative check failed", tokenFailures.join(", ")),
  );
}
