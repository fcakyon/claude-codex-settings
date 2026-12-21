// Record terminal sessions as studio-framed demos through the CDP Cirro recorder.
// Output is parsed into structured tokens and drawn with textContent, so command output never reaches innerHTML.
// Secrets are masked on the parsed text, so color codes splitting a token cannot hide it from the rules.
import { execFile } from "node:child_process";
import { recordHtmlDemo } from "./cdp-cirro-recorder.mjs";
import { MONO_STACK, SANS_STACK, assertDimensions, assertHexColor, escapeHtml, isPlainObject } from "./studio-stage.mjs";

/** Serialize data for an inline script, so "</script>" and line separators cannot end the tag early. */
export const inlineJson = (value) => JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);

const theme = (fields, ansi) => Object.freeze({ ...fields, ansi: Object.freeze(ansi) });
export const TERMINAL_THEMES = Object.freeze({
  midnight: theme(
    {
      label: "Midnight",
      scheme: "dark",
      backdrop: ["#1a2038", "#07090f"],
      glow: "rgba(122, 146, 255, 0.2)",
      surface: "#0d1018",
      titlebar: "#121623",
      hairline: "rgba(255, 255, 255, 0.1)",
      hairlineSoft: "rgba(255, 255, 255, 0.06)",
      sheen: "rgba(255, 255, 255, 0.05)",
      text: "#d6dceb",
      muted: "#7d869c",
      accent: "#8ea8ff",
      caret: "#e8ecf6",
      pill: "rgba(255, 255, 255, 0.05)",
      overlay: "rgba(22, 26, 38, 0.8)",
      key: "rgba(255, 255, 255, 0.07)",
      shadow: [0.35, 0.55],
    },
    ["#1c2130", "#f2777a", "#9ece6a", "#e0af68", "#7aa2f7", "#bb9af7", "#7dcfff", "#c0caf5", "#4b5268", "#ff8f8f", "#b4e08a", "#f0c27b", "#9ab8ff", "#cdb4ff", "#a3e0ff", "#e6ebf5"],
  ),
  "warm-studio": theme(
    {
      label: "Warm Studio",
      scheme: "dark",
      backdrop: ["#3d2b20", "#110d0a"],
      glow: "rgba(240, 160, 96, 0.2)",
      surface: "#191512",
      titlebar: "#201b17",
      hairline: "rgba(255, 236, 214, 0.11)",
      hairlineSoft: "rgba(255, 236, 214, 0.06)",
      sheen: "rgba(255, 240, 220, 0.05)",
      text: "#ede4d7",
      muted: "#9b8e7f",
      accent: "#f2a663",
      caret: "#f5ede2",
      pill: "rgba(255, 236, 214, 0.06)",
      overlay: "rgba(36, 30, 26, 0.82)",
      key: "rgba(255, 236, 214, 0.07)",
      shadow: [0.38, 0.6],
    },
    ["#2a231e", "#e8755f", "#a8c686", "#e9b872", "#86a9c9", "#c99bc0", "#8cc4b5", "#e2d8ca", "#5c5147", "#f28b74", "#bcd79c", "#f2c98b", "#9dbcd9", "#d8b0d0", "#a2d4c6", "#f5eee4"],
  ),
  obsidian: theme(
    {
      label: "Obsidian",
      scheme: "dark",
      backdrop: ["#1e1e21", "#060607"],
      glow: "rgba(255, 255, 255, 0.07)",
      surface: "#0b0b0c",
      titlebar: "#111113",
      hairline: "rgba(255, 255, 255, 0.09)",
      hairlineSoft: "rgba(255, 255, 255, 0.05)",
      sheen: "rgba(255, 255, 255, 0.04)",
      text: "#e7e7e9",
      muted: "#7f7f86",
      accent: "#6ee7b7",
      caret: "#f4f4f5",
      pill: "rgba(255, 255, 255, 0.05)",
      overlay: "rgba(24, 24, 27, 0.82)",
      key: "rgba(255, 255, 255, 0.06)",
      shadow: [0.4, 0.6],
    },
    ["#1f1f22", "#ff6b6b", "#6ee7b7", "#fcd34d", "#60a5fa", "#c084fc", "#5eead4", "#d4d4d8", "#52525b", "#ff8787", "#86efac", "#fde68a", "#93c5fd", "#d8b4fe", "#99f6e4", "#fafafa"],
  ),
  "paper-light": theme(
    {
      label: "Paper Light",
      scheme: "light",
      backdrop: ["#f3eee6", "#d8cfc1"],
      glow: "rgba(255, 255, 255, 0.7)",
      surface: "#fdfcfa",
      titlebar: "#f5f2ed",
      hairline: "rgba(28, 25, 23, 0.11)",
      hairlineSoft: "rgba(28, 25, 23, 0.07)",
      sheen: "rgba(255, 255, 255, 0.9)",
      text: "#1f2328",
      muted: "#6b7280",
      accent: "#2563eb",
      caret: "#1f2328",
      pill: "rgba(28, 25, 23, 0.05)",
      overlay: "rgba(255, 255, 255, 0.85)",
      key: "#ffffff",
      shadow: [0.1, 0.22],
    },
    ["#24292f", "#cf222e", "#1a7f37", "#9a6700", "#0969da", "#8250df", "#1b7c83", "#6e7781", "#57606a", "#e5534b", "#2da44e", "#bf8700", "#218bff", "#a475f9", "#3192aa", "#8c959f"],
  ),
});

const STYLE_KEYS = ["fg", "bg", "bold", "dim", "italic", "underline", "inverse"];
const BIDI_CONTROLS = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/;

