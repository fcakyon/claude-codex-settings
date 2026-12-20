// Record reusable product micro-animations (permission onboarding, macOS install, before and after, feature card)
// through the CDP Cirro recorder. Every user string is escaped, and images enter only as validated data URLs.
import fs from "node:fs/promises";
import path from "node:path";
import { recordHtmlDemo } from "./cdp-cirro-recorder.mjs";
import { MONO_STACK, SANS_STACK, assertDimensions, assertHexColor, escapeHtml, expandHex, fileInput, inputFile, run } from "./studio-stage.mjs";

const DEFAULT_ACCENT = "#e2683c";
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const DATA_URL = /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const IMAGE_TYPES = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp" };
/** Magic bytes per type as [offset, latin1 signature] pairs. WebP needs both its RIFF header and its WEBP tag. */
const MAGIC = {
  "image/png": [[0, "\x89PNG"]],
  "image/jpeg": [[0, "\xff\xd8\xff"]],
  "image/gif": [[0, "GIF8"]],
  "image/webp": [
    [0, "RIFF"],
    [8, "WEBP"],
  ],
};
const hasMagic = (buf, type) => MAGIC[type].every(([at, sig]) => buf.toString("latin1", at, at + sig.length) === sig);
/** Look a caller-supplied key up in a fixed table, so prototype keys such as "toString" never match. */
const own = (table, key) => (Object.hasOwn(table, key) ? table[key] : undefined);
const LIGHTS = '<div class="lights"><i></i><i></i><i></i></div>';

const PALETTES = {
  light: {
    stage: "#f2eee8",
    floor: "#e4ddd2",
    glow: "rgba(255, 255, 255, 0.85)",
    surface: "#ffffff",
    surface2: "#f7f5f1",
    ink: "#1c1917",
    ink2: "#57534e",
    ink3: "#a29a91",
    hairline: "rgba(28, 25, 23, 0.1)",
    ok: "#15803d",
    shadowA: 0.08,
    shadowB: 0.16,
  },
  dark: {
    stage: "#131110",
    floor: "#1f1b18",
    glow: "rgba(255, 220, 180, 0.07)",
    surface: "#1c1a18",
    surface2: "#242120",
    ink: "#f5f1ea",
    ink2: "#b6aea3",
    ink3: "#7b736a",
    hairline: "rgba(255, 240, 220, 0.1)",
    ok: "#4ade80",
    shadowA: 0.35,
    shadowB: 0.55,
  },
};

const ICONS = {
  mic: '<path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
  accessibility: '<circle cx="12" cy="4.6" r="1.7"/><path d="M5 8.6l7 1.5 7-1.5M12 10.1v4.4M12 14.5l-3.4 6M12 14.5l3.4 6"/>',
  bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  puzzle: '<path d="M9 4.5a2 2 0 0 1 4 0V6h4a1 1 0 0 1 1 1v4h-1.5a2 2 0 0 0 0 4H18v4a1 1 0 0 1-1 1h-4v-1.5a2 2 0 0 0-4 0V20H5a1 1 0 0 1-1-1v-4h1.5a2 2 0 0 0 0-4H4V7a1 1 0 0 1 1-1h4z"/>',
  calendar: '<rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
  shield: '<path d="M12 3.5l7 2.8v5.2c0 4.3-3 7.6-7 9-4-1.4-7-4.7-7-9V6.3z"/>',
  check: '<path d="M5 12.5l4.2 4.2L19 7"/>',
  download: '<path d="M12 4v11M7 10.5l5 5 5-5M5 19.5h14"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  chevrons: '<path d="M9.5 7l-5 5 5 5M14.5 7l5 5-5 5"/>',
  lock: '<rect x="5.5" y="10.5" width="13" height="9.5" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  forward: '<path d="M9 6l6 6-6 6"/>',
  cursor: '<path d="M5 3.5l13 7.2-5.6 1.4-2.6 5.4z" fill="currentColor"/>',
};
const icon = (name, cls = "") =>
  `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;

const text = (value, fallback = "") => (value === undefined || value === null ? fallback : String(value));
/** Render an escaped element only when the caller passed text for it, so scenes carry no filler copy by default. */
const optional = (tag, value) => (text(value) ? `<${tag}>${escapeHtml(value)}</${tag}>` : "");
const SIZES = { onboarding: [1280, 800], install: [1440, 900], compare: [1280, 800] };
const sized =
  ([width, height]) =>
  (spec) => ({ width: spec.width ?? width, height: spec.height ?? height });

/** Throw unless value is a base64 image data URL, then return it. */
export function assertImageDataUrl(value, label = "image") {
  if (typeof value !== "string" || value.length > MAX_IMAGE_BYTES * 1.4 || !DATA_URL.test(value)) throw new Error(`${label} must be a base64 PNG, JPEG, GIF or WebP data URL`);
  return value;
}

/** Read a local PNG, JPEG, GIF or WebP into a data URL after checking its extension, size and magic bytes. */
export async function readImageDataUrl(file, label = "image") {
  if (typeof file === "string" && file.startsWith("data:")) return assertImageDataUrl(file, label);
  if (typeof file !== "string" || !file) throw new Error(`${label} must be a file path or data URL`);
  const type = own(IMAGE_TYPES, path.extname(file).toLowerCase());
  if (!type) throw new Error(`${label} ${JSON.stringify(file)} must end in ${Object.keys(IMAGE_TYPES).join(", ")}`);
  // A regular file only, so a FIFO, device or folder never reaches readFile.
  const stat = await fs.stat(file);
  if (!stat.isFile()) throw new Error(`${label} ${JSON.stringify(file)} is not a regular file`);
  if (stat.size > MAX_IMAGE_BYTES) throw new Error(`${label} is ${stat.size} bytes, over the ${MAX_IMAGE_BYTES} byte limit`);
  const buf = await fs.readFile(file);
  if (!hasMagic(buf, type)) throw new Error(`${label} ${JSON.stringify(file)} is not a ${type} file`);
  return `data:${type};base64,${buf.toString("base64")}`;
}

/** Grab one video frame, at most 1920 wide, through ffmpeg as a PNG data URL. ffmpeg may only open local files. */
async function videoFrameDataUrl({ video, atMs = 0 }, ffmpegPath = "ffmpeg") {
  if (!(Number.isFinite(atMs) && atMs >= 0)) throw new Error("media.atMs must be a finite, non-negative number of milliseconds");
  if (typeof video !== "string" || !video || video.startsWith("-")) throw new Error("media.video must be a local file path that does not start with -");
  const args = [
    "-loglevel",
    "error",
    "-ss",
    String(atMs / 1000),
    ...fileInput(await inputFile(video, "media.video")),
    "-frames:v",
    "1",
    "-vf",
    "scale='min(1920,iw)':-2",
    "-f",
    "image2pipe",
    "-vcodec",
    "png",
    "-",
  ];
  const { stdout } = await run(ffmpegPath, args, { encoding: "buffer", maxBuffer: MAX_IMAGE_BYTES });
  if (!hasMagic(stdout, "image/png")) throw new Error(`ffmpeg returned no PNG frame for media.video at ${atMs} ms`);
  return `data:image/png;base64,${stdout.toString("base64")}`;
}

const DECODE = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" };
const SNIPPET_TAGS = new Set(["b", "strong", "i", "em", "u", "s", "code", "pre", "br", "p", "ul", "ol", "li", "h1", "h2", "h3", "span", "small", "mark", "blockquote"]);
/** Keep a short allowlist of formatting tags without attributes, drop script and style bodies, escape the rest. */
export function sanitizeSnippet(html) {
  const source = String(html ?? "")
    // An unclosed comment runs to the end, as in a browser, which also keeps this replace linear.
    .replace(/<!--[\s\S]*?(?:-->|$)/g, "")
    .replace(/<(script|style|iframe|object|template|svg|math|textarea|noscript|title|xmp|noembed|noframes|plaintext)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, "");
  return source
    .split(/(<\/?[a-z][a-z0-9]*\b[^>]*>)/gi)
    .map((part, i) => {
      if (i % 2 === 0) return escapeHtml(part.replace(/&(amp|lt|gt|quot|#39);/g, (_, e) => DECODE[e]));
      const [, close, tag] = part.match(/^<(\/?)([a-z0-9]+)/i);
      const name = tag.toLowerCase();
      return SNIPPET_TAGS.has(name) ? `<${close}${name}>` : "";
    })
    .join("");
}

/** Validate the shared scene options and return the theme variables every template starts from. */
function sceneBase(spec, [defaultWidth, defaultHeight]) {
  const { theme = "light", accent = DEFAULT_ACCENT, width = defaultWidth, height = defaultHeight } = spec;
  const p = own(PALETTES, theme);
  if (!p) throw new Error(`theme must be "light" or "dark", got ${JSON.stringify(theme)}`);
  assertHexColor(accent);
  assertDimensions(width, height);
  const full = expandHex(accent);
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(full.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const onAccent = 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.42 ? "#1c1917" : "#ffffff";
  const vars = {
    "--s": Math.min(width / 1280, height / 800).toFixed(4),
    "--u": (Math.min(width, height) / 1000).toFixed(4),
    "--accent": accent,
    "--on-accent": onAccent,
    "--stage": p.stage,
    "--floor": p.floor,
    "--glow": p.glow,
    "--surface": p.surface,
    "--surface-2": p.surface2,
    "--ink": p.ink,
    "--ink-2": p.ink2,
    "--ink-3": p.ink3,
    "--hairline": p.hairline,
    "--ok": p.ok,
    "--shadow-a": p.shadowA,
    "--shadow-b": p.shadowB,
  };
  return { theme, accent, width, height, vars };
}

const BASE_CSS = `* { box-sizing: border-box; }
html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; }
body { font-family: ${SANS_STACK}; color: var(--ink); background: radial-gradient(110% 70% at 50% -12%, var(--glow), transparent 62%), radial-gradient(90% 55% at 50% 112%, var(--floor), transparent 72%), var(--stage); -webkit-font-smoothing: antialiased; font-feature-settings: "ss01", "cv11"; }
button { font: inherit; color: inherit; border: 0; background: none; padding: 0; cursor: pointer; }
h1, h2, h3, p { margin: 0; }
.ic { width: 1em; height: 1em; flex: none; }
.frame { background: var(--surface); box-shadow: 0 0 0 1px var(--hairline), 0 1px 2px rgba(0, 0, 0, 0.05), 0 calc(14px * var(--s)) calc(34px * var(--s)) calc(-8px * var(--s)) rgba(0, 0, 0, var(--shadow-a)), 0 calc(50px * var(--s)) calc(100px * var(--s)) calc(-28px * var(--s)) rgba(0, 0, 0, var(--shadow-b)); }
.mark { display: inline-grid; place-items: center; flex: none; width: 1em; height: 1em; border-radius: 22.5%; object-fit: cover; font-weight: 650; color: var(--on-accent); background: linear-gradient(160deg, color-mix(in oklab, var(--accent) 78%, white), color-mix(in oklab, var(--accent) 86%, black)); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.3), 0 1px 2px rgba(0, 0, 0, 0.12); }
.mark.mono { line-height: 1; }
.mark.mono span { font-size: 0.5em; letter-spacing: -0.02em; }
.lights { display: flex; gap: calc(7px * var(--s)); }
.lights i { width: calc(11px * var(--s)); height: calc(11px * var(--s)); border-radius: 50%; box-shadow: inset 0 0 0 0.5px rgba(0, 0, 0, 0.25); }
.lights i:nth-child(1) { background: #ec6a5e; } .lights i:nth-child(2) { background: #f4bf4f; } .lights i:nth-child(3) { background: #61c554; }
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 0.45em; height: calc(38px * var(--s)); padding: 0 calc(16px * var(--s)); border-radius: calc(10px * var(--s)); font-size: calc(14px * var(--s)); font-weight: 560; letter-spacing: -0.005em; transition: transform 0.14s ease, background-color 0.25s ease, color 0.25s ease, box-shadow 0.25s ease, opacity 0.25s ease; }
.btn:active, .btn.pressed { transform: scale(0.965); }
.btn.solid { background: var(--ink); color: var(--surface); box-shadow: 0 1px 2px rgba(0, 0, 0, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.12); }
.btn.accent { background: var(--accent); color: var(--on-accent); box-shadow: 0 1px 2px rgba(0, 0, 0, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.22); }
.btn.line { background: var(--surface); box-shadow: inset 0 0 0 1px var(--hairline), 0 1px 1px rgba(0, 0, 0, 0.04); }
.btn.ghost { color: var(--ink-2); }
.btn:disabled { cursor: default; }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }`;

/** Wrap a template body in the shared document shell. runtime is a function serialized into the page. */
function sceneDocument(base, { title, className, css, body, runtime }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=${base.width}, height=${base.height}">
<meta name="color-scheme" content="${base.theme}">
<title>${escapeHtml(title)}</title>
<style>
:root { ${Object.entries(base.vars)
    .map(([key, value]) => `${key}: ${value};`)
    .join(" ")} color-scheme: ${base.theme}; }
${BASE_CSS}
${css}
</style>
</head>
<body class="${className}">
${body}
<script>
(() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const later = (ms, fn) => setTimeout(fn, reduce ? 0 : ms);
  for (const el of document.querySelectorAll(".btn")) {
    el.addEventListener("pointerdown", () => el.classList.add("pressed"));
    el.addEventListener("pointerup", () => setTimeout(() => el.classList.remove("pressed"), 120));
  }
  (${runtime})({ reduce, later });
})();
</script>
</body>
</html>
`;
}

