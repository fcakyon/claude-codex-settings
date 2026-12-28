#!/usr/bin/env python3
"""Run unattended Chrome inspection, JS evaluation, and Google TOTP sign-in with zendriver."""

from __future__ import annotations

import argparse
import asyncio
import contextlib
import json
import os
import re
import socket
import subprocess
import sys
import tempfile
import time
import urllib.parse
from collections.abc import Awaitable, Callable, Iterator
from pathlib import Path
from typing import Any

TOTP_STRICT_SELECTORS = '#totpPin, input[name="totpPin"]'
TEL_SELECTOR = 'input[type="tel"]'
PASSWORD_SELECTOR = 'input[name="Passwd"]'
EMAIL_CODE_SELECTOR = "#idvPinId"
EMAIL_CODE_TIMEOUT_SECONDS = 900
# A click during Google's page transition leaves the next screen loaded but never shown.
SCREEN_SETTLE_SECONDS = 1.5
GOOGLE_FAILED_SCREENS = frozenset(
    {
        "account_not_found",
        "password_rejected",
        "totp_rejected",
        "email_code_rejected",
        "unsupported_challenge",
    }
)
GOOGLE_LOGIN_URL = "https://accounts.google.com/ServiceLogin"
GOOGLE_MYACCOUNT_URL = "https://myaccount.google.com/"
GOOGLE_AUTH_COOKIES = frozenset({"SID", "__Secure-1PSID", "__Secure-3PSID"})
OP_TIMEOUT_SECONDS = 15
ACCOUNT_LABEL_PAREN_RE = re.compile(
    r"^Google Account:.*\(([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})\)(?:, Google membership)?\s*$",
    re.I | re.S,
)
ACCOUNT_LABEL_BARE_RE = re.compile(
    r"^Google Account:\s*([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})\s*$",
    re.I,
)
TOTP_PATH_RE = re.compile(r"(?:^|/)challenge/totp(?:/|$)", re.I)
USER_SLOT_RE = re.compile(r"/u/([^/]*)(?=/|$)")
ACCOUNTS_SAFE_PATH_RE = re.compile(
    r"^/(?:ServiceLogin|(?:v3/signin|signin/v2)(?:/(?:identifier|accountchooser|rejected|challenge/(?:pwd|totp|selection|pk(?:/presend)?|ipp|ipe/verify|dp|sk|bc)|speedbump/changepassword/changepasswordnudge))?)/?$",
    re.I,
)
MYACCOUNT_SAFE_PATH_RE = re.compile(r"^/(?:u/[0-9]+/?)?$")
ELEMENT_VISIBLE_JS = """(el => {
  const r = el.getBoundingClientRect()
  const cs = getComputedStyle(el)
  return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && !el.closest('[aria-hidden="true"]')
})"""
# Meeting state, and with `act` one step of joining: continue as a guest or in the browser, then press join once a name
# is in place. The hold loop reads state without `act` so an ended call is never rejoined.
MEETING_STEP_JS = f"""(act => {{
  const visible = {ELEMENT_VISIBLE_JS}
  const buttons = [...document.querySelectorAll('button, [role=button]')].filter(visible)
  const label = b => (b.getAttribute('aria-label') || b.innerText || '').trim()
  if (buttons.some(b => /^(leave( call)?|end)$/i.test(label(b)))) return 'in-call'
  const guest = act && buttons.find(b => /continue (as guest|on this browser)/i.test(label(b)))
  if (guest) {{ guest.click(); return 'guest' }}
  const join = act && buttons.find(b => /^(join now|ask to join|join)$/i.test(label(b)))
  if (join && !join.disabled) {{ join.click(); return 'joining' }}
  return document.querySelector('h1')?.innerText?.trim().slice(0, 80) || 'waiting'
}})"""
# Admit everyone waiting. Meet lists them behind an "N guests waiting" button, so open that first.
MEETING_ADMIT_JS = f"""(() => {{
  const label = b => (b.getAttribute('aria-label') || b.innerText || '').trim()
  const buttons = [...document.querySelectorAll('button, [role=button]')].filter({ELEMENT_VISIBLE_JS})
  const admit = buttons.filter(b => /^admit\\b/i.test(label(b)) && !/admit all/i.test(label(b)))
  admit.forEach(b => b.click())
  if (!admit.length) buttons.find(b => /^\\d+ guests? waiting/i.test(label(b)))?.click()
  return admit.length
}})()"""
VISIBLE_SELECTOR_JS = (
    f"(sel => [...document.querySelectorAll(sel)].some({ELEMENT_VISIBLE_JS}))"
)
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


class _SafeErrorMixin(Exception):
    """Marker exception base for controlled helper errors safe to emit to stderr."""


class SafeValueError(_SafeErrorMixin, ValueError):
    """ValueError whose message contains no secret payloads."""


class SafeRuntimeError(_SafeErrorMixin, RuntimeError):
    """RuntimeError whose message contains no secret payloads."""


class SafeTimeoutError(_SafeErrorMixin, TimeoutError):
    """TimeoutError whose message contains no secret payloads."""


def _is_google_accounts_host(hostname: str | None) -> bool:
    """Return True when `hostname` matches `accounts.google.com` case-insensitively."""
    return (hostname or "").lower() == "accounts.google.com"


def _is_totp_challenge_path(path: str) -> bool:
    """Return True when `path` contains an exact `challenge/totp` path segment."""
    return bool(TOTP_PATH_RE.search(path))


def _normalize_account_slot(raw: str) -> str:
    """Validate and canonicalize a numeric Google account slot without integer overflow.

    Args:
        raw (str): Candidate slot string from URL path or query.

    Returns:
        (str): Canonical ASCII slot index with leading zeroes removed.

    Raises:
        SafeValueError: When the slot string is non-ASCII, non-numeric, or oversized.
    """
    if not (raw and raw.isascii() and raw.isdigit()):
        raise SafeValueError("account_unverified")
    trimmed = raw.lstrip("0") or "0"
    if len(raw) > 16 or len(trimmed) > 4:
        raise SafeValueError("account_unverified")
    return trimmed


