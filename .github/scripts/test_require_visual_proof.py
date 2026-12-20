#!/usr/bin/env python3
"""Behavioral tests for the GitHub visual-proof hook."""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
SCRIPTS = REPO_ROOT / "plugins" / "github-dev" / "hooks" / "scripts"
HOOK = SCRIPTS / "require_visual_proof.py"
ASSET = "https://github.com/user-attachments/assets/00000000-0000-0000-0000-000000000001"
RAW_IMAGE = "![b](https://raw.githubusercontent.com/o/r/main/b.png)"

sys.path.insert(0, str(SCRIPTS))
from gh_command import has_html_comment, strip_html_comments  # noqa: E402


class RequireVisualProofTest(unittest.TestCase):
    """Test visual-proof enforcement across inline bodies, --body-file, --attach, and MCP."""

    def setUp(self) -> None:
        """Create a repository whose integration branch contains a UI change."""
        self.temp_dir = tempfile.TemporaryDirectory()
        self.repo = Path(self.temp_dir.name)
        subprocess.run(["git", "init", "-q", "-b", "main", str(self.repo)], check=True)
        subprocess.run(["git", "config", "user.email", "test@example.com"], cwd=self.repo, check=True)
        subprocess.run(["git", "config", "user.name", "Test"], cwd=self.repo, check=True)
        (self.repo / "README.md").write_text("base\n")
        subprocess.run(["git", "add", "README.md"], cwd=self.repo, check=True)
        subprocess.run(["git", "commit", "-qm", "base"], cwd=self.repo, check=True)
        subprocess.run(["git", "update-ref", "refs/remotes/origin/main", "HEAD"], cwd=self.repo, check=True)
        subprocess.run(
            ["git", "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main"],
            cwd=self.repo,
            check=True,
        )
        subprocess.run(["git", "switch", "-qc", "development"], cwd=self.repo, check=True)
        (self.repo / "site.css").write_text("body {}\n")
        subprocess.run(["git", "add", "site.css"], cwd=self.repo, check=True)
        subprocess.run(["git", "commit", "-qm", "design"], cwd=self.repo, check=True)
        subprocess.run(
            ["git", "update-ref", "refs/remotes/origin/development", "HEAD"],
            cwd=self.repo,
            check=True,
        )

    def tearDown(self) -> None:
        """Remove the temporary repository."""
        self.temp_dir.cleanup()

    def run_hook(self, command: str = "", *, tool_name: str = "Bash", tool_input: dict | None = None) -> dict | None:
        """Run the hook with a shell command or MCP tool payload."""
        payload = {
            "cwd": str(self.repo),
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

    def test_explicit_base_excludes_changes_already_on_that_branch(self) -> None:
        """Use the PR base instead of the repository default."""
        for command in (
            'gh pr create --base development --body "plain"',
            'gh pr create --base=development --body "plain"',
        ):
            with self.subTest(command=command):
                self.assertIsNone(self.run_hook(command))

    def test_body_text_cannot_override_the_base(self) -> None:
        """Ignore base-like text inside the PR body."""
        output = self.run_hook('gh pr create --body "mentions --base missing"')
        self.assertEqual(output["hookSpecificOutput"]["permissionDecision"], "deny")
        self.assertIn("--attach", output["hookSpecificOutput"]["permissionDecisionReason"])

    def test_body_file_and_attach_handling(self) -> None:
        """Deny --body-file missing visuals on UI branches and allow matching --attach uploads."""
        body_file = self.repo / "pr-body.md"
        body_file.write_text("Plain summary without screenshots.\n")
        output = self.run_hook(f"gh pr create --body-file {body_file}")
        self.assertEqual(output["hookSpecificOutput"]["permissionDecision"], "deny")

        body_file.write_text("| Before | After |\n|---|---|\n| ![Before](./before.png) | ![After](./after.png) |\n")
        unattached = self.run_hook(f"gh pr create --body-file {body_file}")
        self.assertEqual(unattached["hookSpecificOutput"]["permissionDecision"], "deny")

        attached = self.run_hook(f"gh pr create --body-file {body_file} --attach ./before.png --attach ./after.png")
        self.assertIsNone(attached)

        # Basename-only collision across unrelated directories must still be rejected
        body_file.write_text(
            "| Before | After |\n|---|---|\n| ![Before](./other/before.png) | ![After](./other/after.png) |\n"
        )
        mismatch = self.run_hook(f"gh pr create --body-file {body_file} --attach ./before.png --attach ./after.png")
        self.assertEqual(mismatch["hookSpecificOutput"]["permissionDecision"], "deny")

    def test_recording_links_on_ui_pr(self) -> None:
        """Accept visible hosted recordings while preserving evidence path restrictions."""
        body = "[Before](https://media.example.org/base.webm) and [After](https://media.example.org/head.mp4?t=3)"
        self.assertIsNone(self.run_hook(f"gh pr create --body '{body}'"))
        self.assertIsNone(self.run_hook(tool_name="mcp__t3-code__pull_request_create", tool_input={"body": body}))
        for invalid in (
            f"~~~md\n{body}\n~~~",
            "[Clip](./local.webm)",
            "[Report](https://example.org/run.txt)",
            "[Video](https://github.com/o/r/releases/download/v1/demo.mp4)",
        ):
            with self.subTest(invalid=invalid):
                result = self.run_hook(
                    tool_name="mcp__t3-code__pull_request_create",
                    tool_input={"body": invalid},
                )
                self.assertEqual(result["hookSpecificOutput"]["permissionDecision"], "deny")

    def test_edit_flags_and_mcp_url_targets(self) -> None:
        """Ignore edit label values as targets and honor MCP url targets."""
        label_edit = self.run_hook('gh pr edit --add-label 123 --body "Plain update"')
        self.assertEqual(label_edit["hookSpecificOutput"]["permissionDecision"], "deny")

        mcp_url_edit = self.run_hook(
            tool_name="mcp__t3-code__pull_request_update",
            tool_input={"url": "https://github.com/o/r/pull/12", "body": "Updated text"},
        )
        self.assertIsNone(mcp_url_edit)

        mcp_num_edit = self.run_hook(
            tool_name="mcp__t3-code__pull_request_update",
            tool_input={"number": 12, "body": "Updated text"},
        )
        self.assertIsNone(mcp_num_edit)

        # Spaces in attached filenames and Cursor Shell / quoted --attach paths must work
        space_body = self.repo / "space-pr.md"
        space_body.write_text(
            "| Before | After |\n|---|---|\n| ![Before](./Screenshot before.png) | ![After](./Screenshot after.png) |\n"
        )
        self.assertIsNone(
            self.run_hook(
                f'gh pr create --body-file {space_body} --attach "./Screenshot before.png" --attach "./Screenshot after.png"',
                tool_name="Shell",
            )
        )

    def test_forbidden_image_hosts_and_mcp_payload(self) -> None:
        """Block raw.githubusercontent, releases/download, .github/pr-assets, and unvisualized MCP UI PRs."""
        for command in (
            'gh pr create --body "![b](https://raw.githubusercontent.com/o/r/main/b.png)"',
            'gh pr create --body "![b](https://github.com/o/r/releases/download/v1/b.png)"',
            'gh pr create --body "![b](.github/pr-assets/b.png)"',
        ):
            with self.subTest(command=command):
                output = self.run_hook(command)
                self.assertEqual(output["hookSpecificOutput"]["permissionDecision"], "deny")

        mcp_denied = self.run_hook(
            tool_name="mcp__t3-code__pull_request_create",
            tool_input={"title": "Update styles", "body": "Changed button spacing"},
        )
        self.assertEqual(mcp_denied["hookSpecificOutput"]["permissionDecision"], "deny")

        # TSX and test_* fixture changes: .test.tsx, test_*.mjs, and Swift Tests/ must not require visual proof
        subprocess.run(["git", "switch", "-qc", "tsx-branch", "main"], cwd=self.repo, check=True)
        (self.repo / "Button.test.tsx").write_text("test('ok', () => {})\n")
        (self.repo / ".github" / "scripts").mkdir(parents=True, exist_ok=True)
        (self.repo / ".github" / "scripts" / "test_seo_audit.mjs").write_text(
            'const fixture = "<svg><title>Chart</title></svg>"\n'
        )
        (self.repo / "Tests" / "AppTests").mkdir(parents=True, exist_ok=True)
        (self.repo / "Tests" / "AppTests" / "MenuViewTests.swift").write_text(
            'struct Fake: View { var body: some View { Text("Hi") } }\n'
        )
        subprocess.run(
            [
                "git",
                "add",
                "Button.test.tsx",
                ".github/scripts/test_seo_audit.mjs",
                "Tests/AppTests/MenuViewTests.swift",
            ],
            cwd=self.repo,
            check=True,
        )
        subprocess.run(["git", "commit", "-qm", "test only"], cwd=self.repo, check=True)
        self.assertIsNone(self.run_hook('gh pr create --body "plain test PR"'))

        (self.repo / "Button.tsx").write_text("export const Button = () => <button />\n")
        subprocess.run(["git", "add", "Button.tsx"], cwd=self.repo, check=True)
        subprocess.run(["git", "commit", "-qm", "component"], cwd=self.repo, check=True)
        self.assertEqual(
            self.run_hook('gh pr create -db "plain component PR"')["hookSpecificOutput"]["permissionDecision"],
            "deny",
        )

        # Missing refs/remotes/origin/HEAD should still catch UI diffs via origin/main fallback
        subprocess.run(["git", "symbolic-ref", "-d", "refs/remotes/origin/HEAD"], cwd=self.repo, check=True)
        (self.repo / "café space.tsx").write_text("export const X = () => null\n")
        subprocess.run(["git", "add", "café space.tsx"], cwd=self.repo, check=True)
        subprocess.run(["git", "commit", "-qm", "unicode ui"], cwd=self.repo, check=True)
        self.assertEqual(
            self.run_hook('gh pr create --body "plain unicode PR"')["hookSpecificOutput"]["permissionDecision"],
            "deny",
        )

    def run_body(self, body: str, subcommand: str = "create --title t") -> dict | None:
        """Run the hook on a PR command whose body comes from a file written byte for byte."""
        body_file = self.repo / "body.md"
        body_file.write_bytes(body.encode())
        return self.run_hook(f"gh pr {subcommand} --body-file {body_file}")

    def test_standalone_lowercase_asset_url_counts_as_proof(self) -> None:
        """Accept a lowercase user-attachments UUID alone in its paragraph with LF, CRLF, or three spaces of indent."""
        for label, body in (
            ("LF", f"Update spacing.\n\n{ASSET}\n"),
            ("CRLF", f"Update spacing.\r\n\r\n{ASSET}\r\n"),
            ("three-space indent", f"Update spacing.\n\n   {ASSET}  "),
            ("asset only", ASSET),
            ("asset between paragraphs", f"One.\n\n{ASSET}\n\nTwo.\n"),
        ):
            with self.subTest(label=label):
                self.assertIsNone(self.run_body(body))

    def test_other_asset_url_shapes_are_not_proof(self) -> None:
        """Deny asset URLs that are malformed, inline, fenced, quoted, or hidden in comments and raw HTML blocks."""
        uuid = "abcdef01-2345-6789-abcd-ef0123456789"
        for label, body in (
            ("all-zero non-UUID", "https://github.com/user-attachments/assets/" + "0" * 36),
            ("lowercase UUID in the wrong path", f"https://github.com/user-attachments/files/{uuid}"),
            ("uppercase UUID", f"https://github.com/user-attachments/assets/{uuid.upper()}"),
            ("uppercase host", f"https://GITHUB.COM/user-attachments/assets/{uuid}"),
            ("trailing suffix", f"{ASSET}-extra"),
            ("trailing query", f"{ASSET}?raw=1"),
            ("inline prose", f"See {ASSET} for the demo."),
            ("adjacent line", f"Intro\n{ASSET}\n"),
            ("four-space indent", f"Intro\n\n    {ASSET}\n"),
            ("fenced", f"```\n{ASSET}\n```"),
            ("inline backticks", f"`{ASSET}`"),
            ("HTML comment", f"<!--\n{ASSET}\n-->"),
            ("unclosed comment", f"Summary\n\n<!--\n{ASSET}\n"),
            ("comment-split URL", f"{ASSET[:40]}<!-- x -->{ASSET[40:]}"),
            ("pre block", f"<pre>\n{ASSET}\n</pre>"),
            ("uppercase pre block", f"<PRE>\n{ASSET}\n</PRE>"),
            ("unclosed pre block", f"Summary\n\n<pre>\n\n{ASSET}\n"),
        ):
            with self.subTest(label=label):
                output = self.run_body(body)
                self.assertEqual(output["hookSpecificOutput"]["permissionDecision"], "deny")
                self.assertIn("visual proof", output["hookSpecificOutput"]["permissionDecisionReason"])
        output = self.run_body(f"{ASSET}\n", "edit feat-branch")
        self.assertIsNone(output)
        output = self.run_body(f"<!--\n{ASSET}\n-->", "edit feat-branch")
        self.assertEqual(output["hookSpecificOutput"]["permissionDecision"], "deny")

    def test_comments_cannot_hide_a_forbidden_image(self) -> None:
        """Strip comments before code spans and fences so neither can hide a forbidden image host."""
        for label, body in (
            ("backtick-masked close", f"<!-- note `-->` {RAW_IMAGE}"),
            ("fence inside comment", f"<!--\n```\n-->\n{RAW_IMAGE}\n"),
        ):
            with self.subTest(label=label):
                output = self.run_body(body)
                self.assertEqual(output["hookSpecificOutput"]["permissionDecision"], "deny")
                self.assertIn("raw.githubusercontent.com", output["hookSpecificOutput"]["permissionDecisionReason"])

    def test_comment_helpers_keep_structure_and_run_in_linear_time(self) -> None:
        """Blank comments without splicing neighbours and finish a long unclosed comment quickly."""
        self.assertEqual(strip_html_comments("a<!-- x -->b"), "a b")
        self.assertEqual(strip_html_comments("a<!--\nx\ny\n-->b"), "a\n\n\nb")
        self.assertEqual(strip_html_comments("a<!-- x\ny"), "a\n")
        self.assertEqual(strip_html_comments("no comment"), "no comment")
        self.assertTrue(has_html_comment("a <!-- x --> b"))
        self.assertFalse(has_html_comment("a <!-- x"))
        self.assertFalse(has_html_comment("a --> <!--"))
        hostile = "<!--" * 7500
        started = time.perf_counter()
        self.assertEqual(strip_html_comments(hostile).strip(), "")
        self.assertFalse(has_html_comment(hostile))
        self.assertLess(time.perf_counter() - started, 0.1)
        output = self.run_body(hostile)
        self.assertEqual(output["hookSpecificOutput"]["permissionDecision"], "deny")

    def test_artifact_commands_do_not_trip_visual_proof(self) -> None:
        """Leave issue and PR artifact writes alone on a branch that changes UI files."""
        for command in (
            "gh pr-artifact publish 5 tour.md",
            "gh pr-artifact edit 5 --body 'plain'",
            "gh issue artifact create 5 report.md",
            "gh extension exec pr-artifact publish 5 tour.md",
        ):
            with self.subTest(command=command):
                self.assertIsNone(self.run_hook(command))


if __name__ == "__main__":
    unittest.main()