/** Render an app mark from a validated icon data URL, or a monogram on the accent squircle. */
function appMark({ appName, iconDataUrl, monogram }, cls = "") {
  if (iconDataUrl) return `<img class="mark ${cls}" src="${escapeHtml(assertImageDataUrl(iconDataUrl, "iconDataUrl"))}" alt="">`;
  const letters = Array.from(text(monogram, Array.from(text(appName, "A").trim())[0] ?? "A"))
    .slice(0, 2)
    .join("");
  return `<span class="mark mono ${cls}" aria-hidden="true"><span>${escapeHtml(letters)}</span></span>`;
}

// Template 1: permission onboarding.

export const PERMISSION_PRESETS = Object.freeze({
  microphone: { title: "Microphone", subtitle: "Hear calls and voice notes", icon: "mic", preview: "waveform" },
  accessibility: { title: "Accessibility", subtitle: "Follow the active window", icon: "accessibility", preview: "cursor" },
  notifications: { title: "Notifications", subtitle: "Heads-up before meetings", icon: "bell", preview: "banner" },
  "browser-extension": { title: "Browser extension", subtitle: "Capture tab audio", icon: "puzzle", preview: "toolbar", actionLabel: "Add", grantedLabel: "Added" },
  calendar: { title: "Calendar", subtitle: "See upcoming meetings", icon: "calendar", preview: "agenda" },
});
const PREVIEWS = new Set(["waveform", "cursor", "banner", "toolbar", "agenda", "badge"]);

/** Merge each step with its preset and defaults, and validate it. The page renders from this list once. */
function normalizePermissionSteps(steps = ["microphone", "notifications", "calendar"]) {
  if (!Array.isArray(steps) || !steps.length || steps.length > 8) throw new Error("steps must list 1 to 8 permissions");
  return steps.map((step, i) => {
    const preset = own(PERMISSION_PRESETS, typeof step === "string" ? step : step?.type);
    if (typeof step === "string" && !preset) throw new Error(`steps[${i}] ${JSON.stringify(step)} is not one of ${Object.keys(PERMISSION_PRESETS).join(", ")}`);
    const merged = { icon: "shield", preview: "badge", actionLabel: "Allow", grantedLabel: "Allowed", pendingLabel: "Not allowed", ...preset, ...(typeof step === "string" ? {} : step) };
    if (!merged.title) throw new Error(`steps[${i}] needs a title or a preset type`);
    if (!PREVIEWS.has(merged.preview)) throw new Error(`steps[${i}].preview must be one of ${[...PREVIEWS].join(", ")}`);
    if (!Object.hasOwn(ICONS, merged.icon)) assertImageDataUrl(merged.icon, `steps[${i}].icon`);
    return merged;
  });
}

function permissionPreview(step, app) {
  const bars = Array.from({ length: 34 }, (_, i) => `<i style="--i:${i};--a:${(0.35 + 0.65 * Math.abs(Math.sin(i * 0.55) * Math.cos(i * 0.21))).toFixed(3)}"></i>`).join("");
  const name = escapeHtml(app.appName);
  const previews = {
    waveform: `<div class="pv pv-wave"><div class="bars">${bars}</div><span class="pv-tag">${icon("mic")}<span class="live">Listening</span></span></div>`,
    cursor: `<div class="pv pv-cursor"><div class="mini frame"><div class="mini-bar">${LIGHTS}</div><div class="mini-body"><i class="sk w60"></i><i class="sk w40"></i><span class="target">Share</span></div></div>${icon("cursor", "pointer")}</div>`,
    banner: `<div class="pv pv-banner"><div class="note frame">${appMark(app, "note-mark")}<div><b>${name}</b><span>Design review starts in 5 min</span></div><span class="note-cta">Join</span></div><i class="sk w50 ghost-note"></i></div>`,
    toolbar: `<div class="pv pv-toolbar"><div class="chrome frame">${LIGHTS}<div class="omni">${icon("lock")}<i class="sk w50"></i></div><span class="tool">${icon("puzzle")}</span><span class="pin">${appMark(app, "pin-mark")}</span></div><span class="pin-tip">${name} is pinned</span></div>`,
    agenda: `<div class="pv pv-agenda">${[
      ["9:30", "Design review", "35"],
      ["11:00", "Weekly sync", "200"],
      ["14:15", "Customer call", "140"],
    ]
      .map(([time, label, hue], i) => `<div class="ev" style="--d:${i};--hue:${hue}"><span class="t">${time}</span><span class="bar"></span><span class="l">${label}</span><i class="sk"></i></div>`)
      .join("")}</div>`,
    badge: `<div class="pv pv-badge"><span class="ring"></span><span class="ring r2"></span><span class="core">${stepIcon(step)}</span></div>`,
  };
  return previews[step.preview];
}

const stepIcon = (step) => (Object.hasOwn(ICONS, step.icon) ? icon(step.icon) : `<img class="ic" src="${escapeHtml(step.icon)}" alt="">`);

function onboardingRuntime({ reduce, later }) {
  const card = document.querySelector(".card");
  const steps = [...document.querySelectorAll(".step")];
  const track = document.querySelector(".track");
  const back = document.querySelector('[data-action="back"]');
  const next = document.querySelector('[data-action="continue"]');
  const dots = [...document.querySelectorAll(".dots i")];
  const count = document.querySelector(".count b");
  let index = 0;
  const render = () => {
    track.style.transform = `translateX(calc(${-index} * (100% + 52px * var(--s))))`;
    steps.forEach((step, i) => {
      step.classList.toggle("active", i === index);
      step.inert = i !== index;
    });
    dots.forEach((dot, i) => dot.classList.toggle("on", i === index));
    dots.forEach((dot, i) => dot.classList.toggle("done", steps[i].classList.contains("granted")));
    count.textContent = String(index + 1);
    back.disabled = index === 0;
    next.disabled = !steps[index].classList.contains("granted");
    next.querySelector("span").textContent = index === steps.length - 1 ? next.dataset.finish : next.dataset.next;
  };
  const grant = (step) => {
    const button = step.querySelector('[data-action="grant"]');
    step.classList.add("granted");
    button.disabled = true;
    button.querySelector("span").textContent = button.dataset.grantedLabel;
    step.querySelector(".status-text").textContent = button.dataset.grantedLabel;
    render();
  };
  for (const step of steps) step.querySelector('[data-action="grant"]').addEventListener("click", () => grant(step));
  back.addEventListener("click", () => {
    index = Math.max(0, index - 1);
    render();
  });
  next.addEventListener("click", () => {
    if (index < steps.length - 1) {
      index++;
      render();
    } else later(120, () => card.classList.add("done"));
  });
  if (reduce) {
    steps.forEach(grant);
    card.classList.add("done");
  }
  render();
}

