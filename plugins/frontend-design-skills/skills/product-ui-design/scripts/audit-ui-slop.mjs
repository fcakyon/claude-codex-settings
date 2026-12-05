#!/usr/bin/env node
// Static auditor for AI-slop UI patterns (left accent bars, curved left borders,
// pulsing kickers, gradient text, giant blur blobs, heavy static glass, garish neon
// glows, UI emojis, hover-scale cards, and transition: all). Zero dependencies; Node 18+.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs as parseCliArgs } from "node:util";

export const RULES = [
  "rounded-accent-border",
  "left-accent-bar",
  "pulsing-kicker-badge",
  "gradient-text",
  "ambient-gradient-blob",
  "heavy-glass-panel",
  "neon-glow-shadow",
  "emoji-as-ui-icon",
  "hover-scale-card",
  "transition-all",
];

const RULE_SET = new Set(RULES);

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

const TEST_DIRS = new Set(["test", "tests", "__tests__", "fixtures"]);
const TEST_FILE_RE = /(?:\.(?:test|spec)\.[A-Za-z0-9]+|Tests\.swift)$/;
const CODE_EXTS = new Set([
  ".css",
  ".scss",
  ".sass",
  ".less",
  ".html",
  ".htm",
  ".astro",
  ".tsx",
  ".jsx",
  ".ts",
  ".js",
  ".mjs",
  ".vue",
  ".svelte",
  ".swift",
  ".svg",
]);
const CSS_EXTS = new Set([".css", ".scss", ".sass", ".less"]);
const MARKUP_EXTS = new Set([".html", ".htm", ".astro", ".vue", ".svelte", ".tsx", ".jsx", ".ts", ".js", ".mjs"]);
const HTML_COMMENT_EXTS = new Set([".html", ".htm", ".astro", ".vue", ".svelte", ".svg", ".tsx", ".jsx"]);
const SLASH_COMMENT_EXTS = new Set([".scss", ".sass", ".less", ".tsx", ".jsx", ".ts", ".js", ".mjs", ".swift", ".astro"]);

const MAX_FILE_BYTES = 500_000;
const MAX_LINE_LEN = 2000;

const NEUTRAL_COLOR_TOKENS = new Set([
  "white",
  "black",
  "gray",
  "grey",
  "zinc",
  "slate",
  "neutral",
  "stone",
  "border",
  "border-subtle",
  "border-strong",
  "border-secondary",
  "border-tertiary",
  "separator",
  "divider",
  "line",
  "hairline",
  "muted",
  "subtle",
  "foreground",
  "fg",
  "ink",
  "text",
  "surface",
  "background",
  "bg",
  "current",
  "currentcolor",
  "transparent",
  "inherit",
  "none",
]);

const ACCENT_TOKEN_RE =
  /(?:primary|accent|brand|note|info|warn|warning|danger|error|destructive|success|emerald|green|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|red|coral|orange|amber|yellow|lime|aqua)/i;

const NEUTRAL_CSS_VAR_RE =
  /^var\(\s*--(?:border(?:-[\w-]+)?|separator|divider|line(?:-\d+)?|hairline(?:-[\w-]+)?|muted|subtle|fg|foreground|ink(?:-\d+)?|text(?:-[\w-]+)?|surface(?:-[\w-]+)?|bg(?:-[\w-]+)?|gray(?:-\d+)?|grey(?:-\d+)?|zinc(?:-\d+)?|slate(?:-\d+)?|neutral(?:-\d+)?|stone(?:-\d+)?)\b/i;

const EMOJI_RE =
  /[\u{1F680}\u{2728}\u{26A1}\u{1F525}\u{1F4A1}\u{1F3AF}\u{1F6E1}\u{1F512}\u{1F4CA}\u{1F4C8}\u{1F916}\u{1F3A8}\u{1F48E}\u{1F31F}\u{2B50}\u{2705}\u{274C}\u{26A0}\u{1F4CC}\u{1F389}\u{1F52E}\u{1F9E0}\u{2699}\u{1F6E0}\u{1F4E6}]/u;
const MIDDOT_KICKER_RE = /[A-Z0-9]{2,}\s*[·•]\s*[A-Z0-9]{2,}/;
const TW_TOKEN_RE = /^[A-Za-z0-9_.:/\-\[\]#%,()!]+$/;
const TW_BORDER_WIDTH_RE = /^(0|1|2|4|8|\[(\d+(?:\.\d+)?)px\])$/;
const TW_BORDER_STYLES = new Set(["solid", "dashed", "dotted", "double", "none"]);
const CSS_LENGTH_RE = "(\\d+(?:\\.\\d+)?(?:px|rem|em))";
const STICKY_TAG_RE = /<([A-Za-z][A-Za-z0-9._:-]*)(?=[\s/>])/y;

const RULE_REMEDIES = {
  "rounded-accent-border": {
    css: {
      suggestion: "Replace the curved single-side stripe with a uniform 1px subtly tinted border and quiet tinted surface.",
      example: "border: 1px solid color-mix(in srgb, var(--note) 26%, var(--border)); background: color-mix(in srgb, var(--note) 7%, var(--subtle)); border-radius: 10px;",
    },
    tw: {
      suggestion: "Replace the single-side thick border on a rounded box with a uniform 1px tinted border, quiet surface fill, and a leading icon or concise title.",
      example: '<div className="rounded-xl border border-amber-500/30 bg-amber-500/8 p-4">',
    },
    inline: {
      suggestion: "Use a uniform 1px border and subtle surface tint instead of mixing borderRadius with a thick left border.",
      example: 'style={{ borderRadius: 10, border: "1px solid rgba(59, 130, 246, 0.28)", background: "rgba(59, 130, 246, 0.06)" }}',
    },
  },
  "left-accent-bar": {
    css: {
      suggestion: "Remove the decorative left accent bar; separate the section with a 1px hairline border/divider or a quiet surface card.",
      example: "border: 1px solid var(--border); border-radius: 10px; background: var(--subtle);",
    },
    cssNeutral: {
      suggestion: "Needs human context: verify whether this 2px neutral left rule is structural or an unnecessary accent line; switch to a 1px hairline or top separator if decorative.",
      example: "border-left: 1px solid var(--separator);",
    },
    cssModifier: {
      suggestion: "Replace the left-border color override with a uniform tinted border and subtle status surface.",
      example: "border-color: color-mix(in srgb, var(--warn) 28%, var(--border)); background: color-mix(in srgb, var(--warn) 7%, var(--subtle));",
    },
    tw: {
      suggestion: "Remove the vertical left stripe; separate standalone notes with a hairline top rule or wrap callouts in a quiet 1px-bordered surface.",
      example: '<aside className="border-t border-zinc-800 pt-7">',
    },
    twNeutral: {
      suggestion: "Needs human context: verify whether this 2px neutral left rule marks a nested disclosure or reads as a callout bar; soften to a 1px hairline (`border-l border-separator/70`) or indentation alone if redundant.",
      example: '<div className="ml-9 border-l border-separator/70 py-1 pl-3">',
    },
    swift: {
      suggestion: "Remove the leading vertical bar overlay and differentiate rows with a subtle background fill, 1pt stroke, or an SF Symbol icon.",
      example: ".background(RoundedRectangle(cornerRadius: 10).fill(Color.secondary.opacity(0.08)))",
    },
    svg: {
      suggestion: "Needs human context: verify whether this thin left rectangle is an intentional chart bar or a decorative accent stripe; replace decorative card stripes with a uniform outer stroke.",
      example: '<rect x="0" y="0" width="320" height="80" rx="10" fill="none" stroke="currentColor" stroke-opacity="0.16" />',
    },
    email: {
      suggestion: "Replace the narrow colored email table cell with a subtle inset panel bordered uniformly at 1px.",
      example: '<td style="padding: 12px 16px; border: 1px solid #e5e7eb; border-radius: 8px; background: #f8fafc;">',
    },
  },
  "pulsing-kicker-badge": {
    suggestion: "Needs human context: drop the pulsing dot or uppercase middot kicker if decorative; lead with the concrete heading and action instead.",
    example: '<h2 className="text-2xl font-semibold tracking-tight">Concrete product outcome</h2>',
  },
  "gradient-text": {
    suggestion: "Needs human context: use solid high-contrast foreground text on headlines and reserve accent color for interactive actions.",
    example: '<h1 className="text-4xl font-semibold tracking-tight text-foreground">',
  },
  "ambient-gradient-blob": {
    suggestion: "Needs human context: remove large decorative blurred background orbs and let spacing and clean surface contrast frame the layout.",
    example: '<section className="relative bg-background py-16">',
  },
  "heavy-glass-panel": {
    suggestion: "Needs human context: replace heavy static glassmorphism on content cards with an opaque or subtly elevated solid surface token.",
    example: '<div className="rounded-xl border border-border bg-surface p-5">',
  },
  "neon-glow-shadow": {
    suggestion: "Needs human context: tone down intense colored outer glow to a crisp 1px border and gentle neutral elevation.",
    example: '<div className="rounded-xl border border-primary/40 bg-surface shadow-sm">',
  },
  "emoji-as-ui-icon": {
    suggestion: "Needs human context: replace raw decorative emoji icons inside headings, buttons, or alerts with an SVG/SF Symbol icon or plain text.",
    example: '<button type="button" className="inline-flex items-center gap-2"><RocketIcon className="size-4" aria-hidden="true" /> Deploy</button>',
  },
  "hover-scale-card": {
    suggestion: "Needs human context: avoid scaling entire cards on hover; signal interactivity with a subtle border or surface transition.",
    example: '<a className="rounded-xl border border-border bg-surface transition-colors hover:border-border-strong">',
  },
  "transition-all": {
    css: {
      suggestion: "List explicit transition properties instead of `transition: all` to prevent accidental layout or shadow animations.",
      example: "transition: background-color 150ms ease, border-color 150ms ease, transform 150ms ease;",
    },
    tw: {
      suggestion: "Replace `transition-all` with `transition-colors`, `transition-opacity`, `transition-transform`, or explicit `transition-[...]`.",
      example: 'className="transition-colors duration-150 hover:bg-surface-secondary"',
    },
  },
};

function buildLineStarts(text) {
  const starts = [0];
  let idx = 0;
  while ((idx = text.indexOf("\n", idx)) !== -1) starts.push(++idx);
  return starts;
}

function lineFromStarts(starts, offset) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (starts[mid] <= offset) lo = mid + 1;
    else hi = mid - 1;
  }
  return hi + 1;
}

