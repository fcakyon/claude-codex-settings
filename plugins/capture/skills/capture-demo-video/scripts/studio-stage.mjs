// Frame a rendered demo on a studio backdrop, then export review GIFs and contact sheets.
// Playwright Chromium draws the backdrop, soft shadow, window chrome and title slates when a browser is passed.
// Without one, ffmpeg draws a gradient backdrop with the same rounded window and shadow.
// Both paths produce one overlay PNG with a rounded hole, so ffmpeg composites every frame the same way.
// The small helpers at the top are shared by the CDP, terminal and scene recorders.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export const run = promisify(execFile);
export const clamp = (n, lo, hi) => Math.min(Math.max(n, lo), hi);
export const isPlainObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
export const deepFreeze = (value) => {
  if (value && typeof value === "object") Object.values(value).forEach(deepFreeze);
  return Object.freeze(value);
};
const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ENTITIES[c]);
/** Turn an ffmpeg hh:mm:ss.ms match (hours, minutes, seconds in groups 1 to 3) into milliseconds. */
export const hmsToMs = (m) => Math.round(((Number(m[1]) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000);
export const FFMPEG_HEAD = Object.freeze(["-y", "-loglevel", "error"]);
export const STILL_FLAGS = Object.freeze(["-frames:v", "1", "-update", "1"]);
export const MONO_STACK = '"Geist Mono", "JetBrains Mono", "SF Mono", ui-monospace, Menlo, monospace';
export const SANS_STACK = '"Geist", "Inter", -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif';

const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
/** Throw unless value is a #rgb or #rrggbb color, then return it. */
export function assertHexColor(value, label = "accent") {
  if (typeof value !== "string" || !HEX_COLOR.test(value)) throw new Error(`${label} must be a #rgb or #rrggbb color, got ${JSON.stringify(value)}`);
  return value;
}
/** Expand a checked #rgb color to #rrggbb, so ffmpeg and string comparisons see one form. */
export const expandHex = (color) => (color.length === 4 ? `#${[...color.slice(1)].map((c) => c + c).join("")}` : color);

/** Throw unless width and height are whole pixels a screencast can hold. */
export function assertDimensions(width, height) {
  for (const [label, n] of [
    ["width", width],
    ["height", height],
  ]) {
    if (!Number.isInteger(n) || n < 320 || n > 3840) throw new Error(`${label} must be an integer from 320 to 3840, got ${n}`);
  }
}

const evenCeil = (n) => Math.max(2, Math.ceil(n / 2) * 2);
const seconds = (ms) => (ms / 1000).toFixed(3);
const hex = (color, label) => `0x${expandHex(assertHexColor(color, label)).slice(1)}`;
// Caller paths reach ffmpeg only as local files, so a crafted path cannot make it fetch a URL or read a protocol.
export const fileInput = (file) => ["-protocol_whitelist", "file", "-i", file];
const isCount = (n, min = 1, max = 10_000) => Number.isInteger(n) && n >= min && n <= max;

/** Resolve a local input file and throw unless it is a regular file. */
export async function inputFile(file, label) {
  if (typeof file !== "string" || !file) throw new Error(`${label} needs a file path`);
  const resolved = path.resolve(file);
  const stat = await fs.stat(resolved);
  if (!stat.isFile()) throw new Error(`${label} ${JSON.stringify(file)} is not a regular file`);
  return resolved;
}
/** Resolve an output path, refusing names ffmpeg would read as a flag. */
function outputFile(file, label) {
  if (typeof file !== "string" || !file || file.startsWith("-")) throw new Error(`${label} needs an output path that does not start with "-"`);
  return path.resolve(file);
}

const NOISE = `url("data:image/svg+xml,${encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' width='256' height='256'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>",
)}")`;
/** Final encoders by extension. draft trades size for speed on a file that only feeds another export. */
export const VIDEO_ENCODERS = deepFreeze({
  ".mp4": (audio, draft) => [
    "-c:v",
    "libx264",
    ...(draft ? ["-preset", "ultrafast", "-crf", "16"] : ["-preset", "slow", "-crf", "18"]),
    "-pix_fmt",
    "yuv420p",
    ...(draft ? [] : ["-movflags", "+faststart"]),
    ...(audio ? ["-c:a", "aac", "-b:a", "160k"] : []),
  ],
  ".webm": (audio) => ["-c:v", "libvpx-vp9", "-crf", "31", "-b:v", "0", "-row-mt", "1", "-deadline", "good", "-cpu-used", "2", "-pix_fmt", "yuv420p", ...(audio ? ["-c:a", "libopus", "-b:a", "128k"] : [])],
});
const CHROME_STYLES = deepFreeze({
  dark: { bar: "linear-gradient(180deg, #333338 0%, #28282d 100%)", pad: "#2d2d32", divider: "rgba(0,0,0,.55)", title: "rgba(255,255,255,.72)", ring: "rgba(255,255,255,.11)", ringTop: "rgba(255,255,255,.2)" },
  light: { bar: "linear-gradient(180deg, #f8f8f9 0%, #ececef 100%)", pad: "#f2f2f4", divider: "rgba(0,0,0,.11)", title: "rgba(0,0,0,.66)", ring: "rgba(0,0,0,.1)", ringTop: "rgba(255,255,255,.75)" },
});

export const ASPECT_RATIOS = deepFreeze({ "16:9": [16, 9], "16:10": [16, 10], "4:3": [4, 3], "1:1": [1, 1], "4:5": [4, 5], "9:16": [9, 16] });

/** backdrop is CSS for Chromium and fallback holds two gradient stops for ffmpeg. shadow scales the drop shadow alpha. */
export const STUDIO_THEMES = deepFreeze({
  warm: {
    backdrop:
      "radial-gradient(78% 86% at 6% 0%, rgba(255,190,132,.58) 0%, rgba(255,190,132,.18) 38%, rgba(255,190,132,0) 70%), radial-gradient(64% 72% at 96% 100%, rgba(255,104,128,.45) 0%, rgba(255,104,128,0) 68%), linear-gradient(145deg, #3a1b25 0%, #7d3534 48%, #d88452 100%)",
    fallback: ["#4a1f2a", "#d9824d"],
    noise: 0.07,
    vignette: 0.28,
    shadow: 1.5,
    chrome: "dark",
    ink: "#fff8f1",
    muted: "rgba(255,240,228,.74)",
    accent: "#ffc38a",
  },
  midnight: {
    backdrop:
      "radial-gradient(58% 62% at 14% 0%, rgba(98,126,255,.55) 0%, rgba(98,126,255,0) 66%), radial-gradient(52% 62% at 100% 100%, rgba(162,98,255,.42) 0%, rgba(162,98,255,0) 62%), linear-gradient(160deg, #070b1d 0%, #111a3e 55%, #1b2763 100%)",
    fallback: ["#090e28", "#1d2a66"],
    noise: 0.06,
    vignette: 0.34,
    shadow: 1.7,
    chrome: "dark",
    ink: "#f4f6ff",
    muted: "rgba(214,222,255,.72)",
    accent: "#9db0ff",
  },
  slate: {
    backdrop:
      "radial-gradient(72% 62% at 50% -12%, rgba(255,255,255,.8) 0%, rgba(255,255,255,0) 70%), radial-gradient(60% 60% at 100% 104%, rgba(118,148,204,.28) 0%, rgba(118,148,204,0) 70%), linear-gradient(180deg, #e9edf2 0%, #c8d1dd 100%)",
    fallback: ["#e7ebf1", "#c2cbd8"],
    noise: 0.05,
    vignette: 0.08,
    shadow: 1,
    chrome: "light",
    ink: "#0f172a",
    muted: "rgba(30,41,59,.68)",
    accent: "#3b5bdb",
  },
  paper: {
    backdrop: "radial-gradient(82% 70% at 50% -6%, rgba(255,255,255,.92) 0%, rgba(255,255,255,0) 70%), linear-gradient(180deg, #f8f4ed 0%, #e9e2d5 100%)",
    fallback: ["#f7f3ec", "#e5ddcf"],
    noise: 0.06,
    vignette: 0.06,
    shadow: 0.8,
    chrome: "light",
    ink: "#1c1917",
    muted: "rgba(68,64,60,.72)",
    accent: "#c2410c",
  },
  obsidian: {
    backdrop:
      "radial-gradient(62% 52% at 50% -8%, rgba(255,255,255,.11) 0%, rgba(255,255,255,0) 70%), radial-gradient(42% 42% at 86% 110%, rgba(255,146,70,.12) 0%, rgba(255,146,70,0) 70%), linear-gradient(180deg, #0c0c0e 0%, #151518 100%)",
    fallback: ["#0b0b0d", "#19191c"],
    noise: 0.05,
    vignette: 0.3,
    shadow: 1.8,
    chrome: "dark",
    ink: "#f4f4f5",
    muted: "rgba(228,228,231,.66)",
    accent: "#ff9a52",
  },
});

// A custom theme value lands inside a <style> block and an ffmpeg filtergraph, so CSS values allow only the
// characters of colors and gradients: no quotes, semicolons, braces, slashes or colons that could end the declaration.
const CSS_VALUE = /^[a-z0-9#%.,()\s-]+$/i;
const isCss = (value) => typeof value === "string" && CSS_VALUE.test(value);
export const isFraction = (value) => Number.isFinite(value) && value >= 0 && value <= 1;
const THEME_FIELDS = {
  backdrop: [isCss, "a CSS color or gradient"],
  ink: [isCss, "a CSS color"],
  muted: [isCss, "a CSS color"],
  accent: [isCss, "a CSS color"],
  noise: [isFraction, "a number from 0 to 1"],
  vignette: [isFraction, "a number from 0 to 1"],
  shadow: [(value) => Number.isFinite(value) && value >= 0 && value <= 4, "a number from 0 to 4"],
  chrome: [(value) => typeof value === "string" && Object.hasOwn(CHROME_STYLES, value), `one of ${Object.keys(CHROME_STYLES).join(", ")}`],
  fallback: [(value) => Array.isArray(value) && value.length === 2 && value.every((color) => typeof color === "string" && HEX_COLOR.test(color)), "two #rgb or #rrggbb colors"],
};

function resolveTheme(theme) {
  if (typeof theme === "string") {
    if (!Object.hasOwn(STUDIO_THEMES, theme)) throw new Error(`Unknown studio theme "${theme}": use one of ${Object.keys(STUDIO_THEMES).join(", ")}`);
    return STUDIO_THEMES[theme];
  }
  if (!isPlainObject(theme)) throw new Error("theme must be a STUDIO_THEMES name or a theme object");
  const { base = "slate", ...fields } = theme;
  if (typeof base !== "string") throw new Error("theme.base must be a STUDIO_THEMES name");
  for (const [key, value] of Object.entries(fields)) {
    if (!Object.hasOwn(THEME_FIELDS, key)) throw new Error(`Unknown theme field "${key}": use ${Object.keys(THEME_FIELDS).join(", ")}`);
    const [check, wanted] = THEME_FIELDS[key];
    if (!check(value)) throw new Error(`theme.${key} must be ${wanted}`);
  }
  return { ...resolveTheme(base), ...fields };
}

function normalizeSlate(slate, label) {
  if (slate === undefined || slate === null || slate === false) return null;
  const card = typeof slate === "string" ? { title: slate } : slate;
  if (typeof card?.title !== "string" || !card.title.trim()) throw new Error(`${label} needs a non-empty title`);
  const durationMs = card.durationMs ?? 1800;
  if (!Number.isFinite(durationMs) || durationMs < 600) throw new Error(`${label}.durationMs must be at least 600`);
  return { ...card, durationMs };
}

/** Check stage options without touching any file, so callers can fail before stopping a capture. */
export function validateStageOptions({ theme = "slate", aspect = "16:10", padding = 0.075, width, radius, chrome = true, title, fps = 30, intro, outro, fadeMs = 450 } = {}) {
  resolveTheme(theme);
  if (aspect !== "auto" && !Object.hasOwn(ASPECT_RATIOS, aspect)) throw new Error(`Unknown aspect "${aspect}": use auto or one of ${Object.keys(ASPECT_RATIOS).join(", ")}`);
  if (!Number.isFinite(padding) || padding < 0 || padding > 0.45) throw new Error("padding must be a fraction between 0 and 0.45 of the window size");
  if (width !== undefined && !(isCount(width, 64, 7680) && width % 2 === 0)) throw new Error("width must be an even integer from 64 to 7680");
  if (radius !== undefined && !(Number.isFinite(radius) && radius >= 0 && radius <= 200)) throw new Error("radius must be a number from 0 to 200");
  if (typeof chrome !== "boolean") throw new Error("chrome must be true or false");
  if (title !== undefined && typeof title !== "string") throw new Error("title must be a string");
  if (!isCount(fps, 1, 120)) throw new Error("fps must be an integer from 1 to 120");
  if (!Number.isFinite(fadeMs) || fadeMs < 0) throw new Error("fadeMs must be a non-negative number");
  const slates = [normalizeSlate(intro, "intro"), normalizeSlate(outro, "outro")];
  for (const slate of slates) if (slate && fadeMs >= slate.durationMs) throw new Error("fadeMs must be shorter than every slate duration");
  return slates;
}

/**
 * Place the window, its chrome bar and the video on the canvas.
 * Without width the video keeps its native pixels, so the frame never resamples the recording.
 */
export function computeStageLayout({ videoWidth, videoHeight, aspect = "16:10", padding = 0.075, chrome = true, width, radius }) {
  if (![videoWidth, videoHeight].every((n) => isCount(n, 1, 16_384))) throw new Error("computeStageLayout needs positive integer video dimensions up to 16384");
  validateStageOptions({ aspect, padding, width, radius, chrome });
  const chromeHeight = chrome ? clamp(Math.round(videoWidth * 0.026), 26, 48) : 0;
  const pad = Math.round(padding * Math.max(videoWidth, videoHeight + chromeHeight));
  let canvasWidth = videoWidth + 2 * pad;
  let canvasHeight = videoHeight + chromeHeight + 2 * pad;
  if (aspect !== "auto") {
    const [a, b] = ASPECT_RATIOS[aspect];
    if (canvasWidth / canvasHeight > a / b) canvasHeight = (canvasWidth * b) / a;
    else canvasWidth = (canvasHeight * a) / b;
  }
  const scale = width ? width / canvasWidth : 1;
  const W = width ?? evenCeil(canvasWidth);
  const H = evenCeil(canvasHeight * scale);
  const video = { width: Math.round(videoWidth * scale), height: Math.round(videoHeight * scale) };
  const barHeight = Math.round(chromeHeight * scale);
  const win = { width: video.width, height: video.height + barHeight };
  win.x = Math.round((W - win.width) / 2);
  // Lift the window slightly above center, since the shadow falls downward and reads as extra weight below.
  win.y = Math.max(0, Math.round((H - win.height) / 2 - Math.min(H * 0.012, (H - win.height) / 4)));
  return {
    width: W,
    height: H,
    scale,
    window: win,
    video: { x: win.x, y: win.y + barHeight, ...video },
    chromeHeight: barHeight,
    // A corner can round at most half the shorter side, or the SVG arcs and the ffmpeg hole cross over.
    radius: Math.min(radius ?? clamp(Math.round(win.width / 90), 8, 20), Math.floor(Math.min(win.width, win.height) / 2)),
  };
}

/** Read size, duration and audio presence from ffmpeg's input banner. */
async function probeMedia(ffmpegPath, input) {
  // ffmpeg exits non-zero without an output, so keep its banner, but let a missing ffmpeg (ENOENT) surface as itself.
  const { stderr = "" } = await run(ffmpegPath, ["-hide_banner", ...fileInput(input)]).catch((error) => {
    if (typeof error.code === "string") throw error;
    return error;
  });
  const size = stderr.match(/Stream #\d+:\d+[^\n]*: Video: [^\n]*?, (\d{2,5})x(\d{2,5})[\s,]/);
  if (!size) throw new Error(`Cannot read video dimensions from ${input}`);
  const time = stderr.match(/Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/);
  return { width: Number(size[1]), height: Number(size[2]), durationMs: time ? hmsToMs(time) : null, hasAudio: /Stream #\d+:\d+[^\n]*: Audio:/.test(stderr) };
}

/** Decode the stream once when the container header carries no duration. */
async function decodedDurationMs(ffmpegPath, input) {
  const { stderr } = await run(ffmpegPath, ["-hide_banner", ...fileInput(input), "-map", "0:v:0", "-f", "null", "-"], { maxBuffer: 64 * 1024 * 1024 });
  const last = [...stderr.matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)].at(-1);
  if (!last) throw new Error(`Cannot read the duration of ${input}`);
  return hmsToMs(last);
}

const roundedRectPath = ({ x, y, width: w, height: h }, r) =>
  `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;

const backdropCss = (theme) => `
  .backdrop{position:absolute;inset:0;background:${theme.backdrop}}
  .backdrop::before{content:"";position:absolute;inset:0;background-image:${NOISE};background-size:256px;opacity:${theme.noise};mix-blend-mode:overlay}
  .backdrop::after{content:"";position:absolute;inset:0;background:radial-gradient(130% 100% at 50% 42%,rgba(0,0,0,0) 58%,rgba(0,0,0,${theme.vignette}) 100%)}`;

function frameHtml(layout, theme, title) {
  const { width: W, height: H, window: win, chromeHeight: ch, radius: r } = layout;
  const look = CHROME_STYLES[theme.chrome];
  const k = win.width / 1280;
  const px = (n) => `${Math.round(n * k * 10) / 10}px`;
  const alpha = (n) => Math.min(1, n * theme.shadow).toFixed(3);
  const hole = `<svg xmlns='http://www.w3.org/2000/svg' width='${W}' height='${H}' viewBox='0 0 ${W} ${H}'><path fill-rule='evenodd' d='M0 0H${W}V${H}H0Z${roundedRectPath(win, r)}'/></svg>`;
  const mask = `url("data:image/svg+xml,${encodeURIComponent(hole)}") 0 0/100% 100% no-repeat`;
  const shadow = [
    `0 0 0 1px rgba(0,0,0,${alpha(0.07)})`,
    `0 ${px(1)} ${px(2)} rgba(0,0,0,${alpha(0.08)})`,
    `0 ${px(4)} ${px(10)} rgba(0,0,0,${alpha(0.1)})`,
    `0 ${px(14)} ${px(28)} rgba(0,0,0,${alpha(0.13)})`,
    `0 ${px(32)} ${px(64)} rgba(0,0,0,${alpha(0.18)})`,
    `0 ${px(60)} ${px(120)} rgba(0,0,0,${alpha(0.2)})`,
  ].join(",");
  const dot = Math.round(ch * 0.38);
  const chrome = ch
    ? `<div class="chrome"><i style="background:#ff5f57"></i><i style="background:#febc2e"></i><i style="background:#28c840"></i>${title ? `<span>${escapeHtml(title)}</span>` : ""}</div>`
    : "";
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  html,body{margin:0;width:${W}px;height:${H}px;background:transparent;overflow:hidden}
  .stage{position:absolute;inset:0;-webkit-mask:${mask};mask:${mask}}
  ${backdropCss(theme)}
  .shadow{position:absolute;left:${win.x}px;top:${win.y}px;width:${win.width}px;height:${win.height}px;border-radius:${r}px;box-shadow:${shadow}}
  .chrome{position:absolute;left:${win.x}px;top:${win.y}px;width:${win.width}px;height:${ch}px;box-sizing:border-box;display:flex;align-items:center;gap:${Math.round(ch * 0.25)}px;padding-left:${Math.round(ch * 0.42)}px;border-radius:${r}px ${r}px 0 0;background:${look.bar};box-shadow:inset 0 -1px 0 ${look.divider}}
  .chrome i{width:${dot}px;height:${dot}px;border-radius:50%;box-shadow:inset 0 0 0 .5px rgba(0,0,0,.2)}
  .chrome span{position:absolute;inset:0 20%;display:flex;align-items:center;justify-content:center;font:600 ${Math.round(ch * 0.4)}px/1 ${SANS_STACK};letter-spacing:-.01em;color:${look.title};white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .ring{position:absolute;left:${win.x}px;top:${win.y}px;width:${win.width}px;height:${win.height}px;border-radius:${r}px;box-shadow:inset 0 0 0 1px ${look.ring},inset 0 1px 0 0 ${look.ringTop}}
  </style></head><body><div class="stage"><div class="backdrop"></div><div class="shadow"></div></div>${chrome}<div class="ring"></div></body></html>`;
}

function slateHtml(layout, theme, slate) {
  const { width: W, height: H } = layout;
  const size = Math.round(Math.min(W, H * 1.6) * 0.052);
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden}
  ${backdropCss(theme)}
  main{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:0 9%}
  h1{margin:0;max-width:18ch;font:650 ${size}px/1.04 ${SANS_STACK};letter-spacing:-.03em;color:${theme.ink};text-wrap:balance}
  p{margin:${Math.round(size * 0.34)}px 0 0;max-width:34ch;font:450 ${Math.round(size * 0.36)}px/1.42 ${SANS_STACK};color:${theme.muted};text-wrap:pretty}
  .badge{margin-bottom:${Math.round(size * 0.42)}px;padding:.45em 1.05em;border-radius:999px;font:600 ${Math.round(size * 0.2)}px/1 ${SANS_STACK};letter-spacing:.09em;text-transform:uppercase;color:${theme.accent};background:color-mix(in srgb,${theme.accent} 14%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,${theme.accent} 40%,transparent)}
  footer{position:absolute;left:0;right:0;bottom:${Math.round(H * 0.07)}px;text-align:center;font:500 ${Math.round(size * 0.24)}px/1 ${MONO_STACK};color:${theme.muted}}
  </style></head><body><div class="backdrop"></div><main>
  ${slate.badge ? `<div class="badge">${escapeHtml(slate.badge)}</div>` : ""}<h1>${escapeHtml(slate.title)}</h1>${slate.subtitle ? `<p>${escapeHtml(slate.subtitle)}</p>` : ""}
  </main>${slate.url ? `<footer>${escapeHtml(slate.url)}</footer>` : ""}</body></html>`;
}

/** Screenshot each HTML document at the canvas size in one throwaway context. */
async function renderPages(browser, { width, height }, pages) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  try {
    const page = await context.newPage();
    for (const { html, output, transparent, fullPage } of pages) {
      await page.setContent(html, { waitUntil: "load" });
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: output, type: "png", omitBackground: transparent, fullPage });
    }
  } finally {
    await context.close();
  }
}

/** Signed distance alpha for a rounded rectangle, written as an ffmpeg geq expression. */
function roundedRectAlpha({ x, y, width, height }, r, outside) {
  const distance = `hypot(max(ld(0),0),max(ld(1),0))+min(max(ld(0),ld(1)),0)-${r}`;
  const coverage = outside ? `${distance}+0.5` : `0.5-(${distance})`;
  return `st(0,abs(X+0.5-${x + width / 2})-${width / 2 - r});st(1,abs(Y+0.5-${y + height / 2})-${height / 2 - r});255*clip(${coverage},0,1)`;
}

/** Gradient backdrop, blurred shadow and rounded hole drawn by ffmpeg alone. */
function fallbackFrameArgs(layout, theme, output) {
  const { width: W, height: H, window: win, radius: r } = layout;
  const k = win.width / 1280;
  const [c0, c1] = theme.fallback.map((color) => hex(color, "theme.fallback"));
  const dropped = { ...win, y: win.y + Math.round(18 * k) };
  const graph = [
    // ffmpeg 6 takes no lower speed, and this one leaves a still in place.
    `gradients=s=${W}x${H}:c0=${c0}:c1=${c1}:x0=0:y0=0:x1=${W}:y1=${H}:nb_colors=2:speed=0.00001,format=rgba[bg]`,
    `color=c=black:s=${W}x${H},format=gray,geq=lum='${roundedRectAlpha(dropped, r, false)}',gblur=sigma=${Math.max(4, Math.round(30 * k))}[sa]`,
    `color=c=black:s=${W}x${H},format=rgba[sc]`,
    `[sc][sa]alphamerge,colorchannelmixer=aa=${Math.min(0.9, 0.34 * theme.shadow).toFixed(2)}[sh]`,
    `[bg][sh]overlay=format=auto[lit]`,
    `color=c=black:s=${W}x${H},format=gray,geq=lum='${roundedRectAlpha(win, r, true)}'[hole]`,
    `[lit][hole]alphamerge[out]`,
  ].join(";");
  return [...FFMPEG_HEAD, "-filter_complex", graph, "-map", "[out]", ...STILL_FLAGS, output];
}

// Each opacity sample fills all three planes of one 2x2 yuv420p frame.
export async function writeCursorLayer(dir, render, alpha) {
  const mask = path.join(dir, "opacity.yuv");
  const pixels = Buffer.alloc(alpha.length * 6);
  alpha.forEach((value, i) => pixels.fill(value, i * 6, i * 6 + 6));
  await fs.writeFile(mask, pixels);
  return { ...render, video: path.join(dir, "clean.webm"), mask };
}

// Both Cirro passes share the same crop, camera, redactions and timeline. Fade only the pointer.
function cursorInputs({ video, mask, width, height, fps }) {
  return {
    args: [...fileInput(video), "-f", "rawvideo", "-pixel_format", "yuv420p", "-video_size", "2x2", "-framerate", String(fps), ...fileInput(mask)],
    // Match WebM millisecond timestamps so maskedmerge never inserts a frame between source frames.
    graph: `[2:v]settb=1/1000,scale=${width}:${height}:flags=neighbor[alpha];[1:v][0:v][alpha]maskedmerge`,
  };
}

export async function exportCursorVideo({ ffmpegPath, input, outputs, cursorLayer, audio, draft }) {
  const { args, graph } = cursorInputs(cursorLayer);
  await run(ffmpegPath, [...FFMPEG_HEAD, ...fileInput(input), ...args, ...encodeOutputs([graph + "[video]"], "video", outputs, audio, draft, 0)]);
}

/**
 * One filtergraph: pad the video into place, lay the frame over it, then join any slates and split per output.
 * A positive fadeMs crossfades each slate, and 0 cuts with concat, because xfade at zero length restarts timestamps.
 */
function compositeArgs({ input, framePng, layout, outputs, fps, still, padColor, intro, outro, fadeMs, videoDurationMs, audio, draft, cursorLayer }) {
  const { width: W, height: H, video } = layout;
  const layer = cursorLayer && cursorInputs(cursorLayer);
  const inputs = [...fileInput(input), ...(layer?.args ?? []), ...fileInput(framePng)];
  let inputCount = layer ? 4 : 2;
  const resize = layout.scale === 1 ? "" : `scale=${video.width}:${video.height}:flags=lanczos,`;
  const fit = `${resize}format=rgba,pad=${W}:${H}:${video.x}:${video.y}:color=${hex(padColor, "padColor")}`;
  const graph = [`${layer ? layer.graph + "," : "[0:v]"}${still ? "" : `fps=${fps},`}${fit}[p]`, `[p][${inputCount - 1}:v]overlay=0:0:format=auto,format=${still ? "rgb24" : "yuv420p"},setsar=1,settb=AVTB[s0]`];
  let last = "s0";
  let lengthMs = videoDurationMs;
  for (const [label, slate] of [
    ["intro", intro],
    ["outro", outro],
  ]) {
    if (!slate) continue;
    inputs.push("-loop", "1", "-framerate", String(fps), "-t", seconds(slate.durationMs), ...fileInput(slate.png));
    graph.push(`[${inputCount++}:v]format=yuv420p,setsar=1,settb=AVTB[${label}]`);
    const [first, second, offsetMs] = label === "intro" ? [label, last, slate.durationMs - fadeMs] : [last, label, lengthMs - fadeMs];
    const join = fadeMs > 0 ? `xfade=transition=fade:duration=${seconds(fadeMs)}:offset=${seconds(offsetMs)}` : "concat=n=2:v=1:a=0";
    graph.push(`[${first}][${second}]${join}[${label}x]`);
    lengthMs += slate.durationMs - fadeMs;
    last = `${label}x`;
  }
  if (audio) inputs.push("-itsoffset", seconds(intro ? intro.durationMs - fadeMs : 0), ...fileInput(input));
  return [...FFMPEG_HEAD, ...inputs, ...encodeOutputs(graph, last, outputs, audio, draft, inputCount)];
}

function encodeOutputs(graph, last, outputs, audio, draft, inputCount) {
  const labels = outputs.map((_, i) => `o${i}`);
  graph.push(outputs.length > 1 ? `[${last}]split=${outputs.length}${labels.map((l) => `[${l}]`).join("")}` : `[${last}]null[o0]`);
  const perOutput = outputs.flatMap((output, i) => {
    const ext = path.extname(output).toLowerCase();
    const encode = ext === ".png" ? STILL_FLAGS : [...(audio ? ["-map", `${inputCount}:a:0`] : []), ...VIDEO_ENCODERS[ext](audio, draft)];
    return ["-map", `[${labels[i]}]`, ...encode, output];
  });
  return ["-filter_complex", graph.join(";"), ...perOutput];
}

/**
 * Composite a Cirro render (or one still frame) onto a studio stage.
 * output takes one path or a list, and the extension picks the encoder: .mp4, .webm, or .png for a still input.
 * Slates, the title and the window chrome need browser, and the ffmpeg fallback draws a plain rounded window.
 * videoDurationMs skips probing a duration the caller already knows, draft encodes an .mp4 that only feeds another
 * export, and frameCache, a Map shared by calls with the same layout and a workDir that outlives them, renders the
 * frame overlay once.
 */
export async function applyStudioStage({
  ffmpegPath = "ffmpeg",
  browser,
  input,
  output,
  theme = "slate",
  aspect = "16:10",
  padding = 0.075,
  radius,
  chrome = true,
  title,
  width,
  fps = 30,
  intro,
  outro,
  fadeMs = 450,
  videoDurationMs,
  draft = false,
  frameCache,
  workDir,
  cursorLayer,
}) {
  const source = await inputFile(input, "applyStudioStage input");
  const still = /\.(png|jpe?g)$/i.test(source);
  const outputs = [output].flat().map((target) => {
    const ext = typeof target === "string" ? path.extname(target).toLowerCase() : "";
    if (!(still ? ext === ".png" : Object.hasOwn(VIDEO_ENCODERS, ext))) throw new Error(`Output ${JSON.stringify(target)} needs ${still ? ".png for a still input" : ".mp4 or .webm"}`);
    const resolved = outputFile(target, "applyStudioStage");
    if (resolved === source) throw new Error("applyStudioStage output must differ from its input");
    return resolved;
  });
  if (!outputs.length) throw new Error("applyStudioStage needs at least one output");
  if (videoDurationMs !== undefined && !(Number.isFinite(videoDurationMs) && videoDurationMs > 0)) throw new Error("videoDurationMs must be a positive number");
  if (frameCache !== undefined && !(frameCache instanceof Map && workDir)) throw new Error("frameCache must be a Map, and it needs a workDir that outlives every call sharing it");
  const [introCard, outroCard] = validateStageOptions({ theme, aspect, padding, width, radius, chrome, title, fps, intro, outro, fadeMs }).map((card) => (still || !browser ? null : card));
  const palette = resolveTheme(theme);
  const media = await probeMedia(ffmpegPath, source);
  const layout = computeStageLayout({ videoWidth: media.width, videoHeight: media.height, aspect, padding, chrome: Boolean(browser) && chrome, width, radius });
  const slated = Boolean(introCard || outroCard);
  const lengthMs = slated ? (videoDurationMs ?? media.durationMs ?? (await decodedDurationMs(ffmpegPath, source))) : media.durationMs;
  if (slated && fadeMs >= lengthMs) throw new Error(`fadeMs ${fadeMs} must be shorter than the ${lengthMs} ms video it fades into`);
  const dir = workDir ? path.resolve(workDir) : await fs.mkdtemp(path.join(os.tmpdir(), "studio-stage-"));
  await fs.mkdir(dir, { recursive: true });
  try {
    if (introCard) introCard.png = path.join(dir, "intro.png");
    if (outroCard) outroCard.png = path.join(dir, "outro.png");
    const frameKey = JSON.stringify([layout, palette, browser ? title : null]);
    let frame = frameCache?.get(frameKey);
    const pages = [...[introCard, outroCard].filter(Boolean).map((card) => ({ html: slateHtml(layout, palette, card), output: card.png, transparent: false }))];
    if (!frame) {
      const framePng = path.join(dir, "frame.png");
      if (browser) pages.unshift({ html: frameHtml(layout, palette, title), output: framePng, transparent: true });
      frame = (browser ? renderPages(browser, layout, pages.splice(0)) : run(ffmpegPath, fallbackFrameArgs(layout, palette, framePng))).then(() => framePng);
      frameCache?.set(frameKey, frame);
    }
    if (pages.length) await renderPages(browser, layout, pages);
    const args = compositeArgs({
      input: source,
      cursorLayer,
      framePng: await frame,
      layout,
      outputs,
      fps,
      still,
      padColor: browser && layout.chromeHeight ? CHROME_STYLES[palette.chrome].pad : palette.fallback[0],
      intro: introCard,
      outro: outroCard,
      fadeMs,
      videoDurationMs: lengthMs,
      audio: media.hasAudio && !still,
      draft,
    });
    await run(ffmpegPath, args, { maxBuffer: 16 * 1024 * 1024 });
  } finally {
    if (!workDir) await fs.rm(dir, { recursive: true, force: true });
  }
  return {
    outputs,
    layout,
    renderer: browser ? "chromium" : "ffmpeg",
    introMs: introCard ? introCard.durationMs - fadeMs : 0,
    outroMs: outroCard ? outroCard.durationMs - fadeMs : 0,
  };
}

/** Throw unless startMs and durationMs pick a valid window, then return the -ss and -t arguments for it. */
function trimArgs(startMs, durationMs) {
  if (startMs !== undefined && !(Number.isFinite(startMs) && startMs >= 0)) throw new Error("GIF startMs must be a finite, non-negative number");
  if (durationMs !== undefined && !(Number.isFinite(durationMs) && durationMs > 0)) throw new Error("GIF durationMs must be a positive number");
  return [...(startMs ? ["-ss", seconds(startMs)] : []), ...(durationMs !== undefined ? ["-t", seconds(durationMs)] : [])];
}

/**
 * Two ffmpeg passes: a diff-weighted palette, then a sierra dither that only repaints changed rectangles.
 * The height follows the width but never drops below 2 pixels, so a very wide strip still scales.
 */
export function buildGifPasses({ input, output, palette, fps = 15, width = 960, maxColors = 256, startMs, durationMs }) {
  for (const [label, value] of [
    ["input", input],
    ["output", output],
    ["palette", palette],
  ]) {
    if (typeof value !== "string" || !value) throw new Error(`GIF export needs a ${label} path`);
  }
  if (!isCount(fps, 1, 50)) throw new Error("GIF fps must be an integer from 1 to 50");
  if (!isCount(width, 16, 7680)) throw new Error("GIF width must be an integer from 16 to 7680");
  if (!isCount(maxColors, 4, 256)) throw new Error("GIF maxColors must be an integer from 4 to 256");
  const window = trimArgs(startMs, durationMs);
  const scale = `fps=${fps},scale='min(${width},iw)':'max(2,trunc(ow*ih/iw/2)*2)':flags=lanczos`;
  return [
    [...FFMPEG_HEAD, ...window, ...fileInput(input), "-vf", `${scale},palettegen=max_colors=${maxColors}:stats_mode=diff`, ...STILL_FLAGS, palette],
    [...FFMPEG_HEAD, ...window, ...fileInput(input), ...fileInput(palette), "-lavfi", `${scale}[x];[x][1:v]paletteuse=dither=sierra2_4a:diff_mode=rectangle`, "-loop", "0", output],
  ];
}

export async function exportGif({ ffmpegPath = "ffmpeg", input, output, ...options }) {
  const target = outputFile(output, "exportGif");
  const palette = `${target}.palette.png`;
  const [first, second] = buildGifPasses({ input: await inputFile(input, "exportGif input"), output: target, palette, ...options });
  try {
    await run(ffmpegPath, first);
    await run(ffmpegPath, second);
  } finally {
    await fs.rm(palette, { force: true });
  }
  return target;
}

/** Scale every still into an equal cell, then tile them in reading order on a solid background. */
export function buildContactSheetTileArgs({ inputs, output, columns = 3, cellWidth = 480, cellHeight, background = "#16181d", padding = 16, margin = 28 }) {
  if (!Array.isArray(inputs) || inputs.length === 0) throw new Error("A contact sheet needs at least one frame");
  if (![columns, cellWidth, cellHeight].every((n) => isCount(n, 1, 7680))) throw new Error("columns, cellWidth and cellHeight must be positive integers");
  if (![padding, margin].every((n) => isCount(n, 0, 512))) throw new Error("padding and margin must be integers from 0 to 512");
  const cols = Math.min(columns, inputs.length);
  const color = hex(background, "background");
  const cells = inputs.map(
    (_, i) => `[${i}:v]scale=${cellWidth}:${cellHeight}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${cellWidth}:${cellHeight}:(ow-iw)/2:(oh-ih)/2:color=${color},setsar=1,format=rgb24[c${i}]`,
  );
  const tile = `${inputs.map((_, i) => `[c${i}]`).join("")}concat=n=${inputs.length}:v=1:a=0,tile=${cols}x${Math.ceil(inputs.length / cols)}:padding=${padding}:margin=${margin}:color=${color}[out]`;
  return [...FFMPEG_HEAD, ...inputs.flatMap(fileInput), "-filter_complex", [...cells, tile].join(";"), "-map", "[out]", ...STILL_FLAGS, output];
}

const clock = (ms) => `${String(Math.floor(ms / 60000)).padStart(2, "0")}:${((ms % 60000) / 1000).toFixed(1).padStart(4, "0")}`;

function contactSheetHtml({ cells, columns, cellWidth, theme, title, subtitle }) {
  const look = CHROME_STYLES[theme.chrome];
  const dark = theme.chrome === "dark";
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  html{background:${theme.backdrop}}
  body{margin:0;padding:40px 44px 48px;font-family:${SANS_STACK};color:${theme.ink}}
  header{display:flex;align-items:baseline;gap:14px;margin:0 2px 24px}
  h1{margin:0;font-size:24px;font-weight:650;letter-spacing:-.02em}
  header span{font:500 13px/1 ${MONO_STACK};color:${theme.muted}}
  header p{margin:0 0 0 auto;font-size:14px;color:${theme.muted}}
  .grid{display:grid;grid-template-columns:repeat(${columns},${cellWidth}px);gap:20px}
  figure{margin:0;padding:8px;border-radius:14px;background:${dark ? "rgba(255,255,255,.06)" : "rgba(255,255,255,.78)"};box-shadow:0 0 0 1px ${dark ? "rgba(255,255,255,.08)" : "rgba(15,23,42,.08)"},0 10px 30px rgba(0,0,0,${dark ? 0.35 : 0.1})}
  img{display:block;width:100%;border-radius:8px;box-shadow:0 0 0 1px ${look.ring}}
  figcaption{display:flex;align-items:center;gap:10px;padding:10px 4px 2px;font-size:13px}
  figcaption b{font:600 11px/1 ${MONO_STACK};padding:4px 6px;border-radius:6px;color:${theme.accent};background:color-mix(in srgb,${theme.accent} 14%,transparent)}
  figcaption span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:550}
  figcaption time{font:500 12px/1 ${MONO_STACK};color:${theme.muted}}
  </style></head><body><header><h1>${escapeHtml(title)}</h1><span>${cells.length} frames</span>${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ""}</header><div class="grid">
  ${cells
    .map(
      (cell, i) =>
        `<figure><img src="${cell.src}"><figcaption><b>${String(i + 1).padStart(2, "0")}</b><span>${escapeHtml(cell.label ?? "")}</span>${Number.isFinite(cell.atMs) ? `<time>${clock(cell.atMs)}</time>` : ""}</figcaption></figure>`,
    )
    .join("")}
  </div></body></html>`;
}

/**
 * Lay sampled beat frames out as one PNG for review.
 * frames: [{ path, label, atMs }]. Chromium adds labels and timestamps. The ffmpeg fallback tiles the frames without text.
 */
export async function exportContactSheet({ ffmpegPath = "ffmpeg", browser, frames, output, columns = 3, cellWidth = 480, theme = "slate", title = "Demo beats", subtitle }) {
  if (!Array.isArray(frames) || frames.length === 0) throw new Error("A contact sheet needs at least one frame");
  if (!isCount(columns, 1, 24) || !isCount(cellWidth, 16, 3840)) throw new Error("columns must be an integer from 1 to 24 and cellWidth an integer from 16 to 3840");
  const target = outputFile(output, "exportContactSheet");
  const files = await Promise.all(frames.map((frame) => inputFile(frame?.path, "Every contact sheet frame")));
  const palette = resolveTheme(theme);
  const cols = Math.min(columns, frames.length);
  if (browser) {
    const cells = await Promise.all(frames.map(async (frame, i) => ({ ...frame, src: `data:image/png;base64,${(await fs.readFile(files[i])).toString("base64")}` })));
    const html = contactSheetHtml({ cells, columns: cols, cellWidth, theme: palette, title, subtitle });
    await renderPages(browser, { width: 88 + cols * cellWidth + (cols - 1) * 20, height: 400 }, [{ html, output: target, transparent: false, fullPage: true }]);
    return target;
  }
  const first = await probeMedia(ffmpegPath, files[0]);
  const cellHeight = evenCeil((cellWidth * first.height) / first.width);
  await run(ffmpegPath, buildContactSheetTileArgs({ inputs: files, output: target, columns: cols, cellWidth, cellHeight, background: palette.fallback[1] }));
  return target;
}
