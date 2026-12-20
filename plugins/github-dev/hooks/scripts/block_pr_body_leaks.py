#!/usr/bin/env python3
"""PreToolUse hook: block secrets, unredacted home paths, and unstripped template comments in PR/issue writes."""

from __future__ import annotations

import json
import re
import sys

from gh_command import GhAction, deny, gh_actions, has_html_comment, strip_fenced_code

SECRET_PATTERNS = (
    ("GitHub token", re.compile(r"\bgh[pousr]_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{22,}\b")),
    (
        "API secret key",
        re.compile(r"\bsk-(?:proj-|ant-api\d*-|live_|test_)[A-Za-z0-9_-]{16,}\b|\bsk-[A-Za-z0-9]{24,}\b"),
    ),
    ("AWS access key", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("Slack token", re.compile(r"\bxox[baprs]-[A-Za-z0-9-]{12,}\b")),
    ("private key block", re.compile(r"-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----")),
    (
        "database URI with credentials",
        re.compile(
            r"\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis)://[^:\s/]+:[^@\s]{4,}@"
            r"(?!localhost\b|127\.0\.0\.1\b|0\.0\.0\.0\b|example\.)"
        ),
    ),
    (
        "bearer token header",
        re.compile(
            r"(?i)Authorization:[ \t]*Bearer[ \t]+(?!(?:<|\$\{|your[-_]|example|test|redacted|xxx))[A-Za-z0-9._-]{20,}"
        ),
    ),
)

HOME_PATH_RE = re.compile(
    r"(?<![A-Za-z0-9_])/(?:Users|home)/([A-Za-z0-9._-]+)/[^\s)`\"']+"
    r"|\b[A-Za-z]:\\Users\\([A-Za-z0-9._-]+)\\[^\s)`\"']+"
)
FILE_URI_RE = re.compile(r"file:///\S+")
PLACEHOLDER_USERS = {
    "user",
    "username",
    "yourname",
    "your-user",
    "runner",
    "ubuntu",
    "vscode",
    "codespace",
    "example",
    "node",
    "app",
    "shared",
    "linuxbrew",
    "www",
    "nobody",
    "ci",
}


def _check_action(action: GhAction) -> None:
    """Deny a PR or issue write action if its title, body, or link URLs leak sensitive or unfinished text."""
    if not (action.has_text or action.link_urls):
        return
    body = action.body or ""
    raw_text = f"{action.title}\n{body}"

    for label, pattern in SECRET_PATTERNS:
        if pattern.search(raw_text) or any(pattern.search(url) for url in action.link_urls):
            deny(
                f"Detected a potential {label} in the PR or issue text. Remove or redact credentials before publishing."
            )

    if action.attaches and not action.is_html:
        body = action.mask_attached_images(body)
    for m in HOME_PATH_RE.finditer(f"{action.title}\n{body}"):
        username = (m.group(1) or m.group(2) or "").lower()
        if username in PLACEHOLDER_USERS:
            continue
        deny(
            f"Detected a personal machine path (`{m.group(0)}`) in the PR or issue text. "
            "Redact home directories to `~/` or `<repo>/` before publishing."
        )

    file_uri_reason = "Detected a local `file://` URI in the PR or issue text. Use repository-relative paths or `gh --attach` instead."
    if any(FILE_URI_RE.search(url) for url in action.link_urls):
        deny(file_uri_reason)
    need_file_check = bool(FILE_URI_RE.search(raw_text))
    need_comment_check = action.verb == "create" and has_html_comment(raw_text)
    if not need_file_check and not need_comment_check:
        return

    visible = (
        raw_text if action.is_html else f"{strip_fenced_code(action.title)}\n{strip_fenced_code(action.body or '')}"
    )
    if need_file_check and FILE_URI_RE.search(visible):
        deny(file_uri_reason)

    if need_comment_check and has_html_comment(visible):
        deny(
            "The new PR or issue body still contains HTML template comments (`<!-- ... -->`). "
            "Remove placeholder comments before creating."
        )


def main() -> None:
    """Inspect all gh CLI and MCP PR/issue writes in the hook payload."""
    data = json.load(sys.stdin)
    for action in gh_actions(data, include_artifacts=True):
        _check_action(action)


if __name__ == "__main__":
    main()
