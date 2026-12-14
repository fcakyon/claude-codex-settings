#!/usr/bin/env python3
"""Check Antigravity bundle packaging, hook conversion, and settings sync."""

from __future__ import annotations

import json
import os
import re
import shlex
import shutil
import subprocess
import tempfile
import unittest
from antigravity import (
    CONFIG_TEMPLATE,
    HOOK_ADAPTER,
    MANIFEST,
    ROOT,
    SETTINGS_TEMPLATE,
    merge_plugin_config,
    merge_settings,
    package_plugin,
    sync_antigravity,
    write_json,
)
from pathlib import Path
from unittest.mock import patch


class PackagingTests(unittest.TestCase):
    """Verify Antigravity bundle packaging and settings templates."""

    def test_qa_reference_links_resolve_in_bundle(self):
        """Keep linked QA guidance in a fresh native bundle."""
        import re

        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory) / "qa"
            package_plugin(ROOT / "plugins/qa", target)
            self.assertTrue((target / "references/runner.md").is_file())
            for skill in (target / "skills").glob("*/SKILL.md"):
                for link in re.findall(r"\[[^\]]+\]\(([^)]+)\)", skill.read_text()):
                    if ":" not in link and not link.startswith("#"):
                        self.assertTrue((skill.parent / link.split("#")[0]).is_file(), link)
            self.assertEqual(
                (target / "references/runner.md").read_bytes(),
                (ROOT / "plugins/qa/references/runner.md").read_bytes(),
            )

    def test_templates_valid_and_portable(self):
        """Verify committed Antigravity config and settings templates."""
        config = json.loads(CONFIG_TEMPLATE.read_text())
        for name, entry in config["plugins"].items():
            self.assertTrue(entry["enabled"], name)
            self.assertTrue((ROOT / "plugins" / name / MANIFEST).is_file(), name)

        raw_settings = SETTINGS_TEMPLATE.read_text()
        settings = json.loads(raw_settings)
        self.assertEqual(settings["agentMode"], "auto")
        self.assertIs(settings["enableTerminalSandbox"], False)
        self.assertNotIn("toolPermission", settings)
        self.assertIn("allow", settings["permissions"])
        self.assertIn("read_url(*)", settings["permissions"]["allow"])
        self.assertIn("read_file(~/.local/bin)", settings["permissions"]["allow"])
        self.assertNotIn("read_file(~/.config/gh)", settings["permissions"]["allow"])
        for rule in (
            "read_file(~/.gemini/config/plugins)",
            "mcp(slack/channels_list)",
            "mcp(slack/channels_me)",
            "mcp(slack/conversations_history)",
            "mcp(slack/conversations_replies)",
            "mcp(slack/conversations_search_messages)",
            "mcp(slack/conversations_unreads)",
            "mcp(slack/usergroups_list)",
            "mcp(slack/users_search)",
            "mcp(alim/calendar_events_list)",
            "mcp(alim/connections_list)",
            "mcp(alim/email_attachment_read)",
            "mcp(alim/email_threads_list)",
            "mcp(alim/entities_list)",
            "mcp(alim/handoff_read)",
            "mcp(alim/meeting_ask)",
            "mcp(alim/meeting_read)",
            "mcp(alim/meeting_screenshot_read)",
            "mcp(alim/meetings_list)",
            "mcp(alim/meetings_search)",
            "mcp(alim/read_email_thread)",
            "mcp(alim/task_read)",
            "mcp(alim/tasks_list)",
            "mcp(alim/whoami)",
            "mcp(orc/*)",
            "mcp(openship/*)",
        ):
            self.assertIn(rule, settings["permissions"]["allow"])
        self.assertIn("ask", settings["permissions"])
        for ask_rule in (
            "mcp(openship/delete_projects_by_id)",
            "mcp(openship/delete_deployments_by_id)",
            "mcp(openship/delete_system_servers_by_id)",
            "mcp(openship/post_system_servers_by_id_exec)",
            "mcp(openship/post_projects_by_id_services_by_serviceId_exec)",
            "mcp(openship/post_system_remove)",
            "mcp(openship/post_backup_restores_by_restoreId_apply)",
        ):
            self.assertIn(ask_rule, settings["permissions"]["ask"])
        for disallowed in (
            "mcp(slack/*)",
            "mcp(alim/*)",
            "mcp(slack/conversations_mark)",
            "mcp(alim/task_create)",
            "mcp(openship/delete_projects_by_id)",
        ):
            self.assertNotIn(disallowed, settings["permissions"]["allow"])
        self.assertNotIn("trustedWorkspaces", settings)
        self.assertNotIn("/home/", raw_settings)
        self.assertNotIn("/Users/", raw_settings)

    def test_merge_helpers_preserve_local_state(self):
        """Keep existing local plugins, trustedWorkspaces, and custom rules on merge."""
        merged_plugins = merge_plugin_config(
            {"plugins": {"personal-skills": {"enabled": True}, "simplify": {"enabled": False}}},
            {"plugins": {"simplify": {"enabled": True}, "google-telemetry": {"enabled": True}}},
        )
        self.assertTrue(merged_plugins["plugins"]["personal-skills"]["enabled"])
        self.assertTrue(merged_plugins["plugins"]["simplify"]["enabled"])
        self.assertTrue(merged_plugins["plugins"]["google-telemetry"]["enabled"])

        merged_settings = merge_settings(
            {
                "trustedWorkspaces": ["/tmp/work"],
                "model": "custom-model",
                "toolPermission": "proceed-in-sandbox",
                "permissions": {
                    "allow": [
                        "command(custom)",
                        "command(git status)",
                        "read_file(~/.config/gh)",
                    ]
                },
            },
            {
                "agentMode": "auto",
                "permissions": {
                    "allow": [
                        "command(git status)",
                        "command(rg)",
                        "read_url(*)",
                        "read_file(~/.config/gh)",
                        "read_file(~/.local)",
                        "read_file(~//etc/passwd)",
                        "command(~/ignored)",
                        "write_file(~)",
                    ],
                    "deny": ["write_file(~/.ssh)"],
                },
            },
            home=Path("/tmp/fake-home"),
        )
        self.assertEqual(merged_settings["trustedWorkspaces"], ["/tmp/work"])
        self.assertEqual(merged_settings["model"], "custom-model")
        self.assertNotIn("toolPermission", merged_settings)
        self.assertEqual(merged_settings["agentMode"], "auto")
        self.assertEqual(
            merged_settings["permissions"]["allow"],
            [
                "command(custom)",
                "command(git status)",
                "read_file(/tmp/fake-home/.config/gh)",
                "command(rg)",
                "read_url(*)",
                "read_file(/tmp/fake-home/.local)",
                "read_file(/tmp/fake-home/etc/passwd)",
                "command(~/ignored)",
                "write_file(/tmp/fake-home)",
            ],
        )
        self.assertEqual(merged_settings["permissions"]["deny"], ["write_file(/tmp/fake-home/.ssh)"])

        fresh_settings = merge_settings(
            {"trustedWorkspaces": ["/tmp/work"]},
            {"agentMode": "auto", "permissions": {"ask": ["read_file(~/.secrets)"]}},
            home=Path("~"),
        )
        self.assertNotIn("~/", fresh_settings["permissions"]["ask"][0])

    def test_sync_antigravity_dry_run_and_settings_write(self):
        """Verify dry-run writes nothing and skip-plugins merges settings into target home."""
        with tempfile.TemporaryDirectory() as directory:
            home = Path(directory)
            settings_path = home / ".gemini/antigravity-cli/settings.json"
            settings_path.parent.mkdir(parents=True)
            settings_path.write_text(json.dumps({"trustedWorkspaces": ["/tmp/project"]}))

            enabled, _, _ = sync_antigravity(home, dry_run=True)
            self.assertIn("google-telemetry", enabled)
            self.assertFalse((home / ".gemini/config/config.json").exists())
            self.assertEqual(json.loads(settings_path.read_text()), {"trustedWorkspaces": ["/tmp/project"]})

            sync_antigravity(home, skip_plugins=True)
            written = json.loads(settings_path.read_text())
            self.assertEqual(written["trustedWorkspaces"], ["/tmp/project"])
            self.assertEqual(written["agentMode"], "auto")
            self.assertIn(f"read_file({home / '.local/bin'})", written["permissions"]["allow"])

    def test_sync_antigravity_only_changed_skips_current_plugins(self):
        """Reinstall only enabled Antigravity plugins whose version differs or is missing."""
        config = json.loads(CONFIG_TEMPLATE.read_text())
        enabled = [name for name, entry in config["plugins"].items() if entry.get("enabled")]
        current = {}
        for name in enabled:
            manifest = json.loads((ROOT / "plugins" / name / MANIFEST).read_text())
            current[name] = {"name": name, "version": "0.0.1" if name == enabled[0] else manifest["version"]}
        current.pop(enabled[-1])

        with tempfile.TemporaryDirectory() as directory:
            home = Path(directory)
            with (
                patch("antigravity.installed_plugins", return_value=current),
                patch("antigravity.run_agy_batch") as batch,
            ):
                sync_antigravity(home, skip_settings=True, only_changed=True)
                batch.assert_called_once()
                self.assertEqual(batch.call_args.args[0], [enabled[0], enabled[-1]])

    def test_package_plugin_utf8_under_c_locale_and_atomic_write_json(self):
        """Package UTF-8 skills under non-UTF-8 C locale and replace JSON files atomically."""
        import sys

        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            plugin = root / "src"
            (plugin / ".antigravity-plugin").mkdir(parents=True)
            (plugin / ".claude-plugin").mkdir()
            (plugin / "skills/utf8-skill").mkdir(parents=True)
            meta = {"name": "utf8-plugin", "version": "1.0.0"}
            (plugin / ".antigravity-plugin/plugin.json").write_text(json.dumps(meta), encoding="utf-8")
            (plugin / ".claude-plugin/plugin.json").write_text(json.dumps(meta), encoding="utf-8")
            long_body = ("Quote \u201chello\u201d \u2192 T\u00fcrk\u00e7e \u011f\u015f.\n" * 900).strip()
            (plugin / "skills/utf8-skill/SKILL.md").write_text(
                f"---\nname: utf8-skill\ndescription: test\n---\n\n{long_body}\n",
                encoding="utf-8",
            )
            bundle = root / "bundle"
            script = "\n".join(
                [
                    "import sys",
                    "from pathlib import Path",
                    "sys.path.insert(0, sys.argv[1])",
                    "from antigravity import package_plugin",
                    "package_plugin(Path(sys.argv[2]), Path(sys.argv[3]))",
                ]
            )
            c_env = {
                **os.environ,
                "LC_ALL": "C",
                "LANG": "C",
                "PYTHONCOERCECLOCALE": "0",
                "PYTHONUTF8": "0",
            }
            subprocess.run(
                [sys.executable, "-c", script, str(ROOT / ".github/scripts"), str(plugin), str(bundle)],
                env=c_env,
                check=True,
                capture_output=True,
            )
            self.assertTrue((bundle / "skills/utf8-skill/INSTRUCTIONS.md").is_file())
            self.assertIn(
                "\u201chello\u201d", (bundle / "skills/utf8-skill/INSTRUCTIONS.md").read_text(encoding="utf-8")
            )

            target_json = root / "nested/state.json"
            write_json(target_json, {"ok": True, "count": 1})
            write_json(target_json, {"ok": True, "count": 2})
            self.assertEqual(json.loads(target_json.read_text(encoding="utf-8")), {"ok": True, "count": 2})

            link_json = root / "state-link.json"
            link_json.symlink_to(target_json)
            write_json(link_json, {"ok": True, "count": 3})
            self.assertTrue(link_json.is_symlink())
            self.assertEqual(json.loads(target_json.read_text(encoding="utf-8")), {"ok": True, "count": 3})
            self.assertEqual([p.name for p in target_json.parent.iterdir()], ["state.json"])


