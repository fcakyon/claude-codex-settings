#!/usr/bin/env python3
"""PreToolUse hook: enforce commit format, verification trailers, hook integrity, and clean PR assets."""

from __future__ import annotations

import json
import re
import subprocess
import sys

from gh_command import deny

TYPES = (
    "feat",
    "fix",
    "refactor",
    "docs",
    "style",
    "test",
    "build",
    "chore",
    "perf",
    "ci",
    "revert",
)
SUBJECT_RE = re.compile(rf"^(?:{'|'.join(TYPES)})(?:\([A-Za-z0-9._/-]+\))?!?: \S")
PR_ASSETS_RE = re.compile(r"(?:^|/)\.github/pr-assets(?:/|$)")


def _staged_pr_assets(repo_cwd: str) -> list[str]:
    """Return non-deleted staged paths under .github/pr-assets/, ignoring non-git test dirs."""
    try:
        proc = subprocess.run(
            [
                "git",
                "-C",
                repo_cwd or ".",
                "-c",
                "core.quotePath=false",
                "diff",
                "--cached",
                "--name-only",
                "--diff-filter=d",
            ],
            capture_output=True,
            text=True,
            timeout=5,
        )
    except (OSError, subprocess.SubprocessError):
        return []
    if proc.returncode != 0:
        return []
    return [p for p in proc.stdout.splitlines() if PR_ASSETS_RE.search(p)]


def main() -> None:
    """Validate every git commit invocation inside the shell command."""
    data = json.load(sys.stdin)
    command = (data.get("tool_input") or {}).get("command") or ""
    if "commit" not in command:
        return

    from commit_message import git_commit_calls

    for call in git_commit_calls(command, data.get("cwd") or "."):
        if call.no_verify:
            deny("Do not pass --no-verify (-n) to skip repository git hooks. Fix the failing hook or check instead.")

        subject = next((line.strip() for line in call.message.splitlines() if line.strip()), "")
        if subject:
            if not SUBJECT_RE.match(subject):
                prefix = subject.split(":", 1)[0][:24]
                deny(
                    f'"{prefix}" is not an allowed Conventional Commit header. Use one of {", ".join(TYPES)} '
                    "written as `type: description` or `type(scope): description`. Fix the header and commit again."
                )

            closing = re.split(r"\n\s*\n", call.message.strip())[1:][-1:] + [
                re.sub(r"\s*[=:]\s*", ": ", t, count=1) for t in call.trailers
            ]
            if not re.search(r"^verification: \S", "\n".join(closing), re.MULTILINE):
                deny(
                    "End the commit message with a lowercase verification: trailer after a blank line, naming the checks "
                    "that ran on these changes and their results. If none ran, write verification: none (<reason>)."
                )

        assets = _staged_pr_assets(call.repo_cwd)
        if assets:
            deny(
                f"Staged files include PR asset paths ({', '.join(assets[:3])}). "
                "Never commit PR screenshots or assets into the branch. Unstage them and upload with `gh --attach` instead."
            )


if __name__ == "__main__":
    main()
