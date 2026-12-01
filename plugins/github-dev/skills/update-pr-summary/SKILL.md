---
name: update-pr-summary
description: This skill should be used when user asks to "update PR summary", "update PR description", "rewrite PR body", "refresh PR title and body", or explicitly invokes "update-pr-summary".
---

# Update PR Summary

Refresh a pull request's title, description, and proof against its current diff. Treat extra invocation text as the PR reference and requested focus. For issues, use [create-issue](../create-issue/SKILL.md).

## Workflow

1. **Read current PR state first**
   - When available, call `pull_request_read` (`include: ["body", "diff", "checks", "threads"]`). Otherwise fetch remote title, body, base, head, and URL (`gh pr view <pr> --json title,body,baseRefName,headRefName,url`).
   - Inspect the full PR diff against its real base (`git diff <remote>/<base>...<head>` when current, or `pull_request_read` / `gh pr diff <pr>`). Ignore unrelated local changes outside the PR.
   - Collect completed CI or local test results valid for the current head commit.

2. **Prepare the updated text**
   - Follow [create-pr](../create-pr/SKILL.md) for the title, motivation, reproduction, evidence, verification, and attachments.
   - Apply the [reviewer check](../create-pr/SKILL.md#reviewer-check) to the current body. Open the existing proof and compare it to the current diff. Refresh stale proof and label older runs with their revision or fixture. For example, when a temporary capture test is removed, distinguish the earlier capture run from the final suite. CodexBar reported 164 tests with the capture harness and 163 on the final tree. [CodexBar example](https://github.com/steipete/CodexBar/pull/5081)
   - Preserve existing `user-attachments` visuals, bot-maintained blocks (such as review summary sections unless obsolete), valid links, and completed checks unless asked to drop them.
   - Redact any tokens, `file://` URIs, or personal machine home paths before writing.

3. **Apply safely without clobbering concurrent edits**
   - Write the final body to a temporary file outside the repo when using `gh`.
   - Re-read the remote PR body right before updating so concurrent human or bot edits are merged rather than overwritten.
   - Apply via `pull_request_update` in T3 Code for text-only edits, or `gh pr edit <pr> --title "..." --body-file <path>` (adding `--attach <path>` with `gh >= 2.99.0` for new Before/After visuals).

4. **Verify published output**
   - Read back the updated title, body, and URL (`pull_request_read` or `gh pr view <pr> --json title,body,url`). Confirm that the example is usable and preserved evidence still renders.
   - Report the PR URL and note any missing check or upload.
