#!/usr/bin/env python3
"""Behavioral tests for PR and issue leak protection."""

from __future__ import annotations

import json
import subprocess
import tempfile
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
HOOK = REPO_ROOT / "plugins" / "github-dev" / "hooks" / "scripts" / "block_pr_body_leaks.py"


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


if __name__ == "__main__":
    unittest.main()
