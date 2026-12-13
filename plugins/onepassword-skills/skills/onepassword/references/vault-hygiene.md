# Vault hygiene and verification

Checklist for unifying, naming, auditing, and verifying secrets cleanly across `.env` files and 1Password `agent-vault`.

## Naming structure and single-home layout

| Entity type             | Title pattern        | Examples                                             | What lives there                                                                                                                   |
| ----------------------- | -------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Multi-account provider  | `Platform (account)` | `Google (fcakyon@gmail.com)`, `GitHub (fcakyon)`     | Website login, passkey, TOTP, provider keys prefixed with `<app>_<KEY>` (`nizam_google_client_id`, `owneval_R2_SECRET_ACCESS_KEY`) |
| Single-account provider | `Platform`           | `Cloudflare`, `AWS`                                  | Sign-in link or login plus provider keys prefixed by consumer app                                                                  |
| Owned app or deployment | `AppName (domain)`   | `Alim (alim.akyonlabs.com)`, `OwnEval (owneval.com)` | App admin logins, `POCKETBASE_TOKEN`, encryption seeds, internal `.env` secrets verbatim                                           |

URL and rotation rules:

- Omit auth subdomains (`accounts.`, `idmsa.`, `us05web.`) from item titles and put those exact URLs in `website` fields.
- Strip OAuth callback query and fragment tokens (`?code=`, `?oidcJwt=`, `?token=`, `#access_token=`, `#id_token=`) when saving `website` URLs so live tokens never linger inside bookmark URLs.
- Overwrite existing fields in place during rotation instead of appending `_v2` or dated suffix fields.

## Auditing for duplicates and drift

Run the zero-leak audit script from this skill directory before creating new items or after batch migrations:

```bash
python3 <skill-dir>/scripts/audit_vault.py --vault agent-vault
python3 <skill-dir>/scripts/audit_vault.py --vault agent-vault --deep --json
```

Flags and exit status:

- `--vault VAULT`: vault name or ID (defaults to `agent-vault`).
- `--deep`: concurrently calls `op item get` to catch duplicate field labels inside one item and matching `sha12` digests across concealed fields (excluding login `PASSWORD` fields).
- `--json`: emits structured JSON with hostnames, labels, and `sha12` digests only (zero plaintext secrets or raw callback URLs).
- `--workers N`: concurrent `op item get` workers for `--deep` (defaults to `8`).
- Exit code `0` means clean, exit code `1` means at least one of these six finding classes matched, and exit code `2` means `op` CLI execution or JSON parsing failed:
  1. `duplicate_title`: items sharing a normalized base title and account.
  2. `duplicate_domain_account`: `LOGIN` items sharing a normalized host and account (including bare handles vs `handle@domain` emails).
  3. `standalone_secret`: non-`LOGIN` items whose host or base title matches a parent `LOGIN` item (such as `Cloudflare API Key` beside `Cloudflare`).
  4. `secret_in_url`: `website` URLs carrying query, fragment, or userinfo credentials.
  5. `duplicate_field_label` (`--deep`): repeated field labels inside one item.
  6. `duplicate_secret_value` (`--deep`): non-password concealed fields sharing an identical `sha12` digest.

Visibility boundary: a read-only Service Account cannot list `Personal`, so also check All Vaults in the `1Password` app before adding a login that may already live there.

## Zero-leak verification pattern

Compare stored values against source files using truncated SHA-256 digests (`sha12`) instead of printing values:

```python
import hashlib
import json
import subprocess


def sha12(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()[:12]


raw = subprocess.check_output(
    ["op", "item", "get", "--vault", "agent-vault", "ITEM_ID", "--format", "json"],
    text=True,
)
for field in json.loads(raw).get("fields", []):
    val = field.get("value") or ""
    if field.get("label"):
        print(f"{field['label']} ({field.get('type')}): len={len(val)} sha12={sha12(val)}")
```

## Preserving newlines in multi-line JSON and PEM keys

1Password Web's `Password` (concealed) inputs use single-line `<input>` elements, while JSON service account files and PEM keys often contain newlines:

- For JSON service accounts (`service-account.json`), compact via `json.dumps(data, separators=(",", ":"))` before storing. Single-line JSON remains valid JSON and preserves `\n` inside `private_key` verbatim through `<input>`.
- For `.p8` PEM keys stored in `.env` files with literal `\n` escapes, verify the stored string has no raw `\n` before using a concealed field, or use a multi-line `Text` field when raw newlines must stay intact.

## Enrolling TOTP with read-only Service Accounts

1. **Never overwrite unknown authenticators**: if an account already shows an active secret not stored in 1Password (such as GitHub `Authenticator app: Configured` or Google `Change authenticator app`), stop and get explicit user approval before replacing it.
2. **Save and verify before clicking site Verify**: read the 32-char Base32 setup key strictly into Python memory, save it to the target `agent-vault` item first, poll `op item get <id> --vault agent-vault --otp` until it returns 6 digits matching local RFC 6238 calculation, and only then submit that live code to finish site setup.
3. **Assert target item in the browser extension popup**: when saving through 1Password's `"Save one-time password?"` popup in Chrome, select the exact `agent-vault` item (`Google (<email>)`), assert its radio shows checked (`checked=true`) and any default `Personal` row shows unchecked (`checked=false`), and only then click `Save`.

## Safe 1Password Web UI automation notes

Read-only Service Accounts (`op`) cannot create or edit items in 1Password without write grants, so interactive browser automation on `my.1password.com/app#/` via an already unlocked user tab is safer than elevating agent tokens:

1. Never close or navigate away from the user's unlocked `my.1password.com` tab. Unlocked vault keys live in that tab's memory, so opening a new tab hits the lock screen.
2. Inject secret values using React's native `HTMLInputElement.prototype` or `HTMLTextAreaElement.prototype` `value` setter plus `input` and `change` events over `stdin`, never via inline shell arguments.
3. Use real UI controls for `Edit` on standard fields and `"sign in with"` links, then immediately verify `op item get` digests, WebAuthn passkeys, and cross-vault SSO links (`Missing Item` appears whenever an identity item changes UUID on Move). 1Password Web's `Edit` -> `add more` menu mounts `.backdrop--Menu_*` overlays that intercept menu-item clicks (`One-Time Password`), so use the 1Password extension popup for TOTP enrollment instead.
4. Keep `.env` cleanup auditable: verify `.gitignore` excludes modified `.env` files before staging or committing nearby changes.
