#!/usr/bin/env python3
# /// script
# requires-python = ">=3.10"
# dependencies = ["pyyaml"]
# ///
"""Update installed claude-settings plugins across Claude Code, Codex CLI, Cursor, and Antigravity CLI."""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from antigravity import MANIFEST, ROOT, agy_env, installed_plugins, run_agy_batch
from pathlib import Path

MARKETPLACE = "claude-settings"
PROVENANCE_KEYS = ("$schema", "author", "repository", "homepage")


def _run(
    args: list[str],
    *,
    env: dict[str, str] | None = None,
    cwd: Path | str | None = None,
) -> subprocess.CompletedProcess:
    """Run a command with UTF-8 captured output and raise on failure.

    Args:
        args (list[str]): Command and argument tokens.
        env (dict[str, str] | None, optional): Process environment override.
        cwd (Path | str | None, optional): Working directory override.

    Returns:
        (subprocess.CompletedProcess): Completed process object.
    """
    return subprocess.run(
        args,
        env=env,
        cwd=str(cwd) if cwd is not None else None,
        check=True,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )


def _parse_json(raw: str, expected_type: type, label: str):
    """Parse JSON text and verify its top-level container matches expected_type.

    Args:
        raw (str): Raw JSON text, returning an empty expected_type instance when blank.
        expected_type (type): Expected top-level type (list or dict).
        label (str): Descriptive source name used in validation errors.

    Returns:
        (list | dict): Parsed JSON container matching expected_type.
    """
    if not raw.strip():
        return expected_type()
    data = json.loads(raw)
    if not isinstance(data, expected_type):
        raise ValueError(f"unexpected {label} JSON")
    return data


def _safe_print(text: str) -> None:
    """Print output safely even when stdout encoding cannot represent Unicode characters.

    Args:
        text (str): Line to emit on stdout.
    """
    encoding = getattr(sys.stdout, "encoding", None) or "utf-8"
    print(text.encode(encoding, errors="replace").decode(encoding, errors="replace"))


def _matches_repo_plugin(entry: dict, repo_manifest: dict) -> bool:
    """Verify an installed Antigravity plugin matches this repo's provenance metadata.

    Args:
        entry (dict): Installed entry returned by `agy plugin list --json`.
        repo_manifest (dict): Parsed repository `.antigravity-plugin/plugin.json`.

    Returns:
        (bool): True when installed `plugin.json` matches repo `$schema`, `author`, `repository`, and `homepage`.
    """
    entry_path = entry.get("path")
    if not isinstance(entry_path, str) or not entry_path:
        return False
    manifest_path = Path(entry_path) / "plugin.json"
    if not manifest_path.is_file():
        return False
    try:
        installed_manifest = _parse_json(manifest_path.read_text(encoding="utf-8"), dict, "installed plugin manifest")
    except (OSError, ValueError):
        return False
    return all(installed_manifest.get(key) == repo_manifest.get(key) for key in PROVENANCE_KEYS)


def update_claude(*, dry_run: bool = False) -> str:
    """Update installed Claude Code plugins from the configured claude-settings marketplace.

    Args:
        dry_run (bool, optional): Report pending updates against the cached catalog when True.

    Returns:
        (str): One-line summary describing skipped or updated Claude plugins.
    """
    binary = shutil.which("claude")
    if not binary:
        return "skipped (claude CLI not found)"

    marketplaces = _parse_json(
        _run([binary, "plugin", "marketplace", "list", "--json"]).stdout,
        list,
        "claude marketplace list",
    )
    mp = next((item for item in marketplaces if isinstance(item, dict) and item.get("name") == MARKETPLACE), None)
    if mp is None:
        return f"skipped (marketplace {MARKETPLACE} not configured)"

    entries = _parse_json(_run([binary, "plugin", "list", "--json"]).stdout, list, "claude plugin list")
    suffix = f"@{MARKETPLACE}"
    active = [
        entry
        for entry in entries
        if isinstance(entry, dict)
        and isinstance(entry.get("id"), str)
        and entry["id"].endswith(suffix)
        and (not entry.get("projectPath") or Path(entry["projectPath"]).is_dir())
    ]
    if not active:
        return f"skipped (no {MARKETPLACE} plugins installed)"

    if not dry_run:
        _run([binary, "plugin", "marketplace", "update", MARKETPLACE])

    install_location = mp.get("installLocation")
    catalog_path = (
        Path(install_location) / ".claude-plugin/marketplace.json" if isinstance(install_location, str) else None
    )
    if not catalog_path or not catalog_path.is_file():
        raise RuntimeError("marketplace catalog not found")

    catalog_data = _parse_json(catalog_path.read_text(encoding="utf-8"), dict, "claude catalog")
    plugins = catalog_data.get("plugins", [])
    if not isinstance(plugins, list):
        raise ValueError("unexpected claude catalog JSON")
    catalog = {
        item["name"]: item["version"]
        for item in plugins
        if isinstance(item, dict)
        and isinstance(item.get("name"), str)
        and isinstance(item.get("source"), str)
        and item["source"].startswith("./plugins/")
        and "version" in item
    }
    active = [entry for entry in active if entry["id"].removesuffix(suffix) in catalog]
    if not active:
        return f"skipped (no local {MARKETPLACE} plugins installed)"
    lagging = [entry for entry in active if entry.get("version") != catalog[entry["id"].removesuffix(suffix)]]

    if dry_run:
        if not lagging:
            return f"dry-run ({len(active)} entries match cached catalog)"
        return f"dry-run ({len(lagging)} of {len(active)} entries lag cached catalog)"

    if not lagging:
        return f"ok ({len(active)} entries up to date)"

    for entry in lagging:
        scope = entry.get("scope") or "user"
        _run(
            [binary, "plugin", "update", entry["id"], "-s", scope],
            cwd=entry.get("projectPath") or None,
        )
    return f"updated {len(lagging)} entries"


