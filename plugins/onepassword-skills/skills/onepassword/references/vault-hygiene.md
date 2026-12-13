# Vault hygiene and verification

Checklist for unifying, migrating, and verifying secrets cleanly across `.env` files and 1Password `agent-vault`.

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

## Safe 1Password Web UI automation notes

Read-only Service Accounts (`op`) cannot create or edit items in 1Password without write grants, so interactive browser automation on `my.1password.com/app#/` via an already unlocked user tab is safer than elevating agent tokens:

1. Never close or navigate away from the user's unlocked `my.1password.com` tab. Unlocked vault keys live in that tab's memory, so opening a new tab hits the lock screen.
2. Inject secret values using React's native `HTMLInputElement.prototype` or `HTMLTextAreaElement.prototype` `value` setter plus `input` and `change` events over `stdin`, never via inline shell arguments.
3. Click real UI controls rather than calling synthetic DOM `.click()` handlers, and immediately verify `op item get` digests, WebAuthn passkeys, and `"sign in with"` targets after every Move or Edit.
4. Keep `.env` cleanup auditable: verify `.gitignore` excludes modified `.env` files before staging or committing nearby changes.
