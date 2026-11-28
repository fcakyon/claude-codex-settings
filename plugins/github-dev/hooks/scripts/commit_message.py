"""Parse shell commands for git commit and gh CLI invocations and resolve commit metadata."""

from __future__ import annotations

import os
import re
import shlex
from collections.abc import Collection
from dataclasses import dataclass
from pathlib import Path

HEREDOC = re.compile(
    r"<<-?[ \t]*[\"']?([A-Za-z_]\w*)[\"']?([^\n]*)\r?\n(.*?)\r?\n[ \t]*\1[ \t]*$",
    re.DOTALL | re.MULTILINE,
)
COMMENT = re.compile(r"""('[^']*'|"(?:\\.|[^"\\])*"|\\.)|(?<![^\s;&|()])#[^\n]*""", re.DOTALL)
MARK = re.compile(r"\x00(\d+)\x00")
CAT_MARK = re.compile(r"\$\(\s*cat\s+\x00(\d+)\x00\s*\)")
OPERATORS = ";&|\n()"
SHELLS = {"bash", "sh", "zsh"}

_LONG_VALUE_FLAGS = {
    "message",
    "file",
    "trailer",
    "reuse-message",
    "reedit-message",
    "fixup",
    "squash",
    "author",
    "date",
    "cleanup",
    "template",
    "pathspec-from-file",
}
_SHORT_VALUE_FLAGS = set("mFcCtuS")
_SHORT_SEPARATE_VALUE_FLAGS = set("mFcCt")


@dataclass
class CommitCall:
    """Parsed metadata for one git commit invocation."""

    repo_cwd: str
    args: list[str]
    message: str
    trailers: list[str]
    no_verify: bool


def join_dir(base: str, target: str) -> str:
    """Resolve target path against base, preserving synthetic test paths cleanly."""
    if not target or target == "-":
        return base or "."
    return os.path.normpath(os.path.join(base or ".", target))


def tokens(text: str) -> list[str]:
    """Split shell text into words, operators, and redirects.

    Args:
        text (str): Shell script text after heredoc masking.

    Returns:
        (list[str]): Shell words, operators, and redirect tokens.
    """
    text = COMMENT.sub(lambda m: m[1] or "", text.replace("\\\n", " "))
    try:
        lexer = shlex.shlex(text, posix=True, punctuation_chars=OPERATORS + "<>")
        lexer.whitespace_split = True
        lexer.whitespace = " \t\r"
        lexer.commenters = ""
        return list(lexer)
    except ValueError:
        return re.findall(rf"[{OPERATORS}<>]+|[^\s{OPERATORS}<>]+", text)


def expand_heredocs(value: str, bodies: list[str]) -> str:
    """Expand marked heredoc substitutions inside a shell argument."""
    return CAT_MARK.sub(lambda b: bodies[int(b[1])], value) if "\x00" in value else value


def read_input_source(path_str: str, base_cwd: str, files: dict[Path, str], stdin: str) -> str:
    """Resolve '-' or a file path, preferring text written earlier in the shell command."""
    if path_str == "-":
        return stdin
    norm = Path(join_dir(base_cwd, path_str))
    if norm in files:
        return files[norm]
    return norm.read_text(errors="replace") if norm.is_file() else ""


def _cd_target(args: list[str]) -> str:
    """Extract the destination operand from cd arguments."""
    after_double_dash = False
    for arg in args:
        if after_double_dash:
            return arg
        if arg == "--":
            after_double_dash = True
        elif not arg.startswith("-"):
            return arg
    return ""