const ONBOARDING_CSS = `body { display: grid; place-items: center; }
.card { position: relative; width: calc(520px * var(--s)); border-radius: calc(20px * var(--s)); padding: calc(22px * var(--s)); overflow: hidden; }
.head { display: flex; align-items: center; justify-content: space-between; font-size: calc(13px * var(--s)); color: var(--ink-2); }
.brand { display: inline-flex; align-items: center; gap: calc(9px * var(--s)); color: var(--ink); font-weight: 600; }
.brand .mark { font-size: calc(26px * var(--s)); }
.count { font-variant-numeric: tabular-nums; } .count b { color: var(--ink); font-weight: 600; }
.intro { margin: calc(18px * var(--s)) 0 calc(14px * var(--s)); }
.intro h1 { font-size: calc(24px * var(--s)); font-weight: 640; letter-spacing: -0.02em; line-height: 1.2; }
.intro p { margin-top: calc(6px * var(--s)); font-size: calc(14.5px * var(--s)); color: var(--ink-2); line-height: 1.5; }
.viewport { overflow: hidden; margin: 0 calc(-22px * var(--s)); padding: 0 calc(22px * var(--s)); }
.track { display: flex; gap: calc(52px * var(--s)); transition: transform 0.62s cubic-bezier(0.22, 0.8, 0.2, 1); }
.step { flex: 0 0 100%; opacity: 0.35; transition: opacity 0.5s ease; }
.step.active { opacity: 1; }
.pv { position: relative; height: calc(176px * var(--s)); border-radius: calc(16px * var(--s)); background: radial-gradient(90% 120% at 50% 0%, color-mix(in oklab, var(--accent) 7%, var(--surface-2)), var(--surface-2)); box-shadow: inset 0 0 0 1px var(--hairline); overflow: hidden; display: grid; place-items: center; }
.pv::after { content: ""; position: absolute; inset: 0; background-image: radial-gradient(var(--hairline) 1px, transparent 1px); background-size: calc(14px * var(--s)) calc(14px * var(--s)); mask-image: radial-gradient(70% 70% at 50% 50%, black, transparent); opacity: 0.55; pointer-events: none; }
.sk { display: block; height: calc(8px * var(--s)); border-radius: 99px; background: var(--hairline); }
.w40 { width: 40%; } .w50 { width: 50%; } .w60 { width: 60%; }
.row { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: calc(14px * var(--s)); margin-top: calc(16px * var(--s)); }
.tile { display: grid; place-items: center; width: calc(44px * var(--s)); height: calc(44px * var(--s)); border-radius: calc(12px * var(--s)); background: var(--surface-2); box-shadow: inset 0 0 0 1px var(--hairline); font-size: calc(21px * var(--s)); color: var(--ink); transition: color 0.4s ease, background-color 0.4s ease; }
.granted .tile { color: var(--accent); background: color-mix(in oklab, var(--accent) 10%, var(--surface)); }
.copy h2 { display: flex; align-items: center; gap: calc(9px * var(--s)); font-size: calc(16px * var(--s)); font-weight: 620; letter-spacing: -0.01em; }
.copy p { margin-top: calc(3px * var(--s)); font-size: calc(13.5px * var(--s)); color: var(--ink-2); line-height: 1.45; }
.status { display: inline-flex; align-items: center; gap: calc(5px * var(--s)); height: calc(22px * var(--s)); padding: 0 calc(8px * var(--s)) 0 calc(7px * var(--s)); border-radius: 99px; font-size: calc(11.5px * var(--s)); font-weight: 560; color: var(--ink-2); background: var(--surface-2); box-shadow: inset 0 0 0 1px var(--hairline); transition: color 0.35s ease, background-color 0.35s ease, box-shadow 0.35s ease; }
.status .dot { width: calc(6px * var(--s)); height: calc(6px * var(--s)); border-radius: 50%; background: var(--ink-3); }
.status .ic { display: none; font-size: calc(12px * var(--s)); stroke-width: 2.4; }
.granted .status { color: var(--ok); background: color-mix(in oklab, var(--ok) 11%, var(--surface)); box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--ok) 26%, transparent); animation: flip 0.5s cubic-bezier(0.2, 0.9, 0.3, 1.3); }
.granted .status .dot { display: none; } .granted .status .ic { display: block; }
.grant .ic { display: none; stroke-width: 2.2; }
.granted .grant { color: var(--ink-2); box-shadow: inset 0 0 0 1px var(--hairline); background: var(--surface-2); }
.granted .grant .ic { display: block; color: var(--ok); }
.foot { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; margin-top: calc(20px * var(--s)); padding-top: calc(16px * var(--s)); border-top: 1px solid var(--hairline); }
.foot [data-action="continue"] { justify-self: end; }
.foot [data-action="back"] { justify-self: start; } .foot [data-action="back"]:disabled { opacity: 0; }
.btn.solid:disabled { opacity: 0.28; box-shadow: none; }
.dots { display: flex; gap: calc(6px * var(--s)); }
.dots i { width: calc(6px * var(--s)); height: calc(6px * var(--s)); border-radius: 99px; background: var(--hairline); transition: width 0.4s cubic-bezier(0.2, 0.8, 0.2, 1), background-color 0.3s ease; }
.dots i.done { background: color-mix(in oklab, var(--ok) 55%, var(--hairline)); }
.dots i.on { width: calc(20px * var(--s)); background: var(--ink); }
.summary { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: calc(12px * var(--s)); padding: calc(32px * var(--s)); background: var(--surface); text-align: center; opacity: 0; pointer-events: none; transform: scale(1.02); transition: opacity 0.45s ease, transform 0.6s cubic-bezier(0.2, 0.8, 0.2, 1); }
.done .summary { opacity: 1; transform: none; pointer-events: auto; }
.seal { display: grid; place-items: center; width: calc(56px * var(--s)); height: calc(56px * var(--s)); border-radius: 50%; color: var(--ok); font-size: calc(26px * var(--s)); background: color-mix(in oklab, var(--ok) 12%, var(--surface)); box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--ok) 28%, transparent); }
.seal .ic { stroke-width: 2.2; }
.done .seal { animation: flip 0.7s 0.1s cubic-bezier(0.2, 0.9, 0.3, 1.3) both; }
.summary h2 { font-size: calc(22px * var(--s)); font-weight: 640; letter-spacing: -0.02em; }
.summary ul { list-style: none; margin: calc(6px * var(--s)) 0 0; padding: 0; display: grid; grid-template-columns: repeat(var(--cols), minmax(calc(200px * var(--s)), auto)); gap: calc(8px * var(--s)); }
.summary li { display: flex; align-items: center; gap: calc(10px * var(--s)); padding: calc(9px * var(--s)) calc(12px * var(--s)); border-radius: calc(10px * var(--s)); background: var(--surface-2); box-shadow: inset 0 0 0 1px var(--hairline); font-size: calc(13.5px * var(--s)); font-weight: 540; text-align: left; }
.summary li > .ic { color: var(--ok); stroke-width: 2.2; margin-left: auto; }
.summary li .tile-sm { font-size: calc(15px * var(--s)); color: var(--ink-2); display: inline-flex; }
.done .summary li { animation: rise 0.5s calc(0.25s + var(--d) * 0.08s) cubic-bezier(0.2, 0.8, 0.2, 1) both; }
@keyframes flip { 0% { transform: scale(0.86); } 60% { transform: scale(1.05); } 100% { transform: none; } }
@keyframes rise { from { opacity: 0; transform: translateY(calc(6px * var(--s))); } }
.pv-wave .bars { display: flex; align-items: center; gap: calc(4px * var(--s)); height: calc(84px * var(--s)); }
.pv-wave .bars i { width: calc(4px * var(--s)); height: 100%; border-radius: 99px; background: var(--ink-3); opacity: 0.45; transform: scaleY(0.08); transition: background-color 0.4s ease, opacity 0.4s ease, transform 0.5s ease; }
.granted .pv-wave .bars i { background: var(--accent); opacity: 1; animation: wave 1.15s calc(var(--i) * -71ms) ease-in-out infinite; }
@keyframes wave { 0%, 100% { transform: scaleY(calc(var(--a) * 0.35)); } 50% { transform: scaleY(var(--a)); } }
.done .pv-wave .bars i, .step:not(.active) .pv-wave .bars i, .done .ring, .step:not(.active) .ring { animation-play-state: paused; }
.pv-tag { position: absolute; left: calc(14px * var(--s)); bottom: calc(12px * var(--s)); display: inline-flex; align-items: center; gap: calc(6px * var(--s)); font-size: calc(12px * var(--s)); color: var(--ink-3); z-index: 1; }
.pv-tag .live { opacity: 0; transition: opacity 0.4s ease; }
.granted .pv-tag { color: var(--accent); } .granted .pv-tag .live { opacity: 1; }
.pv-cursor .mini { width: 62%; border-radius: calc(10px * var(--s)); overflow: hidden; z-index: 1; }
.mini-bar { height: calc(24px * var(--s)); display: flex; align-items: center; padding: 0 calc(10px * var(--s)); border-bottom: 1px solid var(--hairline); }
.mini-bar .lights i { width: calc(7px * var(--s)); height: calc(7px * var(--s)); }
.mini-body { display: grid; gap: calc(9px * var(--s)); padding: calc(14px * var(--s)); }
.target { justify-self: end; padding: calc(5px * var(--s)) calc(12px * var(--s)); border-radius: calc(7px * var(--s)); font-size: calc(12px * var(--s)); font-weight: 560; background: var(--surface-2); box-shadow: inset 0 0 0 1px var(--hairline); transition: box-shadow 0.3s ease, color 0.3s ease; }
.granted .target { color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent), 0 0 0 calc(4px * var(--s)) color-mix(in oklab, var(--accent) 16%, transparent); transition-delay: 0.9s; }
.pointer { position: absolute; left: 30%; top: 62%; font-size: calc(22px * var(--s)); color: var(--ink); opacity: 0.25; z-index: 2; filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.25)); stroke: var(--surface); stroke-width: 1.2; }
.granted .pointer { opacity: 1; animation: roam 1.2s cubic-bezier(0.3, 0.7, 0.2, 1) forwards; }
@keyframes roam { to { left: 72%; top: 56%; } }
.pv-banner .note { position: absolute; top: calc(18px * var(--s)); right: calc(18px * var(--s)); display: flex; align-items: center; gap: calc(10px * var(--s)); width: 64%; padding: calc(11px * var(--s)) calc(12px * var(--s)); border-radius: calc(14px * var(--s)); z-index: 1; transform: translateX(calc(120% + 20px)); transition: transform 0.7s cubic-bezier(0.2, 0.9, 0.25, 1.05); }
.granted .pv-banner .note { transform: none; transition-delay: 0.15s; }
.note .note-mark { font-size: calc(30px * var(--s)); }
.note div { display: grid; gap: calc(1px * var(--s)); font-size: calc(12.5px * var(--s)); min-width: 0; }
.note div span { color: var(--ink-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.note-cta { margin-left: auto; padding: calc(4px * var(--s)) calc(10px * var(--s)); border-radius: 99px; font-size: calc(11.5px * var(--s)); font-weight: 600; background: var(--surface-2); box-shadow: inset 0 0 0 1px var(--hairline); }
.ghost-note { position: absolute; left: 12%; bottom: 22%; }
.pv-toolbar .chrome { display: flex; align-items: center; gap: calc(12px * var(--s)); width: 78%; height: calc(46px * var(--s)); padding: 0 calc(14px * var(--s)); border-radius: calc(12px * var(--s)); z-index: 1; }
.omni { flex: 1; display: flex; align-items: center; gap: calc(8px * var(--s)); height: calc(26px * var(--s)); padding: 0 calc(10px * var(--s)); border-radius: 99px; background: var(--surface-2); color: var(--ink-3); font-size: calc(12px * var(--s)); }
.tool { font-size: calc(17px * var(--s)); color: var(--ink-2); display: inline-flex; }
.pin { display: inline-flex; font-size: calc(20px * var(--s)); width: 0; opacity: 0; transform: scale(0.4); transition: width 0.4s ease, opacity 0.3s ease, transform 0.5s cubic-bezier(0.2, 0.9, 0.3, 1.4); }
.granted .pin { width: calc(20px * var(--s)); opacity: 1; transform: none; transition-delay: 0.2s; }
.pin-tip { position: absolute; top: calc(124px * var(--s)); right: 15%; padding: calc(5px * var(--s)) calc(10px * var(--s)); border-radius: calc(8px * var(--s)); font-size: calc(12px * var(--s)); color: var(--surface); background: var(--ink); opacity: 0; transform: translateY(-4px); transition: opacity 0.35s ease, transform 0.35s ease; z-index: 1; }
.granted .pin-tip { opacity: 1; transform: none; transition-delay: 0.6s; }
.pv-agenda { display: grid; align-content: center; gap: calc(10px * var(--s)); padding: 0 12%; place-items: stretch; }
.ev { position: relative; display: grid; grid-template-columns: calc(44px * var(--s)) calc(3px * var(--s)) 1fr; align-items: center; gap: calc(10px * var(--s)); height: calc(36px * var(--s)); padding: 0 calc(12px * var(--s)); border-radius: calc(10px * var(--s)); background: var(--surface); box-shadow: 0 0 0 1px var(--hairline); z-index: 1; font-size: calc(12.5px * var(--s)); }
.ev .t { color: var(--ink-3); font-variant-numeric: tabular-nums; } .ev .bar { height: 60%; border-radius: 9px; background: oklch(0.7 0.14 var(--hue)); } .ev .l { font-weight: 560; }
.ev .t, .ev .bar, .ev .l { opacity: 0; transition: opacity 0.4s calc(0.2s + var(--d) * 0.14s) ease; }
.ev .sk { position: absolute; left: calc(12px * var(--s)); right: 40%; transition: opacity 0.3s calc(var(--d) * 0.14s) ease; }
.granted .ev .t, .granted .ev .bar, .granted .ev .l { opacity: 1; } .granted .ev .sk { opacity: 0; }
.pv-badge .core { display: grid; place-items: center; width: calc(64px * var(--s)); height: calc(64px * var(--s)); border-radius: 50%; font-size: calc(28px * var(--s)); background: var(--surface); box-shadow: 0 0 0 1px var(--hairline), 0 8px 20px -8px rgba(0, 0, 0, 0.2); z-index: 1; transition: color 0.4s ease; }
.ring { position: absolute; width: calc(64px * var(--s)); height: calc(64px * var(--s)); border-radius: 50%; box-shadow: 0 0 0 1px var(--hairline); }
.granted .core { color: var(--accent); }
.granted .ring { animation: halo 2s ease-out infinite; box-shadow: 0 0 0 1.5px var(--accent); } .granted .ring.r2 { animation-delay: 1s; }
@keyframes halo { from { transform: scale(1); opacity: 0.7; } to { transform: scale(2.4); opacity: 0; } }`;

