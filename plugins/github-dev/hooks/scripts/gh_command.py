"""Shared gh CLI and MCP payload parser plus PreToolUse response helpers."""

from __future__ import annotations

import json
import os
import re
import sys
from dataclasses import dataclass, field

_IMAGE_TARGET = re.compile(
    r'!\[[^\]]*\]\(\s*(?:<([^>\n]+)>|([^)\n]*?)(?:\s+["\'][^"\']*["\'])?)\s*\)'
    r'|<img\b[^>]*\bsrc=["\']([^"\']+)["\']',
    re.IGNORECASE,
)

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
    "add_reply_to_pull_request_comment": ("pr", "comment"),
    "pull_request_review_write": ("pr", "comment"),
    "create_issue": ("issue", "create"),
    "update_issue": ("issue", "edit"),
    "issue_write": ("issue", "edit"),
    "comment_on_issue": ("issue", "comment"),
    "add_issue_comment": ("issue", "comment"),
}


def _extract_image_target(match: re.Match[str]) -> str:
    """Return the URL or path matched by _IMAGE_TARGET."""
    return (match.group(1) or match.group(2) or match.group(3) or "").strip()


def image_targets(text: str) -> list[str]:
    """Read Markdown and HTML image destinations from a body."""
    return [_extract_image_target(match) for match in _IMAGE_TARGET.finditer(text)]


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
    _attached_direct: set[str] | None = field(default=None, init=False, repr=False)
    _attached_real: set[str] | None = field(default=None, init=False, repr=False)

    @property
    def has_text(self) -> bool:
        """Return True when the action sets a title or body."""
        return bool(self.title) or self.body is not None

    def _ensure_attach_cache(self) -> tuple[set[str], set[str]]:
        """Build cached normalized and symlink-resolved attach sets lazily."""
        if self._attached_direct is not None and self._attached_real is not None:
            return self._attached_direct, self._attached_real

        from commit_message import join_dir

        direct: set[str] = set()
        resolved_roots: set[str] = set()
        for raw in self.attaches:
            cleaned = raw.strip()
            if not cleaned:
                continue
            expanded = os.path.expanduser(cleaned) if cleaned.startswith("~") else cleaned
            direct.add(cleaned)
            direct.add(os.path.normpath(expanded))
            joined = join_dir(self.cwd, cleaned)
            direct.add(joined)
            resolved_roots.add(expanded if os.path.isabs(expanded) else joined)

        real = {os.path.realpath(p) for p in resolved_roots}
        self._attached_direct = direct
        self._attached_real = direct | real
        return self._attached_direct, self._attached_real

    def matches_attach(self, ref: str) -> bool:
        """Return True when a body image or link reference resolves to a passed --attach file."""
        if not self.attaches:
            return False
        cleaned = ref.strip()
        if not cleaned:
            return False

        from commit_message import join_dir

        direct, with_real = self._ensure_attach_cache()
        expanded = os.path.expanduser(cleaned) if cleaned.startswith("~") else cleaned
        norm = os.path.normpath(expanded)
        if cleaned in direct or norm in direct:
            return True

        probe_paths = []
        if not os.path.isabs(expanded):
            joined = join_dir(self.cwd, cleaned)
            if joined in direct:
                return True
            probe_paths.append(joined)
            if self.body_dir and self.body_dir != self.cwd:
                bjoined = join_dir(self.body_dir, cleaned)
                if bjoined in direct:
                    return True
                probe_paths.append(bjoined)
        else:
            probe_paths.append(norm)

        return any(os.path.realpath(p) in with_real for p in probe_paths)

    def unattached_local_images(self, targets: list[str]) -> list[str]:
        """Return local image references in the PR body not backed by --attach."""
        missing: list[str] = []
        for target in targets:
            if not target or target.startswith(("http://", "https://", "data:")):
                continue
            if not self.matches_attach(target):
                missing.append(target)
        return missing

    def mask_attached_images(self, text: str) -> str:
        """Blank out local image tags backed by --attach so spaces inside paths do not fragment."""
        if not self.attaches:
            return text

        def replace_match(m: re.Match[str]) -> str:
            """Erase image syntax when its non-URL target resolves to an attached path."""
            target = _extract_image_target(m)
            if not target or target.startswith(("http://", "https://", "data:")):
                return m.group(0)
            return "" if self.matches_attach(target) else m.group(0)

        return _IMAGE_TARGET.sub(replace_match, text)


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
    """Mask CommonMark fenced code blocks and inline backtick spans while keeping line structure."""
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