/** Map a 256-color index onto the theme's 16 colors or the xterm cube and gray ramp. */
function xterm256(n) {
  if (!Number.isInteger(n) || n < 0 || n > 255) return null;
  if (n < 16) return `var(--ansi-${n})`;
  if (n >= 232) {
    const v = 8 + (n - 232) * 10;
    return `rgb(${v}, ${v}, ${v})`;
  }
  const level = (v) => (v ? 55 + v * 40 : 0);
  const i = n - 16;
  return `rgb(${level(Math.floor(i / 36))}, ${level(Math.floor(i / 6) % 6)}, ${level(i % 6)})`;
}

const sgrNumber = (part) => (/^\d+$/.test(part ?? "") ? Number(part) : Number.NaN);

function truecolor(parts) {
  const rgb = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : NaN));
  return rgb.length === 3 && rgb.every((v) => v <= 255) ? `rgb(${rgb.join(", ")})` : null;
}

function applySgr(style, params) {
  const list = params.split(";");
  for (let k = 0; k < list.length; k++) {
    const sub = list[k].split(":");
    const code = Number(sub[0] || 0);
    if (code === 38 || code === 48 || code === 58) {
      let mode;
      let rest;
      if (sub.length > 1) {
        mode = Number(sub[1]);
        rest = mode === 2 ? sub.slice(2).slice(-3) : sub.slice(2, 3);
      } else {
        mode = Number(list[k + 1]);
        rest = list.slice(k + 2, k + 2 + (mode === 2 ? 3 : mode === 5 ? 1 : 0));
        k += 1 + rest.length;
      }
      // 58 sets the underline color, which the page does not draw, so it only advances past its parameters.
      if (code === 58) continue;
      const color = mode === 5 ? xterm256(sgrNumber(rest[0])) : mode === 2 ? truecolor(rest) : null;
      if (color) style[code === 38 ? "fg" : "bg"] = color;
      continue;
    }
    if (code === 0) for (const key of STYLE_KEYS) delete style[key];
    else if (code === 1) style.bold = true;
    else if (code === 2) style.dim = true;
    else if (code === 3) style.italic = true;
    else if (code === 4 && sub[1] !== "0") style.underline = true;
    else if (code === 4 || code === 24) delete style.underline;
    else if (code === 7) style.inverse = true;
    else if (code === 22) {
      delete style.bold;
      delete style.dim;
    } else if (code === 23) delete style.italic;
    else if (code === 27) delete style.inverse;
    else if (code >= 30 && code <= 37) style.fg = `var(--ansi-${code - 30})`;
    else if (code === 39) delete style.fg;
    else if (code >= 40 && code <= 47) style.bg = `var(--ansi-${code - 40})`;
    else if (code === 49) delete style.bg;
    else if (code >= 90 && code <= 97) style.fg = `var(--ansi-${code - 82})`;
    else if (code >= 100 && code <= 107) style.bg = `var(--ansi-${code - 92})`;
  }
}

/** Find where an escape sequence starting at i ends, and whether it is an SGR with its parameters. */
function scanEscape(input, i) {
  const c0 = input.charCodeAt(i);
  let j = i + 1;
  let kind = c0 === 0x9b ? "[" : c0 === 0x9d ? "]" : input[j++];
  if (kind === "[") {
    const start = j;
    while (j < input.length && /[0-?]/.test(input[j])) j++;
    const params = input.slice(start, j);
    const midStart = j;
    while (j < input.length && /[ -/]/.test(input[j])) j++;
    const final = input[j];
    if (final === undefined || !/[@-~]/.test(final)) return { end: j };
    const sgr = final === "m" && j === midStart && /^[\d;:]*$/.test(params);
    return { end: j + 1, sgr: sgr ? params : undefined };
  }
  if (kind === "]" || kind === "P" || kind === "X" || kind === "^" || kind === "_") {
    for (; j < input.length; j++) {
      const c = input.charCodeAt(j);
      if (c === 0x07 || c === 0x9c) return { end: j + 1 };
      if (c === 0x1b && input[j + 1] === "\\") return { end: j + 2 };
    }
    return { end: input.length };
  }
  if (kind === undefined) return { end: input.length };
  while (/[ -/]/.test(kind) && j < input.length) kind = input[j++];
  return { end: j };
}

/**
 * Parse terminal output into styled tokens { text, fg?, bg?, bold?, dim?, italic?, underline?, inverse? }.
 * SGR colors become theme variables (16 colors) or rgb() strings. Every other escape, OSC string, control byte
 * and bidi override is dropped. A lone carriage return rewrites its line, as progress bars expect.
 */
export function parseAnsi(text) {
  const input = String(text ?? "");
  const tokens = [];
  const style = {};
  let buf = "";
  const flush = () => {
    if (!buf) return;
    const prev = tokens.at(-1);
    if (prev && STYLE_KEYS.every((key) => prev[key] === style[key])) prev.text += buf;
    else tokens.push({ text: buf, ...style });
    buf = "";
  };
  const rewindLine = () => {
    flush();
    while (tokens.length) {
      const last = tokens.at(-1);
      const nl = last.text.lastIndexOf("\n");
      if (nl >= 0) {
        last.text = last.text.slice(0, nl + 1);
        return;
      }
      tokens.pop();
    }
  };
  for (let i = 0; i < input.length; ) {
    const ch = input[i];
    const code = input.charCodeAt(i);
    if (code === 0x1b || code === 0x9b || code === 0x9d) {
      flush();
      const { end, sgr } = scanEscape(input, i);
      if (sgr !== undefined) applySgr(style, sgr);
      i = end;
      continue;
    }
    i++;
    if (ch === "\n" || ch === "\t") buf += ch;
    else if (ch === "\r") input[i] === "\n" || rewindLine();
    else if (ch === "\b") {
      if (buf && !buf.endsWith("\n")) buf = buf.slice(0, -1);
    } else if (code >= 0x20 && !(code >= 0x7f && code <= 0x9f) && !BIDI_CONTROLS.test(ch)) buf += ch;
  }
  flush();
  return tokens;
}

