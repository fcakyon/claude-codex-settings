import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { DEFAULT_LIMITS, inspectWidgetHtml, makeFinding } from "./common.mjs";

const SKIP_DIRS = new Set([".git", "node_modules", "dist", "build", ".next", ".nuxt", ".turbo", ".astro", ".svelte-kit", ".venv", "venv", "vendor", "coverage", "target", "out"]);
const SERVER_EXTS = new Set([".go", ".ts", ".tsx", ".js", ".mjs", ".py"]);
const TRANSPORT_SYMBOL_RE = /NewStreamableHTTPHandler|WebStandardStreamableHTTPServerTransport|StreamableHTTPServerTransport|NewSSEHandler|SSEServerTransport/;
const NON_PIN_RANGE_RE = /^(?:workspace:|npm:|catalog:|\*|latest|next|canary)/i;
const TEST_PATH_RE = /(?:_test\.|\.test\.|(?:^|[/\\])tests[/\\])/i;

function compareSemver(actual, minimum) {
  const trimmed = String(actual || "").trim();
  if (!trimmed || NON_PIN_RANGE_RE.test(trimmed)) return null;
  const parts = trimmed.replace(/^[^\d]*/, "").split(/[-+]/, 1)[0].split(".");
  const nums = parts.map((n) => Number.parseInt(n, 10));
  if (!Number.isFinite(nums[0])) return null;
  const minNums = minimum.split(".").map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i += 1) {
    if (i >= nums.length || !Number.isFinite(nums[i])) return null;
    if (nums[i] !== minNums[i]) return nums[i] - minNums[i];
  }
  return 0;
}

function classifyRepoFiles(absRepo, relPaths, skipDirsChecked = false) {
  const goMods = [];
  const packageJsons = [];
  const sourceFiles = [];
  for (const rel of relPaths) {
    const base = path.basename(rel);
    const isGoMod = base === "go.mod";
    const isPkgJson = base === "package.json";
    const isSource = !isGoMod && !isPkgJson && SERVER_EXTS.has(path.extname(base));
    if (!isGoMod && !isPkgJson && !isSource) continue;
    if (!skipDirsChecked && rel.split(/[/\\]/).some((part) => SKIP_DIRS.has(part))) continue;
    if (isSource && TEST_PATH_RE.test(rel)) continue;
    const full = path.join(absRepo, rel);
    if (isGoMod) goMods.push(full);
    else if (isPkgJson) packageJsons.push(full);
    else sourceFiles.push(full);
  }
  return { goMods, packageJsons, sourceFiles };
}

function scanRepoTree(absRepo, maxDepth = 5) {
  try {
    const out = execFileSync("git", ["-C", absRepo, "ls-files", "-z"], { encoding: "utf8", maxBuffer: 20 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });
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
      if (SKIP_DIRS.has(entry.name)) continue;
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) visit(path.join(dir, entry.name), rel, depth + 1);
      else if (entry.isFile()) collected.push(rel);
    }
  }
  visit(absRepo, "", 0);
  return classifyRepoFiles(absRepo, collected, true);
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

function uniqueId(findings, baseId, rel) {
  return findings.some((f) => f.id === baseId) ? `${baseId}-${rel}` : baseId;
}

function checkGoSdks(findings, absRepo, goModPaths) {
  for (const goModPath of goModPaths) {
    const text = fs.readFileSync(goModPath, "utf8");
    const match = text.match(/github\.com\/modelcontextprotocol\/go-sdk\s+(v\d+\.\d+\.\d+)/);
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

function checkNodeDep(findings, deps, rel, pkgName, { idBase, minVersion, okTitle, okNote = "", warnTitle, warnDetail }) {
  if (!deps[pkgName]) return;
  const spec = String(deps[pkgName]).trim();
  const cmp = compareSemver(spec, minVersion);
  findings.push(
    cmp === null || cmp >= 0
      ? makeFinding(uniqueId(findings, idBase, rel), "repo", "PASS", "none", okTitle, `${rel} uses ${pkgName} ${spec}${okNote}.`)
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
      minVersion: "2.0.4",
      okTitle: "MCP Apps SDK version",
      okNote: " (2.1.0 adds WebMCP interop)",
      warnTitle: "Outdated @modelcontextprotocol/ext-apps",
      warnDetail: "upgrade to 2.1.0.",
    });
  }
}

function stripComments(text) {
  return text.replace(
    /("(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*|#[^\r\n]*/g,
    (_, str) => str || "",
  );
}

function checkServerSourcePatterns(findings, absRepo, sourceFiles) {
  const mcpFiles = [];
  let repoHasOriginCheck = false;
  for (const file of sourceFiles) {
    let text;
    try {
      if (fs.statSync(file).size > 1_000_000) continue;
      text = fs.readFileSync(file, "utf8");
    } catch {
      continue;
    }
    const mightHaveOrigin = !repoHasOriginCheck && /Origin/.test(text);
    const mightHaveTransport = TRANSPORT_SYMBOL_RE.test(text);
    if (!mightHaveOrigin && !mightHaveTransport) continue;
    const code = stripComments(text);
    if (!repoHasOriginCheck && /Origin/.test(code) && /(?:StatusForbidden|403|allowedOrigin|Forbidden)/i.test(code)) {
      repoHasOriginCheck = true;
    }
    if (mightHaveTransport && TRANSPORT_SYMBOL_RE.test(code)) {
      mcpFiles.push({ rel: path.relative(absRepo, file), code });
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
    repoHasOriginCheck
      ? makeFinding("repo-origin-guard", "repo", "PASS", "none", "Origin validation check present", "Found Origin validation and 403 guard in server sources.")
      : makeFinding("repo-origin-guard", "repo", "WARN", "medium", "No Origin check detected in MCP server sources", `Check ${mcpFiles.map((f) => f.rel).join(", ")} and edge middleware for Origin allowlist returning 403.`),
  );
}

function parseFrontmatter(fm) {
  const result = {};
  const lines = fm.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
    if (!match) continue;
    const [, key, rawVal] = match;
    const raw = rawVal.trim();
    if (/^[|>][+-]?$/.test(raw)) {
      const block = [];
      for (let j = i + 1; j < lines.length; j += 1) {
        if (/^[ \t]+\S/.test(lines[j]) || lines[j].trim() === "") {
          block.push(lines[j].trim());
          i = j;
        } else {
          break;
        }
      }
      result[key] = block.join(" ").trim();
    } else if (raw.length >= 2 && ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'")))) {
      result[key] = raw.slice(1, -1).trim();
    } else {
      result[key] = raw;
    }
  }
  return result;
}

function checkSkillsDirectory(findings, absDir) {
  if (!fs.existsSync(absDir)) {
    findings.push(makeFinding("skills-dir", "extensions", "FAIL", "high", "Skills directory not found", absDir));
    return;
  }
  let candidates = [];
  if (fs.statSync(absDir).isFile()) {
    if (path.basename(absDir) === "SKILL.md") candidates = [absDir];
  } else if (fs.existsSync(path.join(absDir, "SKILL.md"))) {
    candidates = [path.join(absDir, "SKILL.md")];
  } else {
    candidates = fs
      .readdirSync(absDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => path.join(absDir, d.name, "SKILL.md"))
      .filter((p) => fs.existsSync(p));
  }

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
