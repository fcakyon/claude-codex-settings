#!/usr/bin/env python3
"""Unit tests for the zendriver helper CLI."""

from __future__ import annotations

import asyncio
import contextlib
import io
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import types
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(
    0, str(Path(__file__).resolve().parent.parent / "skills" / "zendriver" / "scripts")
)
import zd_browse


class ZdBrowseTests(unittest.TestCase):
    """Verify URL hardening, OP isolation, account matching, and argument parsing."""

    def test_is_google_accounts_url_enforces_exact_https_origin(self) -> None:
        """Accept only strict HTTPS accounts.google.com origins without userinfo or query spoofing."""
        self.assertTrue(
            zd_browse.is_google_accounts_url("https://accounts.google.com/ServiceLogin")
        )
        self.assertTrue(
            zd_browse.is_google_accounts_url(
                "https://accounts.google.com:443/v3/signin"
            )
        )
        self.assertFalse(
            zd_browse.is_google_accounts_url("http://accounts.google.com/ServiceLogin")
        )
        self.assertFalse(
            zd_browse.is_google_accounts_url(
                "https://idp.example/?next=https://accounts.google.com"
            )
        )
        self.assertFalse(
            zd_browse.is_google_accounts_url(
                "https://accounts.google.com@evil.com/login"
            )
        )
        self.assertFalse(
            zd_browse.is_google_accounts_url(
                "https://accounts.google.com.evil.com/login"
            )
        )
        self.assertFalse(
            zd_browse.is_google_accounts_url("https://accounts.google.com:8443/login")
        )

    def test_is_expected_destination_and_build_google_login_url(self) -> None:
        """Preserve full continue query parameters and reject accounts.google.com on any port."""
        dest = "https://mail.google.com/mail/u/0/?tab=rm&ogbl#inbox"
        built = zd_browse.build_google_login_url(dest)
        parsed = zd_browse.urllib.parse.urlsplit(built)
        params = zd_browse.urllib.parse.parse_qs(parsed.query)
        self.assertEqual(params["continue"], [dest])
        self.assertTrue(
            zd_browse.is_expected_destination(
                "https://mail.google.com/mail/u/0/#inbox", dest
            )
        )
        self.assertFalse(
            zd_browse.is_expected_destination("https://sso.corp.example/login", dest)
        )
        self.assertFalse(
            zd_browse.is_expected_destination(
                "https://accounts.google.com/v3/signin", dest
            )
        )
        self.assertFalse(
            zd_browse.is_expected_destination(
                "https://accounts.google.com:8443/v3/signin",
                "https://accounts.google.com:8443/",
            )
        )
        self.assertFalse(
            zd_browse.is_expected_destination(
                "https://myaccount.google.com:0/",
                zd_browse.GOOGLE_MYACCOUNT_URL,
            )
        )
        self.assertFalse(
            zd_browse.is_expected_destination(
                "https://myaccount.google.com:0/",
                "https://myaccount.google.com:0/",
            )
        )
        self.assertEqual(
            zd_browse.extract_account_slot("https://mail.google.com/mail/u/1/"), "1"
        )
        self.assertEqual(
            zd_browse.extract_account_slot("https://mail.google.com/mail/u/01/"), "1"
        )
        self.assertEqual(
            zd_browse.extract_account_slot("https://mail.google.com/?authuser=01"), "1"
        )
        self.assertEqual(
            zd_browse.extract_account_slot(
                "https://mail.google.com/mail/u/01/?authuser=1"
            ),
            "1",
        )
        for conflict_url in (
            "https://mail.google.com/mail/u/0/?authuser=2",
            "https://mail.google.com/?authuser=1&authuser=0",
            "https://mail.google.com/u/0/u/1/",
        ):
            with self.assertRaises(zd_browse.SafeValueError) as bad_slot:
                zd_browse.extract_account_slot(conflict_url)
            self.assertEqual(str(bad_slot.exception), "wrong_account")
        for bad_slot_url in (
            "https://mail.google.com/?authuser=" + "9" * 5000,
            "https://mail.google.com/mail/u/" + "9" * 5000 + "/",
            "https://mail.google.com/?authuser=" + "0" * 5000 + "1",
            "https://mail.google.com/mail/u/\u0661/",
            "https://mail.google.com/?authuser=\u0661",
            "https://mail.google.com/mail/u/1/?authuser=other%40example.com",
            "https://mail.google.com/?authuser=",
            "https://mail.google.com/mail/u/abc/",
            "https://mail.google.com/mail/u//",
            "https://mail.google.com/mail/u/",
        ):
            with self.assertRaises(zd_browse.SafeValueError) as bad_size:
                zd_browse.extract_account_slot(bad_slot_url)
            self.assertEqual(str(bad_size.exception), "account_unverified")
        self.assertIsNone(zd_browse.extract_account_slot("https://docs.google.com/"))
        self.assertIsNone(
            zd_browse.extract_account_slot("https://app.example.com/u/1/?authuser=2")
        )
        self.assertIsNone(
            zd_browse.extract_account_slot(
                "https://app.example.com/u/alice/?authuser=other%40example.com"
            )
        )
        self.assertIsNone(
            zd_browse.extract_account_slot("https://evil-google.com/u/1/")
        )
        self.assertIsNone(zd_browse.extract_account_slot(""))
        self.assertEqual(
            zd_browse.build_myaccount_verify_url("https://mail.google.com/mail/u/1/"),
            ("https://myaccount.google.com/u/1/", "/u/1"),
        )
        self.assertEqual(
            zd_browse.build_myaccount_verify_url(
                "https://drive.google.com/?authuser=2"
            ),
            ("https://myaccount.google.com/u/2/", "/u/2"),
        )
        self.assertEqual(
            zd_browse.build_myaccount_verify_url(
                "https://mail.google.com/mail/u/1/",
                "https://mail.google.com/?authuser=01",
            ),
            ("https://myaccount.google.com/u/1/", "/u/1"),
        )
        self.assertEqual(
            zd_browse.build_myaccount_verify_url("https://docs.google.com/"),
            (zd_browse.GOOGLE_MYACCOUNT_URL, ""),
        )
        self.assertEqual(
            zd_browse.build_myaccount_verify_url(
                "https://app.example.com/u/0/",
                "https://app.example.com/u/1/",
            ),
            (zd_browse.GOOGLE_MYACCOUNT_URL, ""),
        )
        with self.assertRaises(zd_browse.SafeValueError) as drop_ctx:
            zd_browse.build_myaccount_verify_url(
                "https://mail.google.com/",
                "https://mail.google.com/mail/u/1/",
            )
        self.assertEqual(str(drop_ctx.exception), "account_unverified")
        with self.assertRaises(zd_browse.SafeValueError) as conflict_ctx:
            zd_browse.build_myaccount_verify_url(
                "https://mail.google.com/mail/u/0/",
                "https://mail.google.com/mail/u/1/",
            )
        self.assertEqual(str(conflict_ctx.exception), "wrong_account")
        for bad in (
            "https://accounts.google.com/ServiceLogin",
            "https://accounts.google.com:8443/",
            "https://myaccount.google.com:0/",
        ):
            with self.assertRaises(ValueError):
                zd_browse.build_google_login_url(bad)

    def test_sanitize_url_strips_userinfo_query_and_non_http_payloads(self) -> None:
        """Redact credentials, queries, fragments, and inline payloads from URLs."""
        self.assertEqual(
            zd_browse.sanitize_url(
                "https://user:secret@app.example.com/cb?code=abc#token=xyz"
            ),
            "https://app.example.com/cb",
        )
        self.assertEqual(
            zd_browse.sanitize_url("https://[::1]:8443/path?k=v#frag"),
            "https://[::1]:8443/path",
        )
        self.assertEqual(
            zd_browse.sanitize_url("/oauth/done?code=123#state=4"), "/oauth/done"
        )
        self.assertEqual(zd_browse.sanitize_url("javascript:alert(1)"), "")
        self.assertEqual(zd_browse.sanitize_url("data:text/html,SECRET"), "data:")
        self.assertEqual(
            zd_browse.sanitize_url("blob:https://example.com/secret"), "blob:"
        )
        self.assertEqual(
            zd_browse.sanitize_login_url(
                "https://app.example.com/callback/SECRET_TOK?x=1"
            ),
            "https://app.example.com",
        )
        self.assertEqual(
            zd_browse.sanitize_login_url(
                "https://accounts.google.com/v3/signin/challenge/pwd?TL=x"
            ),
            "https://accounts.google.com/v3/signin/challenge/pwd",
        )
        self.assertEqual(
            zd_browse.sanitize_login_url(
                "https://accounts.google.com/v3/signin/SECRET_TOK"
            ),
            "https://accounts.google.com",
        )
        self.assertEqual(
            zd_browse.sanitize_login_url("https://myaccount.google.com/u/1/?hl=en"),
            "https://myaccount.google.com/u/1/",
        )
        self.assertEqual(
            zd_browse.sanitize_login_url(
                "https://myaccount.google.com/security/SECRET"
            ),
            "https://myaccount.google.com",
        )
        self.assertEqual(zd_browse.sanitize_login_url("/relative/secret"), "")

    def test_has_google_session_cookie_and_account_matches(self) -> None:
        """Verify Google domain cookies and match authenticated email labels against expected account."""
        self.assertTrue(
            zd_browse.has_google_session_cookie(
                [{"name": "SID", "value": "v", "domain": ".google.com"}]
            )
        )
        self.assertFalse(
            zd_browse.has_google_session_cookie(
                [{"name": "SID", "value": "v", "domain": "evilgoogle.com"}]
            )
        )
        self.assertFalse(
            zd_browse.has_google_session_cookie(
                [{"name": "SID", "value": "", "domain": ".google.com"}]
            )
        )

        labels = ["Google Account: Demo User\n(demo.user@gmail.com)"]
        self.assertTrue(zd_browse.account_matches("demo.user@gmail.com", labels))
        self.assertTrue(zd_browse.account_matches("demo.user", labels))
        self.assertTrue(
            zd_browse.account_matches(
                "alice@example.com", ["Google Account: alice@example.com"]
            )
        )
        member = ["Google Account: Alice  \n(alice@example.com), Google membership"]
        self.assertTrue(zd_browse.account_matches("alice@example.com", member))
        self.assertFalse(
            zd_browse.account_matches(
                "alice@example.com",
                ["Google Account: A (alice@example.com), X\nattacker@example.com"],
            )
        )
        self.assertFalse(
            zd_browse.account_matches(
                "alice", ["Google Account: Alice\n(alice@other.example)"]
            )
        )
        self.assertFalse(
            zd_browse.account_matches(
                "alice@example.com",
                ["Google Account: alice@example.com\n(attacker@example.com)"],
            )
        )
        self.assertFalse(
            zd_browse.account_matches(
                "alice@example.com",
                ["Google Account: User (alice@example.com)\n(attacker@example.com)"],
            )
        )
        self.assertFalse(
            zd_browse.account_matches(
                "alice@example.com",
                ["Google Account: alice@example.com (no email)"],
            )
        )
        self.assertFalse(
            zd_browse.account_matches(
                "alice@example.com",
                ["Random label (alice@example.com)"],
            )
        )
        self.assertFalse(zd_browse.account_matches("bob@example.com", labels))
        self.assertFalse(zd_browse.account_matches("bob@example.com", []))

    def test_classify_google_screen_routes_rejections_and_challenges(self) -> None:
        """Classify chooser, rejections, loading passkey, TOTP, and generic phone challenges."""
        signin = "https://accounts.google.com/v3/signin"
        for path, text, screen in (
            ("/challenge/ipe/verify", "Wrong code. Try again.", "email_code_rejected"),
            ("/speedbump/changepassword", "New password", "unsupported_challenge"),
        ):
            self.assertEqual(
                zd_browse.classify_google_screen(
                    signin + path, text, False, False, False
                ),
                screen,
            )
        base = "https://accounts.google.com/v3/signin/challenge/pwd"
        self.assertEqual(
            zd_browse.classify_google_screen(
                "https://accounts.google.com/v3/signin/accountchooser",
                "Choose an account",
                False,
                False,
                False,
            ),
            "account_chooser",
        )
        self.assertEqual(
            zd_browse.classify_google_screen(
                base,
                "Wrong password. Try again or click Forgot password",
                False,
                True,
                False,
            ),
            "password_rejected",
        )
        self.assertEqual(
            zd_browse.classify_google_screen(
                "https://accounts.google.com/v3/signin/challenge/totp",
                "Wrong code. Try again.",
                False,
                False,
                True,
            ),
            "totp_rejected",
        )
        self.assertEqual(
            zd_browse.classify_google_screen(
                "https://accounts.google.com/v3/signin/challenge/pk/presend",
                "Loading",
                False,
                True,
                False,
            ),
            "transition",
        )
        self.assertEqual(
            zd_browse.classify_google_screen(
                "https://accounts.google.com/v3/signin/challenge/pk/presend",
                "Use your passkey to confirm",
                False,
                True,
                False,
            ),
            "passkey",
        )
        self.assertEqual(
            zd_browse.classify_google_screen(
                "https://accounts.google.com/v3/signin/challenge/selection",
                "Choose how you want to sign in",
                False,
                True,
                False,
            ),
            "selection",
        )
        self.assertEqual(
            zd_browse.classify_google_screen(
                "https://accounts.google.com/v3/signin/challenge/selection",
                "Use your passkey to confirm",
                False,
                True,
                False,
            ),
            "selection",
        )
        self.assertEqual(
            zd_browse.classify_google_screen(
                "https://accounts.google.com/v3/signin/challenge/selection",
                "Enter your password",
                False,
                True,
                False,
            ),
            "password",
        )
        self.assertEqual(
            zd_browse.classify_google_screen(
                "https://accounts.google.com/v3/signin/challenge/selection",
                "Try again or click Forgot password",
                False,
                True,
                False,
            ),
            "password_rejected",
        )
        self.assertEqual(
            zd_browse.classify_google_screen(
                "https://accounts.google.com/v3/signin/challenge/selection",
                "2-Step Verification",
                False,
                False,
                True,
            ),
            "totp",
        )
        self.assertEqual(
            zd_browse.classify_google_screen(
                "https://accounts.google.com/v3/signin/challenge/ipp",
                "Enter phone verification code",
                False,
                False,
                False,
                has_tel=True,
            ),
            "unsupported_challenge",
        )
        self.assertEqual(
            zd_browse.classify_google_screen(
                "https://accounts.google.com/v3/signin/challenge/totp-other",
                "",
                False,
                False,
                False,
                has_tel=True,
            ),
            "unsupported_challenge",
        )
        self.assertEqual(
            zd_browse.classify_google_screen(
                "https://accounts.google.com/v3/signin/challenge/totp",
                "",
                False,
                False,
                False,
                has_tel=True,
            ),
            "totp",
        )
        self.assertEqual(
            zd_browse.classify_google_screen(
                "https://accounts.google.com/v3/signin/identifier",
                "Couldn't find your Google Account",
                True,
                False,
                False,
            ),
            "account_not_found",
        )
        self.assertEqual(
            zd_browse.classify_google_screen(
                "https://myaccount.google.com/", "", False, False, False
            ),
            "external",
        )

    def test_totp_sleep_seconds_respects_boundary(self) -> None:
        """Sleep only when fewer than min_remaining seconds stay in the 30s step."""
        self.assertEqual(zd_browse.totp_sleep_seconds(now=120.0, min_remaining=6), 0.0)
        self.assertEqual(zd_browse.totp_sleep_seconds(now=144.0, min_remaining=6), 0.0)
        self.assertAlmostEqual(
            zd_browse.totp_sleep_seconds(now=145.0, min_remaining=6), 6.0
        )
        self.assertAlmostEqual(
            zd_browse.totp_sleep_seconds(now=149.5, min_remaining=6), 1.5
        )

    def test_extract_op_credentials_valid_and_null_safe(self) -> None:
        """Return non-empty username and password while ignoring unrelated or null fields."""
        payload = {
            "fields": [
                {"id": "extra", "label": "note", "type": "STRING", "value": None},
                {
                    "id": "username",
                    "label": "username",
                    "type": "STRING",
                    "value": "user@example.com",
                },
                {
                    "id": "api",
                    "label": "api_key",
                    "type": "CONCEALED",
                    "value": "not-pw",
                },
                {
                    "id": "password",
                    "label": "password",
                    "type": "CONCEALED",
                    "value": "pw-value",
                },
            ]
        }
        self.assertEqual(
            zd_browse.extract_op_credentials(payload), ("user@example.com", "pw-value")
        )
        with self.assertRaises(ValueError):
            zd_browse.extract_op_credentials(
                {"fields": [{"id": "username", "value": "user@example.com"}]}
            )

    def test_validate_otp_code_requires_ascii_digits_without_leaking_value(
        self,
    ) -> None:
        """Accept 6 ASCII digits, reject non-ASCII digits, and omit raw input from errors."""
        self.assertEqual(zd_browse.validate_otp_code(" 123456\n"), "123456")
        for bad in ("secret-abc", "\uff11\uff12\uff13\uff14\uff15\uff16"):
            with self.assertRaises(ValueError) as ctx:
                zd_browse.validate_otp_code(bad)
            self.assertNotIn(bad, str(ctx.exception))

    def test_scrub_op_env_removes_op_vars_and_restores_on_exit(self) -> None:
        """Scrub OP_* variables from os.environ while yielding the full environment copy."""
        with mock.patch.dict(
            os.environ,
            {
                "OP_SERVICE_ACCOUNT_TOKEN": "tok-123",
                "OP_ACCOUNT": "acc",
                "KEEP_ME": "1",
            },
        ):
            with zd_browse._scrub_op_env() as op_env:
                self.assertNotIn("OP_SERVICE_ACCOUNT_TOKEN", os.environ)
                self.assertNotIn("OP_ACCOUNT", os.environ)
                self.assertEqual(os.environ.get("KEEP_ME"), "1")
                self.assertEqual(op_env.get("OP_SERVICE_ACCOUNT_TOKEN"), "tok-123")
            self.assertEqual(os.environ.get("OP_SERVICE_ACCOUNT_TOKEN"), "tok-123")
            self.assertEqual(os.environ.get("OP_ACCOUNT"), "acc")

    def test_profile_lock_active_checks_dangling_singleton_symlink(self) -> None:
        """Detect live SingletonLock symlinks while treating dead PIDs as inactive."""
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp)
            lock = p / "SingletonLock"
            os.symlink(f"{socket.gethostname()}-{os.getpid()}", lock)
            self.assertTrue(zd_browse._profile_lock_active(p))
            lock.unlink()
            os.symlink(f"{socket.gethostname()}-99999999", lock)
            self.assertFalse(zd_browse._profile_lock_active(p))

    def test_build_inspect_js_and_parse_args(self) -> None:
        """Embed text_limit cleanly inside inspect JS and parse all subcommands."""
        js = zd_browse.build_inspect_js(250)
        self.assertIn("const limit = 250", js)
        self.assertIn("limit > 0 ? raw.slice(0, limit) : raw", js)

        inspect_args = zd_browse.parse_args(
            [
                "inspect",
                "https://example.com",
                "--wait-selector",
                "#app",
                "--text-limit",
                "250",
                "--headed",
                "--raw-urls",
            ]
        )
        self.assertEqual(inspect_args.command, "inspect")
        self.assertEqual(inspect_args.wait_selector, "#app")
        self.assertEqual(inspect_args.text_limit, 250)
        self.assertTrue(inspect_args.headed)
        self.assertTrue(inspect_args.raw_urls)

        eval_args = zd_browse.parse_args(
            ["eval", "https://example.com", "--timeout", "12.5"]
        )
        self.assertEqual(eval_args.command, "eval")
        self.assertAlmostEqual(eval_args.timeout, 12.5)

        login_args = zd_browse.parse_args(
            [
                "google-login",
                "--item",
                "abc",
                "--profile",
                "/tmp/chrome",
                "--headed",
            ]
        )
        self.assertEqual(login_args.item, "abc")
        self.assertEqual(login_args.vault, "agent-vault")
        self.assertTrue(login_args.headed)

    def test_build_call_args_and_parse_call(self) -> None:
        """Grant fake media, feed a resolved WAV only when given, and parse the call subcommand."""
        flags = zd_browse.build_call_args(None)
        self.assertIn("--use-fake-ui-for-media-stream", flags)
        self.assertIn("--use-fake-device-for-media-stream", flags)
        self.assertFalse(any("fake-audio-capture" in f for f in flags))
        wav = zd_browse.build_call_args("voice.wav")[-1]
        self.assertTrue(wav.startswith("--use-file-for-fake-audio-capture=/"))
        self.assertTrue(wav.endswith("/voice.wav"))

        call_args = zd_browse.parse_args(
            [
                "call",
                "https://app.zoom.us/wc/join/1",
                "--audio",
                "voice.wav",
                "--name",
                "Guest",
                "--minutes",
                "0.5",
                "--admit",
                "--init-script",
                "probe.js",
                "--headed",
            ]
        )
        self.assertEqual(
            (call_args.audio, call_args.name, call_args.minutes, call_args.init_script),
            ("voice.wav", "Guest", 0.5, "probe.js"),
        )
        self.assertTrue(call_args.admit and call_args.headed)
        with (
            mock.patch.object(
                zd_browse, "run_call", mock.AsyncMock(return_value={"joined": True})
            ) as run_call,
            io.StringIO() as buf,
            contextlib.redirect_stdout(buf),
        ):
            self.assertEqual(zd_browse.main(["call", "https://meet.google.com/new"]), 0)
        run_call.assert_awaited_once()

    def test_main_sanitizes_untrusted_exceptions_and_allows_safe_errors(self) -> None:
        """Emit only controlled SafeError messages and redact arbitrary exception strings."""
        for err in (
            subprocess.CalledProcessError(1, ["op"], "SECRET"),
            RuntimeError("SYNTH_RUNTIME_SECRET"),
            ValueError("SYNTH_VALUE_SECRET"),
            FileNotFoundError("/secret/token/file"),
        ):
            with mock.patch.object(zd_browse, "run_eval", side_effect=err):
                with io.StringIO() as buf, contextlib.redirect_stderr(buf):
                    code = zd_browse.main(["eval", "https://example.com"])
                    err_text = buf.getvalue()
            self.assertEqual(code, 1)
            self.assertNotIn("SECRET", err_text)
            self.assertNotIn("/secret/token/file", err_text)

        with mock.patch.object(
            zd_browse,
            "run_eval",
            side_effect=zd_browse.SafeValueError("controlled safe message"),
        ):
            with io.StringIO() as buf, contextlib.redirect_stderr(buf):
                code = zd_browse.main(["eval", "https://example.com"])
                self.assertIn("controlled safe message", buf.getvalue())
            self.assertEqual(code, 1)