/** Render permission onboarding cards whose grant and continue buttons respond to real clicks. */
export function renderOnboardingPermissionHtml(spec = {}) {
  const base = sceneBase(spec, SIZES.onboarding);
  const app = { appName: text(spec.appName, "Your app"), iconDataUrl: spec.iconDataUrl, monogram: spec.monogram };
  const steps = normalizePermissionSteps(spec.steps);
  const panels = steps
    .map(
      (step, i) => `<section class="step${i ? "" : " active"}" data-step="${i}" aria-label="${escapeHtml(step.title)}">
${permissionPreview(step, app)}
<div class="row"><span class="tile">${stepIcon(step)}</span><div class="copy"><h2>${escapeHtml(step.title)} <span class="status"><i class="dot"></i>${icon("check")}<span class="status-text">${escapeHtml(step.pendingLabel)}</span></span></h2>${optional("p", step.subtitle)}</div>
<button class="btn line grant" data-action="grant" data-granted-label="${escapeHtml(step.grantedLabel)}">${icon("check")}<span>${escapeHtml(step.actionLabel)}</span></button></div>
</section>`,
    )
    .join("\n");
  const body = `<main class="card frame" aria-label="${escapeHtml(app.appName)} setup">
<header class="head"><span class="brand">${appMark(app)}${escapeHtml(app.appName)}</span><span class="count">Step <b>1</b> of ${steps.length}</span></header>
<div class="intro"><h1>${escapeHtml(text(spec.heading, `Set up ${app.appName}`))}</h1>${optional("p", spec.subheading)}</div>
<div class="viewport"><div class="track">
${panels}
</div></div>
<footer class="foot"><button class="btn ghost" data-action="back" disabled><span>Back</span></button><div class="dots" aria-hidden="true">${steps.map(() => "<i></i>").join("")}</div><button class="btn solid" data-action="continue" data-next="${escapeHtml(text(spec.continueLabel, "Continue"))}" data-finish="${escapeHtml(text(spec.finishLabel, "Finish"))}" disabled><span>${escapeHtml(text(spec.continueLabel, "Continue"))}</span></button></footer>
<section class="summary" aria-live="polite"><span class="seal">${icon("check")}</span><h2>${escapeHtml(text(spec.doneTitle, "You are all set"))}</h2><ul style="--cols:${steps.length > 4 ? 2 : 1}">${steps.map((step, i) => `<li style="--d:${i}"><span class="tile-sm">${stepIcon(step)}</span>${escapeHtml(step.title)}${icon("check")}</li>`).join("")}</ul></section>
</main>`;
  return sceneDocument(base, { title: `${app.appName} onboarding`, className: "scene-onboarding", css: ONBOARDING_CSS, body, runtime: onboardingRuntime });
}

// Each beat focuses the whole card, so the auto camera keeps the animated preview in frame instead of punching into a button.
async function choreographOnboarding(session, spec) {
  const { page } = session;
  const total = await page.locator(".step").count();
  await session.hold(spec.introMs ?? 900);
  for (let i = 0; i < total; i++) {
    await session.moveAndClick(page.locator(`.step[data-step="${i}"] [data-action="grant"]`), { dwellMs: spec.steps?.[i]?.dwellMs ?? 1500, focus: ".card" });
    await session.moveAndClick(page.locator('[data-action="continue"]'), { dwellMs: i === total - 1 ? 600 : 900, focus: ".card" });
  }
  await session.hold(spec.outroMs ?? 2200);
}

// Template 2: macOS install walkthrough.

function installRuntime({ reduce, later }) {
  const body = document.body;
  const $ = (selector) => document.querySelector(selector);
  const rail = [...document.querySelectorAll(".rail .r")];
  const stage = (n) => rail.forEach((el, i) => el.classList.toggle("on", i <= n));
  const install = () => {
    body.classList.add("copying");
    later(1500, () => {
      body.classList.add("welcome-open");
      stage(2);
    });
  };
  $(".cta").addEventListener("click", () => {
    body.classList.add("downloading");
    later(1600, () => body.classList.add("downloaded"));
  });
  $(".dl").addEventListener("click", () => body.classList.toggle("pop-open"));
  $(".dl-row").addEventListener("click", () => {
    body.classList.remove("pop-open");
    body.classList.add("dmg-open");
    stage(1);
  });
  $(".installer")?.addEventListener("dblclick", install);
  $(".start").addEventListener("click", () => body.classList.add("started"));
  const app = $(".app-drag");
  const target = $(".apps-target");
  if (app) {
    // The drop target does not move during a drag, so its rect is read once per press instead of on every move.
    let origin = null;
    let rect = null;
    const over = (e) => e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
    app.addEventListener("pointerdown", (e) => {
      origin = { x: e.clientX, y: e.clientY };
      rect = target.getBoundingClientRect();
      app.classList.add("lifting");
      e.preventDefault();
    });
    addEventListener("pointermove", (e) => {
      if (!origin) return;
      app.style.transform = `translate(${e.clientX - origin.x}px, ${e.clientY - origin.y}px) scale(1.04)`;
      target.classList.toggle("hot", over(e));
    });
    addEventListener("pointerup", (e) => {
      if (!origin) return;
      origin = null;
      app.classList.remove("lifting");
      target.classList.remove("hot");
      if (!over(e)) app.style.transform = "";
      else {
        app.classList.add("dropped");
        install();
      }
    });
  }
  if (reduce) {
    body.classList.add("downloading", "downloaded", "dmg-open", "copying", "welcome-open");
    stage(2);
  } else stage(0);
}

