---
name: update-pr-summary
description: This skill should be used when user asks to "update PR summary", "update PR description", "rewrite PR body", "refresh PR title and body", or explicitly invokes "update-pr-summary".
---

# Update PR Summary

Use [Refresh an existing PR](../create-pr/SKILL.md#refresh-an-existing-pr) for the specified PR and requested edits. This entry point only updates published PR metadata, plus the review of unreviewed commits that refresh step 1 requires.

Before the first `gh pr edit` (or its MCP equivalent) in a session, and again after 12 hours (or three hours when no session id is sent), run `echo github-dev:skill-loaded update-pr-summary` as its own shell command. Until it runs, the github-dev hook blocks these writes.
