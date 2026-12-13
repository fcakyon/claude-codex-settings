#!/usr/bin/env python3
"""Run unattended Chrome inspection, JS evaluation, and Google TOTP sign-in with zendriver."""

from __future__ import annotations

import argparse
import asyncio
import contextlib
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import urllib.parse
from collections.abc import Awaitable, Callable, Iterator
from pathlib import Path
from typing import Any

TOTP_SELECTORS = '#totpPin, input[name="totpPin"], input[type="tel"]'
PASSWORD_SELECTOR = 'input[name="Passwd"]'
GOOGLE_LOGIN_URL = "https://accounts.google.com/ServiceLogin"
GOOGLE_AUTH_COOKIES = frozenset({"SID", "__Secure-1PSID", "__Secure-3PSID"})
OP_TIMEOUT_SECONDS = 15
VISIBLE_SELECTOR_JS = """(sel => [...document.querySelectorAll(sel)].some(el => {
  const r = el.getBoundingClientRect()
  const cs = getComputedStyle(el)
  return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && !el.closest('[aria-hidden="true"]')
}))"""
STD_JS_ERRORS = frozenset(
    {
        "Error",
        "TypeError",
        "ReferenceError",
        "SyntaxError",
        "RangeError",
        "URIError",
        "EvalError",
        "DOMException",
        "AggregateError",
    }
)


def is_google_accounts_url(url: str) -> bool:
    """Check whether `url` points strictly to the HTTPS Google Accounts origin.

    Args:
        url (str): Candidate URL string from the browser or arguments.

    Returns:
        (bool): True only when scheme is HTTPS, hostname is accounts.google.com, port is 443 or omitted, and no userinfo
            exists.
    """
    parsed = urllib.parse.urlsplit(url)
    try:
        port = parsed.port
    except ValueError:
        return False
    return (
        parsed.scheme == "https"
        and parsed.hostname == "accounts.google.com"
        and port in (None, 443)
        and not parsed.username
        and not parsed.password
    )


def is_expected_destination(url: str, continue_url: str) -> bool:
    """Check whether `url` landed on the expected HTTPS post-login host outside Google Accounts.

    Args:
        url (str): Final browser URL.
        continue_url (str): Configured post-login destination URL.

    Returns:
        (bool): True when `url` matches the destination host over HTTPS outside accounts.google.com.
    """
    cur = urllib.parse.urlsplit(url)
    target = urllib.parse.urlsplit(continue_url)
    try:
        cur_port = cur.port or 443
        target_port = target.port or 443
    except ValueError:
        return False
    return (
        cur.scheme == "https"
        and bool(cur.hostname)
        and not is_google_accounts_url(url)
        and cur.hostname == target.hostname
        and cur_port == target_port
    )


def build_google_login_url(continue_url: str) -> str:
    """Build an encoded Google ServiceLogin URL targeting an HTTPS post-login destination.

    Args:
        continue_url (str): Post-login destination URL.

    Returns:
        (str): Encoded ServiceLogin URL.

    Raises:
        ValueError: If `continue_url` is not HTTPS or points to accounts.google.com.
    """
    parsed = urllib.parse.urlsplit(continue_url)
    if parsed.scheme != "https" or not parsed.hostname or is_google_accounts_url(continue_url):
        raise ValueError("continue-url must be an HTTPS URL outside accounts.google.com")
    return f"{GOOGLE_LOGIN_URL}?{urllib.parse.urlencode({'continue': continue_url})}"


def sanitize_url(url: str) -> str:
    """Strip userinfo, query parameters, and URL fragments from a URL string.

    Args:
        url (str): Raw URL or relative path string.

    Returns:
        (str): Redacted URL without credentials, query strings, or fragments.
    """
    if not url:
        return ""
    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme.lower() == "javascript":
        return ""
    if not parsed.scheme or not parsed.netloc:
        return parsed.path
    host = parsed.hostname or ""
    if ":" in host:
        host = f"[{host}]"
    try:
        port = parsed.port
    except ValueError:
        port = None
    netloc = f"{host}:{port}" if port is not None else host
    return urllib.parse.urlunsplit((parsed.scheme, netloc, parsed.path, "", ""))


