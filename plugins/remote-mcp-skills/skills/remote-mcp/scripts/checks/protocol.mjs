import {
  DEFAULT_LIMITS,
  DEFAULT_VERSION,
  LEGACY_VERSION,
  UNTRUSTED_ORIGIN,
  checkBearerChallenge,
  fetchManual,
  isNonEmpty,
  isObject,
  makeFinding,
  mcpRpc,
} from "./common.mjs";

const DEPRECATED_CAPS = ["roots", "sampling", "logging"];

async function verifyIcon(icon, endpointUrl, timeoutMs) {
  let iconUrl;
  try {
    iconUrl = new URL(icon.src, endpointUrl);
  } catch {
    return `invalid icon src "${icon.src}"`;
  }
  if (iconUrl.protocol === "data:") {
    return /^data:image\/[^;,]+(?:;[^,]+)?,.+/i.test(icon.src) ? "" : `invalid data URI icon "${icon.src.slice(0, 40)}"`;
  }
  const res = await fetchManual(iconUrl.href, { method: "GET" }, timeoutMs);
  const contentType = (res.headers.get("content-type") || "").toLowerCase().split(";", 1)[0].trim();
  if (res.status !== 200) {
    await res.body?.cancel();
    return `${iconUrl.pathname} returned HTTP ${res.status}`;
  }
  if (!contentType.startsWith("image/")) {
    await res.body?.cancel();
    return `${iconUrl.pathname} returned ${contentType || "unknown"} instead of image/*`;
  }
  if (isNonEmpty(icon.mimeType) && contentType !== icon.mimeType.toLowerCase()) {
    await res.body?.cancel();
    return `${iconUrl.pathname} content-type ${contentType} != ${icon.mimeType}`;
  }
  const bytes = await res.arrayBuffer();
  return bytes.byteLength === 0 ? `${iconUrl.pathname} is empty` : "";
}

/** Verify retired endpoint paths return 404 or 410 without emitting WWW-Authenticate challenges. */
export async function auditRemovedPaths(endpointUrl, removedPaths = [], timeoutMs) {
  if (!removedPaths.length) return [];
  const origin = new URL(endpointUrl).origin;
  return Promise.all(
    removedPaths.map(async (removed) => {
      const target = new URL(removed, origin);
      const outcomes = await Promise.all(
        ["GET", "POST"].map(async (method) => {
          const res = await fetchManual(target.href, { method }, timeoutMs);
          await res.body?.cancel();
          return ![404, 410].includes(res.status) || res.headers.has("www-authenticate") ? `${method}->${res.status}` : "";
        }),
      );
      const bad = outcomes.filter(Boolean);
      return bad.length > 0
        ? makeFinding("oauth-removed-paths", "protocol", "FAIL", "medium", `Retired path still active: ${target.pathname}`, bad.join(", "))
        : makeFinding("oauth-removed-paths", "protocol", "PASS", "none", `Retired path removed: ${target.pathname}`, "Returned 404/410 without challenge.");
    }),
  );
}

