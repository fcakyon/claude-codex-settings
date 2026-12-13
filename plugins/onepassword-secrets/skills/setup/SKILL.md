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

On Debian or Ubuntu Linux (following [1Password CLI APT instructions](https://developer.1password.com/docs/cli/get-started/#install)), install via package manager and verify:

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

- **Linux (`~/.bashrc` and `~/.profile`)**: place the source block above the non-interactive return guard (`case $- in *i*) ...`) in `~/.bashrc` and append to `~/.profile`:

```sh
[ -f "$HOME/.config/op/service-account.env" ] && . "$HOME/.config/op/service-account.env"
```

- **macOS (`~/.zshenv` and `LaunchAgent`)**: add Homebrew and the token file in `~/.zshenv` so all interactive and non-interactive zsh calls see `op`, then load a `LaunchAgent` calling `launchctl setenv` from `~/.config/op/service-account.env` (see [cross-machine runtime details](../onepassword-secrets/references/cross-machine.md) for the XML plist template and rationale):

```sh
export PATH="/opt/homebrew/bin:$PATH"
[ -f "$HOME/.config/op/service-account.env" ] && . "$HOME/.config/op/service-account.env"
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

3. On Linux, run `t3 service restart`. On macOS Desktop, load the `LaunchAgent` and restart T3 Code Desktop once so GUI processes inherit `OP_SERVICE_ACCOUNT_TOKEN` and `T3CODE_FEATURE_FLAGS`.

## Verify cleanly

Confirm fresh non-interactive subshells and clean environments both reach `agent-vault` without printing the token:

```bash
bash -c 'op vault list'
tmp_home=$(mktemp -d)
env -i PATH="$PATH" HOME="$tmp_home" OP_SERVICE_ACCOUNT_TOKEN="$OP_SERVICE_ACCOUNT_TOKEN" op vault list
rm -rf "$tmp_home"
```

On macOS, confirm GUI environment inheritance too:

```bash
launchctl getenv OP_SERVICE_ACCOUNT_TOKEN | wc -c
launchctl getenv T3CODE_FEATURE_FLAGS
```

Next: use [`onepassword-secrets`](../onepassword-secrets/SKILL.md) to migrate `.env` keys and launch apps cleanly. References: [1Password Service Accounts](https://developer.1password.com/docs/service-accounts/), [T3 Code 1Password guide](https://github.com/pingdotgg/t3code/blob/main/docs/user/secrets-1password-service-account.md).
