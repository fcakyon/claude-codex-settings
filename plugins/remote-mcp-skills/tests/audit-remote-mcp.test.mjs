import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  auditLiveEndpoint,
  auditRepoConfig,
  runRemoteMcpAudit,
  runRemoteMcpAuditAsync,
} from "../skills/remote-mcp/scripts/audit-remote-mcp.mjs";

const runFile = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI_PATH = path.resolve(__dirname, "../skills/remote-mcp/scripts/audit-remote-mcp.mjs");

async function runCli(args) {
  try {
    const res = await runFile(process.execPath, [CLI_PATH, ...args], { env: process.env });
    return { status: 0, stdout: res.stdout, stderr: res.stderr };
  } catch (err) {
    return { status: typeof err.code === "number" ? err.code : 2, stdout: err.stdout || "", stderr: err.stderr || "" };
  }
}

async function startMockServer(t, handler) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  t.after(() => {
    server.closeAllConnections?.();
    return new Promise((resolve) => server.close(resolve));
  });
  return { server, baseUrl };
}

function getRawOrigins(req) {
  const values = [];
  for (let i = 0; i < req.rawHeaders.length; i += 2) {
    if (req.rawHeaders[i].toLowerCase() === "origin") values.push(req.rawHeaders[i + 1]);
  }
  return values;
}

test("flags outdated/pre-release SDKs, stateful/SSE/session handlers, widget leaks, and invalid SKILL.md", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-audit-bad-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  fs.mkdirSync(path.join(dir, "apps/v2-old"), { recursive: true });
  fs.mkdirSync(path.join(dir, "skills/Bad_Skill"), { recursive: true });
  fs.writeFileSync(path.join(dir, "go.mod"), "module example.com/app\n\nrequire github.com/modelcontextprotocol/go-sdk v1.8.0-rc.1\n");
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ dependencies: { "@modelcontextprotocol/sdk": "^1.25.0", "@modelcontextprotocol/ext-apps": "^2.0.1" } }));
  fs.writeFileSync(path.join(dir, "apps/v2-old/package.json"), JSON.stringify({ dependencies: { "@modelcontextprotocol/server": "^2.3.9" } }));
  fs.writeFileSync(
    path.join(dir, "server.ts"),
    'export const t = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: () => "abc" });\nexport const sse = new SSEServerTransport("/sse");\nh.set("mcp-session-id", id);',
  );
  fs.writeFileSync(
    path.join(dir, "server.go"),
    'package main\nfunc mount() { _ = mcp.NewStreamableHTTPHandler(nil, &mcp.StreamableHTTPOptions{JSONResponse: true}) }',
  );
  const badWidget = path.join(dir, "widget.html");
  fs.writeFileSync(
    badWidget,
    '<!doctype html><style>body{color:light-dark(#000,#fff)}</style><script src="/@vite/client"></script><link rel="stylesheet" href="/a.css">',
  );
  fs.writeFileSync(path.join(dir, "skills/Bad_Skill/SKILL.md"), "---\nname: Bad_Skill\n---\n");

  const findings = auditRepoConfig({ repoDir: dir, widgetFiles: [badWidget, dir], skillsDir: path.join(dir, "skills"), maxWidgetBytes: 40 });
  const byId = Object.fromEntries(findings.map((f) => [f.id, f]));
  assert.equal(byId["repo-go-sdk"].status, "WARN");
  assert.equal(byId["repo-ts-sdk-legacy"].status, "WARN");
  assert.equal(byId["repo-ts-sdk"].status, "WARN");
  assert.equal(byId["repo-ext-apps"].status, "WARN");
  assert.equal(byId["repo-stateless-markers"].status, "WARN");
  assert.match(byId["repo-stateless-markers"].detail, /sessionIdGenerator/);
  assert.match(byId["repo-stateless-markers"].detail, /legacy SSE/);
  assert.match(byId["repo-stateless-markers"].detail, /Mcp-Session-Id/);
  assert.match(byId["repo-stateless-markers"].detail, /Stateless: true/);
  assert.equal(byId["repo-origin-guard"].status, "WARN");
  assert.equal(byId["repo-server-card"].status, "WARN");
  assert.equal(byId["widget-inline-widget.html"].status, "FAIL");
  assert.equal(byId["widget-dev-widget.html"].status, "FAIL");
  assert.equal(byId["widget-size-widget.html"].status, "WARN");
  assert.equal(byId["widget-theme-widget.html"].status, "WARN");
  assert.equal(byId[`widget-file-${path.basename(dir)}`].status, "FAIL");
  assert.equal(byId["skills-dir"].status, "FAIL");

  for (const f of findings.filter((item) => item.status === "WARN" || item.status === "FAIL")) {
    assert.ok(typeof f.action === "string" && f.action.length > 0, `expected action for ${f.id}`);
  }
});

