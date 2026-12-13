#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

export const RULES = [
  "code-in-subject",
  "missing-text-part",
  "missing-color-scheme",
];

const SKIP_DIRS = new Set([
  ".astro",
  ".build",
  ".git",
  ".next",
  ".nuxt",
  ".pytest_cache",
  ".ruff_cache",
  ".svelte-kit",
  ".turbo",
  ".venv",
  ".vercel",
  ".wrangler",
  "analysis",
  "build",
  "Carthage",
  "coverage",
  "DerivedData",
  "dist",
  "dist-demo",
  "node_modules",
  "out",
  "output",
  "playwright-report",
  "Pods",
  "target",
  "test-results",
  "vendor",
  "venv",
]);

const TEST_DIRS = new Set(["test", "tests", "__tests__", "__mocks__", "fixtures", "mock", "mocks", "testdata"]);
const TEST_FILE_RE = /(?:\.(?:test|spec)\.[A-Za-z0-9]+|_test\.(?:go|py))$|^test_.*\.py$/;
const CODE_EXTS = new Set([".go", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".py"]);
const TEMPLATE_EXTS = new Set([".html", ".htm", ".tmpl", ".gohtml", ".tpl", ".hbs", ".handlebars", ".mjml", ".liquid", ".ejs", ".njk", ".jinja", ".j2", ".txt", ".json"]);
const MAX_FILE_BYTES = 500_000;

// A file is an email file when it sends mail or when it is a template inside a mail path.
const MAIL_WORD = String.raw`(?:e-?mails?|mail(?:ers?|s)?)`;
const MAIL_PATH_RE = new RegExp(String.raw`(?:^|[/_.-])${MAIL_WORD}(?=[/_.-]|$)`, "i");
const MAIL_DIR_RE = new RegExp(`^${MAIL_WORD}$`, "i");
const MAIL_SOURCE_RE =
  /\b(?:mailer?|email)\.Message\s*\{|\b(?:email|mail)Template\b|\bsendMail\s*\(|\bsend_mail\s*\(|nodemailer|smtplib|MIMEText\(|add_alternative\(|EmailMultiAlternatives|SendEmailCommand|\bemails\.send\s*\(|@react-email\/|gomail\.|mail\.NewMsg\(/i;
const SUBJECT_RE = /\bsubject\b["']?\]?\s*[:=]\s*(?:([\w.]+)\(\s*)?f?(["'`])((?:\\.|(?!\2)[^\\\n])*)\2/gi;
const CODE_PLACEHOLDER_RE = /\{\{\s*\.?\s*(?:code|otp|pin|otpCode|verificationCode)\s*\}\}|\$\{\s*[\w.]*?(?:code|otp|pin)\s*\}|\{\s*(?:code|otp|pin)\s*\}/i;
const CODE_ARG_RE = /^\s*\+\s*[\w.]*?(?:code|otp|pin)\b/i;
const CODE_CALL_ARG_RE = /^\s*,\s*[\w.]*?(?:code|otp|pin)\w*\s*\)/i;
const COLOR_SCHEME_META_RE = /<meta[^>]+name\s*=\s*\\?["']?color-scheme/i;

const IGNORE_RE = new Map(RULES.map((rule) => [rule, new RegExp(`email-audit-ignore(?!\\s+[\\w-])|email-audit-ignore\\s+${rule}\\b`)]));

/** Replace comments with spaces so matches never come from commented-out code, keeping offsets and newlines. */
function maskComments(text, ext) {
  if (TEMPLATE_EXTS.has(ext) && ext !== ".json") return text.replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, " "));
  const hash = ext === ".py";
  const slash = CODE_EXTS.has(ext) && !hash;
  if (!hash && !slash) return text;
  const ranges = [];
  for (let i = 0, quote = ""; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === "\\" && quote !== "`") i++;
      else if (text.startsWith(quote, i)) {
        i += quote.length - 1;
        quote = "";
      } else if (c === "\n" && (quote === '"' || quote === "'")) quote = "";
    } else if (c === '"' || c === "'" || c === "`") {
      quote = c !== "`" && text.startsWith(c.repeat(3), i) ? c.repeat(3) : c;
      i += quote.length - 1;
    } else if ((hash && c === "#") || (slash && c === "/" && text[i + 1] === "/")) {
      const end = text.indexOf("\n", i);
      ranges.push([i, end === -1 ? text.length : end]);
      i = end === -1 ? text.length : end;
    } else if (slash && c === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      ranges.push([i, end === -1 ? text.length : end + 2]);
      i = end === -1 ? text.length : end + 1;
    }
  }
  let out = "";
  let last = 0;
  for (const [from, to] of ranges) {
    out += text.slice(last, from) + text.slice(from, to).replace(/[^\n]/g, " ");
    last = to;
  }
  return out + text.slice(last);
}

/** Return the balanced `{...}` block that opens at `start`, or the rest of the text when it never closes. */
function blockAt(text, start) {
  for (let i = start, depth = 0; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}" && --depth === 0) return text.slice(start, i + 1);
  }
  return text.slice(start);
}

/** Return the 1-based line of `index` in file `f`, binary-searching its newline offsets. */
function lineOf(f, index) {
  const breaks = (f.breaks ??= [...f.raw.matchAll(/\n/g)].map((m) => m.index));
  let lo = 0;
  for (let hi = breaks.length; lo < hi; ) {
    const mid = (lo + hi) >> 1;
    if (breaks[mid] < index) lo = mid + 1;
    else hi = mid;
  }
  return lo + 1;
}

function isAuditableFileName(name, includeTests) {
  const ext = path.extname(name).toLowerCase();
  if (!(CODE_EXTS.has(ext) || TEMPLATE_EXTS.has(ext))) return false;
  if (name.includes(".min.") || name.endsWith(".d.ts") || name === "package-lock.json") return false;
  return includeTests || !TEST_FILE_RE.test(name);
}

function collectFiles(root, includeTests) {
  const stat = fs.statSync(root);
  if (stat.isFile()) return isAuditableFileName(path.basename(root), includeTests) && stat.size <= MAX_FILE_BYTES ? [path.resolve(root)] : [];
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name) || (!includeTests && TEST_DIRS.has(entry.name))) continue;
        walk(full);
      } else if (entry.isFile() && isAuditableFileName(entry.name, includeTests) && fs.statSync(full).size <= MAX_FILE_BYTES) {
        files.push(path.resolve(full));
      }
    }
  };
  walk(root);
  return files;
}

