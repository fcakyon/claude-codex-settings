#!/usr/bin/env node
// Static SwiftUI auditor for a small set of patterns that can be recognized from source text alone.
// Zero dependencies. Runs on Linux and macOS with Node 18 or later.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SKIP_DIRS = new Set([
  ".build",
  ".git",
  ".swiftpm",
  "build",
  "Build",
  "Carthage",
  "checkouts",
  "DerivedData",
  "node_modules",
  "Pods",
  "SourcePackages",
]);
const TEST_DIR = /Tests$/;
const TEST_FILE = /Tests\.swift$/;
const PLATFORM_NAMES = { ios: "iOS", macos: "macOS", tvos: "tvOS", watchos: "watchOS", visionos: "visionOS" };

// Minimum OS versions where each suggested replacement exists.
const FLOORS = {
  "foreground-color": { ios: [15], macos: [12], tvos: [15], watchos: [8] },
  "view-argument-overload": { ios: [15], macos: [12], tvos: [15], watchos: [8] },
  "text-concatenation": { ios: [14], macos: [11], tvos: [14], watchos: [7] },
  "onchange-single-parameter": { ios: [17], macos: [14], tvos: [17], watchos: [10], visionos: [1] },
};
const RECT_SHAPE_FLOOR = { ios: [17], macos: [14], tvos: [17], watchos: [10], visionos: [1] };
const TEXT_STYLE_FLOOR = { ios: [17], macos: [14], tvos: [17], watchos: [10], visionos: [1] };
const ENUMERATED_FLOOR = { ios: [26], macos: [26], tvos: [26], watchos: [26], visionos: [26] };

export const RULES = [
  "index-identity",
  "text-concatenation",
  "foreground-color",
  "view-argument-overload",
  "onchange-single-parameter",
  "animation-without-value",
  "corner-radius-modifier",
  "state-not-private",
];

const BUILTIN_VIEWS = new Set([
  "Capsule",
  "Circle",
  "ContainerRelativeShape",
  "Divider",
  "Ellipse",
  "Group",
  "HStack",
  "Image",
  "Label",
  "ProgressView",
  "Rectangle",
  "RoundedRectangle",
  "Spacer",
  "Text",
  "UnevenRoundedRectangle",
  "VStack",
  "ZStack",
]);
const KEYWORDS = new Set(["return", "in", "else", "try", "await", "throw", "case", "let", "var", "if", "guard", "some", "any"]);

const isIdent = (c) => c !== undefined && /[A-Za-z0-9_$]/.test(c);
const isSpace = (c) => c === " " || c === "\t" || c === "\n" || c === "\r";
const OPEN = { ")": "(", "]": "[", "}": "{" };
const CLOSE = { "(": ")", "[": "]", "{": "}" };

/** Return source with comment text and string literal contents replaced by spaces, keeping quotes and newlines. */
export function maskSwift(src) {
  const out = src.split("");
  const blank = (from, to) => {
    for (let k = from; k < to; k++) if (out[k] !== "\n") out[k] = " ";
  };
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === "/" && src[i + 1] === "/") {
      const end = src.indexOf("\n", i);
      const stop = end === -1 ? src.length : end;
      blank(i, stop);
      i = stop;
    } else if (c === "/" && src[i + 1] === "*") {
      const stop = skipBlockComment(src, i);
      blank(i, stop);
      i = stop;
    } else if (c === '"' || (c === "#" && /^#+"/.test(src.slice(i, i + 8)))) {
      const lit = scanString(src, i);
      blank(lit.contentStart, lit.contentEnd);
      i = lit.end;
    } else i++;
  }
  return out.join("");
}

function skipBlockComment(src, i) {
  let depth = 0;
  while (i < src.length) {
    if (src.startsWith("/*", i)) {
      depth++;
      i += 2;
    } else if (src.startsWith("*/", i)) {
      depth--;
      i += 2;
      if (depth === 0) return i;
    } else i++;
  }
  return src.length;
}

