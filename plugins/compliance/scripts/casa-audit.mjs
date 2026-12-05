#!/usr/bin/env node
/**
 * CASA AL1 (formerly Tier 2) readiness checks.
 * Designed to run against any web/OAuth repository and/or public HTTPS URL with zero external dependencies.
 */

import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { SEVERITY_RANK, makeFinding } from "./checks/common.mjs";
import { auditMarketplaceLinks, auditUrl } from "./checks/http.mjs";
import { auditRepo } from "./checks/repo.mjs";
import { auditPrivacyDoc } from "./checks/privacy.mjs";

export { auditMarketplaceLinks, auditUrl, auditRepo, auditPrivacyDoc };

const PROFILES = new Set(["google", "zoom", "all"]);
const MARKETPLACE_URL_KEYS = ["privacyUrl", "termsUrl", "supportUrl", "docsUrl"];
const VALUE_FLAGS = {
  "--repo": "repo",
  "--privacy-doc": "privacyDoc",
  "--profile": "profile",
  "--privacy-url": "privacyUrl",
  "--terms-url": "termsUrl",
  "--support-url": "supportUrl",
  "--docs-url": "docsUrl",
  "--format": "format",
  "--fail-on": "failOn",
};

function hasMarketplaceUrls(opts) {
  return MARKETPLACE_URL_KEYS.some((key) => Boolean(opts[key]));
}

function parseArgs(argv) {
  const opts = {
    urls: [],
    repo: "",
    privacyDoc: "",
    profile: "google",
    privacyUrl: "",
    termsUrl: "",
    supportUrl: "",
    docsUrl: "",
    format: "text",
    failOn: "high",
    skipVuln: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--url" && argv[i + 1]) opts.urls.push(argv[++i]);
    else if (VALUE_FLAGS[arg] && argv[i + 1]) opts[VALUE_FLAGS[arg]] = argv[++i];
    else if (arg === "--json") opts.format = "json";
    else if (arg === "--markdown") opts.format = "markdown";
    else if (arg === "--skip-vuln") opts.skipVuln = true;
    else if (arg === "-h" || arg === "--help") opts.help = true;
    else throw new Error(`Unknown or incomplete argument: ${arg}`);
  }
  if (!PROFILES.has(opts.profile)) {
    throw new Error(`Invalid --profile value "${opts.profile}". Expected google|zoom|all.`);
  }
  if (!Object.hasOwn(SEVERITY_RANK, opts.failOn)) {
    throw new Error(`Invalid --fail-on value "${opts.failOn}". Expected high|medium|low|none.`);
  }
  if (!opts.urls.length && !opts.repo && !opts.privacyDoc && !hasMarketplaceUrls(opts)) {
    opts.repo = process.cwd();
  }
  return opts;
}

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

/** Run the selected HTTP, marketplace-link, repository, and privacy checks and summarize pass/fail counts. */
export async function runCasaAudit(opts) {
  const profile = opts.profile || "google";
  const httpTasks = (opts.urls || []).map((url) => auditUrl(url));
  if (profile === "zoom" || profile === "all" || hasMarketplaceUrls(opts)) {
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
    findings.push(...auditPrivacyDoc(opts.privacyDoc, { repoDir: opts.repo, profile }));
  }
  findings.push(...manualChecks());

  const counts = { pass: 0, warn: 0, fail: 0, skip: 0, manual: 0 };
  const threshold = SEVERITY_RANK[opts.failOn || "high"];
  const failedBySeverity = { high: 0, medium: 0, low: 0 };
  let passed = true;
  for (const f of findings) {
    counts[f.status.toLowerCase()] = (counts[f.status.toLowerCase()] || 0) + 1;
    if (f.status === "FAIL") {
      failedBySeverity[f.severity]++;
      if (threshold > 0 && SEVERITY_RANK[f.severity] >= threshold) passed = false;
    }
  }
  return {
    tool: "casa-audit",
    failOn: opts.failOn || "high",
    passed,
    failedBySeverity,
    counts,
    findings,
  };
}

function reportSummary(report) {
  const failures = Object.entries(report.failedBySeverity)
    .filter(([, count]) => count > 0)
    .map(([severity, count]) => `${count} ${severity}`);
  const threshold = report.failOn === "none"
    ? "CI failure threshold disabled"
    : `CI failure threshold (${report.failOn}): ${report.passed ? "clear" : "reached"}`;
  return `Failed checks: ${failures.join(", ") || "0"}. ${threshold}.`;
}

function formatMarkdown(report) {
  const lines = [
    "# CASA readiness report",
    "",
    reportSummary(report),
    `- **Counts**: PASS=${report.counts.pass}, WARN=${report.counts.warn}, FAIL=${report.counts.fail}, SKIP=${report.counts.skip}, MANUAL=${report.counts.manual}`,
    "",
    "| Status | Severity | Check | Detail |",
    "| --- | --- | --- | --- |",
  ];
  for (const f of report.findings) {
    const cleanDetail = String(f.detail || "").replaceAll("|", "\\|").replaceAll("\n", " ");
    lines.push(`| ${f.status} | ${f.severity} | ${f.title} (\`${f.id}\`) | ${cleanDetail} |`);
  }
  return lines.join("\n") + "\n";
}

function formatText(report) {
  const lines = report.findings.map((f) => `[${f.status}${f.severity !== "none" ? `/${f.severity}` : ""}] ${f.id}: ${f.title} — ${f.detail}`);
  lines.unshift(reportSummary(report));
  lines.push(`Summary: pass=${report.counts.pass} warn=${report.counts.warn} fail=${report.counts.fail} skip=${report.counts.skip} manual=${report.counts.manual}`);
  return lines.join("\n") + "\n";
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    process.stdout.write(
      "Usage: casa-audit.mjs [--profile google|zoom|all] [--url <https://...>] [--privacy-url <url>] [--terms-url <url>] [--support-url <url>] [--docs-url <url>] [--repo <dir>] [--privacy-doc <file>] [--format json|markdown|text] [--fail-on high|medium|low|none] [--skip-vuln]\n",
    );
    return;
  }
  const report = await runCasaAudit(opts);
  if (opts.format === "json") process.stdout.write(JSON.stringify(report, null, 2) + "\n");
  else if (opts.format === "markdown") process.stdout.write(formatMarkdown(report));
  else process.stdout.write(formatText(report));
  process.exitCode = report.passed ? 0 : 1;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    process.stderr.write(`casa-audit error: ${err.message}\n`);
    process.exitCode = 2;
  });
}