test("passes compliant monorepos with lowercase origin, private fields, Go raw strings, comments, data-src widgets, and YAML scalars", (t) => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-audit-good-"));
  const repoDir = path.join(rootDir, "tests/my-app");
  t.after(() => fs.rmSync(rootDir, { recursive: true, force: true }));

  fs.mkdirSync(path.join(repoDir, "apps/web"), { recursive: true });
  fs.mkdirSync(path.join(repoDir, "apps/api"), { recursive: true });
  fs.mkdirSync(path.join(repoDir, "skills/triage-item"), { recursive: true });
  fs.mkdirSync(path.join(repoDir, "skills/wrapped-item"), { recursive: true });

  fs.writeFileSync(path.join(repoDir, "go.mod"), "module example.com/app\n\nrequire github.com/modelcontextprotocol/go-sdk v1.8.0\n");
  fs.writeFileSync(
    path.join(repoDir, "package.json"),
    JSON.stringify({ dependencies: { "@modelcontextprotocol/server": "workspace:*", "@modelcontextprotocol/ext-apps": "^2" } }),
  );
  fs.writeFileSync(
    path.join(repoDir, "apps/web/package.json"),
    JSON.stringify({ dependencies: { "@modelcontextprotocol/server": "2.4.0", "@modelcontextprotocol/ext-apps": "file:../local-2.0.1" } }),
  );
  fs.writeFileSync(
    path.join(repoDir, "apps/api/mcp.ts"),
    [
      'const docs = "https://example.com/docs";',
      "// new SSEServerTransport('/sse') commented out",
      'const routes = ["/mcp/server-card", "/.well-known/ai-catalog.json"];',
      'export class Gate { #allow(o) { return o === docs; } handle(req) { return this.#allow(req.headers.get("origin")) ? new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined }) : 403; } }',
    ].join("\n"),
  );
  fs.writeFileSync(
    path.join(repoDir, "apps/api/mcp.go"),
    'package main\nvar pattern = `raw\\`\nfunc mount() { _ = mcp.NewStreamableHTTPHandler(nil, &mcp.StreamableHTTPOptions{Stateless: true}) }',
  );

  const cleanWidget = path.join(repoDir, "widget.html");
  fs.writeFileSync(
    cleanWidget,
    '<!doctype html><style>:root{color-scheme:light dark;color:light-dark(#111,#eee);}</style><script data-src="x">window.x=1;</script>',
  );
  const blockSkill = path.join(repoDir, "skills/triage-item/SKILL.md");
  fs.writeFileSync(
    blockSkill,
    "---\nname: triage-item\ndescription: >\n  Review pending items and escalate\n  high-risk requests.\n---",
  );
  fs.writeFileSync(
    path.join(repoDir, "skills/wrapped-item/SKILL.md"),
    "---\nname: wrapped-item\ndescription: Summarize weekly updates\n  for operations leads.\n---\n\nBody.\n",
  );

  const report = runRemoteMcpAudit({ repo: repoDir, widgetFiles: [cleanWidget], skillsDir: path.join(repoDir, "skills") });
  assert.equal(report.passed, true);
  assert.equal(report.counts.fail, 0);
  assert.equal(report.counts.warn, 0);
  assert.deepEqual(report.actions, []);
  const tsSdkFindings = report.findings.filter((f) => f.id.startsWith("repo-ts-sdk") && f.status === "PASS");
  assert.equal(tsSdkFindings.length, 2);
  assert.equal(new Set(tsSdkFindings.map((f) => f.id)).size, 2);
  assert.equal(report.findings.find((f) => f.id === "repo-stateless-markers")?.status, "PASS");
  assert.equal(report.findings.find((f) => f.id === "repo-origin-guard")?.status, "PASS");
  assert.equal(report.findings.find((f) => f.id === "widget-bundle-widget.html")?.status, "PASS");
  assert.equal(report.findings.find((f) => f.id === "skills-dir")?.status, "PASS");

  const singleSkill = auditRepoConfig({ skillsDir: blockSkill });
  assert.equal(singleSkill.find((f) => f.id === "skills-dir")?.status, "PASS");
});