// Scan a string literal starting at `start` (a `#` or `"`). Returns content bounds and the index after it.
function scanString(src, start) {
  let hashes = 0;
  while (src[start + hashes] === "#") hashes++;
  const quote = start + hashes;
  const multi = src.startsWith('"""', quote);
  const close = (multi ? '"""' : '"') + "#".repeat(hashes);
  const escape = "\\" + "#".repeat(hashes);
  const contentStart = quote + (multi ? 3 : 1);
  let j = contentStart;
  while (j < src.length) {
    if (src.startsWith(close, j)) return { contentStart, contentEnd: j, end: j + close.length };
    if (!multi && src[j] === "\n") return { contentStart, contentEnd: j, end: j };
    if (src.startsWith(escape, j)) {
      const k = j + escape.length;
      j = src[k] === "(" ? skipInterpolation(src, k + 1) + 1 : k + 1;
    } else j++;
  }
  return { contentStart, contentEnd: src.length, end: src.length };
}

// Return the index of the `)` closing an interpolation whose code starts at `i`.
function skipInterpolation(src, i) {
  let depth = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === "/" && src[i + 1] === "/") {
      const end = src.indexOf("\n", i);
      i = end === -1 ? src.length : end;
    } else if (c === "/" && src[i + 1] === "*") i = skipBlockComment(src, i);
    else if (c === '"' || (c === "#" && /^#+"/.test(src.slice(i, i + 8)))) i = scanString(src, i).end;
    else {
      if (c === "(") depth++;
      if (c === ")") {
        if (depth === 0) return i;
        depth--;
      }
      i++;
    }
  }
  return src.length;
}

function matchForward(text, open) {
  const want = CLOSE[text[open]];
  const stack = [];
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (CLOSE[c]) stack.push(CLOSE[c]);
    else if (OPEN[c]) {
      if (stack.pop() !== c) return -1;
      if (stack.length === 0) return c === want ? i : -1;
    }
  }
  return -1;
}

function matchBackward(text, close) {
  const stack = [];
  for (let i = close; i >= 0; i--) {
    const c = text[i];
    if (OPEN[c]) stack.push(OPEN[c]);
    else if (CLOSE[c]) {
      if (stack.pop() !== c) return -1;
      if (stack.length === 0) return i;
    }
  }
  return -1;
}

function skipSpaceBack(text, j) {
  while (j >= 0 && isSpace(text[j])) j--;
  return j;
}

function skipSpaceForward(text, j) {
  while (j < text.length && isSpace(text[j])) j++;
  return j;
}

/**
 * Walk back from just before index `end` over a postfix chain such as `Text("a").bold()` or `VStack { }`.
 * Returns the chain head identifier and its position, or `implicit: true` for a chain such as `.opacity.animation`.
 */
function chainBefore(text, end) {
  let j = skipSpaceBack(text, end - 1);
  let afterDot = false;
  let head = null;
  let headStart = -1;
  while (j >= 0) {
    const c = text[j];
    if (OPEN[c]) {
      const open = matchBackward(text, j);
      if (open < 0) break;
      j = skipSpaceBack(text, open - 1);
      afterDot = false;
    } else if (isIdent(c)) {
      let k = j;
      while (k >= 0 && isIdent(text[k])) k--;
      const word = text.slice(k + 1, j + 1);
      if (KEYWORDS.has(word)) break;
      head = word;
      headStart = k + 1;
      const prev = skipSpaceBack(text, k);
      if (text[prev] === "." && text[prev - 1] !== ".") {
        j = skipSpaceBack(text, prev - 1);
        afterDot = true;
        head = null;
        if (j < 0 || !(isIdent(text[j]) || OPEN[text[j]] || text[j] === "?" || text[j] === "!")) {
          return { head: null, headStart: prev, implicit: true };
        }
      } else break;
    } else if ((c === "?" || c === "!") && (isIdent(text[j - 1]) || OPEN[text[j - 1]])) j--;
    else {
      if (afterDot) return { head: null, headStart: j + 1, implicit: true };
      break;
    }
  }
  if (head === null) return { head: null, headStart: -1, implicit: false };
  const after = skipSpaceForward(text, headStart + head.length);
  return { head, headStart, implicit: false, called: text[after] === "(" || text[after] === "{" };
}

/** Return the end index (exclusive) of a postfix chain starting at identifier index `i`. */
function chainAfter(text, i) {
  let j = i;
  while (isIdent(text[j])) j++;
  for (;;) {
    const k = skipSpaceForward(text, j);
    if (text[k] === "(" || text[k] === "[" || (text[k] === "{" && k === j)) {
      const close = matchForward(text, k);
      if (close < 0) return j;
      j = close + 1;
    } else if (text[k] === "." && isIdent(text[k + 1])) {
      j = k + 1;
      while (isIdent(text[j])) j++;
    } else return j;
  }
}

