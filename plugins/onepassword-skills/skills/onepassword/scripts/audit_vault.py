#!/usr/bin/env python3
"""Audit a 1Password vault for duplicate entries, drift, and exposed URL tokens without printing secrets."""

from __future__ import annotations

import argparse
import concurrent.futures
import hashlib
import json
import re
import subprocess
import sys
from collections import defaultdict
from typing import Any
from urllib.parse import ParseResult, parse_qsl, urlparse

AUTH_SUBDOMAINS = frozenset(
    {
        "www",
        "m",
        "accounts",
        "account",
        "myaccount",
        "login",
        "signin",
        "auth",
        "sso",
        "id",
        "idmsa",
        "dash",
        "dashboard",
        "console",
        "portal",
        "panel",
        "cloud",
        "platform",
        "app",
        "us05web",
    }
)
COMMON_TLDS = frozenset({"com", "ai", "io", "dev", "org", "net", "us", "me", "to", "co", "app"})
SCHEME_RE = re.compile(r"^[a-z][a-z0-9+.-]*://", re.I)
NON_AUTHORITY_RE = re.compile(r"^(mailto|javascript|data|tel):", re.I)
SECRET_PARAM_RE = re.compile(
    r"(^|_)(access_token|refresh_token|id_token|oidcjwt|provider_token|token|code|api_key|apikey|secret|jwt|password)$",
    re.I,
)
MIN_SECRET_LEN = 12


def sha12(value: str) -> str:
    """Compute a 12-character truncated SHA-256 hex digest.

    Args:
        value (str): Input text to hash.

    Returns:
        (str): First 12 lowercase hexadecimal characters of the SHA-256 digest.
    """
    return hashlib.sha256(value.encode()).hexdigest()[:12]


def _parse_url(raw_url: str) -> ParseResult | None:
    text = raw_url.strip()
    if not text:
        return None
    if not SCHEME_RE.match(text):
        if NON_AUTHORITY_RE.match(text):
            return None
        text = f"https:{text}" if text.startswith("//") else f"https://{text}"
    try:
        return urlparse(text)
    except ValueError:
        return None


def normalize_host(raw_url: str) -> str:
    """Normalize a URL or hostname by stripping leading auth subdomains.

    Args:
        raw_url (str): Raw URL or bare hostname from a 1Password item.

    Returns:
        (str): Lowercase normalized hostname, or empty string when absent.
    """
    parsed = _parse_url(raw_url)
    host = (parsed.hostname or "").lower().strip(".") if parsed else ""
    if not host:
        return ""
    parts = host.split(".")
    while len(parts) > 2 and parts[0] in AUTH_SUBDOMAINS:
        parts.pop(0)
    return ".".join(parts)


def url_secret_reasons(raw_url: str) -> list[str]:
    """Inspect a saved URL for embedded credentials or OAuth callback tokens.

    Args:
        raw_url (str): Raw URL string stored on a vault item.

    Returns:
        (list[str]): Parameter labels indicating secret exposure without raw token values.
    """
    parsed = _parse_url(raw_url)
    if not parsed:
        return []
    reasons: list[str] = []
    if parsed.username or parsed.password:
        reasons.append("userinfo")
    fragment_query = parsed.fragment
    if "?" in fragment_query and (fragment_query.startswith("/") or "=" not in fragment_query.split("?", 1)[0]):
        fragment_query = fragment_query.split("?", 1)[1]
    for part_name, raw_part in (("query", parsed.query), ("fragment", fragment_query)):
        for key, val in parse_qsl(raw_part, keep_blank_values=False):
            if SECRET_PARAM_RE.search(key) and len(val) >= 8:
                reasons.append(f"{part_name}:{key}")
    return reasons


def parse_title(title: str) -> dict[str, str]:
    """Split an item title into its normalized base service name and account qualifier.

    Args:
        title (str): 1Password item title.

    Returns:
        (dict[str, str]): Mapping with lowercase normalized ``base`` and ``account`` keys.
    """
    matched = re.match(r"^(.*?)\s*\(([^()]+)\)\s*$", title.strip())
    raw_base, raw_acct = (matched.group(1), matched.group(2)) if matched else (title.strip(), "")
    base = raw_base.lower().strip()
    if "." in base and " " not in base:
        host = normalize_host(base)
        parts = host.split(".")
        base = parts[0] if len(parts) == 2 and parts[1] in COMMON_TLDS else host
    cleaned = re.sub(r"[^a-z0-9]+", " ", base).strip()
    return {"base": cleaned, "account": raw_acct.strip().lower()}


