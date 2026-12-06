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
from functools import cache
from pathlib import Path

SIGNAL = "github-dev:skill-loaded"
TTL_SECONDS = 3 * 3600
OWNERS = {
    ("pr", "create"): ("create-pr",),
    ("pr", "edit"): ("create-pr", "update-pr-summary"),
    ("issue", "create"): ("create-issue",),
    ("issue", "edit"): ("create-issue",),
}
SKILLS = {skill for skills in OWNERS.values() for skill in skills}


@cache
def marker_dir(session: str | None, cwd: str) -> Path:
    """Return the marker folder for a session, or for the Git toplevel or working folder when no session id is sent."""
    import subprocess
    from hashlib import sha256

    key = session or (
        subprocess.run(["git", "-C", cwd, "rev-parse", "--show-toplevel"], capture_output=True, text=True).stdout.strip()
        or cwd
    )
    return Path(os.environ.get("TMPDIR", "/tmp")) / "github-dev-skills" / sha256(key.encode()).hexdigest()[:16]


def main() -> None:
    """Record a skill signal or deny a PR or issue write whose owning skill has no fresh marker."""
    data = json.load(sys.stdin)
    command = (data.get("tool_input") or {}).get("command") or ""
    session, cwd = data.get("session_id"), data.get("cwd") or "."
    if SIGNAL in command:
        from commit_message import shell_commands

        for entry in shell_commands(command, cwd, names={"echo"}):
            if len(args := entry["args"]) == 2 and args[0] == SIGNAL and args[1] in SKILLS:
                marker_dir(session, cwd).mkdir(parents=True, exist_ok=True)
                (marker_dir(session, cwd) / args[1]).touch()
    if "gh" not in command and not (data.get("tool_name") or "").startswith(("mcp__", "MCP:")):
        return

    from gh_command import deny, gh_actions

    for action in gh_actions(data):
        skills = OWNERS.get((action.kind, action.verb))
        if not skills or (action.verb == "edit" and not action.has_text):
            continue
        markers = (marker_dir(session, cwd) / skill for skill in skills)
        if not any(m.exists() and time.time() - m.stat().st_mtime < TTL_SECONDS for m in markers):
            deny(
                f"Load the github-dev:{skills[0]} skill (or read its SKILL.md) and follow it before this "
                f"{action.kind} {action.verb}, then retry."
            )


if __name__ == "__main__":
    main()
