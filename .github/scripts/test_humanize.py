#!/usr/bin/env python3
"""Test humanize extraction and source locations."""

import json
import shlex
import subprocess
import tempfile
import unittest
from pathlib import Path

HOOK = Path(__file__).parents[2] / "plugins/humanize/hooks/scripts/humanize.py"
SEMICOLON = chr(59)


def run_hook(tool, tool_input, cwd="."):
    """Run humanize with one tool payload."""
    output = subprocess.run(
        ["python3", HOOK],
        input=json.dumps({"tool_name": tool, "tool_input": tool_input, "cwd": cwd}),
        capture_output=True,
        check=True,
        text=True,
    ).stdout
    return json.loads(output)["hookSpecificOutput"]["permissionDecisionReason"] if output else ""


class HumanizeTest(unittest.TestCase):
    """Test that humanize checks writing without mistaking code for it."""

    def test_masks_markdown_code(self):
        """Mask closed, incomplete, and multi-backtick Markdown code."""
        fence = "`" * 3
        for content in (
            f"Intro.\n{fence}js\nconst a = 1{SEMICOLON}\n{fence}\n",
            f"Intro.\n{fence}js\nconst a = 1{SEMICOLON}\n",
            f"Use ``leverage`this{SEMICOLON}`` in a sentence.\n",
        ):
            self.assertEqual(run_hook("Write", {"file_path": "README.md", "content": content}), "")

    def test_ignores_ambiguous_text_files(self):
        """Ignore generic text files that may contain logs or fixtures."""
        self.assertEqual(
            run_hook("Write", {"file_path": "fixture.txt", "content": f"GET /a 200{SEMICOLON} GET /b 404{SEMICOLON}"}),
            "",
        )

    def test_comments_are_quote_aware(self):
        """Ignore comment markers inside quoted values, strings, and shell words."""
        cases = (
            ("config.yml", f'motd: "welcome # to prod{SEMICOLON} be careful"\n'),
            ("app.ts", f'const note = "see {"/" * 2} ref{SEMICOLON} here"{SEMICOLON}\n'),
            ("a.sh", f"[ $# -gt 0 ] || {{ echo no{SEMICOLON} exit 1{SEMICOLON} }}\n"),
            ("a.sh", f"n=${{#items[@]}}{SEMICOLON} echo $n\n"),
            ("a.sh", f"case $# in 0) exit 1 {SEMICOLON}{SEMICOLON} esac\n"),
            ("a.sh", f"x=${{var#prefix}}{SEMICOLON} echo $x\n"),
        )
        for path, content in cases:
            self.assertEqual(run_hook("Write", {"file_path": path, "content": content}), "")

    def test_checks_real_writing(self):
        """Keep blocking marks in Markdown and code comments."""
        cases = (
            ("README.md", f"This sentence has a semicolon{SEMICOLON} replace it."),
            ("config.yml", f"# This comment has a semicolon{SEMICOLON} replace it."),
            ("app.py", f'"""This docstring has a semicolon{SEMICOLON} replace it."""'),
            ("app.ts", f"{'/' * 2} This comment has a semicolon{SEMICOLON} replace it."),
            ("script.sh", f"echo $# # real comment{SEMICOLON} here\n"),
        )
        for path, content in cases:
            self.assertTrue(run_hook("Write", {"file_path": path, "content": content}))

    def test_applies_markdown_edits_with_file_context(self):
        """Use the full Markdown file to classify edited text."""
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "README.md"
            path.write_text(f"Intro.\n```js\nconst value = 1{SEMICOLON}\n```\nOld sentence.\n")
            code_edit = {
                "file_path": str(path),
                "old_string": f"const value = 1{SEMICOLON}",
                "new_string": f"const value = 2{SEMICOLON}",
            }
            prose_edit = {
                "file_path": str(path),
                "old_string": "Old sentence.",
                "new_string": f"New{SEMICOLON} sentence.",
            }
            self.assertEqual(run_hook("Edit", code_edit), "")
            self.assertIn(f"{path}:5:4", run_hook("Edit", prose_edit))

    def test_applies_markdown_patches_with_file_context(self):
        """Use the full Markdown file to classify patched text."""
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "README.md"
            path.write_text(f"Intro.\n```js\nconst value = 1{SEMICOLON}\n```\nOld sentence.\n")
            code_patch = (
                f"*** Begin Patch\n*** Update File: {path}\n@@\n ```js\n"
                f"-const value = 1{SEMICOLON}\n+const value = 2{SEMICOLON}\n ```\n*** End Patch"
            )
            prose_patch = (
                f"*** Begin Patch\n*** Update File: {path}\n@@\n ```\n"
                f"-Old sentence.\n+New{SEMICOLON} sentence.\n*** End Patch"
            )
            moved_patch = prose_patch.replace("\n@@", f"\n*** Move to: {path.with_name('NOTES.md')}\n@@")
            self.assertEqual(run_hook("apply_patch", {"command": code_patch}), "")
            self.assertIn(f"{path}:5:4", run_hook("apply_patch", {"command": prose_patch}))
            self.assertIn(f"{path.with_name('NOTES.md')}:5:4", run_hook("apply_patch", {"command": moved_patch}))

    def test_reports_each_file_location_with_context(self):
        """Report every file finding with line, column, fix, and context."""
        reason = run_hook(
            "Write",
            {
                "file_path": "README.md",
                "content": f"First line.\nAI sections{SEMICOLON} it does not{SEMICOLON}\nWe leverage tools.\nIn conclusion, done.\n",
            },
        )
        self.assertIn(
            f'- semicolon at README.md:2:12, use a period or comma: "AI sections{SEMICOLON} it does not{SEMICOLON}"',
            reason,
        )
        self.assertEqual(reason.count("- semicolon at"), 2)
        self.assertIn('"leverage" at README.md:3:4, use "use"', reason)
        self.assertIn('"In conclusion" at README.md:4:1, drop it', reason)

    def test_caps_pileup_locations(self):
        """Report five pile-up locations and count the remainder."""
        content = "\n".join(f"crucial item {i}" for i in range(7))
        reason = run_hook("Write", {"file_path": "README.md", "content": content})
        self.assertIn('"crucial" used 7 times', reason)
        self.assertIn("README.md:5:1, +2 more", reason)
        self.assertNotIn("README.md:6:1", reason)

    def test_labels_non_file_sources(self):
        """Label PR, Slack, and heredoc findings by their real source."""
        cases = (
            ("Bash", {"command": f'git commit -m "One{SEMICOLON} two"'}, "commit message:1:4"),
            ("Bash", {"command": f'gh pr create -t "One{SEMICOLON} two"'}, "PR title:1:4"),
            ("Bash", {"command": f'gh pr create -b "One{SEMICOLON} two"'}, "PR body:1:4"),
            (
                "mcp__claude_ai_Slack__slack_send_message",
                {"message": f"One{SEMICOLON} two"},
                "Slack message:1:4",
            ),
            (
                "mcp__codex_apps__slack_slack_send_message",
                {"message": {"markdown_text": f"One{SEMICOLON} two"}},
                "Slack message:1:4",
            ),
            ("mcp_slack_slack_send_message", {"message": f"One{SEMICOLON} two"}, "Slack message:1:4"),
            ("MCP:slack_send_message", {"message": f"One{SEMICOLON} two"}, "Slack message:1:4"),
            ("Slack__slack_send_message", {"message": f"One{SEMICOLON} two"}, "Slack message:1:4"),
            ("mcp__linear__save_issue", {"description": f"One{SEMICOLON} two"}, "Linear description:1:4"),
            ("Linear__save_issue", {"description": f"One{SEMICOLON} two"}, "Linear description:1:4"),
            (
                "Bash",
                {"command": f"cat > notes.md <<'EOF'\nOne{SEMICOLON} two\nEOF"},
                "notes.md:1:4",
            ),
        )
        for tool, tool_input, source in cases:
            self.assertIn(source, run_hook(tool, tool_input))
        for tool, tool_input in (
            ("mcp__t3-code__delegate_task", {"message": f"One{SEMICOLON} two"}),
            ("mcp__slack__conversations_history", {"message": f"One{SEMICOLON} two"}),
        ):
            self.assertEqual(run_hook(tool, tool_input), "")

    def test_checks_github_close_comments(self):
        """Check close comments from shell calls."""
        for command in (
            f'gh pr close 106 --comment "Old{SEMICOLON} new"',
            f'gh issue close 105 -c "Fixed{SEMICOLON} thanks"',
        ):
            self.assertIn("semicolon at GitHub comment:1:", run_hook("Bash", {"command": command}))
        self.assertEqual(run_hook("Bash", {"command": "gh pr review 106 -c"}), "")
        self.assertEqual(run_hook("Bash", {"command": "gh pr close 106 && gh pr review 106 -c"}), "")

    def test_checks_review_json_files(self):
        """Check nested review bodies from JSON files."""
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "review payload.json"
            path.write_text(json.dumps({"comments": [{"body": f"First{SEMICOLON} second"}]}))
            for flag in (
                f"--input {shlex.quote(path.name)}",
                f"--input={shlex.quote(path.name)}",
            ):
                reason = run_hook("Bash", {"command": f"gh api repos/o/r/pulls/1/reviews {flag}"}, directory)
                self.assertIn(f"{path} (body):1:6", reason)
            path.write_text(
                json.dumps(
                    {
                        "query": f"query{SEMICOLON}",
                        "variables": {"body": "Use `run();` here"},
                    }
                )
            )
            self.assertEqual(run_hook("Bash", {"command": f"gh api graphql --input '{path}'"}), "")
            path.write_text(json.dumps({"variables": {"body": f"First{SEMICOLON} second"}}))
            self.assertIn(
                "semicolon",
                run_hook("Bash", {"command": f"gh api graphql --input '{path}'"}),
            )

    def test_checks_github_body_files(self):
        """Read body files while keeping raw field values literal."""
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "body.txt"
            path.write_text(f"First{SEMICOLON} second")
            for args in (
                f"pr create --body-file '{path}'",
                f"pr review 1 --body-file='{path}'",
                f"api repos/o/r/pulls/comments/1 -F body=@'{path}'",
                f"api graphql --field=body=@'{path}'",
            ):
                self.assertIn(f"{path}:1:6", run_hook("Bash", {"command": f"gh {args}"}))
            self.assertEqual(run_hook("Bash", {"command": f"gh api graphql -f body=@'{path}'"}), "")
            path.write_text("Use `run();` here")
            self.assertEqual(run_hook("Bash", {"command": f"gh pr create --body-file '{path}'"}), "")
        for command in (
            "gh api graphql --input -",
            "gh pr create --body-file -",
            "gh api graphql -F body=@-",
        ):
            self.assertEqual(run_hook("Bash", {"command": command}), "")

    def test_reads_files_only_for_github_commands(self):
        """Leave other commands' input files alone."""
        for separator in (" && ", "|", SEMICOLON, "\n"):
            self.assertEqual(run_hook("Bash", {"command": f"gh pr list{separator}converter --input missing.json"}), "")

    def test_allows_formatted_code_references(self):
        """Allow semicolons in formatted code references."""
        cases = (
            ("Write", {"file_path": "app.py", "content": f'"""Call `run(){SEMICOLON}` after setup."""\n'}),
            ("Write", {"file_path": "app.php", "content": f"// call `$db->begin(){SEMICOLON}` then commit()\n"}),
            ("Write", {"file_path": "main.css", "content": f"/* keep `display: none{SEMICOLON}` for print */\n"}),
            ("Bash", {"command": f"git commit -m 'Use `run(){SEMICOLON}` for startup'"}),
            ("Bash", {"command": f"gh pr create -b 'Use `run(){SEMICOLON}` for startup'"}),
            ("mcp__codex_apps__slack_slack_send_message", {"message": f"Use `run(){SEMICOLON}` for startup"}),
        )
        for tool, tool_input in cases:
            self.assertEqual(run_hook(tool, tool_input), "")

    def test_allows_code_shaped_comment_references(self):
        """Allow unformatted code-shaped references in comments and docstrings."""
        cases = (
            ("app.php", f"// call $db->begin(){SEMICOLON} then commit()\n"),
            ("app.js", f"// previous code used const active = true{SEMICOLON} here\n"),
            ("app.ts", f"// call client.start(){SEMICOLON} after setup\n"),
            ("main.css", f"/* was: display: none{SEMICOLON} now in main.css */\n"),
            ("main.scss", f"/* keep gap: var(--space){SEMICOLON} between items */\n"),
            ("app.py", f'"""Call client.start(){SEMICOLON} after setup."""\n'),
        )
        for path, content in cases:
            self.assertEqual(run_hook("Write", {"file_path": path, "content": content}), "")

    def test_keeps_blocking_text_beside_code_references(self):
        """Keep blocking text semicolons near code-shaped references."""
        cases = (
            ("app.php", f"// call $db->begin(){SEMICOLON} then wait{SEMICOLON} retry\n"),
            ("app.js", f"// first do this{SEMICOLON} then that\n"),
            ("main.css", f"/* Note: first{SEMICOLON} then second */\n"),
            ("main.css", f"/* reason: unclear{SEMICOLON} try again */\n"),
            ("app.py", f'"""First do this{SEMICOLON} then that."""\n'),
            ("app.js", f"// {'a' * 10000}{SEMICOLON}\n"),
        )
        for path, content in cases:
            self.assertTrue(run_hook("Write", {"file_path": path, "content": content}))

    def test_checks_python_ast_docstrings_and_ignores_multiline_strings(self):
        """Extract real Python docstrings via AST while skipping non-docstring multiline literals."""
        clean_py = (
            "def query():\n"
            "    sql = (\n"
            f'        """\n        SELECT * FROM users{SEMICOLON}\n        """\n'
            "    )\n"
            '    js = """\n'
            f"    const x = 1{SEMICOLON}\n"
            "    # not a python comment;\n"
            '    """\n'
            "    x = 1\n"
            f'    """Not a docstring{SEMICOLON}"""\n'
            f'    b = b"""bytes{SEMICOLON}"""\n'
            f'    f = f"""fstring {{x}}{SEMICOLON}"""\n'
            "    return sql, js, b, f\n"
        )
        self.assertEqual(run_hook("Write", {"file_path": "app.py", "content": clean_py}), "")

        toml_multiline = f'sql = """\nSELECT 1{SEMICOLON}\n"""\n# comment\n'
        self.assertEqual(run_hook("Write", {"file_path": "config.toml", "content": toml_multiline}), "")

        doc_py = (
            f'"""Module café{SEMICOLON} note."""\r\n'
            "class Widget:\r\n"
            f'\t"""Class{SEMICOLON} note."""\r\n'
            '\tasync def render(self, label="ü"):\r\n'
            f'\t\t"""Async café{SEMICOLON} note."""\r\n'
            "\t\treturn label\r\n"
        )
        reason = run_hook("Write", {"file_path": "app.py", "content": doc_py})
        self.assertIn("app.py:1:15", reason)
        self.assertIn("app.py:3:10", reason)
        self.assertIn("app.py:5:16", reason)

        broken_py = f'def broken(:\n    """unparsed{SEMICOLON}"""\n    # real comment{SEMICOLON} here\n'
        broken_reason = run_hook("Write", {"file_path": "broken.py", "content": broken_py})
        self.assertEqual(broken_reason.count("- semicolon at"), 1)
        self.assertIn("broken.py:3:19", broken_reason)

    def test_ignores_html_entities_in_markdown_text(self):
        """Mask HTML entities without breaking offset reporting for real semicolons."""
        safe = "Use &amp; and &nbsp; plus &#39; and &#x27; in Markdown.\n"
        self.assertEqual(run_hook("Write", {"file_path": "README.md", "content": safe}), "")
        mixed = f"Compare A &amp; B{SEMICOLON} then C.\n"
        self.assertIn("README.md:1:18", run_hook("Write", {"file_path": "README.md", "content": mixed}))

    def test_skips_ephemeral_agent_scratch_paths(self):
        """Skip .system_generated and brain scratch paths while keeping normal and /tmp paths checked."""
        bad = f"Bad{SEMICOLON} text."
        for path in (
            "/home/u/.gemini/antigravity/brain/conv-1/.system_generated/logs/out.md",
            "/home/u/.gemini/antigravity/brain/conv-1/scratch/notes.md",
            r"C:\Users\u\.gemini\brain\conv-1\scratch\notes.md",
        ):
            self.assertEqual(run_hook("Write", {"file_path": path, "content": bad}), "")
        for path in (
            "/home/u/.gemini/antigravity/brain/conv-1/plan.md",
            "/tmp/wt-repo/README.md",
        ):
            self.assertTrue(run_hook("Write", {"file_path": path, "content": bad}))


if __name__ == "__main__":
    unittest.main()
