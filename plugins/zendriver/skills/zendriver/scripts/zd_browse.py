#!/usr/bin/env python3
"""Run unattended Chrome inspection, JS evaluation, and Google TOTP sign-in with zendriver."""

from __future__ import annotations

import argparse
import asyncio
import contextlib
import json
import subprocess
import sys
import tempfile
import time
from collections.abc import Awaitable, Callable
from pathlib import Path
from typing import Any

TOTP_SELECTORS = '#totpPin, input[name="totpPin"], input[type="tel"]'
PASSWORD_SELECTOR = 'input[name="Passwd"]'
GOOGLE_LOGIN_URL = "https://accounts.google.com/ServiceLogin"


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
        (tuple[str, str]): Non-empty `(username, password)` pair.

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
    """Validate that a TOTP output string contains exactly 6 numeric digits.

    Args:
        raw (str): Raw stdout from `op item get --otp`.

    Returns:
        (str): Stripped 6-digit code.

    Raises:
        ValueError: If the stripped output is not a 6-digit number.
    """
    code = raw.strip()
    if len(code) != 6 or not code.isdigit():
        raise ValueError("1Password OTP output must be a 6-digit numeric string")
    return code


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
    """Close Chrome cleanly over CDP and wait for exit so cookies flush to disk.

    Args:
        browser (Any): Running `zendriver` browser instance, or None.
    """
    if browser is None:
        return
    from zendriver import cdp

    with contextlib.suppress(Exception):
        await browser.connection.send(cdp.browser.close())
    proc = getattr(browser, "_process", None)
    if proc is not None and hasattr(proc, "wait"):
        with contextlib.suppress(Exception):
            await asyncio.wait_for(asyncio.to_thread(proc.wait), timeout=5.0)
    with contextlib.suppress(Exception):
        await browser.stop()


async def _with_browser(
    profile: str | None,
    headed: bool,
    fn: Callable[[Any], Awaitable[dict[str, Any]]],
) -> dict[str, Any]:
    """Start zendriver in an isolated or persistent profile, run `fn`, and shut down cleanly."""
    import zendriver as zd

    with contextlib.ExitStack() as stack:
        if profile:
            profile_path = Path(profile).expanduser()
            profile_path.mkdir(parents=True, exist_ok=True)
        else:
            profile_path = Path(stack.enter_context(tempfile.TemporaryDirectory(prefix="zd-browse-")))

        browser = await zd.start(headless=not headed, user_data_dir=str(profile_path), sandbox=True)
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


def _fetch_op_credentials(item_id: str, vault: str) -> tuple[str, str]:
    """Load username and password from 1Password into memory without exposing stderr."""
    raw = subprocess.check_output(
        ["op", "item", "get", item_id, "--vault", vault, "--format", "json"],
        text=True,
        stderr=subprocess.DEVNULL,
    )
    return extract_op_credentials(json.loads(raw))


def _fetch_op_otp(item_id: str, vault: str) -> str:
    """Read and validate a live 6-digit TOTP code from 1Password."""
    raw = subprocess.check_output(
        ["op", "item", "get", item_id, "--vault", vault, "--otp"],
        text=True,
        stderr=subprocess.DEVNULL,
    )
    return validate_otp_code(raw)


async def _has_visible_selector(tab: Any, selector: str) -> bool:
    """Return True when at least one visible, non-aria-hidden element matches `selector`."""
    script = f"""(() => {{
      return [...document.querySelectorAll({json.dumps(selector)})].some(el => {{
        const r = el.getBoundingClientRect()
        const cs = getComputedStyle(el)
        return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && !el.closest('[aria-hidden="true"]')
      }})
    }})()"""
    return bool(await tab.evaluate(script))


async def _has_text(tab: Any, substring: str) -> bool:
    """Return True when visible body text contains `substring`."""
    return bool(await tab.evaluate(f"(document.body?.innerText || '').includes({json.dumps(substring)})"))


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
        if args.screenshot:
            shot = Path(args.screenshot).expanduser()
            shot.parent.mkdir(parents=True, exist_ok=True)
            await tab.save_screenshot(str(shot))
            payload["screenshot"] = str(shot)
        return payload

    return await _with_browser(args.profile, args.headed, _task)


async def run_eval(args: argparse.Namespace) -> dict[str, Any]:
    """Open a URL and evaluate a JavaScript expression read from standard input.

    Args:
        args (argparse.Namespace): Parsed CLI options for the `eval` subcommand.

    Returns:
        (dict[str, Any]): JSON-serializable object containing URL and evaluated result.
    """
    expression = sys.stdin.read().strip()
    if not expression:
        raise ValueError("Pass a JavaScript expression on standard input")

    async def _task(browser: Any) -> dict[str, Any]:
        tab = await browser.get(args.url)
        await _wait_for_page(tab, args.wait_selector, args.wait_seconds)
        return {
            "url": await tab.evaluate("location.href"),
            "result": await tab.evaluate(expression),
        }

    return await _with_browser(args.profile, args.headed, _task)


