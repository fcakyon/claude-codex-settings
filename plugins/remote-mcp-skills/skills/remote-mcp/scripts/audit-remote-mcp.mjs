#!/usr/bin/env node
/**
 * Zero-dependency pre-deploy static auditor for MCP-native web app repos, built widgets, and Skills over MCP.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs as parseCliArgs } from "node:util";

const SEVERITY_RANK = { high: 3, medium: 2, low: 1, none: 0 };
const DEFAULT_MAX_WIDGET_BYTES = 512_000;
const SKIP_DIR_RE = /(?:^|[/\\])(?:\.git|node_modules|dist|build|\.next|\.nuxt|\.turbo|\.astro|\.svelte-kit|\.venv|venv|vendor|coverage|target|out)(?:[/\\]|$)/;
const SERVER_EXTS = new Set([".go", ".ts", ".tsx", ".js", ".mjs"]);
const TRANSPORT_SYMBOL_RE = /NewStreamableHTTPHandler|WebStandardStreamableHTTPServerTransport|StreamableHTTPServerTransport|NewSSEHandler|SSEServerTransport/;
const NON_PIN_RANGE_RE = /^(?:workspace:|npm:|catalog:|file:|link:|git(?:\+|:)|github:|https?:|\*|latest|next|canary)/i;
const TEST_PATH_RE = /(?:_test\.|\.test\.|(?:^|[/\\])tests[/\\])/i;
const EXTERNAL_BUNDLE_RE =
  /<script\b[^>]*?(?<![-:\w])src\s*=|<link\b[^>]*\brel\s*=\s*(?:["']?stylesheet\b|["'][^"']*\bstylesheet\b)/i;
const INLINE_SCRIPT_STYLE_RE = /<script\b(?![^>]*?(?<![-:\w])src\s*=)[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>/gi;
const DEV_SERVER_URL_RE = /(?:\/@vite\b|https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?)/i;
const ORIGIN_GUARD_RE = /(?:StatusForbidden|403|allowedOrigin|Forbidden)/i;

function makeFinding(id, category, status, severity, title, detail) {
  return { id, category, status, severity, title, detail };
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
  for (const rel of relPaths) {
    const base = path.basename(rel);
    const bucket =
      base === "go.mod"
        ? goMods
        : base === "package.json"
          ? packageJsons
          : SERVER_EXTS.has(path.extname(base)) && !TEST_PATH_RE.test(rel)
            ? sourceFiles
            : null;
    if (!bucket) continue;
    if (!fromWalk && SKIP_DIR_RE.test(rel)) continue;
    bucket.push(path.join(absRepo, rel));
  }
  return { goMods, packageJsons, sourceFiles };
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
        if (!SKIP_DIR_RE.test(entry.name)) visit(path.join(dir, entry.name), rel, depth + 1);
      } else if (entry.isFile()) {
        collected.push(rel);
      }
    }
  }
  visit(absRepo, "", 0);
  return classifyRepoFiles(absRepo, collected, true);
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
        : makeFinding(uniqueId(findings, "repo-go-sdk", rel), "repo", "WARN", "medium", "Outdated Go MCP SDK", `${rel} pins ${match[1]}. Upgrade to v1.8.0+ for stateless 2026-07-28 and SetCacheable support.`),
    );
  }
}

function checkNodeDep(findings, deps, rel, pkgName, { idBase, minVersion, okTitle, warnTitle, warnDetail }) {
  if (!deps[pkgName]) return;
  const spec = String(deps[pkgName]).trim();
  const cmp = compareSemver(spec, minVersion);
  findings.push(
    cmp === null || cmp >= 0
      ? makeFinding(uniqueId(findings, idBase, rel), "repo", "PASS", "none", okTitle, `${rel} uses ${pkgName} ${spec}.`)
      : makeFinding(uniqueId(findings, idBase, rel), "repo", "WARN", "medium", warnTitle, `${rel} found ${spec}, ${warnDetail}`),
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
        ),
      );
    }
    checkNodeDep(findings, deps, rel, "@modelcontextprotocol/server", {
      idBase: "repo-ts-sdk",
      minVersion: "2.4.0",
      okTitle: "TypeScript v2 MCP server SDK",
      warnTitle: "Old @modelcontextprotocol/server version",
      warnDetail: "expected 2.4.0+.",
    });
    checkNodeDep(findings, deps, rel, "@modelcontextprotocol/ext-apps", {
      idBase: "repo-ext-apps",
      minVersion: "2.1.0",
      okTitle: "MCP Apps SDK version",
      warnTitle: "Outdated @modelcontextprotocol/ext-apps",
      warnDetail: "upgrade to 2.1.0.",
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

function checkServerSourcePatterns(findings, absRepo, sourceFiles) {
  const mcpFiles = [];
  let originGuardFile = "";
  for (const file of sourceFiles) {
    let text;
    try {
      const stat = fs.statSync(file);
      if (!stat.isFile() || stat.size > 1_000_000) continue;
      text = fs.readFileSync(file, "utf8");
    } catch {
      continue;
    }
    const mightHaveOrigin = !originGuardFile && /\borigin\b/i.test(text) && ORIGIN_GUARD_RE.test(text);
    const mightHaveTransport = TRANSPORT_SYMBOL_RE.test(text);
    if (!mightHaveOrigin && !mightHaveTransport) continue;
    const code = stripComments(text, path.extname(file).toLowerCase());
    const rel = path.relative(absRepo, file);
    if (mightHaveOrigin && /\borigin\b/i.test(code) && ORIGIN_GUARD_RE.test(code)) {
      originGuardFile = rel;
    }
    if (mightHaveTransport && TRANSPORT_SYMBOL_RE.test(code)) {
      mcpFiles.push({ rel, code });
    }
  }
  if (mcpFiles.length === 0) return;

  const legacyHits = [];
  for (const { rel, code } of mcpFiles) {
    if (/sessionIdGenerator\s*:\s*(?!undefined\b)\S+/.test(code)) legacyHits.push(`${rel}: stateful sessionIdGenerator`);
    if (/NewSSEHandler|SSEServerTransport|["']\/sse["']/.test(code)) legacyHits.push(`${rel}: legacy SSE transport`);
    if (/set(?:Header)?\(["']mcp-session-id["']|["']mcp-session-id["']\s*:/i.test(code)) legacyHits.push(`${rel}: emits Mcp-Session-Id`);
    if (/NewStreamableHTTPHandler\b/.test(code) && !/Stateless\s*:\s*true\b/.test(code)) legacyHits.push(`${rel}: Go handler missing Stateless: true`);
  }

  findings.push(
    legacyHits.length > 0
      ? makeFinding("repo-stateless-markers", "repo", "WARN", "medium", "Stateful or legacy SSE transport patterns found", `${legacyHits.join(", ")}. Prefer stateless 2026-07-28 JSON.`)
      : makeFinding("repo-stateless-markers", "repo", "PASS", "none", "MCP transport handler files clean", `Checked ${mcpFiles.length} transport file(s).`),
  );

  findings.push(
    originGuardFile
      ? makeFinding("repo-origin-guard", "repo", "PASS", "none", "Origin validation check present", `Found Origin validation and 403 guard in ${originGuardFile}.`)
      : makeFinding("repo-origin-guard", "repo", "WARN", "medium", "No Origin check detected in MCP server sources", `Check ${mcpFiles.map((f) => f.rel).join(", ")} and edge middleware for Origin allowlist returning 403.`),
  );
}

function inspectWidgetHtml(findings, { html, key = "widget.html", maxWidgetBytes = DEFAULT_MAX_WIDGET_BYTES } = {}) {
  const source = String(html || "");
  const bytes = Buffer.byteLength(source, "utf8");
  const stripped = source.replace(INLINE_SCRIPT_STYLE_RE, "");
  const hasExternal = EXTERNAL_BUNDLE_RE.test(stripped);
  const hasDevUrl = DEV_SERVER_URL_RE.test(source);

  if (hasExternal) {
    findings.push(makeFinding(`widget-inline-${key}`, "ui", "FAIL", "high", `Uninlined script or stylesheet tag in ${key}`, "Inline JS and CSS with vite-plugin-singlefile."));
  }
  if (hasDevUrl) {
    findings.push(makeFinding(`widget-dev-${key}`, "ui", "FAIL", "high", `Dev-server reference leaked in ${key}`, "Remove /@vite or localhost URLs from built widget HTML."));
  }
  if (bytes > maxWidgetBytes) {
    findings.push(makeFinding(`widget-size-${key}`, "ui", "WARN", "medium", `Widget ${key} exceeds ${maxWidgetBytes} bytes`, `${bytes} bytes.`));
  }
  if (/light-dark\s*\(/i.test(source) && !/color-scheme\s*:\s*[^;{}]*\blight\b[^;{}]*\bdark\b/i.test(source)) {
    findings.push(makeFinding(`widget-theme-${key}`, "ui", "WARN", "medium", `Widget ${key} uses light-dark() without color-scheme: light dark`, "Set color-scheme: light dark on :root so dark themes render accurately."));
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

function checkSkillsDirectory(findings, absDir) {
  const dirStat = fs.statSync(absDir, { throwIfNoEntry: false });
  if (!dirStat) {
    findings.push(makeFinding("skills-dir", "extensions", "FAIL", "high", "Skills directory not found", absDir));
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
    findings.push(makeFinding("skills-dir", "extensions", "WARN", "low", "No SKILL.md files found", absDir));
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

/** Audit repository MCP SDK versions, stateless/Origin handlers, built widget HTML, and SKILL.md manifests. */
export function auditRepoConfig({ repoDir, widgetFiles = [], skillsDir, maxWidgetBytes = DEFAULT_MAX_WIDGET_BYTES } = {}) {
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
      findings.push(makeFinding(`widget-file-${key}`, "ui", "FAIL", "high", "Widget HTML file missing or not a file", absFile));
      continue;
    }
    inspectWidgetHtml(findings, { html, key, maxWidgetBytes });
  }

  if (skillsDir) checkSkillsDirectory(findings, path.resolve(skillsDir));
  return findings;
}

