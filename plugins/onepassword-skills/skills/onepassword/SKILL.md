---
name: onepassword
description: This skill should be used when the user asks to "sign in with 1Password", "fill browser login with op", "get 2FA TOTP code from 1Password", "migrate .env secrets to 1Password", "run commands with 1Password secrets", or "organize agent-vault" across machines.
---

# 1Password logins, 2FA, and zero-leak workflows

Use one shared `agent-vault` across headless Linux and macOS agents for both website logins (usernames, passwords, 2FA codes, `"sign in with"` SSO targets, passkeys) and application secrets (`op run`, `op inject`), without printing raw values into chat, shell arguments, or committed files. If `op vault list` fails or needs multi-host setup first, follow [setup](../setup/SKILL.md) (or [setup on GitHub](https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/onepassword-skills/skills/setup) in a single-skill ZIP install).

## Golden rule

Never ask `op` to print raw passwords, TOTPs, or API keys to stdout when an agent shell captures the output. Read credentials directly into process memory (`op run`, `op inject`, `subprocess.check_output` inside Python, or `stdin` pipes) and log only field names, lengths, and truncated SHA-256 digests (`sha12`, see [zero-leak verification](./references/vault-hygiene.md#zero-leak-verification-pattern)).

## Browser logins, 2FA, and SSO

- **Sign in without exposing credentials**: fetch `username`, `password`, and `op item get ITEM --vault agent-vault --otp` inside a Python helper, build the DOM fill JS in memory, and pipe it over `stdin` (`agent-browser eval --stdin`, or from Python over SSH via `subprocess.run(["ssh", host, "python3", "-"], input=py_code, text=True, check=True)`).
- **Follow `"sign in with"` SSO chains**: inspect an item's `sign in with` target (`Google`, `GitHub`) first instead of creating separate passwords. If a flow requires a WebAuthn passkey and cannot use an API token or fallback password, ask the user to approve that prompt interactively.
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
- **Unify one entry per platform per account**: store website login, `"sign in with"` SSO target, passkey, TOTP, OAuth client ID/secret, API keys, and compact single-line `service-account.json` payloads in one item (see [multiline JSON and PEM guidance](./references/vault-hygiene.md#preserving-newlines-in-multi-line-json-and-pem-keys)).
- **Preserve cross-vault SSO and history**: 1Password keeps `"sign in with"` links intact even when the identity item stays in `Personal`, provided you verify the link after every Move or Edit. Always Archive redundant duplicates instead of permanently deleting them, and confirm WebAuthn passkeys and TOTPs remain attached.
- **Prune dead credentials first**: drop keys returning HTTP `401` or revoked status instead of importing them, and replace superseded JWTs or app auth tokens in local `.env` files before migrating.

See [vault hygiene and verification](./references/vault-hygiene.md) and [cross-machine runtime details](./references/cross-machine.md) for verification helpers, UI automation rules, and T3 Code delegation.
