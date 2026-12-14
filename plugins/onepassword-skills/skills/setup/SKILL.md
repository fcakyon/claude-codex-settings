---
name: setup
description: This skill should be used when the user asks to "set up 1Password for agents", "configure op CLI across machines", "share an agent vault between Linux and macOS", "fix OP_SERVICE_ACCOUNT_TOKEN in non-interactive shells", or enable 1Password secret references in T3 Code.
---

# Set up 1Password for cross-machine agents

Make `op` work reliably from interactive shells, non-interactive agent subshells, SSH commands, background services, and desktop apps across Linux and macOS without exposing secrets in shell history or prompts.

## Choose an authentication mode

- **Shared or headless agents (recommended for servers and multi-machine fleets)**: create a read-only 1Password Service Account scoped strictly to a dedicated vault (for example `agent-vault`). Service Accounts never prompt for biometrics and keep the built-in `Personal` vault isolated.
- **Single local desktop (interactive approvals)**: turn on **1Password Desktop App -> Settings -> Developer -> Integrate with 1Password CLI** so system auth gates each secret read.

Do not set `OP_CONNECT_HOST` or `OP_CONNECT_TOKEN` alongside `OP_SERVICE_ACCOUNT_TOKEN` in the same environment. Pick one mode per host.

## Install `op` CLI

