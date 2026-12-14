#!/usr/bin/env python3
"""Check portable cross-tool plugin sync and installed-version verification."""

from __future__ import annotations

import io
import json
import subprocess
import tempfile
import unittest
from antigravity import HOOK_ADAPTER
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

from sync_plugins import (
    MARKETPLACE,
    MARKETPLACE_REPO,
    ToolResult,
    expected_versions,
    run_sync,
    sync_antigravity_tool,
    sync_claude,
    sync_codex,
)
from sync_plugins import main as sync_main

_REAL_SUBPROCESS_RUN = subprocess.run


def _passthrough(args: list[str], **kwargs) -> subprocess.CompletedProcess:
    """Run non-mocked subprocess commands such as git with captured bytes output.

    Args:
        args (list[str]): Command and argument tokens to execute.
        **kwargs: Optional env, cwd, or input_bytes overrides for subprocess execution.

    Returns:
        (subprocess.CompletedProcess): Completed process with captured bytes output.
    """
    return _REAL_SUBPROCESS_RUN(
        args,
        check=True,
        capture_output=True,
        env=kwargs.get("env"),
        cwd=kwargs.get("cwd"),
        input=kwargs.get("input_bytes"),
    )


def _claude_mp_json(
    *,
    source: str = "github",
    repo: str = MARKETPLACE_REPO,
    path: str = "",
    install_location: str = "",
) -> bytes:
    """Build a mocked Claude Code marketplace list JSON payload.

    Args:
        source (str, optional): Claude marketplace source kind (github, git, directory, or file).
        repo (str, optional): GitHub slug or git URL when source is github or git.
        path (str, optional): Local filesystem path for directory or file sources.
        install_location (str, optional): Optional installLocation override path.

    Returns:
        (bytes): UTF-8 encoded JSON marketplace list payload.
    """
    entry: dict[str, str] = {"name": MARKETPLACE, "source": source}
    if source == "directory":
        entry["path"] = path
        entry["installLocation"] = install_location or path
    elif source == "file":
        entry["path"] = path
        if install_location:
            entry["installLocation"] = install_location
    elif source == "git":
        entry["url"] = repo
    else:
        entry["repo"] = repo
    return json.dumps([entry]).encode("utf-8")


def _codex_mp_json(*, source_type: str = "git", source: str | None = None, root: str = "/tmp/mp") -> bytes:
    """Build a mocked Codex CLI marketplace list JSON payload.

    Args:
        source_type (str, optional): Codex marketplace sourceType ("git" or "local").
        source (str | None, optional): Source URL or path, defaulting to the upstream git URL.
        root (str, optional): Mocked marketplace root directory.

    Returns:
        (bytes): UTF-8 encoded JSON marketplace object payload.
    """
    actual_source = source if source is not None else f"https://github.com/{MARKETPLACE_REPO}.git"
    return json.dumps(
        {
            "marketplaces": [
                {
                    "name": MARKETPLACE,
                    "root": root,
                    "marketplaceSource": {"sourceType": source_type, "source": actual_source},
                }
            ]
        }
    ).encode("utf-8")


def _commit_plugin_version(repo: Path, name: str, version: str) -> str:
    """Bump a single plugin version across all three manifests, commit, and return new SHA.

    Args:
        repo (Path): Git repository root containing plugins/ and .claude-plugin/.
        name (str): Plugin directory name to bump.
        version (str): New version string written across all three manifests.

    Returns:
        (str): Resulting HEAD commit SHA after committing the version bump.
    """
    for rel in (".claude-plugin/plugin.json", ".codex-plugin/plugin.json", ".antigravity-plugin/plugin.json"):
        path = repo / "plugins" / name / rel
        data = json.loads(path.read_text(encoding="utf-8"))
        data["version"] = version
        path.write_text(json.dumps(data), encoding="utf-8")
    claude_mp_path = repo / ".claude-plugin/marketplace.json"
    claude_mp = json.loads(claude_mp_path.read_text(encoding="utf-8"))
    for entry in claude_mp["plugins"]:
        if entry["name"] == name:
            entry["version"] = version
    claude_mp_path.write_text(json.dumps(claude_mp), encoding="utf-8")
    subprocess.run(["git", "-C", str(repo), "add", "-A"], check=True)
    subprocess.run(["git", "-C", str(repo), "commit", "-m", f"bump {name} {version}"], check=True, capture_output=True)
    return subprocess.check_output(["git", "-C", str(repo), "rev-parse", "HEAD"], text=True, encoding="utf-8").strip()