test("CLI outputs markdown/json/actions cleanly, enforces --fail-on medium/none gates, and rejects invalid arguments", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-audit-cli-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const widget = path.join(dir, "bad.html");
  fs.writeFileSync(widget, '<script src="/main.js"></script>');
  fs.mkdirSync(path.join(dir, "skills/bad"), { recursive: true });
  fs.writeFileSync(path.join(dir, "skills/bad/SKILL.md"), "---\nname: bad\n---\n\nMissing.\n");

  const jsonRun = await runCli(["--widget-file", widget, "--json"]);
  assert.equal(jsonRun.status, 1);
  const parsed = JSON.parse(jsonRun.stdout);
  assert.equal(parsed.tool, "audit-remote-mcp");
  assert.equal(parsed.passed, false);
  assert.equal(parsed.counts.fail, 1);
  assert.equal(parsed.actions[0].priority, "P0");
  assert.equal(parsed.actions[0].id, "widget-inline-bad.html");

  const textRun = await runCli(["--widget-file", widget]);
  assert.equal(textRun.status, 1);
  assert.match(textRun.stdout, /^Actions:\n- \[P0\] widget-inline-bad\.html:/m);

  const medRun = await runCli(["--skills-dir", path.join(dir, "skills"), "--fail-on", "medium"]);
  assert.equal(medRun.status, 1);

  const mdRun = await runCli(["--widget-file", widget, "--fail-on", "none", "--markdown"]);
  assert.equal(mdRun.status, 0);
  assert.match(mdRun.stdout, /^# Remote MCP Static Audit Report/m);
  assert.match(mdRun.stdout, /widget-inline-bad\.html/);
  assert.match(mdRun.stdout, /## Prioritized Actions/);
  assert.match(mdRun.stdout, /\*\*\[P0\]\*\* `widget-inline-bad\.html`/);

  for (const badArgs of [
    ["--repo", dir, "--max-widget-bytes", "10abc"],
    ["--repo", dir, "--timeout-ms", "0"],
    ["--url", "ftp://example.com/mcp"],
    ["--repo", dir, "--unknown-flag"],
  ]) {
    const res = await runCli(badArgs);
    assert.equal(res.status, 2);
  }
});

test("regression fixes: Stateless variable expression, false values, non-server dir exclusions, and Go Header.Get vs Header.Values", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-audit-reg-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  fs.mkdirSync(path.join(dir, "server"), { recursive: true });
  for (const nonServer of [".agents/qa", "qa", "e2e", "scripts", "docs", "fixtures"]) {
    fs.mkdirSync(path.join(dir, nonServer), { recursive: true });
    fs.writeFileSync(
      path.join(dir, nonServer, "helper.ts"),
      'export function fakeGuard(o: string) { return o ? 403 : 200; }\n// origin\n',
    );
  }

  fs.writeFileSync(
    path.join(dir, "server/mcp.go"),
    [
      "package server",
      'import "net/http"',
      "func mount(stateless bool, jsonResp bool) {",
      '  _ = "/mcp/server-card"',
      '  _ = "/.well-known/ai-catalog.json"',
      "  _ = mcp.NewStreamableHTTPHandler(nil, &mcp.StreamableHTTPOptions{Stateless: stateless, JSONResponse: jsonResp || stateless})",
      "}",
    ].join("\n"),
  );
  fs.writeFileSync(
    path.join(dir, "server/oauth.go"),
    [
      "package server",
      'func check(r *http.Request) int { if o := r.Header.Get("Origin"); o != "" { return 401 }; return 200 }',
    ].join("\n"),
  );

  const findings = auditRepoConfig({ repoDir: dir });
  const byId = Object.fromEntries(findings.map((f) => [f.id, f]));
  assert.equal(byId["repo-stateless-markers"].status, "PASS");
  assert.equal(byId["repo-origin-guard"].status, "WARN");
  assert.equal(byId["repo-origin-single-header"].status, "WARN");
  assert.equal(byId["repo-origin-single-header"].severity, "medium");

  fs.writeFileSync(
    path.join(dir, "server/mcp.go"),
    [
      "package server",
      "func mount() {",
      '  _ = "/mcp/server-card"',
      '  _ = "/.well-known/ai-catalog.json"',
      "  _ = mcp.NewStreamableHTTPHandler(nil, &mcp.StreamableHTTPOptions{Stateless: false, JSONResponse: false})",
      "}",
    ].join("\n"),
  );
  fs.writeFileSync(
    path.join(dir, "server/oauth.go"),
    [
      "package server",
      'func check(r *http.Request) int { origins := r.Header.Values("Origin"); if len(origins) > 1 { return 403 }; return 200 }',
    ].join("\n"),
  );

  const updated = auditRepoConfig({ repoDir: dir });
  const updatedById = Object.fromEntries(updated.map((f) => [f.id, f]));
  assert.equal(updatedById["repo-stateless-markers"].status, "WARN");
  assert.match(updatedById["repo-stateless-markers"].detail, /Stateless: false/);
  assert.match(updatedById["repo-stateless-markers"].detail, /JSONResponse: false/);
  assert.equal(updatedById["repo-origin-guard"].status, "PASS");
  assert.equal(updatedById["repo-origin-single-header"], undefined);
});