const INSTALL_CSS = `.desk { position: relative; width: 100%; height: 100%; }
.rail { position: absolute; top: calc(26px * var(--s)); left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: calc(10px * var(--s)); padding: calc(6px * var(--s)) calc(8px * var(--s)); border-radius: 99px; background: color-mix(in oklab, var(--surface) 94%, transparent); box-shadow: 0 0 0 1px var(--hairline), 0 6px 20px -10px rgba(0, 0, 0, 0.25); font-size: calc(13px * var(--s)); color: var(--ink-3); z-index: 9; }
.r { display: inline-flex; align-items: center; gap: calc(7px * var(--s)); padding: calc(3px * var(--s)) calc(10px * var(--s)) calc(3px * var(--s)) calc(4px * var(--s)); border-radius: 99px; transition: color 0.35s ease, background-color 0.35s ease; }
.r b { display: grid; place-items: center; width: calc(20px * var(--s)); height: calc(20px * var(--s)); border-radius: 50%; font-size: calc(11px * var(--s)); background: var(--surface-2); box-shadow: inset 0 0 0 1px var(--hairline); transition: inherit; }
.r.on { color: var(--ink); } .r.on b { background: var(--ink); color: var(--surface); box-shadow: none; }
.sep { width: calc(18px * var(--s)); height: 1px; background: var(--hairline); }
.browser { position: absolute; left: 18%; top: 15%; width: 64%; height: 70%; border-radius: calc(14px * var(--s)); overflow: visible; transition: left 0.7s cubic-bezier(0.2, 0.8, 0.2, 1), transform 0.6s cubic-bezier(0.2, 0.8, 0.2, 1), filter 0.6s ease, opacity 0.6s ease; }
.dmg-open .browser { left: 8%; transform: scale(0.97); filter: saturate(0.85); }
.welcome-open .browser { opacity: 0.55; }
.tb { display: flex; align-items: center; gap: calc(14px * var(--s)); height: calc(46px * var(--s)); padding: 0 calc(14px * var(--s)); border-bottom: 1px solid var(--hairline); background: var(--surface-2); border-radius: calc(14px * var(--s)) calc(14px * var(--s)) 0 0; }
.nav { display: flex; gap: calc(4px * var(--s)); color: var(--ink-3); font-size: calc(17px * var(--s)); }
.url { flex: 1; display: flex; align-items: center; justify-content: center; gap: calc(6px * var(--s)); height: calc(28px * var(--s)); border-radius: calc(8px * var(--s)); background: var(--surface); box-shadow: inset 0 0 0 1px var(--hairline); font-size: calc(12.5px * var(--s)); color: var(--ink-2); }
.url .ic { color: var(--ink-3); font-size: calc(12px * var(--s)); }
.dl { position: relative; display: grid; place-items: center; width: calc(30px * var(--s)); height: calc(30px * var(--s)); border-radius: calc(8px * var(--s)); color: var(--ink-2); font-size: calc(15px * var(--s)); opacity: 0; transform: scale(0.5); transition: opacity 0.3s ease, transform 0.45s cubic-bezier(0.2, 0.9, 0.3, 1.4), background-color 0.2s ease; }
.downloading .dl { opacity: 1; transform: none; }
.downloaded .dl { animation: nudge 0.6s ease; color: var(--accent); }
.pop-open .dl { background: color-mix(in oklab, var(--ink) 8%, transparent); }
.dl svg.ring { position: absolute; inset: 0; width: 100%; height: 100%; transform: rotate(-90deg); }
.dl svg.ring circle { fill: none; stroke-width: 2; }
.dl svg.ring .track-c { stroke: var(--hairline); } .dl svg.ring .fill { stroke: var(--accent); stroke-dasharray: 69.1; stroke-dashoffset: 69.1; stroke-linecap: round; transition: stroke-dashoffset 1.5s cubic-bezier(0.4, 0, 0.2, 1); }
.downloading .dl svg.ring .fill { stroke-dashoffset: 0; } .downloaded .dl svg.ring { opacity: 0; transition: opacity 0.4s 0.2s ease; }
@keyframes nudge { 30% { transform: translateY(3px); } 60% { transform: translateY(-2px); } }
.page { display: grid; place-content: center; justify-items: center; gap: calc(12px * var(--s)); height: calc(100% - 46px * var(--s)); text-align: center; }
.page .mark { font-size: calc(76px * var(--s)); margin-bottom: calc(8px * var(--s)); box-shadow: 0 10px 30px -10px color-mix(in oklab, var(--accent) 60%, transparent), inset 0 1px 0 rgba(255, 255, 255, 0.3); }
.page h1 { font-size: calc(30px * var(--s)); font-weight: 660; letter-spacing: -0.025em; }
.page p { font-size: calc(15px * var(--s)); color: var(--ink-2); max-width: calc(420px * var(--s)); line-height: 1.5; }
.page .cta { margin-top: calc(10px * var(--s)); height: calc(42px * var(--s)); padding: 0 calc(20px * var(--s)); }
.page small { font-size: calc(12px * var(--s)); color: var(--ink-3); }
.popover { position: absolute; top: calc(52px * var(--s)); right: calc(8px * var(--s)); width: calc(300px * var(--s)); padding: calc(8px * var(--s)); border-radius: calc(12px * var(--s)); opacity: 0; transform: translateY(-6px) scale(0.98); transform-origin: top right; pointer-events: none; transition: opacity 0.22s ease, transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1); z-index: 3; }
.pop-open .popover { opacity: 1; transform: none; pointer-events: auto; }
.pop-head { padding: calc(4px * var(--s)) calc(8px * var(--s)) calc(8px * var(--s)); font-size: calc(12px * var(--s)); font-weight: 600; color: var(--ink-2); }
.dl-row { display: flex; align-items: center; gap: calc(10px * var(--s)); width: 100%; padding: calc(8px * var(--s)); border-radius: calc(8px * var(--s)); text-align: left; transition: background-color 0.2s ease; }
.dl-row:hover { background: var(--surface-2); }
.disk { display: grid; place-items: center; width: calc(34px * var(--s)); height: calc(34px * var(--s)); border-radius: calc(8px * var(--s)); background: linear-gradient(180deg, #e9e7e3, #cfcbc4); box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.08); }
.disk .mark { font-size: calc(18px * var(--s)); }
.dl-row span { display: grid; gap: calc(2px * var(--s)); font-size: calc(13px * var(--s)); min-width: 0; }
.dl-row small { color: var(--ink-3); font-size: calc(11.5px * var(--s)); }
.dmg { position: absolute; left: 38%; top: 30%; width: 46%; height: 46%; border-radius: calc(14px * var(--s)); overflow: hidden; opacity: 0; transform: scale(0.94) translateY(12px); pointer-events: none; transition: opacity 0.35s ease, transform 0.55s cubic-bezier(0.2, 0.9, 0.25, 1.05); z-index: 4; }
.dmg-open .dmg { opacity: 1; transform: none; pointer-events: auto; }
.welcome-open .dmg { opacity: 0; transform: scale(0.97); }
.dmg-bar { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; height: calc(38px * var(--s)); padding: 0 calc(12px * var(--s)); border-bottom: 1px solid var(--hairline); background: var(--surface-2); font-size: calc(13px * var(--s)); font-weight: 600; }
.dmg-body { position: relative; display: grid; place-items: center; height: calc(100% - 38px * var(--s)); background: radial-gradient(80% 90% at 50% 40%, var(--surface), var(--surface-2)); }
.drag-zone { display: flex; align-items: center; gap: calc(44px * var(--s)); }
.drop-arrow { font-size: calc(30px * var(--s)); color: var(--ink-3); stroke-width: 1.3; }
.app-drag, .apps-target, .installer { display: grid; justify-items: center; gap: calc(8px * var(--s)); font-size: calc(13px * var(--s)); font-weight: 540; touch-action: none; user-select: none; }
.app-drag .mark, .installer .mark { font-size: calc(86px * var(--s)); }
.app-drag { position: relative; z-index: 2; cursor: grab; transition: transform 0.45s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.35s ease; }
.app-drag.lifting { transition: none; filter: drop-shadow(0 14px 18px rgba(0, 0, 0, 0.22)); }
.app-drag.dropped { opacity: 0; }
.folder { position: relative; width: calc(92px * var(--s)); height: calc(74px * var(--s)); margin: calc(6px * var(--s)) 0; border-radius: calc(10px * var(--s)); background: linear-gradient(180deg, #7cc0f7, #3d8fe0); box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.45), 0 6px 14px -6px rgba(30, 90, 170, 0.5); transition: transform 0.3s cubic-bezier(0.2, 0.9, 0.3, 1.4), filter 0.3s ease; }
.folder::before { content: ""; position: absolute; left: 0; top: calc(-8px * var(--s)); width: 42%; height: calc(14px * var(--s)); border-radius: calc(6px * var(--s)) calc(6px * var(--s)) 0 0; background: #66b0ef; }
.folder::after { content: "A"; position: absolute; inset: 0; display: grid; place-items: center; color: rgba(255, 255, 255, 0.85); font-size: calc(30px * var(--s)); font-weight: 700; }
.apps-target.hot .folder { transform: scale(1.1); filter: brightness(1.08); }
.installer { padding: calc(10px * var(--s)); border-radius: calc(14px * var(--s)); transition: background-color 0.2s ease; }
.installer:hover { background: color-mix(in oklab, var(--accent) 8%, transparent); }
.installer .badge { position: relative; }
.installer .badge::after { content: ""; position: absolute; right: calc(-6px * var(--s)); bottom: calc(-4px * var(--s)); width: calc(30px * var(--s)); height: calc(30px * var(--s)); border-radius: 50%; background: var(--surface) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2357534e' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 5v10M7.5 11l4.5 4.5 4.5-4.5'/%3E%3C/svg%3E") center / 60% no-repeat; box-shadow: 0 0 0 1px var(--hairline), 0 2px 6px rgba(0, 0, 0, 0.15); }
.hint { position: absolute; bottom: calc(16px * var(--s)); font-size: calc(12px * var(--s)); color: var(--ink-3); }
.copy { position: absolute; inset: auto calc(24px * var(--s)) calc(18px * var(--s)); display: grid; gap: calc(8px * var(--s)); font-size: calc(12.5px * var(--s)); color: var(--ink-2); opacity: 0; transform: translateY(6px); transition: opacity 0.3s ease, transform 0.3s ease; }
.copying .copy { opacity: 1; transform: none; } .copying .hint { opacity: 0; }
.progress { height: calc(5px * var(--s)); border-radius: 99px; background: var(--hairline); overflow: hidden; }
.progress i { display: block; height: 100%; width: 0; border-radius: inherit; background: var(--accent); transition: width 1.3s cubic-bezier(0.4, 0, 0.2, 1) 0.1s; }
.copying .progress i { width: 100%; }
.welcome { position: absolute; left: 50%; top: 52%; width: calc(420px * var(--s)); padding: calc(34px * var(--s)) calc(32px * var(--s)) calc(28px * var(--s)); border-radius: calc(20px * var(--s)); display: grid; justify-items: center; gap: calc(10px * var(--s)); text-align: center; opacity: 0; transform: translate(-50%, -50%) scale(0.94); pointer-events: none; transition: opacity 0.4s ease, transform 0.65s cubic-bezier(0.2, 0.9, 0.25, 1.05); z-index: 6; }
.welcome-open .welcome { opacity: 1; transform: translate(-50%, -50%); pointer-events: auto; }
.welcome .mark { font-size: calc(72px * var(--s)); margin-bottom: calc(8px * var(--s)); }
.welcome h2 { font-size: calc(24px * var(--s)); font-weight: 660; letter-spacing: -0.02em; }
.welcome p { font-size: calc(14px * var(--s)); color: var(--ink-2); line-height: 1.5; }
.welcome .start { margin-top: calc(14px * var(--s)); width: 100%; height: calc(42px * var(--s)); }
.started .welcome .start { background: var(--ok); color: #fff; }
.welcome .start .ic { display: none; stroke-width: 2.2; } .started .welcome .start .ic { display: block; }`;

