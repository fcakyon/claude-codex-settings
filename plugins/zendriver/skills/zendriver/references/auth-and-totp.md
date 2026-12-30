# Authenticated Flows, TOTP, and Escalation

Patterns verified live against headless Linux (`xvfb-run -a` + `headless=False`) and 1Password `agent-vault`.

## Zero-Leak 1Password Credential Loading

Fetch credentials directly into Python memory with `op` (`OP_SERVICE_ACCOUNT_TOKEN` configured per `onepassword-skills`) instead of printing values or passing secrets on command lines. Scrub `OP_*` environment variables before spawning Chrome so the browser never inherits 1Password service-account tokens while `op` subprocesses still receive them:

1. Call `op item get ITEM_ID --vault agent-vault --format json` with `subprocess.check_output`, `timeout=15`, and `stderr=subprocess.DEVNULL`.
2. Extract `username` and `password` in memory, bind origin verification and input assignment atomically via `cdp.runtime.call_function_on` on the resolved element (checking `location.origin === "https://accounts.google.com"` and `this.ownerDocument === document && this.isConnected`), and clear local references immediately after submission.
3. Select both `#totpPin` (or `input[name="totpPin"]`) and `#totpNext button` first, wait if `< 6s` remain in the 30s TOTP step, confirm the read starts and ends within the same 30s step with `>= 3s` remaining to return `(code, step)`, bound the origin-checked `call_function_on` fill and click each to the remaining seconds in `step` (requiring `>= 1s` left before each), and on a click timeout inspect the screen for up to 2s to check whether Chrome left the TOTP screen before retrying once (failing if CDP stops responding):

```python
from __future__ import annotations

import subprocess
import time


def read_otp_with_headroom(item_id: str) -> tuple[str, int]:
    for attempt in range(3):
        remaining = 30.0 - (time.time() % 30.0)
        if remaining < 6:
            time.sleep(remaining + 1.0)
        before = time.time()
        before_step = int(before // 30)
        code = subprocess.check_output(
            ["op", "item", "get", item_id, "--vault", "agent-vault", "--otp"],
            text=True,
            stderr=subprocess.DEVNULL,
            timeout=15,
        ).strip()
        after = time.time()
        after_remaining = 30.0 - (after % 30.0)
        if int(after // 30) == before_step and after_remaining >= 3:
            return code, before_step
        if attempt < 2 and int(after // 30) == before_step:
            time.sleep(after_remaining + 1.0)
    raise TimeoutError("TOTP read crossed window boundary without fresh code")
```

## Verified Google Sign-In Sequence (Passkey-First Accounts with TOTP)

Google serves different overlays across steps, so match the click mechanism to each screen:

1. **Email step (`v3/signin/identifier`)**: select `#identifierId`, fill atomically via origin-checked `call_function_on`, then click `#identifierNext button`. Note `input[type=email]` times out here because `#identifierId` uses `type="text"`.
2. **Passkey prompt (`challenge/pk`)**: Google renders a transparent WebAuthn overlay (`div.ZQxJQe`) that blocks raw coordinate clicks. Click `"Try another way"` via root-bound `cdp.runtime.call_function_on(..., user_gesture=True)` after verifying `location.origin === "https://accounts.google.com"` and `this === document.documentElement`.
3. **Challenge picker (`challenge/selection`)**: Generic `querySelectorAll('button, a')` selectors miss Google's `jsaction` challenge rows. Locate `"Enter your password"` with `await tab.find("Enter your password", best_match=True)` and invoke `call_function_on(..., user_gesture=True)` on the resolved element (same mechanism `Element.click()` uses, with the added origin and document ownership guard).
4. **Password step (`challenge/pwd`)**: fill `input[name="Passwd"]` (avoiding Google's offscreen `name="hiddenPassword"` decoy) via origin-bound `call_function_on`, then click `#passwordNext button`.
5. **2FA step (`challenge/selection` or `challenge/totp`)**: if Google opens a second selection screen or `challenge/pk/presend`, click `"Try another way"` (or `"More ways"`), then find `"Google Authenticator"` and invoke origin-bound `call_function_on(..., user_gesture=True)`. On `challenge/totp`, select visible `#totpPin, input[name="totpPin"]` (falling back to `input[type="tel"]` only on `/challenge/totp` segment paths) and `#totpNext button` first, read `(code, step)` from `op --otp` inside one 30s step with `>= 3s` remaining, bound the origin-bound `call_function_on` focus+fill and `#totpNext button` click to the seconds remaining in `step` (requiring `>= 1s` left before each), inspect for up to 2s on a click timeout so an already-processed submit does not retry twice (retrying once otherwise), and confirm the parsed `[aria-label^="Google Account:"]` identity field on `https://myaccount.google.com` matches the expected account.

## When Google Rejects the Password

`google-login` returns `"reason": "wrong_password"` only after Google shows that message. Do not submit the password again, since repeated attempts can lock the account. Sign in through Account recovery instead, which takes the authenticator code plus a code Google emails to the recovery address:

1. Rerun in the background with a path that does not exist yet. The password is never typed:

```bash
xvfb-run -a --server-args="-screen 0 1280x900x24" uv run --no-project --with zendriver python <skill-dir>/scripts/zd_browse.py google-login \
  --item ITEM_ID \
  --profile ~/.config/my-app/chrome \
  --headed \
  --recovery-code-file /path/to/new-code-file
```

2. Wait for `Google sent a code to ...` on stderr, then ask the account owner for that code. In T3 Code use `request_secret` with `delivery: "file"` and copy the returned file to the path. The helper waits up to 15 minutes.
3. The helper deletes the code file after reading it, and returns `email_code_rejected` for a wrong code. It skips Google's offer to change the password, so tell the owner to update the 1Password item.

Google opens these screens in order: passkey (`challenge/pk`, then `challenge/pk/presend`), sign-in choices, a phone prompt, the recovery choices with `Google Authenticator`, `challenge/totp`, the email choices, `challenge/ipe/verify` with `#idvPinId`, and a password nudge under `speedbump/changepassword`. The helper clicks `Try another way` until the authenticator choice appears, and never picks a text message or phone prompt.

## When to Escalate to Fallback (`agent-browser` over Shared CDP)

Switch to `agent-browser` attached to the user's real Chrome (such as `mac-chrome` over port 9333) only when a site strictly demands:

- Hardware or iCloud WebAuthn passkeys (`Use your passkey` with no TOTP or password fallback behind any `Try another way`)
- Interactive security/2FA enrollment pages or unlocked 1Password browser extension popups
- Interactive CAPTCHAs that block stealth headless sessions
- Exploratory UI debugging via compact `@eN` accessibility snapshots (`agent-browser snapshot -i`), Electron desktop automation, API client derivation, or WebMCP tool discovery

When attaching to a shared Chrome over CDP, retrieve the WebSocket endpoint from the anchor session (`ws_url="$(agent-browser --session mac-chrome get cdp-url)"`), connect an isolated task session (`agent-browser --session <task> connect "$ws_url"`), bind a dedicated tab (`tab <tN>` or `--pin-tab`), close only temporary tabs created for that task, and never close the shared anchor session or run `close --all`.
