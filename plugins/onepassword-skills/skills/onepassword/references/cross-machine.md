# Cross-machine runtime details

Detailed configuration patterns for sharing a read-only 1Password Service Account (`agent-vault`) across headless Linux servers and Apple Silicon Macs.

## Why different hosts miss environment variables

1. **Debian/Ubuntu non-interactive shells**: `~/.bashrc` usually starts with an early exit when not interactive (`case $- in *i*) ;; *) return;; esac`). Any export appended to the bottom of `~/.bashrc` is skipped by SSH commands and agent subshells. Source `~/.config/op/service-account.env` above that guard and in `~/.profile`.
2. **macOS GUI apps vs shells**: zsh reads `~/.zshenv` for every shell invocation, so adding `/opt/homebrew/bin` to `PATH` and sourcing `~/.config/op/service-account.env` covers every terminal and subshell. GUI apps such as T3 Code Desktop inherit `launchd` user environment variables rather than zsh startup files, so use a login `LaunchAgent` running `launchctl setenv` to bridge GUI apps.
3. **Agent background services (T3 Code)**: systemd/launchd launchers read `~/.t3/service.env` (`chmod 600`), written in `KEY=value` format without `export`. Keep `OP_SERVICE_ACCOUNT_TOKEN` and (for T3 Code) `T3CODE_FEATURE_FLAGS=secret_providers` there so background threads and `op://vault/item/field` references work identically on Linux and macOS.

## macOS LaunchAgent template (no plaintext token in plist)

Save to `~/Library/LaunchAgents/com.example.op-service-account.plist` with mode `0644`. The plist sources `~/.config/op/service-account.env` (`chmod 600`) at load time so the plist file holds zero secrets (`T3CODE_FEATURE_FLAGS` is optional and only needed for T3 Code Desktop):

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
    <string>. "$HOME/.config/op/service-account.env" &amp;&amp; /bin/launchctl setenv OP_SERVICE_ACCOUNT_TOKEN "$OP_SERVICE_ACCOUNT_TOKEN" &amp;&amp; /bin/launchctl setenv T3CODE_FEATURE_FLAGS secret_providers</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
</dict>
</plist>
```

Load immediately without rebooting:

```bash
launchctl bootout "gui/$(id -u)/com.example.op-service-account" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" ~/Library/LaunchAgents/com.example.op-service-account.plist
```

## T3 Code machine-bound tools and handoffs

When working across linked machines (for example a Linux GPU workstation and a macOS laptop):

- HTTP/remote MCP servers configured in **Settings -> Tools** work the same across environments.
- Local stdio MCP servers and loopback services (such as macOS desktop automation) run only on the machine that owns them. Trigger them from a remote thread via T3 Code `delegate_task` targeting that environment, or via **Continue on another machine**.
- Moving a thread between machines intentionally leaves gitignored `.env` files behind. Storing shared keys in 1Password `agent-vault` with `op run` ensures moved threads work immediately on the destination machine.

References: [1Password CLI Secret References](https://developer.1password.com/docs/cli/secret-references/), [1Password CLI `op run`](https://developer.1password.com/docs/cli/reference/commands/run/), [1Password CLI `op inject`](https://developer.1password.com/docs/cli/reference/commands/inject/), [T3 Code Remote Access](https://github.com/pingdotgg/t3code/blob/main/docs/user/remote-access.md).
