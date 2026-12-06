#!/usr/bin/env python3
"""Block PR and issue writes until the github-dev skill that owns them is loaded.

Each owning skill tells the agent to run a standalone `echo github-dev:skill-loaded <skill>` before its first write.
The shell matcher sees that signal on every runtime that runs these hooks, so this script records a marker for the
session (or the working folder when the runtime sends no session id) and allows matching writes for three hours. The
deny reason names the skill but not the signal, so an agent has to load the skill to learn it.
"""

from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path

SIGNAL = "github-dev:skill-loaded"
TTL_SECONDS = 3 * 3600
OWNERS = {
    ("pr", "create"): ("create-pr",),
    ("pr", "edit"): ("create-pr", "update-pr-summary"),
    ("issue", "create"): ("create-issue",),
    ("issue", "edit"): ("create-issue",),
}


def marker_dir(data: dict) -> Path:
    """Return the marker folder for the hook's session, or its working folder when no session id is sent."""
    from hashlib import sha256

    key = data.get("session_id") or data.get("cwd")
    return Path(os.environ.get("TMPDIR", "/tmp")) / "github-dev-skills" / sha256(key.encode()).hexdigest()[:16]


def main() -> None:
    """Record a skill signal or deny a PR or issue write whose owning skill has no fresh marker."""
    data = json.load(sys.stdin)
    command = (data.get("tool_input") or {}).get("command") or ""
    if SIGNAL in command:
        from commit_message import tokens

        words = tokens(command)
        if len(words) == 3 and words[:2] == ["echo", SIGNAL]:
            folder = marker_dir(data)
            folder.mkdir(parents=True, exist_ok=True)
            (folder / words[2]).touch()
            return
    if "gh" not in command and not (data.get("tool_name") or "").startswith(("mcp__", "MCP:")):
        return

    from gh_command import deny, gh_actions

    for action in gh_actions(data):
        skills = OWNERS.get((action.kind, action.verb))
        if not skills or (action.verb == "edit" and not action.has_text):
            continue
        markers = (marker_dir(data) / skill for skill in skills)
        if not any(m.exists() and time.time() - m.stat().st_mtime < TTL_SECONDS for m in markers):
            deny(
                f"Load the github-dev:{skills[0]} skill (or read its SKILL.md) and follow it before this "
                f"{action.kind} {action.verb}, then retry."
            )


if __name__ == "__main__":
    main()
