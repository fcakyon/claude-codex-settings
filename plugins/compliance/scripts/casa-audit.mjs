#!/usr/bin/env node
/**
 * CASA AL1 (formerly Tier 2) readiness checks for Google OAuth web apps.
 * Designed to run against any web/OAuth repository and/or public HTTPS URL with zero external dependencies.
 */

import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { makeFinding } from "./checks/common.mjs";
import { auditUrl } from "./checks/http.mjs";
import { auditRepo } from "./checks/repo.mjs";
import { auditPrivacyDoc } from "./checks/privacy.mjs";
import { buildReport, runAuditCli } from "./checks/runner.mjs";

export { auditUrl, auditRepo, auditPrivacyDoc };

function manualChecks() {
  return [
    makeFinding(
      "manual-casa-lab",
      "manual",
      "MANUAL",
      "none",
      "Authorized CASA lab assessment",
      "Follow the assigned assurance level and deadline in the Google notice. Obtain the lab's Letter of Validation and follow the notice's reply instructions.",
    ),
    makeFinding(
      "manual-demo-video",
      "manual",
      "MANUAL",
      "none",
      "OAuth consent and feature demo video",
      "Record unlisted demo showing client_id on consent screen, requested scopes, end-user flow, and disconnect/revocation.",
    ),
    makeFinding(
      "manual-reviewer-account",
      "manual",
      "MANUAL",
      "none",
      "Google Trust & Safety test account instructions",
      "Verify reviewer login path uses an isolated test allowlist/demo account before submitting Cloud Console review.",
    ),
  ];
}

/** Run HTTP, repository, Google Limited Use privacy, and CASA manual readiness checks. */
export async function runCasaAudit(opts) {
  const findings = (await Promise.all((opts.urls || []).map((url) => auditUrl(url)))).flat();
  if (opts.repo) {
    findings.push(...auditRepo(opts.repo, { skipVuln: Boolean(opts.skipVuln) }));
  }
  if (opts.privacyDoc || opts.repo) {
    findings.push(...auditPrivacyDoc(opts.privacyDoc, { repoDir: opts.repo, profile: "google" }));
  }
  findings.push(...manualChecks());

  return buildReport({
    tool: "casa-audit",
    failOn: opts.failOn || "high",
    findings,
  });
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runAuditCli({
    toolName: "casa-audit",
    heading: "# CASA readiness report",
    usage:
      "Usage: casa-audit.mjs [--url <https://...>] [--repo <dir>] [--privacy-doc <file>] [--format json|markdown|text] [--fail-on high|medium|low|none] [--skip-vuln]\n",
    runAudit: runCasaAudit,
  });
}
