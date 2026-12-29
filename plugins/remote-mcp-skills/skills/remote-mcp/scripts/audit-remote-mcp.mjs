#!/usr/bin/env node
/**
 * Zero-dependency pre-deploy static and live endpoint auditor for MCP-native web apps,
 * built singlefile widgets, Skills over MCP, and OAuth 2.1 / SEP-2127 discovery endpoints.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual, parseArgs as parseCliArgs } from "node:util";

const SEVERITY_RANK = { high: 3, medium: 2, low: 1, none: 0 };
const SEVERITY_PRIORITY = { high: "P0", medium: "P1", low: "P2" };
const DEFAULT_MAX_WIDGET_BYTES = 512_000;
const DEFAULT_TIMEOUT_MS = 8000;
const DEFAULT_ICON_BUDGET_MS = 2000;
const STATELESS_VERSION = "2026-07-28";
const MAX_PORTABLE_ICON_BYTES = 24_576;
const MAX_INLINE_ICON_LENGTH = 32_832;
const MAX_DISCOVERY_BYTES = 256 * 1024;
const MAX_TOOLS_LIST_BYTES = 32 * 1024;
const MAX_TOOLS = 30;
const MAX_TOOL_PAGES = 50;
const MAX_TOOL_RESULT_CHARS = 100_000;
const MAX_PAYLOAD_PROBES = 6;
const MIN_DESCRIPTION_WORDS = 8;
const MAX_INSTRUCTIONS_PARAGRAPH_CHARS = 512;
const OPAQUE_ID_PROP_RE = /^(?:id|ids|uid|uids|uuid|guid|urn|key|token|cursor|hash|digest|etag|revision|version)$/i;
const OPAQUE_ID_SUFFIX_RE = /[_-](?:id|ids|uid|uids|uuid|guid|urn|key|token|cursor|hash|digest|etag|revision|version)$/i;
const OPAQUE_ID_CAMEL_SUFFIX_RE =
  /[a-z0-9](?:ID|IDs|Id|Ids|UID|UIDs|Uid|Uids|UUID|Uuid|GUID|Guid|Urn|URN|Key|Token|Cursor|Hash|Digest|Etag|ETag|Revision|Version)$/;
const DATA_TOOL_WORDS = new Set(["list", "search", "read", "get", "find", "ask"]);
const VALID_JSON_SCHEMA_TYPES = new Set(["string", "number", "integer", "boolean", "array", "object"]);
const UNPORTABLE_SCHEMA_KEYWORDS = [
  "$ref",
  "$defs",
  "definitions",
  "oneOf",
  "anyOf",
  "allOf",
  "not",
  "if",
  "then",
  "else",
  "dependentRequired",
  "dependentSchemas",
  "dependencies",
  "patternProperties",
  "propertyNames",
  "prefixItems",
  "additionalItems",
  "nullable",
  "unevaluatedProperties",
  "unevaluatedItems",
  "contains",
  "const",
];
const LEAKY_ERROR_CI_RE =
  /\b(?:SQLSTATE|sqlite3?|syntax error at or near|pq:|no such table:|OperationalError)\b|relation "[^"]+" does not exist|<!doctype\s+html|<html[\s>]/i;
const LEAKY_ERROR_CS_RE =
  /(?:\\n|\n)[^\S\r\n]+at\s+|\bgoroutine\s+\d+|Traceback \(most recent call last\):|\bpanic:|(?:^|[\s"'`(])(?:\/Users\/|\/home\/|\/app\/|\/srv\/|\/var\/task\/|\/opt\/|[A-Za-z]:\\[^\s"'`]+)/;
const DISCOVER_RPC_BODY = '{"jsonrpc":"2.0","id":1,"method":"server/discover","params":{}}';
const SKIP_DIR_RE =
  /(?:^|[/\\])(?:\.git|node_modules|dist|build|\.next|\.nuxt|\.turbo|\.astro|\.svelte-kit|\.venv|venv|vendor|coverage|target|out)(?:[/\\]|$)/;
const NON_SERVER_PATH_RE = /(?:^|[/\\])(?:\.agents|qa|e2e|scripts|docs|fixtures)(?:[/\\]|$)/i;
const TEST_PATH_RE = /(?:_test\.|\.test\.|(?:^|[/\\])tests[/\\])/i;
const SERVER_EXTS = new Set([".go", ".ts", ".tsx", ".js", ".mjs"]);
const TRANSPORT_SYMBOL_RE =
  /NewStreamableHTTPHandler|WebStandardStreamableHTTPServerTransport|StreamableHTTPServerTransport|NewSSEHandler|SSEServerTransport/;
const NON_PIN_RANGE_RE = /^(?:workspace:|npm:|catalog:|file:|link:|git(?:\+|:)|github:|https?:|\*|latest|next|canary)/i;
const EXTERNAL_BUNDLE_RE =
  /<script\b[^>]*?(?<![-:\w])src\s*=|<link\b[^>]*\brel\s*=\s*(?:["']?stylesheet\b|["'][^"']*\bstylesheet\b)/i;
const INLINE_SCRIPT_STYLE_RE = /<script\b(?![^>]*?(?<![-:\w])src\s*=)[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>/gi;
const DEV_SERVER_URL_RE = /(?:\/@vite\b|https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?)/i;
const ORIGIN_GUARD_RE = /(?:StatusForbidden|403|allowedOrigin|Forbidden)/i;
const ORIGIN_HEADER_ACCESS_RE =
  /(?:headers?(?:\s*\.\s*(?:get|values|has)\s*\(\s*["'`]origin["'`]|\s*\[\s*["'`]origin["'`]\s*\]|\s*\.\s*origin\b)|getHeader\(\s*["'`]origin["'`]\))/i;

const BUILT_WIDGET_PATH_RE =
  /(?:^|\/)(?:dist-widget\/[^/]+\.html|(?:public|pb_public|widget|widgets|mcp-app|mcp-apps|static|assets)\/[^/]*(?:widget|mcp-app)[^/]*\.html|(?:widget|mcp-app)\.html)$/i;
const VITE_DEV_ENTRY_RE =
  /<script\b[^>]*\btype\s*=\s*["']?module["']?[^>]*\bsrc\s*=\s*["']\.?\/src\/|<script\b[^>]*\bsrc\s*=\s*["']\.?\/src\/[^>]*\btype\s*=\s*["']?module["']?/i;
const STATIC_WELL_KNOWN_RE = /(?:^|[/\\])(?:\.well-known[/\\]ai-catalog\.json|server-card(?:\.json)?)$/i;
const AGENT_PLUGINS_SCHEMA = "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json";
const AGENT_PLUGINS_MCP_SCHEMA = "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json";
const KEBAB_CASE_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const RESERVED_BRAND_PREFIX_RE = /^(?:antigravity|gemini|claude|cursor|chatgpt)\b/i;

const GO_HEADER_GET_ORIGIN_RE = /\bHeader\.Get\(\s*["'`]origin["'`]\s*\)/i;
const GO_HEADER_VALUES_ORIGIN_RE = /\bHeader\.Values\(\s*["'`]origin["'`]\s*\)/i;
const MCP_OR_OAUTH_FILE_RE = /(?:^|[/\\._-])(?:mcp|oauth|mcpauth|mcpbridge)/i;
const MCP_OR_OAUTH_CODE_RE =
  /(?:NewStreamableHTTPHandler|WebStandardStreamableHTTPServerTransport|StreamableHTTPServerTransport|NewSSEHandler|SSEServerTransport|modelcontextprotocol\/go-sdk|@modelcontextprotocol\/|oauth-protected-resource|oauth-authorization-server|openid-configuration|RequireBearerToken|WWW-Authenticate|SetCacheable)/;
const OAUTH_SERVER_FILE_RE = /(?:^|[/\\._-])(?:oauth|mcpauth|cimd|redirect)/i;
const OAUTH_SERVER_CODE_RE =
  /(?:oauth-authorization-server|oauth-protected-resource|authorization_endpoint|token_endpoint|redirect_uris|invalid_redirect_uri|validateRedirect|checkRedirect\s*\(|sameRedirect|isLoopback|loopback\s*\(|code_challenge_methods_supported|client_id_metadata_document)/i;
const REVERSE_DNS_NAME_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+\/[a-zA-Z0-9._-]+$/;

function makeFinding(id, category, status, severity, title, detail, action = "") {
  return action ? { id, category, status, severity, title, detail, action } : { id, category, status, severity, title, detail };
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function resolveCanonicalPath(targetPath) {
  try {
    return fs.realpathSync(targetPath);
  } catch {
    return path.resolve(targetPath);
  }
}

function compareSemver(actual, minimum) {
  const trimmed = String(actual || "").trim();
  if (!trimmed || NON_PIN_RANGE_RE.test(trimmed) || trimmed.startsWith("<")) return null;
  const cleaned = trimmed.split("+", 1)[0].replace(/^[^\d]*/, "");
  const dashIdx = cleaned.indexOf("-");
  const core = dashIdx >= 0 ? cleaned.slice(0, dashIdx) : cleaned;
  const hasPreRelease = dashIdx >= 0 && core.length > 0;
  const nums = core.split(".").map((n) => Number.parseInt(n, 10));
  if (!Number.isFinite(nums[0])) return null;
  const minNums = minimum.split(".").map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i += 1) {
    if (i >= nums.length || !Number.isFinite(nums[i])) return null;
    if (nums[i] !== minNums[i]) return nums[i] - minNums[i];
  }
  return hasPreRelease ? -1 : 0;
}

function uniqueId(findings, baseId, rel) {
  return findings.some((f) => f.id === baseId) ? `${baseId}-${rel}` : baseId;
}

function classifyRepoFiles(absRepo, relPaths, fromWalk = false) {
  const goMods = [];
  const packageJsons = [];
  const sourceFiles = [];
  const staticWellKnownFiles = [];
  for (const rel of relPaths) {
    if (!fromWalk && SKIP_DIR_RE.test(rel)) continue;
    const base = path.basename(rel);
    if (base === "go.mod") {
      goMods.push(path.join(absRepo, rel));
    } else if (base === "package.json") {
      packageJsons.push(path.join(absRepo, rel));
    } else if (TEST_PATH_RE.test(rel) || NON_SERVER_PATH_RE.test(rel)) {
      continue;
    } else if (SERVER_EXTS.has(path.extname(base))) {
      sourceFiles.push(path.join(absRepo, rel));
    } else if (STATIC_WELL_KNOWN_RE.test(rel)) {
      staticWellKnownFiles.push(rel.replaceAll("\\", "/"));
    }
  }
  return { goMods, packageJsons, sourceFiles, staticWellKnownFiles };
}

function walkRepoFiles(absRepo, { maxDepth = 5, skipTests = false } = {}) {
  const collected = [];
  function visit(dir, relPrefix, depth) {
    if (depth > maxDepth) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (
          !SKIP_DIR_RE.test(entry.name) &&
          !NON_SERVER_PATH_RE.test(entry.name) &&
          (!skipTests || !TEST_PATH_RE.test(`${rel}/`))
        ) {
          visit(path.join(dir, entry.name), rel, depth + 1);
        }
      } else if (entry.isFile()) {
        collected.push(rel);
      }
    }
  }
  visit(absRepo, "", 0);
  return collected;
}

function scanRepoTree(absRepo, maxDepth = 5) {
  try {
    const out = execFileSync("git", ["-C", absRepo, "ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
      encoding: "utf8",
      maxBuffer: 20 * 1024 * 1024,
      stdio: ["ignore", "pipe", "ignore"],
    });
    const tracked = out.split("\0").filter(Boolean);
    if (tracked.length > 0) return classifyRepoFiles(absRepo, tracked, false);
  } catch {
    // Non-git directories fall back to bounded filesystem walk
  }

  return classifyRepoFiles(absRepo, walkRepoFiles(absRepo, { maxDepth }), true);
}

function discoverBuiltWidgets(absRepo, maxDepth = 5) {
  const discovered = [];
  for (const rel of walkRepoFiles(absRepo, { maxDepth, skipTests: true })) {
    if (!BUILT_WIDGET_PATH_RE.test(rel)) continue;
    const absFile = path.join(absRepo, rel);
    let html;
    try {
      const stat = fs.statSync(absFile);
      if (!stat.isFile() || stat.size > 50_000_000) continue;
      html = fs.readFileSync(absFile, "utf8");
    } catch {
      continue;
    }
    if (VITE_DEV_ENTRY_RE.test(html)) continue;
    discovered.push({ rel, absFile, html });
  }
  discovered.sort((a, b) => a.rel.localeCompare(b.rel));
  return discovered;
}

function checkGoSdks(findings, absRepo, goModPaths) {
  for (const goModPath of goModPaths) {
    let text;
    try {
      text = fs.readFileSync(goModPath, "utf8");
    } catch {
      continue;
    }
    const match = text.match(/github\.com\/modelcontextprotocol\/go-sdk\s+(v\S+)/);
    if (!match) continue;
    const rel = path.relative(absRepo, goModPath);
    const cmp = compareSemver(match[1], "1.8.0");
    findings.push(
      cmp === null || cmp >= 0
        ? makeFinding(uniqueId(findings, "repo-go-sdk", rel), "repo", "PASS", "none", "Go MCP SDK version", `${rel} pins ${match[1]} (>= v1.8.0).`)
        : makeFinding(
            uniqueId(findings, "repo-go-sdk", rel),
            "repo",
            "WARN",
            "medium",
            "Outdated Go MCP SDK",
            `${rel} pins ${match[1]}. Upgrade to v1.8.0+ for stateless 2026-07-28 and SetCacheable support.`,
            `Run \`go get github.com/modelcontextprotocol/go-sdk@v1.8.0\` in ${path.dirname(rel) === "." ? "the Go module" : path.dirname(rel)}.`,
          ),
    );
  }
}

function checkNodeDep(findings, deps, rel, pkgName, { idBase, minVersion, okTitle, warnTitle, warnDetail, warnAction }) {
  if (!deps[pkgName]) return;
  const spec = String(deps[pkgName]).trim();
  const cmp = compareSemver(spec, minVersion);
  findings.push(
    cmp === null || cmp >= 0
      ? makeFinding(uniqueId(findings, idBase, rel), "repo", "PASS", "none", okTitle, `${rel} uses ${pkgName} ${spec}.`)
      : makeFinding(uniqueId(findings, idBase, rel), "repo", "WARN", "medium", warnTitle, `${rel} found ${spec}, ${warnDetail}`, warnAction),
  );
}

function checkNodeSdks(findings, absRepo, packagePaths) {
  for (const pkgPath of packagePaths) {
    let pkg;
    try {
      pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
    } catch {
      continue;
    }
    const rel = path.relative(absRepo, pkgPath);
    const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
    if (deps["@modelcontextprotocol/sdk"]) {
      findings.push(
        makeFinding(
          uniqueId(findings, "repo-ts-sdk-legacy", rel),
          "repo",
          "WARN",
          "medium",
          "Legacy monolithic @modelcontextprotocol/sdk dependency",
          `${rel}: migrate to split v2 packages "@modelcontextprotocol/server" (2.4.0+) and "@modelcontextprotocol/client" (2.4.0+).`,
          `Replace "@modelcontextprotocol/sdk" in ${rel} with "@modelcontextprotocol/server@^2.4.0" and "@modelcontextprotocol/client@^2.4.0".`,
        ),
      );
    }
    checkNodeDep(findings, deps, rel, "@modelcontextprotocol/server", {
      idBase: "repo-ts-sdk",
      minVersion: "2.4.0",
      okTitle: "TypeScript v2 MCP server SDK",
      warnTitle: "Old @modelcontextprotocol/server version",
      warnDetail: "expected 2.4.0+.",
      warnAction: `Update "@modelcontextprotocol/server" to 2.4.0+ in ${rel}.`,
    });
    checkNodeDep(findings, deps, rel, "@modelcontextprotocol/ext-apps", {
      idBase: "repo-ext-apps",
      minVersion: "2.1.0",
      okTitle: "MCP Apps SDK version",
      warnTitle: "Outdated @modelcontextprotocol/ext-apps",
      warnDetail: "upgrade to 2.1.0.",
      warnAction: `Update "@modelcontextprotocol/ext-apps" to 2.1.0+ in ${rel}.`,
    });
  }
}

