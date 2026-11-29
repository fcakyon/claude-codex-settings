export const SEVERITY_RANK = { high: 3, medium: 2, low: 1, none: 0 };
export const DEFAULT_VERSION = "2026-07-28";
export const LEGACY_VERSION = "2025-11-25";
export const DEFAULT_TIMEOUT_MS = 15_000;
export const UNTRUSTED_ORIGIN = "https://untrusted.example.invalid";

export const DEFAULT_LIMITS = {
  maxTools: 30,
  maxToolListChars: 32_000,
  maxResultChars: 100_000,
  maxWidgetBytes: 512_000,
  maxInstructionsParagraph: 512,
};

export const EXTERNAL_BUNDLE_RE =
  /<script\b[^>]*\bsrc\s*=|<link\b[^>]*\brel\s*=\s*(?:["']?stylesheet\b|["'][^"']*\bstylesheet\b)/i;
export const DEV_SERVER_URL_RE = /(?:\/@vite\b|https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?)/i;

export function isObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function isNonEmpty(value) {
  return typeof value === "string" && value.trim().length > 0;
}

export function isLoopbackHost(hostname) {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1" || hostname === "[::1]";
}

/** Build a normalized audit finding object. */
export function makeFinding(id, category, status, severity, title, detail) {
  return { id, category, status, severity, title, detail };
}

/** Perform an HTTP fetch without following redirects and with an explicit timeout. */
export function fetchManual(url, options = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
  return fetch(url, {
    ...options,
    redirect: "manual",
    signal: AbortSignal.timeout(timeoutMs),
  });
}

/** Read a JSON body safely without throwing on malformed payloads. */
export async function readJsonSafe(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

/** Fetch a JSON object document without following redirects. */
export async function fetchJsonDoc(url, timeoutMs = DEFAULT_TIMEOUT_MS) {
  try {
    const res = await fetchManual(url, { headers: { accept: "application/json" } }, timeoutMs);
    if (!res.ok) {
      await res.body?.cancel();
      return { status: res.status, ok: false, doc: null, error: "" };
    }
    const parsed = await readJsonSafe(res);
    return { status: res.status, ok: true, doc: isObject(parsed) ? parsed : null, error: "" };
  } catch (err) {
    return { status: 0, ok: false, doc: null, error: err.message };
  }
}

/** Extract the Bearer challenge parameters from WWW-Authenticate headers. */
export function parseBearerChallenge(headers) {
  const raw = headers.get("www-authenticate") || "";
  const match = raw.match(/(?:^|,\s*)Bearer\b(.*?)(?=,\s*\w+\s+(?!\s*=)|$)/i);
  if (!match) return { hasBearer: false, raw: "", resourceMetadata: "" };
  const params = match[1] || "";
  const resourceMetadata = params.match(/\bresource_metadata\s*=\s*"([^"]+)"/i)?.[1] || "";
  return { hasBearer: true, raw: params.trim(), resourceMetadata };
}

/** Check whether a response is HTTP 401 with a Bearer resource_metadata challenge. */
export function checkBearerChallenge(status, headers) {
  const bearer = parseBearerChallenge(headers);
  return { ok: status === 401 && bearer.hasBearer && Boolean(bearer.resourceMetadata), bearer };
}