function hasOversizedLine(src) {
  let start = 0;
  while (start < src.length) {
    const nl = src.indexOf("\n", start);
    if (nl === -1) return src.length - start > MAX_LINE_LEN;
    if (nl - start > MAX_LINE_LEN) return true;
    start = nl + 1;
  }
  return false;
}

function normalizeSnippet(raw) {
  const oneLine = raw.replace(/\s+/g, " ").trim();
  return oneLine.length > 140 ? `${oneLine.slice(0, 137)}...` : oneLine;
}

/** Skip past a single-, double-, or backtick-quoted literal starting at `start`. */
function skipQuoted(text, start, { stopOnNewline = false } = {}) {
  const q = text[start];
  let i = start + 1;
  while (i < text.length) {
    const c = text[i];
    if (c === "\\") {
      i += 2;
      continue;
    }
    if (c === q) return i + 1;
    if (stopOnNewline && q !== "`" && c === "\n") return i;
    i++;
  }
  return text.length;
}

/** Find matching closing delimiter starting at `openIdx` (respecting quotes), or -1 if unclosed. */
function findBalancedEnd(text, openIdx, openCh, closeCh, maxLen = Infinity) {
  let depth = 0;
  const limit = Math.min(text.length, openIdx + maxLen);
  let i = openIdx;
  while (i < limit) {
    const c = text[i];
    if (c === '"' || c === "'") {
      i = skipQuoted(text, i, { stopOnNewline: true });
      continue;
    }
    if (c === openCh) depth++;
    else if (c === closeCh) {
      depth--;
      if (depth === 0) return i;
    }
    i++;
  }
  return -1;
}

/**
 * Mask comment text (preserving quotes and newlines) so commented-out code never triggers findings.
 */
export function maskSource(src, ext = ".tsx") {
  const allowHtmlComment = HTML_COMMENT_EXTS.has(ext);
  const allowSlashComment = SLASH_COMMENT_EXTS.has(ext);
  const allowBacktick = ext !== ".css" && ext !== ".scss" && ext !== ".less" && ext !== ".svg";
  const allowNestedBlock = ext === ".swift";

  if (!src.includes("/*") && (!allowSlashComment || !src.includes("//")) && (!allowHtmlComment || !src.includes("<!--"))) {
    return src;
  }

  const ranges = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === '"' || c === "'" || (allowBacktick && c === "`")) {
      i = skipQuoted(src, i, { stopOnNewline: true });
      continue;
    }
    if (allowHtmlComment && src.startsWith("<!--", i)) {
      const end = src.indexOf("-->", i + 4);
      const stop = end === -1 ? src.length : end + 3;
      ranges.push([i, stop]);
      i = stop;
      continue;
    }
    if (src.startsWith("/*", i)) {
      let depth = 1;
      let j = i + 2;
      while (j < src.length && depth > 0) {
        if (allowNestedBlock && src.startsWith("/*", j)) {
          depth++;
          j += 2;
        } else if (src.startsWith("*/", j)) {
          depth--;
          j += 2;
        } else j++;
      }
      ranges.push([i, j]);
      i = j;
      continue;
    }
    if (allowSlashComment && src.startsWith("//", i)) {
      if (src[i - 1] === ":") {
        i += 2;
        continue;
      }
      const end = src.indexOf("\n", i + 2);
      const stop = end === -1 ? src.length : end;
      ranges.push([i, stop]);
      i = stop;
      continue;
    }
    i++;
  }

  if (ranges.length === 0) return src;
  const chunks = [];
  let cursor = 0;
  for (const [from, to] of ranges) {
    if (from > cursor) chunks.push(src.slice(cursor, from));
    chunks.push(src.slice(from, to).replace(/[^\n]/g, " "));
    cursor = to;
  }
  if (cursor < src.length) chunks.push(src.slice(cursor));
  return chunks.join("");
}

function isIgnoredByComment(rawLines, lineNum, rule) {
  for (const idx of [lineNum - 1, lineNum - 2]) {
    if (idx < 0 || idx >= rawLines.length) continue;
    const m = /ui-slop-ignore(?:\s+([a-z0-9-,\s]+))?/i.exec(rawLines[idx]);
    if (!m) continue;
    const list = m[1]?.trim();
    if (!list) return true;
    const ids = list
      .split(/[,\s]+/)
      .map((s) => s.trim())
      .filter((s) => RULE_SET.has(s));
    if (ids.length === 0 || ids.includes(rule)) return true;
  }
  return false;
}

function parseLengthPx(raw) {
  if (!raw) return null;
  const s = raw.trim().toLowerCase();
  if (s === "0" || s === "none") return 0;
  if (s === "thin") return 1;
  if (s === "medium") return 3;
  if (s === "thick") return 5;
  const m = /^(-?\d*\.?\d+)(px|rem|em|pt)$/.exec(s);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return null;
  if (m[2] === "rem" || m[2] === "em") return n * 16;
  if (m[2] === "pt") return n * 1.333;
  return n;
}

function parseColorChannelSpread(hex) {
  let r, g, b;
  if (hex.length === 3 || hex.length === 4) {
    r = parseInt(hex[0] + hex[0], 16);
    g = parseInt(hex[1] + hex[1], 16);
    b = parseInt(hex[2] + hex[2], 16);
  } else if (hex.length === 6 || hex.length === 8) {
    r = parseInt(hex.slice(0, 2), 16);
    g = parseInt(hex.slice(2, 4), 16);
    b = parseInt(hex.slice(4, 6), 16);
  } else {
    return null;
  }
  return Math.max(r, g, b) - Math.min(r, g, b);
}