/** Audit stateless 2026-07-28 HTTP transport, Origin guard, server/discover, branding, icons, caching, and legacy parity. */
export async function auditProtocol(endpointUrl, opts = {}) {
  const findings = [];
  const parsed = new URL(endpointUrl);
  const token = opts.token || "";
  const protocolMode = opts.protocol || DEFAULT_VERSION;
  const skipOAuth = Boolean(opts.skipOAuth);
  const timeoutMs = opts.timeoutMs;
  const authVersion = protocolMode === LEGACY_VERSION ? LEGACY_VERSION : DEFAULT_VERSION;

  const unauthPromise = skipOAuth
    ? Promise.resolve(null)
    : Promise.all(
        ["POST", "GET", "DELETE"].map(async (method) => {
          const res =
            method === "POST"
              ? await mcpRpc(parsed.href, { method: "tools/list", protocolVersion: authVersion, timeoutMs })
              : await fetchManual(parsed.href, { method, headers: { "mcp-protocol-version": authVersion } }, timeoutMs);
          if (method !== "POST") await res.body?.cancel();
          return checkBearerChallenge(res.status, res.headers).ok ? "" : `${method}->${res.status}`;
        }),
      );

  if (!skipOAuth && !token) {
    const verbErrors = (await unauthPromise).filter(Boolean);
    findings.push(
      verbErrors.length === 0
        ? makeFinding("transport-unauth", "protocol", "PASS", "none", "Unauthenticated verb challenges", "POST, GET, and DELETE return 401 Bearer challenges.")
        : makeFinding("transport-unauth", "protocol", "FAIL", "high", "Unauthenticated MCP requests lack 401 Bearer challenge", verbErrors.join(", ")),
    );
    findings.push(
      makeFinding("protocol-auth-required", "protocol", "SKIP", "none", "Authenticated protocol checks skipped", "Pass --token-env <VAR> to verify authenticated transport, tools, and extensions."),
    );
    return { findings, discovery: null };
  }

  const originPromise = mcpRpc(parsed.href, {
    token,
    method: protocolMode === LEGACY_VERSION ? "initialize" : "server/discover",
    protocolVersion: authVersion,
    headers: { origin: UNTRUSTED_ORIGIN },
    timeoutMs,
  });

  const verbsPromise = Promise.all(
    ["GET", "DELETE"].map(async (method) => {
      const res = await fetchManual(
        parsed.href,
        {
          method,
          headers: {
            accept: "text/event-stream",
            "mcp-protocol-version": authVersion,
            ...(token ? { authorization: `Bearer ${token}` } : {}),
          },
        },
        timeoutMs,
      );
      await res.body?.cancel();
      return res.status !== 405 || (res.headers.get("allow") || "").toUpperCase() !== "POST"
        ? `${method}->${res.status}(allow=${res.headers.get("allow") || "none"})`
        : "";
    }),
  );

  const discoverPromise =
    protocolMode !== LEGACY_VERSION
      ? mcpRpc(parsed.href, { token, method: "server/discover", protocolVersion: DEFAULT_VERSION, timeoutMs })
      : Promise.resolve(null);

  const initPromise =
    protocolMode === "both" || protocolMode === LEGACY_VERSION
      ? mcpRpc(parsed.href, {
          token,
          method: "initialize",
          protocolVersion: LEGACY_VERSION,
          params: { protocolVersion: LEGACY_VERSION, capabilities: {}, clientInfo: { name: "remote-mcp-audit", version: "1.1.0" } },
          timeoutMs,
        })
      : Promise.resolve(null);

  const [unauthRes, originRes, verbRes, discRes, initRes] = await Promise.all([
    unauthPromise,
    originPromise,
    verbsPromise,
    discoverPromise,
    initPromise,
  ]);

  if (unauthRes) {
    const verbErrors = unauthRes.filter(Boolean);
    findings.push(
      verbErrors.length === 0
        ? makeFinding("transport-unauth", "protocol", "PASS", "none", "Unauthenticated verb challenges", "POST, GET, and DELETE return 401 Bearer challenges.")
        : makeFinding("transport-unauth", "protocol", "FAIL", "high", "Unauthenticated MCP requests lack 401 Bearer challenge", verbErrors.join(", ")),
    );
  }

  findings.push(
    originRes.status === 403
      ? makeFinding("transport-origin", "protocol", "PASS", "none", "Origin allowlist enforced", `Rejected foreign Origin ${UNTRUSTED_ORIGIN} with HTTP 403.`)
      : makeFinding("transport-origin", "protocol", "FAIL", "high", "Foreign Origin not rejected with 403", `Returned HTTP ${originRes.status} for ${UNTRUSTED_ORIGIN}.`),
  );

  const verbFailures = verbRes.filter(Boolean);
  findings.push(
    verbFailures.length === 0
      ? makeFinding("transport-stateless-verbs", "protocol", "PASS", "none", "Stateless GET/DELETE disabled", "Authenticated GET and DELETE return 405 Allow: POST.")
      : makeFinding("transport-stateless-verbs", "protocol", "FAIL", "high", "Authenticated GET/DELETE must return 405 Allow: POST", verbFailures.join(", ")),
  );

  let discovery = null;
  if (discRes) {
    findings.push(
      discRes.headers.has("mcp-session-id")
        ? makeFinding("stateless-no-session-id", "protocol", "FAIL", "high", "Server emitted deprecated Mcp-Session-Id", "2026-07-28 stateless servers must not return Mcp-Session-Id.")
        : makeFinding("stateless-no-session-id", "protocol", "PASS", "none", "No session ID header", "Responses omit Mcp-Session-Id."),
    );

    const validEnvelope = isObject(discRes.body) && discRes.body.jsonrpc === "2.0" && discRes.body.id === 1 && !discRes.error && isObject(discRes.result);
    if (discRes.status !== 200 || discRes.sse || !validEnvelope) {
      findings.push(
        makeFinding("discover-2026", "protocol", "FAIL", "high", "server/discover failed", `HTTP ${discRes.status}, sse=${discRes.sse}, error=${discRes.error?.message || "invalid envelope"}.`),
      );
      return { findings, discovery: null };
    }

    discovery = discRes.result;
    const supports2026 = Array.isArray(discovery.supportedVersions) && discovery.supportedVersions.includes(DEFAULT_VERSION);
    findings.push(
      supports2026
        ? makeFinding("discover-2026", "protocol", "PASS", "none", "MCP 2026-07-28 discovery", "server/discover advertises 2026-07-28.")
        : makeFinding("discover-2026", "protocol", "FAIL", "high", "Missing 2026-07-28 in supportedVersions", `supportedVersions=${JSON.stringify(discovery.supportedVersions || [])}.`),
    );
    await checkBrandingAndInstructions(findings, parsed, discovery._meta?.["io.modelcontextprotocol/serverInfo"] || {}, discovery, opts, timeoutMs);
  }

  if (initRes) {
    const ok =
      initRes.status === 200 &&
      !initRes.headers.has("mcp-session-id") &&
      !initRes.error &&
      initRes.result?.protocolVersion === LEGACY_VERSION &&
      isNonEmpty(initRes.result?.serverInfo?.name);
    findings.push(
      ok
        ? makeFinding("legacy-2025-compat", "protocol", "PASS", "none", "Stateless 2025-11-25 compatibility", "Legacy initialize succeeds without session ID.")
        : makeFinding("legacy-2025-compat", "protocol", "FAIL", "medium", "Stateless 2025-11-25 compatibility failed", `HTTP ${initRes.status}, session=${initRes.headers.has("mcp-session-id")}.`),
    );
    if (!discovery && isObject(initRes.result)) {
      discovery = initRes.result;
      await checkBrandingAndInstructions(findings, parsed, initRes.result.serverInfo || {}, initRes.result, opts, timeoutMs);
    }
  }

  return { findings, discovery };
}

