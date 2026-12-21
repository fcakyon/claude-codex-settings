---
name: create-issue
description: This skill should be used when the user asks to "create an issue", "file a bug", "report a problem", "rewrite an issue", or "improve an issue title or body".
---

# Create or Revise an Issue

Describe a concrete problem or missing capability clearly enough for a maintainer to reproduce and act on. Keep issue writing separate from PR descriptions (use [create-pr](../create-pr/SKILL.md) for PRs). Follow the target repository's issue forms and any title or body format the skill that sent you here requires.

Before the first `gh issue create` or `gh issue edit` (or its MCP equivalent) in a session, and again after 12 hours (or three hours when no session id is sent), run `echo github-dev:skill-loaded create-issue` as its own shell command. Until it runs, the github-dev hook blocks these writes.

## Title

Write a short factual statement of the broken or missing behavior rather than a task command ("Fix...", "Add...", "Enable...").

- `"Session paste drops newlines on multi-line shell commands"`
- `"GeoIP cache stops refreshing after server restart"`
- `"OAuth callback ignores redirect path after sign-in"`

## Body

Search open and closed reports for the same failure. Read the target repository's contribution guide and issue forms, including where it accepts feature requests. Use the matching form. Otherwise, keep the report short:

```markdown
## Problem

One or two sentences stating what fails and what breaks as a result.

## Reproduction

1. Affected version or commit and the environment that matters.
2. Smallest input and exact steps or command that trigger the behavior.

## Current behavior

Lead with the observation. For example, “Submitting an empty draft returned HTTP 500 and created a blank row.” Paste the decisive redacted output or show the relevant frame inline. Link the longer log or recording for context.

## Desired behavior

What should happen instead.
```

For example, “click the tab” leaves the trigger ambiguous. Identify the hit area: open two terminals, select the second, then click the first tab’s padding. Say which tab stays active and what clicking the label does. [T3 Code bug report](https://github.com/pingdotgg/t3code/issues/47014)

For an intermittent failure, give the conditions and frequency you observed. Attribute a reporter’s observation when you could not reproduce it. If the report is missing the actual result, state exactly what is unknown. For a feature, show a concrete input, the current workaround and the desired outcome. A screenshot or sample output can illustrate the gap without implying a bug or a completed implementation.

## Redaction and Publishing

For UI or UX issues, prefer `capture:capture-demo-video` for a short recording from the triggering action through the observed result. Use `capture:capture-screenshot` for a single state.

1. **Sanitize before publishing**: Scrub tokens, API keys, passwords, `Bearer` headers, `file://` URIs, and personal home directories (`/Users/<name>/`, `/home/<name>/`) to `~/` or `<repo>/`, including inside stack traces. Strip unused `<!-- ... -->` HTML template comments on create.
2. **Attach visuals cleanly**: Verify `gh --version >= 2.99.0` (upgrade `gh` if older). Pass screenshots, plots, or recordings via `gh issue create|edit --body-file <path> --attach <img1>` (up to 50 files per command) and reference the exact local path inline (for example `![Failure](./shot.png)`) so `gh` uploads to `user-attachments`. Never commit screenshots or upload them to releases. If `gh >= 2.99.0` cannot be used or `--attach` fails, omit unuploaded local image links, never invent URLs, and hand the local file paths to the user for manual upload. If `--attach` appends a video URL at the bottom instead of rewriting the local path on its own line, read the body back, replace the leftover local path with the uploaded `user-attachments/assets` URL, and remove the appended copy with a follow-up `--body-file` edit without `--attach`.
3. **Publish**: For a text-only issue, use the host’s issue creation tool when available. Otherwise use `gh issue create --title "<title>" --body-file <file>` or `gh issue edit <issue> --body-file <file>`. Publish visuals by adding `--attach <path>` to the issue command. Link the issue to the thread if the host provides `link_issue`.
4. **Verify after publishing**: Read back `gh issue view <n> --json title,body,url`. When revising an existing issue, preserve valid user attachments, links, and recent edits. Use closing keywords (`Fixes #N`) in PRs only when the PR resolves the complete issue.

## Issue Artifacts

When supporting evidence would crowd the issue body, use built-in `gh issue artifact` (`gh >= 2.103.0`, preview, issues only because PRs use `gh pr-artifact`). See [Setup](../setup/SKILL.md) for version checks.

- Publish diagnostic logs, multi-screen reproductions, implementation plans (`--type plan`), or runbook links (`<url>`) with `gh issue artifact create <issue> <file>[#<name>]`.
- Use `generic` Markdown (`.md`) for reproductions with screenshots or recordings: repeat `--attach <file>` (up to 50 files) and put `![](./demo.mp4)` on its own blank-line-separated paragraph so GitHub plays it natively. Reserve `embedded_html` (`.html`) for self-contained inline HTML, CSS, SVG, or JS, or small `data:` URIs, because the sandboxed iframe CSP blocks external or authenticated `user-attachments/assets` loads and `--attach` is Markdown-only.
- Use `gh issue artifact list`, `view`, `edit` (updates a body or restores a version with `--restore-version`), `download`, and `delete`. Link the artifact from the issue body when helpful.
- Redact every artifact as in step 1 above before publishing.