test("new --repo checks flag deprecated ui/resourceUri, IPv4-only loopback, missing OIDC alias, missing Server Card, and unconditional public SetCacheable", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-audit-new-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  fs.mkdirSync(path.join(dir, "backend"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "backend/mcp.go"),
    [
      "package backend",
      'func mount() { _ = mcp.NewStreamableHTTPHandler(nil, &mcp.StreamableHTTPOptions{Stateless: true}) }',
      "var opts = mcp.ServerOptions{",
      '  SetCacheable: func(_ context.Context, _ mcp.Request, c *mcp.Cacheable) { c.TTLMs, c.CacheScope = 300000, "public" },',
      "}",
      'var meta = mcp.Meta{"ui": map[string]any{"resourceUri": "ui://app/v.html"}, "ui/resourceUri": "ui://app/v.html"}',
    ].join("\n"),
  );
  fs.writeFileSync(
    path.join(dir, "backend/oauth.go"),
    [
      "package backend",
      "func loopback(host string) bool { return host == \"localhost\" || host == \"127.0.0.1\" }",
      'func guard(r *http.Request) int { if len(r.Header.Values("Origin")) > 1 { return 403 }; return 200 }',
      'const asmPath = "/.well-known/oauth-authorization-server"',
    ].join("\n"),
  );
  fs.writeFileSync(
    path.join(dir, "backend/client.go"),
    [
      "package backend",
      'var c = &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}',
      'var local = "http://localhost:8090" + "http://127.0.0.1:8090"',
    ].join("\n"),
  );

  const badFindings = auditRepoConfig({ repoDir: dir });
  const badById = Object.fromEntries(badFindings.map((f) => [f.id, f]));
  assert.equal(badById["repo-deprecated-ui-meta"]?.status, "WARN");
  assert.equal(badById["repo-deprecated-ui-meta"]?.severity, "medium");
  assert.equal(badById["repo-ipv6-loopback"]?.status, "WARN");
  assert.equal(badById["repo-ipv6-loopback"]?.severity, "medium");
  assert.match(badById["repo-ipv6-loopback"].detail, /backend\/oauth\.go/);
  assert.doesNotMatch(badById["repo-ipv6-loopback"].detail, /backend\/client\.go/);
  assert.equal(badById["repo-openid-config"]?.status, "WARN");
  assert.equal(badById["repo-openid-config"]?.severity, "medium");
  assert.equal(badById["repo-server-card"]?.status, "WARN");
  assert.equal(badById["repo-server-card"]?.severity, "low");
  assert.equal(badById["repo-cacheable-scope"]?.status, "WARN");
  assert.equal(badById["repo-cacheable-scope"]?.severity, "medium");

  fs.mkdirSync(path.join(dir, "public/.well-known"), { recursive: true });
  fs.writeFileSync(path.join(dir, "public/.well-known/ai-catalog.json"), '{"specVersion":"1.0","entries":[]}');
  fs.writeFileSync(
    path.join(dir, "backend/mcp.go"),
    [
      "package backend",
      'func mount() { _ = mcp.NewStreamableHTTPHandler(nil, &mcp.StreamableHTTPOptions{Stateless: true}) }',
      'const cardPath = "/mcp/server-card"',
      "var opts = mcp.ServerOptions{",
      "  SetCacheable: func(_ context.Context, req mcp.Request, c *mcp.Cacheable) {",
      "    switch req.(type) {",
      '    case *mcp.DiscoverRequest: c.TTLMs, c.CacheScope = 300000, "public"',
      '    default: c.TTLMs, c.CacheScope = 0, "private"',
      "    }",
      "  },",
      "}",
      'var meta = mcp.Meta{"ui": map[string]any{"resourceUri": "ui://app/v.html"}}',
    ].join("\n"),
  );
  fs.writeFileSync(
    path.join(dir, "backend/oauth.go"),
    [
      "package backend",
      'func loopback(host string) bool { return host == "localhost" || host == "127.0.0.1" || host == "::1" }',
      'func guard(r *http.Request) int { if len(r.Header.Values("Origin")) > 1 { return 403 }; return 200 }',
      'const asmPath = "/.well-known/oauth-authorization-server"',
      'const oidcPath = "/.well-known/openid-configuration"',
    ].join("\n"),
  );

  const cleanReport = runRemoteMcpAudit({ repo: dir });
  assert.equal(cleanReport.counts.warn, 0);
  assert.equal(cleanReport.counts.fail, 0);
  assert.deepEqual(cleanReport.actions, []);
});

