#!/usr/bin/env node
/**
 * Zoom App Marketplace functional and security review readiness checks.
 * Shares core HTTP, repository, and privacy checks with zero external dependencies.
 */

import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { makeFinding } from "./checks/common.mjs";
import { auditMarketplaceLinks, auditUrl } from "./checks/http.mjs";
import { auditRepo } from "./checks/repo.mjs";
import { auditPrivacyDoc } from "./checks/privacy.mjs";
import { buildReport, runAuditCli } from "./checks/runner.mjs";

export { auditMarketplaceLinks, auditUrl, auditRepo, auditPrivacyDoc };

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
  const httpTasks = (opts.urls || []).map((url) => auditUrl(url));
  const hasExplicitLinks = Boolean(opts.privacyUrl || opts.termsUrl || opts.supportUrl || opts.docsUrl);
  if ((opts.urls && opts.urls.length > 0) || hasExplicitLinks) {
    httpTasks.push(
      auditMarketplaceLinks(opts.urls?.[0] || "", {
        privacyUrl: opts.privacyUrl,
        termsUrl: opts.termsUrl,
        supportUrl: opts.supportUrl,
        docsUrl: opts.docsUrl,
      }),
    );
  }

  const findings = (await Promise.all(httpTasks)).flat();
  if (opts.repo) {
    findings.push(...auditRepo(opts.repo, { skipVuln: Boolean(opts.skipVuln) }));
  }
  if (opts.privacyDoc || opts.repo) {
    findings.push(...auditPrivacyDoc(opts.privacyDoc, { repoDir: opts.repo, profile: "zoom" }));
  }
  findings.push(...manualChecks());

  return buildReport({
    tool: "zoom-audit",
    failOn: opts.failOn || "high",
    findings,
  });
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runAuditCli({
    toolName: "zoom-audit",
    heading: "# Zoom App Marketplace readiness report",
    extraValueFlags: ZOOM_VALUE_FLAGS,
    usage:
      "Usage: zoom-audit.mjs [--url <https://...>] [--privacy-url <url>] [--terms-url <url>] [--support-url <url>] [--docs-url <url>] [--repo <dir>] [--privacy-doc <file>] [--format json|markdown|text] [--fail-on high|medium|low|none] [--skip-vuln]\n",
    runAudit: runZoomAudit,
  });
}