// True when the `.name(` at `dot` is a modifier applied to a view expression rather than a static or implicit member.
function isModifierCall(text, dot) {
  if (text[dot - 1] === ".") return false;
  const chain = chainBefore(text, dot);
  if (chain.implicit || chain.head === null) return false;
  if (chain.head.startsWith("$")) return false;
  if (/^[A-Z]/.test(chain.head) && !chain.called) return false;
  return true;
}

function splitArgs(text, open, close) {
  const args = [];
  let depth = 0;
  let start = open + 1;
  for (let i = open + 1; i <= close; i++) {
    const c = text[i];
    if (i === close || (c === "," && depth === 0)) {
      const raw = text.slice(start, i);
      if (raw.trim()) {
        const label = /^\s*([A-Za-z_]\w*)\s*:(?!:)/.exec(raw);
        const body = label ? raw.slice(label[0].length) : raw;
        const from = start + raw.length - body.length + (body.length - body.trimStart().length);
        args.push({ label: label ? label[1] : null, value: body.trim(), from, to: from + body.trim().length });
      }
      start = i + 1;
    } else if (CLOSE[c]) depth++;
    else if (OPEN[c]) depth--;
  }
  return args;
}

const shown = (src, arg) => src.slice(arg.from, arg.to).replace(/\s+/g, " ");

function hasTopLevel(value, char) {
  let depth = 0;
  for (const c of value) {
    if (CLOSE[c]) depth++;
    else if (OPEN[c]) depth--;
    else if (c === char && depth === 0) return true;
  }
  return false;
}

function parseVersion(raw) {
  return raw
    .split(/[._]/)
    .filter(Boolean)
    .map((n) => Number.parseInt(n, 10));
}

function compare(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

const formatVersion = (v) => v.join(".");

export function describeTarget(target) {
  if (!target || !Object.keys(target.platforms).length) return "unknown";
  return Object.entries(target.platforms)
    .map(([p, v]) => `${PLATFORM_NAMES[p] ?? p} ${formatVersion(v)}`)
    .join(", ");
}

function describeFloor(floor) {
  return Object.entries(floor)
    .filter(([p]) => p !== "visionos")
    .map(([p, v]) => `${PLATFORM_NAMES[p]} ${formatVersion(v)}`)
    .join(" / ");
}

// "yes" when every known target platform meets the floor, "no" when one is below it, "unknown" without a target.
function meets(target, floor) {
  if (!target || !Object.keys(target.platforms).length) return "unknown";
  for (const [p, v] of Object.entries(target.platforms)) if (floor[p] && compare(v, floor[p]) < 0) return "no";
  return "yes";
}

function mergeTarget(into, platform, version) {
  if (!into[platform] || compare(version, into[platform]) < 0) into[platform] = version;
}

function readPackageTargets(file, into) {
  const src = fs.readFileSync(file, "utf8");
  const text = maskSwift(src);
  const at = /platforms\s*:\s*\[/.exec(text);
  if (!at) return false;
  const open = at.index + at[0].length - 1;
  const close = matchForward(text, open);
  const body = src.slice(open, close < 0 ? src.length : close);
  let found = false;
  for (const m of body.matchAll(/\.(iOS|macOS|tvOS|watchOS|visionOS)\(\s*(?:\.v(\d+(?:_\d+)*)|"(\d+(?:\.\d+)*)")/g)) {
    mergeTarget(into, m[1].toLowerCase(), parseVersion(m[2] ?? m[3]));
    found = true;
  }
  return found;
}

function readProjectTargets(file, into) {
  const keys = {
    IPHONEOS_DEPLOYMENT_TARGET: "ios",
    MACOSX_DEPLOYMENT_TARGET: "macos",
    TVOS_DEPLOYMENT_TARGET: "tvos",
    WATCHOS_DEPLOYMENT_TARGET: "watchos",
    XROS_DEPLOYMENT_TARGET: "visionos",
  };
  let found = false;
  for (const m of fs.readFileSync(file, "utf8").matchAll(/([A-Z]+_DEPLOYMENT_TARGET)\s*=\s*"?(\d+(?:\.\d+)*)"?\s*;/g)) {
    if (!keys[m[1]]) continue;
    mergeTarget(into, keys[m[1]], parseVersion(m[2]));
    found = true;
  }
  return found;
}

function manifestsIn(dir, depth, out) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isFile() && e.name === "Package.swift") out.push(full);
    else if (e.isDirectory() && e.name.endsWith(".xcodeproj")) {
      const pbx = path.join(full, "project.pbxproj");
      if (fs.existsSync(pbx)) out.push(pbx);
    } else if (e.isDirectory() && depth > 0 && !SKIP_DIRS.has(e.name) && !e.name.startsWith(".")) {
      manifestsIn(full, depth - 1, out);
    }
  }
  return out;
}

