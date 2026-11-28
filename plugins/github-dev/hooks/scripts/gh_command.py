"""Shared gh CLI and MCP payload parser plus PreToolUse response helpers."""

from __future__ import annotations

import json
import os
import re
import sys
from dataclasses import dataclass, field

_SHARED_VALUE_FLAGS = {
    "-b",
    "--body",
    "-F",
    "--body-file",
    "-t",
    "--title",
    "-B",
    "--base",
    "-H",
    "--head",
    "-R",
    "--repo",
    "-a",
    "--assignee",
    "-l",
    "--label",
    "-m",
    "--milestone",
    "-p",
    "--project",
    "-r",
    "--reviewer",
    "-T",
    "--template",
    "--attach",
}

_EDIT_VALUE_FLAGS = {
    "--add-assignee",
    "--remove-assignee",
    "--add-label",
    "--remove-label",
    "--add-project",
    "--remove-project",
    "--add-reviewer",
    "--remove-reviewer",
}

# Maps subcommand -> value flags to exclude when flag is boolean on that verb (e.g. pr review -a/-r)
_SUBCOMMAND_BOOLEAN_FLAGS = {
    ("pr", "review"): {"-a", "--approve", "-r", "--request-changes", "-c", "--comment"},
    ("pr", "merge"): {"-r", "--rebase", "-m", "--merge", "-s", "--squash", "-d", "--delete-branch", "-a", "--auto"},
    ("pr", "close"): {"-d", "--delete-branch"},
}

_MERGE_CLOSE_VALUE_FLAGS = {"-b", "--body", "-F", "--body-file", "-c", "--comment", "-t", "--subject", "-R", "--repo"}

_API_VALUE_FLAGS = {"-f", "--field", "-F", "--raw-field"}

_MCP_TOOL_SPECS = {
    "pull_request_create": ("pr", "create"),
    "create_pull_request": ("pr", "create"),
    "pull_request_update": ("pr", "edit"),
    "update_pull_request": ("pr", "edit"),
    "pull_request_review": ("pr", "comment"),
    "pull_request_respond": ("pr", "comment"),
    "create_pull_request_review": ("pr", "comment"),
    "add_comment_to_pending_review": ("pr", "comment"),
    "pull_request_review_write": ("pr", "comment"),
    "create_issue": ("issue", "create"),
    "update_issue": ("issue", "edit"),
    "issue_write": ("issue", "edit"),
    "comment_on_issue": ("issue", "comment"),
    "add_issue_comment": ("issue", "comment"),
}


@dataclass
class GhAction:
    """Normalized representation of one PR or issue write operation."""

    kind: str
    verb: str
    title: str
    body: str | None
    attaches: list[str]
    base: str | None
    target: str | None
    cwd: str
    body_dir: str | None = field(default=None, repr=False)

    def attached_paths(self) -> set[str]:
        """Return normalized forms of attached local paths resolved against cwd."""
        from commit_message import join_dir

        paths: set[str] = set()
        for raw in self.attaches:
            cleaned = raw.strip()
            if not cleaned:
                continue
            paths.add(cleaned)
            paths.add(os.path.normpath(cleaned))
            paths.add(join_dir(self.cwd, cleaned))
        return paths

    def matches_attach(self, ref: str) -> bool:
        """Return True when a body image or link reference resolves to a passed --attach file."""
        from commit_message import join_dir

        attached = self.attached_paths()
        if not attached:
            return False
        base_dir = self.body_dir or self.cwd
        candidates = {
            ref,
            os.path.normpath(ref),
            join_dir(base_dir, ref),
            join_dir(self.cwd, ref),
        }
        return not attached.isdisjoint(candidates)


def deny(reason: str) -> None:
    """Emit a cross-tool PreToolUse deny JSON payload and exit."""
    print(
        json.dumps(
            {
                "hookSpecificOutput": {
                    "hookEventName": "PreToolUse",
                    "permissionDecision": "deny",
                    "permissionDecisionReason": reason,
                }
            }
        )
    )
    sys.exit(0)


def strip_fenced_code(text: str) -> str:
    """Mask fenced code blocks and inline backtick spans while keeping line structure."""
    if not text or ("`" not in text and "~" not in text):
        return text
    lines = text.splitlines(keepends=True)
    out: list[str] = []
    fence_char = ""
    fence_len = 0
    for line in lines:
        raw_line = line.rstrip("\r\n")
        if not fence_char:
            m = re.match(r" {0,3}(`{3,}|~{3,})(.*)", raw_line)
            if m and not (m.group(1)[0] == "`" and "`" in m.group(2)):
                fence_char = m.group(1)[0]
                fence_len = len(m.group(1))
                out.append("\n" if line.endswith("\n") else "")
                continue
            out.append(_mask_inline_backticks(line))
        else:
            if re.match(rf" {{0,3}}{re.escape(fence_char)}{{{fence_len},}}[ \t]*$", raw_line):
                fence_char = ""
                fence_len = 0
            out.append("\n" if line.endswith("\n") else "")
    return "".join(out)