/** Split tokens into lines of tokens, dropping the newline characters. */
export function splitTokenLines(tokens) {
  const lines = [[]];
  for (const token of tokens) {
    token.text.split("\n").forEach((part, i) => {
      if (i) lines.push([]);
      if (part) lines.at(-1).push({ ...token, text: part });
    });
  }
  return lines;
}

const MASK = "••••••••";
// A quoted value runs to its closing quote across spaces, and a bare one runs to the next whitespace.
const VALUE = String.raw`("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|[^\s"'` + "`" + String.raw`]+)`;
const masked = (value) => (/^["']/.test(value) ? `${value[0]}${MASK}${value[0]}` : MASK);
const NAMES = String.raw`(?:api[_-]?key|secret[_-]?key|access[_-]?key|private[_-]?key|access[_-]?token|refresh[_-]?token|auth[_-]?token|id[_-]?token|client[_-]?secret|password|passwd|pwd|pass|token|secret|credentials?|auth|key)`;
const HOME = String.raw`[^/\s:"'` + "`" + String.raw`]+`;
/** Each rule is a global pattern and a function from its match to the replacement. */
const SECRET_RULES = [
  [/-----BEGIN ([A-Z0-9 ]*)PRIVATE KEY-----(?:[\s\S]*?(-----END \1PRIVATE KEY-----)|[\s\S]*)/g, (m) => `-----BEGIN ${m[1]}PRIVATE KEY----- ${MASK}${m[2] ? ` ${m[2]}` : ""}`],
  [/\b((?:Set-)?Cookie:[ \t]*)[^\r\n]+/gi, (m) => `${m[1]}${MASK}`],
  [/\b(Authorization:[ \t]*(?:[A-Za-z]+[ \t]+)?)[^\s"']+/gi, (m) => `${m[1]}${MASK}`],
  [/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi, (m) => `${m[1]}${MASK}@`],
  [new RegExp(String.raw`\b((?:[a-z0-9]+[_.-])*${NAMES})(["']?[ \t]*[=:][ \t]*)${VALUE}`, "gi"), (m) => `${m[1]}${m[2]}${masked(m[3])}`],
  [new RegExp(String.raw`(--?(?:password|passwd|pass|token|api[-_]?key|secret|access[-_]?token|auth[-_]?token|client[-_]?secret)(?:=|[ \t]+))(?!-)${VALUE}`, "gi"), (m) => `${m[1]}${masked(m[2])}`],
  [/((?:^|\s)(?:-u|--user)[ \t=]+["']?[^\s:"']+:)[^\s"']+/g, (m) => `${m[1]}${MASK}`],
  [/\bsk-[A-Za-z0-9_-]{16,}/g, () => `sk-${MASK}`],
  [/\b((?:sk|pk|rk)_(?:live|test)_)[A-Za-z0-9]{10,}/g, (m) => `${m[1]}${MASK}`],
  [/\b(gh[pousr]_)[A-Za-z0-9]{20,}/g, (m) => `${m[1]}${MASK}`],
  [/\bgithub_pat_[A-Za-z0-9_]{20,}/g, () => `github_pat_${MASK}`],
  [/\b(AKIA|ASIA)[0-9A-Z]{16}\b/g, (m) => `${m[1]}${MASK}`],
  [/\b(AIza)[0-9A-Za-z_-]{30,}/g, (m) => `${m[1]}${MASK}`],
  [/\b(glpat-)[A-Za-z0-9_-]{16,}/g, (m) => `${m[1]}${MASK}`],
  [/\b(npm_)[A-Za-z0-9]{30,}/g, (m) => `${m[1]}${MASK}`],
  [/\b(xox[baprs]-|xapp-)[A-Za-z0-9-]{10,}/g, (m) => `${m[1]}${MASK}`],
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]+)?/g, () => `eyJ${MASK}`],
  [/\b(Bearer\s+)[A-Za-z0-9._~+/-]{8,}=*/gi, (m) => `${m[1]}${MASK}`],
  // A home directory name may hold spaces when a slash follows it, as in /Users/Jane Doe/dev.
  [new RegExp(String.raw`(?<![\w.~-])\/(?:Users|home)\/(?!Shared\b)(?:${HOME}(?: ${HOME})*(?=\/)|${HOME})`, "g"), () => "~"],
  [/\b[A-Za-z]:\\Users\\(?:[^\\\s"']+(?: [^\\\s"']+)*(?=\\)|[^\\\s"']+)/g, () => "~"],
];

/** Replace the plain-text range [start, end) across styled tokens with text, which takes the style found at start. */
function spliceTokens(tokens, start, end, text) {
  let offset = 0;
  let pending = text;
  for (const token of tokens) {
    const from = offset;
    offset += token.text.length;
    if (offset <= start || from >= end) continue;
    token.text = token.text.slice(0, Math.max(start - from, 0)) + pending + token.text.slice(Math.min(end - from, token.text.length));
    pending = "";
  }
  return tokens.filter((token) => token.text);
}

/**
 * Mask secrets in parsed tokens. Each rule runs on the joined plain text, and every match maps back onto the tokens
 * it spans, so "\x1b[31msk-proj-\x1b[0mabc..." masks as one key.
 */
export function scrubTokens(tokens) {
  let list = tokens.map((token) => ({ ...token }));
  for (const [pattern, replace] of SECRET_RULES) {
    const plain = list.map((token) => token.text).join("");
    for (const m of [...plain.matchAll(pattern)].reverse()) list = spliceTokens(list, m.index, m.index + m[0].length, replace(m));
  }
  return list;
}

/** Mask API keys, tokens, credential assignments and URL passwords, and shorten home directories to ~. */
export const scrubTerminalSecrets = (text) => tokenText(scrubTokens([{ text: String(text ?? "") }]));
const tokenText = (tokens) => tokens.map((token) => token.text).join("");
/** Parse ANSI text into tokens, masking secrets when scrub is on. */
const ansiTokens = (text, scrub) => (scrub ? scrubTokens(parseAnsi(text)) : parseAnsi(text));
/** Plain text with every escape removed, for strings drawn as one run such as a typed command or a title. */
const plainText = (text, scrub) => tokenText(ansiTokens(text, scrub));
const promptTokens = (prompt, scrub) => (prompt === undefined ? [{ text: "❯ ", cls: "ps" }] : ansiTokens(prompt, scrub).map((token) => ({ cls: "ps", ...token })));

/** Deterministic typing rhythm: a seeded jitter around charDelayMs with small pauses after spaces and pipes. */
export function planTypingDelays(text, { charDelayMs = 46, jitterMs = 22, seed } = {}) {
  let state = seed ?? [...String(text)].reduce((h, c) => Math.imul(h ^ c.codePointAt(0), 16777619), 2166136261);
  const random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return [...String(text)].map((ch) => {
    const pause = ch === " " ? charDelayMs * 0.5 : /[|&;>/=]/.test(ch) ? charDelayMs * 0.8 : 0;
    return Math.max(8, Math.round(charDelayMs + pause + (random() * 2 - 1) * jitterMs));
  });
}

/** Keep the first and last lines when output runs past maxLines, with one marker line for the gap. */
export function truncateLines(lines, maxLines, marker) {
  if (!maxLines || lines.length <= maxLines) return lines;
  if (!Number.isInteger(maxLines) || maxLines < 3) throw new Error("maxLines must be an integer of at least 3");
  const head = Math.max(1, Math.floor((maxLines - 1) * 0.4));
  const tail = maxLines - 1 - head;
  return [...lines.slice(0, head), marker(lines.length - head - tail), ...lines.slice(-tail)];
}

const PATH_ICON =
  '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.75 3.5c0-.55.45-1 1-1h3.1l1.4 1.5h6c.55 0 1 .45 1 1v7.25c0 .55-.45 1-1 1H2.75c-.55 0-1-.45-1-1z" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>';

/** Build the page runtime that draws tokens with textContent and exposes window.__term to the recorder. */
function terminalRuntime() {
  const data = JSON.parse(document.getElementById("term-data").textContent);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const screen = document.querySelector(".screen");
  const buffer = document.querySelector(".buffer");
  const keys = document.querySelector(".keys");
  const win = document.querySelector(".window");
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, reduce ? 0 : ms));
  // A short rest after output, so the last line, then its callout, read before the next prompt arrives.
  const BEAT_MS = 260;
  const DEFAULT_LINE_MS = 450;
  let current = null;
  let scrollTarget = 0;
  let spinner = null;

  const span = (token) => {
    const el = document.createElement("span");
    el.textContent = token.text;
    const fg = token.inverse ? (token.bg ?? "var(--surface)") : token.fg;
    const bg = token.inverse ? (token.fg ?? "var(--text)") : token.bg;
    if (fg) el.style.color = fg;
    if (bg) el.style.backgroundColor = bg;
    el.className = [token.cls, token.bold && "b", token.dim && "d", token.italic && "i", token.underline && "u"].filter(Boolean).join(" ");
    return el;
  };
  const line = (tokens, cls = "") => {
    const el = document.createElement("div");
    el.className = `ln enter ${cls}`.trim();
    el.append(...tokens.map(span));
    buffer.append(el);
    return el;
  };
  const follow = () => {
    scrollTarget = Math.max(0, screen.scrollHeight - screen.clientHeight);
    screen.scrollTo({ top: scrollTarget, behavior: reduce ? "instant" : "smooth" });
  };
  // Report where elements land once the scroll in flight settles, clipped to the visible screen.
  const box = (els) => {
    if (!els.length) return null;
    const shift = screen.scrollTop - scrollTarget;
    const clip = screen.getBoundingClientRect();
    const rects = els.map((el) => el.getBoundingClientRect());
    const top = Math.max(clip.top, Math.min(...rects.map((r) => r.top)) + shift - 6);
    const bottom = Math.min(clip.bottom, Math.max(...rects.map((r) => r.bottom)) + shift + 6);
    const left = Math.max(clip.left, Math.min(...rects.map((r) => r.left)) - 6);
    const right = Math.min(clip.right, Math.max(...rects.map((r) => r.right)) + 6);
    // Lines scrolled out of the screen leave nothing to frame, so the recorder gets no box instead of an empty one.
    if (bottom - top < 1 || right - left < 1) return null;
    return { x: Math.round(left), y: Math.round(top), width: Math.round(right - left), height: Math.round(bottom - top) };
  };
  const rectOf = (el) => {
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
  };

  window.__term = {
    // An empty prompt is reused, unless tokens ask for a different one, which replaces it.
    prompt(tokens) {
      if (current && !current.input.textContent) {
        if (!tokens) return box([current.el]);
        current.el.remove();
      }
      const el = line(tokens ?? data.prompt, "cmd");
      const input = Object.assign(document.createElement("span"), { className: "input" });
      const caret = Object.assign(document.createElement("span"), { className: `caret ${data.caret}` });
      el.append(input, caret);
      current = { el, input, caret };
      follow();
      return box([el]);
    },
    async type(text, delays) {
      const { el, input, caret } = current;
      caret.classList.add("typing");
      if (reduce) input.textContent += text;
      else
        for (const [i, ch] of Array.from(text).entries()) {
          input.textContent += ch;
          await sleep(delays[i] ?? 40);
        }
      caret.classList.remove("typing");
      return box([el]);
    },
    submit() {
      current?.caret.remove();
      current = null;
    },
    running(on) {
      clearInterval(spinner?.timer);
      spinner?.el.remove();
      spinner = null;
      if (!on) return;
      const el = line([{ text: "", cls: "spin" }], "running");
      const frames = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏";
      let n = 0;
      spinner = { el, timer: reduce ? 0 : setInterval(() => (el.firstChild.textContent = frames[n++ % frames.length]), 80) };
      el.firstChild.textContent = frames[0];
      follow();
    },
    // Catch up late frames against one clock for long listings. Keep short and explicit delays intact.
    async print(lines, { lineDelayMs, highlight = [], callout } = {}) {
      const els = [];
      const each = reduce || !lines.length ? 0 : (lineDelayMs ?? Math.min(DEFAULT_LINE_MS, 3600 / lines.length));
      const size = each > 0 ? Math.ceil(16 / each) : lines.length;
      const budgeted = lineDelayMs == null && each > 0 && each < DEFAULT_LINE_MS;
      const start = performance.now();
      while (els.length < lines.length) {
        if (els.length) await sleep(each * size);
        const due = budgeted ? Math.floor((performance.now() - start) / each) + 1 : 0;
        const end = Math.min(lines.length, Math.max(els.length + size, due));
        while (els.length < end) els.push(line(lines[els.length]));
        follow();
      }
      if (each > 0 || callout) await sleep(BEAT_MS);
      // A failing command with no output still shows its exit badge, on a line of its own.
      if (callout && !els.length) {
        els.push(line([]));
        follow();
      }
      const marks = new Set(highlight);
      const marked = els.filter((_, i) => marks.has(i));
      for (const el of marked) el.classList.add("hl");
      const anchor = marked.at(-1) ?? els.at(-1);
      if (callout && anchor) {
        anchor.append(Object.assign(document.createElement("span"), { className: `callout ${callout.tone ?? ""}`.trim(), textContent: callout.text }));
        await sleep(BEAT_MS * 2);
      }
      return { highlight: box(marked), printed: box(els) };
    },
    clear() {
      clearInterval(spinner?.timer);
      spinner = null;
      buffer.replaceChildren();
      current = null;
      scrollTarget = 0;
      screen.scrollTo({ top: 0, behavior: "instant" });
    },
    async keys(caps, label, ms) {
      keys.replaceChildren(...caps.map((cap) => Object.assign(document.createElement("kbd"), { textContent: cap })));
      if (label) keys.append(Object.assign(document.createElement("span"), { textContent: label }));
      keys.classList.add("show");
      const at = rectOf(keys);
      await sleep(ms);
      keys.classList.remove("show");
      return at;
    },
    window: () => rectOf(win),
  };
  for (const tokens of data.lines) line(tokens);
  window.__term.prompt();
}