/** Run static repository, widget, and skill checks and summarize pass/fail gating counts. */
export function runRemoteMcpAudit(opts = {}) {
  const findings = auditRepoConfig({
    repoDir: opts.repo,
    widgetFiles: opts.widgetFiles,
    skillsDir: opts.skillsDir,
    maxWidgetBytes: opts.maxWidgetBytes,
  });
  if (findings.length === 0) findings.push(makeFinding("no-targets", "audit", "SKIP", "none", "No checks executed", "Provide --repo, --widget-file, or --skills-dir."));

  const failOn = opts.failOn || "high";
  const counts = { pass: 0, warn: 0, fail: 0, skip: 0 };
  const threshold = SEVERITY_RANK[failOn];
  let exceedsThreshold = false;
  for (const finding of findings) {
    const key = finding.status.toLowerCase();
    counts[key] = (counts[key] || 0) + 1;
    if (finding.status === "FAIL" && threshold > 0 && (SEVERITY_RANK[finding.severity] || 0) >= threshold) {
      exceedsThreshold = true;
    }
  }
  return { tool: "audit-remote-mcp", failOn, passed: !exceedsThreshold, counts, findings };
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
      "skills-dir": { type: "string" },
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
    [values["skills-dir"], "--skills-dir"],
    [values.format, "--format"],
    [values["fail-on"], "--fail-on"],
  ]) {
    if (typeof opt === "string" && opt.startsWith("--")) throw new Error(`Missing value for ${flag}`);
  }

  const format = values.json ? "json" : values.markdown ? "markdown" : values.format || "text";
  const failOn = values["fail-on"] || "high";
  if (!Object.hasOwn(SEVERITY_RANK, failOn)) throw new Error(`Invalid --fail-on value "${failOn}". Expected high|medium|low|none.`);
  if (!["text", "json", "markdown"].includes(format)) throw new Error(`Invalid --format value "${format}". Expected text|json|markdown.`);

  const maxWidgetBytes = values["max-widget-bytes"] !== undefined
    ? parsePositiveInt(values["max-widget-bytes"], "--max-widget-bytes")
    : DEFAULT_MAX_WIDGET_BYTES;
  const widgetFiles = values["widget-file"] || [];
  const skillsDir = values["skills-dir"] || "";
  const repo = values.repo || (!widgetFiles.length && !skillsDir ? process.cwd() : "");

  return { repo, widgetFiles, skillsDir, maxWidgetBytes, format, failOn, help: false };
}