function isNeutralCssColor(raw) {
  if (!raw) return true;
  const s = raw.trim().toLowerCase();
  if (!s || NEUTRAL_COLOR_TOKENS.has(s)) return true;
  if (NEUTRAL_CSS_VAR_RE.test(s)) return true;
  if (ACCENT_TOKEN_RE.test(s)) return false;
  if (s.startsWith("#")) {
    const spread = parseColorChannelSpread(s.slice(1));
    return spread !== null && spread <= 18;
  }
  const rgb = /^rgba?\(\s*(\d{1,3})[,\s]+(\d{1,3})[,\s]+(\d{1,3})/.exec(s);
  if (rgb) {
    return Math.max(+rgb[1], +rgb[2], +rgb[3]) - Math.min(+rgb[1], +rgb[2], +rgb[3]) <= 18;
  }
  const cm = /color-mix\([^,]+,\s*([^,)]+)/.exec(s);
  if (cm && NEUTRAL_CSS_VAR_RE.test(cm[1].trim())) return true;
  return false;
}

function splitTopLevel(val, sepRe, { trim = false } = {}) {
  const parts = [];
  let cur = "";
  let depth = 0;
  for (let i = 0; i < val.length; i++) {
    const c = val[i];
    if (c === "(") depth++;
    else if (c === ")" && depth > 0) depth--;
    if (depth === 0 && sepRe.test(c)) {
      const token = trim ? cur.trim() : cur;
      if (token) parts.push(token);
      cur = "";
    } else cur += c;
  }
  const tail = trim ? cur.trim() : cur;
  if (tail) parts.push(tail);
  return parts;
}

function parseBorderDecl(val) {
  const s = val.trim();
  if (/^(?:none|hidden|0(?:px|rem|em)?)$/i.test(s)) return { widthPx: 0, style: "none", color: "" };
  let widthPx = null;
  let style = "";
  const colorParts = [];
  for (const part of splitTopLevel(s, /\s/)) {
    const low = part.toLowerCase();
    if (/^(?:solid|dashed|dotted|double|groove|ridge|inset|outset|none|hidden)$/.test(low)) {
      style = low;
      continue;
    }
    const px = parseLengthPx(part);
    if (px !== null && widthPx === null) {
      widthPx = px;
      continue;
    }
    colorParts.push(part);
  }
  if (style === "none" || style === "hidden") return { widthPx: 0, style, color: "" };
  const color = colorParts.join(" ").trim();
  if (color.toLowerCase() === "transparent") return { widthPx: 0, style, color: "transparent" };
  return { widthPx: widthPx ?? 1, style, color };
}

function extractEdgeBorder(first, phys, logical) {
  const decl = first(phys) ?? first(logical);
  const wDecl = first(`${phys}-width`) ?? first(`${logical}-width`);
  const cDecl = first(`${phys}-color`) ?? first(`${logical}-color`);
  const parsed = decl ? parseBorderDecl(decl.value) : null;
  let widthPx = parsed?.widthPx ?? 0;
  const color = cDecl?.value || parsed?.color || "";
  if (wDecl) {
    const px = parseLengthPx(wDecl.value);
    if (px !== null) widthPx = px;
  }
  return { decl, wDecl, cDecl, widthPx, color, offset: decl?.offset ?? wDecl?.offset ?? cDecl?.offset ?? 0 };
}

function hasNonZeroRadius(decls, leftOnly) {
  const cornerRe = leftOnly
    ? /^border-(?:top-left|bottom-left|start-start|end-start)-radius$/
    : /^border-(?:top|bottom|start|end)-(?:left|right|start|end)-radius$/;
  for (const d of decls) {
    if (cornerRe.test(d.prop)) {
      const px = parseLengthPx(d.value.split(/\s+/)[0]);
      if (px === null || px > 0) return true;
    }
    if (d.prop === "border-radius") {
      const horiz = d.value.split("/")[0].trim();
      if (!horiz || horiz === "0" || horiz === "0px" || horiz === "none") continue;
      const vals = horiz.split(/\s+/).map(parseLengthPx);
      if (vals.some((v) => v === null)) return true;
      const check = !leftOnly ? vals : vals.length >= 4 ? [vals[0], vals[3]] : vals.slice(0, 2);
      if (check.some((v) => v > 0)) return true;
    }
  }
  return false;
}

/** Parse CSS declarations from a block's direct text (ignoring nested `{...}`). */
function parseDeclarations(text, baseOffset) {
  const decls = [];
  let i = 0;
  let start = 0;
  let depth = 0;
  const flush = (end) => {
    const chunk = text.slice(start, end);
    const colon = chunk.indexOf(":");
    if (colon <= 0) return;
    const prop = chunk.slice(0, colon).trim().toLowerCase();
    const value = chunk.slice(colon + 1).replace(/\s*!important\s*$/i, "").trim();
    if (/^[a-z-]+$/.test(prop) && value) {
      decls.push({ prop, value, offset: baseOffset + start + Math.max(0, chunk.search(/\S/)) });
    }
  };
  while (i < text.length) {
    const c = text[i];
    if (c === '"' || c === "'") {
      i = skipQuoted(text, i, { stopOnNewline: true });
      continue;
    }
    if (c === "{") depth++;
    else if (c === "}") {
      if (depth > 0) depth--;
      start = i + 1;
    } else if (depth === 0 && c === ";") {
      flush(i);
      start = i + 1;
    }
    i++;
  }
  if (start < text.length) flush(text.length);
  return decls;
}

/** Extract leaf/direct CSS rule blocks `{ selector, decls }` using balanced braces. */
function parseCssBlocks(cssText, baseOffset) {
  const blocks = [];
  const stack = [];
  let headerStart = 0;
  let i = 0;
  while (i < cssText.length) {
    const c = cssText[i];
    if (c === '"' || c === "'") {
      i = skipQuoted(cssText, i, { stopOnNewline: true });
      continue;
    }
    if (c === ";") {
      headerStart = i + 1;
    } else if (c === "{") {
      if (stack.length > 0) stack[stack.length - 1].directParts.push([stack[stack.length - 1].lastPos, i]);
      stack.push({ selector: cssText.slice(headerStart, i).trim(), lastPos: i + 1, directParts: [] });
      headerStart = i + 1;
    } else if (c === "}" && stack.length > 0) {
      const frame = stack.pop();
      frame.directParts.push([frame.lastPos, i]);
      if (!frame.selector.startsWith("@")) {
        const decls = [];
        for (const [s, e] of frame.directParts) decls.push(...parseDeclarations(cssText.slice(s, e), baseOffset + s));
        if (decls.length > 0) blocks.push({ selector: frame.selector, decls });
      }
      headerStart = i + 1;
      if (stack.length > 0) stack[stack.length - 1].lastPos = i + 1;
    }
    i++;
  }
  return blocks;
}

function getCssSegments(masked, ext) {
  if (CSS_EXTS.has(ext)) return [{ text: masked, offset: 0 }];
  const segments = [];
  if (ext === ".html" || ext === ".htm" || ext === ".astro" || ext === ".vue" || ext === ".svelte" || ext === ".svg") {
    for (const m of masked.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
      segments.push({ text: m[1], offset: m.index + m[0].indexOf(">") + 1 });
    }
  }
  if (ext === ".js" || ext === ".mjs" || ext === ".ts" || ext === ".tsx" || ext === ".jsx") {
    for (const m of masked.matchAll(/`([\s\S]*?)`/g)) {
      if (m[1].includes("{") && m[1].includes(":")) segments.push({ text: m[1], offset: m.index + 1 });
    }
  }
  return segments;
}

function parseBoxAlpha(colorText) {
  const s = colorText.toLowerCase();
  if (s.includes("#")) return 1;
  const slashAlpha = /\/\s*(\d*\.?\d+)(%?)\s*\)/.exec(s);
  if (slashAlpha) {
    const num = parseFloat(slashAlpha[1]);
    return slashAlpha[2] ? num / 100 : num;
  }
  const rgba = /rgba\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*,\s*(0?\.\d+|1(?:\.0+)?)\s*\)/.exec(s);
  if (rgba) return parseFloat(rgba[1]);
  const mix = /color-mix\([^,]+,\s*[^,)]+\s+(\d+(?:\.\d+)?)%/.exec(s);
  if (mix) return parseFloat(mix[1]) / 100;
  return 1;
}

function evaluateLeftBorder({ offset, widthPx, isAccent, hasLeftRadius, isBlockquote, isNavRail, isAllSideBorder, remedies }, emit) {
  if (isNavRail) return false;
  if (widthPx >= 2) {
    if (isBlockquote && !isAccent && widthPx <= 3) return false;
    if (hasLeftRadius) {
      emit(offset, "rounded-accent-border", "fix", `Combines ${widthPx}px left border with rounded corners, creating a curved stripe.`, remedies.rounded);
      return true;
    }
    const conf = isAccent || widthPx >= remedies.fixWidthFloor ? "fix" : "review";
    emit(
      offset,
      "left-accent-bar",
      conf,
      `${widthPx}px left border marks a vertical side accent.`,
      conf === "fix" ? remedies.left : remedies.leftNeutral,
    );
    return true;
  }
  if (isAccent && !isAllSideBorder && !isBlockquote) {
    if (hasLeftRadius) {
      emit(offset, "rounded-accent-border", "fix", "Combines rounded corners with a colored left border.", remedies.rounded);
      return true;
    }
    emit(offset, "left-accent-bar", "fix", "Colored left border creates a vertical status stripe.", remedies.leftModifier ?? remedies.left);
    return true;
  }
  return false;
}