def _mask_inline_backticks(line: str) -> str:
    """Replace backtick code spans on one line with spaces."""
    if "`" not in line:
        return line
    result: list[str] = []
    i = 0
    n = len(line)
    while i < n:
        nxt = line.find("`", i)
        if nxt == -1:
            result.append(line[i:])
            break
        if nxt > i:
            result.append(line[i:nxt])
        tick_len = 1
        while nxt + tick_len < n and line[nxt + tick_len] == "`":
            tick_len += 1
        close = line.find("`" * tick_len, nxt + tick_len)
        if close != -1:
            result.append(" " * (close + tick_len - nxt))
            i = close + tick_len
        else:
            result.append(line[nxt : nxt + tick_len])
            i = nxt + tick_len
    return "".join(result)


def _split_long_flag(arg: str) -> tuple[str, str | None]:
    """Split --flag=value into (flag, value), otherwise return (arg, None)."""
    if arg.startswith("--") and "=" in arg:
        flag, val = arg.split("=", 1)
        return flag, val
    return arg, None


def _parse_cli_flags(entry: dict, kind: str, verb: str, rest: list[str]) -> GhAction:
    """Parse gh pr/issue flags respecting subcommand option specs and option terminators."""
    from commit_message import expand_heredocs, join_dir, read_input_source

    title = ""
    body: str | None = None
    attaches: list[str] = []
    base: str | None = None
    target: str | None = None
    body_dir: str | None = None

    booleans = _SUBCOMMAND_BOOLEAN_FLAGS.get((kind, verb), set())
    if verb in ("merge", "close"):
        value_flags = _MERGE_CLOSE_VALUE_FLAGS
    else:
        value_flags = (_SHARED_VALUE_FLAGS | (_EDIT_VALUE_FLAGS if verb == "edit" else set())) - booleans

    short_value_chars = {f[1] for f in value_flags if len(f) == 2 and f.startswith("-")}
    i = 0
    after_double_dash = False

    while i < len(rest):
        arg = rest[i]
        if not after_double_dash and arg == "--":
            after_double_dash = True
            i += 1
            continue

        if not after_double_dash and arg.startswith("-"):
            flag, eq_val = _split_long_flag(arg)
            val: str | None = None
            step = 1

            if flag in value_flags:
                val = eq_val if eq_val is not None else (rest[i + 1] if i + 1 < len(rest) else "")
                step = 1 if eq_val is not None else 2
            elif not arg.startswith("--") and len(arg) > 2 and arg[1] in short_value_chars:
                flag = f"-{arg[1]}"
                val = arg[3:] if arg[2] == "=" else arg[2:]

            if val is not None:
                if flag in ("-t", "--title", "--subject"):
                    title = expand_heredocs(val, entry["bodies"])
                elif flag in ("-b", "--body") or (flag in ("-c", "--comment") and verb in ("merge", "close")):
                    body = expand_heredocs(val, entry["bodies"])
                elif flag in ("-F", "--body-file"):
                    if val != "-":
                        body_dir = os.path.dirname(join_dir(entry["cwd"], val))
                    body = read_input_source(val, entry["cwd"], entry["files"], entry["stdin"])
                elif flag in ("-B", "--base"):
                    base = val
                elif flag == "--attach":
                    attaches.append(val.split("#", 1)[0])
                i += step
                continue

            i += 1
            continue

        if target is None and verb in ("edit", "comment", "review", "merge", "close"):
            target = arg
        i += 1

    return GhAction(
        kind=kind,
        verb="comment" if verb in ("merge", "close") else verb,
        title=title,
        body=body,
        attaches=attaches,
        base=base,
        target=target,
        cwd=entry["cwd"],
        body_dir=body_dir,
    )


def _parse_api_flags(entry: dict, rest: list[str]) -> GhAction | None:
    """Extract body payloads passed to gh api REST endpoints or JSON --input files."""
    from commit_message import expand_heredocs, read_input_source

    endpoint = ""
    body_parts: list[str] = []
    i = 0
    while i < len(rest):
        arg = rest[i]
        if not arg.startswith("-") and not endpoint:
            endpoint = arg
            i += 1
            continue
        flag, eq_val = _split_long_flag(arg)
        if flag in _API_VALUE_FLAGS:
            val = eq_val if eq_val is not None else (rest[i + 1] if i + 1 < len(rest) else "")
            if val.startswith("body=@"):
                body_parts.append(read_input_source(val[6:], entry["cwd"], entry["files"], entry["stdin"]))
            elif val.startswith("body="):
                body_parts.append(expand_heredocs(val[5:], entry["bodies"]))
            i += 1 if eq_val is not None else 2
            continue
        if flag == "--input":
            val = eq_val if eq_val is not None else (rest[i + 1] if i + 1 < len(rest) else "")
            raw_json = read_input_source(val, entry["cwd"], entry["files"], entry["stdin"])
            if raw_json:
                try:
                    parsed = json.loads(raw_json)
                    if isinstance(parsed, dict):
                        for key in ("body", "title"):
                            if isinstance(parsed.get(key), str):
                                body_parts.append(parsed[key])
                        for item in parsed.get("comments") or []:
                            if isinstance(item, dict) and isinstance(item.get("body"), str):
                                body_parts.append(item["body"])
                except json.JSONDecodeError:
                    pass
            i += 1 if eq_val is not None else 2
            continue
        i += 2 if flag in ("-X", "--method", "-H", "--header", "--hostname") and eq_val is None else 1

    if not body_parts or "/graphql" in endpoint or endpoint == "graphql":
        return None
    kind = "issue" if "/issues" in endpoint else "pr"
    return GhAction(
        kind=kind,
        verb="comment",
        title="",
        body="\n\n".join(body_parts),
        attaches=[],
        base=None,
        target=endpoint or None,
        cwd=entry["cwd"],
    )


