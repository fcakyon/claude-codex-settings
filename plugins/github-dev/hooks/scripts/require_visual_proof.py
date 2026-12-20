#!/usr/bin/env python3
"""Check that UI PR descriptions include portable visual evidence."""

from __future__ import annotations

import json
import re
import subprocess
import sys

from gh_command import GhAction, deny, gh_actions, image_targets, strip_fenced_code, strip_html_comments

STYLE = r"className|style=|StyleSheet\.create|styled[.(]|<(?:svg|rect|path|circle|text|g)\b|\b(?:fill|stroke|viewBox)="
JSX_CLOSE = r"</[A-Za-z][\w.]*>|<>\s*$|</>"
UI_VIEW_PATHS = re.compile(r"(?:^|/)app/(?:.*/)?(?:page|layout|loading|error|not-found)\.js$")
NON_TRIVIAL_JS_LINE = re.compile(r"^[+-]\s*(?!$|//|/\*|\*|import\b)\S")
UI_LOCALE_JSON_PATHS = re.compile(r"(?:^|/)(?:dictionaries|locales|i18n|messages)/[a-z]{2}(?:-[A-Z]{2})?\.json$")
TEST_FILE_RE = re.compile(
    r"(?:^|/)(?:__tests__|tests|Tests)/|(?:^|/)(?:test_[^/]+|test-[^/]+\.[cm]?[jt]sx?|[^/]+Tests\.swift)$"
)
NON_VISUAL_JSX_PROPS = r"on[A-Z]\w*|key|ref|data-testid"
# A file counts as UI when one of its changed lines matches the pattern for its suffix
UI_LINES = {
    **dict.fromkeys((".astro", ".css", ".scss", ".sass", ".less", ".html", ".vue", ".svelte"), re.compile("")),
    **dict.fromkeys(
        (".jsx", ".tsx"),
        re.compile(
            rf"(?<![\w.$])</?[A-Za-z][\w.]*[\s/>]|^[+-]\s+(?!({NON_VISUAL_JSX_PROPS})=)[A-Za-z][\w-]*=[{{\"']|{STYLE}"
        ),
    ),
    ".js": re.compile(rf"{STYLE}|{JSX_CLOSE}"),
    **dict.fromkeys((".ts", ".mjs", ".cjs", ".mts", ".cts"), re.compile(STYLE)),
    ".swift": re.compile(
        r":\s*View\b|\bsome View\b|\b(?:NS|UI)(?:View|Window|Menu|StatusItem|Image|Color|Font)\b"
        r"|\.(?:padding|frame|font|foregroundStyle|foregroundColor|background|overlay)\("
        r"|(?<![\w.])(?:Text|Image|Label|Button|Toggle|[HVZ]Stack)\s*[({]"
    ),
}
UI_PATHSPECS = [
    *(f":(top)*{suffix}" for suffix in UI_LINES),
    ":(top)*dictionaries/*.json",
    ":(top)*locales/*.json",
    ":(top)*i18n/*.json",
    ":(top)*messages/*.json",
    ":(top,exclude)test_*",
    ":(top,exclude)*/test_*",
    ":(top,exclude)Tests/*",
    ":(top,exclude)*/Tests/*",
    ":(top,exclude)*Tests.swift",
    *(f":(top,exclude)*{part}*" for part in (".test.", ".spec.", ".stories.", "_test.")),
]
RECORDING_LINK = re.compile(
    r"\[[^\]\n]+\]\(<?(https://[^\s()<>?#]+\.(?:webm|mp4|mov)(?:[?#][^\s()<>]*)?)>?\)",
    re.I,
)
GITHUB_ASSET_PREFIX = "https://github.com/user-attachments/assets/"
GITHUB_USER_ATTACHMENT = re.compile(
    r"(?:\A|\n[ \t]*\r?\n)[ ]{0,3}https://github\.com/user-attachments/assets/"
    r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[ \t]*(?:\r?\n[ \t]*(?:\r?\n|\Z)|\r?\n?\Z)"
)
RAW_PRE_BLOCK = re.compile(r"<pre\b.*?(?:</pre>|\Z)", re.I | re.S)
EDIT_TARGET_NUM_OR_URL = re.compile(r"^\d+$|^https?://")

_DEFAULT_BASE_CANDIDATES = (
    "refs/remotes/origin/HEAD",
    "refs/remotes/origin/main",
    "refs/remotes/origin/master",
    "refs/heads/main",
    "refs/heads/master",
)

ATTACH_RECIPE = (
    "Pass local screenshots directly via `--attach` (for example `gh pr create --body-file /tmp/pr.md "
    "--attach ./before.png --attach ./after.png`, referencing `![Before](./before.png)` and "
    "`![After](./after.png)` in a two-column table inside the body). Requires `gh >= 2.99.0` (upgrade "
    "`gh` if older)."
)

