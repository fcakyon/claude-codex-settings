---
name: commit-staged
description: This skill should be used when user asks to "commit these changes", "write commit message", "stage and commit", "create a commit", "commit staged files", or explicitly invokes "commit-staged".
---

# Commit Staged

Complete autonomous workflow for committing staged changes cleanly once deterministic checks pass.

When invoked with extra text, treat that text as additional context about why the change exists
and reflect the strongest findings in the commit body. Commit hooks enforce format, verification
trailers, hook integrity, and attribution rules without interactive confirmation pauses.

## Process

**First, when `/simplify` is available in this client, run `/simplify` on the staged diff (docs-only commits included) as four parallel review agents and apply improvements before committing. Keep its fixed and skipped findings for the PR's Verification line. On standalone skill installs without `/simplify`, do a brief inline cleanup pass over the staged diff.**

1. **Preferred execution**
   - Only when the custom `github-dev:commit-creator` agent is registered (Claude Code plugin installs), delegate to it with any extra context.
   - In all other clients (Codex CLI, Antigravity CLI, Grok Build, T3 Code, or standalone skill installs), follow steps 2 to 5 directly.

2. **Analyze staged changes only**
   - List staged files: `git diff --cached --name-only`
   - Read the staged diff: `git diff --cached`
   - Ignore unstaged edits completely. Never run `git add -A` on unrelated work.
   - Never stage files under `.github/pr-assets/` and never pass `--no-verify` or `-n`.
   - When a check could pick up unstaged or untracked files, invoke the `scripts/verify-staged` script from the installed `commit-staged` skill directory (using its resolved path while keeping your shell `cwd` inside the target repository root), and confirm `git write-tree` still matches before citing that tree ID.

3. **Write a clear Conventional Commit message**
   - Header format: `type: brief description` or `type(scope): brief description` (append `!` before `:` only for breaking changes). Keep the header concise (aim for <= 50 chars).
   - Allowed types: `feat`, `fix`, `refactor`, `docs`, `style`, `test`, `build`, `chore`, `perf`, `ci`, `revert`.
   - Use plain language and explain _why_ in an optional short paragraph or bullet list when the diff alone does not show motivation.
   - Never add AI-attribution trailers (`Claude-Session`, `Co-Authored-By` for an assistant, `Generated with ...`, or session URLs).

4. **Require a `verification:` trailer**
   - After a blank line at the end of the commit message, include one lowercase `verification:` line.
   - Name the check that exercised the staged change, its observed result, and any material limit. For a parser-only fix, a focused CLI check can show more than a successful app launch. [CodexBar contributor guide](https://github.com/steipete/CodexBar/blob/a26ca57b518667a659d69524c473af2735069612/AGENTS.md#agent-notes)
   - If nothing runnable applied, write `verification: none (<reason>)`. Never put future test plans in the trailer.

5. **Commit cleanly**
   - Update existing docs only when the staged changes make documented guidance wrong.
   - Pass multiline messages cleanly with `-m ... -m ...`, `-F - <<'EOF'`, or `--trailer`.

## Examples

```text
fix(web): stop duplicate jobs on save

verification: 20 repeated Save clicks produced one job each time
```

```text
docs: add skills install snippets

verification: none (docs only, no runnable checks)
```