/** Render a three step macOS install: browser download, DMG install (drag or installer), then the welcome window. */
export function renderMacInstallHtml(spec = {}) {
  const base = sceneBase(spec, SIZES.install);
  const appName = text(spec.appName).trim();
  if (!appName) throw new Error("macos-install needs an appName");
  if (spec.selfInstalling !== undefined && typeof spec.selfInstalling !== "boolean") throw new Error("selfInstalling must be true or false");
  const app = { appName, iconDataUrl: spec.iconDataUrl, monogram: spec.monogram };
  const fileName = text(spec.fileName, `${appName}.dmg`);
  const name = escapeHtml(appName);
  const installBody = spec.selfInstalling
    ? `<button class="installer" data-action="install" aria-label="Install ${name}"><span class="badge">${appMark(app)}</span>Install ${name}</button><span class="hint">Double-click to install</span>`
    : `<div class="drag-zone"><div class="app-drag" data-action="drag-app">${appMark(app)}${name}</div>${icon("arrow", "drop-arrow")}<div class="apps-target"><span class="folder"></span>Applications</div></div><span class="hint">Drag ${name} to Applications</span>`;
  const body = `<div class="desk">
<nav class="rail" aria-label="Install steps"><span class="r"><b>1</b>Download</span><span class="sep"></span><span class="r"><b>2</b>Install</span><span class="sep"></span><span class="r"><b>3</b>Open</span></nav>
<section class="browser frame">
<div class="tb">${LIGHTS}<div class="nav">${icon("back")}${icon("forward")}</div><div class="url">${icon("lock")}<span>${escapeHtml(text(spec.url, `Download ${appName}`))}</span></div><button class="dl" data-action="downloads" aria-label="Downloads"><svg class="ring" viewBox="0 0 24 24"><circle class="track-c" cx="12" cy="12" r="11"/><circle class="fill" cx="12" cy="12" r="11"/></svg>${icon("download")}</button></div>
<div class="page">${appMark(app)}<h1>${name}</h1>${optional("p", spec.tagline)}<button class="btn solid cta" data-action="download">${icon("download")}<span>${escapeHtml(text(spec.downloadLabel, "Download for Mac"))}</span></button>${optional("small", spec.requirements)}</div>
<div class="popover frame"><div class="pop-head">Downloads</div><button class="dl-row" data-action="open-dmg"><span class="disk">${appMark(app)}</span><span><b>${escapeHtml(fileName)}</b><small>${escapeHtml([spec.fileSize, "Done"].filter(Boolean).join(" · "))}</small></span></button></div>
</section>
<section class="dmg frame"><div class="dmg-bar">${LIGHTS}<span>${name}</span><span></span></div><div class="dmg-body">${installBody}<div class="copy"><span>${spec.selfInstalling ? `Installing ${name}` : `Copying ${name} to Applications`}</span><span class="progress"><i></i></span></div></div></section>
<section class="welcome frame">${appMark(app)}<h2>${escapeHtml(text(spec.welcomeTitle, `Welcome to ${appName}`))}</h2>${optional("p", spec.welcomeText)}<button class="btn accent start" data-action="start">${icon("check")}<span>${escapeHtml(text(spec.startLabel, "Get started"))}</span></button></section>
</div>`;
  return sceneDocument(base, { title: `Install ${appName}`, className: "scene-install", css: INSTALL_CSS, body, runtime: installRuntime });
}

async function choreographInstall(session, spec) {
  const { page } = session;
  await session.hold(spec.introMs ?? 800);
  await session.moveAndClick(page.locator('[data-action="download"]'), { dwellMs: 2000 });
  await session.moveAndClick(page.locator('[data-action="downloads"]'), { dwellMs: 700 });
  await session.moveAndClick(page.locator('[data-action="open-dmg"]'), { dwellMs: 1100 });
  if (spec.selfInstalling) await session.doubleClick(page.locator('[data-action="install"]'), { dwellMs: 2100 });
  else await session.drag(page.locator('[data-action="drag-app"]'), page.locator(".apps-target .folder"), { dwellMs: 2100 });
  await session.moveAndClick(page.locator('[data-action="start"]'), { dwellMs: 600 });
  await session.hold(spec.outroMs ?? 1800);
}

// Template 3: before and after.

function compareRuntime({ reduce }) {
  const compare = document.querySelector(".compare");
  if (!compare) return;
  let dragging = false;
  const set = (pct) => {
    const p = Math.min(100, Math.max(0, pct));
    compare.style.setProperty("--pos", `${p}%`);
    compare.classList.toggle("hide-before", p < 14);
    compare.classList.toggle("hide-after", p > 86);
  };
  const fromEvent = (e) => {
    const r = compare.getBoundingClientRect();
    set(((e.clientX - r.left) / r.width) * 100);
  };
  compare.addEventListener("pointerdown", (e) => {
    dragging = true;
    compare.classList.add("dragging");
    fromEvent(e);
    e.preventDefault();
  });
  addEventListener("pointermove", (e) => dragging && fromEvent(e));
  addEventListener("pointerup", () => {
    dragging = false;
    compare.classList.remove("dragging");
  });
  set(reduce ? 50 : Number(compare.dataset.start));
}

const COMPARE_CSS = `body { display: grid; place-items: center; }
.ba { display: grid; justify-items: center; gap: calc(22px * var(--s)); width: 100%; padding: calc(44px * var(--s)) calc(64px * var(--s)); }
.ba header { text-align: center; display: grid; gap: calc(6px * var(--s)); }
.ba h1 { font-size: calc(28px * var(--s)); font-weight: 660; letter-spacing: -0.025em; text-wrap: balance; }
.ba header p, .ba .caption { font-size: calc(15px * var(--s)); color: var(--ink-2); }
.compare, .pane { position: relative; overflow: hidden; border-radius: calc(16px * var(--s)); }
.compare { width: 100%; height: var(--media-h); --pos: 50%; touch-action: none; cursor: ew-resize; user-select: none; }
.layer { position: absolute; inset: 0; }
.layer.after { clip-path: inset(0 0 0 var(--pos)); }
.media { width: 100%; height: 100%; object-fit: var(--fit); display: block; background: var(--surface-2); }
.snippet { display: grid; align-content: center; width: 100%; height: 100%; padding: calc(64px * var(--s)) calc(44px * var(--s)); background: var(--surface); font-size: calc(21px * var(--s)); line-height: 1.55; letter-spacing: -0.01em; color: var(--ink); overflow: hidden; white-space: pre-wrap; }
.after .snippet { background: color-mix(in oklab, var(--accent) 5%, var(--surface)); }
.snippet code, .snippet pre { font-family: ${MONO_STACK}; font-size: 0.9em; }
.snippet mark { background: color-mix(in oklab, var(--accent) 22%, transparent); color: inherit; border-radius: 3px; padding: 0 2px; }
.tag { position: absolute; top: calc(14px * var(--s)); padding: calc(5px * var(--s)) calc(11px * var(--s)); border-radius: 99px; font-size: calc(12px * var(--s)); font-weight: 600; letter-spacing: 0.01em; background: color-mix(in oklab, var(--surface) 94%, transparent); color: var(--ink); box-shadow: 0 0 0 1px var(--hairline), 0 4px 12px -6px rgba(0, 0, 0, 0.3); transition: opacity 0.3s ease; z-index: 2; }
.tag-before { left: calc(14px * var(--s)); } .tag-after { right: calc(14px * var(--s)); }
.tag-after::before { content: ""; display: inline-block; width: calc(6px * var(--s)); height: calc(6px * var(--s)); margin-right: calc(6px * var(--s)); border-radius: 50%; background: var(--accent); vertical-align: 0.1em; }
.hide-before .tag-before, .hide-after .tag-after { opacity: 0; }
.divider { position: absolute; top: 0; bottom: 0; left: var(--pos); width: 0; z-index: 3; }
.divider::before { content: ""; position: absolute; top: 0; bottom: 0; left: -1px; width: 2px; background: var(--surface); box-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.12), 0 0 12px rgba(0, 0, 0, 0.18); }
.knob { position: absolute; top: 50%; left: 0; display: grid; place-items: center; width: calc(42px * var(--s)); height: calc(42px * var(--s)); border-radius: 50%; transform: translate(-50%, -50%); font-size: calc(19px * var(--s)); color: var(--ink); background: var(--surface); box-shadow: 0 0 0 1px var(--hairline), 0 6px 18px -4px rgba(0, 0, 0, 0.3); transition: transform 0.2s ease; }
.dragging .knob { transform: translate(-50%, -50%) scale(1.08); }
.stop { position: absolute; top: 50%; width: 2px; height: 2px; opacity: 0; pointer-events: none; }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: calc(20px * var(--s)); width: 100%; height: var(--media-h); }
.pane { margin: 0; transition: transform 0.5s cubic-bezier(0.2, 0.8, 0.2, 1), box-shadow 0.5s ease; }
.pane.after { box-shadow: 0 0 0 1.5px color-mix(in oklab, var(--accent) 60%, transparent), 0 calc(14px * var(--s)) calc(34px * var(--s)) calc(-8px * var(--s)) rgba(0, 0, 0, var(--shadow-a)), 0 calc(50px * var(--s)) calc(100px * var(--s)) calc(-28px * var(--s)) rgba(0, 0, 0, var(--shadow-b)); }
.pane .tag-after { left: calc(14px * var(--s)); right: auto; }`;