function checkDeclarations(decls, { selector = "", tagName = "", syntax = "css", fallbackOffset = 0 }, emit) {
  const selLow = (selector || tagName).replace(/\s+/g, " ").trim().toLowerCase();
  const byProp = new Map();
  for (const d of decls) {
    if (!byProp.has(d.prop)) byProp.set(d.prop, []);
    byProp.get(d.prop).push(d);
  }
  const first = (prop) => byProp.get(prop)?.[0];

  const isCssRule = Boolean(selector);
  const isBlockquote = isCssRule
    ? /(?:^|[\s>+~])blockquote(?:\b|$)/i.test(selLow) && !/(?:alert|callout|card|banner|notice)/i.test(selLow)
    : selLow === "blockquote";
  const isNavRail = /(?:aria-current|aria-selected|\.toc\b|nav\b|tab\b|:hover\b|:focus)/i.test(selLow);
  const isTriangle = parseLengthPx(first("width")?.value) === 0 && parseLengthPx(first("height")?.value) === 0;

  let cachedLeftRadius = null;
  const getLeftRadius = () => (cachedLeftRadius ??= hasNonZeroRadius(decls, true));
  const getAnyRadius = () => (getLeftRadius() ? true : hasNonZeroRadius(decls, false));

  // 1. Left border / inline-start border + 4-value border-width shorthand
  let left = extractEdgeBorder(first, "border-left", "border-inline-start");
  const bwDecl = first("border-width");
  if (!left.decl && !left.wDecl && bwDecl) {
    const parts = bwDecl.value.split(/\s+/).map(parseLengthPx);
    if (parts.length === 4 && parts.every((v) => v !== null) && parts[3] >= 2 && parts[3] > parts[0] && parts[3] > parts[1] && parts[3] > parts[2]) {
      left = { ...left, widthPx: parts[3], offset: bwDecl.offset || fallbackOffset };
    }
  }

  let emittedLeft = false;
  if (!isTriangle && (left.widthPx >= 2 || left.cDecl)) {
    const hasLeftRadius = getLeftRadius();
    emittedLeft = evaluateLeftBorder(
      {
        offset: left.offset || fallbackOffset,
        widthPx: left.widthPx,
        isAccent: !isNeutralCssColor(left.color),
        hasLeftRadius,
        isBlockquote,
        isNavRail,
        isAllSideBorder: Boolean(left.decl || left.wDecl),
        remedies: {
          rounded: syntax === "jsx-inline" ? RULE_REMEDIES["rounded-accent-border"].inline : RULE_REMEDIES["rounded-accent-border"].css,
          left: RULE_REMEDIES["left-accent-bar"].css,
          leftNeutral: RULE_REMEDIES["left-accent-bar"].cssNeutral,
          leftModifier: RULE_REMEDIES["left-accent-bar"].cssModifier,
          fixWidthFloor: 3,
        },
      },
      emit,
    );
  }

  // 2. Top border >= 3px on rounded non-tab cards
  if (!emittedLeft && !isTriangle && !/(?:tab|nav|tooltip|caret|arrow)/i.test(selLow)) {
    const top = extractEdgeBorder(first, "border-top", "border-block-start");
    if (top.widthPx >= 3 && (!isNeutralCssColor(top.color) || top.widthPx >= 4) && getAnyRadius()) {
      emit(
        top.offset || fallbackOffset,
        "rounded-accent-border",
        "fix",
        `Combines ${top.widthPx}px top accent border with border-radius.`,
        syntax === "jsx-inline" ? RULE_REMEDIES["rounded-accent-border"].inline : RULE_REMEDIES["rounded-accent-border"].css,
      );
      emittedLeft = true;
    }
  }

  // 3. CSS rule-only pseudo-element left vertical bar
  if (isCssRule && !emittedLeft && /::?(?:before|after)\b/i.test(selLow)) {
    const [insetTop, insetRight = insetTop, insetBot = insetTop, insetLeft = insetRight] = (first("inset")?.value ?? "").split(/\s+/);
    const leftPos = parseLengthPx(first("left")?.value ?? first("inset-inline-start")?.value ?? (insetLeft || undefined));
    const rightVal = (first("right")?.value ?? first("inset-inline-end")?.value ?? insetRight ?? "").toLowerCase();
    const hasRight = Boolean(rightVal && rightVal !== "auto");
    const wPx = parseLengthPx(first("width")?.value);
    const hVal = first("height")?.value;
    const hPx = parseLengthPx(hVal) ?? 0;
    const topVal = first("top")?.value ?? insetTop;
    const botVal = first("bottom")?.value ?? insetBot;
    const insetBlock = first("inset-block")?.value;
    const hasBg = Boolean(first("background") || first("background-color"));
    const stretchesY =
      (Boolean(topVal && topVal !== "auto") && Boolean(botVal && botVal !== "auto")) ||
      Boolean(insetBlock && insetBlock !== "auto") ||
      hVal === "100%" ||
      (hPx >= 24 && wPx !== null && hPx > wPx * 4);
    if (leftPos === 0 && !hasRight && wPx !== null && wPx >= 2 && wPx <= 8 && stretchesY && hasBg) {
      emit(
        (first("width") ?? decls[0]).offset || fallbackOffset,
        "left-accent-bar",
        "fix",
        `Pseudo-element draws a ${wPx}px vertical bar on the left edge.`,
        RULE_REMEDIES["left-accent-bar"].css,
      );
    }
  }

  // 4. box-shadow: inset left stripe AND neon-glow-shadow
  for (const d of byProp.get("box-shadow") ?? []) {
    let glowLayers = 0;
    let strongGlow = false;
    for (const layer of splitTopLevel(d.value, /,/, { trim: true })) {
      if (/^inset\b/i.test(layer)) {
        const insetMatch = new RegExp(`^inset\\s+${CSS_LENGTH_RE}\\s+0(?:px)?\\s+${CSS_LENGTH_RE}?`, "i").exec(layer);
        if (insetMatch) {
          const xPx = parseLengthPx(insetMatch[1]) ?? 0;
          const blurPx = insetMatch[2] ? parseLengthPx(insetMatch[2]) ?? 0 : 0;
          if (xPx >= 2 && xPx <= 8 && blurPx <= 2 && !/transparent\s*$/i.test(layer)) {
            emit(
              d.offset || fallbackOffset,
              "left-accent-bar",
              "fix",
              `Inset horizontal box-shadow (${insetMatch[1]} 0) fakes a left accent stripe.`,
              RULE_REMEDIES["left-accent-bar"].css,
            );
          }
        }
        continue;
      }
      const gm = new RegExp(`^0(?:px)?\\s+0(?:px)?\\s+${CSS_LENGTH_RE}(?:\\s+[\\d.]+(?:px|rem|em))?\\s+(.+)$`, "i").exec(layer);
      if (!gm) continue;
      const color = gm[2].trim();
      if ((parseLengthPx(gm[1]) ?? 0) >= 20 && !isNeutralCssColor(color)) {
        glowLayers++;
        if (parseBoxAlpha(color) >= 0.25) strongGlow = true;
      }
    }
    if (glowLayers >= 2 || strongGlow) {
      emit(d.offset || fallbackOffset, "neon-glow-shadow", "review", "Strong colored outer glow box-shadow.", RULE_REMEDIES["neon-glow-shadow"]);
    }
  }

  // 5. linear-gradient left stripe
  for (const prop of ["background", "background-image"]) {
    for (const d of byProp.get(prop) ?? []) {
      if (/linear-gradient\(\s*(?:90deg|to\s+right)\s*,[^,]+?\s+(?:[2-8])px\s*,\s*transparent/i.test(d.value)) {
        emit(d.offset || fallbackOffset, "left-accent-bar", "fix", "Gradient background paints a thin vertical stripe on the left edge.", RULE_REMEDIES["left-accent-bar"].css);
      }
    }
  }

  // 6. gradient-text
  const clip = first("background-clip") ?? first("-webkit-background-clip");
  if (clip && clip.value.toLowerCase() === "text") {
    const bg = `${first("background")?.value ?? ""} ${first("background-image")?.value ?? ""}`;
    if (/gradient\(/i.test(bg)) {
      emit(clip.offset || fallbackOffset, "gradient-text", "review", "Uses background-clip: text with a gradient fill.", RULE_REMEDIES["gradient-text"]);
    }
  }

  // 7. ambient-gradient-blob
  const filterDecl = first("filter");
  if (filterDecl) {
    const bm = new RegExp(`blur\\(\\s*${CSS_LENGTH_RE}\\s*\\)`, "i").exec(filterDecl.value);
    if (bm && (parseLengthPx(bm[1]) ?? 0) >= 48) {
      emit(filterDecl.offset || fallbackOffset, "ambient-gradient-blob", "review", `Large ${bm[1]} blur filter creates an ambient decorative orb.`, RULE_REMEDIES["ambient-gradient-blob"]);
    }
  }

  // 8. heavy-glass-panel
  const bdFilter = first("backdrop-filter") ?? first("-webkit-backdrop-filter");
  const pos = first("position")?.value?.toLowerCase();
  if (bdFilter && pos !== "sticky" && pos !== "fixed" && !/(?:header|nav|navbar|modal|dialog|overlay|scrim|backdrop|drawer)/i.test(selLow)) {
    const bm = new RegExp(`blur\\(\\s*${CSS_LENGTH_RE}\\s*\\)`, "i").exec(bdFilter.value);
    if (bm && (parseLengthPx(bm[1]) ?? 0) >= 16) {
      emit(bdFilter.offset || fallbackOffset, "heavy-glass-panel", "review", `Heavy ${bm[1]} backdrop blur on a static surface.`, RULE_REMEDIES["heavy-glass-panel"]);
    }
  }

  // 9. hover-scale-card (CSS rule-only)
  if (isCssRule && /:hover\b/i.test(selLow) && !/(?:^|[\s>+~])(?:img|svg|a|button)|icon|avatar|logo|\.btn/i.test(selLow)) {
    const tr = first("transform")?.value ?? "";
    const sc = first("scale")?.value ?? "";
    const sm = /scale(?:3d|x|y)?\(\s*(1\.\d+)/i.exec(tr) ?? /^(1\.\d+)/.exec(sc);
    if (sm && parseFloat(sm[1]) >= 1.04) {
      emit((first("transform") ?? first("scale")).offset || fallbackOffset, "hover-scale-card", "review", `Scales element (${sm[1]}) on hover.`, RULE_REMEDIES["hover-scale-card"]);
    }
  }

  // 10. transition-all
  const trans = first("transition");
  const transProp = first("transition-property");
  if (trans && /(?:^|,)\s*all\b/i.test(trans.value) && !/^none$/i.test(trans.value)) {
    emit(trans.offset || fallbackOffset, "transition-all", "fix", "Uses `transition: all` instead of explicit properties.", RULE_REMEDIES["transition-all"].css);
  } else if (transProp && /(?:^|,)\s*all\b/i.test(transProp.value)) {
    emit(transProp.offset || fallbackOffset, "transition-all", "fix", "Uses `transition-property: all` instead of explicit properties.", RULE_REMEDIES["transition-all"].css);
  }
}

function stripVariantPrefix(cls) {
  let depth = 0;
  let lastColon = -1;
  for (let i = 0; i < cls.length; i++) {
    const c = cls[i];
    if (c === "[") depth++;
    else if (c === "]" && depth > 0) depth--;
    else if (c === ":" && depth === 0) lastColon = i;
  }
  return lastColon === -1 ? cls : cls.slice(lastColon + 1);
}

function isNeutralTwColor(color) {
  const base = color.split("/")[0].toLowerCase();
  if (NEUTRAL_COLOR_TOKENS.has(base) || NEUTRAL_COLOR_TOKENS.has(base.replace(/-\d+$/, ""))) return true;
  if (base.startsWith("[") && base.endsWith("]")) return isNeutralCssColor(base.slice(1, -1));
  return false;
}

function isAccentTwColor(color) {
  const base = color.split("/")[0].toLowerCase();
  if (isNeutralTwColor(base)) return false;
  return ACCENT_TOKEN_RE.test(base) || base.startsWith("[");
}

function parseTwOpacity(token) {
  const m = /\/(\d+(?:\.\d+)?)$/.exec(token);
  return m ? parseFloat(m[1]) / 100 : 1;
}

function analyzeClassTokens(tokens, offset, tagName, isEmptyTag, fullTagText, emit) {
  if (tokens.length === 0) return null;
  const tagLow = (tagName ?? "").toLowerCase();
  const baseSet = new Set();
  const borderColors = [];
  const pseudoSides = new Map();

  let hasLeftRadius = false;
  let hasAnyRadius = false;
  let hasCardRadius = false;
  let hasAllSideBorder = false;
  let leftWidth = 0;
  let leftBorderColor = "";
  let topWidth = 0;
  let topBorderColor = "";
  let hasPing = false;
  let hasPulse = false;
  let hasTinyWidth = false;
  let hasTinyHeight = false;
  let hasSizeToken = false;
  let heavyBlurTw = false;
  let hasBackdropBlur = false;
  let hasFrostedWhiteBg = false;
  let hasBlackAlphaBg = false;
  let hasHugeBlur = false;
  let insetTw = "";
  let arbGlow = null;
  let largeShadow = false;
  let colorShadowToken = "";
  let hoverScaleToken = "";
  let barNarrow = false;
  let barStretch = false;
  let barBg = false;
  let hasAnimateOrCursor = false;

  for (const tok of tokens) {
    const b = stripVariantPrefix(tok);
    baseSet.add(b);

    if (tok.startsWith("before:") || tok.startsWith("after:")) {
      const pseudo = tok.startsWith("before:") ? "before" : "after";
      const sub = tok.slice(pseudo.length + 1);
      if (!pseudoSides.has(pseudo)) pseudoSides.set(pseudo, { edge: false, narrow: false, stretch: false, bg: false });
      const st = pseudoSides.get(pseudo);
      if (sub === "left-0" || sub === "start-0") st.edge = true;
      else if (/^(?:w-0\.5|w-1|w-1\.5|w-\[[2-8]px\])$/.test(sub)) st.narrow = true;
      else if (sub === "inset-y-0" || sub === "h-full" || sub === "top-0") st.stretch = true;
      else if (sub.startsWith("bg-")) st.bg = true;
    }

    if (/(?:^|:)hover:/.test(tok) && (b === "scale-105" || b === "scale-110" || (/^scale-\[(1\.\d+)\]$/.test(b) && parseFloat(b.slice(7, -1)) >= 1.04))) {
      hoverScaleToken = tok;
    }

    if (!b.endsWith("-none") && /^rounded(?:-(?:xs|sm|md|lg|xl|2xl|3xl|full|l|s|tl|bl|ss|es)(?:-[a-z0-9[\].]+)?|-\[[^\]]+\])?$/.test(b)) {
      hasLeftRadius = true;
      hasAnyRadius = true;
    } else if (!b.endsWith("-none") && /^rounded(?:-[a-z0-9[\].-]+)?$/.test(b)) {
      hasAnyRadius = true;
    }
    if (/^rounded-(?:md|lg|xl|2xl|3xl)$/.test(b)) hasCardRadius = true;

    if (b === "border-l" || b === "border-s") {
      leftWidth = Math.max(leftWidth, 1);
    } else {
      const edge = /^border-([lst])-(.+)$/.exec(b);
      if (edge) {
        const [, side, rest] = edge;
        const wm = TW_BORDER_WIDTH_RE.exec(rest);
        if (wm) {
          const px = wm[2] ? parseFloat(wm[2]) : parseFloat(wm[1]);
          if (side === "t") topWidth = Math.max(topWidth, px);
          else leftWidth = Math.max(leftWidth, px);
        } else if (!TW_BORDER_STYLES.has(rest)) {
          if (side === "t") topBorderColor = rest;
          else leftBorderColor = rest;
        }
      } else if (/^border(?:-(?:0|2|4|8|\[[^\]]+\]))?$/.test(b)) {
        hasAllSideBorder = true;
      } else if (
        b.startsWith("border-") &&
        !/^border-(?:0|1|2|4|8|x|y|t|r|b|l|s|e|solid|dashed|dotted|double|none|collapse|separate|spacing|\[[\d.]+px\])$/.test(b) &&
        !/^border-(?:x|y|r|b|e)-/.test(b)
      ) {
        borderColors.push(b.slice("border-".length));
      }
    }

    if (!insetTw && /^shadow-\[inset_([2-8])px_0(?:px)?_/i.test(b)) insetTw = b;
    if (!arbGlow) {
      const gm = /^shadow-\[0_0_(\d+)px_([^\]]+)\]/i.exec(b);
      if (gm && parseInt(gm[1], 10) >= 20) arbGlow = { raw: b, color: gm[2].replace(/_/g, " ") };
    }
    if (/^shadow-(?:lg|xl|2xl)$/.test(b)) largeShadow = true;
    else if (!colorShadowToken && /^shadow-[a-z]+(?:-\d+)?(?:\/\d+)?$/.test(b) && !/^shadow-(?:none|2xs|xs|sm|md|lg|xl|2xl|inner)$/.test(b)) {
      colorShadowToken = b;
    }

    if (b === "animate-ping") hasPing = true;
    else if (b === "animate-pulse") hasPulse = true;
    if (/^size-(?:1|1\.5|2|2\.5)$/.test(b)) {
      hasTinyWidth = true;
      hasTinyHeight = true;
    }
    if (/^w-(?:1|1\.5|2|2\.5)$/.test(b)) hasTinyWidth = true;
    if (/^h-(?:1|1\.5|2|2\.5)$/.test(b)) hasTinyHeight = true;
    if (b.startsWith("size-")) hasSizeToken = true;

    if (b === "blur-3xl" || (/^blur-\[(\d+)px\]$/.test(b) && parseInt(b.slice(6, -3), 10) >= 48)) hasHugeBlur = true;
    if (b.startsWith("backdrop-blur")) {
      hasBackdropBlur = true;
      if (/^backdrop-blur-(?:xl|2xl|3xl)$/.test(b) || (/^backdrop-blur-\[(\d+)px\]$/.test(b) && parseInt(b.slice(15, -3), 10) >= 16)) {
        heavyBlurTw = true;
      }
    }
    if (/^bg-white\/(?:5|10|15|\[0\.0\d+\])$/.test(b)) hasFrostedWhiteBg = true;
    if (b.startsWith("bg-black/")) hasBlackAlphaBg = true;

    if (/^(?:w-0\.5|w-1|w-1\.5|w-\[[2-6]px\]|min-w-\[[2-6]px\])$/.test(b)) barNarrow = true;
    if (/^(?:h-full|self-stretch|inset-y-[012])$/.test(b)) barStretch = true;
    if (b.startsWith("bg-") && b !== "bg-transparent") barBg = true;
    if (b.startsWith("animate-") || b.startsWith("cursor-")) hasAnimateOrCursor = true;
  }

  const fallbackColor = borderColors.find(isAccentTwColor) ?? borderColors[0] ?? "";
  const effectiveLeftColor = leftBorderColor || fallbackColor;
  const effectiveTopColor = topBorderColor || fallbackColor;
  const isNavOrTab = /role=["']?(?:tab|tablist)|aria-current|aria-selected/i.test(fullTagText);

  let emittedLeft = false;
  if (leftWidth > 0 || leftBorderColor) {
    emittedLeft = evaluateLeftBorder(
      {
        offset,
        widthPx: leftWidth,
        isAccent: isAccentTwColor(effectiveLeftColor),
        hasLeftRadius,
        isBlockquote: tagLow === "blockquote",
        isNavRail: isNavOrTab,
        isAllSideBorder: hasAllSideBorder && !leftBorderColor,
        remedies: {
          rounded: RULE_REMEDIES["rounded-accent-border"].tw,
          left: RULE_REMEDIES["left-accent-bar"].tw,
          leftNeutral: RULE_REMEDIES["left-accent-bar"].twNeutral,
          fixWidthFloor: 4,
        },
      },
      emit,
    );
  }

  if (!emittedLeft && hasAnyRadius && topWidth >= 3 && isAccentTwColor(effectiveTopColor) && !isNavOrTab) {
    emit(offset, "rounded-accent-border", "fix", `Combines rounded corners with ${topWidth}px top accent border.`, RULE_REMEDIES["rounded-accent-border"].tw);
    emittedLeft = true;
  }

  for (const [pseudo, st] of pseudoSides) {
    if (st.edge && st.narrow && st.stretch && st.bg) {
      emit(offset, "left-accent-bar", "fix", `Pseudo-element \`${pseudo}:\` draws a vertical left stripe.`, RULE_REMEDIES["left-accent-bar"].tw);
      emittedLeft = true;
    }
  }

  if (insetTw) {
    emit(offset, "left-accent-bar", "fix", `Inset shadow \`${insetTw}\` draws a left edge stripe.`, RULE_REMEDIES["left-accent-bar"].tw);
    emittedLeft = true;
  }

  if (!emittedLeft && isEmptyTag && (tagLow === "div" || tagLow === "span") && !hasAnimateOrCursor && barNarrow && barStretch && barBg && !/splitter|resize|divider|separator|cursor|caret/i.test(fullTagText)) {
    emit(offset, "left-accent-bar", "fix", "Empty thin stretched element renders a decorative vertical bar.", RULE_REMEDIES["left-accent-bar"].tw);
  }

  const isStateGatedPulse = hasPulse && /\?[^}]*animate-pulse|&&[^}]*animate-pulse/.test(fullTagText);
  if ((hasPing || (hasPulse && !isStateGatedPulse)) && baseSet.has("rounded-full") && hasTinyWidth && hasTinyHeight) {
    emit(offset, "pulsing-kicker-badge", "review", "Pulsing dot inside a status/eyebrow badge.", RULE_REMEDIES["pulsing-kicker-badge"]);
  }

  if (baseSet.has("bg-clip-text") && baseSet.has("text-transparent")) {
    emit(offset, "gradient-text", "review", "Gradient text fill (`bg-clip-text text-transparent`).", RULE_REMEDIES["gradient-text"]);
  }

  if (hasHugeBlur && (baseSet.has("rounded-full") || baseSet.has("pointer-events-none") || baseSet.has("absolute") || baseSet.has("fixed"))) {
    emit(offset, "ambient-gradient-blob", "review", "Large blurred decorative background blob.", RULE_REMEDIES["ambient-gradient-blob"]);
  }

  const isChromeOrScrim = tagLow === "header" || tagLow === "nav" || baseSet.has("sticky") || baseSet.has("fixed") || baseSet.has("inset-0") || hasBlackAlphaBg;
  if (!isChromeOrScrim && (heavyBlurTw || (hasCardRadius && hasBackdropBlur && hasFrostedWhiteBg))) {
    emit(offset, "heavy-glass-panel", "review", "Heavy glassmorphic blur on a non-navigation card or panel.", RULE_REMEDIES["heavy-glass-panel"]);
  }

  if (arbGlow && !isNeutralCssColor(arbGlow.color) && parseBoxAlpha(arbGlow.color) >= 0.25) {
    emit(offset, "neon-glow-shadow", "review", `Strong colored glow \`${arbGlow.raw}\`.`, RULE_REMEDIES["neon-glow-shadow"]);
  } else if (largeShadow && colorShadowToken) {
    const col = colorShadowToken.slice("shadow-".length);
    if (isAccentTwColor(col) && parseTwOpacity(col) >= 0.25) {
      emit(offset, "neon-glow-shadow", "review", `Large colored elevation glow \`${colorShadowToken}\`.`, RULE_REMEDIES["neon-glow-shadow"]);
    }
  }

  if (hoverScaleToken && hasCardRadius && tagLow !== "img" && tagLow !== "svg" && tagLow !== "button" && !hasSizeToken && !/avatar|icon|logo/i.test(fullTagText)) {
    emit(offset, "hover-scale-card", "review", `Card scales on hover (\`${hoverScaleToken}\`).`, RULE_REMEDIES["hover-scale-card"]);
  }

  if (baseSet.has("transition-all")) {
    emit(offset, "transition-all", "fix", "Uses `transition-all` instead of explicit transition properties.", RULE_REMEDIES["transition-all"].tw);
  }

  return baseSet;
}

