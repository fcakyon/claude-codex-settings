#!/usr/bin/env python3
"""Behavioral tests for the GitHub commit-format hook."""

from __future__ import annotations

import json
import subprocess
import tempfile
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
HOOK = REPO_ROOT / "plugins" / "github-dev" / "hooks" / "scripts" / "block_commit_format.py"


class BlockCommitFormatTest(unittest.TestCase):
    """Test commit-format, --no-verify, and staged PR asset guards."""

    def setUp(self) -> None:
        """Create a session directory holding message files with an unsupported type."""
        self.cwd = self.enterContext(tempfile.TemporaryDirectory())
        for name in ("msg.txt", "my msg.txt"):
            (Path(self.cwd) / name).write_text("wip: bump\n")

    def run_hook(self, command: str | None, cwd: str | None = None) -> dict | None:
        """Run the hook with a shell command.

        Args:
            command (str): Command supplied to the hook.
            cwd (str | None): Optional working directory override.

        Returns:
            (dict | None): Hook response when the command is denied.
        """
        result = subprocess.run(
            ["python3", str(HOOK)],
            input=json.dumps({"cwd": cwd or self.cwd, "tool_input": {"command": command}}),
            capture_output=True,
            check=True,
            text=True,
        )
        return json.loads(result.stdout) if result.stdout else None

    def test_disallowed_types_and_bad_scopes_are_denied(self) -> None:
        """Deny unsupported headers and malformed scopes wherever the message comes from."""
        for command in (
            'git commit -m "wip: bump"',
            'git commit -am "wip: bump"',
            'git commit -m "note: bump" -m "verification: none (test)"',
            'git commit -m "fix(bad scope): bump" -m "verification: none (test)"',
            "git commit -m \"$(cat <<'EOF'\nwip: bump\n\nbody\nEOF\n)\"",
            "git commit -F - <<'MSG'\nwip: bump\nMSG",
            "cat > notes.md <<'EOF'\nfeat: looks like a subject\nEOF\ngit add notes.md && git commit -m \"wip: bump\"",
            "git commit -F msg.txt",
            "git commit --file=msg.txt",
            "cat > new.txt <<'EOF'\nwip: bump\nEOF\ngit commit -F new.txt",
            "bash <<'EOF'\ngit commit -m 'wip: bump'\nEOF",
            "sh <<'EOF'\ngit commit -m 'wip: bump'\nEOF",
            "zsh <<'EOF'\ngit commit -m 'wip: bump'\nEOF",
            "bash <<'EOF'\ngit commit -F - <<'MSG'\nwip: bump\nMSG\nEOF",
            "bash -lc \"git commit -am 'wip: bump'\"",
            "bash -lc -- \"git commit -m 'wip: double dash script'\"",
            "env GIT_AUTHOR_NAME=Alice git commit -m 'wip: wrapped bad'",
            "git --config-env user.name=U commit -m 'wip: config-env bad'",
            'git commit -sm "wip: bump"',
            'git commit -vam "wip: bump"',
            'git commit -am"wip: bump"',
            "git commit -aF msg.txt",
            'git commit -F "my msg.txt"',
            "cat <<'EOF' | git commit -F -\nwip: bump\nEOF",
            "echo 'wip: bump' | git commit -F -",
            'git commit -m "fix: tidy" -m "verification: ok" && git commit --allow-empty -m "wip: bump"',
            "git commit -m \"wip: bump $(cat <<'EOF'\nfix: tidy\nEOF\n)\"",
            "git commit \\\n  -m 'wip: bump'",
        ):
            with self.subTest(command=command):
                output = self.run_hook(command)
                self.assertEqual(output["hookSpecificOutput"]["permissionDecision"], "deny")

    def test_missing_verification_is_denied(self) -> None:
        """Deny an allowed type whose message has no lowercase verification trailer."""
        for command in (
            'git commit -m "fix: guard"',
            'git commit -m "chore(deps): bump eslint"',
            "git commit -m \"$(cat <<'EOF'\nfeat: add hook\n\nbody\nEOF\n)\"",
            "git commit -F - <<'MSG'\nfix: tidy\n\nVerification: tests passed\nMSG",
            'git commit -m "fix: tidy" -m "verification:"',
            'git commit -m "fix: tidy" -m "verification: none (docs)" && git commit -m "docs: add notes"',
            'git commit -m "fix: tidy" -m "verification: lint passed" -m "more body"',
            'git commit -m "fix: tidy\nverification: lint passed"',
        ):
            with self.subTest(command=command):
                output = self.run_hook(command)
                self.assertIn("verification:", output["hookSpecificOutput"]["permissionDecisionReason"])

    def test_no_verify_is_denied(self) -> None:
        """Deny commits that bypass repository hooks via --no-verify or -n."""
        for command in (
            'git commit --no-verify -m "fix: tidy" -m "verification: none (test)"',
            'git commit -n -m "fix: tidy" -m "verification: none (test)"',
            'git commit -nam "fix: tidy" -m "verification: none (test)"',
            'git commit -anm "fix: tidy" -m "verification: none (test)"',
        ):
            with self.subTest(command=command):
                output = self.run_hook(command)
                self.assertEqual(output["hookSpecificOutput"]["permissionDecision"], "deny")
                self.assertIn("--no-verify", output["hookSpecificOutput"]["permissionDecisionReason"])

    def test_staged_pr_assets_are_denied(self) -> None:
        """Deny committing files staged under .github/pr-assets/ even across cd or git -C."""
        repo = Path(self.cwd) / "repo"
        subprocess.run(["git", "init", "-q", str(repo)], check=True)
        assets = repo / ".github" / "pr-assets"
        assets.mkdir(parents=True)
        (assets / "shot.png").write_bytes(b"png")
        subprocess.run(["git", "-C", str(repo), "add", ".github/pr-assets/shot.png"], check=True)

        for cmd_cwd, command in (
            (str(repo), 'git commit -m "docs: add shot" -m "verification: none (test)"'),
            (self.cwd, f'cd {repo} && git commit -m "docs: add shot" -m "verification: none (test)"'),
            (self.cwd, f'git -C {repo} commit -m "docs: add shot" -m "verification: none (test)"'),
        ):
            with self.subTest(command=command):
                output = self.run_hook(command, cwd=cmd_cwd)
                self.assertEqual(output["hookSpecificOutput"]["permissionDecision"], "deny")
                self.assertIn(".github/pr-assets", output["hookSpecificOutput"]["permissionDecisionReason"])

        # Deleting legacy pr-assets must be allowed while non-ASCII screenshot names must be blocked
        subprocess.run(["git", "-C", str(repo), "config", "user.email", "test@example.com"], check=True)
        subprocess.run(["git", "-C", str(repo), "config", "user.name", "Test"], check=True)
        subprocess.run(["git", "-C", str(repo), "commit", "-qnm", "chore: seed legacy asset"], check=True)
        subprocess.run(["git", "-C", str(repo), "rm", "-rq", ".github/pr-assets"], check=True)
        self.assertIsNone(
            self.run_hook('git commit -m "chore: remove legacy pr-assets" -m "verification: cleanup"', cwd=str(repo))
        )

        assets.mkdir(parents=True, exist_ok=True)
        macos_shot = assets / "Screenshot 2026-11-28 at 9.30.00\u202fPM.png"
        macos_shot.write_bytes(b"png")
        subprocess.run(["git", "-C", str(repo), "add", str(macos_shot.relative_to(repo))], check=True)
        unicode_out = self.run_hook('git commit -m "docs: shot" -m "verification: none"', cwd=str(repo))
        self.assertEqual(unicode_out["hookSpecificOutput"]["permissionDecision"], "deny")
        self.assertIn(".github/pr-assets", unicode_out["hookSpecificOutput"]["permissionDecisionReason"])

    def test_allowed_types_scopes_and_verification_pass(self) -> None:
        """Allow Conventional Commit types, optional scopes, breaking markers, and trailers."""
        sub = Path(self.cwd) / "sub"
        sub.mkdir()
        (sub / "scoped.txt").write_text("chore(deps): update\n\nverification: check passed\n")

        for command in (
            'git commit -m "fix: guard" -m "verification: none (docs only)"',
            'git commit -m "fix(web): stop CPU spike" -m "verification: vitest passed"',
            'git commit -m "chore: bump deps" -m "verification: lockfile clean"',
            'git commit -m "perf(server): cache schema" -m "verification: bench 12ms -> 4ms"',
            'git commit -m "ci: cache uv" -m "verification: workflow validated"',
            'git commit -m "revert!: drop legacy flag" -m "verification: unit tests pass"',
            "git commit -m \"$(cat <<'EOF'\nfeat: add hook\n\nbody\n\nverification: 3 tests passed\nEOF\n)\"",
            "cat > msg.txt <<'EOF'\nfix: tidy\n\nverification: lint passed\nEOF\ngit commit -F msg.txt",
            "cat > redir.txt <<'EOF' 2>&1\nfix: tidy\n\nverification: lint passed\nEOF\ngit commit -F redir.txt",
            'GIT_AUTHOR_NAME=Alice git commit -m "fix: env prefix" -m "verification: ok"',
            "(cd sub && echo ok)\ncat > root.txt <<'EOF'\nfix: subshell pop\n\nverification: ok\nEOF\ngit commit -F root.txt",
            "sh -c 'cd sub && echo ok' && cat > root2.txt <<'EOF'\nfix: child shell cwd\n\nverification: ok\nEOF\ngit commit -F root2.txt",
            "git commit -m $'fix: ansi\\x2dc quote don\\'t break\\n\\nverification: ok'",
            "env VAR=1 command git --config-env user.name=U commit -m 'fix: wrapped' -m 'verification: ok'",
            'cat > "my msg.txt" <<\'EOF\'\nfix: tidy\n\nverification: lint passed\nEOF\ngit commit -F "my msg.txt"',
            "cd sub && git commit -F scoped.txt",
            "git -C sub commit -F scoped.txt",
            "bash <<'EOF'\ngit commit -m 'fix: tidy' -m 'verification: lint passed'\nEOF",
            "cat <<'EOF' | git commit -F -\nfix: tidy\n\nverification: lint passed\nEOF",
            "cat > ./msg.txt <<'EOF'\nfix: tidy\n\nverification: lint passed\nEOF\ngit commit -F msg.txt",
            '# don\'t forget to stage\ngit add . && git commit -m "fix: close #12" -m "verification: none (typo)"',
            "git commit --amend --no-edit",
            'git commit -m "fix: tidy" --trailer "verification=lint passed"',
            'git commit -m "fix: tidy" --trailer="verification: lint passed"',
            'git commit -m "fix: tidy" -m "verification: lint passed\nRef: #12"',
            'git commit -m "fix: mention flag" -m "-n" -m "verification: literal flag text allowed"',
            'git commit -m "fix: tidy" -m "verification: ok" -- --no-verify',
            'git commit -m "fix: mention trailer" -m "--trailer" --allow-empty -m "verification: ok"',
        ):
            with self.subTest(command=command):
                self.assertIsNone(self.run_hook(command))

    def test_other_heredocs_and_messages_are_not_the_commit_message(self) -> None:
        """Read only the message given to git commit, never file contents or other commands."""
        for command in (
            'cat > notes.md <<\'EOF\'\n# Notes\nEOF\ngit add notes.md && git commit -m "docs: add notes" -m "verification: none (docs)"',
            'cat > notes.md <<\'EOF\'\nrun it with -m "wip"\nEOF\ngit commit -m "docs: add notes" -m "verification: none (docs)"',
            'cat > notes.md <<\'EOF\' && git commit -m "docs: add notes" -m "verification: none (docs)"\n# Notes\nEOF',
            'git stash push -m "wip" && git commit -m "fix: tidy" -m "verification: none (typo)"',
            "python3 - <<'EOF'\ncases = ['a && git commit -m x']\nEOF",
            "cat > run.sh <<'EOF'\ngit commit -m 'wip: bump'\nEOF",
            f"git commit -F {'x' * 300}",
        ):
            with self.subTest(command=command):
                self.assertIsNone(self.run_hook(command))
        self.assertIsNone(self.run_hook(None))


if __name__ == "__main__":
    unittest.main()
