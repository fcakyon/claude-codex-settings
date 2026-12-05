---
name: update-pr-summary
description: This skill should be used when user asks to "update PR summary", "update PR description", "rewrite PR body", "refresh PR title and body", or explicitly invokes "update-pr-summary".
---

# Update PR Summary

Use [Refresh an existing PR](../create-pr/SKILL.md#refresh-an-existing-pr) for the specified PR and requested edits. This entry point only updates published PR metadata.

When UI or design files changed after the previous summary, capture updated `after` screenshots from the current build and re-attach paired before and after images with `gh pr edit <pr> -R <owner>/<repo> --body-file <file> --attach <path>` so the PR never displays stale visuals.
