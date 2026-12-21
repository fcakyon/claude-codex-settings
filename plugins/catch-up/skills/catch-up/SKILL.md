---
name: catch-up
description: This skill should be used when the user says "catch up", "catch me up", or "where did we leave off?" about an earlier task, branch, or pull request.
---

# Catch Up

Get the user back into flow on an old thread with minimal cognitive load, or
clear it out if the work is no longer needed.

A catch-up request alone asks for a summary. Recommend actions unless the
user has authorized them. Follow repository review and approval rules.
Never merge or close a teammate's PR.

## 1. Check if the work is still needed

Recover the original goal and latest decisions from the conversation. Inspect
the current branch, working tree and relevant changes. If there's a remote,
fetch the current base and default branch. Check live PRs, issues, CI and
reviews through the host's tools or `gh` on GitHub. When evidence is missing,
say what you couldn't verify and continue with the available context.

- Was our PR already merged or closed?
- Does the problem still exist on the default branch (not fixed, removed, or
  obsoleted by newer architecture)?
- Is a core teammate already further along (merged fix or further-along open
  PR)?
- Is it still significant enough to deserve the user's attention?

Choose **DROP** only when the evidence is clear. Choose **CONTINUE** when the
work is still needed or when dropping is a borderline call.

## 2A. DROP if the work is obsolete

Explain what superseded the work and link the evidence. For authorized actions:

1. **Close:** Close this thread's open PR(s) and obsolete issues we opened,
   with a one-line reason. If closing in favor of a teammate's *open* PR, leave
   the shared bug/feature issue open for their PR to close.
2. **Notify:** If closed in favor of a teammate's open PR, comment on their PR
   saying ours (link it) was closed in favor of theirs and asking them to let
   the user know directly if theirs won't merge.
3. **Clean up:** Stop task-started processes and resources (dev servers,
   watchers, tunnels, preview processes, temp databases/branches) strictly by
   recorded handle (task ID, PID after checking its command line, DB/branch
   name). Never select by port, process name, or pattern. Leave shared data,
   unhandled items, and user-owned dirty worktree files untouched and note
   them. In T3 Code, call `unwatch_pull_request` if watching.
4. **Settle:** Only when requested in T3 Code, call `t3_thread_organize`
   with `settle` as your last tool call after all requested actions succeed.
   Report any blocker and leave the thread unsettled on failure.

## 2B. CONTINUE if the work still matters

1. **Check the approach:**
   - Check base-branch changes since divergence for conceptual conflicts
     (changed APIs, invariants, or deleted/moved paths). A clean rebase does
     not prove the implementation still fits.
   - If the goal still holds but the implementation no longer fits, stop before
     pushing and explain the smallest credible rewrite.
   - For a requested refresh, rebase a clean task branch onto the freshly
     fetched base, verify intent with `git range-diff` and run focused checks.
     Preserve dirty edits. Only rewrite a published branch with authorization
     and `--force-with-lease` pinned to the verified pre-rebase remote SHA.
   - When installed, use `github-dev:resolve-pr-comments` for requested review
     fixes and `github-dev:update-pr-summary` for requested PR description edits.
2. **Summarize** in plain English so the user can scan it in 15 seconds:
   - **What this is:** one sentence on the problem and why it still matters.
   - **Where it's at:** PR/issue link, what's built, rebase/rework status, and
     live CI/review state.
   - **What's left:** 1–3 bullets on actual blockers or remaining work.
   - **Next step:** one concrete action or single decision, recommendation
     first.
