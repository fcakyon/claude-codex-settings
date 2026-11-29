import fs from "node:fs";
import path from "node:path";
import { DEFAULT_LIMITS, inspectWidgetHtml, makeFinding } from "./common.mjs";

const SKIP_DIRS = new Set([".git", "node_modules", "dist", "build", ".next", ".venv", "venv", "vendor"]);
const SERVER_EXTS = new Set([".go", ".ts", ".tsx", ".js", ".mjs", ".py"]);
const TRANSPORT_SYMBOL_RE = /NewStreamableHTTPHandler|WebStandardStreamableHTTPServerTransport|StreamableHTTPServerTransport|NewSSEHandler|SSEServerTransport/;

function compareSemver(actual, minimum) {
  const parse = (v) => v.replace(/^v/i, "").split(/[-+]/, 1)[0].split(".").map((n) => Number.parseInt(n, 10) || 0);
  const a = parse(actual);
  const b = parse(minimum);
  for (let i = 0; i < 3; i += 1) {
    if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) - (b[i] || 0);
  }
  return 0;
}

function scanRepoTree(rootDir, maxDepth = 5) {
  const goMods = [];
  const packageJsons = [];
  const sourceFiles = [];

  function visit(dir, depth) {
    if (depth > maxDepth) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (SKIP_DIRS.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        visit(full, depth + 1);
      } else if (entry.isFile()) {
        if (entry.name === "go.mod") goMods.push(full);
        else if (entry.name === "package.json") packageJsons.push(full);
        else if (SERVER_EXTS.has(path.extname(entry.name)) && !/(?:_test\.|\.test\.|tests\/)/i.test(full)) {
          sourceFiles.push(full);
        }
      }
    }
  }
  visit(rootDir, 0);
  return { goMods, packageJsons, sourceFiles };
}

/** Audit repository MCP SDK versions across workspaces, transport/origin handlers, built widgets, and skill manifests. */
export function auditRepoConfig({ repoDir, widgetFiles = [], skillsDir, maxWidgetBytes = DEFAULT_LIMITS.maxWidgetBytes } = {}) {
  const findings = [];

  if (repoDir) {
    const absRepo = path.resolve(repoDir);
    if (!fs.existsSync(absRepo)) {
      findings.push(makeFinding("repo-exists", "repo", "FAIL", "high", "Repo path does not exist", absRepo));
    } else {
      const tree = scanRepoTree(absRepo);
      checkGoSdks(findings, absRepo, tree.goMods);
      checkNodeSdks(findings, absRepo, tree.packageJsons);
      checkServerSourcePatterns(findings, absRepo, tree.sourceFiles);
    }
  }

  for (const file of widgetFiles) {
    const absFile = path.resolve(file);
    const key = path.basename(absFile);
    if (!fs.existsSync(absFile)) {
      findings.push(makeFinding(`widget-file-${key}`, "ui", "FAIL", "high", "Widget HTML file missing", absFile));
      continue;
    }
    inspectWidgetHtml(findings, { html: fs.readFileSync(absFile, "utf8"), key, category: "ui", prefix: "widget", maxWidgetBytes });
  }

  if (skillsDir) {
    checkSkillsDirectory(findings, path.resolve(skillsDir));
  }

  return findings;
}

function checkGoSdks(findings, absRepo, goModPaths) {
  for (const goModPath of goModPaths) {
    const text = fs.readFileSync(goModPath, "utf8");
    const match = text.match(/github\.com\/modelcontextprotocol\/go-sdk\s+(v\d+\.\d+\.\d+)/);
    if (!match) continue;
    const rel = path.relative(absRepo, goModPath);
    findings.push(
      compareSemver(match[1], "1.8.0") >= 0
        ? makeFinding("repo-go-sdk", "repo", "PASS", "none", "Go MCP SDK version", `${rel} pins ${match[1]} (>= v1.8.0).`)
        : makeFinding("repo-go-sdk", "repo", "WARN", "medium", "Outdated Go MCP SDK", `${rel} pins ${match[1]}. Upgrade to v1.8.0+ for stateless 2026-07-28 and SetCacheable support.`),
    );
  }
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
    if (deps["@modelcontextprotocol/sdk"] && !deps["@modelcontextprotocol/server"]) {
      findings.push(
        makeFinding(
          "repo-ts-sdk-legacy",
          "repo",
          "WARN",
          "medium",
          "Legacy monolithic @modelcontextprotocol/sdk dependency",
          `${rel}: migrate to split v2 packages "@modelcontextprotocol/server" (2.4.0+) and "@modelcontextprotocol/client" (2.4.0+).`,
        ),
      );
    } else if (deps["@modelcontextprotocol/server"]) {
      const clean = deps["@modelcontextprotocol/server"].replace(/^[\^~>=< ]+/, "");
      findings.push(
        compareSemver(clean, "2.0.0") >= 0
          ? makeFinding("repo-ts-sdk", "repo", "PASS", "none", "TypeScript v2 MCP server SDK", `${rel} uses @modelcontextprotocol/server ${deps["@modelcontextprotocol/server"]}.`)
          : makeFinding("repo-ts-sdk", "repo", "WARN", "medium", "Old @modelcontextprotocol/server version", `${rel} found ${deps["@modelcontextprotocol/server"]}, expected 2.4.0+.`),
      );
    }

    if (deps["@modelcontextprotocol/ext-apps"]) {
      const clean = deps["@modelcontextprotocol/ext-apps"].replace(/^[\^~>=< ]+/, "");
      findings.push(
        compareSemver(clean, "2.0.4") >= 0
          ? makeFinding("repo-ext-apps", "repo", "PASS", "none", "MCP Apps SDK version", `${rel} uses @modelcontextprotocol/ext-apps ${deps["@modelcontextprotocol/ext-apps"]} (2.1.0 adds WebMCP interop).`)
          : makeFinding("repo-ext-apps", "repo", "WARN", "medium", "Outdated @modelcontextprotocol/ext-apps", `${rel} found ${deps["@modelcontextprotocol/ext-apps"]}, upgrade to 2.1.0.`),
      );
    }
  }
}