// Match a key or a shorthand property such as `{ to, html }`, never a `${html}` placeholder inside a value.
const sendKey = (key) => new RegExp(String.raw`(?:^|,|(?<!\$)\{)\s*${key}\s*[:,}]`, "m");
const SEND_PARTS = [
  [/\b(?:sendMail|emails\.send)\s*\(\s*\{/g, sendKey("html"), sendKey("text")],
  [/\bBody\s*:\s*\{/g, sendKey("Html"), sendKey("Text")],
];

function* missingTextSites(f) {
  for (const [re, html, text] of SEND_PARTS) {
    for (const m of f.text.matchAll(re)) {
      const body = blockAt(f.text, m.index + m[0].length - 1);
      if (html.test(body) && !text.test(body)) yield m.index;
    }
  }
  const pyHtml = f.text.search(/MIMEText\([^)]*["']html["']|add_alternative\([^)]*subtype\s*=\s*["']html["']/);
  if (pyHtml !== -1 && !/MIMEText\([^)]*["']plain["']|set_content\(/.test(f.text)) yield pyHtml;
  const goHtml = f.text.search(/SetBody\(\s*"text\/html"/);
  if (goHtml !== -1 && !f.text.includes('"text/plain"')) yield goHtml;
}

/** Check one email file's templates, subjects and sends. */
function checkEmailFile(f, emit) {
  for (const m of f.text.matchAll(SUBJECT_RE)) {
    const after = f.text.slice(m.index + m[0].length);
    if (CODE_PLACEHOLDER_RE.test(m[3]) || CODE_ARG_RE.test(after) || (m[1] && CODE_CALL_ARG_RE.test(after))) {
      emit(f, m.index, "code-in-subject", "The code appears in inbox and lock-screen previews.", "Keep the code in the body and use a subject such as “Your sign-in code”.");
    }
  }

  for (const index of missingTextSites(f)) {
    emit(f, index, "missing-text-part", "This send has an HTML part and no plain-text part, so text-only clients and some spam filters get a worse message.", "Add a text part with the same action, code, expiry and context.");
  }

  for (const m of f.text.matchAll(/<html\b/g)) {
    const body = f.text.indexOf("<body", m.index);
    if (!COLOR_SCHEME_META_RE.test(f.text.slice(m.index, body === -1 ? m.index + 5000 : body))) {
      emit(
        f,
        m.index,
        "missing-color-scheme",
        "This email does not declare its color scheme.",
        'Check the email in dark mode and declare the supported schemes in a color-scheme meta tag.',
      );
    }
  }
}

/** Return structured findings for email source and templates. */
export function audit({ paths = ["."], rules = null, includeTests = false } = {}) {
  const ruleFilter = rules ? new Set(rules) : null;
  const audited = new Set();
  const findings = [];
  const seen = new Set();
  const emit = (f, index, rule, message, fix) => {
    if (ruleFilter && !ruleFilter.has(rule)) return;
    const line = lineOf(f, index);
    const key = `${f.file}:${line}:${rule}`;
    if (seen.has(key)) return;
    seen.add(key);
    const lines = (f.lines ??= f.raw.split("\n"));
    if (![lines[line - 1], lines[line - 2]].some((l) => l && IGNORE_RE.get(rule).test(l))) findings.push({ rule, severity: rule === "missing-color-scheme" ? "advice" : "error", file: f.file, line, message, fix });
  };
  for (const root of paths) {
    // Match mail folders against the path inside the root, so a checkout named "email-…" marks nothing. A file named on
    // the command line, or a root named like "emails", is a mail path itself.
    const base = path.resolve(root);
    const from = MAIL_DIR_RE.test(path.basename(base)) ? path.dirname(base) : base;
    for (const file of collectFiles(root, includeTests)) {
      const rel = path.relative(from, file);
      const ext = path.extname(file).toLowerCase();
      if (TEMPLATE_EXTS.has(ext) && rel && !MAIL_PATH_RE.test(rel)) continue;
      if (audited.has(file)) continue;
      const raw = fs.readFileSync(file, "utf8");
      const text = maskComments(raw, ext);
      if (CODE_EXTS.has(ext) && !MAIL_SOURCE_RE.test(text) && !MAIL_PATH_RE.test(rel || path.basename(file))) continue;
      audited.add(file);
      checkEmailFile({ file, raw, text }, emit);
    }
  }
  findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.rule.localeCompare(b.rule));
  return { files: audited.size, findings };
}

function formatText(result, cwd) {
  const rel = (f) => {
    const r = path.relative(cwd, f);
    return !r || r.startsWith("..") ? f : r;
  };
  const byFile = Map.groupBy(result.findings, (f) => f.file);
  const lines = [];
  for (const [file, list] of byFile) {
    lines.push(rel(file));
    for (const f of list) lines.push(`  L${f.line}  ${f.severity}  ${f.rule}`, `    Problem: ${f.message}`, `    Fix:     ${f.fix}`);
    lines.push("");
  }
  if (!result.files) return "No email source or templates detected.";
  lines.push(`${result.findings.length} finding${result.findings.length === 1 ? "" : "s"} across ${byFile.size} of ${result.files} files.`);
  return lines.join("\n");
}

function parseCli(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    strict: true,
    allowPositionals: true,
    options: {
      json: { type: "boolean", default: false },
      "include-tests": { type: "boolean", default: false },
      rule: { type: "string", multiple: true },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  if (values.help) return { help: true };
  const rules = (values.rule ?? []).flatMap((entry) => entry.split(",").map((id) => id.trim()));
  for (const id of rules) if (!RULES.includes(id)) throw new Error(`Unknown rule “${id}”. Available: ${RULES.join(", ")}`);
  if (positionals.length === 0) throw new Error("Provide at least one file or directory path to audit");
  for (const p of positionals) if (!fs.existsSync(p)) throw new Error(`Path not found: ${p}`);
  return { paths: positionals, rules: rules.length ? rules : null, json: values.json, includeTests: values["include-tests"] };
}

/** Run the CLI and return its exit code: 0 no errors, 1 errors, 2 usage error (thrown). */
export function main(argv) {
  const opts = parseCli(argv);
  if (opts.help) {
    console.log(
      "Usage: audit-emails.mjs <path...> [--json] [--rule <id[,id...]>] [--include-tests]\n" +
        "Missing color-scheme metadata is advisory.\n" +
        `Rules: ${RULES.join(", ")}\n` +
        "Exit codes: 0 = no errors, 1 = errors, 2 = usage error.",
    );
    return 0;
  }
  const result = audit(opts);
  console.log(opts.json ? JSON.stringify(result, null, 2) : formatText(result, process.cwd()));
  return result.findings.some((f) => f.severity === "error") ? 1 : 0;
}

if (process.argv[1] && fs.realpathSync(fileURLToPath(import.meta.url)) === fs.realpathSync(process.argv[1])) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(`audit-emails: ${error.message}`);
    process.exitCode = 2;
  }
}
