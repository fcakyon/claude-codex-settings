---
name: create-demo-video
description: This skill should be used when the user asks to "edit a screen recording", "create a demo video", or "add captions or zooms to a recording".
---

# Create Demo Video

Use the footage from [Capture Demo Video](../capture-demo-video/SKILL.md), or inspect the user's existing recording. Set up [Cirro](../cirro-setup/SKILL.md) and run `cirro schema` for the current screenplay contract. Use `cirro inspect <recording> --json` to get the dimensions and duration.

For a single-skill ZIP install, get the companion instructions and lock from [Cirro Setup](https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/capture/skills/cirro-setup) and the other skills and the recorder helper from the [capture plugin](https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/capture).

- Reference the source path relative to the screenplay. Choose clips in source milliseconds. Time captions, camera moves, masks, and the cover frame against the edited sequence.
- Use short captions when they add information. Keep each action in view through its result. Remove dead time between actions and keep meaningful transitions at a readable speed.
- Add `recording.events` only from real inputs aligned to the first frame, with coordinates in recorded pixels. Map each timestamp onto the encoded video timeline, never raw wall-clock milliseconds, and give each click an anchor `move` at the start point, the intermediate moves through arrival, the `click` and a hold `move` at the target. The helper in [Capture Demo Video](../capture-demo-video/SKILL.md) does both. For pointer animation use cursor-free footage. Check a visible input near the start and another later to confirm the alignment. Leave pointer animation out if timing is uncertain or the source already shows its own pointer.
- Keep `zoom: 1.0` for wide layouts and multi-column sections, because zooming crops them. Zoom only onto one compact control or card. With the recorder's `autoZoom`, a beat's `focus` selector and each `markWideZone` rect keep tabs, modals and animated sections whole.
- For a recorder take, `finishAndRender` writes this screenplay from the session: `fastForward` spans become sped clips, `redact` placeholders rewrite the page itself while masks (rects, raster media, `mode: "mask"` and `autoRedact: "mask"`) become redactions, and the preset's `formats` decide the stage, `.gif`, poster and `-contact.png` sheet. For native footage, `wrapNativeRecording` (preset `pr` by default, with `browser` for chrome and slates) does the same from Cirro events, where a `label` hint names a moment on the sheet, and `box` and `zoom` hints steer the camera with `autoZoom: true`.
- Check the exported file at a click, a reading pause and the next move. Capture applies idle fades during export. A direct Cirro render of the screenplay alone keeps the pointer visible.
- For standalone Cirro edits, use `validate screenplay.json`, render with `render screenplay.json --output demo.webm`, and sample every click and each camera keyframe with `zoom > 1.0` using `frame screenplay.json --at-ms 2000 --output preview.png` to confirm the pointer sits on its target and no headline or sidebar is clipped. Then watch the final cut to verify timing, pointer shape, labels, and masks.

Pass the reviewed video to [Share Demo Video](../share-demo-video/SKILL.md).
