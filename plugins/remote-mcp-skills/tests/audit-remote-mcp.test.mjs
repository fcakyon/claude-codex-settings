import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { auditRepoConfig, runRemoteMcpAudit } from "../skills/remote-mcp/scripts/audit-remote-mcp.mjs";

const runFile = promisify(execFile);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI_PATH = path.resolve(__dirname, "../skills/remote-mcp/scripts/audit-remote-mcp.mjs");

const TOKEN = "fixture-secret-token-xyz";
const PRM_BASE = "/.well-known/oauth-protected-resource";
const UI_URI = "ui://acme/report-a1b2.html";
const APP_HTML = "<!doctype html><style>:root{color-scheme:light dark;}</style><title>Report</title>";
const APP_HASH = createHash("sha256").update(APP_HTML, "utf8").digest("hex");
const SKILL_URI = "skill://triage-invoices/SKILL.md";
const SKILL_MD = "---\nname: triage-invoices\ndescription: Review invoices and run approval workflow.\n---\n\n# Triage Invoices\n\nFollow workflow tools.\n";
const SKILL_HASH = createHash("sha256").update(SKILL_MD, "utf8").digest("hex");
const PNG_1X1 = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082",
  "hex",
);

async function startFixture(t, fault = "") {
  let base = "";
  const server = createServer(async (req, res) => {
    const json = (value, status = 200, extraHeaders = {}) => {
      res.writeHead(status, { "content-type": "application/json", ...extraHeaders });
      res.end(JSON.stringify(value));
    };
    const url = new URL(req.url, base);

    if (req.method === "OPTIONS" && url.pathname.startsWith("/.well-known/")) {
      res.writeHead(fault === "preflight" ? 405 : 204, { "access-control-allow-origin": "https://client.example" }).end();
      return;
    }
    if (url.pathname === "/icon.png") {
      if (fault === "icon-html") {
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end("<!doctype html><html><body>SPA</body></html>");
        return;
      }
      res.writeHead(200, { "content-type": "image/png" }).end(PNG_1X1);
      return;
    }
    if (url.pathname === "/api/mcp") {
      if (fault === "removed-present") {
        res.setHeader("WWW-Authenticate", `Bearer resource_metadata="${base}${PRM_BASE}/api/mcp"`);
        return json({ error: "unauthorized" }, 401);
      }
      return json({ error: "not found" }, 404);
    }
    if ([PRM_BASE, `${PRM_BASE}/`, `${PRM_BASE}/mcp`].includes(url.pathname)) {
      const wrongIssuer = fault === "alias-issuer" && url.pathname === PRM_BASE;
      return json({
        resource: `${base}/mcp`,
        authorization_servers: [wrongIssuer ? `${base}/wrong-oauth` : `${base}/oauth`],
        bearer_methods_supported: ["header"],
      });
    }
    if (url.pathname === "/.well-known/oauth-authorization-server/oauth" || url.pathname === "/oauth/.well-known/openid-configuration") {
      const oidcMismatch = fault === "oidc-mismatch" && url.pathname.includes("openid-configuration");
      return json({
        issuer: `${base}${oidcMismatch ? "/other" : "/oauth"}`,
        authorization_endpoint: `${base}/authorize`,
        token_endpoint: `${base}/token`,
        ...(fault === "dcr-only" ? { registration_endpoint: `${base}/register` } : { client_id_metadata_document_supported: true }),
        code_challenge_methods_supported: [fault === "pkce" ? "plain" : "S256"],
        authorization_response_iss_parameter_supported: true,
      });
    }
    if (url.pathname === "/mcp/server-card") {
      if (fault === "missing-card") return json({ error: "not found" }, 404);
      return json({
        $schema: "https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json",
        name: fault === "card-bad-name" ? "invalid_name" : "com.example/acme",
        title: "Acme",
        version: "1.1.0",
        description: "Manage projects over remote MCP.",
        remotes: [{ type: "streamable-http", url: `${base}/mcp` }],
        ...(fault === "card-leaked-tools" ? { tools: [] } : {}),
      });
    }
    if (url.pathname === "/.well-known/ai-catalog.json") {
      return json({
        specVersion: "1.0",
        entries: [{ identifier: "urn:air:example.com:mcp:acme", type: "application/mcp-server-card+json", url: `${base}/mcp/server-card` }],
      });
    }

    let raw = "";
    for await (const chunk of req) raw += chunk;

    if (url.pathname === "/register") {
      const { redirect_uris: uris } = JSON.parse(raw);
      return uris.every((uri) => new URL(uri).protocol === "https:" && !new URL(uri).hash)
        ? json({ client_id: "registered" }, 201)
        : json({ error: "invalid_redirect_uri" }, 400);
    }
    if (url.pathname === "/authorize") {
      if (fault === "open-redirect") res.setHeader("Location", url.searchParams.get("redirect_uri"));
      res.writeHead(fault === "open-redirect" ? 302 : 400).end();
      return;
    }
    if (url.pathname === "/token") {
      return json({ error: new URLSearchParams(raw).get("grant_type") === "password" ? "unsupported_grant_type" : "invalid_grant" }, 400);
    }
    if (url.pathname !== "/mcp") return json({ error: "not found" }, 404);

    if (req.headers.authorization !== `Bearer ${TOKEN}`) {
      if (fault !== "no-challenge") res.setHeader("WWW-Authenticate", `Bearer resource_metadata="${base}${PRM_BASE}/mcp"`);
      return json({ error: "unauthorized" }, 401);
    }
    if (req.method !== "POST") {
      if (req.method === "GET" && fault === "stateful-get") {
        res.writeHead(200, { "content-type": "text/event-stream" }).flushHeaders();
        return;
      }
      res.writeHead(405, { allow: "POST" }).end();
      return;
    }
    if (req.headers.origin && fault !== "no-origin-guard") return json({ error: "forbidden origin" }, 403);

    const { id, method, params } = JSON.parse(raw);
    const extra = fault === "session-id" ? { "mcp-session-id": "legacy-sid" } : {};
    const ok = (value) => json({ jsonrpc: "2.0", id, result: value }, 200, extra);
    const rpcErr = (code, message, status = 400) => json({ jsonrpc: "2.0", id, error: { code, message } }, status, extra);
    const protocol = req.headers["mcp-protocol-version"];

    if (protocol === "2026-07-28") {
      if (req.headers["mcp-method"] !== method || params._meta?.["io.modelcontextprotocol/protocolVersion"] !== protocol) {
        return rpcErr(-32602, "Missing MCP headers or metadata");
      }
      if (["tools/call", "resources/read", "skills/get"].includes(method) && req.headers["mcp-name"] !== (params.name ?? params.uri)) {
        return rpcErr(-32602, "Missing Mcp-Name header");
      }
    } else if (protocol !== "2025-11-25") {
      return rpcErr(-32602, "Unsupported version");
    }

    const capabilities = {
      tools: {},
      resources: {},
      ...(fault === "deprecated-caps" ? { roots: {} } : {}),
      extensions: {
        "io.modelcontextprotocol/ui": {},
        "io.modelcontextprotocol/skills": { directoryRead: true },
        "io.modelcontextprotocol/tasks": {},
      },
    };
    const serverInfo = {
      name: "acme",
      title: "Acme",
      version: "1.1.0",
      description: "Manage projects over remote MCP.",
      websiteUrl: fault === "http-website" ? "http://example.com" : "https://example.com",
      icons:
        fault === "cross-origin-icons"
          ? [{ src: "https://cdn.example.invalid/icon.png", mimeType: "image/png" }]
          : fault === "malformed-icon"
            ? [{ src: "http://[bad" }]
            : [{ src: `${base}/icon.png`, mimeType: "image/png" }],
    };
    const instructions = `${fault === "long-instructions" ? "x".repeat(520) : "Manage Acme workspace items."}\n\nDetails follow.`;

    switch (method) {
      case "server/discover":
        if (fault === "legacy-only") return rpcErr(-32601, "Method not found");
        return ok({
          capabilities,
          instructions,
          supportedVersions: ["2026-07-28"],
          ttlMs: 300000,
          cacheScope: "public",
          _meta: { "io.modelcontextprotocol/serverInfo": serverInfo },
        });
      case "initialize":
        return ok({ capabilities, instructions, protocolVersion: "2025-11-25", serverInfo });
      case "tools/list":
        if (params.cursor === "p2") {
          return ok({
            tools: [
              {
                name: fault === "weak-tool" ? "search" : "acme_open_report",
                title: "Open report",
                description: fault === "weak-tool" ? "Opens report" : "Open an interactive Acme report view for a workspace item.",
                inputSchema: { type: "object", properties: { id: { type: "string" } } },
                annotations:
                  fault === "bad-annotations" ? { readOnlyHint: true, destructiveHint: true } : { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
                execution: { taskSupport: "optional" },
                ...(fault === "stripped-ui"
                  ? {}
                  : { _meta: fault === "flat-ui-only" ? { "ui/resourceUri": UI_URI } : { ui: { resourceUri: UI_URI, visibility: ["model", "app"] } } }),
              },
            ],
          });
        }
        return ok({
          tools: [
            {
              name: "whoami",
              title: "Who am I",
              description: "Return the authenticated Acme profile identifier and display name.",
              inputSchema: { type: "object", properties: {}, additionalProperties: false },
              outputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
              annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
              _meta: { "openai/profile": true },
            },
          ],
          nextCursor: "p2",
        });
      case "tools/call":
        if (params.name === "whoami") return ok({ content: [{ type: "text", text: '{"id":"acct-123"}' }], structuredContent: { id: "acct-123" } });
        return rpcErr(-32602, "Unknown tool");
      case "resources/read":
        if (fault === "bad-contents") return ok({ contents: {} });
        if (params.uri === SKILL_URI) return ok({ contents: [{ uri: SKILL_URI, mimeType: "text/markdown", text: SKILL_MD }] });
        if (params.uri === UI_URI) {
          const text =
            fault === "external-bundle"
              ? '<!doctype html><script src="/app.js"></script><title>Report</title>'
              : fault === "dev-url"
                ? '<!doctype html><script>fetch("http://localhost:5173/@vite/client")</script>'
                : APP_HTML;
          return ok({ contents: [{ uri: UI_URI, mimeType: "text/html;profile=mcp-app", text, _meta: { ui: { csp: { connectDomains: [], resourceDomains: [] } } } }] });
        }
        return rpcErr(-32602, "Unknown resource");
      case "skills/list":
        return ok({
          skills: [
            {
              uri: SKILL_URI,
              frontmatter: { name: "triage-invoices", description: "Review invoices and run approval workflow." },
              resources: [{ uri: SKILL_URI, digest: `sha256:${fault === "skill-digest" ? "0".repeat(64) : SKILL_HASH}`, size: SKILL_MD.length }],
            },
          ],
          nextCursor: null,
        });
      case "skills/get":
        return ok({ skill: { uri: SKILL_URI, frontmatter: { name: "triage-invoices", description: "Review invoices." }, resources: "dynamic" } });
      case "tasks/get":
        if (fault === "task-500") return rpcErr(-32603, "Error: boom\n    at getTask (/app/server.ts:42:9)", 500);
        return rpcErr(-32602, "Task not found", 404);
      default:
        return rpcErr(-32601, "Method not found");
    }
  });

  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  });
  base = `http://127.0.0.1:${server.address().port}`;
  return { base, endpoint: `${base}/mcp` };
}