function stripComments(text, ext) {
  const clean = text.replace(/^#![^\r\n]*/, "");
  if (ext === ".go") {
    return clean.replace(
      /(`[^`]*`|"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*')|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g,
      (_, str) => str || "",
    );
  }
  return clean.replace(
    /("(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g,
    (_, str) => str || "",
  );
}

function skipTemplateLiteral(code, start) {
  for (let i = start + 1; i < code.length; i += 1) {
    const ch = code[i];
    if (ch === "\\") {
      i += 1;
      continue;
    }
    if (ch === "`") return i;
    if (ch === "$" && code[i + 1] === "{") {
      const end = scanBalanced(code, i + 1, "{", "}", ".js");
      if (end < 0) return code.length - 1;
      i = end;
    }
  }
  return code.length - 1;
}

function skipGoLiteral(code, start, ext = ".go") {
  const quote = code[start];
  if (quote === "`") {
    if (ext !== ".go") return skipTemplateLiteral(code, start);
    const end = code.indexOf("`", start + 1);
    return end >= 0 ? end : code.length - 1;
  }
  for (let i = start + 1; i < code.length; i += 1) {
    if (code[i] === "\\") {
      i += 1;
      continue;
    }
    if (code[i] === quote) return i;
  }
  return code.length - 1;
}

function scanBalanced(code, openIdx, openChar, closeChar, ext = ".go") {
  let depth = 0;
  for (let i = openIdx; i < code.length; i += 1) {
    const ch = code[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      i = skipGoLiteral(code, i, ext);
      continue;
    }
    if (ch === openChar) depth += 1;
    else if (ch === closeChar) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function hasUnconditionalPublicSetCacheable(code) {
  const re = /\bSetCacheable\s*:\s*func\b/g;
  let match;
  while ((match = re.exec(code)) !== null) {
    const parenIdx = code.indexOf("(", match.index + match[0].length);
    if (parenIdx < 0) continue;
    const parenEnd = scanBalanced(code, parenIdx, "(", ")");
    if (parenEnd < 0) continue;
    let bodyStart = -1;
    for (let i = parenEnd + 1; i < code.length; i += 1) {
      const ch = code[i];
      if (ch === "{") {
        bodyStart = i;
        break;
      }
      if (ch === ";" || ch === "}") break;
    }
    if (bodyStart < 0) continue;
    const bodyEnd = scanBalanced(code, bodyStart, "{", "}");
    if (bodyEnd < 0) continue;
    const body = code.slice(bodyStart, bodyEnd + 1);
    const assignsPublic = /["'`]public["'`]|\bCacheScopePublic\b/.test(body);
    const hasPrivate = /["'`]private["'`]|\bCacheScopePrivate\b/.test(body);
    const hasBranching = /\bswitch\b|\.\(\s*type\s*\)|\bif\b/.test(body);
    if (assignsPublic && !hasPrivate && !hasBranching) return true;
  }
  return false;
}

const SOURCE_PREFILTER_RE =
  /(?:\borigin\b|NewStreamableHTTPHandler|WebStandardStreamableHTTPServerTransport|StreamableHTTPServerTransport|NewSSEHandler|SSEServerTransport|ui\/resourceUri|127\.0\.0\.1|oauth-authorization-server|openid-configuration|server-card|ai-catalog\.json|SetCacheable|requestedSchema|MountProtectedHTTP|checkOrigin|allowedOrigins|originAllowlist|serverCard)/i;
const DELEGATED_ORIGIN_RE =
  /(?:[A-Za-z_]\w*|\))\s*\.\s*MountProtectedHTTP\s*\(|(?:[A-Za-z_]\w*|\))\s*\.\s*[Cc]heckOrigin\s*\(|\b(?:[Aa]llowedOrigins|[Oo]riginAllowlist)\s*[:=]\s*(?!\s*(?:\[\s*\]|\[\s*["'`]\*["'`]\s*\]|(?:null|undefined|false|nil)\b))/;
// Exclude null/falsy values and TypeScript property type annotations (e.g. `serverCard: ServerCard;`).
const SERVER_CARD_CONFIG_RE =
  /\b[Ss]erverCard\s*(?::|=(?!=))\s*(?!(?:nil|null|undefined|false)\b|[A-Z]\w*\s*[;,\n})|&])(?:\{|&|[A-Za-z_])/;
const SERVER_CARD_MOUNT_RE =
  /(?:(?:[A-Za-z_]\w*|\))\s*\.\s*(?:Mount|mount|Register|register|Handle|handle)\s*\(|(?:auth\w*|oauth\w*|mcp\w*)\s*\.\s*use\s*\(|\.\s*use\s*\([^)]*(?:card|mcp|oauth|auth|well-known))/i;
const NEXT_CONSENT_FILE_RE = /[/\\](?:next\.config\.[cm]?[jt]s|page\.[jt]sx)$/;

const GENERIC_CONFIRM_DESC_VALUE_RE =
  /^["'`]\s*(?:confirm(?:\s+action)?\??|are\s+you\s+sure\??|proceed\??|approve(?:\s+action)?\??)\s*["'`]$/i;
const STATIC_TITLE_EXPR_RE = /\b(?:spec|tool)\.[Tt]itle\b/;
const CONFIRM_FIELD_NAME_RE = /^(?:confirm|approve(?!r))/i;

function findEnclosingObjectBounds(code, targetIdx, ext) {
  const stack = [];
  for (let i = 0; i < targetIdx; i += 1) {
    const ch = code[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      i = skipGoLiteral(code, i, ext);
      continue;
    }
    if (ch === "{") stack.push(i);
    else if (ch === "}" && stack.length > 0) stack.pop();
  }
  if (stack.length === 0) return null;
  const start = stack[stack.length - 1];
  const end = scanBalanced(code, start, "{", "}", ext);
  return end >= 0 ? { start, end } : null;
}

function extractPropValues(block, propKeyRe, ext) {
  const flags = propKeyRe.flags.includes("g") ? propKeyRe.flags : `${propKeyRe.flags}g`;
  const re = new RegExp(propKeyRe.source, flags);
  const values = [];
  while (re.exec(block) !== null) {
    let i = re.lastIndex;
    while (i < block.length && /\s/.test(block[i])) i += 1;
    const valStart = i;
    let brace = 0;
    let paren = 0;
    let bracket = 0;
    for (; i < block.length; i += 1) {
      const ch = block[i];
      if (ch === '"' || ch === "'" || ch === "`") {
        i = skipGoLiteral(block, i, ext);
        continue;
      }
      if (ch === "{") brace += 1;
      else if (ch === "}") {
        if (brace === 0 && paren === 0 && bracket === 0) break;
        brace -= 1;
      } else if (ch === "(") paren += 1;
      else if (ch === ")" && paren > 0) paren -= 1;
      else if (ch === "[") bracket += 1;
      else if (ch === "]" && bracket > 0) bracket -= 1;
      else if (ch === "," && brace === 0 && paren === 0 && bracket === 0) break;
    }
    values.push(block.slice(valStart, i).trim());
  }
  return values;
}

function isConfirmationFieldGenericOrStatic(propName, propBlock, messageUsesStaticTitle, ext) {
  const isConfirmField =
    CONFIRM_FIELD_NAME_RE.test(propName) || /["'`]?type["'`]?\s*:\s*["'`]boolean["'`]/.test(propBlock);
  if (!isConfirmField) return false;
  const descValues = extractPropValues(propBlock, /["'`]?description["'`]?\s*:/, ext);
  if (descValues.length === 0) {
    return messageUsesStaticTitle;
  }
  return descValues.some((val) => GENERIC_CONFIRM_DESC_VALUE_RE.test(val) || STATIC_TITLE_EXPR_RE.test(val));
}

// Each literal form elicitation schema in the code, with the object around it and its fields.
function* formElicitations(code, ext) {
  if (!/\b[Rr]equestedSchema\b/.test(code) || !/["'`]form["'`]/.test(code)) return;

  const schemaRe = /\b[Rr]equestedSchema["'`]?\s*:\s*(?:map\[[^\]]+\](?:any|interface\s*\{\s*\})\s*)?\{/g;
  while (schemaRe.exec(code) !== null) {
    const openIdx = schemaRe.lastIndex - 1;
    const closeIdx = scanBalanced(code, openIdx, "{", "}", ext);
    if (closeIdx < 0) continue;
    const outer = findEnclosingObjectBounds(code, openIdx, ext);
    if (!outer) continue;
    const request = `${code.slice(outer.start, openIdx)}${code.slice(closeIdx + 1, outer.end + 1)}`;
    if (!/["'`]?[Mm]ode["'`]?\s*:\s*["'`]form["'`]/.test(request)) continue;

    const schema = code.slice(openIdx, closeIdx + 1);
    const propsMatch = /["'`]?properties["'`]?\s*:\s*(?:map\[[^\]]+\](?:any|interface\s*\{\s*\})\s*)?\{/.exec(schema);
    if (!propsMatch) continue;
    const propsOpen = propsMatch.index + propsMatch[0].length - 1;
    const propsClose = scanBalanced(schema, propsOpen, "{", "}", ext);
    if (propsClose < 0) continue;

    const properties = schema.slice(propsOpen + 1, propsClose);
    const fields = [];
    const entryRe = /["'`]?([A-Za-z0-9_-]+)["'`]?\s*:\s*(?:map\[[^\]]+\](?:any|interface\s*\{\s*\})\s*)?\{/g;
    let entry;
    while ((entry = entryRe.exec(properties)) !== null) {
      const propOpen = entryRe.lastIndex - 1;
      const propClose = scanBalanced(properties, propOpen, "{", "}", ext);
      if (propClose < 0) break;
      fields.push({ name: entry[1], block: properties.slice(propOpen, propClose + 1) });
      entryRe.lastIndex = propClose + 1;
    }
    const required = extractPropValues(
      `${schema.slice(1, propsMatch.index)}${schema.slice(propsClose + 1, -1)}`,
      /\brequired["'`]?\s*:/,
      ext,
    ).join(" ");
    yield { request, properties, fields, required };
  }
}

function hasGenericFormElicitationConfirm(code, ext) {
  for (const { request, fields } of formElicitations(code, ext)) {
    const messageUsesStaticTitle = extractPropValues(request, /\b[Mm]essage["'`]?\s*:/, ext).some((val) =>
      STATIC_TITLE_EXPR_RE.test(val),
    );
    if (fields.some(({ name, block }) => isConfirmationFieldGenericOrStatic(name, block, messageUsesStaticTitle, ext)))
      return true;
  }
  return false;
}

// Choices held in constants cannot be read here, so they pass.
function offersApproval(choices) {
  const literals = choices.replace(/["'`]\w+["'`]\s*:/g, "").match(/["'`][^"'`]*["'`]/g);
  return choices !== "" && (!literals || literals.some((value) => /^.(?:once|accept|approve|allow).$/i.test(value)));
}

// AlCode's Approve and Decline card fills in a choice that reads as approval. It cancels a required checkbox, text box or
// other choice, and Codex in full access accepts a form without fields by itself.
function hasUnapprovableFormElicitationConfirm(code, ext) {
  for (const { properties, fields, required } of formElicitations(code, ext)) {
    if (properties.trim() === "") return true;
    if (
      fields.some(
        ({ name, block }) =>
          CONFIRM_FIELD_NAME_RE.test(name) &&
          new RegExp(`(?<![\\w-])${name}(?![\\w-])`).test(required) &&
          /\btype["'`]?\s*:\s*["'`](?:boolean|string)["'`]/.test(block) &&
          !offersApproval(extractPropValues(block, /\b(?:enum|oneOf)["'`]?\s*:/, ext).join(" ")),
      )
    )
      return true;
  }
  return false;
}

function checkNextConsentReferrers(findings, pages, configs) {
  for (const [root, { rel, code }] of configs) {
    const policies = new Map();
    for (const rule of code.matchAll(/\{\s*(?:source\s*:\s*(["'])(\/[^"']*)\1\s*,\s*)?headers\s*:\s*\[/g)) {
      const start = rule.index + rule[0].length - 1;
      const end = scanBalanced(code, start, "[", "]");
      if (end < 0) continue;
      const route = rule[2] ?? code.slice(end + 1).match(/^\s*,\s*source\s*:\s*(["'])(\/[^"']*)\1/)?.[2];
      if (!route) continue;
      for (const [header] of code.slice(start + 1, end).matchAll(/\{[^{}]*\}/g)) {
        if (!/\bkey\s*:\s*(["'])Referrer-Policy\1/i.test(header)) continue;
        const value = header.match(/\bvalue\s*:\s*(["'])([\w-]+)\1/)?.[2];
        if (value) policies.set(route, value.toLowerCase());
      }
    }
    for (const page of pages.get(root) ?? []) {
      if (policies.get(page.route) !== "no-referrer") continue;
      findings.push(
        makeFinding(
          uniqueId(findings, "repo-consent-referrer-policy", page.rel),
          "repo",
          "WARN",
          "medium",
          "Native OAuth consent form may send Origin: null",
          `${rel} sets no-referrer on ${page.route}, which contains a native authorization POST form in ${page.rel}. Browsers send Origin: null for this navigation, so exact-Origin checks can reject consent.`,
          "Set Referrer-Policy: same-origin on the consent document, keep the exact Origin check, and verify approve and cancel with real browser clicks.",
        ),
      );
    }
  }
}

function checkServerSourcePatterns(findings, absRepo, sourceFiles, staticWellKnownFiles = []) {
  const mcpFiles = [];
  let originGuardFile = "";
  let originGuardPriority = 0;
  const singleOriginFiles = [];
  const deprecatedUiFiles = [];
  const ipv4OnlyLoopbackFiles = [];
  const asmFiles = [];
  let hasOpenIdConfig = false;
  let hasServerCard = staticWellKnownFiles.some((f) => /(?:^|\/)server-card(?:\.json)?$/i.test(f));
  let hasAiCatalog = staticWellKnownFiles.some((f) => /(?:^|\/)\.well-known\/ai-catalog\.json$/i.test(f));
  const unconditionalPublicCacheFiles = [];
  const genericConfirmElicitationFiles = [];
  const unapprovableConfirmFiles = [];
  const nextConsentPages = new Map();
  const nextConfigs = new Map();

  for (const file of sourceFiles) {
    let text;
    try {
      const stat = fs.statSync(file);
      if (!stat.isFile() || stat.size > 1_000_000) continue;
      text = fs.readFileSync(file, "utf8");
    } catch {
      continue;
    }
    if (!SOURCE_PREFILTER_RE.test(text) && !(NEXT_CONSENT_FILE_RE.test(file) && /Referrer-Policy|<form\b/i.test(text))) continue;

    const ext = path.extname(file).toLowerCase();
    const code = stripComments(text, ext);
    const rel = path.relative(absRepo, file).replaceAll("\\", "/");
    const isTransport = TRANSPORT_SYMBOL_RE.test(code);
    const isMcpOrOauth = isTransport || MCP_OR_OAUTH_FILE_RE.test(rel);

    const nextConfig = rel.match(/^(.*\/)?next\.config\.[cm]?[jt]s$/);
    if (nextConfig && /Referrer-Policy/i.test(code)) nextConfigs.set(nextConfig[1] ?? "", { rel, code });
    const nextPage = rel.match(/^(.*?\/)??(?:src\/)?app\/(.+)\/page\.[jt]sx$/);
    if (nextPage && code.matchAll(/<form(?=[\s/>])[^>]*>/gi).some(([tag]) =>
      /\smethod\s*=\s*(?:\{\s*)?(["'])post\1/i.test(tag) &&
      /\saction\s*=\s*(?:\{\s*)?(["'])\/(?:[\w-]+\/)*authorize\1/i.test(tag)
    )) {
      const root = nextPage[1] ?? "";
      const route = nextPage[2].split("/").filter((segment) => !/^\([^()]+\)$/.test(segment)).join("/");
      if (!nextConsentPages.has(root)) nextConsentPages.set(root, []);
      nextConsentPages.get(root).push({ route: `/${route}`, rel });
    }

    const hasOriginGuard =
      (isMcpOrOauth && DELEGATED_ORIGIN_RE.test(code)) ||
      (ORIGIN_GUARD_RE.test(code) && (ORIGIN_HEADER_ACCESS_RE.test(code) || (isMcpOrOauth && /\borigin\b/i.test(code))));
    if (hasOriginGuard) {
      const priority = isTransport ? 3 : isMcpOrOauth ? 2 : 1;
      if (priority > originGuardPriority) {
        originGuardFile = rel;
        originGuardPriority = priority;
      }
    }
    if (isTransport) {
      mcpFiles.push({ rel, code });
    }
    if (ext === ".go" && (MCP_OR_OAUTH_FILE_RE.test(rel) || MCP_OR_OAUTH_CODE_RE.test(code))) {
      if (GO_HEADER_GET_ORIGIN_RE.test(code) && !GO_HEADER_VALUES_ORIGIN_RE.test(code)) {
        singleOriginFiles.push(rel);
      }
    }
    if (/["'`]ui\/resourceUri["'`]/.test(code)) {
      deprecatedUiFiles.push(rel);
    }
    if (
      (OAUTH_SERVER_FILE_RE.test(rel) || OAUTH_SERVER_CODE_RE.test(code)) &&
      /\blocalhost\b/i.test(code) &&
      /\b127\.0\.0\.1\b/.test(code) &&
      !/::1/.test(code)
    ) {
      ipv4OnlyLoopbackFiles.push(rel);
    }
    if (/\/\.well-known\/oauth-authorization-server/.test(code)) {
      asmFiles.push(rel);
    }
    if (/\/\.well-known\/openid-configuration/.test(code)) {
      hasOpenIdConfig = true;
    }
    if (/\/server-card\b/.test(code)) {
      hasServerCard = true;
    }
    if (/\/\.well-known\/ai-catalog\.json/.test(code)) {
      hasAiCatalog = true;
    }
    if (
      (isMcpOrOauth || OAUTH_SERVER_FILE_RE.test(rel) || OAUTH_SERVER_CODE_RE.test(code)) &&
      SERVER_CARD_CONFIG_RE.test(code) &&
      SERVER_CARD_MOUNT_RE.test(code)
    ) {
      hasServerCard = true;
      hasAiCatalog = true;
    }
    if (ext === ".go" && /\bSetCacheable\b/.test(code) && hasUnconditionalPublicSetCacheable(code)) {
      unconditionalPublicCacheFiles.push(rel);
    }
    if (hasGenericFormElicitationConfirm(code, ext)) {
      genericConfirmElicitationFiles.push(rel);
    }
    if (hasUnapprovableFormElicitationConfirm(code, ext)) {
      unapprovableConfirmFiles.push(rel);
    }
  }

  checkNextConsentReferrers(findings, nextConsentPages, nextConfigs);

  if (mcpFiles.length > 0) {
    const legacyHits = [];
    for (const { rel, code } of mcpFiles) {
      if (/sessionIdGenerator\s*:\s*(?!undefined\b)\S+/.test(code)) legacyHits.push(`${rel}: stateful sessionIdGenerator`);
      if (/NewSSEHandler|SSEServerTransport|["']\/sse["']/.test(code)) legacyHits.push(`${rel}: legacy SSE transport`);
      if (/set(?:Header)?\(["']mcp-session-id["']|["']mcp-session-id["']\s*:/i.test(code)) legacyHits.push(`${rel}: emits Mcp-Session-Id`);
      if (/\bNewStreamableHTTPHandler\b/.test(code)) {
        if (!/\bStateless\s*:/.test(code)) {
          legacyHits.push(`${rel}: Go handler missing Stateless: true`);
        } else if (/\bStateless\s*:\s*false(?=\s*[,}\r\n]|$)/.test(code)) {
          legacyHits.push(`${rel}: Go handler sets Stateless: false (use Stateless: true)`);
        }
        if (/\bJSONResponse\s*:\s*false(?=\s*[,}\r\n]|$)/.test(code)) {
          legacyHits.push(`${rel}: Go handler sets JSONResponse: false (use JSONResponse: true)`);
        }
      }
    }

    findings.push(
      legacyHits.length > 0
        ? makeFinding(
            "repo-stateless-markers",
            "repo",
            "WARN",
            "medium",
            "Stateful or legacy SSE transport patterns found",
            `${legacyHits.join(", ")}. Prefer stateless 2026-07-28 JSON.`,
            "Set Stateless: true and JSONResponse: true (or sessionIdGenerator: undefined) and remove SSE/Mcp-Session-Id handlers.",
          )
        : makeFinding("repo-stateless-markers", "repo", "PASS", "none", "MCP transport handler files clean", `Checked ${mcpFiles.length} transport file(s).`),
    );

    findings.push(
      originGuardFile
        ? makeFinding("repo-origin-guard", "repo", "PASS", "none", "Origin validation check present", `Found Origin validation and 403 guard in ${originGuardFile}.`)
        : makeFinding(
            "repo-origin-guard",
            "repo",
            "WARN",
            "medium",
            "No Origin check detected in MCP server sources",
            `Check ${mcpFiles.map((f) => f.rel).join(", ")} and edge middleware for Origin allowlist returning 403.`,
            `Add an Origin allowlist check returning HTTP 403 for untrusted origins in ${mcpFiles[0].rel} or its HTTP wrapper.`,
          ),
    );

    if (!hasServerCard || !hasAiCatalog) {
      const missing = [];
      if (!hasServerCard) missing.push("/server-card");
      if (!hasAiCatalog) missing.push("/.well-known/ai-catalog.json");
      findings.push(
        makeFinding(
          "repo-server-card",
          "repo",
          "WARN",
          "low",
          "Missing SEP-2127 Server Card discovery routes",
          `MCP transport files (${mcpFiles.map((f) => f.rel).join(", ")}) lack ${missing.join(" and ")}.`,
          `Publish static SEP-2127 JSON at <mcpPath>/server-card and /.well-known/ai-catalog.json.`,
        ),
      );
    }
  }

  if (singleOriginFiles.length > 0) {
    findings.push(
      makeFinding(
        "repo-origin-single-header",
        "repo",
        "WARN",
        "medium",
        "Go Origin guard reads only first Origin header",
        `${singleOriginFiles.join(", ")} uses Header.Get("Origin") without Header.Values("Origin"), allowing repeated Origin headers to bypass checks.`,
        `Use origins := r.Header.Values("Origin") in ${singleOriginFiles.join(", ")} and return HTTP 403 when len(origins) > 1 or origin != allowedOrigin.`,
      ),
    );
  }

  if (deprecatedUiFiles.length > 0) {
    findings.push(
      makeFinding(
        "repo-deprecated-ui-meta",
        "repo",
        "WARN",
        "medium",
        'Deprecated flat "ui/resourceUri" metadata key found',
        `Found flat "ui/resourceUri" in ${deprecatedUiFiles.join(", ")} (deprecated in 2026-01-26).`,
        `Replace flat "ui/resourceUri" with nested _meta.ui.resourceUri in ${deprecatedUiFiles.join(", ")}.`,
      ),
    );
  }

  if (ipv4OnlyLoopbackFiles.length > 0) {
    findings.push(
      makeFinding(
        "repo-ipv6-loopback",
        "repo",
        "WARN",
        "medium",
        "OAuth loopback check omits IPv6 ::1",
        `${ipv4OnlyLoopbackFiles.join(", ")} checks localhost and 127.0.0.1 without ::1.`,
        `Allow ::1 alongside localhost and 127.0.0.1 in loopback OAuth redirect checks in ${ipv4OnlyLoopbackFiles.join(", ")}.`,
      ),
    );
  }

  if (asmFiles.length > 0 && !hasOpenIdConfig) {
    findings.push(
      makeFinding(
        "repo-openid-config",
        "repo",
        "WARN",
        "medium",
        "Missing /.well-known/openid-configuration alias",
        `${asmFiles.join(", ")} serves /.well-known/oauth-authorization-server without /.well-known/openid-configuration.`,
        `Mount the same authorization server metadata handler at /.well-known/openid-configuration in ${asmFiles[0]}.`,
      ),
    );
  }

  if (unconditionalPublicCacheFiles.length > 0) {
    findings.push(
      makeFinding(
        "repo-cacheable-scope",
        "repo",
        "WARN",
        "medium",
        'Unconditional "public" SetCacheable callback',
        `${unconditionalPublicCacheFiles.join(", ")} sets CacheScope to "public" in SetCacheable without request-type branching or "private" scope.`,
        `Switch on req type in SetCacheable in ${unconditionalPublicCacheFiles.join(", ")} and set CacheScope = "private" / TTLMs = 0 for user-specific responses.`,
      ),
    );
  }

  if (unapprovableConfirmFiles.length > 0) {
    findings.push(
      makeFinding(
        "repo-elicitation-confirm-approvable",
        "repo",
        "WARN",
        "medium",
        "Approval cards may not be able to answer a confirmation form",
        `${unapprovableConfirmFiles.join(", ")} asks for confirmation with a required checkbox, text box or choice other than "approve", or with a form that has no fields. Clients that show only Approve and Decline (AlCode) cancel the first without a prompt, and Codex in full access accepts the second without asking anyone.`,
        'Use one required string field with a single choice, such as { type: "string", enum: ["approve"] }, put the record details in the message, and run the tool only for accept with that value. Keep a typed confirmation only where cancelling in such clients is acceptable.',
      ),
    );
  }

  if (genericConfirmElicitationFiles.length > 0) {
    findings.push(
      makeFinding(
        "repo-elicitation-confirm-context",
        "repo",
        "WARN",
        "medium",
        "Form elicitation confirmation lacks resolved record details",
        `${genericConfirmElicitationFiles.join(", ")} uses a static tool title or generic label in a form elicitation confirmation schema instead of describing the resolved target record.`,
        `Resolve the authoritative target record server-side before eliciting confirmation in ${genericConfirmElicitationFiles.join(", ")} and include the specific item summary in the elicitation message, and in the confirm field description if it has one (failing fast on missing or unauthorized IDs).`,
      ),
    );
  }
}

function inspectWidgetHtml(findings, { html, key = "widget.html", maxWidgetBytes = DEFAULT_MAX_WIDGET_BYTES } = {}) {
  const source = String(html || "");
  const bytes = Buffer.byteLength(source, "utf8");
  const stripped = source.replace(INLINE_SCRIPT_STYLE_RE, "");
  const hasExternal = EXTERNAL_BUNDLE_RE.test(stripped);
  const hasDevUrl = DEV_SERVER_URL_RE.test(source);

  if (hasExternal) {
    findings.push(
      makeFinding(
        `widget-inline-${key}`,
        "ui",
        "FAIL",
        "high",
        `Uninlined script or stylesheet tag in ${key}`,
        "Inline JS and CSS with vite-plugin-singlefile.",
        `Rebuild ${key} with vite-plugin-singlefile so all scripts and stylesheets are inlined.`,
      ),
    );
  }
  if (hasDevUrl) {
    findings.push(
      makeFinding(
        `widget-dev-${key}`,
        "ui",
        "FAIL",
        "high",
        `Dev-server reference leaked in ${key}`,
        "Remove /@vite or localhost URLs from built widget HTML.",
        `Remove /@vite and localhost dev references from ${key} by using a production Vite singlefile build.`,
      ),
    );
  }
  if (bytes > maxWidgetBytes) {
    findings.push(
      makeFinding(
        `widget-size-${key}`,
        "ui",
        "WARN",
        "medium",
        `Widget ${key} exceeds ${maxWidgetBytes} bytes`,
        `${bytes} bytes.`,
        `Trim or code-split dependencies in ${key} so the singlefile HTML stays under ${maxWidgetBytes} bytes.`,
      ),
    );
  }
  if (/light-dark\s*\(/i.test(source) && !/color-scheme\s*:\s*[^;{}]*\blight\b[^;{}]*\bdark\b/i.test(source)) {
    findings.push(
      makeFinding(
        `widget-theme-${key}`,
        "ui",
        "WARN",
        "medium",
        `Widget ${key} uses light-dark() without color-scheme: light dark`,
        "Set color-scheme: light dark on :root so dark themes render accurately.",
        `Add \`color-scheme: light dark;\` to \`:root\` in ${key}.`,
      ),
    );
  }
  if (!hasExternal && !hasDevUrl) {
    findings.push(makeFinding(`widget-bundle-${key}`, "ui", "PASS", "none", `Verified widget ${key}`, `${bytes} bytes, self-contained HTML.`));
  }
  return { bytes, clean: !hasExternal && !hasDevUrl };
}

function parseFrontmatter(fm) {
  const result = {};
  const lines = fm.split(/\r?\n/);
  let lastKey = "";
  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
    if (!match) {
      if (lastKey && /^[ \t]+\S/.test(lines[i])) {
        result[lastKey] = result[lastKey] ? `${result[lastKey]} ${lines[i].trim()}` : lines[i].trim();
      }
      continue;
    }
    const [, key, rawVal] = match;
    lastKey = key;
    const raw = rawVal.trim();
    if (/^[|>][+-]?$/.test(raw)) {
      const block = [];
      while (i + 1 < lines.length && (/^[ \t]+\S/.test(lines[i + 1]) || lines[i + 1].trim() === "")) {
        i += 1;
        block.push(lines[i].trim());
      }
      result[key] = block.join(" ").trim();
      lastKey = "";
    } else if (raw.length >= 2 && ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'")))) {
      result[key] = raw.slice(1, -1).trim();
      lastKey = "";
    } else {
      result[key] = raw;
    }
  }
  return result;
}

function checkSkillsDirectory(findings, absDir, findingId = "skills-dir") {
  const dirStat = fs.statSync(absDir, { throwIfNoEntry: false });
  if (!dirStat) {
    findings.push(
      makeFinding(findingId, "extensions", "FAIL", "high", "Skills directory not found", absDir, `Verify directory points to an existing folder or SKILL.md file (${absDir}).`),
    );
    return;
  }
  let candidates = [];
  if (dirStat.isFile()) {
    if (path.basename(absDir) === "SKILL.md") candidates = [absDir];
  } else if (fs.statSync(path.join(absDir, "SKILL.md"), { throwIfNoEntry: false })?.isFile()) {
    candidates = [path.join(absDir, "SKILL.md")];
  } else {
    candidates = fs
      .readdirSync(absDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => path.join(absDir, d.name, "SKILL.md"))
      .filter((p) => fs.statSync(p, { throwIfNoEntry: false })?.isFile());
  }

  if (candidates.length === 0) {
    findings.push(
      makeFinding(
        findingId,
        "extensions",
        "WARN",
        "low",
        "No SKILL.md files found",
        absDir,
        `Add <skill-name>/SKILL.md files under ${absDir} or omit --skills-dir if no Skills over MCP are published.`,
      ),
    );
    return;
  }

  const errors = [];
  for (const skillPath of candidates) {
    let raw;
    try {
      raw = fs.readFileSync(skillPath, "utf8");
    } catch {
      continue;
    }
    const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n([\s\S]*))?$/);
    if (!match) {
      errors.push(`${path.basename(path.dirname(skillPath))}: missing YAML frontmatter`);
      continue;
    }
    const [, fm, body = ""] = match;
    const fields = parseFrontmatter(fm);
    const name = fields.name || "";
    const desc = fields.description || "";
    if (!KEBAB_CASE_RE.test(name) || name.length > 64) {
      errors.push(`${path.basename(path.dirname(skillPath))}: invalid name "${name}"`);
    }
    if (!desc || desc.length > 1024) {
      errors.push(`${path.basename(path.dirname(skillPath))}: invalid description length (${desc.length})`);
    }
    if (Buffer.byteLength(body, "utf8") > 20_000) {
      errors.push(`${name || path.basename(path.dirname(skillPath))}: body > 20 KB`);
    }
  }

  findings.push(
    errors.length === 0
      ? makeFinding(findingId, "extensions", "PASS", "none", "Server skills frontmatter valid", `Verified ${candidates.length} skill(s).`)
      : makeFinding(
          findingId,
          "extensions",
          "FAIL",
          "medium",
          "Server skills frontmatter invalid",
          errors.join(", "),
          "Fix SKILL.md YAML frontmatter (kebab-case name <= 64 chars, description <= 1024 chars) and keep each body <= 20 KB.",
        ),
  );
}

function readJsonObjectFile(filePath) {
  let text;
  try {
    text = fs.readFileSync(filePath, "utf8");
  } catch (err) {
    if (err?.code === "ENOENT" || err?.code === "ENOTDIR") {
      return { exists: false, doc: null, error: "missing" };
    }
    return { exists: true, doc: null, error: err?.code === "EISDIR" ? "not a file" : `unreadable (${err?.message || err})` };
  }
  try {
    const parsed = JSON.parse(text.replace(/^\uFEFF/, ""));
    if (!isPlainObject(parsed)) {
      return { exists: true, doc: null, error: "not a JSON object" };
    }
    return { exists: true, doc: parsed, error: "" };
  } catch (err) {
    return { exists: true, doc: null, error: `invalid JSON (${err.message})` };
  }
}

function collectMcpUrls(serversObj, key, problems, label, { requireStreamableType = false } = {}) {
  const urls = [];
  if (!isPlainObject(serversObj) || Object.keys(serversObj).length === 0) {
    problems.push(`${label} missing non-empty mcpServers map`);
    return urls;
  }
  for (const [name, entry] of Object.entries(serversObj)) {
    if (!isPlainObject(entry)) {
      problems.push(`${label} server "${name}" must be an object`);
      continue;
    }
    if (isNonEmptyString(entry.clientSecret) || isNonEmptyString(entry.oauth?.clientSecret)) {
      problems.push(`${label} server "${name}" contains plaintext clientSecret`);
    }
    if (requireStreamableType) {
      if (entry.type === "http") {
        problems.push(`${label} server "${name}" uses type "http" (must be "streamable-http")`);
      } else if (entry.type !== "streamable-http") {
        problems.push(`${label} server "${name}" type is "${entry.type ?? ""}" (expected "streamable-http")`);
      }
    }
    const rawUrl = entry[key];
    if (!isHttpsUrl(rawUrl)) {
      problems.push(`${label} server "${name}" missing https:// ${key}`);
    } else {
      urls.push(rawUrl.trim());
    }
  }
  return urls;
}

function validateSiblingManifests(absDir, pluginDoc, primaryUrls) {
  const problems = [];
  const primarySet = new Set(primaryUrls);
  const checkUrlParity = (label, urls) => {
    const urlSet = new Set(urls);
    for (const url of urlSet) {
      if (!primarySet.has(url)) problems.push(`${label} URL "${url}" does not match mcp.json`);
    }
    for (const url of primarySet) {
      if (!urlSet.has(url)) problems.push(`${label} is missing mcp.json URL "${url}"`);
    }
  };

  const claude = readJsonObjectFile(path.join(absDir, ".claude-plugin", "plugin.json"));
  if (claude.exists) {
    if (claude.error) problems.push(`.claude-plugin/plugin.json: ${claude.error}`);
    else {
      if (isNonEmptyString(pluginDoc?.name) && claude.doc.name !== pluginDoc.name) problems.push(`.claude-plugin/plugin.json name "${claude.doc.name ?? ""}" mismatches plugin.json`);
      if (isNonEmptyString(pluginDoc?.version) && claude.doc.version !== pluginDoc.version) problems.push(`.claude-plugin/plugin.json version "${claude.doc.version ?? ""}" mismatches plugin.json`);
      if (claude.doc.mcpServers !== "./mcp.json" && !isPlainObject(claude.doc.mcpServers)) {
        problems.push('.claude-plugin/plugin.json should reference "mcpServers": "./mcp.json"');
      }
    }
  }

  const registry = readJsonObjectFile(path.join(absDir, "server.json"));
  if (registry.exists) {
    if (registry.error) problems.push(`server.json: ${registry.error}`);
    else {
      if (!isNonEmptyString(registry.doc.name) || !REVERSE_DNS_NAME_RE.test(registry.doc.name.trim())) {
        problems.push(`server.json name "${registry.doc.name ?? ""}" is not reverse-DNS`);
      }
      if (isNonEmptyString(registry.doc.description) && registry.doc.description.length > 100) {
        problems.push(`server.json description is ${registry.doc.description.length} characters (MCP Registry allows at most 100)`);
      }
      if (isNonEmptyString(pluginDoc?.version) && registry.doc.version !== pluginDoc.version) {
        problems.push(`server.json version "${registry.doc.version ?? ""}" mismatches plugin.json`);
      }
      const remotes = Array.isArray(registry.doc.remotes) ? registry.doc.remotes : [];
      if (remotes.length === 0) {
        problems.push("server.json missing non-empty remotes array");
      } else {
        const remoteUrls = [];
        for (const remote of remotes) {
          if (!isHttpsUrl(remote?.url)) {
            problems.push("server.json remote entry missing https:// url");
          } else {
            remoteUrls.push(remote.url.trim());
          }
        }
        if (remoteUrls.length > 0) checkUrlParity("server.json", remoteUrls);
      }
    }
  }

  return { problems, hasSiblings: claude.exists || registry.exists };
}

function resolvePluginFile(absDir, rel) {
  if (!isNonEmptyString(rel) || rel !== rel.trim() || path.isAbsolute(rel)) return "";
  const resolved = path.resolve(absDir, rel);
  if (!fs.statSync(resolved, { throwIfNoEntry: false })?.isFile()) return "";
  const realRoot = resolveCanonicalPath(absDir);
  const realFile = resolveCanonicalPath(resolved);
  return realFile.startsWith(realRoot.endsWith(path.sep) ? realRoot : `${realRoot}${path.sep}`) ? realFile : "";
}

function hasKeyDeep(value, keys) {
  if (Array.isArray(value)) return value.some((v) => hasKeyDeep(v, keys));
  return isPlainObject(value) && Object.entries(value).some(([k, v]) => keys.includes(k) || hasKeyDeep(v, keys));
}

function validateOpenAiIcon(absDir, ui, key) {
  const file = resolvePluginFile(absDir, ui[key]);
  if (!file) return `${key} file missing or outside plugin directory (${ui[key] ?? ""})`;
  const ext = path.extname(file).slice(1).toLowerCase();
  if (!["png", "jpg", "jpeg", "webp", "svg"].includes(ext)) return `${key} must be png, jpg, jpeg, webp, or svg`;
  if (fs.statSync(file).size > 5 * 1024 * 1024) return `${key} is larger than 5 MiB`;
  if (ext !== "png") return "";
  const png = Buffer.alloc(24);
  const fd = fs.openSync(file, "r");
  fs.readSync(fd, png, 0, 24, 0);
  fs.closeSync(fd);
  if (png.toString("latin1", 12, 16) !== "IHDR") return `${key} is not a valid PNG`;
  const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)];
  return width !== height || width < 48 ? `${key} must be square and at least 48x48 (found ${width}x${height})` : "";
}

function checkOpenAiListing(absDir, doc, mcpServers) {
  const hasMcpServers = Object.keys(mcpServers).length > 0;
  // OpenAI reads .codex-plugin/plugin.json only when root plugin.json has no extensions.com.openai.
  const codex = doc.extensions?.["com.openai"] ? null : readJsonObjectFile(path.join(absDir, ".codex-plugin", "plugin.json")).doc;
  const openai = codex ? { ...codex.extensions?.["com.openai"], interface: codex.interface } : doc.extensions?.["com.openai"];
  const ui = isPlainObject(openai?.interface) ? openai.interface : {};
  const errors = [];
  const limit = (label, value, max) => {
    if (!isNonEmptyString(value)) errors.push(`missing ${label}`);
    else if (value.length > max) errors.push(`${label} is over ${max} characters`);
  };
  limit("displayName", ui.displayName ?? doc.displayName, 30);
  limit("shortDescription", ui.shortDescription, 30);
  limit("longDescription", ui.longDescription, 4000);
  for (const key of ["developerName", "category"]) if (!isNonEmptyString(ui[key])) errors.push(`missing ${key}`);
  const prompts = [].concat(ui.defaultPrompt ?? []);
  if (prompts.length > 3 || new Set(prompts).size !== prompts.length || prompts.some((p) => !isNonEmptyString(p) || p.length > 128)) {
    errors.push("defaultPrompt must be at most 3 unique strings of at most 128 characters");
  }
  if (hasMcpServers) {
    for (const key of ["websiteURL", "supportURL", "privacyPolicyURL", "termsOfServiceURL"]) {
      if (!isHttpsUrl(ui[key])) errors.push(`${key} must be an https:// URL`);
    }
  }
  const missingIcons = ["logo", "composerIcon"].filter((key) => !isNonEmptyString(ui[key]));
  for (const key of ["logo", "composerIcon", "logoDark", "composerIconDark"].filter((k) => isNonEmptyString(ui[k]))) {
    const problem = validateOpenAiIcon(absDir, ui, key);
    if (problem) errors.push(problem);
  }
  const cases = openai?.review?.test_cases;
  // The OpenAI upload rejects an MCP server without its own auth declaration, and OAuth without explicit endpoints.
  for (const [name, entry] of Object.entries(mcpServers)) {
    const auth = entry?.extensions?.["com.openai"]?.auth;
    if (!isNonEmptyString(auth?.type)) errors.push(`mcp.json server "${name}" missing extensions.com.openai.auth.type`);
    else if (["oauth", "mixed"].includes(auth.type) && !(isHttpsUrl(auth.authorizationUrl) && isHttpsUrl(auth.tokenUrl))) {
      errors.push(`mcp.json server "${name}" OAuth needs https:// authorizationUrl and tokenUrl`);
    }
  }
  if (hasMcpServers && isPlainObject(cases) && Object.keys(cases).length > 0) {
    const [positive, negative] = [cases?.positive, cases?.negative].map((list) => (Array.isArray(list) ? list : []));
    if (positive.length !== 5 || negative.length !== 3) errors.push(`review.test_cases needs exactly 5 positive and 3 negative cases (found ${positive.length} and ${negative.length})`);
    const missing = (list, kind, keys) => list.forEach((c, i) => keys.filter((k) => !isNonEmptyString(c?.[k])).forEach((k) => errors.push(`${kind} test case ${i + 1} missing ${k}`)));
    missing(positive, "positive", ["description", "prompt", "tools_triggered", "expected_behavior"]);
    missing(negative, "negative", ["description", "prompt"]);
  }
  if (hasKeyDeep(openai, ["test_credentials", "reviewer_instructions"])) errors.push("test_credentials and reviewer_instructions are rejected in the package (enter them in the dashboard)");
  const warnings = [];
  if (hasMcpServers && cases === undefined) warnings.push("review.test_cases missing (required before MCP review)");
  if (hasMcpServers && openai?.review?.demo_recording_url !== undefined && !isNonEmptyString(openai.review.demo_recording_url)) warnings.push("Provide a walkthrough URL or omit demo_recording_url and enter it in Review details.");
  if (missingIcons.length > 0) warnings.push(`${missingIcons.join(" and ")} missing (Codex validation needs both, and the dashboard needs a primary icon before submission)`);

  if (errors.length > 0) {
    return makeFinding(
      "plugin-openai-listing",
      "extensions",
      "FAIL",
      "high",
      "OpenAI listing metadata invalid for ChatGPT and Codex submission",
      errors.join("; "),
      "Fix extensions.com.openai in plugin.json and each mcp.json server, then rebuild the ZIP with a bumped version.",
    );
  }
  return warnings.length > 0
    ? makeFinding("plugin-openai-listing", "extensions", "WARN", "medium", "OpenAI listing metadata incomplete for review", warnings.join("; "), "Check the listed fields before submitting.")
    : makeFinding("plugin-openai-listing", "extensions", "PASS", "none", "OpenAI listing metadata valid", "Checked the interface, icons, and review fields supplied in the package.");
}

function checkPluginDirectory(findings, absDir, alreadyCheckedSkillsDir = "") {
  const dirStat = fs.statSync(absDir, { throwIfNoEntry: false });
  if (!dirStat || !dirStat.isDirectory()) {
    findings.push(
      makeFinding("plugin-dir", "extensions", "FAIL", "high", "Plugin directory not found", absDir, `Verify --plugin-dir points to a plugin directory (${absDir}).`),
    );
    return;
  }

  const manifestRes = readJsonObjectFile(path.join(absDir, "plugin.json"));
  const manifestErrors = [];
  const manifestWarnings = [];
  const doc = manifestRes.doc;
  if (!manifestRes.exists || !doc) {
    manifestErrors.push(`plugin.json: ${manifestRes.error}`);
  } else {
    if (typeof doc.name !== "string" || !KEBAB_CASE_RE.test(doc.name)) manifestErrors.push("name must be lowercase kebab-case");
    if (!isNonEmptyString(doc.displayName)) manifestErrors.push("missing displayName");
    else if (RESERVED_BRAND_PREFIX_RE.test(doc.displayName.trim())) manifestErrors.push("displayName cannot start with a host brand name");
    if (typeof doc.version !== "string" || !SEMVER_RE.test(doc.version)) manifestErrors.push("version must be valid semver");
    if (!isNonEmptyString(doc.description)) manifestErrors.push("missing description");

    if (!isNonEmptyString(doc.logo)) manifestErrors.push("missing bundled logo path");
    else if (!resolvePluginFile(absDir, doc.logo)) manifestErrors.push(`logo file missing or outside plugin directory (${doc.logo})`);

    if (doc.suggestedPrompts !== undefined) {
      if (!Array.isArray(doc.suggestedPrompts) || doc.suggestedPrompts.length > 3 || doc.suggestedPrompts.some((p) => !isNonEmptyString(p))) {
        manifestErrors.push("suggestedPrompts must be an array of up to 3 non-empty strings");
      }
    }
    if (doc.$schema === AGENT_PLUGINS_SCHEMA) {
      if ("mcpServers" in doc) manifestWarnings.push('remove root "mcpServers" from Agent Plugins 1.0.0 plugin.json');
      if ("skills" in doc) manifestWarnings.push('remove root "skills" from Agent Plugins 1.0.0 plugin.json');
    }
  }

  findings.push(
    manifestErrors.length > 0
      ? makeFinding(
          "plugin-manifest",
          "extensions",
          "FAIL",
          "high",
          "Plugin manifest incomplete for marketplaces",
          manifestErrors.join("; "),
          "Fix plugin.json metadata and the bundled logo asset.",
        )
      : manifestWarnings.length > 0
        ? makeFinding(
            "plugin-manifest",
            "extensions",
            "WARN",
            "medium",
            "Plugin manifest has strict-validation warnings",
            manifestWarnings.join("; "),
            "Remove root mcpServers and skills fields when using the Agent Plugins 1.0.0 schema so auto-discovery runs cleanly.",
          )
        : makeFinding("plugin-manifest", "extensions", "PASS", "none", "Plugin manifest valid for marketplaces", `Verified ${path.basename(absDir)}/plugin.json.`),
  );

  const mcpJson = readJsonObjectFile(path.join(absDir, "mcp.json"));
  const mcpConfig = readJsonObjectFile(path.join(absDir, "mcp_config.json"));
  const mcpProblems = [];
  const mcpJsonUrls = mcpJson.doc ? collectMcpUrls(mcpJson.doc.mcpServers, "url", mcpProblems, "mcp.json", { requireStreamableType: true }) : [`mcp.json: ${mcpJson.error}`];
  const mcpCfgUrls = mcpConfig.doc ? collectMcpUrls(mcpConfig.doc.mcpServers, "serverUrl", mcpProblems, "mcp_config.json") : [`mcp_config.json: ${mcpConfig.error}`];
  // Without the Agent Plugins mcp $schema, OpenAI reads no MCP server from the bundle.
  if (mcpJson.doc && doc?.$schema === AGENT_PLUGINS_SCHEMA && mcpJson.doc.$schema !== AGENT_PLUGINS_MCP_SCHEMA) {
    mcpProblems.push(`mcp.json missing "$schema": "${AGENT_PLUGINS_MCP_SCHEMA}"`);
  }
  if (mcpJsonUrls.length > 0 && mcpCfgUrls.length > 0) {
    const primarySet = new Set(mcpJsonUrls);
    const cfgSet = new Set(mcpCfgUrls);
    if (primarySet.size !== cfgSet.size || [...cfgSet].some((u) => !primarySet.has(u))) {
      mcpProblems.push("mcp.json and mcp_config.json server URLs differ");
    }
  }

  findings.push(
    mcpProblems.length > 0
      ? makeFinding(
          "plugin-mcp-config",
          "extensions",
          "FAIL",
          "high",
          "Plugin MCP configuration invalid",
          mcpProblems.join("; "),
          'Ship both mcp.json (the Agent Plugins mcp $schema, type "streamable-http") and mcp_config.json (serverUrl) with matching https:// URLs and no plaintext clientSecret.',
        )
      : makeFinding("plugin-mcp-config", "extensions", "PASS", "none", "Plugin MCP configuration valid", "Verified mcp.json and mcp_config.json."),
  );

  if (doc) findings.push(checkOpenAiListing(absDir, doc, isPlainObject(mcpJson.doc?.mcpServers) ? mcpJson.doc.mcpServers : {}));

  if (fs.statSync(path.join(absDir, ".mcp.json"), { throwIfNoEntry: false })?.isFile()) {
    findings.push(
      makeFinding(
        "plugin-claude-mcp",
        "extensions",
        "WARN",
        "medium",
        "Separate root .mcp.json triggers strict Antigravity warnings",
        `${path.basename(absDir)}/.mcp.json is warned by agy plugin validate --strict.`,
        'Remove root .mcp.json and set "mcpServers": "./mcp.json" in .claude-plugin/plugin.json.',
      ),
    );
  }

  const { problems: siblingProblems, hasSiblings } = validateSiblingManifests(absDir, doc, mcpJsonUrls);
  if (siblingProblems.length > 0) {
    findings.push(
      makeFinding(
        "plugin-sibling-manifests",
        "extensions",
        "FAIL",
        "high",
        "Sibling marketplace manifests out of sync",
        siblingProblems.join("; "),
        "Align .claude-plugin/plugin.json and server.json with plugin.json and mcp.json.",
      ),
    );
  } else if (hasSiblings) {
    findings.push(
      makeFinding("plugin-sibling-manifests", "extensions", "PASS", "none", "Sibling marketplace manifests aligned", "Verified Claude and MCP Registry manifests."),
    );
  }

  const pluginSkillsDir = path.join(absDir, "skills");
  if ((!alreadyCheckedSkillsDir || resolveCanonicalPath(alreadyCheckedSkillsDir) !== resolveCanonicalPath(pluginSkillsDir)) && fs.statSync(pluginSkillsDir, { throwIfNoEntry: false })?.isDirectory()) {
    checkSkillsDirectory(findings, pluginSkillsDir, "plugin-skills");
  }
}

/** Audit repository MCP SDK versions, stateless/Origin handlers, built widget HTML, SKILL.md manifests, and plugin bundles. */
export function auditRepoConfig({ repoDir, widgetFiles = [], skillsDir, pluginDir, maxWidgetBytes = DEFAULT_MAX_WIDGET_BYTES } = {}) {
  const findings = [];
  let absRepo = "";
  let repoExists = false;
  if (repoDir) {
    absRepo = path.resolve(repoDir);
    if (!fs.existsSync(absRepo)) {
      findings.push(
        makeFinding("repo-exists", "repo", "FAIL", "high", "Repo path does not exist", absRepo, `Verify --repo points to an existing repository directory (${absRepo}).`),
      );
    } else {
      repoExists = true;
      const tree = scanRepoTree(absRepo);
      checkGoSdks(findings, absRepo, tree.goMods);
      checkNodeSdks(findings, absRepo, tree.packageJsons);
      checkServerSourcePatterns(findings, absRepo, tree.sourceFiles, tree.staticWellKnownFiles);
    }
  }

  if (widgetFiles.length > 0) {
    const usedWidgetKeys = new Set();
    for (const file of widgetFiles) {
      const absFile = path.resolve(file);
      const base = path.basename(absFile);
      const key = usedWidgetKeys.has(base) ? `${path.basename(path.dirname(absFile))}-${base}` : base;
      usedWidgetKeys.add(base);
      let html;
      try {
        html = fs.readFileSync(absFile, "utf8");
      } catch {
        findings.push(
          makeFinding(
            `widget-file-${key}`,
            "ui",
            "FAIL",
            "high",
            "Widget HTML file missing or not a file",
            absFile,
            `Build the widget bundle or pass a valid HTML file path to --widget-file (${absFile}).`,
          ),
        );
        continue;
      }
      inspectWidgetHtml(findings, { html, key, maxWidgetBytes });
    }
  } else if (repoExists) {
    for (const widget of discoverBuiltWidgets(absRepo)) {
      inspectWidgetHtml(findings, { html: widget.html, key: widget.rel, maxWidgetBytes });
    }
  }

  const resolvedSkillsDir = skillsDir ? path.resolve(skillsDir) : "";
  if (resolvedSkillsDir) checkSkillsDirectory(findings, resolvedSkillsDir);
  if (pluginDir) checkPluginDirectory(findings, path.resolve(pluginDir), resolvedSkillsDir);
  return findings;
}

function resolveLiveTargets(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || "").trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  const baseUrl = parsed.origin;
  const trimmedPath = parsed.pathname.replace(/\/+$/, "");
  const mcpPath = trimmedPath === "" ? "/mcp" : trimmedPath;
  return { baseUrl, mcpPath, mcpUrl: `${baseUrl}${mcpPath}` };
}

async function fetchProbe(url, { method = "GET", headers = {}, body, timeoutMs = DEFAULT_TIMEOUT_MS, readBody = true, maxBodyBytes } = {}) {
  const startedAt = performance.now();
  try {
    const res = await fetch(url, {
      method,
      headers,
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
    let text = "";
    let bytes;
    if (maxBodyBytes && (readBody || res.status === 200) && res.body) {
      bytes = 0;
      const reader = res.body.getReader();
      const decoder = readBody ? new TextDecoder() : null;
      while (bytes <= maxBodyBytes) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (decoder && bytes <= maxBodyBytes) text += decoder.decode(value, { stream: true });
      }
      if (bytes > maxBodyBytes) {
        await reader.cancel();
        text = "";
      } else if (decoder) {
        text += decoder.decode();
      }
    } else if (readBody) {
      text = await res.text();
    } else if (res.body) {
      await res.body.cancel().catch(() => {});
    }
    return {
      ok: true,
      status: res.status,
      headers: res.headers,
      text,
      bytes,
      durationMs: Math.round(performance.now() - startedAt),
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      headers: new Headers(),
      text: "",
      durationMs: Math.round(performance.now() - startedAt),
      error: err?.message || String(err),
    };
  }
}

function sendDuplicateOriginProbe(mcpUrl, origins, timeoutMs = DEFAULT_TIMEOUT_MS) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    try {
      const parsed = new URL(mcpUrl);
      const transport = parsed.protocol === "https:" ? https : http;
      const req = transport.request(
        parsed,
        {
          method: "POST",
          agent: false,
          signal: AbortSignal.timeout(timeoutMs),
          headers: {
            Origin: origins,
            "Content-Type": "application/json",
            Accept: "application/json, text/event-stream",
            "Content-Length": String(Buffer.byteLength(DISCOVER_RPC_BODY)),
            Connection: "close",
          },
        },
        (res) => {
          res.resume();
          res.on("end", () => finish({ ok: true, status: res.statusCode || 0, headers: res.headers }));
          res.on("close", () => finish({ ok: true, status: res.statusCode || 0, headers: res.headers }));
          res.on("error", (err) => finish({ ok: false, status: 0, error: err?.message || String(err) }));
        },
      );
      req.on("error", (err) => finish({ ok: false, status: 0, error: err?.message || String(err) }));
      req.end(DISCOVER_RPC_BODY);
    } catch (err) {
      finish({ ok: false, status: 0, error: err?.message || String(err) });
    }
  });
}

function parseJsonObject(res) {
  try {
    const parsed = JSON.parse(String(res.text || "").replace(/^\uFEFF/, ""));
    return isPlainObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function isNonEmptyString(val) {
  return typeof val === "string" && val.trim().length > 0;
}

function isHttpsUrl(val) {
  return isNonEmptyString(val) && /^https:\/\//i.test(val.trim());
}

async function probeMcpAuthMethods(mcpUrl, timeoutMs) {
  const results = await Promise.all([
    fetchProbe(mcpUrl, { method: "GET", headers: { Accept: "application/json, text/event-stream" }, timeoutMs, readBody: false }).then((r) => ({
      method: "GET",
      r,
    })),
    fetchProbe(mcpUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      body: DISCOVER_RPC_BODY,
      timeoutMs,
      readBody: false,
    }).then((r) => ({ method: "POST", r })),
    fetchProbe(mcpUrl, { method: "DELETE", headers: { Accept: "application/json, text/event-stream" }, timeoutMs, readBody: false }).then((r) => ({
      method: "DELETE",
      r,
    })),
  ]);

  const problems = [];
  for (const { method, r } of results) {
    if (!r.ok) {
      problems.push(`${method}: request failed (${r.error})`);
      continue;
    }
    if (r.status !== 401) {
      problems.push(`${method}: returned ${r.status} instead of 401`);
      continue;
    }
    const wwwAuth = r.headers.get("www-authenticate") || "";
    if (!/\bbearer\b/i.test(wwwAuth)) {
      problems.push(`${method}: 401 WWW-Authenticate missing Bearer`);
    } else if (!/\bresource_metadata=/i.test(wwwAuth)) {
      problems.push(`${method}: 401 WWW-Authenticate missing resource_metadata`);
    }
  }

  return problems.length === 0
    ? makeFinding("live-mcp-auth-methods", "live", "PASS", "none", "Unauthenticated MCP verb enforcement", `GET, POST, and DELETE on ${mcpUrl} return 401 with Bearer resource_metadata.`)
    : makeFinding(
        "live-mcp-auth-methods",
        "live",
        "FAIL",
        "high",
        "Unauthenticated MCP requests mishandled",
        `${mcpUrl}: ${problems.join("; ")}.`,
        "Mount bearer auth middleware ahead of GET, POST, and DELETE on /mcp returning 401 with WWW-Authenticate: Bearer resource_metadata=\"...\".",
      );
}

// MCP 2026-07-28 Streamable HTTP, Standard Request Headers and Value Encoding.
const NAME_PARAM = { "tools/call": "name", "prompts/get": "name", "resources/read": "uri" };

function mcpNameHeader(method, params) {
  const value = params?.[NAME_PARAM[method]];
  if (typeof value !== "string") return {};
  const plain = /^[\x21-\x7e]([\x20-\x7e]*[\x21-\x7e])?$/.test(value) && !/^=\?base64\?.*\?=$/.test(value);
  return { "Mcp-Name": plain ? value : `=?base64?${Buffer.from(value).toString("base64")}?=` };
}

async function rpcCall(
  mcpUrl,
  { token, timeoutMs, method, params = {}, version = STATELESS_VERSION, includeRawText = false },
) {
  const maxBodyBytes = method === "initialize" || method === "server/discover" ? MAX_DISCOVERY_BYTES : method === "tools/call" ? 512 * 1024 : undefined;
  const res = await fetchProbe(mcpUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": version,
      "Mcp-Method": method,
      ...mcpNameHeader(method, params),
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method,
      params: {
        ...params,
        _meta: {
          "io.modelcontextprotocol/protocolVersion": version,
          "io.modelcontextprotocol/clientInfo": { name: "audit-remote-mcp", version: "1" },
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    }),
    timeoutMs,
    maxBodyBytes,
  });
  const rawText = String(res.text || "");
  const sseFrames = !res.headers.get("content-type")?.includes("text/event-stream") ? [] : [...rawText.matchAll(/^data:\s*(\{.*\})\s*$/gm)]
    .map((m) => parseJsonObject({ text: m[1] }))
    .filter(Boolean);
  const payload = sseFrames.length
    ? (sseFrames.findLast((frame) => frame.id === 1 && ("result" in frame || "error" in frame)) ?? sseFrames.at(-1))
    : parseJsonObject({ text: rawText });
  const oversized = res.bytes > maxBodyBytes;
  const failure = oversized
    ? `MCP response exceeds ${maxBodyBytes} bytes`
    : res.error || payload?.error?.message || `HTTP ${res.status}`;
  const sanitize = (text) => {
    const str = String(text ?? "");
    return token ? str.replaceAll(token, "[token]") : str;
  };
  return {
    ok: Boolean(res.ok),
    oversized,
    status: res.status || 0,
    durationMs: res.durationMs || 0,
    result: payload && "result" in payload ? payload.result : undefined,
    rpcError: isPlainObject(payload?.error) ? payload.error : null,
    ...(includeRawText ? { rawText: sanitize(rawText) } : {}),
    failure: sanitize(failure),
  };
}

function findFirstSchemaPortabilityIssue(schema, schemaPath = "$") {
  if (!isPlainObject(schema)) {
    return `${schemaPath}: schema node must be a JSON object`;
  }
  if (schemaPath === "$") {
    if (schema.type !== "object") {
      return `${schemaPath}: root inputSchema must have type "object"`;
    }
  } else if (Array.isArray(schema.type)) {
    return `${schemaPath}.type: union type arrays are not portable`;
  } else if (typeof schema.type !== "string" || !VALID_JSON_SCHEMA_TYPES.has(schema.type)) {
    return `${schemaPath}.type: must be a single JSON Schema type string`;
  } else if (
    schema.type === "object" &&
    (!isPlainObject(schema.properties) || Object.keys(schema.properties).length === 0)
  ) {
    return `${schemaPath}: nested object schema must define non-empty properties`;
  }

  for (const kw of UNPORTABLE_SCHEMA_KEYWORDS) {
    if (schema[kw] !== undefined) {
      return `${schemaPath}: unsupported keyword "${kw}"`;
    }
  }
  if (schema.enum !== undefined) {
    if (schema.type !== "string") {
      return `${schemaPath}.enum: only allowed on string properties`;
    }
    if (!Array.isArray(schema.enum) || schema.enum.length === 0) {
      return `${schemaPath}.enum: must be a non-empty array`;
    }
    if (schema.enum.some((v) => typeof v !== "string" || v === "")) {
      return `${schemaPath}.enum: entries must be non-empty strings`;
    }
  }
  if (schema.additionalProperties !== undefined && schema.additionalProperties !== false) {
    return `${schemaPath}.additionalProperties: must be false when set`;
  }
  if (schema.required !== undefined) {
    if (!Array.isArray(schema.required) || !schema.required.every((k) => typeof k === "string")) {
      return `${schemaPath}.required: must be an array of strings`;
    }
    for (const reqKey of schema.required) {
      if (!isPlainObject(schema.properties) || !Object.hasOwn(schema.properties, reqKey)) {
        return `${schemaPath}.required: "${reqKey}" missing from properties`;
      }
    }
  }
  if (schema.type === "array") {
    if (schema.items === undefined) {
      return `${schemaPath}: array schema must define items`;
    }
    const itemIssue = findFirstSchemaPortabilityIssue(schema.items, `${schemaPath}.items`);
    if (itemIssue) return itemIssue;
  }
  if (schema.properties !== undefined) {
    if (!isPlainObject(schema.properties)) {
      return `${schemaPath}.properties: must be an object`;
    }
    for (const [propName, propSchema] of Object.entries(schema.properties)) {
      const propIssue = findFirstSchemaPortabilityIssue(propSchema, `${schemaPath}.properties.${propName}`);
      if (propIssue) return propIssue;
    }
  }
  return "";
}

function hasLeakyDetailInValue(value) {
  if (typeof value === "string") {
    return LEAKY_ERROR_CI_RE.test(value) || LEAKY_ERROR_CS_RE.test(value);
  }
  if (Array.isArray(value)) {
    return value.some(hasLeakyDetailInValue);
  }
  if (isPlainObject(value)) {
    return Object.values(value).some(hasLeakyDetailInValue);
  }
  return false;
}

function extractErrorText(res) {
  if (isNonEmptyString(res.rpcError?.message)) {
    return res.rpcError.message;
  }
  const content = Array.isArray(res.result?.content) ? res.result.content : [];
  return content
    .filter((item) => item?.type === "text" && isNonEmptyString(item.text))
    .map((item) => item.text)
    .join(" ");
}

function inspectErrorProbe(label, res) {
  // MCP 2026-07-28 tools.mdx Error Handling: unknown tool is a JSON-RPC protocol error (-32602), and
  // Streamable HTTP sets no status for it. A 400 carrying that error is compliant, except -32020
  // HeaderMismatch (Server Validation), which means our probe is wrong.
  const rpcErrorBody = res.status === 400 && res.rpcError && res.rpcError.code !== -32020;
  if (!res.ok || ((res.status < 200 || res.status >= 300) && !rpcErrorBody)) {
    return `${label} returned ${res.status ? `HTTP ${res.status}` : res.failure} instead of a JSON-RPC reply`;
  }
  if (res.rpcError && res.result !== undefined) {
    return `${label} returned both JSON-RPC result and error`;
  }
  if (hasLeakyDetailInValue(res.rpcError) || hasLeakyDetailInValue(res.result) || hasLeakyDetailInValue(res.rawText)) {
    return `${label} leaked internal detail (stack trace, SQL, path, or HTML)`;
  }
  if (res.result !== undefined && !isPlainObject(res.result)) {
    return `${label} returned non-object JSON-RPC result`;
  }
  const text = extractErrorText(res);
  const cleanRpcError = isNonEmptyString(res.rpcError?.message);
  const cleanToolError = res.result?.isError === true && isNonEmptyString(text);
  const cleanProtocolChallenge =
    res.result?.resultType === "input_required" || res.result?.meta?.["mcp/www_authenticate"] !== undefined;
  if (cleanRpcError || cleanToolError || cleanProtocolChallenge) return "";
  if (res.result && !res.result.isError) {
    return `${label} succeeded instead of returning an error`;
  }
  return `${label} returned an empty or malformed error response`;
}

async function probeToolErrorContract(call, tools) {
  const probes = [
    call("tools/call", { name: "__audit_nonexistent_tool__", arguments: {} }, STATELESS_VERSION, true).then((res) =>
      inspectErrorProbe('unknown tool "__audit_nonexistent_tool__"', res),
    ),
  ];
  const readOnlyWithRequired = tools.find(
    (t) =>
      isNonEmptyString(t.name) &&
      t.annotations?.readOnlyHint === true &&
      t.annotations?.destructiveHint !== true &&
      Array.isArray(t.inputSchema?.required) &&
      t.inputSchema.required.length > 0,
  );
  if (readOnlyWithRequired) {
    probes.push(
      call("tools/call", { name: readOnlyWithRequired.name, arguments: {} }, STATELESS_VERSION, true).then((res) =>
        inspectErrorProbe(`read-only tool "${readOnlyWithRequired.name}" with missing required args`, res),
      ),
    );
  }
  const problems = await Promise.all(probes);
  return toolFinding("live-tools-error-contract", "Tool error responses and sanitization", problems, {
    status: "FAIL",
    severity: "high",
    action: "Return HTTP 2xx JSON-RPC errors or MCP call results with isError: true and concise non-empty guidance without stack traces, SQL, local paths, or HTML.",
  });
}

const PAGE_KEYS = [
  ["cursor", "next_cursor"], ["cursor", "nextCursor"],
  ["offset", "next_offset"], ["offset", "nextOffset"],
  ["page_token", "next_page_token"], ["pageToken", "nextPageToken"],
];

function isRowId(value) {
  return isNonEmptyString(value) || Number.isFinite(value);
}

function isPageCase(c) {
  return isPlainObject(c) &&
    [c.tool, c.items, c.input, c.next].every(isNonEmptyString) &&
    (c.args === undefined || isPlainObject(c.args)) &&
    (c.id === undefined || isNonEmptyString(c.id)) &&
    (c.expectedIds === undefined || (Array.isArray(c.expectedIds) && c.expectedIds.every(isRowId)));
}

function pageBody(result) {
  if (isPlainObject(result?.structuredContent)) return result.structuredContent;
  const blocks = result?.content;
  return Array.isArray(blocks) && blocks.length === 1 && blocks[0]?.type === "text" ? parseJsonObject(blocks[0]) : null;
}

function failedPage(response) {
  return !response.ok || response.status < 200 || response.status >= 300 || response.rpcError ||
    !isPlainObject(response.result) || response.result.isError;
}

function numericOffset(properties, input) {
  return /offset$/i.test(input) && properties[input]?.type !== "string";
}

// A fixture selects one collection when a response pages multiple lists independently.
async function walkPages(call, tool, args, first, fixture) {
  const body = pageBody(first.result);
  const properties = tool.inputSchema?.properties ?? {};
  const more = (data) => data?.has_more === true || data?.hasMore === true;
  let { items, input, next } = fixture ?? {};
  if (!fixture) {
    if (failedPage(first) || body?.has_more === false || body?.hasMore === false) return null;
    const arrays = Object.keys(body ?? {}).filter((k) => Array.isArray(body[k]));
    if (arrays.length !== 1) return null;
    const declared = PAGE_KEYS.filter(([key]) => Object.hasOwn(properties, key));
    const keys = declared.filter(([, field]) => body[field] != null && body[field] !== "");
    if (declared.length && !keys.length && more(body)) return "reports more rows without a usable continuation";
    if (keys.length !== 1) return null;
    [items] = arrays;
    [input, next] = keys[0];
  }
  const tokens = new Set(Object.hasOwn(args, input) ? [args[input]] : []);
  const ids = new Set();
  const expected = fixture?.expectedIds;
  let response = first;
  let offset = args[input] ?? 0;
  const limit = fixture ? 20 : 4;
  for (let page = 1; page <= limit; page++) {
    if (response.oversized) return `page ${page} exceeds the result cap`;
    if (failedPage(response)) return `failed on page ${page}`;
    if (page > 1 && JSON.stringify(response.result ?? null).length > MAX_TOOL_RESULT_CHARS) return `page ${page} exceeds the result cap`;
    const data = page === 1 ? body : pageBody(response.result);
    const rows = data?.[items];
    if (!Array.isArray(rows)) return `missing collection on page ${page}`;
    for (const row of rows) {
      const id = row?.[fixture?.id ?? "id"];
      if (!isRowId(id)) {
        if (expected || fixture?.id) return `missing row ID on page ${page}`;
        continue;
      }
      if (ids.has(id)) return `repeated row ID on page ${page}`;
      if (expected && expected[ids.size] !== id) return `unexpected row order or membership on page ${page}`;
      ids.add(id);
    }
    const value = data[next];
    if (value == null || value === "" || data.has_more === false || data.hasMore === false) {
      if (more(data)) return "reports more rows without a continuation";
      if (expected && ids.size !== expected.length) return "ended before all expected rows arrived";
      return page === 1 && !expected ? null : "";
    }
    if (!isNonEmptyString(value) && !Number.isSafeInteger(value)) return "invalid continuation";
    if (tokens.has(value)) return "repeated continuation";
    if (numericOffset(properties, input) && (!Number.isSafeInteger(value) || value <= offset)) return "offset did not advance";
    if (page === limit) return fixture ? "fixture exceeded the page budget" : null;
    tokens.add(value);
    offset = value;
    response = await call("tools/call", { name: tool.name, arguments: { ...args, [input]: value } });
  }
}

function hasToolView(t) {
  return isNonEmptyString(t._meta?.ui?.resourceUri) || isNonEmptyString(t._meta?.["ui/resourceUri"]);
}

async function probeReadToolPayloads(call, tools, pageCases) {
  const reads = tools.filter((t) =>
    isNonEmptyString(t.name) &&
    t.annotations?.readOnlyHint === true &&
    t.annotations?.destructiveHint !== true &&
    t.annotations?.openWorldHint === false &&
    !hasToolView(t),
  );
  const probes = reads.filter((t) => !t.inputSchema?.required?.length)
    .slice(0, MAX_PAYLOAD_PROBES).map((t) => {
      const max = t.inputSchema?.properties?.limit?.maximum;
      return { tool: t.name, args: Number.isFinite(max) ? { limit: max } : {} };
    });
  const firstPages = [];
  const run = async (probe) => {
    const tool = reads.find((t) => t.name === probe.tool);
    const args = probe.args ?? {};
    const properties = tool?.inputSchema?.properties ?? {};
    const label = probe.items ? `${probe.tool}.${probe.items}` : probe.tool;
    if (!tool) return { pagination: label + " is missing or ineligible for read probes", failed: true };
    if (probe.items && !Object.hasOwn(properties, probe.input)) {
      return { pagination: label + " does not declare the configured page input", failed: true };
    }
    if (probe.items && numericOffset(properties, probe.input) && Object.hasOwn(args, probe.input) && !Number.isSafeInteger(args[probe.input])) {
      return { pagination: label + " needs an integer offset", failed: true };
    }
    const params = { name: tool.name, arguments: args };
    const cached = firstPages.find((entry) => isDeepStrictEqual(entry.params, params));
    const request = cached?.request ?? call("tools/call", params);
    if (!cached) firstPages.push({ params, request });
    const res = await request;
    const chars = JSON.stringify(res.result ?? null).length;
    let size = "";
    if (res.oversized) size = `${tool.name} exceeded the response byte limit`;
    else if ((res.result?.isError || res.rpcError) && /too (?:large|big)|smaller (?:page|limit)/i.test(extractErrorText(res))) {
      size = probe.items ? `${label} fails as too large at the configured page size` : `${tool.name} fails as too large at its default or maximum page`;
    } else if (chars > MAX_TOOL_RESULT_CHARS) size = `${tool.name} returned ${chars} chars, over the ${MAX_TOOL_RESULT_CHARS} char cap`;
    if (size) return { size, pagination: probe.items ? size : null, failed: Boolean(probe.items) };
    if (!probe.items && pageCases.some((c) => c.tool === tool.name)) return { size, pagination: null };
    const issue = await walkPages(call, tool, args, res, probe.items ? probe : undefined);
    return { size, pagination: issue && `${label} ${issue}`, failed: Boolean(probe.items && issue) };
  };
  const results = [];
  const pending = [...probes, ...pageCases];
  while (pending.length) results.push(...await Promise.all(pending.splice(0, 3).map(run)));
  const pages = [...new Set(results.map((r) => r.pagination).filter((v) => v !== null))];
  const failed = results.some((r) => r.failed);
  return [
    toolFinding("live-tools-read-payload", "Read tool result size", [...new Set(results.map((r) => r.size))], {
      severity: "medium",
      action: "Trim oversized replies and return a continuation for the first omitted row.",
    }),
    pages.length
      ? toolFinding("live-tools-pagination", "Read tool pagination", pages, {
          status: failed ? "FAIL" : "WARN",
          severity: failed ? "high" : "medium",
          action: "Preserve filters, advance past returned rows and verify the full ordered result against seeded IDs.",
        })
      : makeFinding("live-tools-pagination", "live", "SKIP", "none", "Read tool pagination", "No unambiguous walk completed within the sample budget. Supply --page-cases with seeded data."),
  ];
}

function toolFinding(id, title, problems, { status = "WARN", severity = "low", action }) {
  const found = problems.filter(Boolean);
  return found.length
    ? makeFinding(id, "live", status, severity, title, `${found.join("; ")}.`, action)
    : makeFinding(id, "live", "PASS", "none", title, "No issues found.");
}

function listTools(label, tools, formatItem = (t) => String(t.name)) {
  if (!tools.length) return "";
  const shown = tools.slice(0, 5).map(formatItem).join(", ");
  return `${label}: ${shown}${tools.length > 5 ? ` (+${tools.length - 5} more)` : ""}`;
}

function isOpaqueIdProp(name, schema) {
  const key = String(name || "").trim();
  if (OPAQUE_ID_PROP_RE.test(key) || OPAQUE_ID_SUFFIX_RE.test(key) || OPAQUE_ID_CAMEL_SUFFIX_RE.test(key)) {
    return true;
  }
  return schema?.format === "uuid" || (schema?.type === "array" && schema?.items?.format === "uuid");
}

function isHumanReadableContextProp(name, schema) {
  if (!isPlainObject(schema) || isOpaqueIdProp(name, schema)) return false;
  const target = schema.type === "array" ? schema.items : schema;
  return isPlainObject(target) && target.type === "string" && !Array.isArray(target.enum);
}

function hasOpaqueOnlyConfirmInputs(tool) {
  if (tool.annotations?.readOnlyHint === true) return false;
  if (tool.annotations?.destructiveHint !== true && tool.annotations?.openWorldHint !== true) return false;
  const props = tool.inputSchema?.properties;
  if (!isPlainObject(props)) return false;
  let hasIdParam = false;
  for (const [name, schema] of Object.entries(props)) {
    if (isHumanReadableContextProp(name, schema)) return false;
    if (!hasIdParam && isOpaqueIdProp(name, schema)) hasIdParam = true;
  }
  return hasIdParam;
}

function checkToolSurface(tools, instructions) {
  const bytes = Buffer.byteLength(JSON.stringify(tools));
  const noAnnotations = tools.filter((t) => !isPlainObject(t.annotations));
  const contradictory = tools.filter((t) => t.annotations?.readOnlyHint === true && t.annotations?.destructiveHint === true);
  const noTitle = tools.filter((t) => !isNonEmptyString(t.title));
  const noAnnotationTitle = tools.filter((t) => isPlainObject(t.annotations) && !isNonEmptyString(t.annotations.title));
  const shortDescription = tools.filter((t) => String(t.description || "").split(/\s+/).filter(Boolean).length < MIN_DESCRIPTION_WORDS);
  const firstParagraph = String(instructions || "").trim().split(/\r?\n\s*\r?\n/)[0];
  const withView = tools.filter(hasToolView);
  const dataViews = withView.filter((t) =>
    String(t.name).replace(/([a-z\d])([A-Z])/g, "$1_$2").toLowerCase().split(/[^a-z\d]+/).some((w) => DATA_TOOL_WORDS.has(w)),
  );
  const fieldWipe = tools.filter((t) => {
    if (t.annotations?.readOnlyHint === true) return false;
    const props = Object.keys(t.inputSchema?.properties ?? {});
    return props.length >= 4 && props.every((p) => [].concat(t.inputSchema.required ?? []).includes(p));
  });
  const opaqueConfirmTools = tools.filter(hasOpaqueOnlyConfirmInputs);

  const nonPortableSchemas = [];
  for (const tool of tools) {
    const issue = findFirstSchemaPortabilityIssue(tool.inputSchema);
    if (issue) {
      nonPortableSchemas.push(`${String(tool.name)} (${issue})`);
    }
  }

  return [
    toolFinding(
      "live-tools-annotations",
      "Tool annotations",
      [listTools("missing annotations", noAnnotations), listTools("readOnlyHint and destructiveHint both true", contradictory)],
      { status: "FAIL", severity: "high", action: "Set annotations on every tool and never mark one both readOnlyHint and destructiveHint." },
    ),
    toolFinding(
      "live-tools-schema-portability",
      "Tool input schema cross-host portability",
      [listTools("non-portable schemas", nonPortableSchemas, String)],
      {
        status: "FAIL",
        severity: "high",
        action:
          "Keep root inputSchema as an object without additionalProperties: true, $ref/$defs/combinators/const/type unions/non-string or empty enums, type every property and nested object/array item, and keep required aligned with properties.",
      },
    ),
    toolFinding(
      "live-tools-size",
      "tools/list size and count",
      [
        bytes > MAX_TOOLS_LIST_BYTES && `tools/list is ${(bytes / 1024).toFixed(1)} KB (limit ${MAX_TOOLS_LIST_BYTES / 1024} KB)`,
        tools.length > MAX_TOOLS && `${tools.length} tools (limit ${MAX_TOOLS})`,
      ],
      { action: "Merge fine-grained tools into workflow tools and trim schemas so hosts keep a compact catalog." },
    ),
    toolFinding(
      "live-tools-metadata",
      "Tool titles, descriptions, and instructions",
      [
        listTools("missing title", noTitle),
        listTools("missing annotations.title", noAnnotationTitle),
        listTools(`description under ${MIN_DESCRIPTION_WORDS} words`, shortDescription),
        firstParagraph.length > MAX_INSTRUCTIONS_PARAGRAPH_CHARS && `first paragraph of instructions is ${firstParagraph.length} chars (limit ${MAX_INSTRUCTIONS_PARAGRAPH_CHARS})`,
      ],
      { action: "Give every tool a title, repeat it in annotations.title for the Claude Directory listing, and write a description that says what it does and when to use it. Keep the first instructions paragraph short." },
    ),
    toolFinding(
      "live-tools-ui-meta",
      "MCP App views on tools",
      [
        withView.length > 2 && listTools(`${withView.length} tools carry _meta.ui.resourceUri`, withView),
        listTools("data tools carry a view", dataViews),
      ],
      { severity: "medium", action: "Attach _meta.ui.resourceUri only to explicit show or open tools. Let the view page and mutate through callServerTool against data tools without a view." },
    ),
    toolFinding(
      "live-tools-required-schema",
      "Write tool required fields",
      [listTools("every property is required on", fieldWipe)],
      { severity: "medium", action: "Mark only truly required fields as required and treat absent keys as unchanged in write handlers so clients cannot wipe fields with empty strings." },
    ),
    toolFinding(
      "live-tools-confirmation-context",
      "Confirmation context on destructive and open-world tools",
      [listTools("opaque ID-only arguments (no human-readable target label)", opaqueConfirmTools)],
      {
        severity: "medium",
        action:
          "Add an optional human-readable context parameter (such as title, name, or summary) alongside opaque IDs so client approval prompts show what is affected, instruct the model to name the target in chat before calling, and resolve the authoritative stored record server-side into the message, and into the confirm field description if it has one, during MCP form elicitation.",
      },
    ),
  ];
}

async function probeToolSurface(mcpUrl, token, timeoutMs, pageCases) {
  const call = (method, params, version, includeRawText = false) =>
    rpcCall(mcpUrl, { token, timeoutMs, method, params, version, includeRawText });
  const initialize = call("initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "audit-remote-mcp", version: "1" } }, "2025-11-25");
  const discovered = await call("server/discover");
  const discovery = discovered.result ?? (await initialize).result;
  const iconProbePromise = initialize.then((initialized) => probeServerInfoIcons(mcpUrl, timeoutMs, discovered, initialized));
  const tools = [];
  let cursor;
  for (let page = 0; page < MAX_TOOL_PAGES; page++) {
    const res = await call("tools/list", cursor ? { cursor } : {});
    if (!Array.isArray(res.result?.tools)) {
      const iconProbe = await iconProbePromise;
      return {
        findings: [
          makeFinding("live-tools-list", "live", "FAIL", "high", "Authenticated tools/list failed", `${mcpUrl}: ${res.failure}`, "Verify the bearer token is valid for this resource and that tools/list answers stateless 2026-07-28 JSON-RPC."),
          iconProbe.finding,
        ],
        iconChecks: iconProbe.checks,
      };
    }
    for (const t of res.result.tools) if (isPlainObject(t)) tools.push(t);
    cursor = res.result.nextCursor;
    if (!cursor) break;
  }
  const iconProbe = await iconProbePromise;
  return {
    findings: [
      makeFinding("live-tools-list", "live", "PASS", "none", "Authenticated tools/list succeeded", `${tools.length} tools listed from ${mcpUrl}.`),
      ...checkToolSurface(tools, discovery?.instructions),
      await probeToolErrorContract(call, tools),
      ...await probeReadToolPayloads(call, tools, pageCases),
      iconProbe.finding,
    ],
    iconChecks: iconProbe.checks,
  };
}

async function probeOriginGuard(baseUrl, mcpUrl, timeoutMs) {
  const postOpts = {
    method: "POST",
    body: DISCOVER_RPC_BODY,
    timeoutMs,
    readBody: false,
  };
  const [evilRes, nullRes, dupRes] = await Promise.all([
    fetchProbe(mcpUrl, { ...postOpts, headers: { Origin: "https://evil.example", "Content-Type": "application/json" } }),
    fetchProbe(mcpUrl, { ...postOpts, headers: { Origin: "null", "Content-Type": "application/json" } }),
    sendDuplicateOriginProbe(mcpUrl, [baseUrl, "https://evil.example"], timeoutMs),
  ]);

  const highFailures = [];
  if (!evilRes.ok || evilRes.status !== 403) {
    highFailures.push(`Origin: https://evil.example returned ${evilRes.ok ? evilRes.status : evilRes.error}`);
  }
  if (!nullRes.ok || nullRes.status !== 403) {
    highFailures.push(`Origin: null returned ${nullRes.ok ? nullRes.status : nullRes.error}`);
  }

  if (highFailures.length > 0) {
    if (!dupRes.ok || dupRes.status !== 403) {
      highFailures.push(`duplicate Origin returned ${dupRes.ok ? dupRes.status : dupRes.error}`);
    }
    return makeFinding(
      "live-origin-guard",
      "live",
      "FAIL",
      "high",
      "Untrusted Origin header not rejected with 403",
      `${mcpUrl}: ${highFailures.join("; ")}.`,
      "Validate Origin against an exact allowlist before bearer auth and return HTTP 403 for untrusted, null, or repeated Origin headers.",
    );
  }

  if (!dupRes.ok || dupRes.status !== 403) {
    return makeFinding(
      "live-origin-guard",
      "live",
      "WARN",
      "medium",
      "Repeated Origin headers not rejected with 403",
      `${mcpUrl}: duplicate Origin headers returned ${dupRes.ok ? dupRes.status : dupRes.error} instead of 403.`,
      "Inspect all Origin header values (e.g., Go r.Header.Values(\"Origin\") instead of Header.Get(\"Origin\")) and reject requests with >1 Origin header with 403.",
    );
  }

  return makeFinding("live-origin-guard", "live", "PASS", "none", "Origin guard rejects untrusted headers", `Rejected evil, null, and duplicate Origin headers with 403 on ${mcpUrl}.`);
}

async function probePrm(baseUrl, mcpPath, timeoutMs) {
  const urls = [
    `${baseUrl}/.well-known/oauth-protected-resource`,
    `${baseUrl}/.well-known/oauth-protected-resource/`,
    `${baseUrl}/.well-known/oauth-protected-resource${mcpPath}`,
  ];
  const responses = await Promise.all(urls.map(async (u) => ({ url: u, res: await fetchProbe(u, { timeoutMs }) })));

  const coreProblems = [];
  const metaWarnings = new Set();
  for (const { url, res } of responses) {
    if (!res.ok) {
      coreProblems.push(`${url}: request failed (${res.error})`);
      continue;
    }
    if (res.status !== 200) {
      coreProblems.push(`${url}: HTTP ${res.status}`);
      continue;
    }
    const doc = parseJsonObject(res);
    if (!doc) {
      coreProblems.push(`${url}: invalid JSON object`);
      continue;
    }
    const missing = [];
    if (!isNonEmptyString(doc.resource)) missing.push("resource");
    if (!Array.isArray(doc.authorization_servers) || doc.authorization_servers.length === 0) missing.push("authorization_servers");
    if (!Array.isArray(doc.bearer_methods_supported) || !doc.bearer_methods_supported.includes("header")) {
      missing.push('bearer_methods_supported["header"]');
    }
    if (missing.length > 0) {
      coreProblems.push(`${url}: missing ${missing.join(", ")}`);
      continue;
    }
    if (!isNonEmptyString(doc.resource_policy_uri)) metaWarnings.add("resource_policy_uri");
    if (!isNonEmptyString(doc.resource_documentation)) metaWarnings.add("resource_documentation");
  }

  if (coreProblems.length > 0) {
    return makeFinding(
      "live-prm",
      "live",
      "FAIL",
      "high",
      "Protected resource metadata invalid or missing",
      coreProblems.join("; "),
      `Serve valid RFC 9728 JSON (with resource, authorization_servers, and bearer_methods_supported: ["header"]) at ${urls.join(", ")}.`,
    );
  }
  if (metaWarnings.size > 0) {
    const missing = [...metaWarnings].sort().join(" and ");
    return makeFinding(
      "live-prm",
      "live",
      "WARN",
      "low",
      "Protected resource metadata omits policy or docs URL",
      `PRM endpoints responded 200 but lack ${missing}.`,
      `Add ${missing} to RFC 9728 protected resource metadata for host consent screens.`,
    );
  }
  return makeFinding("live-prm", "live", "PASS", "none", "Protected resource metadata valid", `Verified all 3 RFC 9728 PRM paths under ${baseUrl}.`);
}

function validRegistrationEndpoint(value, baseUrl) {
  if (typeof value !== "string" || !/^https?:\/\/[^/\\\s]/i.test(value) || /[\s#\\]/.test(value)) return false;
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  if (url.username || url.password) return false;
  return url.protocol === "https:" || (url.origin === baseUrl && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
}

async function probeAsm(baseUrl, timeoutMs) {
  const asmUrl = `${baseUrl}/.well-known/oauth-authorization-server`;
  const oidcUrl = `${baseUrl}/.well-known/openid-configuration`;
  const [asmRes, oidcRes] = await Promise.all([fetchProbe(asmUrl, { timeoutMs }), fetchProbe(oidcUrl, { timeoutMs })]);

  const highProblems = [];
  const warnProblems = [];
  const asmDoc = asmRes.ok && asmRes.status === 200 ? parseJsonObject(asmRes) : null;

  if (!asmRes.ok) {
    highProblems.push(`${asmUrl}: request failed (${asmRes.error})`);
  } else if (asmRes.status !== 200) {
    highProblems.push(`${asmUrl}: HTTP ${asmRes.status}`);
  } else if (!asmDoc) {
    highProblems.push(`${asmUrl}: invalid JSON object`);
  } else {
    for (const field of ["issuer", "authorization_endpoint", "token_endpoint"]) {
      if (!isNonEmptyString(asmDoc[field])) highProblems.push(`ASM missing ${field}`);
    }
    if (!Array.isArray(asmDoc.code_challenge_methods_supported) || !asmDoc.code_challenge_methods_supported.includes("S256")) {
      highProblems.push('ASM code_challenge_methods_supported missing "S256"');
    }
    if (asmDoc.client_id_metadata_document_supported !== true) {
      highProblems.push("client_id_metadata_document_supported is not true");
    }
    if (!validRegistrationEndpoint(asmDoc.registration_endpoint, baseUrl)) {
      highProblems.push("ASM needs a valid registration_endpoint for clients that rely on dynamic registration, such as T3 Code");
    }
    if (asmDoc.authorization_response_iss_parameter_supported !== true) {
      warnProblems.push("authorization_response_iss_parameter_supported is not true");
    }
  }

  if (!oidcRes.ok || oidcRes.status !== 200) {
    warnProblems.push(`/.well-known/openid-configuration returned ${oidcRes.ok ? oidcRes.status : oidcRes.error}`);
  } else {
    const oidcDoc = parseJsonObject(oidcRes);
    if (!oidcDoc) {
      warnProblems.push("/.well-known/openid-configuration returned invalid JSON");
    } else if (asmDoc) {
      for (const field of ["issuer", "authorization_endpoint", "token_endpoint"]) {
        if (oidcDoc[field] !== asmDoc[field]) {
          highProblems.push(`OIDC ${field} (${oidcDoc[field]}) mismatches ASM (${asmDoc[field]})`);
        }
      }
    }
  }

  let finding;
  if (highProblems.length > 0) {
    const combined = warnProblems.length > 0 ? [...highProblems, ...warnProblems] : highProblems;
    finding = makeFinding(
      "live-asm",
      "live",
      "FAIL",
      "high",
      "Authorization server discovery failed compatibility checks",
      `${combined.join("; ")}.`,
      "Align RFC 8414 and OIDC discovery, enable S256 PKCE and CIMD, and advertise an HTTPS registration_endpoint for legacy clients.",
    );
  } else if (warnProblems.length > 0) {
    finding = makeFinding(
      "live-asm",
      "live",
      "WARN",
      "medium",
      "Authorization server metadata incomplete",
      `${warnProblems.join("; ")}.`,
      "Serve /.well-known/openid-configuration matching ASM and set authorization_response_iss_parameter_supported: true.",
    );
  } else {
    finding = makeFinding(
      "live-asm",
      "live",
      "PASS",
      "none",
      "Authorization server and OIDC discovery metadata valid",
      `Verified RFC 8414 ASM and OIDC alignment, S256 PKCE, CIMD, a DCR registration_endpoint, and RFC 9207 iss support.`,
    );
  }

  return { finding, authorizationEndpoint: isNonEmptyString(asmDoc?.authorization_endpoint) ? asmDoc.authorization_endpoint : "" };
}

function isEvilRedirectLocation(location, authUrl) {
  if (!location) return false;
  try {
    const target = new URL(location, authUrl);
    return target.hostname === "evil.example" || target.hostname.endsWith(".evil.example");
  } catch {
    return /evil\.example/i.test(location);
  }
}

async function probeAuthorizeHeaders(authorizationEndpoint, timeoutMs) {
  let authUrl;
  try {
    authUrl = new URL(authorizationEndpoint);
    if (authUrl.protocol !== "http:" && authUrl.protocol !== "https:") throw new Error("unsupported protocol");
  } catch {
    return makeFinding("live-authorize-headers", "live", "SKIP", "none", "Authorize endpoint probe skipped", "Authorization endpoint missing or invalid in ASM metadata.");
  }

  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", "https://unregistered.invalid/client.json");
  authUrl.searchParams.set("redirect_uri", "https://evil.example/cb");
  authUrl.searchParams.set("code_challenge", "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("state", "audit-probe");

  const res = await fetchProbe(authUrl.toString(), { timeoutMs, readBody: false });
  if (!res.ok) {
    return makeFinding(
      "live-authorize-headers",
      "live",
      "FAIL",
      "high",
      "Authorization endpoint probe failed",
      `${authorizationEndpoint}: ${res.error}`,
      "Ensure authorization_endpoint is reachable and rejects unknown client_id or unregistered redirect_uri locally with HTTP 400.",
    );
  }

  const location = res.headers.get("location") || "";
  const openRedirect = res.status >= 300 && res.status < 400 && isEvilRedirectLocation(location, authUrl);
  const xfo = res.headers.get("x-frame-options") || "";
  const csp = res.headers.get("content-security-policy") || "";
  const cacheControl = res.headers.get("cache-control") || "";
  const hasFrameDeny = /\bdeny\b/i.test(xfo) || /frame-ancestors\s+[^;]*'none'/i.test(csp);
  const hasNoStore = /\bno-store\b/i.test(cacheControl);
  const missingHeaders = [];
  if (!hasFrameDeny) missingHeaders.push("X-Frame-Options: DENY (or CSP frame-ancestors 'none')");
  if (!hasNoStore) missingHeaders.push("Cache-Control: no-store");

  if (openRedirect) {
    const extra = missingHeaders.length > 0 ? ` Also missing ${missingHeaders.join(" and ")}.` : "";
    return makeFinding(
      "live-authorize-headers",
      "live",
      "FAIL",
      "high",
      "Authorization endpoint redirects to unregistered redirect_uri",
      `${authorizationEndpoint} returned HTTP ${res.status} redirecting to ${location}.${extra}`,
      "Return HTTP 400 locally without redirecting when client_id is unknown or redirect_uri is unregistered.",
    );
  }
  if (missingHeaders.length > 0) {
    return makeFinding(
      "live-authorize-headers",
      "live",
      "WARN",
      "medium",
      "Authorization endpoint missing security headers",
      `${authorizationEndpoint} (HTTP ${res.status}) missing ${missingHeaders.join(" and ")}.`,
      "Set X-Frame-Options: DENY (or CSP frame-ancestors 'none') and Cache-Control: no-store on authorization endpoint responses.",
    );
  }
  return makeFinding(
    "live-authorize-headers",
    "live",
    "PASS",
    "none",
    "Authorization endpoint rejects unregistered redirects with hardened headers",
    `Returned HTTP ${res.status} with frame-ancestors/XFO and no-store cache headers. Verify authenticated consent separately with a real browser.`,
  );
}

function isSameOriginIconUrl(target, source) {
  return target.protocol === source.protocol && target.origin === source.origin && !target.username && !target.password;
}

async function probeImageUrl(url, timeoutMs, { maxBodyBytes, maxRedirects = 0 } = {}) {
  const startedAt = performance.now();
  const result = (problem, hops, res) => ({
    problem,
    redirects: hops,
    durationMs: Math.round(performance.now() - startedAt),
    cacheControl: res?.headers?.get("cache-control") ?? "",
    bytes: res?.bytes ?? 0,
    contentType: (res?.headers?.get("content-type") ?? "").split(";", 1)[0].trim().toLowerCase(),
  });

  let current = new URL(url);
  for (let hop = 0; ; hop++) {
    const remainingMs = Math.max(1, timeoutMs - Math.round(performance.now() - startedAt));
    const res = await fetchProbe(current, { timeoutMs: remainingMs, readBody: false, maxBodyBytes });
    if (!res.ok) return result(maxBodyBytes ? "image request failed" : `request failed (${res.error})`, hop, res);
    const location = res.headers.get("location");
    if (maxRedirects && res.status >= 300 && res.status < 400 && location) {
      if (hop === maxRedirects) return result(`more than ${maxRedirects} redirects`, hop, res);
      if (!URL.canParse(location, current)) return result("invalid redirect URL", hop, res);
      const target = new URL(location, current);
      if (!isSameOriginIconUrl(target, current)) return result("redirect leaves the public origin", hop, res);
      current = target;
      continue;
    }
    if (res.status !== 200) return result(`HTTP ${res.status}`, hop, res);
    const type = (res.headers.get("content-type") ?? "").split(";", 1)[0].trim().toLowerCase();
    const ico = maxBodyBytes && current.pathname.endsWith(".ico") && ["", "application/octet-stream"].includes(type);
    if (!type.startsWith("image/") && !ico) {
      return result(maxBodyBytes ? "Content-Type is not image/*" : `Content-Type "${type || "missing"}" is not image/*`, hop, res);
    }
    if (maxBodyBytes && !res.bytes) return result("empty image response", hop, res);
    if (maxBodyBytes && res.bytes > maxBodyBytes) return result(`image response exceeds ${maxBodyBytes} bytes`, hop, res);
    return result("", hop, res);
  }
}

const PORTABLE_ICON_PROBE = { maxBodyBytes: MAX_PORTABLE_ICON_BYTES, maxRedirects: 2 };

async function probePublicFavicon(baseUrl, timeoutMs) {
  const faviconUrl = new URL("/favicon.ico", baseUrl);
  const probe = await probeImageUrl(faviconUrl, timeoutMs, PORTABLE_ICON_PROBE);
  const finding = probe.problem
    ? makeFinding("live-public-favicon", "live", "WARN", "low", "Public favicon misses T3 Code compatibility checks", `/favicon.ico: ${probe.problem}.`, "For T3 Code, serve a compact public /favicon.ico at the MCP origin or redirect within that origin.")
    : makeFinding("live-public-favicon", "live", "PASS", "none", "Public MCP favicon is reachable", `Unauthenticated image at /favicon.ico is at most ${MAX_PORTABLE_ICON_BYTES} bytes and uses only same-origin redirects.`);
  return { finding, check: { label: "/favicon.ico", assetKey: faviconUrl.href, discoveryMs: 0, probe } };
}

function skipServerInfoIcons(detail) {
  return makeFinding("live-server-info-icons", "live", "SKIP", "none", "Authenticated MCP icons were not checked", detail);
}

async function probeServerInfoIcons(mcpUrl, timeoutMs, discovered, initialized) {
  const endpoint = new URL(mcpUrl);
  const replies = [
    ["server/discover", discovered, discovered.result?._meta?.["io.modelcontextprotocol/serverInfo"]],
    ["initialize", initialized, initialized.result?.serverInfo],
  ];
  const supported = replies.filter(([, reply]) => reply.status >= 200 && reply.status < 300 && isPlainObject(reply.result));
  if (!supported.length) {
    return {
      finding: skipServerInfoIcons("Neither server/discover nor initialize returned an authenticated result."),
      checks: [],
    };
  }

  const assets = new Map();
  const checked = await Promise.all(supported.map(async ([method, reply, identity]) => {
    const rawSrc = Array.isArray(identity?.icons) ? identity.icons[0]?.src : undefined;
    const src = typeof rawSrc === "string" ? rawSrc.trim() : undefined;
    let probe = { problem: "", redirects: 0, durationMs: 0, cacheControl: "", bytes: 0, contentType: "" };
    let assetKey = "";
    if (!isNonEmptyString(src)) {
      probe.problem = "missing serverInfo.icons[0].src";
    } else if (/^data:image\//i.test(src)) {
      probe.problem = src.length > MAX_INLINE_ICON_LENGTH ? `inline image exceeds ${MAX_INLINE_ICON_LENGTH} characters` : "";
    } else if (!URL.canParse(src, mcpUrl)) {
      probe.problem = "invalid first icon URL";
    } else {
      const target = new URL(src, mcpUrl);
      if (!isSameOriginIconUrl(target, endpoint)) {
        probe.problem = "first icon URL is outside the public MCP origin";
      } else {
        assetKey = target.href;
        if (!assets.has(target.href)) assets.set(target.href, probeImageUrl(target, timeoutMs, PORTABLE_ICON_PROBE));
        probe = await assets.get(target.href);
      }
    }
    return { label: `${method} icon`, assetKey, discoveryMs: reply.durationMs || 0, probe };
  }));

  const problems = checked.filter(({ probe }) => probe.problem).map(({ label, probe }) => `${label.replace(/ icon$/, "")}: ${probe.problem}`);
  const skipped = replies.filter((reply) => !supported.includes(reply)).map(([method]) => method);
  const skipDetail = skipped.length ? ` Skipped ${skipped.join(" and ")} because it did not return an authenticated result.` : "";
  const finding = problems.length
    ? makeFinding("live-server-info-icons", "live", "WARN", "low", "MCP server icons miss T3 Code compatibility checks", `${problems.join("; ")}.${skipDetail}`, "For T3 Code, set serverInfo.icons[0].src in supported discovery responses to a public same-origin PNG or compact data:image URI.")
    : makeFinding("live-server-info-icons", "live", "PASS", "none", "MCP server icons meet tested public asset limits", `Checked the first serverInfo icon from ${supported.map(([method]) => method).join(" and ")} against T3 Code same-origin and size limits.${skipDetail}`);
  return { finding, checks: checked };
}

function isUncacheableHeader(cacheControl) {
  for (const directive of String(cacheControl || "").split(",")) {
    const trimmed = directive.trim().toLowerCase();
    if (!trimmed) continue;
    if (trimmed === "no-store" || trimmed === "no-cache" || /^max-age\s*=\s*"?0+"?$/.test(trimmed)) {
      return true;
    }
  }
  return false;
}

function buildIconResilienceFinding(faviconCheck, serverIconChecks, iconBudgetMs) {
  const passed = [faviconCheck, ...serverIconChecks].filter((c) => c && c.probe && !c.probe.problem);
  if (passed.length === 0) {
    return makeFinding(
      "live-icon-resilience",
      "live",
      "SKIP",
      "none",
      "Icon resilience was not checked",
      "No compatible public or advertised icon response succeeded to evaluate redirects, caching, or latency.",
    );
  }

  const issues = [];
  const checkedAssets = new Set();
  for (const item of passed) {
    const { label, assetKey, discoveryMs, probe } = item;
    if (assetKey && !checkedAssets.has(assetKey)) {
      checkedAssets.add(assetKey);
      if (probe.redirects > 0) {
        issues.push(`${label} uses ${probe.redirects} redirect hop${probe.redirects === 1 ? "" : "s"}`);
      }
      if (isUncacheableHeader(probe.cacheControl)) {
        issues.push(`${label} disables caching (${probe.cacheControl})`);
      }
    }
    const totalMs = discoveryMs + probe.durationMs;
    if (totalMs > iconBudgetMs) {
      issues.push(`${label} took ${totalMs}ms (> ${iconBudgetMs}ms budget for 4s client icon lookups)`);
    }
  }

  if (issues.length > 0) {
    return makeFinding(
      "live-icon-resilience",
      "live",
      "WARN",
      "low",
      "Connector icons are fragile under tight client lookup timeouts",
      `${issues.join("; ")}. Redirects burn extra cold round-trips inside 4s client icon lookups (cached 10m on failure), and cache-disabling headers prevent CDN/browser reuse.`,
      "Serve /favicon.ico and URL-based serverInfo.icons[0] directly with HTTP 200 (no redirects) and Cache-Control: public, max-age=86400, or use a compact inline data:image/png URI (<= 32832 chars) when verified across target hosts.",
    );
  }
  return makeFinding(
    "live-icon-resilience",
    "live",
    "PASS",
    "none",
    "Connector icons are resilient to tight client lookup budgets",
    "Reachable icon asset(s) answer directly with HTTP 200 (no redirects) or inline data URIs, allow caching, and finish within the client lookup budget.",
  );
}

async function validateServerCardIcons(icons, cardUrl, timeoutMs, defects) {
  if (!Array.isArray(icons)) {
    defects.push("Server Card icons must be an array");
    return;
  }
  const seenUrls = new Set();
  const iconChecks = [];
  for (const icon of icons) {
    const rawSrc = isNonEmptyString(icon?.src) ? icon.src.trim() : isNonEmptyString(icon?.url) ? icon.url.trim() : "";
    if (!rawSrc) {
      defects.push("Server Card icon entry missing src");
      continue;
    }
    if (rawSrc.startsWith("data:")) {
      if (!/^data:image\//i.test(rawSrc)) defects.push(`Server Card data URI icon is not image/* (${rawSrc.slice(0, 32)})`);
      continue;
    }
    let resolvedIconUrl;
    try {
      resolvedIconUrl = new URL(rawSrc, cardUrl).toString();
    } catch {
      defects.push(`Server Card icon invalid URL "${rawSrc}"`);
      continue;
    }
    if (seenUrls.has(resolvedIconUrl)) continue;
    seenUrls.add(resolvedIconUrl);
    iconChecks.push(probeImageUrl(resolvedIconUrl, timeoutMs).then((res) => res.problem ? `icon ${resolvedIconUrl}: ${res.problem}` : ""));
  }
  for (const err of await Promise.all(iconChecks)) {
    if (err) defects.push(err);
  }
}

async function probeServerCard(baseUrl, mcpUrl, timeoutMs) {
  const cardUrl = `${mcpUrl}/server-card`;
  const catalogUrl = `${baseUrl}/.well-known/ai-catalog.json`;
  const [cardRes, catalogRes] = await Promise.all([fetchProbe(cardUrl, { timeoutMs }), fetchProbe(catalogUrl, { timeoutMs })]);

  const cardPresent = cardRes.ok && cardRes.status === 200;
  const catalogPresent = catalogRes.ok && catalogRes.status === 200;
  if (!cardPresent && !catalogPresent) {
    return makeFinding(
      "live-server-card",
      "live",
      "WARN",
      "low",
      "Server Card and AI Catalog endpoints not published",
      `${cardUrl} (${cardRes.ok ? cardRes.status : cardRes.error}) and ${catalogUrl} (${catalogRes.ok ? catalogRes.status : catalogRes.error}) did not return 200.`,
      `Host a SEP-2127 Server Card at ${cardUrl} and reference it from ${catalogUrl}.`,
    );
  }

  const defects = [];
  if (cardPresent) {
    const card = parseJsonObject(cardRes);
    if (!card) {
      defects.push(`${cardUrl}: invalid JSON object`);
    } else {
      if (!isNonEmptyString(card.name) || !REVERSE_DNS_NAME_RE.test(card.name.trim())) {
        defects.push(`Server Card name "${card.name ?? ""}" is not reverse-DNS (e.g., com.example/app)`);
      }
      const validRemotes =
        Array.isArray(card.remotes) &&
        card.remotes.length > 0 &&
        card.remotes.every((r) => r && typeof r === "object" && isNonEmptyString(r.url) && /^https?:\/\//i.test(r.url));
      if (!validRemotes) {
        defects.push("Server Card missing non-empty remotes array with HTTP(S) url");
      }
      if (card.icons !== undefined) {
        await validateServerCardIcons(card.icons, cardUrl, timeoutMs, defects);
      }
    }
  }

  if (catalogPresent) {
    const catalog = parseJsonObject(catalogRes);
    if (!catalog) {
      defects.push(`${catalogUrl}: invalid JSON object`);
    } else if (!Array.isArray(catalog.entries) || catalog.entries.length === 0) {
      defects.push(`${catalogUrl}: missing non-empty entries array`);
    }
  }

  if (defects.length > 0) {
    return makeFinding(
      "live-server-card",
      "live",
      "FAIL",
      "medium",
      "Server Card or AI Catalog validation failed",
      `${defects.join("; ")}.`,
      "Ensure /server-card uses reverse-DNS name, valid remotes, and unauthenticated HTTP 200 image/* icons, and /.well-known/ai-catalog.json lists non-empty entries.",
    );
  }
  if (!cardPresent || !catalogPresent) {
    const missing = !cardPresent ? cardUrl : catalogUrl;
    return makeFinding(
      "live-server-card",
      "live",
      "WARN",
      "low",
      "Partial SEP-2127 Server Card discovery",
      `${missing} did not return HTTP 200.`,
      `Publish ${missing} alongside the existing discovery document.`,
    );
  }
  return makeFinding("live-server-card", "live", "PASS", "none", "Server Card and AI Catalog valid", `Verified ${cardUrl} and ${catalogUrl}.`);
}

/** Probe a live remote MCP server over HTTP(S) for auth, Origin, PRM, ASM/OIDC, authorize, and Server Card compliance. */
export async function auditLiveEndpoint({ url, timeoutMs = DEFAULT_TIMEOUT_MS, token, pageCases = [], iconBudgetMs = DEFAULT_ICON_BUDGET_MS } = {}) {
  if (!Array.isArray(pageCases) || pageCases.length > MAX_PAYLOAD_PROBES || !pageCases.every(isPageCase)) {
    throw new Error(`Expected up to ${MAX_PAYLOAD_PROBES} --page-cases with tool, items, input and next.`);
  }
  if (pageCases.length && !token) throw new Error("Pagination cases require authenticated live checks.");
  const targets = resolveLiveTargets(url);
  if (!targets) {
    return [
      makeFinding(
        "live-url",
        "live",
        "FAIL",
        "high",
        "Invalid live endpoint URL",
        String(url || ""),
        "Pass a valid http:// or https:// base URL or MCP endpoint URL to --url.",
      ),
    ];
  }

  const { baseUrl, mcpPath, mcpUrl } = targets;
  const [authFinding, originFinding, prmFinding, asmBundle, cardFinding, faviconProbe, toolBundle] = await Promise.all([
    probeMcpAuthMethods(mcpUrl, timeoutMs),
    probeOriginGuard(baseUrl, mcpUrl, timeoutMs),
    probePrm(baseUrl, mcpPath, timeoutMs),
    probeAsm(baseUrl, timeoutMs).then(async ({ finding, authorizationEndpoint }) => ({
      asmFinding: finding,
      authorizeFinding: await probeAuthorizeHeaders(authorizationEndpoint, timeoutMs),
    })),
    probeServerCard(baseUrl, mcpUrl, timeoutMs),
    probePublicFavicon(baseUrl, timeoutMs),
    token
      ? probeToolSurface(mcpUrl, token, timeoutMs, pageCases)
      : Promise.resolve({ findings: [skipServerInfoIcons("Use --token-env to inspect signed-in server metadata.")], iconChecks: [] }),
  ]);

  const resilienceFinding = buildIconResilienceFinding(faviconProbe.check, toolBundle.iconChecks, iconBudgetMs);
  return [
    authFinding,
    originFinding,
    prmFinding,
    asmBundle.asmFinding,
    asmBundle.authorizeFinding,
    cardFinding,
    faviconProbe.finding,
    ...toolBundle.findings,
    resilienceFinding,
  ];
}

function summarizeReport(findings, failOn = "high") {
  const counts = { pass: 0, warn: 0, fail: 0, skip: 0 };
  const threshold = SEVERITY_RANK[failOn];
  let exceedsThreshold = false;
  const actions = [];

  for (const finding of findings) {
    const key = finding.status.toLowerCase();
    counts[key] = (counts[key] || 0) + 1;
    if (finding.status === "FAIL" && threshold > 0 && (SEVERITY_RANK[finding.severity] || 0) >= threshold) {
      exceedsThreshold = true;
    }
    if (finding.status === "FAIL" || finding.status === "WARN") {
      actions.push({
        priority: SEVERITY_PRIORITY[finding.severity] || "P2",
        status: finding.status,
        severity: finding.severity,
        id: finding.id,
        category: finding.category,
        title: finding.title,
        action: finding.action || finding.detail,
      });
    }
  }

  actions.sort(
    (a, b) =>
      (SEVERITY_RANK[b.severity] || 0) - (SEVERITY_RANK[a.severity] || 0) ||
      (a.status === "FAIL" ? 0 : 1) - (b.status === "FAIL" ? 0 : 1),
  );

  return { tool: "audit-remote-mcp", failOn, passed: !exceedsThreshold, counts, actions, findings };
}

/** Run static repository, widget, and skill checks synchronously and summarize pass/fail gating counts. */
export function runRemoteMcpAudit(opts = {}) {
  const findings = auditRepoConfig({
    repoDir: opts.repo,
    widgetFiles: opts.widgetFiles,
    skillsDir: opts.skillsDir,
    pluginDir: opts.pluginDir,
    maxWidgetBytes: opts.maxWidgetBytes,
  });
  if (findings.length === 0) {
    findings.push(makeFinding("no-targets", "audit", "SKIP", "none", "No checks executed", "Provide --repo, --widget-file, --skills-dir, or --plugin-dir."));
  }
  return summarizeReport(findings, opts.failOn || "high");
}

/** Promote repo-origin-guard and repo-server-card WARNs to PASS when live endpoint probes verified them. */
export function reconcileLiveVerifiedRepoFindings(findings) {
  const byId = new Map(findings.map((f) => [f.id, f]));
  for (const [repoId, liveId, title] of [
    ["repo-origin-guard", "live-origin-guard", "Origin validation verified live"],
    ["repo-server-card", "live-server-card", "SEP-2127 Server Card discovery verified live"],
  ]) {
    if (byId.get(liveId)?.status !== "PASS") continue;
    for (const finding of findings) {
      if (finding.id === repoId && finding.status === "WARN") {
        finding.status = "PASS";
        finding.severity = "none";
        finding.title = title;
        finding.detail = `Not matched statically in repo files, verified via live endpoint probe (${liveId} PASS).`;
        delete finding.action;
      }
    }
  }
  return findings;
}

/** Run static checks and optional live HTTP endpoint probing asynchronously and return prioritized remediation actions. */
export async function runRemoteMcpAuditAsync(opts = {}) {
  const findings = auditRepoConfig({
    repoDir: opts.repo,
    widgetFiles: opts.widgetFiles,
    skillsDir: opts.skillsDir,
    pluginDir: opts.pluginDir,
    maxWidgetBytes: opts.maxWidgetBytes,
  });
  if (opts.url) {
    findings.push(...(await auditLiveEndpoint({ url: opts.url, timeoutMs: opts.timeoutMs, token: opts.token, pageCases: opts.pageCases, iconBudgetMs: opts.iconBudgetMs })));
  }
  reconcileLiveVerifiedRepoFindings(findings);
  if (findings.length === 0) {
    findings.push(makeFinding("no-targets", "audit", "SKIP", "none", "No checks executed", "Provide --repo, --url, --widget-file, --skills-dir, or --plugin-dir."));
  }
  return summarizeReport(findings, opts.failOn || "high");
}

function parsePositiveInt(value, flag) {
  if (!/^\d+$/.test(value)) throw new Error(`Invalid integer for ${flag}: ${value}`);
  const num = Number.parseInt(value, 10);
  if (num < 1) throw new Error(`Expected positive integer for ${flag}: ${value}`);
  return num;
}

function parseArgs(argv) {
  const { values } = parseCliArgs({
    args: argv,
    strict: true,
    allowPositionals: false,
    options: {
      repo: { type: "string" },
      url: { type: "string" },
      "timeout-ms": { type: "string" },
      token: { type: "string" },
      "page-cases": { type: "string" },
      "token-env": { type: "string" },
      "skills-dir": { type: "string" },
      "plugin-dir": { type: "string" },
      "widget-file": { type: "string", multiple: true },
      "max-widget-bytes": { type: "string" },
      format: { type: "string" },
      "fail-on": { type: "string" },
      json: { type: "boolean" },
      markdown: { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) return { help: true };

  for (const [opt, flag] of [
    [values.repo, "--repo"],
    [values.url, "--url"],
    [values["skills-dir"], "--skills-dir"],
    [values["plugin-dir"], "--plugin-dir"],
    [values.token, "--token"],
    [values["token-env"], "--token-env"],
    [values["page-cases"], "--page-cases"],
    [values.format, "--format"],
    [values["fail-on"], "--fail-on"],
  ]) {
    if (typeof opt === "string" && opt.startsWith("--")) throw new Error(`Missing value for ${flag}`);
  }

  const format = values.json ? "json" : values.markdown ? "markdown" : values.format || "text";
  const failOn = values["fail-on"] || "high";
  if (!Object.hasOwn(SEVERITY_RANK, failOn)) throw new Error(`Invalid --fail-on value "${failOn}". Expected high|medium|low|none.`);
  if (!["text", "json", "markdown"].includes(format)) throw new Error(`Invalid --format value "${format}". Expected text|json|markdown.`);

  const url = values.url !== undefined ? values.url.trim() : "";
  if (values.url !== undefined && !resolveLiveTargets(url)) {
    throw new Error(`Invalid --url value "${values.url}". Expected http:// or https:// URL.`);
  }
  if (values.token !== undefined && values["token-env"] !== undefined) throw new Error("Pass either --token or --token-env, not both.");
  const token = (values.token ?? (values["token-env"] && process.env[values["token-env"]]) ?? "").trim();
  if ((values.token !== undefined || values["token-env"] !== undefined) && !token) {
    throw new Error(values["token-env"] !== undefined ? `Environment variable ${values["token-env"]} is empty.` : "Empty --token value.");
  }
  if (token && !url) throw new Error("--token and --token-env require --url.");
  const timeoutMs = values["timeout-ms"] !== undefined ? parsePositiveInt(values["timeout-ms"], "--timeout-ms") : DEFAULT_TIMEOUT_MS;
  const maxWidgetBytes =
    values["max-widget-bytes"] !== undefined ? parsePositiveInt(values["max-widget-bytes"], "--max-widget-bytes") : DEFAULT_MAX_WIDGET_BYTES;
  const widgetFiles = values["widget-file"] || [];
  const skillsDir = values["skills-dir"] || "";
  const pluginDir = values["plugin-dir"] || "";
  const repo = values.repo || (!url && !widgetFiles.length && !skillsDir && !pluginDir ? process.cwd() : "");

  let pageCases = [];
  if (values["page-cases"] !== undefined) {
    if (!token) throw new Error("--page-cases requires authenticated live checks.");
    try {
      pageCases = JSON.parse(fs.readFileSync(values["page-cases"], "utf8").replace(/^\uFEFF/, ""));
    } catch {
      throw new Error("Cannot read --page-cases JSON.");
    }
    if (Array.isArray(pageCases) && !pageCases.length) throw new Error("Empty --page-cases file.");
  }
  return { repo, url, token, pageCases, timeoutMs, widgetFiles, skillsDir, pluginDir, maxWidgetBytes, format, failOn, help: false };
}

function formatMarkdown(report) {
  const hasLive = report.findings.some((f) => f.category === "live");
  const lines = [
    hasLive ? "# Remote MCP Audit Report" : "# Remote MCP Static Audit Report",
    "",
    `- **Result**: ${report.passed ? "PASS" : "FAIL"} (\`--fail-on ${report.failOn}\`)`,
    `- **Counts**: PASS=${report.counts.pass}, WARN=${report.counts.warn}, FAIL=${report.counts.fail}, SKIP=${report.counts.skip}`,
    "",
    "| Status | Severity | Category | Check | Detail |",
    "| --- | --- | --- | --- | --- |",
  ];
  for (const f of report.findings) {
    const cleanDetail = String(f.detail || "").replaceAll("|", "\\|").replaceAll("\n", " ");
    lines.push(`| ${f.status} | ${f.severity} | ${f.category} | ${f.title} (\`${f.id}\`) | ${cleanDetail} |`);
  }
  if (report.actions?.length) {
    lines.push("", "## Prioritized Actions", "");
    for (const a of report.actions) {
      lines.push(`- **[${a.priority}]** \`${a.id}\`: ${a.action}`);
    }
  }
  return `${lines.join("\n")}\n`;
}

function formatText(report) {
  const lines = report.findings.map(
    (f) => `[${f.status}${f.severity !== "none" ? `/${f.severity}` : ""}] (${f.category}) ${f.id}: ${f.title} - ${f.detail}`,
  );
  lines.push(`Summary: pass=${report.counts.pass} warn=${report.counts.warn} fail=${report.counts.fail} skip=${report.counts.skip} result=${report.passed ? "PASS" : "FAIL"}`);
  if (report.actions?.length) {
    lines.push("Actions:");
    for (const a of report.actions) {
      lines.push(`- [${a.priority}] ${a.id}: ${a.action}`);
    }
  }
  return `${lines.join("\n")}\n`;
}

const HELP_TEXT = `Usage: audit-remote-mcp.mjs [options]
  --repo <dir>                   Check Go/Node SDK versions, server code, and built widgets
  --url <url>                    Probe live MCP auth, OAuth discovery, Server Card, and public favicon
  --token <bearer>               Add authenticated tool and server icon checks (needs --url, visible in process lists)
  --token-env <VAR>              Read the bearer token from environment variable VAR instead (preferred)
  --timeout-ms <n>               HTTP probe timeout in milliseconds (default: 8000)
  --page-cases <file>            JSON fixtures for authenticated read tool pagination
  --widget-file <file>           Check built singlefile widget HTML bundle (repeatable)
  --skills-dir <path>            Check Skills over MCP SKILL.md frontmatter and body size
  --plugin-dir <path>            Check multi-host Agent Plugin manifests, OpenAI listing metadata, and server.json
  --max-widget-bytes <n>         Max widget HTML size in bytes (default: 512000)
  --format text|json|markdown    Output format (or --json / --markdown)
  --fail-on high|medium|low|none Exit code threshold (default: high)
`;

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    process.stdout.write(HELP_TEXT);
    return;
  }
  const report = await runRemoteMcpAuditAsync(opts);
  if (opts.format === "json") process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  else if (opts.format === "markdown") process.stdout.write(formatMarkdown(report));
  else process.stdout.write(formatText(report));
  process.exitCode = report.passed ? 0 : 1;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    process.stderr.write(`audit-remote-mcp error: ${err.message}\n`);
    process.exitCode = 2;
  });
}
