---
name: fable-advisor
description: This skill should be used when the user asks for a "Fable second opinion", wants to "check a plan before committing", needs another view after repeated failures, or explicitly invokes "fable-advisor".
---

# Fable Advisor

Get a focused second opinion from Claude Fable 5.1 without substituting the host
tool's model.

Use this skill from Codex, Claude Code, Cursor, Antigravity, or Grok Build. Run this from the skill's directory and pass the request on standard input.

```sh
node scripts/ask_fable.mjs <<'REVIEW'
the review request
REVIEW
```

State the decision, the evidence behind it, and any constraint that changes the
verdict. Name the paths that matter: the reviewer has read-only access and
checks load-bearing claims itself.

Return Fable's answer without rewriting it. If `claude` is missing or
unauthenticated, surface the error and ask the user to install it or sign in.
Never review in its place.