function compareContent(side, label) {
  if (typeof side === "string") return `<div class="snippet">${escapeHtml(side)}</div>`;
  if (side?.image) return `<img class="media" src="${escapeHtml(assertImageDataUrl(side.image, `${label}.image`))}" alt="${escapeHtml(text(side.alt))}">`;
  if (side?.html !== undefined) return `<div class="snippet">${sanitizeSnippet(side.html)}</div>`;
  if (side?.text !== undefined) return `<div class="snippet">${escapeHtml(side.text)}</div>`;
  throw new Error(`${label} needs an image data URL, html or text`);
}

/** Render a before and after comparison as a draggable split wipe or a side-by-side pair. */
export function renderBeforeAfterHtml(spec = {}) {
  const base = sceneBase(spec, SIZES.compare);
  const { mode = "split", fit = "cover" } = spec;
  if (mode !== "split" && mode !== "side-by-side") throw new Error(`mode must be "split" or "side-by-side", got ${JSON.stringify(mode)}`);
  if (fit !== "cover" && fit !== "contain") throw new Error(`fit must be "cover" or "contain", got ${JSON.stringify(fit)}`);
  const sweep = spec.sweep ?? [0.2, 0.8, 0.5];
  if (!Array.isArray(sweep) || !sweep.every((p) => Number.isFinite(p) && p >= 0 && p <= 1)) throw new Error("sweep must list fractions from 0 to 1");
  const start = spec.start ?? 0.5;
  if (!(Number.isFinite(start) && start >= 0 && start <= 1)) throw new Error("start must be a fraction from 0 to 1");
  const before = compareContent(spec.before, "before");
  const after = compareContent(spec.after, "after");
  const [beforeLabel, afterLabel] = [escapeHtml(text(spec.beforeLabel, "Before")), escapeHtml(text(spec.afterLabel, "After"))];
  const header = spec.title || spec.subtitle ? `<header>${spec.title ? `<h1>${escapeHtml(spec.title)}</h1>` : ""}${spec.subtitle ? `<p>${escapeHtml(spec.subtitle)}</p>` : ""}</header>` : "";
  const media =
    mode === "split"
      ? `<div class="compare frame" data-start="${start * 100}" role="img" aria-label="${beforeLabel} and ${afterLabel} comparison"><div class="layer before">${before}</div><div class="layer after">${after}</div><span class="tag tag-before">${beforeLabel}</span><span class="tag tag-after">${afterLabel}</span><div class="divider"><span class="knob">${icon("chevrons")}</span></div>${sweep.map((p, i) => `<i class="stop" data-stop="${i}" style="left:${(p * 100).toFixed(2)}%"></i>`).join("")}</div>`
      : `<div class="pair"><figure class="pane frame before">${before}<span class="tag tag-before">${beforeLabel}</span></figure><figure class="pane frame after">${after}<span class="tag tag-after">${afterLabel}</span></figure></div>`;
  const reserved = (header ? 90 : 0) + (spec.caption ? 40 : 0) + 88;
  const css = `${COMPARE_CSS}\n:root { --fit: ${fit}; --media-h: calc(100vh - ${reserved}px * var(--s)); }`;
  const body = `<main class="ba ${mode}">${header}${media}${spec.caption ? `<p class="caption">${escapeHtml(spec.caption)}</p>` : ""}</main>`;
  return sceneDocument(base, { title: text(spec.title, "Before and after"), className: "scene-compare", css, body, runtime: compareRuntime });
}

async function choreographCompare(session, spec) {
  const { page } = session;
  await session.hold(spec.introMs ?? 900);
  if ((spec.mode ?? "split") === "split") {
    // The wipe is the whole story, so drags pin the camera wide instead of punching into the thin knob track.
    const sweep = spec.sweep ?? [0.2, 0.8, 0.5];
    for (const i of sweep.keys()) await session.drag(page.locator(".knob"), page.locator(`.stop[data-stop="${i}"]`), { dwellMs: spec.dwellMs ?? 900, zoom: 1 });
  } else {
    // One hover beat per pane carries the pinned zoom, so no second beat resets the camera mid glide.
    for (const side of ["before", "after"]) await session.hover(page.locator(`.pane.${side}`), { dwellMs: spec.dwellMs ?? 1600, zoom: spec.zoom ?? 1.3 });
  }
  await session.hold(spec.outroMs ?? 1600);
}

// Template 4: spotlight feature card.

export const SPOTLIGHT_ASPECTS = Object.freeze({ "16:9": [1600, 900], "1:1": [1080, 1080], "4:5": [864, 1080], "9:16": [720, 1280], og: [1200, 630] });

/** Size a spotlight card from its aspect. A custom width rounds down to even, and the height follows it, also even, for H.264. */
function spotlightSize({ aspect = "16:9", width }) {
  const size = own(SPOTLIGHT_ASPECTS, aspect);
  if (!size) throw new Error(`aspect must be one of ${Object.keys(SPOTLIGHT_ASPECTS).join(", ")}, got ${JSON.stringify(aspect)}`);
  if (width === undefined) return { width: size[0], height: size[1] };
  const even = Math.floor(width / 2) * 2;
  return { width: even, height: Math.round((even * size[1]) / size[0] / 2) * 2 };
}

const SPOTLIGHT_CSS = `body { display: grid; place-items: center; }
.card { position: relative; display: grid; width: 100%; height: 100%; padding: calc(72px * var(--u)); gap: calc(44px * var(--u)); }
.landscape .card { grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.05fr); align-items: center; padding: calc(88px * var(--u)) calc(96px * var(--u)); gap: calc(80px * var(--u)); }
.portrait .card, .square .card { grid-template-rows: auto minmax(0, 1fr) auto; justify-items: center; text-align: center; }
.copy { display: grid; gap: calc(22px * var(--u)); align-content: center; justify-items: start; }
.portrait .copy, .square .copy { justify-items: center; }
.eyebrow { display: inline-flex; align-items: center; gap: calc(10px * var(--u)); font-size: calc(17px * var(--u)); font-weight: 520; letter-spacing: 0.01em; color: var(--ink-2); }
.eyebrow .dot { width: calc(7px * var(--u)); height: calc(7px * var(--u)); border-radius: 50%; background: var(--accent); }
.eyebrow .ver { color: var(--ink-3); font-variant-numeric: tabular-nums; }
.eyebrow span + .ver::before { content: "·"; margin-right: calc(10px * var(--u)); }
.headline { font-size: calc(76px * var(--u)); line-height: 1.04; font-weight: 650; letter-spacing: -0.032em; text-wrap: balance; }
.portrait .headline { font-size: calc(80px * var(--u)); } .square .headline { font-size: calc(72px * var(--u)); }
.sub { font-size: calc(22px * var(--u)); line-height: 1.45; color: var(--ink-2); text-wrap: pretty; max-width: 32ch; }
.points { justify-self: stretch; display: grid; grid-template-columns: repeat(2, auto); justify-content: start; gap: calc(12px * var(--u)) calc(40px * var(--u)); list-style: none; margin: 0; padding: calc(22px * var(--u)) 0 0; border-top: 1px solid var(--hairline); font-size: calc(18px * var(--u)); font-weight: 500; }
.points li { display: flex; align-items: center; gap: calc(12px * var(--u)); }
.points li::before { content: ""; flex: none; width: calc(12px * var(--u)); height: 2px; background: var(--accent); }
.portrait .points, .square .points { display: flex; flex-wrap: wrap; justify-content: center; gap: calc(10px * var(--u)) 0; padding: 0; border: 0; color: var(--ink-2); }
.portrait .points li, .square .points li { gap: 0; }
.portrait .points li::before, .square .points li::before { display: none; }
.portrait .points li + li::before, .square .points li + li::before { display: block; width: calc(4px * var(--u)); height: calc(4px * var(--u)); margin: 0 calc(14px * var(--u)); border-radius: 50%; background: var(--ink-3); }
.cta { display: inline-flex; align-items: center; gap: calc(20px * var(--u)); margin-top: calc(6px * var(--u)); }
.cta .btn { height: calc(54px * var(--u)); padding: 0 calc(24px * var(--u)); border-radius: calc(12px * var(--u)); font-size: calc(19px * var(--u)); box-shadow: none; }
.cta .btn .ic { font-size: 0.9em; }
.cta.in .btn { animation: press 0.42s calc(var(--t) * 1s + 0.75s) ease-out both; }
.cta .url { font-size: calc(18px * var(--u)); font-weight: 500; color: var(--ink-2); text-decoration: underline; text-decoration-color: var(--hairline); text-decoration-thickness: 1px; text-underline-offset: 0.3em; }
.visual { position: relative; display: grid; place-items: center; width: 100%; height: 100%; min-height: 0; }
.portrait .visual, .square .visual { container-type: size; }
.shot, .plate { position: relative; margin: 0; width: 100%; aspect-ratio: 16 / 10; border-radius: calc(16px * var(--u)); overflow: hidden; }
.square .shot, .square .plate, .portrait .shot { width: min(100cqw, 160cqh); }
.portrait .plate { aspect-ratio: auto; width: 100cqw; height: min(100cqh, 125cqw); }
.shot img { display: block; width: 100%; height: 100%; object-fit: cover; }
.plate { display: grid; grid-template-rows: auto 1fr; }
.plate-bar { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; height: calc(44px * var(--u)); padding: 0 calc(16px * var(--u)); border-bottom: 1px solid var(--hairline); background: var(--surface); font-size: calc(14px * var(--u)); font-weight: 540; color: var(--ink-2); }
.plate-bar .lights { gap: calc(8px * var(--u)); } .plate-bar .lights i { width: calc(12px * var(--u)); height: calc(12px * var(--u)); }
.plate-body { position: relative; display: grid; place-items: center; background: var(--surface-2); overflow: hidden; }
.plate-body::before { content: ""; position: absolute; inset: 0; background-image: linear-gradient(var(--hairline) 1px, transparent 1px), linear-gradient(90deg, var(--hairline) 1px, transparent 1px); background-size: calc(40px * var(--u)) calc(40px * var(--u)); background-position: center; mask-image: radial-gradient(closest-side, black 35%, transparent); opacity: 0.8; }
.guide { position: absolute; left: 50%; top: 50%; translate: -50% -50%; }
.guide.ring { width: calc(250px * var(--u)); height: calc(250px * var(--u)); border-radius: 50%; border: 1px solid var(--hairline); }
.guide.square { width: calc(196px * var(--u)); height: calc(196px * var(--u)); border-radius: 22.5%; border: 1px dashed color-mix(in oklab, var(--accent) 55%, transparent); }
.guide.h { width: 72%; height: 1px; background: var(--hairline); } .guide.v { width: 1px; height: 78%; background: var(--hairline); }
.plate-mark { position: relative; font-size: calc(150px * var(--u)); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.3), 0 calc(18px * var(--u)) calc(40px * var(--u)) calc(-18px * var(--u)) rgba(0, 0, 0, var(--shadow-b)); }
.crop { position: absolute; width: calc(16px * var(--u)); height: calc(16px * var(--u)); border: 0 solid var(--ink-3); opacity: 0.6; }
.crop.tl { left: calc(22px * var(--u)); top: calc(22px * var(--u)); border-width: 1px 0 0 1px; } .crop.tr { right: calc(22px * var(--u)); top: calc(22px * var(--u)); border-width: 1px 1px 0 0; }
.crop.bl { left: calc(22px * var(--u)); bottom: calc(22px * var(--u)); border-width: 0 0 1px 1px; } .crop.br { right: calc(22px * var(--u)); bottom: calc(22px * var(--u)); border-width: 0 1px 1px 0; }
.in { animation: rise 0.8s calc(var(--t) * 1s) cubic-bezier(0.2, 0.8, 0.2, 1) both; }
.shot.in, .plate.in { animation-name: lift; animation-duration: 1s; }
.guide, .crop { animation: draw 0.9s calc(0.9s + var(--g, 0) * 0.12s) cubic-bezier(0.2, 0.8, 0.2, 1) both; }
.plate-mark { animation: rise 0.9s 0.8s cubic-bezier(0.2, 0.8, 0.2, 1) both; }
@keyframes rise { from { opacity: 0; transform: translateY(calc(14px * var(--u))); } }
@keyframes lift { from { opacity: 0; transform: translateY(calc(22px * var(--u))) scale(0.98); } }
@keyframes draw { from { opacity: 0; scale: 0.94; } }
@keyframes press { 45% { transform: scale(0.965); } }`;

