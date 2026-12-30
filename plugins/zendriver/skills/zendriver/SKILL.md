---
name: zendriver
description: This skill should be used when the user asks to "open a webpage unattended", "run headless browser test", "automate browser with zendriver", "sign into Google or website in browser", "scrape anti-bot page", "debug website in stealth Chrome", or automate repeatable browser workflows across Linux and macOS.
---

# Unattended Chrome Automation with Zendriver

Drive stealth Chrome unattended across Linux servers and macOS laptops with `zendriver` and `uv`. Use system Chrome via `zd.core.config.find_executable()` with no separate browser binary download.

## Driver Selection

- **Primary unattended driver (`zendriver`)**: use `zendriver` first for unattended page inspection, repeatable scripted browser tests, authenticated flows using 1Password (`op --otp`), anti-bot or BotGuard pages, and persistent per-host Chrome profiles (`~/.config/<app>/chrome`).
- **Fallback (`agent-browser`)**: switch to `agent-browser` for interactive `@eN` accessibility-tree exploration (`snapshot -i`), Electron desktop apps (`electron`), API traffic derivation (`derive-client`), WebMCP tool discovery (`webmcp-gen`), or attaching to an interactive Chrome window over CDP (`ws_url` + `--pin-tab`) when a flow strictly requires hardware/iCloud Touch ID passkeys, interactive CAPTCHAs, or browser extensions.
- **T3 local previews (`preview_*`)**: use `preview_*` tools when asked to show an interactive dev-server preview inside T3 Code.

## Environment and Display Rules

Run `zendriver` without project virtualenv setup via `uv` (`zendriver` requires Python 3.10+, resolved automatically by `uv run --no-project --with zendriver`, or pass `--python 3.12` on older defaults):

```bash
uv run --no-project --with zendriver python <skill-dir>/scripts/zd_browse.py inspect https://example.com
```

Pick headless vs virtual display mode deliberately:

- **Public pages and scripted DOM checks**: use `headless=True` (the default for `inspect` and `eval`). For narrow mobile viewport emulation or visual diffs, use `agent-browser` or `frontend-testing-debugging`.
- **Login, Google, BotGuard, and anti-bot pages on headless Linux**: wrap the run in `xvfb-run` with `headless=False` (`--headed` in `zd_browse.py`). Pure `headless=True` fails Google's final TOTP submission on `challenge/totp` with `"Something went wrong"`, whereas `xvfb-run -a` + `headless=False` completes full Google sign-ins unattended:

```bash
xvfb-run -a --server-args="-screen 0 1280x900x24" uv run --no-project --with zendriver python <skill-dir>/scripts/zd_browse.py google-login \
  --item ITEM_ID \
  --profile ~/.config/my-app/chrome \
  --headed
```

In your own scripts, also pass `browser_args=["--ozone-platform=x11"]` to `zd.start` under `xvfb-run`. On a Linux desktop with a Wayland session, Chrome otherwise ignores the virtual display and hangs before its debugging port opens. `zd_browse.py --headed` adds it.

On macOS (`darwin`), pass `--headed` when testing logins or BotGuard flows interactively on desktop, and keep default `headless=True` for background checks.

## Profile Isolation and Clean Shutdown

- **Parallel or throwaway runs**: omit `--profile` (or create a `tempfile.TemporaryDirectory`) so Chrome writes into a unique temporary profile and never hits another agent's profile lock.
- **Persistent sessions**: pass an app-specific host directory such as `~/.config/<app>/chrome`. Keep each host's profile independent instead of copying Google session cookies between Linux and macOS, because concurrent sessions on one Google cookie revoke each other.
- **Always close Chrome through CDP**: exiting cleanly writes refreshed cookies to disk and frees the profile lock before the next run:

```python
with contextlib.suppress(Exception):
    await asyncio.wait_for(browser.connection.send(cdp.browser.close()), timeout=3.0)
    await asyncio.to_thread(browser._process.wait, 5.0)
with contextlib.suppress(Exception):
    await asyncio.wait_for(browser.connection.aclose(), timeout=1.0)
with contextlib.suppress(Exception):
    await asyncio.wait_for(browser.stop(), timeout=5.0)
```

## Bundled Helper CLI

Run `<skill-dir>/scripts/zd_browse.py` with `uv run --no-project --with zendriver python`:

- **Inspect rendered URL, title, interactive controls, text, and PNG/JPEG screenshot** (`inspect` strips query strings and fragments by default, pass `--raw-urls` only when full URLs are needed):

```bash
uv run --no-project --with zendriver python <skill-dir>/scripts/zd_browse.py inspect https://app.example.com \
  --wait-selector "#main" \
  --screenshot /tmp/page.png
```

- **Evaluate JavaScript from standard input** (reads expression from `stdin`, awaits Promises with `--timeout`, and sanitizes errors):

```bash
uv run --no-project --with zendriver python <skill-dir>/scripts/zd_browse.py eval https://app.example.com <<'JS'
document.querySelectorAll("button").length
JS
```

- **Sign into Google cleanly using 1Password (`agent-vault`) into a persistent profile**:

```bash
xvfb-run -a --server-args="-screen 0 1280x900x24" uv run --no-project --with zendriver python <skill-dir>/scripts/zd_browse.py google-login \
  --item ITEM_ID \
  --vault agent-vault \
  --profile ~/.config/my-app/chrome \
  --headed
```

  If it returns `wrong_password`, do not retry the password. Follow [When Google Rejects the Password](./references/auth-and-totp.md#when-google-rejects-the-password) to sign in with the authenticator code and an emailed code.

- **Join a Meet, Zoom or Teams web call with a WAV file as the microphone and hold it** (see [meeting-tests.md](./references/meeting-tests.md) for hosting, admitting guests, and recording caption traffic):

```bash
xvfb-run -a --server-args="-screen 0 1280x900x24" uv run --no-project --with zendriver python <skill-dir>/scripts/zd_browse.py call \
  https://app.zoom.us/wc/join/<meeting-id> --headed --name "Test Guest" --audio voice.wav --minutes 5
```

## Additional Resources

Consult [auth-and-totp.md](./references/auth-and-totp.md) for zero-leak `1Password` credential injection, verified Google passkey-to-TOTP selectors (`#identifierId`, `challenge/pk`, `#totpPin`), DOM vs CDP click rules, and shared-CDP escalation steps. Follow [meeting-tests.md](./references/meeting-tests.md) for host and guest recipes per platform, reading `window.__rtcProbe`, and known join caveats.