On Debian or Ubuntu Linux (after configuring the [1Password APT repo and signing key](https://developer.1password.com/docs/cli/get-started/#install)), install via package manager and verify:

```bash
sudo apt-get update && sudo apt-get install -y 1password-cli
op --version
```

On Apple Silicon macOS with Homebrew:

```bash
NONINTERACTIVE=1 /opt/homebrew/bin/brew install --cask 1password-cli </dev/null
/opt/homebrew/bin/op --version
```

## Store and load `OP_SERVICE_ACCOUNT_TOKEN`

Put the service account token in a `0600` file, never in plaintext inside dotfiles, LaunchAgent plists, or shell history:

```bash
install -d -m 700 ~/.config/op
umask 077
# Write export OP_SERVICE_ACCOUNT_TOKEN='ops_...' via stdin or editor, then lock mode:
chmod 600 ~/.config/op/service-account.env
```

Wire each host execution surface:

- **Linux (`~/.bashrc` and `~/.profile`)**: place the source block above the interactive check (`case $- in *i*) ...`) in `~/.bashrc` and append to `~/.profile` so SSH commands and login shells export it to child processes:

```sh
[ -f "$HOME/.config/op/service-account.env" ] && . "$HOME/.config/op/service-account.env"
```

- **macOS (`~/.zshenv` and `LaunchAgent`)**: add Homebrew and the token file in `~/.zshenv` so interactive and non-interactive `zsh` calls see `op`:

```sh
export PATH="/opt/homebrew/bin:$PATH"
[ -f "$HOME/.config/op/service-account.env" ] && . "$HOME/.config/op/service-account.env"
```

GUI apps on macOS inherit `launchd` environment variables instead of zsh dotfiles, so save `~/Library/LaunchAgents/com.example.op-service-account.plist` (`install -d ~/Library/LaunchAgents`, `chmod 644`) to bridge the token cleanly without storing secrets in the plist (if using T3 Code Desktop, append `&amp;&amp; /bin/launchctl setenv T3CODE_FEATURE_FLAGS secret_providers` inside `<string>`):

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>com.example.op-service-account</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/sh</string>
    <string>-ec</string>
    <string>. "$HOME/.config/op/service-account.env" &amp;&amp; /bin/launchctl setenv OP_SERVICE_ACCOUNT_TOKEN "$OP_SERVICE_ACCOUNT_TOKEN"</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
</dict>
</plist>
```

```bash
install -d ~/Library/LaunchAgents
launchctl bootout "gui/$(id -u)/com.example.op-service-account" 2>/dev/null && sleep 1 || true
launchctl bootstrap "gui/$(id -u)" ~/Library/LaunchAgents/com.example.op-service-account.plist
```

## Configure T3 Code secret providers

1. Store `OP_SERVICE_ACCOUNT_TOKEN=ops_...` and `T3CODE_FEATURE_FLAGS=secret_providers` in `~/.t3/service.env` (`chmod 600`, `KEY=value` syntax with no `export`).
2. Add `"secretProviders"` to `~/.t3/userdata/settings.json`:

```json
{
  "secretProviders": {
    "1password-agent-vault": {
      "kind": "one_password",
      "label": "1Password (agent-vault)",
      "config": { "account": "my.1password.com" }
    }
  }
}
```

3. Apply the service and desktop reload steps in [Rotate a Service Account token](#rotate-a-service-account-token) so running processes inherit `OP_SERVICE_ACCOUNT_TOKEN` and `T3CODE_FEATURE_FLAGS`.

## Rotate a Service Account token

Updating `~/.config/op/service-account.env` and `~/.t3/service.env` only changes files on disk. Running services keep the deleted token in memory and fail with `403 Forbidden (Service Account Deleted)` until reloaded:

- **Linux and macOS background service (`t3`)**: run `t3 service restart` so the service reloads `~/.t3/service.env` directly without passing the token in process arguments.
- **macOS Desktop**: reload the `LaunchAgent` using the `bootout` and `bootstrap` commands above to update `gui/$(id -u)`, confirm `launchctl token: MATCH` with the GUI check below, and then restart T3 Code Desktop so GUI processes pick up the new token.
- **macOS SSH (`user/<uid>`)**: if an older SSH session previously populated `user/$(id -u)` via `launchctl setenv`, clear that stale value from an SSH session with `launchctl unsetenv OP_SERVICE_ACCOUNT_TOKEN` (`zsh` and SSH shells already read `~/.config/op/service-account.env` from `~/.zshenv`, so no command-line token argument is needed).

Revoke the old Service Account only after the verification checks below pass.

## Verify cleanly

Confirm fresh shells and isolated environments reach `agent-vault` without printing the token (add `ssh <host> 'op vault list'` on Linux to test remote SSH bash startup, or `env -i PATH="$PATH" HOME="$HOME" zsh -c 'op vault list'` on macOS):

```bash
env -i PATH="$PATH" HOME="$HOME" bash -lc 'op vault list'
(
  . ~/.config/op/service-account.env
  : "${OP_SERVICE_ACCOUNT_TOKEN:?source service-account.env first}"
  tmp_home=$(mktemp -d)
  trap 'rm -rf "$tmp_home"' EXIT
  env -i PATH="$PATH" HOME="$tmp_home" OP_SERVICE_ACCOUNT_TOKEN="$OP_SERVICE_ACCOUNT_TOKEN" op vault list
)
```

When using T3 Code, also test a secret-provider read through the restarted server to confirm `~/.t3/service.env` is active.

On macOS, avoid byte-length checks (`wc -c`) because old and rotated tokens share the same length. Run this from a local GUI terminal to confirm `gui/$(id -u)` matches `~/.config/op/service-account.env` (exits `0` only on `MATCH`):

```bash
(
  unset OP_SERVICE_ACCOUNT_TOKEN
  . ~/.config/op/service-account.env || exit 1
  : "${OP_SERVICE_ACCOUNT_TOKEN:?missing OP_SERVICE_ACCOUNT_TOKEN in service-account.env}"
  launchctl getenv T3CODE_FEATURE_FLAGS
  tok=$(launchctl getenv OP_SERVICE_ACCOUNT_TOKEN) || exit 1
  if [ -z "$tok" ]
  then
    printf 'launchctl token: MISSING\n'
    exit 1
  elif [ "$tok" = "$OP_SERVICE_ACCOUNT_TOKEN" ]
  then
    printf 'launchctl token: MATCH\n'
  else
    printf 'launchctl token: MISMATCH\n'
    exit 1
  fi
)
```

Over SSH (`user/$(id -u)`), confirm no stale token lingers without printing it: `(tok=$(launchctl getenv OP_SERVICE_ACCOUNT_TOKEN) && test -z "$tok")` (exits `0` only when `launchctl` succeeds and returns no token, otherwise clear a stale value with `launchctl unsetenv OP_SERVICE_ACCOUNT_TOKEN`).

Next: use [`onepassword`](../onepassword/SKILL.md) (or [onepassword on GitHub](https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/onepassword-skills/skills/onepassword) in a single-skill ZIP install) to fill browser logins, migrate `.env` keys, and launch apps cleanly. References: [1Password Service Accounts](https://developer.1password.com/docs/service-accounts/), [T3 Code 1Password guide](https://github.com/pingdotgg/t3code/blob/main/docs/user/secrets-1password-service-account.md).
