---
name: share-demo-video
description: This skill should be used when the user asks to "attach a demo video", "share a screenshot", or "publish a reviewed recording" to a pull request or issue.
---

# Share Demo Video

Confirm the intended destination and review the final media at its actual size. Use local file links when the user asks for a draft.

If the user asks to attach media to GitHub, use the GitHub Dev creation or update workflow when available. To append to an existing destination, use `gh pr edit <url> --attach <file>` or `gh issue edit <url> --attach <file>` with GitHub CLI 2.99.0 or later. For a specific position, read the latest body and use `--body-file` with the matching local media path. Put the video on a line of its own so GitHub can play it inline. Read back the body and open the uploaded asset. Keep the local file if the attachment cannot be uploaded.

For another destination, use its available sharing workflow only when the user requests that destination. Report the local file or the published link and what was verified.
