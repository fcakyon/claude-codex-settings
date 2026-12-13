import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { auditPrivacyDoc, auditRepo, auditUrl, runCasaAudit } from "../scripts/casa-audit.mjs";
import { parseAuditArgs } from "../scripts/checks/runner.mjs";
import {
  GOOGLE_PRIVACY_TEXT,
  HARDENED_HTML_HEADERS,
  indexById,
  makeTempDir,
  runCliSync,
  startFixtureServer,
  startHardenedRouteServer,
} from "./helpers.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI_PATH = path.resolve(__dirname, "../scripts/casa-audit.mjs");

test("auditUrl passes hardened HTTP headers, reports sensitive path statuses, and rejects CORS origin reflection", async (t) => {
  const url = await startFixtureServer(t, (req, res) => {
    if (["/.env", "/.git/config", "/pb_data/data.db", "/server-status"].includes(req.url)) {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("not found");
      return;
    }
    res.writeHead(200, {
      ...HARDENED_HTML_HEADERS,
      "permissions-policy": "camera=(), microphone=(self)",
      "set-cookie": "sid=opaque; Path=/; HttpOnly; SameSite=Lax",
    });
    res.end("<!doctype html><html><body>ok</body></html>");
  });

  const byId = indexById(await auditUrl(url));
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

  const byId = indexById(await auditUrl(url));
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
  const tmpRoot = makeTempDir(t, "casa-audit-repo-");

  fs.writeFileSync(path.join(tmpRoot, ".gitignore"), ".env\n");
  fs.writeFileSync(path.join(tmpRoot, ".env"), "API_KEY=fixture-only\n");
  fs.mkdirSync(path.join(tmpRoot, "server"), { recursive: true });
  fs.writeFileSync(path.join(tmpRoot, "server/storage.go"), "package main\nfunc seal() { cipher.NewGCM(block) }\n");
  fs.writeFileSync(path.join(tmpRoot, "server/crypto.go"), "package main\nconst key = \"TOKEN_ENCRYPTION_KEY\"\n");
  fs.writeFileSync(path.join(tmpRoot, "Dockerfile"), "FROM alpine:3.23\nUSER appuser\n");
  fs.mkdirSync(path.join(tmpRoot, "docs"), { recursive: true });
  fs.writeFileSync(path.join(tmpRoot, "docs/privacy.md"), GOOGLE_PRIVACY_TEXT);
  fs.writeFileSync(path.join(tmpRoot, "docs/api.md"), "DELETE /api/email/accounts/{id}\nPOST /oauth/revoke\n");

  const repoFindings = indexById(auditRepo(tmpRoot, { skipVuln: true }));
  assert.equal(repoFindings["env-hygiene"].status, "PASS");
  assert.match(repoFindings["token-encryption"].detail, /storage\.go/);
  assert.doesNotMatch(repoFindings["token-encryption"].detail, /crypto\.go/);
  for (const id of ["token-encryption", "account-disconnect", "provider-revocation", "retained-data-deletion"]) {
    assert.equal(repoFindings[id].status, "MANUAL", id);
  }
  assert.match(repoFindings["account-disconnect"].detail, /docs\/api\.md/);
  assert.doesNotMatch(repoFindings["provider-revocation"].detail, /docs\/api\.md/);
  assert.doesNotMatch(repoFindings["retained-data-deletion"].detail, /docs\/api\.md/);
  assert.equal(repoFindings["dockerfile-hardening"].status, "PASS");

  const privacyFindings = auditPrivacyDoc("", { repoDir: tmpRoot });
  assert.ok(privacyFindings.every((f) => f.status === "PASS"));

  const okCli = runCliSync(CLI_PATH, ["--repo", tmpRoot, "--skip-vuln", "--json", "--fail-on", "high"]);
  assert.equal(okCli.status, 0);
  const parsed = JSON.parse(okCli.stdout);
  assert.equal(parsed.passed, true);

  // Introducing a root-running Dockerfile and hardcoded private key fails the CLI gate cleanly.
  fs.writeFileSync(path.join(tmpRoot, "Dockerfile"), "FROM alpine:3.23\n");
  fs.writeFileSync(path.join(tmpRoot, "server/leak.go"), 'package main\nvar k = "-----BEGIN EC PRIVATE KEY-----"\n');
  const badCli = runCliSync(CLI_PATH, ["--repo", tmpRoot, "--skip-vuln", "--fail-on", "high"]);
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
  const repo = makeTempDir(t, "casa-report-");
  fs.writeFileSync(path.join(repo, ".env"), "");
  for (const format of ["text", "markdown"]) {
    const cli = runCliSync(CLI_PATH, ["--repo", repo, "--skip-vuln", "--fail-on", "none", "--format", format]);
    assert.equal(cli.status, 0);
    assert.match(cli.stdout, /1 high/);
    assert.match(cli.stdout, /CI failure threshold disabled/);
    assert.doesNotMatch(cli.stdout, /result[^\n]*PASS/i);
  }
});

