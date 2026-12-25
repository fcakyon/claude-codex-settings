// Record a Playwright Chromium page through a CDP screencast and render it with Cirro.
// Frames keep their native size, so every recorded event stays in source pixels.
// Time runs on three clocks. Wall time is Date.now() during capture, source time is the encoded source.mp4, and story
// time is the Cirro output after clips change speed. Cirro events use source time, while the camera, captions,
// highlights and redactions use story time.
import { existsSync, readFileSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  FFMPEG_HEAD,
  VIDEO_ENCODERS,
  applyStudioStage,
  buildGifPasses,
  clamp,
  deepFreeze,
  exportContactSheet,
  exportGif,
  exportCursorVideo,
  writeCursorLayer,
  isPlainObject,
  run,
  validateStageOptions,
} from "./studio-stage.mjs";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
const round1 = (n) => Math.round(n * 10) / 10;
const evenFloor = (n) => Math.max(2, n - (n % 2));
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const defined = (object) => Object.fromEntries(Object.entries(object ?? {}).filter(([, value]) => value !== undefined));
const isPoint = (point) => [point?.x, point?.y].every((n) => Number.isFinite(n) && n >= 0);
const isRect = (rect) => Boolean(rect) && [rect.x, rect.y, rect.width, rect.height].every(Number.isFinite);
const assertNonNegative = (values) => {
  for (const [label, n] of Object.entries(values)) if (!Number.isFinite(n) || n < 0) throw new Error(`${label} must be a finite, non-negative number`);
};
const assertZoom = (zoom, label) => {
  if (zoom !== undefined && !(Number.isFinite(zoom) && zoom >= 1)) throw new Error(`${label} must be a number of at least 1`);
};
const DEFAULT_PACING = { glideMs: 480, preClickMs: 260, clickHoldMs: 180, dwellMs: 1300 };
const FORMATS = ["mp4", "webm", "gif", "poster"];
const PLATFORMS = ["macos", "windows", "linux"];
const assertPlatform = (platform) => {
  if (!PLATFORMS.includes(platform)) throw new Error(`platform must be one of ${PLATFORMS.join(", ")}`);
  return platform;
};
const EVENT_TYPES = ["move", "click", "double_click", "scroll", "drag", "shortcut", "typing"];
const SAMPLE_LABELS = { click: "Click", double_click: "Double click", drag: "Drag", typing: "Typing", shortcut: "Shortcut" };
// Redactions widen by this much story time on each side, so frame timing jitter never exposes an edge frame.
const REDACTION_GUARD_MS = 50;
const hostPlatform = () => ({ darwin: "macos", win32: "windows" })[process.platform] ?? "linux";

/** Run fn over items with at most limit calls in flight, keeping result order. */
export async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    for (let i = next++; i < items.length; i = next++) results[i] = await fn(items[i], i);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/** The unstaged behavior from before presets existed: fixed dwell, no camera, webm plus mp4. */
const CLASSIC = deepFreeze({
  name: "classic",
  width: 1280,
  height: 800,
  fps: 24,
  pacing: { ...DEFAULT_PACING, charDelayMs: 55, jitterMs: 25, adaptiveDwell: false },
  autoZoom: false,
  stage: false,
  formats: ["mp4", "webm"],
  gif: { fps: 15, width: 960, maxColors: 256 },
  sampleFrames: true,
  contactSheet: false,
});

/** Named recording styles. Each sets the capture size, pacing, camera, stage and exports for one destination. */
export const PRESETS = deepFreeze({
  pr: {
    width: 1280,
    height: 800,
    fps: 30,
    pacing: { glideMs: 460, preClickMs: 240, clickHoldMs: 180, dwellMs: 1100, charDelayMs: 48, jitterMs: 26, adaptiveDwell: true, readingWpm: 220, waitForAnimations: true },
    autoZoom: false,
    stage: { theme: "slate", aspect: "16:10", chrome: true },
    formats: ["mp4", "poster"],
    gif: { fps: 12, width: 960, maxColors: 256 },
    sampleFrames: true,
    contactSheet: true,
  },
  landing: {
    width: 1440,
    height: 900,
    fps: 30,
    pacing: { glideMs: 620, preClickMs: 300, clickHoldMs: 200, dwellMs: 1500, charDelayMs: 62, jitterMs: 30, adaptiveDwell: true, readingWpm: 220, waitForAnimations: true },
    autoZoom: { maxZoom: 1.55, leadMs: 1000, holdMs: 1600, mergeGapMs: 1400 },
    stage: { theme: "warm", aspect: "16:9", chrome: true },
    formats: ["mp4", "webm", "poster"],
    gif: { fps: 15, width: 960, maxColors: 256 },
    sampleFrames: false,
    contactSheet: false,
  },
  docs: {
    width: 1280,
    height: 800,
    fps: 24,
    pacing: { glideMs: 540, preClickMs: 280, clickHoldMs: 180, dwellMs: 1400, charDelayMs: 55, jitterMs: 25, adaptiveDwell: true, readingWpm: 220, waitForAnimations: true },
    autoZoom: { maxZoom: 1.35, leadMs: 900, holdMs: 1500, mergeGapMs: 1400 },
    stage: { theme: "paper", aspect: "16:10", chrome: true },
    formats: ["mp4", "gif", "poster"],
    gif: { fps: 12, width: 880, maxColors: 256 },
    sampleFrames: true,
    contactSheet: true,
  },
  social: {
    width: 1040,
    height: 1100,
    fps: 30,
    pacing: { glideMs: 520, preClickMs: 240, clickHoldMs: 180, dwellMs: 1200, charDelayMs: 50, jitterMs: 26, adaptiveDwell: true },
    autoZoom: { maxZoom: 1.55, leadMs: 850, holdMs: 1300, mergeGapMs: 1200 },
    stage: { theme: "midnight", aspect: "4:5", chrome: true, width: 1080 },
    formats: ["mp4", "poster"],
    gif: { fps: 15, width: 720, maxColors: 256 },
    sampleFrames: false,
    contactSheet: false,
  },
  terminal: {
    width: 1200,
    height: 760,
    fps: 30,
    pacing: { glideMs: 420, preClickMs: 200, clickHoldMs: 160, dwellMs: 1200, charDelayMs: 42, jitterMs: 22, adaptiveDwell: true },
    autoZoom: { maxZoom: 1.3, minTargetRatio: 0.2, leadMs: 700, holdMs: 1400, mergeGapMs: 1600 },
    stage: { theme: "obsidian", aspect: "16:10", chrome: true },
    formats: ["mp4", "gif", "poster"],
    gif: { fps: 12, width: 960, maxColors: 256 },
    sampleFrames: true,
    contactSheet: true,
  },
});

/**
 * Return a mutable copy of a preset. Pass a PRESETS name, or { base, ...overrides } where nested pacing, autoZoom,
 * stage and gif objects merge onto the base. Nothing at all keeps the classic unstaged defaults.
 */
export function resolvePreset(preset) {
  if (preset === undefined || preset === null) return structuredClone(CLASSIC);
  if (typeof preset === "string") {
    if (!Object.hasOwn(PRESETS, preset)) throw new Error(`Unknown preset "${preset}": use one of ${Object.keys(PRESETS).join(", ")}`);
    return { name: preset, ...structuredClone(PRESETS[preset]) };
  }
  if (!isPlainObject(preset)) throw new Error("preset must be a PRESETS name or an object with an optional base name");
  const { base = "pr", ...overrides } = preset;
  const resolved = resolvePreset(base);
  for (const [key, value] of Object.entries(defined(overrides))) {
    resolved[key] = isPlainObject(value) && isPlainObject(resolved[key]) ? { ...resolved[key], ...defined(value) } : structuredClone(value);
  }
  return resolved;
}

/** Read width and height from the first SOF segment, or return null for anything malformed. */
export function parseJpegDimensions(buf) {
  if (!buf || buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 1 < buf.length) {
    if (buf[i] !== 0xff) return null;
    while (buf[i + 1] === 0xff) i++;
    const marker = buf[i + 1];
    if (marker === undefined || marker === 0xd9 || marker === 0xda) return null;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      i += 2;
      continue;
    }
    if (i + 3 >= buf.length) return null;
    const segLen = buf.readUInt16BE(i + 2);
    if (segLen < 2 || i + 2 + segLen > buf.length) return null;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return segLen < 8 ? null : { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    i += 2 + segLen;
  }
  return null;
}

/** frames: [{ file, wallMs }]. Returns the concat list plus a wall to encoded timeline. */
export function buildConcatAndTimeline(frames, endWallMs) {
  if (!Array.isArray(frames) || frames.length === 0) throw new Error("buildConcatAndTimeline needs at least one frame");
  if (!Number.isFinite(endWallMs)) throw new Error("buildConcatAndTimeline needs a finite endWallMs");
  for (const { file, wallMs } of frames) {
    if (typeof file !== "string" || /[\r\n\0]/.test(file)) throw new Error(`Frame file ${JSON.stringify(file)} cannot go in a concat list`);
    if (!Number.isFinite(wallMs)) throw new Error(`Frame ${file} has a non-finite wallMs`);
  }
  let prevWall = frames[0].wallMs;
  const walls = frames.map((frame) => (prevWall = Math.max(prevWall, frame.wallMs)));
  const end = Math.max(prevWall, endWallMs);
  let encodedMs = 0;
  const timeline = walls.map((wallMs, i) => {
    const entry = { wallMs, encodedMs };
    // Rounding the running total, not each duration, keeps drift under one millisecond.
    encodedMs = Math.max(encodedMs + 1, Math.round((i + 1 < walls.length ? walls[i + 1] : end) - walls[0]));
    return entry;
  });
  timeline.push({ wallMs: end, encodedMs });
  const quote = (file) => `'${file.replaceAll("'", "'\\''")}'`;
  const lines = frames.map((frame, i) => `file ${quote(frame.file)}\nduration ${((timeline[i + 1].encodedMs - timeline[i].encodedMs) / 1000).toFixed(3)}`);
  return { concatText: `${lines.join("\n")}\nfile ${quote(frames.at(-1).file)}\n`, timeline };
}

export function mapWallMsToEncodedMs(wallMs, timeline) {
  if (!Array.isArray(timeline) || timeline.length === 0) throw new Error("mapWallMsToEncodedMs needs a non-empty timeline");
  if (!Number.isFinite(wallMs)) throw new Error("mapWallMsToEncodedMs needs a finite wallMs");
  if (wallMs <= timeline[0].wallMs) return timeline[0].encodedMs;
  if (wallMs >= timeline.at(-1).wallMs) return timeline.at(-1).encodedMs;
  let i = 0;
  while (timeline[i + 1].wallMs <= wallMs) i++;
  const [a, b] = [timeline[i], timeline[i + 1]];
  return Math.round(a.encodedMs + ((wallMs - a.wallMs) / (b.wallMs - a.wallMs)) * (b.encodedMs - a.encodedMs));
}

// Two endpoints alone let the renderer snap across the screen. Send the same eased path to the page and the video.
function pointerMoves(from, to, startMs, minimumMs, intervalMs = 32) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.hypot(dx, dy);
  const duration = Math.max(minimumMs, Math.round(350 + distance * 1.25));
  const steps = Math.max(1, Math.min(Math.ceil(distance), Math.ceil(duration / intervalMs)));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const progress = t * t * (3 - 2 * t);
    const position = i === 0 ? from : i === steps ? to : { x: Math.round(from.x + dx * progress), y: Math.round(from.y + dy * progress) };
    return { type: "move", position, wallMs: startMs + Math.round(duration * t) };
  });
}

/** Plan the glide, hover, optional click and hold. Longer trips extend the preset's minimum glide. */
export function buildClickChoreography({
  from,
  to,
  startMs,
  glideMs = DEFAULT_PACING.glideMs,
  preClickMs = DEFAULT_PACING.preClickMs,
  clickHoldMs = DEFAULT_PACING.clickHoldMs,
  dwellMs = DEFAULT_PACING.dwellMs,
  hoverHoldMs = 260,
  doClick = true,
}) {
  for (const [label, point] of [
    ["from", from],
    ["to", to],
  ]) {
    if (!isPoint(point)) throw new Error(`${label} needs finite, non-negative x and y`);
  }
  if (!Number.isFinite(startMs)) throw new Error("startMs must be finite");
  assertNonNegative({ glideMs, preClickMs, clickHoldMs, dwellMs, hoverHoldMs });
  const events = pointerMoves(from, to, startMs, glideMs);
  const arriveMs = events.at(-1).wallMs;
  if (!doClick) {
    const holdMs = arriveMs + hoverHoldMs;
    return { events: [...events, { type: "move", position: to, wallMs: holdMs }], endMs: holdMs + dwellMs };
  }
  const clickMs = arriveMs + preClickMs;
  return { events: [...events, { type: "click", position: to, wallMs: clickMs }, { type: "move", position: to, wallMs: clickMs + Math.min(clickHoldMs, dwellMs) }], endMs: clickMs + dwellMs };
}

export function validateFrameParity(viewport, frameDims) {
  if (!frameDims || frameDims.width !== viewport.width || frameDims.height !== viewport.height) {
    throw new Error(`Frame ${frameDims?.width}x${frameDims?.height} does not match viewport ${viewport.width}x${viewport.height}. Fix the window instead of scaling the video.`);
  }
}

const DWELL_BASE = { click: 950, double_click: 950, hover: 850, type: 900, shortcut: 1000, scroll: 850, drag: 1000, highlight: 1100 };

