---
name: capture
description: This skill should be used when the user asks to "record a demo", "capture a PR walkthrough", "take an annotated screenshot", or "edit a screen recording" for a product change or bug report.
---

# Capture

Use the bundled Cirro recorder and editor with an absolute path from the project directory. On macOS and Linux, run `bash <skill-dir>/scripts/cirro.sh` with the Cirro arguments. On Windows, run `& '<skill-dir>/runtime/cirro-windows-x64/cirro.exe'` with the same arguments in PowerShell. Use `cirro-windows-arm64` on ARM64. Check `[System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture` if needed.

The bundle runs offline and includes its media libraries. It supports x64 and ARM64 on macOS 13+, Windows 11, and Ubuntu 24.04-compatible Linux. Recording needs an active graphical session on the host running Cirro. The Linux recorder uses X11. Rendering an existing file does not need a display.

## Record the change

1. Open the requested app in the capture environment and prepare a short sequence that shows the changed behavior. Use fixture data when available and prefer a single app window.
2. Run `record --list --json` to find the source ID. If macOS reports that access is required, run `record --list --request-permission` in the same host app. Ask the user to grant access only if the system requires it.
3. For a still, run `screenshot --window ID --output screenshot.png`. For a video, run `record --window ID --duration-ms 12000 --output recording.webm` in the background and perform the planned interactions after the recorder starts. Use `--screen ID` in place of `--window ID` for a requested screen capture. Match the duration to the interaction.
4. Open the output and confirm it shows the requested state or sequence. For videos, use `inspect recording.webm --json` to check that a playable file was written.

## Edit and share

- For video edits, use `schema` to discover the screenplay format. Reference the recording relative to the screenplay and use timestamps from the source footage. Run `validate screenplay.json`, then `render screenplay.json --output demo.webm`. Use `frame screenplay.json --at-ms 2000 --output preview.png` to check the framing and overlays.
- For screenshot annotations, use the [annotation format](references/annotations.md) and run `annotate screenshot.png annotations.json --output annotated.png`.
- For a before-and-after pair, capture both versions with the same app state, window size, and sequence. Return local paths for review. Attach the result to a pull request or issue only when the user requests sharing, using the matching GitHub Dev workflow.

Cirro uses bundled FFmpeg libraries under LGPL 2.1 or later. Download `cirro-source.tar.gz` from the [same CCS release](https://github.com/fcakyon/claude-codex-settings/releases) as your Capture skill ZIP for the matching recorder and media library source.
