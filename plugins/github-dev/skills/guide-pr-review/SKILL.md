---
name: guide-pr-review
description: This skill should be used when the user asks for a "PR review guide", "PR walkthrough", "review map", "help me review this PR", "summarize what changed to review", or explicitly invokes "guide-pr-review".
---

# Guide PR Review

Build a factual walkthrough map so a reviewer can orient quickly across multi-file pull requests without reading raw diffs linearly.

If invoked with extra text, treat it as the PR number, URL, or focus area (otherwise inspect the PR on the current branch or the branch diff against base). Unlike [review-pr](../review-pr/SKILL.md), which hunts for bugs to fix, this guide maps structure, hotspots, and verification gaps.

## Workflow

1. **Collect grounded PR context**
   - **When T3 tools are available**: Call `pull_request_read` (`include: ["body", "diff", "checks", "threads"]`) or check `read_pull_request_guide` when an existing guide exists.
   - **With gh alone**: Run `gh pr view <pr> --json number,url,title,body,baseRefName,headRefName,headRefOid,files,commits` and `gh pr diff <pr>` (or `git diff <remote>/<base>...HEAD` for an unpublished branch).
   - Inspect changed source files directly where interactions span boundaries, skipping generated locks and minified assets. Pin all claims strictly to what appears in the diff and `headSha` / `headRefOid`. Never speculate about unseen files.

2. **Organize the guide cleanly**
   - **One-line summary**: Concrete behavior change, current state (`headSha` / `headRefOid`), and review size.
   - **What to inspect first**: Rank the highest-risk behavioral changes, state transitions, wire contracts, auth checks, or concurrency boundaries with `file:line` anchors.
   - **Component map**: Group modified files by layer (contracts -> core logic/hooks -> clients/UI -> tests -> docs) and mark each group as mechanical refactor vs behavioral change.
   - **Verification and open questions**: Point to the decisive evidence for the highest-risk change, explain what the reviewer should see, and identify any uncovered path.

3. **Output concisely**
   - Skip file-by-file lists of mechanical edits. For a performance walkthrough, start at the reported bottleneck, then show the before/after observation and its cost. In CodexBar’s settings change the regression check counted 113 sections on base and one on head. The measurements also show a small increase in memory footprint. [CodexBar review example](https://github.com/steipete/CodexBar/pull/5083)
   - Present the guide directly in your reply. Save (`write_pull_request_guides` in T3 Code) or publish as a PR comment (`pull_request_respond` without `reviewThreadId`, or `gh pr comment --body-file ...`) only when explicitly requested.
