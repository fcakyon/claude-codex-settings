# Authenticated Flows, TOTP, and Escalation

Patterns verified live against headless Linux (`xvfb-run -a` + `headless=False`) and 1Password `agent-vault`.

## Zero-Leak 1Password Credential Loading

Fetch credentials directly into Python memory with `op` (`OP_SERVICE_ACCOUNT_TOKEN` configured per `onepassword-skills`) instead of printing values or passing secrets on command lines. Scrub `OP_*` environment variables before spawning Chrome so the browser never inherits 1Password service-account tokens while `op` subprocesses still receive them:

1. Call `op item get ITEM_ID --vault agent-vault --format json` with `subprocess.check_output`, `timeout=15`, and `stderr=subprocess.DEVNULL`.
2. Extract `username` and `password` in memory, verify `location.origin === "https://accounts.google.com"` immediately before entering each value via `element.send_keys(...)`, and clear local references immediately after submission.
3. Select and focus `#totpPin` first, wait if `< 6s` remain in the 30s TOTP step, read `op --otp` with `timeout=15`, recheck remaining step time (`>= 3s`), and submit:

```python
def read_otp_with_headroom(item_id: str) -> str:
    remaining = 30.0 - (time.time() % 30.0)
    if remaining < 6:
        time.sleep(remaining + 1.0)
    code = subprocess.check_output(
        ["op", "item", "get", item_id, "--vault", "agent-vault", "--otp"],
        text=True,
        stderr=subprocess.DEVNULL,
        timeout=15,
    ).strip()
    after = 30.0 - (time.time() % 30.0)
    if after < 3:
        time.sleep(after + 1.0)
        code = subprocess.check_output(
            ["op", "item", "get", item_id, "--vault", "agent-vault", "--otp"],
            text=True,
            stderr=subprocess.DEVNULL,
            timeout=15,
        ).strip()
    return code
```

## Verified Google Sign-In Sequence (Passkey-First Accounts with TOTP)

Google serves different overlays across steps, so match the click mechanism to each screen:

1. **Email step (`v3/signin/identifier`)**: select `#identifierId`, call `send_keys(username)`, then click `#identifierNext button`. Note `input[type=email]` times out here because `#identifierId` uses `type="text"`.
2. **Passkey prompt (`challenge/pk`)**: Google renders a transparent WebAuthn overlay (`div.ZQxJQe`) that blocks raw coordinate clicks. Dispatch a DOM `.click()` on the visible `"Try another way"` button via `tab.evaluate(...)`.
3. **Challenge picker (`challenge/selection`)**: DOM `.click()` ignores Google's `jsaction` challenge rows. Locate `"Enter your password"` with `await tab.find("Enter your password", best_match=True)` and call `await el.click()` (real CDP click).
4. **Password step (`challenge/pwd`)**: fill `input[name="Passwd"]` (avoiding Google's offscreen `name="hiddenPassword"` decoy) via `send_keys(password)`, then click `#passwordNext button`.
5. **2FA step (`challenge/selection` or `challenge/totp`)**: if Google opens a second selection screen, DOM `.click()` `"Try another way"` (or `"More ways"`), then CDP-click `await tab.find("Google Authenticator", best_match=True)`. On `challenge/totp`, wait for `>= 6s` left in the 30s TOTP window, call `await otp_inp.mouse_click()` before `otp_inp.send_keys(code)` on `#totpPin`, and click `#totpNext button`.

## When to Escalate to Fallback (`agent-browser` over Shared CDP)

Switch to `agent-browser` attached to the user's real Chrome (such as `mac-chrome` over port 9333) only when a site strictly demands:

- Hardware or iCloud WebAuthn passkeys (`Use your passkey` with no TOTP or password fallback)
- Interactive security/2FA enrollment pages or unlocked 1Password browser extension popups
- Interactive CAPTCHAs that block stealth headless sessions
- Exploratory UI debugging via compact `@eN` accessibility snapshots (`agent-browser snapshot -i`), Electron desktop automation, API client derivation, or WebMCP tool discovery

When attaching to a shared Chrome over CDP, retrieve the WebSocket endpoint from the anchor session (`ws_url="$(agent-browser --session mac-chrome get cdp-url)"`), connect an isolated task session (`agent-browser --session <task> connect "$ws_url"`), bind a dedicated tab (`tab <tN>` or `--pin-tab`), close only temporary tabs created for that task, and never close the shared anchor session or run `close --all`.
