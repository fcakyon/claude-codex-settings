import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { auditMarketplaceLinks, auditPrivacyDoc, runZoomAudit } from "../scripts/zoom-audit.mjs";
import { indexById, makeTempDir, runCliAsync, startHardenedRouteServer } from "./helpers.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI_PATH = path.resolve(__dirname, "../scripts/zoom-audit.mjs");

test("runZoomAudit verifies root legal pages, flags nested legal routes, accepts GDPR phrasing, and omits Google CASA checks", async (t) => {
  const url = await startHardenedRouteServer(t, ["/", "/privacy/", "/terms/", "/support/", "/docs/zoom/", "/docs/terms/", "/legal/privacy/"]);
  const cleanDir = makeTempDir(t, "zoom-audit-ok-");
  const privacyDoc = path.join(cleanDir, "privacy.md");
  // Zoom-only privacy notice with no Google API Limited Use or Workspace AI text.
  fs.writeFileSync(
    privacyDoc,
    "We only transfer data to third-party sub-processors with explicit consent. Users can revoke Zoom access, delete their account, and exercise the right to erasure and rectification.\n",
  );

  const okReport = await runZoomAudit({
    urls: [url],
    docsUrl: `${url}/docs/zoom/`,
    privacyDoc,
    skipVuln: true,
  });
  assert.equal(okReport.tool, "zoom-audit");
  assert.equal(okReport.failOn, "medium");
  assert.equal(okReport.passed, true);

  const okById = indexById(okReport.findings);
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

  const gdprSkillDir = makeTempDir(t, "zoom-audit-gdpr-");
  const gdprPrivacyDoc = path.join(gdprSkillDir, "privacy.md");
  fs.writeFileSync(
    gdprPrivacyDoc,
    "Human access requires consent. Users can revoke access and delete data. Your privacy rights allow you to access, export, correct, restrict, or delete your data.\n",
  );
  assert.equal(indexById(auditPrivacyDoc(gdprPrivacyDoc, { profile: "zoom" }))["privacy-data-rights"].status, "PASS");

  const warnById = indexById(
    await auditMarketplaceLinks(url, {
      privacyUrl: `${url}/legal/privacy/`,
      termsUrl: `${url}/docs/terms/`,
      supportUrl: `${url}/missing-support/`,
    }),
  );
  assert.equal(warnById["marketplace-privacy-url"].status, "WARN");
  assert.equal(warnById["marketplace-terms-url"].status, "WARN");
  assert.equal(warnById["marketplace-support-url"].status, "FAIL");
});

test("auditMarketplaceLinks guards invalid or opaque baseUrl and flags HTTPS-to-HTTP redirect downgrades", async (t) => {
  const url = await startHardenedRouteServer(t, ["/privacy/"]);

  // Invalid baseUrl with explicit privacyUrl should not throw TypeError or emit "null/..." findings.
  const explicitOnly = indexById(
    await auditMarketplaceLinks("app.example.com", {
      privacyUrl: `${url}/privacy/`,
    }),
  );
  assert.equal(explicitOnly["marketplace-privacy-url"].status, "PASS");
  assert.equal(explicitOnly["marketplace-terms-url"], undefined);

  // Opaque baseUrl without explicit links fails clearly instead of building "null/privacy/" URLs.
  const opaque = indexById(await auditMarketplaceLinks("file:///tmp/index.html", {}));
  assert.equal(opaque["marketplace-base-url"].status, "FAIL");
  assert.equal(opaque["marketplace-privacy-url"], undefined);

  // Redirecting an HTTPS marketplace link to non-loopback HTTP fails with high severity.
  const origFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = origFetch;
  });
  globalThis.fetch = async (targetUrl) => {
    assert.equal(String(targetUrl), "https://app.example.com/support/");
    return {
      status: 200,
      url: "http://support.example.com/help",
      headers: new Headers(),
      body: { cancel: async () => {} },
    };
  };
  const downgradeById = indexById(
    await auditMarketplaceLinks("", {
      supportUrl: "https://app.example.com/support/",
    }),
  );
  assert.equal(downgradeById["marketplace-support-url"].status, "FAIL");
  assert.equal(downgradeById["marketplace-support-url"].severity, "high");
  assert.match(downgradeById["marketplace-support-url"].title, /insecure HTTP/);
});

test("zoom-audit CLI defaults to medium threshold, failing when data subject rights are missing and passing when present", async (t) => {
  const url = await startHardenedRouteServer(t, ["/", "/privacy/", "/terms/", "/support/", "/docs/zoom/"]);
  const tmpDir = makeTempDir(t, "zoom-audit-cli-");
  const missingPrivacyPath = path.join(tmpDir, "missing-rights-privacy.md");
  const validPrivacyPath = path.join(tmpDir, "valid-privacy.md");

  fs.writeFileSync(missingPrivacyPath, "Human access requires consent. Users can revoke access and delete data.");
  fs.writeFileSync(
    validPrivacyPath,
    "Human access requires consent. Users can revoke access, delete data, and exercise their data subject rights by email.",
  );

  assert.equal(indexById(auditPrivacyDoc(missingPrivacyPath, { profile: "zoom" }))["privacy-data-rights"].status, "FAIL");

  const [failCli, okCli] = await Promise.all([
    runCliAsync(CLI_PATH, ["--url", url, "--docs-url", `${url}/docs/zoom/`, "--privacy-doc", missingPrivacyPath, "--json"]),
    runCliAsync(CLI_PATH, ["--url", url, "--docs-url", `${url}/docs/zoom/`, "--privacy-doc", validPrivacyPath, "--markdown"]),
  ]);

  assert.equal(failCli.status, 1);
  const failReport = JSON.parse(failCli.stdout);
  assert.equal(failReport.tool, "zoom-audit");
  assert.equal(failReport.failOn, "medium");
  assert.equal(failReport.passed, false);

  assert.equal(okCli.status, 0);
  assert.match(okCli.stdout, /^# Zoom App Marketplace readiness report/);
  assert.doesNotMatch(okCli.stdout, /manual-casa-lab|privacy-limited-use/);
});
