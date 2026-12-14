#!/usr/bin/env python3
# /// script
# requires-python = ">=3.10"
# dependencies = ["pyyaml"]
# ///
"""Sync and verify installed Claude Code, Codex CLI, and Antigravity plugins from this repo."""

from __future__ import annotations

import argparse
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
from antigravity import MANIFEST as AGY_MANIFEST
from antigravity import (
    agy_env,
    merge_home_files,
    read_json,
    run_agy_batch,
    write_json,
)
from antigravity import installed_plugins as installed_agy_plugins
from collections.abc import Callable
from dataclasses import asdict, dataclass, field
from pathlib import Path
from urllib.parse import urlparse
from urllib.request import url2pathname

MARKETPLACE = "claude-settings"
MARKETPLACE_REPO = "fcakyon/claude-codex-settings"
DEFAULT_REPO = Path(__file__).resolve().parents[2]
TOOLS = ("claude", "codex", "antigravity")

_GITHUB_URL_RE = re.compile(
    r"^(?:https?://github\.com/|ssh://git@github\.com/|git@github\.com:)([^/]+/[^/]+?)(?:\.git)?/?$",
    re.IGNORECASE,
)
_GITHUB_SHORTHAND_RE = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")
_WINDOWS_PATH_RE = re.compile(r"^[A-Za-z]:[/\\]")


@dataclass
class ToolResult:
    """Sync or verification outcome for one AI tool.

    Attributes:
        tool (str): Target CLI identifier such as claude, codex, or antigravity.
        status (str): Outcome category (ok, updated, skipped, dry-run, drift, or error).
        updated (list[str]): Updated or pending entries formatted with version details.
        skipped (list[str]): Skipped entries such as missing project directories.
        drift (list[str]): Version or missing-entry mismatches remaining after evaluation.
        detail (str): Human-readable summary or diagnostic message.
    """

    tool: str
    status: str
    updated: list[str] = field(default_factory=list)
    skipped: list[str] = field(default_factory=list)
    drift: list[str] = field(default_factory=list)
    detail: str = ""


def _read_state(path: Path | None) -> dict:
    """Read cached sync state safely, treating missing or invalid files as empty.

    Args:
        path (Path | None): State cache JSON path.

    Returns:
        (dict): Validated state containing sha and tools, or empty dict on cache miss.
    """
    if path is None or not path.is_file():
        return {}
    try:
        raw = read_json(path)
    except (OSError, UnicodeDecodeError, json.JSONDecodeError):
        return {}
    if not isinstance(raw, dict):
        return {}
    sha = raw.get("sha")
    tools = raw.get("tools")
    if not isinstance(sha, str) or not isinstance(tools, list) or not all(isinstance(item, str) for item in tools):
        return {}
    return {"sha": sha, "tools": tools}


def tool_env(home: Path | None = None) -> dict[str, str]:
    """Build subprocess environment variables for Claude Code and Codex CLI calls.

    Args:
        home (Path | None, optional): Override directory for HOME, CLAUDE_CONFIG_DIR, and CODEX_HOME.

    Returns:
        (dict[str, str]): Environment mapping for subprocess execution.
    """
    env = dict(os.environ)
    if home is not None:
        resolved = str(home.expanduser())
        env["HOME"] = resolved
        if os.name == "nt":
            env["USERPROFILE"] = resolved
        env["CLAUDE_CONFIG_DIR"] = str(home.expanduser() / ".claude")
        env["CODEX_HOME"] = str(home.expanduser() / ".codex")
    return env


def _run_cmd(
    args: list[str],
    *,
    env: dict[str, str] | None = None,
    cwd: Path | str | None = None,
    input_bytes: bytes | None = None,
) -> subprocess.CompletedProcess:
    """Execute a command and return its completed process, raising on non-zero exit.

    Args:
        args (list[str]): Command and argument tokens.
        env (dict[str, str] | None, optional): Subprocess environment mapping.
        cwd (Path | str | None, optional): Working directory for command execution.
        input_bytes (bytes | None, optional): Optional standard input bytes payload.

    Returns:
        (subprocess.CompletedProcess): Completed process with captured stdout and stderr.
    """
    return subprocess.run(
        args,
        env=env,
        cwd=str(cwd) if cwd is not None else None,
        input=input_bytes,
        check=True,
        capture_output=True,
    )


def _git_has_checkout(repo: Path) -> bool:
    """Return True when repo points to a Git working tree or worktree.

    Args:
        repo (Path): Repository path to inspect.

    Returns:
        (bool): True if a .git entry exists at repo.
    """
    return (repo / ".git").exists()


def _has_commit(repo: Path, sha: str) -> bool:
    """Return True when commit object sha exists in repo.

    Args:
        repo (Path): Repository root path.
        sha (str): Commit object hash to verify locally.

    Returns:
        (bool): True when sha resolves to a valid commit in repo.
    """
    return (
        subprocess.run(
            ["git", "-C", str(repo), "cat-file", "-e", f"{sha}^{{commit}}"],
            capture_output=True,
        ).returncode
        == 0
    )


