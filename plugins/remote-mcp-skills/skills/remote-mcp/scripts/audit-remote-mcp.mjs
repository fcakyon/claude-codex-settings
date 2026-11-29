#!/usr/bin/env node
/**
 * Zero-dependency audit CLI for MCP-native web apps and remote MCP servers (2026-07-28 + Nov 2026 extensions).
 */

import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { DEFAULT_LIMITS, DEFAULT_TIMEOUT_MS, DEFAULT_VERSION, SEVERITY_RANK, makeFinding, safeHttpUrl } from "./checks/common.mjs";
import { auditOAuth } from "./checks/oauth.mjs";
import { auditProtocol, auditRemovedPaths } from "./checks/protocol.mjs";
import { auditRepoConfig } from "./checks/repo.mjs";
import { auditServerCard } from "./checks/server-card.mjs";
import { auditToolsAndExtensions } from "./checks/tools-and-extensions.mjs";

export { auditOAuth, auditServerCard, auditProtocol, auditRemovedPaths, auditToolsAndExtensions, auditRepoConfig };

const STRING_FLAGS = {
  "--url": "url",
  "--token-env": "tokenEnv",
  "--protocol": "protocol",
  "--expected-issuer": "expectedIssuer",
  "--expected-resource": "expectedResource",
  "--preflight-origin": "preflightOrigin",
  "--repo": "repo",
  "--skills-dir": "skillsDir",
  "--format": "format",
  "--fail-on": "failOn",
};

const INT_FLAGS = {
  "--max-tools": "maxTools",
  "--max-tool-list-chars": "maxToolListChars",
  "--max-result-chars": "maxResultChars",
  "--max-widget-bytes": "maxWidgetBytes",
  "--max-instructions-paragraph": "maxInstructionsParagraph",
  "--timeout-ms": "timeoutMs",
};

const ARRAY_FLAGS = {
  "--extra-prm-path": "extraProtectedResourcePaths",
  "--removed-path": "removedPaths",
  "--require-tool": "requiredTools",
  "--widget-html": "widgetFiles",
};

const BOOL_FLAGS = {
  "--skip-oauth": "skipOAuth",
  "--check-preflight": "checkPreflight",
  "--check-oidc": "checkOpenIDConfig",
  "--check-negative-oauth": "checkNegativeOAuth",
  "--require-server-card": "requireServerCard",
  "--require-icons": "requireIcons",
  "--require-profile": "requireProfileTool",
  "--require-annotations": "requireToolAnnotations",
  "--require-website": "requireWebsite",
  "--require-description": "requireDescription",
};

function nextArg(argv, index, flag) {
  const value = argv[index + 1];
  if (!value || value.startsWith("--")) throw new Error(`Missing value for ${flag}`);
  return value;
}

function parseIntOpt(value, flag) {
  if (!/^\d+$/.test(value)) throw new Error(`Invalid integer for ${flag}: ${value}`);
  const num = Number.parseInt(value, 10);
  if (flag === "--timeout-ms" && num < 1) throw new Error(`Invalid positive integer for ${flag}: ${value}`);
  return num;
}

