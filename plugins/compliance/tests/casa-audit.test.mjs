import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { auditMarketplaceLinks, auditPrivacyDoc, auditRepo, auditUrl, runCasaAudit } from "../scripts/casa-audit.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI_PATH = path.resolve(__dirname, "../scripts/casa-audit.mjs");

async function startFixtureServer(t, handler) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const addr = server.address();
  return `http://127.0.0.1:${addr.port}`;
}

test("auditUrl passes hardened HTTP headers, reports sensitive path statuses, and rejects CORS origin reflection", async (t) => {
  const url = await startFixtureServer(t, (req, res) => {
    if (req.url === "/.env" || req.url === "/.git/config" || req.url === "/pb_data/data.db" || req.url === "/server-status") {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("not found");
      return;
    }
    res.writeHead(200, {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": "default-src 'self'; frame-ancestors 'self'; object-src 'none'",
      "x-content-type-options": "nosniff",
      "x-frame-options": "SAMEORIGIN",
      "referrer-policy": "strict-origin-when-cross-origin",
      "permissions-policy": "camera=(), microphone=(self)",
      "set-cookie": "sid=opaque; Path=/; HttpOnly; SameSite=Lax",
    });
    res.end("<!doctype html><html><body>ok</body></html>");
  });

  const findings = await auditUrl(url);
  const byId = Object.fromEntries(findings.map((f) => [f.id, f]));
  assert.equal(byId.csp.status, "PASS");
  assert.equal(byId.clickjacking.status, "PASS");
  assert.equal(byId.nosniff.status, "PASS");
  assert.equal(byId["referrer-policy"].status, "PASS");
  assert.equal(byId["permissions-policy"].status, "PASS");
  assert.equal(byId.cookies.status, "PASS");
  assert.equal(byId["cors-policy"].status, "PASS");
  assert.equal(byId["sensitive-paths"].status, "MANUAL");
});

test("auditUrl flags CORS reflection, insecure cookies, and missing CSP while reporting ambiguous sensitive paths", async (t) => {
  const url = await startFixtureServer(t, (req, res) => {
    if (req.url === "/pb_data/data.db") {
      res.writeHead(503).end();
      return;
    }
    if (req.url === "/.env") {
      assert.equal(req.method, "HEAD");
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("SECRET_KEY=do_not_leak\n");
      return;
    }
    if (req.headers.origin) {
      res.setHeader("Access-Control-Allow-Origin", req.headers.origin);
      res.setHeader("Access-Control-Allow-Credentials", "true");
    }
    res.writeHead(200, {
      "content-type": "text/html",
      "set-cookie": "weak=1; Path=/",
      "x-powered-by": "Express 4.18.0",
    });
    res.end("<html><body>unhardened</body></html>");
  });

  const findings = await auditUrl(url);
  const byId = Object.fromEntries(findings.map((f) => [f.id, f]));
  assert.equal(byId["cors-policy"].status, "FAIL");
  assert.equal(byId["cors-policy"].severity, "high");
  assert.equal(byId.cookies.status, "FAIL");
  assert.equal(byId.csp.status, "FAIL");
  assert.equal(byId.clickjacking.status, "FAIL");
  assert.equal(byId["sensitive-paths"].status, "MANUAL");
  assert.match(byId["sensitive-paths"].detail, /\.env: 200/);
  assert.match(byId["sensitive-paths"].detail, /data\.db: 503/);
  assert.equal(byId["server-banner"].status, "WARN");
});

