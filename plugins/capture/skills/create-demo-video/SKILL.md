---
name: create-demo-video
description: This skill should be used when the user asks to "edit a screen recording", "create a demo video", or "add captions or zooms to a recording".
---

# Create Demo Video

Use the footage from [Capture Demo Video](../capture-demo-video/SKILL.md), or inspect the user's existing recording. Set up [Cirro](../cirro-setup/SKILL.md) and run `cirro schema` for the current screenplay contract. Use `cirro inspect <recording> --json` to get the dimensions and duration.

For a single-skill ZIP install, get the companion instructions and lock from [Cirro Setup](https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/capture/skills/cirro-setup).

- Reference the source path relative to the screenplay. Choose clips in source milliseconds. Time captions, camera moves, masks, and the cover frame against the edited sequence.
- Use short captions when they add information. Keep each action in view through its result. Remove dead time between actions and keep meaningful transitions at a readable speed.
- Add `recording.events` only from real inputs aligned to the first frame, with coordinates in recorded pixels. For pointer animation use cursor-free footage. Check a visible input near the start and another later to confirm the alignment. Leave pointer animation out if timing is uncertain or the source already shows its own pointer.
- Use `validate screenplay.json`, render with `render screenplay.json --output demo.webm`, and inspect the result. Sample important moments with `frame screenplay.json --at-ms 2000 --output preview.png`, including moments with camera zoom > 1.0 to confirm headlines or sidebars are not clipped, then watch the final cut to verify timing, pointer shape, labels, and masks.

Pass the reviewed video to [Share Demo Video](../share-demo-video/SKILL.md).