function parseArgs(argv) {
  const opts = {
    url: "",
    tokenEnv: "",
    protocol: DEFAULT_VERSION,
    skipOAuth: false,
    expectedIssuer: "",
    expectedResource: "",
    extraProtectedResourcePaths: [],
    removedPaths: [],
    checkPreflight: false,
    preflightOrigin: "",
    checkOpenIDConfig: false,
    checkNegativeOAuth: false,
    requireServerCard: false,
    requireIcons: false,
    verifyIconUrls: true,
    requireProfileTool: false,
    requireToolAnnotations: false,
    requireWebsite: false,
    requireDescription: false,
    requiredTools: [],
    expectedAppHashes: {},
    ...DEFAULT_LIMITS,
    timeoutMs: DEFAULT_TIMEOUT_MS,
    repo: "",
    widgetFiles: [],
    skillsDir: "",
    format: "text",
    failOn: "high",
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg in STRING_FLAGS) opts[STRING_FLAGS[arg]] = nextArg(argv, i++, arg);
    else if (arg in INT_FLAGS) opts[INT_FLAGS[arg]] = parseIntOpt(nextArg(argv, i++, arg), arg);
    else if (arg in ARRAY_FLAGS) opts[ARRAY_FLAGS[arg]].push(nextArg(argv, i++, arg));
    else if (arg in BOOL_FLAGS) opts[BOOL_FLAGS[arg]] = true;
    else if (arg === "--no-verify-icons") opts.verifyIconUrls = false;
    else if (arg === "--verify-all-icons") opts.verifyIconUrls = "all";
    else if (arg === "--expected-app-hash") {
      const pair = nextArg(argv, i++, arg);
      const eq = pair.indexOf("=");
      if (eq <= 0 || eq === pair.length - 1) throw new Error(`Expected <tool>=<sha256> for ${arg}`);
      opts.expectedAppHashes[pair.slice(0, eq)] = pair.slice(eq + 1).toLowerCase();
    } else if (arg === "--json") opts.format = "json";
    else if (arg === "--markdown") opts.format = "markdown";
    else if (arg === "-h" || arg === "--help") opts.help = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }

  if (!opts.help) {
    if (!Object.hasOwn(SEVERITY_RANK, opts.failOn)) throw new Error(`Invalid --fail-on value "${opts.failOn}". Expected high|medium|low|none.`);
    if (!["2026-07-28", "2025-11-25", "both"].includes(opts.protocol)) throw new Error(`Invalid --protocol value "${opts.protocol}". Expected 2026-07-28|2025-11-25|both.`);
    if (!["text", "json", "markdown"].includes(opts.format)) throw new Error(`Invalid --format value "${opts.format}". Expected text|json|markdown.`);
    if (!opts.url && !opts.repo && opts.widgetFiles.length === 0 && !opts.skillsDir) opts.repo = process.cwd();
  }
  return opts;
}

async function auditEndpoint(opts, effectiveOpts, findings) {
  const endpoint = safeHttpUrl(opts.url);
  if (!endpoint) {
    findings.push(makeFinding("audit-url-invalid", "oauth", "FAIL", "high", "Invalid --url target", `Expected http(s) URL, got "${opts.url}".`));
    return;
  }
  const [oauthRes, cardRes, protoRes, removedFindings] = await Promise.all([
    auditOAuth(endpoint, effectiveOpts),
    auditServerCard(endpoint, effectiveOpts),
    auditProtocol(endpoint, effectiveOpts),
    auditRemovedPaths(endpoint, opts.removedPaths || [], opts.timeoutMs),
  ]);
  findings.push(...oauthRes.findings, ...removedFindings, ...cardRes.findings, ...protoRes.findings);

  if (protoRes.discovery) {
    findings.push(
      ...(await auditToolsAndExtensions(endpoint, protoRes.discovery, {
        ...effectiveOpts,
        protocol: protoRes.activeProtocol || effectiveOpts.protocol,
      })),
    );
  }
}

/** Run live remote MCP checks and static repository checks and summarize counts. */
export async function runRemoteMcpAudit(opts) {
  const findings = [];
  let token = opts.token || "";
  if (!token && opts.tokenEnv) {
    token = (process.env[opts.tokenEnv] || "").trim();
    if (!token) {
      findings.push(
        makeFinding(
          "token-env-unset",
          "oauth",
          "FAIL",
          "high",
          `Environment variable ${opts.tokenEnv} is unset or empty`,
          `Export ${opts.tokenEnv} before running authenticated remote MCP checks.`,
        ),
      );
    }
  }
  const effectiveOpts = { ...opts, token };

  if (opts.url) await auditEndpoint(opts, effectiveOpts, findings);

  if (opts.repo || opts.widgetFiles?.length || opts.skillsDir) {
    findings.push(
      ...auditRepoConfig({
        repoDir: opts.repo,
        widgetFiles: opts.widgetFiles,
        skillsDir: opts.skillsDir,
        maxWidgetBytes: opts.maxWidgetBytes ?? DEFAULT_LIMITS.maxWidgetBytes,
      }),
    );
  }

  if (findings.length === 0) findings.push(makeFinding("no-targets", "audit", "SKIP", "none", "No checks executed", "Provide --url or --repo."));

  const counts = { pass: 0, warn: 0, fail: 0, skip: 0 };
  const threshold = SEVERITY_RANK[opts.failOn || "high"];
  let exceedsThreshold = false;
  for (const finding of findings) {
    const key = finding.status.toLowerCase();
    counts[key] = (counts[key] || 0) + 1;
    if (finding.status === "FAIL" && threshold > 0 && (SEVERITY_RANK[finding.severity] || 0) >= threshold) {
      exceedsThreshold = true;
    }
  }

  return {
    tool: "audit-remote-mcp",
    protocol: opts.protocol || DEFAULT_VERSION,
    failOn: opts.failOn || "high",
    passed: !exceedsThreshold,
    counts,
    findings,
  };
}