test("auditRepo checks .gitignore hygiene, Dockerfile non-root USER, encryption, and CLI exit gate", (t) => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "casa-audit-repo-"));
  t.after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));

  fs.writeFileSync(path.join(tmpRoot, ".gitignore"), ".env\n");
  fs.writeFileSync(path.join(tmpRoot, ".env"), "API_KEY=fixture-only\n");
  fs.mkdirSync(path.join(tmpRoot, "server"), { recursive: true });
  fs.writeFileSync(
    path.join(tmpRoot, "server/crypto.go"),
    "package main\n// uses cipher.NewGCM\n",
  );
  fs.writeFileSync(path.join(tmpRoot, "Dockerfile"), "FROM alpine:3.23\nUSER appuser\n");
  fs.mkdirSync(path.join(tmpRoot, "docs"), { recursive: true });
  fs.writeFileSync(
    path.join(tmpRoot, "docs/privacy.md"),
    "Adheres to the Google API Services User Data Policy including Limited Use. Does not use data to train generalized AI models. Human access requires consent. Users can revoke and delete data.\n",
  );

  fs.writeFileSync(path.join(tmpRoot, "docs/api.md"), "DELETE /api/email/accounts/{id}\nPOST /oauth/revoke\n");

  const repoFindings = Object.fromEntries(auditRepo(tmpRoot, { skipVuln: true }).map((f) => [f.id, f]));
  assert.equal(repoFindings["env-hygiene"].status, "PASS");
  assert.equal(repoFindings["token-encryption"].status, "PASS");
  for (const id of ["account-disconnect", "provider-revocation", "retained-data-deletion"]) {
    assert.equal(repoFindings[id].status, "MANUAL", id);
  }
  assert.match(repoFindings["account-disconnect"].detail, /docs\/api\.md/);
  assert.doesNotMatch(repoFindings["provider-revocation"].detail, /docs\/api\.md/);
  assert.doesNotMatch(repoFindings["retained-data-deletion"].detail, /docs\/api\.md/);
  assert.equal(repoFindings["dockerfile-hardening"].status, "PASS");

  const privacyFindings = auditPrivacyDoc("", { repoDir: tmpRoot });
  assert.ok(privacyFindings.every((f) => f.status === "PASS"));

  const okCli = spawnSync(process.execPath, [CLI_PATH, "--repo", tmpRoot, "--skip-vuln", "--json", "--fail-on", "high"], {
    encoding: "utf8",
  });
  assert.equal(okCli.status, 0);
  const parsed = JSON.parse(okCli.stdout);
  assert.equal(parsed.passed, true);

  // Introducing a root-running Dockerfile and hardcoded private key fails the CLI gate cleanly.
  fs.writeFileSync(path.join(tmpRoot, "Dockerfile"), "FROM alpine:3.23\n");
  fs.writeFileSync(path.join(tmpRoot, "server/leak.go"), "package main\nvar k = \"-----BEGIN EC PRIVATE KEY-----\"\n");
  const badCli = spawnSync(process.execPath, [CLI_PATH, "--repo", tmpRoot, "--skip-vuln", "--fail-on", "high"], {
    encoding: "utf8",
  });
  assert.equal(badCli.status, 1);
  assert.ok(!badCli.stdout.includes("fixture-only"));
});

test("runCasaAudit honors fail-on severity thresholds without failing on lower severities", async (t) => {
  const url = await startFixtureServer(t, (_req, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    res.end("<html><body>no csp</body></html>");
  });
  const reportHigh = await runCasaAudit({ urls: [url], failOn: "high", skipVuln: true });
  assert.equal(reportHigh.passed, true);
  const reportMedium = await runCasaAudit({ urls: [url], failOn: "medium", skipVuln: true });
  assert.equal(reportMedium.passed, false);
});

test("report-only mode shows high failures in text and Markdown while exiting successfully", (t) => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "casa-report-"));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  fs.writeFileSync(path.join(repo, ".env"), "");
  for (const format of ["text", "markdown"]) {
    const cli = spawnSync(process.execPath, [CLI_PATH, "--repo", repo, "--skip-vuln", "--fail-on", "none", "--format", format], { encoding: "utf8" });
    assert.equal(cli.status, 0);
    assert.match(cli.stdout, /1 high/);
    assert.match(cli.stdout, /CI failure threshold disabled/);
    assert.doesNotMatch(cli.stdout, /result[^\n]*PASS/i);
  }
});

