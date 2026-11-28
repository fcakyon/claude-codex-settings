"""Parse shell commands for git commit and gh CLI invocations and resolve commit metadata."""

from __future__ import annotations

import os
import re
import shlex
from collections.abc import Collection
from dataclasses import dataclass
from pathlib import Path

MARK = re.compile(r"\x00(\d+)\x00")
CAT_MARK = re.compile(r"\$\(\s*cat\s+\x00(\d+)\x00\s*\)")
OPERATORS = ";&|\n()"
SHELLS = {"bash", "sh", "zsh"}
WRAPPERS = {"command", "env", "exec", "nohup", "time"}
ENV_VAR_ASSIGN = re.compile(r"[A-Za-z_]\w*=.*", re.DOTALL)
_ENV_VALUE_OPTS = {"-u", "-C", "-S", "--unset", "--chdir", "--split-string"}
_HEREDOC_OPEN = re.compile(r"<<(-?)[ \t]*([\"']?)([A-Za-z_]\w*)\2")
_ANSI_C_ESCAPES = {"n": "\n", "r": "\r", "t": "\t", "\\": "\\", "'": "'", '"': '"', "a": "\a", "b": "\b"}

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
    """Resolve target path against base, expanding leading tildes safely."""
    if not target or target == "-":
        return base or "."
    expanded = os.path.expanduser(target) if target.startswith("~") else target
    return os.path.normpath(os.path.join(base or ".", expanded))


def _preprocess_shell(text: str) -> tuple[str, list[str]]:
    """Strip comments, decode unquoted $'...' strings, and extract real heredocs in one quote-aware pass.

    Returns:
        (tuple[str, list[str]]): Rewritten shell script and extracted heredoc bodies.
    """
    out: list[str] = []
    bodies: list[str] = []
    pending: list[tuple[str, bool]] = []
    # State stack entries track enclosing context ("top" or "double") across $(...) nesting
    state = "top"
    quote_stack: list[str] = []
    i = 0
    n = len(text)

    while i < n:
        ch = text[i]

        if state == "single":
            out.append(ch)
            if ch == "'":
                state = "top"
            i += 1
            continue

        if state == "double":
            if ch == "\\" and i + 1 < n:
                if text[i + 1] == "\n":
                    i += 2
                else:
                    out.append(text[i : i + 2])
                    i += 2
            elif text.startswith("$(", i):
                quote_stack.append("double")
                state = "top"
                out.append("$(")
                i += 2
            elif ch == '"':
                state = "top"
                out.append(ch)
                i += 1
            else:
                out.append(ch)
                i += 1
            continue

        # Unquoted ("top" or inside $(...))
        if ch == "#" and (i == 0 or text[i - 1] in " \t\r\n;&|()"):
            nl = text.find("\n", i)
            i = nl if nl != -1 else n
            continue

        if ch == "\\" and i + 1 < n:
            if text[i + 1] == "\n":
                i += 2
            else:
                out.append(text[i : i + 2])
                i += 2
            continue

        if ch == "\n":
            out.append("\n")
            i += 1
            while pending:
                delim, strip_tabs = pending.pop(0)
                body_lines: list[str] = []
                while i < n:
                    nl = text.find("\n", i)
                    line = text[i : nl + 1] if nl != -1 else text[i:]
                    stripped_line = line.rstrip("\r\n")
                    cmp_line = stripped_line.lstrip("\t") if strip_tabs else stripped_line
                    i = nl + 1 if nl != -1 else n
                    if re.fullmatch(rf"[ \t]*{re.escape(delim)}[ \t]*", cmp_line):
                        break
                    body_lines.append(line.lstrip("\t") if strip_tabs else line)
                body_text = "".join(body_lines)
                if body_text.endswith("\r\n"):
                    body_text = body_text[:-2]
                elif body_text.endswith("\n"):
                    body_text = body_text[:-1]
                bodies.append(body_text)
            continue

        if ch == "'":
            state = "single"
            out.append(ch)
            i += 1
            continue

        if ch == '"':
            state = "double"
            out.append(ch)
            i += 1
            continue

        if text.startswith("$(", i):
            quote_stack.append("top")
            out.append("$(")
            i += 2
            continue

        if ch == ")" and quote_stack:
            state = quote_stack.pop()
            out.append(ch)
            i += 1
            continue

        if text.startswith("$'", i):
            j = i + 2
            buf: list[str] = []
            while j < n and text[j] != "'":
                if text[j] == "\\" and j + 1 < n:
                    esc = text[j + 1]
                    if esc == "x" and j + 3 < n and re.fullmatch(r"[0-9A-Fa-f]{2}", text[j + 2 : j + 4]):
                        buf.append(chr(int(text[j + 2 : j + 4], 16)))
                        j += 4
                        continue
                    buf.append(_ANSI_C_ESCAPES.get(esc, text[j : j + 2]))
                    j += 2
                else:
                    buf.append(text[j])
                    j += 1
            if j < n:
                out.append(shlex.quote("".join(buf)))
                i = j + 1
                continue

        if text.startswith("<<", i) and not text.startswith("<<<", i):
            m = _HEREDOC_OPEN.match(text, i)
            if m:
                idx = len(bodies) + len(pending)
                pending.append((m[3], m[1] == "-"))
                out.append(f" \x00{idx}\x00 ")
                i = m.end()
                continue

        out.append(ch)
        i += 1

    # Handle unterminated heredoc queues gracefully at EOF
    while pending:
        pending.pop(0)
        bodies.append("")

    return "".join(out), bodies


