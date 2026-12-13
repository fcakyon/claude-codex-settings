---
name: onepassword
description: This skill should be used when the user asks to "sign in with 1Password", "fill browser login with op", "get 2FA TOTP code from 1Password", "migrate .env secrets to 1Password", "run commands with 1Password secrets", or "organize agent-vault" across machines.
---

# 1Password logins, 2FA, and zero-leak workflows

Use one shared `agent-vault` across headless Linux and macOS agents for both website logins (usernames, passwords, 2FA codes, `"sign in with"` SSO targets, passkeys) and application secrets (`op run`, `op inject`), without printing raw values into chat, shell arguments, or committed files. If `op vault list` fails or needs multi-host setup first, follow [setup](../setup/SKILL.md) (or [setup on GitHub](https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/onepassword-skills/skills/setup) in a single-skill ZIP install).

## Golden rule

Never ask `op` to print raw passwords, TOTPs, or API keys to stdout when an agent shell captures the output. Read credentials directly into process memory (`op run`, `op inject`, `subprocess.check_output` inside Python, or `stdin` pipes) and log only field names, lengths, and truncated SHA-256 digests (`sha12`, see [zero-leak verification](./references/vault-hygiene.md#zero-leak-verification-pattern)).

## Browser logins, 2FA, and SSO

- **Sign in unattended with `zendriver` first**: run `zd_browse.py google-login` from the [`zendriver` skill](https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/zendriver/skills/zendriver) (`claude plugin install zendriver@claude-settings` or `uv run .github/scripts/antigravity.py install zendriver`, and see [auth-and-totp.md](https://github.com/fcakyon/claude-codex-settings/blob/main/plugins/zendriver/skills/zendriver/references/auth-and-totp.md) for Google's passkey-to-TOTP sequence) to reuse its in-memory `op` loading, 30s TOTP boundary wait, and `xvfb-run` Linux setup. For other websites, fetch `username`, `password`, and `op item get ITEM --vault agent-vault --otp` (when `< 6s` remain in the 30s step, sleep into the next window first) directly inside Python without printing secrets, reserving `agent-browser eval --stdin` for interactive Chrome sessions or extensions.
- **Follow `"sign in with"` SSO chains**: inspect an item's `sign in with` target (`Google`, `GitHub`) first instead of creating separate passwords. Ask the user for Touch ID only on passkey-only prompts or 2FA settings changes.
- **Keep browser sessions separate per host**: sign in fresh inside each host's browser profile instead of copying Google session cookies across machines, because concurrent sessions on one Google cookie revoke each other.

## Inject application secrets (`op run` and `op inject`)

- **Run processes with secrets in memory**: keep `.env.template` files with `op://vault/item/field` references in the repository and launch processes cleanly:

```bash
op run --env-file=.env.template -- uv run python app.py
```

- **Generate gitignored config files on demand**: render template files cleanly without pasting values into chat:

```bash
op inject -i config.template.json -o config.json
```

## Organize `agent-vault` cleanly

1Password Service Accounts cannot read the built-in `Personal` vault, and vaults do not cross-sync edited items. Keeping duplicate items in `Personal` and `agent-vault` causes rotations and token updates to drift.

- **Move agent-shared logins instead of duplicating**: desktop and mobile apps search **All Vaults**, so interactive autofill keeps working while unshared `Personal` entries stay isolated.
- **Canonical titles and clean URLs**: use `Platform (account)` for multi-account services, `Platform` for single-account services, and `AppName (domain)` for owned apps. Put login subdomains and clean origins (no OAuth callback tokens) in `website` URLs rather than titles.
- **Single-home split**: keep provider-owned keys (`<app>_<KEY>`) on the provider item, and keep app-owned internal secrets (`POCKETBASE_TOKEN`, admin logins) on the app item using exact `.env` field names. Keep `"sign in with"` SSO targets, passkey, TOTP, and compact single-line `service-account.json` payloads on that same single item (see [vault hygiene and verification](./references/vault-hygiene.md#naming-structure-and-single-home-layout)).
- **Audit before creating and on rotation**: run `python3 <skill-dir>/scripts/audit_vault.py --vault agent-vault` (`--deep` checks fields and `sha12` digests) and inspect All Vaults in `1Password` (Service Accounts cannot list `Personal`). Edit existing items rather than creating `"API Key"` siblings, and overwrite rotated fields in place.
- **Preserve cross-vault SSO and history**: moving an item from `Personal` to `agent-vault` assigns a new item UUID and turns existing `"sign in with"` links into `"Missing Item"` until relinked. `Personal` items can link cross-vault directly to `agent-vault` items through the SSO picker. Verify `"sign in with"` targets, WebAuthn passkeys, and TOTP codes after every Move or Edit, and Archive duplicates instead of deleting them permanently.
- **Prune dead credentials first**: drop keys returning HTTP `401` or revoked status instead of importing them, and replace superseded JWTs or app auth tokens in local `.env` files before migrating.

See [vault hygiene and verification](./references/vault-hygiene.md) and [cross-machine runtime details](./references/cross-machine.md) for the audit script reference, verification helpers, UI automation rules, and T3 Code delegation.
