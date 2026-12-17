#!/usr/bin/env python3
"""Block `git commit` until /simplify runs or the user requests a one-time bypass.

The marker lives in the per-worktree Git directory because /simplify reviews
the worktree's index. Claude Code, Codex and Antigravity use the same signal
to approve one attempt in the named worktree. Other runtimes stay unblocked.
"""

import json
import os
import re
import shlex
import subprocess
import sys
from pathlib import Path

data = json.load(sys.stdin)
event = data.get("hook_event_name", "")
tool_input = data.get("tool_input") or {}

COMPLETION_SIGNAL = ("echo", "simplify-guard:complete")
BYPASS_SIGNAL = ("echo", "simplify-guard:bypass")
SHELL_OPERATORS = ";&|()\n"
GIT_OPTIONS_WITH_VALUES = {"-C", "-c", "--config-env", "--git-dir", "--namespace", "--work-tree"}
GIT_OPTIONS_WITHOUT_SUBCOMMAND = {
    "-h",
    "--exec-path",
    "--help",
    "--html-path",
    "--info-path",
    "--man-path",
    "--version",
}
HEREDOC = re.compile(r"<<-?[ \t]*[\"']?([A-Za-z_]\w*)[\"']?([^\n]*)\r?\n(.*?)\r?\n[ \t]*\1[ \t]*$", re.DOTALL | re.MULTILINE)


def marker(git):
    """Return the one-use marker for a Git worktree.

    Args:
        git (tuple[str, ...]): Git executable and global options.

    Returns:
        (Path | None): Marker path when the command resolves a Git directory.
    """
    git_dir = subprocess.run(
        [*map(os.path.expanduser, git), "rev-parse", "--path-format=absolute", "--git-dir"],
        capture_output=True,
        cwd=data.get("cwd") or ".",
        text=True,
    ).stdout.strip()
    return Path(git_dir) / "simplify-guard.ok" if git_dir else None


def commit_prefixes(tokens):
    """Yield the Git prefix for each commit in the shell command.

    Args:
        tokens (list[str]): Shell tokens to inspect.

    Yields:
        (list[str]): Git executable, earlier `cd` targets as `-C`, and global options before `commit`.
    """
    directories = []
    arguments = False
    for start, arg in enumerate(tokens):
        if arg and not arg.strip(SHELL_OPERATORS):
            arguments = False
            continue
        if arguments:
            continue
        name = Path(arg).name
        if name in {"echo", "printf"}:
            arguments = True
        if arg == "cd" and start + 1 < len(tokens):
            directories.extend(("-C", tokens[start + 1]))
        if name != "git":
            continue
        git = [arg, *directories]
        for token in tokens[start + 1 :]:
            if token and not token.strip(SHELL_OPERATORS):
                break
            if git[-1] in GIT_OPTIONS_WITH_VALUES:
                git.append(token)
            elif token == "commit":
                arguments = True
                yield git
                break
            elif token in GIT_OPTIONS_WITHOUT_SUBCOMMAND or not token.startswith("-"):
                break
            else:
                git.append(token)


def main():
    """Run the guard for one hook event."""
    if event != "PreToolUse" or not (
        os.environ.get("CLAUDECODE") == "1" or data.get("turn_id") or data.get("hook_runtime") == "antigravity"
    ):
        return

    # heredoc bodies are data, so drop them but keep the rest of the line that opens them
    command = HEREDOC.sub(r" \2", tool_input.get("command", ""))
    lexer = shlex.shlex(command.strip(), posix=True, punctuation_chars=SHELL_OPERATORS)
    lexer.whitespace = " \t\r"
    lexer.whitespace_split = True
    try:
        tokens = list(lexer)
    except ValueError:  # quoting shlex cannot follow, such as quotes nested in $(...)
        tokens = command.replace("\n", " ; ").split()
    if len(tokens) == 3 and tuple(tokens[:2]) in (COMPLETION_SIGNAL, BYPASS_SIGNAL):
        if m := marker(("git", "-C", tokens[2])):
            m.touch()
        return

    markers = [m for git in commit_prefixes(tokens) if (m := marker(git))]
    if not markers:
        return
    if len(markers) == 1 or (len(set(markers)) == len(markers) and all(m.exists() for m in markers)):
        try:
            for m in markers:
                m.unlink()
            return
        except FileNotFoundError:
            pass

    print(
        json.dumps(
            {
                "hookSpecificOutput": {
                    "hookEventName": "PreToolUse",
                    "permissionDecision": "deny",
                    "permissionDecisionReason": "simplify-guard: run /simplify on the staged diff first, then retry the commit.",
                }
            }
        )
    )


main()
