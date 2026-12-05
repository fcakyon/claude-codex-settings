---
name: zoom-app-publish
description: This skill should be used when the user asks to "publish a Zoom app", "submit Zoom Marketplace app", "debug Zoom OAuth login error for external users", "prepare Zoom Technical Design", "verify Zoom domain", or "switch Zoom Development to Production credentials".
---

# Publish and troubleshoot a Zoom Marketplace app

Prepare, audit, and submit a user-managed Zoom App Marketplace OAuth app without hitting common external-login failures, missing legal-page checks, or secret leaks.

## Diagnose external login failures first

When an external Zoom user clicks sign-in/connect, logs into Zoom, and hits a Zoom error page before your `/oauth/zoom/callback` receives any traffic:

1. **Check app publication state**: Unapproved `Draft` (`CREATED`, `everPublished: false`) apps using **Development** (`privateClient`) credentials only allow users inside the developer's own Zoom account. External accounts fail at Zoom before redirect.
2. **Compare credential client hashes**: Check which `ZOOM_CLIENT_ID` your server holds (compare 12-char SHA-256 prefixes, never print raw secrets) against Zoom Build Flow's **Development** vs **Production** Client ID.
3. **Check Production redirect configuration**: Confirm **Production OAuth Redirect URL** and **OAuth Allow Lists** both include the exact HTTPS callback URL (`https://app.example.com/api/oauth/zoom/callback`).
4. **Choose test vs release path**: External testers can authorize before full Marketplace approval only via **Beta Test -> Share outside your account -> Request to Share** (once approved by Zoom) or after full Production submission approval.

## Public legal and guide requirements

Before filling **App Listing -> Link & support**, deploy and verify HTTP `200 OK` over HTTPS on:

- **Top-level legal and support routes** alongside privacy:
  - Privacy Policy: `/privacy/`
  - Terms of Use: `/terms/`
  - Support: `/support/`
- **Dedicated Zoom integration guide** on your domain (for example `/docs/zoom/`) covering:
  - Prerequisites (account requirements and optional Zoom Calendar Service)
  - **Add**: exact UI button names and requested OAuth scopes (marking optional scopes clearly)
  - **Use**: how each feature works from the user's perspective
  - **Remove**: both disconnecting inside your app (and deleting stored tokens) and revoking under Zoom App Marketplace **Manage -> Added Apps -> Remove**
- **Data subject rights in Privacy Policy**: State how users can access, export, correct, restrict, or delete their data so you can truthfully check the **Data subject rights** attestation under Privacy URL.

Zoom runs its own Marketplace Operations functional and security review rather than Google CASA. Run the Zoom readiness CLI before touching the submission form:

```bash
node <plugin-root>/scripts/zoom-audit.mjs \
  --url https://app.example.com \
  --docs-url https://app.example.com/docs/zoom/ \
  --repo /path/to/repo \
  --privacy-doc docs/privacy.md \
  --markdown
```

- `zoom-audit.mjs` defaults `--fail-on` to `medium` so unreachable legal/support routes or missing data subject rights disclosures fail non-zero (`--fail-on high|medium|low|none` overrides this).
- Override inferred `/privacy/`, `/terms/`, or `/support/` paths with `--privacy-url`, `--terms-url`, or `--support-url` when hosted on separate URLs, and pass `--skip-vuln` only for offline test runs.

## Build Flow checklist (`?mode=prod`)

### 1. Basic Information & Scopes

- Fill **Developer contact information** (Name, Email, Role) and **Production OAuth Redirect URL** / **OAuth Allow Lists**.
- Keep only the minimal required and optional scopes your backend actually calls.
- Fill **Scope description** documenting what each scope accesses and how tokens are protected at rest (for example AES-256-GCM encryption, never returned to browsers, deleted on disconnect).

### 2. App Listing

- **Icons**: Upload `1:1` PNG/JPG icons (`>= 160x160`, `512x512` recommended). In the crop modal, use **Apply this app icon to dark mode** when both modes share the mark.
- **Gallery**: Upload `1200x780` PNG/JPG screenshots sequentially (wait for async save between files). Keep cover banners optional if they would clip icons or text.
- **Descriptions & metadata**: Write factual Short (`<= 150` chars) and Long (`<= 2000` chars) descriptions with concrete features (avoid superlatives like "most secure"). Set **Adding your app** (**From your site** direct landing URL or **From Marketplace**), other marketplace listings, up to 3 categories, and Industry vertical.
- **EU & discoverability**: Provide EU DSA trader/bank verification documents if targeting the EU, or uncheck **Available in the EU** and confirm the opt-out prompt. Select **Unlisted** if users should only authorize directly from your app rather than browsing a public directory listing.
- **Link & support**: Enter your verified live `/privacy/`, check the data subject rights box, then `/terms/`, `/support/`, `/docs/zoom/`, and optional Configure URL.

### 3. Technical Design (Overview & Security)

- **Overview (`5/5`)**: Summarize your backend, TLS 1.2+ edge, OAuth PKCE/state/nonce validation, exact Zoom REST endpoints called, and upload a clean `PNG` or `PDF` Architecture Diagram. Answer **SSDLC**, **SAST/DAST**, and **3rd-Party Penetration Testing** honestly (`No` unless you hold verifiable reports to upload).
- **Security (`3/3`)**: Confirm TLS 1.2+ only (`Yes`), state Webhook signature verification accurately (`No` if no deauthorization/webhook handler is active yet), and detail encrypted at-rest token storage, access isolation, and deletion on disconnect/account deletion.

## Verify domain, rotate secrets, and submit

1. **Regenerate Beta Test URL**: On **Beta test**, click **Regenerate** whenever OAuth URLs or scopes changed.
2. **Verify root domain**: On **Publish**, click **Verify** beside your root domain and complete either DNS TXT verification or the `/zoomverify/verifyzoom.html` file check.
3. **Rotate credentials without leaking secrets**: Switch server env (`ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET`) and any local mode-`600` `.env` file from Development (`privateClient`) to Production (`publicClient`) before submitting, because reviewers test your live app using the Production client. Never echo, log, or print raw Client Secrets in terminal output, browser evaluations, or transcripts, and verify updates using SHA-256 prefixes of `ZOOM_CLIENT_ID` only.
4. **Reviewer instructions & submit**: Under **Publish**, write numbered reproduction steps with an isolated test login (or free sign-in path plus test credentials), choose **Activate my app immediately after it is approved**, check both Marketplace developer agreement boxes, and click **Submit**.