def _parse_cli_flags(entry: dict, kind: str, verb: str, rest: list[str]) -> GhAction | None:
    """Parse gh pr/issue flags respecting subcommand option specs and clustered short flags, or None for help."""
    from commit_message import expand_heredocs, join_dir, read_input_source

    title = ""
    body: str | None = None
    attaches: list[str] = []
    base: str | None = None
    target: str | None = None
    body_dir: str | None = None
    bodies = entry["bodies"]

    booleans = _SUBCOMMAND_BOOLEAN_FLAGS.get((kind, verb), set())
    if verb in ("merge", "close"):
        value_flags = _MERGE_CLOSE_VALUE_FLAGS
    else:
        value_flags = (_SHARED_VALUE_FLAGS | (_EDIT_VALUE_FLAGS if verb == "edit" else set())) - booleans

    short_value_chars = {f[1] for f in value_flags if len(f) == 2 and f.startswith("-")}
    i = 0
    after_double_dash = False

    def apply_flag(flag: str, val: str) -> None:
        """Apply one resolved flag value onto parsed PR/issue fields."""
        nonlocal title, body, base, body_dir
        if flag in ("-t", "--title", "--subject"):
            title = expand_heredocs(val, bodies)
        elif flag in ("-b", "--body") or (flag in ("-c", "--comment") and verb in ("merge", "close")):
            body = expand_heredocs(val, bodies)
        elif flag in ("-F", "--body-file"):
            if val != "-":
                body_dir = os.path.dirname(join_dir(entry["cwd"], val))
            body = read_input_source(val, entry["cwd"], entry["files"], entry["stdin"])
        elif flag in ("-B", "--base"):
            base = val
        elif flag == "--attach":
            attaches.append(val.split("#", 1)[0])

    while i < len(rest):
        arg = rest[i]
        if not after_double_dash and arg == "--":
            after_double_dash = True
            i += 1
            continue

        if not after_double_dash and arg.startswith("--"):
            flag, eq_val = _split_long_flag(arg)
            if flag in value_flags:
                val = eq_val if eq_val is not None else (rest[i + 1] if i + 1 < len(rest) else "")
                apply_flag(flag, val)
                i += 1 if eq_val is not None else 2
            elif flag == "--help":
                return None
            else:
                i += 1
            continue

        if not after_double_dash and arg.startswith("-") and len(arg) > 1:
            chars = arg[1:]
            step = 1
            for idx, ch in enumerate(chars):
                if ch == "h":
                    return None
                if ch in short_value_chars:
                    remainder = chars[idx + 1 :]
                    if remainder:
                        val = remainder[1:] if remainder.startswith("=") else remainder
                    else:
                        val = rest[i + 1] if i + 1 < len(rest) else ""
                        step = 2
                    apply_flag(f"-{ch}", val)
                    break
            i += step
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


def _collect_json_texts(obj: object, out: list[str]) -> None:
    """Extract PR/issue body/title/comment strings from gh api --input JSON objects safely."""
    if not isinstance(obj, dict):
        return
    for key in ("body", "title", "comment", "text"):
        val = obj.get(key)
        if isinstance(val, str):
            out.append(val)
    comments = obj.get("comments")
    if isinstance(comments, list):
        for item in comments:
            if isinstance(item, dict) and isinstance(item.get("body"), str):
                out.append(item["body"])
    for key in ("variables", "input"):
        _collect_json_texts(obj.get(key), out)


def _parse_api_flags(entry: dict, rest: list[str]) -> GhAction | None:
    """Extract body payloads passed to gh api REST or GraphQL endpoints and JSON --input files."""
    from commit_message import expand_heredocs, read_input_source

    endpoint = ""
    body_parts: list[str] = []
    bodies = entry["bodies"]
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
                body_parts.append(expand_heredocs(val[5:], bodies))
            i += 1 if eq_val is not None else 2
            continue
        if flag == "--input":
            val = eq_val if eq_val is not None else (rest[i + 1] if i + 1 < len(rest) else "")
            raw_json = read_input_source(val, entry["cwd"], entry["files"], entry["stdin"])
            if raw_json:
                try:
                    _collect_json_texts(json.loads(raw_json), body_parts)
                except json.JSONDecodeError:
                    pass
            i += 1 if eq_val is not None else 2
            continue
        i += 2 if flag in ("-X", "--method", "-H", "--header", "--hostname") and eq_val is None else 1

    if not body_parts:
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
    for key in ("url", "number", "pullRequest", "pullNumber", "pull_number", "issue_number", "key"):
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
    for key in ("comments", "replies"):
        items = args.get(key)
        if isinstance(items, list):
            for item in items:
                if isinstance(item, dict) and isinstance(item.get("body"), str):
                    parts.append(item["body"])
    return "\n\n".join(parts) if parts else None


_MCP_SUFFIXES = tuple(sorted((*_MCP_TOOL_SPECS, "tool_call"), key=len, reverse=True))


def is_mcp_tool(tool_name: str) -> bool:
    """Return True for Claude/Codex mcp__* tools, Antigravity mcp_* tools, and Cursor MCP:* tools."""
    return tool_name.startswith(("mcp_", "MCP:"))


def _strip_mcp_prefix(name: str) -> str:
    """Resolve an MCP tool name to its known spec key regardless of server prefix."""
    lower = name.lower()
    if lower in _MCP_SUFFIXES:
        return lower
    for spec in _MCP_SUFFIXES:
        if lower.endswith(f"_{spec}"):
            return spec
    return lower


def _mcp_actions(data: dict) -> list[GhAction]:
    """Parse T3 Code, Codex app, Cursor, or GitHub MCP tool payloads into GhAction records."""
    tool_name = data.get("tool_name") or ""
    if not is_mcp_tool(tool_name):
        return []
    tool_input = data.get("tool_input") or {}
    cwd = data.get("cwd") or "."

    inner_name = tool_name.rsplit("__", 1)[-1] if tool_name.startswith("mcp__") else tool_name[4:]

    lower = _strip_mcp_prefix(inner_name)
    if lower == "tool_call" and isinstance(tool_input.get("name"), str):
        lower = _strip_mcp_prefix(tool_input["name"])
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
            and args[1] in ("create", "new", "edit", "comment", "review", "merge", "close")
            and (action := _parse_cli_flags(entry, args[0], "create" if args[1] == "new" else args[1], args[2:]))
        ):
            actions.append(action)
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
    command = (data.get("tool_input") or {}).get("command") or ""
    if not command or "gh" not in command:
        return actions

    if commands is None:
        from commit_message import shell_commands

        commands = shell_commands(command, data.get("cwd") or ".", names={"gh"})
    actions.extend(gh_actions_from_commands(commands))
    return actions
