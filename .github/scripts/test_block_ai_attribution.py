#!/usr/bin/env python3
"""Behavioral tests for AI-attribution blocking across commits, gh CLI, and MCP payloads."""

from __future__ import annotations

import json
import subprocess
import tempfile
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
HOOK = REPO_ROOT / "plugins" / "github-dev" / "hooks" / "scripts" / "block_ai_attribution.py"


class BlockAiAttributionTest(unittest.TestCase):
    """Test AI-attribution detection without false positives on backticked code references."""

    def setUp(self) -> None:
        """Create a temporary workspace for message and PR body files."""
        self.cwd = self.enterContext(tempfile.TemporaryDirectory())

    def run_hook(self, command: str = "", *, tool_name: str = "Bash", tool_input: dict | None = None) -> dict | None:
        """Run block_ai_attribution.py with one PreToolUse payload."""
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

    def test_denies_attribution_in_commits_body_files_and_mcp(self) -> None:
        """Block AI trailers in inline flags, files, --trailer, and MCP payloads."""
        msg_file = Path(self.cwd) / "msg.txt"
        msg_file.write_text(
            "fix: tidy parser\n\nCo-Authored-By: Claude <noreply@anthropic.com>\n\nverification: test pass\n"
        )
        pr_body = Path(self.cwd) / "pr.md"
        pr_body.write_text("Summary\n\nGenerated with Claude Code\n")
        api_body = Path(self.cwd) / "api-comment.md"
        api_body.write_text("Looks off\n\nCo-Authored-By: Claude\n")
        review_json = Path(self.cwd) / "review.json"
        review_json.write_text(json.dumps({"comments": [{"path": "a.py", "line": 1, "body": "Co-Authored-By: Codex"}]}))
        gql_json = Path(self.cwd) / "gql.json"
        gql_json.write_text(json.dumps({"variables": {"input": {"body": "Co-Authored-By: Claude"}}, "comments": 123}))

        cases = [
            {"command": 'git commit -m "fix: a" -m "Claude-Session: abc" -m "verification: ok"'},
            {"command": f"git commit -F {msg_file}"},
            {"command": 'git commit -m "fix: a" --trailer "Co-Authored-By: Codex" -m "verification: ok"'},
            {"command": f"gh pr create --title 'Fix bug' --body-file {pr_body}"},
            {"command": 'gh issue comment 12 --body "See https://claude.ai/code/session/123"'},
            {"command": 'gh pr review 12 -ab "Co-Authored-By: Claude"'},
            {"command": 'gh pr merge 12 -sb "Generated with Claude Code"'},
            {"command": 'gh pr close 12 -dc "Co-Authored-By: Claude"'},
            {"command": f"gh api repos/o/r/pulls/1/comments -F body=@{api_body}"},
            {"command": f"gh api repos/o/r/pulls/1/reviews --input {review_json}"},
            {"command": 'gh api graphql -f query="mutation{x}" -f body="Co-Authored-By: Claude"'},
            {"command": f"gh api graphql --input {gql_json}"},
            {"command": "gh pr create --title 'Doc' --body 'example:\n<<EOF\nCo-Authored-By: Claude\nEOF\ntrail'"},
            {"command": "GH_REPO=o/r gh pr create --title 'Bug' --body '```inline```\n\nCo-Authored-By: Claude'"},
        ]
        for tool_input in cases:
            with self.subTest(tool_input=tool_input):
                out = self.run_hook(tool_input=tool_input)
                self.assertEqual(out["hookSpecificOutput"]["permissionDecision"], "deny")

        # Valid commit/PR lines plus # comment with apostrophe before $'...' must stay safe
        clean_heredoc_and_comment = "git commit -m 'docs: show EOF\n<<EOF\nhello\nEOF\n' -m $'verification: ok'"
        self.assertIsNone(self.run_hook(clean_heredoc_and_comment))
        self.assertIsNone(
            self.run_hook("# don't break next line\ngit commit -m $'fix: don\\'t break\\n\\nverification: ok'")
        )

        for tool_name, tool_input in (
            (
                "mcp__t3-code__tool_call",
                {"name": "create_issue", "arguments": {"title": "Bug", "body": "Co-Authored-By: Gemini"}},
            ),
            ("mcp__github__add_reply_to_pull_request_comment", {"pullNumber": 12, "body": "Co-Authored-By: Claude"}),
            ("MCP:create_issue", {"title": "Bug", "body": "Generated with Cursor"}),
        ):
            with self.subTest(tool_name=tool_name):
                mcp_out = self.run_hook(tool_name=tool_name, tool_input=tool_input)
                self.assertEqual(mcp_out["hookSpecificOutput"]["permissionDecision"], "deny")

    def test_allows_clean_and_code_quoted_references(self) -> None:
        """Allow normal commits/PRs and literal trailer patterns documented inside backticks."""
        pr_body = Path(self.cwd) / "docs-pr.md"
        pr_body.write_text("Update `block_ai_attribution.py` to filter `Co-Authored-By: Claude` footers.\n")
        for command in (
            'git commit -m "fix: tidy parser" -m "verification: tests pass"',
            f"gh pr create --title 'Document attribution hook' --body-file {pr_body}",
            "gh pr view 12 --json title,body",
            "cat > doc.md <<'EOF'\nGenerated with Claude Code\nEOF\ngit add doc.md",
        ):
            with self.subTest(command=command):
                self.assertIsNone(self.run_hook(command))


if __name__ == "__main__":
    unittest.main()
