#!/usr/bin/env node
/**
 * CASA AL1 (formerly Tier 2) readiness checks for Google OAuth web apps.
 * Designed to run against any web/OAuth repository and/or public HTTPS URL with zero external dependencies.
 */

import { makeFinding } from "./checks/common.mjs";
import { auditUrl } from "./checks/http.mjs";
import { auditPrivacyDoc } from "./checks/privacy.mjs";
import { auditRepo } from "./checks/repo.mjs";
import { executeAudit, runAuditCli } from "./checks/runner.mjs";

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
  return executeAudit({
    tool: "casa-audit",
    privacyProfile: "google",
    defaultFailOn: "high",
    opts,
    manualChecks,
  });
}

runAuditCli({
  toolName: "casa-audit",
  heading: "# CASA readiness report",
  entryUrl: import.meta.url,
  defaultFailOn: "high",
  usage:
    "Usage: casa-audit.mjs [--url <https://...>] [--repo <dir>] [--privacy-doc <file>] [--format json|markdown|text] [--fail-on high|medium|low|none] [--skip-vuln]\n",
  runAudit: runCasaAudit,
});