def has_google_session_cookie(cookies: list[Any]) -> bool:
    """Check whether cookies include a non-empty Google session cookie on `.google.com`.

    Args:
        cookies (list[Any]): Cookie objects or dicts returned by CDP `Network.getCookies`.

    Returns:
        (bool): True when an authenticated Google session cookie is present.
    """
    for cookie in cookies:
        if isinstance(cookie, dict):
            name = cookie.get("name") or ""
            value = cookie.get("value") or ""
            domain = (cookie.get("domain") or "").lstrip(".").lower()
        else:
            name = getattr(cookie, "name", "") or ""
            value = getattr(cookie, "value", "") or ""
            domain = (getattr(cookie, "domain", "") or "").lstrip(".").lower()
        if name in GOOGLE_AUTH_COOKIES and value and (domain == "google.com" or domain.endswith(".google.com")):
            return True
    return False


def classify_google_screen(
    url: str,
    body_text: str,
    has_identifier: bool,
    has_password: bool,
    has_totp: bool,
) -> str:
    """Classify the active Google sign-in screen from its URL and visible DOM state.

    Args:
        url (str): Current tab URL.
        body_text (str): Visible body text on the page.
        has_identifier (bool): Whether `#identifierId` is visible.
        has_password (bool): Whether the real password input is visible.
        has_totp (bool): Whether a TOTP input field is visible.

    Returns:
        (str): Screen state identifier for routing and failure reporting.
    """
    if not is_google_accounts_url(url):
        return "external"
    path = urllib.parse.urlsplit(url).path.lower()
    if "/accountchooser" in path or (
        "Choose an account" in body_text and not has_identifier and not has_password and not has_totp
    ):
        return "account_chooser"
    if "/challenge/pk" in path and ("Use your passkey" in body_text or not has_password):
        return "passkey"
    if has_password:
        if "Wrong password" in body_text or "Try again or click Forgot password" in body_text:
            return "password_rejected"
        return "password"
    if has_totp or "/challenge/totp" in path:
        if "Wrong code" in body_text or "Something went wrong" in body_text:
            return "totp_rejected"
        if has_totp:
            return "totp"
    if has_identifier:
        if "Couldn't find your Google Account" in body_text or "Couldn\u2019t find your Google Account" in body_text:
            return "account_not_found"
        return "identifier"
    if (
        "/challenge/selection" in path
        or "2-Step Verification" in body_text
        or "Google Authenticator" in body_text
        or "Try another way" in body_text
        or "More ways" in body_text
    ):
        return "selection"
    return "unsupported_challenge"


def build_inspect_js(text_limit: int) -> str:
    """Build inspection JavaScript that caps extracted text inside the browser.

    Args:
        text_limit (int): Maximum rendered body text characters to return, or 0 for full text.

    Returns:
        (str): Self-invoking JavaScript expression returning a JSON string.
    """
    return f"""(() => {{
  const raw = (document.body?.innerText || '').trim()
  const limit = {int(text_limit)}
  return JSON.stringify({{
    url: location.href,
    title: document.title,
    interactive: [...document.querySelectorAll('a, button, input, select, textarea, [role="button"], [role="link"]')]
      .filter(el => {{
        const r = el.getBoundingClientRect()
        return r.width > 0 && r.height > 0
      }})
      .slice(0, 80)
      .map(el => ({{
        tag: el.tagName.toLowerCase(),
        text: (el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 80),
        id: el.id || '',
        name: el.getAttribute('name') || '',
        placeholder: el.getAttribute('placeholder') || '',
        href: el.getAttribute('href') || ''
      }})),
    text: limit > 0 ? raw.slice(0, limit) : raw
  }})
}})()"""