def tokens(text: str) -> list[str]:
    """Split preprocessed shell text into words, operators, and redirects."""
    try:
        lexer = shlex.shlex(text, posix=True, punctuation_chars=OPERATORS + "<>")
        lexer.whitespace_split = True
        lexer.whitespace = " \t\r"
        lexer.commenters = ""
        return list(lexer)
    except ValueError:
        return re.findall(rf"[{OPERATORS}<>]+|[^\s{OPERATORS}<>]+", text)


def expand_heredocs(value: str, bodies: list[str]) -> str:
    """Expand $(cat ...) heredoc substitutions inside a shell argument."""
    return CAT_MARK.sub(lambda b: bodies[int(b[1])], value) if "\x00" in value else value


def read_input_source(path_str: str, base_cwd: str, files: dict[Path, str], stdin: str) -> str:
    """Resolve '-' or a file path, preferring text written earlier in the shell command."""
    if path_str == "-":
        return stdin
    norm = Path(join_dir(base_cwd, path_str))
    if norm in files:
        return files[norm]
    try:
        return norm.read_text(errors="replace") if norm.is_file() else ""
    except OSError:
        return ""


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


def _unwrap_command(words: list[str]) -> tuple[str, list[str]]:
    """Strip leading env assignments and transparent command wrappers (command, env, exec, nohup, time)."""
    idx = 0
    while idx < len(words):
        tok = words[idx]
        if ENV_VAR_ASSIGN.fullmatch(tok):
            idx += 1
            continue
        base = Path(tok).name
        if base in WRAPPERS:
            idx += 1
            while idx < len(words) and words[idx].startswith("-"):
                opt = words[idx]
                if opt == "--":
                    idx += 1
                    break
                idx += 2 if base == "env" and opt in _ENV_VALUE_OPTS else 1
            continue
        return base, words[idx + 1 :]
    return "", []


def _shell_c_script(args: list[str], stdin: str) -> str:
    """Return the -c script string passed to bash/sh/zsh, honoring -- and option flags."""
    i = 0
    found_c = False
    while i < len(args) and args[i].startswith("-"):
        arg = args[i]
        i += 1
        if arg == "--":
            break
        if re.fullmatch(r"-\w*c\w*", arg):
            found_c = True
    return args[i] if found_c and i < len(args) else stdin


def shell_commands(command: str, cwd: str, names: Collection[str] | None = None) -> list[dict]:
    """Walk shell text in execution order and record matching simple commands with context.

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

    def step(cmd: list[str], stdin: str, local_bodies: list[str]) -> str:
        """Record matching commands, run nested shells, and track redirected output."""
        nonlocal current_cwd
        words, writes = [], []
        i = 0
        while i < len(cmd):
            tok = cmd[i]
            nxt = cmd[i + 1] if i + 1 < len(cmd) else ""
            if b := MARK.fullmatch(tok):
                stdin = local_bodies[int(b[1])]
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
        name, args = _unwrap_command(words)
        operands = [a for a in args if not a.startswith("-")]
        if name == "cd":
            dest = _cd_target(args)
            if dest and dest != "-":
                current_cwd = join_dir(current_cwd, dest)
        elif name in SHELLS:
            saved_cwd = current_cwd
            try:
                run(_shell_c_script(args, stdin))
            finally:
                current_cwd = saved_cwd
        elif name and (names is None or name in names):
            recorded.append(
                {
                    "name": name,
                    "args": args,
                    "stdin": stdin,
                    "cwd": current_cwd,
                    "bodies": local_bodies,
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
        """Preprocess and execute simple commands in order across separators and subshells."""
        nonlocal current_cwd
        cleaned, script_bodies = _preprocess_shell(text)
        base_offset = len(bodies)
        bodies.extend(script_bodies)
        if base_offset:
            cleaned = MARK.sub(lambda m: f"\x00{base_offset + int(m[1])}\x00", cleaned)

        cmd, piped = [], ""
        for tok in [*tokens(cleaned), ";"]:
            if tok and not tok.strip(OPERATORS):
                out = step(cmd, piped, bodies)
                cmd, piped = [], out if tok.endswith("|") or tok.endswith("|&") else ""
                for ch in tok:
                    if ch == "(":
                        dir_stack.append(current_cwd)
                    elif ch == ")" and dir_stack:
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
            elif opt in ("-c", "--config-env", "--git-dir", "--work-tree", "--namespace"):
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