/**
 * Render a macOS terminal window over a studio backdrop. lines and prompt take ANSI text, drawn by the page
 * runtime with textContent. Theme values come from TERMINAL_THEMES, and accent must be a hex color. scrub masks
 * secrets in every string the page shows: the title, cwd, shell badge, prompt and lines.
 */
export function renderTerminalHtml({ theme = "midnight", title, cwd = "~", shell = "zsh", width = 1280, height = 800, fontSize, caret = "block", lines = "", prompt, accent, scrub = false } = {}) {
  const t = Object.hasOwn(TERMINAL_THEMES, theme) ? TERMINAL_THEMES[theme] : null;
  if (!t) throw new Error(`Unknown terminal theme ${JSON.stringify(theme)}, use one of ${Object.keys(TERMINAL_THEMES).join(", ")}`);
  if (caret !== "block" && caret !== "bar") throw new Error(`caret must be "block" or "bar", got ${JSON.stringify(caret)}`);
  assertDimensions(width, height);
  const scale = Math.min(width / 1280, height / 800);
  const fs = fontSize ?? Math.round(15 * scale * 10) / 10;
  if (!Number.isFinite(fs) || fs < 9 || fs > 40) throw new Error(`fontSize must be from 9 to 40, got ${fs}`);
  const data = { prompt: promptTokens(prompt, scrub), caret, lines: splitTokenLines(ansiTokens(lines, scrub)).filter((l, i, all) => l.length || i < all.length - 1) };
  const vars = {
    "--s": scale.toFixed(4),
    "--fs": `${fs}px`,
    "--inset": `${Math.round(Math.min(width, height) * 0.07)}px`,
    "--bd-a": t.backdrop[0],
    "--bd-b": t.backdrop[1],
    "--glow": t.glow,
    "--surface": t.surface,
    "--titlebar": t.titlebar,
    "--hairline": t.hairline,
    "--hairline-soft": t.hairlineSoft,
    "--sheen": t.sheen,
    "--text": t.text,
    "--muted": t.muted,
    "--accent": accent === undefined ? t.accent : assertHexColor(accent),
    "--caret": t.caret,
    "--pill": t.pill,
    "--overlay": t.overlay,
    "--key": t.key,
    "--shadow-a": t.shadow[0],
    "--shadow-b": t.shadow[1],
    ...Object.fromEntries(t.ansi.map((color, i) => [`--ansi-${i}`, color])),
  };
  const label = plainText(title ?? cwd, scrub);
  const badge = shell ? plainText(shell, scrub) : "";
  return `<!doctype html>
<html lang="en" data-theme="${escapeHtml(theme)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=${width}, height=${height}">
<meta name="color-scheme" content="${t.scheme}">
<title>${escapeHtml(label || "Terminal")}</title>
<style>
:root { ${Object.entries(vars)
    .map(([key, value]) => `${key}: ${value};`)
    .join(" ")} color-scheme: ${t.scheme}; }
* { box-sizing: border-box; }
html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; }
body { display: grid; place-items: center; font-family: ${SANS_STACK}; background: radial-gradient(120% 90% at 50% 0%, var(--bd-a) 0%, var(--bd-b) 72%); -webkit-font-smoothing: antialiased; }
body::before { content: ""; position: fixed; inset: 0; pointer-events: none; background: radial-gradient(55% 45% at 50% 40%, var(--glow), transparent 72%); }
.window { position: relative; width: calc(100vw - var(--inset) * 2); height: calc(100vh - var(--inset) * 2); display: flex; flex-direction: column; overflow: hidden; background: var(--surface); border-radius: calc(12px * var(--s)); box-shadow: 0 0 0 1px var(--hairline), inset 0 1px 0 var(--sheen), 0 1px 2px rgba(0, 0, 0, 0.12), 0 calc(10px * var(--s)) calc(24px * var(--s)) rgba(0, 0, 0, var(--shadow-a)), 0 calc(40px * var(--s)) calc(90px * var(--s)) calc(-14px * var(--s)) rgba(0, 0, 0, var(--shadow-b)); }
.bar { flex: none; height: calc(40px * var(--s)); display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; padding: 0 calc(14px * var(--s)); background: var(--titlebar); border-bottom: 1px solid var(--hairline-soft); }
.lights { display: flex; gap: calc(8px * var(--s)); }
.lights i { width: calc(12px * var(--s)); height: calc(12px * var(--s)); border-radius: 50%; box-shadow: inset 0 0 0 0.5px rgba(0, 0, 0, 0.28); }
.lights i:nth-child(1) { background: #ec6a5e; } .lights i:nth-child(2) { background: #f4bf4f; } .lights i:nth-child(3) { background: #61c554; }
.title { display: inline-flex; align-items: center; gap: calc(6px * var(--s)); max-width: calc(520px * var(--s)); padding: calc(3px * var(--s)) calc(11px * var(--s)); border-radius: 999px; background: var(--pill); color: var(--muted); font-size: calc(12.5px * var(--s)); font-weight: 500; letter-spacing: 0.01em; white-space: nowrap; }
.title span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.title svg { flex: none; width: calc(13px * var(--s)); height: calc(13px * var(--s)); opacity: 0.75; }
.badge { justify-self: end; padding: calc(2px * var(--s)) calc(7px * var(--s)); border: 1px solid var(--hairline); border-radius: calc(6px * var(--s)); color: var(--muted); font: 500 calc(11px * var(--s)) / 1.4 ${MONO_STACK}; letter-spacing: 0.02em; }
.screen { position: relative; flex: 1; overflow: hidden; padding: calc(18px * var(--s)) calc(22px * var(--s)) calc(26px * var(--s)); color: var(--text); font: 400 var(--fs) / 1.62 ${MONO_STACK}; font-variant-ligatures: none; tab-size: 4; }
.ln { min-height: 1.62em; margin: 0 calc(-8px * var(--s)); padding: 0 calc(8px * var(--s)); border-radius: calc(6px * var(--s)); white-space: pre-wrap; overflow-wrap: anywhere; transition: background-color 0.45s ease; }
.ln.enter { animation: rise 0.26s cubic-bezier(0.2, 0.7, 0.2, 1) both; }
.ln.cmd:not(:first-child) { margin-top: calc(8px * var(--s)); }
.ln.hl { background: color-mix(in srgb, var(--accent) 10%, transparent); }
.gap, .spin { color: var(--muted); }
.gap { font-style: italic; }
.ps { color: var(--accent); font-weight: 600; }
.b { font-weight: 650; } .d { opacity: 0.62; } .i { font-style: italic; } .u { text-decoration: underline; text-underline-offset: 0.18em; text-decoration-thickness: 1px; }
.caret { display: inline-block; width: 0.62em; height: 1.2em; margin-left: 1px; vertical-align: -0.24em; border-radius: 1.5px; background: var(--caret); animation: blink 1.1s steps(1, end) infinite; }
.caret.bar { width: 2px; }
.caret.typing { animation: none; }
.callout { display: inline-flex; margin-left: 0.9em; padding: 0.05em 0.65em; border-radius: 999px; color: var(--tone, var(--accent)); background: color-mix(in srgb, var(--tone, var(--accent)) 14%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--tone, var(--accent)) 30%, transparent); font: 550 0.78em / 1.5 ${SANS_STACK}; vertical-align: 0.1em; animation: pop 0.42s cubic-bezier(0.2, 0.9, 0.25, 1.15) both; }
.callout.error { --tone: var(--ansi-1); } .callout.ok { --tone: var(--ansi-2); }
.keys { position: absolute; left: 50%; bottom: calc(24px * var(--s)); display: flex; align-items: center; gap: calc(6px * var(--s)); padding: calc(8px * var(--s)) calc(10px * var(--s)); border-radius: calc(12px * var(--s)); background: var(--overlay); box-shadow: 0 0 0 1px var(--hairline), 0 calc(12px * var(--s)) calc(32px * var(--s)) rgba(0, 0, 0, 0.22); backdrop-filter: blur(14px) saturate(140%); opacity: 0; transform: translate(-50%, calc(8px * var(--s))); transition: opacity 0.25s ease, transform 0.32s cubic-bezier(0.2, 0.8, 0.2, 1); }
.keys.show { opacity: 1; transform: translate(-50%, 0); }
.keys kbd { display: inline-grid; place-items: center; min-width: calc(28px * var(--s)); height: calc(28px * var(--s)); padding: 0 calc(8px * var(--s)); border-radius: calc(7px * var(--s)); background: var(--key); color: var(--text); box-shadow: inset 0 0 0 1px var(--hairline), 0 1px 0 var(--hairline); font: 500 calc(13px * var(--s)) / 1 ${SANS_STACK}; }
.keys span { margin: 0 calc(4px * var(--s)) 0 calc(6px * var(--s)); color: var(--muted); font-size: calc(13px * var(--s)); }
@keyframes rise { from { opacity: 0; transform: translateY(calc(4px * var(--s))); } }
@keyframes pop { from { opacity: 0; transform: scale(0.92) translateY(2px); } }
@keyframes blink { 50% { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; } }
</style>
</head>
<body>
<main class="window" aria-label="Terminal">
<header class="bar"><div class="lights" aria-hidden="true"><i></i><i></i><i></i></div><div class="title">${PATH_ICON}<span>${escapeHtml(label)}</span></div>${badge ? `<div class="badge">${escapeHtml(badge)}</div>` : "<div></div>"}</header>
<section class="screen" role="log" aria-live="off"><div class="buffer"></div></section>
<div class="keys" aria-hidden="true"></div>
</main>
<script type="application/json" id="term-data">${inlineJson(data)}</script>
<script>(${terminalRuntime})()</script>
</body>
</html>
`;
}

