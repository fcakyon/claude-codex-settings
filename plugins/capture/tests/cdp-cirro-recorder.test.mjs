import test, { after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs/promises";
import http from "node:http";
import { launchChromium } from "./chromium.mjs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  PRESETS,
  REDACTION_PLACEHOLDERS,
  buildAutoCamera,
  buildClickChoreography,
  buildConcatAndTimeline,
  buildFastForwardClips,
  buildRedactionTrack,
  computeAdaptiveDwell,
  computeReadingDwell,
  createCdpCirroSession,
  cursorOpacity,
  mapWallMsToEncodedMs,
  normalizeOverlayRect,
  parseJpegDimensions,
  planContentWait,
  recordDemo,
  recordHtmlDemo,
  replacePiiText,
  resolvePreset,
  sourceToStoryMs,
  validateFrameParity,
  wrapNativeRecording,
} from "../skills/capture-demo-video/scripts/cdp-cirro-recorder.mjs";
import {
  ASPECT_RATIOS,
  STUDIO_THEMES,
  applyStudioStage,
  buildContactSheetTileArgs,
  buildGifPasses,
  computeStageLayout,
  exportContactSheet,
  exportGif,
  exportCursorVideo,
  writeCursorLayer,
  validateStageOptions,
} from "../skills/capture-demo-video/scripts/studio-stage.mjs";
import { recordSceneDemo } from "../skills/capture-demo-video/scripts/scene-cirro-recorder.mjs";
import { recordTerminalDemo } from "../skills/capture-demo-video/scripts/terminal-cirro-recorder.mjs";

function jpeg(marker, width, height, { prefix = [] } = {}) {
  const sof = Buffer.alloc(19);
  sof.writeUInt16BE(0xff00 | marker, 0);
  sof.writeUInt16BE(17, 2);
  sof[4] = 8;
  sof.writeUInt16BE(height, 5);
  sof.writeUInt16BE(width, 7);
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.from(prefix), app0, sof, Buffer.from([0xff, 0xd9])]);
}

/**
 * A fake Playwright browser over a fake CDP session. The window takes whatever size the recorder asks for, log keeps
 * page and CDP calls in order, and emitFrameAt adds a screencast frame stamped at a wall time.
 */
function fakeBrowser() {
  const log = [];
  let size = { width: 1280, height: 800 };
  let onFrame;
  const frame = (wallMs, sessionId) => ({ data: jpeg(0xc0, size.width, size.height).toString("base64"), metadata: { timestamp: wallMs / 1000 }, sessionId });
  const cdp = {
    on: (_event, handler) => {
      onFrame = handler;
      setTimeout(() => handler(frame(Date.now(), 1)), 5);
    },
    off() {},
    send: async (method, params) => {
      log.push(method);
      if (method === "Browser.setWindowBounds") size = { width: params.bounds.width, height: params.bounds.height };
      return {};
    },
  };
  const box = { x: 40, y: 40, width: 400, height: 120 };
  const page = {
    once() {},
    off() {},
    isClosed: () => false,
    keyboard: { press: async () => {} },
    screenshot: async ({ path: file }) => log.push(path.basename(file)),
    setContent: async () => log.push("setContent"),
    evaluate: async (fn) => {
      const source = String(fn);
      if (source.includes("fonts.ready")) return log.push("fonts.ready");
      if (source.includes("innerWidth")) return size;
      if (source.includes("__term.print")) return { highlight: null, printed: null };
      if (source.includes("__term.")) return box;
      if (source.includes("innerText")) return 0;
      return Date.now();
    },
  };
  const browser = {
    contexts: 0,
    newContext: async () => {
      browser.contexts++;
      return { addInitScript: async () => {}, newPage: async () => page, newCDPSession: async () => cdp, close: async () => log.push("close") };
    },
  };
  return { browser, log, emitFrameAt: (wallMs) => onFrame(frame(wallMs, 2)) };
}

async function fakeSession(options = {}) {
  const { browser, log, emitFrameAt } = fakeBrowser();
  return { session: await createCdpCirroSession(browser, { ticker: false, ...options }), log, emitFrameAt };
}

const tempDirs = [];
/** Make a temporary directory that the suite removes when it ends. */
async function tempDir(prefix) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}
after(() => Promise.all(tempDirs.map((dir) => fs.rm(dir, { recursive: true, force: true }))));

/**
 * Write executable stand-ins for cirro and ffmpeg that create every output file they are asked for. Both log their
 * arguments, one JSON array per line, to cirro.log and ffmpeg.log.
 */
async function fakeTools() {
  const dir = await tempDir("cirro-fake-");
  const cirro = path.join(dir, "cirro");
  const ffmpeg = path.join(dir, "ffmpeg");
  await fs.writeFile(
    cirro,
    `#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
const [command, ...rest] = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(path.join(dir, "cirro.log"))}, JSON.stringify(process.argv.slice(2)) + "\\n");
if (command === "inspect") {
  const concat = path.join(path.dirname(rest[0]), "concat.txt");
  const ms = fs.existsSync(concat) ? [...fs.readFileSync(concat, "utf8").matchAll(/^duration ([\\d.]+)$/gm)].reduce((sum, m) => sum + Number(m[1]) * 1000, 0) : 6000;
  console.log(JSON.stringify({ width: 1280, height: 800, duration_ms: ms, audio_streams: 0 }));
} else if (command === "render" || command === "frame") {
  fs.writeFileSync(rest[rest.indexOf("--output") + 1], "");
}
`,
  );
  await fs.writeFile(
    ffmpeg,
    `#!/usr/bin/env node
import fs from "node:fs";
fs.appendFileSync(${JSON.stringify(path.join(dir, "ffmpeg.log"))}, JSON.stringify(process.argv.slice(2)) + "\\n");
fs.writeFileSync(process.argv.at(-1), "");
`,
  );
  await Promise.all([fs.chmod(cirro, 0o755), fs.chmod(ffmpeg, 0o755)]);
  const calls = async (tool) => (await fs.readFile(path.join(dir, `${tool}.log`), "utf8")).trim().split("\n").map((line) => JSON.parse(line));
  return { dir, cirro, ffmpeg, calls };
}

const hasFfmpeg = spawnSync("ffmpeg", ["-hide_banner", "-filters"], { encoding: "utf8" }).stdout?.includes("gradients") ?? false;
const viewport = { width: 1280, height: 800 };

test("parseJpegDimensions reads baseline and progressive SOF markers", () => {
  assert.deepEqual(parseJpegDimensions(jpeg(0xc0, 1280, 800)), { width: 1280, height: 800 });
  assert.deepEqual(parseJpegDimensions(jpeg(0xc2, 1280, 713)), { width: 1280, height: 713 });
});

test("parseJpegDimensions skips fill bytes and lengthless markers", () => {
  assert.deepEqual(parseJpegDimensions(jpeg(0xc0, 640, 480, { prefix: [0xff, 0xff] })), { width: 640, height: 480 });
  assert.deepEqual(parseJpegDimensions(jpeg(0xc0, 640, 480, { prefix: [0xff, 0x01, 0xff, 0xd0] })), { width: 640, height: 480 });
});

test("parseJpegDimensions returns null for non-JPEG or truncated input", () => {
  assert.equal(parseJpegDimensions(Buffer.from("not a jpeg at all")), null);
  assert.equal(parseJpegDimensions(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), null);
  assert.equal(parseJpegDimensions(undefined), null);
});

test("parseJpegDimensions stops at EOI and SOS before any SOF", () => {
  assert.equal(parseJpegDimensions(Buffer.from([0xff, 0xd8, 0xff, 0xd9, 0, 0, 0, 0, 0, 0, 0, 0])), null);
  assert.equal(parseJpegDimensions(Buffer.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x08, 0, 0, 0, 0, 0, 0])), null);
});

test("parseJpegDimensions rejects bad segment lengths and a truncated SOF", () => {
  assert.equal(parseJpegDimensions(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x01, 0, 0, 0, 0, 0, 0])), null);
  assert.equal(parseJpegDimensions(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x40, 0, 0, 0, 0, 0, 0])), null);
  assert.equal(parseJpegDimensions(jpeg(0xc0, 1280, 800).subarray(0, 13)), null);
  const shortSof = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x05, 8, 0x03, 0x20, 0, 0, 0]);
  assert.equal(parseJpegDimensions(shortSof), null);
});

test("buildConcatAndTimeline keeps 60fps captures on wall-clock time", () => {
  const t0 = 1_000_000;
  const input = Array.from({ length: 600 }, (_, i) => ({ file: `frames/${i}.jpg`, wallMs: t0 + (i * 1000) / 60 }));
  const { concatText, timeline } = buildConcatAndTimeline(input, t0 + 10_000);
  const total = [...concatText.matchAll(/^duration ([\d.]+)$/gm)].reduce((sum, m) => sum + Number(m[1]), 0);
  assert.ok(Math.abs(total - 10) < 0.002, `total ${total}s drifted from 10s`);
  assert.equal(timeline.at(-1).encodedMs, 10_000);
  const mid = timeline[300];
  assert.ok(Math.abs(mid.encodedMs - (mid.wallMs - t0)) <= 1, "mid-capture frame drifted more than 1ms");
  assert.ok(!concatText.includes("duration 0.020"), "0.02s floor is back");
});

test("buildConcatAndTimeline repeats the last file and floors durations at 1ms", () => {
  const { concatText, timeline } = buildConcatAndTimeline(
    [
      { file: "a.jpg", wallMs: 0 },
      { file: "b.jpg", wallMs: 0.2 },
      { file: "c.jpg", wallMs: 500 },
    ],
    900,
  );
  assert.match(concatText, /file 'a.jpg'\nduration 0.001\n/);
  assert.ok(concatText.endsWith("file 'c.jpg'\n"));
  assert.deepEqual(
    timeline.map((t) => t.encodedMs),
    [0, 1, 500, 900],
  );
});

test("buildConcatAndTimeline rejects empty frames and a non-finite end", () => {
  assert.throws(() => buildConcatAndTimeline([], 100), /at least one frame/);
  assert.throws(() => buildConcatAndTimeline(undefined, 100), /at least one frame/);
  assert.throws(() => buildConcatAndTimeline([{ file: "a.jpg", wallMs: 0 }], Number.NaN), /finite endWallMs/);
});

test("buildConcatAndTimeline never lets time run backwards", () => {
  const { timeline } = buildConcatAndTimeline(
    [
      { file: "a.jpg", wallMs: 100 },
      { file: "b.jpg", wallMs: 90 },
      { file: "c.jpg", wallMs: 300 },
    ],
    250,
  );
  assert.deepEqual(
    timeline.map((t) => t.wallMs),
    [100, 100, 300, 300],
  );
  assert.deepEqual(
    timeline.map((t) => t.encodedMs),
    [0, 1, 200, 201],
  );
});

