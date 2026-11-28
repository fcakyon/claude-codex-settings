---
name: babysit-pr
description: This skill should be used when the user asks to "babysit a PR", "watch this PR", "monitor PR checks", "keep CI green on PR", "shepherd a PR to merge", or explicitly invokes "babysit-pr".
---

# Babysit PR

Monitor an open pull request across CI runs, automated bot reviews, merge conflicts, and human feedback until checks pass and unresolved threads are settled.

If a PR number or URL is given, use it. Otherwise detect the PR for the current branch (`gh pr view --json number,url,state,isDraft,headRefOid,baseRefName,headRefName,mergeStateStatus,statusCheckRollup,reviewDecision`).

## Workflow

1. **Snapshot the current state first**
   - Confirm the latest `headRefOid`, draft/open/merged state, `mergeStateStatus`, check rollup, and unresolved GraphQL review threads (`reviewThreads` via `gh api graphql`).
   - Do not repeat work or post status noise when checks, reviews, and head commit have not changed since your previous update.

2. **Choose the monitoring mechanism by client**
   - **T3 Code**: Finish any local code updates and push first, then call `watch_pull_request` for that PR URL (and call `unwatch_pull_request` before handing back if you stop early). End your turn cleanly and let the reactive watcher wake you when CI or review events arrive. Never poll with `sleep` or `gh pr checks --watch`.
   - **CLI sessions (Claude Code, Codex, Antigravity, Cursor)**: Check current CI runs, failed logs, mergeability, and active review threads in one pass (`gh pr checks <pr>`, `gh run view <run_id> --log-failed`). Re-run or inspect after each push rather than running infinite polling loops.

3. **Handle failures, conflicts, and review findings**
   - **CI failure**: Read the failed job log first (`ci_logs` or `gh run view <id> --log-failed`). Fix real code or test failures cleanly, verify locally, commit via [commit-staged](../commit-staged/SKILL.md), and push. Rerun only confirmed transient infrastructure flakes (`ci_rerun` or `gh run rerun <id> --failed`).
   - **Review comments**: Verify every finding against the actual source files (follow [resolve-pr-comments](../resolve-pr-comments/SKILL.md)). Fix valid issues across sibling sites and push, and dismiss verified false positives with a factual explanation naming the guarding code.
   - **Merge conflicts**: Fetch `origin/<base>`, rebase or merge cleanly on the PR branch without overwriting concurrent work, re-run affected tests, and push.

4. **Stop criteria**
   - Stop once the PR is merged or closed, when all required checks are green on the latest `headRefOid` with zero unresolved review threads, or when an external blocker needs human input (approval, failing product decision, missing permission).
   - Never merge a PR automatically unless the user explicitly asked for merge/auto-merge.
