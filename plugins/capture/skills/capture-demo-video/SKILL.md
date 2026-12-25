---
name: capture-demo-video
description: This skill should be used when the user asks to "record a demo", "capture a walkthrough video", or "record a visual bug reproduction" in a running product.
---

# Capture Demo Video

Record the actual product flow. Identify what the reviewer needs to see with [Plan a Demo](../plan-demo/SKILL.md), then prepare the recorder with [Cirro Setup](../cirro-setup/SKILL.md).

For a single-skill ZIP install, get the companion instructions and lock from [Cirro Setup](https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/capture/skills/cirro-setup) and pass `cirroPath` to `finishAndRender`.

## Record a web page

Start from this script. It covers most takes without reading the recorder's source, and needs `npm i playwright-core` beside it and an installed Chrome. `<this skill>` is the full path of this folder, with forward slashes on Windows too.

```js
import { chromium } from "playwright-core";
import { createCdpCirroSession } from "file://<this skill>/scripts/cdp-cirro-recorder.mjs";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const session = await createCdpCirroSession(browser, { preset: "pr", autoStart: false });
  const { page } = session;
  await page.goto("http://127.0.0.1:3000/todos");
  await session.startCapture();

  session.caption("Open a todo to see its notes", { durationMs: 2000 });
  await session.hold(2000);
  await session.moveAndClick(page.getByRole("button", { name: "Buy milk" }), { waitForContent: page.getByRole("region", { name: "Details" }) });
  await session.typeText(page.getByRole("textbox", { name: "Notes" }), "Two liters");
  await session.moveAndClick(page.getByRole("button", { name: "Done" }));
  await page.getByText("1 left").waitFor();

  console.log(await session.finishAndRender({ outDir: "demo", name: "finish-a-todo" }));
} finally {
  await browser.close();
}
```

- **Session**: `width`, `height`, `colorScheme` and `preset` go to `createCdpCirroSession`. Use `width: 390, height: 844` for a phone. With `autoStart: false`, load the page before `startCapture`, so the first frame is not blank.
- **Actions**: `moveAndClick`, `doubleClick`, `hover`, `typeText(locator, text)`, `shortcut("Meta+K")`, `drag(from, to)`, `scroll(pixelsOrLocator)` and `highlight(locator)` take Playwright locators and record real input. Click the visible control once and assert the result by name before continuing. Stop a take on a missed click or an empty hover card.
- **Pacing**: leave `dwellMs` out. `pr`, `landing` and `docs` hold each click, double click and hover until the result is readable, from its video, animations and word count. An explicit `dwellMs` replaces that wait, or sets its minimum when passed with `waitForContent`. Before switching views, `session.waitForContentReady(target)` runs the same wait.
- **Captions**: `caption(text, { durationMs })` returns at once, so follow it with `hold` when the next click is near the bottom. Cirro draws one centered line 32 px above the bottom edge. `finishAndRender` prints a `CaptionWarning` when one covers the control or list row being clicked or typed into. Fix its timing and record again. Lines never wrap, so keep them under 20 characters at 390 px wide and 75 at 1280 px.
- **Output**: `pr` writes `<name>.mp4`, `<name>-poster.png` and a `<name>-contact.png` sheet of up to 12 moments. Check the sheet and the full take for missing states, covered controls, awkward pointer behavior and sensitive material before sharing.

## Adjust the look

Pass `autoZoom`, `stage`, `formats`, `coverMs` and `cursor` to `finishAndRender`, not to the session, or put the first three in a custom `preset`.