const baseOpts = {
  token: TOKEN,
  protocol: "both",
  extraProtectedResourcePaths: [PRM_BASE, `${PRM_BASE}/`],
  removedPaths: ["/api/mcp"],
  checkPreflight: true,
  preflightOrigin: "https://client.example",
  checkOpenIDConfig: true,
  checkNegativeOAuth: true,
  requireServerCard: true,
  requireIcons: true,
  requireProfileTool: true,
  requireToolAnnotations: true,
  requireWebsite: true,
  requireDescription: true,
  requiredTools: ["acme_open_report"],
  expectedAppHashes: { acme_open_report: APP_HASH },
};

test("passes a compliant Nov 2026 remote MCP server with OAuth, Server Card, Skills, Tasks, and MCP Apps", async (t) => {
  const { base, endpoint } = await startFixture(t);
  const report = await runRemoteMcpAudit({ ...baseOpts, url: endpoint, expectedIssuer: `${base}/oauth` });
  assert.equal(report.passed, true, JSON.stringify(report.findings, null, 2));
  assert.equal(report.counts.fail, 0);
  assert.equal(report.counts.warn, 0);
});

for (const [fault, findingId, expectedStatus, expectedSeverity] of [
  ["no-challenge", "oauth-challenge", "FAIL", "high"],
  ["pkce", "oauth-asm", "FAIL", "high"],
  ["dcr-only", "oauth-client-registration", "WARN", "medium"],
  ["alias-issuer", "oauth-prm", "FAIL", "high"],
  ["oidc-mismatch", "oauth-oidc-parity", "FAIL", "medium"],
  ["preflight", "oauth-preflight", "FAIL", "medium"],
  ["removed-present", "oauth-removed-paths", "FAIL", "medium"],
  ["open-redirect", "oauth-negative-authorize", "FAIL", "high"],
  ["card-bad-name", "server-card", "FAIL", "medium"],
  ["card-leaked-tools", "server-card-static-only", "WARN", "medium"],
  ["missing-card", "server-card", "FAIL", "medium"],
  ["no-origin-guard", "transport-origin", "FAIL", "high"],
  ["stateful-get", "transport-stateless-verbs", "FAIL", "high"],
  ["session-id", "stateless-no-session-id", "FAIL", "high"],
  ["icon-html", "server-icons", "FAIL", "medium"],
  ["malformed-icon", "server-icons", "FAIL", "medium"],
  ["cross-origin-icons", "server-icons", "SKIP", "none"],
  ["http-website", "server-website", "FAIL", "medium"],
  ["long-instructions", "instructions-budget", "FAIL", "medium"],
  ["deprecated-caps", "deprecated-capabilities", "WARN", "low"],
  ["bad-annotations", "tool-annotation-contradiction", "FAIL", "high"],
  ["weak-tool", "tool-namespacing", "WARN", "low"],
  ["weak-tool", "tool-descriptions", "WARN", "medium"],
  ["flat-ui-only", "mcp-apps-deprecated-flat-uri", "WARN", "medium"],
  ["stripped-ui", "mcp-apps-hash-acme_open_report", "FAIL", "high"],
  ["bad-contents", `mcp-apps-read-${UI_URI}`, "FAIL", "high"],
  [`external-bundle`, `mcp-apps-inline-${UI_URI}`, "FAIL", "high"],
  [`dev-url`, `mcp-apps-dev-url-${UI_URI}`, "FAIL", "high"],
  [`skill-digest`, `skills-digest-triage-invoices`, "FAIL", "high"],
  ["task-500", "tasks-unknown-id", "FAIL", "high"],
]) {
  test(`flags fault ${fault} on ${findingId}`, async (t) => {
    const { base, endpoint } = await startFixture(t, fault);
    const report = await runRemoteMcpAudit({
      ...baseOpts,
      url: endpoint,
      expectedIssuer: `${base}/oauth`,
      expectedAppHashes: ["external-bundle", "dev-url", "bad-contents"].includes(fault) ? {} : baseOpts.expectedAppHashes,
      requiredTools: fault === "weak-tool" ? [] : baseOpts.requiredTools,
    });
    const found = report.findings.find((f) => f.id === findingId);
    assert.ok(found, `Expected finding ${findingId}`);
    assert.equal(found.status, expectedStatus);
    assert.equal(found.severity, expectedSeverity);
    if (fault === "dcr-only") assert.equal(report.counts.fail, 0);
  });
}

