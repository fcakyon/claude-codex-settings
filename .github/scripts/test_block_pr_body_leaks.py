#!/usr/bin/env python3
"""Behavioral tests for PR and issue leak protection."""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
SCRIPTS = REPO_ROOT / "plugins" / "github-dev" / "hooks" / "scripts"
HOOK = SCRIPTS / "block_pr_body_leaks.py"
TOKEN = "ghp_" + "A1b2C3d4E5f6G7h8I9j0K1l2"

sys.path.insert(0, str(SCRIPTS))
from gh_command import _split_path_suffix, gh_actions  # noqa: E402


class BlockPrBodyLeaksTest(unittest.TestCase):
    """Test secret, personal machine path, file URI, and template comment checks."""

    def setUp(self) -> None:
        """Create a temporary workspace for PR and issue body files."""
        self.cwd = self.enterContext(tempfile.TemporaryDirectory())

    def run_hook(self, command: str = "", *, tool_name: str = "Bash", tool_input: dict | None = None) -> dict | None:
        """Run block_pr_body_leaks.py with one PreToolUse payload."""
        payload = {
            "cwd": self.cwd,
            "tool_name": tool_name,
            "tool_input": tool_input if tool_input is not None else {"command": command},
        }
        result = subprocess.run(
            ["python3", str(HOOK)],
            input=json.dumps(payload),
            capture_output=True,
            check=True,
            text=True,
        )
        return json.loads(result.stdout) if result.stdout else None

    def test_denies_secrets_paths_file_uris_and_template_comments(self) -> None:
        """Block sensitive literals, personal home paths, file:// URIs, and leftover HTML comments on create."""
        ghp_token = "ghp_" + "A1b2C3d4E5f6G7h8I9j0K1l2"
        aws_key = "AKIA" + "IOSFODNN7EXAMPLE"
        body_with_secret = Path(self.cwd) / "secret.md"
        body_with_secret.write_text(f"Debug header token: {ghp_token}\n")

        denied_cases = [
            f"gh issue create --title 'Auth bug' --body-file {body_with_secret}",
            f'gh pr comment 5 --body "Saw key {aws_key} in CI env"',
            'gh pr create --title "Crash" --body "Stack trace at /Users/alice/dev/app/src/index.ts"',
            'gh issue create --title "Bug" --body "Open file:///home/alice/report.html"',
            'gh pr create --title "Fix" --body "Summary\n<!-- Describe the change -->\n"',
        ]
        for command in denied_cases:
            with self.subTest(command=command):
                out = self.run_hook(command)
                self.assertEqual(out["hookSpecificOutput"]["permissionDecision"], "deny")

        mcp_denied = self.run_hook(
            tool_name="mcp__t3-code__create_issue",
            tool_input={"title": "Leak", "body": "Traceback in /home/bob/secrets/config.yml"},
        )
        self.assertEqual(mcp_denied["hookSpecificOutput"]["permissionDecision"], "deny")

    def test_allows_clean_bodies_placeholders_attaches_and_edit_markers(self) -> None:
        """Allow sanitized content, placeholder user paths, --attach paths, and edit bot markers."""
        clean_body = Path(self.cwd) / "clean.md"
        clean_body.write_text(
            "## Problem\nTrace points to `<repo>/src/index.ts` and `/home/runner/work/app`.\n\n"
            f"![Before](/Users/alice/before.png)\n![Rel]({self.cwd}/after.png)\n"
            "![Space](/Users/alice/Desktop/Screenshot 2026-11-28 at 9.30.00 PM.png)\n"
            "![Win](C:\\Users\\alice\\shot.png)\n"
        )
        for command in (
            f'gh pr create --title "Fix parser" --body-file {clean_body} --attach /Users/alice/before.png --attach ./after.png --attach "/Users/alice/Desktop/Screenshot 2026-11-28 at 9.30.00 PM.png" --attach "C:\\Users\\alice\\shot.png"',
            'gh pr edit 12 --body "<!-- macroscope:start -->\nSummary\n"',
            'gh pr create --title "Fix links" --body "Strip `file://` URLs before posting."',
            'gh issue create --title "Route" --body "Navigate to /home/dashboard and container /home/node/app"',
            "gh pr list --limit 5",
        ):
            with self.subTest(command=command):
                self.assertIsNone(self.run_hook(command))

    def write(self, name: str, text: str) -> str:
        """Write a file in the temporary workspace and return its relative name."""
        path = Path(self.cwd) / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)
        return name

    def assert_denied(self, command: str) -> None:
        """Assert the hook denies one shell command."""
        with self.subTest(denied=command):
            out = self.run_hook(command)
            self.assertIsNotNone(out)
            self.assertEqual(out["hookSpecificOutput"]["permissionDecision"], "deny")

    def assert_allowed(self, command: str) -> None:
        """Assert the hook allows one shell command."""
        with self.subTest(allowed=command):
            self.assertIsNone(self.run_hook(command))

    def test_artifact_commands_are_scanned_in_every_form(self) -> None:
        """Scan issue and PR artifact writes, including extension exec and -R flags before or between subcommands."""
        self.write("leak.md", f"Debug token {TOKEN}\n")
        for command in (
            "gh issue artifact create 5 leak.md",
            "gh issue artifact new 5 leak.md",
            "gh issue artifact edit 5 --body-file leak.md",
            "gh pr-artifact publish 7 leak.md",
            "gh pr-artifact edit 7 --body-file leak.md",
            "gh extension exec pr-artifact publish 7 leak.md",
            "gh -R o/r issue artifact create 5 leak.md",
            "gh issue -R o/r artifact create 5 leak.md",
            "gh issue artifact -R o/r create 5 leak.md",
            "gh pr-artifact -R o/r publish 7 leak.md",
            "gh --repo=o/r pr-artifact publish 7 leak.md",
            "gh pr-artifact publish 7 leak.md -Ro/r",
            f'gh pr-artifact publish 7 --body "Token {TOKEN}"',
            f'gh -R o/r pr create --title Fix --body "Token {TOKEN}"',
        ):
            self.assert_denied(command)
        self.write("clean.md", "Nothing private here.\n")
        self.assert_allowed("gh -R o/r issue artifact create 5 clean.md")
        self.assert_allowed("gh pr-artifact publish 7 clean.md")

    def test_artifact_name_and_attach_alt_overrides_are_scanned(self) -> None:
        """Scan every `#<name>` override and every `--attach <file>#<alt>` alt text, even without a body."""
        for name in ("clean.md", "a.md", "b.md"):
            self.write(name, "Nothing private here.\n")
        for command in (
            f"gh pr-artifact publish 7 clean.md#{TOKEN}",
            f"gh pr-artifact publish 7 a.md#fine b.md#{TOKEN}",
            f"gh pr-artifact publish 7 a.md --name fine b.md#{TOKEN}",
            f"gh issue artifact edit 5 --attach shot.png#{TOKEN}",
            f"gh pr-artifact publish 7 clean.md --attach shot.png#{TOKEN}",
        ):
            self.assert_denied(command)
        self.assert_allowed("gh pr-artifact publish 7 clean.md#Release")
        self.assert_allowed("gh issue artifact edit 5 --attach 'shot.png#Login screen'")

    def test_hash_in_file_names_and_windows_paths(self) -> None:
        """Keep a real `#` file name whole, and only split a suffix that looks like a name."""
        self.write("a#b.md", f"Token {TOKEN}\n")
        self.write("dir#1/leak.md", f"Token {TOKEN}\n")
        self.write("c#d.md", "Nothing private here.\n")
        self.assert_denied("gh pr-artifact publish 7 'a#b.md'")
        self.assert_denied("gh pr-artifact publish 7 'dir#1/leak.md'")
        self.assert_allowed("gh pr-artifact publish 7 'c#d.md'")
        self.assert_allowed("gh pr-artifact publish 7 c#d.md#Notes")
        self.assert_allowed("gh pr-artifact publish 7 c#d.md --attach 'C:\\proj#1\\shot.png'")

        for raw, expected in (
            ("shot.png", ("shot.png", "")),
            ("shot.png#Login", ("shot.png", "Login")),
            ("a#b.md", ("a#b.md", "")),
            ("c#d.md#Notes", ("c#d.md", "Notes")),
            ("C:\\proj#1\\shot.png", ("C:\\proj#1\\shot.png", "")),
            ("dir/#1/shot.png", ("dir/#1/shot.png", "")),
        ):
            with self.subTest(raw=raw):
                self.assertEqual(_split_path_suffix(raw, self.cwd), expected)

    def test_artifact_link_urls_are_scanned_for_secrets_not_remote_paths(self) -> None:
        """Deny secrets and file URIs in link artifacts while remote /Users/ path segments stay allowed."""
        self.assert_denied(f"gh pr-artifact publish 7 'https://example.com/doc?token={TOKEN}'")
        self.assert_denied("gh issue artifact create 5 'https://example.com/?u=file:///tmp/a.html'")
        self.assert_allowed("gh pr-artifact publish 7 https://example.com/Users/alice/doc")
        self.assert_allowed("gh issue artifact create 5 https://example.com/home/alice/runbook")

    def test_attach_masks_only_markdown_body_images(self) -> None:
        """Hide attached image references in Markdown bodies but deny prose, titles, links, and HTML artifacts."""
        shot = "/Users/alice/shot.png"
        self.write("tour.md", f"![Shot]({shot})\n")
        self.write("prose.md", f"See {shot} for the failure.\n")
        self.write("link.md", f"[Shot]({shot})\n")
        self.write("tour.html", f'<img src="{shot}">\n')
        self.write("md-in-html.html", f"![Shot]({shot})\n")
        self.assert_allowed(f"gh pr-artifact publish 7 tour.md --attach {shot}")
        self.assert_allowed(f"gh pr-artifact publish 7 md-in-html.html --type generic --attach {shot}")
        for command in (
            f"gh pr-artifact publish 7 prose.md --attach {shot}",
            f"gh pr-artifact publish 7 link.md --attach {shot}",
            f"gh pr-artifact publish 7 tour.md --attach {shot} --name {shot}",
            f"gh pr-artifact publish 7 tour.html --attach {shot}",
            f"gh pr-artifact publish 7 tour.md --type embedded_html --attach {shot}",
            f"gh pr-artifact publish 7 md-in-html.html --attach {shot}",
        ):
            self.assert_denied(command)

    def test_file_uris_in_html_artifacts_and_unclosed_fences(self) -> None:
        """Deny file:// inside backticks of HTML artifacts and keep a title fence from hiding a body URI."""
        self.write("tour.html", "<p>`file:///tmp/a.html`</p>\n")
        self.write("tour.md", "Open `file:///tmp/a.html` later.\n")
        self.assert_denied("gh pr-artifact publish 7 tour.html")
        self.assert_denied("gh pr-artifact publish 7 tour.md --type embedded_html")
        self.assert_allowed("gh pr-artifact publish 7 tour.md")
        self.assert_allowed("gh pr-artifact publish 7 tour.html --type plan")
        self.assert_denied("gh pr-artifact publish 7 --name '```' --body 'open file:///tmp/a.html'")

    def test_artifacts_are_opt_in_for_other_callers(self) -> None:
        """Return artifact writes only when a hook asks for them."""
        payload = {"cwd": self.cwd, "tool_name": "Bash", "tool_input": {"command": "gh pr-artifact publish 7 a.md"}}
        self.assertEqual(gh_actions(payload), [])
        self.assertEqual([a.verb for a in gh_actions(payload, include_artifacts=True)], ["artifact"])


if __name__ == "__main__":
    unittest.main()