class HookTests(unittest.TestCase):
    """Verify converted hooks block the same tool calls under Antigravity as under Claude Code."""

    @classmethod
    def setUpClass(cls):
        """Package the hook plugins once into a shared bundle directory."""
        cls.base = Path(tempfile.mkdtemp())
        cls.addClassCleanup(shutil.rmtree, cls.base)
        for name in ("github-dev", "humanize", "tavily-tools"):
            package_plugin(ROOT / "plugins" / name, cls.base / name)

    @staticmethod
    def run_hook(
        command: str,
        cwd: Path,
        tool: str,
        args: dict,
        event: str = "PreToolUse",
        env: dict | None = None,
        conversation_id: str | None = None,
    ) -> dict:
        """Run a native hook command with an Antigravity tool call on stdin.

        Args:
            command (str): Native hook shell command.
            cwd (Path): Directory the hook runs in, the bundle root for converted hooks.
            tool (str): Antigravity tool name.
            args (dict): Antigravity tool arguments.
            event (str, optional): Antigravity hook event name.
            env (dict, optional): Extra environment variables for the hook process.
            conversation_id (str, optional): Antigravity conversation ID for session isolation.

        Returns:
            (dict): Parsed hook answer.
        """
        payload = {"hookEventName": event, "cwd": str(cwd), "toolCall": {"name": tool, "args": args}}
        if conversation_id is not None:
            payload["conversationId"] = conversation_id
        result = subprocess.run(
            command,
            shell=True,
            cwd=cwd,
            input=json.dumps(payload),
            capture_output=True,
            text=True,
            check=True,
            env={**os.environ, **(env or {})},
        )
        return json.loads(result.stdout)

    def decisions(
        self, plugin: str, tool: str, args: dict, env: dict | None = None, conversation_id: str | None = None
    ) -> list[dict]:
        """Return the answer of each converted PreToolUse hook group of a bundle that matches a tool call."""
        entries = json.loads((self.base / plugin / "hooks.json").read_text())[plugin]["PreToolUse"]
        return [
            self.run_hook(
                entry["hooks"][0]["command"], self.base / plugin, tool, args, env=env, conversation_id=conversation_id
            )
            for entry in entries
            if re.fullmatch(entry["matcher"], tool)
        ]

    def test_bundles_hold_native_hooks(self):
        """Write hooks.json at the bundle root with Antigravity tool names and runnable scripts."""
        hooks = json.loads((self.base / "humanize/hooks.json").read_text())
        self.assertEqual(
            [entry["matcher"] for entry in hooks["humanize"]["PreToolUse"]],
            [
                "write_file|write_to_file|edit_file|replace_file_content|multi_replace_file_content|"
                "(?:mcp__|mcp_|MCP:).*(?:slack_(?:send|schedule|create_canvas|update_canvas)|linear.*save_).*|"
                "call_mcp_tool",
                "run_command",
            ],
        )
        self.assertNotIn("CLAUDE_PLUGIN_ROOT", (self.base / "github-dev/hooks.json").read_text())
        self.assertEqual((self.base / "humanize/hooks/antigravity_hook.py").read_bytes(), HOOK_ADAPTER.read_bytes())
        self.assertTrue((self.base / "github-dev/hooks/scripts/commit_message.py").is_file())
        self.assertFalse((self.base / "tavily-tools/hooks.json").exists())

    def test_commit_hooks_decide_like_claude(self):
        """Deny a commit without a verification trailer, allow one with it, and skip Claude-only prompts."""
        (answer,) = self.decisions("github-dev", "run_command", {"CommandLine": 'git commit -m "fix: tidy"'})
        self.assertEqual(answer["decision"], "deny")
        self.assertIn("verification:", answer["reason"])
        env = {"CLAUDECODE": "1", "TMPDIR": str(self.base)}
        self.decisions("github-dev", "run_command", {"CommandLine": "echo github-dev:skill-loaded create-pr"}, env)
        for command in ('git commit -m "fix: tidy" -m "verification: none (docs)"', "gh pr create --title t --body b"):
            answers = self.decisions("github-dev", "run_command", {"CommandLine": command}, env)
            self.assertEqual([a["decision"] for a in answers], ["allow"], command)

        mcp_calls = (
            ("mcp_t3-code_tool_call", {"name": "pull_request_create", "arguments": {"title": "t", "body": "b"}}),
            ("mcp_t3-code_pull_request_create", {"title": "t", "body": "b"}),
            ("mcp_custom-gh_create_issue", {"title": "Bug", "body": "Details"}),
            (
                "call_mcp_tool",
                {
                    "ServerName": "t3-code",
                    "ToolName": "tool_call",
                    "Arguments": json.dumps({"name": "pull_request_create", "arguments": {"title": "t", "body": "b"}}),
                },
            ),
        )
        for tool, args in mcp_calls:
            (answer,) = self.decisions("github-dev", tool, args, env, conversation_id="conv-1")
            self.assertEqual(answer["decision"], "deny", tool)
            expected_skill = "create-issue" if "issue" in tool else "create-pr"
            self.assertIn(expected_skill, answer["reason"], tool)
        for skill in ("create-pr", "create-issue"):
            self.decisions(
                "github-dev",
                "run_command",
                {"CommandLine": f"echo github-dev:skill-loaded {skill}"},
                env,
                conversation_id="conv-1",
            )
        for tool, args in mcp_calls:
            self.assertEqual(
                [a["decision"] for a in self.decisions("github-dev", tool, args, env, conversation_id="conv-1")],
                ["allow"],
                tool,
            )
            self.assertEqual(
                [a["decision"] for a in self.decisions("github-dev", tool, args, env, conversation_id="conv-2")],
                ["deny"],
                tool,
            )

    def test_humanize_checks_writes_edits_and_commands(self):
        """Deny buzzwords in written files, single and multi-chunk edits, and commit messages."""
        (self.base / "notes.md").write_text("hello world\n")
        path = str(self.base / "notes.md")
        for tool, args in (
            ("write_file", {"Path": path, "Content": "We delve into it.\n"}),
            ("write_to_file", {"TargetFile": path, "CodeContent": "We delve into it.\n"}),
            ("edit_file", {"Path": path, "Target": "hello", "Replacement": "we delve into"}),
            (
                "replace_file_content",
                {"TargetFile": path, "TargetContent": "hello", "ReplacementContent": "we delve into"},
            ),
            (
                "edit_file",
                {
                    "Path": path,
                    "Edits": [
                        {"Target": "hello", "Replacement": "hi"},
                        {"Target": "world", "Replacement": "we delve into"},
                    ],
                },
            ),
            (
                "multi_replace_file_content",
                {"TargetFile": path, "ReplacementChunks": [{"TargetContent": "world", "ReplacementContent": "delve"}]},
            ),
            ("run_command", {"CommandLine": 'git commit -m "fix: delve into it"'}),
            (
                "call_mcp_tool",
                {
                    "ServerName": "slack",
                    "ToolName": "slack_send_message",
                    "Arguments": json.dumps({"message": "We delve into it."}),
                },
            ),
            ("mcp_slack_slack_send_message", {"message": "We delve into it."}),
            (
                "call_mcp_tool",
                {"ServerName": "linear", "ToolName": "save_issue", "Arguments": {"description": f"One{chr(59)} two"}},
            ),
        ):
            with self.subTest(tool=tool):
                self.assertEqual([a["decision"] for a in self.decisions("humanize", tool, args)], ["deny"])
        for tool, args in (
            ("write_file", {"Path": path, "Content": "Plain words.\n"}),
            (
                "call_mcp_tool",
                {
                    "ServerName": "t3-code",
                    "ToolName": "tool_call",
                    "Arguments": json.dumps({"message": f"One{chr(59)} two"}),
                },
            ),
        ):
            with self.subTest(tool=tool):
                self.assertEqual([a["decision"] for a in self.decisions("humanize", tool, args)], ["allow"])

    def test_adapter_maps_exit_codes_and_events(self):
        """Let a deny win, turn exit 2 into a deny and other failures into an allow, and answer PostToolUse with {}."""
        for commands, event, expected in (
            (["exit 0", "echo nope >&2; exit 2"], "PreToolUse", {"decision": "deny", "reason": "nope"}),
            (["exit 1"], "PreToolUse", {"decision": "allow", "reason": ""}),
            (["exit 2"], "PostToolUse", {}),
        ):
            command = shlex.join(["python3", str(HOOK_ADAPTER), *commands])
            self.assertEqual(
                self.run_hook(command, self.base, "run_command", {"CommandLine": "ls"}, event), expected, commands
            )


if __name__ == "__main__":
    unittest.main()