test("auditRepoConfig detects outdated SDKs, stateful handlers, widget issues, and invalid skills", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "remote-mcp-repo-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  fs.mkdirSync(path.join(dir, "backend"), { recursive: true });
  fs.mkdirSync(path.join(dir, "apps/web"), { recursive: true });
  fs.writeFileSync(path.join(dir, "backend/go.mod"), "module example.com/app\nrequire github.com/modelcontextprotocol/go-sdk v1.5.0\n");
  fs.writeFileSync(
    path.join(dir, "apps/web/package.json"),
    JSON.stringify({ dependencies: { "@modelcontextprotocol/sdk": "^1.24.0", "@modelcontextprotocol/ext-apps": "1.9.0" } }),
  );
  fs.writeFileSync(
    path.join(dir, "backend/server.ts"),
    'const t = new StreamableHTTPServerTransport({ sessionIdGenerator: () => "abc" });\napp.get("/sse", handler);\n',
  );
  const widgetPath = path.join(dir, "widget.html");
  fs.writeFileSync(widgetPath, '<style>body{background:light-dark(#fff,#000)}</style><script src="/@vite/client"></script>');
  const skillsDir = path.join(dir, "server-skills");
  fs.mkdirSync(path.join(skillsDir, "BadSkill"), { recursive: true });
  fs.writeFileSync(path.join(skillsDir, "BadSkill/SKILL.md"), "---\nname: Bad_Skill\n---\nbody");

  const findings = Object.fromEntries(auditRepoConfig({ repoDir: dir, widgetFiles: [widgetPath], skillsDir }).map((f) => [f.id, f]));
  assert.equal(findings["repo-go-sdk"].status, "WARN");
  assert.equal(findings["repo-ts-sdk-legacy"].status, "WARN");
  assert.equal(findings["repo-ext-apps"].status, "WARN");
  assert.equal(findings["repo-stateless-markers"].status, "WARN");
  assert.equal(findings["repo-origin-guard"].status, "WARN");
  assert.equal(findings["widget-inline-widget.html"].status, "FAIL");
  assert.equal(findings["widget-theme-widget.html"].status, "WARN");
  assert.equal(findings["skills-dir"].status, "FAIL");
});

