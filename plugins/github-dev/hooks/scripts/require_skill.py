#!/usr/bin/env python3
"""Block PR and issue writes until the github-dev skill that owns them is loaded.

Each owning skill tells the agent to run a standalone `echo github-dev:skill-loaded <skill>` before its first write.
The shell matcher sees that signal on every runtime that runs these hooks, so this script records a marker for the
session (or the working folder when the runtime sends no session id) and allows matching writes for 12 hours in a
session or three hours for the working-folder fallback. The deny reason names the skill but not the signal, so an agent
has to load the skill to learn it.
"""

from __future__ import annotations

import json
import sys
import time
from functools import cache
from pathlib import Path

SIGNAL = "github-dev:skill-loaded"
SESSION_TTL_SECONDS = 12 * 3600
CWD_TTL_SECONDS = 3 * 3600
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
    from getpass import getuser
    from hashlib import sha256
    from tempfile import gettempdir

    key = session or (
        subprocess.run(
            ["git", "-C", cwd, "rev-parse", "--show-toplevel"], capture_output=True, text=True
        ).stdout.strip()
        or cwd
    )
    return Path(gettempdir()) / f"github-dev-skills-{getuser()}" / sha256(key.encode()).hexdigest()[:16]


def main() -> None:
    """Deny a PR or issue write whose owning skill has no fresh marker, then record any skill signal."""
    from commit_message import shell_commands
    from gh_command import deny, gh_actions

    data = json.load(sys.stdin)
    command = (data.get("tool_input") or {}).get("command") or ""
    session, cwd = data.get("session_id"), data.get("cwd") or "."
    commands = shell_commands(command, cwd, names={"gh", "echo"}) if command else []
    ttl = SESSION_TTL_SECONDS if session else CWD_TTL_SECONDS
    for action in gh_actions(data, commands):
        skills = OWNERS.get((action.kind, action.verb))
        if not skills or (action.verb == "edit" and not action.has_text):
            continue
        markers = (marker_dir(session, action.cwd or cwd) / skill for skill in skills)
        if not any(m.exists() and time.time() - m.stat().st_mtime < ttl for m in markers):
            deny(
                f"Load the github-dev:{skills[0]} skill (or read its SKILL.md) and follow it before this "
                f"{action.kind} {action.verb}, then retry."
            )
    for entry in commands:
        words = " ".join(entry["args"]).split() if entry["name"] == "echo" else []
        if len(words) == 2 and words[0] == SIGNAL and words[1] in SKILLS:
            marker = marker_dir(session, entry["cwd"])
            marker.mkdir(parents=True, exist_ok=True)
            (marker / words[1]).touch()


if __name__ == "__main__":
    main()
