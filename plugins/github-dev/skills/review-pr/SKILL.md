---
name: review-pr
description: This skill should be used when user asks to "review a PR", "review pull request", "review this pr", "code review this PR", "check PR #N", provides a GitHub PR URL, or explicitly invokes "review-pr".
---

# Review PR

Run a focused, practical review of a pull request for correctness bugs, security issues, regressions, and weak verification.

When invoked with extra text, treat that text as the PR number or URL (otherwise infer the PR from the current branch). For a structured walkthrough map of a large PR, pair with [guide-pr-review](../guide-pr-review/SKILL.md).

## Process

1. **Preferred execution**
   - Only when the custom `github-dev:pr-reviewer` agent is registered (Claude Code plugin installs), delegate to it with the PR reference.
   - Otherwise execute the steps below directly.

2. **Pin target and fetch PR context**
   - When available, call `pull_request_read` (`include: ["body", "diff", "checks", "threads"]`) to pin `headSha`, base branch, diff, and checks.
   - Otherwise run `gh pr view <pr> --json number,url,baseRefName,headRefName,headRefOid,title,body,files,statusCheckRollup` and `gh pr diff <pr>` to pin `headRefOid` and inspect changes.
   - Skip generated, lock, minified, or vendored output (`.lock`, `.min.*`, `dist/`, `build/`, `vendor/`, `node_modules/`, `_pb2.py`, binary images).
   - Keep a relaxed, high-signal standard: evaluate changed code only, ignore stylistic nitpicks on unrelated code, and group shared root causes into one item.

3. **Core review checks**
   - **Correctness and security**: logic errors, missing error handling on real failure modes, auth/injection boundaries, resource leaks, breaking contract changes, and client/server/platform parity gaps.
   - **Test signal**: check that added or updated tests test real behavior (not tautological mocks or skipped/relaxed assertions) and introduce no test-only production exports.
   - **Suppression integrity**: flag new lint/typecheck ignores, widened exclusion globs, or silent error catches unless justified.
   - **Verification alignment**: read the published body and inspect the decisive assertion, capture or measurement on the named revision. In the verdict, identify what it demonstrates, who observed it, and any material claim still unverified. Report missing evidence separately from a confirmed code defect.

4. **Inline review comments (when asked to leave GitHub comments)**
   - Pin any inline review comments to `headRefOid` (`headSha`) as a **pending** review only via GitHub REST (`gh api repos/{owner}/{repo}/pulls/{number}/reviews` without an `event` field). Never auto-submit approvals or change requests unless explicitly instructed (note that T3 Code's `pull_request_review` tool submits a live review immediately).
   - Name the failure and fix at the changed line. For example, if a fixture renders the icon correctly while the description claims that relaunch fixes it, identify the untested relaunch in the review summary. Reserve inline findings for code that explains a failure. [Anthropic review workflow](https://github.com/anthropics/claude-code-action/blob/9f8ede8e419ef9c96137a6e6da7e943d25a08412/examples/pr-review-comprehensive.yml)

## Output Format

Lead with actionable findings. Then give the review evidence under the PR’s own headings, in the same order. For an unstructured body, use the [shared outline](../create-pr/SKILL.md#body-outline). Include only sections for which you have a review observation. Leave the author’s description untouched.

If fixes are needed, list up to 8 findings ordered by severity (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`) with `file:line`, concrete impact, and suggested fix, ending with `NEEDS_CHANGES`.

If no actionable issues are found, end with `APPROVE - No fixes required`.
