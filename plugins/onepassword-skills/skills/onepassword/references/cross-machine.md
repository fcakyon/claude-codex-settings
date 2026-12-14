# Cross-machine runtime details

Detailed configuration patterns for sharing a read-only 1Password Service Account (`agent-vault`) across headless Linux servers and Apple Silicon Macs.

## Why different hosts miss environment variables

1. **Debian/Ubuntu non-interactive shells**: `~/.bashrc` usually starts with an early exit when not interactive (`case $- in *i*) ;; *) return;; esac`). Any export appended to the bottom of `~/.bashrc` is skipped by SSH commands. Source `~/.config/op/service-account.env` above that guard for SSH shells, and append it to `~/.profile` so login shells export it to child subshells (note: standalone `bash -c` skips both files unless `BASH_ENV` is set, though it inherits exports from an ancestor login shell).
2. **macOS GUI apps vs shells**: zsh reads `~/.zshenv` for every shell invocation, so adding `/opt/homebrew/bin` to `PATH` and sourcing `~/.config/op/service-account.env` covers every terminal and subshell. GUI apps such as T3 Code Desktop inherit `launchd` user environment variables rather than zsh startup files, so load the secretless `LaunchAgent` from [setup](../../setup/SKILL.md) (or [setup on GitHub](https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/onepassword-skills/skills/setup) in a single-skill ZIP install) to bridge them via `launchctl setenv`. Because `launchd` separates `gui/<uid>` (GUI apps and user agents) from `user/<uid>` (SSH sessions), follow the [token rotation steps](../../setup/SKILL.md#rotate-a-service-account-token) (or [setup on GitHub](https://github.com/fcakyon/claude-codex-settings/blob/main/plugins/onepassword-skills/skills/setup/SKILL.md#rotate-a-service-account-token)) after replacing a service account.
3. **Agent background services (T3 Code)**: systemd/launchd launchers read `~/.t3/service.env` (`chmod 600`), written in `KEY=value` format without `export`. Keep `OP_SERVICE_ACCOUNT_TOKEN` and (for T3 Code) `T3CODE_FEATURE_FLAGS=secret_providers` there so background threads and `op://vault/item/field` references work identically on Linux and macOS.

## T3 Code machine-bound tools and handoffs

When working across linked machines (for example a Linux GPU workstation and a macOS laptop):

- HTTP/remote MCP servers configured in **Settings -> Tools** work the same across environments.
- Local stdio MCP servers and loopback services (such as macOS desktop automation) run only on the machine that owns them. Trigger them from a remote thread via T3 Code `delegate_task` targeting that environment, or via **Continue on another machine**.
- Moving a thread between machines intentionally leaves gitignored `.env` files behind. Storing shared keys in 1Password `agent-vault` with `op run` ensures moved threads work immediately on the destination machine.

References: [1Password CLI Secret References](https://developer.1password.com/docs/cli/secret-references/), [1Password CLI `op run`](https://developer.1password.com/docs/cli/reference/commands/run/), [1Password CLI `op inject`](https://developer.1password.com/docs/cli/reference/commands/inject/), [T3 Code Remote Access](https://github.com/pingdotgg/t3code/blob/main/docs/user/remote-access.md).