function formatMarkdown(report) {
  const lines = [
    "# Remote MCP Static Audit Report",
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
  return `${lines.join("\n")}\n`;
}

function formatText(report) {
  const lines = report.findings.map((f) => `[${f.status}${f.severity !== "none" ? `/${f.severity}` : ""}] (${f.category}) ${f.id}: ${f.title} - ${f.detail}`);
  lines.push(`Summary: pass=${report.counts.pass} warn=${report.counts.warn} fail=${report.counts.fail} skip=${report.counts.skip} result=${report.passed ? "PASS" : "FAIL"}`);
  return `${lines.join("\n")}\n`;
}

const HELP_TEXT = `Usage: audit-remote-mcp.mjs [options]
  --repo <dir>                   Check Go/Node SDK versions and stateless/Origin code
  --widget-file <file>           Check built singlefile widget HTML bundle (repeatable)
  --skills-dir <path>            Check Skills over MCP SKILL.md frontmatter and body size
  --max-widget-bytes <n>         Max widget HTML size in bytes (default: 512000)
  --format text|json|markdown    Output format (or --json / --markdown)
  --fail-on high|medium|low|none Exit code threshold (default: high)
`;

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    process.stdout.write(HELP_TEXT);
    return;
  }
  const report = runRemoteMcpAudit(opts);
  if (opts.format === "json") process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  else if (opts.format === "markdown") process.stdout.write(formatMarkdown(report));
  else process.stdout.write(formatText(report));
  process.exitCode = report.passed ? 0 : 1;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (err) {
    process.stderr.write(`audit-remote-mcp error: ${err.message}\n`);
    process.exitCode = 2;
  }
}