- `preset` is `pr`, `landing`, `docs`, `social`, `terminal`, or `{ base, ...overrides }` with nested `pacing`, `autoZoom`, `stage` and `gif`. `landing` adds `.webm`, and `docs` and `terminal` add `.gif`. Without `preset`, a web take has a fixed dwell, no zoom or stage, and writes `.mp4` and `.webm`, while `wrapNativeRecording` uses `pr`. Pass `formats` to choose from `mp4`, `webm`, `gif` and `poster`.
- `autoZoom` punches in on compact controls and stays wide on wide targets. When a click opens a larger area, pass that area as `focus` so the camera frames it whole. Call `markWideZone({ x, y, width, height })` for regions that must stay wide. `autoZoom: false` keeps the whole page in view.
- `stage` adds a backdrop, soft shadow, window chrome and optional intro and outro slates. `stage: false` leaves the bare page.
- Playback starts at the beginning while the poster shows a settled frame. `coverMs` sets both.
- The default `cursor: "auto"` fades the pointer after 700 ms of stillness. Use `"hidden"` for hands-off tours or footage with a pointer already in it, and `"always"` when viewers must track it.
- Speed through waits with `fastForward(fn, { speed })`, or `fastForward({ startWallMs, endWallMs, speed })` with `session.stamp()` values for work that already finished.

## Hide private data

Use synthetic accounts and forms. For anything left, call `redact(targets)` before `startCapture`, because frames from before a later call fall back to a mask.

- Selectors and locators become realistic stand-ins (`alex@example.com`, `$42.00`, `sk_example_00000000`) that follow DOM changes, with no black boxes. Pass `placeholder` as a string, `{ type }` or a map to choose them. Replacing an input changes the value a form can submit.
- Fixed rects, `<canvas>`, `<img>` and `<video>` targets, and `mode: "mask"` get opaque masks, and only masks take a `startMs` and `endMs` window.
- `autoRedact: "pii"` on the session swaps emails, phones, prices, keys, cards, IDs, IPs and home paths on every page and fills each `[data-redact]` element (`data-redact="email"` picks its type). `autoRedact: "mask"` boxes those elements instead. `replacePiiText(text)` applies the same swaps to any string.

## Terminal, scene and native takes

- `scripts/terminal-cirro-recorder.mjs` records `recordTerminalDemo` in four themes (`midnight`, `warm-studio`, `obsidian`, `paper-light`) with scripted `command` steps or live `exec` steps, which run without a shell. Short output appears about 450 ms a line (`lineDelayMs` changes it), and slow commands are sped up. Keys, tokens, credentials, cookies and home paths are masked unless a step sets `scrub: false`.
- `scripts/scene-cirro-recorder.mjs` records `recordSceneDemo` templates: `onboarding-permission`, `macos-install`, `before-after` and `spotlight-card`. Show one centered permission at a time, and keep the pointer on the same button for the next step.
- Show each feature in action with `spotlight-card`. Pass `features` with one `{ title, media: { video, atMs, clipMs, frame } }` per clip. Use `window` for a bare Mac view, `phone` for portrait phone footage, `browser` for a web page and `plain` if the recording already has a frame. Set `media.still: true` for a single frame at `atMs`.
- Terminal and scene pages draw their own backdrop, so they skip the studio stage unless `stage` is passed.
- For a native app, run `cirro record --list --json`, then `cirro record --window ID --cursor hidden --duration-ms 12000 --output recording.webm`. Pass the footage, its input events and `browser` to `wrapNativeRecording` for the same camera, stage and exports. Each take goes into a fresh directory inside `outDir`. Without `browser`, the stage is a plain frame with no chrome, slates or sheet labels. Pointer fades need `--cursor hidden` and a synchronized input journal. Use `--screen ID` for a requested full-screen capture. Linux native recording needs X11. On macOS, use `record --list --request-permission` in the recording host if permission is required.
- For another browser recorder, record real pointer and click events with timestamps, keep the viewport and scale steady, and save the original recording with its event journal.
- For a custom CDP capture, use `viewport: null` and `Browser.setWindowBounds` until `window.innerWidth` and `window.innerHeight` equal the target, then fail on any other frame size instead of scaling, because `ffmpeg scale` stretches the page while event coordinates stay unscaled. If unchanged frames stall the screencast, toggle a 1px element's `backgroundColor` during capture (opacity-only changes can be skipped on `<canvas>` views) and stop it afterward. Pace each click as an anchor `move`, eased `move` events about 32 ms apart through arrival, a 0.25s hover, the `click`, then a hold `move` and a 1.2s dwell.

For custom edits, run `cirro inspect recording.webm --json` and pass the recording and usable input journal to [Create Demo Video](../create-demo-video/SKILL.md).
