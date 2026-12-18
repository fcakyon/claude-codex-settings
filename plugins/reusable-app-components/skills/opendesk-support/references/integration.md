# Widget integration

## Signed identity

Create a same-origin endpoint such as `/api/support/identity`. Authenticate it with the app's existing server session. Guests return `204`. Signed-in users return only:

```json
{
  "user_id": "verified-account-id",
  "user_hash": "hex-hmac-sha256",
  "name": "Display name",
  "email": "verified@example.com"
}
```

Compute `createHmac('sha256', widgetSecret).update(user.id).digest('hex')` on the server. The secret belongs to that widget. Never sign a caller-supplied user ID, trust an email from the browser, or expose the secret. Return `Cache-Control: private, no-store`. Authentication outages must not silently become a different signed-in identity.

Verified sessions (`user_hash` valid for `user_id`) also support three optional attributes:

- `company: { "id": "<company-external-id>" }`: links the contact to the existing workspace company with that `external_id`. The `user_hash` signs `user_id` alone, so on its own an unknown ID links nothing. The server creates the company and sets its `widget_` fields only when the page also sends `company_hash` (hex HMAC-SHA256 of `user_id + "\n" + company.id` with the widget secret, computed on the server). An existing company's name and domain are never changed from the widget.
- `fields`: sets contact custom fields whose key starts with `widget_` (for example `widget_plan`). Keys without that prefix, `user` fields, and mismatched values are ignored.
- `avatar_url`: an HTTPS image URL fetched server-side (`avatar_source: "widget"`) unless an agent uploaded a picture.

Anonymous or unverified sessions ignore `company`, `fields`, and `avatar_url`. Keep sensitive content, access tokens and private account metadata out of identity and chat context. The SDK also sends the current page URL, so inspect query parameters as well as the message payload.

## Visitor email verification

`POST /v1/widget/session` reports `verification: { status: "verified" | "unverified" | "none", email, sent_at, resend_at }`. Entering an email inside the widget keeps the unverified address isolated on a visitor contact (`custom.widget_email`) without exposing any existing contact's tickets until confirmed.

- `POST /v1/widget/verification` sends a localized brand confirmation link to the unverified visitor.
- `POST /v1/public/chat-verification` (`{ token }`) checks the confirmation link without mutating state so mail scanners do not confirm links early.
- `POST /v1/public/chat-verification/confirm` (`{ token }`) returns `status: "verified"` and sets `Contact.verification` (`via: "email"`). If another contact already owns that primary or extra address, the duplicate visitor contact merges into the oldest matching contact (skipped when block states or `external_id` values conflict), revokes the unverified browser's sessions, and emits `contact.verified` (`merged: true`) so the widget restarts as a new visitor without reading the merged contact's history.

## React adapter

Copy both assets together. Mount one owner in the app shell:

```tsx
<OpenDeskSupport
  url={support.url}
  widgetKey={support.widgetKey}
  identityUrl="/api/support/identity"
  accountKey={user?.id ?? null}
  language={locale}
  hidden={isPrivateRoute}
/>
```

Derive `accountKey`, `language` and `hidden` from the app's actual auth and router state. An app with locale-prefixed API routes must provide its current identity URL. Adapt the framework-neutral `supportWidget` function for non-React apps.

The adapter loads `${url}/widget/v1.js` with `data-key` and `data-lang` and serializes SDK replacement. `OpenDeskSupport` passes `accountKey` inside `context` and skips duplicate initial syncs across mount effects. Guest sessions (`!accountKey`) skip `/api/support/identity` on initial mount and `window.focus`, mounting `{}` directly to avoid guest identity polling on public pages. Signed-in sessions fetch identity once on mount and throttle `window.focus` refreshes to 30 seconds only after a check succeeds, so unmounted failures and `shutdown` resets recover immediately on the next `focus`. Clearing or destroying the adapter calls `shutdown`, removes the script tag, and resets `window.opendesk` to `undefined`. Opening the chat panel (`on('open')`) forces an identity check even for guests (`forceIdentity: true`) so cross-tab login, logout, and account switches still isolate conversations. Account changes and logout must call `shutdown` and recreate the SDK before identifying the next account. `shutdown` revokes the visitor token. Do not replace this sequence with `identify({})`.

The SDK has `open`, `close`, `toggle`, `locale`, `identify`, `update`, `ticket`, `shutdown` and `on`. When verified `user_id` stays unchanged on a mounted session, `supportWidget` calls `opendesk("update", account)` in place (also supporting `avatar_url`, `name`, `email`, `company`, and `widget_` custom fields) without restarting chat, while account changes, logouts, or unverified changes run `shutdown` and remount. The SDK has no public hide/show API. The adapter closes the panel and hides `[data-opendesk-widget]` for private routes. Review that selector when upgrading the SDK. Language updates use the native `locale` command, including RTL languages.

## Migration checks

Remove the old loader, component imports and provider-specific identity route after their OpenDesk replacements work. Update the app's privacy disclosure for self-hosted chat and the AI processor. Verify one widget and no old-provider requests on a production build.

Exercise guest → account A → account B → logout with separate conversation histories. Test a delayed identity request during logout and unmount, hidden → visible routes, focus refresh, EN/TR/AR, narrow viewports, and provider or identity failures. Reject invalid HMAC signatures and non-allowlisted origins through the real server. A foreign-workspace visitor token may create a new empty guest session rather than return an error, so assert isolation rather than a guessed status code.

The assets model the lifecycle adapter only. They do not replace app-specific server authentication, route policy or production integration checks.
