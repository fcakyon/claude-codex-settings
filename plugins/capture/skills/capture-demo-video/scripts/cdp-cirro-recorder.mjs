// Record a Playwright Chromium page through a CDP screencast and render it with Cirro.
// Frames keep their native size, so every recorded event stays in source pixels.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";

const run = promisify(execFile);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
const DEFAULT_PACING = { glideMs: 480, preClickMs: 260, clickHoldMs: 180, dwellMs: 1300 };

/** Run fn over items with at most limit calls in flight, keeping result order. */
async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    for (let i = next++; i < items.length; i = next++) results[i] = await fn(items[i], i);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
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

/**
 * Anchor, arrival, optional click, then a hold so the pointer stays put while the click glow plays.
 * Returns the planned events plus endMs, the moment the beat is over.
 */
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
    if (![point?.x, point?.y].every((n) => Number.isFinite(n) && n >= 0)) throw new Error(`${label} needs finite, non-negative x and y`);
  }
  if (!Number.isFinite(startMs)) throw new Error("startMs must be finite");
  const arriveMs = startMs + glideMs;
  const events = [
    { type: "move", position: from, wallMs: startMs },
    { type: "move", position: to, wallMs: arriveMs },
  ];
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

/** Resolve once the page paints twice, or after 200 ms when it never paints, then read the inner size. */
const innerSize = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        const read = () => resolve({ width: innerWidth, height: innerHeight });
        const timer = setTimeout(read, 200);
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            clearTimeout(timer);
            read();
          }),
        );
      }),
  );

