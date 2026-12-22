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
const FAMILY = { ".go": "go", ".py": "py", ".swift": "swift", ...Object.fromEntries([".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".mts", ".cts"].map((ext) => [ext, "js"])) };
const UNSUPPORTED_CODE = new Set([".kt", ".java", ".rs", ".rb", ".php", ".cs", ".c", ".cc", ".cpp", ".m", ".dart", ".scala", ".sh", ".vue", ".svelte"]);
const MANIFESTS = new Set(["package.json", "go.mod", "pyproject.toml", "setup.py", "setup.cfg", "Package.swift"]);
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
const SKIP_GUARD_TEST = /\bt\.(?:Skip\w*|skip)\s*\(|\b(?:test|it|describe)\.(?:skip(?:If)?|todo)\b|\b(?:skip|todo)\s*:|\bskipIf\s*[:(]|\bpytest\.(?:skip|mark\.skip\w*)\b|@unittest\.skip\w*/;
const SKIP_GUARD = new RegExp(SKIP_GUARD_TEST.source, "g");
const ENV_REF_TEST = /\b(?:process\.env|os\.Getenv|os\.environ)\b/;
const ENV_REF = new RegExp(ENV_REF_TEST.source, "g");
const GATE_ACTION = /\b(?:return|skip(?:If|if|Unless)?|Blocked)\b|\bt\.Skip\w*|\bpytest\.skip\b/;
const SKIP_CALL_WITH_ENV = /\b(?:(?:test|it|describe)\.(?:skip(?:If)?)|t\.(?:Skip\w*|skip)|pytest\.(?:skip|mark\.skip\w*)|unittest\.skip\w*|skipIf)\s*\(/g;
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

const SWIFT_HARNESS_FILE = /(?:SelfTest|Snapshots)\.swift$/;
const SWIFT_HARNESS_NAME = /(?:Snapshots?|SelfTest)$/;
const SWIFT_TYPES = new Set(["struct", "class", "enum", "actor", "protocol", "extension"]);
const SWIFT_TOKEN = /((?:(?:@[\w.]+(?:\((?:[^()]|\([^()]*\))*\))?|\b(?:public|private|fileprivate|internal|open|package|static|final|override|class|lazy|weak|unowned|nonisolated|mutating|nonmutating|convenience|required|dynamic|indirect|optional|distributed)(?:\(\w+\))?)\s+)*)(?<![.\w`])(?:(struct|class|enum|actor|protocol|extension|func|var|let)\s+`?([A-Za-z_][\w.]*)|(init)\b[?!]?(?=\s*[(<]))|#Preview\b|[{}()]/g;
const SWIFT_UNREACHABLE = /\b(?:private|fileprivate)\b(?!\s*\()|\boverride\b|@(?:main|objc\w*|IB\w+|NSManaged|NSApplicationMain|UIApplicationMain)\b/;
// Members of a type that adopts one of these from outside the repository are called by the framework, not by name.
// Delegate protocols ask for functions, so a property of a delegate stays a candidate.
const SWIFT_CALLBACK_TYPE = /(?:Delegate|DataSource|Handler|Representable|Style|Intent|Provider)$/;
const SWIFT_FRAMEWORK_NAMES = new Set(["CodingKeys", "allCases", "body", "debugDescription", "description", "encode", "errorDescription", "failureReason", "hash", "id", "layoutSubviews", "makeBody", "makeCoordinator", "package", "previews", "rawValue", "recoverySuggestion"]);
// Property wrappers that read their value from the environment or storage, never from the caller.
const SWIFT_INJECTED = /@(?:Environment|EnvironmentObject|FocusState|FocusedValue|FocusedBinding|Namespace|AppStorage|SceneStorage|GestureState)\b/;
const JSX_COMPONENT = /^[ \t]*(export\s+(?:default\s+)?)?(?:(?:async\s+)?function\s+([A-Z][\w$]*)\s*(?:<[^(]*>)?|const\s+([A-Z][\w$]*)\s*(?::[^=\n]*)?=\s*(?:(?:React\.)?(?:memo|forwardRef)\s*(?:<[^(]*>)?\(\s*)*(?:function\s*[\w$]*\s*)?(?:<[^(]*>)?)\(/gm;
const JSX_ATTRIBUTE = /\s*(?:([A-Za-z_][\w:.-]*)(?:\s*=\s*([{"']))?|(\{)\s*\.\.\.|\/?>)/y;

const STORY_FILE = /\.stories\.[cm]?[jt]sx?$/;
const JS_IMPORT = /^[ \t]*import\s+([^"';]+?)\s*from\s*["']([^"']+)["']/gm;
const TS_CONFIG = /^[jt]sconfig[\w.-]*\.json$/;

const isTestFile = (rel, packageTests) =>
  /Tests\.swift$|\.(?:test|spec)\.\w+$|_test\.\w+$|^test_\w*\.py$|^test-[\w-]+\.[cm]?[jt]sx?$/.test(path.posix.basename(rel)) ||
  Boolean(packageTests?.has(rel));
const isQaArtifact = (rel) => rel === ".agents/qa" || rel.startsWith(".agents/qa/") || rel.includes("/.agents/qa/");
const isAgentPath = (rel) => rel === ".agents" || rel.startsWith(".agents/") || rel.includes("/.agents/");
const isTestSupport = (rel, qaSuiteSet, packageTests) =>
  isTestFile(rel, packageTests) ||
  path.posix.basename(rel) === "conftest.py" ||
  isQaArtifact(rel) ||
  qaSuiteSet.has(rel) ||
  SWIFT_HARNESS_FILE.test(rel) ||
  rel.split("/").slice(0, -1).some((part) => TEST_DIRS.has(part.toLowerCase()) || (rel.endsWith(".swift") && part.endsWith("Tests")));
const blank = (text) => text.replace(/[^\n]/g, " ");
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
  const packageNames = [];
  for (const pkgRel of files) {
    if (path.posix.basename(pkgRel) !== "package.json") continue;
    const raw = readText(path.join(root, pkgRel));
    if (!raw) continue;
    packageTexts.set(pkgRel, raw);
    let pkg;
    try { pkg = JSON.parse(raw); } catch { continue; }
    if (typeof pkg?.name === "string") packageNames.push(pkg.name);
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
  return { referenced, packageTexts, packageNames };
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
  const closer = { "(": ")", "{": "}", "[": "]" }[text[open]];
  if (!closer) return -1;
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

/** Blank Swift comments and string text at the same length, keeping interpolated code. A string leaves one `0`. */
function maskSwift(text) {
  let out = "";
  const skip = (from, to) => (out += blank(text.slice(from, to)));
  const scan = (from, interpolated) => {
    let depth = 0;
    let i = from;
    while (i < text.length) {
      const string = (text[i] === "#" || text[i] === '"') && /^(#*)("""|")/.exec(text.slice(i, i + 12));
      if (text.startsWith("//", i)) {
        const end = text.indexOf("\n", i);
        skip(i, end === -1 ? text.length : end);
        i = end === -1 ? text.length : end;
      } else if (text.startsWith("/*", i)) {
        const start = i;
        let nested = 0;
        do {
          if (text.startsWith("/*", i)) nested += 1;
          else if (text.startsWith("*/", i)) nested -= 1;
          else { i += 1; continue; }
          i += 2;
        } while (nested > 0 && i < text.length);
        skip(start, i);
      } else if (string) {
        const [open, hashes, quote] = string;
        out += "0".padEnd(open.length);
        i += open.length;
        while (i < text.length && !text.startsWith(quote + hashes, i) && (quote.length === 3 || text[i] !== "\n")) {
          if (!text.startsWith(`\\${hashes}`, i)) skip(i, ++i);
          else {
            const next = i + 1 + hashes.length;
            skip(i, next);
            if (text[next] === "(") i = scan(next, true);
            else skip(next, (i = next + 1));
          }
        }
        if (text.startsWith(quote + hashes, i)) skip(i, (i += open.length));
      } else {
        out += text[i];
        if (text[i] === "(") depth += 1;
        else if (text[i] === ")") depth -= 1;
        i += 1;
        if (interpolated && depth === 0) return i;
      }
    }
    return i;
  };
  scan(0, false);
  return out;
}

/** Return Swift declarations with their enclosing type. `local` marks one inside a function, accessor or closure. */
function swiftDeclarations(code) {
  const declarations = [];
  const stack = [];
  let parens = 0;
  let pending = null;
  for (const match of code.matchAll(SWIFT_TOKEN)) {
    const [token, modifiers = "", keyword, typeOrMember, init] = match;
    if (token === "(") parens += 1;
    else if (token === ")") parens -= 1;
    else if (token === "{") {
      const owner = pending?.parens === parens ? pending : null;
      if (owner) {
        owner.open = match.index;
        pending = null;
      }
      // A `{}` default inside a parameter list must not end the declaration that waits for its body.
      stack.push({ owner, parens, pending });
    } else if (token === "}") {
      const closed = stack.pop();
      if (closed?.owner) closed.owner.end = match.index;
      parens = closed?.parens ?? 0;
      pending = closed?.pending ?? null;
    } else {
      const at = match.index + token.length;
      const kind = keyword ?? init ?? "preview";
      const header = SWIFT_TYPES.has(kind) ? code.slice(at, code.indexOf("{", at)).split(/\bwhere\b/)[0] : "";
      pending = {
        kind, modifiers, at, parens,
        name: typeOrMember ?? kind,
        start: match.index,
        inherits: header.replace(/^\s*<[^:]*(?::[^>]*)?>/, "").replace(/^\s*:/, "").split(/[,&]/).map((name) => name.trim().replace(/^@\w+\s+/, "")).filter(Boolean),
        scope: stack.at(-1)?.owner ?? null,
        local: stack.some(({ owner }) => !owner || !SWIFT_TYPES.has(owner.kind)),
      };
      declarations.push(pending);
    }
  }
  return declarations;
}

/** Move self-test and snapshot code that ships inside a Swift app source out of `code` and into `harnessCode`. */
function splitSwiftHarness(file, views) {
  const spans = file.declarations.filter(({ kind, name, inherits, open, end }) => {
    if (file.support || end === undefined) return false;
    if (kind === "preview" || inherits.includes("PreviewProvider")) return true;
    if (kind === "func") return name.endsWith("SelfTest");
    if (!SWIFT_TYPES.has(kind) || views.has(name) || !SWIFT_HARNESS_NAME.test(name)) return false;
    // A data type such as `AudioSnapshot` draws nothing, so it stays production code.
    return name.endsWith("SelfTest") || [...file.code.slice(open, end).matchAll(CALL)].some(([, callee]) => views.has(callee));
  });
  const inside = (index) => spans.some(({ start, end }) => index >= start && index <= end);
  file.functions = file.declarations.filter(({ kind, end }) => kind === "func" && end !== undefined);
  file.declarations = file.declarations.filter(({ start }) => !inside(start));
  const source = file.code;
  const put = (text, { start, end }, part) => text.slice(0, start) + part + text.slice(end + 1);
  file.harnessCode = spans.length ? blank(source) : "";
  for (const span of spans) {
    const part = source.slice(span.start, span.end + 1);
    file.code = put(file.code, span, blank(part));
    file.harnessCode = put(file.harnessCode, span, part);
  }
}

function swiftDefinitions(file, requirements, types, inherits) {
  file.plainNames = new Set();
  const counts = new Map();
  for (const { kind, name, modifiers, scope, local } of file.declarations) {
    if (local || kind === "extension" || kind === "init" || ENTRYPOINTS.has(name) || name === "_" || SWIFT_FRAMEWORK_NAMES.has(name) || requirements.has(name)) continue;
    if (SWIFT_UNREACHABLE.test(modifiers) || scope?.kind === "protocol" || scope?.name === "CodingKeys") continue;
    let owner = scope;
    while (owner && !SWIFT_UNREACHABLE.test(owner.modifiers.replace(/@\w+/g, ""))) owner = owner.scope;
    if (owner) continue;
    const member = scope && !SWIFT_TYPES.has(kind);
    if (member && scope.inherits.some((type) => (SWIFT_CALLBACK_TYPE.test(type) && !types.has(type) && (kind === "func" || !type.endsWith("Delegate"))) || (kind !== "func" && /^(?:Codable|Encodable)$/.test(type)))) continue;
    // Another declaration of the type can adopt the delegate, whose callbacks start with its subject: `menuDidClose` for `NSMenuDelegate`.
    if (member && kind === "func" && inherits.get(scope.name).some((type) => type.endsWith("Delegate") && !types.has(type) && name.toLowerCase().startsWith(type.replace(/^[A-Z]{2}(?=[A-Z][a-z])|Delegate$/g, "").toLowerCase()))) continue;
    counts.set(name, (counts.get(name) ?? 0) + 1);
    if (!member) file.plainNames.add(name);
  }
  return counts;
}

function splitTopLevel(text) {
  const parts = [];
  // Hide generic arguments, whose commas do not separate anything here.
  let flat = text.replace(/[-=]>/g, "__");
  for (let last; last !== flat; ) {
    last = flat;
    flat = flat.replace(/(?<=\w)<[\w\s.,:?!&|()[\]]*>/g, (generic) => "_".repeat(generic.length));
  }
  for (let from = 0; from <= text.length; ) {
    const end = scanBalancedUntil(flat, from, new Set([","]), true);
    if (text.slice(from, end).trim()) parts.push(text.slice(from, end).trim());
    from = end + 1;
  }
  return parts;
}

const bracketEnd = (code, open) => scanBalancedUntil(code, open + 1, new Set([{ "(": ")", "{": "}", "[": "]" }[code[open]]]));

/** Return the initializers callers can use for each SwiftUI view in a file. */
function swiftComponents(file, views) {
  const parameter = (text) => {
    const [, label, type = ""] = /^(?:@\w+\s+)*(\w+)(?:\s+\w+)?\s*:\s*([\s\S]*)$/.exec(text) ?? [];
    const [declared, fallback] = type.split(/(?<![=!<>])=(?!=)/);
    return { name: label === "_" ? /^(?:@\w+\s+)*_\s+(\w+)/.exec(text)?.[1] ?? label : label, label, optional: fallback !== undefined || /\?\s*$/.test(declared), required: fallback === undefined, closure: /->/.test(declared) };
  };
  return file.declarations
    .filter(({ kind, name, local }) => kind === "struct" && !local && views.has(name))
    .map((view) => {
      const members = (kinds) => file.declarations.filter((entry) => kinds.includes(entry.kind) && !entry.local && (entry.scope === view || (entry.scope?.kind === "extension" && entry.scope.name === view.name)));
      const inits = members(["init"]).map((entry) => {
        const open = file.code.indexOf("(", entry.at);
        return { own: entry.scope === view, parameters: splitTopLevel(file.code.slice(open + 1, bracketEnd(file.code, open))).map(parameter) };
      });
      const memberwise = members(["var", "let"])
        .filter(({ scope, modifiers }) => scope === view && !/\b(?:static|private|fileprivate|lazy)\b(?!\s*\()/.test(modifiers) && !SWIFT_INJECTED.test(modifiers))
        .flatMap(({ kind, name, modifiers, at }) => {
          const stop = scanBalancedUntil(file.code, at, new Set(["\n", ";", "=", "{"]), true);
          const type = file.code.slice(at, stop);
          const assigned = file.code[stop] === "=";
          if ((kind === "let" && assigned) || /^\{(?!\s*(?:did|will)Set\b)/.test(file.code.slice(stop, stop + 200))) return [];
          const optional = /\?\s*$/.test(type);
          return [{ name, label: name, optional: assigned || optional, required: !assigned && !(kind === "var" && optional && !/@Binding\b/.test(modifiers)), closure: /->/.test(type) || /@\w+Builder\b/.test(modifiers) }];
        });
      return {
        name: view.name,
        file,
        shared: !/\b(?:private|fileprivate)\b/.test(view.modifiers),
        signatures: [...inits.map(({ parameters }) => parameters), ...(inits.some(({ own }) => own) ? [] : [memberwise])],
      };
    });
}

/** Return the parameters a Swift construction passes, or null when `Name` at `index` is not a construction. */
function swiftSite(code, index, component, functions) {
  let at = index + component.name.length;
  if (/(?:->|<|==|\b(?:struct|extension|class|is|as[?!]?|some|any)|\bvar\s+\w+\s*:)\s*$/.test(code.slice(Math.max(0, index - 80), index))) return null;
  if (code[at] === "<") at += /^<[^(){}]*>/.exec(code.slice(at, at + 200))?.[0].length ?? 0;
  while (code[at] === " ") at += 1;
  if (code[at] !== "(" && code[at] !== "{") return null;
  const labels = [];
  // A helper that forwards its own `= nil` parameter passes nothing whenever its caller leaves it out.
  const forwardsNil = (value) => {
    const owner = /^\w+$/.test(value) && functions.findLast(({ start, end }) => start < index && index < end && new RegExp(`[(,]\\s*(?:\\w+\\s+)?${value}\\s*:`).test(code.slice(start, index)));
    // An unwrapped or rebound name holds a value here.
    return Boolean(owner) && !new RegExp(`\\b(?:let|var)\\s+${value}\\b|\\b${value}\\s+in\\b`).test(code.slice(owner.open, index)) && new RegExp(`[(,]\\s*(?:\\w+\\s+)?${value}\\s*:[^,=]*=\\s*nil\\b`).test(code.slice(owner.start, owner.open));
  };
  if (code[at] === "(") {
    const end = bracketEnd(code, at);
    if (end === -1) return null;
    for (const text of splitTopLevel(code.slice(at + 1, end))) {
      const [, label = "_", value] = /^(?:(\w+)\s*:(?!:))?\s*([\s\S]*)$/.exec(text);
      labels.push({ label, value: value.trim() === "nil" ? false : forwardsNil(value.trim()) ? "sometimes" : true });
    }
    at = end + 1;
  }
  let trailing = /^\s*\{/.exec(code.slice(at, at + 200));
  while (trailing) {
    labels.push({ label: trailing[1] ?? null, value: true });
    at = bracketEnd(code, at + trailing[0].length - 1) + 1;
    trailing = at > 0 && /^\s*(\w+)\s*:\s*\{/.exec(code.slice(at, at + 200));
  }
  for (const signature of component.signatures) {
    const left = [...signature];
    const passed = new Map();
    const fits = labels.filter(({ label }) => label !== null).every(({ label, value }) => {
      const found = left.findIndex((parameter) => parameter.label === label);
      if (found !== -1) passed.set(left.splice(found, 1)[0].name, value);
      return found !== -1;
    });
    if (fits && labels.some(({ label }) => label === null)) {
      // The unlabelled closure fills a parameter after the last one passed in parentheses.
      const inside = [...passed.keys()].slice(0, labels.findIndex(({ label }) => label === null));
      const last = signature.findLastIndex(({ name }) => inside.includes(name));
      const closures = left.filter((parameter) => parameter.closure && signature.indexOf(parameter) > last);
      const target = closures.find(({ required }) => required) ?? closures[0];
      if (!target) continue;
      left.splice(left.indexOf(target), 1);
      passed.set(target.name, true);
    }
    if (fits && left.every(({ required }) => !required)) return { passed, parameters: signature, unknown: false };
  }
  return { passed: new Map(labels.filter(({ label }) => label && label !== "_").map(({ label, value }) => [label, value])), parameters: [], unknown: true };
}

/** Return the prop names a TypeScript props type marks optional, following names declared in `types`. */
function optionalProps(type, file, types, seen = new Set()) {
  const names = [];
  let outer = "";
  for (let i = 0; i < type.length; i += 1) {
    const end = "({[".includes(type[i]) ? bracketEnd(type, i) : -1;
    if (end === -1) {
      outer += type[i];
      continue;
    }
    if (type[i] === "{") {
      let body = type.slice(i + 1, end);
      for (let j = 0; j < body.length; j += 1) {
        const close = "({[".includes(body[j]) ? bracketEnd(body, j) : -1;
        if (close !== -1) body = body.slice(0, j) + " ".repeat(close - j + 1) + body.slice(close + 1);
      }
      for (const match of body.matchAll(/(?:^|[;,\n])\s*(?:readonly\s+)?([A-Za-z_$][\w$]*)\?\s*:/g)) names.push(match[1]);
    }
    i = end;
  }
  for (const [name] of outer.matchAll(IDENTIFIER)) {
    const found = types.get(name)?.filter((entry, _, all) => entry.file === file || all.length === 1);
    if (!found?.length || seen.has(name)) continue;
    seen.add(name);
    names.push(...optionalProps(found[0].text, found[0].file, types, seen));
  }
  return names;
}

function jsxComponents(file, types) {
  return [...file.drawn.matchAll(JSX_COMPONENT)].map((match) => {
    const open = match.index + match[0].length - 1;
    const params = file.drawn.slice(open + 1, bracketEnd(file.drawn, open));
    const destructured = /^\s*\{/.exec(params);
    const close = destructured ? bracketEnd(params, destructured[0].length - 1) : -1;
    const defaults = close === -1 ? [] : splitTopLevel(params.slice(destructured[0].length, close)).flatMap((entry) => /^([\w$]+)[^=]*=(?!=|>)/.exec(entry)?.[1] ?? []);
    const name = match[2] ?? match[3];
    // `const Panel: FC<Props> =` and `forwardRef<Element, Props>(` name the props before the parameter list.
    const typed = [params.slice(Math.max(close + 1, params.indexOf(":") + (close === -1 ? 1 : 0))), ...(match[3] ? [match[0]] : [])];
    const optional = unique([...defaults, ...typed.flatMap((type) => optionalProps(type, file, types))]);
    return { name, file, shared: Boolean(match[1]) || new RegExp(`\\bexport\\s*(?:default\\s+(?:[\\w$.]+\\()*${name}\\b|\\{[^}]*\\b${name}\\b)`).test(file.drawn), parameters: optional.map((name) => ({ name, optional: true })) };
  });
}

/** Return the props a JSX element passes. A spread hides the rest, so it marks the site unknown. */
function jsxSite(code, index, component) {
  if (code[index - 1] !== "<" || /[\w$)\]]/.test(code[index - 2] ?? "")) return null;
  const passed = new Map();
  let unknown = false;
  let at = index + component.name.length;
  for (let depth = 0; at < code.length && (depth > 0 || code[at] === "<"); at += 1) {
    if (code[at] === "<") depth += 1;
    else if (code[at] === ">" && code[at - 1] !== "=") depth -= 1;
  }
  JSX_ATTRIBUTE.lastIndex = at;
  for (let match = JSX_ATTRIBUTE.exec(code); match; match = JSX_ATTRIBUTE.exec(code)) {
    const [token, name, value, spread] = match;
    if (!name && !spread) {
      if (token.endsWith("/>")) return { passed, parameters: component.parameters, unknown };
      return { passed: passed.set("children", true), parameters: component.parameters, unknown };
    }
    const open = spread ? match.index + token.indexOf("{") : JSX_ATTRIBUTE.lastIndex - 1;
    const end = spread || value === "{" ? bracketEnd(code, open) : value ? code.indexOf(value, open + 1) : open;
    if (end === -1) return null;
    if (spread) unknown = true;
    else passed.set(name, code.slice(open + 1, end).trim() !== "undefined" || value !== "{");
    JSX_ATTRIBUTE.lastIndex = end + 1;
  }
  return null;
}

const lineAt = (code, index) => code.slice(0, index).split("\n").length;

/** Compare how production and tests construct each UI component. `localImports` lists workspace packages and path aliases. */
function findRenderDrift(sources, views, localImports) {
  const isLocal = (from) => /^[./#]/.test(from) || localImports.some((name) => (name.includes("*") ? from.startsWith(name.split("*")[0]) : from === name));
  const drawing = sources.filter((file) => file.family === "swift" || (file.family === "js" && !/\.[cm]?ts$/.test(file.rel)));
  const types = new Map();
  for (const file of sources) {
    if (file.family !== "js") continue;
    file.foreign = new Set([...file.code.matchAll(JS_IMPORT)].filter(([, , from]) => !isLocal(from)).flatMap(([, names]) => names.replace(/[\w$]+\s+as\s+/g, "").match(IDENTIFIER)));
    // JSX text and attributes allow an apostrophe, a URL and a multi-line string that plain script does not.
    const plain = file.text.replace(/(?<=[a-z])'(?=[a-z])|(?<=:)\/\//gi, blank).replace(/(?<=[\w-]=)"([^"\n]*\n[^"]*)"/g, (_, value) => `{${blank(value)}}`);
    file.drawn = maskStrings(stripComments(plain, "js", { preserveLines: true }), "js");
    for (const match of file.drawn.matchAll(/^[ \t]*(?:export\s+)?(?:interface\s+([A-Za-z_$][\w$]*)|type\s+([A-Za-z_$][\w$]*)[^=\n]*=)/gm)) {
      const from = match.index + match[0].length;
      const open = file.drawn.indexOf("{", from);
      const end = match[1] ? bracketEnd(file.drawn, open) + 1 : scanBalancedUntil(file.drawn, from, new Set([";"]), true);
      const name = match[1] ?? match[2];
      types.set(name, [...(types.get(name) ?? []), { file, text: file.drawn.slice(from, end).split(/\n(?=(?:export|function|const|type|interface|import)\b)/)[0].replace(/^\s*extends\b/, "") }]);
    }
  }
  const components = new Map();
  for (const file of drawing) {
    for (const component of file.family === "swift" ? swiftComponents(file, views) : jsxComponents(file, types)) {
      const key = `${file.family}:${component.name}`;
      components.set(key, [...(components.get(key) ?? []), { ...component, sites: [] }]);
    }
  }
  for (const file of drawing) {
    const parts = file.family === "swift" ? [[file.code, file.support], [file.harnessCode, true]] : [[file.drawn, file.support]];
    for (const [code, harness] of parts) {
      for (const { 0: name, index } of code.matchAll(/(?<![\w$])[A-Z][\w$]*/g)) {
        const named = components.get(`${file.family}:${name}`);
        if (!named || file.foreign?.has(name)) continue;
        // A same-file component shadows shared ones, and two shared ones cannot be told apart by name.
        const shared = named.filter((component) => component.shared && !component.file.support);
        const component = named.find((entry) => entry.file === file) ?? (shared.length === 1 ? shared[0] : null);
        const site = component && (file.family === "swift" ? swiftSite : jsxSite)(code, index, component, file.functions);
        if (site) component.sites.push({ ...site, harness, file, code, index });
      }
    }
  }
  const drift = [];
  for (const { name: component, file, sites } of [...components.values()].flat()) {
    const production = sites.filter(({ harness }) => !harness);
    const tests = sites.filter(({ harness }) => harness);
    if (file.support || !production.length || !tests.length) continue;
    const state = ({ passed, unknown }, parameter) => passed.get(parameter) ?? (unknown ? null : false);
    for (const parameter of unique(sites.flatMap(({ parameters }) => parameters.filter(({ optional }) => optional).map(({ name }) => name)))) {
      const add = (kind, passes) => {
        const testSites = unique(tests.filter((site) => [passes, "sometimes"].includes(state(site, parameter))).map((site) => `${site.file.rel}:${(site.line ??= lineAt(site.code, site.index))}`));
        if (testSites.length) drift.push({ component, parameter, kind, definedIn: file.rel, testSites });
      };
      if (production.every((site) => state(site, parameter) === true)) add("omitted-in-tests", false);
      if (production.every((site) => state(site, parameter) === false)) add("only-in-tests", true);
    }
  }
  return drift;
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
      code += text.slice(from, i) + (preserveLines ? blank(text.slice(i, stop)) : "");
      from = stop;
      i = from - 1;
    }
  }
  return code + text.slice(from);
}

function countTokens(text, into, pattern = IDENTIFIER) {
  for (const [token] of text.matchAll(pattern)) into.set(token, (into.get(token) ?? 0) + 1);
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

function maskStrings(text, family) {
  let out = "";
  let from = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch !== '"' && ch !== "'" && ch !== "`") continue;
    if (family === "py" && ch !== "`" && text.startsWith(ch.repeat(3), i)) {
      const end = text.indexOf(ch.repeat(3), i + 3);
      if (end === -1) continue;
      out += text.slice(from, i + 3) + blank(text.slice(i + 3, end)) + text.slice(end, end + 3);
      from = end + 3;
      i = end + 2;
      continue;
    }
    const end = stringEnd(text, i);
    if (end === -1) continue;
    out += text.slice(from, i + 1) + blank(text.slice(i + 1, end)) + text[end];
    from = end + 1;
    i = end;
  }
  return out + text.slice(from);
}

function scanBalancedUntil(text, from, stops, stopOnUnmatched = false) {
  let depth = 0;
  for (let i = from; i < text.length; i += 1) {
    const ch = text[i];
    if (depth === 0 && stops.has(ch)) return i;
    if (ch === "(" || ch === "[" || ch === "{") depth += 1;
    else if (ch === ")" || ch === "]" || ch === "}") {
      if (depth === 0) return stopOnUnmatched ? i : -1;
      depth -= 1;
    }
  }
  return stopOnUnmatched ? text.length : -1;
}

function readJsBranch(text, from) {
  let pos = from;
  while (pos < text.length && /\s/.test(text[pos])) pos += 1;
  if (text[pos] === "{") {
    const close = closingIndex(text, pos);
    const end = close === -1 ? text.length : close;
    return { body: text.slice(pos + 1, end), next: close === -1 ? text.length : close + 1 };
  }
  const end = scanBalancedUntil(text, pos, new Set([";", "\n"]), true);
  return { body: text.slice(pos, end), next: text[end] === ";" ? end + 1 : end };
}

function readPyBranch(text, from, indent) {
  const nl = text.indexOf("\n", from);
  const lineEnd = nl === -1 ? text.length : nl;
  const inline = text.slice(from, lineEnd);
  if (inline.trim()) return { body: inline, nextLine: lineEnd + 1 };
  if (nl === -1) return { body: "", nextLine: text.length };
  let pos = nl + 1;
  while (pos < text.length) {
    const nextNl = text.indexOf("\n", pos);
    const end = nextNl === -1 ? text.length : nextNl;
    const line = text.slice(pos, end);
    if (line.trim() && line.match(/^[ \t]*/)[0].length <= indent) break;
    pos = nextNl === -1 ? text.length : nextNl + 1;
  }
  return { body: text.slice(nl + 1, pos), nextLine: pos };
}

function envGuardsIn(code, masked, family) {
  if (!ENV_REF_TEST.test(code)) return [];
  const found = [];
  const addIfGated = (cond, body, elseBody = "") => {
    const envs = cond.match(ENV_REF);
    if (envs && (GATE_ACTION.test(body) || (elseBody && GATE_ACTION.test(elseBody)))) found.push(...envs);
  };
  for (const match of masked.matchAll(SKIP_CALL_WITH_ENV)) {
    const open = match.index + match[0].length - 1;
    const end = closingIndex(masked, open);
    const stop = end === -1 ? masked.length : end;
    const isPyMark = /^(?:pytest\.mark\.skip|unittest\.skip)/.test(match[0]);
    const raw = (isPyMark ? code : masked).slice(open + 1, stop);
    const head = isPyMark ? raw : raw.split(/=>|\bfunction\b|\{/)[0];
    const envs = head.match(ENV_REF);
    if (envs) found.push(...envs);
  }
  if (family === "js") {
    for (const match of masked.matchAll(/\b(?:skip|skipIf)\s*:\s*/g)) {
      const start = match.index + match[0].length;
      const stop = scanBalancedUntil(masked, start, new Set([",", ";", "\n"]), true);
      const envs = masked.slice(start, stop).match(ENV_REF);
      if (envs) found.push(...envs);
    }
    for (const match of masked.matchAll(/\bif\s*\(/g)) {
      if (match.index > 0 && masked[match.index - 1] === ".") continue;
      const open = match.index + match[0].length - 1;
      const close = closingIndex(masked, open);
      if (close === -1) continue;
      const consequent = readJsBranch(masked, close + 1);
      const after = consequent.next + (masked.slice(consequent.next).match(/^\s*/)?.[0].length ?? 0);
      const elseBody = /^else\b(?!\s+if\b)/.test(masked.slice(after)) ? readJsBranch(masked, after + 4).body : "";
      addIfGated(masked.slice(open + 1, close), consequent.body, elseBody);
    }
  } else if (family === "go") {
    for (const match of masked.matchAll(/\bif\b/g)) {
      if (match.index > 0 && masked[match.index - 1] === ".") continue;
      const brace = scanBalancedUntil(masked, match.index + 2, new Set(["{"]));
      if (brace === -1) continue;
      const close = closingIndex(masked, brace);
      const body = masked.slice(brace + 1, close === -1 ? masked.length : close);
      let elseBody = "";
      if (close !== -1) {
        const elseMatch = masked.slice(close + 1).match(/^[ \t]*else\b(?![ \t]+if\b)[ \t]*\{/);
        if (elseMatch) {
          const elseOpen = close + 1 + elseMatch[0].length - 1;
          const elseClose = closingIndex(masked, elseOpen);
          elseBody = masked.slice(elseOpen + 1, elseClose === -1 ? masked.length : elseClose);
        }
      }
      addIfGated(masked.slice(match.index + 2, brace), body, elseBody);
    }
  } else {
    for (const match of masked.matchAll(/^([ \t]*)(?:el)?if\b/gm)) {
      const indent = match[1];
      const condStart = match.index + match[0].length;
      const colon = scanBalancedUntil(masked, condStart, new Set([":"]));
      if (colon === -1) continue;
      const { body, nextLine } = readPyBranch(masked, colon + 1, indent.length);
      let elseBody = "";
      if (nextLine < masked.length) {
        const elseLine = masked.slice(nextLine).match(new RegExp(`^${indent}else[ \\t]*:`));
        if (elseLine) elseBody = readPyBranch(masked, nextLine + elseLine[0].length, indent.length).body;
      }
      addIfGated(masked.slice(condStart, colon), body, elseBody);
    }
  }
  return found;
}

function hasNarrowViewport(calls) {
  if (/\bemulateTouch\s*\(/.test(calls)) return true;
  for (const match of calls.matchAll(/\b(?:setViewportSize\s*\(|viewports?\s*[:=]\s*[[{])/g)) {
    const open = match.index + match[0].length - 1;
    const end = closingIndex(calls, open);
    const span = calls.slice(open, end === -1 ? calls.length : end + 1);
    if (span.startsWith("[") && span.slice(1, -1).split(",").some((value) => Number(value) > 0 && Number(value) <= 500)) return true;
    for (const [, width] of span.matchAll(/\bwidth\s*:\s*(\d+)\b/g)) {
      const px = Number(width);
      if (px > 0 && px <= 500) return true;
    }
  }
  return false;
}

function overflowCalls(calls) {
  const matrices = /\.assert(?:Layout|LocaleFit)\s*\(/g;
  let result = "";
  let from = 0;
  for (const match of calls.matchAll(matrices)) {
    const start = match.index + match[0].length - 1;
    const end = closingIndex(calls, start);
    if (end > start && /\bcheckOverflow\s*:\s*false\b/.test(calls.slice(start, end))) {
      result += calls.slice(from, match.index);
      from = end + 1;
    }
  }
  return result + calls.slice(from);
}

// Keep evidence within one literal journey. Helpers and generated cases still need manual review.
function browserProofGaps(suiteFile, code) {
  let line = 1;
  let scanned = 0;
  const gaps = [];
  let checkedMobileOverflow = hasNarrowViewport(overflowCalls(code.replace(STRING_LITERAL, "")));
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
    if (!checkedMobileOverflow && /\.(?:overflow|assertLayout|assertLocaleFit)\s*\(/.test(overflowCalls(calls))) {
      checkedMobileOverflow = true;
      add("Check overflow at a mobile viewport too");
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
 * @param {{qaSuite?: string, harness?: string[], allow?: string[]}} [opts] QA suite path, relative to `root` or absolute,
 * path prefixes that hold test harness code, and reviewed `symbol` or `component.parameter` exceptions.
 */
export function surfaceCandidates(root, opts = {}) {
  root = path.resolve(root);
  const { discovery, files, skipped } = listFiles(root);
  const manifestDirs = new Set(files.filter((rel) => MANIFESTS.has(path.posix.basename(rel))).map((rel) => path.posix.dirname(rel)));
  const { referenced: packageTests, packageTexts, packageNames } = findPackageScriptTestFiles(root, files);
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
    const support = isTestSupport(rel, qaSuiteSet, packageTests) || Boolean(opts.harness?.some((prefix) => rel.startsWith(prefix)));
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

  const missingHarness = (opts.harness ?? []).find((prefix) => !files.some((rel) => rel.startsWith(prefix)));
  if (missingHarness !== undefined) throw new Error(`--harness matches no file: ${missingHarness}`);

  const packageOf = (file) => {
    let dir = path.posix.dirname(file.rel);
    if (file.family === "go") return `${dir}#${file.text.match(/^package\s+(\w+)/m)?.[1] ?? ""}`;
    while (dir !== "." && !manifestDirs.has(dir)) dir = path.posix.dirname(dir);
    return dir;
  };
  const nonTestTokens = { go: new Map(), js: new Map(), py: new Map(), swift: new Map() };
  const testTokens = { go: new Map(), js: new Map(), py: new Map(), swift: new Map() };
  const swiftFiles = sources.filter((file) => file.family === "swift");
  for (const file of swiftFiles) {
    file.code = maskSwift(file.text);
    file.declarations = swiftDeclarations(file.code);
  }
  const swiftDeclared = swiftFiles.filter((file) => !file.support).flatMap((file) => file.declarations);
  const swiftViews = new Set(swiftDeclared.filter(({ inherits }) => inherits.includes("View")).map(({ name }) => name));
  const swiftTypes = new Set(swiftDeclared.filter(({ kind }) => SWIFT_TYPES.has(kind) && kind !== "extension").map(({ name }) => name));
  const swiftInherits = new Map();
  for (const { name, inherits } of swiftDeclared) swiftInherits.set(name, [...(swiftInherits.get(name) ?? []), ...inherits]);
  const swiftRequirements = new Set(swiftDeclared.filter(({ scope }) => scope?.kind === "protocol").map(({ name }) => name));
  for (const file of swiftFiles) splitSwiftHarness(file, swiftViews);
  for (const file of sources) {
    file.code ??= stripComments(file.text, file.family);
    const testCode = file.support ? file.code : file.harnessCode;
    if (!file.support) countTokens(file.code, nonTestTokens[file.family]);
    if (testCode) {
      const key = packageOf(file);
      if (!testTokens[file.family].has(key)) testTokens[file.family].set(key, new Map());
      countTokens(testCode, testTokens[file.family].get(key));
      if (file.family === "swift") countTokens(testCode, testTokens.swift.get(key), /\.[A-Za-z_]\w*/g);
    }
  }

  const defined = sources.filter((source) => !source.support).map((file) => ({ file, defs: file.family === "swift" ? swiftDefinitions(file, swiftRequirements, swiftTypes, swiftInherits) : definitions(file) }));
  for (const { file, defs } of defined) {
    for (const [symbol, count] of defs) nonTestTokens[file.family].set(symbol, Math.max(0, (nonTestTokens[file.family].get(symbol) ?? 0) - count));
  }
  const testOnlySeams = [];
  for (const { file, defs } of defined) {
    const pkg = packageOf(file);
    for (const symbol of defs.keys()) {
      const nonTestCallers = nonTestTokens[file.family].get(symbol) ?? 0;
      if (nonTestCallers > 0) continue;
      // Tests reach a Swift member through a dot. A bare match is usually a local with the same name.
      const token = file.family === "swift" && !file.plainNames.has(symbol) ? `.${symbol}` : symbol;
      let samePkgTestCallers = 0;
      let otherPkgTestCallers = 0;
      for (const [key, tokens] of testTokens[file.family]) {
        if (key === pkg) samePkgTestCallers += tokens.get(token) ?? 0;
        else otherPkgTestCallers += tokens.get(token) ?? 0;
      }
      if (samePkgTestCallers + otherPkgTestCallers > 0) testOnlySeams.push({ symbol, definedIn: file.rel, nonTestCallers, samePkgTestCallers, otherPkgTestCallers });
    }
  }

  const localImports = [
    ...packageNames.flatMap((name) => [name, `${name}/*`]),
    ...files.filter((rel) => TS_CONFIG.test(path.posix.basename(rel))).flatMap((rel) => [...(readText(path.join(root, rel)) ?? "").matchAll(/"([^"\n]+)"\s*:\s*\[/g)].map(([, alias]) => alias)),
  ];
  // A story draws a component like a test does, but a symbol it uses still has a caller.
  const drawing = sources.map((file) => (STORY_FILE.test(file.rel) ? { ...file, support: true } : file));
  const renderDrift = findRenderDrift(drawing, swiftViews, localImports);
  const driftName = ({ component, parameter }) => `${component}.${parameter}`;
  const found = new Set([...testOnlySeams.map(({ symbol }) => symbol), ...renderDrift.map(driftName)]);
  const allow = opts.allow ?? [];
  const stale = allow.filter((name) => !found.has(name));
  if (stale.length) throw new Error(`--allow matches nothing: ${stale.join(", ")}`);

  // Swift is audited for seams and render drift only.
  const support = sources.filter((file) => file.support && file.family !== "swift");
  for (const file of support) file.blocks = blocksOf(file);
  const helpers = Object.fromEntries(["go", "js", "py"].map((family) => [family, assertionHelpers(support.filter((file) => file.family === family))]));
  const tests = support.filter((file) => file.test && !qaSuiteSet.has(file.rel));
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
      let blockGuards = [];
      if (SKIP_GUARD_TEST.test(span) || ENV_REF_TEST.test(span)) {
        const code = stripComments(span, file.family);
        const masked = maskStrings(code, file.family);
        blockGuards = unique([
          ...(masked.match(SKIP_GUARD)?.map((guard) => guard.replace(/[\s(:]+$/, "")) ?? []),
          ...envGuardsIn(code, masked, file.family),
        ]);
      }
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
    testOnlySeams: testOnlySeams.filter(({ symbol }) => !allow.includes(symbol)),
    renderDrift: renderDrift.filter((entry) => !allow.includes(driftName(entry))),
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
  ["renderDrift", "Components tests draw differently", (s) => `${s.component}.${s.parameter} ${s.kind} in ${s.definedIn}: ${s.testSites.join(", ")}`],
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
  const opts = { root: ".", format: "text", harness: [], allow: [], failOn: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") opts.help = true;
    else if (["--root", "--qa-suite", "--format"].includes(arg) && argv[i + 1] !== undefined) opts[arg === "--qa-suite" ? "qaSuite" : arg.slice(2)] = argv[++i];
    else if (["--harness", "--allow"].includes(arg) && argv[i + 1]) opts[arg.slice(2)].push(argv[++i]);
    else if (arg === "--fail-on" && argv[i + 1]) opts.failOn.push(...argv[++i].split(","));
    else throw new Error(`Unknown or incomplete argument: ${arg}`);
  }
  if (!["json", "markdown", "text"].includes(opts.format)) throw new Error(`Invalid --format "${opts.format}". Expected json|markdown|text.`);
  const unknownKey = opts.failOn.find((key) => !SECTIONS.some(([name]) => name === key));
  if (unknownKey !== undefined) throw new Error(`Invalid --fail-on "${unknownKey}". Expected ${SECTIONS.map(([key]) => key).join("|")}.`);
  return opts;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    if (opts.help) process.stdout.write("Usage: surface-candidates.mjs --root <dir> [--qa-suite <path>] [--harness <path-prefix>]... [--allow <symbol|component.parameter>]... [--fail-on <key[,key]>] [--format json|markdown|text]\n");
    else {
      const report = surfaceCandidates(opts.root, opts);
      process.stdout.write(formatReport(report, opts.format));
      if (opts.failOn.some((key) => report[key].length)) process.exitCode = 1;
    }
  } catch (err) {
    process.stderr.write(`surface-candidates error: ${err.message}\n`);
    process.exitCode = 2;
  }
}