def totp_sleep_seconds(now: float | None = None, min_remaining: int = 6) -> float:
    """Compute delay before reading TOTP when the current 30-second window is nearly expired.

    Args:
        now (float, optional): Unix epoch seconds override for testing.
        min_remaining (int, optional): Minimum remaining seconds required in the 30s step.

    Returns:
        (float): Seconds to sleep, or 0.0 when the current window has enough headroom.
    """
    current = time.time() if now is None else now
    remaining = 30.0 - (current % 30.0)
    if remaining < min_remaining:
        return remaining + 1.0
    return 0.0


def extract_op_credentials(item_json: dict[str, Any]) -> tuple[str, str]:
    """Extract non-empty username and password values from `op item get --format json`.

    Args:
        item_json (dict): Decoded JSON object returned by `op item get`.

    Returns:
        username (str): Non-empty account username.
        password (str): Non-empty account password.

    Raises:
        ValueError: If either username or password is missing or empty.
    """
    username = ""
    password = ""
    for field in item_json.get("fields") or []:
        if not isinstance(field, dict):
            continue
        fid = field.get("id") or ""
        label = (field.get("label") or "").lower()
        ftype = field.get("type") or ""
        val = field.get("value")
        if not isinstance(val, str) or not val:
            continue
        if not username and (fid == "username" or label == "username"):
            username = val
        elif not password and ftype == "CONCEALED" and (fid == "password" or label == "password"):
            password = val
    if not username or not password:
        raise ValueError("1Password item is missing non-empty username or password")
    return username, password


def validate_otp_code(raw: str) -> str:
    """Validate that a TOTP output string contains exactly 6 ASCII digits.

    Args:
        raw (str): Raw stdout from `op item get --otp`.

    Returns:
        (str): Stripped 6-digit code.

    Raises:
        ValueError: If the stripped output is not a 6-digit ASCII number.
    """
    code = raw.strip()
    if len(code) != 6 or not code.isascii() or not code.isdigit():
        raise ValueError("1Password OTP output must be a 6-digit ASCII numeric string")
    return code


@contextlib.contextmanager
def _scrub_op_env() -> Iterator[dict[str, str]]:
    """Temporarily remove `OP_*` environment variables so Chrome never inherits 1Password tokens."""
    op_env = dict(os.environ)
    removed = {k: os.environ.pop(k) for k in list(os.environ) if k.startswith("OP_")}
    try:
        yield op_env
    finally:
        os.environ.update(removed)


def _profile_lock_active(profile_path: Path) -> bool:
    """Detect whether another live Chrome instance owns `profile_path/SingletonLock`."""
    lock = profile_path / "SingletonLock"
    if lock.is_symlink():
        target = os.readlink(lock)
        if "-" in target:
            host, pid_str = target.rsplit("-", 1)
            if host == socket.gethostname() and pid_str.isdigit():
                try:
                    os.kill(int(pid_str), 0)
                except ProcessLookupError:
                    return False
                except PermissionError:
                    return True
                return True
        return True
    return lock.exists()


async def wait_until(
    predicate: Callable[[], Awaitable[bool]],
    timeout: float = 10.0,
    interval: float = 0.25,
) -> bool:
    """Poll an async predicate until truthy or `timeout` seconds elapse.

    Args:
        predicate (Callable[[], Awaitable[bool]]): Async condition check returning bool.
        timeout (float, optional): Maximum wait duration in seconds.
        interval (float, optional): Sleep interval between polls in seconds.

    Returns:
        (bool): True if the condition passed before timeout, else False.
    """
    deadline = time.monotonic() + timeout
    while True:
        if await predicate():
            return True
        if time.monotonic() >= deadline:
            return False
        await asyncio.sleep(interval)