/**
 * Pick how long to hold after a beat so a viewer can read what changed.
 * New text adds reading time on a log curve, so a label earns a pause while a full page does not stall the video.
 */
export function computeAdaptiveDwell({ textDeltaChars = 0, baseDwellMs, kind = "click", dwellMs, minMs = 850, maxMs = 1900 } = {}) {
  if (dwellMs !== undefined) {
    assertNonNegative({ dwellMs });
    return dwellMs;
  }
  const base = baseDwellMs ?? DWELL_BASE[kind] ?? DWELL_BASE.click;
  assertNonNegative({ textDeltaChars, baseDwellMs: base });
  return Math.round(clamp(base + 420 * Math.log2(1 + textDeltaChars / 12), minMs, maxMs));
}

/** Reading time for words at wpm words per minute after a baseMs glance, clamped to minMs..maxMs. */
export function computeReadingDwell({ words = 0, wpm = 220, baseMs = 550, minMs = 1100, maxMs = 5000 } = {}) {
  assertNonNegative({ words, baseMs, minMs, maxMs });
  if (!(Number.isFinite(wpm) && wpm > 0)) throw new Error("wpm must be a finite, positive number");
  return Math.round(clamp(baseMs + (words / wpm) * 60_000, minMs, maxMs));
}

/** Combine reading, media and animation waits into one hold: the longest of them, never below minMs or above maxTotalMs. */
export function planContentWait({ readingMs = 0, mediaMs = 0, animationMs = 0, minMs = 950, maxMediaMs = 7000, maxTotalMs = 8000 } = {}) {
  assertNonNegative({ readingMs, mediaMs, animationMs, minMs, maxMediaMs, maxTotalMs });
  return Math.round(Math.min(Math.max(minMs, readingMs, Math.min(mediaMs, maxMediaMs), animationMs), maxTotalMs));
}

/** Clamp a box to the recording and pad it outward, or return null when nothing of it is on screen. */
export function normalizeOverlayRect(box, viewport, pad = 0) {
  if (!isRect(box)) throw new Error("An overlay box needs finite x, y, width and height");
  assertNonNegative({ "Overlay pad": pad });
  if (!(box.width > 0 && box.height > 0)) return null;
  const x = Math.max(0, Math.floor(box.x - pad));
  const y = Math.max(0, Math.floor(box.y - pad));
  const right = Math.min(viewport.width, Math.ceil(box.x + box.width + pad));
  const bottom = Math.min(viewport.height, Math.ceil(box.y + box.height + pad));
  return right > x && bottom > y ? { x, y, width: right - x, height: bottom - y } : null;
}

const unionBox = (a, b) => {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
};

/**
 * Turn rect samples of one redaction target into opaque wall-time spans.
 * Each gap between samples gets the union of both ends, so an element moving between samples stays covered.
 * The first sample reaches back to startWallMs and the last one forward to endWallMs.
 */
export function buildRedactionTrack(samples, { viewport, pad = 6, startWallMs, endWallMs }) {
  if (![startWallMs, endWallMs].every(Number.isFinite) || endWallMs <= startWallMs) throw new Error("A redaction track needs a finite window with endWallMs after startWallMs");
  const sorted = samples.filter((sample) => Number.isFinite(sample.wallMs)).sort((a, b) => a.wallMs - b.wallMs);
  if (!sorted.length) return [];
  const steps = [{ wallMs: startWallMs, rects: sorted[0].rects }, ...sorted, { wallMs: endWallMs, rects: sorted.at(-1).rects }];
  const spans = new Map();
  for (let i = 0; i + 1 < steps.length; i++) {
    const from = Math.max(steps[i].wallMs, startWallMs);
    const to = Math.min(steps[i + 1].wallMs, endWallMs);
    if (to <= from) continue;
    const [a, b] = [steps[i].rects, steps[i + 1].rects];
    for (let k = 0; k < Math.max(a.length, b.length); k++) {
      const rect = normalizeOverlayRect(a[k] && b[k] ? unionBox(a[k], b[k]) : (a[k] ?? b[k]), viewport, pad);
      if (!rect) continue;
      const key = `${rect.x},${rect.y},${rect.width},${rect.height}`;
      const list = spans.get(key) ?? spans.set(key, []).get(key);
      const open = list.at(-1);
      if (open && from <= open.endWallMs) open.endWallMs = Math.max(open.endWallMs, to);
      else list.push({ startWallMs: from, endWallMs: to, rect });
    }
  }
  return [...spans.values()].flat().sort((a, b) => a.startWallMs - b.startWallMs);
}

/** Split the source into clips so each fast-forward window plays at its speed and the rest at 1x. */
export function buildFastForwardClips(segments, sourceEndMs, { minMs = 600 } = {}) {
  if (!Number.isFinite(sourceEndMs) || sourceEndMs <= 0) throw new Error("buildFastForwardClips needs a positive sourceEndMs");
  const clips = [];
  let cursor = 0;
  // Overlap checks run against every segment seen, including short ones that end up skipped.
  let lastEnd = -Infinity;
  for (const { startMs, endMs, speed } of [...segments].sort((a, b) => a.startMs - b.startMs)) {
    if (![startMs, endMs].every(Number.isFinite) || !(Number.isFinite(speed) && speed > 0)) throw new Error("Each fast-forward segment needs finite startMs and endMs and a positive speed");
    if (startMs < lastEnd - 1) throw new Error("Fast-forward segments overlap");
    lastEnd = Math.max(lastEnd, endMs);
    const start = Math.max(Math.round(startMs), cursor);
    const end = Math.min(Math.round(endMs), sourceEndMs);
    // A sped clip must still leave about two story frames, or Cirro has nothing to show for it.
    if (end - start < Math.max(minMs, speed * 100)) continue;
    if (start > cursor) clips.push({ start_ms: cursor, end_ms: start });
    clips.push({ start_ms: start, end_ms: end, speed });
    cursor = end;
  }
  if (cursor < sourceEndMs) clips.push({ start_ms: cursor, end_ms: sourceEndMs });
  return clips;
}

/** Map a source time through clips to story time. A time inside a cut snaps to the next kept frame. */
export function sourceToStoryMs(sourceMs, clips, snap = true) {
  let storyMs = 0;
  for (const { start_ms: start, end_ms: end, speed = 1 } of clips) {
    if (sourceMs < start) return snap ? storyMs : null;
    if (sourceMs < end) return storyMs + (sourceMs - start) / speed;
    storyMs += (end - start) / speed;
  }
  return snap ? storyMs : null;
}

const AUTO_CAMERA = { maxZoom: 1.55, minTargetRatio: 0.16, wideRatio: 0.6, minZoom: 1.15, compactZoom: 1.25, marginPx: 24, leadMs: 900, holdMs: 1300, releaseMs: 900, mergeGapMs: 1200 };

function checkBox(box, label) {
  if (!isRect(box) || !(box.width > 0 && box.height > 0)) throw new Error(`${label} needs a box with finite x and y and positive width and height`);
  return box;
}

/** Compact controls punch in to compactZoom or more, wide targets and wide zones stay full frame. */
function framingZoom(box, viewport, opts, wideZones) {
  const { width: vw, height: vh } = viewport;
  const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2];
  if (box.width / vw >= opts.wideRatio || box.height / vh >= opts.wideRatio) return 1;
  if (wideZones.some((zone) => cx >= zone.x && cx <= zone.x + zone.width && cy >= zone.y && cy <= zone.y + zone.height)) return 1;
  // minTargetRatio is how much of the frame the target should span after zooming, by the square root of its area.
  const wanted = opts.minTargetRatio / Math.sqrt((box.width * box.height) / (vw * vh));
  const fit = Math.min(vw / (box.width + 2 * opts.marginPx), vh / (box.height + 2 * opts.marginPx));
  if (wanted < opts.minZoom) return 1;
  const zoom = Math.min(Math.max(wanted, opts.compactZoom), opts.maxZoom, fit);
  return zoom < opts.minZoom ? 1 : Math.round(zoom * 100) / 100;
}

/** Center on the target but keep the zoomed view inside the recording, so no edge ever shows past it. */
function cameraCenter(box, zoom, viewport) {
  const [halfW, halfH] = [viewport.width / (2 * zoom), viewport.height / (2 * zoom)];
  return {
    x: round1(clamp(box.x + box.width / 2, halfW, viewport.width - halfW)),
    y: round1(clamp(box.y + box.height / 2, halfH, viewport.height - halfH)),
  };
}

/**
 * Plan Cirro camera keyframes from focus actions in story time: [{ atMs, endMs, box, zoom, type }].
 * Cirro eases toward the next keyframe from the moment the previous one passes, so each keyframe closes a window:
 * the camera starts leadMs before a beat, holds holdMs after it, and releaseMs later rests wide again.
 * Beats within mergeGapMs share one framing when both fit, or pan from one to the next when they do not. A short
 * beat inside a longer shot pans over and back, so the longer shot keeps its tail.
 */
export function buildAutoCamera(actions, { viewport, storyEndMs, wideZones = [], ...options } = {}) {
  if (!viewport || ![viewport.width, viewport.height].every((n) => Number.isFinite(n) && n > 0)) throw new Error("buildAutoCamera needs a viewport with positive width and height");
  if (!Number.isFinite(storyEndMs) || storyEndMs <= 0) throw new Error("buildAutoCamera needs a positive storyEndMs");
  if (!Array.isArray(actions)) throw new Error("buildAutoCamera needs an actions array");
  const opts = { ...AUTO_CAMERA, ...defined(options) };
  assertNonNegative(opts);
  if (opts.maxZoom < 1) throw new Error("maxZoom must be at least 1");
  wideZones.forEach((zone, i) => checkBox(zone, `wideZones[${i}]`));
  const wide = { center: { x: round1(viewport.width / 2), y: round1(viewport.height / 2) }, zoom: 1 };

  const beats = actions
    .map((action, i) => {
      if (!Number.isFinite(action?.atMs)) throw new Error(`actions[${i}] needs a finite atMs`);
      if (action.endMs !== undefined && !Number.isFinite(action.endMs)) throw new Error(`actions[${i}].endMs must be finite`);
      assertZoom(action.zoom, `actions[${i}].zoom`);
      const box = checkBox(action.box, `actions[${i}]`);
      return { start: action.atMs - opts.leadMs, end: Math.max(action.atMs, action.endMs ?? action.atMs) + opts.holdMs, box, zoom: action.zoom ?? framingZoom(box, viewport, opts, wideZones), pinned: action.zoom !== undefined };
    })
    .sort((a, b) => a.start - b.start);

  const shots = [];
  for (const beat of beats) {
    const prev = shots.at(-1);
    const near = Boolean(prev) && beat.start - prev.end <= opts.mergeGapMs;
    if (near && prev.zoom > 1 && beat.zoom > 1 && !prev.pinned && !beat.pinned) {
      const box = unionBox(prev.box, beat.box);
      const zoom = Math.min(prev.zoom, beat.zoom, framingZoom(box, viewport, opts, wideZones));
      if (zoom > 1) {
        Object.assign(prev, { box, zoom, end: Math.max(prev.end, beat.end) });
        continue;
      }
    }
    shots.push({ ...beat, joined: near });
  }

  // Piecewise target windows: a state is the camera's goal from window.from until window.to.
  const windows = [];
  let cursor = 0;
  for (const shot of shots) {
    const state = shot.zoom > 1 ? { center: cameraCenter(shot.box, shot.zoom, viewport), zoom: shot.zoom } : wide;
    const prev = windows.at(-1);
    if (shot.joined && prev) {
      const tail = prev.to > shot.end ? { to: prev.to, state: prev.state } : null;
      // Two shots starting together would leave the first a 1 ms keyframe snap, so the later one takes its slot.
      const replaces = shot.start <= prev.from + 1;
      const from = replaces ? prev.from : shot.start;
      if (replaces) windows.pop();
      else prev.to = from;
      windows.push({ from, to: Math.max(shot.end, from + 1), state });
      if (tail) windows.push({ from: windows.at(-1).to, to: tail.to, state: tail.state });
    } else {
      const from = Math.max(shot.start, cursor);
      if (from > cursor) windows.push({ from: cursor, to: from, state: wide });
      windows.push({ from, to: Math.max(shot.end, from + 1), state });
    }
    cursor = windows.at(-1).to;
  }
  if (windows.length) windows.push({ from: cursor, to: cursor + opts.releaseMs, state: wide });

  const camera = [{ at_ms: 0, ...wide }];
  const last = Math.floor(storyEndMs) - 1;
  for (const { to, state } of windows) {
    const atMs = clamp(Math.round(to), 0, last);
    if (atMs > camera.at(-1).at_ms) camera.push({ at_ms: atMs, center: state.center, zoom: state.zoom });
  }
  const same = (a, b) => a.zoom === b.zoom && a.center.x === b.center.x && a.center.y === b.center.y;
  while (camera.length > 1 && same(camera.at(-1), camera.at(-2))) camera.pop();
  return camera;
}

/** One realistic stand-in per kind of sensitive text, so a redacted take still reads like a real product. */
export const REDACTION_PLACEHOLDERS = deepFreeze({
  email: "alex@example.com",
  phone: "+1 (555) 010-0199",
  price: "$42.00",
  key: "sk_example_00000000",
  card: "4242 •••• •••• 4242",
  id: "ID-000000",
  ip: "192.0.2.10",
  path: "~/workspace",
  text: "Sample value",
});