def update_codex(*, dry_run: bool = False) -> str:
    """Upgrade the Codex CLI git marketplace snapshot when configured.

    Args:
        dry_run (bool, optional): Report pending upgrade without modifying Codex when True.

    Returns:
        (str): One-line summary describing skipped or upgraded Codex plugins.
    """
    binary = shutil.which("codex")
    if not binary:
        return "skipped (codex CLI not found)"

    mp_payload = _parse_json(
        _run([binary, "plugin", "marketplace", "list", "--json"]).stdout,
        dict,
        "codex marketplace list",
    )
    marketplaces = mp_payload.get("marketplaces", [])
    if not isinstance(marketplaces, list):
        raise ValueError("unexpected codex marketplace list JSON")
    mp = next((item for item in marketplaces if isinstance(item, dict) and item.get("name") == MARKETPLACE), None)
    if mp is None:
        return f"skipped (marketplace {MARKETPLACE} not configured)"
    ms = mp.get("marketplaceSource")
    if isinstance(ms, dict) and ms.get("sourceType") == "local":
        return "skipped (local marketplace, skipping git upgrade)"

    list_payload = _parse_json(
        _run([binary, "plugin", "list", "--marketplace", MARKETPLACE, "--json"]).stdout,
        dict,
        "codex plugin list",
    )
    raw_installed = list_payload.get("installed", [])
    if not isinstance(raw_installed, list):
        raise ValueError("unexpected codex plugin list JSON")
    installed = [entry for entry in raw_installed if isinstance(entry, dict) and entry.get("installed", True)]
    if not installed:
        return f"skipped (no {MARKETPLACE} plugins installed)"
    if dry_run:
        return f"dry-run (would upgrade {len(installed)} installed plugins)"

    upgrade_payload = _parse_json(
        _run([binary, "plugin", "marketplace", "upgrade", MARKETPLACE, "--json"]).stdout,
        dict,
        "codex upgrade",
    )
    if errs := upgrade_payload.get("errors"):
        raise RuntimeError(f"marketplace upgrade errors: {errs}")
    return f"upgraded ({len(installed)} plugins)"


def update_cursor(*, dry_run: bool = False) -> str:
    """Re-index the Cursor marketplace when the Cursor CLI is installed.

    Args:
        dry_run (bool, optional): Report pending update without invoking Cursor CLI when True.

    Returns:
        (str): One-line summary describing skipped or updated Cursor state.
    """
    binary = shutil.which("agent")
    if not binary:
        return "skipped (agent CLI not found)"
    if dry_run:
        return f"dry-run (would run agent plugin marketplace update {MARKETPLACE})"
    _run([binary, "plugin", "marketplace", "update", MARKETPLACE])
    return "updated"


def update_antigravity(*, dry_run: bool = False) -> str:
    """Reinstall already installed Antigravity plugins whose repo version changed.

    Args:
        dry_run (bool, optional): Report pending reinstalls without running agy install when True.

    Returns:
        (str): One-line summary describing skipped or updated Antigravity plugins.
    """
    binary = shutil.which("agy")
    if not binary:
        return "skipped (agy CLI not found)"

    env = agy_env()
    installed = installed_plugins(env)
    expected: dict[str, str] = {}
    for name in sorted(installed):
        manifest_path = ROOT / "plugins" / name / MANIFEST
        if not manifest_path.is_file():
            continue
        repo_manifest = _parse_json(manifest_path.read_text(encoding="utf-8"), dict, f"{name} manifest")
        if isinstance(repo_manifest.get("version"), str) and _matches_repo_plugin(installed[name], repo_manifest):
            expected[name] = repo_manifest["version"]

    targets = sorted(expected)
    if not targets:
        return f"skipped (no {MARKETPLACE} plugins installed)"

    lagging = [name for name in targets if installed[name].get("version") != expected[name]]
    if not lagging:
        return f"ok ({len(targets)} plugins up to date)"
    if dry_run:
        return f"dry-run ({len(lagging)} of {len(targets)} plugins need update)"

    run_agy_batch(lagging, "install", env=env, binary=binary)
    return f"updated {len(lagging)} plugins ({', '.join(lagging)})"


HANDLERS = {
    "claude": update_claude,
    "codex": update_codex,
    "cursor": update_cursor,
    "antigravity": update_antigravity,
}


def main() -> int:
    """Update installed plugins for the selected AI coding tools.

    Returns:
        (int): Zero when every requested tool succeeds or skips cleanly, else 1.
    """
    tools = tuple(HANDLERS)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tools", nargs="+", choices=tools, default=list(tools))
    parser.add_argument("--dry-run", action="store_true", help="Show pending updates without modifying tools")
    args = parser.parse_args()

    failed = False
    for tool in dict.fromkeys(args.tools):
        try:
            _safe_print(f"{tool}: {HANDLERS[tool](dry_run=args.dry_run)}")
        except (subprocess.CalledProcessError, OSError, RuntimeError, ValueError) as exc:
            detail = (exc.stderr or "").strip() if isinstance(exc, subprocess.CalledProcessError) else str(exc)
            _safe_print(f"{tool}: error ({detail or exc})")
            failed = True
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