function checkServerSourcePatterns(findings, absRepo, sourceFiles) {
  const mcpFiles = [];
  for (const file of sourceFiles) {
    let text;
    try {
      if (fs.statSync(file).size > 1_000_000) continue;
      text = fs.readFileSync(file, "utf8");
    } catch {
      continue;
    }
    if (TRANSPORT_SYMBOL_RE.test(text)) {
      mcpFiles.push({ rel: path.relative(absRepo, file), text });
    }
  }
  if (mcpFiles.length === 0) return;

  const legacyHits = [];
  const missingOriginFiles = [];
  for (const { rel, text } of mcpFiles) {
    if (/mcp-session-id/i.test(text)) legacyHits.push(`${rel}: Mcp-Session-Id`);
    if (/sessionIdGenerator\s*:\s*(?!undefined\b)\S+/.test(text)) legacyHits.push(`${rel}: stateful sessionIdGenerator`);
    if (/NewSSEHandler|SSEServerTransport|["']\/sse["']/.test(text)) legacyHits.push(`${rel}: legacy SSE transport`);
    if (!/\bOrigin\b|allowedOrigin|StatusForbidden|403/i.test(text)) missingOriginFiles.push(rel);
  }

  findings.push(
    legacyHits.length > 0
      ? makeFinding("repo-stateless-markers", "repo", "WARN", "medium", "Stateful or legacy SSE transport patterns found", `${legacyHits.join(", ")}. Prefer stateless 2026-07-28 JSON.`)
      : makeFinding("repo-stateless-markers", "repo", "PASS", "none", "MCP transport handler files clean", `Checked ${mcpFiles.length} transport file(s).`),
  );

  findings.push(
    missingOriginFiles.length === 0
      ? makeFinding("repo-origin-guard", "repo", "PASS", "none", "Origin validation check present in MCP handlers", "Found Origin validation markers in every transport file.")
      : makeFinding("repo-origin-guard", "repo", "WARN", "medium", "No Origin check detected in MCP handler file(s)", `Check ${missingOriginFiles.join(", ")} for Origin allowlist returning 403.`),
  );
}

function checkSkillsDirectory(findings, absDir) {
  if (!fs.existsSync(absDir)) {
    findings.push(makeFinding("skills-dir", "extensions", "FAIL", "high", "Skills directory not found", absDir));
    return;
  }
  const candidates = fs.existsSync(path.join(absDir, "SKILL.md"))
    ? [path.join(absDir, "SKILL.md")]
    : fs
        .readdirSync(absDir, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => path.join(absDir, d.name, "SKILL.md"))
        .filter((p) => fs.existsSync(p));

  if (candidates.length === 0) {
    findings.push(makeFinding("skills-dir", "extensions", "WARN", "low", "No SKILL.md files found", absDir));
    return;
  }

  const errors = [];
  for (const skillPath of candidates) {
    const raw = fs.readFileSync(skillPath, "utf8");
    const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
    if (!match) {
      errors.push(`${path.basename(path.dirname(skillPath))}: missing YAML frontmatter`);
      continue;
    }
    const [, fm, body] = match;
    const name = fm.match(/^name:\s*["']?([^"'\r\n]+)["']?\s*$/m)?.[1]?.trim() || "";
    const desc = fm.match(/^description:\s*["']?([^"'\r\n]+)["']?\s*$/m)?.[1]?.trim() || "";
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || name.length > 64) {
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
      ? makeFinding("skills-dir", "extensions", "PASS", "none", "Server skills frontmatter valid", `Verified ${candidates.length} skill(s).`)
      : makeFinding("skills-dir", "extensions", "FAIL", "medium", "Server skills frontmatter invalid", errors.join(", ")),
  );
}
