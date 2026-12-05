#!/usr/bin/env node
/**
 * Zoom App Marketplace functional and security review readiness checks.
 * Shares core HTTP, repository, and privacy checks with zero external dependencies.
 */

import { makeFinding } from "./checks/common.mjs";
import { auditLinks, auditMarketplaceLinks, auditUrl } from "./checks/http.mjs";
import { auditPrivacyDoc } from "./checks/privacy.mjs";
import { auditRepo } from "./checks/repo.mjs";
import { executeAudit, runAuditCli } from "./checks/runner.mjs";

export { auditLinks, auditMarketplaceLinks, auditUrl, auditRepo, auditPrivacyDoc };

const ZOOM_VALUE_FLAGS = {
  "--privacy-url": "privacyUrl",
  "--terms-url": "termsUrl",
  "--support-url": "supportUrl",
  "--docs-url": "docsUrl",
};

function manualChecks() {
  return [
    makeFinding(
      "manual-zoom-domain",
      "manual",
      "MANUAL",
      "none",
      "Zoom root domain ownership verification",
      "Verify root domain ownership in Zoom Build Flow (Publish) using DNS TXT or /zoomverify/verifyzoom.html.",
    ),
    makeFinding(
      "manual-zoom-technical-design",
      "manual",
      "MANUAL",
      "none",
      "Zoom Technical Design questionnaire",
      "Complete Overview (5/5) and Security (3/3) in Build Flow with an architecture diagram, honest SSDLC/SAST/DAST/pentest answers, and accurate webhook verification status.",
    ),
    makeFinding(
      "manual-zoom-reviewer-steps",
      "manual",
      "MANUAL",
      "none",
      "Zoom Marketplace reviewer reproduction steps",
      "Provide numbered test instructions, a free sign-in or test account path, Production OAuth credentials deployed live, and a regenerated Authorization URL before clicking Submit.",
    ),
  ];
}

/** Run HTTP, marketplace-link, repository, Zoom privacy, and manual review checks. */
export async function runZoomAudit(opts) {
  return executeAudit({
    tool: "zoom-audit",
    privacyProfile: "zoom",
    defaultFailOn: "medium",
    opts,
    extraHttpTasks: [auditMarketplaceLinks(opts.urls?.[0] || "", opts)],
    manualChecks,
  });
}

runAuditCli({
  toolName: "zoom-audit",
  heading: "# Zoom App Marketplace readiness report",
  entryUrl: import.meta.url,
  extraValueFlags: ZOOM_VALUE_FLAGS,
  targetKeys: Object.values(ZOOM_VALUE_FLAGS),
  defaultFailOn: "medium",
  usage:
    "Usage: zoom-audit.mjs [--url <https://...>] [--privacy-url <url>] [--terms-url <url>] [--support-url <url>] [--docs-url <url>] [--repo <dir>] [--privacy-doc <file>] [--format json|markdown|text] [--fail-on high|medium|low|none] [--skip-vuln]\n",
  runAudit: runZoomAudit,
});
