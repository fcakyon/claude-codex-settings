import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { SEVERITY_RANK } from "./common.mjs";
import { auditUrl } from "./http.mjs";
import { auditPrivacyDoc } from "./privacy.mjs";
import { auditRepo } from "./repo.mjs";

const BASE_VALUE_FLAGS = {
  "--repo": "repo",
  "--privacy-doc": "privacyDoc",
  "--format": "format",
  "--fail-on": "failOn",
};

/** Parse CLI arguments for a compliance audit entrypoint, accepting optional tool-specific flags. */
export function parseAuditArgs(argv, extraFlagsOrOpts = {}) {
  const hasStructuredOpts =
    extraFlagsOrOpts &&
    (Object.hasOwn(extraFlagsOrOpts, "extraValueFlags") ||
      Object.hasOwn(extraFlagsOrOpts, "targetKeys") ||
      Object.hasOwn(extraFlagsOrOpts, "defaultFailOn"));
  const extraValueFlags = hasStructuredOpts ? extraFlagsOrOpts.extraValueFlags || {} : extraFlagsOrOpts || {};
  const targetKeys = hasStructuredOpts ? extraFlagsOrOpts.targetKeys || [] : Object.values(extraValueFlags);
  const defaultFailOn = hasStructuredOpts ? extraFlagsOrOpts.defaultFailOn || "high" : "high";

  const valueFlags = { ...BASE_VALUE_FLAGS, ...extraValueFlags };
  const opts = {
    urls: [],
    repo: "",
    privacyDoc: "",
    format: "text",
    failOn: defaultFailOn,
    skipVuln: false,
    help: false,
  };
  for (const key of Object.values(extraValueFlags)) {
    if (!(key in opts)) opts[key] = "";
  }

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--url" && argv[i + 1]) opts.urls.push(argv[++i]);
    else if (valueFlags[arg] && argv[i + 1]) opts[valueFlags[arg]] = argv[++i];
    else if (arg === "--json") opts.format = "json";
    else if (arg === "--markdown") opts.format = "markdown";
    else if (arg === "--skip-vuln") opts.skipVuln = true;
    else if (arg === "-h" || arg === "--help") opts.help = true;
    else throw new Error(`Unknown or incomplete argument: ${arg}`);
  }

  if (!Object.hasOwn(SEVERITY_RANK, opts.failOn)) {
    throw new Error(`Invalid --fail-on value "${opts.failOn}". Expected high|medium|low|none.`);
  }

  const hasExtraTarget = targetKeys.some((key) => Boolean(opts[key]));
  if (!opts.urls.length && !opts.repo && !opts.privacyDoc && !hasExtraTarget) {
    opts.repo = process.cwd();
  }
  return opts;
}

/** Aggregate finding counts and compute pass/fail status against the severity threshold. */
export function buildReport({ tool, failOn = "high", findings }) {
  const counts = { pass: 0, warn: 0, fail: 0, skip: 0, manual: 0 };
  const threshold = SEVERITY_RANK[failOn];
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
    tool,
    failOn,
    passed,
    failedBySeverity,
    counts,
    findings,
  };
}

/** Execute the shared HTTP, repository, privacy, manual-check, and report pipeline for an audit entrypoint. */
export async function executeAudit({
  tool,
  privacyProfile,
  opts,
  defaultFailOn = "high",
  extraHttpTasks = [],
  manualChecks = () => [],
}) {
  const httpTasks = [...(opts.urls || []).map((url) => auditUrl(url)), ...extraHttpTasks];
  const findings = (await Promise.all(httpTasks)).flat();
  if (opts.repo) {
    findings.push(...auditRepo(opts.repo, { skipVuln: Boolean(opts.skipVuln) }));
  }
  if (opts.privacyDoc || opts.repo) {
    findings.push(...auditPrivacyDoc(opts.privacyDoc, { repoDir: opts.repo, profile: privacyProfile }));
  }
  findings.push(...manualChecks());

  return buildReport({
    tool,
    failOn: opts.failOn || defaultFailOn,
    findings,
  });
}

function reportSummary(report) {
  const failures = Object.entries(report.failedBySeverity)
    .filter(([, count]) => count > 0)
    .map(([severity, count]) => `${count} ${severity}`);
  const threshold =
    report.failOn === "none"
      ? "CI failure threshold disabled"
      : `CI failure threshold (${report.failOn}): ${report.passed ? "clear" : "reached"}`;
  return `Failed checks: ${failures.join(", ") || "0"}. ${threshold}.`;
}

/** Format a compliance audit report as a Markdown table document. */
export function formatMarkdown(report, heading) {
  const lines = [
    heading,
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

/** Format a compliance audit report as plain text lines. */
export function formatText(report) {
  const lines = report.findings.map(
    (f) => `[${f.status}${f.severity !== "none" ? `/${f.severity}` : ""}] ${f.id}: ${f.title} - ${f.detail}`,
  );
  lines.unshift(reportSummary(report));
  lines.push(
    `Summary: pass=${report.counts.pass} warn=${report.counts.warn} fail=${report.counts.fail} skip=${report.counts.skip} manual=${report.counts.manual}`,
  );
  return lines.join("\n") + "\n";
}

/** Execute a compliance CLI entrypoint when invoked directly, formatting output and setting exit codes. */
export function runAuditCli({
  toolName,
  heading,
  usage,
  entryUrl,
  extraValueFlags = {},
  targetKeys,
  defaultFailOn = "high",
  runAudit,
}) {
  if (entryUrl && (!process.argv[1] || fs.realpathSync(process.argv[1]) !== fileURLToPath(entryUrl))) {
    return;
  }

  (async () => {
    const opts = parseAuditArgs(process.argv.slice(2), {
      extraValueFlags,
      targetKeys: targetKeys ?? Object.values(extraValueFlags),
      defaultFailOn,
    });
    if (opts.help) {
      process.stdout.write(usage);
      return;
    }
    const report = await runAudit(opts);
    if (opts.format === "json") process.stdout.write(JSON.stringify(report, null, 2) + "\n");
    else if (opts.format === "markdown") process.stdout.write(formatMarkdown(report, heading));
    else process.stdout.write(formatText(report));
    process.exitCode = report.passed ? 0 : 1;
  })().catch((err) => {
    process.stderr.write(`${toolName} error: ${err.message}\n`);
    process.exitCode = 2;
  });
}
