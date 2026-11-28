#!/usr/bin/env python3
"""PreToolUse hook: require gh --attach before/after visuals on UI PRs and block non-portable image links."""

from __future__ import annotations

import json
import re
import subprocess
import sys

from gh_command import GhAction, deny, gh_actions, strip_fenced_code

DESIGN = re.compile(r"\.(?:astro|css|scss|sass|less|html|vue|svelte|tsx|jsx|swift)$")
TEST_OR_STORY = re.compile(r"(?:\.test\.|\.spec\.|\.stories\.|_test\.)")
IMAGE = re.compile(r"!\[|<img\b", re.IGNORECASE)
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
        re.compile(r"(?:!\[[^\]]*\]\([^)]*|<img\b[^>]*)raw\.githubusercontent\.com", re.IGNORECASE),
        "This PR body links a raw.githubusercontent.com image, which only works once committed into the repo.",
    ),
    (
        re.compile(r"(?:!\[[^\]]*\]\([^)]*|<img\b[^>]*)releases/download/", re.IGNORECASE),
        "Do not upload PR visuals to GitHub releases (`releases/download/`).",
    ),
    (
        re.compile(r"(?:!\[[^\]]*\]\([^)]*|<img\b[^>]*)\.github/pr-assets/", re.IGNORECASE),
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


def _changed_design_files(action: GhAction) -> list[str]:
    """Return UI files changed between the target base ref and HEAD."""
    base_ref = _resolve_base_ref(action)
    if not base_ref:
        return []
    try:
        proc = subprocess.run(
            ["git", "-C", action.cwd or ".", "-c", "core.quotePath=false", "diff", "--name-only", f"{base_ref}...HEAD"],
            capture_output=True,
            text=True,
            timeout=5,
        )
    except (OSError, subprocess.SubprocessError):
        return []
    if proc.returncode != 0:
        return []
    return [path for path in proc.stdout.splitlines() if DESIGN.search(path) and not TEST_OR_STORY.search(path)]


def main() -> None:
    """Inspect gh PR create/edit and MCP PR create/update payloads for valid visual evidence."""
    data = json.load(sys.stdin)
    for action in gh_actions(data):
        if action.kind != "pr" or action.verb not in ("create", "edit"):
            continue
        if action.body is None and not action.attaches:
            continue

        has_visible_image = False
        if action.body and IMAGE.search(action.body):
            visible_body = strip_fenced_code(action.body)
            for pattern, msg in _FORBIDDEN_HOST_CHECKS:
                if pattern.search(visible_body):
                    deny(f"{msg} {ATTACH_RECIPE}")

            unattached = action.unattached_local_images(visible_body)
            if unattached:
                deny(
                    f"PR body references unattached local image paths ({', '.join(unattached[:3])}) "
                    f"that will not render on GitHub. {ATTACH_RECIPE}"
                )
            has_visible_image = bool(IMAGE.search(visible_body))

        if action.attaches or has_visible_image:
            continue
        if action.verb == "edit" and action.target and EDIT_TARGET_NUM_OR_URL.match(action.target):
            continue

        design = _changed_design_files(action)
        if design:
            deny(
                f"This branch changes UI files ({', '.join(design[:3])}) but the PR body has no before/after visual proof. "
                "Capture matching before and after screenshots (or a short video/GIF), put them in a two-column table, "
                f"and attach them. {ATTACH_RECIPE}"
            )


if __name__ == "__main__":
    main()