function formatMarkdown(report) {
  const lines = [
    "# Remote MCP Audit Report",
    "",
    `- **Result**: ${report.passed ? "PASS" : "FAIL"} (\`--fail-on ${report.failOn}\`, protocol \`${report.protocol}\`)`,
    `- **Counts**: PASS=${report.counts.pass}, WARN=${report.counts.warn}, FAIL=${report.counts.fail}, SKIP=${report.counts.skip}`,
    "",
    "| Status | Severity | Category | Check | Detail |",
    "| --- | --- | --- | --- | --- |",
  ];
  for (const f of report.findings) {
    const cleanDetail = String(f.detail || "").replaceAll("|", "\\|").replaceAll("\n", " ");
    lines.push(`| ${f.status} | ${f.severity} | ${f.category} | ${f.title} (\`${f.id}\`) | ${cleanDetail} |`);
  }
  return `${lines.join("\n")}\n`;
}

function formatText(report) {
  const lines = report.findings.map(
    (f) => `[${f.status}${f.severity !== "none" ? `/${f.severity}` : ""}] (${f.category}) ${f.id}: ${f.title} - ${f.detail}`,
  );
  lines.push(
    `Summary: pass=${report.counts.pass} warn=${report.counts.warn} fail=${report.counts.fail} skip=${report.counts.skip} result=${report.passed ? "PASS" : "FAIL"}`,
  );
  return `${lines.join("\n")}\n`;
}

const HELP_TEXT = `Usage: audit-remote-mcp.mjs [options]
  --url <https://.../mcp>            Remote MCP endpoint to probe
  --token-env <ENV_NAME>             Environment variable holding bearer token
  --protocol <ver>                   2026-07-28 (default) | 2025-11-25 | both
  --skip-oauth                       Skip OAuth discovery and allow unauthenticated RPC
  --expected-issuer <url>            Verify exact OAuth issuer
  --expected-resource <url>          Verify RFC 9728 resource value (default: --url)
  --extra-prm-path <path>            Additional PRM path to check (repeatable)
  --removed-path <path>              Retired endpoint path expecting 404/410 (repeatable)
  --check-preflight                  Check OPTIONS CORS on OAuth metadata
  --preflight-origin <origin>        Origin used for OPTIONS preflight check
  --check-oidc                       Check /.well-known/openid-configuration parity
  --check-negative-oauth             Run negative authorize/token/DCR boundary probes
  --require-server-card              Fail when SEP-2127 Server Card or AI Catalog is missing
  --require-icons                    Require and verify serverInfo.icons image responses
  --no-verify-icons                  Skip fetching icon image URLs
  --verify-all-icons                 Verify cross-origin icon URLs as well as same-origin
  --require-profile                  Require authenticated openai/profile tool
  --require-annotations              Require explicit tool safety hints
  --require-website                  Require serverInfo.websiteUrl
  --require-description              Require serverInfo.description
  --require-tool <name>              Require named tool in tools/list (repeatable)
  --expected-app-hash <tool=sha>     Verify ui:// HTML SHA-256 for tool (repeatable)
  --max-tools <n>                    Max tool count budget (default: 30)
  --max-tool-list-chars <n>          Max serialized tools/list chars (default: 32000)
  --max-result-chars <n>             Max serialized tool result chars (default: 100000)
  --max-widget-bytes <n>             Max widget HTML size in bytes (default: 512000)
  --max-instructions-paragraph <n>   Max chars in instructions lead paragraph (default: 512)
  --timeout-ms <n>                   HTTP timeout per request in ms (default: 15000)
  --repo <dir>                       Check Go/Node SDK versions and stateless/Origin code
  --widget-html <file>               Check built widget HTML bundle (repeatable)
  --skills-dir <dir>                 Check Skills over MCP SKILL.md frontmatter
  --format text|json|markdown        Output format (or --json / --markdown)
  --fail-on high|medium|low|none     Exit code threshold (default: high)
`;

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    process.stdout.write(HELP_TEXT);
    return;
  }
  const report = await runRemoteMcpAudit(opts);
  if (opts.format === "json") process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  else if (opts.format === "markdown") process.stdout.write(formatMarkdown(report));
  else process.stdout.write(formatText(report));
  process.exitCode = report.passed ? 0 : 1;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    process.stderr.write(`audit-remote-mcp error: ${err.message}\n`);
    process.exitCode = 2;
  });
}
