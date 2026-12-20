import test from "node:test";
import assert from "node:assert/strict";
import {
  buildClickChoreography,
  buildConcatAndTimeline,
  createCdpCirroSession,
  mapWallMsToEncodedMs,
  parseJpegDimensions,
  validateFrameParity,
} from "../skills/capture-demo-video/scripts/cdp-cirro-recorder.mjs";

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

test("buildClickChoreography orders anchor, arrival, click and hold", () => {
  const from = { x: 10, y: 20 };
  const to = { x: 640, y: 400 };
  const { events, endMs } = buildClickChoreography({ from, to, startMs: 5000 });
  assert.deepEqual(
    events.map((e) => [e.type, e.wallMs]),
    [
      ["move", 5000],
      ["move", 5480],
      ["click", 5740],
      ["move", 5920],
    ],
  );
  assert.equal(endMs, 5740 + 1300);
  assert.deepEqual(events[0].position, from);
  for (const event of events.slice(1)) assert.deepEqual(event.position, to);
  assert.ok(events[2].wallMs - events[1].wallMs >= 250, "hover pause before the click is too short");
});

test("buildClickChoreography without a click ends on a hover hold", () => {
  const { events, endMs } = buildClickChoreography({ from: { x: 0, y: 0 }, to: { x: 50, y: 60 }, startMs: 0, doClick: false, dwellMs: 700 });
  assert.deepEqual(
    events.map((e) => e.type),
    ["move", "move", "move"],
  );
  assert.equal(events.at(-1).wallMs, 480 + 260);
  assert.equal(endMs, 480 + 260 + 700);
  const { events: slow } = buildClickChoreography({ from: { x: 0, y: 0 }, to: { x: 50, y: 60 }, startMs: 0, doClick: false, hoverHoldMs: 400 });
  assert.equal(slow.at(-1).wallMs, 480 + 400);
});

test("buildClickChoreography rejects non-finite or negative coordinates", () => {
  const ok = { x: 1, y: 1 };
  assert.throws(() => buildClickChoreography({ from: { x: Number.NaN, y: 0 }, to: ok, startMs: 0 }), /from needs finite/);
  assert.throws(() => buildClickChoreography({ from: ok, to: { x: -1, y: 5 }, startMs: 0 }), /to needs finite/);
  assert.throws(() => buildClickChoreography({ from: ok, to: undefined, startMs: 0 }), /to needs finite/);
  assert.throws(() => buildClickChoreography({ from: ok, to: ok, startMs: Number.NaN }), /startMs must be finite/);
});

test("validateFrameParity accepts exact frames and rejects shortened ones", () => {
  const viewport = { width: 1280, height: 800 };
  assert.doesNotThrow(() => validateFrameParity(viewport, { width: 1280, height: 800 }));
  assert.throws(() => validateFrameParity(viewport, { width: 1280, height: 713 }), /1280x713.*1280x800/);
  assert.throws(() => validateFrameParity(viewport, null), /does not match/);
});

test("finishAndRender rejects unsafe names and an empty outDir before any process starts", async () => {
  const frame = { data: jpeg(0xc0, 1280, 800).toString("base64"), metadata: { timestamp: Date.now() / 1000 }, sessionId: 1 };
  const cdp = { on: (_event, handler) => setTimeout(handler, 5, frame), off() {}, send: async () => ({}) };
  const page = { once() {}, off() {}, evaluate: async (fn) => (String(fn).includes("innerWidth") ? { width: 1280, height: 800 } : Date.now()) };
  const context = { addInitScript: async () => {}, newPage: async () => page, newCDPSession: async () => cdp, close: async () => {} };
  const session = await createCdpCirroSession({ newContext: async () => context }, { ticker: false });
  const base = { cirroPath: "/missing/cirro", ffmpegPath: "/missing/ffmpeg", outDir: "/tmp/never-written" };
  for (const name of ["..", ".", "a/b", "a\\b", "a\0b", "source", "", undefined]) {
    await assert.rejects(() => session.finishAndRender({ ...base, name }), /Invalid name/);
  }
  await assert.rejects(() => session.finishAndRender({ ...base, outDir: "", name: "demo" }), /non-empty outDir/);
  assert.equal(session.frames.length, 1, "validation must run before the capture stops");
});
