---
name: update-pr-summary
description: This skill should be used when user asks to "update PR summary", "update PR description", "rewrite PR body", "refresh PR title and body", or explicitly invokes "update-pr-summary".
---

# Update PR Summary

Refresh an existing pull request's title and description so they match the final diff and verified checks. Treat extra invocation text as the PR reference and requested focus. For issues, use [create-issue](../create-issue/SKILL.md).

## Workflow

1. **Read current PR state first**
   - Fetch the remote title, body, base, head, and URL (`gh pr view <pr> --json title,body,baseRefName,headRefName,url`).
   - Inspect the full PR diff against its real base (`git diff <remote>/<base>...<head>` when current, otherwise `gh pr diff <pr>`). Ignore unrelated local changes outside the PR.
   - Collect completed CI or local test results valid for the current head commit.

2. **Prepare the updated text**
   - Follow [create-pr](../create-pr/SKILL.md) title, evidence, redaction, and `--attach` visual rules.
   - Rewrite any stale claims, numbers, or titles when the PR scope changed.
   - Preserve existing `user-attachments` visuals, bot-maintained blocks (such as review summary sections unless obsolete), valid links, and completed checks unless asked to drop them.
   - Redact any tokens, `file://` URIs, or personal machine home paths before writing.

3. **Apply safely without clobbering concurrent edits**
   - Write the final body to a temporary file outside the repo.
   - Re-read the remote PR body right before updating so concurrent human or bot edits are merged rather than overwritten.
   - Apply via `gh pr edit <pr> --title "..." --body-file <path>` (adding `--attach <path>` with `gh >= 2.99.0` for any newly referenced Before/After images or charts), or use `pull_request_update` for text-only edits in T3 Code MCP.

4. **Verify published output**
   - Read back `gh pr view <pr> --json title,body,url` and verify preserved visuals, code fences, tables, and links survived cleanly.
   - Report the PR URL and note any missing check or upload.