/**
 * Build a function that swaps sensitive text for placeholders. It runs in Node and, serialized, inside the page, so
 * it closes over nothing. One alternation in one pass keeps replacements from cascading into each other, and every
 * default placeholder maps to itself, so running it twice changes nothing. Dates, versions, sizes like 1280x800 and
 * bare space-separated numbers stay as they are.
 */
function piiReplacer(placeholders) {
  const pattern = new RegExp(
    [
      /(?<pem>-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$))/,
      /(?<auth>(?<scheme>\bAuthorization:\s*(?:[A-Za-z]+\s+)?|\bBearer\s+|\bBasic\s+(?=[A-Za-z0-9+/]*[\d+/=]))[\w.~+/-]{8,}=*)/,
      /(?<key>\b(?:(?:sk|pk|rk)[-_](?=[\w-]*\d)[\w-]{12,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,}|(?:AKIA|ASIA)[0-9A-Z]{16}|AIza[\w-]{30,}|glpat-[\w-]{16,}|npm_[A-Za-z0-9]{30,}|xox[abprs]-[A-Za-z0-9-]{10,}|xapp-[A-Za-z0-9-]{10,}|eyJ[\w-]{8,}\.[\w-]{8,}(?:\.[\w-]+)?)(?![\w-]))/,
      /(?<email>\b[\w.%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b)/,
      /(?<uuid>\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b)/,
      /(?<ssn>\b\d{3}-\d{2}-\d{4}\b)/,
      /(?<ip>(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?!\.?\d))/,
      /(?<price>(?:[$€£¥₹₺]|\b(?:USD|EUR|GBP|JPY|INR|TRY|CAD|AUD|CHF)\s?)\d{1,3}(?:[,\s]?\d{3})*(?:[.,]\d{1,2})?(?!\d)|\b\d{1,3}(?:,?\d{3})*(?:\.\d{1,2})?\s?(?:USD|EUR|GBP|JPY|INR|TRY|CAD|AUD|CHF|€|£)(?![A-Za-z]))/,
      /(?<international>\+\d{7,15}\b)/,
      /(?<card>\b\d(?:[ -]?\d){12,18}\b)/,
      /(?<digits>\b\d{9,12}\b)/,
      /(?<phone>(?<![\w$€£¥₹₺.,+-])(?:\+\d{1,3}[ .-]?)?(?:\(\d{1,4}\)[ .-]?)?\d{2,4}(?:[ .-]\d{2,5}){1,4}(?![\w]|[.,]\d))/,
      /(?<path>(?<![\w.~-])\/(?:Users|home)\/(?!Shared\b)(?:[^/\s:"'`<>]+(?: [^/\s:"'`<>]+)*(?=\/)|[^/\s:"'`<>]+)|\b[A-Za-z]:\\Users\\[^\\\s"'<>]+)/,
    ]
      .map((rule) => rule.source)
      .join("|"),
    "g",
  );
  const luhn = (digits) => {
    let sum = 0;
    for (let i = 0; i < digits.length; i++) {
      let d = digits.charCodeAt(digits.length - 1 - i) - 48;
      if (i % 2) d = d * 2 > 9 ? d * 2 - 9 : d * 2;
      sum += d;
    }
    return sum % 10 === 0;
  };
  // A phone needs 7 to 15 digits and a +, parentheses, or dash or dot separators, and never reads as a date.
  const isPhone = (text) =>
    /^(?:\D*\d){7,15}\D*$/.test(text) && (/[+(]/.test(text) || /\d[-.]\d/.test(text)) && !/^\d{4}([-./])\d{1,2}\1\d{1,2}$|^\d{1,2}([-./])\d{1,2}\2\d{2,4}$/.test(text);
  const swap = (match, ...rest) => {
    const g = rest.at(-1);
    if (g.pem || g.key) return placeholders.key;
    if (g.auth) return g.scheme + placeholders.key;
    if (g.email) return placeholders.email;
    if (g.uuid || g.ssn || g.digits) return placeholders.id;
    if (g.ip) return placeholders.ip;
    if (g.price) return placeholders.price;
    if (g.card) return luhn(match.replace(/\D/g, "")) ? placeholders.card : placeholders.id;
    if (g.international) return placeholders.phone;
    if (g.phone) return isPhone(match) ? placeholders.phone : match;
    return placeholders.path;
  };
  return (text) => text.replace(pattern, swap);
}

/** Merge custom placeholders over the defaults after checking every type and value. */
function placeholderMap(custom = {}) {
  if (!isPlainObject(custom)) throw new Error("Custom placeholders must be an object keyed by REDACTION_PLACEHOLDERS type");
  for (const [type, value] of Object.entries(custom)) {
    if (!Object.hasOwn(REDACTION_PLACEHOLDERS, type)) throw new Error(`Unknown placeholder type "${type}": use ${Object.keys(REDACTION_PLACEHOLDERS).join(", ")}`);
    if (typeof value !== "string" || !value.trim()) throw new Error(`The ${type} placeholder must be a non-empty string`);
  }
  return { ...REDACTION_PLACEHOLDERS, ...custom };
}

/**
 * Swap emails, phone numbers, prices, API keys and tokens, card numbers, personal IDs and UUIDs, IPv4 addresses and
 * home directories in text for the matching REDACTION_PLACEHOLDERS value. custom overrides placeholders by type.
 */
export const replacePiiText = (text, custom) => piiReplacer(placeholderMap(custom))(String(text ?? ""));

/**
 * Runs in the page. Rewrite text, field values and field placeholders that fall under a rule, or that hold PII when
 * pii is on, then keep doing so on every DOM change. A MutationObserver callback runs before the next paint, so a
 * frame never shows the original. Later calls add rules to the one installed runtime.
 */
function redactionRuntime(makeReplacer, config) {
  let state = window.__cirroRedact;
  if (!state) {
    const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "TEXTAREA"]);
    const TEXT_FIELDS = new Set(["text", "email", "tel", "url", "search"]);
    const replacers = new WeakMap();
    const replacerFor = (placeholders) => {
      if (!replacers.has(placeholders)) replacers.set(placeholders, makeReplacer(placeholders));
      return replacers.get(placeholders);
    };
    // What the runtime last wrote, so its own writes and unchanged text cost one comparison.
    const filled = new WeakMap();
    const fieldWrites = new WeakMap();
    state = window.__cirroRedact = { rules: new Map(), pii: null };
    const ruleFor = (el) => {
      for (const rule of state.rules.values()) {
        const hit = el.closest(rule.selector);
        if (hit) return { el: hit, rule };
      }
      return null;
    };
    const placeholderFor = (el, rule, text) => {
      if (rule.fixed !== null) return rule.fixed;
      const kind = el.getAttribute("data-redact");
      if (kind && Object.hasOwn(rule.placeholders, kind)) return rule.placeholders[kind];
      const replaced = replacerFor(rule.placeholders)(text);
      return replaced !== text || Object.values(rule.placeholders).includes(text) ? replaced : rule.placeholders.text;
    };
    // A rule element keeps one placeholder in its first text node, so nested markup cannot repeat it.
    const fill = (el, rule) => {
      const nodes = [];
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) if (node.data.trim() && !SKIP.has(node.parentElement?.tagName)) nodes.push(node);
      const text = nodes.map((node) => node.data).join("");
      if (!nodes.length || filled.get(el) === text) return;
      const next = placeholderFor(el, rule, text);
      nodes.forEach((node, i) => {
        const value = i ? "" : next;
        if (node.data !== value) node.data = value;
      });
      filled.set(el, next);
    };
    const fields = new Set();
    const field = (el) => {
      if (!(el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && TEXT_FIELDS.has(el.type)))) return;
      const owner = ruleFor(el);
      if (!owner && !state.pii) return;
      fields.add(el);
      const last = fieldWrites.get(el);
      const memo = last && last.rule === owner?.rule ? last : { rule: owner?.rule };
      for (const prop of ["value", "placeholder"]) {
        const value = el[prop];
        if (!value || memo[prop] === value) continue;
        const next = owner ? placeholderFor(owner.el, owner.rule, value) : replacerFor(state.pii)(value);
        memo[prop] = next;
        if (next !== value) el[prop] = next;
      }
      fieldWrites.set(el, memo);
    };
    const pending = new Map();
    const visitText = (node) => {
      const parent = node.parentElement;
      if (!parent || SKIP.has(parent.tagName)) return;
      const owner = ruleFor(parent);
      if (owner) return pending.set(owner.el, owner.rule);
      if (!state.pii) return;
      const next = replacerFor(state.pii)(node.data);
      if (next !== node.data) node.data = next;
    };
    const visit = (root) => {
      if (root.nodeType === Node.TEXT_NODE) return visitText(root);
      if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) return;
      if (root.nodeType === Node.ELEMENT_NODE) field(root);
      root.querySelectorAll("input, textarea").forEach(field);
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) visitText(node);
    };
    const flush = () => {
      pending.forEach((rule, el) => fill(el, rule));
      pending.clear();
    };
    state.visit = () => {
      visit(document);
      flush();
    };
    // Setting a field's value in JavaScript fires neither input events nor attribute mutations.
    state.refresh = () => {
      for (const el of fields) {
        if (el.isConnected) field(el);
        else fields.delete(el);
      }
      state.tick = requestAnimationFrame(state.refresh);
    };
    state.onInput = (event) => event.target instanceof Element && field(event.target);
    state.observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === "characterData") visitText(record.target);
        else if (record.type === "attributes") visit(record.target);
        else record.addedNodes.forEach(visit);
      }
      flush();
    });
  }
  for (const rule of config.rules) state.rules.set(rule.key, rule);
  if (config.pii) state.pii = config.pii;
  // Observing and listening again is harmless, and it reattaches both after setContent rewrites the document.
  state.observer.observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["class", "id", "type", "value", "placeholder", "data-redact", "data-cirro-placeholder"] });
  window.addEventListener("input", state.onInput);
  window.addEventListener("change", state.onInput);
  state.visit();
  cancelAnimationFrame(state.tick);
  state.refresh();
}

const redactionScript = (config) => `(${redactionRuntime})(${piiReplacer}, ${JSON.stringify(config)})`;
// Text replacement cannot touch pixels, so raster media under a placeholder target is masked instead.
const RASTER = "canvas, img, video, picture, iframe, object, embed, input[type=number], input[type=date], input[type=time], input[type=month], input[type=week], input[type=datetime-local], select";
const rasterOf = (selector) => `:is(${selector}):is(${RASTER}), :is(${selector}) :is(${RASTER})`;

/** Resolve redact's placeholder option: a string, { type }, or a map of custom placeholders by type. */
function placeholderRule(placeholder) {
  if (placeholder === undefined) return { fixed: null, placeholders: REDACTION_PLACEHOLDERS };
  if (typeof placeholder === "string") {
    if (!placeholder.trim()) throw new Error("A placeholder string must not be empty");
    return { fixed: placeholder, placeholders: REDACTION_PLACEHOLDERS };
  }
  if (isPlainObject(placeholder) && Object.hasOwn(placeholder, "type")) {
    if (!Object.hasOwn(REDACTION_PLACEHOLDERS, placeholder.type)) throw new Error(`Unknown placeholder type ${JSON.stringify(placeholder.type)}: use ${Object.keys(REDACTION_PLACEHOLDERS).join(", ")}`);
    return { fixed: REDACTION_PLACEHOLDERS[placeholder.type], placeholders: REDACTION_PLACEHOLDERS };
  }
  return { fixed: null, placeholders: placeholderMap(placeholder) };
}

/** Every option finishAndRender, wrapNativeRecording and recordHtmlDemo read, in one list so forwarding cannot drift. */
const RENDER_KEYS = ["cirroPath", "ffmpegPath", "outDir", "name", "preset", "autoZoom", "camera", "stage", "formats", "gifOptions", "contactSheet", "audio", "platform", "edit", "sampleFrames", "keepFrames", "renderWidth", "renderHeight", "fps", "coverMs", "cursor"];
// Working files in outDir, so an output named after one would be overwritten or deleted with it.
const RESERVED_NAMES = ["source", "render", "stage", "screenplay", "poster-frame", "concat", "frames", "samples"];

/** The executable Cirro Setup caches for this host, at the release its lock pins. */
function cachedCirro() {
  const lock = new URL("../../cirro-setup/cirro-release.lock", import.meta.url);
  if (!existsSync(lock)) throw new Error("The Cirro Setup skill is not installed beside this one, so pass cirroPath");
  const [release] = readFileSync(lock, "utf8").split(/\s/);
  const platform = hostPlatform();
  const cache = {
    linux: process.env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache"),
    macos: path.join(os.homedir(), "Library", "Caches"),
    windows: process.env.LOCALAPPDATA,
  }[platform];
  // Setup picks the build for the hardware, so an x64 Node on an ARM machine finds the arm64 one.
  const files = [process.arch, "arm64"].map((arch) => path.join(cache, "ccs-capture", release, `cirro-${platform}-${arch}`, platform === "windows" ? "cirro.exe" : "cirro"));
  const file = files.find((candidate) => existsSync(candidate));
  if (!file) throw new Error(`Cirro is not at ${files[0]}: follow the Cirro Setup skill, or pass cirroPath`);
  return file;
}

/** Validate and merge render options with the preset before any capture stops or any process starts. */
function resolveJob(options, defaults = {}) {
  const { ffmpegPath = "ffmpeg", outDir, name, preset = defaults.preset, autoZoom, camera, stage, formats, gifOptions, contactSheet, audio, platform, edit = {}, sampleFrames, keepFrames = false, renderWidth, renderHeight, fps, coverMs } = options;
  if (typeof outDir !== "string" || !outDir) throw new Error("A render needs a non-empty outDir");
  if (typeof name !== "string" || !name || name === "." || name === ".." || RESERVED_NAMES.includes(name) || /[\\/\0]/.test(name)) {
    throw new Error(`Invalid name ${JSON.stringify(name)}: use one plain file name other than ${RESERVED_NAMES.join(", ")}`);
  }
  const cirroPath = options.cirroPath || cachedCirro();
  const cfg = resolvePreset(preset);
  const cursor = options.cursor ?? cfg.cursor ?? "auto";
  if (!["auto", "always", "hidden"].includes(cursor)) throw new Error("cursor must be auto, always or hidden");
  const formatList = formats ?? cfg.formats;
  if (!Array.isArray(formatList) || !formatList.length || formatList.some((format) => !FORMATS.includes(format)) || new Set(formatList).size !== formatList.length) {
    throw new Error(`formats must be a non-empty list drawn from ${FORMATS.join(", ")}`);
  }
  for (const [label, value] of Object.entries({ stage, autoZoom, contactSheet })) {
    if (value !== undefined && typeof value !== "boolean" && !isPlainObject(value)) throw new Error(`${label} must be true, false or an options object`);
  }
  const fpsValue = fps ?? cfg.fps;
  if (!(Number.isInteger(fpsValue) && fpsValue >= 1 && fpsValue <= 120)) throw new Error("fps must be an integer from 1 to 120");
  for (const [label, n] of Object.entries({ renderWidth, renderHeight })) {
    if (n !== undefined && !(Number.isInteger(n) && n >= 16 && n <= 7680)) throw new Error(`${label} must be an integer from 16 to 7680`);
  }
  const stageOptions = stage === false || (stage === undefined && !cfg.stage) ? null : { ...(cfg.stage || {}), ...(isPlainObject(stage) ? defined(stage) : {}) };
  if (stageOptions) validateStageOptions({ fps: fpsValue, ...stageOptions });
  const zoomOptions = autoZoom === false || (autoZoom === undefined && !cfg.autoZoom) ? null : { ...(cfg.autoZoom || {}), ...(isPlainObject(autoZoom) ? defined(autoZoom) : {}) };
  if (camera !== undefined) {
    if (!Array.isArray(camera)) throw new Error("camera must be an array of { at_ms, center, zoom } keyframes");
    camera.forEach((keyframe, i) => {
      if (!Number.isFinite(keyframe?.at_ms) || !(Number.isFinite(keyframe.zoom) && keyframe.zoom >= 1) || ![keyframe.center?.x, keyframe.center?.y].every(Number.isFinite)) {
        throw new Error(`camera[${i}] needs a finite at_ms, a center point and a zoom of at least 1`);
      }
    });
  }
  if (!isPlainObject(edit)) throw new Error("edit must be an object of Cirro edit fields");
  if (edit.clips !== undefined && !(Array.isArray(edit.clips) && edit.clips.length)) throw new Error("edit.clips must be a non-empty array");
  if (platform !== undefined) assertPlatform(platform);
  const track = typeof audio === "number" ? { source_track: audio } : audio;
  if (track !== undefined && !(Number.isInteger(track?.source_track) && track.source_track >= 0)) throw new Error("audio must be a track index or { source_track }");
  if (coverMs !== undefined) assertNonNegative({ coverMs });
  if (gifOptions !== undefined && !isPlainObject(gifOptions)) throw new Error("gifOptions must be an object");
  const gif = { ...cfg.gif, ...defined(gifOptions) };
  // The GIF argument builder checks fps, width, maxColors and the trim window without running anything.
  buildGifPasses({ input: "in", output: "out", palette: "palette", ...gif });
  const sheetValue = contactSheet ?? cfg.contactSheet;
  const sheet = sheetValue ? (isPlainObject(sheetValue) ? { ...sheetValue } : {}) : null;
  if (sheet) {
    if (sheet.maxFrames !== undefined && !(Number.isInteger(sheet.maxFrames) && sheet.maxFrames >= 1 && sheet.maxFrames <= 60)) throw new Error("contactSheet.maxFrames must be an integer from 1 to 60");
    if (sheet.columns !== undefined && !(Number.isInteger(sheet.columns) && sheet.columns >= 1 && sheet.columns <= 24)) throw new Error("contactSheet.columns must be an integer from 1 to 24");
    if (sheet.cellWidth !== undefined && !(Number.isInteger(sheet.cellWidth) && sheet.cellWidth >= 16 && sheet.cellWidth <= 3840)) throw new Error("contactSheet.cellWidth must be an integer from 16 to 3840");
    if (sheet.theme !== undefined) validateStageOptions({ theme: sheet.theme });
  }
  return {
    cirroPath,
    ffmpegPath,
    browser: options.browser ?? defaults.browser,
    outDir,
    name,
    cursor,
    formats: formatList,
    stage: stageOptions,
    autoZoom: zoomOptions,
    camera,
    gif,
    contactSheet: sheet,
    audio: track,
    platform,
    edit,
    sampleFrames: sampleFrames ?? cfg.sampleFrames,
    keepFrames,
    renderWidth,
    renderHeight,
    fps: fpsValue,
    coverMs,
  };
}

/** Pick the contact-sheet moments: every labeled beat, zoom and reveal, with near duplicates folded together. */
function sampleMoments(events, camera, storyActions, toStory, storyEnd, maxFrames) {
  const sorted = [
    ...events.filter((event) => SAMPLE_LABELS[event.type]).map((event) => ({ atMs: Math.round(toStory(event.source_ms)), label: event.label ?? describeEvent(event) })),
    ...camera.filter((keyframe) => keyframe.zoom > 1).map((keyframe) => ({ atMs: keyframe.at_ms, label: `Zoom ${keyframe.zoom}x` })),
    ...storyActions
      .filter((action) => action.endMs !== undefined && action.endMs - action.atMs >= 500)
      .map((action) => ({ atMs: Math.round(action.endMs - 150), label: "After reveal" })),
  ]
    .map((moment) => ({ ...moment, atMs: clamp(moment.atMs, 0, storyEnd - 1) }))
    .sort((a, b) => a.atMs - b.atMs);
  // Compare against the last kept moment, so a run of close beats still keeps one every 250 ms.
  const moments = [];
  for (const moment of sorted) if (!moments.length || moment.atMs - moments.at(-1).atMs >= 250) moments.push(moment);
  if (moments.length <= maxFrames) return moments;
  if (maxFrames === 1) return [moments[0]];
  return Array.from({ length: maxFrames }, (_, i) => moments[Math.round((i * (moments.length - 1)) / (maxFrames - 1))]);
}

/** The poster frame: the tightest zoom the camera settles on, else just after the last beat, else the middle. */
function autoCoverMs(camera, actions, storyEnd) {
  const zoomed = camera.filter((keyframe) => keyframe.zoom > 1);
  if (zoomed.length) return zoomed.reduce((best, keyframe) => (keyframe.zoom >= best.zoom ? keyframe : best)).at_ms;
  const lastBeat = actions.filter((action) => action.type !== "scroll").at(-1);
  return lastBeat ? (lastBeat.endMs ?? lastBeat.atMs) + 600 : storyEnd / 2;
}

const describeEvent = (event) => (event.type === "shortcut" ? `Shortcut ${[...(event.modifiers ?? []), event.key].join("+")}` : SAMPLE_LABELS[event.type]);

// Cirro prepends one cover frame. The remaining frames follow the edited story clock.
export function cursorOpacity(events, clips, storyEnd, fps, coverMs = 0) {
  const fadeIn = 100, idle = 700, fadeOut = 180;
  const spans = [];
  let previous;
  for (const event of events) {
    const point = event.position ?? event.to;
    if (!point) continue;
    const at = sourceToStoryMs(event.source_ms, clips, false);
    if (at === null) continue;
    if (event.type === "move" && point.x === previous?.x && point.y === previous?.y) continue;
    previous = point;
    const last = spans.at(-1);
    // Keep the pointer steady through a short pause instead of blinking between actions.
    if (last && at - last.end < 1050) last.end = at;
    else spans.push({ start: at, end: at });
  }
  const alpha = Buffer.alloc(Math.ceil(storyEnd * fps / 1000) + 1);
  for (const { start, end } of spans) {
    const fadeEnd = end + idle + fadeOut;
    const first = Math.max(0, Math.floor((start - fadeIn) * fps / 1000));
    for (let i = first; i + 1 < alpha.length; i++) {
      const ms = i * 1000 / fps;
      if (ms >= fadeEnd) break;
      const level = Math.min((ms - start + fadeIn) / fadeIn, (fadeEnd - ms) / fadeOut);
      alpha[i + 1] = Math.round(255 * easeInOut(clamp(level, 0, 1)));
    }
  }
  alpha[0] = alpha[1 + Math.floor(coverMs * fps / 1000)];
  return alpha;
}

/**
 * Name each caption drawn over the control or the list row a beat acts on, since that is where the viewer looks. Cirro
 * draws a caption as one centered line in render pixels, 62 px tall and 32 px above the bottom edge, about 15.5 px a
 * character plus padding.
 */
function coveringCaptions(captions, actions, camera, dimensions, render) {
  const found = new Set();
  for (const { atMs, endMs, type, target } of actions.flatMap(({ targets = [], ...action }) => targets.map((target) => ({ ...action, target })))) {
    // The camera eases toward the next keyframe, so that one frames the beat.
    const { center, zoom } = camera.find((keyframe) => keyframe.at_ms >= atMs) ?? camera.at(-1) ?? { center: { x: dimensions.width / 2, y: dimensions.height / 2 }, zoom: 1 };
    const [scaleX, scaleY] = [(zoom * render.width) / dimensions.width, (zoom * render.height) / dimensions.height];
    const left = (target.x - center.x) * scaleX + render.width / 2;
    const top = (target.y - center.y) * scaleY + render.height / 2;
    const [width, height] = [target.width * scaleX, target.height * scaleY];
    for (const { start_ms, end_ms, text } of captions) {
      if (start_ms > (type === "type" ? endMs : atMs) || end_ms <= atMs) continue;
      const half = (56 + 15.5 * text.length) / 2;
      const coveredX = Math.min(left + width, render.width / 2 + half) - Math.max(left, render.width / 2 - half);
      const coveredY = Math.min(top + height, render.height - 32) - Math.max(top, render.height - 94);
      // A sliver over a large target such as a canvas hides nothing.
      if (coveredX > 0 && coveredY > 0 && coveredX * coveredY >= 0.2 * width * height) {
        found.add(`The caption ${JSON.stringify(text)} covers the ${type} target at ${Math.round(atMs)} ms: let it end before the beat, or start it after`);
      }
    }
  }
  return found;
}

/** Shared by finishAndRender and wrapNativeRecording: screenplay, Cirro render, studio stage and every export. */
async function renderOutputs(job, { rootDir, recordingPath, dimensions, sourceEndMs, platform, events, actions = [], captions = [], highlights = [], redactions = [], speedSegments = [], wideZones = [], frames }) {
  const { cirroPath, ffmpegPath, browser, name, edit } = job;
  const [screenplayPath, renderPath, posterFrame, stagePath, stageDir, samplesDir] = ["screenplay.json", "render.webm", "poster-frame.png", "stage.mp4", ".stage", "samples"].map((file) => path.join(rootDir, file));
  const output = (suffix) => path.join(rootDir, `${name}${suffix}`);
  if (edit.clips && speedSegments.length) throw new Error("Use fastForward or pass edit.clips, not both");
  const clips = edit.clips ?? buildFastForwardClips(speedSegments, sourceEndMs);
  if (job.audio && (clips[0].start_ms !== 0 || clips.some((clip, i) => (clip.speed ?? 1) !== 1 || (i > 0 && clip.start_ms !== clips[i - 1].end_ms)))) {
    throw new Error("Audio needs contiguous clips at speed 1 from the first frame, so drop fastForward or audio");
  }
  const storyEnd = Math.floor(clips.reduce((sum, clip) => sum + (clip.end_ms - clip.start_ms) / (clip.speed ?? 1), 0));
  if (!(storyEnd > 0)) throw new Error(`The edit has no usable story duration (${storyEnd} ms)`);
  const toStory = (sourceMs) => sourceToStoryMs(clamp(sourceMs, 0, sourceEndMs), clips);
  const clampStory = (ms) => clamp(Math.round(ms), 0, storyEnd - 1);
  const span = ({ startMs, endMs }, fields, padMs = 0) => {
    const start = Math.max(0, Math.floor(toStory(startMs)) - padMs);
    const end = Math.min(storyEnd, Math.ceil(toStory(endMs)) + padMs);
    return end > start ? { start_ms: start, end_ms: end, ...fields } : null;
  };
  const merged = (authored, recorded) => {
    const all = [...(authored ?? []), ...recorded.filter(Boolean)];
    return all.length ? all : undefined;
  };

  const sourceEvents = events.map((event) => ({ ...event, source_ms: clamp(Math.round(event.source_ms), 0, sourceEndMs - 1) })).sort((a, b) => a.source_ms - b.source_ms);
  // A shortcut may name its own platform for its key glyphs, and the screenplay holds one, so all of them must agree.
  const shortcutPlatforms = [...new Set(sourceEvents.filter((event) => event.type === "shortcut").map((event) => event.platform ?? platform))];
  if (!job.platform && shortcutPlatforms.length > 1) throw new Error(`Shortcut events mix platforms (${shortcutPlatforms.join(", ")}): pass one platform to finishAndRender`);
  const recordingPlatform = job.platform ?? shortcutPlatforms[0];
  if (shortcutPlatforms.length && !recordingPlatform) throw new Error(`Shortcut events need a platform: ${PLATFORMS.join(", ")}`);
  const toStoryAction = (action) => ({ ...action, atMs: toStory(action.atMs), endMs: action.endMs === undefined ? undefined : toStory(action.endMs) });
  const storyActions = actions.map(toStoryAction).sort((a, b) => a.atMs - b.atMs);
  // toStory moves a beat that edit.clips cut to the next kept frame, where nobody sees it.
  const shownActions = actions.filter((action) => sourceToStoryMs(clamp(action.atMs, 0, sourceEndMs - 1), clips, false) !== null).map(toStoryAction);
  const camera = job.camera
    ? job.camera.map((keyframe) => ({ ...keyframe, at_ms: clampStory(keyframe.at_ms) }))
    : job.autoZoom
      ? buildAutoCamera(storyActions, { viewport: dimensions, storyEndMs: storyEnd, wideZones, ...job.autoZoom })
      : [];
  // Cirro inserts the cover before playback. Keep the settled poster out of the opening frame.
  const coverMs = clampStory(job.coverMs ?? 0);
  const screenplay = {
    version: 1,
    recording: {
      path: recordingPath,
      dimensions,
      platform: recordingPlatform,
      events: sourceEvents.map(({ label, box, zoom, platform: _platform, ...event }) => event),
    },
    edit: {
      clips,
      captions: merged(edit.captions, captions.map((caption) => span(caption, { text: caption.text }))),
      highlights: merged(edit.highlights, highlights.map((highlight) => span(highlight, { rect: highlight.rect }))),
      redactions: merged(edit.redactions, redactions.map((redaction) => span(redaction, { rect: redaction.rect }, REDACTION_GUARD_MS))),
      style: edit.style,
      crop: edit.crop,
      audio: job.audio,
      camera: camera.length ? camera : undefined,
      cover: { at_ms: coverMs },
    },
    // yuv420p needs even sides, so an odd render size rounds down a pixel.
    render: { width: evenFloor(job.renderWidth ?? dimensions.width), height: evenFloor(job.renderHeight ?? dimensions.height), fps: job.fps },
  };
  const journal = screenplay.recording.events;
  const clean = journal.filter((event) => !event.position && !event.to);
  const auto = job.cursor === "auto" && clean.length !== journal.length;
  const alpha = auto ? cursorOpacity(journal, clips, storyEnd, job.fps, coverMs) : null;
  const cleanPath = path.join(stageDir, "clean.json");
  const visible = alpha?.some(Boolean);
  const fade = visible && alpha.some((value) => value < 255);
  if (job.cursor === "hidden" || visible === false) screenplay.recording.events = clean;
  await fs.writeFile(screenplayPath, JSON.stringify(screenplay, null, 2));
  await run(cirroPath, ["validate", screenplayPath, "--json"]);

  // A warning keeps the take, since a flow that changed app data may not run twice.
  if (!edit.crop) for (const message of coveringCaptions(screenplay.edit.captions ?? [], shownActions, camera, dimensions, screenplay.render)) process.emitWarning(message, "CaptionWarning");

  const wants = new Set(job.formats);
  const needsVideo = ["mp4", "webm", "gif"].some((format) => wants.has(format));
  // One frame overlay serves the video and the poster, since both come out of the same render size.
  const stage = job.stage && { ffmpegPath, browser, fps: job.fps, ...job.stage, workDir: stageDir, frameCache: new Map() };
  const frame = async (atMs, file) => {
    const hide = fade && alpha[1 + Math.floor(atMs * job.fps / 1000)] < 128;
    await run(cirroPath, ["frame", hide ? cleanPath : screenplayPath, "--at-ms", String(atMs), "--output", file, "--json"]);
    return file;
  };
  const result = { screenplayPath, webm: undefined, mp4: undefined, gif: undefined, poster: undefined, contactSheet: undefined, samples: [], frames };

  const videos = async (cursorLayer) => {
    if (!needsVideo) return;
    let gifSource = renderPath;
    if (stage || cursorLayer) {
      const targets = [wants.has("mp4") && output(".mp4"), wants.has("webm") && output(".webm")].filter(Boolean);
      // A GIF-only take stages into a throwaway mp4, so it encodes fast instead of small.
      const draft = !targets.length;
      if (draft) targets.push(stagePath);
      if (stage) await applyStudioStage({ ...stage, input: renderPath, output: targets, videoDurationMs: storyEnd, draft, cursorLayer });
      else await exportCursorVideo({ ffmpegPath, input: renderPath, outputs: targets, cursorLayer, audio: Boolean(job.audio), draft });
      gifSource = targets[0];
    } else if (wants.has("mp4")) {
      await run(ffmpegPath, [...FFMPEG_HEAD, "-i", renderPath, ...VIDEO_ENCODERS[".mp4"](false), output(".mp4")]);
    }
    if (wants.has("gif")) result.gif = await exportGif({ ffmpegPath, input: gifSource, output: output(".gif"), ...job.gif });
    if (!stage && !cursorLayer && wants.has("webm")) await fs.rename(renderPath, output(".webm"));
    result.mp4 = wants.has("mp4") ? output(".mp4") : undefined;
    result.webm = wants.has("webm") ? output(".webm") : undefined;
  };
  const poster = async () => {
    if (!wants.has("poster")) return;
    try {
      await frame(clampStory(job.coverMs ?? autoCoverMs(camera, storyActions, storyEnd)), posterFrame);
      if (stage) await applyStudioStage({ ...stage, input: posterFrame, output: output("-poster.png"), intro: undefined, outro: undefined });
      else await fs.copyFile(posterFrame, output("-poster.png"));
    } finally {
      await fs.rm(posterFrame, { force: true });
    }
    result.poster = output("-poster.png");
  };
  const stills = async () => {
    if (!job.sampleFrames && !job.contactSheet) return;
    const moments = sampleMoments(sourceEvents, camera, storyActions, toStory, storyEnd, job.contactSheet?.maxFrames ?? 12);
    // A contact sheet of a beat-free recording falls back to six evenly spaced frames, one file per distinct time.
    const spread = Array.from({ length: 6 }, (_, i) => ({ atMs: clampStory(((i + 0.5) * storyEnd) / 6), label: `Frame ${i + 1}` }));
    const picks = (moments.length || !job.contactSheet ? moments : spread).filter((moment, i, all) => i === 0 || moment.atMs !== all[i - 1].atMs);
    if (!picks.length) return;
    await fs.mkdir(samplesDir, { recursive: true });
    result.samples = await mapLimit(picks, 3, (moment) => frame(moment.atMs, path.join(samplesDir, `at-${moment.atMs}.png`)));
    if (!job.contactSheet) return;
    const { maxFrames, ...sheet } = job.contactSheet;
    result.contactSheet = await exportContactSheet({
      ffmpegPath,
      browser,
      theme: job.stage?.theme ?? "slate",
      title: name,
      ...sheet,
      frames: picks.map((moment, i) => ({ path: result.samples[i], label: moment.label, atMs: moment.atMs })),
      output: output("-contact.png"),
    });
  };
  try {
    // A poster-only take needs single frames from the screenplay, so it skips the full render.
    let cursorLayer;
    if (fade) {
      await fs.mkdir(stageDir, { recursive: true });
      const recording = { ...screenplay.recording, path: path.resolve(rootDir, recordingPath), events: clean };
      await fs.writeFile(cleanPath, JSON.stringify({ ...screenplay, recording, edit: { ...screenplay.edit, audio: undefined } }));
      if (needsVideo) cursorLayer = await writeCursorLayer(stageDir, screenplay.render, alpha);
    }
    if (needsVideo) {
      const render = (script, file) => run(cirroPath, ["render", script, "--output", file, "--json"]);
      await Promise.all([render(screenplayPath, renderPath), cursorLayer && render(cleanPath, cursorLayer.video)]);
    }
    await Promise.all([videos(cursorLayer), poster(), stills()]);
  } finally {
    if (!job.keepFrames) await Promise.all([renderPath, stagePath, stageDir].map((file) => fs.rm(file, { recursive: true, force: true })));
  }
  return result;
}

/** Focus actions for native footage: an explicit box hint wins, else a compact box around the pointer. */
function nativeFocusActions(events, viewport) {
  const pointBox = ({ x, y }) => ({ x: x - 60, y: y - 24, width: 120, height: 48 });
  const actions = [];
  for (const event of [...events].sort((a, b) => a.source_ms - b.source_ms)) {
    const hint = { zoom: event.zoom, type: event.type };
    if (event.box) actions.push({ atMs: event.source_ms, box: event.box, ...hint });
    else if (event.type === "click" || event.type === "double_click") actions.push({ atMs: event.source_ms, box: pointBox(event.position), ...hint });
    else if (event.type === "drag") actions.push({ atMs: event.source_ms, box: unionBox(pointBox(event.from), pointBox(event.to)), ...hint });
    else if (event.type === "scroll") actions.push({ atMs: event.source_ms, box: { x: 0, y: 0, ...viewport }, zoom: 1, type: "scroll" });
    else if (event.type === "typing" && actions.length) actions.at(-1).endMs = Math.max(actions.at(-1).endMs ?? actions.at(-1).atMs, event.source_ms + 1200);
  }
  return actions;
}

/**
 * Wrap native footage, such as `cirro record --window ID --cursor hidden`, in the same screenplay, stage and exports.
 * It defaults to the pr preset. Pass browser for window chrome, slates and a labeled contact sheet, since the ffmpeg
 * fallback draws a plain frame. events are Cirro events in source time. A click, drag or typing event may carry box,
 * zoom and label hints, which steer the autoZoom camera and the contact sheet and never reach the screenplay.
 */
export async function wrapNativeRecording({ sourcePath, events = [], wideZones = [], ...options }) {
  const job = resolveJob({ ...options, preset: options.preset ?? "pr" });
  if (typeof sourcePath !== "string" || !sourcePath) throw new Error("wrapNativeRecording needs a sourcePath");
  if (!Array.isArray(events)) throw new Error("events must be an array of Cirro events");
  events.forEach((event, i) => {
    if (!EVENT_TYPES.includes(event?.type)) throw new Error(`events[${i}] has unknown type ${JSON.stringify(event?.type)}: use one of ${EVENT_TYPES.join(", ")}`);
    assertNonNegative({ [`events[${i}].source_ms`]: event.source_ms });
    const points = event.type === "drag" ? [event.from, event.to] : ["move", "click", "double_click", "scroll"].includes(event.type) ? [event.position] : [];
    if (!points.every(isPoint)) throw new Error(`events[${i}] needs finite, non-negative point coordinates`);
    if (event.box !== undefined) checkBox(event.box, `events[${i}]`);
  });
  wideZones.forEach((zone, i) => checkBox(zone, `wideZones[${i}]`));
  const recordingPath = path.resolve(sourcePath);
  await fs.access(recordingPath);
  const probe = JSON.parse((await run(job.cirroPath, ["inspect", recordingPath, "--json"])).stdout);
  const dimensions = { width: probe.width, height: probe.height };
  await fs.mkdir(job.outDir, { recursive: true });
  const rootDir = await fs.mkdtemp(path.resolve(job.outDir, job.name + "-"));
  return renderOutputs(job, {
    rootDir,
    recordingPath,
    dimensions,
    sourceEndMs: Math.floor(probe.duration_ms),
    platform: hostPlatform(),
    events: events.map(({ box, zoom, ...event }) => event),
    actions: nativeFocusActions(events, dimensions),
    wideZones,
  });
}

const tickerScript = ([a, b]) => {
  if (window.__cirroTick) return;
  let on = false;
  window.__cirroTick = setInterval(() => {
    let el = document.getElementById("__cirro-tick");
    if (!el && document.documentElement) {
      el = Object.assign(document.createElement("div"), { id: "__cirro-tick" });
      el.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;pointer-events:none;z-index:2147483647";
      document.documentElement.append(el);
    }
    if (el) el.style.backgroundColor = (on = !on) ? a : b;
  }, 33);
};

/** Read the viewport after two animation frames, so a resize has reached layout. Fonts do not matter here. */
const innerSize = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        const done = () => resolve({ width: innerWidth, height: innerHeight });
        const timer = setTimeout(done, 200);
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            clearTimeout(timer);
            done();
          }),
        );
      }),
  );

/** Smooth-scroll an element into view inside the page, then wait until its position stops changing. */
const smoothScrollInPage = (el, block) =>
  new Promise((resolve) => {
    el.scrollIntoView({ behavior: "smooth", block, inline: "nearest" });
    const started = performance.now();
    let last;
    let still = 0;
    const tick = () => {
      const rect = el.getBoundingClientRect();
      still = last && Math.hypot(rect.left - last.left, rect.top - last.top) < 0.5 ? still + 1 : 0;
      last = rect;
      if (still >= 4 || performance.now() - started > 2500) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

/**
 * Runs in the page. Count the visible words under root, then, unless countOnly, wait out its playing videos and
 * report how long they took plus how long its short animations still run. Looping animations count only inside a
 * scoped target, and slow ambient ones never do.
 */
const probeContent = async (root, o) => {
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
  // The box of a painted, on-screen element, or null.
  const shown = (el) => {
    if (!el?.getBoundingClientRect || el.id === "__cirro-tick") return null;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth && el.checkVisibility({ visibilityProperty: true }) ? r : null;
  };
  const visibleParents = new Map();
  const before = o.changedOnly && window.__cirroVisibleText;
  if (o.countOnly) window.__cirroVisibleText = new WeakMap();
  let words = 0;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!visibleParents.has(parent)) visibleParents.set(parent, Boolean(shown(parent)));
    if (!visibleParents.get(parent)) continue;
    if (o.countOnly) window.__cirroVisibleText.set(node, node.data);
    else if (!before || before.get(node) !== node.data) words += node.data.match(/\S+/g)?.length ?? 0;
  }
  if (o.countOnly) return;

  const deadline = performance.now() + o.budgetMs;
  const left = () => Math.max(0, deadline - performance.now());
  let animationMs = 0;
  for (const animation of o.scoped ? root.getAnimations({ subtree: true }) : document.getAnimations()) {
    const timing = animation.effect?.getComputedTiming();
    if (animation.playState !== "running" || !(timing?.duration > 0) || timing.duration > 20_000) continue;
    const box = shown(animation.effect.target);
    if (!box) continue;
    const rate = Math.abs(animation.playbackRate) || 1;
    // A finite animation holds for what is left of it. An infinite loop has an Infinity activeDuration, and holds for
    // one cycle only when it is a sizeable part of a scoped target.
    if (Number.isFinite(timing.activeDuration)) {
      const remaining = (timing.endTime - (timing.localTime ?? 0)) / rate;
      if (timing.activeDuration <= 20_000 && remaining <= o.maxAnimationMs) animationMs = Math.max(animationMs, remaining);
    } else if (o.scoped && timing.duration >= 600 && timing.duration <= 5500 && box.width >= 48 && box.height >= 48) {
      animationMs = Math.max(animationMs, timing.duration / rate);
    }
  }
  animationMs = Math.min(animationMs, left());

  // A playing video holds until it ends or loops back, so the viewer sees its cycle through, then settles briefly.
  const playCycle = async (video) => {
    const readyBy = performance.now() + Math.min(o.videoReadyTimeoutMs, left());
    // An autoplay video that just appeared starts a moment after it can play, so give it the same grace.
    while ((video.readyState < 2 || (video.paused && video.autoplay)) && performance.now() < readyBy) await pause(50);
    if (video.paused || video.ended || !(Number.isFinite(video.duration) && video.duration > 0.3)) return;
    const stopBy = performance.now() + Math.min(o.maxMediaMs, left());
    for (let last = video.currentTime; performance.now() < stopBy; last = video.currentTime) {
      await pause(50);
      if (video.ended || video.paused || video.currentTime < last - 0.15) break;
    }
    await pause(Math.min(o.settleMs, left()));
  };
  // A paused video without autoplay waits for a click that never comes, so it never holds the beat.
  const videos = [root, ...root.querySelectorAll("video")].filter((el) => el.tagName === "VIDEO" && !(el.paused && !el.autoplay) && shown(el));
  const started = performance.now();
  await Promise.all(videos.map(playCycle));
  return { words, mediaMs: videos.length ? Math.round(performance.now() - started) : 0, animationMs: Math.round(animationMs) };
};

/**
 * Open a recording session. autoRedact: "pii" (or true) swaps sensitive text across every page for realistic
 * placeholders and masks raster media marked [data-redact], while "mask" covers every [data-redact] element with an
 * opaque box. It stays off by default, so pages without secrets record untouched. storageState is Playwright's saved
 * sign-in, with cookies and localStorage.
 */
export async function createCdpCirroSession(browser, options = {}) {
  const sessionPreset = options.preset;
  const cfg = resolvePreset(sessionPreset);
  const { width = cfg.width, height = cfg.height, colorScheme = "light", reducedMotion = "no-preference", ticker = true, tickerColorA, tickerColorB, storageState, autoRedact = false, autoStart = true } = options;
  const sessionPlatform = assertPlatform(options.platform ?? hostPlatform());
  if (![false, true, "pii", "mask"].includes(autoRedact)) throw new Error('autoRedact must be false, true, "pii" or "mask"');
  const pacing = { ...cfg.pacing, ...defined(options.pacing) };
  const viewport = { width, height };
  const [colorA, colorB] = [tickerColorA, tickerColorB].map((color, i) => color ?? (colorScheme === "dark" ? ["#121212", "#131313"] : ["#f5f5f5", "#f4f4f4"])[i]);
  const context = await browser.newContext({ viewport: null, colorScheme, reducedMotion, storageState });
  const frames = [];
  const events = [];
  const actions = [];
  const wideZones = [];
  const captions = [];
  const highlights = [];
  const redactTargets = [];
  // Placeholder runtimes to rerun on the current document, and locators whose matches carry a placeholder marker.
  const redactionScripts = [];
  const markers = [];
  let placeholderIds = 0;
  const speedSegments = [];
  const first = Promise.withResolvers();
  let page;
  let starting;
  let cdp;
  let stopped = false;
  let sampler;
  let fastForwarding = false;
  let clockOffsetMs = 0;
  let last = { x: width / 2, y: height / 2 };

  const onFrame = ({ data, metadata, sessionId }) => {
    if (stopped) return;
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
    const jpeg = Buffer.from(data, "base64");
    if (!frames.length) {
      try {
        validateFrameParity(viewport, parseJpegDimensions(jpeg));
      } catch (error) {
        return first.reject(error);
      }
      first.resolve();
    }
    frames.push({ wallMs: metadata?.timestamp ? metadata.timestamp * 1000 - clockOffsetMs : Date.now(), jpeg });
  };

  // Read every match's box on its own, so one detached element keeps its last box instead of dropping the rest.
  async function boxesOf(locator, previous = []) {
    const settled = await Promise.allSettled((await locator.all()).map((one) => one.boundingBox({ timeout: 250 })));
    return settled.flatMap((outcome, i) => (outcome.status === "fulfilled" ? (outcome.value ? [outcome.value] : []) : previous[i] ? [previous[i]] : []));
  }
  // Redaction boxes come from live layout. A failed read, such as during navigation, keeps the last known boxes.
  async function sampleTarget(target, wallMs) {
    const previous = target.samples.at(-1)?.rects ?? [];
    const rects = await boxesOf(target.locator, previous).catch(() => previous);
    target.samples.push({ wallMs, rects });
  }
  const sampleAll = (wallMs) => Promise.all(redactTargets.filter((target) => target.locator).map((target) => sampleTarget(target, wallMs)));
  const markAll = () =>
    Promise.all(
      markers.map(({ locator, id }) =>
        locator
          .evaluateAll((els, mark) => {
            for (const el of els) {
              const ids = (el.getAttribute("data-cirro-placeholder") ?? "").split(" ").filter(Boolean);
              if (!ids.includes(mark)) el.setAttribute("data-cirro-placeholder", [...ids, mark].join(" "));
            }
          }, id)
          .catch(() => {}),
      ),
    );
  function startSampler() {
    sampler ??= (async () => {
      // Every caller sampled just before, so the loop waits first. It ends with the capture or the page.
      while (!stopped && !page.isClosed()) {
        await sleep(100);
        if (stopped || page.isClosed()) break;
        await Promise.all([sampleAll(Date.now()), markAll()]);
      }
    })();
  }

  async function stopCapture() {
    const final = !stopped && sampler;
    stopped = true;
    await sampler;
    if (final) await sampleAll(Date.now());
    cdp?.off("Page.screencastFrame", onFrame);
    await cdp?.send("Page.stopScreencast").catch(() => {});
    await page?.evaluate(() => clearInterval(window.__cirroTick)).catch(() => {});
  }

  try {
    if (ticker) await context.addInitScript(tickerScript, [colorA, colorB]);
    if (autoRedact === true || autoRedact === "pii") {
      const script = redactionScript({ pii: REDACTION_PLACEHOLDERS, rules: [{ key: "[data-redact]", selector: "[data-redact]", fixed: null, placeholders: REDACTION_PLACEHOLDERS }] });
      redactionScripts.push(script);
      await context.addInitScript(script);
    }
    page = await context.newPage();
    cdp = await context.newCDPSession(page);

    // Headed Chrome needs window calibration, while headless-shell has no window and takes a viewport override.
    let outer = { width, height };
    let windowed = true;
    let inner;
    for (let attempt = 0; attempt < 3; attempt++) {
      if (windowed) {
        await cdp
          .send("Browser.getWindowForTarget")
          .then(({ windowId }) => cdp.send("Browser.setWindowBounds", { windowId, bounds: { windowState: "normal", ...outer } }))
          .catch(() => {
            windowed = false;
          });
      }
      if (!windowed) await page.setViewportSize(viewport);
      inner = await innerSize(page);
      if (inner.width === width && inner.height === height) break;
      outer = { width: outer.width + width - inner.width, height: outer.height + height - inner.height };
    }
    if (inner.width !== width || inner.height !== height) throw new Error(`Window calibration failed: inner ${inner.width}x${inner.height}, wanted ${width}x${height}`);
  } catch (error) {
    await stopCapture();
    await context.close().catch(() => {});
    throw error;
  }

  /**
   * Start the screencast once, so every call shares one start. It waits for fonts and a fresh paint first, because
   * the screencast opens on the last composited frame. With autoStart: false, load the page before calling it, so
   * frame 0 shows content instead of a blank about:blank page. A failed start closes the session.
   */
  function startCapture() {
    starting ??= (async () => {
      // setContent rewrites the document without a navigation, so placeholder runtimes attach again here.
      for (const script of redactionScripts) await page.evaluate(script);
      await markAll();
      await page.evaluate(() => document.fonts.ready.then(() => true));
      await innerSize(page);
      // Frame timestamps come from the browser clock, so map them onto this process's clock through a round trip.
      const sentMs = Date.now();
      const browserMs = await page.evaluate(() => Date.now());
      clockOffsetMs = browserMs - (sentMs + Date.now()) / 2;

      if (ticker) await page.evaluate(tickerScript, [colorA, colorB]);
      if (autoRedact) {
        redactTargets.push({ locator: page.locator(autoRedact === "mask" ? "[data-redact]" : rasterOf("[data-redact]")), samples: [], pad: 6 });
        // Sample before frame 0, so an element that moves right away is still covered where it started.
        await sampleAll(Date.now());
      }
      cdp.on("Page.screencastFrame", onFrame);
      const onClose = () => first.reject(new Error("Page closed before the first screencast frame"));
      page.once("close", onClose);
      const timer = setTimeout(() => first.reject(new Error("No screencast frame arrived within 10 s")), 10_000);
      try {
        await Promise.all([cdp.send("Page.startScreencast", { format: "jpeg", quality: 90, maxWidth: width, maxHeight: height, everyNthFrame: 1 }), first.promise]);
      } finally {
        clearTimeout(timer);
        page.off("close", onClose);
      }
      if (redactTargets.some((target) => target.locator) || markers.length) startSampler();
    })().catch(async (error) => {
      await stopCapture();
      await context.close().catch(() => {});
      throw error;
    });
    return starting;
  }

  /** Register a focus region for the auto camera. wallMs and endWallMs are session.stamp() values. No caption may cover a box in targets. */
  function recordAction({ wallMs = Date.now(), endWallMs, box, targets, zoom, type = "focus" } = {}) {
    if (!Number.isFinite(wallMs)) throw new Error("recordAction needs a finite wallMs");
    if (endWallMs !== undefined && !(Number.isFinite(endWallMs) && endWallMs >= wallMs)) throw new Error("recordAction endWallMs must be finite and not before wallMs");
    assertZoom(zoom, "recordAction zoom");
    actions.push({ wallMs, endWallMs, box: { ...checkBox(box, "recordAction") }, targets, zoom, type });
  }

  /** Keep the auto camera wide whenever a beat lands inside rect, such as a full-width table. */
  function markWideZone(rect) {
    wideZones.push({ ...checkBox(rect, "markWideZone") });
  }

  const textLength = () => page.evaluate(() => document.body?.innerText.length ?? 0).catch(() => Number.MAX_SAFE_INTEGER);

  /** Hold after a beat. Adaptive pacing measures new text 300 ms after the beat unless dwellMs is explicit. */
  async function dwellFrom(beatMs, kind, { dwellMs, textBefore } = {}) {
    let holdMs = dwellMs;
    if (holdMs === undefined && pacing.adaptiveDwell) {
      let delta = 0;
      if (textBefore !== undefined) {
        await sleep(beatMs + 300 - Date.now());
        delta = Math.min(Math.abs((await textLength()) - textBefore), 100_000);
      }
      holdMs = computeAdaptiveDwell({ kind, textDeltaChars: delta });
    }
    await sleep(beatMs + (holdMs ?? pacing.dwellMs) - Date.now());
  }

  const scrollCenter = (locator) => locator.evaluate(smoothScrollInPage, "center");
  async function locate(locator, opts = {}) {
    if (opts.scroll !== false) {
      await scrollCenter(locator);
      if (opts.settleMs) await sleep(opts.settleMs);
    }
    // Clipped native inputs can report a box outside their clickable label.
    const box = await locator.evaluate?.((el) => {
      const rect = el.getBoundingClientRect();
      if (el.matches('input[type="checkbox"], input[type="radio"]')) {
        const hit = el.getRootNode().elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
        if (hit !== el && ![...el.labels].some((label) => label.contains(hit))) {
          throw new Error("Target the visible checkbox or radio control instead of its hidden input");
        }
      }
      // Playwright translates frame coordinates to the top-level viewport.
      if (window === window.top && rect.width && rect.height) return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    }) ?? await locator.boundingBox();
    if (!box) throw new Error("The target has no bounding box, so it is hidden or detached");
    const center = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
    if (center.x < 0 || center.x > width - 1 || center.y < 0 || center.y > height - 1) throw new Error(`Target center ${center.x},${center.y} is outside the ${width}x${height} viewport`);
    return { box, center };
  }
  async function locatePoint(target, opts) {
    if (typeof target?.boundingBox === "function") return locate(target, opts);
    if (!isPoint(target) || target.x > width - 1 || target.y > height - 1) throw new Error("The target must be a locator or an { x, y } point inside the viewport");
    const center = { x: Math.round(target.x), y: Math.round(target.y) };
    return { center, box: { x: center.x - 24, y: center.y - 24, width: 48, height: 48 } };
  }

  const toLocator = (target, label) => {
    if (typeof target === "string" && target.trim()) return page.locator(target).first();
    if (typeof target?.first === "function") return target.first();
    throw new Error(`${label} takes a CSS selector or a Playwright locator`);
  };
  // Compare text nodes inside the page so replacing a tab with equally long copy still earns reading time.
  const rememberVisibleText = () => page.locator(":root").evaluate(probeContent, { countOnly: true });

  /**
   * Hold until a viewer can take in what a beat revealed: a playing video's current cycle, short CSS and Web
   * Animations, and the new words at about 220 words per minute. target is a CSS selector or a Playwright locator
   * that scopes the check, or nothing for the whole viewport, where only words added since wordsBefore count. The
   * hold runs from sinceMs, a session.stamp() value that defaults to now, and never past maxTotalMs from it.
   */
  async function waitForContentReady(target, opts = {}) {
    const { sinceMs = Date.now(), wordsBefore, wpm = pacing.readingWpm ?? 220, minMs, maxTotalMs = 8000, maxMediaMs = 6500, maxAnimationMs = 5000, videoReadyTimeoutMs = 1500, settleMs = 350 } = opts;
    if (!Number.isFinite(sinceMs)) throw new Error("waitForContentReady sinceMs must be a finite stamp");
    assertNonNegative({ maxTotalMs, maxMediaMs, maxAnimationMs, videoReadyTimeoutMs, settleMs });
    const scoped = target !== undefined;
    const root = scoped ? toLocator(target, "waitForContentReady") : page.locator(":root");
    const args = { scoped, changedOnly: opts.changedOnly, budgetMs: Math.max(0, sinceMs + maxTotalMs - Date.now()), maxMediaMs, maxAnimationMs, videoReadyTimeoutMs, settleMs };
    const read = root.evaluate(probeContent, args, { timeout: 5000 });
    const probe = await (scoped ? read : read.catch(() => ({ words: 0, mediaMs: 0, animationMs: 0 })));
    const words = scoped || wordsBefore === undefined ? probe.words : Math.max(0, probe.words - wordsBefore);
    const readingMs = words ? computeReadingDwell({ words, wpm }) : 0;
    const holdMs = planContentWait({ readingMs, mediaMs: probe.mediaMs, animationMs: probe.animationMs, minMs, maxMediaMs, maxTotalMs });
    await sleep(sinceMs + holdMs - Date.now());
    return { ...probe, words, readingMs, holdMs };
  }

  // Shift the remaining path after a late input instead of firing several moves in a burst.
  async function playPointer(plan, kind, { label, button } = {}) {
    let delay = 0;
    for (const planned of plan) {
      await sleep(planned.wallMs + delay - Date.now());
      const wallMs = Date.now();
      delay = wallMs - planned.wallMs;
      const { x, y } = planned.position;
      if (planned.type === "click") {
        await (kind === "double_click" ? page.mouse.dblclick(x, y) : page.mouse.click(x, y, { button }));
        events.push({ type: kind, position: planned.position, wallMs, label });
      } else {
        await page.mouse.move(x, y);
        events.push({ ...planned, wallMs: Date.now() });
      }
    }
    return delay;
  }

  /**
   * One pointer beat on a locator or an { x, y } point. button: "right" opens a context menu. waitForContent (a selector, a locator or true for the viewport) holds through what the beat
   * revealed, and presets with waitForAnimations do so unless dwellMs is explicit. Passed together, dwellMs is the
   * floor of the content wait. focus widens the camera box to a selector or locator, such as the panel a tab opens,
   * so the auto camera frames it whole instead of cropping it.
   */
  async function choreograph(to, opts, kind) {
    const target = await locatePoint(to, opts);
    // A row's title is often the only button in it, while the viewer reads the whole row.
    const row = isPoint(to) ? [] : await boxesOf(to.locator('xpath=ancestor-or-self::*[self::li or self::tr or @role="listitem" or @role="row" or @role="option"][1]'));
    const pace = { ...pacing, ...defined(opts) };
    const waitFor = opts.waitForContent ?? Boolean(pacing.waitForAnimations && opts.dwellMs === undefined);
    const adaptive = waitFor === false && pacing.adaptiveDwell && opts.dwellMs === undefined;
    const textBefore = adaptive ? await textLength() : undefined;
    if (waitFor === true) await rememberVisibleText();
    const { events: plan, endMs } = buildClickChoreography({ ...pace, from: last, to: target.center, startMs: Date.now(), doClick: kind !== "hover" });
    const delay = await playPointer(plan, kind, opts);
    const beatMs = events.at(-2).wallMs;
    last = target.center;
    if (waitFor !== false) await waitForContentReady(waitFor === true ? undefined : waitFor, { sinceMs: beatMs, changedOnly: waitFor === true, minMs: opts.dwellMs });
    else if (adaptive) await dwellFrom(beatMs, kind, { textBefore });
    else await sleep(endMs + delay - Date.now());
    let box = target.box;
    if (opts.focus !== undefined) {
      const focusBox = await toLocator(opts.focus, "focus").boundingBox({ timeout: 2000 });
      if (!focusBox) throw new Error("The focus target has no bounding box, so it is hidden or detached");
      box = unionBox(box, focusBox);
    }
    recordAction({ wallMs: beatMs, endWallMs: Date.now(), box, targets: [target.box, ...row], zoom: opts.zoom, type: kind });
  }
  const moveAndClick = (target, opts = {}) => choreograph(target, opts, "click");
  const doubleClick = (target, opts = {}) => choreograph(target, opts, "double_click");
  // A fixed pacing hovers briefly, while adaptive and content-aware pacing measure the hold themselves.
  const hover = (target, opts = {}) => choreograph(target, pacing.adaptiveDwell || pacing.waitForAnimations ? opts : { dwellMs: 700, ...opts }, "hover");

  /**
   * Type like a person, one key at a time. The Cirro typing badge shows a character count by default, the text only
   * with showText, and nothing for protected input or any password or one-time-code field.
   */
  async function typeText(locator, text, opts = {}) {
    if (typeof text !== "string" || !text) throw new Error("typeText needs non-empty text");
    const { charDelayMs = pacing.charDelayMs, jitterMs = pacing.jitterMs, click = true, showText = false } = opts;
    assertNonNegative({ charDelayMs, jitterMs });
    if (click) await choreograph(locator, { ...opts, dwellMs: Math.min(pacing.dwellMs, 260), label: undefined }, "click");
    else await locator.focus();
    const secret =
      opts.protected === true ||
      (await locator.evaluate((el) => el.type === "password" || /password|one-time-code|cc-/.test(el.autocomplete ?? "") || el.closest("[data-redact]") !== null).catch(() => true));
    const display = secret ? { mode: "protected" } : showText ? { mode: "text", text } : { mode: "count", characters: [...text].length };
    const startMs = Date.now();
    events.push({ type: "typing", display, wallMs: startMs, label: opts.label });
    for (const char of text) {
      await page.keyboard.type(char);
      await sleep(charDelayMs + (Math.random() * 2 - 1) * jitterMs);
    }
    const endMs = Date.now();
    const box = await locator.boundingBox().catch(() => null);
    if (box) recordAction({ wallMs: startMs, endWallMs: endMs, box, targets: [box], zoom: opts.zoom, type: "type" });
    await dwellFrom(endMs, "type", { dwellMs: opts.dwellMs });
  }

  /**
   * Press a chord such as "Meta+K" or ["ControlOrMeta", "Shift", "P"] and show it as a Cirro shortcut badge.
   * opts.platform maps ControlOrMeta for this press alone, and every shortcut in one take must share a platform.
   */
  async function shortcut(keys, opts = {}) {
    const target = assertPlatform(opts.platform ?? sessionPlatform);
    const parts = (Array.isArray(keys) ? keys : typeof keys === "string" ? keys.split(/\+(?!$)/) : []).map((key) => (key === "ControlOrMeta" ? (target === "macos" ? "Meta" : "Control") : key));
    if (!parts.length || parts.some((key) => typeof key !== "string" || !key)) throw new Error(`Invalid shortcut ${JSON.stringify(keys)}: use "Meta+K" or ["Meta", "K"]`);
    const key = parts.at(-1);
    const textBefore = pacing.adaptiveDwell && opts.dwellMs === undefined ? await textLength() : undefined;
    const wallMs = Date.now();
    events.push({ type: "shortcut", key: key.length === 1 ? key.toUpperCase() : key, modifiers: parts.slice(0, -1), platform: target, wallMs, label: opts.label });
    await page.keyboard.press(parts.join("+"));
    await dwellFrom(wallMs, "shortcut", { dwellMs: opts.dwellMs, textBefore });
  }

  /** Glide to from, press, ease across to to, release. Each end is a locator or an { x, y } point. */
  async function drag(from, to, opts = {}) {
    const dragMs = opts.dragMs ?? 700;
    if (!Number.isFinite(dragMs) || dragMs < 100) throw new Error("dragMs must be at least 100");
    const a = await locatePoint(from, opts);
    const b = await locatePoint(to, { ...opts, scroll: false, settleMs: 0 });
    const pace = { ...pacing, ...defined(opts) };
    const { events: plan } = buildClickChoreography({ ...pace, from: last, to: a.center, startMs: Date.now(), doClick: false, hoverHoldMs: pace.preClickMs, dwellMs: 0 });
    await playPointer(plan);
    await page.mouse.down();
    const downMs = Date.now();
    // Release the button even when a move fails, or the page keeps a pressed pointer for the rest of the take.
    try {
      await playPointer(pointerMoves(a.center, b.center, downMs, dragMs, 16).slice(1));
    } finally {
      await page.mouse.up();
    }
    const upMs = Date.now();
    events.push({ type: "drag", from: a.center, to: b.center, wallMs: upMs, label: opts.label });
    events.push({ type: "move", position: b.center, wallMs: upMs });
    last = b.center;
    recordAction({ wallMs: downMs, endWallMs: upMs, box: unionBox(a.box, b.box), zoom: opts.zoom, type: "drag" });
    await dwellFrom(upMs, "drag", { dwellMs: opts.dwellMs });
  }

  /** Scroll by a wheel delta (a number of pixels down, or { x, y }) or smoothly bring a locator into view. */
  async function scroll(targetOrDelta, opts = {}) {
    const isLocator = typeof targetOrDelta?.evaluate === "function";
    const delta = typeof targetOrDelta === "number" ? { x: 0, y: targetOrDelta } : isLocator ? null : { x: targetOrDelta?.x ?? 0, y: targetOrDelta?.y ?? 0 };
    if (delta && ![delta.x, delta.y].every(Number.isFinite)) throw new Error("scroll takes a locator, a pixel delta or an { x, y } delta");
    const durationMs = opts.durationMs ?? 700;
    assertNonNegative({ durationMs });
    const startMs = Date.now();
    events.push({ type: "scroll", position: last, wallMs: startMs, label: opts.label });
    if (isLocator) {
      await targetOrDelta.evaluate(smoothScrollInPage, opts.block ?? "center");
    } else {
      const steps = Math.max(6, Math.round(durationMs / 16));
      let done = { x: 0, y: 0 };
      for (let i = 1; i <= steps; i++) {
        const t = easeInOut(i / steps);
        const next = { x: Math.round(delta.x * t), y: Math.round(delta.y * t) };
        await page.mouse.wheel(next.x - done.x, next.y - done.y);
        done = next;
        await sleep(startMs + (i * durationMs) / steps - Date.now());
      }
    }
    const endMs = Date.now();
    recordAction({ wallMs: startMs, endWallMs: endMs, box: { x: 0, y: 0, width, height }, zoom: 1, type: "scroll" });
    await dwellFrom(endMs, "scroll", { dwellMs: opts.dwellMs });
  }

  /** Draw a Cirro highlight around a visible element, starting now. It does not wait for durationMs. */
  async function highlight(locator, { durationMs = 1600, pad = 6, zoom } = {}) {
    if (!Number.isFinite(durationMs) || durationMs <= 0) throw new Error("highlight durationMs must be positive");
    const box = await locator.boundingBox();
    if (!box) throw new Error("The highlight target has no bounding box, so it is hidden or detached");
    const rect = normalizeOverlayRect(box, viewport, pad);
    if (!rect) throw new Error("The highlight target is outside the viewport");
    const startWallMs = Date.now();
    highlights.push({ startWallMs, endWallMs: startWallMs + durationMs, rect });
    recordAction({ wallMs: startWallMs, endWallMs: startWallMs + durationMs, box, zoom, type: "highlight" });
    return rect;
  }

  /** Show a Cirro caption from now for durationMs. It does not wait, so actions keep running under it. */
  function caption(text, { durationMs = 2400 } = {}) {
    if (typeof text !== "string" || !text.trim()) throw new Error("caption needs non-empty text");
    if (!Number.isFinite(durationMs) || durationMs <= 0) throw new Error("caption durationMs must be positive");
    const startWallMs = Date.now();
    const entry = { text, startWallMs, endWallMs: startWallMs + durationMs };
    captions.push(entry);
    return entry;
  }

  /**
   * Run one step of the story under its caption. The caption stays until play finishes and long enough to read, counting
   * a fastForward stretch at the speed the viewer sees and pausing on what it ended with. It returns what play returns.
   */
  async function step(text, play) {
    const entry = caption(text);
    const value = await play();
    const sped = speedSegments.filter((segment) => segment.startWallMs >= entry.startWallMs);
    const skippedMs = sped.reduce((sum, { startWallMs, endWallMs, speed }) => sum + (endWallMs - startWallMs) * (1 - 1 / speed), 0);
    const readMs = entry.startWallMs + skippedMs + computeReadingDwell({ words: text.trim().split(/\s+/).length, wpm: pacing.readingWpm });
    await sleep(Math.max(readMs, ...sped.map(({ endWallMs }) => endWallMs + pacing.dwellMs)) - Date.now());
    entry.endWallMs = Date.now();
    return value;
  }

  /** Record one sped window, refusing one that overlaps another, so the take fails here instead of after capture. */
  function addSpeedSegment(startWallMs, endWallMs, speed) {
    if (speedSegments.some((segment) => startWallMs < segment.endWallMs && segment.startWallMs < endWallMs)) throw new Error("fastForward spans cannot overlap");
    speedSegments.push({ startWallMs, endWallMs, speed });
  }

  /**
   * Play a stretch of the recording at speed, such as a build or a slow load. Pass fn to time it as it runs, or a
   * { startWallMs, endWallMs, speed } span of session.stamp() values for work that already finished. A span without
   * its own speed takes the second argument's.
   */
  async function fastForward(fnOrSpan, { speed = 4 } = {}) {
    const span = isPlainObject(fnOrSpan);
    if (!span && typeof fnOrSpan !== "function") throw new Error("fastForward needs a function to run or a { startWallMs, endWallMs, speed } span");
    const rate = span ? (fnOrSpan.speed ?? speed) : speed;
    if (!(Number.isFinite(rate) && rate > 1)) throw new Error("fastForward speed must be a number above 1");
    if (fastForwarding) throw new Error("fastForward calls cannot nest");
    if (span) {
      const { startWallMs, endWallMs } = fnOrSpan;
      if (![startWallMs, endWallMs].every(Number.isFinite) || endWallMs <= startWallMs) throw new Error("A fastForward span needs finite startWallMs and endWallMs with endWallMs after startWallMs");
      return addSpeedSegment(startWallMs, endWallMs, rate);
    }
    fastForwarding = true;
    const startWallMs = Date.now();
    let value;
    try {
      value = await fnOrSpan();
    } finally {
      fastForwarding = false;
    }
    // Only finished work is sped, so a failing fn surfaces its own error instead of an overlap.
    addSpeedSegment(startWallMs, Date.now(), rate);
    return value;
  }

  /**
   * Hide sensitive content. Targets are CSS selectors, Playwright locators or fixed { x, y, width, height } rects.
   * Selectors and locators default to mode "placeholder": matched text, field values and field placeholders become
   * realistic stand-ins from REDACTION_PLACEHOLDERS (the detected type, else "text"), kept in sync on every DOM
   * change, so nothing shows a black box. placeholder picks one string, { type }, or a map of custom placeholders.
   * Rects, raster media (canvas, img, video, iframe) and mode "mask" get opaque Cirro redactions measured every 100 ms,
   * and only masks take a startMs and endMs window of session.stamp() values, defaulting to the whole take. Call it
   * before startCapture so frame 0 already shows placeholders, since frames from before a later call get a mask.
   */
  async function redact(targets, { startMs, endMs, pad = 6, mode, placeholder } = {}) {
    const list = [targets].flat();
    if (!list.length) throw new Error("redact needs at least one target");
    assertNonNegative({ "redact pad": pad });
    for (const ms of [startMs, endMs]) if (ms !== undefined && !Number.isFinite(ms)) throw new Error("redact startMs and endMs must be finite stamps");
    if (startMs !== undefined && endMs !== undefined && endMs <= startMs) throw new Error("redact endMs must come after startMs");
    const timed = startMs !== undefined || endMs !== undefined;
    const chosen = mode ?? (timed ? "mask" : "placeholder");
    if (chosen !== "placeholder" && chosen !== "mask") throw new Error('redact mode must be "placeholder" or "mask"');
    if (chosen === "placeholder" && timed) throw new Error('A placeholder stays until the take ends, so a startMs or endMs window needs mode: "mask"');
    const choice = placeholderRule(placeholder);
    const masks = [];
    const placed = [];
    for (const target of list) {
      const base = { samples: [], startWallMs: startMs, endWallMs: endMs, pad };
      const locator = typeof target === "string" && target.trim() ? page.locator(target) : typeof target?.all === "function" && typeof target.boundingBox === "function" ? target : null;
      if (locator && chosen === "mask") masks.push({ ...base, locator });
      else if (locator) placed.push({ target, locator });
      else if (isRect(target)) {
        if (mode === "placeholder") throw new Error("A fixed rect covers pixels, so it needs mode: \"mask\"");
        masks.push({ ...base, samples: [{ wallMs: Date.now(), rects: [{ ...target }] }] });
      } else throw new Error("redact takes CSS selectors, Playwright locators or { x, y, width, height } rects");
    }
    const rules = [];
    for (const { target, locator } of placed) {
      const css = typeof target === "string" && (await page.evaluate((selector) => CSS.supports(`selector(${selector})`), target));
      const id = `p${++placeholderIds}`;
      const selector = css ? target : `[data-cirro-placeholder~="${id}"]`;
      if (!css) markers.push({ locator, id });
      rules.push({ key: `${id}:${selector}`, selector, ...choice });
      // Frames captured before this call showed the original text, so mask where it sits now back to the first frame.
      const nowMs = Date.now();
      if (frames.length) masks.push({ samples: [{ wallMs: nowMs, rects: await boxesOf(locator).catch(() => []) }], endWallMs: nowMs, pad });
      masks.push({ samples: [], pad, locator: page.locator(rasterOf(selector)) });
    }
    if (rules.length) {
      const script = redactionScript({ pii: null, rules });
      redactionScripts.push(script);
      await context.addInitScript(script);
      await markAll();
      await page.evaluate(script);
    }
    redactTargets.push(...masks);
    const live = masks.filter((target) => target.locator);
    await Promise.all(live.map((target) => sampleTarget(target, Date.now())));
    if (live.length || markers.length) startSampler();
  }

  async function finishAndRender(renderOptions = {}) {
    const job = resolveJob(renderOptions, { preset: sessionPreset, browser });
    if (!starting) throw new Error("finishAndRender needs a started capture: call session.startCapture() first");
    const rootDir = path.resolve(job.outDir);
    const framesDir = path.join(rootDir, "frames");
    const [concatPath, sourcePath] = ["concat.txt", "source.mp4"].map((file) => path.join(rootDir, file));

    let captured;
    let endWallMs;
    try {
      await starting;
      await stopCapture();
      captured = frames.splice(0);
      endWallMs = Math.max(Date.now(), captured.at(-1).wallMs);
    } finally {
      await context.close();
    }

    await fs.mkdir(framesDir, { recursive: true });
    const named = captured.map((frame, i) => ({ file: `frames/${String(i + 1).padStart(6, "0")}.jpg`, wallMs: frame.wallMs }));
    await mapLimit(captured, 16, async (frame, i) => {
      await fs.writeFile(path.join(rootDir, named[i].file), frame.jpeg);
      frame.jpeg = null;
    });
    const { concatText, timeline } = buildConcatAndTimeline(named, endWallMs);
    await fs.writeFile(concatPath, concatText);
    await run(job.ffmpegPath, [...FFMPEG_HEAD, "-f", "concat", "-i", concatPath, "-vf", "fps=30", "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p", sourcePath]);
    if (!job.keepFrames) await fs.rm(framesDir, { recursive: true, force: true });

    const probe = JSON.parse((await run(job.cirroPath, ["inspect", sourcePath, "--json"])).stdout);
    validateFrameParity(viewport, probe);
    const sourceEndMs = Math.floor(probe.duration_ms);
    if (!(sourceEndMs > 0)) throw new Error(`Encoded source has no usable duration (${probe.duration_ms} ms)`);
    const toSource = (wallMs) => mapWallMsToEncodedMs(wallMs, timeline);
    const captureWindow = { startWallMs: timeline[0].wallMs, endWallMs };
    const redactions = redactTargets
      .flatMap((target) => {
        const window = { startWallMs: target.startWallMs ?? captureWindow.startWallMs, endWallMs: target.endWallMs ?? captureWindow.endWallMs };
        return window.endWallMs > window.startWallMs ? buildRedactionTrack(target.samples, { viewport, pad: target.pad, ...window }) : [];
      })
      .map(({ startWallMs, endWallMs: stopMs, rect }) => ({ startMs: toSource(startWallMs), endMs: toSource(stopMs), rect }));
    return renderOutputs(job, {
      rootDir,
      recordingPath: "source.mp4",
      dimensions: viewport,
      sourceEndMs,
      platform: sessionPlatform,
      frames: captured.length,
      events: events.map(({ wallMs, ...event }) => ({ ...event, source_ms: toSource(wallMs) })),
      actions: actions.map(({ wallMs, endWallMs: stopMs, ...action }) => ({ ...action, atMs: toSource(wallMs), endMs: stopMs === undefined ? undefined : toSource(stopMs) })),
      captions: captions.map((entry) => ({ text: entry.text, startMs: toSource(entry.startWallMs), endMs: toSource(entry.endWallMs) })),
      highlights: highlights.map((entry) => ({ rect: entry.rect, startMs: toSource(entry.startWallMs), endMs: toSource(entry.endWallMs) })),
      redactions,
      speedSegments: speedSegments.map((segment) => ({ speed: segment.speed, startMs: toSource(segment.startWallMs), endMs: toSource(segment.endWallMs) })),
      wideZones,
    });
  }

  if (autoStart) await startCapture();

  return {
    page,
    events,
    frames,
    actions,
    stamp: Date.now,
    startCapture,
    waitForContentReady,
    scrollCenter,
    moveAndClick,
    doubleClick,
    hover,
    typeText,
    shortcut,
    drag,
    scroll,
    highlight,
    redact,
    caption,
    step,
    fastForward,
    markWideZone,
    recordAction,
    hold: sleep,
    close: async () => {
      await stopCapture();
      await context.close();
    },
    finishAndRender,
  };
}

/**
 * Record one take of a running app and render it. url opens after storageState signs in, open(session) gets the app into its
 * first state and hides private data before the recording starts, and play(session) is the story. Every other option
 * is a finishAndRender option, with preset "pr" by default, or goes in sessionOptions.
 */
export function recordDemo(browser, { url, open, width, height, colorScheme, storageState, autoRedact, sessionOptions, ...spec }, play) {
  const load = async (session) => {
    await session.page.goto(url);
    await open?.(session);
  };
  return recordHtmlDemo(browser, { load, width, height, colorScheme, spec: { ...spec, sessionOptions: { storageState, autoRedact, ...sessionOptions } }, renderDefaults: { preset: "pr" } }, play);
}

/**
 * Open a recorder session, load html, run choreograph(session), then render. Capture starts after the html loads,
 * and startCapture waits for its fonts and paint, so the first frame is never blank. Every RENDER_KEYS option in spec
 * overrides renderDefaults, and the render target is checked before the browser opens. keepOpen returns the live
 * session instead, and every other path closes it, including failures, which leave a <name>-failed.png of the page.
 * Shared by recordDemo and the terminal and scene recorders.
 */
export async function recordHtmlDemo(browser, { html, load = ({ page }) => page.setContent(html, { waitUntil: "load" }), width, height, colorScheme, spec, renderDefaults = {} }, choreograph) {
  const render = { ...renderDefaults, preset: spec.sessionOptions?.preset ?? renderDefaults.preset, ...Object.fromEntries(RENDER_KEYS.filter((key) => spec[key] !== undefined).map((key) => [key, spec[key]])) };
  if (!spec.keepOpen) resolveJob(render);
  const session = await createCdpCirroSession(browser, { width, height, colorScheme, reducedMotion: spec.reducedMotion ?? "no-preference", ...spec.sessionOptions, preset: render.preset, autoStart: false });
  let handedOff = false;
  try {
    try {
      await load(session);
      await session.startCapture();
      await choreograph(session);
    } catch (error) {
      if (render.outDir) await session.page.screenshot({ path: path.join(render.outDir, `${render.name}-failed.png`) }).catch(() => {});
      throw error;
    }
    if (spec.keepOpen) {
      handedOff = true;
      return { session };
    }
    return await session.finishAndRender(render);
  } finally {
    // finishAndRender closes the context on success, so this mostly closes a failed take, and the catch keeps a
    // close error from hiding the original one.
    if (!handedOff) await session.close().catch(() => {});
  }
}
