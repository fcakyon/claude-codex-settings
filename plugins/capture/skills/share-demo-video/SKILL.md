---
name: share-demo-video
description: This skill should be used when the user asks to "attach a demo video", "share a screenshot", or "publish a reviewed recording" to a pull request or issue.
---

# Share Demo Video

Confirm the intended destination and review the final media at its actual size. Use local file links when the user asks for a draft. A recorder take writes the preset's formats: `<name>.mp4`, plus `<name>.webm` (`landing` and no preset), `<name>.gif` (`docs`, `terminal`, or `gif` in `formats`), `<name>-poster.png`, and a `<name>-contact.png` sheet when the preset or `contactSheet` turns it on. Check any sheet, or the poster and video, for leftover real data and cropped panels, then attach the `.mp4` where video plays inline and the `.gif` where it does not.

If the user asks to attach media to GitHub, use the GitHub Dev creation or update workflow when available. To append to an existing destination, use `gh pr edit <url> --attach <file>` or `gh issue edit <url> --attach <file>` with GitHub CLI 2.99.0 or later. For a specific position, read the latest body and use `--body-file` with the matching local media path. Put the video on a line of its own so GitHub can play it inline. If `gh --attach` appends a video URL at the bottom instead of rewriting a local path on its own line, read back the uploaded `user-attachments/assets` URL, replace the leftover local path, and remove the appended copy with a follow-up `--body-file` edit without `--attach`. For multi-screen visual tours or interactive HTML galleries that would crowd a PR or issue body, publish an artifact (`gh pr-artifact publish` from the `github/gh-pr-artifact` extension for PRs, `gh issue artifact create` for issues) while keeping the key summary video or still inline in the body. Use a `.md` artifact with `--attach` for media tours, and a self-contained `.html` artifact only for inline HTML, CSS, SVG, or JS. See the GitHub Dev create-pr and create-issue skills for the full rules. Verify the published body and open each uploaded asset. Keep the local file if the attachment cannot be uploaded.

For another destination, use its available sharing workflow only when the user requests that destination. Report the local file or the published link and what was verified.