async function runCli(args, env) {
  try {
    const res = await runFile(process.execPath, [CLI_PATH, ...args], { encoding: "utf8", env });
    return { status: 0, stdout: res.stdout, stderr: res.stderr };
  } catch (err) {
    return { status: err.code ?? 1, stdout: err.stdout || "", stderr: err.stderr || "" };
  }
}

test("CLI outputs markdown and json cleanly, gates failures, and redacts token env", async (t) => {
  const { endpoint } = await startFixture(t);
  const okRun = await runCli(
    ["--url", endpoint, "--token-env", "MCP_QA_TOKEN", "--require-server-card", "--markdown"],
    { ...process.env, MCP_QA_TOKEN: TOKEN },
  );
  assert.equal(okRun.status, 0, okRun.stderr);
  assert.match(okRun.stdout, /# Remote MCP Audit Report/);
  assert.ok(!okRun.stdout.includes(TOKEN) && !okRun.stderr.includes(TOKEN));

  const badFixture = await startFixture(t, "session-id");
  const failRun = await runCli(
    ["--url", badFixture.endpoint, "--token-env", "MCP_QA_TOKEN", "--json"],
    { ...process.env, MCP_QA_TOKEN: TOKEN },
  );
  assert.equal(failRun.status, 1);
  const parsed = JSON.parse(failRun.stdout);
  assert.equal(parsed.passed, false);
  assert.ok(!failRun.stdout.includes(TOKEN) && !failRun.stderr.includes(TOKEN));

  const removedOnly = await startFixture(t, "removed-present");
  const skipOauthReport = await runRemoteMcpAudit({
    url: removedOnly.endpoint,
    skipOAuth: true,
    removedPaths: ["/api/mcp"],
  });
  assert.equal(skipOauthReport.findings.find((f) => f.id === "oauth-removed-paths")?.status, "FAIL");

  const unsetEnvRun = await runCli(["--url", endpoint, "--token-env", "UNSET_AUDIT_TOKEN_VAR", "--json"], process.env);
  assert.equal(unsetEnvRun.status, 1);
  assert.ok(JSON.parse(unsetEnvRun.stdout).findings.some((f) => f.id === "token-env-unset" && f.status === "FAIL"));

  const badIntRun = await runCli(["--repo", ".", "--max-tools", "10abc"], process.env);
  assert.equal(badIntRun.status, 2);
});

test("handles query URLs and legacy --protocol both fallback", async (t) => {
  const { endpoint } = await startFixture(t);
  const queryReport = await runRemoteMcpAudit({ url: `${endpoint}?tenant=acme`, token: TOKEN });
  assert.equal(queryReport.findings.find((f) => f.id === "server-card")?.status, "PASS");

  const legacyServer = await startFixture(t, "legacy-only");
  const fallbackReport = await runRemoteMcpAudit({
    url: legacyServer.endpoint,
    token: TOKEN,
    protocol: "both",
    requiredTools: ["acme_open_report"],
  });
  assert.equal(fallbackReport.findings.find((f) => f.id === "discover-2026")?.status, "FAIL");
  assert.equal(fallbackReport.findings.find((f) => f.id === "legacy-2025-compat")?.status, "PASS");
  assert.equal(fallbackReport.findings.find((f) => f.id === "tools-list")?.status, "PASS");
});

test("audits unreachable targets cleanly and preserves URL strings in Origin check", async (t) => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "tests-parent-"));
  const repoDir = path.join(rootDir, "tests/my-app");
  t.after(() => fs.rmSync(rootDir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(repoDir, "skills/triage-item"), { recursive: true });
  fs.writeFileSync(
    path.join(repoDir, "package.json"),
    JSON.stringify({ dependencies: { "@modelcontextprotocol/server": "workspace:*", "@modelcontextprotocol/ext-apps": "^2" } }),
  );
  fs.writeFileSync(
    path.join(repoDir, "mcp.ts"),
    'const docs = "https://example.com/docs"; export function check(h) { return h.Origin ? new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined }) : 403; }',
  );
  const singleSkillFile = path.join(repoDir, "skills/triage-item/SKILL.md");
  fs.writeFileSync(
    singleSkillFile,
    "---\nname: triage-item\ndescription: >\n  Review pending items and escalate\n  high-risk requests.\n---\n\n# Triage Item\n",
  );

  const deadReport = await runRemoteMcpAudit({
    url: "http://127.0.0.1:1/mcp",
    token: TOKEN,
    repo: repoDir,
    skillsDir: path.join(repoDir, "skills"),
  });
  assert.equal(deadReport.passed, false);
  assert.equal(deadReport.findings.find((f) => f.id === "oauth-challenge")?.status, "FAIL");
  assert.equal(deadReport.findings.find((f) => f.id === "transport-unauth")?.status, "FAIL");
  assert.equal(deadReport.findings.find((f) => f.id === "transport-origin")?.status, "FAIL");
  assert.equal(deadReport.findings.find((f) => f.id === "discover-2026")?.status, "FAIL");
  assert.equal(deadReport.findings.find((f) => f.id === "repo-ts-sdk")?.status, "PASS");
  assert.equal(deadReport.findings.find((f) => f.id === "repo-ext-apps")?.status, "PASS");
  assert.equal(deadReport.findings.find((f) => f.id === "repo-origin-guard")?.status, "PASS");
  assert.equal(deadReport.findings.find((f) => f.id === "skills-dir")?.status, "PASS");

  const singleSkillFindings = auditRepoConfig({ skillsDir: singleSkillFile });
  assert.equal(singleSkillFindings.find((f) => f.id === "skills-dir")?.status, "PASS");
});
