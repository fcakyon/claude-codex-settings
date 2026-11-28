---
name: create-pr
description: This skill should be used when user asks to "create a PR", "make a pull request", "open PR for this branch", "submit changes as PR", "push and create PR", or explicitly invokes "create-pr".
---

# Create PR

Open a pull request a reviewer can understand without reading the chat history. Follow target
repository rules and verify all claims against the final branch diff.

These rules apply to pull requests. For problem reports, use [create-issue](../create-issue/SKILL.md).

## Workflow

1. **Inspect repository rules, scope, and base**
   - Read `AGENTS.md`, `CONTRIBUTING.md`, and `.github/pull_request_template.md` when present.
   - Check `git status`, staged changes, and current branch. Honor staged-only requests and never fold unrelated changes into the branch.
   - Before branching from `main` or `master`, fetch the target remote and fast-forward (`git merge --ff-only <remote>/<base>`). Stop rather than discarding dirty local work.
   - Never push commits directly to the default branch. Keep each PR focused on one coherent change.

2. **Finish and verify the branch**
   - Commit staged work per [commit-staged](../commit-staged/SKILL.md). When `/code-review` is installed and you are pushing to or targeting the default branch (or repo rules require it), run `/code-review --fix` across `git diff <remote>/<base>...HEAD`. Feature-branch commits do not require it.
   - Update docs only when the branch changes documented behavior or setup.
   - Run the repository's relevant checks (such as `check:changed`, targeted unit tests, typecheck, or build) and record exact observed results. Never extrapolate a partial run as a full suite pass.

3. **Draft and sanitize the body**
   - Write the PR body to a temporary file outside the repository and pass `--body-file`. Never interpolate multi-line Markdown directly in shell flags.
   - Remove leftover HTML template comments (`<!-- ... -->`).
   - Redact tokens, credentials, `Bearer` headers, `file://` URIs, and personal home directories (`/Users/<name>/`, `/home/<name>/`) to `~/` or `<repo>/`.

4. **Publish across supported clients**
   - Push the branch, then create with an explicit base, `--title`, `--body-file`, and `-a @me`. Check reviewer conventions (`gh pr list --author @me --limit 5 --json reviewRequests`) before tagging reviewers.
   - In T3 Code, use `pull_request_create` and `link_pull_request` for text-only PRs. Whenever screenshots or videos are attached, create or update with `gh pr create|edit --body-file ... --attach ...` and call `link_pull_request` with the resulting URL.
   - Read back the published PR with `pull_request_read` or `gh pr view <pr> --json title,body,url` to confirm links, fenced code, tables, and uploaded media rendered properly.

## Title and Body Rules

- **Title**: Start with a capitalized verb naming concrete behavior (for example `Fix pasted multiline commands losing line breaks`). Add a Conventional Commit prefix (`fix(web): ...`) only when the repo squash-merges and recent merged titles use one.
- **Lead cleanly**: State the trigger, failure consequence, or new capability in the opening sentence. Skip filler openers ("This PR...").
- **Reproduction and evidence**: For bugs, include the minimal reproduction, actual vs expected output, and compact logs showing the failure. Show behavior with a Before/After comparison table or separate fenced blocks rather than asking reviewers to infer from raw diffs.
- **Measurements**: Put benchmarks or size comparisons in a short table with dataset, workload, or sample counts.
- **Checked section**: List completed commands and outcomes (and any known gap). Never include future checklists or AI attribution footers.

## Visual Proof

- UI, layout, stylesheet, or plot changes need Before/After images or short video/GIF recordings in a two-column `| Before | After |` table using matching viewports and scenarios.
- **Never commit screenshots or assets into the repo** (including `.github/pr-assets/`) and **never upload visuals to GitHub releases (`releases/download/`)**.
- Verify `gh --version` is `2.99.0` or newer (upgrade `gh` first when possible). Pass local image or video paths via `--attach <path>` (up to 50 files per command) and reference the exact local path inline in `--body-file` (such as `![Before](./before.png)`) so `gh` uploads them to GitHub `user-attachments`.
- If `gh >= 2.99.0` cannot be installed in this environment, write access is missing, or `--attach` fails, omit unuploaded local image paths from the published PR body, never invent attachment URLs, and return the local paths plus the Markdown table to the user for manual upload.

## Example

````markdown
Pasting a multiline command into a session collapses all lines onto one line.

| Before                              | After                                 |
| ----------------------------------- | ------------------------------------- |
| `first second` executes immediately | Original newlines survive in composer |

- Preserve clipboard newline characters in the composer paste handler
- Cover multiline and single-line paste paths with regression tests

**Reproduce**

```sh
printf 'first\nsecond\n' | pbcopy
# Paste into an open composer session.
```

**Checked:** paste unit suite passes (`12 passed`, Chromium).
````