test("safe built-widget auto-discovery inspects built bundles while skipping Vite dev entries and respects explicit --widget-file", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-audit-widgets-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  for (const rel of [
    "web/widget.html",
    "apps/web/mcp-app.html",
    "public/mcp-app.html",
    "pb_public/widget.html",
    "widget/widget.html",
    "dist-widget/view.html",
  ]) {
    fs.mkdirSync(path.join(dir, path.dirname(rel)), { recursive: true });
  }

  fs.writeFileSync(path.join(dir, "web/widget.html"), '<!doctype html><script type="module" src="/src/widget.tsx"></script>');
  fs.writeFileSync(path.join(dir, "apps/web/mcp-app.html"), '<!doctype html><script src="/src/main.tsx" type="module"></script>');
  fs.writeFileSync(path.join(dir, "public/mcp-app.html"), "<!doctype html><script>window.a=1;</script>");
  fs.writeFileSync(path.join(dir, "pb_public/widget.html"), "<!doctype html><script>window.b=1;</script>");
  fs.writeFileSync(path.join(dir, "widget/widget.html"), "<!doctype html><script>window.c=1;</script>");
  fs.writeFileSync(path.join(dir, "dist-widget/view.html"), "<!doctype html><script>window.d=1;</script>");

  const autoFindings = auditRepoConfig({ repoDir: dir });
  const ids = autoFindings.map((f) => f.id);
  assert.ok(ids.includes("widget-bundle-public/mcp-app.html"));
  assert.ok(ids.includes("widget-bundle-pb_public/widget.html"));
  assert.ok(ids.includes("widget-bundle-widget/widget.html"));
  assert.ok(ids.includes("widget-bundle-dist-widget/view.html"));
  assert.equal(ids.some((id) => id.includes("web/widget.html") || id.includes("apps/web/mcp-app.html")), false);

  const explicitFindings = auditRepoConfig({ repoDir: dir, widgetFiles: [path.join(dir, "dist-widget/view.html")] });
  assert.equal(explicitFindings.filter((f) => f.category === "ui").length, 1);
  assert.equal(explicitFindings[0].id, "widget-bundle-view.html");
});