def extract_account_slot(url: str) -> str | None:
    """Extract the normalized numeric Google account slot from a Google URL.

    Args:
        url (str): Google URL to inspect.

    Returns:
        (str | None): Canonical ASCII account index for Google hosts, or None.

    Raises:
        SafeValueError: When slot evidence is malformed, oversized, or contradictory.
    """
    if not url:
        return None
    parsed = urllib.parse.urlsplit(url)
    host = (parsed.hostname or "").lower()
    if host != "google.com" and not host.endswith(".google.com"):
        return None
    slots: set[str] = set()
    for val in urllib.parse.parse_qs(parsed.query, keep_blank_values=True).get(
        "authuser", []
    ):
        slots.add(_normalize_account_slot(val))
    for match in USER_SLOT_RE.finditer(parsed.path):
        slots.add(_normalize_account_slot(match.group(1)))
    if len(slots) > 1:
        raise SafeValueError("wrong_account")
    return next(iter(slots)) if slots else None


def build_myaccount_verify_url(
    final_url: str, continue_url: str = ""
) -> tuple[str, str]:
    """Derive the matching My Account verification URL and path prefix.

    Args:
        final_url (str): Final continuation destination URL.
        continue_url (str, optional): Requested continuation URL.

    Returns:
        verify_url (str): My Account verification URL matching the landed slot.
        required_path_prefix (str): Required `/u/N` prefix or empty string.

    Raises:
        SafeValueError: When a requested slot was dropped or mismatched on landing.
    """
    req_slot = extract_account_slot(continue_url)
    landed_slot = extract_account_slot(final_url)
    if req_slot is not None:
        if landed_slot is None:
            raise SafeValueError("account_unverified")
        if req_slot != landed_slot:
            raise SafeValueError("wrong_account")
    if landed_slot is not None:
        return f"https://myaccount.google.com/u/{landed_slot}/", f"/u/{landed_slot}"
    return GOOGLE_MYACCOUNT_URL, ""


