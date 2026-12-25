---
name: plan-demo
description: This skill should be used when the user asks to "plan a demo", "outline a product walkthrough", or "write a shot list" for a visible change.
---

# Plan a Demo

Find the live change, the reviewer who needs to see it, and the smallest interaction that proves it. Confirm the relevant route, initial state, and test data. Use one still for a fixed state, a matched pair for a comparison, or a short video when actions or timing matter.

Write a short sequence with the starting view, each visible action, the expected result, and where to pause so each click can be read. Keep the control and its result on screen and show wide sections uncropped. Describe the evidence as a recording plan until it has actually been captured.

For a recorder take, write the caption of each step. Name the preset (`pr`, `landing`, `docs`, `social` or `terminal`) for its destination. Mark each beat that opens a panel, plays a video or animates, with the area's selector to pass as `waitForContent` (and as `focus` with `autoZoom`), so the next tab waits until the content is readable. List secrets to `redact` (realistic placeholders for text, masks for images and canvases) or to mark `data-redact` for `autoRedact: "pii"`, slow stretches to `fastForward`, and whether a terminal or scene template (`onboarding-permission`, `macos-install`, `before-after`, `spotlight-card`) tells the story better than the live app.