async def run_google_login(args: argparse.Namespace) -> dict[str, Any]:
    """Sign into a Google account via `op --otp` into a target Chrome profile.

    Args:
        args (argparse.Namespace): Parsed CLI options for the `google-login` subcommand.

    Returns:
        (dict[str, Any]): Non-secret confirmation `{signed_in, final_url, profile}`.
    """
    username, password = _fetch_op_credentials(args.item, args.vault)
    login_url = f"{GOOGLE_LOGIN_URL}?continue={args.continue_url}"

    async def _task(browser: Any) -> dict[str, Any]:
        nonlocal username, password
        tab = await browser.get(login_url)

        async def _login_or_signed_in() -> bool:
            href = await tab.evaluate("location.href")
            return href.startswith("https://") and (
                "accounts.google.com" not in href or await _has_visible_selector(tab, "#identifierId")
            )

        await wait_until(_login_or_signed_in, timeout=12.0)

        if "accounts.google.com" in (await tab.evaluate("location.href")):
            email_inp = await tab.select("#identifierId", timeout=10)
            await email_inp.send_keys(username)
            username = ""
            await (await tab.select("#identifierNext button", timeout=5)).click()

            async def _after_email() -> bool:
                href = await tab.evaluate("location.href")
                return (
                    "accounts.google.com" not in href
                    or "challenge/pk" in href
                    or "challenge/pwd" in href
                    or await _has_visible_selector(tab, PASSWORD_SELECTOR)
                )

            await wait_until(_after_email, timeout=12.0)

            if "challenge/pk" in (await tab.evaluate("location.href")):
                await wait_until(lambda: _has_text(tab, "Try another way"), timeout=6.0)
                await _dom_click_text(tab, "Try another way")
                await wait_until(lambda: _has_text(tab, "Enter your password"), timeout=10.0)
                pw_opt = await tab.find("Enter your password", best_match=True, timeout=5)
                await pw_opt.click()
                await wait_until(lambda: _has_visible_selector(tab, PASSWORD_SELECTOR), timeout=10.0)

            if await _has_visible_selector(tab, PASSWORD_SELECTOR):
                pw_inp = await tab.select(PASSWORD_SELECTOR, timeout=5)
                await pw_inp.send_keys(password)
                password = ""
                await (await tab.select("#passwordNext button", timeout=5)).click()

                async def _after_password() -> bool:
                    href = await tab.evaluate("location.href")
                    if "accounts.google.com" not in href or "challenge/totp" in href:
                        return True
                    return "challenge/pwd" not in href and (
                        await _has_text(tab, "2-Step Verification")
                        or await _has_text(tab, "Verify it")
                        or await _has_text(tab, "Google Authenticator")
                    )

                await wait_until(_after_password, timeout=12.0)

            cur_url = await tab.evaluate("location.href")
            if "accounts.google.com" in cur_url and "challenge/totp" not in cur_url:
                if not await _has_text(tab, "Google Authenticator"):
                    await _dom_click_text(tab, "Try another way") or await _dom_click_text(tab, "More ways")
                    await wait_until(lambda: _has_text(tab, "Google Authenticator"), timeout=10.0)
                auth_opt = await tab.find("Google Authenticator", best_match=True, timeout=5)
                await auth_opt.click()
                await wait_until(lambda: _has_visible_selector(tab, TOTP_SELECTORS), timeout=10.0)

            if await _has_visible_selector(tab, TOTP_SELECTORS):
                delay = totp_sleep_seconds()
                if delay > 0:
                    await asyncio.sleep(delay)
                code = _fetch_op_otp(args.item, args.vault)
                otp_inp = await tab.select(TOTP_SELECTORS, timeout=5)
                await otp_inp.mouse_click()
                await asyncio.sleep(0.2)
                await otp_inp.send_keys(code)
                code = ""
                await (await tab.select("#totpNext button", timeout=5)).click()

                async def _settled() -> bool:
                    href = await tab.evaluate("location.href")
                    return (href.startswith("https://") and "accounts.google.com" not in href) or await _has_text(
                        tab, "Something went wrong"
                    )

                await wait_until(_settled, timeout=12.0)

        final_url = await tab.evaluate('location.href.split("?")[0]')
        signed_in = final_url.startswith("https://") and "accounts.google.com" not in final_url
        return {"signed_in": signed_in, "final_url": final_url, "profile": args.profile or "temporary"}

    try:
        return await _with_browser(args.profile, args.headed, _task)
    finally:
        username = ""
        password = ""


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
    inspect_p.add_argument("--screenshot", help="Optional output PNG screenshot path")
    inspect_p.add_argument("--text-limit", type=int, default=4000, help="Max rendered body text chars")

    eval_p = subparsers.add_parser("eval", parents=[common], help="Evaluate a JS expression passed on stdin")
    eval_p.add_argument("url", help="Target URL to open")
    eval_p.add_argument("--wait-selector", help="CSS selector to wait for before eval")
    eval_p.add_argument("--wait-seconds", type=float, default=2.0, help="Extra settle delay in seconds")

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
        (int): Process exit code (0 on success, 1 when login does not leave Google sign-in).
    """
    args = parse_args(argv)
    if args.command == "inspect":
        result = asyncio.run(run_inspect(args))
    elif args.command == "eval":
        result = asyncio.run(run_eval(args))
    else:
        result = asyncio.run(run_google_login(args))
    print(json.dumps(result, indent=2))
    if args.command == "google-login" and not result.get("signed_in"):
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