def is_google_accounts_url(url: str) -> bool:
    """Check whether `url` points strictly to the HTTPS Google Accounts origin.

    Args:
        url (str): Candidate URL string from the browser or arguments.

    Returns:
        (bool): True only for HTTPS accounts.google.com with port 443 or omitted and no userinfo.
    """
    parsed = urllib.parse.urlsplit(url)
    try:
        port = parsed.port
    except ValueError:
        return False
    return (
        parsed.scheme == "https"
        and _is_google_accounts_host(parsed.hostname)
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
        cur_port = 443 if cur.port is None else cur.port
        target_port = 443 if target.port is None else target.port
    except ValueError:
        return False
    return (
        cur.scheme == "https"
        and bool(cur.hostname)
        and not _is_google_accounts_host(cur.hostname)
        and cur.hostname.lower() == (target.hostname or "").lower()
        and 1 <= cur_port <= 65535
        and cur_port == target_port
    )


def build_google_login_url(continue_url: str) -> str:
    """Build an encoded Google ServiceLogin URL targeting an HTTPS post-login destination.

    Args:
        continue_url (str): Post-login destination URL.

    Returns:
        (str): Encoded ServiceLogin URL.

    Raises:
        SafeValueError: If `continue_url` is not HTTPS or points to accounts.google.com.
    """
    parsed = urllib.parse.urlsplit(continue_url)
    try:
        port = 443 if parsed.port is None else parsed.port
    except ValueError:
        port = 0
    if (
        parsed.scheme != "https"
        or not parsed.hostname
        or port < 1
        or _is_google_accounts_host(parsed.hostname)
    ):
        raise SafeValueError(
            "continue-url must be an HTTPS URL outside accounts.google.com"
        )
    return f"{GOOGLE_LOGIN_URL}?{urllib.parse.urlencode({'continue': continue_url})}"


def sanitize_url(url: str) -> str:
    """Strip userinfo, query parameters, fragments, and non-HTTP inline payloads from URLs.

    Args:
        url (str): Raw URL or relative path string.

    Returns:
        (str): Redacted URL without credentials, query strings, fragments, or inline payloads.
    """
    if not url:
        return ""
    parsed = urllib.parse.urlsplit(url)
    scheme = parsed.scheme.lower()
    if scheme == "javascript":
        return ""
    if not scheme:
        return parsed.path
    if scheme not in ("http", "https") or not parsed.netloc:
        return f"{scheme}:"
    host = parsed.hostname or ""
    if ":" in host:
        host = f"[{host}]"
    try:
        port = parsed.port
    except ValueError:
        port = None
    netloc = f"{host}:{port}" if port is not None else host
    return urllib.parse.urlunsplit((scheme, netloc, parsed.path, "", ""))


def sanitize_login_url(url: str) -> str:
    """Redact credentials, queries, fragments, and arbitrary redirect paths from login URLs.

    Args:
        url (str): Login or destination URL reported in JSON output.

    Returns:
        (str): Origin URL or safe known Google login/account path without secrets.
    """
    clean = sanitize_url(url)
    if not clean:
        return ""
    parsed = urllib.parse.urlsplit(clean)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return f"{parsed.scheme}:" if parsed.scheme else ""
    origin = f"{parsed.scheme}://{parsed.netloc}"
    if is_google_accounts_url(clean) and ACCOUNTS_SAFE_PATH_RE.match(parsed.path):
        return clean
    try:
        port = parsed.port
    except ValueError:
        port = None
    if (
        parsed.scheme == "https"
        and (parsed.hostname or "").lower() == "myaccount.google.com"
        and port in (None, 443)
        and MYACCOUNT_SAFE_PATH_RE.match(parsed.path)
    ):
        return clean
    return origin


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
        if (
            name in GOOGLE_AUTH_COOKIES
            and value
            and (domain == "google.com" or domain.endswith(".google.com"))
        ):
            return True
    return False


def account_matches(expected: str, observed_texts: list[str]) -> bool:
    """Verify that parsed Google account label identity fields match `expected`.

    Args:
        expected (str): Expected username or email from 1Password.
        observed_texts (list[str]): Switcher aria-labels observed in the session.

    Returns:
        (bool): True when a parsed account identity field matches `expected`.
    """
    norm = expected.strip().lower()
    emails: set[str] = set()
    for text in observed_texts:
        match = ACCOUNT_LABEL_PAREN_RE.match(text) or ACCOUNT_LABEL_BARE_RE.match(text)
        if match:
            emails.add(match.group(1).lower())
    if not norm or not emails:
        return False
    if "@" in norm:
        return norm in emails
    return f"{norm}@gmail.com" in emails


def classify_google_screen(
    url: str,
    body_text: str,
    has_identifier: bool,
    has_password: bool,
    has_totp: bool,
    has_tel: bool = False,
) -> str:
    """Classify the active Google sign-in screen from its URL and visible DOM state.

    Args:
        url (str): Current tab URL.
        body_text (str): Visible body text on the page.
        has_identifier (bool): Whether `#identifierId` is visible.
        has_password (bool): Whether the real password input is visible.
        has_totp (bool): Whether `#totpPin` or `input[name="totpPin"]` is visible.
        has_tel (bool, optional): Whether a generic `input[type="tel"]` field is visible.

    Returns:
        (str): Screen state identifier for routing and failure reporting.
    """
    if not is_google_accounts_url(url):
        return "external"
    path = urllib.parse.urlsplit(url).path.lower()
    if "/accountchooser" in path or (
        "Choose an account" in body_text
        and not has_identifier
        and not has_password
        and not has_totp
    ):
        return "account_chooser"
    if "/challenge/ipe/" in path:
        return "email_code_rejected" if "Wrong code" in body_text else "email_code"
    if "/speedbump/changepassword/changepasswordnudge" in path:
        return "password_nudge"
    if "/challenge/pk" in path:
        if "Use your passkey" in body_text or not has_password:
            return "passkey"
        return "transition"
    if has_totp or (
        _is_totp_challenge_path(path)
        and (
            has_tel or "Wrong code" in body_text or "Something went wrong" in body_text
        )
    ):
        if "Wrong code" in body_text or "Something went wrong" in body_text:
            return "totp_rejected"
        return "totp"
    if "/challenge/selection" in path and (
        not has_password
        or "Choose how you want to sign in" in body_text
        or "Google Authenticator" in body_text
        or "Use your passkey" in body_text
        or (
            "Enter your password" not in body_text
            and "Wrong password" not in body_text
            and "Try again or click Forgot password" not in body_text
        )
    ):
        return "selection"
    if has_password:
        if (
            "Wrong password" in body_text
            or "Try again or click Forgot password" in body_text
        ):
            return "password_rejected"
        return "password"
    if has_identifier:
        if (
            "Couldn't find your Google Account" in body_text
            or "Couldn\u2019t find your Google Account" in body_text
        ):
            return "account_not_found"
        return "identifier"
    if (
        "2-Step Verification" in body_text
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
        SafeValueError: If either username or password is missing or empty.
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
        elif (
            not password
            and ftype == "CONCEALED"
            and (fid == "password" or label == "password")
        ):
            password = val
    if not username or not password:
        raise SafeValueError("1Password item is missing non-empty username or password")
    return username, password


def validate_otp_code(raw: str) -> str:
    """Validate that a TOTP output string contains exactly 6 ASCII digits.

    Args:
        raw (str): Raw stdout from `op item get --otp`.

    Returns:
        (str): Stripped 6-digit code.

    Raises:
        SafeValueError: If the stripped output is not a 6-digit ASCII number.
    """
    code = raw.strip()
    if len(code) != 6 or not code.isascii() or not code.isdigit():
        raise SafeValueError(
            "1Password OTP output must be a 6-digit ASCII numeric string"
        )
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
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            return False
        try:
            matched = await asyncio.wait_for(predicate(), timeout=remaining)
        except asyncio.TimeoutError:
            return False
        if matched:
            return True
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            return False
        await asyncio.sleep(min(interval, remaining))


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
    browser_args: list[str] | None = None,
) -> dict[str, Any]:
    """Start zendriver cleanly without OP_* env leakage, run `fn`, and shut down."""
    import zendriver as zd

    with contextlib.ExitStack() as stack:
        if profile:
            profile_path = Path(profile).expanduser()
            profile_path.mkdir(parents=True, exist_ok=True)
            if _profile_lock_active(profile_path):
                raise SafeRuntimeError(
                    f"Chrome profile is already in use: {profile_path}"
                )
        else:
            profile_path = Path(
                stack.enter_context(tempfile.TemporaryDirectory(prefix="zd-browse-"))
            )

        browser_args = list(browser_args or [])
        # On a Wayland desktop Chrome ignores the xvfb display and hangs unless told to use X11
        if headed and sys.platform == "linux" and os.environ.get("DISPLAY"):
            browser_args.append("--ozone-platform=x11")

        with _scrub_op_env():
            try:
                browser = await zd.start(
                    headless=not headed,
                    user_data_dir=str(profile_path),
                    sandbox=True,
                    browser_args=browser_args,
                )
            except Exception as exc:
                raise SafeRuntimeError(
                    "Chrome did not start or open its debugging port"
                ) from exc
            try:
                return await fn(browser)
            finally:
                await close_browser(browser)


async def _wait_for_page(
    tab: Any, wait_selector: str | None, wait_seconds: float
) -> None:
    """Wait for an optional selector and settling delay."""
    if wait_selector:
        await tab.select(wait_selector, timeout=15)
    if wait_seconds > 0:
        await asyncio.sleep(wait_seconds)


async def _call_google_root(tab: Any, body_js: str, arg: str) -> str:
    """Resolve `document.documentElement`, enforce Google origin and root identity, and run `body_js`.

    Args:
        tab (Any): Active `zendriver` tab instance.
        body_js (str): JavaScript function body receiving `arg`.
        arg (str): String argument passed safely via `CallArgument`.

    Returns:
        (str): String result from `body_js`, or `"unexpected_origin"` on guard failure.
    """
    from zendriver import cdp

    guarded_js = f"""function(arg) {{
      if (location.origin !== "https://accounts.google.com") return "unexpected_origin"
      if (!document || this !== document.documentElement) return "unexpected_origin"
      {body_js}
    }}"""
    try:
        root, root_err = await tab.send(
            cdp.runtime.evaluate(
                expression="document.documentElement",
                return_by_value=False,
                allow_unsafe_eval_blocked_by_csp=True,
            )
        )
        if root_err or not root or not getattr(root, "object_id", None):
            return "unexpected_origin"
        res, err = await tab.send(
            cdp.runtime.call_function_on(
                guarded_js,
                object_id=root.object_id,
                arguments=[cdp.runtime.CallArgument(value=arg)],
                user_gesture=True,
                return_by_value=True,
            )
        )
        if err or not res or not isinstance(getattr(res, "value", None), str):
            return "unexpected_origin"
        return res.value
    except Exception:
        return "unexpected_origin"


async def _google_dom_click_text(tab: Any, substring: str) -> str:
    """Verify Google Accounts origin and click smallest matching visible control atomically."""
    return await _call_google_root(
        tab,
        """const els = [...document.querySelectorAll('button, a, [role="button"], [role="link"]')]
        const matches = els.filter(el => el.innerText && el.innerText.includes(arg) && el.getBoundingClientRect().width > 0)
        matches.sort((a, b) => a.innerText.length - b.innerText.length)
        if (!matches.length) return "missing"
        matches[0].click()
        return "clicked" """,
        substring,
    )


async def _click_other_ways(tab: Any) -> str:
    """Click `Try another way`, or `More ways` when Google shows that label instead."""
    result = await _google_dom_click_text(tab, "Try another way")
    if result == "missing":
        result = await _google_dom_click_text(tab, "More ways")
    return result


async def _atomic_google_element_call(
    tab: Any, elem: Any, body_js: str, args: list[Any] | None = None
) -> bool:
    """Resolve `elem`, enforce Google origin and ownership, and run `body_js`.

    Args:
        tab (Any): Active `zendriver` tab instance.
        elem (Any): Target `zendriver` element with `backend_node_id`.
        body_js (str): JavaScript body returning boolean, receiving `val` if provided.
        args (list[Any], optional): CDP `CallArgument` entries passed to `body_js`.

    Returns:
        (bool): True when origin, ownership, and `body_js` all return True.
    """
    from zendriver import cdp

    guarded_js = f"""function(val) {{
      if (location.origin !== "https://accounts.google.com") return false
      if (this.ownerDocument !== document || !this.isConnected) return false
      {body_js}
    }}"""
    if elem is None or getattr(elem, "backend_node_id", None) is None:
        return False
    try:
        resolved = await tab.send(
            cdp.dom.resolve_node(backend_node_id=elem.backend_node_id)
        )
        if not resolved or not getattr(resolved, "object_id", None):
            return False
        res, err = await tab.send(
            cdp.runtime.call_function_on(
                guarded_js,
                object_id=resolved.object_id,
                arguments=args,
                user_gesture=True,
                return_by_value=True,
            )
        )
        return bool(not err and res and getattr(res, "value", None) is True)
    except Exception:
        return False


async def _atomic_google_fill(
    tab: Any, elem: Any, value: str, require_totp_field: bool = False
) -> bool:
    """Atomically verify origin and ownership before setting an input field value.

    Args:
        tab (Any): Active `zendriver` tab instance.
        elem (Any): Target input element on Google Accounts.
        value (str): Credential or OTP value to write.
        require_totp_field (bool, optional): Enforce `#totpPin` or `/challenge/totp` `tel` field check.

    Returns:
        (bool): True when the origin-checked element assignment succeeded.
    """
    from zendriver import cdp

    totp_guard = (
        """const isTotpPin = this.id === "totpPin" || this.getAttribute("name") === "totpPin"
        const isTotpRoute = /(?:^|\\/)challenge\\/totp(?:\\/|$)/i.test(location.pathname)
        if (!isTotpPin && !(isTotpRoute && this.type === "tel")) return false"""
        if require_totp_field
        else ""
    )
    return await _atomic_google_element_call(
        tab,
        elem,
        f"""{totp_guard}
        if (!({ELEMENT_VISIBLE_JS})(this)) return false
        const proto = Object.getPrototypeOf(this)
        const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set
        this.focus()
        if (setter) setter.call(this, val)
        else this.value = val
        this.dispatchEvent(new Event("input", {{ bubbles: true }}))
        this.dispatchEvent(new Event("change", {{ bubbles: true }}))
        return this.value === val""",
        args=[cdp.runtime.CallArgument(value=value)],
    )


async def _atomic_google_click(tab: Any, elem: Any) -> bool:
    """Atomically verify document origin and ownership before clicking `elem`."""
    return await _atomic_google_element_call(
        tab,
        elem,
        """this.click()
        return true""",
    )


async def _atomic_google_choose_account(tab: Any, account: str) -> str:
    """Atomically verify origin and click matching chooser account without string interpolation."""
    return await _call_google_root(
        tab,
        """const target = (arg || "").toLowerCase()
        const match = [...document.querySelectorAll("[data-identifier]")].find(
          el => (el.getAttribute("data-identifier") || "").toLowerCase() === target
        )
        if (match) {
          match.click()
          return "clicked"
        }
        return "missing" """,
        account,
    )


def _fetch_op_credentials(
    item_id: str, vault: str, env: dict[str, str] | None = None
) -> tuple[str, str]:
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


async def _read_op_otp_fresh(
    item_id: str,
    vault: str,
    env: dict[str, str],
    min_before: int = 6,
    min_after: int = 3,
    attempts: int = 3,
) -> tuple[str, int]:
    """Read a TOTP code without crossing a 30-second step boundary during `op`.

    Args:
        item_id (str): 1Password item title or UUID.
        vault (str): 1Password vault name.
        env (dict[str, str]): Environment variables passed to the `op` subprocess.
        min_before (int, optional): Minimum seconds required before starting `op`.
        min_after (int, optional): Minimum seconds required after `op` finishes.
        attempts (int, optional): Maximum read attempts across step boundaries.

    Returns:
        code (str): Validated 6-digit TOTP code belonging to the current step.
        step (int): Zero-based 30-second TOTP step index when read completed cleanly.

    Raises:
        SafeTimeoutError: When every attempt crosses or nears the step boundary.
    """
    for attempt in range(attempts):
        delay = totp_sleep_seconds(min_remaining=min_before)
        if delay > 0:
            await asyncio.sleep(delay)
        before = time.time()
        before_step = int(before // 30)
        code = await asyncio.to_thread(_fetch_op_otp, item_id, vault, env)
        after = time.time()
        after_step = int(after // 30)
        remaining_after = 30.0 - (after % 30.0)
        if after_step == before_step and remaining_after >= min_after:
            return code, before_step
        if attempt + 1 < attempts and after_step == before_step:
            await asyncio.sleep(remaining_after + 1.0)
    raise SafeTimeoutError("TOTP read crossed window boundary without fresh code")


async def _has_visible_selector(tab: Any, selector: str) -> bool:
    """Return True when at least one visible, non-aria-hidden element matches `selector`."""
    return bool(await tab.evaluate(f"({VISIBLE_SELECTOR_JS})({json.dumps(selector)})"))


async def _has_text(tab: Any, substring: str) -> bool:
    """Return True when visible body text contains `substring`."""
    return substring in await _body_text(tab)


async def _body_text(tab: Any) -> str:
    """Return the visible body text."""
    return await tab.evaluate("document.body?.innerText || ''")


async def _email_code_option(tab: Any, account: str) -> str:
    """Return the emailed-code choice, preferring a recovery address over `account` itself."""
    options = re.findall(
        r"^Get a verification code at \S+@\S+$", await _body_text(tab), re.M
    )
    return min(options, key=lambda option: account in option.lower(), default="")


async def _current_google_href(tab: Any) -> str:
    """Return the document URL when Chrome is still bound to HTTPS accounts.google.com, else empty."""
    href = await tab.evaluate(
        "location.origin === 'https://accounts.google.com' ? location.href : ''"
    )
    return href if isinstance(href, str) and is_google_accounts_url(href) else ""


async def _read_active_google_account_label(
    tab: Any, required_path_prefix: str = ""
) -> str:
    """Read the primary Google Account switcher label strictly on `https://myaccount.google.com`.

    Args:
        tab (Any): Active `zendriver` tab instance.
        required_path_prefix (str, optional): Required `/u/N` path prefix matching continuation context.

    Returns:
        (str): Switcher aria-label text on myaccount.google.com, or empty string otherwise.
    """
    prefix_js = json.dumps(required_path_prefix)
    raw = await tab.evaluate(
        f"""(() => {{
          if (location.origin !== "https://myaccount.google.com") return ""
          const prefix = {prefix_js}
          if (prefix && location.pathname !== prefix && !location.pathname.startsWith(prefix + "/")) return ""
          const btn = document.querySelector(
            'a[aria-label^="Google Account:"], button[aria-label^="Google Account:"], [role="button"][aria-label^="Google Account:"]'
          )
          return btn ? (btn.getAttribute("aria-label") || "") : ""
        }})()"""
    )
    return raw if isinstance(raw, str) else ""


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
            totp: vis({json.dumps(TOTP_STRICT_SELECTORS)}),
            tel: vis({json.dumps(TEL_SELECTOR)})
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
        bool(state.get("tel")),
    )
    return state["href"], screen


async def _select_visible_element(
    tab: Any, selector_csv: str, timeout: float = 5.0
) -> Any:
    """Resolve and return the first visible DOM node matching `selector_csv`."""
    from zendriver import cdp

    selectors = [part.strip() for part in selector_csv.split(",") if part.strip()]
    if not selectors:
        return None
    find_js = f"""(() => {{
      const isVisible = {ELEMENT_VISIBLE_JS}
      for (const sel of {json.dumps(selectors)}) {{
        for (const el of document.querySelectorAll(sel)) {{
          if (isVisible(el)) return el
        }}
      }}
      return null
    }})()"""
    deadline = time.monotonic() + timeout
    while True:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            return None
        try:
            ro, exc = await asyncio.wait_for(
                tab.send(
                    cdp.runtime.evaluate(
                        expression=find_js,
                        return_by_value=False,
                        await_promise=False,
                    )
                ),
                timeout=remaining,
            )
        except asyncio.TimeoutError:
            return None
        obj_id = getattr(ro, "object_id", None) if not exc and ro else None
        if obj_id:
            try:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    return None
                node = await asyncio.wait_for(
                    tab.send(cdp.dom.describe_node(object_id=obj_id, depth=0)),
                    timeout=remaining,
                )
                if node and getattr(node, "backend_node_id", None) is not None:
                    return node
            except asyncio.TimeoutError:
                return None
            finally:
                with contextlib.suppress(Exception):
                    await asyncio.wait_for(
                        tab.send(cdp.runtime.release_object(object_id=obj_id)),
                        timeout=1.0,
                    )
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            return None
        await asyncio.sleep(min(0.25, remaining))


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
        SafeTimeoutError: If the JavaScript evaluation exceeds `--timeout`.
        SafeValueError: If stdin is empty or JavaScript returns a non-JSON value.
        SafeRuntimeError: If the JavaScript evaluation raises an uncaught exception.
    """
    expression = sys.stdin.read().strip()
    if not expression:
        raise SafeValueError("Pass a JavaScript expression on standard input")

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
            raise SafeTimeoutError(
                f"JavaScript eval timed out after {args.timeout:g}s"
            ) from exc
        except ProtocolException as exc:
            raise SafeValueError(
                "JavaScript eval returned a non-JSON-serializable value"
            ) from exc

        if errors:
            raw_cls = getattr(getattr(errors, "exception", None), "class_name", None)
            exc_cls = raw_cls if raw_cls in STD_JS_ERRORS else "Error"
            raise SafeRuntimeError(f"JavaScript eval threw {exc_cls}")
        if remote_object.unserializable_value is not None or remote_object.type_ in (
            "bigint",
            "symbol",
            "function",
        ):
            raise SafeValueError(
                f"JavaScript eval returned unsupported non-JSON type: {remote_object.type_}"
            )

        raw_href = await tab.evaluate("location.href")
        return {
            "url": sanitize_url(raw_href if isinstance(raw_href, str) else ""),
            "result": remote_object.value,
        }

    return await _with_browser(args.profile, args.headed, _task)


def build_call_args(audio: str | None) -> list[str]:
    """Build Chrome flags that grant camera and microphone and feed the microphone from a WAV file.

    Args:
        audio (str | None): WAV played as the microphone. Chrome loops it unless the path ends with `%noloop`.

    Returns:
        (list[str]): Chrome command-line flags.
    """
    flags = [
        "--use-fake-ui-for-media-stream",
        "--use-fake-device-for-media-stream",
        "--autoplay-policy=no-user-gesture-required",
        "--lang=en-US",
        "--window-size=1280,900",
    ]
    if audio:
        flags.append(
            f"--use-file-for-fake-audio-capture={Path(audio).expanduser().resolve()}"
        )
    return flags


async def run_call(args: argparse.Namespace) -> dict[str, Any]:
    """Join a web meeting with a fake microphone, stay for a set time, and admit waiting guests when asked.

    Progress goes to stderr as JSON lines, the first one carrying the CDP address so other tools can attach while the
    call runs.

    Args:
        args (argparse.Namespace): Parsed CLI options for the `call` subcommand.

    Returns:
        (dict[str, Any]): Final sanitized URL, whether the call was joined, and how many guests were admitted.
    """
    init_script = Path(args.init_script).read_text() if args.init_script else None

    async def _task(browser: Any) -> dict[str, Any]:
        from zendriver import cdp

        def emit(**event: Any) -> None:
            print(json.dumps(event), file=sys.stderr, flush=True)

        emit(event="cdp", address=f"{browser.config.host}:{browser.config.port}")
        tab = browser.main_tab
        if init_script:
            # Register only after Page.enable: otherwise the script misses the first navigation and the page's own
            # code captures the native RTCPeerConnection, WebSocket and Worker before the probe can wrap them.
            await tab.send(cdp.page.enable())
            await tab.send(
                cdp.page.add_script_to_evaluate_on_new_document(source=init_script)
            )
        await tab.get(args.url)
        named = not args.name
        state = "waiting"

        async def _joined() -> bool:
            nonlocal named, state
            if not named and await _has_visible_selector(tab, 'input[type="text"]'):
                await (await tab.select('input[type="text"]', timeout=5)).send_keys(
                    args.name
                )
                named = True
            state = await tab.evaluate(f"({MEETING_STEP_JS})(true)")
            return state == "in-call"

        if not await wait_until(_joined, timeout=120.0, interval=2.0):
            raise SafeTimeoutError(
                f"did not reach the call within 120s, last state: {state}"
            )
        url = sanitize_url(await tab.evaluate("location.href"))
        emit(event="state", state=state, url=url)
        admitted = 0
        deadline = time.monotonic() + args.minutes * 60
        while (remaining := deadline - time.monotonic()) > 0:
            await asyncio.sleep(min(5, remaining))
            if args.admit:
                admitted += await tab.evaluate(MEETING_ADMIT_JS)
            current = await tab.evaluate(f"({MEETING_STEP_JS})(false)")
            if current != state:
                state = current
                emit(event="state", state=state, admitted=admitted)
        return {"url": url, "joined": state == "in-call", "admitted": admitted}

    return await _with_browser(
        args.profile, args.headed, _task, build_call_args(args.audio)
    )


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
    expected_account = username.strip().lower()
    code_file = args.recovery_code_file
    if code_file:
        code_file = code_file.expanduser()
        if code_file.exists():
            raise SafeValueError("Recovery code file already exists")
        password = ""
    profile_label = args.profile or "temporary"

    def _fail(reason: str, raw_url: str) -> dict[str, Any]:
        return {
            "signed_in": False,
            "reason": reason,
            "final_url": sanitize_login_url(raw_url),
            "profile": profile_label,
        }

    async def _wait_and_check(
        tab: Any,
        screen: str,
        fallback_href: str,
        predicate: Callable[[], Awaitable[bool]],
        timeout: float,
    ) -> dict[str, Any] | None:
        deadline = time.monotonic() + timeout
        inspect_budget = min(1.5, timeout * 0.25)
        poll_timeout = max(0.0, timeout - inspect_budget)
        if await wait_until(predicate, timeout=poll_timeout):
            return None
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            return _fail(f"{screen}_timeout", fallback_href)
        try:
            next_href, next_screen = await asyncio.wait_for(
                _inspect_google_screen(tab), timeout=remaining
            )
        except asyncio.TimeoutError:
            return _fail(f"{screen}_timeout", fallback_href)
        if next_screen in GOOGLE_FAILED_SCREENS:
            reason = (
                "wrong_password" if next_screen == "password_rejected" else next_screen
            )
            return _fail(reason, next_href)
        if next_screen == screen:
            return _fail(f"{screen}_timeout", next_href)
        return None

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

        sent_to = "the recovery email"
        left_selections: set[str] = set()
        for _ in range(15):
            href, screen = await _inspect_google_screen(tab)
            if screen == "external":
                break
            if screen in GOOGLE_FAILED_SCREENS:
                reason = "wrong_password" if screen == "password_rejected" else screen
                return _fail(reason, href)

            if screen == "email_code" and not code_file:
                screen = "selection"
            if screen in ("passkey", "selection", "password_nudge") or (
                screen == "password" and code_file
            ):
                await asyncio.sleep(SCREEN_SETTLE_SECONDS)

            if screen == "transition":
                err = await _wait_and_check(
                    tab, screen, href, lambda: _screen_changed(tab, "transition"), 6.0
                )
                if err:
                    return err
                continue

            if screen == "account_chooser":
                choice = await _atomic_google_choose_account(tab, expected_account)
                if choice == "unexpected_origin":
                    return _fail("unexpected_origin", href)
                if choice == "missing":
                    if (
                        await _google_dom_click_text(tab, "Use another account")
                        == "unexpected_origin"
                    ):
                        return _fail("unexpected_origin", href)
                err = await _wait_and_check(
                    tab,
                    screen,
                    href,
                    lambda: _screen_changed(tab, "account_chooser"),
                    12.0,
                )
                if err:
                    return err
                continue

            if screen == "identifier":
                if not username:
                    return _fail("identifier_rejected", href)
                email_inp = await _select_visible_element(
                    tab, "#identifierId", timeout=10.0
                )
                if email_inp is None:
                    return _fail("identifier_timeout", href)
                filled = await _atomic_google_fill(tab, email_inp, username)
                username = ""
                if not filled:
                    return _fail("unexpected_origin", href)
                next_btn = await tab.select("#identifierNext button", timeout=5)
                if not await _atomic_google_click(tab, next_btn):
                    return _fail("unexpected_origin", href)
                err = await _wait_and_check(
                    tab, screen, href, lambda: _screen_changed(tab, "identifier"), 12.0
                )
                if err:
                    return err
                continue

            if screen == "passkey":
                if not await _current_google_href(tab):
                    return _fail("unexpected_origin", href)
                if not (
                    await _has_text(tab, "Try another way")
                    or await _has_text(tab, "More ways")
                ):

                    async def _try_way_or_changed() -> bool:
                        return (
                            await _has_text(tab, "Try another way")
                            or await _has_text(tab, "More ways")
                            or await _screen_changed(tab, "passkey")
                        )

                    await wait_until(_try_way_or_changed, timeout=6.0)
                if await _screen_changed(tab, "passkey"):
                    continue
                if await _click_other_ways(tab) == "unexpected_origin":
                    return _fail("unexpected_origin", href)

                # A second passkey screen can follow at another URL.
                async def _left_passkey_page() -> bool:
                    return await _current_google_href(tab) != href

                err = await _wait_and_check(tab, screen, href, _left_passkey_page, 10.0)
                if err:
                    return err
                continue

            if screen == "password":
                if code_file:
                    if await _click_other_ways(tab) == "unexpected_origin":
                        return _fail("unexpected_origin", href)
                    err = await _wait_and_check(
                        tab, screen, href, lambda: _screen_changed(tab, screen), 10.0
                    )
                    if err:
                        return err
                    continue
                if not password:
                    return _fail("password_timeout", href)
                pw_inp = await _select_visible_element(
                    tab, PASSWORD_SELECTOR, timeout=5.0
                )
                if pw_inp is None:
                    return _fail("password_timeout", href)
                filled = await _atomic_google_fill(tab, pw_inp, password)
                password = ""
                if not filled:
                    return _fail("unexpected_origin", href)
                next_btn = await tab.select("#passwordNext button", timeout=5)
                if not await _atomic_google_click(tab, next_btn):
                    return _fail("unexpected_origin", href)
                err = await _wait_and_check(
                    tab, screen, href, lambda: _screen_changed(tab, "password"), 12.0
                )
                if err:
                    return err
                continue

            if screen == "selection":
                if not await _current_google_href(tab):
                    return _fail("unexpected_origin", href)

                async def _selection_ready() -> bool:
                    return (
                        await _has_text(tab, "Google Authenticator")
                        or await _has_text(tab, "Enter your password")
                        or bool(await _email_code_option(tab, expected_account))
                    )

                await wait_until(_selection_ready, timeout=3.0)
                if password and await _has_text(tab, "Enter your password"):
                    pw_opt = await tab.find(
                        "Enter your password", best_match=True, timeout=5
                    )
                    if not await _atomic_google_click(tab, pw_opt):
                        return _fail("unexpected_origin", href)

                    async def _pwd_or_changed() -> bool:
                        return await _has_visible_selector(
                            tab, PASSWORD_SELECTOR
                        ) or await _screen_changed(tab, "selection")

                    err = await _wait_and_check(
                        tab, screen, href, _pwd_or_changed, 10.0
                    )
                    if err:
                        return err
                    continue
                if not await _has_text(tab, "Google Authenticator"):
                    option = await _email_code_option(tab, expected_account)
                    if code_file and option:
                        row = await tab.find(option, best_match=True, timeout=5)
                        if not await _atomic_google_click(tab, row):
                            return _fail("unexpected_origin", href)
                        err = await _wait_and_check(
                            tab,
                            screen,
                            href,
                            lambda: _has_visible_selector(tab, EMAIL_CODE_SELECTOR),
                            10.0,
                        )
                        if err:
                            return err
                        sent_to = option.split()[-1]
                        continue
                    before = await _body_text(tab)
                    if before in left_selections:
                        return _fail("unsupported_challenge", href)
                    left_selections.add(before)
                    if await _click_other_ways(tab) == "unexpected_origin":
                        return _fail("unexpected_origin", href)

                    async def _other_ways_shown() -> bool:
                        return await _body_text(tab) != before and await _screen_changed(
                            tab, "unsupported_challenge"
                        )

                    if not await wait_until(_other_ways_shown, timeout=10.0):
                        return _fail("unsupported_challenge", href)
                    continue
                auth_opt = await tab.find(
                    "Google Authenticator", best_match=True, timeout=5
                )
                if not await _atomic_google_click(tab, auth_opt):
                    return _fail("unexpected_origin", href)
                err = await _wait_and_check(
                    tab,
                    screen,
                    href,
                    lambda: _has_visible_selector(tab, TOTP_STRICT_SELECTORS),
                    10.0,
                )
                if err:
                    return err
                continue

            if screen == "email_code":
                print(
                    f"Google sent a code to {sent_to}. Save it to {code_file}",
                    file=sys.stderr,
                    flush=True,
                )

                async def _code_saved() -> bool:
                    try:
                        return bool(validate_otp_code(code_file.read_text()))
                    except (OSError, SafeValueError):
                        return False

                if not await wait_until(
                    _code_saved, timeout=EMAIL_CODE_TIMEOUT_SECONDS, interval=1.0
                ):
                    return _fail("email_code_timeout", href)
                code = validate_otp_code(code_file.read_text())
                code_file.unlink()
                code_inp = await _select_visible_element(tab, EMAIL_CODE_SELECTOR)
                if code_inp is None:
                    return _fail("email_code_timeout", href)
                if not await _atomic_google_fill(tab, code_inp, code):
                    return _fail("unexpected_origin", href)
                next_btn = await tab.find("Next", best_match=True, timeout=5)
                if not await _atomic_google_click(tab, next_btn):
                    return _fail("unexpected_origin", href)
                err = await _wait_and_check(
                    tab, screen, href, lambda: _screen_changed(tab, "email_code"), 12.0
                )
                if err:
                    return err
                continue

            if screen == "password_nudge":
                skip_btn = await tab.find("Continue", best_match=True, timeout=5)
                if not await _atomic_google_click(tab, skip_btn):
                    return _fail("unexpected_origin", href)
                err = await _wait_and_check(
                    tab,
                    screen,
                    href,
                    lambda: _screen_changed(tab, screen),
                    12.0,
                )
                if err:
                    return err
                continue

            if screen == "totp":
                if not await _current_google_href(tab):
                    return _fail("unexpected_origin", href)
                is_totp_route = _is_totp_challenge_path(
                    urllib.parse.urlsplit(href).path
                )
                otp_sel = (
                    f"{TOTP_STRICT_SELECTORS}, {TEL_SELECTOR}"
                    if is_totp_route
                    else TOTP_STRICT_SELECTORS
                )
                otp_inp = await _select_visible_element(tab, otp_sel, timeout=5.0)
                if otp_inp is None:
                    return _fail("totp_timeout", href)
                next_btn = await _select_visible_element(
                    tab, "#totpNext button", timeout=5.0
                )
                if next_btn is None:
                    return _fail("totp_timeout", href)
                submitted = False
                for _ in range(2):
                    code, code_step = await _read_op_otp_fresh(
                        args.item, args.vault, op_env
                    )
                    now_fill = time.time()
                    remaining_fill = 30.0 - (now_fill % 30.0)
                    if int(now_fill // 30) != code_step or remaining_fill < 1.0:
                        code = ""
                        continue
                    try:
                        filled = await asyncio.wait_for(
                            _atomic_google_fill(
                                tab, otp_inp, code, require_totp_field=True
                            ),
                            timeout=remaining_fill,
                        )
                    except asyncio.TimeoutError:
                        continue
                    finally:
                        code = ""
                    if not filled:
                        return _fail("unexpected_origin", href)
                    now_sub = time.time()
                    remaining_sub = 30.0 - (now_sub % 30.0)
                    if int(now_sub // 30) != code_step or remaining_sub < 1.0:
                        continue
                    try:
                        clicked = await asyncio.wait_for(
                            _atomic_google_click(tab, next_btn), timeout=remaining_sub
                        )
                    except asyncio.TimeoutError:
                        post_deadline = time.monotonic() + 2.0
                        seen_response = False
                        while True:
                            remaining_post = post_deadline - time.monotonic()
                            if remaining_post <= 0:
                                break
                            try:
                                _, post_screen = await asyncio.wait_for(
                                    _inspect_google_screen(tab), timeout=remaining_post
                                )
                            except asyncio.TimeoutError:
                                if not seen_response:
                                    return _fail("totp_timeout", href)
                                break
                            seen_response = True
                            if post_screen != "totp":
                                submitted = True
                                break
                            remaining_post = post_deadline - time.monotonic()
                            if remaining_post <= 0:
                                break
                            await asyncio.sleep(min(0.25, remaining_post))
                        if submitted:
                            break
                        continue
                    if not clicked:
                        return _fail("unexpected_origin", href)
                    submitted = True
                    break
                if not submitted:
                    return _fail("totp_timeout", href)
                err = await _wait_and_check(
                    tab, screen, href, lambda: _screen_changed(tab, "totp"), 12.0
                )
                if err:
                    return err
                continue

        if code_file and screen == "external":
            # Recovery ends on Security Checkup instead of the requested page.
            tab = await browser.get(args.continue_url)
        raw_final = await tab.evaluate("location.href")
        raw_final_str = raw_final if isinstance(raw_final, str) else ""
        if is_google_accounts_url(raw_final_str):
            _, final_screen = await _inspect_google_screen(tab)
            reason = (
                "wrong_password"
                if final_screen == "password_rejected"
                else final_screen
                if final_screen in GOOGLE_FAILED_SCREENS
                else "login_incomplete"
            )
            return _fail(reason, raw_final_str)
        if not is_expected_destination(raw_final_str, args.continue_url):
            return _fail("unexpected_redirect", raw_final_str)

        cookies = await tab.send(
            cdp.network.get_cookies(
                urls=[
                    "https://accounts.google.com",
                    GOOGLE_MYACCOUNT_URL,
                    args.continue_url,
                ]
            )
        )
        if not has_google_session_cookie(cookies):
            return _fail("not_authenticated", raw_final_str)

        try:
            verify_url, required_prefix = build_myaccount_verify_url(
                raw_final_str, args.continue_url
            )
        except SafeValueError as exc:
            return _fail(str(exc), raw_final_str)
        final_path = urllib.parse.urlsplit(raw_final_str).path
        same_myaccount_slot = is_expected_destination(
            raw_final_str, GOOGLE_MYACCOUNT_URL
        ) and (
            not required_prefix
            or final_path == required_prefix
            or final_path.startswith(f"{required_prefix}/")
        )
        verify_tab = tab
        opened_verify_tab = False
        if not same_myaccount_slot:
            verify_tab = await browser.get(verify_url, new_tab=True)
            opened_verify_tab = True
        active_label = ""

        async def _capture_active_label() -> bool:
            nonlocal active_label
            active_label = await _read_active_google_account_label(
                verify_tab, required_path_prefix=required_prefix
            )
            return bool(active_label)

        try:
            await wait_until(_capture_active_label, timeout=8.0)
        finally:
            if opened_verify_tab:
                with contextlib.suppress(Exception):
                    await verify_tab.close()
        if not active_label:
            return _fail("account_unverified", raw_final_str)
        if not account_matches(expected_account, [active_label]):
            return _fail("wrong_account", raw_final_str)

        return {
            "signed_in": True,
            "final_url": sanitize_login_url(raw_final_str),
            "profile": profile_label,
        }

    try:
        return await _with_browser(args.profile, args.headed, _task)
    finally:
        username = ""
        password = ""
        expected_account = ""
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
    common.add_argument(
        "--headed",
        action="store_true",
        help="Launch headed Chrome (use inside xvfb-run on Linux)",
    )

    inspect_p = subparsers.add_parser(
        "inspect",
        parents=[common],
        help="Inspect rendered DOM, controls, and text",
    )
    inspect_p.add_argument("url", help="Target URL to open")
    inspect_p.add_argument(
        "--wait-selector", help="CSS selector to wait for before sampling"
    )
    inspect_p.add_argument(
        "--wait-seconds",
        type=float,
        default=2.0,
        help="Extra settle delay in seconds",
    )
    inspect_p.add_argument(
        "--screenshot", help="Optional output PNG or JPEG screenshot path"
    )
    inspect_p.add_argument(
        "--text-limit", type=int, default=4000, help="Max rendered body text chars"
    )
    inspect_p.add_argument(
        "--raw-urls",
        action="store_true",
        help="Include raw query strings and fragments in URLs",
    )

    eval_p = subparsers.add_parser(
        "eval", parents=[common], help="Evaluate a JS expression passed on stdin"
    )
    eval_p.add_argument("url", help="Target URL to open")
    eval_p.add_argument("--wait-selector", help="CSS selector to wait for before eval")
    eval_p.add_argument(
        "--wait-seconds",
        type=float,
        default=2.0,
        help="Extra settle delay in seconds",
    )
    eval_p.add_argument(
        "--timeout",
        type=float,
        default=30.0,
        help="Max JS evaluation timeout in seconds",
    )

    login_p = subparsers.add_parser(
        "google-login",
        parents=[common],
        help="Sign into Google cleanly via 1Password op --otp",
    )
    login_p.add_argument(
        "--item", required=True, help="1Password Google item title or ID"
    )
    login_p.add_argument("--vault", default="agent-vault", help="1Password vault name")
    login_p.add_argument(
        "--continue-url",
        default=GOOGLE_MYACCOUNT_URL,
        help="Post-login destination URL",
    )

    login_p.add_argument(
        "--recovery-code-file",
        type=Path,
        help="After wrong_password, skip the password: use the authenticator code, then wait up to 15 minutes for a person to save Google's emailed code in this new file",
    )

    call_p = subparsers.add_parser(
        "call",
        parents=[common],
        help="Join a Meet, Zoom or Teams web call with a fake microphone and hold it",
    )
    call_p.add_argument("url", help="Meeting URL, such as https://meet.google.com/new")
    call_p.add_argument("--audio", help="WAV file played as the microphone")
    call_p.add_argument("--name", help="Guest display name typed into the join form")
    call_p.add_argument(
        "--minutes", type=float, default=5.0, help="How long to stay in the call"
    )
    call_p.add_argument(
        "--admit", action="store_true", help="Admit guests waiting in the lobby"
    )
    call_p.add_argument(
        "--init-script", help="JavaScript file to run before the page's own scripts"
    )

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
        elif args.command == "call":
            result = asyncio.run(run_call(args))
        else:
            result = asyncio.run(run_google_login(args))
    except _SafeErrorMixin as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    except subprocess.TimeoutExpired as exc:
        print(
            f"error: 1Password command timed out after {exc.timeout}s",
            file=sys.stderr,
        )
        return 1
    except subprocess.CalledProcessError as exc:
        print(
            f"error: 1Password command failed with exit code {exc.returncode}",
            file=sys.stderr,
        )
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