def extract_account(item: dict[str, Any]) -> str:
    """Extract the normalized account identifier from item summary metadata.

    Args:
        item (dict[str, Any]): Summary item dictionary from ``op item list --format json``.

    Returns:
        (str): Lowercase account handle or email, or empty string if unavailable.
    """
    info = (item.get("additional_information") or "").strip()
    lower_info = info.lower()
    if info and info not in ("-", "\u2013", "\u2014") and not lower_info.startswith(("signs in with", "sign in with")):
        return lower_info
    return parse_title(item.get("title") or "")["account"]


def _item_hosts(item: dict[str, Any]) -> list[str]:
    hosts = {normalize_host(url.get("href") or "") for url in (item.get("urls") or []) if url and url.get("href")}
    hosts.discard("")
    return sorted(hosts)


def _find_duplicate_titles(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    by_key: dict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)
    for item in items:
        parsed = parse_title(item.get("title") or "")
        if parsed["base"]:
            by_key[(parsed["base"], parsed["account"])].append(item)
    groups: list[dict[str, Any]] = []
    for (base, account), raw_items in sorted(by_key.items()):
        if len(raw_items) > 1:
            entries = sorted(
                (
                    {
                        "id": it.get("id") or "",
                        "title": it.get("title") or "",
                        "category": it.get("category") or "",
                    }
                    for it in raw_items
                ),
                key=lambda entry: (entry["title"].lower(), entry["id"]),
            )
            groups.append({"normalized_base": base, "account": account, "items": entries})
    return groups