/** Find the deployment target from Package.swift or Xcode projects inside the scan roots, else in their nearest parent. */
export function findTarget(roots) {
  const platforms = {};
  const sources = [];
  const read = (file) => {
    const ok = file.endsWith("Package.swift") ? readPackageTargets(file, platforms) : readProjectTargets(file, platforms);
    if (ok) sources.push(file);
  };
  for (const root of roots) {
    const dir = fs.statSync(root).isDirectory() ? root : path.dirname(root);
    manifestsIn(dir, 4, []).forEach(read);
  }
  if (!sources.length) {
    for (const root of roots) {
      let dir = path.dirname(path.resolve(root));
      while (true) {
        const found = manifestsIn(dir, 0, []);
        found.forEach(read);
        if (found.length || fs.existsSync(path.join(dir, ".git")) || path.dirname(dir) === dir) break;
        dir = path.dirname(dir);
      }
    }
  }
  return { platforms, sources };
}

export function parseTargetFlag(value) {
  const platforms = {};
  for (const part of value.split(",")) {
    const [name, version] = part.split("=");
    const key = name?.trim().toLowerCase();
    if (!PLATFORM_NAMES[key] || !version) throw new Error(`Invalid --target entry "${part}". Use e.g. ios=17,macos=14`);
    platforms[key] = parseVersion(version.trim());
  }
  return { platforms, sources: ["--target"] };
}

function collectFiles(root, includeTests) {
  const stat = fs.statSync(root);
  if (stat.isFile()) return root.endsWith(".swift") ? [root] : [];
  const files = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (SKIP_DIRS.has(e.name) || e.name.endsWith(".xcodeproj") || e.name.endsWith(".xcassets")) continue;
        if (!includeTests && TEST_DIR.test(e.name)) continue;
        walk(full);
      } else if (e.isFile() && e.name.endsWith(".swift") && (includeTests || !TEST_FILE.test(e.name))) files.push(full);
    }
  };
  walk(root);
  return files.sort();
}

// Collect project types that conform to View or Shape, so `.background(MyView())` can be recognized.
function collectViewTypes(sources) {
  const views = new Set();
  const decl = /\b(?:struct|class|enum|extension)\s+([A-Z]\w*)(?:<[^>{]*>)?\s*:\s*([^{]*)\{/g;
  for (const masked of sources) {
    for (const m of masked.matchAll(decl)) {
      if (/\b(View|Shape|InsettableShape)\b/.test(m[2]) && !/\bShapeStyle\b/.test(m[2])) views.add(m[1]);
    }
  }
  return views;
}

function lineIndex(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === "\n") starts.push(i + 1);
  return (pos) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= pos) lo = mid;
      else hi = mid - 1;
    }
    return { line: lo + 1, column: pos - starts[lo] + 1 };
  };
}

function snippet(src, start, end) {
  return src.slice(start, end).replace(/\s+/g, " ").trim().slice(0, 120);
}