function parseInlineStyleObject(text, baseOffset) {
  const decls = [];
  for (const m of text.matchAll(/\b([A-Za-z-]+)\s*:\s*(?:"([^"]*)"|'([^']*)'|(\d+(?:\.\d+)?))/g)) {
    const rawProp = m[1];
    const prop = rawProp.includes("-") ? rawProp.toLowerCase() : rawProp.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
    const value = (m[2] ?? m[3] ?? `${m[4]}px`).trim();
    decls.push({ prop, value, offset: baseOffset + m.index });
  }
  return decls;
}

/** Find matching `>` for an HTML/JSX opening tag, respecting quotes and `{...}` braces. */
function findTagEnd(src, start) {
  let i = start;
  let braceDepth = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === '"' || c === "'" || c === "`") {
      i = skipQuoted(src, i);
      continue;
    }
    if (c === "{") braceDepth++;
    else if (c === "}" && braceDepth > 0) braceDepth--;
    else if (braceDepth === 0) {
      if (c === ">") return i;
      if (c === ";" || c === "<" || (c === "&" && src[i + 1] === "&") || (c === "|" && src[i + 1] === "|")) return -1;
    }
    i++;
  }
  return -1;
}

/** Extract string literal and static template-literal chunks from a JS/TS expression. */
function extractJsStringChunks(expr) {
  const chunks = [];
  let i = 0;
  while (i < expr.length) {
    const c = expr[i];
    if (c === '"' || c === "'") {
      const end = skipQuoted(expr, i, { stopOnNewline: true });
      chunks.push(expr.slice(i + 1, end - 1));
      i = end;
      continue;
    }
    if (c === "`") {
      i++;
      let segStart = i;
      while (i < expr.length && expr[i] !== "`") {
        if (expr[i] === "\\") {
          i += 2;
          continue;
        }
        if (expr[i] === "$" && expr[i + 1] === "{") {
          chunks.push(expr.slice(segStart, i));
          const exprEnd = findBalancedEnd(expr, i + 1, "{", "}");
          if (exprEnd === -1) {
            i = expr.length;
            segStart = i;
            break;
          }
          chunks.push(...extractJsStringChunks(expr.slice(i + 2, exprEnd)));
          i = exprEnd + 1;
          segStart = i;
          continue;
        }
        i++;
      }
      if (segStart < i) chunks.push(expr.slice(segStart, i));
      if (expr[i] === "`") i++;
      continue;
    }
    i++;
  }
  return chunks;
}

