---
name: capture-demo-video
description: This skill should be used when the user asks to "record a demo", "capture a walkthrough video", or "record a visual bug reproduction" in a running product.
---

# Capture Demo Video

Record the actual product flow. Identify what the reviewer needs to see with [Plan a Demo](../plan-demo/SKILL.md), then prepare the recorder with [Cirro Setup](../cirro-setup/SKILL.md).

For a single-skill ZIP install, get the companion instructions and lock from [Cirro Setup](https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/capture/skills/cirro-setup).

- For browser work, prefer the available browser recorder. Record real pointer and click events with timestamps when the recorder supports them. Keep the viewport and scale steady. Save the original recording and its event journal together.
- For a native app, run `cirro record --list --json`, then `cirro record --window ID --duration-ms 12000 --output recording.webm`. Use `--screen ID` for a requested full-screen capture. Linux native recording needs X11. On macOS, use `record --list --request-permission` in the recording host if permission is required.
- Test a few seconds first. Check that the requested app fills the frame and the pointer looks normal at the recorded scale. Record with the original pointer if it looks right. For Cirro's animated arrow, record cursor-free footage and use a synchronized input journal. On the native recorder, choose `--cursor hidden`.
- Move to each target before clicking, then pause on the result. Use fixture data in the actual app and scope recording to the relevant window or tab. Check the full take for missing states, unexpected overlays, awkward pointer behavior, and sensitive material before sharing.
- If a headless Chromium CDP screencast stalls on unchanged frames, run a repaint loop during capture that toggles a 1 px element's `backgroundColor` (opacity-only changes can be skipped on `<canvas>` views), then stop the loop afterward.

Run `cirro inspect recording.webm --json` and pass the recording and usable input journal to [Create Demo Video](../create-demo-video/SKILL.md).