test("CLI reports low npm findings and leaves unscanned Python dependencies for review", (t) => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "casa-dependency-results-"));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  fs.writeFileSync(path.join(repo, "package-lock.json"), "{}");
  fs.writeFileSync(path.join(repo, "requirements.txt"), "");
  fs.writeFileSync(path.join(repo, "privacy.md"), "Google API Services User Data Policy including Limited Use. Never train generalized AI models. Human access requires consent. Revoke and delete data.");
  fs.writeFileSync(path.join(repo, "npm"), "#!/bin/sh\necho '{\"metadata\":{\"vulnerabilities\":{\"low\":1,\"total\":1}}}'\nexit 1\n", { mode: 0o755 });
  const cli = spawnSync(process.execPath, [CLI_PATH, "--repo", repo, "--json", "--fail-on", "low"], {
    encoding: "utf8",
    env: { ...process.env, PATH: repo + path.delimiter + process.env.PATH },
  });
  const report = JSON.parse(cli.stdout);
  assert.equal(cli.status, 1);
  assert.deepEqual(report.failedBySeverity, { high: 0, medium: 0, low: 1 });
  assert.equal(report.findings.find((f) => f.id === "python-deps")?.status, "MANUAL");
});

test("zoom profile verifies root legal pages, flags nested /docs legal routes, and checks data subject rights", async (t) => {
  const url = await startFixtureServer(t, (req, res) => {
    if (["/privacy/", "/terms/", "/support/", "/docs/zoom/", "/docs/terms/"].includes(req.url)) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end("<html><body>ok</body></html>");
      return;
    }
    res.writeHead(404).end();
  });

  const cleanDir = fs.mkdtempSync(path.join(os.tmpdir(), "casa-zoom-ok-"));
  t.after(() => fs.rmSync(cleanDir, { recursive: true, force: true }));
  fs.writeFileSync(
    path.join(cleanDir, "privacy.md"),
    "Adheres to the Google API Services User Data Policy including Limited Use. Does not use data to train generalized AI models. Human access requires consent. Users can revoke and delete data and exercise their data subject rights by email.\n",
  );

  const okReport = await runCasaAudit({
    urls: [url],
    profile: "zoom",
    docsUrl: `${url}/docs/zoom/`,
    privacyDoc: path.join(cleanDir, "privacy.md"),
    failOn: "medium",
    skipVuln: true,
  });
  const okById = Object.fromEntries(okReport.findings.map((f) => [f.id, f]));
  assert.equal(okById["marketplace-privacy-url"].status, "PASS");
  assert.equal(okById["marketplace-terms-url"].status, "PASS");
  assert.equal(okById["marketplace-support-url"].status, "PASS");
  assert.equal(okById["marketplace-docs-url"].status, "PASS");
  assert.equal(okById["privacy-data-rights"].status, "PASS");

  const warnFindings = await auditMarketplaceLinks(url, {
    termsUrl: `${url}/docs/terms/`,
    supportUrl: `${url}/missing-support/`,
  });
  const warnById = Object.fromEntries(warnFindings.map((f) => [f.id, f]));
  assert.equal(warnById["marketplace-terms-url"].status, "WARN");
  assert.equal(warnById["marketplace-support-url"].status, "FAIL");

  const missingRightsDir = fs.mkdtempSync(path.join(os.tmpdir(), "casa-zoom-miss-"));
  t.after(() => fs.rmSync(missingRightsDir, { recursive: true, force: true }));
  fs.writeFileSync(
    path.join(missingRightsDir, "privacy.md"),
    "Google API Services User Data Policy including Limited Use. Never train generalized AI models. Human access requires consent. Revoke and delete data.",
  );
  const missById = Object.fromEntries(
    auditPrivacyDoc(path.join(missingRightsDir, "privacy.md"), { profile: "zoom" }).map((f) => [f.id, f]),
  );
  assert.equal(missById["privacy-data-rights"].status, "FAIL");
});
