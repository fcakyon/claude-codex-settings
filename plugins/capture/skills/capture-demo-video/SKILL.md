---
name: capture-demo-video
description: This skill should be used when the user asks to "record a demo", "capture a walkthrough video", or "record a visual bug reproduction" in a running product.
---

# Capture Demo Video

Record the actual product flow. Identify what the reviewer needs to see with [Plan a Demo](../plan-demo/SKILL.md), then prepare the recorder with [Cirro Setup](../cirro-setup/SKILL.md).

For a single-skill ZIP install, get the companion instructions and lock from [Cirro Setup](https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/capture/skills/cirro-setup) and pass `cirroPath`.

## Record a web page

Start from this script. It covers most takes without reading the recorder's source, and needs `npm i playwright-core` beside it and an installed Chrome. `<this skill>` is the full path of this folder, with forward slashes on Windows too.

```js
import { chromium } from "playwright-core";
import { recordDemo } from "file://<this skill>/scripts/cdp-cirro-recorder.mjs";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const { mp4, contactSheet } = await recordDemo(
    browser,
    {
      url: "http://127.0.0.1:3000/settings",
      storageState: "signed-in.json", // Playwright cookies and localStorage, when the page needs an account
      open: ({ page }) => page.getByRole("heading", { name: "Settings" }).waitFor(), // the first frame
      outDir: "/tmp/demo",
      name: "after",
      stage: { title: "Example app" },
    },
    async ({ page, step, moveAndClick, typeText, fastForward }) => {
      await step("Invite a teammate from Settings", async () => {
        await moveAndClick(page.getByRole("button", { name: "Invite" }));
        await typeText(page.getByLabel("Email"), "sam@example.com");
      });
      await step("They get a link and join your workspace", async () => {
        await moveAndClick(page.getByRole("button", { name: "Send invite" }));
        await fastForward(() => page.getByText("Sam joined").waitFor(), { speed: 6 });
      });
    },
  );
  console.log(mp4, contactSheet);
} finally {
  await browser.close();
}
```

- **Take**: `recordDemo` signs in, opens the page, films, renders and closes. It takes `width`, `height`, `colorScheme`, `autoRedact` and `preset` (default `pr`). Use `width: 390, height: 844` for a phone. `open(session)` runs before the first frame, so wait for the page there. A failed take saves `<name>-failed.png`, the page as it was.
- **Steps**: `step(caption, actions)` keeps the caption up until its actions finish, and long enough to read. Put every action in a step.
- **Actions**: `moveAndClick`, `doubleClick`, `hover`, `typeText(locator, text)`, `shortcut("Meta+K")`, `drag(from, to)`, `scroll(pixelsOrLocator)` and `highlight(locator)` take Playwright locators and record real input. Clicks, hovers and drags also take an `{ x, y }` point, for example on a canvas, and `button: "right"` opens a context menu. Click the visible control once and assert the result by name before continuing. Stop a take on a missed click or an empty hover card.
- **Pacing**: leave `dwellMs` out. `pr`, `landing` and `docs` hold each click, double click and hover until the result is readable, from its video, animations and word count. An explicit `dwellMs` replaces that wait, or sets its minimum when passed with `waitForContent`. Before switching views, `session.waitForContentReady(target)` runs the same wait.
- **Captions**: Cirro draws one centered line 32 px above the bottom edge. `finishAndRender` prints a `CaptionWarning` when one covers the control or list row being clicked or typed into. For a control pinned to the bottom, act outside a step: `caption(text, { durationMs })` returns at once, so `hold` until it ends. Lines never wrap, so keep them under 20 characters at 390 px wide and 75 at 1280 px.
- **Output**: `pr` writes `<name>.mp4`, `<name>-poster.png` and a `<name>-contact.png` sheet of up to 12 moments. Check the sheet and the full take for missing states, covered controls, awkward pointer behavior and sensitive material before sharing.

## Make it easy to follow

1. Show one journey in 15 to 35 seconds, and record a second journey as a second video.
2. Start where the user would start, and end on the result they wanted.
3. Write captions for someone who has never seen the app. Say what the step gives them in one short sentence, not which button is pressed.
4. Fill the app with believable sample data: real-looking names, files and numbers.
5. If the change alters existing behavior, film the same steps on the old build with `name: "before"`.

Say in the text next to the video if any part is not live, such as a replayed response, a stub server or sample data standing in for a real result.

## Adjust the look

Pass `autoZoom`, `stage`, `formats`, `coverMs` and `cursor` to `recordDemo` or `finishAndRender`, or put the first three in a custom `preset`.

- `preset` is `pr`, `landing`, `docs`, `social`, `terminal`, or `{ base, ...overrides }` with nested `pacing`, `autoZoom`, `stage` and `gif`. `landing` adds `.webm`, and `docs` and `terminal` add `.gif`. Without `preset`, a `createCdpCirroSession` take has a fixed dwell, no zoom or stage, and writes `.mp4` and `.webm`, while `wrapNativeRecording` uses `pr`. Pass `formats` to choose from `mp4`, `webm`, `gif` and `poster`.
- `autoZoom` punches in on compact controls and stays wide on wide targets. When a click opens a larger area, pass that area as `focus` so the camera frames it whole. Call `markWideZone({ x, y, width, height })` for regions that must stay wide. `pr` leaves it off, because a crop hides the rest of the page from a reviewer. `autoZoom: true` turns it on.
- `stage` adds a backdrop, soft shadow, window chrome and optional intro and outro slates. `stage: false` leaves the bare page.
- Playback starts at the beginning while the poster shows a settled frame. `coverMs` sets both.
- The default `cursor: "auto"` fades the pointer after 700 ms of stillness. Use `"hidden"` for hands-off tours or footage with a pointer already in it, and `"always"` when viewers must track it.
- Speed through waits with `fastForward(fn, { speed })`, or `fastForward({ startWallMs, endWallMs, speed })` with `session.stamp()` values for work that already finished.

## Hide private data

Use synthetic accounts and forms. For anything left, call `redact(targets)` in `open`, or before `startCapture` in a session of your own, because frames from before a later call fall back to a mask.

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
- For a take that one page and one story cannot tell, drive `createCdpCirroSession(browser, { preset: "pr", autoStart: false })` yourself: load the page, `await session.startCapture()`, act, then `session.finishAndRender({ outDir, name })`.
- For a custom CDP capture, use `viewport: null` and `Browser.setWindowBounds` until `window.innerWidth` and `window.innerHeight` equal the target, then fail on any other frame size instead of scaling, because `ffmpeg scale` stretches the page while event coordinates stay unscaled. If unchanged frames stall the screencast, toggle a 1px element's `backgroundColor` during capture (opacity-only changes can be skipped on `<canvas>` views) and stop it afterward. Pace each click as an anchor `move`, eased `move` events about 32 ms apart through arrival, a 0.25s hover, the `click`, then a hold `move` and a 1.2s dwell.

For custom edits, run `cirro inspect recording.webm --json` and pass the recording and usable input journal to [Create Demo Video](../create-demo-video/SKILL.md).