def _origin_url(repo: Path) -> str | None:
    """Return the configured origin remote URL for repo, or None when absent.

    Args:
        repo (Path): Repository root path.

    Returns:
        (str | None): Origin remote URL, or None when unavailable.
    """
    proc = subprocess.run(
        ["git", "-C", str(repo), "remote", "get-url", "origin"],
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    if proc.returncode != 0:
        return None
    url = proc.stdout.strip()
    return url or None


def _origin_exists(repo: Path) -> bool:
    """Return True when repo defines an origin remote.

    Args:
        repo (Path): Repository root path.

    Returns:
        (bool): True when an origin remote URL resolves.
    """
    return _origin_url(repo) is not None


def _normalize_source(source: str) -> str:
    """Normalize a GitHub shorthand, Git URL, or local path into a canonical identifier.

    Args:
        source (str): Raw marketplace source string or remote URL.

    Returns:
        (str): Canonical identifier prefixed with github:, path:, or normalized URL.
    """
    text = source.strip()
    if text.lower().startswith("file://"):
        parsed = urlparse(text)
        raw_path = url2pathname(parsed.path)
        if parsed.netloc:
            raw_path = f"//{parsed.netloc}{raw_path}"
        return f"path:{Path(raw_path).expanduser().resolve()}"
    if match := _GITHUB_URL_RE.fullmatch(text):
        return f"github:{match.group(1).lower()}"
    if _WINDOWS_PATH_RE.match(text) or "\\" in text or text.startswith((".", "/", "~")):
        return f"path:{Path(text).expanduser().resolve()}"
    if "://" not in text and ":" not in text and _GITHUB_SHORTHAND_RE.fullmatch(text):
        lowered = text.lower()
        return f"github:{lowered.removesuffix('.git')}"
    if "://" not in text and ":" not in text:
        return f"path:{Path(text).expanduser().resolve()}"
    return text.rstrip("/").lower().removesuffix(".git")


def _allowed_remote_sources(repo: Path | None) -> set[str]:
    """Return canonical remote sources accepted for non-local marketplace sync.

    Args:
        repo (Path | None): Optional repository checkout to read the origin remote from.

    Returns:
        (set[str]): Normalized allowed marketplace identifiers.
    """
    if repo is not None and _git_has_checkout(repo):
        if origin := _origin_url(repo):
            return {_normalize_source(origin)}
    return {_normalize_source(MARKETPLACE_REPO)}


def _validate_marketplace_source(
    kind: str,
    location: str,
    *,
    raw_type: str,
    repo: Path | None,
    local: bool,
) -> str | None:
    """Verify a configured marketplace source matches local vs remote sync mode.

    Args:
        kind (str): Canonical source kind ("local", "remote", or unsupported).
        location (str): Path, GitHub repo slug, or Git URL declared by the CLI.
        raw_type (str): Tool-specific source type label for error reporting.
        repo (Path | None): Expected repository root for local mode and origin checks.
        local (bool): True when syncing from the working tree instead of origin.

    Returns:
        (str | None): Validation error message, or None when allowed.
    """
    if kind == "local":
        if not local:
            return (
                f"marketplace {MARKETPLACE} uses local path {location or '<unknown>'}, "
                f"pass --local or re-register {MARKETPLACE_REPO}"
            )
        if repo is None or not location:
            return f"marketplace {MARKETPLACE} is missing its local path"
        resolved_mp = Path(location).expanduser().resolve()
        resolved_repo = repo.expanduser().resolve()
        if resolved_mp != resolved_repo:
            return f"marketplace {MARKETPLACE} points to {resolved_mp}, expected {resolved_repo}"
        return None
    if kind == "remote":
        if local:
            return (
                f"marketplace {MARKETPLACE} uses remote {raw_type} source ({location}), omit --local or register {repo}"
            )
        if not location:
            return f"marketplace {MARKETPLACE} is missing its {raw_type} source location"
        if _normalize_source(location) not in _allowed_remote_sources(repo):
            return f"marketplace {MARKETPLACE} points to unexpected source {location}"
        return None
    return f"marketplace {MARKETPLACE} has unsupported source type {raw_type or '<missing>'}"


def remote_head_sha(repo: Path, ref: str, *, fetch_remote: bool = True) -> str | None:
    """Return the commit SHA for ref without modifying local branches.

    Args:
        repo (Path): Repository root path.
        ref (str): Git ref name such as origin/main.
        fetch_remote (bool, optional): Query origin via ls-remote for origin/* refs when True.

    Returns:
        (str | None): Resolved 40-character SHA or None when unavailable.
    """
    if not _git_has_checkout(repo):
        return None
    if fetch_remote and ref.startswith("origin/") and _origin_exists(repo):
        branch = ref.removeprefix("origin/")
        proc = subprocess.run(
            ["git", "-C", str(repo), "ls-remote", "origin", f"refs/heads/{branch}"],
            capture_output=True,
            text=True,
            encoding="utf-8",
        )
        if proc.returncode != 0:
            return None
        first = proc.stdout.strip().splitlines()
        return first[0].split()[0] if first else None
    proc = subprocess.run(
        ["git", "-C", str(repo), "rev-parse", "--verify", ref],
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    return proc.stdout.strip() if proc.returncode == 0 else None


def resolve_ref(repo: Path, ref: str, *, local: bool, fetch: bool) -> str | None:
    """Resolve the concrete commit SHA for reading manifests and bundles.

    Args:
        repo (Path): Repository root path.
        ref (str): Git ref to inspect when local is False.
        local (bool): Read the working tree directly when True.
        fetch (bool): Fetch origin branch and resolve FETCH_HEAD for origin/* refs when True.

    Returns:
        (str | None): Concrete commit SHA, or None for working tree reads.
    """
    if local or not _git_has_checkout(repo):
        return None
    target = ref
    if fetch and ref.startswith("origin/") and _origin_exists(repo):
        branch = ref.removeprefix("origin/")
        _run_cmd(["git", "-C", str(repo), "fetch", "origin", branch, "--quiet"])
        target = "FETCH_HEAD"
    return _run_cmd(["git", "-C", str(repo), "rev-parse", "--verify", target]).stdout.decode("utf-8").strip()


def _read_repo_files(repo: Path, ref: str | None, paths: list[str]) -> dict[str, str]:
    """Read multiple UTF-8 repository files either from ref via git cat-file or from disk.

    Args:
        repo (Path): Repository root path.
        ref (str | None): Git ref to read from, or None for working tree files.
        paths (list[str]): Repo-relative POSIX paths to load.

    Returns:
        (dict[str, str]): File contents keyed by repo-relative path for existing files.
    """
    if not paths:
        return {}
    if ref is None:
        return {rel: (repo / rel).read_text(encoding="utf-8") for rel in paths if (repo / rel).is_file()}
    specs = "".join(f"{ref}:{rel}\n" for rel in paths).encode("utf-8")
    raw = _run_cmd(["git", "-C", str(repo), "cat-file", "--batch"], input_bytes=specs).stdout
    contents: dict[str, str] = {}
    pos = 0
    for rel in paths:
        nl = raw.index(b"\n", pos)
        header = raw[pos:nl].decode("utf-8")
        pos = nl + 1
        if header.endswith(" missing"):
            continue
        size = int(header.rsplit(" ", 1)[1])
        contents[rel] = raw[pos : pos + size].decode("utf-8")
        pos += size + 1
    return contents


def _read_repo_text(repo: Path, ref: str | None, rel: str) -> str:
    """Read one UTF-8 file from ref or the working tree.

    Args:
        repo (Path): Repository root path.
        ref (str | None): Git ref to read from, or None for the working tree.
        rel (str): Repo-relative POSIX path to read.

    Returns:
        (str): Decoded UTF-8 file text.
    """
    if ref is None:
        return (repo / rel).read_text(encoding="utf-8")
    return _run_cmd(["git", "-C", str(repo), "show", f"{ref}:{rel}"]).stdout.decode("utf-8")


def expected_versions(repo: Path, ref: str | None, tools: tuple[str, ...] = TOOLS) -> dict[str, dict[str, str]]:
    """Load expected plugin versions for the requested tools from ref or working tree.

    Args:
        repo (Path): Repository root path.
        ref (str | None): Git ref to read, or None for the working tree.
        tools (tuple[str, ...], optional): Subset of tools whose catalogs should be loaded.

    Returns:
        (dict[str, dict[str, str]]): Expected version maps keyed by tool and plugin name.
    """
    versions: dict[str, dict[str, str]] = {}
    if "claude" in tools:
        claude_mp = json.loads(_read_repo_text(repo, ref, ".claude-plugin/marketplace.json"))
        versions["claude"] = {
            entry["name"]: entry["version"]
            for entry in claude_mp.get("plugins", [])
            if isinstance(entry.get("source"), str) and entry["source"].startswith("./plugins/") and "version" in entry
        }

    if "codex" in tools:
        codex_mp = json.loads(_read_repo_text(repo, ref, ".agents/plugins/marketplace.json"))
        codex_paths: dict[str, str] = {}
        for entry in codex_mp.get("plugins", []):
            source_path = (entry.get("source") or {}).get("path", "")
            if isinstance(source_path, str) and source_path.startswith("./plugins/"):
                rel = f"{source_path.removeprefix('./').rstrip('/')}/.codex-plugin/plugin.json"
                codex_paths[entry["name"]] = rel
        codex_files = _read_repo_files(repo, ref, list(codex_paths.values()))
        versions["codex"] = {
            name: json.loads(codex_files[rel])["version"] for name, rel in codex_paths.items() if rel in codex_files
        }

    if "antigravity" in tools:
        if ref is None:
            agy_paths = [
                f"plugins/{p.parents[1].name}/{AGY_MANIFEST.as_posix()}"
                for p in sorted((repo / "plugins").glob(f"*/{AGY_MANIFEST.as_posix()}"))
            ]
        else:
            tree_lines = (
                _run_cmd(["git", "-C", str(repo), "ls-tree", "-r", "--name-only", ref, "plugins"])
                .stdout.decode("utf-8")
                .splitlines()
            )
            suffix = f"/{AGY_MANIFEST.as_posix()}"
            agy_paths = [line for line in tree_lines if line.endswith(suffix) and len(line.split("/")) == 4]
        agy_files = _read_repo_files(repo, ref, agy_paths)
        versions["antigravity"] = {rel.split("/")[1]: json.loads(body)["version"] for rel, body in agy_files.items()}

    return versions


def _claude_entry_key(entry: dict) -> tuple[str, str, str]:
    """Return unique identity tuple (id, scope, projectPath) for a Claude plugin entry.

    Args:
        entry (dict): Installed entry returned by `claude plugin list --json`.

    Returns:
        (tuple): Normalized (id, scope, projectPath) key.
    """
    return (entry.get("id", ""), entry.get("scope") or "user", entry.get("projectPath") or "")


def _claude_entry_label(entry: dict) -> str:
    """Format a compact display label for a Claude Code plugin entry.

    Args:
        entry (dict): Installed entry returned by `claude plugin list --json`.

    Returns:
        (str): Identifier with bracketed installation scope.
    """
    return f"{entry.get('id', '')}[{entry.get('scope') or 'user'}]"


def _claude_installed(binary: str, expected: dict[str, str], env: dict[str, str]) -> tuple[list[dict], list[dict]]:
    """Return active and stale installed Claude Code entries for this marketplace.

    Args:
        binary (str): Executable path for Claude Code CLI.
        expected (dict[str, str]): Local plugin versions keyed by plugin name.
        env (dict[str, str]): Process environment mapping.

    Returns:
        (tuple): Active installed entries and stale entries pointing at removed project paths.
    """
    raw = _run_cmd([binary, "plugin", "list", "--json"], env=env).stdout.decode("utf-8")
    entries = json.loads(raw) if raw.strip() else []
    suffix = f"@{MARKETPLACE}"
    active: list[dict] = []
    stale: list[dict] = []
    for entry in entries:
        pid = entry.get("id", "")
        if not pid.endswith(suffix):
            continue
        name = pid.removesuffix(suffix)
        if name not in expected:
            continue
        project_path = entry.get("projectPath")
        if project_path and not Path(project_path).is_dir():
            stale.append(entry)
        else:
            active.append(entry)
    return active, stale


def _validate_claude_marketplace(mp: dict, *, repo: Path | None, local: bool) -> str | None:
    """Validate Claude marketplace source registration against the active sync mode.

    Args:
        mp (dict): Marketplace record returned by `claude plugin marketplace list --json`.
        repo (Path | None): Expected repository root when local is True.
        local (bool): True when syncing from working tree instead of origin.

    Returns:
        (str | None): Validation error message, or None when valid.
    """
    source = mp.get("source") or ""
    if source == "directory":
        return _validate_marketplace_source(
            "local",
            mp.get("path") or mp.get("installLocation") or "",
            raw_type=source,
            repo=repo,
            local=local,
        )
    if source == "file":
        catalog_path = mp.get("path") or ""
        install_loc = mp.get("installLocation") or ""
        if not local:
            return _validate_marketplace_source(
                "local",
                catalog_path or install_loc,
                raw_type=source,
                repo=repo,
                local=False,
            )
        if repo is None or not catalog_path:
            return f"marketplace {MARKETPLACE} is missing its file catalog path"
        resolved_repo = repo.expanduser().resolve()
        expected_catalog = (resolved_repo / ".claude-plugin/marketplace.json").resolve()
        resolved_catalog = Path(catalog_path).expanduser().resolve()
        if resolved_catalog != expected_catalog:
            return f"marketplace {MARKETPLACE} catalog is {resolved_catalog}, expected {expected_catalog}"
        if install_loc:
            resolved_loc = Path(install_loc).expanduser().resolve()
            if resolved_loc != resolved_repo:
                return f"marketplace {MARKETPLACE} installLocation is {resolved_loc}, expected {resolved_repo}"
        return None
    if source in ("github", "git"):
        location = (mp.get("repo") if source == "github" else mp.get("url")) or mp.get("url") or mp.get("repo") or ""
        return _validate_marketplace_source("remote", location, raw_type=source, repo=repo, local=local)
    return _validate_marketplace_source("", "", raw_type=source, repo=repo, local=local)


def sync_claude(
    expected: dict[str, str],
    *,
    repo: Path | None = None,
    local: bool = False,
    home: Path | None = None,
    verify: bool = False,
    dry_run: bool = False,
    setup: bool = False,
    force: bool = False,
    allow_remote_mutation: bool = True,
    ref_label: str = "origin/main",
) -> ToolResult:
    """Sync and verify installed Claude Code plugins from the claude-settings marketplace.

    Args:
        expected (dict[str, str]): Expected plugin versions keyed by plugin name.
        repo (Path | None, optional): Repository root for marketplace source verification.
        local (bool, optional): Expect a local directory marketplace pointing to repo when True.
        home (Path | None, optional): Target home directory override for isolated runs.
        verify (bool, optional): Check installed versions without updating when True.
        dry_run (bool, optional): Report pending updates without running updates when True.
        setup (bool, optional): Add missing claude-settings marketplace before syncing.
        force (bool, optional): Re-update already current plugins when True.
        allow_remote_mutation (bool, optional): Permit remote updates when tracking live origin/main.
        ref_label (str, optional): Human-readable ref description for mutation error diagnostics.

    Returns:
        (ToolResult): Sync or verification result for Claude Code.
    """
    binary = shutil.which("claude")
    if not binary:
        return ToolResult("claude", "skipped", detail="claude CLI not found")

    env = tool_env(home)
    mp_raw = _run_cmd([binary, "plugin", "marketplace", "list", "--json"], env=env).stdout.decode("utf-8")
    marketplaces = json.loads(mp_raw) if mp_raw.strip() else []
    mp = next((item for item in marketplaces if isinstance(item, dict) and item.get("name") == MARKETPLACE), None)
    if mp is None:
        if setup and local and repo is None:
            return ToolResult(
                "claude", "error", detail=f"cannot register local marketplace {MARKETPLACE} without a repository path"
            )
        add_target = str(repo.expanduser().resolve()) if local and repo is not None else MARKETPLACE_REPO
        if setup and dry_run:
            return ToolResult("claude", "dry-run", detail=f"would add {add_target}")
        if not setup or verify:
            return ToolResult("claude", "skipped", detail=f"marketplace {MARKETPLACE} not configured")
        _run_cmd([binary, "plugin", "marketplace", "add", add_target], env=env)
        mp = (
            {"name": MARKETPLACE, "source": "directory", "path": add_target, "installLocation": add_target}
            if local
            else {"name": MARKETPLACE, "source": "github", "repo": MARKETPLACE_REPO}
        )

    active, stale = _claude_installed(binary, expected, env)
    stale_labels = [f"{e['id']} ({e.get('projectPath')})" for e in stale]
    if not active:
        detail = f"no {MARKETPLACE} plugins installed"
        if stale_labels:
            detail += f" ({len(stale_labels)} stale project entries skipped)"
        return ToolResult("claude", "skipped", skipped=stale_labels, detail=detail)

    if source_error := _validate_claude_marketplace(mp, repo=repo, local=local):
        return ToolResult("claude", "error", skipped=stale_labels, detail=source_error)

    suffix = f"@{MARKETPLACE}"
    lagging = [entry for entry in active if force or entry.get("version") != expected[entry["id"].removesuffix(suffix)]]
    if lagging and not verify and not local and not allow_remote_mutation:
        return ToolResult(
            "claude",
            "error",
            skipped=stale_labels,
            detail=f"cannot update claude from {ref_label}, use --ref origin/main without --no-fetch or pass --verify",
        )

    if dry_run:
        pending = [
            f"{_claude_entry_label(e)} {e.get('version')}->{expected[e['id'].removesuffix(suffix)]}" for e in lagging
        ]
        return ToolResult(
            "claude",
            "dry-run" if pending else "ok",
            updated=pending,
            skipped=stale_labels,
            detail=f"{len(pending)} pending across {len(active)} entries",
        )

    before_by_key = {_claude_entry_key(entry): entry for entry in active}
    updated: list[str] = []
    if not verify and lagging:
        _run_cmd([binary, "plugin", "marketplace", "update", MARKETPLACE], env=env)
        for entry in lagging:
            scope = entry.get("scope") or "user"
            project_path = entry.get("projectPath")
            _run_cmd(
                [binary, "plugin", "update", entry["id"], "-s", scope, "-y"],
                env=env,
                cwd=project_path if project_path else None,
            )
        active, stale = _claude_installed(binary, expected, env)
        stale_labels = [f"{e['id']} ({e.get('projectPath')})" for e in stale]
        after_by_key = {_claude_entry_key(entry): entry for entry in active}
        for entry in lagging:
            key = _claude_entry_key(entry)
            if key in after_by_key:
                observed = after_by_key[key].get("version")
                updated.append(f"{_claude_entry_label(after_by_key[key])}={observed}")
    else:
        after_by_key = before_by_key

    stale_keys = {_claude_entry_key(entry) for entry in stale}
    missing_drift = [
        f"{_claude_entry_label(entry)}=missing (want {expected[entry['id'].removesuffix(suffix)]})"
        for key, entry in before_by_key.items()
        if key not in after_by_key and key not in stale_keys
    ]
    version_drift = [
        f"{_claude_entry_label(entry)}={entry.get('version')} (want {expected[entry['id'].removesuffix(suffix)]})"
        for entry in active
        if entry.get("version") != expected[entry["id"].removesuffix(suffix)]
    ]
    drift = missing_drift + version_drift
    status = "drift" if drift else ("updated" if updated else "ok")
    detail = f"{len(active)} entries checked"
    if stale_labels:
        detail += f", {len(stale_labels)} stale project entries skipped"
    return ToolResult("claude", status, updated=updated, skipped=stale_labels, drift=drift, detail=detail)


def _codex_installed(binary: str, expected: dict[str, str], env: dict[str, str]) -> list[dict]:
    """Return installed Codex CLI plugins belonging to claude-settings.

    Args:
        binary (str): Executable path for Codex CLI.
        expected (dict[str, str]): Local plugin versions keyed by plugin name.
        env (dict[str, str]): Process environment mapping.

    Returns:
        (list[dict]): Installed Codex plugin entries belonging to this marketplace.
    """
    raw = _run_cmd([binary, "plugin", "list", "--marketplace", MARKETPLACE, "--json"], env=env).stdout.decode("utf-8")
    payload = json.loads(raw) if raw.strip() else {}
    return [
        entry
        for entry in payload.get("installed", [])
        if entry.get("installed", True) and entry.get("name") in expected
    ]


def _validate_codex_marketplace(mp: dict, *, repo: Path | None, local: bool) -> tuple[str | None, str]:
    """Validate Codex marketplace source registration against the active sync mode.

    Args:
        mp (dict): Marketplace record returned by `codex plugin marketplace list --json`.
        repo (Path | None): Expected repository root when local is True.
        local (bool): True when syncing from working tree instead of origin.

    Returns:
        (tuple): Validation error message (or None) and Codex marketplace sourceType.
    """
    ms = mp.get("marketplaceSource")
    ms_dict = ms if isinstance(ms, dict) else {}
    src_type = ms_dict.get("sourceType") or ""
    location = ms_dict.get("source") or mp.get("root") or ""
    if src_type in ("local", "git"):
        kind = "local" if src_type == "local" else "remote"
        return _validate_marketplace_source(kind, location, raw_type=src_type, repo=repo, local=local), src_type
    return _validate_marketplace_source("", "", raw_type=src_type, repo=repo, local=local), src_type


def sync_codex(
    expected: dict[str, str],
    *,
    repo: Path | None = None,
    local: bool = False,
    home: Path | None = None,
    verify: bool = False,
    dry_run: bool = False,
    setup: bool = False,
    force: bool = False,
    allow_remote_mutation: bool = True,
    ref_label: str = "origin/main",
) -> ToolResult:
    """Sync and verify installed Codex CLI plugins from the claude-settings marketplace.

    Args:
        expected (dict[str, str]): Expected plugin versions keyed by plugin name.
        repo (Path | None, optional): Repository root for marketplace source verification.
        local (bool, optional): Expect a local marketplace pointing to repo when True.
        home (Path | None, optional): Target home directory override for isolated runs.
        verify (bool, optional): Check installed versions without updating when True.
        dry_run (bool, optional): Report pending updates without running updates when True.
        setup (bool, optional): Initialize missing CODEX_HOME and add claude-settings marketplace.
        force (bool, optional): Reinstall already current plugins when True.
        allow_remote_mutation (bool, optional): Permit remote updates when tracking live origin/main.
        ref_label (str, optional): Human-readable ref description for mutation error diagnostics.

    Returns:
        (ToolResult): Sync or verification result for Codex CLI.
    """
    binary = shutil.which("codex")
    if not binary:
        return ToolResult("codex", "skipped", detail="codex CLI not found")

    env = tool_env(home)
    if codex_dir_str := env.get("CODEX_HOME"):
        codex_dir = Path(codex_dir_str).expanduser()
        if not codex_dir.is_dir():
            if setup and local and repo is None:
                return ToolResult(
                    "codex",
                    "error",
                    detail=f"cannot register local marketplace {MARKETPLACE} without a repository path",
                )
            add_target = str(repo.expanduser().resolve()) if local and repo is not None else MARKETPLACE_REPO
            if setup and dry_run:
                return ToolResult("codex", "dry-run", detail=f"would initialize {codex_dir} and add {add_target}")
            if not setup or verify:
                return ToolResult("codex", "skipped", detail=f"profile directory {codex_dir} does not exist")
            codex_dir.mkdir(parents=True, exist_ok=True)

    mp_raw = _run_cmd([binary, "plugin", "marketplace", "list", "--json"], env=env).stdout.decode("utf-8")
    marketplaces = (json.loads(mp_raw) if mp_raw.strip() else {}).get("marketplaces", [])
    mp = next((item for item in marketplaces if isinstance(item, dict) and item.get("name") == MARKETPLACE), None)
    if mp is None:
        if setup and local and repo is None:
            return ToolResult(
                "codex", "error", detail=f"cannot register local marketplace {MARKETPLACE} without a repository path"
            )
        add_target = str(repo.expanduser().resolve()) if local and repo is not None else MARKETPLACE_REPO
        if setup and dry_run:
            return ToolResult("codex", "dry-run", detail=f"would add {add_target}")
        if not setup or verify:
            return ToolResult("codex", "skipped", detail=f"marketplace {MARKETPLACE} not configured")
        _run_cmd([binary, "plugin", "marketplace", "add", add_target, "--json"], env=env)
        mp = (
            {"name": MARKETPLACE, "marketplaceSource": {"sourceType": "local", "source": add_target}}
            if local
            else {
                "name": MARKETPLACE,
                "marketplaceSource": {
                    "sourceType": "git",
                    "source": f"https://github.com/{MARKETPLACE_REPO}.git",
                },
            }
        )

    installed = _codex_installed(binary, expected, env)
    if not installed:
        return ToolResult("codex", "skipped", detail=f"no {MARKETPLACE} plugins installed")

    source_error, src_type = _validate_codex_marketplace(mp, repo=repo, local=local)
    if source_error:
        return ToolResult("codex", "error", detail=source_error)

    lagging = [entry for entry in installed if force or entry.get("version") != expected[entry["name"]]]
    if lagging and not verify and not local and not allow_remote_mutation:
        return ToolResult(
            "codex",
            "error",
            detail=f"cannot update codex from {ref_label}, use --ref origin/main without --no-fetch or pass --verify",
        )

    if dry_run:
        pending = [f"{e['name']} {e.get('version')}->{expected[e['name']]}" for e in lagging]
        return ToolResult(
            "codex",
            "dry-run" if pending else "ok",
            updated=pending,
            detail=f"{len(pending)} pending across {len(installed)} installed",
        )

    before_by_name = {entry["name"]: entry for entry in installed}
    updated: list[str] = []
    if not verify and lagging:
        lagging_names = [entry["name"] for entry in lagging]
        if src_type == "git":
            upgrade_raw = _run_cmd(
                [binary, "plugin", "marketplace", "upgrade", MARKETPLACE, "--json"], env=env
            ).stdout.decode("utf-8")
            if upgrade_raw.strip():
                upgrade_data = json.loads(upgrade_raw)
                if errs := upgrade_data.get("errors"):
                    return ToolResult("codex", "error", detail=f"marketplace upgrade errors: {errs}")
            installed = _codex_installed(binary, expected, env)
            current_by_name = {entry["name"]: entry for entry in installed}
            to_add = [
                name
                for name in lagging_names
                if force or current_by_name.get(name, {}).get("version") != expected[name]
            ]
        else:
            to_add = lagging_names

        for name in to_add:
            _run_cmd([binary, "plugin", "add", f"{name}@{MARKETPLACE}", "--json"], env=env)
        if to_add:
            installed = _codex_installed(binary, expected, env)
        after_by_name = {entry["name"]: entry for entry in installed}
        for name in lagging_names:
            if name in after_by_name:
                updated.append(f"{name}={after_by_name[name].get('version')}")
    else:
        after_by_name = before_by_name

    missing_drift = [f"{name}=missing (want {expected[name]})" for name in before_by_name if name not in after_by_name]
    version_drift = [
        f"{entry['name']}={entry.get('version')} (want {expected[entry['name']]})"
        for entry in installed
        if entry.get("version") != expected[entry["name"]]
    ]
    drift = missing_drift + version_drift
    status = "drift" if drift else ("updated" if updated else "ok")
    return ToolResult("codex", status, updated=updated, drift=drift, detail=f"{len(installed)} plugins checked")


def _extract_antigravity_sources(repo: Path, ref: str, names: list[str], dest: Path) -> Path:
    """Extract only the requested plugin directories and hook adapter from git ref.

    Args:
        repo (Path): Repository root path.
        ref (str): Git ref to export from.
        names (list[str]): Plugin directory names under plugins/.
        dest (Path): Empty destination directory for extraction.

    Returns:
        (Path): Destination directory containing extracted repository paths.
    """
    archive_paths = [".github/scripts/antigravity_hook.py", *(f"plugins/{name}" for name in names)]
    tar_bytes = _run_cmd(["git", "-C", str(repo), "archive", "--format=tar", ref, *archive_paths]).stdout
    with tarfile.open(fileobj=io.BytesIO(tar_bytes)) as tf:
        if hasattr(tarfile, "data_filter"):
            tf.extractall(dest, filter="data")
        else:
            tf.extractall(dest)
    return dest


def sync_antigravity_tool(
    repo: Path,
    ref: str | None,
    expected: dict[str, str],
    *,
    home: Path | None = None,
    verify: bool = False,
    dry_run: bool = False,
    sync_preset: bool = False,
    force: bool = False,
) -> ToolResult:
    """Sync and verify installed Antigravity plugins from ref or working tree.

    Args:
        repo (Path): Repository root holding plugin sources.
        ref (str | None): Git ref to read bundles from, or None for the working tree.
        expected (dict[str, str]): Expected plugin versions keyed by plugin name.
        home (Path | None, optional): Target home directory override for isolated runs.
        verify (bool, optional): Check installed versions without reinstalling when True.
        dry_run (bool, optional): Report pending updates without modifying files when True.
        sync_preset (bool, optional): Install curated preset and merge Antigravity config files.
        force (bool, optional): Reinstall target plugins even when versions match.

    Returns:
        (ToolResult): Sync or verification result for Antigravity.
    """
    binary = shutil.which("agy")
    if not binary:
        return ToolResult("antigravity", "skipped", detail="agy CLI not found")

    env = agy_env(home)
    installed = installed_agy_plugins(env)
    targets = [name for name in sorted(installed) if name in expected]
    config_template: dict | None = None
    if sync_preset:
        config_template = json.loads(_read_repo_text(repo, ref, ".gemini/config/config.json"))
        preset_names = [
            name
            for name, entry in config_template.get("plugins", {}).items()
            if entry.get("enabled") and name in expected
        ]
        targets = sorted(set(targets) | set(preset_names))

    if not targets:
        return ToolResult("antigravity", "skipped", detail=f"no {MARKETPLACE} plugins installed")

    lagging = [name for name in targets if force or installed.get(name, {}).get("version") != expected[name]]
    if dry_run:
        pending = [f"{name} {installed.get(name, {}).get('version', 'missing')}->{expected[name]}" for name in lagging]
        return ToolResult(
            "antigravity",
            "dry-run" if (pending or sync_preset) else "ok",
            updated=pending,
            detail=f"{len(pending)} pending across {len(targets)} plugins",
        )

    updated: list[str] = []
    if not verify:
        if lagging:
            with tempfile.TemporaryDirectory(prefix="ccs-agy-") as directory:
                src_root = (
                    _extract_antigravity_sources(repo, ref, lagging, Path(directory) / "src")
                    if ref is not None
                    else repo
                )
                run_agy_batch(
                    lagging,
                    "install",
                    env=env,
                    source_root=src_root,
                    binary=binary,
                    capture_output=True,
                )
            installed = installed_agy_plugins(env)
            updated = [f"{name}={installed[name].get('version')}" for name in lagging if name in installed]
        if config_template is not None:
            settings_template = json.loads(_read_repo_text(repo, ref, ".gemini/antigravity-cli/settings.json"))
            merge_home_files(
                home if home is not None else Path.home(),
                config_template=config_template,
                settings_template=settings_template,
            )

    drift = [
        f"{name}={installed.get(name, {}).get('version', 'missing')} (want {expected[name]})"
        for name in targets
        if installed.get(name, {}).get("version") != expected[name]
    ]
    status = "drift" if drift else ("updated" if updated else "ok")
    return ToolResult("antigravity", status, updated=updated, drift=drift, detail=f"{len(targets)} plugins checked")


def _run_tool(fn: tuple[str, Callable[[], ToolResult]]) -> ToolResult:
    """Invoke a single tool handler and capture CLI or JSON failures as ToolResult errors.

    Args:
        fn (tuple): Tool name and zero-argument callable returning a ToolResult.

    Returns:
        (ToolResult): Returned result, or an error ToolResult on expected runtime exceptions.
    """
    tool_name, runner = fn
    try:
        return runner()
    except (subprocess.CalledProcessError, json.JSONDecodeError, ValueError, KeyError, OSError) as exc:
        detail = str(exc)
        if isinstance(exc, subprocess.CalledProcessError):
            stderr = (
                exc.stderr.decode(errors="replace").strip()
                if isinstance(exc.stderr, bytes)
                else (exc.stderr or "").strip()
            )
            detail = stderr or str(exc)
        return ToolResult(tool_name, "error", detail=detail)


def _evaluate_tools(
    repo: Path,
    selected_ref: str | None,
    tools: tuple[str, ...],
    *,
    local: bool,
    home: Path | None,
    verify: bool,
    dry_run: bool,
    setup: bool,
    sync_preset: bool,
    force: bool,
    allow_remote_mutation: bool,
    ref_label: str,
) -> list[ToolResult]:
    """Load expected versions for selected_ref and run every requested tool handler.

    Args:
        repo (Path): Repository root path.
        selected_ref (str | None): Git ref to read manifests from, or None for working tree.
        tools (tuple[str, ...]): Ordered subset of tools to evaluate.
        local (bool): Expect local marketplaces matching repo when True.
        home (Path | None): Target home directory override for isolated runs.
        verify (bool): Check versions without modifying installations when True.
        dry_run (bool): Report pending changes without applying them when True.
        setup (bool): Register missing Claude or Codex marketplaces when True.
        sync_preset (bool): Apply Antigravity preset and settings templates when True.
        force (bool): Reinstall plugins even when versions already match.
        allow_remote_mutation (bool): Permit remote Claude/Codex updates when tracking origin/main.
        ref_label (str): Human-readable ref string for mutation diagnostics.

    Returns:
        (list[ToolResult]): Ordered results corresponding to tools.
    """
    if not tools:
        return []
    loaded = expected_versions(repo, selected_ref, tools)
    handlers = {
        "claude": lambda: sync_claude(
            loaded["claude"],
            repo=repo,
            local=local,
            home=home,
            verify=verify,
            dry_run=dry_run,
            setup=setup,
            force=force,
            allow_remote_mutation=allow_remote_mutation,
            ref_label=ref_label,
        ),
        "codex": lambda: sync_codex(
            loaded["codex"],
            repo=repo,
            local=local,
            home=home,
            verify=verify,
            dry_run=dry_run,
            setup=setup,
            force=force,
            allow_remote_mutation=allow_remote_mutation,
            ref_label=ref_label,
        ),
        "antigravity": lambda: sync_antigravity_tool(
            repo,
            selected_ref,
            loaded["antigravity"],
            home=home,
            verify=verify,
            dry_run=dry_run,
            sync_preset=sync_preset,
            force=force,
        ),
    }
    return [_run_tool((tool, handlers[tool])) for tool in tools]


def run_sync(
    repo: Path = DEFAULT_REPO,
    *,
    ref: str = "origin/main",
    tools: tuple[str, ...] = TOOLS,
    home: Path | None = None,
    local: bool = False,
    fetch: bool = True,
    verify: bool = False,
    dry_run: bool = False,
    setup: bool = False,
    sync_preset: bool = False,
    force: bool = False,
    if_changed: bool = False,
    state_file: Path | None = None,
) -> tuple[str | None, list[ToolResult]]:
    """Run plugin synchronization or verification across the requested tools.

    Args:
        repo (Path, optional): Repository root holding plugin manifests.
        ref (str, optional): Git ref to synchronize against when local is False.
        tools (tuple[str, ...], optional): Subset of tools to process.
        home (Path | None, optional): Target home directory override for isolated runs.
        local (bool, optional): Read working tree manifests and bundles instead of git ref.
        fetch (bool, optional): Fetch origin before resolving origin/* refs.
        verify (bool, optional): Check installed versions without running updates.
        dry_run (bool, optional): Report planned updates without modifying installed plugins.
        setup (bool, optional): Register missing Claude or Codex marketplaces when updating.
        sync_preset (bool, optional): Apply curated Antigravity preset and settings when updating.
        force (bool, optional): Reinstall or update all target plugins even if versions match.
        if_changed (bool, optional): Skip remote updates when cached state SHA and local verify match.
        state_file (Path | None, optional): JSON state path used by if_changed caching.

    Returns:
        (tuple): Resolved source SHA (or None) and per-tool ToolResult list.
    """
    short_circuit = False
    cached = _read_state(state_file) if state_file is not None and not verify and not dry_run else {}
    head_sha: str | None = None
    if (
        if_changed
        and state_file is not None
        and not verify
        and not dry_run
        and not force
        and not local
        and not setup
        and not sync_preset
    ):
        head_sha = remote_head_sha(repo, ref, fetch_remote=fetch)
        if (
            head_sha
            and cached.get("sha") == head_sha
            and set(tools).issubset(set(cached.get("tools", [])))
            and _git_has_checkout(repo)
            and _has_commit(repo, head_sha)
        ):
            short_circuit = True

    ref_label = f"{ref} (--no-fetch)" if not fetch and ref == "origin/main" else ref
    if short_circuit:
        assert head_sha is not None
        sha = head_sha
        allow_remote = ref == "origin/main" and fetch
        results = _evaluate_tools(
            repo,
            sha,
            tools,
            local=local,
            home=home,
            verify=False,
            dry_run=False,
            setup=False,
            sync_preset=False,
            force=False,
            allow_remote_mutation=allow_remote,
            ref_label=ref_label,
        )
        if not any(r.updated for r in results) and all(r.status in ("ok", "skipped") for r in results):
            short = sha[:7]
            return sha, [
                ToolResult(
                    r.tool,
                    r.status,
                    skipped=r.skipped,
                    detail=f"unchanged at {short} ({r.detail})" if r.status == "ok" else r.detail,
                )
                for r in results
            ]
    else:
        sha = resolve_ref(repo, ref, local=local, fetch=fetch)
        allow_remote = local or (sha is not None and ref == "origin/main" and fetch)
        results = _evaluate_tools(
            repo,
            sha,
            tools,
            local=local,
            home=home,
            verify=verify,
            dry_run=dry_run,
            setup=setup,
            sync_preset=sync_preset,
            force=force,
            allow_remote_mutation=allow_remote,
            ref_label=ref_label,
        )

    if (
        state_file is not None
        and sha is not None
        and not verify
        and not dry_run
        and all(r.status in ("ok", "updated", "skipped") for r in results)
    ):
        prior_tools = cached.get("tools", []) if cached.get("sha") == sha else []
        verified_tools = sorted(set(prior_tools) | set(tools))
        write_json(state_file, {"sha": sha, "tools": verified_tools})

    return sha, results


def _format_summary(sha: str | None, results: list[ToolResult]) -> str:
    """Format a human-readable summary across all checked tools.

    Args:
        sha (str | None): Resolved commit SHA or None for working tree mode.
        results (list[ToolResult]): Per-tool sync or verification outcomes.

    Returns:
        (str): Multi-line summary ready for terminal output.
    """
    lines = [f"ccs plugin sync ({sha[:7] if sha else 'working-tree'}):"]
    for res in results:
        line = f"  {res.tool}: {res.status}"
        if res.detail:
            line += f" ({res.detail})"
        lines.append(line)
        for item in res.updated:
            lines.append(f"    updated: {item}")
        for item in res.drift:
            lines.append(f"    drift: {item}")
        for item in res.skipped:
            lines.append(f"    skipped: {item}")
    return "\n".join(lines)


def _safe_print(text: str) -> None:
    """Print text cleanly without raising UnicodeEncodeError on legacy console encodings.

    Args:
        text (str): Text line or summary block to emit on stdout.
    """
    encoding = getattr(sys.stdout, "encoding", None) or "utf-8"
    print(text.encode(encoding, errors="replace").decode(encoding, errors="replace"))


def main() -> int:
    """Parse CLI flags, run sync or verify, and exit non-zero on drift or errors.

    Returns:
        (int): Process exit code, zero when all tools succeed or skip cleanly.
    """
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", type=Path, default=DEFAULT_REPO)
    parser.add_argument("--ref", default="origin/main")
    parser.add_argument("--tools", nargs="+", choices=TOOLS, default=list(TOOLS))
    parser.add_argument("--home", type=Path)
    parser.add_argument("--local", action="store_true", help="Read working tree instead of git ref")
    parser.add_argument("--no-fetch", action="store_true", help="Do not fetch origin before reading ref")
    parser.add_argument("--verify", action="store_true", help="Verify installed versions without updating")
    parser.add_argument("--dry-run", action="store_true", help="Show pending updates without modifying tools")
    parser.add_argument("--setup", action="store_true", help="Add claude-settings marketplace if absent")
    parser.add_argument(
        "--sync-preset",
        action="store_true",
        help="Install and merge Antigravity curated preset and settings",
    )
    parser.add_argument("--force", action="store_true", help="Reinstall plugins even when versions match")
    parser.add_argument("--if-changed", action="store_true", help="Skip remote updates when cached SHA matches")
    parser.add_argument("--state-file", type=Path)
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()

    sha, results = run_sync(
        args.repo,
        ref=args.ref,
        tools=tuple(dict.fromkeys(args.tools)),
        home=args.home,
        local=args.local,
        fetch=not args.no_fetch,
        verify=args.verify,
        dry_run=args.dry_run,
        setup=args.setup,
        sync_preset=args.sync_preset,
        force=args.force,
        if_changed=args.if_changed,
        state_file=args.state_file,
    )
    ok = all(r.status in ("ok", "updated", "skipped", "dry-run") for r in results)
    if args.json:
        payload = {
            "sha": sha,
            "ok": ok,
            "tools": [asdict(r) for r in results],
        }
        print(json.dumps(payload, indent=2))
    else:
        _safe_print(_format_summary(sha, results))

    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