_FORBIDDEN_HOST_CHECKS = (
    (
        re.compile(r"raw\.githubusercontent\.com", re.IGNORECASE),
        "This PR body links a raw.githubusercontent.com image, which only works once committed into the repo.",
    ),
    (
        re.compile(r"releases/download/", re.IGNORECASE),
        "Do not upload PR visuals to GitHub releases (`releases/download/`).",
    ),
    (
        re.compile(r"\.github/pr-assets/", re.IGNORECASE),
        "Do not link committed `.github/pr-assets/` visuals in a PR body.",
    ),
)


def _resolve_base_ref(action: GhAction) -> str | None:
    """Resolve explicit base ref or fall back through origin/HEAD and standard default branches."""
    if action.base:
        return f"origin/{action.base.removeprefix('origin/')}"
    try:
        proc = subprocess.run(
            ["git", "-C", action.cwd or ".", "for-each-ref", "--format=%(refname)", *_DEFAULT_BASE_CANDIDATES],
            capture_output=True,
            text=True,
            timeout=3,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    if proc.returncode != 0:
        return None
    present = set(proc.stdout.splitlines())
    return next((ref for ref in _DEFAULT_BASE_CANDIDATES if ref in present), None)


def _is_design_change(path: str, changed: list[str]) -> bool:
    """Return True when the changed diff lines for path represent a UI change."""
    if not changed or TEST_FILE_RE.search(path):
        return False
    if UI_LOCALE_JSON_PATHS.search(path):
        return True
    if UI_VIEW_PATHS.search(path):
        return any(NON_TRIVIAL_JS_LINE.search(line) for line in changed)
    pattern = UI_LINES.get("." + path.rpartition(".")[2])
    return bool(pattern and any(pattern.search(line) for line in changed))


def _changed_design_files(action: GhAction) -> list[str]:
    """Return non-test files whose changes between the target base ref and HEAD touch UI markup, styles or views."""
    base_ref = _resolve_base_ref(action)
    if not base_ref:
        return []
    try:
        proc = subprocess.run(
            [
                "git",
                "-C",
                action.cwd or ".",
                "-c",
                "core.quotePath=false",
                "diff",
                "-U0",
                "--no-color",
                "--no-ext-diff",
                "--no-relative",
                "--src-prefix=a/",
                "--dst-prefix=b/",
                f"{base_ref}...HEAD",
                "--",
                *UI_PATHSPECS,
            ],
            capture_output=True,
            text=True,
            errors="replace",
            timeout=5,
        )
    except (OSError, subprocess.SubprocessError):
        return []
    if proc.returncode != 0:
        return []
    design = []
    for chunk in re.split(r"^diff --git .*\n", proc.stdout, flags=re.M)[1:]:
        header, _, hunks = chunk.partition("\n@@")
        paths = re.findall(r"^(?:--- a|\+\+\+ b)/(.+?)\t?$", header, re.M)
        changed = [line for line in hunks.splitlines() if line[:1] in "+-"]
        if paths and _is_design_change(paths[-1], changed):
            design.append(paths[-1])
    return design


def main() -> None:
    """Inspect gh PR create/edit and MCP PR create/update payloads for valid visual evidence."""
    data = json.load(sys.stdin)
    for action in gh_actions(data):
        if action.kind != "pr" or action.verb not in ("create", "edit"):
            continue
        if action.body is None and not action.attaches:
            continue

        visible_body = strip_fenced_code(strip_html_comments(action.body or ""))
        images = image_targets(visible_body)
        visuals = images + RECORDING_LINK.findall(visible_body)
        for pattern, msg in _FORBIDDEN_HOST_CHECKS:
            if any(pattern.search(target) for target in visuals):
                deny(f"{msg} {ATTACH_RECIPE}")

        unattached = action.unattached_local_images(images)
        if unattached:
            deny(
                f"PR body references unattached local image paths ({', '.join(unattached[:3])}) "
                f"that will not render on GitHub. {ATTACH_RECIPE}"
            )

        if action.attaches or any(visuals):
            continue
        if action.verb == "edit" and action.target and EDIT_TARGET_NUM_OR_URL.match(action.target):
            continue
        if GITHUB_ASSET_PREFIX in visible_body and GITHUB_USER_ATTACHMENT.search(RAW_PRE_BLOCK.sub(" ", visible_body)):
            continue

        design = _changed_design_files(action)
        if design:
            deny(
                f"This branch changes UI files ({', '.join(design[:3])}) but the PR body has no before/after visual proof. "
                "Show the same action before and after with screenshots or link to the hosted recordings. "
                f"{ATTACH_RECIPE}"
            )


if __name__ == "__main__":
    main()