export async function createCdpCirroSession(browser, { width = 1280, height = 800, colorScheme = "light", reducedMotion = "no-preference", ticker = true, tickerColorA, tickerColorB } = {}) {
  const viewport = { width, height };
  const [colorA, colorB] = [tickerColorA, tickerColorB].map((color, i) => color ?? (colorScheme === "dark" ? ["#121212", "#131313"] : ["#f5f5f5", "#f4f4f4"])[i]);
  const context = await browser.newContext({ viewport: null, colorScheme, reducedMotion });
  const frames = [];
  const events = [];
  const first = Promise.withResolvers();
  let page;
  let cdp;
  let stopped = false;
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

  async function stopCapture() {
    stopped = true;
    cdp?.off("Page.screencastFrame", onFrame);
    await cdp?.send("Page.stopScreencast").catch(() => {});
    await page?.evaluate(() => clearInterval(window.__cirroTick)).catch(() => {});
  }

  try {
    if (ticker) await context.addInitScript(tickerScript, [colorA, colorB]);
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

    // Frame timestamps come from the browser clock, so map them onto this process's clock through a round trip.
    const sentMs = Date.now();
    const browserMs = await page.evaluate(() => Date.now());
    clockOffsetMs = browserMs - (sentMs + Date.now()) / 2;

    if (ticker) await page.evaluate(tickerScript, [colorA, colorB]);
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
  } catch (error) {
    await stopCapture();
    await context.close().catch(() => {});
    throw error;
  }

  const scrollCenter = (locator) => locator.evaluate((el) => el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" }));
  async function choreograph(locator, opts, doClick) {
    if (opts.scroll !== false) await scrollCenter(locator);
    await sleep(opts.settleMs ?? 350);
    const box = await locator.boundingBox();
    if (!box) throw new Error("The target has no bounding box, so it is hidden or detached");
    const to = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
    if (to.x < 0 || to.x > width - 1 || to.y < 0 || to.y > height - 1) throw new Error(`Target center ${to.x},${to.y} is outside the ${width}x${height} viewport`);
    const { events: plan, endMs } = buildClickChoreography({ ...opts, from: last, to, startMs: Date.now(), doClick });
    for (const planned of plan) {
      await sleep(planned.wallMs - Date.now());
      const wallMs = Date.now();
      await page.mouse[planned.type === "click" ? "click" : "move"](planned.position.x, planned.position.y);
      events.push({ type: planned.type, position: planned.position, wallMs });
    }
    last = to;
    await sleep(endMs - Date.now());
  }
  const moveAndClick = (locator, opts = {}) => choreograph(locator, opts, true);
  const hover = (locator, opts = {}) => choreograph(locator, { dwellMs: 700, ...opts }, false);

  async function finishAndRender({
    cirroPath,
    ffmpegPath = "ffmpeg",
    outDir,
    name,
    camera,
    renderWidth = width,
    renderHeight = height,
    fps = 24,
    coverMs = 0,
    edit = {},
    sampleFrames = true,
    keepFrames = false,
  }) {
    if (typeof outDir !== "string" || !outDir) throw new Error("finishAndRender needs a non-empty outDir");
    if (typeof name !== "string" || !name || name === "." || name === ".." || name === "source" || /[\\/\0]/.test(name)) {
      throw new Error(`Invalid name ${JSON.stringify(name)}: use one plain file name other than "source"`);
    }
    const rootDir = path.resolve(outDir);
    const framesDir = path.join(rootDir, "frames");
    const samplesDir = path.join(rootDir, "samples");
    const [concatPath, sourcePath, screenplayPath, webm, mp4] = ["concat.txt", "source.mp4", "screenplay.json", `${name}.webm`, `${name}.mp4`].map((file) => path.join(rootDir, file));

    let captured;
    let endWallMs;
    try {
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
    await run(ffmpegPath, ["-y", "-loglevel", "error", "-f", "concat", "-i", concatPath, "-vf", "fps=30", "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p", sourcePath]);
    if (!keepFrames) await fs.rm(framesDir, { recursive: true, force: true });

    const probe = JSON.parse((await run(cirroPath, ["inspect", sourcePath, "--json"])).stdout);
    validateFrameParity(viewport, probe);
    const storyEndMs = Math.floor(probe.duration_ms);
    if (!(storyEndMs > 0)) throw new Error(`Encoded source has no usable duration (${probe.duration_ms} ms)`);
    const clampMs = (ms) => Math.min(Math.max(ms, 0), storyEndMs - 1);
    const keyframes = (camera ?? []).map((keyframe) => ({ ...keyframe, at_ms: clampMs(keyframe.at_ms) }));
    const { clips = [{ start_ms: 0, end_ms: storyEndMs }], captions, highlights, redactions, style } = edit;
    const screenplay = {
      version: 1,
      recording: {
        path: "source.mp4",
        dimensions: viewport,
        events: events.map(({ wallMs, ...event }) => ({ ...event, source_ms: clampMs(mapWallMsToEncodedMs(wallMs, timeline)) })).sort((a, b) => a.source_ms - b.source_ms),
      },
      edit: { clips, captions, highlights, redactions, style, camera: keyframes.length ? keyframes : undefined, cover: { at_ms: clampMs(coverMs) } },
      render: { width: renderWidth, height: renderHeight, fps },
    };
    await fs.writeFile(screenplayPath, JSON.stringify(screenplay, null, 2));
    await run(cirroPath, ["validate", screenplayPath, "--json"]);
    await run(cirroPath, ["render", screenplayPath, "--output", webm, "--json"]);

    const moments = sampleFrames
      ? [...new Set([...screenplay.recording.events.filter((e) => e.type === "click").map((e) => e.source_ms), ...keyframes.filter((k) => k.zoom > 1).map((k) => k.at_ms)])]
      : [];
    if (moments.length) await fs.mkdir(samplesDir, { recursive: true });
    const [, samples] = await Promise.all([
      run(ffmpegPath, ["-y", "-loglevel", "error", "-i", webm, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4]),
      mapLimit(moments, 3, async (atMs) => {
        const output = path.join(samplesDir, `at-${atMs}.png`);
        await run(cirroPath, ["frame", screenplayPath, "--at-ms", String(atMs), "--output", output, "--json"]);
        return output;
      }),
    ]);
    return { screenplayPath, webm, mp4, samples, frames: captured.length };
  }

  return { page, events, frames, stamp: Date.now, scrollCenter, moveAndClick, hover, hold: sleep, close: () => context.close(), finishAndRender };
}