function tokenizeClassLiterals(chunks) {
  const tokens = [];
  for (const chunk of chunks) {
    for (const tok of chunk.split(/\s+/)) {
      if (tok && TW_TOKEN_RE.test(tok)) tokens.push(tok);
    }
  }
  return tokens;
}

function extractTagClasses(tagText) {
  const chunks = [];
  for (const m of tagText.matchAll(/\b(?:class|className)\s*=\s*/g)) {
    const start = m.index + m[0].length;
    const ch = tagText[start];
    if (ch === '"' || ch === "'") {
      const end = skipQuoted(tagText, start);
      chunks.push(tagText.slice(start + 1, end - 1));
    } else if (ch === "{") {
      const end = findBalancedEnd(tagText, start, "{", "}");
      if (end !== -1) chunks.push(...extractJsStringChunks(tagText.slice(start + 1, end)));
    }
  }
  return tokenizeClassLiterals(chunks);
}

function scanMarkupTags(masked, ext, emit) {
  const tagRanges = [];
  let i = 0;
  while (i < masked.length) {
    const lt = masked.indexOf("<", i);
    if (lt === -1) break;
    const nextChar = masked[lt + 1];
    if (!nextChar || !/[A-Za-z]/.test(nextChar) || (lt > 0 && /[A-Za-z0-9_$]/.test(masked[lt - 1]))) {
      i = lt + 1;
      continue;
    }
    STICKY_TAG_RE.lastIndex = lt;
    const m = STICKY_TAG_RE.exec(masked);
    if (!m) {
      i = lt + 1;
      continue;
    }
    const tagName = m[1];
    const gt = findTagEnd(masked, lt + m[0].length);
    if (gt === -1) {
      i = lt + 1;
      continue;
    }
    const tagText = masked.slice(lt, gt + 1);
    const selfClosing = tagText.endsWith("/>");
    tagRanges.push([lt, gt + 1]);

    let isEmptyTag = selfClosing;
    let innerText = "";
    const tagLow = tagName.toLowerCase();
    const isLeafUiTag = /^(?:h[1-6]|p|span|a|button|summary|dt|th|strong|label)$/.test(tagLow);
    if (!selfClosing) {
      const closeTag = `</${tagName}>`;
      const windowEnd = Math.min(masked.length, gt + 1 + 500 + closeTag.length);
      const localClose = masked.slice(gt + 1, windowEnd).indexOf(closeTag);
      if (localClose !== -1 && localClose < 500) {
        const snippetBetween = masked.slice(gt + 1, gt + 1 + localClose);
        if (!snippetBetween.trim()) isEmptyTag = true;
        if (!/<[A-Za-z]/.test(snippetBetween) || (isLeafUiTag && !new RegExp(`<${tagName}\\b`, "i").test(snippetBetween))) {
          innerText = snippetBetween.replace(/<[^>]+>/g, " ").trim();
        }
      }
    }

    const tokens = extractTagClasses(tagText);
    const baseSet = analyzeClassTokens(tokens, lt, tagName, isEmptyTag, tagText, emit);

    const styleAttr = /\bstyle\s*=\s*/.exec(tagText);
    if (styleAttr) {
      const valStart = styleAttr.index + styleAttr[0].length;
      const ch = tagText[valStart];
      let isCssInline = false;
      let body = "";
      if (ch === '"' || ch === "'") {
        isCssInline = true;
        const valEnd = skipQuoted(tagText, valStart);
        body = tagText.slice(valStart + 1, valEnd - 1);
      } else if (ch === "{") {
        const outerEnd = findBalancedEnd(tagText, valStart, "{", "}");
        if (outerEnd !== -1) body = tagText.slice(valStart + 1, outerEnd);
      }
      const styleOffset = lt + styleAttr.index;
      const decls = isCssInline ? parseDeclarations(body, styleOffset) : parseInlineStyleObject(body, styleOffset);
      if (decls.length > 0) {
        checkDeclarations(decls, { tagName, syntax: isCssInline ? "css-inline" : "jsx-inline", fallbackOffset: styleOffset }, emit);
      }
    }

    if (tagLow === "td" && isEmptyTag) {
      const wAttr = /\bwidth\s*=\s*["']?([2-8])(?:px)?["']?/i.exec(tagText);
      if (wAttr && /\b(?:bgcolor|background)\s*[:=]/i.test(tagText)) {
        emit(lt, "left-accent-bar", "fix", `Email table cell (width=${wAttr[1]}) draws a colored left bar.`, RULE_REMEDIES["left-accent-bar"].email);
      }
    }

    if (
      innerText &&
      baseSet?.has("uppercase") &&
      MIDDOT_KICKER_RE.test(innerText) &&
      ([...baseSet].some((b) => /^tracking-(?:widest|wider|\[)/.test(b)) || /kicker|eyebrow|badge|pill/i.test(tagText))
    ) {
      emit(lt, "pulsing-kicker-badge", "review", "Uppercase middot-separated SaaS eyebrow kicker.", RULE_REMEDIES["pulsing-kicker-badge"]);
    }

    if (
      innerText &&
      EMOJI_RE.test(innerText) &&
      (/^(?:h[1-4]|button|summary|dt|th)$/.test(tagLow) || /(?:heading|title|badge|kicker|alert|callout)/i.test(tokens.join(" ")))
    ) {
      emit(lt, "emoji-as-ui-icon", "review", `Decorative UI emoji inside <${tagName}>.`, RULE_REMEDIES["emoji-as-ui-icon"]);
    }

    i = gt + 1;
  }

  // Also inspect Tailwind utility strings assigned to JS/TS variables outside JSX tags.
  if (ext === ".ts" || ext === ".tsx" || ext === ".js" || ext === ".jsx" || ext === ".mjs") {
    let rangeCursor = 0;
    for (const m of masked.matchAll(/(?:"([^"\n]{8,300})"|'([^'\n]{8,300})'|`([^`]{8,300})`)/g)) {
      while (rangeCursor < tagRanges.length && tagRanges[rangeCursor][1] <= m.index) rangeCursor++;
      if (rangeCursor < tagRanges.length && m.index >= tagRanges[rangeCursor][0] && m.index < tagRanges[rangeCursor][1]) continue;
      const raw = m[1] ?? m[2] ?? m[3] ?? "";
      const chunks = m[3] !== undefined ? extractJsStringChunks(`\`${raw}\``) : [raw];
      const tokens = tokenizeClassLiterals(chunks);
      if (tokens.length >= 2) analyzeClassTokens(tokens, m.index, "", false, raw, emit);
    }
  }
}

function checkSwiftFile(masked, emit) {
  for (const m of masked.matchAll(/\.(overlay|background)\s*\(/g)) {
    const openParen = m.index + m[0].length - 1;
    const closeParen = findBalancedEnd(masked, openParen, "(", ")", 800);
    if (closeParen === -1) continue;
    const args = masked.slice(openParen + 1, closeParen);
    if (!/\balignment\s*:\s*\.leading\b/.test(args)) continue;
    let body = args;
    const braceStart = masked.slice(closeParen + 1, closeParen + 16).search(/\{/);
    if (braceStart !== -1 && !masked.slice(closeParen + 1, closeParen + 1 + braceStart).trim()) {
      const openBrace = closeParen + 1 + braceStart;
      const closeBrace = findBalancedEnd(masked, openBrace, "{", "}", 600);
      body = masked.slice(openBrace, closeBrace === -1 ? openBrace + 600 : closeBrace + 1);
    }
    if (/GeometryReader|Text\s*\(/.test(body)) continue;
    if (!/(?:Rectangle|RoundedRectangle|Capsule)\s*\(/.test(body)) continue;
    const wm = /\.frame\([^)]*\bwidth\s*:\s*(\d+(?:\.\d+)?)\b/.exec(body);
    if (!wm) continue;
    const width = parseFloat(wm[1]);
    if (width >= 2 && width <= 6) {
      emit(m.index, "left-accent-bar", "fix", `SwiftUI leading ${m[1]} draws a ${width}pt vertical bar.`, RULE_REMEDIES["left-accent-bar"].swift);
    }
  }
}

function checkSvgFile(masked, emit) {
  const vb = /viewBox=["'][\d.-]+\s+[\d.-]+\s+(\d+(?:\.\d+)?)\s+\d+(?:\.\d+)?["']/i.exec(masked);
  if (vb && parseFloat(vb[1]) <= 32) return;
  const thinBars = [];
  for (const m of masked.matchAll(/<rect\b([^>]*?)\/?>/gi)) {
    const attrs = m[1];
    const xm = /\bx=["'](\d+(?:\.\d+)?)["']/i.exec(attrs);
    const wm = /\bwidth=["'](\d+(?:\.\d+)?)["']/i.exec(attrs);
    const hm = /\bheight=["'](\d+(?:\.\d+)?)["']/i.exec(attrs);
    const fm = /\bfill=["']([^"']+)["']/i.exec(attrs);
    if (!wm || !hm || !fm) continue;
    const x = xm ? parseFloat(xm[1]) : 0;
    const w = parseFloat(wm[1]);
    const h = parseFloat(hm[1]);
    if (x <= 4 && w >= 2 && w <= 8 && h >= 40 && h / w >= 6 && !isNeutralCssColor(fm[1].trim())) {
      thinBars.push({ offset: m.index, w });
    }
  }
  if (thinBars.length === 1) {
    emit(thinBars[0].offset, "left-accent-bar", "review", `SVG vertical <rect> (width=${thinBars[0].w}) on the left edge acts as a decorative stripe.`, RULE_REMEDIES["left-accent-bar"].svg);
  }
}

function checkFile(file, src, ruleFilter) {
  if (hasOversizedLine(src)) return [];
  const ext = path.extname(file).toLowerCase();
  const masked = maskSource(src, ext);
  const findings = [];
  const seen = new Set();
  let lineStarts = null;
  let rawLines = null;

  const emit = (offset, rule, confidence, problem, remedy) => {
    if (ruleFilter && !ruleFilter.has(rule)) return;
    lineStarts ??= buildLineStarts(src);
    rawLines ??= src.split(/\r?\n/);
    const line = lineFromStarts(lineStarts, offset);
    if (isIgnoredByComment(rawLines, line, rule)) return;
    const key = `${line}:${rule}`;
    if (seen.has(key)) return;
    seen.add(key);
    findings.push({
      file,
      line,
      rule,
      confidence,
      snippet: normalizeSnippet(rawLines[line - 1] ?? ""),
      problem,
      suggestion: remedy.suggestion,
      example: remedy.example,
    });
  };

  for (const segment of getCssSegments(masked, ext)) {
    for (const block of parseCssBlocks(segment.text, segment.offset)) {
      checkDeclarations(block.decls, { selector: block.selector }, emit);
    }
  }
  if (MARKUP_EXTS.has(ext)) scanMarkupTags(masked, ext, emit);
  if (ext === ".swift") checkSwiftFile(masked, emit);
  if (ext === ".svg") checkSvgFile(masked, emit);

  return findings;
}

function collectFiles(root, includeTests) {
  const stat = fs.statSync(root);
  if (stat.isFile()) {
    return CODE_EXTS.has(path.extname(root).toLowerCase()) && stat.size <= MAX_FILE_BYTES ? [path.resolve(root)] : [];
  }
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name) || entry.name.endsWith(".xcodeproj")) continue;
        if (!includeTests && (TEST_DIRS.has(entry.name) || entry.name.endsWith("Tests"))) continue;
        walk(full);
      } else if (entry.isFile()) {
        const name = entry.name;
        if (!CODE_EXTS.has(path.extname(name).toLowerCase()) || name.includes(".min.") || name.endsWith(".d.ts")) continue;
        if (!includeTests && TEST_FILE_RE.test(name)) continue;
        if (fs.statSync(full).size <= MAX_FILE_BYTES) files.push(path.resolve(full));
      }
    }
  };
  walk(root);
  return files;
}

/** Audit UI sources under `paths` for AI-slop patterns and return structured findings. */
export function audit({ paths = ["."], rules = null, includeTests = false } = {}) {
  const ruleFilter = rules ? new Set(rules) : null;
  const files = [...new Set(paths.flatMap((p) => collectFiles(p, includeTests)))].sort();
  const findings = [];
  for (const file of files) {
    findings.push(...checkFile(file, fs.readFileSync(file, "utf8"), ruleFilter));
  }
  findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.rule.localeCompare(b.rule));
  return { files: files.length, findings };
}

function formatText(result, cwd) {
  const rel = (f) => {
    const r = path.relative(cwd, f);
    return !r || r.startsWith("..") ? path.resolve(f) : r;
  };
  const byFile = new Map();
  for (const f of result.findings) {
    if (!byFile.has(f.file)) byFile.set(f.file, []);
    byFile.get(f.file).push(f);
  }
  const lines = [];
  for (const [file, list] of byFile) {
    lines.push(rel(file));
    for (const f of list) {
      lines.push(`  L${f.line}  ${f.rule}  [${f.confidence}]`);
      if (f.snippet) lines.push(`    Code:       ${f.snippet}`);
      lines.push(`    Problem:    ${f.problem}`);
      lines.push(`    Suggestion: ${f.suggestion}`);
      lines.push(`    Example:    ${f.example}`);
    }
    lines.push("");
  }
  const fix = result.findings.filter((f) => f.confidence === "fix").length;
  lines.push(`${result.findings.length} findings (${fix} fix, ${result.findings.length - fix} review) across ${byFile.size} of ${result.files} files.`);
  return lines.join("\n");
}

function parseCli(argv) {
  const { values, positionals } = parseCliArgs({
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
  const rules = [];
  for (const entry of values.rule ?? []) {
    for (const id of entry.split(",")) {
      const trimmed = id.trim();
      if (!RULE_SET.has(trimmed)) throw new Error(`Unknown rule '${trimmed}'. Available: ${RULES.join(", ")}`);
      rules.push(trimmed);
    }
  }
  if (positionals.length === 0) throw new Error("Provide at least one file or directory path to audit");
  for (const p of positionals) if (!fs.existsSync(p)) throw new Error(`Path not found: ${p}`);
  return { paths: positionals, rules: rules.length ? rules : null, json: values.json, includeTests: values["include-tests"] };
}

function main(argv) {
  const opts = parseCli(argv);
  if (opts.help) {
    console.log(
      "Usage: audit-ui-slop.mjs <path...> [--json] [--rule <id[,id...]>] [--include-tests]\n" +
        `Rules: ${RULES.join(", ")}\n` +
        "Exit codes: 0 = clean, 1 = findings printed, 2 = usage error.",
    );
    return 0;
  }
  const result = audit({ paths: opts.paths, rules: opts.rules, includeTests: opts.includeTests });
  console.log(opts.json ? JSON.stringify(result, null, 2) : formatText(result, process.cwd()));
  return result.findings.length > 0 ? 1 : 0;
}

const isEntrypoint = (() => {
  try {
    return Boolean(process.argv[1]) && fs.realpathSync(fileURLToPath(import.meta.url)) === fs.realpathSync(path.resolve(process.argv[1]));
  } catch {
    return false;
  }
})();

if (isEntrypoint) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(`audit-ui-slop: ${error.message}`);
    process.exitCode = 2;
  }
}
