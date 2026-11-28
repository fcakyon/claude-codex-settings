---
name: guide-pr-review
description: This skill should be used when the user asks for a "PR review guide", "PR walkthrough", "review map", "help me review this PR", "summarize what changed to review", or explicitly invokes "guide-pr-review".
---

# Guide PR Review

Build a factual walkthrough map so a reviewer can orient quickly across multi-file pull requests without reading raw diffs linearly.

If invoked with extra text, treat it as the PR number, URL, or focus area (otherwise inspect the PR on the current branch or the branch diff against base). Unlike [review-pr](../review-pr/SKILL.md), which hunts for bugs to fix, this guide maps structure, hotspots, and verification gaps.

## Workflow

1. **Collect grounded PR context**
   - Run `gh pr view <pr> --json number,url,title,body,baseRefName,headRefName,headRefOid,files,commits` (or `git diff <remote>/<base>...HEAD` for an unpublished branch).
   - Read the diff (`gh pr diff <pr>`) and inspect changed source files directly where interactions span boundaries. Skip generated locks and minified assets.
   - Pin all claims strictly to what appears in the diff and `headRefOid`. Never speculate about unseen files.

2. **Organize the guide cleanly**
   - **One-line summary**: Concrete behavior change, current state (`headRefOid`), and review size.
   - **What to inspect first**: Rank the highest-risk behavioral changes, state transitions, wire contracts, auth checks, or concurrency boundaries with `file:line` anchors.
   - **Component map**: Group modified files by layer (contracts -> core logic/hooks -> clients/UI -> tests -> docs) and mark each group as mechanical refactor vs behavioral change.
   - **Verification and open questions**: Compare claimed validation and visual proof in the PR body against actual changed files, noting any untested paths, environment assumptions, or missing evidence.

3. **Output concisely**
   - Keep descriptions crisp and verifiable. Omit file-by-file trivia when dozens of files share a single mechanical rename.
   - Present the guide in your response, or post as a PR comment via `gh pr comment --body-file ...` only when the user explicitly requests publishing it to the PR.