def _mcp_target(args: dict) -> str | None:
    """Resolve PR or issue target identifier from common MCP payload fields."""
    for key in ("url", "number", "pullRequest", "pull_number", "issue_number", "key"):
        val = args.get(key)
        if val is not None and val != "":
            return str(val)
    return None


def _mcp_body(args: dict, verb: str) -> str | None:
    """Extract body or review/reply text from an MCP argument dictionary."""
    if verb in ("create", "edit"):
        if "body" in args and args.get("body") is not None:
            return str(args["body"])
        return str(args["comment"]) if "comment" in args and args.get("comment") is not None else None

    parts = [str(args[k]) for k in ("body", "comment", "reply") if isinstance(args.get(k), str)]
    for item in args.get("comments") or args.get("replies") or []:
        if isinstance(item, dict) and isinstance(item.get("body"), str):
            parts.append(item["body"])
    return "\n\n".join(parts) if parts else None


def _mcp_actions(data: dict) -> list[GhAction]:
    """Parse T3 Code, Codex app, or GitHub MCP tool payloads into GhAction records."""
    tool_name = data.get("tool_name") or ""
    if not tool_name.startswith("mcp__"):
        return []
    tool_input = data.get("tool_input") or {}
    cwd = data.get("cwd") or "."

    inner_name = tool_name.rsplit("__", 1)[-1]
    if inner_name == "tool_call" and isinstance(tool_input.get("name"), str):
        inner_name = tool_input["name"]
        raw_args = tool_input.get("arguments") or {}
        if isinstance(raw_args, str):
            try:
                args = json.loads(raw_args)
            except json.JSONDecodeError:
                args = {}
        else:
            args = raw_args
    else:
        args = tool_input
    if not isinstance(args, dict):
        return []

    lower = inner_name.lower()
    for prefix in ("t3_code_", "github_"):
        if lower.startswith(prefix):
            lower = lower.removeprefix(prefix)

    spec = _MCP_TOOL_SPECS.get(lower)
    if spec is None:
        return []
    kind, verb = spec
    if lower == "issue_write" and isinstance(args.get("method"), str) and args["method"].lower() == "create":
        verb = "create"

    return [
        GhAction(
            kind=kind,
            verb=verb,
            title=str(args.get("title") or ""),
            body=_mcp_body(args, verb),
            attaches=[],
            base=args.get("baseBranch") or args.get("base"),
            target=_mcp_target(args),
            cwd=cwd,
        )
    ]


def gh_actions_from_commands(entries: list[dict]) -> list[GhAction]:
    """Build GhAction records from pre-parsed shell command entries."""
    actions: list[GhAction] = []
    for entry in entries:
        if entry["name"] != "gh":
            continue
        args = entry["args"]
        if (
            len(args) >= 2
            and args[0] in ("pr", "issue")
            and args[1] in ("create", "edit", "comment", "review", "merge", "close")
        ):
            actions.append(_parse_cli_flags(entry, args[0], args[1], args[2:]))
        elif args[:1] == ["api"]:
            api_action = _parse_api_flags(entry, args[1:])
            if api_action:
                actions.append(api_action)
    return actions


def gh_actions(data: dict, commands: list[dict] | None = None) -> list[GhAction]:
    """Return normalized PR and issue write actions from CLI commands or MCP tool inputs.

    Args:
        data (dict): PreToolUse hook payload loaded from stdin.
        commands (list[dict] | None): Optional pre-parsed shell commands from commit_message.

    Returns:
        (list[GhAction]): Parsed PR or issue actions.
    """
    actions = _mcp_actions(data)
    command = (data.get("tool_input") or {}).get("command", "")
    if not command or "gh" not in command:
        return actions

    if commands is None:
        from commit_message import shell_commands

        commands = shell_commands(command, data.get("cwd") or ".", names={"gh"})
    actions.extend(gh_actions_from_commands(commands))
    return actions
