#!/usr/bin/env python3
"""Unit tests for the zero-leak 1Password vault audit script."""

from __future__ import annotations

import io
import json
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "skills" / "onepassword" / "scripts"))
import audit_vault


def _item(
    item_id: str,
    title: str,
    *,
    category: str = "LOGIN",
    additional_information: str = "",
    urls: list[str] | None = None,
) -> dict:
    return {
        "id": item_id,
        "title": title,
        "category": category,
        "additional_information": additional_information,
        "urls": [{"href": href} for href in (urls or [])],
    }


class AuditVaultTests(unittest.TestCase):
    """Verify host normalization, duplicate detection, and zero-leak guarantees."""

    def test_normalize_host_strips_auth_subdomains_and_keeps_app_hosts_distinct(self) -> None:
        """Verify auth subdomains collapse while distinct product subdomains and query schemes parse."""
        self.assertEqual(audit_vault.normalize_host("aws.amazon.com"), "aws.amazon.com")
        self.assertEqual(audit_vault.normalize_host("https://accounts.google.com/v3/signin"), "google.com")
        self.assertEqual(audit_vault.normalize_host("https://us05web.zoom.us/profile"), "zoom.us")
        self.assertEqual(audit_vault.normalize_host("https://alim.akyonlabs.com"), "alim.akyonlabs.com")
        self.assertEqual(audit_vault.normalize_host("https://desk.akyonlabs.com"), "desk.akyonlabs.com")
        self.assertEqual(audit_vault.normalize_host("example.com/cb?next=https://other.test"), "example.com")
        self.assertEqual(audit_vault.normalize_host("mailto:user@example.com"), "")

    def test_duplicate_title_flags_domain_variants(self) -> None:
        """Flag domain-prefixed title duplicates while leaving distinct accounts alone."""
        items = [
            _item("1", "google.com (fcakyon)"),
            _item("2", "accounts.google.com (fcakyon)"),
            _item("3", "Google (fatihcagatayakyon@gmail.com)"),
        ]
        report = audit_vault.audit_items(items)
        groups = report["findings"]["duplicate_title"]
        self.assertEqual(len(groups), 1)
        self.assertEqual([it["id"] for it in groups[0]["items"]], ["2", "1"])

    def test_duplicate_domain_account_handles_bare_vs_email_and_ignores_placeholders(self) -> None:
        """Match bare handles to email addresses on one host without merging separate emails or SSO text."""
        items = [
            _item("g1a", "Google (fcakyon)", additional_information="fcakyon", urls=["https://google.com"]),
            _item(
                "g1b", "Google alt (fcakyon)", additional_information="fcakyon", urls=["https://accounts.google.com"]
            ),
            _item(
                "g2a",
                "Google (fcakyon@gmail.com)",
                additional_information="fcakyon@gmail.com",
                urls=["https://accounts.google.com"],
            ),
            _item(
                "g2b",
                "Google alt2 (fcakyon@gmail.com)",
                additional_information="fcakyon@gmail.com",
                urls=["https://google.com"],
            ),
            _item(
                "g3",
                "Google (fatih@ultralytics.com)",
                additional_information="fatih@ultralytics.com",
                urls=["https://google.com"],
            ),
            _item(
                "g4",
                "Google (fatih@safevideo.ai)",
                additional_information="fatih@safevideo.ai",
                urls=["https://google.com"],
            ),
            _item("s1", "Linear", additional_information="Signs in with Google", urls=["https://linear.app"]),
            _item("s2", "Linear alt", additional_information="\u2014", urls=["https://linear.app"]),
        ]
        report = audit_vault.audit_items(items)
        groups = report["findings"]["duplicate_domain_account"]
        self.assertEqual(len(groups), 1)
        self.assertEqual([it["id"] for it in groups[0]["items"]], ["g1a", "g2a", "g1b", "g2b"])

    def test_standalone_secret_matches_parent_login(self) -> None:
        """Detect standalone API credential or password items beside an existing LOGIN parent."""
        items = [
            _item("cf1", "Cloudflare", urls=["https://dash.cloudflare.com"]),
            _item("cf2", "Cloudflare API Key", category="API_CREDENTIAL"),
            _item("gh1", "github.com (fcakyon)", urls=["https://github.com"]),
            _item("other", "Isolated Token", category="API_CREDENTIAL"),
        ]
        report = audit_vault.audit_items(items)
        standalone = report["findings"]["standalone_secret"]
        self.assertEqual(len(standalone), 1)
        self.assertEqual(standalone[0]["id"], "cf2")
        self.assertEqual(standalone[0]["parent_titles"], ["Cloudflare"])

    def test_secret_in_url_flags_tokens_without_leaking_values(self) -> None:
        """Report exposed OAuth callback parameter names without printing raw tokens or credentials."""
        raw_jwt = "eyJhbGciOiJSUzI1NiJ9.super_secret_payload_value"
        raw_pass = "super_secret_url_password_123"
        raw_access = "tok_live_never_leak_this_secret"
        items = [
            _item("u1", "Cloudflare", urls=[f"https://dash.cloudflare.com/login/google?oidcJwt={raw_jwt}"]),
            _item("u2", "Supabase", urls=[f"https://supabase.com/dashboard#access_token={raw_access}"]),
            _item("u3", "Proxy", urls=[f"alice:{raw_pass}@proxy.example.com/cb?next=https://app.test"]),
            _item("u4", "SPA", urls=[f"https://spa.example.com/#/callback?access_token={raw_access}"]),
            _item(
                "u5", "FragNext", urls=[f"https://app.example.com/#access_token={raw_access}&next=https://x.test/?a=1"]
            ),
            _item("u6", "Mail", urls=["mailto:alice@example.com"]),
        ]
        report = audit_vault.audit_items(items)
        rendered_text = audit_vault.format_report(report)
        rendered_json = json.dumps(report)
        self.assertEqual(len(report["findings"]["secret_in_url"]), 5)
        for leak in (raw_jwt, raw_pass, raw_access):
            self.assertNotIn(leak, rendered_text)
            self.assertNotIn(leak, rendered_json)

    def test_deep_audit_finds_duplicate_labels_and_hashes_without_leaking_secrets(self) -> None:
        """Detect repeated field labels and shared secret hashes while excluding login passwords."""
        shared_key = "sk_live_very_secret_shared_token_value"
        shared_pw = "shared_login_password_value_1234"
        items = [
            _item("i1", "OpenAI (fcakyon@gmail.com)", urls=["https://openai.com"]),
            _item("i2", "OpenAI (fatih@ultralytics)", urls=["https://platform.openai.com"]),
            _item("i3", "Canva", additional_information="user@example.com", urls=["https://canva.com"]),
        ]
        details = [
            {
                "id": "i1",
                "title": "OpenAI (fcakyon@gmail.com)",
                "fields": [
                    {
                        "id": "password",
                        "label": "password",
                        "type": "CONCEALED",
                        "purpose": "PASSWORD",
                        "value": shared_pw,
                    },
                    {"id": "f1", "label": "fcakyon-openai-apikey", "type": "CONCEALED", "value": shared_key},
                    {"id": "f2", "label": "OPENAI_API_KEY", "type": "CONCEALED", "value": shared_key},
                ],
            },
            {
                "id": "i2",
                "title": "OpenAI (fatih@ultralytics)",
                "fields": [
                    {
                        "id": "password",
                        "label": "password",
                        "type": "CONCEALED",
                        "purpose": "PASSWORD",
                        "value": shared_pw,
                    },
                ],
            },
            {
                "id": "i3",
                "title": "Canva",
                "fields": [
                    {"id": "username", "label": "username", "type": "STRING", "value": "user@example.com"},
                    {"id": "custom1", "label": "username", "type": "STRING", "value": "alt"},
                ],
            },
        ]
        report = audit_vault.audit_items(items, details=details)
        self.assertEqual(
            report["findings"]["duplicate_field_label"], [{"id": "i3", "title": "Canva", "labels": ["username"]}]
        )
        self.assertEqual(len(report["findings"]["duplicate_secret_value"]), 1)
        self.assertEqual(report["findings"]["duplicate_secret_value"][0]["sha12"], audit_vault.sha12(shared_key))
        rendered_text = audit_vault.format_report(report)
        rendered_json = json.dumps(report)
        self.assertNotIn(shared_key, rendered_text)
        self.assertNotIn(shared_key, rendered_json)
        self.assertNotIn(shared_pw, rendered_json)

    def test_clean_vault_and_cli_exit_codes(self) -> None:
        """Return exit code 0 when clean and exit code 1 when findings exist."""
        clean_items = [
            _item(
                "c1",
                "Alim (alim.akyonlabs.com)",
                additional_information="admin@alim.test",
                urls=["https://alim.akyonlabs.com"],
            )
        ]
        dirty_items = [
            *clean_items,
            _item(
                "c2",
                "Alim (alim.akyonlabs.com)",
                additional_information="admin@alim.test",
                urls=["https://alim.akyonlabs.com"],
            ),
        ]

        with (
            mock.patch.object(audit_vault, "fetch_vault_items", return_value=clean_items),
            mock.patch("sys.stdout", new_callable=io.StringIO),
        ):
            self.assertEqual(audit_vault.main(["--vault", "agent-vault"]), 0)

        with (
            mock.patch.object(audit_vault, "fetch_vault_items", return_value=dirty_items),
            mock.patch("sys.stdout", new_callable=io.StringIO),
        ):
            self.assertEqual(audit_vault.main(["--vault", "agent-vault", "--json"]), 1)


if __name__ == "__main__":
    unittest.main()