async def close_browser(browser: Any) -> None:
    """Close Chrome with bounded CDP timeouts and stop the driver cleanly.

    Args:
        browser (Any): Running `zendriver` browser instance, or None.
    """
    if browser is None:
        return
    from zendriver import cdp

    conn = getattr(browser, "connection", None)
    closed_cdp = False
    if conn is not None and not getattr(conn, "closed", False):
        with contextlib.suppress(Exception):
            await asyncio.wait_for(conn.send(cdp.browser.close()), timeout=3.0)
            closed_cdp = True
    proc = getattr(browser, "_process", None)
    if closed_cdp and proc is not None and hasattr(proc, "wait"):
        with contextlib.suppress(Exception):
            await asyncio.to_thread(proc.wait, 5.0)
    if conn is not None and hasattr(conn, "aclose"):
        with contextlib.suppress(Exception):
            await asyncio.wait_for(conn.aclose(), timeout=1.0)
    with contextlib.suppress(Exception):
        await asyncio.wait_for(browser.stop(), timeout=5.0)


async def _with_browser(
    profile: str | None,
    headed: bool,
    fn: Callable[[Any], Awaitable[dict[str, Any]]],
) -> dict[str, Any]:
    """Start zendriver cleanly without OP_* env leakage, run `fn`, and shut down."""
    import zendriver as zd

    with contextlib.ExitStack() as stack:
        if profile:
            profile_path = Path(profile).expanduser()
            profile_path.mkdir(parents=True, exist_ok=True)
            if _profile_lock_active(profile_path):
                raise RuntimeError(f"Chrome profile is already in use: {profile_path}")
        else:
            profile_path = Path(stack.enter_context(tempfile.TemporaryDirectory(prefix="zd-browse-")))

        with _scrub_op_env():
            try:
                browser = await zd.start(headless=not headed, user_data_dir=str(profile_path), sandbox=True)
            except Exception as exc:
                lock = profile_path / "SingletonLock"
                if lock.is_symlink() or lock.exists():
                    raise RuntimeError(f"Chrome profile is already in use: {profile_path}") from exc
                raise
            try:
                return await fn(browser)
            finally:
                await close_browser(browser)


async def _wait_for_page(tab: Any, wait_selector: str | None, wait_seconds: float) -> None:
    """Wait for an optional selector and settling delay."""
    if wait_selector:
        await tab.select(wait_selector, timeout=15)
    if wait_seconds > 0:
        await asyncio.sleep(wait_seconds)


async def _dom_click_text(tab: Any, substring: str) -> bool:
    """Click the smallest visible clickable element whose text contains `substring`."""
    script = f"""((sub) => {{
      const els = [...document.querySelectorAll('button, a, [role="button"], [role="link"]')]
      const matches = els.filter(el => el.innerText && el.innerText.includes(sub) && el.getBoundingClientRect().width > 0)
      matches.sort((a, b) => a.innerText.length - b.innerText.length)
      if (!matches.length) return false
      matches[0].click()
      return true
    }})({json.dumps(substring)})"""
    return bool(await tab.evaluate(script))


def _fetch_op_credentials(item_id: str, vault: str, env: dict[str, str] | None = None) -> tuple[str, str]:
    """Load username and password from 1Password into memory with bounded timeout and silent stderr."""
    raw = subprocess.check_output(
        ["op", "item", "get", item_id, "--vault", vault, "--format", "json"],
        text=True,
        stderr=subprocess.DEVNULL,
        env=env,
        timeout=OP_TIMEOUT_SECONDS,
    )
    return extract_op_credentials(json.loads(raw))


def _fetch_op_otp(item_id: str, vault: str, env: dict[str, str] | None = None) -> str:
    """Read and validate a live 6-digit TOTP code from 1Password with bounded timeout."""
    raw = subprocess.check_output(
        ["op", "item", "get", item_id, "--vault", vault, "--otp"],
        text=True,
        stderr=subprocess.DEVNULL,
        env=env,
        timeout=OP_TIMEOUT_SECONDS,
    )
    return validate_otp_code(raw)


async def _has_visible_selector(tab: Any, selector: str) -> bool:
    """Return True when at least one visible, non-aria-hidden element matches `selector`."""
    return bool(await tab.evaluate(f"({VISIBLE_SELECTOR_JS})({json.dumps(selector)})"))


async def _has_text(tab: Any, substring: str) -> bool:
    """Return True when visible body text contains `substring`."""
    return bool(await tab.evaluate(f"(document.body?.innerText || '').includes({json.dumps(substring)})"))


