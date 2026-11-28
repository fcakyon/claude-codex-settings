#!/usr/bin/env python3
"""PreToolUse hook: block AI-attribution trailers across git commits, gh CLI, and MCP calls."""

from __future__ import annotations

import json
import re
import sys

from gh_command import deny, gh_actions, gh_actions_from_commands, strip_fenced_code

ATTRIBUTION = re.compile(
    r"Claude-Session:"
    r"|Co-Authored-By:[ \t]*(?:Claude|Codex|ChatGPT|OpenAI|Gemini|Cursor|Copilot|Anthropic|Antigravity)"
    r"|Generated with[^\n]*(?:Claude Code|Codex|Cursor|Copilot|Antigravity)"
    r"|https?://claude\.ai/code/session",
    re.IGNORECASE,
)

REASON = (
    "This command carries an AI-attribution trailer (Claude-Session, Co-Authored-By an AI assistant, "
    "'Generated with Claude Code', or a claude.ai/code/session link). Re-issue it with that line removed "
    "from the commit message, PR body, issue body, or comment."
)


def _has_attribution(text: str) -> bool:
    """Return True when attribution lines appear outside fenced or backtick code."""
    return bool(ATTRIBUTION.search(text) and ATTRIBUTION.search(strip_fenced_code(text)))


def main() -> None:
    """Inspect commit messages and PR/issue texts for AI attribution lines."""
    data = json.load(sys.stdin)
    tool_name = data.get("tool_name") or ""
    command = (data.get("tool_input") or {}).get("command", "")
    has_commit = "commit" in command
    has_gh = "gh" in command

    if not tool_name.startswith("mcp__") and not has_commit and not has_gh:
        return

    actions = []
    if has_commit or has_gh:
        from commit_message import commit_calls_from_commands, shell_commands

        names = {"git", "gh"} if (has_commit and has_gh) else ({"git"} if has_commit else {"gh"})
        entries = shell_commands(command, data.get("cwd") or ".", names=names)
        if has_commit:
            for call in commit_calls_from_commands(entries):
                candidate = "\n".join([call.message, *call.trailers])
                if _has_attribution(candidate):
                    deny(REASON)
        actions = (
            gh_actions(data, commands=entries) if tool_name.startswith("mcp__") else gh_actions_from_commands(entries)
        )
    elif tool_name.startswith("mcp__"):
        actions = gh_actions(data, commands=[])

    for action in actions:
        if _has_attribution(f"{action.title}\n{action.body or ''}"):
            deny(REASON)


if __name__ == "__main__":
    main()
