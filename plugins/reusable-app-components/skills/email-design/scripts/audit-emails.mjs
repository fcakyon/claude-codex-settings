#!/usr/bin/env node
// Static auditor for app emails: PocketBase's new-location alert left on, sign-in alert mails, stock PocketBase
// templates, filler greetings and sign-offs, codes in subjects, HTML sends without a text part, and email documents
// without a color-scheme meta. Zero dependencies, Node 22+.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

export const RULES = [
  "pocketbase-auth-alert",
  "sign-in-alert-mail",
  "stock-pocketbase-template",
  "filler-copy",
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
  ".openship",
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
  "pb_data",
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
const HASH_COMMENT_EXTS = new Set([".py", ".sh", ".yml", ".yaml", ".toml"]);
const BUILD_FILE_RE = /^(?:go\.mod|Makefile|(?:Docker|Container)file(?:\..+)?)$/;
const MAX_FILE_BYTES = 500_000;

// A file is an email file when it sends mail or sets a mail template, or when it is a template inside a mail path.
const MAIL_WORD = String.raw`(?:e-?mails?|mail(?:ers?|s)?)`;
const MAIL_PATH_RE = new RegExp(String.raw`(?:^|[/_.-])${MAIL_WORD}(?=[/_.-]|$)`, "i");
const MAIL_DIR_RE = new RegExp(`^${MAIL_WORD}$`, "i");
const SEND_RE =
  /mailer\.Message\s*\{|\b[Nn]ewMailClient\(|MailerMessage\s*\(|\bsendMail\s*\(|\bsend_mail\s*\(|nodemailer|smtplib|EmailMultiAlternatives|SendEmailCommand|\bemails\.send\s*\(|@react-email\/|gomail\.|mail\.NewMsg\(/;
const TEMPLATE_FIELD_RE = /\b(?:[Vv]erificationTemplate|[Rr]esetPasswordTemplate|[Cc]onfirmEmailChangeTemplate|[Ee]mailTemplate)\b/;

const POCKETBASE_REQUIRE_RE = /^[ \t]*(?:require[ \t]+)?github\.com\/pocketbase\/pocketbase[ \t]+v\S+/m;
const PBAUTH_REQUIRE_RE = /^[ \t]*(?:require[ \t]+)?github\.com\/fcakyon\/pbauth[ \t]+v(\d+\.\d+\.\d+)(\S*)/m;
// First pbauth release that turns the new-location alert off and renders PocketBase's link mails itself.
const PBAUTH_FIXED = "0.7.0";
// pbauth's root package under any import name. ApplySettings turns the alert off, and Register also binds the mail hooks.
const PBAUTH_IMPORT_RE = /^[ \t]*(?:import[ \t]+)?(?:(\w+)[ \t]+)?"github\.com\/fcakyon\/pbauth"/m;
const AUTH_USE_RE = /\bNewAuthCollection\s*\(|\bRecordAuthResponse\s*\(|\bauthWith(?:Password|OAuth2|OTP)\s*\(|\/api\/collections\/(?!_superusers\/)\w+\/auth-with-/;
const AUTH_COLLECTION_RE = /["']?type["']?\s*:\s*["']auth["']/;
const ALERT_OFF_RE = /\b[Aa]uthAlert\.[Ee]nabled\s*=\s*false\b/;
const ALERT_OBJECT_RE = /["']?[Aa]uthAlert["']?\s*:\s*(?:core\.AuthAlertConfig\s*)?\{/g;
const NO_UI_RE = /-tags\W{0,6}[\w,]*\bno_ui\b/;
const STOCK_FLOWS = [
  { name: "verification", go: "VerificationTemplate", link: "confirm-verification" },
  { name: "password reset", go: "ResetPasswordTemplate", link: "confirm-password-reset" },
  { name: "email change", go: "ConfirmEmailChangeTemplate", link: "confirm-email-change" },
];

const STOCK_RE =
  /\/_\/#\/auth\/confirm-(?:verification|password-reset|email-change)|Thanks,\s*<br\s*\/?>(?:\s|\\n)*\{APP_NAME\} team|We noticed a login to your \{APP_NAME\} account from a new location|Click on the button below to (?:verify your email address|reset your password|confirm your new email address)|Your one-time password is:/g;
const KEY_STRING_RE = /\b(subject|heading|title)\b["']?\]?\s*[:=]\s*(?:([\w.]+)\(\s*)?f?(["'`])((?:\\.|(?!\3)[^\\\n])*)\3/gi;
const HEADING_TAG_RE = /<(title|h1|h2)\b[^>]*>([^<]{1,200})<\/\1>/gi;
const SIGN_IN_RE = /\bnew\s+(?:(?:sign[- ]?in|log[- ]?in|login)\b(?![- ]+(?:code|link))|device\b|browser\b|location\b)|\bsigned in (?:from|on) (?:a )?new\b|\b(?:unrecognized|unusual|suspicious) (?:sign[- ]?in|log[- ]?in|login|device)\b/i;
const CODE_PLACEHOLDER_RE = /\{OTP\}|\{\{\s*\.?\s*(?:code|otp|pin|otpCode|verificationCode)\s*\}\}|\$\{\s*[\w.]*?(?:code|otp|pin)\s*\}|\{\s*(?:code|otp|pin)\s*\}/i;
const CODE_ARG_RE = /^\s*\+\s*[\w.]*?(?:code|otp|pin)\w*\b/i;
const CODE_CALL_ARG_RE = /^\s*,\s*[\w.]*?(?:code|otp|pin)\w*\s*\)/i;
const COLOR_SCHEME_META_RE = /<meta[^>]+name\s*=\s*\\?["']?color-scheme/i;

const GREETING = {
  message: (m) => `The greeting “${m}” delays the action without telling the reader anything.`,
  fix: "Delete the greeting and open with the action, such as “Enter this code to verify your email.”",
};
const SIGN_OFF = {
  message: (m) => `The sign-off “${m.replace(/\s*(?:<br\s*\/?>|\\n)\s*/g, " ")}” repeats who sent the mail.`,
  fix: "Delete it. Show the brand once in the header and the support address in the footer.",
};
const FILLER = [
  { re: /(?:^|>|\\n|["'`])\s*((?:hello|hi|hey|greetings|dear (?:user|customer|member|friend))\s*[,!])(?=\s*(?:<|\\n|\n|["'`]|$))/gim, ...GREETING },
  { re: /\b(h(?:i|ey) there)\b/gi, ...GREETING },
  {
    re: /(?:^|>|\\n|["'`])\s*((?:thanks|thank you|cheers|best|regards|best regards|kind regards|warm regards|sincerely)\s*,(?:(?:\s|<br\s*\/?>|\\n)*(?:the\s+)?(?:\{APP_NAME\}|\{\{[^}]*\}\}|[\w.-]+)\s+team\b)?)(?=\s*(?:<|\\n|\n|["'`]|$))/gim,
    ...SIGN_OFF,
  },
  { re: /(?:^|>|\\n)\s*(?:[\u2014\u2013-]\s*)?((?:the\s+[\w.-]+|\{APP_NAME\})\s+team)\s*(?=<|\\n|\n|["'`]|$)/gim, ...SIGN_OFF },
  {
    re: /\b(thanks?(?: you)? for (?:joining|signing up|registering|creating an account)|welcome aboard)\b/gi,
    message: (m) => `“${m}” is registration ceremony that pushes the next step down.`,
    fix: "Delete it and say what to do next.",
  },
  {
    re: /\b((?:you may|you can|please)\s+(?:safely\s+)?disregard\s+(?:this|the)\s+(?:e-?mail|message))\b/gi,
    message: (m) => `“${m}” is stiff and does not say when it applies.`,
    fix: "Write “If you didn’t ask for this, you can ignore this email.”",
  },
];

const IGNORE_RE = new Map(RULES.map((rule) => [rule, new RegExp(`email-audit-ignore(?!\\s+[\\w-])|email-audit-ignore\\s+${rule}\\b`)]));

const AUTH_ALERT_MESSAGE =
  "PocketBase mails “Login from a new location” whenever an IP and browser pair is new, OAuth2 sign-ins included. Browser updates and network changes trigger it, and it tells people who sign in only with Google or GitHub to change a password they do not have.";

/** Replace comments with spaces so matches never come from commented-out code, keeping offsets and newlines. */
function maskComments(text, ext) {
  if (TEMPLATE_EXTS.has(ext) && ext !== ".json") return text.replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, " "));
  const hash = HASH_COMMENT_EXTS.has(ext) || ext === "";
  const slash = (CODE_EXTS.has(ext) && ext !== ".py") || ext === ".mod";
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

/** Compare two x.y.z versions numerically: negative when `a` is older, zero when equal, positive when newer. */
function compareVersions(a, b) {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

function alertTurnedOff(text) {
  if (ALERT_OFF_RE.test(text)) return true;
  for (const m of text.matchAll(ALERT_OBJECT_RE)) {
    let own = blockAt(text, m.index + m[0].length - 1).slice(1, -1);
    while (/\{[^{}]*\}/.test(own)) own = own.replace(/\{[^{}]*\}/g, "");
    if (/["']?[Ee]nabled["']?\s*:\s*false\b/.test(own)) return true;
  }
  return false;
}

/** Return the stock flows whose template the project never replaces with one that avoids the /_/ link. */
function stockFlows(files) {
  return STOCK_FLOWS.filter((flow) => {
    const set = new RegExp(`\\b${flow.go}\\b["']?\\s*(?:\\.\\s*(?:Body|body)\\s*)?[:=]`, "gi");
    return !files.some((f) => [...f.text.matchAll(set)].some((m) => !f.text.slice(m.index, m.index + 2000).includes(`/_/#/auth/${flow.link}`)));
  });
}

function isAuditableFileName(name, includeTests) {
  const ext = path.extname(name).toLowerCase();
  if (!(CODE_EXTS.has(ext) || TEMPLATE_EXTS.has(ext) || HASH_COMMENT_EXTS.has(ext) || BUILD_FILE_RE.test(name))) return false;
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

function readFile(file, inMailPath) {
  const raw = fs.readFileSync(file, "utf8");
  const name = path.basename(file);
  const ext = path.extname(name).toLowerCase();
  const text = maskComments(raw, ext);
  const isEmail = (TEMPLATE_EXTS.has(ext) && inMailPath) || SEND_RE.test(text) || TEMPLATE_FIELD_RE.test(text);
  const migration = /[/\\]pb_migrations[/\\]/.test(file);
  return { file, name, ext, raw, text, isEmail, migration, stock: isEmail || migration ? [...text.matchAll(STOCK_RE)] : [] };
}

/**
 * Find project-wide omissions: the new-location alert left on and stock /_/ links in a no_ui build. pbauth v0.7.0 or
 * later turns the alert off where an app calls its ApplySettings, and also renders the link mails where it calls Register.
 */
function checkProject(files, emit) {
  const goApps = files
    .filter((f) => f.name === "go.mod")
    .map((f) => ({ f, pbauth: f.text.match(PBAUTH_REQUIRE_RE), pocketbase: f.text.match(POCKETBASE_REQUIRE_RE) }))
    .filter((app) => app.pocketbase);
  const jsApp = files.find((f) => /[/\\]pb_(?:migrations|hooks)[/\\]/.test(f.file));
  if (!goApps.length && !jsApp) return;
  const pbauth = goApps.map((app) => app.pbauth).filter(Boolean);
  const calls = new Set();
  for (const f of pbauth.length ? files : []) {
    const imported = f.ext === ".go" && !TEST_FILE_RE.test(f.name) && !f.file.split(/[/\\]/).some((part) => TEST_DIRS.has(part)) && f.text.match(PBAUTH_IMPORT_RE);
    for (const fn of imported ? ["Register", "ApplySettings"] : []) {
      if (new RegExp(String.raw`\b${imported[1] ?? "pbauth"}\.${fn}\s*\(`).test(f.text)) calls.add(fn);
    }
  }
  const usesPbauth = calls.size > 0;
  const current = usesPbauth && pbauth.some(([, version, pre]) => {
    const order = compareVersions(version, PBAUTH_FIXED);
    return order > 0 || (order === 0 && !pre);
  });
  if (current && calls.has("Register")) return;
  let authIndex = -1;
  const authSite = files.find((f) => {
    if (f.name === "go.mod") return false;
    authIndex = f.text.search(AUTH_USE_RE);
    if (authIndex === -1 && f.migration) authIndex = f.text.search(AUTH_COLLECTION_RE);
    return authIndex !== -1;
  });
  if (!usesPbauth && !authSite) return;
  const fix = (lead, rest) => (usesPbauth ? `${lead}, or ${rest}` : rest[0].toUpperCase() + rest.slice(1));

  if (!current && !files.some((f) => alertTurnedOff(f.text))) {
    const sites = goApps.length ? goApps.map((app) => ({ f: app.f, index: ((usesPbauth && app.pbauth) || app.pocketbase).index })) : [{ f: authSite, index: authIndex }];
    const text = fix(`Upgrade github.com/fcakyon/pbauth to v${PBAUTH_FIXED} or later, which turns the alert off`, "turn it off in a migration: set AuthAlert.Enabled = false on each auth collection (users.authAlert.enabled = false in a JS migration).");
    for (const { f, index } of sites) emit(f, index, "pocketbase-auth-alert", AUTH_ALERT_MESSAGE, text);
  }

  const builds = files.filter((f) => !f.isEmail && NO_UI_RE.test(f.text));
  const noUi = builds.find((f) => BUILD_FILE_RE.test(f.name)) ?? builds[0];
  const flows = noUi ? stockFlows(files) : [];
  if (flows.length) {
    const list = (items) => items.join(", ").replace(/, ([^,]+)$/, " and $1");
    emit(
      noUi,
      noUi.text.search(NO_UI_RE),
      "stock-pocketbase-template",
      `This app builds with -tags no_ui, so PocketBase’s stock ${list(flows.map((flow) => flow.name))} mails link to {APP_URL}/_/#/auth/confirm-…, a page the binary does not serve, whenever those flows are on.`,
      fix(
        `Call pbauth.Register on github.com/fcakyon/pbauth v${PBAUTH_FIXED} or later, which renders these mails itself`,
        `set ${list(flows.map((flow) => flow.go))} with links to a page the app serves (pbauth’s AuthCard reads ?verify= and ?reset= tokens from the host page), or turn off the flows the app does not offer.`,
      ),
    );
  }
}

// Match a key or a shorthand property such as `{ to, html }`, never a `${html}` placeholder inside a value.
const sendKey = (key) => new RegExp(String.raw`(?:^|,|(?<!\$)\{)\s*${key}\s*[:,}]`, "m");
const SEND_PARTS = [
  [/\bsendMail\s*\(\s*\{/g, sendKey("html"), sendKey("text")],
  [/\bBody\s*:\s*\{/g, sendKey("Html"), sendKey("Text")],
];

/** Find sends whose HTML part has no plain-text twin. PocketBase's mailer derives one itself, so its sends pass. */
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
function checkEmailFile(f, emit, lastMigration) {
  // A stock template spans about a dozen lines around its link and sign-off, so filler there belongs to this finding.
  const { stock } = f;
  const stockLines = stock.map((m) => lineOf(f, m.index));
  const inStock = (line) => stockLines.some((l) => Math.abs(l - line) <= 8);
  if (stock.length && (!f.migration || f.file === lastMigration)) {
    emit(
      f,
      stock[0].index,
      "stock-pocketbase-template",
      `${stock.length} piece${stock.length > 1 ? "s" : ""} of stock PocketBase template text (“Hello,”, “Thanks, {APP_NAME} team”, links to /_/#/auth/confirm-…).`,
      "Replace it with the app’s own layout from the email-design skill: one heading, the code or action, the real expiry, and what to do if the reader didn’t ask for it. Point links at a page the app serves.",
    );
  }

  let lastAlert = -Infinity;
  const subjects = [
    ...[...f.text.matchAll(KEY_STRING_RE)].map((m) => {
      const after = f.text.slice(m.index + m[0].length).split("\n", 1)[0];
      return { index: m.index, key: m[1].toLowerCase(), value: m[4], codeArg: CODE_ARG_RE.test(after) || (Boolean(m[2]) && CODE_CALL_ARG_RE.test(after)) };
    }),
    ...[...f.text.matchAll(HEADING_TAG_RE)].map((m) => ({ index: m.index, key: m[1].toLowerCase(), value: m[2], codeArg: false })),
  ].sort((a, b) => a.index - b.index);
  for (const s of subjects) {
    const line = lineOf(f, s.index);
    if (SIGN_IN_RE.test(s.value) && !(f.migration && s.value === "Login from a new location") && line - lastAlert > 5) {
      lastAlert = line;
      emit(
        f,
        s.index,
        "sign-in-alert-mail",
        `“${s.value}” mails people about their own sign-ins. New browsers and networks are routine, so it teaches people to ignore security mail, and a password hint confuses people who sign in with Google or GitHub.`,
        "Delete it, and for PocketBase set AuthAlert.Enabled = false. Send security mail only for account changes the person didn’t make, such as a changed password or email address.",
      );
    }
    if (s.key === "subject" && (CODE_PLACEHOLDER_RE.test(s.value) || s.codeArg)) {
      emit(f, s.index, "code-in-subject", "The subject shows the code, so it appears in lock-screen and inbox previews.", "Keep the code in the body and use a subject such as “Your sign-in code”.");
    }
  }

  for (const { re, message, fix } of FILLER) {
    for (const m of f.text.matchAll(re)) {
      const index = m.index + m[0].indexOf(m[1]);
      if (!inStock(lineOf(f, index))) emit(f, index, "filler-copy", message(m[1].trim()), fix);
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
        "This email document has no color-scheme meta, so the Gmail app recolors it in dark mode.",
        'Add <meta name="color-scheme" content="light only"> and :root{color-scheme:light dark} from the email-design layout asset.',
      );
    }
  }
}

/** Audit each path in `paths` as one project and return structured findings. */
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
    if (![lines[line - 1], lines[line - 2]].some((l) => l && IGNORE_RE.get(rule).test(l))) findings.push({ rule, file: f.file, line, message, fix });
  };
  for (const root of paths) {
    // Match mail folders against the path inside the root, so a checkout named "email-…" marks nothing. A file named on
    // the command line, or a root named like "emails", is a mail path itself.
    const base = path.resolve(root);
    const from = MAIL_DIR_RE.test(path.basename(base)) ? path.dirname(base) : base;
    const files = collectFiles(root, includeTests)
      .sort()
      .map((file) => {
        const rel = path.relative(from, file);
        return readFile(file, !rel || MAIL_PATH_RE.test(rel));
      });
    for (const f of files) audited.add(f.file);
    checkProject(files, emit);
    const lastMigration = files.filter((f) => f.migration && f.stock.length).at(-1)?.file;
    for (const f of files) if (f.isEmail) checkEmailFile(f, emit, lastMigration);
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
    for (const f of list) lines.push(`  L${f.line}  ${f.rule}`, `    Problem: ${f.message}`, `    Fix:     ${f.fix}`);
    lines.push("");
  }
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

/** Run the CLI and return its exit code: 0 clean, 1 findings, 2 usage error (thrown). */
export function main(argv) {
  const opts = parseCli(argv);
  if (opts.help) {
    console.log(
      "Usage: audit-emails.mjs <path...> [--json] [--rule <id[,id...]>] [--include-tests]\n" +
        "Each path is audited as one project.\n" +
        `Rules: ${RULES.join(", ")}\n` +
        "Exit codes: 0 = clean, 1 = findings printed, 2 = usage error.",
    );
    return 0;
  }
  const result = audit(opts);
  console.log(opts.json ? JSON.stringify(result, null, 2) : formatText(result, process.cwd()));
  return result.findings.length > 0 ? 1 : 0;
}

if (process.argv[1] && fs.realpathSync(fileURLToPath(import.meta.url)) === fs.realpathSync(process.argv[1])) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(`audit-emails: ${error.message}`);
    process.exitCode = 2;
  }
}