test("buildConcatAndTimeline escapes single quotes and rejects line breaks", () => {
  const { concatText } = buildConcatAndTimeline([{ file: "it's.jpg", wallMs: 0 }], 10);
  assert.match(concatText, /^file 'it'\\''s\.jpg'\n/);
  assert.throws(() => buildConcatAndTimeline([{ file: "a\nduration 9.0.jpg", wallMs: 0 }], 10), /cannot go in a concat list/);
  assert.throws(() => buildConcatAndTimeline([{ file: "a\r.jpg", wallMs: 0 }], 10), /cannot go in a concat list/);
});

test("mapWallMsToEncodedMs hits boundaries, interpolates and clamps", () => {
  const timeline = [
    { wallMs: 1000, encodedMs: 0 },
    { wallMs: 1100, encodedMs: 100 },
    { wallMs: 1300, encodedMs: 300 },
    { wallMs: 1400, encodedMs: 400 },
  ];
  assert.equal(mapWallMsToEncodedMs(1100, timeline), 100);
  assert.equal(mapWallMsToEncodedMs(1200, timeline), 200);
  assert.equal(mapWallMsToEncodedMs(1350, timeline), 350);
  assert.equal(mapWallMsToEncodedMs(500, timeline), 0);
  assert.equal(mapWallMsToEncodedMs(9999, timeline), 400);
});

test("mapWallMsToEncodedMs follows a stretched segment", () => {
  const timeline = [
    { wallMs: 0, encodedMs: 0 },
    { wallMs: 1000, encodedMs: 500 },
    { wallMs: 2000, encodedMs: 1500 },
  ];
  assert.equal(mapWallMsToEncodedMs(500, timeline), 250);
  assert.equal(mapWallMsToEncodedMs(1500, timeline), 1000);
});

test("mapWallMsToEncodedMs rejects bad input and handles one-entry and zero-span timelines", () => {
  assert.throws(() => mapWallMsToEncodedMs(1, []), /non-empty timeline/);
  assert.throws(() => mapWallMsToEncodedMs(Number.NaN, [{ wallMs: 0, encodedMs: 0 }]), /finite wallMs/);
  const single = [{ wallMs: 500, encodedMs: 7 }];
  assert.deepEqual(
    [400, 500, 600].map((wallMs) => mapWallMsToEncodedMs(wallMs, single)),
    [7, 7, 7],
  );
  const zeroSpan = [
    { wallMs: 0, encodedMs: 0 },
    { wallMs: 100, encodedMs: 10 },
    { wallMs: 100, encodedMs: 11 },
    { wallMs: 200, encodedMs: 50 },
  ];
  assert.equal(mapWallMsToEncodedMs(100, zeroSpan), 11);
  assert.equal(mapWallMsToEncodedMs(150, zeroSpan), 31);
});

test("pointer glides ease into and out of each target and take longer across the screen", () => {
  const from = { x: 640, y: 400 };
  let previousMs = 0;
  for (const to of [{ x: 640, y: 566 }, { x: 696, y: 49 }, { x: 1250, y: 20 }]) {
    const { events, endMs } = buildClickChoreography({ from, to, startMs: 5000, glideMs: 40 });
    const moves = events.slice(0, -2);
    const [arrival, click, hold] = events.slice(-3);
    assert.deepEqual(moves[0], { type: "move", position: from, wallMs: 5000 });
    assert.deepEqual([arrival.type, click.type, hold.type], ["move", "click", "move"]);
    for (const event of [arrival, click, hold]) assert.deepEqual(event.position, to);
    assert.equal(click.wallMs - arrival.wallMs, 260);
    assert.equal(hold.wallMs - click.wallMs, 180);
    assert.equal(endMs, click.wallMs + 1300);
    const duration = arrival.wallMs - moves[0].wallMs;
    assert.ok(duration > previousMs);
    previousMs = duration;
    const distances = moves.slice(1).map(({ position, wallMs }, i) => {
      const prev = moves[i];
      assert.ok(wallMs > prev.wallMs && wallMs - prev.wallMs <= 32);
      return Math.hypot(position.x - prev.position.x, position.y - prev.position.y);
    });
    const peak = Math.max(...distances);
    assert.ok(peak < 40 && distances[0] < peak / 3 && distances.at(-1) < peak / 3);
  }
});

test("buildClickChoreography without a click ends on a hover hold", () => {
  const from = { x: 0, y: 0 };
  const to = { x: 50, y: 60 };
  const { events, endMs } = buildClickChoreography({ from, to, startMs: 0, doClick: false, dwellMs: 700 });
  assert.ok(events.every((event) => event.type === "move"));
  assert.equal(events.at(-1).wallMs, 480 + 260);
  assert.equal(endMs, 480 + 260 + 700);
  const { events: slow } = buildClickChoreography({ from, to, startMs: 0, doClick: false, hoverHoldMs: 400 });
  assert.equal(slow.at(-1).wallMs, 480 + 400);
});

test("buildClickChoreography rejects non-finite or negative coordinates", () => {
  const ok = { x: 1, y: 1 };
  assert.throws(() => buildClickChoreography({ from: { x: Number.NaN, y: 0 }, to: ok, startMs: 0 }), /from needs finite/);
  assert.throws(() => buildClickChoreography({ from: ok, to: { x: -1, y: 5 }, startMs: 0 }), /to needs finite/);
  assert.throws(() => buildClickChoreography({ from: ok, to: undefined, startMs: 0 }), /to needs finite/);
  assert.throws(() => buildClickChoreography({ from: ok, to: ok, startMs: Number.NaN }), /startMs must be finite/);
});

test("buildClickChoreography rejects negative or non-finite pacing", () => {
  const points = { from: { x: 1, y: 1 }, to: { x: 2, y: 2 }, startMs: 0 };
  assert.throws(() => buildClickChoreography({ ...points, glideMs: -1 }), /glideMs must be/);
  assert.throws(() => buildClickChoreography({ ...points, dwellMs: Number.POSITIVE_INFINITY }), /dwellMs must be/);
  assert.throws(() => buildClickChoreography({ ...points, hoverHoldMs: Number.NaN, doClick: false }), /hoverHoldMs must be/);
});

test("validateFrameParity accepts exact frames and rejects shortened ones", () => {
  assert.doesNotThrow(() => validateFrameParity(viewport, { width: 1280, height: 800 }));
  assert.throws(() => validateFrameParity(viewport, { width: 1280, height: 713 }), /1280x713.*1280x800/);
  assert.throws(() => validateFrameParity(viewport, null), /does not match/);
});

test("PRESETS cover five destinations with every setting a render needs", () => {
  assert.deepEqual(Object.keys(PRESETS), ["pr", "landing", "docs", "social", "terminal"]);
  for (const [name, preset] of Object.entries(PRESETS)) {
    assert.ok(Object.isFrozen(preset) && Object.isFrozen(preset.pacing), `${name} is mutable`);
    for (const key of ["width", "height", "fps", "pacing", "autoZoom", "stage", "formats", "sampleFrames", "contactSheet"]) assert.ok(key in preset, `${name} lacks ${key}`);
    if (name !== "pr") assert.ok(preset.autoZoom.maxZoom >= 1.25 && preset.autoZoom.maxZoom <= 1.55, `${name} zooms outside the compact range`);
    assert.doesNotThrow(() => validateStageOptions(preset.stage), `${name} stage is invalid`);
  }
});

test("resolvePreset copies presets, merges nested overrides and keeps classic defaults", () => {
  const pr = resolvePreset("pr");
  pr.pacing.dwellMs = 1;
  assert.equal(PRESETS.pr.pacing.dwellMs, 1100, "resolvePreset must not hand out the frozen preset");
  assert.equal(resolvePreset("terminal").stage.theme, "obsidian");
  const custom = resolvePreset({ base: "docs", fps: 60, stage: { theme: "midnight" }, formats: ["mp4"] });
  assert.deepEqual([custom.name, custom.fps, custom.stage.theme, custom.stage.aspect, custom.formats], ["docs", 60, "midnight", "16:10", ["mp4"]]);
  const classic = resolvePreset();
  assert.deepEqual([classic.name, classic.stage, classic.autoZoom, classic.formats], ["classic", false, false, ["mp4", "webm"]]);
  assert.throws(() => resolvePreset("youtube"), /Unknown preset "youtube"/);
  assert.throws(() => resolvePreset(42), /PRESETS name/);
});

test("buildAutoCamera starts wide, punches in on a compact control and eases back out", () => {
  const camera = buildAutoCamera([{ atMs: 3000, box: { x: 600, y: 380, width: 96, height: 36 } }], { viewport, storyEndMs: 10_000 });
  assert.deepEqual(camera[0], { at_ms: 0, center: { x: 640, y: 400 }, zoom: 1 });
  assert.deepEqual(
    camera.map((k) => [k.at_ms, k.zoom]),
    [
      [0, 1],
      [2100, 1],
      [4300, 1.55],
      [5200, 1],
    ],
  );
  assert.deepEqual(camera[2].center, { x: 648, y: 398 });
  const medium = buildAutoCamera([{ atMs: 3000, box: { x: 500, y: 300, width: 320, height: 48 } }], { viewport, storyEndMs: 10_000 });
  const zoom = medium.find((k) => k.zoom > 1).zoom;
  assert.ok(zoom >= 1.25 && zoom < 1.55, `a 320px field zoomed to ${zoom}`);
});

test("buildAutoCamera clamps the center so a zoomed corner never shows past the frame", () => {
  const camera = buildAutoCamera([{ atMs: 2000, box: { x: 1230, y: 6, width: 40, height: 24 } }], { viewport, storyEndMs: 8000, maxZoom: 1.5 });
  const shot = camera.find((k) => k.zoom > 1);
  assert.equal(shot.zoom, 1.5);
  assert.deepEqual(shot.center, { x: Math.round((1280 - 1280 / 3) * 10) / 10, y: Math.round((800 / 3) * 10) / 10 });
  assert.ok(shot.center.x + 1280 / (2 * shot.zoom) <= 1280.1 && shot.center.y - 800 / (2 * shot.zoom) >= -0.1, "the zoomed view leaves the recording");
});

test("buildAutoCamera keeps wide targets, wide zones and zoom 1 beats at full frame", () => {
  const options = { viewport, storyEndMs: 10_000, wideZones: [{ x: 0, y: 500, width: 1280, height: 300 }] };
  const wideCard = { atMs: 2000, box: { x: 100, y: 100, width: 1000, height: 80 } };
  const inZone = { atMs: 5000, box: { x: 600, y: 600, width: 80, height: 30 } };
  const pinnedWide = { atMs: 8000, box: { x: 600, y: 100, width: 80, height: 30 }, zoom: 1 };
  assert.deepEqual(buildAutoCamera([wideCard, inZone, pinnedWide], options), [{ at_ms: 0, center: { x: 640, y: 400 }, zoom: 1 }]);
  const pinnedTight = buildAutoCamera([{ ...pinnedWide, zoom: 2.2 }], options);
  assert.equal(pinnedTight.find((k) => k.zoom > 1).zoom, 2.2, "an explicit zoom overrides maxZoom");
});

test("buildAutoCamera frames nearby beats together, pans across far ones and zooms out between distant ones", () => {
  const options = { viewport, storyEndMs: 20_000, leadMs: 500, holdMs: 800, releaseMs: 600, mergeGapMs: 1000 };
  const field = { x: 400, y: 200, width: 200, height: 36 };
  const button = { x: 620, y: 200, width: 90, height: 36 };
  const framed = buildAutoCamera(
    [
      { atMs: 2000, box: field },
      { atMs: 3000, box: button },
    ],
    options,
  );
  assert.equal(framed.filter((k) => k.zoom > 1).length, 1, "two neighbors should share one framing");
  assert.equal(framed.find((k) => k.zoom > 1).center.x, 555);

  const panned = buildAutoCamera(
    [
      { atMs: 2000, box: { x: 60, y: 60, width: 80, height: 30 } },
      { atMs: 3000, box: { x: 1100, y: 700, width: 80, height: 30 } },
    ],
    options,
  );
  assert.deepEqual(
    panned.map((k) => [k.at_ms, k.zoom > 1]),
    [
      [0, false],
      [1500, false],
      [2500, true],
      [3800, true],
      [4400, false],
    ],
  );

  const separate = buildAutoCamera(
    [
      { atMs: 2000, box: field },
      { atMs: 9000, box: button },
    ],
    options,
  );
  assert.deepEqual(
    separate.map((k) => k.zoom > 1),
    [false, false, true, false, true, false],
  );
});

test("buildAutoCamera keeps keyframes inside the story and validates input", () => {
  const camera = buildAutoCamera([{ atMs: 4800, endMs: 4900, box: { x: 600, y: 380, width: 60, height: 30 } }], { viewport, storyEndMs: 5000 });
  assert.ok(camera.every((k, i) => k.at_ms <= 4999 && (i === 0 || k.at_ms > camera[i - 1].at_ms)));
  assert.equal(camera.at(-1).zoom > 1, true, "a beat at the very end holds its framing");
  assert.throws(() => buildAutoCamera([], { storyEndMs: 10 }), /viewport/);
  assert.throws(() => buildAutoCamera([], { viewport, storyEndMs: 0 }), /storyEndMs/);
  assert.throws(() => buildAutoCamera([{ atMs: 1, box: { x: 0, y: 0, width: 0, height: 5 } }], { viewport, storyEndMs: 10 }), /actions\[0\] needs a box/);
  assert.throws(() => buildAutoCamera([{ atMs: 1, box: { x: 0, y: 0, width: 5, height: 5 }, zoom: 0.5 }], { viewport, storyEndMs: 10 }), /zoom must be/);
});

test("computeAdaptiveDwell scales reading time between about 850 and 1900 ms", () => {
  const quiet = computeAdaptiveDwell({ kind: "click" });
  const label = computeAdaptiveDwell({ kind: "click", textDeltaChars: 24 });
  const page = computeAdaptiveDwell({ kind: "click", textDeltaChars: 5000 });
  assert.ok(quiet >= 850 && quiet < label && label < page, `${quiet} < ${label} < ${page} is out of order`);
  assert.equal(page, 1900);
  assert.equal(computeAdaptiveDwell({ kind: "scroll" }), 850);
  assert.equal(computeAdaptiveDwell({ textDeltaChars: 400, dwellMs: 300 }), 300, "an explicit dwellMs wins");
  assert.equal(computeAdaptiveDwell({ baseDwellMs: 1200, textDeltaChars: 0 }), 1200);
  assert.throws(() => computeAdaptiveDwell({ textDeltaChars: -1 }), /textDeltaChars/);
  assert.throws(() => computeAdaptiveDwell({ dwellMs: Number.NaN }), /dwellMs/);
});

test("normalizeOverlayRect pads, clamps to the recording and drops boxes with nothing on screen", () => {
  assert.deepEqual(normalizeOverlayRect({ x: 10.4, y: 20.6, width: 100.2, height: 30 }, viewport, 6), { x: 4, y: 14, width: 113, height: 43 });
  assert.deepEqual(normalizeOverlayRect({ x: -40, y: 780, width: 100, height: 60 }, viewport, 0), { x: 0, y: 780, width: 60, height: 20 });
  assert.equal(normalizeOverlayRect({ x: 1400, y: 10, width: 50, height: 50 }, viewport, 6), null);
  assert.equal(normalizeOverlayRect({ x: 10, y: 10, width: 0, height: 50 }, viewport, 6), null);
  assert.throws(() => normalizeOverlayRect({ x: 10, y: Number.NaN, width: 5, height: 5 }, viewport), /finite x, y, width and height/);
  assert.throws(() => normalizeOverlayRect({ x: 1, y: 1, width: 5, height: 5 }, viewport, -2), /pad/);
});

test("buildRedactionTrack holds a still element across the window and sweeps a moving one", () => {
  const still = buildRedactionTrack(
    [
      { wallMs: 1000, rects: [{ x: 10, y: 10, width: 100, height: 20 }] },
      { wallMs: 1100, rects: [{ x: 10, y: 10, width: 100, height: 20 }] },
    ],
    { viewport, pad: 0, startWallMs: 0, endWallMs: 5000 },
  );
  assert.deepEqual(still, [{ startWallMs: 0, endWallMs: 5000, rect: { x: 10, y: 10, width: 100, height: 20 } }]);

  const moving = buildRedactionTrack(
    [
      { wallMs: 1000, rects: [{ x: 10, y: 400, width: 100, height: 20 }] },
      { wallMs: 1100, rects: [{ x: 10, y: 300, width: 100, height: 20 }] },
    ],
    { viewport, pad: 0, startWallMs: 1000, endWallMs: 2000 },
  );
  const sweep = moving.find((span) => span.startWallMs === 1000 && span.endWallMs === 1100);
  assert.deepEqual(sweep.rect, { x: 10, y: 300, width: 100, height: 120 }, "the gap between samples must cover the whole path");
  assert.ok(moving.some((span) => span.endWallMs === 2000 && span.rect.y === 300));

  assert.deepEqual(buildRedactionTrack([], { viewport, startWallMs: 0, endWallMs: 10 }), []);
  assert.throws(() => buildRedactionTrack([], { viewport, startWallMs: 10, endWallMs: 10 }), /finite window/);
});

test("buildFastForwardClips speeds up dead waits and sourceToStoryMs maps through them", () => {
  const clips = buildFastForwardClips(
    [
      { startMs: 2000, endMs: 6000, speed: 4 },
      { startMs: 7000, endMs: 7100, speed: 4 },
    ],
    9000,
  );
  assert.deepEqual(clips, [
    { start_ms: 0, end_ms: 2000 },
    { start_ms: 2000, end_ms: 6000, speed: 4 },
    { start_ms: 6000, end_ms: 9000 },
  ]);
  assert.deepEqual(
    [1000, 4000, 6000, 9000].map((ms) => sourceToStoryMs(ms, clips)),
    [1000, 2500, 3000, 6000],
  );
  assert.equal(sourceToStoryMs(500, [{ start_ms: 1000, end_ms: 2000 }]), 0, "a time inside a cut snaps to the next kept frame");
  assert.throws(
    () =>
      buildFastForwardClips(
        [
          { startMs: 0, endMs: 3000, speed: 2 },
          { startMs: 1000, endMs: 4000, speed: 2 },
        ],
        5000,
      ),
    /overlap/,
  );
  assert.deepEqual(buildFastForwardClips([], 5000), [{ start_ms: 0, end_ms: 5000 }]);
});

test("STUDIO_THEMES and ASPECT_RATIOS expose the documented choices", () => {
  assert.deepEqual(Object.keys(STUDIO_THEMES), ["warm", "midnight", "slate", "paper", "obsidian"]);
  assert.deepEqual(Object.keys(ASPECT_RATIOS), ["16:9", "16:10", "4:3", "1:1", "4:5", "9:16"]);
  for (const [name, theme] of Object.entries(STUDIO_THEMES)) {
    assert.ok(Object.isFrozen(theme), `${name} is mutable`);
    assert.match(theme.backdrop, /gradient/);
    assert.ok(theme.fallback.every((color) => /^#[0-9a-f]{6}$/i.test(color)), `${name} fallback colors must be hex`);
    assert.ok(["light", "dark"].includes(theme.chrome));
  }
});

test("computeStageLayout keeps native video pixels, honors the aspect and scales to a fixed width", () => {
  const native = computeStageLayout({ videoWidth: 1280, videoHeight: 800, aspect: "16:9" });
  assert.ok(Math.abs(native.width / native.height - 16 / 9) < 0.01);
  assert.deepEqual([native.video.width, native.video.height, native.scale], [1280, 800, 1]);
  assert.equal(native.video.y, native.window.y + native.chromeHeight);
  assert.ok(native.window.x >= 0 && native.window.y >= 0 && native.window.x + native.window.width <= native.width && native.window.y + native.window.height <= native.height);
  assert.ok(native.width % 2 === 0 && native.height % 2 === 0, "yuv420p needs even canvas sides");

  const social = computeStageLayout({ videoWidth: 1040, videoHeight: 1100, aspect: "4:5", width: 1080 });
  assert.deepEqual([social.width, social.height], [1080, 1350]);
  assert.ok(social.video.width < 1040, "a fixed width scales the video down");

  const bare = computeStageLayout({ videoWidth: 640, videoHeight: 400, aspect: "auto", chrome: false, padding: 0 });
  assert.deepEqual([bare.width, bare.height, bare.chromeHeight, bare.video.x, bare.video.y], [640, 400, 0, 0, 0]);
});

test("validateStageOptions rejects unknown themes, aspects and slates without a title", () => {
  assert.throws(() => validateStageOptions({ theme: "neon" }), /Unknown studio theme "neon"/);
  assert.throws(() => validateStageOptions({ aspect: "21:9" }), /Unknown aspect "21:9"/);
  assert.throws(() => validateStageOptions({ padding: 0.9 }), /padding/);
  assert.throws(() => validateStageOptions({ width: 1081 }), /even integer/);
  assert.throws(() => validateStageOptions({ intro: { subtitle: "no title" } }), /intro needs a non-empty title/);
  assert.throws(() => validateStageOptions({ outro: { title: "Bye", durationMs: 400 } }), /outro.durationMs/);
  assert.deepEqual(validateStageOptions({ intro: "Hello" })[0], { title: "Hello", durationMs: 1800 });
});

test("buildGifPasses builds a diff palette pass and a sierra dither pass", () => {
  const [palette, encode] = buildGifPasses({ input: "in.mp4", output: "out.gif", palette: "pal.png", fps: 12, width: 880, maxColors: 192, startMs: 1500, durationMs: 4000 });
  assert.deepEqual(palette.slice(palette.indexOf("-ss"), palette.indexOf("-ss") + 4), ["-ss", "1.500", "-t", "4.000"]);
  const scale = "fps=12,scale='min(880,iw)':'max(2,trunc(ow*ih/iw/2)*2)':flags=lanczos";
  assert.equal(palette[palette.indexOf("-vf") + 1], `${scale},palettegen=max_colors=192:stats_mode=diff`);
  assert.equal(palette.at(-1), "pal.png");
  assert.equal(encode[encode.indexOf("-lavfi") + 1], `${scale}[x];[x][1:v]paletteuse=dither=sierra2_4a:diff_mode=rectangle`);
  assert.deepEqual(palette.slice(palette.indexOf("-i") - 2, palette.indexOf("-i") + 1), ["-protocol_whitelist", "file", "-i"], "inputs are local files only");
  assert.deepEqual(encode.slice(-3), ["-loop", "0", "out.gif"]);
  assert.throws(() => buildGifPasses({ input: "a", output: "b", palette: "c", maxColors: 300 }), /maxColors/);
  assert.throws(() => buildGifPasses({ input: "a", output: "b", palette: "c", fps: 0 }), /fps/);
  assert.throws(() => buildGifPasses({ input: "a", palette: "c" }), /output path/);
  assert.throws(() => buildGifPasses({ input: "a", output: "b", palette: "c", startMs: -1 }), /startMs/);
  assert.throws(() => buildGifPasses({ input: "a", output: "b", palette: "c", durationMs: 0 }), /durationMs/);
});

test("buildContactSheetTileArgs scales every frame into equal cells and tiles them", () => {
  const args = buildContactSheetTileArgs({ inputs: ["a.png", "b.png", "c.png", "d.png"], output: "sheet.png", columns: 3, cellWidth: 400, cellHeight: 250, background: "#101214" });
  assert.deepEqual(
    args.filter((_, i) => args[i - 1] === "-i"),
    ["a.png", "b.png", "c.png", "d.png"],
  );
  const graph = args[args.indexOf("-filter_complex") + 1];
  assert.match(graph, /\[0:v\]scale=400:250:force_original_aspect_ratio=decrease/);
  assert.match(graph, /concat=n=4:v=1:a=0,tile=3x2:padding=16:margin=28:color=0x101214\[out\]$/);
  assert.deepEqual(args.slice(-5), ["-frames:v", "1", "-update", "1", "sheet.png"]);
  const single = buildContactSheetTileArgs({ inputs: ["a.png"], output: "s.png", cellHeight: 100 });
  assert.match(single[single.indexOf("-filter_complex") + 1], /tile=1x1/);
  assert.throws(() => buildContactSheetTileArgs({ inputs: [], output: "s.png", cellHeight: 1 }), /at least one frame/);
});

test("finishAndRender rejects unsafe names and an empty outDir before any process starts", async () => {
  const { session } = await fakeSession();
  const base = { cirroPath: "/missing/cirro", ffmpegPath: "/missing/ffmpeg", outDir: "/tmp/never-written" };
  for (const name of ["..", ".", "a/b", "a\\b", "a\0b", "source", "", undefined]) {
    await assert.rejects(() => session.finishAndRender({ ...base, name }), /Invalid name/);
  }
  await assert.rejects(() => session.finishAndRender({ ...base, outDir: "", name: "demo" }), /non-empty outDir/);
  assert.equal(session.frames.length, 1, "validation must run before the capture stops");
});

test("finishAndRender rejects bad presets, formats, stages and cameras while the capture keeps running", async () => {
  const { session } = await fakeSession();
  const base = { cirroPath: "/missing/cirro", outDir: "/tmp/never-written", name: "demo" };
  await assert.rejects(() => session.finishAndRender({ ...base, preset: "tiktok" }), /Unknown preset/);
  await assert.rejects(() => session.finishAndRender({ ...base, formats: ["mov"] }), /formats/);
  await assert.rejects(() => session.finishAndRender({ ...base, formats: [] }), /formats/);
  await assert.rejects(() => session.finishAndRender({ ...base, stage: { theme: "neon" } }), /Unknown studio theme/);
  await assert.rejects(() => session.finishAndRender({ ...base, camera: [{ at_ms: 0, zoom: 0.5, center: { x: 1, y: 1 } }] }), /camera\[0\]/);
  await assert.rejects(() => session.finishAndRender({ ...base, platform: "beos" }), /platform/);
  await assert.rejects(() => session.finishAndRender({ ...base, audio: -1 }), /audio/);
  assert.equal(session.frames.length, 1, "validation must run before the capture stops");
});

test("finishAndRender runs the Cirro release the lock pins from the user cache", { skip: process.platform === "win32" && "Windows cannot run the stand-in programs" }, async () => {
  const tools = await fakeTools();
  const lock = await fs.readFile(new URL("../skills/cirro-setup/cirro-release.lock", import.meta.url), "utf8");
  const [variable, folder, platform] = process.platform === "darwin" ? ["HOME", "Library/Caches", "macos"] : ["XDG_CACHE_HOME", "", "linux"];
  const cached = path.join(tools.dir, folder, "ccs-capture", lock.split(/\s/)[0], `cirro-${platform}-${process.arch}`, "cirro");
  const { session } = await fakeSession();
  const options = { ffmpegPath: tools.ffmpeg, outDir: path.join(tools.dir, "cached"), name: "demo", formats: ["mp4"] };
  const before = process.env[variable];
  process.env[variable] = tools.dir;
  try {
    await assert.rejects(() => session.finishAndRender(options), (error) => error.message.includes(cached) && /Cirro Setup/.test(error.message));
    assert.equal(session.frames.length, 1, "a missing Cirro must not stop the capture");
    const arm = cached.replace(`${platform}-${process.arch}`, `${platform}-arm64`);
    await fs.mkdir(path.dirname(arm), { recursive: true });
    await fs.rename(tools.cirro, arm);
    assert.ok((await session.finishAndRender(options)).mp4);
  } finally {
    if (before === undefined) delete process.env[variable];
    else process.env[variable] = before;
  }
});

test("finishAndRender warns about a caption over the control a beat acts on and keeps the take", async () => {
  const tools = await fakeTools();
  const text = "Open one to see where it came from";
  const row = { x: 84, y: 725, width: 520, height: 30 };
  const warnings = [];
  const onWarning = (warning) => warnings.push(warning.message);
  process.on("warning", onWarning);
  const take = async (name, { targets = [row], type = "click", captionMs = 3000, beatMs = 1000, ...options }) => {
    const { session, emitFrameAt } = await fakeSession();
    const t0 = Date.now();
    emitFrameAt(t0 + 5000);
    session.caption(text, { durationMs: captionMs });
    session.recordAction({ wallMs: t0 + beatMs, endWallMs: t0 + beatMs + 1500, box: targets[0], targets, type });
    warnings.length = 0;
    const result = await session.finishAndRender({ cirroPath: tools.cirro, ffmpegPath: tools.ffmpeg, outDir: path.join(tools.dir, name), name, formats: ["mp4"], ...options });
    await fs.access(result.mp4);
    return warnings.map((message) => /^The caption "(.+)" covers the (\w+) target/.exec(message)?.slice(1));
  };
  const covered = (type) => [[text, type]];
  const zoomed = (y) => [{ at_ms: 4000, center: { x: 640, y }, zoom: 2 }];
  const field = { x: 560, y: 560, width: 120, height: 30 };
  const canvas = { x: 0, y: 0, width: 1280, height: 800 };
  const later = { captionMs: 1, edit: { captions: [{ start_ms: 1500, end_ms: 3000, text }] } };
  const cut = { captionMs: 1, edit: { clips: [{ start_ms: 2000, end_ms: 5000 }], captions: [{ start_ms: 0, end_ms: 2000, text }] } };
  try {
    assert.deepEqual(await take("covered", {}), covered("click"));
    assert.deepEqual(await take("scaled", { renderWidth: 2560, renderHeight: 1600, targets: [{ x: 500, y: 760, width: 200, height: 20 }] }), covered("click"));
    assert.deepEqual(await take("panned-under", { targets: [field], camera: zoomed(400) }), covered("click"));
    assert.deepEqual(await take("panned-clear", { targets: [field], camera: zoomed(560) }), []);
    assert.deepEqual(await take("ended", { captionMs: 800 }), []);
    assert.deepEqual(await take("canvas", { targets: [canvas] }), []);
    assert.deepEqual(await take("button-in-canvas", { targets: [{ x: 600, y: 725, width: 80, height: 30 }, canvas] }), covered("click"));
    assert.deepEqual(await take("after-the-click", later), []);
    assert.deepEqual(await take("while-typing", { type: "type", ...later }), covered("type"));
    assert.deepEqual(await take("cut-away", cut), [], "a click that edit.clips removed is never on screen");
    assert.deepEqual(await take("kept", { ...cut, beatMs: 2500 }), covered("click"));
  } finally {
    process.off("warning", onWarning);
  }
});

test("session primitives validate their input before touching the page", async () => {
  const { session } = await fakeSession();
  assert.throws(() => session.recordAction({ box: { x: 0, y: 0, width: 0, height: 10 } }), /recordAction needs a box/);
  assert.throws(() => session.recordAction({ box: { x: 0, y: 0, width: 10, height: 10 }, zoom: 0.9 }), /zoom/);
  assert.throws(() => session.markWideZone({ x: 0, y: 0, width: 10 }), /markWideZone needs a box/);
  assert.throws(() => session.caption(" "), /non-empty text/);
  await assert.rejects(() => session.fastForward(() => {}, { speed: 1 }), /above 1/);
  await assert.rejects(() => session.redact([]), /at least one target/);
  await assert.rejects(() => session.redact({ nope: true }), /CSS selectors, Playwright locators/);
  await assert.rejects(() => session.shortcut("", { platform: "macos" }), /Invalid shortcut/);
  await assert.rejects(() => session.shortcut("Meta+K", { platform: "amiga" }), /platform/);
  await assert.rejects(() => session.typeText({}, ""), /non-empty text/);
});

test("finishAndRender writes a screenplay with auto camera, captions, redactions and shortcut platform", async () => {
  const tools = await fakeTools();
  const outDir = path.join(tools.dir, "auto");
  const { session, emitFrameAt } = await fakeSession({ platform: "linux" });
  const t0 = Date.now();
  emitFrameAt(t0 + 6000);
  session.caption("Search every meeting");
  await session.redact({ x: 10, y: 10, width: 100, height: 20 });
  await session.shortcut("ControlOrMeta+k", { dwellMs: 0 });
  session.recordAction({ wallMs: t0 + 3000, box: { x: 1200, y: 760, width: 60, height: 30 }, type: "click" });
  const result = await session.finishAndRender({ cirroPath: tools.cirro, ffmpegPath: tools.ffmpeg, outDir, name: "demo", autoZoom: true });
  const screenplay = JSON.parse(await fs.readFile(result.screenplayPath, "utf8"));

  assert.equal(screenplay.recording.platform, "linux");
  assert.deepEqual(
    screenplay.recording.events.map(({ type, key, modifiers }) => ({ type, key, modifiers })),
    [{ type: "shortcut", key: "K", modifiers: ["Control"] }],
  );
  assert.equal(screenplay.edit.camera[0].zoom, 1);
  const shot = screenplay.edit.camera.find((k) => k.zoom > 1);
  assert.ok(shot.center.x + 1280 / (2 * shot.zoom) <= 1280.1 && shot.center.y + 800 / (2 * shot.zoom) <= 800.1, "a corner beat must not push the view past the frame");
  assert.equal(screenplay.edit.captions[0].text, "Search every meeting");
  assert.deepEqual(screenplay.edit.redactions, [{ start_ms: 0, end_ms: screenplay.edit.clips[0].end_ms, rect: { x: 4, y: 4, width: 112, height: 32 } }]);
  assert.deepEqual(screenplay.edit.cover, { at_ms: 0 }, "the classic preset keeps the first frame as cover");
  assert.ok(result.mp4.endsWith("demo.mp4") && result.webm.endsWith("demo.webm") && result.gif === undefined);
  await Promise.all([fs.access(result.mp4), fs.access(result.webm)]);
  await assert.rejects(() => fs.access(path.join(outDir, "render.webm")), /ENOENT/);
});

test("finishAndRender lets a manual camera override auto zoom", async () => {
  const tools = await fakeTools();
  const { session, emitFrameAt } = await fakeSession();
  const t0 = Date.now();
  emitFrameAt(t0 + 4000);
  session.recordAction({ wallMs: t0 + 2000, box: { x: 600, y: 380, width: 60, height: 30 } });
  const camera = [
    { at_ms: 0, center: { x: 640, y: 400 }, zoom: 1 },
    { at_ms: 99_999, center: { x: 300, y: 300 }, zoom: 2 },
  ];
  const result = await session.finishAndRender({ cirroPath: tools.cirro, ffmpegPath: tools.ffmpeg, outDir: path.join(tools.dir, "manual"), name: "demo", autoZoom: true, camera, formats: ["mp4"] });
  const screenplay = JSON.parse(await fs.readFile(result.screenplayPath, "utf8"));
  assert.deepEqual(
    screenplay.edit.camera.map((k) => [k.zoom, k.center.x]),
    [
      [1, 640],
      [2, 300],
    ],
  );
  assert.ok(screenplay.edit.camera[1].at_ms < screenplay.edit.clips.at(-1).end_ms, "manual keyframes clamp into the story");
  assert.equal(result.webm, undefined);
});

test("wrapNativeRecording validates every argument before reading the source", async () => {
  const base = { cirroPath: "/missing/cirro", outDir: "/tmp/never-written", name: "native", sourcePath: "/missing/source.webm" };
  await assert.rejects(() => wrapNativeRecording({ ...base, name: "../x" }), /Invalid name/);
  await assert.rejects(() => wrapNativeRecording({ ...base, sourcePath: "" }), /sourcePath/);
  await assert.rejects(() => wrapNativeRecording({ ...base, formats: ["avi"] }), /formats/);
  await assert.rejects(() => wrapNativeRecording({ ...base, events: [{ type: "tap", source_ms: 0 }] }), /unknown type "tap"/);
  await assert.rejects(() => wrapNativeRecording({ ...base, events: [{ type: "click", source_ms: -5, position: { x: 1, y: 1 } }] }), /source_ms/);
  await assert.rejects(() => wrapNativeRecording({ ...base, events: [{ type: "click", source_ms: 0 }] }), /point coordinates/);
  await assert.rejects(() => wrapNativeRecording({ ...base, events: [{ type: "drag", source_ms: 0, from: { x: 1, y: 1 } }] }), /point coordinates/);
  await assert.rejects(() => wrapNativeRecording({ ...base, events: [{ type: "click", source_ms: 0, position: { x: 1, y: 1 }, box: { x: 0, y: 0, width: -1, height: 2 } }] }), /events\[0\] needs a box/);
  await assert.rejects(() => wrapNativeRecording({ ...base, stage: { aspect: "2:1" } }), /Unknown aspect/);
  await assert.rejects(() => wrapNativeRecording(base), /ENOENT/);
});

test("idle pointer fades on story time and returns for the next real action", () => {
  const position = { x: 4, y: 6 };
  const alpha = cursorOpacity([
    { type: "click", source_ms: 1000, position },
    { type: "move", source_ms: 2100, position },
    { type: "typing", source_ms: 2600 },
    { type: "scroll", source_ms: 4000, position },
    { type: "drag", source_ms: 5800, from: position, to: { x: 22, y: 10 } },
    { type: "double_click", source_ms: 7800, position },
  ], [{ start_ms: 0, end_ms: 6000, speed: 2 }, { start_ms: 8000, end_ms: 10000 }], 5000, 100, 1500);
  const at = (ms) => alpha[1 + ms / 10];
  assert.equal(alpha[0], 0, "cover in a quiet moment");
  assert.deepEqual([at(0), at(500), at(1200), at(1380), at(1600)], [0, 255, 255, 0, 0]);
  assert.ok(at(1290) > 0 && at(1290) < 255);
  assert.ok(at(1950) > 0 && at(1950) < 255);
  assert.deepEqual([at(2000), at(2800), at(2900), at(3900)], [255, 255, 255, 0]);
});

test("the fade mask keeps every WebM frame in sync at 30 fps", { skip: !hasFfmpeg }, async () => {
  const dir = await tempDir("cursor-clock-");
  const input = path.join(dir, "input.webm");
  const output = path.join(dir, "out.mp4");
  const cursorLayer = await writeCursorLayer(dir, { width: 64, height: 48, fps: 30 }, Buffer.alloc(30, 255));
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "nullsrc=s=64x48:r=30:d=1,geq=lum='20+6*N':cb=128:cr=128", "-c:v", "libvpx-vp9", "-lossless", "1", input]);
  await fs.copyFile(input, cursorLayer.video);
  await exportCursorVideo({ ffmpegPath: "ffmpeg", input, outputs: [output], cursorLayer });
  const frames = execFileSync("ffmpeg", ["-v", "error", "-i", output, "-vf", "scale=1:1,format=gray", "-f", "rawvideo", "-"]);
  assert.equal(frames.length, 30);
  assert.ok(frames.every((value, i) => i === 0 || value > frames[i - 1]));
});

test("cursor modes preserve keyboard events and skip unnecessary renders", async () => {
  const tools = await fakeTools();
  const sourcePath = path.join(tools.dir, "input.mp4");
  await fs.writeFile(sourcePath, "");
  const shortcut = { type: "shortcut", source_ms: 300, key: "A", modifiers: ["Control"] };
  const options = { cirroPath: tools.cirro, ffmpegPath: tools.ffmpeg, sourcePath, outDir: tools.dir, name: "demo", formats: ["mp4"], stage: false, contactSheet: false, sampleFrames: false };
  const events = [shortcut, { type: "move", source_ms: 500, position: { x: 1, y: 2 } }];
  await assert.rejects(() => wrapNativeRecording({ ...options, cursor: "wrong" }), /cursor must/);
  for (const cursor of ["always", "hidden", "auto"]) {
    const take = await wrapNativeRecording({ ...options, cursor, events });
    const script = JSON.parse(await fs.readFile(take.screenplayPath, "utf8"));
    assert.deepEqual(script.recording.events, cursor === "hidden" ? [shortcut] : events);
    assert.deepEqual((await fs.readdir(path.dirname(take.screenplayPath))).sort(), ["demo.mp4", "screenplay.json"]);
  }
  await wrapNativeRecording({ ...options, events: [shortcut] });
  assert.equal((await tools.calls("cirro")).filter(([verb]) => verb === "render").length, 5);
  assert.equal((await tools.calls("ffmpeg")).filter((args) => args.join(" ").includes("maskedmerge")).length, 1);
});

test("wrapNativeRecording strips hints, keeps an absolute source path and frames pointer beats", async () => {
  const tools = await fakeTools();
  const sourcePath = path.join(tools.dir, "native.webm");
  await fs.writeFile(sourcePath, "original");
  const result = await wrapNativeRecording({
    cirroPath: tools.cirro,
    ffmpegPath: tools.ffmpeg,
    sourcePath,
    outDir: tools.dir,
    name: "native",
    stage: false,
    autoZoom: true,
    formats: ["mp4", "webm"],
    contactSheet: false,
    platform: "windows",
    events: [
      { type: "shortcut", source_ms: 500, key: "P", modifiers: ["Control", "Shift"] },
      { type: "click", source_ms: 2000, position: { x: 400, y: 300 }, label: "Open file", zoom: 1.4 },
    ],
  });
  const screenplay = JSON.parse(await fs.readFile(result.screenplayPath, "utf8"));
  assert.equal(await fs.readFile(sourcePath, "utf8"), "original");
  assert.equal(screenplay.recording.path, sourcePath);
  assert.equal(screenplay.recording.platform, "windows");
  assert.deepEqual(
    screenplay.recording.events.map((event) => Object.keys(event).sort()),
    [
      ["key", "modifiers", "source_ms", "type"],
      ["position", "source_ms", "type"],
    ],
  );
  assert.equal(screenplay.edit.camera.find((k) => k.zoom > 1).zoom, 1.4);
  assert.deepEqual(screenplay.render, { width: 1280, height: 800, fps: 30 });
});

test("studio stage, GIF and contact sheet render through real ffmpeg without a browser", { skip: !hasFfmpeg && "ffmpeg with the gradients filter is not installed" }, async () => {
  const dir = await tempDir("studio-stage-");
  const input = path.join(dir, "in.mp4");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=s=320x200:r=12:d=1", "-pix_fmt", "yuv420p", input]);
  const output = path.join(dir, "staged.mp4");
  const { layout, renderer } = await applyStudioStage({ input, output, theme: "midnight", aspect: "1:1", fps: 12 });
  assert.equal(renderer, "ffmpeg");
  assert.equal(layout.width, layout.height);
  const banner = spawnSync("ffmpeg", ["-hide_banner", "-i", output], { encoding: "utf8" }).stderr;
  assert.match(banner, new RegExp(`, ${layout.width}x${layout.height}[ ,]`));

  const gif = await exportGif({ input: output, output: path.join(dir, "staged.gif"), fps: 8, width: 160 });
  assert.match(spawnSync("ffmpeg", ["-hide_banner", "-i", gif], { encoding: "utf8" }).stderr, /Video: gif.*, 160x160/);

  const still = path.join(dir, "still.png");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", input, "-frames:v", "1", still]);
  const sheet = await exportContactSheet({ frames: [{ path: still }, { path: still }], output: path.join(dir, "sheet.png"), columns: 2, cellWidth: 200 });
  assert.match(spawnSync("ffmpeg", ["-hide_banner", "-i", sheet], { encoding: "utf8" }).stderr, /, 472x182[ ,]/);
  await assert.rejects(() => applyStudioStage({ input, output: path.join(dir, "x.mov") }), /needs .mp4 or .webm/);
});

test("computeReadingDwell reads about 220 words a minute between a floor and a ceiling", () => {
  assert.equal(computeReadingDwell(), 1100, "no words still earns the floor");
  assert.equal(computeReadingDwell({ words: 4 }), 1641);
  assert.equal(computeReadingDwell({ words: 11, wpm: 220 }), 3550);
  assert.equal(computeReadingDwell({ words: 500 }), 5000, "a full page never stalls past the ceiling");
  assert.equal(computeReadingDwell({ words: 22, wpm: 440 }), 3550, "a faster reader halves the reading part");
  assert.equal(computeReadingDwell({ words: 0, minMs: 0, baseMs: 0 }), 0);
  for (const bad of [{ words: -1 }, { words: Number.NaN }, { baseMs: -5 }, { minMs: Infinity }, { maxMs: -1 }]) assert.throws(() => computeReadingDwell(bad), /finite, non-negative/);
  for (const wpm of [0, -220, Infinity, Number.NaN]) assert.throws(() => computeReadingDwell({ words: 3, wpm }), /wpm must be a finite, positive number/);
});

test("planContentWait takes the longest wait, caps media and the total, and keeps a floor", () => {
  assert.equal(planContentWait(), 950);
  assert.equal(planContentWait({ readingMs: 1641, animationMs: 1200 }), 1641);
  assert.equal(planContentWait({ readingMs: 1200, mediaMs: 2400.4 }), 2400);
  assert.equal(planContentWait({ mediaMs: 9000 }), 7000, "a long video caps at maxMediaMs");
  assert.equal(planContentWait({ animationMs: 9000 }), 8000, "nothing passes maxTotalMs");
  assert.equal(planContentWait({ readingMs: 100, minMs: 0 }), 100);
  assert.equal(planContentWait({ mediaMs: 3000, maxMediaMs: 1000, maxTotalMs: 900, minMs: 0 }), 900);
  for (const bad of [{ readingMs: -1 }, { mediaMs: Number.NaN }, { animationMs: Infinity }, { minMs: -1 }, { maxMediaMs: -2 }, { maxTotalMs: Number.NaN }]) {
    assert.throws(() => planContentWait(bad), /finite, non-negative/, JSON.stringify(bad));
  }
});

test("reading-paced presets wait for content while classic keeps its fixed dwell", () => {
  for (const name of ["pr", "landing", "docs"]) assert.deepEqual([PRESETS[name].pacing.readingWpm, PRESETS[name].pacing.waitForAnimations], [220, true], name);
  for (const name of ["social", "terminal"]) assert.equal(PRESETS[name].pacing.waitForAnimations, undefined, name);
  assert.equal(resolvePreset().pacing.waitForAnimations, undefined);
});

test("fastForward takes a finished wall-time span as well as a function", async () => {
  const tools = await fakeTools();
  const { session, emitFrameAt } = await fakeSession();
  const t0 = Date.now();
  emitFrameAt(t0 + 8000);
  await session.fastForward({ startWallMs: t0 + 1000, endWallMs: t0 + 4000, speed: 3 });
  assert.equal(await session.fastForward(async () => "done", { speed: 2 }), "done");
  const result = await session.finishAndRender({ cirroPath: tools.cirro, ffmpegPath: tools.ffmpeg, outDir: path.join(tools.dir, "span"), name: "demo", formats: ["mp4"] });
  const { clips } = JSON.parse(await fs.readFile(result.screenplayPath, "utf8")).edit;
  const sped = clips.find((clip) => clip.speed === 3);
  assert.ok(sped && Math.abs(sped.end_ms - sped.start_ms - 3000) <= 40, `expected a 3 s clip at 3x, got ${JSON.stringify(clips)}`);
});

test("fastForward rejects bad spans, slow speeds and nesting with the function form", async () => {
  const { session } = await fakeSession();
  const t0 = Date.now();
  await assert.rejects(() => session.fastForward("build"), /needs a function to run or a \{ startWallMs, endWallMs, speed \} span/);
  await assert.rejects(() => session.fastForward({ startWallMs: t0, endWallMs: t0 }), /endWallMs after startWallMs/);
  await assert.rejects(() => session.fastForward({ startWallMs: t0, endWallMs: Number.NaN }), /finite startWallMs and endWallMs/);
  await assert.rejects(() => session.fastForward({ startWallMs: t0, endWallMs: t0 + 10, speed: 1 }), /above 1/);
  await assert.rejects(() => session.fastForward({ startWallMs: t0, endWallMs: t0 + 10, speed: Infinity }), /above 1/);
  await assert.rejects(() => session.fastForward(() => session.fastForward({ startWallMs: t0, endWallMs: t0 + 10 })), /cannot nest/);
  await assert.rejects(() => session.fastForward(() => session.fastForward(() => {})), /cannot nest/);
  await session.fastForward({ startWallMs: t0, endWallMs: t0 + 10 });
});

test("autoStart: false waits for startCapture, which starts the screencast once", async () => {
  const { session, log } = await fakeSession({ autoStart: false });
  assert.equal(session.frames.length, 0);
  assert.ok(!log.includes("Page.startScreencast"), "no screencast before startCapture");
  await assert.rejects(() => session.finishAndRender({ cirroPath: "/missing/cirro", outDir: "/tmp/never-written", name: "demo" }), /needs a started capture/);
  const starting = session.startCapture();
  assert.equal(session.startCapture(), starting, "every call shares one start");
  await Promise.all([starting, session.startCapture()]);
  assert.equal(log.filter((entry) => entry === "Page.startScreencast").length, 1);
  assert.equal(session.frames.length, 1);
  await session.close();
});

test("close works on a session whose capture never started", async () => {
  const { session, log } = await fakeSession({ autoStart: false });
  await session.close();
  assert.ok(log.includes("close") && !log.includes("Page.startScreencast"));
});

/** The page loads, then its fonts and paint settle, then the screencast starts. */
function assertPaintsBeforeCapture(log) {
  const loaded = log.indexOf("setContent");
  const painted = log.indexOf("fonts.ready", loaded);
  assert.ok(loaded >= 0 && painted > loaded && log.indexOf("Page.startScreencast") > painted, `capture must start after the page paints, got ${log.join(", ")}`);
}

test("recordTerminalDemo starts capture after the page paints and leaves its own chrome unstaged", async () => {
  const tools = await fakeTools();
  const { browser, log } = fakeBrowser();
  const result = await recordTerminalDemo(browser, {
    steps: [{ type: "pause", ms: 5 }],
    introMs: 0,
    outroMs: 0,
    cirroPath: tools.cirro,
    ffmpegPath: tools.ffmpeg,
    outDir: path.join(tools.dir, "terminal"),
    name: "demo",
    contactSheet: false,
  });
  assertPaintsBeforeCapture(log);
  assert.equal(browser.contexts, 1, "the terminal preset stage would open a second context for the studio backdrop");
  const calls = await tools.calls("ffmpeg");
  assert.ok(calls.some((args) => args.includes("+faststart") && args.at(-1) === result.mp4), "the mp4 comes from the plain encode, not the stage");
  assert.ok(result.gif && result.poster);
});

test("recordSceneDemo keeps a staged preset unstaged and starts capture after the page paints", async () => {
  const tools = await fakeTools();
  const { browser, log } = fakeBrowser();
  const result = await recordSceneDemo(browser, {
    template: "onboarding-permission",
    reducedMotion: "reduce",
    holdMs: 10,
    preset: "pr",
    contactSheet: false,
    cirroPath: tools.cirro,
    ffmpegPath: tools.ffmpeg,
    outDir: path.join(tools.dir, "scene"),
    name: "scene",
  });
  assertPaintsBeforeCapture(log);
  assert.equal(browser.contexts, 1);
  assert.ok(result.mp4.endsWith("scene.mp4"));
});

// Live checks use the Playwright Chromium that the qa plugin installs, and skip when it is not there.
const liveBrowser = await launchChromium();
after(() => liveBrowser?.close());
const live = { skip: !liveBrowser && "Playwright Chromium is not installed (npm ci --prefix plugins/qa)" };

test("startCapture after setContent makes frame 0 the page, never a blank one", live, async () => {
  const session = await createCdpCirroSession(liveBrowser, { autoStart: false, width: 640, height: 400 });
  try {
    await session.page.setContent("<body style='margin:0;background:#123456'></body>");
    await Promise.all([session.startCapture(), session.startCapture()]);
    const pixel = await session.page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/jpeg;base64,${b64}`;
      await img.decode();
      const canvas = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height });
      const context = canvas.getContext("2d");
      context.drawImage(img, 0, 0);
      return [...context.getImageData(20, 20, 1, 1).data.slice(0, 3)];
    }, session.frames[0].jpeg.toString("base64"));
    assert.ok(Math.abs(pixel[0] - 0x12) < 12 && Math.abs(pixel[1] - 0x34) < 12 && Math.abs(pixel[2] - 0x56) < 12, `frame 0 shows ${pixel}, not the page color`);
  } finally {
    await session.close();
  }
});

test("waitForContentReady holds for reading time and scoped animations and skips loops and ambient motion unscoped", live, async () => {
  const session = await createCdpCirroSession(liveBrowser, { width: 640, height: 400 });
  try {
    await session.page.setContent(`<style>
      body { margin: 0; font: 16px sans-serif; }
      #ambient { position: fixed; inset: 0; z-index: -1; animation: drift 30s linear infinite; }
      #panel { width: 300px; height: 200px; animation: fade 1200ms ease-out both; }
      #spin { width: 60px; height: 60px; background: #f80; animation: spin 900ms linear infinite; }
      #hidden { display: none; }
      @keyframes fade { from { opacity: 0; } }
      @keyframes spin { to { transform: rotate(360deg); } }
      @keyframes drift { to { transform: translateX(10px); } }
    </style><div id="ambient"></div><div id="panel"><p>Search every meeting fast</p><div id="spin"></div><p id="hidden">not shown at all</p></div>`);
    let startMs = Date.now();
    const scoped = await session.waitForContentReady("#panel");
    const scopedMs = Date.now() - startMs;
    assert.equal(scoped.words, 4, "hidden text does not count");
    assert.equal(scoped.readingMs, 1641);
    assert.equal(scoped.mediaMs, 0);
    assert.ok(scoped.animationMs >= 800 && scoped.animationMs <= 1250, `the fade and one spin cycle, got ${scoped.animationMs}`);
    assert.equal(scoped.holdMs, 1641);
    assert.ok(scopedMs >= 1600 && scopedMs < 2600, `held ${scopedMs} ms`);

    startMs = Date.now();
    const wide = await session.waitForContentReady(undefined, { wordsBefore: 4, sinceMs: startMs - 500 });
    assert.deepEqual([wide.words, wide.readingMs, wide.animationMs, wide.holdMs], [0, 0, 0, 950], "loops and the 30 s drift never hold an unscoped wait");
    assert.ok(Date.now() - startMs < 800, "the hold counts from sinceMs");
    await assert.rejects(() => session.waitForContentReady(42), /CSS selector or a Playwright locator/);
  } finally {
    await session.close();
  }
});

const hasVpx = hasFfmpeg && spawnSync("ffmpeg", ["-hide_banner", "-encoders"], { encoding: "utf8" }).stdout?.includes("libvpx");
test("feature tours play a piped WebM to its end and close on the last feature with reduced motion", { skip: live.skip || !hasVpx }, async () => {
  const bytes = execFileSync("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=s=160x120:r=24:d=0.6", "-c:v", "libvpx", "-f", "webm", "pipe:1"]);
  const media = { video: "data:video/webm;base64," + bytes.toString("base64") };
  const spec = { template: "spotlight-card", headline: "Demo", cta: { label: "Open" }, keepOpen: true, introMs: 0, outroMs: 0, holdMs: 100 };
  for (const reducedMotion of ["no-preference", "reduce"]) {
    const first = reducedMotion === "reduce" ? { video: "/not-used.webm" } : media;
    const features = [{ title: "First", media: first, dwellMs: 0 }, { title: "Last", media, dwellMs: 0 }];
    const { session } = await recordSceneDemo(liveBrowser, { ...spec, features, reducedMotion });
    try {
      const page = session.page;
      assert.equal(await page.locator(".feature.on h2").textContent(), "Last");
      assert.equal(await page.locator(".device.on video").evaluate((clip) => clip.ended), reducedMotion !== "reduce");
      assert.equal(await page.evaluate(() => document.body.classList.contains("finished")), true);
      if (reducedMotion === "reduce") assert.equal(await page.locator(".tail").evaluate((el) => getComputedStyle(el).opacity), "1");
    } finally {
      await session.close();
    }
  }
});

test("waitForContentReady holds a looping video until it wraps, then settles", { skip: live.skip || (!hasVpx && "ffmpeg with libvpx is not installed") }, async () => {
  const dir = await tempDir("cirro-video-");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=s=160x120:r=24:d=1", "-c:v", "libvpx", "-b:v", "200k", path.join(dir, "clip.webm")]);
  await fs.writeFile(path.join(dir, "index.html"), `<body style="margin:0"><video id="clip" src="clip.webm" autoplay muted loop playsinline width="160" height="120"></video></body>`);
  const session = await createCdpCirroSession(liveBrowser, { width: 640, height: 400 });
  try {
    await session.page.goto(pathToFileURL(path.join(dir, "index.html")).href);
    const report = await session.waitForContentReady("#clip");
    assert.ok(report.mediaMs >= 350 && report.mediaMs < 2200, `one 1 s cycle plus the settle beat, got ${report.mediaMs} ms`);
    assert.equal(report.holdMs, Math.max(950, report.mediaMs));
    await session.page.evaluate(() => document.body.replaceChildren(Object.assign(document.createElement("video"), { id: "still", src: "clip.webm", muted: true, width: 160, height: 120 })));
    const paused = await session.waitForContentReady("#still");
    assert.deepEqual([paused.mediaMs, paused.holdMs], [0, 950], "a paused video without autoplay never holds the beat");
  } finally {
    await session.close();
  }
});

test("moveAndClick scrolls smoothly and records the same intermediate positions the page sees", live, async () => {
  const session = await createCdpCirroSession(liveBrowser, { width: 640, height: 400 });
  try {
    await session.page.setContent('<button style="margin:1200px 0">Metrics</button><footer style="position:fixed;inset:auto 0 0;height:48px"></footer>');
    await session.page.evaluate(() => {
      window.moves = [];
      window.offsets = [];
      addEventListener("pointermove", (e) => moves.push([e.clientX, e.clientY]));
      addEventListener("scroll", () => offsets.push(scrollY));
      document.querySelector("button").onclick = () => { window.clicked = true };
    });
    await session.moveAndClick(session.page.locator("button"), { dwellMs: 0 });
    const { moves, offsets, clicked } = await session.page.evaluate(() => ({ moves, offsets, clicked }));
    assert.ok(clicked && offsets.length > 1);
    const path = session.events.slice(0, -2);
    assert.ok(path.length > 10);
    // Playwright moves to the same coordinates again for the click and hold.
    assert.deepEqual(moves.slice(0, path.length), path.map(({ position: { x, y } }) => [x, y]));
    assert.equal(session.actions[0].wallMs, session.events.at(-2).wallMs);
  } finally {
    await session.close();
  }
});

test("moveAndClick keeps an already visible control aligned inside a clipped panel", live, async () => {
  const session = await createCdpCirroSession(liveBrowser, { width: 640, height: 400 });
  try {
    await session.page.setContent('<main style="width:320px;overflow:hidden"><div style="width:640px"><button style="margin-left:240px">Allow</button></div></main>');
    await session.moveAndClick(session.page.locator("button"), { dwellMs: 0, settleMs: 0, glideMs: 40, preClickMs: 20, clickHoldMs: 20 });
    assert.equal(await session.page.locator("main").evaluate((el) => el.scrollLeft), 0);
  } finally {
    await session.close();
  }
});

test("moveAndClick rejects a missed checkbox before emitting input and accepts its visible control", live, async () => {
  const session = await createCdpCirroSession(liveBrowser, { width: 640, height: 400 });
  try {
    const { page } = session;
    await page.setContent(`<label><span style="position:absolute;top:120px;clip-path:inset(50%)">
      <input type="checkbox" aria-label="Complete task"></span>
      <span data-slot="checkbox-control" style="display:block;width:16px;height:16px"></span></label>`);
    const input = page.getByRole("checkbox");
    await assert.rejects(session.moveAndClick(input, { scroll: false }), /visible checkbox/);
    await session.moveAndClick(page.locator("[data-slot]"), { scroll: false, dwellMs: 0 });
    assert.deepEqual(session.actions.at(-1).box, await page.locator("[data-slot]").boundingBox());
    assert.equal(await input.isChecked(), true);
    assert.equal(session.events.filter((event) => event.type === "click").length, 1);
  } finally {
    await session.close();
  }
});

test("moveAndClick frames the focus target with the trigger and holds the camera through the wait", live, async () => {
  const session = await createCdpCirroSession(liveBrowser, { width: 640, height: 400, pacing: { glideMs: 40, preClickMs: 20, clickHoldMs: 20 } });
  try {
    await session.page.setContent(`<body style="margin:0">
      <button id="tab" style="position:absolute;left:20px;top:20px;width:80px;height:30px">Tab</button>
      <section id="panel" style="position:absolute;left:20px;top:70px;width:500px;height:300px">Panel</section></body>`);
    await session.moveAndClick(session.page.locator("#tab"), { focus: "#panel", dwellMs: 0 });
    assert.deepEqual(session.actions.at(-1).box, { x: 20, y: 20, width: 500, height: 350 });
    assert.deepEqual(session.actions.at(-1).targets, [{ x: 20, y: 20, width: 80, height: 30 }], "captions are checked against the control, not the panel");
    await session.page.evaluate(() => {
      const list = document.createElement("ul");
      list.style = "position:absolute;left:20px;top:340px;margin:0;padding:0;list-style:none";
      list.innerHTML = '<li style="width:520px;height:40px"><button id="title" style="width:120px;height:20px">Title</button> Unassigned</li>';
      document.body.append(list);
    });
    await session.moveAndClick(session.page.locator("#title"), { dwellMs: 0 });
    assert.deepEqual(session.actions.at(-1).targets.at(-1), { x: 20, y: 340, width: 520, height: 40 }, "a button inside a list row brings its row");
    await session.page.evaluate(() => { document.querySelector("li").innerHTML = '<input style="box-sizing:border-box;width:200px;height:30px;margin:0;display:block">'; });
    await session.typeText(session.page.locator("input"), "a", { click: false, dwellMs: 0 });
    assert.deepEqual(session.actions.at(-1).targets, [{ x: 20, y: 340, width: 200, height: 30 }]);
    await session.page.evaluate(() => document.querySelector("ul").remove());
    assert.ok(session.actions.at(-1).endWallMs >= session.actions.at(-1).wallMs);

    await session.moveAndClick(session.page.locator("#tab"), { waitForContent: "#panel", focus: session.page.locator("#panel") });
    const action = session.actions.at(-1);
    assert.ok(action.endWallMs - action.wallMs >= 950, `the camera holds through the content wait, got ${action.endWallMs - action.wallMs} ms`);
    await session.page.evaluate(() => {
      const panel = document.querySelector("#panel");
      panel.textContent = "Read your meeting notes";
      document.querySelector("#tab").onclick = () => { panel.firstChild.data = "Review your action items"; };
    });
    await session.moveAndClick(session.page.locator("#tab"), { waitForContent: true });
    const replacement = session.actions.at(-1);
    assert.ok(replacement.endWallMs - replacement.wallMs >= 1600, "equally long replacement text still needs reading time");
    await assert.rejects(() => session.moveAndClick(session.page.locator("#tab"), { focus: {}, dwellMs: 0 }), /focus takes a CSS selector/);
  } finally {
    await session.close();
  }
});

test("finishAndRender picks a settled poster without a preset and samples After reveal frames", async () => {
  const tools = await fakeTools();
  const { session, emitFrameAt } = await fakeSession();
  const start = session.frames[0].wallMs;
  session.recordAction({ wallMs: start + 100, endWallMs: start + 1100, box: { x: 20, y: 20, width: 200, height: 120 }, type: "click" });
  emitFrameAt(start + 2000);
  const res = await session.finishAndRender({
    cirroPath: tools.cirro,
    ffmpegPath: tools.ffmpeg,
    outDir: path.join(tools.dir, "reveal"),
    name: "demo",
    formats: ["mp4", "poster"],
    sampleFrames: true,
    contactSheet: false,
  });
  const screenplay = JSON.parse(await fs.readFile(res.screenplayPath, "utf8"));
  assert.equal(screenplay.edit.cover.at_ms, 0, "the video starts at the beginning without a flash of the poster");
  const poster = (await tools.calls("cirro")).find((args) => args.includes(path.join(tools.dir, "reveal", "poster-frame.png")));
  assert.ok(Number(poster[poster.indexOf("--at-ms") + 1]) > 0, "the separate poster shows the settled result");
  assert.ok(res.samples.some((sample) => path.basename(sample) === "at-950.png"), `expected After reveal sample at-950.png, got ${res.samples.join(", ")}`);
});

test("drag emits intermediate move waypoints before the drag event at release", live, async () => {
  const session = await createCdpCirroSession(liveBrowser, { width: 640, height: 400, pacing: { glideMs: 40, preClickMs: 20, clickHoldMs: 20, dwellMs: 0 } });
  try {
    await session.page.setContent(`<body style="margin:0"><div id="handle" style="position:absolute;left:100px;top:100px;width:40px;height:40px;background:#f50"></div></body>`);
    await session.drag(session.page.locator("#handle"), { x: 400, y: 120 }, { dragMs: 240, scroll: false, dwellMs: 0 });
    const dragIndex = session.events.findIndex((event) => event.type === "drag");
    assert.ok(dragIndex > 2, `expected intermediate moves before drag, got ${dragIndex}`);
    const movesBefore = session.events.slice(0, dragIndex).filter((event) => event.type === "move");
    assert.ok(movesBefore.some((event) => event.position.x > 130 && event.position.x < 390), "expected mid-drag move waypoint");
    const releaseMove = session.events[dragIndex + 1];
    assert.equal(releaseMove.type, "move");
    assert.equal(releaseMove.wallMs, session.events[dragIndex].wallMs, "drag event shares release timestamp");
  } finally {
    await session.close();
  }
});

test("replacePiiText swaps each sensitive type for its placeholder and leaves ordinary numbers alone", () => {
  const p = REDACTION_PLACEHOLDERS;
  const cases = [
    ["+15550109999", p.phone],
    ["2000.99 USD", p.price],
    ["Mail jane.doe@acme.io today", `Mail ${p.email} today`],
    ["Call +1 415-555-0123 or (555) 010-0199", `Call ${p.phone} or ${p.phone}`],
    ["Total $1,299.99 or 12 EUR", `Total ${p.price} or ${p.price}`],
    ["sk-proj-abc123def456ghi789 ghp_abcdefghijklmnopqrstuvwxyz012345 AKIAIOSFODNN7EXAMPLE", `${p.key} ${p.key} ${p.key}`],
    ["AIzaSyA1234567890abcdefghijklmnopqrstu glpat-abcdefghijklmnop1234 xapp-1-ABC-123-abcdef", `${p.key} ${p.key} ${p.key}`],
    ["Authorization: Bearer abcdefghijkl", `Authorization: Bearer ${p.key}`],
    ["Card 4111 1111 1111 1111", `Card ${p.card}`],
    ["SSN 123-45-6789 uuid 550e8400-e29b-41d4-a716-446655440000 order 123456789", `SSN ${p.id} uuid ${p.id} order ${p.id}`],
    ["host 10.0.0.12", `host ${p.ip}`],
    ["/Users/Jane Doe/dev/app and /home/bob/x", `${p.path}/dev/app and ${p.path}/x`],
  ];
  for (const [input, expected] of cases) assert.equal(replacePiiText(input), expected, input);
  const ordinary = "2026-12-21 21.12.2026 v1.2.3 version 10.15.7 1280x800 16px 1920 1080 12:30 3.14159 10,000 users /Users/Shared/cache";
  assert.equal(replacePiiText(ordinary), ordinary);
  const all = Object.values(p).join(" | ");
  assert.equal(replacePiiText(all), all, "every placeholder maps to itself, so a rescan never rewrites it");
  assert.equal(replacePiiText("jane@acme.io", { email: "sam@example.org" }), "sam@example.org");
  assert.ok(Object.isFrozen(p));
  assert.throws(() => replacePiiText("x", { ssn: "1" }), /Unknown placeholder type "ssn"/);
  assert.throws(() => replacePiiText("x", { email: " " }), /non-empty string/);
});

test("redact and autoRedact validate modes, windows and placeholders before touching the page", async () => {
  const { session } = await fakeSession();
  const rect = { x: 1, y: 1, width: 10, height: 10 };
  await assert.rejects(() => session.redact(rect, { mode: "placeholder" }), /needs mode: "mask"/);
  await assert.rejects(() => session.redact("#a", { mode: "blur" }), /mode must be/);
  await assert.rejects(() => session.redact("#a", { mode: "placeholder", startMs: Date.now() }), /needs mode: "mask"/);
  await assert.rejects(() => session.redact("#a", { placeholder: { type: "ssn" } }), /Unknown placeholder type/);
  await assert.rejects(() => session.redact("#a", { placeholder: "" }), /must not be empty/);
  await assert.rejects(() => session.redact(rect, { pad: -1 }), /redact pad/);
  const { browser } = fakeBrowser();
  await assert.rejects(() => createCdpCirroSession(browser, { autoRedact: "blur" }), /autoRedact must be/);
  assert.equal(browser.contexts, 0, "a bad autoRedact fails before the browser opens a context");
});

test("finishAndRender rejects reserved names and bad render settings while the capture keeps running", async () => {
  const { session } = await fakeSession();
  const base = { cirroPath: "/missing/cirro", outDir: "/tmp/never-written", name: "demo" };
  for (const name of ["render", "stage", "screenplay", "poster-frame", "concat", "frames", "samples"]) {
    await assert.rejects(() => session.finishAndRender({ ...base, name }), /Invalid name/, name);
  }
  await assert.rejects(() => session.finishAndRender({ ...base, stage: "neon" }), /stage must be true, false or an options object/);
  await assert.rejects(() => session.finishAndRender({ ...base, fps: 0 }), /fps must be/);
  await assert.rejects(() => session.finishAndRender({ ...base, renderWidth: 1.5 }), /renderWidth/);
  await assert.rejects(() => session.finishAndRender({ ...base, gifOptions: { width: 4 } }), /GIF width/);
  await assert.rejects(() => session.finishAndRender({ ...base, contactSheet: { maxFrames: 0 } }), /maxFrames/);
  await assert.rejects(() => session.finishAndRender({ ...base, stage: { theme: { backdrop: "red;}</style><script>x</script>" } } }), /theme.backdrop/);
  assert.equal(session.frames.length, 1, "validation must run before the capture stops");
});

test("fastForward spans take the second argument's speed and refuse overlaps at once", async () => {
  const tools = await fakeTools();
  const { session, emitFrameAt } = await fakeSession();
  const t0 = Date.now();
  emitFrameAt(t0 + 8000);
  await session.fastForward({ startWallMs: t0 + 1000, endWallMs: t0 + 4000 }, { speed: 3 });
  await assert.rejects(() => session.fastForward({ startWallMs: t0 + 3000, endWallMs: t0 + 5000 }), /cannot overlap/);
  const result = await session.finishAndRender({ cirroPath: tools.cirro, ffmpegPath: tools.ffmpeg, outDir: path.join(tools.dir, "speed"), name: "demo", formats: ["mp4"] });
  const { clips } = JSON.parse(await fs.readFile(result.screenplayPath, "utf8")).edit;
  assert.equal(clips.filter((clip) => clip.speed).length, 1);
  assert.equal(clips.find((clip) => clip.speed).speed, 3);
});

test("buildFastForwardClips clamps a segment before the source and still sees overlaps with skipped short ones", () => {
  assert.deepEqual(buildFastForwardClips([{ startMs: -200, endMs: 3000, speed: 2 }], 5000), [
    { start_ms: 0, end_ms: 3000, speed: 2 },
    { start_ms: 3000, end_ms: 5000 },
  ]);
  const overlapping = [
    { startMs: 1000, endMs: 1200, speed: 2 },
    { startMs: 1100, endMs: 4000, speed: 2 },
  ];
  assert.throws(() => buildFastForwardClips(overlapping, 5000), /overlap/);
});

test("buildAutoCamera returns to a longer shot after a short beat inside it", () => {
  const options = { viewport, storyEndMs: 20_000, leadMs: 0, holdMs: 0, releaseMs: 500 };
  const long = { atMs: 1000, endMs: 6000, box: { x: 60, y: 60, width: 80, height: 30 } };
  const short = { atMs: 2000, endMs: 3000, box: { x: 1100, y: 700, width: 80, height: 30 } };
  const camera = buildAutoCamera([long, short], options);
  const shots = camera.filter((k) => k.zoom > 1);
  assert.deepEqual(
    shots.map((k) => k.at_ms),
    [2000, 3000, 6000],
  );
  assert.deepEqual(shots[2].center, shots[0].center, "the long shot resumes after the short beat");
  assert.equal(camera.at(-1).zoom, 1);
});

test("shortcut keeps a per-call platform to its own press", async () => {
  const tools = await fakeTools();
  const { session } = await fakeSession({ platform: "linux" });
  await session.shortcut("ControlOrMeta+k", { platform: "macos", dwellMs: 0 });
  await session.shortcut("ControlOrMeta+j", { dwellMs: 0 });
  assert.deepEqual(
    session.events.map((event) => event.modifiers),
    [["Meta"], ["Control"]],
  );
  const base = { cirroPath: tools.cirro, ffmpegPath: tools.ffmpeg, outDir: path.join(tools.dir, "mixed"), name: "demo", formats: ["mp4"] };
  const result = await session.finishAndRender({ ...base, platform: "macos" });
  const { recording } = JSON.parse(await fs.readFile(result.screenplayPath, "utf8"));
  assert.equal(recording.platform, "macos");
  assert.ok(recording.events.every((event) => !("platform" in event)), "the screenplay events carry no internal platform field");
});

test("wrapNativeRecording samples close beats against the last kept one and honors maxFrames 1", async () => {
  const tools = await fakeTools();
  const sourcePath = path.join(tools.dir, "beats.webm");
  await fs.writeFile(sourcePath, "");
  const events = [0, 200, 400, 600, 800, 1000].map((ms) => ({ type: "click", source_ms: ms, position: { x: 100, y: 100 } }));
  const base = { cirroPath: tools.cirro, ffmpegPath: tools.ffmpeg, sourcePath, events, stage: false, autoZoom: false, formats: ["poster"], platform: "linux" };
  const spaced = await wrapNativeRecording({ ...base, outDir: path.join(tools.dir, "spaced"), name: "spaced", contactSheet: false });
  assert.deepEqual(
    spaced.samples.map((file) => path.basename(file)),
    ["at-0.png", "at-400.png", "at-800.png"],
  );
  const pageStub = { setContent: async () => {}, evaluate: async () => {}, screenshot: async ({ path: file }) => fs.writeFile(file, "") };
  const browser = { newContext: async () => ({ newPage: async () => pageStub, close: async () => {} }) };
  const single = await wrapNativeRecording({ ...base, browser, outDir: path.join(tools.dir, "single"), name: "single", contactSheet: { maxFrames: 1 } });
  assert.equal(single.samples.length, 1);
  assert.ok(single.contactSheet.endsWith("single-contact.png") && single.poster.endsWith("single-poster.png"));
  assert.ok(!(await tools.calls("cirro")).some(([command]) => command === "render"), "a poster-only take never runs a full render");
});

test("recordHtmlDemo forwards every render option, closes its context and checks the target before opening it", async () => {
  const tools = await fakeTools();
  const { browser, log } = fakeBrowser();
  const spec = { cirroPath: tools.cirro, ffmpegPath: tools.ffmpeg, outDir: path.join(tools.dir, "html"), name: "html", formats: ["mp4"], fps: 12, renderWidth: 1001, renderHeight: 801, coverMs: 0 };
  const result = await recordHtmlDemo(browser, { html: "<p>hi</p>", width: 1280, height: 800, spec }, async () => {});
  const screenplay = JSON.parse(await fs.readFile(result.screenplayPath, "utf8"));
  assert.deepEqual(screenplay.render, { width: 1000, height: 800, fps: 12 }, "odd render sizes round down to even for yuv420p");
  assert.deepEqual(screenplay.edit.cover, { at_ms: 0 });
  assert.equal(log.at(-1), "close");

  const failing = fakeBrowser();
  await assert.rejects(() => recordHtmlDemo(failing.browser, { html: "", width: 1280, height: 800, spec }, async () => Promise.reject(new Error("beat failed"))), /beat failed/);
  assert.deepEqual(failing.log.filter((entry) => entry === "html-failed.png" || entry === "close"), ["html-failed.png", "close"], "a failed take leaves a screenshot and closes its context");
  const unopened = fakeBrowser();
  await assert.rejects(() => recordHtmlDemo(unopened.browser, { html: "", width: 1280, height: 800, spec: { ...spec, preset: "tiktok" } }, async () => {}), /Unknown preset/);
  await assert.rejects(() => recordHtmlDemo(unopened.browser, { html: "", spec: { keepOpen: true, preset: "tiktok" } }, async () => {}), /Unknown preset/);
  assert.equal(unopened.browser.contexts, 0);
});

test("studio stage validates themes, sizes and paths before any process runs", async () => {
  assert.throws(() => validateStageOptions({ theme: { base: "neon" } }), /Unknown studio theme "neon"/);
  assert.throws(() => validateStageOptions({ theme: ["slate"] }), /theme must be/);
  assert.throws(() => validateStageOptions({ theme: { accent: "red;}body{x" } }), /theme.accent/);
  assert.throws(() => validateStageOptions({ theme: { fallback: ["#000", "0x00ff00:c1=red"] } }), /theme.fallback/);
  assert.throws(() => validateStageOptions({ theme: { chrome: "toString" } }), /theme.chrome/);
  assert.throws(() => validateStageOptions({ theme: { glow: "#fff" } }), /Unknown theme field "glow"/);
  assert.throws(() => validateStageOptions({ theme: "toString" }), /Unknown studio theme/);
  assert.throws(() => validateStageOptions({ radius: -1 }), /radius/);
  assert.throws(() => validateStageOptions({ fps: 0 }), /fps/);
  assert.doesNotThrow(() => validateStageOptions({ theme: { base: "midnight", accent: "#ff8800", noise: 0, fallback: ["#000", "#123456"] } }));
  assert.throws(() => buildContactSheetTileArgs({ inputs: ["a.png"], output: "s.png", cellHeight: 10, background: "red:x" }), /background/);
  assert.throws(() => buildContactSheetTileArgs({ inputs: ["a.png"], output: "s.png", cellHeight: 10, padding: "1;x" }), /padding and margin/);
  const tiny = computeStageLayout({ videoWidth: 12, videoHeight: 8, aspect: "auto", chrome: false, padding: 0 });
  assert.ok(tiny.radius <= 4, `a 12x8 window rounds at most 4 px, got ${tiny.radius}`);

  const dir = await tempDir("studio-paths-");
  const input = path.join(dir, "in.mp4");
  await fs.writeFile(input, "");
  await assert.rejects(() => applyStudioStage({ input: "http://127.0.0.1:1/in.mp4", output: path.join(dir, "o.mp4") }), /ENOENT/);
  await assert.rejects(() => applyStudioStage({ input: dir, output: path.join(dir, "o.mp4") }), /not a regular file/);
  await assert.rejects(() => applyStudioStage({ input, output: "-f.mp4" }), /does not start with "-"/);
  await assert.rejects(() => applyStudioStage({ input, output: [] }), /at least one output/);
  await assert.rejects(() => applyStudioStage({ input: path.join(dir, "in.mp4"), output: input }), /must differ from its input/);
  await assert.rejects(() => applyStudioStage({ ffmpegPath: path.join(dir, "no-ffmpeg"), input, output: path.join(dir, "o.mp4") }), /ENOENT/);
  await assert.rejects(() => exportContactSheet({ frames: [{ path: input }], output: path.join(dir, "s.png"), columns: 0 }), /columns/);
});

test("exportGif scales a very wide strip without a zero height", { skip: !hasFfmpeg && "ffmpeg with the gradients filter is not installed" }, async () => {
  const dir = await tempDir("gif-strip-");
  const input = path.join(dir, "strip.mp4");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "color=red:s=1000x10:d=0.3", "-pix_fmt", "yuv420p", input]);
  const gif = await exportGif({ input, output: path.join(dir, "strip.gif"), width: 16, fps: 5 });
  assert.match(spawnSync("ffmpeg", ["-hide_banner", "-i", gif], { encoding: "utf8" }).stderr, /Video: gif.*, 16x2/);
});

test("waitForContentReady holds one cycle of a scoped infinite loop with nothing else to wait for", live, async () => {
  const session = await createCdpCirroSession(liveBrowser, { width: 640, height: 400 });
  try {
    await session.page.setContent(`<style>body { margin: 0; } #spin { width: 60px; height: 60px; background: #f80; animation: spin 1500ms linear infinite; } @keyframes spin { to { transform: rotate(360deg); } }</style><div id="loop"><div id="spin"></div></div>`);
    const startMs = Date.now();
    const report = await session.waitForContentReady("#loop");
    assert.deepEqual([report.words, report.mediaMs, report.animationMs, report.holdMs], [0, 0, 1500, 1500]);
    assert.ok(Date.now() - startMs >= 1450, "the hold covers the loop's cycle");
  } finally {
    await session.close();
  }
});

test("autoRedact pii and redact placeholders rewrite live DOM text with no mask boxes", live, async () => {
  const tools = await fakeTools();
  const p = REDACTION_PLACEHOLDERS;
  const session = await createCdpCirroSession(liveBrowser, { autoStart: false, autoRedact: "pii", ticker: false });
  await session.page.setContent(`<body style="margin:0;font:16px sans-serif">
    <p id="email">Owner jane.doe@acme.io</p><p id="key">Token <b>sk-proj-abc123def456ghi789</b></p>
    <p id="phone">Call +1 415-555-0123</p><p id="price">Plan $1,299.99 per year</p><p id="ssn">SSN 123-45-6789</p>
    <p id="name" data-redact>Jane Doe</p><p id="kind" data-redact="email">ops team</p><p id="custom">Account 7781</p>
    <p id="engine">Acme internal codename</p><p id="safe">Released 2026-12-21 as v1.2.3 at 1280x800</p>
    <input id="person" value="Miriam"><span id="delayed">Sample name</span>
    <input id="field" value="bob@corp.com" placeholder="you@corp.com"><textarea id="notes">Reach me at 415-555-0123</textarea></body>`);
  await session.redact(["#person", ".sensitive", "#field"]);
  await session.redact("#custom", { placeholder: { type: "id" } });
  await session.redact(session.page.getByText("Acme internal codename"));
  await session.startCapture();
  const read = () =>
    session.page.evaluate(() => ({
      ...Object.fromEntries([...document.querySelectorAll("p")].map((el) => [el.id, el.textContent])),
      field: document.querySelector("#field").value,
      hint: document.querySelector("#field").placeholder,
      notes: document.querySelector("#notes").value,
    }));
  assert.deepEqual(await read(), {
    email: `Owner ${p.email}`,
    key: `Token ${p.key}`,
    phone: `Call ${p.phone}`,
    price: `Plan ${p.price} per year`,
    ssn: `SSN ${p.id}`,
    name: p.text,
    kind: p.email,
    custom: p.id,
    engine: p.text,
    safe: "Released 2026-12-21 as v1.2.3 at 1280x800",
    field: p.email,
    hint: p.email,
    notes: `Reach me at ${p.phone}`,
  });
  await session.page.evaluate(() => {
    document.querySelector("#email").textContent = "Owner sam@corp.dev";
    document.body.append(Object.assign(document.createElement("p"), { id: "late", textContent: "Server 10.0.0.12" }));
  });
  const person = session.page.locator("#person");
  assert.equal(await person.inputValue(), p.text);
  await person.evaluate((el) => { el.value = "Taylor"; });
  await session.page.locator("#delayed").evaluate((el) => el.classList.add("sensitive"));
  await session.page.evaluate(() => new Promise(requestAnimationFrame));
  assert.equal(await person.inputValue(), p.text);
  assert.equal(await session.page.locator("#delayed").textContent(), p.text);
  const after = await read();
  assert.deepEqual([after.email, after.late], [`Owner ${p.email}`, `Server ${p.ip}`], "re-rendered and new text stays sanitized");
  await session.hold(250);
  const result = await session.finishAndRender({ cirroPath: tools.cirro, ffmpegPath: tools.ffmpeg, outDir: path.join(tools.dir, "pii"), name: "pii", formats: ["mp4"] });
  const screenplay = JSON.parse(await fs.readFile(result.screenplayPath, "utf8"));
  assert.equal(screenplay.edit.redactions, undefined, "placeholders emit no black mask boxes");
});

test("redact after capture starts masks the earlier frames and placeholders the rest, while raster media stays masked", live, async () => {
  const tools = await fakeTools();
  const session = await createCdpCirroSession(liveBrowser, { ticker: false });
  await session.page.setContent(`<body style="margin:0"><p id="late" style="position:absolute;left:20px;top:20px;margin:0">jane@acme.io</p><canvas id="chart" data-secret width="100" height="50" style="position:absolute;left:20px;top:100px"></canvas></body>`);
  await session.hold(150);
  await session.redact("#late");
  await session.redact("[data-secret]");
  assert.equal(await session.page.locator("#late").textContent(), REDACTION_PLACEHOLDERS.email);
  await session.hold(150);
  const result = await session.finishAndRender({ cirroPath: tools.cirro, ffmpegPath: tools.ffmpeg, outDir: path.join(tools.dir, "late"), name: "late", formats: ["mp4"] });
  const { redactions, clips } = JSON.parse(await fs.readFile(result.screenplayPath, "utf8")).edit;
  const storyEnd = clips.at(-1).end_ms;
  const textMask = redactions.find((r) => r.rect.y < 60);
  assert.ok(textMask.start_ms === 0 && textMask.end_ms < storyEnd, `the text mask covers only the frames before redact, got ${JSON.stringify(redactions)}`);
  assert.ok(
    redactions.some((r) => r.rect.y >= 90 && r.start_ms === 0 && r.end_ms === storyEnd),
    `a canvas cannot take a placeholder, so it keeps a mask to the end, got ${JSON.stringify(redactions)}`,
  );
});

test("studio stage cuts slates with concat at fadeMs 0 and rejects a fade longer than the video", { skip: live.skip || (!hasFfmpeg && "ffmpeg is not installed") }, async () => {
  const dir = await tempDir("studio-slate-");
  const input = path.join(dir, "in.mp4");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=s=320x200:r=12:d=1", "-pix_fmt", "yuv420p", input]);
  const output = path.join(dir, "cut.mp4");
  const result = await applyStudioStage({ browser: liveBrowser, input, output, fps: 12, intro: { title: "Hello", durationMs: 600 }, fadeMs: 0, videoDurationMs: 1000 });
  assert.equal(result.introMs, 600);
  const probe = spawnSync("ffprobe", ["-v", "error", "-count_frames", "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", output], { encoding: "utf8" }).stdout.trim();
  assert.ok(Math.abs(Number(probe) - 20) <= 2, `600 ms of slate plus 1 s of video at 12 fps, got ${probe} frames`);
  await assert.rejects(() => applyStudioStage({ browser: liveBrowser, input, output, fps: 12, outro: { title: "Bye", durationMs: 2000 }, fadeMs: 1500 }), /shorter than the 1000 ms video/);
});

test("a step's caption lasts until its actions finish and long enough to read, at the speed the viewer sees", async () => {
  const tools = await fakeTools();
  const { session, emitFrameAt } = await fakeSession();
  const t0 = Date.now();
  assert.equal(await session.step("Pick a plan", () => 7), 7);
  const readMs = Date.now() - t0;
  assert.ok(readMs >= 1100, `a short step held ${readMs} ms`);
  const waited = await session.step("Wait for the build", () => session.fastForward(() => session.hold(1500).then(Date.now), { speed: 10 }));
  assert.ok(Date.now() - waited >= 1290, "a step pauses on the result of a sped wait");
  emitFrameAt(Date.now());
  const result = await session.finishAndRender({ cirroPath: tools.cirro, ffmpegPath: tools.ffmpeg, outDir: path.join(tools.dir, "steps"), name: "steps" });
  const { captions } = JSON.parse(await fs.readFile(result.screenplayPath, "utf8")).edit;
  assert.deepEqual(captions.map((caption) => caption.text), ["Pick a plan", "Wait for the build"]);
  for (const { text, start_ms, end_ms } of captions) assert.ok(end_ms - start_ms >= 1090 && end_ms - start_ms < 1700, `${text}: ${start_ms} to ${end_ms}`);
  assert.ok(captions[0].end_ms <= captions[1].start_ms + 1, "steps never share the screen");
});

test("recordDemo signs in, waits for the first state and takes right clicks and points", live, async () => {
  const tools = await fakeTools();
  const server = http.createServer((request, response) => response.end(`<body style="height:100vh;margin:0" oncontextmenu="document.title='menu '+event.clientX">${request.headers.cookie ?? "signed out"}`)).listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = `http://127.0.0.1:${server.address().port}/`;
  const seen = [];
  try {
    await recordDemo(
      liveBrowser,
      {
        url,
        storageState: { cookies: [{ name: "session", value: "demo", url }], origins: [] },
        open: async ({ page }) => seen.push(await page.textContent("body")),
        cirroPath: tools.cirro,
        ffmpegPath: tools.ffmpeg,
        outDir: path.join(tools.dir, "demo"),
        name: "demo",
        stage: false,
        contactSheet: false,
      },
      async (session) => {
        await session.moveAndClick({ x: 200, y: 100 }, { button: "right", dwellMs: 0 });
        seen.push(await session.page.title());
      },
    );
  } finally {
    server.close();
  }
  assert.deepEqual(seen, ["session=demo", "menu 200"]);
});