/** Strip inline script and style element bodies before scanning for external tag refs. */
export function hasExternalBundleRefs(html) {
  const stripped = String(html || "").replace(
    /<script\b(?![^>]*\bsrc\s*=)[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>/gi,
    "",
  );
  return EXTERNAL_BUNDLE_RE.test(stripped);
}

/** Inspect singlefile MCP App widget HTML once for inline assets, dev URLs, byte budget, and theme pairing. */
export function inspectWidgetHtml(
  findings,
  { html, key, category = "ui", prefix = "widget", maxWidgetBytes = DEFAULT_LIMITS.maxWidgetBytes, cspOk = true } = {},
) {
  const bytes = Buffer.byteLength(html, "utf8");
  const hasExternal = hasExternalBundleRefs(html);
  const hasDevUrl = DEV_SERVER_URL_RE.test(html);
  const cleanId = prefix === "mcp-apps" ? `mcp-apps-view-${key}` : `widget-bundle-${key}`;
  const inlineId = `${prefix}-inline-${key}`;
  const devId = prefix === "mcp-apps" ? `mcp-apps-dev-url-${key}` : `widget-dev-${key}`;
  const sizeId = `${prefix}-size-${key}`;
  const themeId = `${prefix}-theme-${key}`;

  if (hasExternal) {
    findings.push(makeFinding(inlineId, category, "FAIL", "high", `Uninlined script or stylesheet tag in ${key}`, "Inline JS and CSS with vite-plugin-singlefile."));
  }
  if (hasDevUrl) {
    findings.push(makeFinding(devId, category, "FAIL", "high", `Dev-server reference leaked in ${key}`, "Remove /@vite or localhost URLs from built widget HTML."));
  }
  if (bytes > maxWidgetBytes) {
    findings.push(makeFinding(sizeId, category, "WARN", "medium", `Widget ${key} exceeds ${maxWidgetBytes} bytes`, `${bytes} bytes.`));
  }
  if (/light-dark\s*\(/i.test(html) && !/color-scheme\s*:\s*[^;{}]*\blight\b[^;{}]*\bdark\b/i.test(html)) {
    findings.push(
      makeFinding(themeId, category, "WARN", "medium", `Widget ${key} uses light-dark() without color-scheme: light dark`, "Set color-scheme: light dark on :root so dark themes render accurately."),
    );
  }
  if (!hasExternal && !hasDevUrl && cspOk) {
    findings.push(makeFinding(cleanId, category, "PASS", "none", `Verified widget ${key}`, `${bytes} bytes, self-contained HTML.`));
  }
  return { bytes, clean: !hasExternal && !hasDevUrl && cspOk };
}

/** Send one JSON-RPC POST request using 2026-07-28 routing headers and _meta or 2025-11-25 headers. */
export async function mcpRpc(
  endpoint,
  { token, method, params = {}, protocolVersion = DEFAULT_VERSION, headers, timeoutMs = DEFAULT_TIMEOUT_MS } = {},
) {
  const requestHeaders = new Headers({
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    "mcp-protocol-version": protocolVersion,
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  });

  let requestParams = params;
  if (protocolVersion >= DEFAULT_VERSION) {
    requestHeaders.set("Mcp-Method", method);
    const namedTarget =
      method === "resources/read" || method === "skills/get"
        ? params?.uri
        : ["tools/call", "prompts/get"].includes(method)
          ? params?.name
          : undefined;
    if (isNonEmpty(namedTarget)) requestHeaders.set("Mcp-Name", namedTarget);
    requestParams = {
      ...params,
      _meta: {
        "io.modelcontextprotocol/clientInfo": { name: "remote-mcp-audit", version: "1.1.0" },
        "io.modelcontextprotocol/clientCapabilities": {},
        ...(params?._meta || {}),
        "io.modelcontextprotocol/protocolVersion": protocolVersion,
      },
    };
  }

  if (headers) {
    for (const [key, value] of new Headers(headers)) {
      requestHeaders.set(key, value);
    }
  }

  const response = await fetchManual(
    endpoint,
    {
      method: "POST",
      headers: requestHeaders,
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: requestParams }),
    },
    timeoutMs,
  );

  const contentType = response.headers.get("content-type") || "";
  const isSse = /^text\/event-stream\s*(?:;|$)/i.test(contentType);
  const isJson = /^application\/json\s*(?:;|$)/i.test(contentType);
  let body = null;
  if (isSse) {
    await response.body?.cancel();
  } else if (isJson) {
    body = await readJsonSafe(response);
  } else {
    body = await response.text();
  }

  const { result, error } = isObject(body) ? body : {};
  const payload = result ?? error;
  const chars = payload === undefined ? 0 : JSON.stringify(payload).length;
  return { status: response.status, headers: response.headers, sse: isSse, body, result, error, chars };
}

/** Collect all pages from a cursor-paginated MCP list method while guarding against cursor loops. */
export async function paginateRpc(endpoint, rpcOpts, method, itemKey, { maxPages = 25 } = {}) {
  const items = [];
  const seenCursors = new Set();
  let cursor;
  let totalChars = 0;
  let pages = 0;

  do {
    const res = await mcpRpc(endpoint, { ...rpcOpts, method, params: cursor ? { cursor } : {} });
    pages += 1;
    totalChars += res.chars;
    if (res.status !== 200 || res.error || !isObject(res.result) || !Array.isArray(res.result[itemKey])) {
      return { ok: false, items, totalChars, cursorLoop: false, lastResponse: res };
    }
    items.push(...res.result[itemKey]);
    cursor = res.result.nextCursor || undefined;
    if (cursor && seenCursors.has(cursor)) {
      return { ok: false, items, totalChars, cursorLoop: true, lastResponse: res };
    }
    if (cursor) seenCursors.add(cursor);
  } while (cursor && pages < maxPages);

  return { ok: true, items, totalChars, cursorLoop: false, truncated: Boolean(cursor) };
}