def shell_commands(command: str, cwd: str, names: Collection[str] | None = None) -> list[dict]:
    """Walk shell text in execution order and record simple commands with resolved context.

    Tracks heredoc bodies, cd/subshell directory state, cat/tee/echo/printf writes, and nested bash/sh/zsh
    sub-invocations.

    Args:
        command (str): Shell command string.
        cwd (str): Initial working directory.
        names (Collection[str] | None): Optional command basename filter.

    Returns:
        (list[dict]): Command records containing name, args, stdin, cwd, bodies, and files.
    """
    bodies: list[str] = []
    files: dict[Path, str] = {}
    recorded: list[dict] = []
    current_cwd = cwd or "."
    dir_stack: list[str] = []

    def mark(m: re.Match) -> str:
        """Swap a heredoc for a token indexing its body while preserving trailing text."""
        bodies.append(m[3])
        return f" \x00{len(bodies) - 1}\x00 {m[2]}"

    def step(cmd: list[str], stdin: str) -> str:
        """Record matching commands, run nested shells, and track redirected output."""
        nonlocal current_cwd
        words, writes = [], []
        i = 0
        while i < len(cmd):
            tok = cmd[i]
            nxt = cmd[i + 1] if i + 1 < len(cmd) else ""
            if b := MARK.fullmatch(tok):
                stdin = bodies[int(b[1])]
                i += 1
            elif tok.isdigit() and re.fullmatch(r"[<>][<>&]*", nxt):
                i += 1
            elif tok == "<<<":
                stdin = nxt + "\n"
                i += 2
            elif tok in (">", ">>", ">|", "&>", "&>>"):
                if nxt:
                    writes.append(nxt)
                i += 2
            elif re.fullmatch(r"[<>&|]+", tok):
                i += 2
            else:
                words.append(tok)
                i += 1
        while words and re.fullmatch(r"[A-Za-z_]\w*=.*", words[0], re.DOTALL):
            words.pop(0)
        name, args = (Path(words[0]).name, words[1:]) if words else ("", [])
        operands = [a for a in args if not a.startswith("-")]
        if name == "cd":
            dest = _cd_target(args)
            if dest and dest != "-":
                current_cwd = join_dir(current_cwd, dest)
        elif name in SHELLS:
            inner = next((b for a, b in zip(args, args[1:]) if re.fullmatch(r"-\w*c\w*", a)), stdin)
            run(inner)
        elif name and (names is None or name in names):
            recorded.append(
                {
                    "name": name,
                    "args": args,
                    "stdin": stdin,
                    "cwd": current_cwd,
                    "bodies": bodies,
                    "files": dict(files) if files else {},
                }
            )
        out = {
            "cat": None if operands else stdin,
            "tee": stdin,
            "echo": " ".join(operands),
            "printf": " ".join(operands),
        }.get(name)
        if out is None:
            return ""
        for target in writes + (operands if name == "tee" else []):
            files[Path(join_dir(current_cwd, target))] = out
        return out

    def run(text: str) -> None:
        """Execute simple commands in order across separators and subshell boundaries."""
        nonlocal current_cwd
        cmd, piped = [], ""
        for tok in [*tokens(HEREDOC.sub(mark, text)), ";"]:
            if tok and not tok.strip(OPERATORS):
                out = step(cmd, piped)
                cmd, piped = [], out if tok in ("|", "|&") else ""
                if tok == "(":
                    dir_stack.append(current_cwd)
                elif tok == ")" and dir_stack:
                    current_cwd = dir_stack.pop()
            else:
                cmd.append(tok)

    run(command)
    return recorded


def _parse_commit_args(
    args: list[str], stdin: str, bodies: list[str], files: dict[Path, str], repo_cwd: str
) -> tuple[str, list[str], bool]:
    """Parse git commit flags in one stateful pass respecting option boundaries."""
    parts: list[str] = []
    trailers: list[str] = []
    no_verify = False
    rest = iter(args)

    for arg in rest:
        if arg == "--":
            break
        if arg == "--no-verify":
            no_verify = True
            continue
        if arg.startswith("--"):
            name, eq, eq_val = arg[2:].partition("=")
            if name in _LONG_VALUE_FLAGS:
                val = eq_val if eq else next(rest, "")
                if name == "message":
                    parts.append(expand_heredocs(val, bodies))
                elif name == "file":
                    parts.append(read_input_source(val, repo_cwd, files, stdin))
                elif name == "trailer":
                    trailers.append(expand_heredocs(val, bodies))
            continue
        if arg.startswith("-") and len(arg) > 1:
            chars = arg[1:]
            for idx, ch in enumerate(chars):
                if ch == "n":
                    no_verify = True
                elif ch in _SHORT_VALUE_FLAGS:
                    remainder = chars[idx + 1 :]
                    val = remainder or (next(rest, "") if ch in _SHORT_SEPARATE_VALUE_FLAGS else "")
                    if ch == "m":
                        parts.append(expand_heredocs(val, bodies))
                    elif ch == "F":
                        parts.append(read_input_source(val, repo_cwd, files, stdin))
                    break

    return "\n\n".join(parts), trailers, no_verify


def commit_calls_from_commands(entries: list[dict]) -> list[CommitCall]:
    """Extract CommitCall metadata from pre-parsed shell command records."""
    calls: list[CommitCall] = []
    for entry in entries:
        if entry["name"] != "git":
            continue
        args = entry["args"]
        repo_cwd = entry["cwd"]
        i = 0
        while i < len(args) and args[i].startswith("-"):
            opt = args[i]
            if opt == "-C":
                if i + 1 < len(args):
                    repo_cwd = join_dir(repo_cwd, args[i + 1])
                i += 2
            elif opt.startswith("-C") and len(opt) > 2:
                repo_cwd = join_dir(repo_cwd, opt[2:])
                i += 1
            elif opt in ("-c", "--git-dir", "--work-tree", "--namespace"):
                i += 2
            else:
                i += 1
        if args[i : i + 1] == ["commit"]:
            commit_args = args[i + 1 :]
            msg, trailers, no_verify = _parse_commit_args(
                commit_args, entry["stdin"], entry["bodies"], entry["files"], repo_cwd
            )
            calls.append(
                CommitCall(
                    repo_cwd=repo_cwd,
                    args=commit_args,
                    message=msg,
                    trailers=trailers,
                    no_verify=no_verify,
                )
            )
    return calls


def git_commit_calls(command: str, cwd: str) -> list[CommitCall]:
    """Return structured metadata for each git commit invocation in a shell command."""
    return commit_calls_from_commands(shell_commands(command, cwd, names={"git"}))


def git_commits(command: str, cwd: str) -> list[tuple[list[str], str]]:
    """Return the arguments and message of each git commit a shell command runs."""
    return [(call.args, call.message) for call in git_commit_calls(command, cwd)]
