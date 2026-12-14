#!/usr/bin/env python3
"""Verify cross-tool plugin update behavior across Claude Code, Codex CLI, Cursor, and Antigravity CLI."""

from __future__ import annotations

import io
import json
import subprocess
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

import sync_plugins
from sync_plugins import (
    MARKETPLACE,
    main,
    update_antigravity,
    update_claude,
    update_codex,
    update_cursor,
)


class SyncPluginsTests(unittest.TestCase):
    """Verify plugin update delegation, skip paths, provenance checks, error handling, and dry-run mode."""

    def test_missing_binaries_skip_cleanly(self):
        """Skip all missing CLIs and exit zero."""
        with (
            patch("sync_plugins.shutil.which", return_value=None),
            patch("sys.argv", ["sync_plugins.py"]),
            redirect_stdout(io.StringIO()) as out,
        ):
            code = main()
        self.assertEqual(code, 0)
        for tool in ("claude", "codex", "cursor", "antigravity"):
            self.assertIn(f"{tool}: skipped", out.getvalue())

    def test_unconfigured_and_local_marketplaces_skip(self):
        """Skip missing Claude/Codex marketplaces and local Codex marketplaces."""
        with (
            patch("sync_plugins.shutil.which", side_effect=lambda name: f"/bin/{name}"),
            patch(
                "sync_plugins._run",
                side_effect=[
                    subprocess.CompletedProcess([], 0, stdout="[]"),
                    subprocess.CompletedProcess([], 0, stdout='{"marketplaces": []}'),
                    subprocess.CompletedProcess(
                        [],
                        0,
                        stdout=json.dumps(
                            {
                                "marketplaces": [
                                    {
                                        "name": MARKETPLACE,
                                        "marketplaceSource": {"sourceType": "local", "source": "/tmp/local"},
                                    }
                                ]
                            }
                        ),
                    ),
                ],
            ),
        ):
            self.assertIn("not configured", update_claude())
            self.assertIn("not configured", update_codex())
            self.assertIn("local marketplace", update_codex())

    def test_claude_updates_only_lagging_active_local_entries_and_requires_catalog(self):
        """Filter external and missing-project entries, label cached dry-runs, and fail on missing catalog."""
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            mp_dir = root / "mp"
            (mp_dir / ".claude-plugin").mkdir(parents=True)
            catalog_path = mp_dir / ".claude-plugin/marketplace.json"
            catalog_path.write_text(
                json.dumps(
                    {
                        "plugins": [
                            {"name": "alpha", "source": "./plugins/alpha", "version": "1.2.0"},
                            {"name": "beta", "source": "./plugins/beta", "version": "2.0.0"},
                            {"name": "ext", "source": {"source": "git-subdir"}, "version": "9.9.9"},
                        ]
                    }
                ),
                encoding="utf-8",
            )
            proj_dir = root / "proj"
            proj_dir.mkdir()
            gone_dir = root / "gone"

            installed = [
                {"id": f"alpha@{MARKETPLACE}", "version": "1.1.0", "scope": "user"},
                {"id": f"alpha@{MARKETPLACE}", "version": "1.0.0", "scope": "project", "projectPath": str(proj_dir)},
                {"id": f"beta@{MARKETPLACE}", "version": "2.0.0", "scope": "user"},
                {"id": f"beta@{MARKETPLACE}", "version": "1.0.0", "scope": "project", "projectPath": str(gone_dir)},
                {"id": f"ext@{MARKETPLACE}", "version": "0.1.0", "scope": "user"},
            ]
            calls: list[tuple[list[str], str | None]] = []

            def fake_run(args, **kwargs):
                """Serve mocked Claude marketplace/plugin JSON and record update commands."""
                calls.append((args, kwargs.get("cwd")))
                if args[1:4] == ["plugin", "marketplace", "list"]:
                    return subprocess.CompletedProcess(
                        args,
                        0,
                        stdout=json.dumps([{"name": MARKETPLACE, "installLocation": str(mp_dir)}]),
                    )
                if args[1:3] == ["plugin", "list"]:
                    return subprocess.CompletedProcess(args, 0, stdout=json.dumps(installed))
                return subprocess.CompletedProcess(args, 0, stdout="")

            with (
                patch("sync_plugins.shutil.which", return_value="/bin/claude"),
                patch("sync_plugins._run", side_effect=fake_run),
            ):
                dry_status = update_claude(dry_run=True)
                self.assertEqual(dry_status, "dry-run (2 of 3 entries lag cached catalog)")
                self.assertFalse(any(cmd[1:3] == ["plugin", "update"] for cmd, _ in calls))

                calls.clear()
                status = update_claude()

            self.assertEqual(status, "updated 2 entries")
            self.assertIn((["/bin/claude", "plugin", "marketplace", "update", MARKETPLACE], None), calls)
            updates = [(cmd, cwd) for cmd, cwd in calls if cmd[1:3] == ["plugin", "update"]]
            self.assertEqual(
                updates,
                [
                    (["/bin/claude", "plugin", "update", f"alpha@{MARKETPLACE}", "-s", "user"], None),
                    (
                        ["/bin/claude", "plugin", "update", f"alpha@{MARKETPLACE}", "-s", "project"],
                        str(proj_dir),
                    ),
                ],
            )

            catalog_path.unlink()
            with (
                patch("sync_plugins.shutil.which", return_value="/bin/claude"),
                patch("sync_plugins._run", side_effect=fake_run),
            ):
                with self.assertRaises(RuntimeError):
                    update_claude()

    def test_codex_cursor_error_isolation_and_cp1252_output(self):
        """Isolate unexpected JSON shapes or CP1252 output errors so later selected tools still run."""
        codex_mp = json.dumps(
            {
                "marketplaces": [
                    {
                        "name": MARKETPLACE,
                        "marketplaceSource": {"sourceType": "git", "source": "https://github.com/o/r.git"},
                    }
                ]
            }
        )
        codex_list = json.dumps({"installed": [{"name": "simplify", "version": "1.0.0"}]})

        with (
            patch("sync_plugins.shutil.which", side_effect=lambda n: f"/bin/{n}"),
            patch(
                "sync_plugins._run",
                side_effect=[
                    subprocess.CompletedProcess([], 0, stdout=codex_mp),
                    subprocess.CompletedProcess([], 0, stdout=codex_list),
                    subprocess.CompletedProcess([], 0, stdout='{"errors": []}'),
                ],
            ) as run_mock,
        ):
            self.assertEqual(update_codex(), "upgraded (1 plugins)")
        self.assertEqual(
            run_mock.call_args.args[0],
            ["/bin/codex", "plugin", "marketplace", "upgrade", MARKETPLACE, "--json"],
        )

        with (
            patch("sync_plugins.shutil.which", side_effect=lambda n: f"/bin/{n}"),
            patch(
                "sync_plugins._run",
                side_effect=[
                    subprocess.CompletedProcess([], 0, stdout="[]"),
                    subprocess.CompletedProcess([], 0, stdout=""),
                ],
            ),
            patch("sys.argv", ["sync_plugins.py", "--tools", "codex", "cursor"]),
            redirect_stdout(io.StringIO()) as shape_out,
        ):
            shape_code = main()
        self.assertEqual(shape_code, 1)
        self.assertIn("codex: error (unexpected codex marketplace list JSON)", shape_out.getvalue())
        self.assertIn("cursor: updated", shape_out.getvalue())

        with (
            patch("sync_plugins.shutil.which", return_value="/bin/agent"),
            patch("sync_plugins._run", return_value=subprocess.CompletedProcess([], 0, stdout="")) as cursor_mock,
        ):
            self.assertEqual(
                update_cursor(dry_run=True),
                f"dry-run (would run agent plugin marketplace update {MARKETPLACE})",
            )
            cursor_mock.assert_not_called()

        raw_buf = io.BytesIO()
        cp1252_out = io.TextIOWrapper(raw_buf, encoding="cp1252")
        with (
            patch.dict(sync_plugins.HANDLERS, {"claude": lambda dry_run=False: "ok \u65e5\u672c\u8a9e"}),
            patch("sys.argv", ["sync_plugins.py", "--tools", "claude"]),
            redirect_stdout(cp1252_out),
        ):
            cp1252_code = main()
            cp1252_out.flush()
        self.assertEqual(cp1252_code, 0)
        self.assertIn("claude: ok", raw_buf.getvalue().decode("cp1252"))

    def test_antigravity_updates_only_matching_provenance_lagging_plugins(self):
        """Reinstall only lagging Antigravity plugins whose provenance matches the repo bundle."""
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            fake_root = root / "repo"
            installed_dir = root / "installed"
            repo_meta = {
                "$schema": "https://antigravity.google/schemas/v1/plugin.json",
                "author": {"name": "Fatih C. Akyon"},
                "homepage": "https://github.com/fcakyon/claude-codex-settings#plugins",
                "repository": "https://github.com/fcakyon/claude-codex-settings",
            }
            for name, ver in (("alpha", "1.2.0"), ("beta", "2.0.0"), ("simplify", "1.1.16"), ("unused", "3.0.0")):
                p = fake_root / "plugins" / name / ".antigravity-plugin"
                p.mkdir(parents=True)
                (p / "plugin.json").write_text(
                    json.dumps({**repo_meta, "name": name, "version": ver}), encoding="utf-8"
                )

            for name, ver, author in (
                ("alpha", "1.1.0", {"name": "Fatih C. Akyon"}),
                ("beta", "2.0.0", {"name": "Fatih C. Akyon"}),
                ("simplify", "9.9.9", {"name": "Independent Author"}),
            ):
                p = installed_dir / name
                p.mkdir(parents=True)
                (p / "plugin.json").write_text(
                    json.dumps({**repo_meta, "name": name, "version": ver, "author": author}),
                    encoding="utf-8",
                )

            installed = {
                name: {"name": name, "version": ver, "path": str(installed_dir / name)}
                for name, ver in (("alpha", "1.1.0"), ("beta", "2.0.0"), ("simplify", "9.9.9"))
            }
            with (
                patch.object(sync_plugins, "ROOT", fake_root),
                patch("sync_plugins.shutil.which", return_value="/bin/agy"),
                patch("sync_plugins.installed_plugins", return_value=installed),
                patch("sync_plugins.run_agy_batch") as batch_mock,
            ):
                self.assertEqual(update_antigravity(dry_run=True), "dry-run (1 of 2 plugins need update)")
                batch_mock.assert_not_called()
                self.assertEqual(update_antigravity(), "updated 1 plugins (alpha)")
                batch_mock.assert_called_once()
                self.assertEqual(batch_mock.call_args.args[0], ["alpha"])


if __name__ == "__main__":
    unittest.main()
