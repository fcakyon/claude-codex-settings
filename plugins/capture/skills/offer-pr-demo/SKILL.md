---
name: offer-pr-demo
description: This skill should be used when the user asks to "offer a PR demo" or GitHub Dev reaches its post-create demo handoff for a visible change.
---

# Offer a PR Demo

If you installed just this skill ZIP, use the companion workflows in the [Capture plugin](https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/capture).

After a pull request is published, check if a reviewer can see the changed behavior and if the current description already has sufficient visual evidence. Prefer a screenshot for a fixed state and a video for interaction or timing. Skip offers for changes with no observable UI change or when a suitable demo is already attached.

Read [Check Auto Capture](../check-auto-capture/SKILL.md). With `ask`, offer one specific view or interaction to record. With `always`, capture it locally. With `never`, finish without an offer. Use [Capture Screenshot](../capture-screenshot/SKILL.md) or [Capture Demo Video](../capture-demo-video/SKILL.md). Use [Share Demo Video](../share-demo-video/SKILL.md) after the user approves the attachment or has already requested it.