async function checkBrandingAndInstructions(findings, endpointUrl, serverInfo, discovery, opts, timeoutMs) {
  const maxParagraph = opts.maxInstructionsParagraph ?? DEFAULT_LIMITS.maxInstructionsParagraph;
  findings.push(
    isNonEmpty(serverInfo?.name) && isNonEmpty(serverInfo?.version)
      ? makeFinding("server-info", "branding", "PASS", "none", "serverInfo name and version", `${serverInfo.name} v${serverInfo.version}.`)
      : makeFinding("server-info", "branding", "FAIL", "medium", "Missing serverInfo name or version", "Populate serverInfo.name and serverInfo.version."),
  );

  if (opts.requireWebsite || isNonEmpty(serverInfo?.websiteUrl)) {
    findings.push(
      isNonEmpty(serverInfo?.websiteUrl)
        ? makeFinding("server-website", "branding", "PASS", "none", "serverInfo websiteUrl", serverInfo.websiteUrl)
        : makeFinding("server-website", "branding", "FAIL", "medium", "Missing serverInfo.websiteUrl", "Set a public HTTPS websiteUrl."),
    );
  }
  if (opts.requireDescription || isNonEmpty(serverInfo?.description)) {
    findings.push(
      isNonEmpty(serverInfo?.description)
        ? makeFinding("server-description", "branding", "PASS", "none", "serverInfo description", "Present.")
        : makeFinding("server-description", "branding", "FAIL", "medium", "Missing serverInfo.description", "Provide a clear one-sentence connector description."),
    );
  }

  const icons = Array.isArray(serverInfo?.icons) ? serverInfo.icons.filter((i) => isNonEmpty(i?.src)) : [];
  if (icons.length === 0) {
    findings.push(
      makeFinding(
        "server-icons",
        "branding",
        opts.requireIcons ? "FAIL" : "WARN",
        opts.requireIcons ? "medium" : "low",
        "No serverInfo.icons declared",
        "Serve PNG icons (180, 192, 512) and SVG from unauthenticated image URLs.",
      ),
    );
  } else if (opts.verifyIconUrls !== false) {
    const eligible = icons.filter((icon) => {
      const targetUrl = new URL(icon.src, endpointUrl);
      return opts.verifyIconUrls === "all" || targetUrl.protocol === "data:" || targetUrl.origin === endpointUrl.origin;
    });
    const iconErrors = (await Promise.all(eligible.map((icon) => verifyIcon(icon, endpointUrl, timeoutMs)))).filter(Boolean);
    findings.push(
      iconErrors.length === 0
        ? makeFinding("server-icons", "branding", "PASS", "none", "Verified serverInfo.icons", `${icons.length} icon(s) returned valid image bytes.`)
        : makeFinding("server-icons", "branding", "FAIL", "medium", "Invalid or non-image icon response", iconErrors.join(", ")),
    );
  }

  const firstParagraph = String(discovery.instructions ?? "")
    .trim()
    .split(/\r?\n[ \t]*\r?\n/, 1)[0];
  findings.push(
    firstParagraph.length <= maxParagraph
      ? makeFinding("instructions-budget", "branding", "PASS", "none", "Instructions lead paragraph budget", `${firstParagraph.length}/${maxParagraph} chars.`)
      : makeFinding("instructions-budget", "branding", "FAIL", "medium", "Instructions first paragraph too long", `${firstParagraph.length} chars exceeds ${maxParagraph} limit.`),
  );

  if ("ttlMs" in discovery || "cacheScope" in discovery) {
    const validTtl = Number.isInteger(discovery.ttlMs) && discovery.ttlMs >= 0;
    const validScope = ["public", "private"].includes(discovery.cacheScope);
    findings.push(
      validTtl && validScope
        ? makeFinding("caching-metadata", "protocol", "PASS", "none", "SEP-2549 caching metadata valid", `ttlMs=${discovery.ttlMs} cacheScope=${discovery.cacheScope}.`)
        : makeFinding("caching-metadata", "protocol", "FAIL", "medium", "Invalid caching metadata", `ttlMs=${discovery.ttlMs} cacheScope=${discovery.cacheScope}.`),
    );
  }

  const caps = isObject(discovery.capabilities) ? discovery.capabilities : {};
  const deprecatedCaps = DEPRECATED_CAPS.filter((cap) => cap in caps);
  if (deprecatedCaps.length > 0) {
    findings.push(
      makeFinding(
        "deprecated-capabilities",
        "protocol",
        "WARN",
        "low",
        "Deprecated 2026-07-28 capabilities advertised",
        `Deprecated capability key(s): ${deprecatedCaps.join(", ")}. Migrate per SEP-2577.`,
      ),
    );
  }
}
