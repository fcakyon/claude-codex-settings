#!/usr/bin/env python3
"""Behavioral tests for the cross-tool simplify commit guard."""

from __future__ import annotations

import json
import os
import shlex
import subprocess
import tempfile
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
GUARD = REPO_ROOT / "plugins" / "simplify" / "hooks" / "scripts" / "guard.py"


class SimplifyGuardTest(unittest.TestCase):
    """Test the cross-tool commit guard."""

    def setUp(self) -> None:
        """Create an isolated Git worktree and non-repository session directory."""
        self.temp_dir = tempfile.TemporaryDirectory()
        self.session_dir = Path(self.temp_dir.name)
        self.repo = self.session_dir / "repo"
        subprocess.run(["git", "init", "-q", str(self.repo)], check=True)
        self.marker = self.repo / ".git" / "simplify-guard.ok"

    def tearDown(self) -> None:
        """Remove the temporary worktree."""
        self.temp_dir.cleanup()

    def run_guard(
        self,
        event: str,
        command: str = "",
        *,
        codex: bool = False,
        claude: bool = False,
        cwd: Path | None = None,
        skill: str | None = None,
    ) -> dict | None:
        """Run the guard with one hook payload.

        Args:
            event (str): Hook event name.
            command (str, optional): Shell command supplied to the hook.
            codex (bool, optional): Whether to send a Codex payload.
            claude (bool, optional): Whether to set the Claude Code environment.
            cwd (Path | None, optional): Session working directory.
            skill (str | None, optional): Claude Code skill name.

        Returns:
            (dict | None): Hook response when the command is denied.
        """
        payload = {
            "hook_event_name": event,
            "cwd": str(cwd or self.repo),
            "tool_input": {"command": command},
        }
        if codex:
            payload["turn_id"] = "turn-test"
        if skill:
            payload["tool_input"]["skill"] = skill

        env = {**os.environ, "HOME": str(self.session_dir)}
        if claude:
            env["CLAUDECODE"] = "1"
        else:
            env.pop("CLAUDECODE", None)

        result = subprocess.run(
            ["python3", str(GUARD)],
            input=json.dumps(payload),
            capture_output=True,
            check=True,
            text=True,
            env=env,
        )
        return json.loads(result.stdout) if result.stdout else None

    def guard_signal(self, name: str, repo: Path | None = None) -> str:
        """Build a guard signal for a worktree.

        Args:
            name (str): Signal name after `simplify-guard:`, such as `complete` or `bypass`.
            repo (Path | None, optional): Worktree the signal names.

        Returns:
            (str): Shell-safe signal command.
        """
        return shlex.join(["echo", f"simplify-guard:{name}", str(repo or self.repo)])

    def assert_denied(self, output: dict | None) -> None:
        """Assert that a hook response denies the command.

        Args:
            output (dict | None): Hook response to inspect.
        """
        self.assertEqual(
            output["hookSpecificOutput"]["permissionDecision"],
            "deny",
        )

    def test_claude_and_codex_commits_are_denied_before_simplify(self) -> None:
        """Deny supported commit forms before simplify runs."""
        for runtime in ("codex", "claude"):
            for command in (
                "git commit -m test",
                f"git -C {self.repo} commit -m test",
                "git -c user.name=test commit -m test",
                "git --no-pager commit -m test",
                "timeout 30 git commit -m test",
                "nice -n 10 git commit -m test",
                ">out git commit -m test",
                "env -u EDITOR git commit -m test",
                "GIT_EDITOR=true command git commit -m test",
            ):
                with self.subTest(runtime=runtime, command=command):
                    self.assert_denied(self.run_guard("PreToolUse", command, **{runtime: True}))

    def test_git_c_and_cd_use_the_target_worktree_marker(self) -> None:
        """Keep completion and bypass bound to the worktree they name."""
        other_repo = self.repo / "other repo"
        subprocess.run(["git", "init", "-q", str(other_repo)], check=True)
        for command in (
            f"git -C '{other_repo}' commit -m test",
            f"cd '{other_repo}' && git commit -m test",
            "cd ~/'repo/other repo' && git commit -m test",
        ):
            with self.subTest(command=command):
                self.assertIsNone(self.run_guard("PreToolUse", self.guard_signal("complete"), codex=True))
                self.assert_denied(self.run_guard("PreToolUse", command, codex=True))
                self.assertTrue(self.marker.exists())
                self.assertIsNone(self.run_guard("PreToolUse", self.guard_signal("bypass", other_repo), codex=True))
                self.assertIsNone(self.run_guard("PreToolUse", command, codex=True))

    def test_completion_and_bypass_allow_exactly_one_commit_attempt(self) -> None:
        """Allow one commit attempt after completion or an explicit bypass."""
        for runtime in ("codex", "claude"):
            for name in ("complete", "bypass"):
                with self.subTest(runtime=runtime, name=name):
                    self.assertIsNone(self.run_guard("PreToolUse", self.guard_signal(name), **{runtime: True}))
                    self.assertTrue(self.marker.exists())
                    self.assertIsNone(self.run_guard("PreToolUse", "git commit -m test", **{runtime: True}))
                    self.assertFalse(self.marker.exists())
                    self.assert_denied(self.run_guard("PreToolUse", "git commit -m again", **{runtime: True}))

    def test_chained_commits_cannot_share_a_marker(self) -> None:
        """Deny a second commit in the same shell command."""
        self.run_guard("PreToolUse", self.guard_signal("complete"), codex=True)
        for separator in (" && ", "\n"):
            command = f"git commit -m one{separator}git commit -m two"
            self.assert_denied(self.run_guard("PreToolUse", command, codex=True))
            self.assertTrue(self.marker.exists())
        self.assertIsNone(self.run_guard("PreToolUse", "git commit -m one && echo git commit", codex=True))
        self.assertFalse(self.marker.exists())

    def test_completion_targets_a_repo_outside_the_session_cwd(self) -> None:
        """Bind completion when the session directory is not a repository."""
        for runtime in ("codex", "claude"):
            with self.subTest(runtime=runtime):
                self.assertIsNone(
                    self.run_guard(
                        "PreToolUse",
                        self.guard_signal("complete"),
                        cwd=self.session_dir,
                        **{runtime: True},
                    )
                )
                self.assertIsNone(
                    self.run_guard(
                        "PreToolUse",
                        f"git -C {self.repo} commit -m test",
                        cwd=self.session_dir,
                        **{runtime: True},
                    )
                )
                self.assert_denied(
                    self.run_guard(
                        "PreToolUse",
                        f"git -C {self.repo} commit -m again",
                        cwd=self.session_dir,
                        **{runtime: True},
                    )
                )

    def test_only_supported_completion_events_mint(self) -> None:
        """Ignore incomplete or unsupported completion events."""
        cases = [
            {"event": "PostToolUse", "skill": "simplify", "claude": True},
            {"event": "PreToolUse", "command": "echo simplify-guard:complete", "codex": True},
            {"event": "PreToolUse", "command": "echo simplify-guard:bypass", "codex": True},
            {"event": "PreToolUse", "command": self.guard_signal("complete")},
            {"event": "PreToolUse", "command": self.guard_signal("bypass")},
            {
                "event": "PreToolUse",
                "command": self.guard_signal("complete-later"),
                "codex": True,
            },
            {
                "event": "PreToolUse",
                "command": self.guard_signal("bypass-later"),
                "codex": True,
            },
        ]
        for case in cases:
            with self.subTest(case):
                self.assertIsNone(self.run_guard(**case))
                self.assertFalse(self.marker.exists())

    def test_other_runtimes_are_not_blocked_or_minted(self) -> None:
        """Leave runtimes without a completion path unchanged."""
        self.assertIsNone(self.run_guard("PreToolUse", "git commit -m test"))

    def test_quoted_commit_text_and_commit_helpers_are_ignored(self) -> None:
        """Ignore quoted text and non-commit Git commands."""
        self.assertIsNone(self.run_guard("PreToolUse", 'echo "git commit -m test"', codex=True))
        self.assertIsNone(self.run_guard("PreToolUse", "git commit-tree HEAD^{tree}", codex=True))
        self.assertIsNone(self.run_guard("PreToolUse", "git log commit", codex=True))
        self.assertIsNone(self.run_guard("PreToolUse", "git rev-parse commit", codex=True))
        self.assertIsNone(self.run_guard("PreToolUse", "git --version commit", codex=True))
        self.assertFalse((self.repo / "alias-ran").exists())
        self.assertIsNone(
            self.run_guard(
                "PreToolUse",
                f"git -c alias.foo='!touch {self.repo / 'alias-ran'}' foo commit",
                codex=True,
            )
        )
        self.assertFalse((self.repo / "alias-ran").exists())

    def test_heredoc_bodies_and_nested_quotes_are_allowed(self) -> None:
        """Allow valid shell that shlex cannot split, including commit text in heredoc bodies."""
        for command in (
            "cat > notes.md <<'EOF'\nthe controller's dispatch\nEOF",
            "cat > notes.md <<'EOF'\nthen git commit\nEOF",
            'echo "$(echo "it\'s")"',
        ):
            with self.subTest(command=command):
                self.assertIsNone(self.run_guard("PreToolUse", command, codex=True))

    def test_commits_beside_heredocs_or_nested_quotes_are_denied(self) -> None:
        """Deny commits that shlex cannot split or that follow a heredoc."""
        for runtime in ("codex", "claude"):
            for command in (
                "git commit -m \"$(cat <<'EOF'\nfix: guard \"quotes\"\nEOF\n)\"",
                'git commit -m "$(echo "it\'s")"',
                "cat <<'EOF' > notes.md && git commit -m test\nit's\nEOF",
                "cat <<-EOF\n\tdon't\n\tEOF\ngit commit -m test",
                'cat <<<"x"\ngit commit -m test',
            ):
                with self.subTest(runtime=runtime, command=command):
                    self.assert_denied(self.run_guard("PreToolUse", command, **{runtime: True}))


if __name__ == "__main__":
    unittest.main()