def _init_mock_repo(root: Path) -> Path:
    """Create a minimal Git repo with origin/main tracking two local and one external plugin.

    Args:
        root (Path): Empty temporary directory to host remote.git and repo/.

    Returns:
        (Path): Path to the initialized working checkout repo/.
    """
    remote = root / "remote.git"
    work = root / "repo"
    subprocess.run(["git", "init", "--bare", str(remote)], check=True, capture_output=True)
    subprocess.run(["git", "init", "-b", "main", str(work)], check=True, capture_output=True)
    subprocess.run(["git", "-C", str(work), "config", "user.email", "test@example.com"], check=True)
    subprocess.run(["git", "-C", str(work), "config", "user.name", "Test User"], check=True)
    subprocess.run(["git", "-C", str(work), "remote", "add", "origin", str(remote)], check=True)

    (work / ".claude-plugin").mkdir(parents=True)
    (work / ".agents/plugins").mkdir(parents=True)
    (work / ".gemini/config").mkdir(parents=True)
    (work / ".gemini/antigravity-cli").mkdir(parents=True)
    (work / ".github/scripts").mkdir(parents=True)
    (work / ".github/scripts/antigravity_hook.py").write_text(
        HOOK_ADAPTER.read_text(encoding="utf-8"), encoding="utf-8"
    )

    for name, version in (("alpha", "1.2.0"), ("beta", "2.0.0")):
        pdir = work / "plugins" / name
        for rel in (".claude-plugin", ".codex-plugin", ".antigravity-plugin", f"skills/{name}"):
            (pdir / rel).mkdir(parents=True)
        meta = {
            "name": name,
            "version": version,
            "description": f"{name} plugin",
            "author": {"name": "Test"},
            "license": "MIT",
        }
        (pdir / ".claude-plugin/plugin.json").write_text(json.dumps(meta), encoding="utf-8")
        (pdir / ".codex-plugin/plugin.json").write_text(json.dumps(meta), encoding="utf-8")
        (pdir / ".antigravity-plugin/plugin.json").write_text(json.dumps(meta), encoding="utf-8")
        (pdir / f"skills/{name}/SKILL.md").write_text(
            f"---\nname: {name}\ndescription: test\n---\n\nBody\n",
            encoding="utf-8",
        )

    (work / ".claude-plugin/marketplace.json").write_text(
        json.dumps(
            {
                "name": MARKETPLACE,
                "plugins": [
                    {"name": "alpha", "source": "./plugins/alpha", "version": "1.2.0"},
                    {"name": "beta", "source": "./plugins/beta", "version": "2.0.0"},
                    {
                        "name": "external-proxy",
                        "source": {"source": "git-subdir", "url": "https://example.com/ext.git", "path": "x"},
                        "version": "9.9.9",
                    },
                ],
            }
        ),
        encoding="utf-8",
    )
    (work / ".agents/plugins/marketplace.json").write_text(
        json.dumps(
            {
                "name": MARKETPLACE,
                "plugins": [
                    {"name": "alpha", "source": {"source": "local", "path": "./plugins/alpha"}},
                    {"name": "beta", "source": {"source": "local", "path": "./plugins/beta"}},
                ],
            }
        ),
        encoding="utf-8",
    )
    (work / ".gemini/config/config.json").write_text(
        json.dumps({"plugins": {"alpha": {"enabled": True}}}), encoding="utf-8"
    )
    (work / ".gemini/antigravity-cli/settings.json").write_text(json.dumps({"agentMode": "auto"}), encoding="utf-8")

    subprocess.run(["git", "-C", str(work), "add", "-A"], check=True)
    subprocess.run(["git", "-C", str(work), "commit", "-m", "init"], check=True, capture_output=True)
    subprocess.run(["git", "-C", str(work), "push", "-u", "origin", "main"], check=True, capture_output=True)
    subprocess.run(["git", "-C", str(work), "fetch", "origin", "main", "--quiet"], check=True)
    return work


