#!/usr/bin/env node
/**
 * List test-audit candidates in a repository with deterministic, dependency-free detectors.
 * The report is a set of leads for read-only discovery, never a deletion verdict.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SKIPPED_DIRS = new Set([".git", "node_modules", "dist", "build", "vendor", ".next", "coverage", "__pycache__", "artifacts", "analysis", ".venv"]);
const TEST_DIRS = new Set(["test", "tests", "__tests__", "__mocks__", "testdata"]);
const FAMILY = { ".go": "go", ".py": "py", ...Object.fromEntries([".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".mts", ".cts"].map((ext) => [ext, "js"])) };
const UNSUPPORTED_CODE = new Set([".swift", ".kt", ".java", ".rs", ".rb", ".php", ".cs", ".c", ".cc", ".cpp", ".m", ".dart", ".scala", ".sh", ".vue", ".svelte"]);
const MANIFESTS = new Set(["package.json", "go.mod", "pyproject.toml", "setup.py", "setup.cfg"]);
const BUILD_CONFIG = /^(?:vite\.config|webpack\.config|rollup\.config|esbuild(?:\.config)?)\.[cm]?[jt]s$/;
const MAX_BYTES = 2 * 1024 * 1024;
const ENTRYPOINTS = new Set(["main", "init", "default", "GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]);
const GO_TEST_FUNC = /^(?:Test|Benchmark|Example|Fuzz)(?![a-z])/;

const IDENTIFIER = /[A-Za-z_$][\w$]*/g;
const IMPORT_LINE = /^[ \t]*(?:import\b|from\s+\S+\s+import\b).*$/gm;
const ASSERTION = /\bassert\w*|(?<![\w$])expect\s*\(|\bt\.(?:Fatal|Error|Fail)\w*|\bthrow\s+new\s+Error\b|\brequire\.[A-Z]\w*|\bpytest\.raises\b/g;
const DECLARATION = {
  go: /^func\s+Test\w*\s*\(/gm,
  js: /(?<![\w$.])(?<!function\s+)(?:test|it|describe)(?:\.\w+)?\s*\(/g,
  py: /^[ \t]*(?:async\s+)?def\s+test_\w*/gm,
};
const JS_TEST = /(?<![\w$.])(?<!function\s+)(?:test|it)(?:\.\w+)?\s*\(/g;
const JS_FUNCTION = /^[ \t]*(?:export\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(|^[ \t]*(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>\s*\{/gm;
const GO_FUNCTION = /^func\s+(\([^)]*\)\s*)?([A-Za-z_]\w*)\s*(?:\[[^\]]*\])?\([^)]*\)[^{\n]*\{/gm;
const PY_FUNCTION = /^([ \t]*)(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/gm;
const CALL = /([A-Za-z_$][\w$]*)\s*\(/g;
const GUARD = /\bt\.(?:Skip\w*|skip)\s*\(|\b(?:test|it|describe)\.(?:skip|todo)\b|\b(?:skip|todo)\s*:|\bpytest\.(?:skip|mark\.skip\w*)\b|@unittest\.skip\w*|\bprocess\.env\b|\bos\.Getenv\b|\bos\.environ\b/g;
const READS_TEXT = /\b(?:readFileSync|readFile|ReadFile)\s*\(|(?<![\w$.])open\s*\(/;
const STRING_CHECK = /\.includes\s*\(|\.match\s*\(|\bstrings\.Contains\w*\s*\(|\bregexp\.\w+/;
const MOCK = /\b(?:vi|jest)\.fn\b|\bhttptest\b|\bnock\b|\bmsw\b|mock|stub/gi;
const STRING_LITERAL = /(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g;
const CASE_ID = /\bid\s*:\s*(['"`])([^'"`\n]+)\1[^{}]*?\bsurface\s*:|\bsurface\s*:\s*(['"`])[^'"`\n]+\3[^{}]*?\bid\s*:\s*(['"`])([^'"`\n]+)\4/g;
const SURFACE = /\bsurface\s*:\s*(['"`])([^'"`\n]+)\1/g;
const DEFINITIONS = {
  go: [/^(?:func|type|const|var)\s+([A-Za-z_]\w*)/gm],
  js: [/^export\s+(?:declare\s+)?(?:async\s+)?(?:abstract\s+)?(?:function\s*\*?\s*|(?:class|const|let|var|type|interface|enum)\s+)([A-Za-z_$][\w$]*)/gm],
  py: [/^(?:async\s+def|def|class)\s+([A-Za-z_]\w*)/gm, /^([A-Z][A-Z0-9_]*)\s*(?::[^=\n]*)?=(?!=)/gm],
};
const GO_GROUP = /^(?:const|var|type)\s*\(\n([\s\S]*?)^\)/gm;
const CALL_CHAIN = /\s*\(/y;
const TEST_NAME = new RegExp(`\\s*${STRING_LITERAL.source}`, "y");

const isTestFile = (rel, packageTests) =>
  /\.(?:test|spec)\.\w+$|_test\.\w+$|^test_\w*\.py$|^test-[\w-]+\.[cm]?[jt]sx?$/.test(path.posix.basename(rel)) ||
  Boolean(packageTests?.has(rel));
const isQaArtifact = (rel) => rel === ".agents/qa" || rel.startsWith(".agents/qa/") || rel.includes("/.agents/qa/");
const isAgentPath = (rel) => rel === ".agents" || rel.startsWith(".agents/") || rel.includes("/.agents/");
const isTestSupport = (rel, qaSuiteSet, packageTests) =>
  isTestFile(rel, packageTests) ||
  path.posix.basename(rel) === "conftest.py" ||
  isQaArtifact(rel) ||
  qaSuiteSet.has(rel) ||
  rel.split("/").slice(0, -1).some((part) => TEST_DIRS.has(part.toLowerCase()));
const unique = (values) => [...new Set(values)].sort();

const CODE_EXT = /\.(?:[cm]?[jt]sx?|py|go)$/;
const CORPUS_EXT = /\.(?:[cm]?[jt]sx?|json|html?|vue|svelte|astro|mdx|py|go|swift|kt|xml|ya?ml|strings|xcstrings|toml)$/;
const LOCKFILES = new Set(["package-lock.json", "pnpm-lock.yaml", "yarn.lock"]);
const QA_SUITE_FILE = /(?:^|\/)\.agents\/qa\/suite\.mjs$/;
const QA_CONFIG_FILE = /(?:^|\/)\.agents\/qa\/config\.json$/;
const PERSONAL_HOME_PATH = /(?:^|[\s"'=]|file:\/\/)(?:\/Users\/[^/\s"']+|\/home\/[^/\s"']+|[A-Za-z]:[\\/]Users[\\/][^\\/\s"']+)/;
const QA_SELECTOR_CALL_Y = /(getByText|getByRole)\s*\(/y;
const TEXT_ARG_OPT = new RegExp(`^\\s*${STRING_LITERAL.source}(?=\\s*(?:,|$))`);
const ROLE_NAME_OPT = new RegExp(`\\bname\\s*:\\s*${STRING_LITERAL.source}(?=\\s*(?:,|\\}|$))`);
const LOCAL_HTTP_SERVER = /\b(?:createServer\s*\(|httptest\.New(?:TLS|Unstarted)?Server\s*\()/g;
const AUTH_FIXTURE_ROUTE = /\/(?:profile|session|identity|me)$/;
const SERVER_AUTH_HEADER_READ = /(?:\.headers\s*(?:\[\s*['"](?:cookie|authorization)['"]\s*\]|\.(?:cookie|authorization)\b|\.get\s*\(\s*['"](?:cookie|authorization)['"]\s*\))|\b(?:cookie|authorization)\b[^;\n=]*=\s*[\w$.]+\.headers\b|\.(?:Cookie|Cookies)\s*\(|\bHeader\.(?:Get|Values)\s*\(\s*['"](?:Cookie|Authorization)['"]\s*\)|\bHeader\s*\[\s*['"](?:Cookie|Authorization)['"]\s*\])/i;
const STATIC_USER_PAYLOAD = /["']?(?:user(?:_id|Id|name)?|email|account|authenticated|sub)["']?\s*:/;

function findPackageScriptTestFiles(root, files) {
  const fileSet = new Set(files);
  const referenced = new Set();
  const packageTexts = new Map();
  for (const pkgRel of files) {
    if (path.posix.basename(pkgRel) !== "package.json") continue;
    const raw = readText(path.join(root, pkgRel));
    if (!raw) continue;
    packageTexts.set(pkgRel, raw);
    let pkg;
    try { pkg = JSON.parse(raw); } catch { continue; }
    if (!pkg?.scripts || typeof pkg.scripts !== "object") continue;
    const pkgDir = path.posix.dirname(pkgRel);
    for (const [name, cmd] of Object.entries(pkg.scripts)) {
      if (!/^test(?:$|[:_-])/.test(name) || typeof cmd !== "string") continue;
      for (const token of cmd.split(/\s+/)) {
        const cleaned = token.replace(/^['"]|['";,]+$/g, "");
        if (!CODE_EXT.test(cleaned)) continue;
        const normalized = path.posix.normalize(pkgDir === "." ? cleaned : `${pkgDir}/${cleaned}`);
        if (fileSet.has(normalized)) referenced.add(normalized);
      }
    }
  }
  return { referenced, packageTexts };
}

function listFiles(root) {
  const skipped = new Set();
  const keep = (rel) => {
    const parts = rel.split("/");
    const at = parts.findIndex((part, index) => index < parts.length - 1 && SKIPPED_DIRS.has(part));
    if (at !== -1) skipped.add(parts.slice(0, at + 1).join("/"));
    return at === -1;
  };
  try {
    const out = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 1 << 28,
      stdio: ["ignore", "pipe", "ignore"],
    });
    return { discovery: "git", files: unique(out.split("\0").filter(Boolean)).filter(keep), skipped };
  } catch {
    // Not a Git work tree, or Git is missing: walk the directory instead.
  }
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const rel = dir ? `${dir}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (SKIPPED_DIRS.has(entry.name)) skipped.add(rel);
        else walk(rel);
      } else if (entry.isFile()) files.push(rel);
    }
  };
  walk("");
  return { discovery: "walk", files: files.sort(), skipped };
}

function readText(abs) {
  try {
    const stat = fs.statSync(abs);
    if (!stat.isFile() || stat.size > MAX_BYTES) return null;
    const buffer = fs.readFileSync(abs);
    return buffer.includes(0) ? null : buffer.toString("utf8");
  } catch {
    // Tracked files can be deleted or replaced by a directory in the work tree.
    return null;
  }
}

/** Return the index of the bracket that closes the one at `open`, skipping strings and comments, or -1. */
function closingIndex(text, open) {
  if (open < 0) return -1;
  const closer = text[open] === "(" ? ")" : "}";
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === "/" && text[i + 1] === "/") {
      i = text.indexOf("\n", i);
      if (i === -1) return -1;
    } else if (ch === "/" && text[i + 1] === "*") {
      i = text.indexOf("*/", i + 2) + 1;
      if (i === 0) return -1;
    } else if (ch === '"' || ch === "'" || ch === "`") {
      i = stringEnd(text, i);
      if (i === -1) return -1;
    } else if (ch === text[open]) depth += 1;
    else if (ch === closer && --depth === 0) return i;
  }
  return -1;
}

function stringEnd(text, start) {
  for (let i = start + 1; i < text.length; i += 1) {
    if (text[i] === "\\") i += 1;
    else if (text[i] === text[start]) return i;
    else if (text[i] === "\n" && text[start] !== "`") return -1;
  }
  return -1;
}

/** Return the test blocks and helper functions in a file. `head` is the declaration and `start` includes decorators. */
function blocksOf({ text, family }) {
  const blocks = [];
  const add = (name, test, head, end, start = head) => end !== -1 && name && blocks.push({ name, test, head, start, end });
  const nameAt = (index) => {
    TEST_NAME.lastIndex = index;
    return TEST_NAME.exec(text)?.[2];
  };
  if (family === "js") {
    for (const match of text.matchAll(JS_TEST)) {
      let open = match.index + match[0].length - 1;
      let end = closingIndex(text, open);
      const name = nameAt(open + 1);
      // A table call such as `test.each(rows)(name, fn)` keeps its name and body in the next call.
      for (CALL_CHAIN.lastIndex = end + 1; end !== -1 && CALL_CHAIN.test(text); CALL_CHAIN.lastIndex = end + 1) {
        open = CALL_CHAIN.lastIndex - 1;
        end = closingIndex(text, open);
      }
      add(name ?? nameAt(open + 1), true, match.index, end);
    }
    for (const match of text.matchAll(JS_FUNCTION)) {
      const params = match[1] ? closingIndex(text, match.index + match[0].length - 1) : -1;
      const open = match[2] ? match.index + match[0].length - 1 : params < 0 ? -1 : text.indexOf("{", params);
      add(match[1] ?? match[2], false, match.index, closingIndex(text, open));
    }
  } else if (family === "go") {
    for (const match of text.matchAll(GO_FUNCTION)) add(match[2], !match[1] && /^Test/.test(match[2]), match.index, closingIndex(text, match.index + match[0].length - 1));
  } else {
    for (const match of text.matchAll(PY_FUNCTION)) {
      const test = match[2].startsWith("test_");
      let start = match.index;
      while (test && start > 0 && /^[ \t]*@/.test(text.slice(text.lastIndexOf("\n", start - 2) + 1, start))) start = text.lastIndexOf("\n", start - 2) + 1;
      // The body ends before the next non-blank line indented no deeper than the `def`.
      const dedent = new RegExp(`\\n(?![ \\t]{${match[1].length + 1}})(?=[ \\t]*\\S)`, "g");
      dedent.lastIndex = closingIndex(text, match.index + match[0].length - 1);
      if (dedent.lastIndex > 0) add(match[2], test, match.index, dedent.test(text) ? dedent.lastIndex - 1 : text.length - 1, start);
    }
  }
  return blocks;
}

function assertionCount(span, helpers) {
  let count = span.replace(IMPORT_LINE, "").match(ASSERTION)?.length ?? 0;
  for (const [, name] of span.matchAll(CALL)) if (helpers?.has(name)) count += 1;
  return count;
}

/** Return the names of test-support functions that assert directly or through another such function. */
function assertionHelpers(files) {
  const candidates = files.flatMap((file) => file.blocks.filter((block) => !block.test).map((block) => ({ name: block.name, span: file.text.slice(block.start, block.end + 1) })));
  const helpers = new Set();
  for (let grew = true; grew; ) {
    grew = false;
    for (const { name, span } of candidates) {
      if (!helpers.has(name) && assertionCount(span, helpers) > 0) {
        helpers.add(name);
        grew = true;
      }
    }
  }
  return helpers;
}

function definitions(file) {
  const source = file.code ?? file.text;
  const names = [];
  for (const pattern of DEFINITIONS[file.family]) for (const match of source.matchAll(pattern)) names.push(match[1]);
  if (file.family === "go") {
    for (const group of source.matchAll(GO_GROUP)) for (const match of group[1].matchAll(/^\t([A-Za-z_]\w*)/gm)) names.push(match[1]);
  }
  const counts = new Map();
  for (const name of names) {
    if (ENTRYPOINTS.has(name) || name === "_" || /^__\w+__$/.test(name) || (file.family === "go" && GO_TEST_FUNC.test(name))) continue;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return counts;
}

/** Return `text` without line and block comments, skipping strings, so prose never counts as a caller. */
function stripComments(text, family, { preserveLines = false } = {}) {
  const line = family === "py" ? "#" : "//";
  let code = "";
  let from = 0;
  for (let i = 0; i < text.length; i += 1) {
    const block = family !== "py" && text.startsWith("/*", i);
    if (text[i] === '"' || text[i] === "'" || text[i] === "`") i = Math.max(i, stringEnd(text, i));
    else if (block || text.startsWith(line, i)) {
      const closeAt = block ? text.indexOf("*/", i + 2) : text.indexOf("\n", i);
      const stop = closeAt === -1 ? text.length : block ? closeAt + 2 : closeAt;
      code += text.slice(from, i) + (preserveLines ? text.slice(i, stop).replace(/[^\n]/g, " ") : "");
      from = stop;
      i = from - 1;
    }
  }
  return code + text.slice(from);
}

function countTokens(text, into) {
  for (const [token] of text.matchAll(IDENTIFIER)) into.set(token, (into.get(token) ?? 0) + 1);
}

function routesIn(text) {
  const routes = new Set();
  for (const [, , raw] of text.matchAll(STRING_LITERAL)) {
    const value = raw
      .replace(/\$\{[^}]*\}/g, "*")
      .replace(/^[a-z]+:\/\/[^/]+/i, "")
      .replace(/^\*(?=\/)/, "")
      .split(/[?#]/)[0];
    if (/^\/[\w.~*:{}-]+(?:\/[\w.~*:{}-]*)*$/.test(value) && /[a-z]/i.test(value)) routes.add(value.replace(/\/(?::\w+|\{\w+\}|\*)(?=\/|$)/g, "/*"));
  }
  return routes;
}

function routeMatches(a, b) {
  const [left, right] = [a.split("/"), b.split("/")];
  return left.length === right.length && left.every((part, index) => part === right[index] || part === "*" || right[index] === "*");
}

function parseQaSuite(rel, text) {
  return {
    path: rel,
    caseIds: unique([...text.matchAll(CASE_ID)].map((match) => match[2] ?? match[5])),
    surfaces: unique([...text.matchAll(SURFACE)].map((match) => match[2])),
    routes: unique(routesIn(text)),
  };
}

function readQaSuites(root, files, qaSuiteOpt) {
  if (qaSuiteOpt) {
    const rel = path.relative(root, path.resolve(root, qaSuiteOpt)).split(path.sep).join("/");
    const text = readText(path.join(root, rel));
    if (text === null) throw new Error(`QA suite not readable: ${qaSuiteOpt}`);
    return { suites: [parseQaSuite(rel, text)], texts: new Map([[rel, text]]) };
  }
  const suitePaths = files
    .filter((rel) => QA_SUITE_FILE.test(rel))
    .sort((a, b) => (a === ".agents/qa/suite.mjs" ? -1 : b === ".agents/qa/suite.mjs" ? 1 : a.localeCompare(b)));
  const suites = [];
  const texts = new Map();
  for (const rel of suitePaths) {
    const text = readText(path.join(root, rel));
    if (text === null) continue;
    suites.push(parseQaSuite(rel, text));
    texts.set(rel, text);
  }
  return { suites, texts };
}

function findPersonalHomePaths(value, field, configFile, hits) {
  if (typeof value === "string") {
    if (PERSONAL_HOME_PATH.test(value)) hits.push({ configFile, field, value });
  } else if (Array.isArray(value)) {
    value.forEach((entry, index) => findPersonalHomePaths(entry, `${field}[${index}]`, configFile, hits));
  } else if (value && typeof value === "object") {
    for (const [key, entry] of Object.entries(value)) {
      findPersonalHomePaths(entry, field ? `${field}.${key}` : key, configFile, hits);
    }
  }
}

function unescapeSimpleLiteral(raw) {
  return raw.replace(/\\(['"`\\])/g, "$1");
}

// Keep evidence within one literal journey. Helpers and generated cases still need manual review.
function browserProofGaps(suiteFile, code) {
  let line = 1;
  let scanned = 0;
  const gaps = [];
  for (const match of code.matchAll(CASE_ID)) {
    const start = code.lastIndexOf("{", match.index);
    const end = closingIndex(code, start);
    if (end < match.index) continue;
    const id = match[2] ?? match[5];
    const body = code.slice(start, end + 1);
    const calls = body.replace(STRING_LITERAL, "");
    while (scanned < match.index) if (code[scanned++] === "\n") line += 1;
    const add = (reason) => gaps.push({ suiteFile, line, id, reason });
    const scroll = /scroll/i.test(id) || /\bcapabilities\s*:\s*\[[^\]]*['"]scroll['"]/.test(body);
    const input = /\.(?:wheel|touchGesture)\s*\(/.test(calls);
    const scripted = /\.(?:overflow|scroll(?:Top|Height|To|By|IntoView|IntoViewIfNeeded))\b/.test(calls);
    const unchecked = input && !/\.(?:assert|waitForFunction)\b|\bexpect\s*\(/.test(calls);
    if (scroll && ((!input && scripted) || unchecked) && !/\.assertScrollReachable\s*\(/.test(calls)) {
      add("Check real scroll input and reachable controls");
    }
    const oauth = /oauth|callback/i.test(id) || /\bsurface\s*:\s*['"]oauth['"]/i.test(body);
    if (oauth && /\.waitForURL\s*\(/.test(calls) &&
        !/\.(?:assertDirectRedirect|redirectedFrom)\s*\(/.test(calls) &&
        !/['"](?:location|framenavigated)['"]/i.test(body)) {
      add("Check the first destination before the final URL");
    }
  }
  return gaps;
}

function extractSelectorTexts(suiteFile, code) {
  const items = [];
  let line = 1;
  let scanned = 0;
  for (let i = 0; i < code.length; i += 1) {
    const ch = code[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      const end = stringEnd(code, i);
      if (end === -1) break;
      i = end;
      continue;
    }
    if (ch !== "g" || (i > 0 && /[\w$]/.test(code[i - 1]))) continue;
    QA_SELECTOR_CALL_Y.lastIndex = i;
    const match = QA_SELECTOR_CALL_Y.exec(code);
    if (!match) continue;
    while (scanned < i) if (code[scanned++] === "\n") line += 1;
    const selector = match[1];
    const open = i + match[0].length - 1;
    const close = closingIndex(code, open);
    if (close === -1) continue;
    const argsText = code.slice(open + 1, close);
    const target = selector === "getByText" ? argsText : argsText.includes(",") ? argsText.slice(argsText.indexOf(",") + 1) : null;
    const m = target?.match(selector === "getByText" ? TEXT_ARG_OPT : ROLE_NAME_OPT);
    if (!m || (m[1] === "`" && m[2].includes("${"))) continue;
    const text = unescapeSimpleLiteral(m[2]);
    if (text.length >= 4 && /\p{L}/u.test(text)) items.push({ suiteFile, line, selector, text });
  }
  return items;
}

/**
 * Scan a repository and return test-audit candidates.
 *
 * @param {string} root Repository directory to scan.
 * @param {{qaSuite?: string}} [opts] Optional QA suite path, relative to `root` or absolute.
 */
export function surfaceCandidates(root, opts = {}) {
  root = path.resolve(root);
  const { discovery, files, skipped } = listFiles(root);
  const manifestDirs = new Set(files.filter((rel) => MANIFESTS.has(path.posix.basename(rel))).map((rel) => path.posix.dirname(rel)));
  const { referenced: packageTests, packageTexts } = findPackageScriptTestFiles(root, files);
  const buildConfigs = files.filter((rel) => BUILD_CONFIG.test(path.posix.basename(rel)));
  const { suites: qaSuites, texts: qaSuiteTexts } = readQaSuites(root, files, opts.qaSuite);
  const qaSuite = qaSuites[0] ?? null;
  const qaSuiteSet = new Set(qaSuites.map((suite) => suite.path));
  const qaRoutes = unique(qaSuites.flatMap((suite) => suite.routes));
  const pendingSelectors = new Map();
  const qaBrowserProofGaps = [];
  for (const [suiteFile, rawText] of qaSuiteTexts) {
    const code = stripComments(rawText, "js", { preserveLines: true });
    qaBrowserProofGaps.push(...browserProofGaps(suiteFile, code));
    for (const candidate of extractSelectorTexts(suiteFile, code)) {
      const needle = candidate.text.toLowerCase();
      let entry = pendingSelectors.get(needle);
      if (!entry) {
        entry = { candidates: [], needsUnescape: /['"`\\]/.test(needle) };
        pendingSelectors.set(needle, entry);
      }
      entry.candidates.push(candidate);
    }
  }
  let sawCorpusFile = false;
  const unsupported = {};
  const unreadable = [];
  const sources = [];
  for (const rel of files) {
    const ext = path.posix.extname(rel);
    if (UNSUPPORTED_CODE.has(ext)) unsupported[ext] = (unsupported[ext] ?? 0) + 1;
    const isDecl = /\.d\.[cm]?ts$/.test(rel);
    const support = isTestSupport(rel, qaSuiteSet, packageTests);
    const inFamily = Boolean(FAMILY[ext]) && !isDecl;
    const inCorpus =
      pendingSelectors.size > 0 &&
      CORPUS_EXT.test(rel) &&
      !support &&
      !isAgentPath(rel) &&
      !LOCKFILES.has(path.posix.basename(rel)) &&
      !isDecl;
    if (!inFamily && !inCorpus) continue;
    const text = qaSuiteTexts.get(rel) ?? packageTexts.get(rel) ?? readText(path.join(root, rel));
    if (text === null) {
      if (inFamily) unreadable.push(rel);
      continue;
    }
    if (inCorpus) {
      sawCorpusFile = true;
      const lower = text.toLowerCase();
      let unescapedLower = null;
      for (const [needle, entry] of pendingSelectors) {
        if (lower.includes(needle)) {
          pendingSelectors.delete(needle);
          continue;
        }
        if (!entry.needsUnescape || !lower.includes("\\")) continue;
        unescapedLower ??= unescapeSimpleLiteral(lower);
        if (unescapedLower.includes(needle)) pendingSelectors.delete(needle);
      }
    }
    if (inFamily) sources.push({ rel, text, family: FAMILY[ext], test: isTestFile(rel, packageTests), support });
  }

  const packageOf = (file) => {
    let dir = path.posix.dirname(file.rel);
    if (file.family === "go") return `${dir}#${file.text.match(/^package\s+(\w+)/m)?.[1] ?? ""}`;
    while (dir !== "." && !manifestDirs.has(dir)) dir = path.posix.dirname(dir);
    return dir;
  };
  const nonTestTokens = { go: new Map(), js: new Map(), py: new Map() };
  const testTokens = { go: new Map(), js: new Map(), py: new Map() };
  for (const file of sources) {
    file.code = stripComments(file.text, file.family);
    if (!file.support) countTokens(file.code, nonTestTokens[file.family]);
    else {
      const key = packageOf(file);
      if (!testTokens[file.family].has(key)) testTokens[file.family].set(key, new Map());
      countTokens(file.code, testTokens[file.family].get(key));
    }
  }

  const defined = sources.filter((source) => !source.support).map((file) => ({ file, defs: definitions(file) }));
  for (const { file, defs } of defined) {
    for (const [symbol, count] of defs) nonTestTokens[file.family].set(symbol, Math.max(0, (nonTestTokens[file.family].get(symbol) ?? 0) - count));
  }
  const testOnlySeams = [];
  for (const { file, defs } of defined) {
    const pkg = packageOf(file);
    for (const symbol of defs.keys()) {
      const nonTestCallers = nonTestTokens[file.family].get(symbol) ?? 0;
      if (nonTestCallers > 0) continue;
      let samePkgTestCallers = 0;
      let otherPkgTestCallers = 0;
      for (const [key, tokens] of testTokens[file.family]) {
        if (key === pkg) samePkgTestCallers += tokens.get(symbol) ?? 0;
        else otherPkgTestCallers += tokens.get(symbol) ?? 0;
      }
      if (samePkgTestCallers + otherPkgTestCallers > 0) testOnlySeams.push({ symbol, definedIn: file.rel, nonTestCallers, samePkgTestCallers, otherPkgTestCallers });
    }
  }

  const support = sources.filter((file) => file.support);
  for (const file of support) file.blocks = blocksOf(file);
  const helpers = Object.fromEntries(["go", "js", "py"].map((family) => [family, assertionHelpers(support.filter((file) => file.family === family))]));
  const tests = sources.filter((file) => file.test && !qaSuiteSet.has(file.rel));
  const undercountedScripts = [];
  const bundleGrepsWithBuildGuards = [];
  const assertionFreeTests = [];
  const envGatedOrSkippedTests = [];
  const qaSuiteOverlap = [];
  const unauthenticatedAuthFixtures = [];
  const qaConfigPortability = [];
  const staleQaSelectors = sawCorpusFile
    ? [...pendingSelectors.values()].flatMap((entry) => entry.candidates)
    : [];
  for (const rel of files.filter((entry) => QA_CONFIG_FILE.test(entry))) {
    const raw = readText(path.join(root, rel));
    if (!raw) continue;
    try {
      findPersonalHomePaths(JSON.parse(raw), "", rel, qaConfigPortability);
    } catch {
      // Malformed config JSON is handled by project checks elsewhere.
    }
  }
  for (const file of support) {
    const routes = [];
    let serverKind = null;
    for (const serverMatch of file.code.matchAll(LOCAL_HTTP_SERVER)) {
      const open = serverMatch.index + serverMatch[0].length - 1;
      const end = closingIndex(file.code, open);
      const span = file.code.slice(serverMatch.index, end === -1 ? file.code.length : end + 1);
      if (SERVER_AUTH_HEADER_READ.test(span) || !STATIC_USER_PAYLOAD.test(span)) continue;
      const matchedRoutes = [...routesIn(span)].filter((route) => AUTH_FIXTURE_ROUTE.test(route));
      if (matchedRoutes.length) {
        routes.push(...matchedRoutes);
        serverKind ??= serverMatch[0].startsWith("createServer") ? "createServer" : serverMatch[0].replace(/\s*\($/, "");
      }
    }
    if (routes.length) {
      unauthenticatedAuthFixtures.push({ testFile: file.rel, routes: unique(routes), serverKind });
    }
  }
  for (const file of tests) {
    const assertions = assertionCount(file.text, helpers[file.family]);
    const declarationCount = file.text.match(DECLARATION[file.family])?.length ?? 0;
    if (file.family !== "go" && assertions >= 5 && declarationCount === 0) undercountedScripts.push({ testFile: file.rel, assertionCount: assertions, declarationCount });

    const guards = buildConfigs.filter((config) => {
      const dir = path.posix.dirname(config);
      return dir === "." || file.rel.startsWith(`${dir}/`);
    });
    if (guards.length && READS_TEXT.test(file.text) && STRING_CHECK.test(file.text)) bundleGrepsWithBuildGuards.push({ testFile: file.rel, buildConfigs: guards });

    let line = 1;
    let scanned = 0;
    for (const { name, head, start, end } of file.blocks.filter((block) => block.test).sort((a, b) => a.head - b.head)) {
      while (scanned < head) if (file.text[scanned++] === "\n") line += 1;
      const span = file.text.slice(start, end + 1);
      const block = { testFile: file.rel, name, line, assertionCount: assertionCount(span, helpers[file.family]) };
      const blockGuards = unique(span.match(GUARD)?.map((guard) => guard.replace(/[\s(:]+$/, "")) ?? []);
      if (blockGuards.length) envGatedOrSkippedTests.push({ ...block, guards: blockGuards });
      else if (block.assertionCount === 0) assertionFreeTests.push(block);
    }

    const mocks = unique(file.text.match(MOCK)?.map((signal) => signal.toLowerCase()) ?? []);
    if (qaRoutes.length && mocks.length) {
      const testRoutes = [...routesIn(file.text)];
      const routes = qaRoutes.filter((route) => testRoutes.some((testRoute) => routeMatches(route, testRoute)));
      if (routes.length) qaSuiteOverlap.push({ testFile: file.rel, routes, mocks });
    }
  }

  return {
    root,
    discovery,
    filesScanned: sources.length,
    testOnlySeams,
    undercountedScripts,
    bundleGrepsWithBuildGuards,
    assertionFreeTests,
    envGatedOrSkippedTests,
    qaSuiteOverlap,
    unauthenticatedAuthFixtures,
    qaConfigPortability,
    staleQaSelectors,
    qaBrowserProofGaps,
    qaSuite,
    qaSuites,
    notAudited: { skippedDirectories: unique(skipped), unsupportedLanguages: unsupported, unreadableFiles: unreadable },
  };
}

const SECTIONS = [
  ["testOnlySeams", "Test-only seams", (s) => `${s.symbol} in ${s.definedIn}: nonTest=${s.nonTestCallers} samePkgTests=${s.samePkgTestCallers} otherPkgTests=${s.otherPkgTestCallers}`],
  ["undercountedScripts", "Undercounted test scripts", (s) => `${s.testFile}: ${s.assertionCount} assertions, ${s.declarationCount} declarations`],
  ["bundleGrepsWithBuildGuards", "Source greps under build guards", (s) => `${s.testFile}: ${s.buildConfigs.join(", ")}`],
  ["assertionFreeTests", "Assertion-free tests", (s) => `${s.testFile}:${s.line} ${s.name}`],
  ["envGatedOrSkippedTests", "Skipped or environment-gated tests", (s) => `${s.testFile}:${s.line} ${s.name} (${s.guards.join(", ")})`],
  ["qaSuiteOverlap", "Unit mocks overlapping QA routes", (s) => `${s.testFile}: ${s.routes.join(", ")} (${s.mocks.join(", ")})`],
  ["unauthenticatedAuthFixtures", "Unauthenticated auth fixtures", (s) => `${s.testFile}: ${s.routes.join(", ")} (${s.serverKind})`],
  ["qaConfigPortability", "Non-portable QA config paths", (s) => `${s.configFile}:${s.field} -> ${s.value}`],
  ["qaBrowserProofGaps", "Browser checks to review", (s) => `${s.suiteFile}:${s.line} ${s.id}: ${s.reason}`],
  ["staleQaSelectors", "Candidate stale QA selectors", (s) => `${s.suiteFile}:${s.line} ${s.selector} "${s.text}"`],
];

/**
 * Render a report as `json`, `markdown` or `text`.
 *
 * @param {ReturnType<typeof surfaceCandidates>} report Report from `surfaceCandidates`.
 * @param {"json" | "markdown" | "text"} [format] Output format.
 */
export function formatReport(report, format = "text") {
  if (format === "json") return `${JSON.stringify(report, null, 2)}\n`;
  const [heading, item] = format === "markdown" ? ["## ", "- "] : ["", "  "];
  const lines = [`${format === "markdown" ? "# " : ""}Test-audit candidates in ${report.root} (${report.filesScanned} files, ${report.discovery})`];
  for (const [key, title, describe] of SECTIONS) lines.push("", `${heading}${title} (${report[key].length})`, ...report[key].map((entry) => item + describe(entry)));
  const { qaSuite, qaSuites, notAudited } = report;
  lines.push(
    "",
    `${heading}Scope`,
    item + (qaSuite ? `QA suite ${qaSuite.path}: ${qaSuite.caseIds.length} cases, ${qaSuite.routes.length} routes, surfaces ${qaSuite.surfaces.join(", ") || "none"}` : "QA suite: none found"),
    ...(qaSuites.length > 1 ? [`${item}All QA suites (${qaSuites.length}): ${qaSuites.map((s) => s.path).join(", ")}`] : []),
    `${item}Not audited directories: ${notAudited.skippedDirectories.join(", ") || "none"}`,
    `${item}Not audited languages: ${Object.entries(notAudited.unsupportedLanguages).map(([ext, count]) => `${ext} (${count})`).join(", ") || "none"}`,
    `${item}Unreadable files: ${notAudited.unreadableFiles.length}`,
  );
  return `${lines.join("\n")}\n`;
}

function parseArgs(argv) {
  const opts = { root: ".", format: "text" };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") opts.help = true;
    else if (["--root", "--qa-suite", "--format"].includes(arg) && argv[i + 1] !== undefined) opts[arg === "--qa-suite" ? "qaSuite" : arg.slice(2)] = argv[++i];
    else throw new Error(`Unknown or incomplete argument: ${arg}`);
  }
  if (!["json", "markdown", "text"].includes(opts.format)) throw new Error(`Invalid --format "${opts.format}". Expected json|markdown|text.`);
  return opts;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    process.stdout.write(
      opts.help
        ? "Usage: surface-candidates.mjs --root <dir> [--qa-suite <path>] [--format json|markdown|text]\n"
        : formatReport(surfaceCandidates(opts.root, opts), opts.format),
    );
  } catch (err) {
    process.stderr.write(`surface-candidates error: ${err.message}\n`);
    process.exitCode = 2;
  }
}