def _find_duplicate_domain_accounts(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    by_host_acct: dict[str, dict[str, list[dict[str, Any]]]] = defaultdict(lambda: defaultdict(list))
    for item in items:
        if item.get("category") != "LOGIN":
            continue
        account = extract_account(item)
        if not account:
            continue
        for host in _item_hosts(item):
            by_host_acct[host][account].append(item)

    merged_by_ids: dict[tuple[str, ...], dict[str, Any]] = {}

    def record_group(host: str, accounts: list[str], raw_items: list[dict[str, Any]]) -> None:
        unique = {it["id"]: it for it in raw_items if it.get("id")}
        if len(unique) < 2:
            return
        ids_key = tuple(sorted(unique))
        if ids_key not in merged_by_ids:
            merged_by_ids[ids_key] = {
                "hosts": set(),
                "accounts": set(),
                "items": [
                    {"id": it["id"], "title": it.get("title") or ""}
                    for it in sorted(unique.values(), key=lambda x: ((x.get("title") or "").lower(), x["id"]))
                ],
            }
        bucket = merged_by_ids[ids_key]
        bucket["hosts"].add(host)
        bucket["accounts"].update(accounts)

    for host, acct_map in by_host_acct.items():
        merged_accounts: set[str] = set()
        for account, email_items in acct_map.items():
            if "@" in account:
                bare = account.split("@", 1)[0]
                if bare in acct_map:
                    merged_accounts.update((bare, account))
                    record_group(host, [bare, account], acct_map[bare] + email_items)
        for account, group in acct_map.items():
            if len(group) > 1 and account not in merged_accounts:
                record_group(host, [account], group)

    rendered = [
        {"hosts": sorted(entry["hosts"]), "accounts": sorted(entry["accounts"]), "items": entry["items"]}
        for entry in merged_by_ids.values()
    ]
    return sorted(rendered, key=lambda entry: (entry["hosts"], entry["accounts"]))


def _find_standalone_secrets(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    login_by_host: dict[str, list[str]] = defaultdict(list)
    login_by_base: dict[str, list[str]] = defaultdict(list)
    for item in items:
        if item.get("category") != "LOGIN":
            continue
        title = item.get("title") or ""
        for host in _item_hosts(item):
            login_by_host[host].append(title)
        base = parse_title(title)["base"]
        if len(base) >= 3:
            login_by_base[base].append(title)

    findings: list[dict[str, Any]] = []
    for item in items:
        if item.get("category") == "LOGIN":
            continue
        parents: set[str] = set()
        for host in _item_hosts(item):
            parents.update(login_by_host.get(host, []))
        words = parse_title(item.get("title") or "")["base"].split()
        prefix = ""
        for word in words:
            prefix = f"{prefix} {word}" if prefix else word
            if prefix in login_by_base:
                parents.update(login_by_base[prefix])
        if parents:
            findings.append(
                {
                    "id": item.get("id") or "",
                    "title": item.get("title") or "",
                    "category": item.get("category") or "",
                    "parent_titles": sorted(parents),
                }
            )
    return sorted(findings, key=lambda entry: (entry["title"].lower(), entry["id"]))


def _find_secret_urls(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    findings: list[dict[str, Any]] = []
    for item in items:
        for url in item.get("urls") or []:
            if not url:
                continue
            href = url.get("href") or ""
            reasons = url_secret_reasons(href)
            if reasons:
                findings.append(
                    {
                        "id": item.get("id") or "",
                        "title": item.get("title") or "",
                        "host": normalize_host(href),
                        "reasons": sorted(set(reasons)),
                    }
                )
    return sorted(findings, key=lambda entry: (entry["title"].lower(), entry["host"], entry["id"]))


def _find_deep_field_issues(details: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    duplicate_labels: list[dict[str, Any]] = []
    by_digest: dict[str, list[dict[str, str]]] = defaultdict(list)

    for item in details:
        label_counts: dict[str, int] = defaultdict(int)
        item_id = item.get("id") or ""
        title = item.get("title") or ""
        for field in item.get("fields") or []:
            if not field:
                continue
            label = (field.get("label") or "").strip()
            value = field.get("value") or ""
            if label:
                label_counts[label.lower()] += 1
            if field.get("type") == "CONCEALED" and len(value) >= MIN_SECRET_LEN and field.get("purpose") != "PASSWORD":
                by_digest[sha12(value)].append({"id": item_id, "title": title, "label": label or field.get("id") or ""})
        repeated = sorted(lbl for lbl, count in label_counts.items() if count > 1)
        if repeated:
            duplicate_labels.append({"id": item_id, "title": title, "labels": repeated})

    duplicate_secrets = [
        {
            "sha12": digest,
            "fields": sorted(entries, key=lambda entry: (entry["title"].lower(), entry["label"].lower(), entry["id"])),
        }
        for digest, entries in sorted(by_digest.items())
        if len(entries) > 1
    ]
    return sorted(duplicate_labels, key=lambda entry: (entry["title"].lower(), entry["id"])), duplicate_secrets


def audit_items(
    items: list[dict[str, Any]],
    details: list[dict[str, Any]] | None = None,
    vault: str = "agent-vault",
) -> dict[str, Any]:
    """Run all structural and optional deep digest audits on vault item data.

    Args:
        items (list[dict[str, Any]]): Summary items returned by ``op item list --format json``.
        details (list[dict[str, Any]], optional): Full items returned by ``op item get --format json``.
        vault (str, optional): Audited vault name for report metadata.

    Returns:
        (dict[str, Any]): Structured zero-leak audit report.
    """
    safe_items = [item for item in items if isinstance(item, dict)]
    safe_details = [item for item in details if isinstance(item, dict)] if details is not None else None
    findings: dict[str, list[dict[str, Any]]] = {
        "duplicate_title": _find_duplicate_titles(safe_items),
        "duplicate_domain_account": _find_duplicate_domain_accounts(safe_items),
        "standalone_secret": _find_standalone_secrets(safe_items),
        "secret_in_url": _find_secret_urls(safe_items),
    }
    if safe_details is not None:
        dup_labels, dup_secrets = _find_deep_field_issues(safe_details)
        findings["duplicate_field_label"] = dup_labels
        findings["duplicate_secret_value"] = dup_secrets
    finding_count = sum(len(entries) for entries in findings.values())
    return {
        "vault": vault,
        "item_count": len(safe_items),
        "deep": safe_details is not None,
        "finding_count": finding_count,
        "findings": findings,
    }


def fetch_vault_items(vault: str) -> list[dict[str, Any]]:
    """Fetch active item summaries from a 1Password vault via the ``op`` CLI.

    Args:
        vault (str): Target 1Password vault name or ID.

    Returns:
        (list[dict[str, Any]]): Parsed JSON array of active vault items.
    """
    raw = subprocess.check_output(
        ["op", "item", "list", "--vault", vault, "--format", "json"],
        text=True,
        encoding="utf-8",
        stderr=subprocess.DEVNULL,
    )
    data = json.loads(raw)
    return data if isinstance(data, list) else []


def fetch_item_details(vault: str, items: list[dict[str, Any]], workers: int) -> list[dict[str, Any]]:
    """Fetch full item JSON objects concurrently via the ``op`` CLI without printing values.

    Args:
        vault (str): Target 1Password vault name or ID.
        items (list[dict[str, Any]]): Active vault items to inspect.
        workers (int): Maximum concurrent ``op item get`` worker threads.

    Returns:
        (list[dict[str, Any]]): Parsed JSON details for every vault item.
    """
    valid_items = [item for item in items if isinstance(item, dict) and item.get("id")]
    if not valid_items:
        return []

    def fetch_one(item: dict[str, Any]) -> dict[str, Any]:
        raw = subprocess.check_output(
            ["op", "item", "get", item["id"], "--vault", vault, "--format", "json"],
            text=True,
            encoding="utf-8",
            stderr=subprocess.DEVNULL,
        )
        data = json.loads(raw)
        return data if isinstance(data, dict) else {}

    if len(valid_items) == 1 or workers <= 1:
        return [fetch_one(item) for item in valid_items]

    results: list[dict[str, Any]] = []
    executor = concurrent.futures.ThreadPoolExecutor(max_workers=workers)
    try:
        futures = [executor.submit(fetch_one, item) for item in valid_items]
        for future in concurrent.futures.as_completed(futures):
            results.append(future.result())
    except BaseException:
        executor.shutdown(wait=False, cancel_futures=True)
        raise
    executor.shutdown(wait=True)
    return results


def format_report(report: dict[str, Any]) -> str:
    """Render a concise zero-leak plain-text summary of audit findings.

    Args:
        report (dict[str, Any]): Audit report returned by ``audit_items``.

    Returns:
        (str): Multi-line human-readable report.
    """
    lines = [
        f"1Password audit ({report['vault']}): "
        f"{report['item_count']} items scanned, {report['finding_count']} findings",
        "Note: read-only Service Accounts cannot inspect the built-in Personal vault.",
    ]
    findings = report["findings"]
    for group in findings["duplicate_title"]:
        titles = ", ".join(f"{it['title']} [{it['id']}]" for it in group["items"])
        lines.append(f"- [duplicate_title] {group['normalized_base']} ({group['account'] or '-'}): {titles}")
    for group in findings["duplicate_domain_account"]:
        titles = ", ".join(f"{it['title']} [{it['id']}]" for it in group["items"])
        lines.append(
            f"- [duplicate_domain_account] hosts={','.join(group['hosts'])} "
            f"accounts={','.join(group['accounts'])}: {titles}"
        )
    for entry in findings["standalone_secret"]:
        parents = ", ".join(entry["parent_titles"])
        lines.append(
            f"- [standalone_secret] {entry['title']} [{entry['id']}] ({entry['category']}) -> matches {parents}"
        )
    for entry in findings["secret_in_url"]:
        lines.append(
            f"- [secret_in_url] {entry['title']} [{entry['id']}] host={entry['host']} "
            f"params={','.join(entry['reasons'])}"
        )
    for entry in findings.get("duplicate_field_label", []):
        lines.append(f"- [duplicate_field_label] {entry['title']} [{entry['id']}] labels={','.join(entry['labels'])}")
    for group in findings.get("duplicate_secret_value", []):
        fields = ", ".join(f"{fld['title']}.{fld['label']} [{fld['id']}]" for fld in group["fields"])
        lines.append(f"- [duplicate_secret_value] sha12={group['sha12']}: {fields}")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    """Run the 1Password vault audit CLI.

    Args:
        argv (list[str], optional): Command-line arguments overriding ``sys.argv``.

    Returns:
        (int): Exit code 0 when clean, 1 when findings exist, or 2 when ``op`` CLI or JSON parsing fails.
    """
    parser = argparse.ArgumentParser(
        description="Audit a 1Password vault for duplicates and drift without leaking values."
    )
    parser.add_argument("--vault", default="agent-vault", help="Vault name or ID to audit")
    parser.add_argument("--deep", action="store_true", help="Inspect fields and compare sha12 digests")
    parser.add_argument("--json", action="store_true", dest="as_json", help="Emit JSON output instead of text")
    parser.add_argument("--workers", type=int, default=8, help="Concurrent op item get workers for --deep")
    args = parser.parse_args(argv)

    try:
        items = fetch_vault_items(args.vault)
        details = fetch_item_details(args.vault, items, args.workers) if args.deep else None
    except FileNotFoundError:
        print("op CLI not found on PATH", file=sys.stderr)
        return 2
    except subprocess.CalledProcessError as exc:
        print(f"op CLI failed with exit code {exc.returncode}", file=sys.stderr)
        return 2
    except UnicodeDecodeError:
        print("invalid UTF-8 output from op CLI", file=sys.stderr)
        return 2
    except json.JSONDecodeError as exc:
        print(f"invalid JSON from op CLI at line {exc.lineno} column {exc.colno}", file=sys.stderr)
        return 2

    report = audit_items(items, details=details, vault=args.vault)
    print(json.dumps(report, indent=2) if args.as_json else format_report(report))
    return 1 if report["finding_count"] else 0


if __name__ == "__main__":
    sys.exit(main())