class SyncPluginsTests(unittest.TestCase):
    """Verify cross-tool plugin sync, skip semantics, caching, and verification."""

    def test_missing_binaries_skip_cleanly_under_verify(self):
        """Skip tools whose CLI binaries are absent and succeed under verify."""
        with tempfile.TemporaryDirectory() as directory:
            repo = _init_mock_repo(Path(directory))
            with patch("sync_plugins.shutil.which", return_value=None):
                _, results = run_sync(repo, verify=True, fetch=False)
        self.assertEqual([r.status for r in results], ["skipped", "skipped", "skipped"])

    def test_expected_versions_excludes_external_marketplace_and_honors_tools_filter(self):
        """Exclude external entries and load catalogs only for the requested tools."""
        with tempfile.TemporaryDirectory() as directory:
            repo = _init_mock_repo(Path(directory))
            versions = expected_versions(repo, "origin/main")
            self.assertEqual(versions["claude"], {"alpha": "1.2.0", "beta": "2.0.0"})
            self.assertEqual(versions["codex"], {"alpha": "1.2.0", "beta": "2.0.0"})
            self.assertEqual(versions["antigravity"], {"alpha": "1.2.0", "beta": "2.0.0"})

            (repo / ".agents/plugins/marketplace.json").unlink()
            (repo / ".claude-plugin/marketplace.json").unlink()
            agy_only = expected_versions(repo, None, tools=("antigravity",))
            self.assertEqual(agy_only, {"antigravity": {"alpha": "1.2.0", "beta": "2.0.0"}})

    def test_unconfigured_marketplaces_skip_by_default_and_register_mode_specific_source(self):
        """Skip unconfigured marketplaces by default and register mode-specific sources with setup."""
        expected = {"alpha": "1.2.0"}
        with patch("sync_plugins.shutil.which", side_effect=lambda name: f"/bin/{name}"):
            with patch("sync_plugins._run_cmd") as run_cmd:
                run_cmd.side_effect = [
                    subprocess.CompletedProcess([], 0, stdout=b"[]"),
                    subprocess.CompletedProcess([], 0, stdout=b'{"marketplaces": []}'),
                ]
                claude_skip = sync_claude(expected)
                codex_skip = sync_codex(expected)
        self.assertEqual(claude_skip.status, "skipped")
        self.assertEqual(codex_skip.status, "skipped")

        calls: list[list[str]] = []

        def fake_setup(args, **kwargs):
            """Record commands invoked during marketplace registration."""
            calls.append(args)
            if args[1:4] == ["plugin", "marketplace", "list"]:
                if args[0].endswith("claude"):
                    return subprocess.CompletedProcess(args, 0, stdout=b"[]")
                return subprocess.CompletedProcess(args, 0, stdout=b'{"marketplaces": []}')
            if args[0].endswith("claude") and args[1:3] == ["plugin", "list"]:
                return subprocess.CompletedProcess(args, 0, stdout=b"[]")
            if args[0].endswith("codex") and args[1:3] == ["plugin", "list"]:
                return subprocess.CompletedProcess(args, 0, stdout=b'{"installed":[]}')
            return subprocess.CompletedProcess(args, 0, stdout=b"{}")

        with (
            patch("sync_plugins.shutil.which", side_effect=lambda name: f"/bin/{name}"),
            patch("sync_plugins._run_cmd", side_effect=fake_setup),
        ):
            sync_claude(expected, setup=True)
            sync_codex(expected, setup=True)
        self.assertIn(["/bin/claude", "plugin", "marketplace", "add", MARKETPLACE_REPO], calls)
        self.assertIn(["/bin/codex", "plugin", "marketplace", "add", MARKETPLACE_REPO, "--json"], calls)

        with tempfile.TemporaryDirectory() as directory:
            home = Path(directory) / "home"
            home.mkdir()
            local_repo = Path(directory) / "repo"
            local_repo.mkdir()
            calls.clear()
            with (
                patch("sync_plugins.shutil.which", side_effect=lambda name: f"/bin/{name}"),
                patch("sync_plugins._run_cmd", side_effect=fake_setup),
            ):
                sync_claude(expected, repo=local_repo, local=True, home=home, setup=True)
                sync_codex(expected, repo=local_repo, local=True, home=home, setup=True)
            self.assertIn(["/bin/claude", "plugin", "marketplace", "add", str(local_repo.resolve())], calls)
            self.assertIn(["/bin/codex", "plugin", "marketplace", "add", str(local_repo.resolve()), "--json"], calls)

    def test_claude_updates_lagging_scopes_and_ignores_missing_project_paths(self):
        """Update only lagging active scopes and ignore deleted project directories."""
        with tempfile.TemporaryDirectory() as directory:
            project_dir = Path(directory) / "proj"
            project_dir.mkdir()
            missing_dir = Path(directory) / "gone"
            expected = {"alpha": "1.2.0", "beta": "2.0.0"}
            before = [
                {"id": f"alpha@{MARKETPLACE}", "version": "1.1.0", "scope": "user"},
                {"id": f"alpha@{MARKETPLACE}", "version": "1.0.0", "scope": "project", "projectPath": str(project_dir)},
                {"id": f"beta@{MARKETPLACE}", "version": "2.0.0", "scope": "user"},
                {"id": f"beta@{MARKETPLACE}", "version": "1.0.0", "scope": "project", "projectPath": str(missing_dir)},
                {"id": f"external-proxy@{MARKETPLACE}", "version": "0.1.0", "scope": "user"},
            ]
            after = [
                {"id": f"alpha@{MARKETPLACE}", "version": "1.2.0", "scope": "user"},
                {"id": f"alpha@{MARKETPLACE}", "version": "1.2.0", "scope": "project", "projectPath": str(project_dir)},
                {"id": f"beta@{MARKETPLACE}", "version": "2.0.0", "scope": "user"},
                {"id": f"beta@{MARKETPLACE}", "version": "1.0.0", "scope": "project", "projectPath": str(missing_dir)},
                {"id": f"external-proxy@{MARKETPLACE}", "version": "0.1.0", "scope": "user"},
            ]
            snapshots = [before, after]
            updates: list[tuple[list[str], str | None]] = []

            def fake_run(args, **kwargs):
                """Simulate Claude marketplace update and per-scope plugin updates."""
                if args[1:4] == ["plugin", "marketplace", "list"]:
                    return subprocess.CompletedProcess(args, 0, stdout=_claude_mp_json())
                if args[1:3] == ["plugin", "list"]:
                    return subprocess.CompletedProcess(args, 0, stdout=json.dumps(snapshots.pop(0)).encode("utf-8"))
                if args[1:3] == ["plugin", "update"]:
                    updates.append((args, kwargs.get("cwd")))
                return subprocess.CompletedProcess(args, 0, stdout=b"")

            with (
                patch("sync_plugins.shutil.which", return_value="/bin/claude"),
                patch("sync_plugins._run_cmd", side_effect=fake_run),
            ):
                res = sync_claude(expected)

        self.assertEqual(res.status, "updated")
        self.assertEqual(res.drift, [])
        self.assertEqual(len(res.skipped), 1)
        self.assertEqual(
            updates,
            [
                (["/bin/claude", "plugin", "update", f"alpha@{MARKETPLACE}", "-s", "user", "-y"], None),
                (
                    ["/bin/claude", "plugin", "update", f"alpha@{MARKETPLACE}", "-s", "project", "-y"],
                    str(project_dir),
                ),
            ],
        )

    def test_claude_validates_source_even_under_verify_supports_file_source_and_reports_drift(self):
        """Reject mismatched sources under verify, allow valid file sources locally, and report missing drift."""
        expected = {"alpha": "1.2.0", "beta": "2.0.0"}
        calls: list[list[str]] = []

        def fake_dirty_match(args, **kwargs):
            """Simulate a current version coming from an unexpected dirty directory marketplace."""
            calls.append(args)
            if args[1:4] == ["plugin", "marketplace", "list"]:
                return subprocess.CompletedProcess(
                    args, 0, stdout=_claude_mp_json(source="directory", path="/tmp/dirty-clone")
                )
            if args[1:3] == ["plugin", "list"]:
                return subprocess.CompletedProcess(
                    args,
                    0,
                    stdout=json.dumps([{"id": f"alpha@{MARKETPLACE}", "version": "1.2.0", "scope": "user"}]).encode(
                        "utf-8"
                    ),
                )
            return subprocess.CompletedProcess(args, 0, stdout=b"")

        with (
            patch("sync_plugins.shutil.which", return_value="/bin/claude"),
            patch("sync_plugins._run_cmd", side_effect=fake_dirty_match),
        ):
            verify_err = sync_claude(expected, verify=True, local=False)
            sync_err = sync_claude(expected, local=False)

        self.assertEqual(verify_err.status, "error")
        self.assertEqual(sync_err.status, "error")
        self.assertFalse(
            any(cmd[1:3] == ["plugin", "update"] or cmd[1:4] == ["plugin", "marketplace", "update"] for cmd in calls)
        )

        with tempfile.TemporaryDirectory() as directory:
            local_repo = Path(directory) / "repo"
            (local_repo / ".claude-plugin").mkdir(parents=True)
            catalog = local_repo / ".claude-plugin/marketplace.json"
            catalog.write_text("{}", encoding="utf-8")

            def fake_file_source(args, **kwargs):
                """Simulate Claude file marketplace pointing directly at the checkout catalog."""
                if args[1:4] == ["plugin", "marketplace", "list"]:
                    return subprocess.CompletedProcess(
                        args,
                        0,
                        stdout=_claude_mp_json(
                            source="file",
                            path=str(catalog),
                            install_location=str(local_repo),
                        ),
                    )
                if args[1:3] == ["plugin", "list"]:
                    return subprocess.CompletedProcess(
                        args,
                        0,
                        stdout=json.dumps([{"id": f"alpha@{MARKETPLACE}", "version": "1.2.0", "scope": "user"}]).encode(
                            "utf-8"
                        ),
                    )
                return subprocess.CompletedProcess(args, 0, stdout=b"")

            with (
                patch("sync_plugins.shutil.which", return_value="/bin/claude"),
                patch("sync_plugins._run_cmd", side_effect=fake_file_source),
            ):
                self.assertEqual(sync_claude(expected, repo=local_repo, local=False, verify=True).status, "error")
                self.assertEqual(sync_claude(expected, repo=local_repo, local=True, verify=True).status, "ok")

            snapshots = [
                [
                    {"id": f"alpha@{MARKETPLACE}", "version": "1.1.0", "scope": "user"},
                    {"id": f"beta@{MARKETPLACE}", "version": "2.0.0", "scope": "user"},
                ],
                [
                    {"id": f"alpha@{MARKETPLACE}", "version": "9.9.9", "scope": "user"},
                ],
            ]

            def fake_local(args, **kwargs):
                """Simulate an update installing an unexpected version and losing another plugin."""
                if args[1:4] == ["plugin", "marketplace", "list"]:
                    return subprocess.CompletedProcess(
                        args, 0, stdout=_claude_mp_json(source="directory", path=str(local_repo))
                    )
                if args[1:3] == ["plugin", "list"]:
                    return subprocess.CompletedProcess(args, 0, stdout=json.dumps(snapshots.pop(0)).encode("utf-8"))
                return subprocess.CompletedProcess(args, 0, stdout=b"")

            with (
                patch("sync_plugins.shutil.which", return_value="/bin/claude"),
                patch("sync_plugins._run_cmd", side_effect=fake_local),
            ):
                drift_res = sync_claude(expected, repo=local_repo, local=True)

        self.assertEqual(drift_res.status, "drift")
        self.assertEqual(drift_res.updated, [f"alpha@{MARKETPLACE}[user]=9.9.9"])
        self.assertIn(f"beta@{MARKETPLACE}[user]=missing (want 2.0.0)", drift_res.drift)
        self.assertIn(f"alpha@{MARKETPLACE}[user]=9.9.9 (want 1.2.0)", drift_res.drift)

    def test_codex_updates_only_lagging_installed_plugins(self):
        """Upgrade Codex marketplace and reinstall only plugins that still lag afterward."""
        expected = {"alpha": "1.2.0", "beta": "2.0.0"}
        snapshots = [
            {"installed": [{"name": "alpha", "version": "1.1.0"}, {"name": "beta", "version": "2.0.0"}]},
            {"installed": [{"name": "alpha", "version": "1.1.0"}, {"name": "beta", "version": "2.0.0"}]},
            {"installed": [{"name": "alpha", "version": "1.2.0"}, {"name": "beta", "version": "2.0.0"}]},
        ]
        adds: list[list[str]] = []

        def fake_run(args, **kwargs):
            """Simulate Codex marketplace upgrade and plugin re-add."""
            if args[1:4] == ["plugin", "marketplace", "list"]:
                return subprocess.CompletedProcess(args, 0, stdout=_codex_mp_json())
            if args[1:4] == ["plugin", "marketplace", "upgrade"]:
                return subprocess.CompletedProcess(args, 0, stdout=b'{"errors": []}')
            if args[1:3] == ["plugin", "list"]:
                return subprocess.CompletedProcess(args, 0, stdout=json.dumps(snapshots.pop(0)).encode("utf-8"))
            if args[1:3] == ["plugin", "add"]:
                adds.append(args)
            return subprocess.CompletedProcess(args, 0, stdout=b"{}")

        with (
            patch("sync_plugins.shutil.which", return_value="/bin/codex"),
            patch("sync_plugins._run_cmd", side_effect=fake_run),
        ):
            res = sync_codex(expected)

        self.assertEqual(res.status, "updated")
        self.assertEqual(adds, [["/bin/codex", "plugin", "add", f"alpha@{MARKETPLACE}", "--json"]])

    def test_codex_profile_setup_local_marketplace_git_upgrade_and_missing_drift(self):
        """Handle missing CODEX_HOME, verify-time source checks, local marketplaces, and missing drift."""
        expected = {"alpha": "1.2.0", "beta": "2.0.0"}
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            fresh_home = root / "fresh-home"
            fresh_home.mkdir()
            with patch("sync_plugins.shutil.which", return_value="/bin/codex"):
                skip_res = sync_codex(expected, home=fresh_home, setup=False)
            self.assertEqual(skip_res.status, "skipped")
            self.assertFalse((fresh_home / ".codex").exists())

            setup_calls: list[list[str]] = []

            def fake_setup(args, **kwargs):
                """Simulate setup against a freshly initialized .codex directory."""
                setup_calls.append(args)
                if args[1:4] == ["plugin", "marketplace", "list"]:
                    return subprocess.CompletedProcess(args, 0, stdout=b'{"marketplaces": []}')
                if args[1:3] == ["plugin", "list"]:
                    return subprocess.CompletedProcess(args, 0, stdout=b'{"installed": []}')
                return subprocess.CompletedProcess(args, 0, stdout=b"{}")

            with (
                patch("sync_plugins.shutil.which", return_value="/bin/codex"),
                patch("sync_plugins._run_cmd", side_effect=fake_setup),
            ):
                setup_res = sync_codex(expected, home=fresh_home, setup=True)
            self.assertEqual(setup_res.status, "skipped")
            self.assertTrue((fresh_home / ".codex").is_dir())
            self.assertIn(["/bin/codex", "plugin", "marketplace", "add", MARKETPLACE_REPO, "--json"], setup_calls)

            local_repo = root / "local-repo"
            local_repo.mkdir()
            local_calls: list[list[str]] = []
            local_snapshots = [
                {"installed": [{"name": "alpha", "version": "1.2.0"}]},
                {"installed": [{"name": "alpha", "version": "1.1.0"}]},
                {"installed": [{"name": "alpha", "version": "1.2.0"}]},
            ]

            def fake_local(args, **kwargs):
                """Simulate local Codex marketplace without calling git-only upgrade."""
                local_calls.append(args)
                if args[1:4] == ["plugin", "marketplace", "list"]:
                    return subprocess.CompletedProcess(
                        args,
                        0,
                        stdout=_codex_mp_json(source_type="local", source=str(local_repo), root=str(local_repo)),
                    )
                if args[1:3] == ["plugin", "list"]:
                    return subprocess.CompletedProcess(
                        args, 0, stdout=json.dumps(local_snapshots.pop(0)).encode("utf-8")
                    )
                return subprocess.CompletedProcess(args, 0, stdout=b"{}")

            with (
                patch("sync_plugins.shutil.which", return_value="/bin/codex"),
                patch("sync_plugins._run_cmd", side_effect=fake_local),
            ):
                local_verify_err = sync_codex(expected, home=fresh_home, repo=local_repo, local=False, verify=True)
                local_ok = sync_codex(expected, home=fresh_home, repo=local_repo, local=True)

            self.assertEqual(local_verify_err.status, "error")
            self.assertEqual(local_ok.status, "updated")
            self.assertFalse(any(cmd[1:4] == ["plugin", "marketplace", "upgrade"] for cmd in local_calls))
            self.assertIn(["/bin/codex", "plugin", "add", f"alpha@{MARKETPLACE}", "--json"], local_calls)

            git_calls: list[list[str]] = []
            git_snapshots = [
                {"installed": [{"name": "alpha", "version": "1.1.0"}, {"name": "beta", "version": "2.0.0"}]},
                {"installed": [{"name": "alpha", "version": "1.2.0"}]},
            ]

            def fake_git_upgrade(args, **kwargs):
                """Simulate marketplace upgrade updating alpha directly while beta vanishes."""
                git_calls.append(args)
                if args[1:4] == ["plugin", "marketplace", "list"]:
                    return subprocess.CompletedProcess(args, 0, stdout=_codex_mp_json())
                if args[1:4] == ["plugin", "marketplace", "upgrade"]:
                    return subprocess.CompletedProcess(args, 0, stdout=b'{"errors": []}')
                if args[1:3] == ["plugin", "list"]:
                    return subprocess.CompletedProcess(args, 0, stdout=json.dumps(git_snapshots.pop(0)).encode("utf-8"))
                return subprocess.CompletedProcess(args, 0, stdout=b"{}")

            with (
                patch("sync_plugins.shutil.which", return_value="/bin/codex"),
                patch("sync_plugins._run_cmd", side_effect=fake_git_upgrade),
            ):
                git_res = sync_codex(expected, home=fresh_home)

            self.assertEqual(git_res.status, "drift")
            self.assertEqual(git_res.updated, ["alpha=1.2.0"])
            self.assertEqual(git_res.drift, ["beta=missing (want 2.0.0)"])
            self.assertFalse(any(cmd[1:3] == ["plugin", "add"] for cmd in git_calls))

    def test_refuses_remote_mutation_when_not_tracking_live_origin_main(self):
        """Refuse Claude and Codex mutations against non-main or unfetched refs while verify stays allowed."""
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            repo = _init_mock_repo(root)
            old_sha = subprocess.check_output(
                ["git", "-C", str(repo), "rev-parse", "HEAD"], text=True, encoding="utf-8"
            ).strip()
            _commit_plugin_version(repo, "alpha", "1.3.0")
            subprocess.run(["git", "-C", str(repo), "push", "origin", "main"], check=True, capture_output=True)
            mutating_calls: list[list[str]] = []

            def fake_cli(args, **kwargs):
                """Record CLI invocations while verifying no remote mutation executes."""
                if args[0] == "git":
                    return _passthrough(args, **kwargs)
                mutating_calls.append(args)
                if args[0].endswith("claude") and args[1:4] == ["plugin", "marketplace", "list"]:
                    return subprocess.CompletedProcess(
                        args, 0, stdout=_claude_mp_json(source="git", repo=str(root / "remote.git"))
                    )
                if args[0].endswith("claude") and args[1:3] == ["plugin", "list"]:
                    return subprocess.CompletedProcess(
                        args,
                        0,
                        stdout=json.dumps([{"id": f"alpha@{MARKETPLACE}", "version": "1.1.0", "scope": "user"}]).encode(
                            "utf-8"
                        ),
                    )
                if args[0].endswith("codex") and args[1:4] == ["plugin", "marketplace", "list"]:
                    return subprocess.CompletedProcess(args, 0, stdout=_codex_mp_json(source=str(root / "remote.git")))
                if args[0].endswith("codex") and args[1:3] == ["plugin", "list"]:
                    return subprocess.CompletedProcess(
                        args,
                        0,
                        stdout=json.dumps({"installed": [{"name": "alpha", "version": "1.1.0"}]}).encode("utf-8"),
                    )
                raise AssertionError(f"unexpected mutating CLI call: {args}")

            with (
                patch("sync_plugins.shutil.which", side_effect=lambda n: f"/bin/{n}" if n != "agy" else None),
                patch("sync_plugins._run_cmd", side_effect=fake_cli),
            ):
                _, ref_err = run_sync(repo, ref=old_sha, tools=("claude", "codex"))
                _, no_fetch_err = run_sync(repo, tools=("claude", "codex"), fetch=False)
                _, verify_ok = run_sync(repo, ref=old_sha, tools=("claude", "codex"), verify=True)

            self.assertEqual([r.status for r in ref_err], ["error", "error"])
            self.assertEqual([r.status for r in no_fetch_err], ["error", "error"])
            self.assertEqual([r.status for r in verify_ok], ["drift", "drift"])
            self.assertFalse(
                any(
                    cmd[1:3] in (["plugin", "update"], ["plugin", "add"])
                    or cmd[1:4] in (["plugin", "marketplace", "update"], ["plugin", "marketplace", "upgrade"])
                    for cmd in mutating_calls
                )
            )

            with (
                patch("sync_plugins.shutil.which", return_value="/bin/claude"),
                patch(
                    "sync_plugins._run_cmd",
                    side_effect=lambda args, **kw: (
                        _passthrough(args, **kw)
                        if args[0] == "git"
                        else (
                            subprocess.CompletedProcess(args, 0, stdout=_claude_mp_json())
                            if args[1:4] == ["plugin", "marketplace", "list"]
                            else subprocess.CompletedProcess(
                                args,
                                0,
                                stdout=json.dumps(
                                    [{"id": f"alpha@{MARKETPLACE}", "version": "1.3.0", "scope": "user"}]
                                ).encode("utf-8"),
                            )
                        )
                    ),
                ),
            ):
                _, fork_err = run_sync(repo, tools=("claude",), verify=True)
            self.assertEqual(fork_err[0].status, "error")

    def test_skips_redundant_refreshes_and_post_install_agy_poll(self):
        """Skip marketplace refresh when nothing lags and skip second agy poll when current."""
        expected = {"alpha": "1.2.0"}
        claude_calls: list[list[str]] = []
        codex_calls: list[list[str]] = []

        def fake_claude(args, **kwargs):
            """Serve matching Claude plugin state and fail on marketplace update."""
            claude_calls.append(args)
            if args[1:4] == ["plugin", "marketplace", "list"]:
                return subprocess.CompletedProcess(args, 0, stdout=_claude_mp_json())
            if args[1:3] == ["plugin", "list"]:
                return subprocess.CompletedProcess(
                    args,
                    0,
                    stdout=json.dumps([{"id": f"alpha@{MARKETPLACE}", "version": "1.2.0", "scope": "user"}]).encode(
                        "utf-8"
                    ),
                )
            raise AssertionError(f"unexpected claude command: {args}")

        def fake_codex(args, **kwargs):
            """Serve matching Codex plugin state and fail on marketplace upgrade."""
            codex_calls.append(args)
            if args[1:4] == ["plugin", "marketplace", "list"]:
                return subprocess.CompletedProcess(args, 0, stdout=_codex_mp_json())
            if args[1:3] == ["plugin", "list"]:
                return subprocess.CompletedProcess(
                    args,
                    0,
                    stdout=json.dumps({"installed": [{"name": "alpha", "version": "1.2.0"}]}).encode("utf-8"),
                )
            raise AssertionError(f"unexpected codex command: {args}")

        with (
            patch("sync_plugins.shutil.which", side_effect=lambda name: f"/bin/{name}"),
            patch("sync_plugins._run_cmd", side_effect=fake_claude),
        ):
            self.assertEqual(sync_claude(expected).status, "ok")

        with (
            patch("sync_plugins.shutil.which", side_effect=lambda name: f"/bin/{name}"),
            patch("sync_plugins._run_cmd", side_effect=fake_codex),
        ):
            self.assertEqual(sync_codex(expected).status, "ok")

        self.assertFalse(any(cmd[1:4] == ["plugin", "marketplace", "update"] for cmd in claude_calls))
        self.assertFalse(any(cmd[1:4] == ["plugin", "marketplace", "upgrade"] for cmd in codex_calls))

        with tempfile.TemporaryDirectory() as directory:
            repo = _init_mock_repo(Path(directory))
            with (
                patch("sync_plugins.shutil.which", return_value="/bin/agy"),
                patch(
                    "sync_plugins.installed_agy_plugins",
                    return_value={"alpha": {"name": "alpha", "version": "1.2.0"}},
                ) as agy_mock,
            ):
                agy_res = sync_antigravity_tool(repo, "origin/main", expected)
            self.assertEqual(agy_res.status, "ok")
            self.assertEqual(agy_mock.call_count, 1)

    def test_antigravity_reads_origin_main_over_dirty_tree_and_updates_lagging(self):
        """Install only lagging Antigravity bundles from git ref while ignoring dirty local edits."""
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            repo = _init_mock_repo(root)
            home = root / "home"
            (repo / "plugins/alpha/.antigravity-plugin/plugin.json").write_text(
                json.dumps({"name": "alpha", "version": "9.9.9"}),
                encoding="utf-8",
            )
            snapshots = [
                {"alpha": {"name": "alpha", "version": "1.1.0"}, "beta": {"name": "beta", "version": "2.0.0"}},
                {"alpha": {"name": "alpha", "version": "1.2.0"}, "beta": {"name": "beta", "version": "2.0.0"}},
            ]
            installed_bundles: list[tuple[str, str]] = []

            def fake_install(args, **kwargs):
                """Inspect bundle version packaged from origin/main instead of the dirty tree."""
                if args[1:3] == ["plugin", "install"]:
                    bundle = Path(args[3])
                    manifest = json.loads((bundle / "plugin.json").read_text(encoding="utf-8"))
                    installed_bundles.append((manifest["name"], manifest["version"]))
                    return subprocess.CompletedProcess(args, 0, stdout=b"")
                return _REAL_SUBPROCESS_RUN(args, **kwargs)

            versions = expected_versions(repo, "origin/main")
            with (
                patch("sync_plugins.shutil.which", return_value="/bin/agy"),
                patch("sync_plugins.installed_agy_plugins", side_effect=lambda env: snapshots.pop(0)),
                patch("antigravity.subprocess.run", side_effect=fake_install),
            ):
                res = sync_antigravity_tool(repo, "origin/main", versions["antigravity"], home=home)

            self.assertEqual(res.status, "updated")
            self.assertEqual(installed_bundles, [("alpha", "1.2.0")])

            preset_snapshots = [
                {},
                {"alpha": {"name": "alpha", "version": "1.2.0"}},
            ]
            preset_bundles: list[str] = []

            def fake_preset(args, **kwargs):
                """Record preset installs while letting git archive run normally."""
                if args[1:3] == ["plugin", "install"]:
                    preset_bundles.append(Path(args[3]).name)
                    return subprocess.CompletedProcess(args, 0, stdout=b"")
                return _REAL_SUBPROCESS_RUN(args, **kwargs)

            with (
                patch("sync_plugins.shutil.which", return_value="/bin/agy"),
                patch("sync_plugins.installed_agy_plugins", side_effect=lambda env: preset_snapshots.pop(0)),
                patch("antigravity.subprocess.run", side_effect=fake_preset),
            ):
                preset_res = sync_antigravity_tool(
                    repo, "origin/main", versions["antigravity"], home=home, sync_preset=True
                )

            self.assertEqual(preset_res.status, "updated")
            self.assertEqual(preset_bundles, ["alpha"])
            self.assertTrue((home / ".gemini/config/config.json").is_file())
            self.assertTrue((home / ".gemini/antigravity-cli/settings.json").is_file())

    def test_if_changed_bypasses_shortcut_for_setup_and_sync_preset_and_reuses_clean_results(self):
        """Bypass cache for setup or preset flags and reuse clean results on partial drift."""
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            repo = _init_mock_repo(root)
            home = root / "home"
            home.mkdir()
            state_file = root / "state/sync.json"
            state_file.parent.mkdir(parents=True)
            head_sha = subprocess.check_output(
                ["git", "-C", str(repo), "rev-parse", "origin/main"], text=True, encoding="utf-8"
            ).strip()
            state_file.write_text(
                json.dumps({"sha": head_sha, "tools": ["claude", "antigravity"]}),
                encoding="utf-8",
            )

            claude_calls: list[list[str]] = []

            def fake_claude_setup(args, **kwargs):
                """Simulate missing marketplace on cached SHA when setup=True."""
                claude_calls.append(args)
                if args[1:4] == ["plugin", "marketplace", "list"]:
                    return subprocess.CompletedProcess(args, 0, stdout=b"[]")
                if args[1:3] == ["plugin", "list"]:
                    return subprocess.CompletedProcess(args, 0, stdout=b"[]")
                if args[0] == "git":
                    return _passthrough(args, **kwargs)
                return subprocess.CompletedProcess(args, 0, stdout=b"")

            with (
                patch("sync_plugins.shutil.which", side_effect=lambda n: f"/bin/{n}" if n == "claude" else None),
                patch("sync_plugins._run_cmd", side_effect=fake_claude_setup),
            ):
                run_sync(repo, tools=("claude",), home=home, setup=True, if_changed=True, state_file=state_file)
            self.assertIn(["/bin/claude", "plugin", "marketplace", "add", MARKETPLACE_REPO], claude_calls)

            with (
                patch("sync_plugins.shutil.which", side_effect=lambda n: f"/bin/{n}" if n == "agy" else None),
                patch(
                    "sync_plugins.installed_agy_plugins",
                    return_value={"alpha": {"name": "alpha", "version": "1.2.0"}},
                ),
            ):
                run_sync(
                    repo, tools=("antigravity",), home=home, sync_preset=True, if_changed=True, state_file=state_file
                )
            self.assertTrue((home / ".gemini/config/config.json").is_file())
            self.assertTrue((home / ".gemini/antigravity-cli/settings.json").is_file())

            claude_calls.clear()
            agy_states = [
                {"alpha": {"name": "alpha", "version": "1.0.0"}},
                {"alpha": {"name": "alpha", "version": "1.2.0"}},
            ]

            def fake_partial_drift(args, **kwargs):
                """Keep Claude clean while Antigravity is updated in a second pass."""
                if args[1:3] == ["plugin", "install"]:
                    return subprocess.CompletedProcess(args, 0, stdout=b"")
                return _REAL_SUBPROCESS_RUN(args, **kwargs)

            def fake_claude_clean(args, **kwargs):
                """Return clean state for Claude once during single-pass if-changed sync."""
                claude_calls.append(args)
                if args[1:4] == ["plugin", "marketplace", "list"]:
                    return subprocess.CompletedProcess(
                        args, 0, stdout=_claude_mp_json(source="git", repo=str(root / "remote.git"))
                    )
                if args[1:3] == ["plugin", "list"]:
                    return subprocess.CompletedProcess(
                        args,
                        0,
                        stdout=json.dumps([{"id": f"alpha@{MARKETPLACE}", "version": "1.2.0", "scope": "user"}]).encode(
                            "utf-8"
                        ),
                    )
                if args[0] == "git":
                    return _passthrough(args, **kwargs)
                raise AssertionError(f"unexpected claude call: {args}")

            with (
                patch("sync_plugins.shutil.which", side_effect=lambda n: f"/bin/{n}" if n != "codex" else None),
                patch("sync_plugins._run_cmd", side_effect=fake_claude_clean),
                patch("sync_plugins.installed_agy_plugins", side_effect=lambda env: agy_states.pop(0)),
                patch("antigravity.subprocess.run", side_effect=fake_partial_drift),
                patch("sync_plugins.resolve_ref") as resolve_mock,
            ):
                partial_sha, partial_res = run_sync(
                    repo,
                    tools=("claude", "antigravity"),
                    home=home,
                    if_changed=True,
                    state_file=state_file,
                )

            self.assertEqual(partial_sha, head_sha)
            self.assertEqual([r.status for r in partial_res], ["ok", "updated"])
            self.assertEqual(
                sum(1 for cmd in claude_calls if cmd[1:3] == ["plugin", "list"]),
                1,
            )
            resolve_mock.assert_not_called()

    def test_verify_fetches_fetch_head_even_when_refspec_excludes_main(self):
        """Fetch updated commits into FETCH_HEAD during --verify even with a restricted refspec."""
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            repo = _init_mock_repo(root)
            subprocess.run(
                [
                    "git",
                    "-C",
                    str(repo),
                    "config",
                    "remote.origin.fetch",
                    "+refs/heads/other:refs/remotes/origin/other",
                ],
                check=True,
            )
            upstream = root / "upstream"
            subprocess.run(
                ["git", "clone", "-b", "main", str(root / "remote.git"), str(upstream)],
                check=True,
                capture_output=True,
            )
            subprocess.run(["git", "-C", str(upstream), "config", "user.email", "test@example.com"], check=True)
            subprocess.run(["git", "-C", str(upstream), "config", "user.name", "Test User"], check=True)
            _commit_plugin_version(upstream, "alpha", "1.3.0")
            subprocess.run(["git", "-C", str(upstream), "push", "origin", "main"], check=True, capture_output=True)

            with (
                patch("sync_plugins.shutil.which", side_effect=lambda n: f"/bin/{n}" if n == "agy" else None),
                patch(
                    "sync_plugins.installed_agy_plugins",
                    return_value={"alpha": {"name": "alpha", "version": "1.2.0"}},
                ),
            ):
                _, no_fetch_results = run_sync(repo, tools=("antigravity",), verify=True, fetch=False)
                self.assertEqual(no_fetch_results[0].status, "ok")

                _, fetch_results = run_sync(repo, tools=("antigravity",), verify=True, fetch=True)
                self.assertEqual(fetch_results[0].status, "drift")
                self.assertEqual(fetch_results[0].drift, ["alpha=1.2.0 (want 1.3.0)"])

    def test_verify_flags_drift_corrupt_state_and_cp1252_console_output(self):
        """Handle drift, corrupt or null state files, and non-CP1252 console diagnostics cleanly."""
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            repo = _init_mock_repo(root)
            state_file = root / "state/sync.json"
            head_sha = subprocess.check_output(
                ["git", "-C", str(repo), "rev-parse", "origin/main"], text=True, encoding="utf-8"
            ).strip()

            state_file.parent.mkdir(parents=True)
            state_file.write_text("{", encoding="utf-8")

            with (
                patch("sync_plugins.shutil.which", side_effect=lambda n: f"/bin/{n}" if n == "agy" else None),
                patch(
                    "sync_plugins.installed_agy_plugins",
                    return_value={"alpha": {"name": "alpha", "version": "1.0.0"}},
                ),
                patch(
                    "sys.argv",
                    [
                        "sync_plugins.py",
                        "--repo",
                        str(repo),
                        "--verify",
                        "--no-fetch",
                        "--state-file",
                        str(state_file),
                        "--json",
                    ],
                ),
                redirect_stdout(io.StringIO()) as out,
            ):
                exit_code = sync_main()
            self.assertEqual(exit_code, 1)
            payload = json.loads(out.getvalue())
            self.assertFalse(payload["ok"])
            self.assertEqual(payload["tools"][2]["status"], "drift")

            state_file.write_text("null", encoding="utf-8")
            with (
                patch("sync_plugins.shutil.which", side_effect=lambda n: f"/bin/{n}" if n == "agy" else None),
                patch(
                    "sync_plugins.installed_agy_plugins",
                    return_value={"alpha": {"name": "alpha", "version": "1.2.0"}},
                ),
            ):
                sha_null, res_null = run_sync(repo, tools=("antigravity",), if_changed=True, state_file=state_file)
            self.assertEqual(sha_null, head_sha)
            self.assertEqual(res_null[0].status, "ok")
            self.assertEqual(
                json.loads(state_file.read_text(encoding="utf-8")),
                {"sha": head_sha, "tools": ["antigravity"]},
            )

            with (
                patch("sync_plugins.shutil.which", side_effect=lambda n: f"/bin/{n}" if n == "agy" else None),
                patch(
                    "sync_plugins.installed_agy_plugins",
                    return_value={"alpha": {"name": "alpha", "version": "1.2.0"}},
                ),
                patch("sync_plugins.resolve_ref") as resolve_mock,
            ):
                sha, results = run_sync(
                    repo,
                    tools=("antigravity",),
                    if_changed=True,
                    state_file=state_file,
                )
            self.assertEqual(sha, head_sha)
            self.assertEqual(results[0].status, "ok")
            self.assertIn("unchanged", results[0].detail)
            resolve_mock.assert_not_called()

            state_file.write_text(json.dumps({"sha": "0" * 40, "tools": ["claude", "antigravity"]}), encoding="utf-8")
            agy_states = [
                {"alpha": {"name": "alpha", "version": "1.0.0"}},
                {"alpha": {"name": "alpha", "version": "1.2.0"}},
            ]

            def fake_update(args, **kwargs):
                """Intercept agy plugin install while running other subprocess calls normally."""
                if args[1:3] == ["plugin", "install"]:
                    return subprocess.CompletedProcess(args, 0, stdout=b"")
                return _REAL_SUBPROCESS_RUN(args, **kwargs)

            with (
                patch("sync_plugins.shutil.which", side_effect=lambda n: f"/bin/{n}" if n == "agy" else None),
                patch("sync_plugins.installed_agy_plugins", side_effect=lambda env: agy_states.pop(0)),
                patch("antigravity.subprocess.run", side_effect=fake_update),
            ):
                sha2, results2 = run_sync(
                    repo,
                    tools=("antigravity",),
                    if_changed=True,
                    state_file=state_file,
                )
            self.assertEqual(sha2, head_sha)
            self.assertEqual(results2[0].status, "updated")
            self.assertEqual(
                json.loads(state_file.read_text(encoding="utf-8")),
                {"sha": head_sha, "tools": ["antigravity"]},
            )

            raw_buf = io.BytesIO()
            cp1252_out = io.TextIOWrapper(raw_buf, encoding="cp1252")
            with (
                patch(
                    "sync_plugins.run_sync",
                    return_value=(head_sha, [ToolResult("claude", "error", detail="bad path T\u00fcrk\u00e7e \u011f")]),
                ),
                patch("sys.argv", ["sync_plugins.py", "--repo", str(repo), "--tools", "claude"]),
                redirect_stdout(cp1252_out),
            ):
                cp1252_exit = sync_main()
                cp1252_out.flush()
            self.assertEqual(cp1252_exit, 1)
            self.assertIn("claude: error", raw_buf.getvalue().decode("cp1252"))


if __name__ == "__main__":
    unittest.main()
