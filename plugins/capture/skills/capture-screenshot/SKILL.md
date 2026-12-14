---
name: capture-screenshot
description: This skill should be used when the user asks to "capture a screenshot", "annotate a screenshot", or "show a before-and-after screenshot" of a UI change.
---

# Capture Screenshot

Open the actual screen that shows the state in question. Use the browser's screenshot tool for a browser tab. For a native window, follow [Cirro Setup](../cirro-setup/SKILL.md), run `cirro record --list --json`, then run `cirro screenshot --window ID --output screenshot.png`.

For a single-skill ZIP install, get the companion instructions and lock from [Cirro Setup](https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/capture/skills/cirro-setup).

For a comparison, match the initial state, input, viewport, and theme across both revisions. For web UI, take the viewports, themes and close-ups from the capture matrix in `frontend-testing-debugging` when installed. Show the frames at the same scale. Inspect them for legibility and sensitive information. For highlights, captions, or redactions, use [Cirro Setup](../cirro-setup/SKILL.md) even if a browser took the screenshot. Read the [annotation format](references/annotations.md) and run `annotate screenshot.png annotations.json --output annotated.png` with the cached Cirro executable.

Keep the source capture and return the reviewed result through [Share Demo Video](../share-demo-video/SKILL.md) when sharing is requested.