/**
 * The right-hand visual: the caller's image (or a video frame recordSceneDemo grabbed) in a clean frame, else a
 * window holding the app mark on its design grid. Nothing here invents numbers, charts or content.
 */
function spotlightVisual(media, app, caption) {
  if (media?.video) throw new Error("media.video needs recordSceneDemo, which turns it into a frame image");
  if (media?.image) return `<figure class="shot frame in" style="--t:0.5"><img src="${escapeHtml(assertImageDataUrl(media.image, "media.image"))}" alt="${escapeHtml(text(media.alt))}"></figure>`;
  const guides = ["ring", "square", "h", "v"].map((name, i) => `<span class="guide ${name}" style="--g:${Math.min(i, 2)}"></span>`).join("");
  const crops = ["tl", "tr", "bl", "br"].map((corner) => `<i class="crop ${corner}"></i>`).join("");
  return `<figure class="plate frame in" style="--t:0.5"><div class="plate-bar">${LIGHTS}<span>${escapeHtml(caption)}</span><span></span></div><div class="plate-body">${guides}${appMark(app, "plate-mark")}${crops}</div></figure>`;
}

/**
 * Render a feature or plugin card in 16:9, 1:1, 4:5, 9:16 or og with a staged entrance and a closing CTA beat.
 * badge is a version label shown as quiet text after the eyebrow, and chips is the old name for highlights.
 */
export function renderSpotlightCardHtml(spec = {}) {
  const size = spotlightSize(spec);
  const base = sceneBase({ ...spec, ...size }, [size.width, size.height]);
  const aspect = spec.aspect ?? "16:9";
  const [w, h] = SPOTLIGHT_ASPECTS[aspect];
  const layout = w / h > 1.2 ? "landscape" : w === h ? "square" : "portrait";
  const headline = text(spec.headline).trim();
  if (!headline) throw new Error("spotlight-card needs a headline");
  const highlights = spec.highlights ?? spec.chips ?? [];
  if (!Array.isArray(highlights) || highlights.length > 6) throw new Error("highlights must be an array of up to 6 labels");
  const app = { appName: text(spec.appName, headline), iconDataUrl: spec.iconDataUrl, monogram: spec.monogram };
  const ctaAt = 1 + highlights.length * 0.1;
  const label = [optional("span", spec.eyebrow), text(spec.badge) ? `<span class="ver">${escapeHtml(spec.badge)}</span>` : ""].join("");
  const eyebrow = label ? `<p class="eyebrow in" style="--t:0.05"><i class="dot"></i>${label}</p>` : "";
  const cta = spec.cta
    ? `<div class="cta in" style="--t:${ctaAt.toFixed(2)}">${spec.cta.label ? `<span class="btn solid">${escapeHtml(spec.cta.label)}${icon("arrow")}</span>` : ""}${spec.cta.url ? `<span class="url">${escapeHtml(spec.cta.url)}</span>` : ""}</div>`
    : "";
  const points = highlights.length ? `<ul class="points">${highlights.map((item, i) => `<li class="in" style="--t:${(0.9 + i * 0.1).toFixed(2)}">${escapeHtml(item)}</li>`).join("")}</ul>` : "";
  const copy = `${eyebrow}<h1 class="headline in" style="--t:0.18">${escapeHtml(headline)}</h1>${spec.subhead ? `<p class="sub in" style="--t:0.34">${escapeHtml(spec.subhead)}</p>` : ""}`;
  const visual = `<div class="visual">${spotlightVisual(spec.media, app, text(spec.media?.title, text(spec.appName)))}</div>`;
  const inner = layout === "landscape" ? `<div class="copy">${copy}${points}${cta}</div>${visual}` : `<div class="copy">${copy}</div>${visual}<div class="copy">${points}${cta}</div>`;
  return sceneDocument(base, {
    title: headline,
    className: `scene-spotlight ${layout}`,
    css: SPOTLIGHT_CSS,
    // An og card is read as a small link preview, so its type runs a fifth larger than the shared scale.
    body: `<main class="card" data-aspect="${escapeHtml(aspect)}"${aspect === "og" ? ` style="--u:${((Math.min(size.width, size.height) / 1000) * 1.2).toFixed(4)}"` : ""}>${inner}</main>`,
    runtime: () => {},
  });
}

async function choreographSpotlight(session, spec) {
  await session.hold(spec.durationMs ?? 4200 + (spec.highlights ?? spec.chips ?? []).length * 100);
  await session.hold(spec.outroMs ?? 800);
}

export const SCENE_TEMPLATES = Object.freeze({
  "onboarding-permission": Object.freeze({
    label: "Permission onboarding",
    description: "Permission cards granted by real clicks, then a summary",
    render: renderOnboardingPermissionHtml,
    size: sized(SIZES.onboarding),
    choreograph: choreographOnboarding,
  }),
  "macos-install": Object.freeze({
    label: "macOS install",
    description: "Browser download, DMG install, then the welcome window",
    render: renderMacInstallHtml,
    size: sized(SIZES.install),
    choreograph: choreographInstall,
  }),
  "before-after": Object.freeze({
    label: "Before and after",
    description: "Split wipe with a dragged divider, or a side-by-side pair",
    render: renderBeforeAfterHtml,
    size: sized(SIZES.compare),
    choreograph: choreographCompare,
  }),
  "spotlight-card": Object.freeze({
    label: "Spotlight card",
    description: "Feature or plugin card for 16:9, 1:1, 4:5, 9:16 or og with a closing CTA",
    render: renderSpotlightCardHtml,
    size: spotlightSize,
    choreograph: choreographSpotlight,
    autoZoom: false,
  }),
});

/** Turn image paths and video frames in a scene spec into data URLs before rendering. */
async function resolveSceneMedia(spec) {
  const out = { ...spec };
  if (spec.iconDataUrl) out.iconDataUrl = await readImageDataUrl(spec.iconDataUrl, "iconDataUrl");
  for (const side of ["before", "after"]) {
    if (spec[side]?.image) out[side] = { ...spec[side], image: await readImageDataUrl(spec[side].image, `${side}.image`) };
  }
  if (spec.media?.video) out.media = { ...spec.media, video: undefined, image: await videoFrameDataUrl(spec.media, spec.ffmpegPath) };
  else if (spec.media?.image) out.media = { ...spec.media, image: await readImageDataUrl(spec.media.image, "media.image") };
  return out;
}

/**
 * Record one SCENE_TEMPLATES scene. spec: { template, theme, accent, width, height, ...template fields, introMs,
 * outroMs, keepOpen, reducedMotion, sessionOptions } plus the finishAndRender options. With reducedMotion
 * "reduce" the page shows its static final state and the take holds on it. The auto camera is on unless the
 * template turns it off, and a preset keeps its own formats.
 */
export async function recordSceneDemo(browser, spec = {}) {
  const template = own(SCENE_TEMPLATES, spec.template);
  if (!template) throw new Error(`template must be one of ${Object.keys(SCENE_TEMPLATES).join(", ")}, got ${JSON.stringify(spec.template)}`);
  const resolved = await resolveSceneMedia(spec);
  const html = template.render(resolved);
  const { width, height } = template.size(resolved);
  // Scenes are full-bleed compositions with their own backdrop, so the studio stage stays off unless spec.stage asks.
  const hasPreset = (spec.preset ?? spec.sessionOptions?.preset) !== undefined;
  const renderDefaults = { stage: false, autoZoom: template.autoZoom ?? true, ...(!hasPreset && { formats: ["mp4", "gif", "poster"] }) };
  return recordHtmlDemo(browser, { html, width, height, colorScheme: resolved.theme === "dark" ? "dark" : "light", spec: resolved, renderDefaults }, (session) =>
    resolved.reducedMotion === "reduce" ? session.hold(resolved.holdMs ?? 2500) : template.choreograph(session, resolved),
  );
}