function checkFile({ src, masked, viewTypes, target }) {
  const findings = [];
  const at = lineIndex(src);
  const add = (pos, rule, confidence, problem, next, extra = {}) =>
    findings.push({ ...at(pos), rule, confidence, problem, next, ...extra });
  const unknownNote = (floor) =>
    meets(target, floor) === "unknown" ? ` Deployment target not found, so confirm it is at least ${describeFloor(floor)} first.` : "";
  const gated = (rule) => FLOORS[rule] && meets(target, FLOORS[rule]) === "no";

  // index-identity
  for (const m of masked.matchAll(/(?<![\w.])ForEach\s*\(/g)) {
    const open = m.index + m[0].length - 1;
    const close = matchForward(masked, open);
    if (close < 0) continue;
    const args = splitArgs(masked, open, close);
    const data = args.find((a) => a.label === null);
    if (!data) continue;
    const id = args.find((a) => a.label === "id")?.value.replace(/\s+/g, "");
    const indices = /^(.+?)\s*\.indices$/.exec(data.value);
    const enumerated = /^(?:Array\s*\(\s*)?(.+?)\s*\.enumerated\(\s*\)\s*\)?$/.exec(data.value);
    const counted = /^0\s*\.\.<\s*(.+?)\.count$/.exec(data.value);
    const collection = indices?.[1] ?? counted?.[1] ?? (enumerated && id === "\\.offset" ? enumerated[1] : null);
    if (!collection || /^\[/.test(collection)) continue;
    const enumeratedForm =
      meets(target, ENUMERATED_FLOOR) === "yes"
        ? `ForEach(${collection}.enumerated(), id: \\.element.id)`
        : `ForEach(Array(${collection}.enumerated()), id: \\.element.id)`;
    add(
      m.index,
      "index-identity",
      "review",
      `ForEach identifies rows by position (${indices ? `${collection}.indices` : counted ? `0..<${collection}.count` : "\\.offset"}), so an insert, removal, move or filter in ${collection} hands one row's identity and state to another element.`,
      `Needs human context: if ${collection} changes other than by appending, or its rows hold state, focus or animations, store a stable id on each element when it is created and use ForEach(${collection}) or ${enumeratedForm} where the index is still needed. Leave it when the collection is fixed or append-only with stateless rows.`,
      { code: snippet(src, m.index, close + 1) },
    );
  }

  // text-concatenation: Text + Text chains, grouped into one finding per expression.
  const groups = [];
  for (const m of masked.matchAll(/(?<![+\-*/%=<>!&|^~?.])\+(?![+=])/g)) {
    const left = chainBefore(masked, m.index);
    const rightStart = skipSpaceForward(masked, m.index + 1);
    const rightIsText = /^Text\s*\(/.test(masked.slice(rightStart, rightStart + 12));
    const leftIsText = left.head === "Text" && left.called;
    if (!leftIsText && !rightIsText) continue;
    const rightEnd = rightIsText ? chainAfter(masked, rightStart) : rightStart;
    const last = groups.at(-1);
    if (last && last.rightStart === left.headStart) {
      last.rightStart = rightStart;
      last.end = rightEnd;
      last.count++;
    } else groups.push({ start: left.headStart >= 0 ? left.headStart : m.index, rightStart, end: rightEnd, count: 2 });
  }
  const concatSpans = [];
  for (const g of groups) {
    if (gated("text-concatenation")) continue;
    concatSpans.push([g.start, g.end]);
    const span = masked.slice(g.start, g.end);
    const colored = /\.foregroundColor\s*\(/.test(span);
    const styleNote = colored
      ? meets(target, TEXT_STYLE_FLOOR) === "no"
        ? " Keep foregroundColor on the pieces, because the Text-returning foregroundStyle needs " + describeFloor(TEXT_STYLE_FLOOR) + "."
        : " Replace foregroundColor with foregroundStyle on the pieces." + unknownNote(TEXT_STYLE_FLOOR)
      : "";
    add(
      g.start,
      "text-concatenation",
      "review",
      `${g.count} Text values are joined with +, which is deprecated and splits one sentence into separately localized fragments.`,
      `Needs human context: the rewrite changes localization keys, and conditional fragments may need one full sentence per branch. Bind each styled piece to a local let and build one Text with interpolation, for example let name = Text(appName).bold() then Text("Open \\(name) now"), so translators see the whole sentence.${styleNote}${unknownNote(FLOORS["text-concatenation"])}`,
      { code: snippet(src, g.start, g.end) },
    );
  }
  for (const m of masked.matchAll(/(?<![\w.])Text\s*\(/g)) {
    const open = m.index + m[0].length - 1;
    const close = matchForward(masked, open);
    if (close < 0) continue;
    const first = splitArgs(masked, open, close)[0];
    if (!first || first.label || !hasTopLevel(first.value, "+") || !/"#*\s*\+(?!=)|\+\s*#*"/.test(first.value)) continue;
    add(
      m.index,
      "text-concatenation",
      "review",
      "String addition selects verbatim text instead of a localizable literal.",
      'Needs human context: decide whether the text should be translated. For localized UI copy, use one interpolated literal, for example Text("Folder: \\(folderName)"). Keep verbatim text for identifiers or URLs.',
      { code: snippet(src, m.index, close + 1) },
    );
  }
  const inConcat = (pos) => concatSpans.some(([s, e]) => pos >= s && pos < e);

  // Modifier rules share one scan.
  for (const m of masked.matchAll(/\.(foregroundColor|cornerRadius|animation|background|overlay|mask|onChange)\s*\(/g)) {
    const name = m[1];
    const dot = m.index;
    if (!isModifierCall(masked, dot)) continue;
    const open = m.index + m[0].length - 1;
    const close = matchForward(masked, open);
    if (close < 0) continue;
    const args = splitArgs(masked, open, close);
    const code = snippet(src, dot, close + 1);

    if (name === "foregroundColor") {
      if (inConcat(dot) || gated("foreground-color")) continue;
      add(
        dot,
        "foreground-color",
        "fix",
        "foregroundColor() is deprecated in favor of foregroundStyle(), which also accepts gradients and hierarchical styles.",
        `Replace .foregroundColor(${shown(src, args[0])}) with .foregroundStyle(${shown(src, args[0])}).${unknownNote(FLOORS["foreground-color"])}`,
        { code },
      );
    } else if (name === "cornerRadius") {
      const radius = args[0] ? shown(src, args[0]) : "radius";
      const antialiased = args.find((arg) => arg.label === "antialiased");
      const style = antialiased ? `, style: FillStyle(antialiased: ${shown(src, antialiased)})` : "";
      const modern = `.clipShape(.rect(cornerRadius: ${radius})${style})`;
      const legacy = `.clipShape(RoundedRectangle(cornerRadius: ${radius})${style})`;
      const rect = meets(target, RECT_SHAPE_FLOOR);
      const replacement =
        rect === "yes" ? modern : rect === "no" ? legacy : `${modern} on ${describeFloor(RECT_SHAPE_FLOOR)} or later, else ${legacy}`;
      add(dot, "corner-radius-modifier", "fix", "The cornerRadius() modifier is deprecated.", `Replace it with ${replacement}.`, {
        code,
      });
    } else if (name === "animation") {
      if (args.length !== 1 || args[0].label || masked[skipSpaceForward(masked, close + 1)] === "{") continue;
      add(
        dot,
        "animation-without-value",
        "fix",
        "animation() without a value animates every change in this subtree, including unrelated ones, and is deprecated.",
        `Pass the state that should drive it: .animation(${shown(src, args[0])}, value: <state>), or wrap the specific change in withAnimation.`,
        { code },
      );
    } else if (name === "onChange") {
      if (args.some((a) => a.label === "initial") || gated("onchange-single-parameter")) continue;
      const perform = args.find((a) => a.label === "perform")?.value;
      let closure = perform && perform.startsWith("{") ? perform : null;
      if (!closure && !perform) {
        const brace = skipSpaceForward(masked, close + 1);
        if (masked[brace] === "{") closure = masked.slice(brace, brace + 200);
      }
      const single = closure && /^\{\s*(?:\(\s*([A-Za-z_]\w*)\s*\)\s*|([A-Za-z_]\w*)\s+)in\b/.exec(closure);
      if (!single) continue;
      add(
        dot,
        "onchange-single-parameter",
        "fix",
        "The one-parameter onChange(of:perform:) is deprecated.",
        `Use the two-parameter closure { oldValue, ${single[1] ?? single[2]} in }, or the zero-parameter form if the value is read from state.${unknownNote(FLOORS["onchange-single-parameter"])}`,
        { code },
      );
    } else {
      const first = args[0];
      if (!first || first.label || args.some((a) => a.label === "in") || gated("view-argument-overload")) continue;
      const head = /^([A-Z]\w*)\s*[({]/.exec(first.value)?.[1];
      if (!head || !(BUILTIN_VIEWS.has(head) || viewTypes.has(head))) continue;
      const alignment = args.find((a) => a.label === "alignment");
      add(
        dot,
        "view-argument-overload",
        "fix",
        `${name}() receives a view (${head}) as an argument, which is the deprecated view-argument overload.`,
        `Move the view into the trailing closure: .${name}${alignment ? `(alignment: ${shown(src, alignment)})` : ""} { ${first.value.length > 80 ? `the same ${head} expression` : shown(src, first)} }.${unknownNote(FLOORS["view-argument-overload"])}`,
        { code },
      );
    }
  }

  // state-not-private
  for (const m of masked.matchAll(
    /@(State|StateObject)\b(?:\s*\([^)]*\))?\s+(?:(?:public|internal|open|package|nonisolated)\s+)*(?:var|let)\s+([A-Za-z_]\w*)/g,
  )) {
    add(
      m.index,
      "state-not-private",
      "review",
      `@${m[1]} var ${m[2]} is not private. View-owned state should be private, and with Xcode 27 the @State macro only evaluates its initial expression once for private properties.`,
      `Needs human context: mark it private if no caller sets it through the memberwise initializer. If one does, add an init that assigns _${m[2]} = ${m[1]}(initialValue: ...) and make the property private.`,
      { code: snippet(src, m.index, m.index + m[0].length) },
    );
  }

  return findings.sort((a, b) => a.line - b.line || a.column - b.column);
}

/** Audit Swift sources under the given paths. */
export function audit({ paths = ["."], target = null, includeTests = false } = {}) {
  const resolvedTarget = target ?? findTarget(paths);
  const files = [...new Set(paths.flatMap((p) => collectFiles(p, includeTests)))];
  const sources = files.map((file) => {
    const src = fs.readFileSync(file, "utf8");
    return { file, src, masked: maskSwift(src) };
  });
  const viewTypes = collectViewTypes(sources.map((s) => s.masked));
  const findings = sources.flatMap((s) =>
    checkFile({ ...s, viewTypes, target: resolvedTarget }).map((f) => ({ file: s.file, ...f })),
  );
  return { target: resolvedTarget, files: files.length, findings };
}

function formatText(result, cwd) {
  const rel = (f) => {
    const r = path.relative(cwd, f);
    return !r || r.startsWith("..") ? path.resolve(f) : r;
  };
  const lines = [];
  const source = result.target.sources.length ? ` from ${result.target.sources.map(rel).join(", ")}` : "";
  lines.push(`Deployment target: ${describeTarget(result.target)}${source}`);
  const byFile = Map.groupBy
    ? Map.groupBy(result.findings, (f) => f.file)
    : result.findings.reduce((m, f) => m.set(f.file, [...(m.get(f.file) ?? []), f]), new Map());
  for (const [file, list] of byFile) {
    lines.push("", rel(file));
    for (const f of list) {
      lines.push(`  ${f.line}:${f.column}  ${f.rule}  [${f.confidence}]`);
      if (f.code) lines.push(`    Code:    ${f.code}`);
      lines.push(`    Problem: ${f.problem}`, `    Next:    ${f.next}`);
    }
  }
  const fix = result.findings.filter((f) => f.confidence === "fix").length;
  lines.push(
    "",
    `${result.findings.length} findings (${fix} fix, ${result.findings.length - fix} review) in ${byFile.size} of ${result.files} Swift files.`,
  );
  return lines.join("\n");
}

function main(argv) {
  const paths = [];
  let json = false;
  let includeTests = false;
  let target = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--json") json = true;
    else if (a === "--include-tests") includeTests = true;
    else if (a === "--target") target = parseTargetFlag(argv[++i] ?? "");
    else if (a.startsWith("--target=")) target = parseTargetFlag(a.slice(9));
    else if (a === "-h" || a === "--help") {
      console.log(
        "Usage: swiftui-audit.mjs [paths...] [--json] [--target ios=17,macos=14] [--include-tests]\n" +
          `Rules: ${RULES.join(", ")}\nExit code 1 when findings exist, 2 on usage errors.`,
      );
      return 0;
    } else if (a.startsWith("-")) throw new Error(`Unknown option ${a}`);
    else paths.push(a);
  }
  for (const p of paths) if (!fs.existsSync(p)) throw new Error(`Path not found: ${p}`);
  const result = audit({ paths: paths.length ? paths : ["."], target, includeTests });
  console.log(json ? JSON.stringify(result, null, 2) : formatText(result, process.cwd()));
  return result.findings.length ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(`swiftui-audit: ${error.message}`);
    process.exitCode = 2;
  }
}