async def _current_google_href(tab: Any) -> str:
    """Return the document URL when Chrome is still bound to HTTPS accounts.google.com, else empty."""
    href = await tab.evaluate("location.origin === 'https://accounts.google.com' ? location.href : ''")
    return href if isinstance(href, str) and is_google_accounts_url(href) else ""


async def _inspect_google_screen(tab: Any) -> tuple[str, str]:
    """Read document URL, body text, and visible inputs to classify the current Google screen."""
    raw_json = await tab.evaluate(
        f"""(() => {{
          const vis = {VISIBLE_SELECTOR_JS}
          return JSON.stringify({{
            href: location.href,
            body: document.body?.innerText || '',
            id: vis('#identifierId'),
            pwd: vis({json.dumps(PASSWORD_SELECTOR)}),
            totp: vis({json.dumps(TOTP_SELECTORS)})
          }})
        }})()"""
    )
    state = json.loads(raw_json)
    screen = classify_google_screen(
        state["href"],
        state["body"],
        bool(state["id"]),
        bool(state["pwd"]),
        bool(state["totp"]),
    )
    return state["href"], screen


async def _select_visible_element(tab: Any, selector_csv: str, timeout: float = 5.0) -> Any:
    """Select the first visible selector from a comma-separated CSS list."""
    for candidate in (part.strip() for part in selector_csv.split(",")):
        if candidate and await _has_visible_selector(tab, candidate):
            return await tab.select(candidate, timeout=timeout)
    return await tab.select(selector_csv, timeout=timeout)


async def run_inspect(args: argparse.Namespace) -> dict[str, Any]:
    """Open a URL, wait for readiness, and return rendered structure and optional screenshot.

    Args:
        args (argparse.Namespace): Parsed CLI options for the `inspect` subcommand.

    Returns:
        (dict[str, Any]): JSON-serializable inspection payload.
    """

    async def _task(browser: Any) -> dict[str, Any]:
        tab = await browser.get(args.url)
        await _wait_for_page(tab, args.wait_selector, args.wait_seconds)
        payload = json.loads(await tab.evaluate(build_inspect_js(args.text_limit)))
        if not args.raw_urls:
            payload["url"] = sanitize_url(payload.get("url") or "")
            for item in payload.get("interactive") or []:
                if item.get("href"):
                    item["href"] = sanitize_url(item["href"])
        if args.screenshot:
            shot = Path(args.screenshot).expanduser()
            fmt = "jpeg" if shot.suffix.lower() in {".jpg", ".jpeg"} else "png"
            await tab.save_screenshot(str(shot), format=fmt)
            payload["screenshot"] = str(shot)
        return payload

    return await _with_browser(args.profile, args.headed, _task)


async def run_eval(args: argparse.Namespace) -> dict[str, Any]:
    """Open a URL and evaluate a JavaScript expression read from standard input.

    Args:
        args (argparse.Namespace): Parsed CLI options for the `eval` subcommand.

    Returns:
        (dict[str, Any]): JSON-serializable object containing sanitized URL and evaluated result.

    Raises:
        TimeoutError: If the JavaScript evaluation exceeds `--timeout`.
        ValueError: If stdin is empty or JavaScript returns a non-JSON value.
        RuntimeError: If the JavaScript evaluation raises an uncaught exception.
    """
    expression = sys.stdin.read().strip()
    if not expression:
        raise ValueError("Pass a JavaScript expression on standard input")

    async def _task(browser: Any) -> dict[str, Any]:
        from zendriver import cdp
        from zendriver.core.connection import ProtocolException

        tab = await browser.get(args.url)
        await _wait_for_page(tab, args.wait_selector, args.wait_seconds)
        try:
            remote_object, errors = await asyncio.wait_for(
                tab.send(
                    cdp.runtime.evaluate(
                        expression=expression,
                        user_gesture=True,
                        await_promise=True,
                        return_by_value=True,
                        allow_unsafe_eval_blocked_by_csp=True,
                    )
                ),
                timeout=args.timeout,
            )
        except asyncio.TimeoutError as exc:
            raise TimeoutError(f"JavaScript eval timed out after {args.timeout:g}s") from exc
        except ProtocolException as exc:
            raise ValueError("JavaScript eval returned a non-JSON-serializable value") from exc

        if errors:
            raw_cls = getattr(getattr(errors, "exception", None), "class_name", None)
            exc_cls = raw_cls if raw_cls in STD_JS_ERRORS else "Error"
            raise RuntimeError(f"JavaScript eval threw {exc_cls}")
        if remote_object.unserializable_value is not None or remote_object.type_ in ("bigint", "symbol", "function"):
            raise ValueError(f"JavaScript eval returned unsupported non-JSON type: {remote_object.type_}")

        raw_href = await tab.evaluate("location.href")
        return {
            "url": sanitize_url(raw_href if isinstance(raw_href, str) else ""),
            "result": remote_object.value,
        }

    return await _with_browser(args.profile, args.headed, _task)


