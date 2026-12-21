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
the current branch, working tree and relevant changes. For authorized cleanup,
run `git fetch --prune <remote>` for each relevant remote without limiting the
fetch to specific branches. Otherwise fetch the base and default branch if available.
Check live PRs, issues, CI and reviews via host tools or `gh`. Note any gaps.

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
3. **Stop resources:** Stop only this task's processes, watchers, tunnels and
   temporary databases by recorded handle. Verify a PID's command line first.
   Never select by port, process name or pattern. Leave shared resources alone.
   In T3 Code, call `unwatch_pull_request` if watching.
4. **Clean up Git:** Limit cleanup to this thread's recorded paths and branches.
   - Use `github-dev:clean-gone-branches` if installed for this task's gone
     branches. Reuse the fetch and inspection results across both skills.
     In `git branch -vv` and `git worktree list`, also check branches without
     an upstream, including worktrees recreated at the base after merge.
     Apply these checks to both groups before removing anything.
   - Verify each tip against the freshly fetched intended base with
     `git merge-base --is-ancestor <tip> <base>`. For a squash merge, verify
     the exact local tip was the merged PR head, the squash commit is on the
     base and its patch matches the PR. Preserve any extra local work.
   - Check `git status --short --ignored` in each candidate. Keep dirty, locked,
     shared or unverified copies and any user files. Protect primary checkouts
     and default branches throughout.
   - From a surviving checkout, remove verified clean linked worktrees with
     `git worktree remove <path>` before deleting their local branches with
     `git branch -d`. Never force deletion without explicit approval.
   - Remove a redundant standalone checkout only if it was created for this
     task and has no unique refs, stashes, files or other worktrees.
5. **Verify and settle:** Recheck branch refs, worktree registrations and paths.
   Report what was removed and what remains. If any requested action failed or
   remains unverified, explain the blocker and leave the thread unsettled.
   Only when requested in T3 Code, call `t3_thread_organize` with `settle` as
   the last tool call after verification.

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