test("prioritized actions sort P0 > P1 > P2 and FAIL before WARN within the same severity", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-audit-prio-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  fs.mkdirSync(path.join(dir, "skills"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "server.ts"),
    'export const t = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: () => "x" });',
  );
  const badWidget = path.join(dir, "widget.html");
  fs.writeFileSync(badWidget, '<script src="/app.js"></script>');

  const report = runRemoteMcpAudit({ repo: dir, widgetFiles: [badWidget], skillsDir: path.join(dir, "skills") });
  assert.deepEqual(
    report.actions.map((a) => `${a.priority}:${a.status}:${a.id}`),
    [
      "P0:FAIL:widget-inline-widget.html",
      "P1:WARN:repo-stateless-markers",
      "P1:WARN:repo-origin-guard",
      "P2:WARN:repo-server-card",
      "P2:WARN:skills-dir",
    ],
  );
});

test("live probing passes compliant mock servers across base URL, /mcp, and custom path", async (t) => {
  const PNG_1X1 = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  );
  const { baseUrl } = await startMockServer(t, (req, res) => {
    const reqUrl = new URL(req.url, "http://127.0.0.1");
    const pathName = reqUrl.pathname;

    if (pathName === "/mcp" || pathName === "/v1/mcp") {
      const origins = getRawOrigins(req);
      if (origins.length > 1 || (origins.length === 1 && origins[0] !== baseUrl)) {
        res.writeHead(403, { "Content-Type": "text/plain" });
        res.end("Forbidden");
        return;
      }
      res.writeHead(401, {
        "WWW-Authenticate": `Bearer resource_metadata="${baseUrl}/.well-known/oauth-protected-resource${pathName}"`,
      });
      res.end("Unauthorized");
      return;
    }

    if (
      pathName === "/.well-known/oauth-protected-resource" ||
      pathName === "/.well-known/oauth-protected-resource/" ||
      pathName === "/.well-known/oauth-protected-resource/mcp" ||
      pathName === "/.well-known/oauth-protected-resource/v1/mcp"
    ) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          resource: `${baseUrl}/mcp`,
          authorization_servers: [baseUrl],
          bearer_methods_supported: ["header"],
          resource_policy_uri: `${baseUrl}/privacy`,
          resource_documentation: `${baseUrl}/docs`,
        }),
      );
      return;
    }

    if (pathName === "/.well-known/oauth-authorization-server" || pathName === "/.well-known/openid-configuration") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          issuer: baseUrl,
          authorization_endpoint: `${baseUrl}/authorize`,
          token_endpoint: `${baseUrl}/oauth/token`,
          code_challenge_methods_supported: ["S256"],
          client_id_metadata_document_supported: true,
          authorization_response_iss_parameter_supported: true,
        }),
      );
      return;
    }

    if (pathName === "/authorize") {
      res.writeHead(400, {
        "X-Frame-Options": "DENY",
        "Content-Security-Policy": "default-src 'self'; frame-ancestors 'none'",
        "Cache-Control": "no-store",
        "Content-Type": "text/plain",
      });
      res.end("invalid_client");
      return;
    }

    if (pathName === "/mcp/server-card" || pathName === "/v1/mcp/server-card") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          $schema: "https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json",
          name: "com.example/mock-app",
          version: "1.0.0",
          icons: [{ src: `${baseUrl}/icon.png`, mimeType: "image/png", sizes: ["192x192"] }],
          remotes: [{ type: "streamable-http", url: `${baseUrl}${pathName.replace(/\/server-card$/, "")}` }],
        }),
      );
      return;
    }

    if (pathName === "/.well-known/ai-catalog.json") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          specVersion: "1.0",
          entries: [{ type: "application/mcp-server-card+json", url: `${baseUrl}/mcp/server-card` }],
        }),
      );
      return;
    }

    if (pathName === "/icon.png") {
      res.writeHead(200, { "Content-Type": "image/png" });
      res.end(PNG_1X1);
      return;
    }

    res.writeHead(404).end();
  });

  for (const targetUrl of [baseUrl, `${baseUrl}/mcp`, `${baseUrl}/v1/mcp`]) {
    const report = await runRemoteMcpAuditAsync({ url: targetUrl, timeoutMs: 3000 });
    assert.equal(report.passed, true, `expected pass for ${targetUrl}`);
    assert.equal(report.counts.pass, 6);
    assert.equal(report.counts.warn, 0);
    assert.equal(report.counts.fail, 0);
    assert.deepEqual(report.actions, []);
  }

  const cliJson = await runCli(["--url", baseUrl, "--timeout-ms", "3000", "--json"]);
  assert.equal(cliJson.status, 0);
  const parsed = JSON.parse(cliJson.stdout);
  assert.equal(parsed.counts.pass, 6);
  assert.equal(parsed.passed, true);

  const cliMd = await runCli(["--url", baseUrl, "--markdown"]);
  assert.equal(cliMd.status, 0);
  assert.match(cliMd.stdout, /^# Remote MCP Audit Report/m);
});

