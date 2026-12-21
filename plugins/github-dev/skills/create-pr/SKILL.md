---
name: create-pr
description: This skill should be used when user asks to "create a PR", "make a pull request", "open PR for this branch", "submit changes as PR", "push and create PR", or explicitly invokes "create-pr".
---

# Create PR

Open a pull request a reviewer can understand and check without reading the chat history. Follow the target repository's rules and template.

Before the first `gh pr create` or `gh pr edit` (or its MCP equivalent) in a session, and again after 12 hours (or three hours when no session id is sent), run `echo github-dev:skill-loaded create-pr` as its own shell command. Until it runs, the github-dev hook blocks these writes.

These rules apply to pull requests. For problem reports, use [create-issue](../create-issue/SKILL.md).

For an already published PR, use [Refresh an existing PR](#refresh-an-existing-pr) directly.

## Open a PR

1. **Inspect repository rules, scope, and base**
   - Read `AGENTS.md`, `CONTRIBUTING.md`, and `.github/pull_request_template.md` when present.
   - Check `git status`, staged changes, and the current branch. Honor staged-only requests and preserve unrelated changes.
   - Before branching from `main` or `master`, fetch the target remote and fast-forward (`git merge --ff-only <remote>/<base>`). Stop rather than discarding dirty local work.
   - Never push commits directly to the default branch. Keep each PR focused on one coherent change.

2. **Finish and verify the branch**
   - Commit staged work per [commit-staged](../commit-staged/SKILL.md). When `/code-review` is installed, run `/code-review high --fix` across `git diff <remote>/<base>...HEAD` before opening the PR, whatever its base, and commit its fixes per commit-staged.
   - Update docs only when the branch changes documented behavior or setup.
   - Read the full diff against the intended base. Exercise the changed behavior on the final head and save the output or captures while you have them. For a regression, use the same input on the base when feasible.

3. **Draft and sanitize the body**
   - Use the [body outline](#body-outline) and apply the [reviewer check](#reviewer-check) before publishing. For a prompt change, show the relevant excerpt from a generated answer and identify the test input. For paired cases, name the outcome for each and distinguish a documented expectation from an observed run. Keep incidental tools and setup details out of the opening.
   - Write the PR body to a temporary file outside the repository and pass `--body-file`. Never interpolate multi-line Markdown directly in shell flags.
   - Remove leftover HTML template comments (`<!-- ... -->`).
   - Redact tokens, credentials, `Bearer` headers, `file://` URIs, and personal home directories (`/Users/<name>/`, `/home/<name>/`) to `~/` or `<repo>/`.

4. **Publish and verify**
   - Push the branch. Check reviewer conventions with `gh pr list --author @me --limit 5 --json reviewRequests` before tagging reviewers.
   - For a text-only PR (no rendered UI or visual asset changes), use `pull_request_create` when the host provides it for the target repository, otherwise run `gh pr create --base <base> --head <branch> --title "<title>" --body-file <file> -a @me`.
   - For rendered UI changes, meaning stylesheets, markup and views (the [visual proof hook](https://github.com/fcakyon/claude-codex-settings/blob/main/plugins/github-dev/hooks/scripts/require_visual_proof.py) holds the exact file rules), a `DESIGN.md` change that alters visuals, or any other visual change, attach visuals via `gh pr create --body-file <file> --attach <path>` per [Visual Proof](#visual-proof) instead of text-only `pull_request_create`.
   - Before calling MCP `pull_request_create`, verify `git diff --name-only <remote>/<base>...HEAD` triggers no UI rule because the MCP tool cannot upload `--attach` files.
   - Read back the published description with `pull_request_read` (include `body`) or `gh pr view <pr> --json body,url`, verify attached visuals resolved to `https://github.com/user-attachments/assets/...` (when `--attach` was used), and open the evidence links. Link the PR with `link_pull_request` when the host provides it.
   - After publishing a PR with a visible change, use `capture:offer-pr-demo` if the Capture plugin is available. Its local preference governs offers and any capture prepared for review.

## Refresh an existing PR

1. Read the published title, body, base, current head, full diff and checks. Use `pull_request_read` with `body, diff, checks` or `gh pr view <pr> --json title,body,url,baseRefName,headRefOid,statusCheckRollup` and `gh pr diff <pr>`. When the head moved past the one named in the last `/code-review` Verification line, run `/code-review high --fix` on the commits since then (the full base diff after a rebase), then commit and push its fixes per commit-staged.
2. Apply the [body outline](#body-outline) and [reviewer check](#reviewer-check) to the requested sections. Preserve still-valid attachments, valid links, bot blocks, and still-relevant checks. Replace stale results. Whenever rendered UI changed after the previous capture, preserve still-valid `Before` `user-attachments` URLs (recapture `Before` only if the base or fixture changed) and recapture fresh `After` visuals from the current build per [Visual Proof](#visual-proof). Label earlier proof by its revision or fixture. [CodexBar example](https://github.com/steipete/CodexBar/pull/5081)
3. Re-read the remote body immediately before editing and incorporate concurrent edits. Use `pull_request_update` for text-only updates, or run `gh pr edit <pr> --body-file <file> --attach <path>` per [Visual Proof](#visual-proof) whenever uploading new visuals. Add `--title` for a title change and apply the same redaction rules as for a new PR.
4. Read back the title, body and URL. Check heading order, verify any newly attached visuals resolved to `https://github.com/user-attachments/assets/...` and all links resolve, and report any missing verification or upload.

## Body outline

Use the requested format or the target repository’s template. On refresh, keep the existing headings and their order unless a reformat was requested or the template requires one. For a new body without a template, use the repository’s usual outline if known. Otherwise use these headings:

| Heading          | What belongs there                                             |
| ---------------- | -------------------------------------------------------------- |
| Problem          | The triggering action and what happened.                       |
| Change           | How this PR addresses it.                                      |
| Before and after | The same input on base and head, with the observed difference. |
| Verification     | The command or steps, result, material limits, and reviews.    |

Omit Before and after when there is no meaningful baseline. Show the new behavior under Change and its observed result under Verification.

End Verification with one line per `/simplify` or `/code-review` run on the branch: the level, the head after its fixes were committed, what it fixed, and each skipped finding with its reason, describing security findings without exploit details, for example `/code-review high @ a1b2c3d: fixed 5 (help flag, wrapped echo, ...), skipped gh api bypass (outside scope)`.

## Title and Body Rules

- **Title** starts with a capitalized verb naming concrete behavior, such as `Fix pasted commands losing line breaks`. Use a Conventional Commit prefix when the repo squash-merges and its recent merged PR titles use one (or its commit subjects, if it has no merged PRs).
- Open with the user action, the observed problem and the expected outcome. Explain the change that accounts for the result. When several components changed, say why the fix needs each one.
- Give the shortest reproduction a reviewer can repeat. Name the relevant platform or version, supply the fixture or link, and show the command or clicks. For a feature, use its normal entry point. For a prose or metadata correction, a rendered before/after or a single relevant validator invocation and its output can cover both reproduction and proof.
- Put inspectable proof beside the claim. For a visual change, use the captures below. For a CLI, API, or backend change, paste the decisive redacted output or link to the exact log step. For docs or prompts, show the rendered example, a sample response to the same input, or the relevant validator output for the claim being made.
- Label the revisions and the environment actually exercised. For performance, include the workload, units, sample count, and meaningful tradeoffs. For a checks-only change, link the affected CI job and name the diagnostic that disappeared.

## Reviewer check

Read the draft on its own. Can a reviewer recreate the input, run the command or repeat the action, and identify the observed result? Name changed fields, IDs, defaults or exit codes that callers depend on. For workflow changes, trace the user’s steps through completion. If the template leaves the evidence format open, consult one linked example for this kind of change. Carry the decisive line or capture from the run into the body. Link the exact job, recording, or revision when available. An inline redacted result works when a log is private. If you only have suite totals, recover the underlying observation or narrow the claim. Name any material limit, such as testing a fixture without launching the installed app.

T3 Code’s PR template asks what the author observed and when a recording is needed. CodexBar’s contributor guide asks for commands and UI captures, and its QA skill explains how to verify a fix in the running product. For issue and PR screening, see the [triage guidance](../triage-prs/SKILL.md). [T3 Code PR template](https://github.com/pingdotgg/t3code/blob/7e2b094714ae86c860590c2961a3f45b4af2613d/.github/pull_request_template.md#verification) · [CodexBar PR guidelines](https://github.com/steipete/CodexBar/blob/a26ca57b518667a659d69524c473af2735069612/AGENTS.md#commit--pr-guidelines) · [CodexBar fix triage](https://github.com/steipete/CodexBar/blob/a26ca57b518667a659d69524c473af2735069612/.agents/skills/qa-test/SKILL.md#fix-triage)

Google’s Gemini CLI pairs the validation command with the expected result and relevant edge cases. [Gemini CLI PR template](https://github.com/google-gemini/gemini-cli/blob/e98c23e8a77afc4fea24b014a37a8d38d4483169/.github/pull_request_template.md#how-to-validate)

Examples from merged PRs:

- For a click target, T3 Code drove the same clicks on both commits and published the failing assertion, paired screenshots and recordings. [T3 Code #47029](https://github.com/pingdotgg/t3code/pull/47029)
- For a failing typecheck, the affected check and focused test result were sufficient. [T3 Code #47011](https://github.com/pingdotgg/t3code/pull/47011)
- For a performance change, CodexBar reported both gains and regressions for the same workloads. For a Keychain change it explicitly identified which decisions synthetic inputs exercised. [CodexBar #5083](https://github.com/steipete/CodexBar/pull/5083) · [CodexBar #5082](https://github.com/steipete/CodexBar/pull/5082)

## Visual Proof

- Before capturing, list every distinct rendered surface affected by the branch (including pages or modals affected by shared component or stylesheet edits) and confirm each one appears in at least one still or recording.
- For UI or UX changes, prefer `capture:capture-demo-video` to show the shortest user journey from the first action through the result. Use `capture:capture-screenshot` for a single state. Honor the user's requested format.
- For a visible change, compare the same state before and after across the capture matrix in `frontend-testing-debugging` when installed, otherwise across every affected surface, viewport and theme. Put stills side by side in a Markdown table. For timing or interaction, link recordings at the action and say what to watch. A reviewer inspecting tab padding should see where the pointer lands and which tab becomes active. [Recorded interaction](https://github.com/pingdotgg/t3code/pull/47029)
- To capture a clean `Before` baseline without losing local work, check out `origin/<base>` with `git worktree add --detach <tmp-dir> origin/<base>`, reuse dependencies when the lockfile matches `HEAD`, build and screenshot both revisions with deterministic inputs, then run `git worktree remove <tmp-dir>`.
- **Never commit screenshots or assets into the repo** (including `.github/pr-assets/`) and **never upload visuals to GitHub releases (`releases/download/`)**.
- Verify `gh --version` is `2.99.0` or newer (upgrade `gh` first when possible). Run `gh pr create` or `gh pr edit` from the repository root so visual hooks inspect the branch diff, repeat `--attach <path>` once per file (for example `--attach /tmp/pr-shots/before.png --attach /tmp/pr-shots/after.png`, never a glob like `--attach ./*.png`, up to 50 files per command), and reference the exact matching local path inline in `--body-file` so `gh` uploads each asset to GitHub `user-attachments`. If `gh --attach` appends a video URL at the bottom instead of rewriting a local path on its own line, replace the local path and remove the appended duplicate with a follow-up `--body-file` edit without `--attach`. Only pass `-R <owner>/<repo>` if running outside a Git checkout.
- If `gh >= 2.99.0` cannot be installed in this environment, write access is missing, or `--attach` fails, omit unuploaded local image paths from the published PR body, never invent attachment URLs, and return the local paths plus the Markdown table to the user for manual upload.

## PR Artifacts

Keep the PR body on the change summary and the decisive inline proof. When supporting evidence would crowd it (multi-screen visual comparison reports, interactive HTML galleries, long QA logs, benchmark tables, or design plans), publish it to the PR **Artifacts** tab with `gh pr-artifact` (`gh extension install github/gh-pr-artifact`, since core `gh` currently supports artifacts on issues only). See [Setup](../setup/SKILL.md) for CLI setup.

- Use `generic` Markdown (`.md`) for screenshots, recordings, and visual tours. Repeat `--attach <file>` (up to 50 files) and put `![](./demo.mp4)` on its own blank-line-separated paragraph so GitHub rewrites it to a native player. If a video URL lands at the bottom instead, read the artifact back and fix it with `edit` by replacing the leftover local path and removing the duplicate.
- Reserve `embedded_html` (`.html`) for self-contained inline HTML, CSS, SVG, or JS, or small `data:` URIs. GitHub shows it in a sandboxed iframe whose CSP blocks external or authenticated `user-attachments/assets` `<img>` and `<video>` loads, and `--attach` is Markdown-only.
- Publish with `gh pr-artifact publish <pr> <file>[#<name>]`. Publishing again under the same name saves a new version for your account, bound to the PR head commit (pass `--commit ''` to keep it visible across new commits). Use `edit` to update a body or restore a version with `--restore-version`, and `list`, `view`, and `delete` to manage artifacts.
- Link the published artifact (`https://github.com/<owner>/<repo>/pull/<pr>/artifacts/<n>`) from the PR body. When your host provides `pull_request_read` with `include: ["artifacts"]`, use it to read stored metadata.
- Redact every artifact as in Step 3 before publishing.

## Example

````markdown
## Problem

Git ignored source files under `src/dist/` because the build-output rule matched a directory named `dist` at any depth.

## Change

Anchor the ignore rule to the repository root.

## Before and after

Base output:

```text
.gitignore:1:dist/	dist/app.js
.gitignore:1:dist/	src/dist/app.js
```

Head output:

```text
.gitignore:1:/dist/	dist/app.js
```

## Verification

Run `git check-ignore -v -- dist/app.js src/dist/app.js` on both revisions. Only the root build output appears on head.
````
