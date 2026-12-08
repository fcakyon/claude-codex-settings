---
name: check-auto-capture
description: This skill should be used when the user asks to "check auto capture", "change my PR demo preference", or "stop offering PR demos".
---

# Check Auto Capture

Read the single-word setting `auto-capture` in the `ccs-capture` directory under `${XDG_CONFIG_HOME:-$HOME/.config}` on Linux, `~/Library/Application Support` on macOS, or `$env:APPDATA` on Windows.

| Value | Behavior after opening a PR with a visible change |
| --- | --- |
| `ask` | Offer a demo when one would help review. |
| `always` | Prepare a local demo and show it to the user. |
| `never` | Skip automatic offers. |

Use `ask` if the file is absent. For any other value, report that the setting is invalid and use `ask`. Write a new value only when the user explicitly chooses a persistent preference. A one-time acceptance or decline leaves the setting alone. The value is local to this account on this machine. A direct request to record or attach something still applies.