test("live probing flags high-severity failures, open redirects, mismatched OIDC, and HTML fallback icons", async (t) => {
  const { baseUrl } = await startMockServer(t, (req, res) => {
    const reqUrl = new URL(req.url, "http://127.0.0.1");
    const pathName = reqUrl.pathname;

    if (pathName === "/mcp") {
      const origin = req.headers.origin;
      if (origin === "https://evil.example") {
        res.writeHead(401).end();
        return;
      }
      if (origin === "null") {
        res.writeHead(200).end("{}");
        return;
      }
      if (req.method === "GET") {
        res.writeHead(405, { Allow: "POST" }).end();
        return;
      }
      if (req.method === "POST") {
        res.writeHead(401, { "WWW-Authenticate": "Bearer" }).end();
        return;
      }
      res.writeHead(200).end("{}");
      return;
    }

    if (pathName === "/.well-known/oauth-protected-resource") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ resource: `${baseUrl}/mcp`, authorization_servers: [baseUrl], bearer_methods_supported: ["header"] }));
      return;
    }
    if (pathName === "/.well-known/oauth-protected-resource/") {
      res.writeHead(404).end();
      return;
    }
    if (pathName === "/.well-known/oauth-protected-resource/mcp") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ resource: "", authorization_servers: [], bearer_methods_supported: ["body"] }));
      return;
    }

    if (pathName === "/.well-known/oauth-authorization-server") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          issuer: baseUrl,
          authorization_endpoint: `${baseUrl}/authorize`,
          token_endpoint: `${baseUrl}/token`,
          code_challenge_methods_supported: ["plain"],
        }),
      );
      return;
    }
    if (pathName === "/.well-known/openid-configuration") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          issuer: "https://different-issuer.example",
          authorization_endpoint: `${baseUrl}/authorize`,
          token_endpoint: `${baseUrl}/token`,
        }),
      );
      return;
    }

    if (pathName === "/authorize") {
      const cb = reqUrl.searchParams.get("redirect_uri") || "https://evil.example/cb";
      res.writeHead(302, { Location: `${cb}?error=access_denied` }).end();
      return;
    }

    if (pathName === "/mcp/server-card") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          name: "not-reverse-dns",
          icons: [{ src: `${baseUrl}/icon.png` }],
          remotes: [],
        }),
      );
      return;
    }
    if (pathName === "/.well-known/ai-catalog.json") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ specVersion: "1.0", entries: [] }));
      return;
    }
    if (pathName === "/icon.png") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end("<!doctype html><html>SPA fallback</html>");
      return;
    }

    res.writeHead(404).end();
  });

  const report = await runRemoteMcpAuditAsync({ url: baseUrl, timeoutMs: 3000 });
  const byId = Object.fromEntries(report.findings.map((f) => [f.id, f]));
  assert.equal(report.passed, false);
  assert.equal(report.counts.fail, 6);

  assert.equal(byId["live-mcp-auth-methods"].status, "FAIL");
  assert.equal(byId["live-mcp-auth-methods"].severity, "high");
  assert.match(byId["live-mcp-auth-methods"].detail, /GET: returned 405/);
  assert.match(byId["live-mcp-auth-methods"].detail, /POST: 401 WWW-Authenticate missing resource_metadata/);
  assert.match(byId["live-mcp-auth-methods"].detail, /DELETE: returned 200/);

  assert.equal(byId["live-origin-guard"].status, "FAIL");
  assert.equal(byId["live-origin-guard"].severity, "high");

  assert.equal(byId["live-prm"].status, "FAIL");
  assert.equal(byId["live-prm"].severity, "high");

  assert.equal(byId["live-asm"].status, "FAIL");
  assert.equal(byId["live-asm"].severity, "high");
  assert.match(byId["live-asm"].detail, /S256/);
  assert.match(byId["live-asm"].detail, /OIDC issuer/);

  assert.equal(byId["live-authorize-headers"].status, "FAIL");
  assert.equal(byId["live-authorize-headers"].severity, "high");
  assert.match(byId["live-authorize-headers"].detail, /evil\.example/);

  assert.equal(byId["live-server-card"].status, "FAIL");
  assert.equal(byId["live-server-card"].severity, "medium");
  assert.match(byId["live-server-card"].detail, /reverse-DNS/);
  assert.match(byId["live-server-card"].detail, /remotes/);
  assert.match(byId["live-server-card"].detail, /text\/html/);

  assert.equal(report.actions.length, 6);
  assert.equal(report.actions[0].priority, "P0");
  assert.equal(report.actions[report.actions.length - 1].priority, "P1");
});