async def run_google_login(args: argparse.Namespace) -> dict[str, Any]:
    """Sign into a Google account via `op --otp` into a target Chrome profile.

    Args:
        args (argparse.Namespace): Parsed CLI options for the `google-login` subcommand.

    Returns:
        (dict[str, Any]): Non-secret confirmation `{signed_in, final_url, profile}` and optional `reason`.
    """
    op_env = dict(os.environ)
    login_url = build_google_login_url(args.continue_url)
    username, password = _fetch_op_credentials(args.item, args.vault, env=op_env)
    profile_label = args.profile or "temporary"

    def _fail(reason: str, raw_url: str) -> dict[str, Any]:
        return {
            "signed_in": False,
            "reason": reason,
            "final_url": sanitize_url(raw_url),
            "profile": profile_label,
        }

    async def _task(browser: Any) -> dict[str, Any]:
        nonlocal username, password
        from zendriver import cdp

        tab = await browser.get(login_url)

        async def _initial_ready() -> bool:
            href, screen = await _inspect_google_screen(tab)
            return href.startswith("https://") and (
                screen != "unsupported_challenge" or not is_google_accounts_url(href)
            )

        await wait_until(_initial_ready, timeout=12.0)

        for _ in range(10):
            href, screen = await _inspect_google_screen(tab)
            if screen == "external":
                break
            if screen in ("account_not_found", "password_rejected", "totp_rejected", "unsupported_challenge"):
                reason = "wrong_password" if screen == "password_rejected" else screen
                return _fail(reason, href)

            if screen == "account_chooser":
                if not await _current_google_href(tab):
                    return _fail("unexpected_origin", href)
                clicked = bool(
                    await tab.evaluate(
                        f"""((acct) => {{
                          const target = acct.toLowerCase()
                          const match = [...document.querySelectorAll('[data-identifier]')].find(
                            el => (el.getAttribute('data-identifier') || '').toLowerCase() === target
                          )
                          if (match) {{
                            match.click()
                            return true
                          }}
                          return false
                        }})({json.dumps(username)})"""
                    )
                )
                if not clicked:
                    await _dom_click_text(tab, "Use another account")
                await wait_until(lambda: _screen_changed(tab, "account_chooser"), timeout=12.0)
                continue

            if screen == "identifier":
                if not username:
                    return _fail("identifier_rejected", href)
                if not await _current_google_href(tab):
                    return _fail("unexpected_origin", href)
                email_inp = await tab.select("#identifierId", timeout=10)
                if not await _current_google_href(tab):
                    return _fail("unexpected_origin", href)
                await email_inp.send_keys(username)
                username = ""
                if not await _current_google_href(tab):
                    return _fail("unexpected_origin", href)
                await (await tab.select("#identifierNext button", timeout=5)).click()
                await wait_until(lambda: _screen_changed(tab, "identifier"), timeout=12.0)
                continue

            if screen == "passkey":
                if not await _current_google_href(tab):
                    return _fail("unexpected_origin", href)
                if not await _has_text(tab, "Try another way"):

                    async def _try_way_or_changed() -> bool:
                        return await _has_text(tab, "Try another way") or await _screen_changed(tab, "passkey")

                    await wait_until(_try_way_or_changed, timeout=6.0)
                if await _has_text(tab, "Try another way"):
                    await _dom_click_text(tab, "Try another way")
                elif await _has_text(tab, "More ways"):
                    await _dom_click_text(tab, "More ways")
                await wait_until(lambda: _screen_changed(tab, "passkey"), timeout=10.0)
                continue

            if screen == "password":
                if not password:
                    return _fail("wrong_password", href)
                if not await _current_google_href(tab):
                    return _fail("unexpected_origin", href)
                pw_inp = await tab.select(PASSWORD_SELECTOR, timeout=5)
                if not await _current_google_href(tab):
                    return _fail("unexpected_origin", href)
                await pw_inp.send_keys(password)
                password = ""
                if not await _current_google_href(tab):
                    return _fail("unexpected_origin", href)
                await (await tab.select("#passwordNext button", timeout=5)).click()
                await wait_until(lambda: _screen_changed(tab, "password"), timeout=12.0)
                continue

            if screen == "selection":
                if not await _current_google_href(tab):
                    return _fail("unexpected_origin", href)
                if password and await _has_text(tab, "Enter your password"):
                    pw_opt = await tab.find("Enter your password", best_match=True, timeout=5)
                    await pw_opt.click()

                    async def _pwd_or_changed() -> bool:
                        return await _has_visible_selector(tab, PASSWORD_SELECTOR) or await _screen_changed(
                            tab, "selection"
                        )

                    await wait_until(_pwd_or_changed, timeout=10.0)
                    continue
                if not await _has_text(tab, "Google Authenticator"):
                    if not await _dom_click_text(tab, "Try another way"):
                        await _dom_click_text(tab, "More ways")
                    await wait_until(lambda: _has_text(tab, "Google Authenticator"), timeout=10.0)
                if not await _has_text(tab, "Google Authenticator"):
                    return _fail("unsupported_challenge", href)
                auth_opt = await tab.find("Google Authenticator", best_match=True, timeout=5)
                await auth_opt.click()
                await wait_until(lambda: _has_visible_selector(tab, TOTP_SELECTORS), timeout=10.0)
                continue

            if screen == "totp":
                if not await _current_google_href(tab):
                    return _fail("unexpected_origin", href)
                otp_inp = await _select_visible_element(tab, TOTP_SELECTORS, timeout=5.0)
                await otp_inp.mouse_click()
                await asyncio.sleep(0.15)
                delay = totp_sleep_seconds(min_remaining=6)
                if delay > 0:
                    await asyncio.sleep(delay)
                code = _fetch_op_otp(args.item, args.vault, env=op_env)
                post_delay = totp_sleep_seconds(min_remaining=3)
                if post_delay > 0:
                    await asyncio.sleep(post_delay)
                    code = _fetch_op_otp(args.item, args.vault, env=op_env)
                if not await _current_google_href(tab):
                    code = ""
                    return _fail("unexpected_origin", href)
                await otp_inp.send_keys(code)
                code = ""
                if not await _current_google_href(tab):
                    return _fail("unexpected_origin", href)
                await (await tab.select("#totpNext button", timeout=5)).click()
                await wait_until(lambda: _screen_changed(tab, "totp"), timeout=12.0)
                continue

        raw_final = await tab.evaluate("location.href")
        raw_final_str = raw_final if isinstance(raw_final, str) else ""
        if is_google_accounts_url(raw_final_str):
            _, final_screen = await _inspect_google_screen(tab)
            reason = (
                "wrong_password"
                if final_screen == "password_rejected"
                else final_screen
                if final_screen in ("account_not_found", "totp_rejected", "unsupported_challenge")
                else "login_incomplete"
            )
            return _fail(reason, raw_final_str)
        if not is_expected_destination(raw_final_str, args.continue_url):
            return _fail("unexpected_redirect", raw_final_str)

        cookies = await tab.send(
            cdp.network.get_cookies(
                urls=["https://accounts.google.com", "https://myaccount.google.com", args.continue_url]
            )
        )
        if not has_google_session_cookie(cookies):
            return _fail("not_authenticated", raw_final_str)

        return {"signed_in": True, "final_url": sanitize_url(raw_final_str), "profile": profile_label}

    try:
        return await _with_browser(args.profile, args.headed, _task)
    finally:
        username = ""
        password = ""
        op_env.clear()


