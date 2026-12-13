#!/usr/bin/env python3
"""Unit tests for the zendriver helper CLI."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "skills" / "zendriver" / "scripts"))
import zd_browse


class ZdBrowseTests(unittest.TestCase):
    """Verify helper validation, inspect JS generation, TOTP timing, and argument parsing."""

    def test_totp_sleep_seconds_respects_boundary(self) -> None:
        """Sleep only when fewer than min_remaining seconds stay in the 30s step."""
        self.assertEqual(zd_browse.totp_sleep_seconds(now=120.0, min_remaining=6), 0.0)
        self.assertEqual(zd_browse.totp_sleep_seconds(now=144.0, min_remaining=6), 0.0)
        self.assertAlmostEqual(zd_browse.totp_sleep_seconds(now=145.0, min_remaining=6), 6.0)
        self.assertAlmostEqual(zd_browse.totp_sleep_seconds(now=149.5, min_remaining=6), 1.5)

    def test_extract_op_credentials_valid_and_null_safe(self) -> None:
        """Return non-empty username and password while ignoring unrelated or null fields."""
        payload = {
            "fields": [
                {"id": "extra", "label": "note", "type": "STRING", "value": None},
                {"id": "username", "label": "username", "type": "STRING", "value": "user@example.com"},
                {"id": "api", "label": "api_key", "type": "CONCEALED", "value": "not-pw"},
                {"id": "password", "label": "password", "type": "CONCEALED", "value": "pw-value"},
            ]
        }
        self.assertEqual(zd_browse.extract_op_credentials(payload), ("user@example.com", "pw-value"))
        with self.assertRaises(ValueError):
            zd_browse.extract_op_credentials({"fields": [{"id": "username", "value": "user@example.com"}]})

    def test_validate_otp_code_rejects_invalid_without_leaking_value(self) -> None:
        """Accept 6-digit numeric strings with whitespace and omit raw input from errors."""
        self.assertEqual(zd_browse.validate_otp_code(" 123456\n"), "123456")
        with self.assertRaises(ValueError) as ctx:
            zd_browse.validate_otp_code("secret-abc")
        self.assertNotIn("secret-abc", str(ctx.exception))

    def test_build_inspect_js_and_parse_args(self) -> None:
        """Embed text_limit cleanly inside inspect JS and parse all subcommands."""
        js = zd_browse.build_inspect_js(250)
        self.assertIn("const limit = 250", js)
        self.assertIn("limit > 0 ? raw.slice(0, limit) : raw", js)

        inspect_args = zd_browse.parse_args(
            ["inspect", "https://example.com", "--wait-selector", "#app", "--text-limit", "250", "--headed"]
        )
        self.assertEqual(inspect_args.command, "inspect")
        self.assertEqual(inspect_args.wait_selector, "#app")
        self.assertEqual(inspect_args.text_limit, 250)
        self.assertTrue(inspect_args.headed)

        eval_args = zd_browse.parse_args(["eval", "https://example.com"])
        self.assertEqual(eval_args.command, "eval")

        login_args = zd_browse.parse_args(["google-login", "--item", "abc", "--profile", "/tmp/chrome", "--headed"])
        self.assertEqual(login_args.item, "abc")
        self.assertEqual(login_args.vault, "agent-vault")
        self.assertTrue(login_args.headed)


class AsyncHelperTests(unittest.IsolatedAsyncioTestCase):
    """Verify event-driven polling and async browser shutdown."""

    async def test_wait_until_returns_true_then_times_out(self) -> None:
        """Return True as soon as predicate matches and False on timeout."""
        calls = 0

        async def _eventually_true() -> bool:
            nonlocal calls
            calls += 1
            return calls >= 3

        async def _never_true() -> bool:
            return False

        self.assertTrue(await zd_browse.wait_until(_eventually_true, timeout=1.0, interval=0.0))
        self.assertEqual(calls, 3)
        self.assertFalse(await zd_browse.wait_until(_never_true, timeout=0.01, interval=0.01))

    async def test_close_browser_flushes_and_stops(self) -> None:
        """Send CDP browser close, wait for process exit, and stop the driver."""
        browser = mock.Mock()
        browser.connection.send = mock.AsyncMock()
        browser._process = mock.Mock()
        browser._process.wait = mock.Mock(return_value=0)
        browser.stop = mock.AsyncMock()

        with mock.patch.dict(sys.modules, {"zendriver": mock.Mock(cdp=mock.Mock()), "zendriver.cdp": mock.Mock()}):
            await zd_browse.close_browser(browser)

        browser.connection.send.assert_awaited_once()
        browser._process.wait.assert_called_once_with()
        browser.stop.assert_awaited_once()


if __name__ == "__main__":
    unittest.main()
