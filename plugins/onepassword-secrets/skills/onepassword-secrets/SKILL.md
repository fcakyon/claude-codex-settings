---
name: onepassword-secrets
description: This skill should be used when the user asks to "migrate .env secrets to 1Password", "run commands with 1Password secrets", "inject secrets without printing them", "organize agent-vault", or replace plaintext .env files for coding agents across machines.
---

# Zero-leak 1Password workflows for coding agents

Keep raw API keys, OAuth secrets, and service account JSONs out of prompts, chat history, command arguments, and committed files. Agents work with `op://` references and field names, while `op` injects real values at runtime. If `op vault list` fails or needs multi-host setup first, follow [setup](../setup/SKILL.md).

## Golden rule

Never ask `op` to print plaintext secrets to stdout when an agent shell reads the output. Resolve secrets directly into process memory, environment variables (`op run`), ignored templates (`op inject`), or `stdin` pipes.

- **Run processes with secrets in memory**: keep `.env.template` files with `op://` references in the repository and launch processes via `op run`:

```bash
op run --env-file=.env.template -- uv run python app.py
```

- **Generate gitignored config files on demand**: render template files cleanly without pasting values into chat:

```bash
op inject -i config.template.json -o config.json
```

- **Automate UI or remote writes safely**: read secret files in Python memory, build payloads in process, and pipe them over `stdin` (`agent-browser eval --stdin` or `ssh host 'python3 -c ...' < payload`), logging only field names, byte lengths, and truncated SHA-256 digests (`sha12`, see [zero-leak verification](./references/vault-hygiene.md#zero-leak-verification-pattern)). Never pass raw secrets in command arguments.

## Organize vaults as a single source of truth

1Password Service Accounts cannot read the built-in `Personal` vault, and 1Password vaults do not cross-sync edited items. Keeping duplicate copies across `Personal` and `agent-vault` causes password rotations and token updates to drift.

- **Move agent-shared entries instead of duplicating**: move shared logins into `agent-vault`. Personal desktop, mobile, and browser apps still search across **All Vaults**, so interactive autofill keeps working while unshared `Personal` items stay invisible to agents.
- **Unify one entry per platform per account**: store webpage login, `"sign in with"` SSO target, passkey, TOTP, OAuth client ID/secret, API keys, and compact single-line `service-account.json` payloads in one item (see [multiline JSON and PEM guidance](./references/vault-hygiene.md#preserving-newlines-in-multi-line-json-and-pem-keys)).
- **Keep cross-vault `"sign in with"` links intact**: if a personal identity provider stays in `Personal`, move the downstream service item into `agent-vault` anyway. 1Password natively preserves cross-vault `"sign in with"` references when you record the target before moving and verify after saving.
- **Preserve history**: Archive redundant CSV imports or merged duplicates instead of permanently deleting them, and verify WebAuthn passkeys and TOTPs remain attached after every edit.

## Clean stale credentials before importing

Run read-only liveness checks and JWT expiry inspection before writing tokens into 1Password or removing old keys from local `.env` files:

- Remove keys returning HTTP `401` or revoked status instead of importing them into `agent-vault`.
- Compare JWT `exp` claims and replace superseded bearer or app auth tokens in local `.env` files with the newest active token before migrating.
- Keep browser profiles separate per host: never copy Google session cookies across machines, because Google invalidates simultaneous sessions across hosts. Sign in fresh inside each machine's browser profile instead.

See [vault hygiene and verification](./references/vault-hygiene.md) and [cross-machine runtime details](./references/cross-machine.md) for verification code, launchd plists, and T3 Code delegation rules.