test("live probing emits medium/low warnings for duplicate Origin bypass, missing PRM docs, missing OIDC/CIMD, missing /authorize headers, and absent Server Card", async (t) => {
  const { baseUrl } = await startMockServer(t, (req, res) => {
    const reqUrl = new URL(req.url, "http://127.0.0.1");
    const pathName = reqUrl.pathname;

    if (pathName === "/mcp") {
      // Simulate Go Header.Get("Origin") reading only the first Origin header
      const firstOrigin = getRawOrigins(req)[0] || "";
      if (firstOrigin && firstOrigin !== baseUrl) {
        res.writeHead(403).end("Forbidden");
        return;
      }
      res.writeHead(401, {
        "WWW-Authenticate": `Bearer resource_metadata="${baseUrl}/.well-known/oauth-protected-resource/mcp"`,
      }).end("Unauthorized");
      return;
    }

    if (
      pathName === "/.well-known/oauth-protected-resource" ||
      pathName === "/.well-known/oauth-protected-resource/" ||
      pathName === "/.well-known/oauth-protected-resource/mcp"
    ) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          resource: `${baseUrl}/mcp`,
          authorization_servers: [baseUrl],
          bearer_methods_supported: ["header"],
        }),
      );
      return;
    }

    if (pathName === "/.well-known/oauth-authorization-server") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          issuer: baseUrl,
          authorization_endpoint: `${baseUrl}/authorize`,
          token_endpoint: `${baseUrl}/oauth/token`,
          code_challenge_methods_supported: ["S256"],
          client_id_metadata_document_supported: false,
        }),
      );
      return;
    }

    if (pathName === "/authorize") {
      res.writeHead(400, { "Content-Type": "text/plain" }).end("bad_request");
      return;
    }

    res.writeHead(404).end();
  });

  const report = await runRemoteMcpAuditAsync({ url: baseUrl, timeoutMs: 3000 });
  const byId = Object.fromEntries(report.findings.map((f) => [f.id, f]));
  assert.equal(report.passed, true);
  assert.equal(report.counts.fail, 0);
  assert.equal(report.counts.pass, 1);
  assert.equal(report.counts.warn, 5);

  assert.equal(byId["live-mcp-auth-methods"].status, "PASS");
  assert.equal(byId["live-origin-guard"].status, "WARN");
  assert.equal(byId["live-origin-guard"].severity, "medium");
  assert.equal(byId["live-prm"].status, "WARN");
  assert.equal(byId["live-prm"].severity, "low");
  assert.equal(byId["live-asm"].status, "WARN");
  assert.equal(byId["live-asm"].severity, "medium");
  assert.equal(byId["live-authorize-headers"].status, "WARN");
  assert.equal(byId["live-authorize-headers"].severity, "medium");
  assert.equal(byId["live-server-card"].status, "WARN");
  assert.equal(byId["live-server-card"].severity, "low");

  const strictReport = await runRemoteMcpAuditAsync({ url: baseUrl, failOn: "medium", timeoutMs: 3000 });
  assert.equal(strictReport.passed, true); // --fail-on medium only fails on FAIL findings, not WARN

  const invalid = await auditLiveEndpoint({ url: "not-a-url" });
  assert.equal(invalid[0].id, "live-url");
  assert.equal(invalid[0].status, "FAIL");
});