class AsyncHelperTests(unittest.IsolatedAsyncioTestCase):
    """Verify event-driven polling, atomic CDP ops, shutdown, inspect, and eval."""

    async def test_wait_until_returns_true_then_times_out(self) -> None:
        """Return True as soon as predicate matches and False on timeout."""
        calls = 0

        async def _eventually_true() -> bool:
            nonlocal calls
            calls += 1
            return calls >= 3

        async def _never_true() -> bool:
            return False

        async def _stalled_true() -> bool:
            await asyncio.sleep(5.0)
            return True

        self.assertTrue(
            await zd_browse.wait_until(_eventually_true, timeout=1.0, interval=0.0)
        )
        self.assertEqual(calls, 3)
        self.assertFalse(
            await zd_browse.wait_until(_never_true, timeout=0.01, interval=0.01)
        )
        t0 = zd_browse.time.monotonic()
        self.assertFalse(
            await zd_browse.wait_until(_stalled_true, timeout=0.05, interval=0.01)
        )
        self.assertLess(zd_browse.time.monotonic() - t0, 0.5)

    async def test_atomic_google_fill_click_and_root_guards(self) -> None:
        """Verify origin-bound element, root, TOTP route, and active account JS guards."""
        fake_cdp = types.SimpleNamespace(
            dom=types.SimpleNamespace(resolve_node=lambda **kw: ("resolve", kw)),
            runtime=types.SimpleNamespace(
                CallArgument=lambda value: ("arg", value),
                evaluate=lambda **kw: ("eval", kw),
                call_function_on=lambda fn, **kw: ("call", fn, kw),
            ),
        )
        fake_zd = types.SimpleNamespace(cdp=fake_cdp)
        elem = types.SimpleNamespace(backend_node_id=77)
        tab = mock.Mock()
        tab.send = mock.AsyncMock(
            side_effect=[
                types.SimpleNamespace(object_id="obj-1"),
                (types.SimpleNamespace(value=True), None),
                types.SimpleNamespace(object_id="obj-1"),
                (types.SimpleNamespace(value=False), None),
                (types.SimpleNamespace(object_id="root-1"), None),
                (types.SimpleNamespace(value="clicked"), None),
            ]
        )

        with mock.patch.dict(
            sys.modules, {"zendriver": fake_zd, "zendriver.cdp": fake_cdp}
        ):
            self.assertTrue(
                await zd_browse._atomic_google_fill(
                    tab, elem, "123456", require_totp_field=True
                )
            )
            totp_call = tab.send.await_args_list[1].args[0]
            self.assertIn(r"challenge\/totp", totp_call[1])
            self.assertIn("totpPin", totp_call[1])
            self.assertIn("getBoundingClientRect", totp_call[1])
            self.assertFalse(await zd_browse._atomic_google_fill(tab, None, "123456"))
            self.assertFalse(await zd_browse._atomic_google_click(tab, elem))
            self.assertEqual(
                await zd_browse._google_dom_click_text(tab, "Try another way"),
                "clicked",
            )
            root_call = tab.send.await_args_list[5].args[0]
            self.assertIn("this !== document.documentElement", root_call[1])

        tab.evaluate = mock.AsyncMock(return_value="Google Account: User (u@gmail.com)")
        self.assertEqual(
            await zd_browse._read_active_google_account_label(
                tab, required_path_prefix="/u/1"
            ),
            "Google Account: User (u@gmail.com)",
        )
        eval_js = tab.evaluate.await_args.args[0]
        self.assertIn("https://myaccount.google.com", eval_js)
        self.assertIn('"/u/1"', eval_js)
        self.assertIn("location.pathname.startsWith", eval_js)
        self.assertIn("querySelector(", eval_js)

    async def test_close_browser_flushes_and_handles_stalled_cdp_close(self) -> None:
        """Send CDP browser close cleanly and still close/stop if CDP send stalls."""
        browser = mock.Mock()
        browser.connection.closed = False
        browser.connection.send = mock.AsyncMock()
        browser.connection.aclose = mock.AsyncMock()
        browser._process = mock.Mock()
        browser._process.wait = mock.Mock(return_value=0)
        browser.stop = mock.AsyncMock()

        with mock.patch.dict(
            sys.modules,
            {"zendriver": mock.Mock(cdp=mock.Mock()), "zendriver.cdp": mock.Mock()},
        ):
            await zd_browse.close_browser(browser)

        browser.connection.send.assert_awaited_once()
        browser._process.wait.assert_called_once_with(5.0)
        browser.connection.aclose.assert_awaited_once()
        browser.stop.assert_awaited_once()

        stalled_browser = mock.Mock()
        stalled_browser.connection.closed = False
        stalled_browser.connection.send = mock.AsyncMock(
            side_effect=asyncio.TimeoutError
        )
        stalled_browser.connection.aclose = mock.AsyncMock()
        stalled_browser._process = mock.Mock()
        stalled_browser._process.wait = mock.Mock(return_value=0)
        stalled_browser.stop = mock.AsyncMock()

        with mock.patch.dict(
            sys.modules,
            {"zendriver": mock.Mock(cdp=mock.Mock()), "zendriver.cdp": mock.Mock()},
        ):
            await zd_browse.close_browser(stalled_browser)

        stalled_browser._process.wait.assert_not_called()
        stalled_browser.connection.aclose.assert_awaited_once()
        stalled_browser.stop.assert_awaited_once()

    async def test_headed_linux_uses_x11_and_failed_start_is_not_a_profile_lock(
        self,
    ) -> None:
        """Pass the X11 flag for headed runs on a Linux display and name a failed start as such."""
        for platform, headed, display, expected in (
            ("linux", True, ":99", ["--x", "--ozone-platform=x11"]),
            ("linux", False, ":99", ["--x"]),
            ("linux", True, "", ["--x"]),
            ("darwin", True, ":99", ["--x"]),
        ):
            zd = types.ModuleType("zendriver")
            zd.start = mock.AsyncMock(side_effect=RuntimeError("Failed to connect"))
            with (
                self.subTest(platform=platform, headed=headed, display=display),
                tempfile.TemporaryDirectory() as tmp,
                mock.patch.dict(sys.modules, {"zendriver": zd}),
                mock.patch.dict(os.environ, {"DISPLAY": display}),
                mock.patch.object(sys, "platform", platform),
            ):
                os.symlink(
                    f"{socket.gethostname()}-99999999", Path(tmp) / "SingletonLock"
                )
                with self.assertRaisesRegex(
                    zd_browse.SafeRuntimeError, "did not start"
                ):
                    await zd_browse._with_browser(
                        tmp, headed, mock.AsyncMock(), ["--x"]
                    )
                self.assertEqual(zd.start.await_args.kwargs["browser_args"], expected)

    async def test_run_inspect_sanitizes_urls_and_requests_png_screenshot(self) -> None:
        """Redact inspect URLs by default, preserve them with --raw-urls, and pass PNG format."""
        tab = mock.Mock()
        raw_payload = {
            "url": "https://user:pw@app.example.com/cb?token=secret#frag",
            "title": "App",
            "interactive": [
                {
                    "tag": "a",
                    "text": "Go",
                    "href": "https://app.example.com/next?code=99#s",
                }
            ],
            "text": "App",
        }
        tab.evaluate = mock.AsyncMock(return_value=json.dumps(raw_payload))
        tab.save_screenshot = mock.AsyncMock(return_value="/tmp/shot.png")
        browser = mock.Mock()
        browser.get = mock.AsyncMock(return_value=tab)

        async def _fake_with_browser(
            profile: str | None, headed: bool, fn: zd_browse.Callable
        ) -> dict:
            return await fn(browser)

        args = zd_browse.parse_args(
            ["inspect", "https://app.example.com/cb", "--screenshot", "/tmp/shot.png"]
        )
        with mock.patch.object(
            zd_browse, "_with_browser", side_effect=_fake_with_browser
        ):
            sanitized = await zd_browse.run_inspect(args)
        self.assertEqual(sanitized["url"], "https://app.example.com/cb")
        self.assertEqual(
            sanitized["interactive"][0]["href"], "https://app.example.com/next"
        )
        tab.save_screenshot.assert_awaited_once_with("/tmp/shot.png", format="png")

        tab.evaluate.reset_mock()
        tab.save_screenshot.reset_mock()
        raw_args = zd_browse.parse_args(
            [
                "inspect",
                "https://app.example.com/cb",
                "--raw-urls",
                "--screenshot",
                "/tmp/s.jpg",
            ]
        )
        with mock.patch.object(
            zd_browse, "_with_browser", side_effect=_fake_with_browser
        ):
            unredacted = await zd_browse.run_inspect(raw_args)
        self.assertEqual(unredacted["url"], raw_payload["url"])
        tab.save_screenshot.assert_awaited_once_with("/tmp/s.jpg", format="jpeg")

    async def test_run_eval_handles_promises_bigint_and_redacted_throws(self) -> None:
        """Resolve async eval results, reject BigInt, and omit JS error payloads."""
        fake_cdp = types.SimpleNamespace(
            runtime=types.SimpleNamespace(evaluate=lambda **kw: kw)
        )

        class _FakeProtocolException(Exception):
            pass

        fake_conn_mod = types.SimpleNamespace(ProtocolException=_FakeProtocolException)
        fake_zd = types.SimpleNamespace(
            cdp=fake_cdp, core=types.SimpleNamespace(connection=fake_conn_mod)
        )

        tab = mock.Mock()
        tab.evaluate = mock.AsyncMock(
            return_value="https://app.example.com/home?secret=1#h"
        )
        browser = mock.Mock()
        browser.get = mock.AsyncMock(return_value=tab)

        async def _fake_with_browser(
            profile: str | None, headed: bool, fn: zd_browse.Callable
        ) -> dict:
            return await fn(browser)

        args = zd_browse.parse_args(["eval", "https://app.example.com/home"])
        with (
            mock.patch.dict(
                sys.modules,
                {
                    "zendriver": fake_zd,
                    "zendriver.cdp": fake_cdp,
                    "zendriver.core": fake_zd.core,
                    "zendriver.core.connection": fake_conn_mod,
                },
            ),
            mock.patch.object(
                zd_browse, "_with_browser", side_effect=_fake_with_browser
            ),
        ):
            ro_ok = types.SimpleNamespace(
                type_="number", value=42, unserializable_value=None
            )
            tab.send = mock.AsyncMock(return_value=(ro_ok, None))
            with mock.patch(
                "sys.stdin",
                new=mock.Mock(read=mock.Mock(return_value="Promise.resolve(42)")),
            ):
                res = await zd_browse.run_eval(args)
            self.assertEqual(res, {"url": "https://app.example.com/home", "result": 42})

            ro_bigint = types.SimpleNamespace(
                type_="bigint", value=None, unserializable_value="1n"
            )
            tab.send = mock.AsyncMock(return_value=(ro_bigint, None))
            with (
                mock.patch(
                    "sys.stdin", new=mock.Mock(read=mock.Mock(return_value="1n"))
                ),
                self.assertRaises(ValueError),
            ):
                await zd_browse.run_eval(args)

            err_obj = types.SimpleNamespace(
                exception=types.SimpleNamespace(
                    class_name="TypeError", description="SECRET"
                )
            )
            tab.send = mock.AsyncMock(
                return_value=(
                    types.SimpleNamespace(
                        type_="object", value={}, unserializable_value=None
                    ),
                    err_obj,
                )
            )
            with mock.patch(
                "sys.stdin",
                new=mock.Mock(
                    read=mock.Mock(return_value="throw new TypeError('SECRET')")
                ),
            ):
                with self.assertRaises(RuntimeError) as ctx:
                    await zd_browse.run_eval(args)
                self.assertNotIn("SECRET", str(ctx.exception))
                self.assertIn("TypeError", str(ctx.exception))

            custom_err = types.SimpleNamespace(
                exception=types.SimpleNamespace(
                    class_name="SECRET_CLASS", description="SECRET"
                )
            )
            tab.send = mock.AsyncMock(
                return_value=(
                    types.SimpleNamespace(
                        type_="object", value={}, unserializable_value=None
                    ),
                    custom_err,
                )
            )
            with mock.patch(
                "sys.stdin",
                new=mock.Mock(read=mock.Mock(return_value="throw new SECRET_CLASS()")),
            ):
                with self.assertRaises(RuntimeError) as ctx:
                    await zd_browse.run_eval(args)
                self.assertNotIn("SECRET_CLASS", str(ctx.exception))
                self.assertIn("Error", str(ctx.exception))

    async def test_select_visible_element_and_fresh_totp_rollover(self) -> None:
        """Resolve visible DOM nodes directly and discard TOTP reads spanning rollover."""
        fake_cdp = types.SimpleNamespace(
            runtime=types.SimpleNamespace(
                evaluate=lambda **kw: ("eval", kw),
                release_object=lambda **kw: ("release", kw),
            ),
            dom=types.SimpleNamespace(describe_node=lambda **kw: ("describe", kw)),
        )
        fake_zd = types.SimpleNamespace(cdp=fake_cdp)

        visible_tab = mock.Mock()
        expected_node = types.SimpleNamespace(backend_node_id=91)
        visible_tab.send = mock.AsyncMock(
            side_effect=[
                (types.SimpleNamespace(object_id=None), None),
                (types.SimpleNamespace(object_id="obj-vis"), None),
                expected_node,
                None,
            ]
        )
        visible_tab.select = mock.AsyncMock()
        hidden_tab = mock.Mock()
        hidden_tab.send = mock.AsyncMock(
            return_value=(types.SimpleNamespace(object_id=None), None)
        )
        hidden_tab.select = mock.AsyncMock()

        with mock.patch.dict(
            sys.modules, {"zendriver": fake_zd, "zendriver.cdp": fake_cdp}
        ):
            found = await zd_browse._select_visible_element(
                visible_tab, '#totpPin, input[type="tel"]', timeout=1.0
            )
            self.assertIs(found, expected_node)
            visible_tab.select.assert_not_called()
            visible_tab.send.assert_any_await(("release", {"object_id": "obj-vis"}))

            timed_out = await zd_browse._select_visible_element(
                hidden_tab, "#totpPin", timeout=0.05
            )
            self.assertIsNone(timed_out)
            hidden_tab.select.assert_not_called()

        times = iter([23.9, 23.9, 30.2, 31.0, 31.0, 31.2])
        sleep_calls: list[float] = []

        async def _fake_sleep(secs: float) -> None:
            sleep_calls.append(secs)

        with (
            mock.patch.object(zd_browse.time, "time", side_effect=times),
            mock.patch.object(zd_browse.asyncio, "sleep", side_effect=_fake_sleep),
            mock.patch.object(
                zd_browse,
                "_fetch_op_otp",
                side_effect=["111111", "222222"],
            ) as fetch_mock,
        ):
            fresh = await zd_browse._read_op_otp_fresh("item-1", "agent-vault", {})
        self.assertEqual(fresh, ("222222", 1))
        self.assertEqual(fetch_mock.call_count, 2)
        self.assertEqual(sleep_calls, [])

        sleep_calls.clear()
        exhausted_times = iter([20.0, 20.0, 28.0, 31.0, 31.0, 58.0])
        with (
            mock.patch.object(zd_browse.time, "time", side_effect=exhausted_times),
            mock.patch.object(zd_browse.asyncio, "sleep", side_effect=_fake_sleep),
            mock.patch.object(
                zd_browse, "_fetch_op_otp", side_effect=["111111", "222222"]
            ),
            self.assertRaises(zd_browse.SafeTimeoutError),
        ):
            await zd_browse._read_op_otp_fresh("item-1", "agent-vault", {}, attempts=2)
        self.assertEqual(len(sleep_calls), 1)

    async def test_totp_submit_retries_on_rollover_and_wait_and_check_bounds(
        self,
    ) -> None:
        """Resolve TOTP controls before OTP fetch, retry expired fills, and bound checks."""
        fake_cdp = types.SimpleNamespace(
            network=types.SimpleNamespace(get_cookies=lambda **kw: kw)
        )
        fake_zd = types.SimpleNamespace(cdp=fake_cdp)
        otp_node = types.SimpleNamespace(backend_node_id=11)
        btn_node = types.SimpleNamespace(backend_node_id=12)
        totp_url = "https://accounts.google.com/v3/signin/challenge/totp"
        events: list[tuple[str, str]] = []

        async def _fake_with_browser(
            profile: str | None, headed: bool, fn: zd_browse.Callable
        ) -> dict:
            return await fn(browser)

        with (
            mock.patch.dict(
                sys.modules, {"zendriver": fake_zd, "zendriver.cdp": fake_cdp}
            ),
            mock.patch.object(
                zd_browse,
                "_fetch_op_credentials",
                return_value=("user@example.com", "pw"),
            ),
            mock.patch.object(
                zd_browse, "has_google_session_cookie", return_value=True
            ),
            mock.patch.object(
                zd_browse, "_with_browser", side_effect=_fake_with_browser
            ),
        ):
            tab = mock.Mock()
            tab.evaluate = mock.AsyncMock(return_value="https://myaccount.google.com/")
            tab.send = mock.AsyncMock(return_value=[])
            browser = mock.Mock()
            browser.get = mock.AsyncMock(return_value=tab)
            args = zd_browse.parse_args(["google-login", "--item", "Google (user)"])

            async def _fake_select(
                target: object, selector: str, timeout: float = 5.0
            ) -> object:
                events.append(("select", selector))
                return btn_node if "totpNext" in selector else otp_node

            async def _fake_fresh(
                item_id: str, vault: str, env: dict[str, str]
            ) -> tuple[str, int]:
                code = "111111" if ("read", "111111") not in events else "222222"
                step = 0 if code == "111111" else 1
                events.append(("read", code))
                return code, step

            async def _fake_fill(
                target: object,
                elem: object,
                value: str,
                require_totp_field: bool = False,
            ) -> bool:
                events.append(("fill", value))
                return True

            async def _fake_click(target: object, elem: object) -> bool:
                events.append(("click", str(getattr(elem, "backend_node_id", ""))))
                return True

            cancelled: list[str] = []

            async def _fill_timeout_then_ok(
                target: object,
                elem: object,
                value: str,
                require_totp_field: bool = False,
            ) -> bool:
                events.append(("fill", value))
                if value == "111111":
                    try:
                        await asyncio.sleep(5.0)
                    except asyncio.CancelledError:
                        cancelled.append("fill")
                        raise
                return True

            async def _click_ambiguous(target: object, elem: object) -> bool:
                events.append(("click", str(getattr(elem, "backend_node_id", ""))))
                try:
                    await asyncio.sleep(5.0)
                except asyncio.CancelledError:
                    cancelled.append("click")
                    raise
                return True

            with (
                mock.patch.object(
                    zd_browse, "_current_google_href", return_value=totp_url
                ),
                mock.patch.object(
                    zd_browse, "_select_visible_element", side_effect=_fake_select
                ),
                mock.patch.object(
                    zd_browse, "_read_op_otp_fresh", side_effect=_fake_fresh
                ),
                mock.patch.object(
                    zd_browse, "_screen_changed", new=mock.AsyncMock(return_value=True)
                ),
                mock.patch.object(
                    zd_browse,
                    "_read_active_google_account_label",
                    new=mock.AsyncMock(
                        return_value="Google Account: User (user@example.com)"
                    ),
                ),
            ):
                with (
                    mock.patch.object(
                        zd_browse,
                        "_inspect_google_screen",
                        new=mock.AsyncMock(
                            side_effect=[
                                (totp_url, "totp"),
                                (totp_url, "totp"),
                                ("https://accounts.google.com/", "external"),
                            ]
                        ),
                    ),
                    mock.patch.object(
                        zd_browse, "_atomic_google_fill", side_effect=_fake_fill
                    ),
                    mock.patch.object(
                        zd_browse, "_atomic_google_click", side_effect=_fake_click
                    ),
                    mock.patch.object(
                        zd_browse.time, "time", side_effect=[25.0, 30.1, 34.0, 35.0]
                    ),
                ):
                    res = await zd_browse.run_google_login(args)
                self.assertTrue(res["signed_in"])
                self.assertEqual(
                    events,
                    [
                        (
                            "select",
                            '#totpPin, input[name="totpPin"], input[type="tel"]',
                        ),
                        ("select", "#totpNext button"),
                        ("read", "111111"),
                        ("fill", "111111"),
                        ("read", "222222"),
                        ("fill", "222222"),
                        ("click", "12"),
                    ],
                )

                events.clear()
                with (
                    mock.patch.object(
                        zd_browse,
                        "_inspect_google_screen",
                        new=mock.AsyncMock(
                            side_effect=[
                                (totp_url, "totp"),
                                (totp_url, "totp"),
                                (totp_url, "totp"),
                                ("https://accounts.google.com/", "external"),
                                ("https://accounts.google.com/", "external"),
                            ]
                        ),
                    ),
                    mock.patch.object(
                        zd_browse,
                        "_atomic_google_fill",
                        side_effect=_fill_timeout_then_ok,
                    ),
                    mock.patch.object(
                        zd_browse, "_atomic_google_click", side_effect=_click_ambiguous
                    ),
                    mock.patch.object(
                        zd_browse.time, "time", side_effect=[28.99, 58.0, 58.99]
                    ),
                ):
                    ambig_res = await zd_browse.run_google_login(args)
                self.assertTrue(ambig_res["signed_in"])
                self.assertEqual(cancelled, ["fill", "click"])
                self.assertEqual(
                    [e for e in events if e[0] in ("read", "fill", "click")],
                    [
                        ("read", "111111"),
                        ("fill", "111111"),
                        ("read", "222222"),
                        ("fill", "222222"),
                        ("click", "12"),
                    ],
                )

            calls: list[int] = []
            offset = [0.0]
            real_monotonic = zd_browse.time.monotonic
            real_wait_until = zd_browse.wait_until

            async def _stalled_inspect(target: object) -> tuple[str, str]:
                calls.append(1)
                if len(calls) >= 3:
                    await asyncio.sleep(5.0)
                return ("https://accounts.google.com/v3/signin", "transition")

            async def _fast_wait(
                pred: zd_browse.Callable, timeout: float = 10.0, interval: float = 0.25
            ) -> bool:
                if timeout == 12.0:
                    return await pred()
                ok = await real_wait_until(pred, timeout=0.04, interval=0.01)
                offset[0] += 5.9
                return ok

            t0 = real_monotonic()
            with (
                mock.patch.object(
                    zd_browse, "_inspect_google_screen", side_effect=_stalled_inspect
                ),
                mock.patch.object(zd_browse, "wait_until", side_effect=_fast_wait),
                mock.patch.object(
                    zd_browse.time,
                    "monotonic",
                    side_effect=lambda: real_monotonic() + offset[0],
                ),
                mock.patch.object(
                    zd_browse,
                    "_screen_changed",
                    new=mock.AsyncMock(return_value=False),
                ),
            ):
                timed = await zd_browse.run_google_login(args)
            dt = real_monotonic() - t0
            self.assertEqual(timed["reason"], "transition_timeout")
            self.assertLess(dt, 0.5)

    async def test_run_google_login_recovers_with_authenticator_and_emailed_code(
        self,
    ) -> None:
        """Pass every recovery screen without the password, and need the flag to do it."""
        signin = "https://accounts.google.com/v3/signin"
        other = "Try another way"
        # Page: (path, visible text, page behind the other-ways link).
        pages = {
            "identifier": ("/identifier", "Sign in", ""),
            "password": ("/challenge/pwd", other, "passkey"),
            "passkey": ("/challenge/pk", other, "presend"),
            "presend": ("/challenge/pk/presend", other, "choices"),
            "choices": (
                "/challenge/selection",
                f"Enter your password\n{other}",
                "phone",
            ),
            "phone": ("/challenge/dp", f"Do you have your phone?\n{other}", "recovery"),
            "recovery": (
                "/challenge/selection",
                "Get a verification code from the Google Authenticator app\n"
                "Get a verification code at \u2022\u2022\u2022 00",
                "",
            ),
            "totp": ("/challenge/totp", "Enter code", ""),
            "emails": (
                "/challenge/selection",
                "Get a verification code at user@example.com\n"
                f"Get a verification code at bac\u2022\u2022@example.com\n{other}",
                "",
            ),
            "code": ("/challenge/ipe/verify", f"Enter code\n{other}", "phone"),
            "nudge": (
                "/speedbump/changepassword/changepasswordnudge",
                "Continue\nUpdate password",
                "",
            ),
            "done": ("", "Security Checkup", ""),
        }
        clicks = {
            "#identifierNext button": "password",
            "Google Authenticator": "totp",
            "Get a verification code at bac\u2022\u2022@example.com": "code",
            "Next": "nudge",
            "Continue": "done",
            "#totpNext button": "emails",
        }
        at = ["identifier"]
        filled: list[str] = []

        async def _inspect(target: object) -> tuple[str, str]:
            path, text, _ = pages[at[0]]
            url = (
                "https://myaccount.google.com/security-checkup/3"
                if at[0] == "done"
                else signin + path
            )
            return url, zd_browse.classify_google_screen(
                url,
                text,
                at[0] == "identifier",
                at[0] == "password",
                at[0] == "totp",
                at[0] == "code",
            )

        async def _body(target: object) -> str:
            return pages[at[0]][1]

        async def _has_text(target: object, text: str) -> bool:
            return text in pages[at[0]][1]

        async def _other_ways(target: object) -> str:
            at[0] = pages[at[0]][2]
            return "clicked"

        async def _click(target: object, elem: str) -> bool:
            at[0] = clicks[elem]
            if at[0] == "code":
                asyncio.get_running_loop().call_later(
                    0.2, code_file.write_text, "654321\n"
                )
            return True

        async def _href(target: object) -> str:
            return (await _inspect(target))[0]

        async def _fill(target: object, elem: str, value: str, **kwargs: bool) -> bool:
            filled.append(value)
            return True

        fake_cdp = types.SimpleNamespace(
            network=types.SimpleNamespace(get_cookies=lambda **kw: kw)
        )
        tab = mock.Mock()
        tab.find = tab.select = mock.AsyncMock(side_effect=lambda text, **kw: text)
        tab.evaluate = mock.AsyncMock(return_value="https://mail.google.com/mail/u/0/")
        tab.send = mock.AsyncMock(return_value=[])
        browser = mock.Mock()
        browser.get = mock.AsyncMock(return_value=tab)

        async def _fake_with_browser(
            profile: str | None, headed: bool, fn: zd_browse.Callable
        ) -> dict:
            return await fn(browser)

        with (
            tempfile.TemporaryDirectory() as tmp,
            mock.patch.dict(
                sys.modules,
                {
                    "zendriver": types.SimpleNamespace(cdp=fake_cdp),
                    "zendriver.cdp": fake_cdp,
                },
            ),
            mock.patch.multiple(
                zd_browse,
                SCREEN_SETTLE_SECONDS=0,
                _with_browser=_fake_with_browser,
                _fetch_op_credentials=lambda *a, **kw: ("user@example.com", "pw"),
                _read_op_otp_fresh=mock.AsyncMock(
                    side_effect=lambda *a: ("123456", int(time.time() // 30))
                ),
                _inspect_google_screen=_inspect,
                _body_text=_body,
                _has_text=_has_text,
                _has_visible_selector=mock.AsyncMock(return_value=True),
                _current_google_href=_href,
                _click_other_ways=_other_ways,
                _select_visible_element=mock.AsyncMock(
                    side_effect=lambda target, sel, **kw: sel
                ),
                _atomic_google_click=_click,
                _atomic_google_fill=_fill,
                has_google_session_cookie=lambda cookies: True,
                _read_active_google_account_label=mock.AsyncMock(
                    return_value="Google Account: User (user@example.com)"
                ),
            ),
        ):
            code_file = Path(tmp) / "code"
            inbox = "https://mail.google.com/mail/u/0/"
            base = ["google-login", "--item", "Google (user)", "--continue-url", inbox]
            flag = ["--recovery-code-file", str(code_file)]
            stderr = io.StringIO()
            with contextlib.redirect_stderr(stderr):
                res = await zd_browse.run_google_login(
                    zd_browse.parse_args(base + flag)
                )
            self.assertTrue(res["signed_in"])
            self.assertEqual(filled, ["user@example.com", "123456", "654321"])
            self.assertIn(mock.call(inbox), browser.get.await_args_list)
            self.assertFalse(code_file.exists())
            self.assertIn("bac\u2022\u2022@example.com", stderr.getvalue())

            code_file.touch()
            with self.assertRaisesRegex(ValueError, "already exists"):
                await zd_browse.run_google_login(zd_browse.parse_args(base + flag))

            # Without the flag, stop once "Try another way" only repeats known screens.
            pages["phone"] = (*pages["phone"][:2], "code")
            at[0] = "code"
            blocked = await zd_browse.run_google_login(zd_browse.parse_args(base))
            self.assertEqual(blocked["reason"], "unsupported_challenge")
            self.assertEqual(blocked["final_url"], f"{signin}/challenge/ipe/verify")

    async def test_run_google_login_preserves_and_guards_account_slot(self) -> None:
        """Require landed account slot proof and redact arbitrary paths in JSON output."""
        fake_cdp = types.SimpleNamespace(
            network=types.SimpleNamespace(get_cookies=lambda **kw: kw)
        )
        fake_zd = types.SimpleNamespace(cdp=fake_cdp)

        args = zd_browse.parse_args(
            [
                "google-login",
                "--item",
                "Google (user)",
                "--continue-url",
                "https://mail.google.com/mail/u/1/",
            ]
        )

        async def _fake_with_browser(
            profile: str | None, headed: bool, fn: zd_browse.Callable
        ) -> dict:
            return await fn(browser)

        with (
            mock.patch.dict(
                sys.modules, {"zendriver": fake_zd, "zendriver.cdp": fake_cdp}
            ),
            mock.patch.object(
                zd_browse,
                "_fetch_op_credentials",
                return_value=("user@example.com", "pw"),
            ),
            mock.patch.object(
                zd_browse, "has_google_session_cookie", return_value=True
            ),
            mock.patch.object(
                zd_browse, "_with_browser", side_effect=_fake_with_browser
            ),
        ):
            conflict_tab = mock.Mock()
            conflict_tab.evaluate = mock.AsyncMock(
                return_value="https://mail.google.com/mail/u/0/"
            )
            conflict_tab.send = mock.AsyncMock(return_value=[])
            browser = mock.Mock()
            browser.get = mock.AsyncMock(return_value=conflict_tab)
            with mock.patch.object(
                zd_browse,
                "_inspect_google_screen",
                new=mock.AsyncMock(
                    return_value=("https://mail.google.com/mail/u/0/", "external")
                ),
            ):
                conflict = await zd_browse.run_google_login(args)
            self.assertEqual(
                (
                    conflict["signed_in"],
                    conflict["reason"],
                    conflict["final_url"],
                ),
                (False, "wrong_account", "https://mail.google.com"),
            )
            self.assertEqual(browser.get.await_count, 1)

            dropped_tab = mock.Mock()
            dropped_tab.evaluate = mock.AsyncMock(
                return_value="https://mail.google.com/"
            )
            dropped_tab.send = mock.AsyncMock(return_value=[])
            browser = mock.Mock()
            browser.get = mock.AsyncMock(return_value=dropped_tab)
            with mock.patch.object(
                zd_browse,
                "_inspect_google_screen",
                new=mock.AsyncMock(
                    return_value=("https://mail.google.com/", "external")
                ),
            ):
                dropped = await zd_browse.run_google_login(args)
            self.assertEqual(
                (
                    dropped["signed_in"],
                    dropped["reason"],
                    dropped["final_url"],
                ),
                (False, "account_unverified", "https://mail.google.com"),
            )
            self.assertEqual(browser.get.await_count, 1)

            for bad_url, expected_reason in (
                ("https://mail.google.com/mail/u/0/?authuser=1", "wrong_account"),
                (
                    "https://mail.google.com/mail/u/1/?authuser=other%40example.com",
                    "account_unverified",
                ),
                (
                    "https://mail.google.com/?authuser=" + "9" * 5000,
                    "account_unverified",
                ),
            ):
                bad_tab = mock.Mock()
                bad_tab.evaluate = mock.AsyncMock(return_value=bad_url)
                bad_tab.send = mock.AsyncMock(return_value=[])
                browser = mock.Mock()
                browser.get = mock.AsyncMock(return_value=bad_tab)
                with mock.patch.object(
                    zd_browse,
                    "_inspect_google_screen",
                    new=mock.AsyncMock(return_value=(bad_url, "external")),
                ):
                    bad_res = await zd_browse.run_google_login(args)
                self.assertEqual(
                    (
                        bad_res["signed_in"],
                        bad_res["reason"],
                        bad_res["final_url"],
                    ),
                    (False, expected_reason, "https://mail.google.com"),
                )
                self.assertEqual(browser.get.await_count, 1)

            land_tab = mock.Mock()
            land_tab.evaluate = mock.AsyncMock(
                return_value="https://mail.google.com/mail/u/1/secret-path"
            )
            land_tab.send = mock.AsyncMock(return_value=[])
            verify_tab = mock.Mock()
            verify_tab.close = mock.AsyncMock()
            browser = mock.Mock()
            browser.get = mock.AsyncMock(side_effect=[land_tab, verify_tab])
            seen_prefixes: list[str] = []

            async def _fake_label(
                target: object, required_path_prefix: str = ""
            ) -> str:
                seen_prefixes.append(required_path_prefix)
                return "Google Account: User (user@example.com)"

            with (
                mock.patch.object(
                    zd_browse,
                    "_inspect_google_screen",
                    new=mock.AsyncMock(
                        return_value=(
                            "https://mail.google.com/mail/u/1/secret-path",
                            "external",
                        )
                    ),
                ),
                mock.patch.object(
                    zd_browse,
                    "_read_active_google_account_label",
                    side_effect=_fake_label,
                ),
            ):
                preserved = await zd_browse.run_google_login(args)
            self.assertEqual(
                (preserved["signed_in"], preserved["final_url"]),
                (True, "https://mail.google.com"),
            )
            self.assertIn("/u/1", seen_prefixes)
            browser.get.assert_any_await(
                "https://myaccount.google.com/u/1/", new_tab=True
            )
            verify_tab.close.assert_awaited_once()


if __name__ == "__main__":
    unittest.main()