test("CLI reports low npm findings and leaves unscanned Python dependencies for review", (t) => {
  const repo = makeTempDir(t, "casa-dependency-results-");
  fs.writeFileSync(path.join(repo, "package-lock.json"), "{}");
  fs.writeFileSync(path.join(repo, "requirements.txt"), "");
  fs.writeFileSync(path.join(repo, "privacy.md"), GOOGLE_PRIVACY_TEXT);
  fs.writeFileSync(
    path.join(repo, "npm"),
    '#!/bin/sh\necho \'{"metadata":{"vulnerabilities":{"low":1,"total":1}}}\'\nexit 1\n',
    { mode: 0o755 },
  );
  const cli = runCliSync(CLI_PATH, ["--repo", repo, "--json", "--fail-on", "low"], {
    env: { ...process.env, PATH: repo + path.delimiter + process.env.PATH },
  });
  const report = JSON.parse(cli.stdout);
  assert.equal(cli.status, 1);
  assert.deepEqual(report.failedBySeverity, { high: 0, medium: 0, low: 1 });
  assert.equal(report.findings.find((f) => f.id === "python-deps")?.status, "MANUAL");
});

test("runCasaAudit emits Google CASA checks only without Zoom marketplace or data-rights checks", async (t) => {
  const url = await startHardenedRouteServer(t, ["/"]);
  const dir = makeTempDir(t, "casa-google-only-");
  const privacyDoc = path.join(dir, "privacy.md");
  fs.writeFileSync(privacyDoc, GOOGLE_PRIVACY_TEXT);

  const report = await runCasaAudit({
    urls: [url],
    privacyDoc,
    failOn: "none",
    skipVuln: true,
  });
  assert.equal(report.tool, "casa-audit");
  const ids = new Set(report.findings.map((f) => f.id));
  assert.ok(ids.has("privacy-limited-use"));
  assert.ok(ids.has("privacy-no-ai-training"));
  assert.ok(ids.has("manual-casa-lab"));
  assert.ok(ids.has("manual-demo-video"));
  assert.ok(ids.has("manual-reviewer-account"));
  assert.ok(!ids.has("privacy-data-rights"));
  assert.ok(!report.findings.some((f) => f.id.startsWith("marketplace-") || f.id.startsWith("manual-zoom-")));
});

test("parseAuditArgs keeps process.cwd() default when only non-target extra options are supplied", () => {
  const withNonTargetFlag = parseAuditArgs(["--timeout", "5000"], {
    extraValueFlags: { "--timeout": "timeout" },
    targetKeys: [],
  });
  assert.equal(withNonTargetFlag.timeout, "5000");
  assert.equal(withNonTargetFlag.repo, process.cwd());

  const withTargetFlag = parseAuditArgs(["--privacy-url", "https://example.com/privacy/"], {
    extraValueFlags: { "--privacy-url": "privacyUrl" },
    targetKeys: ["privacyUrl"],
    defaultFailOn: "medium",
  });
  assert.equal(withTargetFlag.privacyUrl, "https://example.com/privacy/");
  assert.equal(withTargetFlag.repo, "");
  assert.equal(withTargetFlag.failOn, "medium");
});
