import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { auditMarketplaceLinks, auditPrivacyDoc, runZoomAudit } from "../scripts/zoom-audit.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI_PATH = path.resolve(__dirname, "../scripts/zoom-audit.mjs");

async function startFixtureServer(t, handler) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const addr = server.address();
  return `http://127.0.0.1:${addr.port}`;
}

function runCliAsync(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CLI_PATH, ...args], { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => resolve({ status: code, stdout, stderr }));
  });
}

test("runZoomAudit verifies root legal pages, flags nested /docs legal routes, and omits Google CASA checks", async (t) => {
  const url = await startFixtureServer(t, (req, res) => {
    if (["/", "/privacy/", "/terms/", "/support/", "/docs/zoom/", "/docs/terms/"].includes(req.url)) {
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "content-security-policy": "default-src 'self'; frame-ancestors 'self'; object-src 'none'",
        "x-content-type-options": "nosniff",
        "x-frame-options": "SAMEORIGIN",
        "referrer-policy": "strict-origin-when-cross-origin",
      });
      res.end("<html><body>ok</body></html>");
      return;
    }
    res.writeHead(404).end();
  });

  const cleanDir = fs.mkdtempSync(path.join(os.tmpdir(), "zoom-audit-ok-"));
  t.after(() => fs.rmSync(cleanDir, { recursive: true, force: true }));
  // Zoom-only privacy notice with no Google API Limited Use or Workspace AI text.
  fs.writeFileSync(
    path.join(cleanDir, "privacy.md"),
    "We only transfer data to third-party sub-processors with explicit consent. Users can revoke Zoom access, delete their account, and exercise their data subject rights by email.\n",
  );

  const okReport = await runZoomAudit({
    urls: [url],
    docsUrl: `${url}/docs/zoom/`,
    privacyDoc: path.join(cleanDir, "privacy.md"),
    failOn: "medium",
    skipVuln: true,
  });
  assert.equal(okReport.tool, "zoom-audit");
  assert.equal(okReport.passed, true);

  const okById = Object.fromEntries(okReport.findings.map((f) => [f.id, f]));
  assert.equal(okById["marketplace-privacy-url"].status, "PASS");
  assert.equal(okById["marketplace-terms-url"].status, "PASS");
  assert.equal(okById["marketplace-support-url"].status, "PASS");
  assert.equal(okById["marketplace-docs-url"].status, "PASS");
  assert.equal(okById["privacy-human-access"].status, "PASS");
  assert.equal(okById["privacy-revoke-delete"].status, "PASS");
  assert.equal(okById["privacy-data-rights"].status, "PASS");
  assert.equal(okById["manual-zoom-domain"].status, "MANUAL");
  assert.equal(okById["manual-zoom-technical-design"].status, "MANUAL");
  assert.equal(okById["manual-zoom-reviewer-steps"].status, "MANUAL");

  assert.equal(okById["privacy-limited-use"], undefined);
  assert.equal(okById["privacy-no-ai-training"], undefined);
  assert.equal(okById["manual-casa-lab"], undefined);
  assert.equal(okById["manual-reviewer-account"], undefined);

  const warnFindings = await auditMarketplaceLinks(url, {
    termsUrl: `${url}/docs/terms/`,
    supportUrl: `${url}/missing-support/`,
  });
  const warnById = Object.fromEntries(warnFindings.map((f) => [f.id, f]));
  assert.equal(warnById["marketplace-terms-url"].status, "WARN");
  assert.equal(warnById["marketplace-support-url"].status, "FAIL");
});

test("zoom-audit CLI fails when data subject rights disclosure is missing and passes when present", async (t) => {
  const url = await startFixtureServer(t, (req, res) => {
    if (["/", "/privacy/", "/terms/", "/support/", "/docs/zoom/"].includes(req.url)) {
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "content-security-policy": "default-src 'self'; frame-ancestors 'self'; object-src 'none'",
        "x-content-type-options": "nosniff",
        "x-frame-options": "SAMEORIGIN",
        "referrer-policy": "strict-origin-when-cross-origin",
      });
      res.end("<html><body>ok</body></html>");
      return;
    }
    res.writeHead(404).end();
  });

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "zoom-audit-cli-"));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));
  const privacyPath = path.join(tmpDir, "privacy.md");

  fs.writeFileSync(privacyPath, "Human access requires consent. Users can revoke access and delete data.");
  const missById = Object.fromEntries(auditPrivacyDoc(privacyPath, { profile: "zoom" }).map((f) => [f.id, f]));
  assert.equal(missById["privacy-data-rights"].status, "FAIL");

  const failCli = await runCliAsync([
    "--url",
    url,
    "--docs-url",
    `${url}/docs/zoom/`,
    "--privacy-doc",
    privacyPath,
    "--json",
    "--fail-on",
    "medium",
  ]);
  assert.equal(failCli.status, 1);
  const failReport = JSON.parse(failCli.stdout);
  assert.equal(failReport.tool, "zoom-audit");
  assert.equal(failReport.passed, false);

  fs.writeFileSync(
    privacyPath,
    "Human access requires consent. Users can revoke access, delete data, and exercise their data subject rights by email.",
  );
  const okCli = await runCliAsync([
    "--url",
    url,
    "--docs-url",
    `${url}/docs/zoom/`,
    "--privacy-doc",
    privacyPath,
    "--markdown",
    "--fail-on",
    "medium",
  ]);
  assert.equal(okCli.status, 0);
  assert.match(okCli.stdout, /^# Zoom App Marketplace readiness report/);
  assert.doesNotMatch(okCli.stdout, /manual-casa-lab|privacy-limited-use/);
});
