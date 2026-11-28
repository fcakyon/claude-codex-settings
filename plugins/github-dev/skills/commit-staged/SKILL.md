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

**First, run `/simplify` on the staged diff before every commit (docs-only commits included) as four parallel review agents, and apply confirmed improvements before committing.**

1. **Preferred execution**
   - If subagents are available, delegate to `github-dev:commit-creator` and pass any extra context.
   - Otherwise run the steps below directly.

2. **Analyze staged changes only**
   - List staged files: `git diff --cached --name-only`
   - Read the staged diff: `git diff --cached`
   - Ignore unstaged edits completely. Never run `git add -A` on unrelated work.
   - Never stage files under `.github/pr-assets/` and never pass `--no-verify` or `-n`.
   - When a check could pick up unstaged or untracked files, run the bundled `scripts/verify-staged COMMAND [ARG...]` script against an isolated export of the Git index, and confirm `git write-tree` still matches before citing that tree ID.

3. **Write a clear Conventional Commit message**
   - Header format: `type: brief description` or `type(scope): brief description` (append `!` before `:` only for breaking changes). Keep the header concise (aim for <= 50 chars).
   - Allowed types: `feat`, `fix`, `refactor`, `docs`, `style`, `test`, `build`, `chore`, `perf`, `ci`, `revert`.
   - Use plain language and explain _why_ in an optional short paragraph or bullet list when the diff alone does not show motivation.
   - Never add AI-attribution trailers (`Claude-Session`, `Co-Authored-By` for an assistant, `Generated with ...`, or session URLs).

4. **Require a `verification:` trailer**
   - After a blank line at the end of the commit message, include one lowercase `verification:` line.
   - State the actual checks run against this staged state and their observed results, plus any material limitation or skipped scope.
   - If nothing runnable applied, write `verification: none (<reason>)`. Never put future test plans in the trailer.

5. **Commit cleanly**
   - Update existing docs only when the staged changes make documented guidance wrong.
   - Pass multiline messages cleanly with `-m ... -m ...`, `-F - <<'EOF'`, or `--trailer`.

## Examples

```text
fix(web): stop duplicate jobs on save

verification: save regression test passed 20 consecutive runs
```

```text
docs: add skills install snippets

verification: none (docs only, no runnable checks)
```