async def _screen_changed(tab: Any, previous: str) -> bool:
    """Return True when the active Google screen transitioned away from `previous`."""
    href, screen = await _inspect_google_screen(tab)
    return href.startswith("https://") and screen != previous


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    """Parse command-line arguments for `zd_browse.py`.

    Args:
        argv (list[str], optional): Argument list override for unit tests.

    Returns:
        (argparse.Namespace): Parsed CLI arguments namespace.
    """
    parser = argparse.ArgumentParser(description="Unattended zendriver browser helper")
    subparsers = parser.add_subparsers(dest="command", required=True)

    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--profile", help="Persistent Chrome user data directory")
    common.add_argument("--headed", action="store_true", help="Launch headed Chrome (use inside xvfb-run on Linux)")

    inspect_p = subparsers.add_parser("inspect", parents=[common], help="Inspect rendered DOM, controls, and text")
    inspect_p.add_argument("url", help="Target URL to open")
    inspect_p.add_argument("--wait-selector", help="CSS selector to wait for before sampling")
    inspect_p.add_argument("--wait-seconds", type=float, default=2.0, help="Extra settle delay in seconds")
    inspect_p.add_argument("--screenshot", help="Optional output PNG or JPEG screenshot path")
    inspect_p.add_argument("--text-limit", type=int, default=4000, help="Max rendered body text chars")
    inspect_p.add_argument("--raw-urls", action="store_true", help="Include raw query strings and fragments in URLs")

    eval_p = subparsers.add_parser("eval", parents=[common], help="Evaluate a JS expression passed on stdin")
    eval_p.add_argument("url", help="Target URL to open")
    eval_p.add_argument("--wait-selector", help="CSS selector to wait for before eval")
    eval_p.add_argument("--wait-seconds", type=float, default=2.0, help="Extra settle delay in seconds")
    eval_p.add_argument("--timeout", type=float, default=30.0, help="Max JS evaluation timeout in seconds")

    login_p = subparsers.add_parser(
        "google-login",
        parents=[common],
        help="Sign into Google cleanly via 1Password op --otp",
    )
    login_p.add_argument("--item", required=True, help="1Password Google item title or ID")
    login_p.add_argument("--vault", default="agent-vault", help="1Password vault name")
    login_p.add_argument("--continue-url", default="https://myaccount.google.com/", help="Post-login destination URL")

    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    """Execute the requested browser command and emit JSON output.

    Args:
        argv (list[str], optional): Argument list override for unit tests.

    Returns:
        (int): Process exit code (0 on success, 1 on failure or incomplete login).
    """
    args = parse_args(argv)
    try:
        if args.command == "inspect":
            result = asyncio.run(run_inspect(args))
        elif args.command == "eval":
            result = asyncio.run(run_eval(args))
        else:
            result = asyncio.run(run_google_login(args))
    except (ValueError, TimeoutError, RuntimeError, FileNotFoundError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    except subprocess.TimeoutExpired as exc:
        print(f"error: 1Password command timed out after {exc.timeout}s", file=sys.stderr)
        return 1
    except subprocess.CalledProcessError as exc:
        print(f"error: 1Password command failed with exit code {exc.returncode}", file=sys.stderr)
        return 1
    except Exception as exc:
        print(f"error: {type(exc).__name__} (details omitted)", file=sys.stderr)
        return 1

    print(json.dumps(result, indent=2))
    if args.command == "google-login" and not result.get("signed_in"):
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