const STEP_TYPES = new Set(["command", "exec", "pause", "clear", "shortcut"]);
const SHELL_CHARS = /[\s;&|`$<>(){}*?!~'"]/;
const KEY_GLYPHS = {
  meta: "⌘",
  cmd: "⌘",
  command: "⌘",
  control: "⌃",
  ctrl: "⌃",
  alt: "⌥",
  option: "⌥",
  shift: "⇧",
  enter: "↩",
  return: "↩",
  tab: "⇥",
  escape: "esc",
  esc: "esc",
  backspace: "⌫",
  delete: "⌫",
  space: "␣",
  arrowup: "↑",
  arrowdown: "↓",
  arrowleft: "←",
  arrowright: "→",
};

const isKeyList = (keys) => (typeof keys === "string" ? Boolean(keys.trim()) : Array.isArray(keys) && keys.length > 0 && keys.every((key) => typeof key === "string" && key.trim()));

/** Throw on the first step the recorder cannot run, so a bad spec fails before the browser opens. */
export function validateTerminalSteps(steps) {
  if (!Array.isArray(steps) || !steps.length) throw new Error("recordTerminalDemo needs a non-empty steps array");
  steps.forEach((step, i) => {
    const at = `steps[${i}]`;
    if (!STEP_TYPES.has(step?.type)) throw new Error(`${at}.type must be one of ${[...STEP_TYPES].join(", ")}`);
    if (step.type === "command" && (typeof step.cmd !== "string" || !step.cmd)) throw new Error(`${at} needs a cmd string`);
    if (step.type === "pause" && !(Number.isFinite(step.ms) && step.ms >= 0)) throw new Error(`${at} needs a non-negative ms`);
    if (step.type === "shortcut" && !isKeyList(step.keys)) throw new Error(`${at} needs keys, a non-empty "Meta+K" string or list of key names`);
    if (step.maxLines !== undefined && !(Number.isInteger(step.maxLines) && step.maxLines >= 3)) throw new Error(`${at}.maxLines must be an integer of at least 3`);
    if (step.type !== "exec") return;
    if ("shell" in step || "command" in step || "cmd" in step) throw new Error(`${at} runs without a shell: pass the program in bin and its arguments in args`);
    if (typeof step.bin !== "string" || !step.bin) throw new Error(`${at} needs a bin, the program to run`);
    if (SHELL_CHARS.test(step.bin)) throw new Error(`${at}.bin ${JSON.stringify(step.bin)} looks like a shell string: put the program in bin and each argument in args`);
    if (step.args !== undefined && !(Array.isArray(step.args) && step.args.every((arg) => typeof arg === "string"))) throw new Error(`${at}.args must be an array of strings`);
    if (step.env !== undefined && !(isPlainObject(step.env) && Object.values(step.env).every((v) => typeof v === "string"))) throw new Error(`${at}.env values must be strings in one plain object`);
    if (step.cwd !== undefined && (typeof step.cwd !== "string" || !step.cwd)) throw new Error(`${at}.cwd must be a directory path`);
    if (step.timeoutMs !== undefined && !(Number.isFinite(step.timeoutMs) && step.timeoutMs > 0)) throw new Error(`${at}.timeoutMs must be a positive number`);
    if (step.fastForwardSpeed !== undefined && !(Number.isFinite(step.fastForwardSpeed) && step.fastForwardSpeed > 1)) throw new Error(`${at}.fastForwardSpeed must be a number above 1`);
  });
}

const quoteArg = (arg) => (arg && /^[\w@%+=:,./-]+$/.test(arg) ? arg : `'${arg.replaceAll("'", "'\\''")}'`);
const keyCaps = (keys) =>
  (Array.isArray(keys) ? keys : keys.split(/\+(?!$)/)).map((key) => {
    const name = key.trim().toLowerCase();
    return Object.hasOwn(KEY_GLYPHS, name) ? KEY_GLYPHS[name] : key.trim().toUpperCase();
  });

function runProgram({ bin, args = [], cwd, env, timeoutMs = 60_000 }, columns) {
  const options = {
    cwd,
    timeout: timeoutMs,
    maxBuffer: 16 * 1024 * 1024,
    windowsHide: true,
    env: { ...process.env, TERM: "xterm-256color", FORCE_COLOR: "1", CLICOLOR_FORCE: "1", COLUMNS: String(columns), ...env },
  };
  return new Promise((resolve, reject) =>
    execFile(bin, args, options, (error, stdout, stderr) => {
      if (typeof error?.code === "string" && !error.killed) return reject(new Error(`Could not run ${bin}: ${error.message}`));
      resolve({ output: `${stdout}${stderr}`, exitCode: error ? (error.killed ? "timeout" : (error.code ?? error.signal)) : 0 });
    }),
  );
}

/**
 * Record a scripted or live terminal session. spec: { steps, theme, title, cwd, shell, prompt, width, height,
 * caret, fontSize, accent, scrub, introMs, outroMs, keepOpen, reducedMotion, sessionOptions } plus every
 * finishAndRender option (cirroPath, outDir, name, preset, formats, autoZoom, contactSheet, fps, renderWidth, ...).
 * scrub, on by default, masks secrets in the chrome, prompts, typed commands, output, captions and callouts, and a
 * step's own scrub: false turns it off for that step.
 */
export async function recordTerminalDemo(browser, spec = {}) {
  validateTerminalSteps(spec.steps);
  const { theme = "midnight", width = 1280, height = 800, scrub = true, introMs = 700, outroMs = 1600 } = spec;
  const html = renderTerminalHtml({ ...spec, theme, width, height, scrub });
  const fs = spec.fontSize ?? 15 * Math.min(width / 1280, height / 800);
  const columns = Math.max(40, Math.floor((width * 0.86 - 44) / (fs * 0.6)));
  const scheme = TERMINAL_THEMES[theme].scheme;
  // The page draws its own backdrop and window chrome, so the studio stage stays off unless spec.stage asks for it.
  const renderDefaults = { preset: "terminal", autoZoom: true, stage: false };

  return recordHtmlDemo(browser, { html, width, height, colorScheme: scheme, spec, renderDefaults }, async (session) => {
    const { page } = session;
    const term = (fn, arg) => page.evaluate(fn, arg);
    const overview = async () => session.recordAction({ wallMs: session.stamp(), box: await term(() => window.__term.window()), zoom: 1, type: "overview" });
    const printOutput = async (step, text, on) => {
      let lines = splitTokenLines(ansiTokens(text, on));
      while (lines.length && !lines.at(-1).length) lines.pop();
      lines = truncateLines(lines, step.maxLines, (hidden) => [{ text: `… ${hidden} more lines`, cls: "gap" }]);
      const plain = lines.map(tokenText);
      const highlight = (step.highlightLines ?? []).flatMap((want) => (typeof want === "number" ? [want - 1] : plain.flatMap((textLine, i) => (textLine.includes(want) ? [i] : []))));
      const callout = typeof step.callout === "string" ? { text: step.callout } : step.callout;
      const options = { lineDelayMs: step.lineDelayMs, highlight, callout: callout && { ...callout, text: plainText(callout.text, on) } };
      const result = await term(([rows, opts]) => window.__term.print(rows, opts), [lines, options]);
      if (result.highlight) session.recordAction({ wallMs: session.stamp(), box: result.highlight, zoom: step.zoom, type: "output" });
      else if (result.printed && result.printed.height > height * 0.35) await overview();
      return result;
    };
    const typeCommand = async (step, command, on) => {
      const text = plainText(command, on);
      await term((tokens) => window.__term.prompt(tokens ?? undefined), step.prompt === undefined ? null : promptTokens(step.prompt, on));
      const startedMs = session.stamp();
      const box = await term(([value, delays]) => window.__term.type(value, delays), [text, planTypingDelays(text, step)]);
      if (box) session.recordAction({ wallMs: startedMs, box, zoom: step.zoom, type: "command" });
      if (step.caption) session.caption(plainText(step.caption, on), { durationMs: step.captionMs ?? 2400 });
      await session.hold(step.enterDelayMs ?? 280);
      await term(() => window.__term.submit());
    };

    await session.hold(introMs);
    for (const step of spec.steps) {
      const on = step.scrub ?? scrub;
      if (step.type === "pause") await session.hold(step.ms);
      else if (step.type === "clear") {
        await term(() => window.__term.clear());
        await overview();
        await term(() => window.__term.prompt());
        await session.hold(step.dwellMs ?? 500);
      } else if (step.type === "shortcut") {
        await term(([caps, label, ms]) => window.__term.keys(caps, label, ms), [keyCaps(step.keys), plainText(step.label ?? "", on), step.dwellMs ?? 1300]);
        await session.hold(250);
      } else if (step.type === "command") {
        await typeCommand(step, step.cmd, on);
        if (step.output) await printOutput(step, step.output, on);
        await term(() => window.__term.prompt());
        await session.hold(step.dwellMs ?? 1200);
      } else {
        await typeCommand(step, [step.bin, ...(step.args ?? [])].map(quoteArg).join(" "), on);
        await term(() => window.__term.running(true));
        const startWallMs = session.stamp();
        const { output, exitCode } = await runProgram(step, columns);
        const endWallMs = session.stamp();
        await term(() => window.__term.running(false));
        const readableMs = step.readableMs ?? 1500;
        if (endWallMs - startWallMs > readableMs)
          await session.fastForward({ startWallMs, endWallMs, speed: step.fastForwardSpeed ?? Math.max(2, Math.round((endWallMs - startWallMs) / readableMs)) });
        const callout = step.callout ?? (exitCode === 0 ? undefined : { text: exitCode === "timeout" ? "timed out" : `exit ${exitCode}`, tone: "error" });
        await printOutput({ ...step, callout }, output, on);
        await term(() => window.__term.prompt());
        await session.hold(step.dwellMs ?? 1400);
      }
    }
    await overview();
    await session.hold(outroMs);
  });
}
