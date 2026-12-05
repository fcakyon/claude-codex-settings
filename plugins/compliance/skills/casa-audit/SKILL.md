---
name: casa-audit
description: This skill should be used when user asks to "run CASA audit", "audit security for Google OAuth", "prepare for CASA AL1", "respond to a CASA assignment", "prepare for CASA Tier 2", "check Limited Use privacy policy", "audit web app security headers", or "set up weekly vulnerability and ZAP CI".
---

# CASA AL1 readiness (formerly Tier 2)

Run deterministic HTTP, repository, dependency, secret-hygiene, and Google Limited Use privacy checks against any OAuth web application before submitting for Google Trust & Safety restricted-scope verification or preparing evidence for an assigned CASA assessment.

## After Google assigns CASA

1. Record the Cloud project ID and project number, requested restricted scopes, assigned assurance level, due date and reply instructions. Use the notice and the project's Verification Center to fill gaps. [Google security assessment](https://support.google.com/cloud/answer/13465431)
2. Select an ADA-authorized CASA lab. Share the notice and confirm the price, timeline, retests and which OAuth clients, restricted scopes and data flows the written quote covers, including planned additions. The lab validates security and Google approves scopes. Check the Verification Center before enabling each integration. [ADA assessment process and authorized assessors](https://appdefensealliance.dev/casa/casa-start)
3. Agree on the components that handle restricted data, the test environment, and how the lab can sign in with an isolated test account. Confirm which data-flow diagram, questionnaire, source or scan reports the lab needs before preparing uploads. A weekly passive scan covers only the routes it reaches.
4. Track each lab finding through remediation and retest or an accepted explanation. Obtain the Letter of Validation (LOV), reply directly to the original verification email when requested, and check the Verification Center for Google's decision.
5. Record the letter's effective date. Annual reassessment is due 12 months from that date. [Google annual recertification](https://support.google.com/cloud/answer/13463816)

## Technical preparation

1. **Run the reusable CLI audit** from any repo or against any live HTTPS endpoint:
   ```bash
   node <plugin-root>/scripts/casa-audit.mjs \
     --url https://app.example.com \
     --repo /path/to/repo \
     --privacy-doc docs/privacy.md \
     --markdown
   ```
   - Use `--profile zoom` (or `--profile all`) to also verify Zoom Marketplace public legal/support URLs (`/privacy/`, `/terms/`, `/support/`, optional `--docs-url`) and data subject rights disclosures. Add `--privacy-url`, `--terms-url`, or `--support-url` to check explicit URLs.
   - Use `--format json` (`--json`) for CI artifacts or `--fail-on high|medium|low|none` (default `high`). The JSON `passed` field records the CI threshold outcome. Read `failedBySeverity` for failed checks and `findings` for warnings and manual evidence.
   - Use `--skip-vuln` only during offline unit runs. Keep dependency scanning enabled in real audits so `govulncheck` and `npm audit --omit=dev` run automatically. Use the Go toolchain that built the production binary. Audit Python dependencies separately. Sensitive file checks use HEAD only. The report lists their HTTP statuses for manual verification of GET access in the server configuration.
   - Never print secret values, API keys, cookies, or `.env` contents when reporting findings.
2. **Triage automated findings by severity**:
   - **High**: plaintext HTTP served without TLS redirect, missing `Strict-Transport-Security`, insecure `Set-Cookie` flags, arbitrary `Origin` reflection or credentialed wildcard CORS, confirmed exposure of configuration or database files, tracked secrets, or confirmed vulnerable Go/npm packages.
   - **Medium**: missing `Content-Security-Policy`, clickjacking protection (`X-Frame-Options` / `frame-ancestors`), `X-Content-Type-Options: nosniff`, `Referrer-Policy`, missing token encryption at rest, root container `USER` in `Dockerfile`, or missing Google Limited Use privacy disclosures.
   - **Low / Info**: missing `Permissions-Policy` or versioned edge `Server` banners.
3. **Remediate before submitting to Google Cloud Console**:
   - Fix all **High** and **Medium** controls cleanly, re-run `casa-audit.mjs`, and verify zero High/Medium failures.
   - Do not enable unapproved restricted scopes on a verified OAuth client until hardening, demo video, and CASA readiness are complete.
4. **Add recurring weekly security CI** (OWASP ZAP baseline DAST + `govulncheck` + `npm audit`) using the templates in [CI integration](references/ci-integration.md).

## References

- [Google Drive checks](references/google-drive.md) for per-file access, restricted search and scope assertions.
- [Google OAuth verification demo](../google-oauth-verification-demo/SKILL.md) for consent recordings and reviewer access.
- [Zoom App Marketplace review](../zoom-app-publish/SKILL.md) for Zoom Build Flow, domain verification, credential rotation, and Technical Design readiness.
- [CASA AL1 readiness checklist](references/casa-tier2-checklist.md): technical checks and evidence to verify manually.
- [Google OAuth & Limited Use](references/google-oauth-limited-use.md): restricted-scope review, Limited Use disclosures, and assessment sequencing.
- [CI integration](references/ci-integration.md): weekly scheduled workflows for OpenShip Actions and GitHub Actions (`govulncheck`, `npm audit`, `casa-audit.mjs`, and OWASP ZAP baseline).
