---
name: app-auth
description: This skill should be used when the user asks to build, design, add, refactor or fix "login", "auth", "authentication", "social login", "sign in", "signup", "password recovery", "remember last login", "switch accounts", or a "reusable login component", including Google, GitHub, Apple, Hugging Face and PocketBase auth. Use the shared login design, bundled SVG logos, same-tab social sign-in, remembered profiles and email forms, with framework-neutral TypeScript contracts, React components and a Vite demo. Native and TV flows remain integration contracts.
---

# App authentication

Use full-page, same-tab social login by default and offer the last successfully used profile, saved after every verified login unless the product needs an opt-in checkbox. Google and the browser decide whether account selection or reauthentication is required. Do not promise silent login or call a flow fastest without measurements.

1. Inspect login, signup, email verification, recovery, session, logout, account linking and authorization. Identify the selected action, locales, design system and registered Google callback.
2. Read [integration](references/integration.md). For React 19.2+, adapt [GoogleSignIn.tsx](assets/GoogleSignIn.tsx) and its [styles](assets/google-sign-in.css). Use the optional [AuthPanel](assets/AuthPanel.tsx) with [panel styles](assets/auth-panel.css) for a minimal auth shell. Other frameworks should implement the same contract using their own lifecycle primitives.
3. Use [login.ts](assets/login.ts) for framework-independent navigation and last-login profile storage. React hosts can wrap their existing forms in [RememberedLogin](assets/RememberedLogin.tsx). Run `npm run dev` in the plugin directory for the Vite demo. Its provider and email flows are simulations.
4. For PocketBase apps, map enabled auth methods with [pocketbase.ts](assets/pocketbase.ts) and read the optional PocketBase section in the integration contract. Native token-link recovery, OTP, MFA and app session ownership remain explicit host responsibilities.
5. For email/password flows, adapt [EmailAuth.tsx](assets/EmailAuth.tsx) and [email styles](assets/email-auth.css). Read the email adapter section in the integration contract. Use [email-design](../email-design/SKILL.md) for messages sent by those flows.
6. Use GoogleSignIn with `label`, `redirectEndpoint` and `returnTo` for full-page login without GIS. The old credential adapter remains available for existing popup integrations. A saved email may be a provider hint only. The provider still verifies identity. “Sign in with another profile” opens all configured methods and uses `prompt=select_account` without a hint.
7. Resolve return navigation in the auth owner using `pendingReturnTo` and `oauthErrorReason` in [login.ts](assets/login.ts) (plus optional `onSelect` on [SocialSignIn.tsx](assets/SocialSignIn.tsx)) so unsafe external origins, `//`, and `\` are rejected and cancelled or expired OAuth redirects surface localized feedback. Both paths must use the same account/session policy, then resume the action once. Only the backend verifies identity and authorizes access.
8. Gate `Session/profile` and SSR session reads on the session cookie before hitting backend/database APIs, use PKCE `S256` with `600–900s` `HttpOnly` `SameSite=Lax` state cookies (`Cache-Control: no-store`), clear the state cookie once on every outcome (success, mismatch, expiry, cancellation), recover callback failures with `3xx` redirects to the localized UI instead of raw `401` JSON, allow all supported locale prefixes in `returnTo`, and verify the live endpoints without credentials using `node scripts/check-oauth.mjs --start <url> --callback <url> --origin <origin> --locales en,tr,ar`.
9. Whenever creating or deploying Google sign-in for a web app, configure Google Auth Platform **Branding** (App name, square `>= 120x120` App logo, live `<PUBLIC_URL>` homepage naming the app, live `<PUBLIC_URL>/privacy`, and Search Console verified root authorized domain under the same Google account), switch **Audience** from `Testing` to **In production**, and **submit Branding Verification in Verification Center by default** as soon as the homepage and `/privacy` are live. Google hides the custom App name and logo and displays `"Sign in to <root-domain>"` for unverified External apps, and sign-in apps requesting only non-sensitive `openid`, `email`, and `profile` scopes need only Branding Verification (no CASA security assessment and no demo video).
10. Run the applicable [journeys](references/journeys.md) through the project's existing QA harness. Keep fixture results, real Google evidence and deployed behavior distinct.
11. Record the app commit, runtime versions and actual evidence in its existing tracked guidance. Change the shared recipe only when new evidence changes a shared rule.

The app owns script loading, public client configuration, sessions, error reporting and navigation. The component owns rendering, pending/error UI and cancelling its credential operation when the auth surface closes.

For architecture standardization, read [backend standard](references/backend-standard.md). It is a proposed target, not an implemented Go dependency or completed migration.

For web/native/TV clients or another social provider, read [platforms and providers](references/platforms.md). Use one identity store and revocation model per product across its clients. Keep browser cookies and native secure-storage transport distinct.

## Curation

Read [provenance](references/provenance.md) before claiming production coverage. Distinguish a shipped reference, a tested extraction and a pending app integration. Add future components as focused skills with code, integration contracts and behavior tests when an actual app supplies the evidence. Do not add empty catalogs or treat a component PR as permission to deploy another app.
