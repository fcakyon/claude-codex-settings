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

async function runCli(args, env = process.env) {
  try {
    const res = await runFile(process.execPath, [CLI_PATH, ...args], { env });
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

test("warns when a native OAuth consent form is served with no-referrer", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-audit-consent-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const page = path.join(dir, "src/app/(account)/connect/authorize/page.tsx");
  const config = path.join(dir, "next.config.ts");
  fs.mkdirSync(path.dirname(page), { recursive: true });
  for (const { policy, control, warned } of [
    { policy: "no-referrer", control: '<form action="/authorize" method="post" />', warned: true },
    { policy: "no-referrer", control: '<form action={"/authorize"} method={"post"} onSubmit={logConsent} />', warned: true },
    { policy: "same-origin", control: '<form method="post" action="/authorize" />', warned: false },
    { policy: "no-referrer", control: '<form data-method="post" data-action="/authorize" />', warned: false },
    { policy: "no-referrer", control: '<form-panel method="post" action="/authorize" />', warned: false },
    { policy: "no-referrer", control: '<button onClick={approve}>Connect</button>', warned: false },
  ]) {
    // A no-referrer rule on the POST response alone does not control form navigation.
    fs.writeFileSync(config, `export default { async headers() { return [
      { source: "/authorize", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
      { headers: [{ value: "${policy}", key: "Referrer-Policy" }], source: "/connect/authorize" },
    ] } }`);
    fs.writeFileSync(page, `export default function Consent() { return ${control}; }`);
    const finding = auditRepoConfig({ repoDir: dir }).find(({ id }) => id === "repo-consent-referrer-policy");
    assert.equal(finding?.status, warned ? "WARN" : undefined);
    if (warned) assert.match(finding.detail, /next\.config\.ts.*\/connect\/authorize.*Origin: null/);
  }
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

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);

async function startCompliantMcpMockServer(t, { getAdvertiseReg = () => true, onMcp, onServerCard } = {}) {
  let baseUrl = "";
  const mock = await startMockServer(t, (req, res) => {
    const pathName = new URL(req.url, "http://127.0.0.1").pathname;

    if (onMcp && pathName === "/mcp") {
      if (onMcp(req, res, baseUrl) !== false) return;
    }
    if (pathName === "/mcp" || pathName === "/v1/mcp") {
      const origins = getRawOrigins(req);
      if (origins.length > 1 || (origins.length === 1 && origins[0] !== baseUrl)) {
        res.writeHead(403, { "Content-Type": "text/plain" }).end("Forbidden");
        return;
      }
      res.writeHead(401, {
        "WWW-Authenticate": `Bearer resource_metadata="${baseUrl}/.well-known/oauth-protected-resource${pathName}"`,
      }).end("Unauthorized");
      return;
    }

    if (
      pathName === "/.well-known/oauth-protected-resource" ||
      pathName === "/.well-known/oauth-protected-resource/" ||
      pathName === "/.well-known/oauth-protected-resource/mcp" ||
      pathName === "/.well-known/oauth-protected-resource/v1/mcp"
    ) {
      res.writeHead(200, { "Content-Type": "application/json" }).end(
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
      res.writeHead(200, { "Content-Type": "application/json" }).end(
        JSON.stringify({
          issuer: baseUrl,
          authorization_endpoint: `${baseUrl}/authorize`,
          token_endpoint: `${baseUrl}/oauth/token`,
          code_challenge_methods_supported: ["S256"],
          client_id_metadata_document_supported: true,
          registration_endpoint: getAdvertiseReg() ? `${baseUrl}/register` : undefined,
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
      }).end("invalid_client");
      return;
    }

    if (pathName === "/mcp/server-card" || pathName === "/v1/mcp/server-card") {
      if (onServerCard && onServerCard(req, res, baseUrl) !== false) return;
      res.writeHead(200, { "Content-Type": "application/json" }).end(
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
      res.writeHead(200, { "Content-Type": "application/json" }).end(
        JSON.stringify({
          specVersion: "1.0",
          entries: [{ type: "application/mcp-server-card+json", url: `${baseUrl}/mcp/server-card` }],
        }),
      );
      return;
    }

    if (pathName === "/icon.png" || pathName === "/favicon.ico") {
      res.writeHead(200, { "Content-Type": "image/png" }).end(PNG_1X1);
      return;
    }

    res.writeHead(404).end();
  });
  baseUrl = mock.baseUrl;
  return mock;
}

test("live probing passes compliant mock servers across base URL, /mcp, and custom path", async (t) => {
  let advertiseRegistration = true;
  const { baseUrl } = await startCompliantMcpMockServer(t, {
    getAdvertiseReg: () => advertiseRegistration,
  });

  for (const targetUrl of [baseUrl, `${baseUrl}/mcp`, `${baseUrl}/v1/mcp`]) {
    const report = await runRemoteMcpAuditAsync({ url: targetUrl, timeoutMs: 3000 });
    assert.equal(report.passed, true, `expected pass for ${targetUrl}`);
    assert.equal(report.counts.pass, 8);
    assert.equal(report.counts.warn, 0);
    assert.equal(report.counts.fail, 0);
    assert.deepEqual(report.actions, []);
  }

  const cliJson = await runCli(["--url", baseUrl, "--timeout-ms", "3000", "--json"]);
  assert.equal(cliJson.status, 0);
  const parsed = JSON.parse(cliJson.stdout);
  assert.equal(parsed.counts.pass, 8);
  assert.equal(parsed.findings.find(({ id }) => id === "live-server-info-icons").status, "SKIP");
  assert.equal(parsed.passed, true);

  const cliMd = await runCli(["--url", baseUrl, "--markdown"]);
  assert.equal(cliMd.status, 0);
  assert.match(cliMd.stdout, /^# Remote MCP Audit Report/m);

  advertiseRegistration = false;
  const cimdOnly = await runCli(["--url", baseUrl, "--json"]);
  assert.equal(cimdOnly.status, 1);
  assert.deepEqual(JSON.parse(cimdOnly.stdout).actions.map((action) => action.id), ["live-asm"]);
});

test("live discovery requires both CIMD and a usable DCR URL without registering a client", async (t) => {
  let registrationRequests = 0;
  let metadata;
  const { baseUrl } = await startMockServer(t, (req, res) => {
    if (req.url === "/register") registrationRequests++;
    if (req.url === "/.well-known/oauth-authorization-server" || req.url === "/.well-known/openid-configuration") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        issuer: baseUrl,
        authorization_endpoint: baseUrl + "/authorize",
        token_endpoint: baseUrl + "/token",
        code_challenge_methods_supported: ["S256"],
        authorization_response_iss_parameter_supported: true,
        ...metadata,
      }));
      return;
    }
    res.writeHead(404).end();
  });

  const registration = baseUrl + "/register";
  for (const [cimd, endpoint, expected] of [
    [true, undefined, /registration_endpoint/],
    [true, 123, /registration_endpoint/],
    [true, "https:/example.com/register", /registration_endpoint/],
    [true, "https://example.com/bad path", /registration_endpoint/],
    [true, "http://127.0.0.1:1/register", /registration_endpoint/],
    [true, "https://", /registration_endpoint/],
    [true, "http://example.com/register", /registration_endpoint/],
    [true, "https://example.com/register#fragment", /registration_endpoint/],
    [true, "https://user:secret@example.com/register", /registration_endpoint/],
    [false, registration, /client_id_metadata_document_supported/],
    [true, registration, null],
    [true, "https://auth.example.com/register", null],
  ]) {
    metadata = { client_id_metadata_document_supported: cimd, registration_endpoint: endpoint };
    const findings = await auditLiveEndpoint({ url: baseUrl, timeoutMs: 3000 });
    const finding = findings.find((item) => item.id === "live-asm");
    assert.equal(finding.status, expected ? "FAIL" : "PASS", JSON.stringify(metadata));
    if (expected) {
      assert.equal(finding.severity, "high");
      assert.match(finding.detail, expected);
      assert.doesNotMatch(finding.detail, /secret/);
    }
  }
  assert.equal(registrationRequests, 0);
});

test("public favicon accepts a compact ICO and limits redirects and response bodies", async (t) => {
  let otherOriginRequests = 0;
  const { baseUrl: otherOrigin } = await startMockServer(t, (_req, res) => {
    otherOriginRequests++;
    res.writeHead(200, { "Content-Type": "image/png" }).end(PNG_1X1);
  });
  for (const [mode, expected] of [
    ["valid"],
    ["too-many", /more than 2 redirects/],
    ["cross-origin", /redirect leaves the public origin/],
    ["oversized", /exceeds 24576 bytes/],
    ["html", /Content-Type is not image/],
    ["uppercase", /Content-Type is not image/],
  ]) {
    const iconPath = mode === "uppercase" ? "/image.ICO" : "/image.ico";
    const { baseUrl } = await startMockServer(t, (req, res) => {
      const pathname = new URL(req.url, "http://127.0.0.1").pathname;
      if (pathname === "/favicon.ico") return res.writeHead(302, { Location: "/first" }).end();
      if (pathname === "/first") {
        return res.writeHead(307, { Location: mode === "cross-origin" ? `${otherOrigin}/image.png` : iconPath }).end();
      }
      if (pathname === iconPath) {
        if (mode === "too-many") return res.writeHead(302, { Location: "/unused" }).end();
        if (mode === "oversized") {
          res.writeHead(200, { "Content-Type": "image/x-icon" }).write(Buffer.alloc(24_576));
          return res.end(Buffer.from([0]));
        }
        if (mode === "html") return res.writeHead(200, { "Content-Type": "text/html" }).end("<html></html>");
        const icoHeader = Buffer.from("00000100010001010000010020000000000016000000", "hex");
        icoHeader.writeUInt32LE(PNG_1X1.length, 14);
        return res.writeHead(200, { "Content-Type": "application/octet-stream" }).end(Buffer.concat([icoHeader, PNG_1X1]));
      }
      res.writeHead(404).end();
    });
    const finding = (await auditLiveEndpoint({ url: baseUrl })).find(({ id }) => id === "live-public-favicon");
    assert.equal(finding.status, expected ? "WARN" : "PASS");
    if (expected) assert.match(finding.detail, expected);
  }
  assert.equal(otherOriginRequests, 0);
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

  assert.equal(report.actions.length, 7);
  assert.equal(report.actions[0].priority, "P0");
  assert.equal(report.actions.find(({ id }) => id === "live-public-favicon").priority, "P2");
});

test("live probing emits medium/low warnings for duplicate Origin bypass, missing PRM docs, missing OIDC/issuer support, missing /authorize headers, and absent Server Card", async (t) => {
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
          client_id_metadata_document_supported: true,
          registration_endpoint: baseUrl + "/register",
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
  assert.equal(report.counts.warn, 6);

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

const TOKEN = "secret-audit-token-123";
const ANNOTATIONS = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const GOOD_TOOLS = [
  { name: "acme_list_invoices", title: "List invoices", description: "List invoices for the signed in workspace with optional status filters.", annotations: { ...ANNOTATIONS, title: "List invoices" }, inputSchema: { type: "object", properties: {} } },
  {
    name: "acme_update_invoice",
    title: "Update invoice",
    description: "Update the fields of one invoice and leave every omitted field unchanged.",
    annotations: { title: "Update invoice", readOnlyHint: false, destructiveHint: false },
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" }, note: { type: "string" }, status: { type: "string" }, due: { type: "string" } },
      required: ["id"],
    },
  },
  {
    name: "acme_show_invoice",
    title: "Show invoice",
    description: "Open the invoice view for one invoice so the user can review it visually.",
    annotations: { ...ANNOTATIONS, title: "Show invoice" },
    _meta: { ui: { resourceUri: "ui://acme/invoice.html" } },
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
  },
];

async function startFakeMcp(t, { tools = GOOD_TOOLS, instructions = "Short instructions.", discover = true, initialize = true, pageSize = 2, sse = false, callTool, modernIcons, legacyIcons, publicAsset } = {}) {
  const seen = [];
  const { baseUrl } = await startMockServer(t, (req, res) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      const pathname = new URL(req.url, baseUrl).pathname;
      if (publicAsset?.(pathname, req, res)) return;
      const authed = req.headers.authorization === `Bearer ${TOKEN}`;
      if (pathname !== "/mcp" || req.method !== "POST" || !authed) {
        res.writeHead(req.url.startsWith("/mcp") ? 401 : 404, { "WWW-Authenticate": `Bearer resource_metadata="${baseUrl}/.well-known/oauth-protected-resource/mcp"` });
        res.end();
        return;
      }
      const rpc = JSON.parse(raw);
      seen.push({ method: rpc.method, headers: req.headers, params: rpc.params });
      let statusCode = 200;
      let result;
      let rpcError;
      let rawOverride;
      const nameKey = { "tools/call": "name", "prompts/get": "name", "resources/read": "uri" }[rpc.method];
      if (nameKey && req.headers["mcp-name"] !== rpc.params?.[nameKey]) {
        statusCode = 400;
        rpcError = { code: -32020, message: "Header mismatch: Mcp-Name" };
      } else if (rpc.method === "server/discover" && discover) {
        result = { instructions, _meta: { "io.modelcontextprotocol/serverInfo": { name: "example", version: "1", icons: modernIcons } } };
      } else if (rpc.method === "initialize" && initialize) {
        result = { instructions, protocolVersion: "2025-11-25", serverInfo: { name: "example", version: "1", icons: legacyIcons } };
      }
      else if (rpc.method === "tools/list") {
        const start = Number(rpc.params.cursor || 0);
        result = { tools: tools.slice(start, start + pageSize), ...(start + pageSize < tools.length && { nextCursor: String(start + pageSize) }) };
      } else if (rpc.method === "tools/call") {
        if (callTool) {
          const custom = callTool(rpc);
          if (custom.status) statusCode = custom.status;
          if ("rawBody" in custom) rawOverride = custom.rawBody;
          if ("result" in custom) result = custom.result;
          if ("error" in custom) rpcError = custom.error;
        } else {
          const tool = tools.find((entry) => entry.name === rpc.params?.name);
          if (!tool) {
            rpcError = { code: -32601, message: `Unknown tool: ${rpc.params?.name}` };
          } else {
            const args = rpc.params?.arguments ?? {};
            const missing = (tool.inputSchema?.required ?? []).find((key) => !(key in args));
            result = missing
              ? { isError: true, content: [{ type: "text", text: `Missing required argument: ${missing}` }] }
              : { content: [{ type: "text", text: "ok" }] };
          }
        }
      }
      const body =
        rawOverride ??
        JSON.stringify(
          result !== undefined
            ? { jsonrpc: "2.0", id: rpc.id, result }
            : { jsonrpc: "2.0", id: rpc.id, error: rpcError ?? { code: -32601, message: "Method not found" } },
        );
      res.writeHead(statusCode, { "Content-Type": rawOverride ? "text/html" : sse ? "text/event-stream" : "application/json" });
      res.end(sse && !rawOverride ? `event: message\ndata: ${body}\n\n` : body);
    });
  });
  return { baseUrl, seen };
}

const toolFindings = (findings) => Object.fromEntries(findings.filter((f) => f.id.startsWith("live-tools-")).map((f) => [f.id, f]));

test("--token live mode passes a compliant tool surface, follows nextCursor, and sends stateless headers", async (t) => {
  const { baseUrl, seen } = await startFakeMcp(t);
  const findings = toolFindings(await auditLiveEndpoint({ url: `${baseUrl}/mcp`, token: TOKEN }));
  assert.equal(findings["live-tools-pagination"].status, "SKIP");
  delete findings["live-tools-pagination"];
  assert.deepEqual(Object.keys(findings).sort(), [
    "live-tools-annotations",
    "live-tools-confirmation-context",
    "live-tools-error-contract",
    "live-tools-list",
    "live-tools-metadata",
    "live-tools-read-payload",
    "live-tools-required-schema",
    "live-tools-schema-portability",
    "live-tools-size",
    "live-tools-ui-meta",
  ]);
  for (const f of Object.values(findings)) assert.equal(f.status, "PASS", `${f.id}: ${f.detail}`);
  assert.match(findings["live-tools-list"].detail, /^3 tools/);
  const calls = seen.filter((r) => r.method.startsWith("tools/"));
  assert.deepEqual(calls.map((r) => r.method), ["tools/list", "tools/list", "tools/call", "tools/call", "tools/call"]);
  assert.equal(calls[0].headers["mcp-protocol-version"], "2026-07-28");
  assert.equal(calls[0].headers["mcp-method"], "tools/list");
  assert.equal(calls[1].params.cursor, "2");
  assert.deepEqual(calls.slice(2).map((r) => r.headers["mcp-name"]), calls.slice(2).map((r) => r.params.name));
  assert.equal(calls[2].params.name, "__audit_nonexistent_tool__");
  assert.equal(calls[3].params.name, "acme_show_invoice");
  assert.equal(calls[4].params.name, "acme_list_invoices");
});

test("authenticated icon checks inspect modern and legacy replies without sending credentials to assets", async (t) => {
  const assets = [];
  const { baseUrl } = await startFakeMcp(t, {
    modernIcons: [{ src: "icon.png" }],
    legacyIcons: [{ src: `data:image/png;base64,${PNG_1X1.toString("base64")}` }],
    publicAsset(pathname, req, res) {
      if (!["/favicon.ico", "/icon.png"].includes(pathname)) return false;
      assets.push({ pathname, authorization: req.headers.authorization });
      res.writeHead(200, { "Content-Type": "image/png" }).end(PNG_1X1);
      return true;
    },
  });
  const findings = await auditLiveEndpoint({ url: baseUrl, token: TOKEN });
  const finding = findings.find(({ id }) => id === "live-server-info-icons");
  assert.equal(finding.status, "PASS");
  assert.match(finding.detail, /server\/discover and initialize/);
  assert.deepEqual(assets.sort((a, b) => a.pathname.localeCompare(b.pathname)), [
    { pathname: "/favicon.ico", authorization: undefined },
    { pathname: "/icon.png", authorization: undefined },
  ]);
});

test("authenticated icon checks report unavailable first icons and tolerate unsupported protocols", async (t) => {
  for (const [options, status, detail] of [
    [{ discover: false, initialize: false }, "SKIP", /Neither server\/discover nor initialize/],
    [{ initialize: false, instructions: "x".repeat(256 * 1024) }, "SKIP", /Neither server\/discover nor initialize/],
    [{ discover: false, legacyIcons: [{ src: `data:image/png;base64,${PNG_1X1.toString("base64")}` }] }, "PASS", /from initialize/],
    [{ initialize: false, modernIcons: [{ src: `https://outside.invalid/${TOKEN}` }] }, "WARN", /first icon URL is outside/],
    [{ initialize: false, modernIcons: [{ src: `data:image/png;base64,${"x".repeat(32_832)}` }] }, "WARN", /exceeds 32832 characters/],
    [{ initialize: false, modernIcons: [{}, { src: "/available.png" }] }, "WARN", /missing serverInfo\.icons\[0\]\.src/],
  ]) {
    const { baseUrl } = await startFakeMcp(t, options);
    const finding = (await auditLiveEndpoint({ url: baseUrl, token: TOKEN })).find(({ id }) => id === "live-server-info-icons");
    assert.equal(finding.status, status);
    assert.match(finding.detail, detail);
    assert.ok(!JSON.stringify(finding).includes(TOKEN));
  }
});

test("live-icon-resilience checks redirects, caching, inline URIs, deduplication, SKIP, and discovery+asset latency", async (t) => {
  const inlineIcon = `data:image/png;base64,${PNG_1X1.toString("base64")}`;

  // 1. Direct 200 + positive max-age (with s-maxage=0 & qualified no-cache="Set-Cookie") + inline icon skips asset fetch -> PASS
  {
    let extraRequests = 0;
    const { baseUrl } = await startFakeMcp(t, {
      modernIcons: [{ src: inlineIcon }],
      legacyIcons: [{ src: inlineIcon }],
      publicAsset(pathname, _req, res) {
        if (pathname === "/favicon.ico") {
          res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": 'public, max-age=86400, s-maxage=0, no-cache="Set-Cookie", x-no-store' }).end(PNG_1X1);
          return true;
        }
        if (pathname.endsWith(".png")) extraRequests++;
        return false;
      },
    });
    const findings = await auditLiveEndpoint({ url: baseUrl, token: TOKEN, iconBudgetMs: 1000 });
    assert.equal(findings.find(({ id }) => id === "live-icon-resilience").status, "PASS");
    assert.equal(extraRequests, 0);
  }

  // 2. When no public or advertised icon succeeds compatibility checks -> SKIP
  {
    const { baseUrl } = await startFakeMcp(t, {
      discover: false,
      initialize: false,
      publicAsset() { return false; },
    });
    const findings = await auditLiveEndpoint({ url: baseUrl, iconBudgetMs: 1000 });
    assert.equal(findings.find(({ id }) => id === "live-public-favicon").status, "WARN");
    assert.equal(findings.find(({ id }) => id === "live-icon-resilience").status, "SKIP");
  }

  // 3. Multi-hop favicon redirect + shared URL across /favicon.ico, server/discover, and initialize deduplicate asset checks
  {
    let slowIcon = false;
    const { baseUrl } = await startFakeMcp(t, {
      modernIcons: [{ src: "/favicon.ico" }],
      legacyIcons: [{ src: "/favicon.ico" }],
      publicAsset(pathname, _req, res) {
        if (pathname === "/favicon.ico") {
          res.writeHead(301, { Location: "/hop2" }).end();
          return true;
        }
        if (pathname === "/hop2") {
          res.writeHead(302, { Location: "/icon.png" }).end();
          return true;
        }
        if (pathname === "/icon.png") {
          const finish = () => res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": 'public, max-age="0", no-cache' }).end(PNG_1X1);
          if (slowIcon) setTimeout(finish, 30);
          else finish();
          return true;
        }
        return false;
      },
    });
    const findings = await auditLiveEndpoint({ url: baseUrl, token: TOKEN, iconBudgetMs: 1000 });
    assert.equal(findings.find(({ id }) => id === "live-public-favicon").status, "PASS");
    const resilience = findings.find(({ id }) => id === "live-icon-resilience");
    assert.equal(resilience.status, "WARN");
    assert.equal(resilience.detail.match(/2 redirect hops/g)?.length, 1);
    assert.equal(resilience.detail.match(/disables caching/g)?.length, 1);

    // Slow hop accumulation + runRemoteMcpAuditAsync forwarding iconBudgetMs
    slowIcon = true;
    const report = await runRemoteMcpAuditAsync({ url: baseUrl, token: TOKEN, iconBudgetMs: 20 });
    const slowResilience = report.findings.find(({ id }) => id === "live-icon-resilience");
    assert.match(slowResilience.detail, /\/favicon\.ico took \d+ms \(> 20ms budget/);
    assert.match(slowResilience.detail, /server\/discover icon took \d+ms \(> 20ms budget/);
    assert.match(slowResilience.detail, /initialize icon took \d+ms \(> 20ms budget/);
  }

  // 4. Uncacheable max-age=00 and no-store on serverInfo icon + slow discovery RPC even for inline icon -> WARN
  {
    const { baseUrl } = await startFakeMcp(t, {
      modernIcons: [{ src: "/icon.png" }],
      legacyIcons: [{ src: inlineIcon }],
      publicAsset(pathname, _req, res) {
        if (pathname === "/favicon.ico") {
          res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "no-store, max-age=00" }).end(PNG_1X1);
          return true;
        }
        if (pathname === "/icon.png") {
          setTimeout(() => {
            res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "no-cache" }).end(PNG_1X1);
          }, 30);
          return true;
        }
        return false;
      },
    });
    const findings = await auditLiveEndpoint({ url: baseUrl, token: TOKEN, iconBudgetMs: 20 });
    const resilience = findings.find(({ id }) => id === "live-icon-resilience");
    assert.equal(resilience.status, "WARN");
    assert.match(resilience.detail, /\/favicon\.ico disables caching/);
    assert.match(resilience.detail, /server\/discover icon disables caching/);
    assert.match(resilience.detail, /server\/discover icon took \d+ms \(> 20ms budget/);
  }
});

test("--token live mode flags read tools that fail as too large or crowd the result cap", async (t) => {
  const read = (name, properties = {}) => ({ name, title: name, description: "List records for the signed in workspace with optional filters.", annotations: { ...ANNOTATIONS, title: name }, inputSchema: { type: "object", properties } });
  const tools = [read("acme_list_todos", { limit: { type: "integer", maximum: 200 } }), read("acme_list_people"), read("acme_list_small"), { ...read("acme_sync_feed"), annotations: { readOnlyHint: true, title: "Sync feed" } }];
  const { baseUrl, seen } = await startFakeMcp(t, {
    tools,
    pageSize: 10,
    callTool: ({ params }) =>
      params.name === "acme_list_todos"
        ? { result: { isError: true, content: [{ type: "text", text: "The result is too large for one reply. Call again with a smaller limit." }] } }
        : params.name === "acme_list_people"
          ? { result: { content: [{ type: "text", text: "x".repeat(55_000) }], structuredContent: { rows: "x".repeat(55_000) } } }
          : { result: { content: [{ type: "text", text: "ok" }] } },
  });
  const finding = toolFindings(await auditLiveEndpoint({ url: `${baseUrl}/mcp`, token: TOKEN }))["live-tools-read-payload"];
  assert.equal(finding.status, "WARN");
  assert.equal(finding.severity, "medium");
  assert.match(finding.detail, /acme_list_todos fails as too large/);
  assert.match(finding.detail, /acme_list_people returned \d+ chars, over the 100000 char cap/);
  assert.doesNotMatch(finding.detail, /acme_list_small|acme_sync_feed/);
  assert.deepEqual(seen.find((r) => r.params?.name === "acme_list_todos").params.arguments, { limit: 200 });
  assert.ok(!seen.some((r) => r.params?.name === "acme_sync_feed"), "reads without openWorldHint false must not be called");
});

test("--token live mode flags non-portable tool schemas independently and checks error contracts", async (t) => {
  const badTools = [
    {
      name: "acme_defs",
      title: "Defs",
      description: "Tool using JSON Schema $defs reference constructs.",
      annotations: { ...ANNOTATIONS, title: "Defs" },
      inputSchema: { type: "object", $defs: { id: { type: "string" } }, properties: { id: { type: "string" } } },
    },
    {
      name: "acme_empty_enum",
      title: "Empty Enum",
      description: "Tool using an empty string value inside enum constraints.",
      annotations: { ...ANNOTATIONS, title: "Empty Enum" },
      inputSchema: { type: "object", properties: { mode: { type: "string", enum: ["", "fast"] } } },
    },
    {
      name: "acme_int_enum",
      title: "Int Enum",
      description: "Tool using integer enum values rejected by Gemini hosts.",
      annotations: { ...ANNOTATIONS, title: "Int Enum" },
      inputSchema: { type: "object", properties: { level: { type: "integer", enum: [1, 2] } } },
    },
    {
      name: "acme_missing_items",
      title: "Missing Items",
      description: "Tool declaring an array property without any item schema.",
      annotations: { ...ANNOTATIONS, title: "Missing Items" },
      inputSchema: { type: "object", properties: { tags: { type: "array" } } },
    },
    {
      name: "acme_union_type",
      title: "Union Type",
      description: "Tool declaring a nullable JSON Schema union type array.",
      annotations: { ...ANNOTATIONS, title: "Union Type" },
      inputSchema: { type: "object", properties: { due: { type: ["string", "null"] } } },
    },
    {
      name: "acme_open_extra",
      title: "Open Extra",
      description: "Tool setting additionalProperties to true on the input schema.",
      annotations: { ...ANNOTATIONS, title: "Open Extra" },
      inputSchema: { type: "object", additionalProperties: true, properties: { note: { type: "string" } } },
    },
    {
      name: "acme_dangling_req",
      title: "Dangling Req",
      description: "Tool listing a required field without any properties object.",
      annotations: { ...ANNOTATIONS, title: "Dangling Req" },
      inputSchema: { type: "object", required: ["missing_key"] },
    },
    {
      name: "acme_empty_nested",
      title: "Empty Nested",
      description: "Tool declaring a nested object parameter with no properties.",
      annotations: { ...ANNOTATIONS, title: "Empty Nested" },
      inputSchema: { type: "object", properties: { meta: { type: "object", properties: {} } } },
    },
  ];
  const server = await startFakeMcp(t, {
    tools: [
      ...badTools.slice(0, 5),
      {
        name: "acme_valid_nested",
        title: "Nested",
        description: "Tool with closed nested object, typed array, and non-empty string enum.",
        annotations: { ...ANNOTATIONS, title: "Nested" },
        inputSchema: {
          type: "object",
          additionalProperties: false,
          properties: {
            mode: { type: "string", enum: ["fast", "deep"] },
            filter: { type: "object", additionalProperties: false, properties: { tags: { type: "array", items: { type: "string" } } } },
          },
          required: ["mode"],
        },
      },
      {
        name: "acme_bad_contradictory",
        title: "Contradictory",
        description: "Contradictory readOnly and destructive tool that must not be probed.",
        annotations: { readOnlyHint: true, destructiveHint: true, title: "Contradictory" },
        inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
      },
      GOOD_TOOLS[2],
    ],
    sse: true,
    callTool: (rpc) => {
      if (rpc.params?.name === "acme_bad_contradictory") {
        throw new Error("Contradictory destructive tool should never be probed");
      }
      if (rpc.params?.name === "__audit_nonexistent_tool__") {
        return {
          status: 500,
          rawBody: "<!doctype html><html><body>500 at /app/server.js</body></html>",
        };
      }
      return { error: { code: -32603, message: 123, data: { stack: "Error: boom\n    at handler (/app/server.js:12:5)" } } };
    },
  });
  const findings = toolFindings(await auditLiveEndpoint({ url: server.baseUrl, token: TOKEN }));
  assert.equal(findings["live-tools-schema-portability"].status, "FAIL");
  assert.equal(findings["live-tools-schema-portability"].severity, "high");
  for (const name of ["acme_defs", "acme_empty_enum", "acme_int_enum", "acme_missing_items", "acme_union_type"]) {
    assert.match(findings["live-tools-schema-portability"].detail, new RegExp(name));
  }
  assert.doesNotMatch(findings["live-tools-schema-portability"].detail, /acme_valid_nested/);
  assert.equal(findings["live-tools-error-contract"].status, "FAIL");
  assert.match(findings["live-tools-error-contract"].detail, /returned HTTP 500 instead of a JSON-RPC reply/);
  assert.match(findings["live-tools-error-contract"].detail, /leaked internal detail/);

  const remainingBad = await startFakeMcp(t, {
    tools: [...badTools.slice(5), GOOD_TOOLS[2]],
    sse: true,
    callTool: (rpc) =>
      rpc.params?.name === "__audit_nonexistent_tool__"
        ? { error: { code: -32601, message: "Invalid route /users/profile. Please select a project from tools/list." } }
        : { result: { isError: true, content: [{ type: "text", text: "Missing id." }] } },
  });
  const benignFindings = toolFindings(await auditLiveEndpoint({ url: remainingBad.baseUrl, token: TOKEN }));
  for (const name of ["acme_open_extra", "acme_dangling_req", "acme_empty_nested"]) {
    assert.match(benignFindings["live-tools-schema-portability"].detail, new RegExp(name));
  }
  assert.equal(benignFindings["live-tools-error-contract"].status, "PASS");

  const rejectsAtHttp = await startFakeMcp(t, {
    callTool: (rpc) =>
      rpc.params?.name === "__audit_nonexistent_tool__"
        ? { status: 400, error: { code: -32602, message: "Unknown tool: __audit_nonexistent_tool__" } }
        : { result: { isError: true, content: [{ type: "text", text: "Missing id." }] } },
  });
  const httpFindings = toolFindings(await auditLiveEndpoint({ url: rejectsAtHttp.baseUrl, token: TOKEN }));
  assert.equal(httpFindings["live-tools-error-contract"].status, "PASS", httpFindings["live-tools-error-contract"].detail);

  const leaksAtHttp = await startFakeMcp(t, {
    callTool: (rpc) =>
      rpc.params?.name === "__audit_nonexistent_tool__"
        ? { status: 400, error: { code: -32602, message: "Error at /app/server.js:12:5" } }
        : { result: { isError: true, content: [{ type: "text", text: "Missing id." }] } },
  });
  const leakFindings = toolFindings(await auditLiveEndpoint({ url: leaksAtHttp.baseUrl, token: TOKEN }));
  assert.equal(leakFindings["live-tools-error-contract"].status, "FAIL");
  assert.match(leakFindings["live-tools-error-contract"].detail, /leaked internal detail/);
});

test("--token live mode flags annotation, size, metadata, view, and field-wipe smells", async (t) => {
  const bulk = Array.from({ length: 31 }, (_, i) => ({ name: `acme_tool_${i}`, title: "T", description: "x ".repeat(8) + "y".repeat(1100), annotations: ANNOTATIONS }));
  const bad = [
    { name: "acme_contradictory", title: "C", description: "A tool that claims to be both read only and destructive.", annotations: { readOnlyHint: true, destructiveHint: true } },
    { name: "acme_bare", description: "Short desc", inputSchema: { type: "object" } },
    { name: "acme_search_things", title: "Search", description: "Search things and also render a widget on every call.", annotations: ANNOTATIONS, _meta: { ui: { resourceUri: "ui://a" } } },
    { name: "acme_wipe", title: "Wipe", description: "Replace all fields of one record with the given values.", annotations: { readOnlyHint: false }, inputSchema: { type: "object", properties: { a: { type: "string" }, b: { type: "string" }, c: { type: "string" }, d: { type: "string" } }, required: ["a", "b", "c", "d"] } },
    ...bulk,
  ];
  const { baseUrl } = await startFakeMcp(t, { tools: bad, instructions: `${"A".repeat(600)}\n\nSecond paragraph.`, discover: false, pageSize: 100 });
  const findings = toolFindings(await auditLiveEndpoint({ url: baseUrl, token: TOKEN }));

  assert.equal(findings["live-tools-list"].status, "PASS");
  assert.equal(findings["live-tools-annotations"].status, "FAIL");
  assert.equal(findings["live-tools-annotations"].severity, "high");
  assert.match(findings["live-tools-annotations"].detail, /missing annotations: acme_bare/);
  assert.match(findings["live-tools-annotations"].detail, /both true: acme_contradictory/);
  assert.equal(findings["live-tools-size"].status, "WARN");
  assert.match(findings["live-tools-size"].detail, /tools\/list is \d+\.\d KB \(limit 32 KB\); 35 tools \(limit 30\)/);
  assert.equal(findings["live-tools-metadata"].status, "WARN");
  assert.match(findings["live-tools-metadata"].detail, /missing title: acme_bare/);
  assert.match(findings["live-tools-metadata"].detail, /missing annotations\.title: acme_contradictory, acme_search_things/);
  assert.match(findings["live-tools-metadata"].detail, /under 8 words: acme_bare/);
  assert.match(findings["live-tools-metadata"].detail, /first paragraph of instructions is 600 chars/);
  assert.equal(findings["live-tools-ui-meta"].status, "WARN");
  assert.match(findings["live-tools-ui-meta"].detail, /data tools carry a view: acme_search_things/);
  assert.equal(findings["live-tools-required-schema"].status, "WARN");
  assert.match(findings["live-tools-required-schema"].detail, /acme_wipe/);
});

test("--token live mode warns when more than two tools carry a view, reads SSE replies, and fails on a rejected or malformed token", async (t) => {
  const views = ["a", "b", "c"].map((n) => ({ ...GOOD_TOOLS[2], name: `acme_show_${n}` }));
  const { baseUrl } = await startFakeMcp(t, { tools: views });
  const warned = toolFindings(await auditLiveEndpoint({ url: baseUrl, token: TOKEN }));
  assert.match(warned["live-tools-ui-meta"].detail, /3 tools carry _meta\.ui\.resourceUri/);

  const streamed = await startFakeMcp(t, { sse: true });
  assert.equal(toolFindings(await auditLiveEndpoint({ url: streamed.baseUrl, token: TOKEN }))["live-tools-list"].status, "PASS");

  const rejected = toolFindings(await auditLiveEndpoint({ url: baseUrl, token: "wrong" }));
  assert.deepEqual(Object.keys(rejected), ["live-tools-list"]);
  assert.equal(rejected["live-tools-list"].status, "FAIL");
  assert.match(rejected["live-tools-list"].detail, /HTTP 401/);

  const malformed = toolFindings(await auditLiveEndpoint({ url: baseUrl, token: "bad\ntoken-SECRET" }));
  assert.equal(malformed["live-tools-list"].status, "FAIL");
  assert.ok(!malformed["live-tools-list"].detail.includes("token-SECRET"));
});

test("--token live mode flags destructive and open-world tools whose inputs are opaque IDs only", async (t) => {
  const mixedTools = [
    {
      name: "acme_read_item",
      title: "Read item",
      description: "Read a single workspace item by opaque identifier without modifying state.",
      annotations: ANNOTATIONS,
      inputSchema: { type: "object", properties: { item_id: { type: "string" } }, required: ["item_id"] },
    },
    {
      name: "acme_touch_state",
      title: "Touch state",
      description: "Toggle an internal state marker on a closed-world workspace record.",
      annotations: { title: "Touch state", readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      inputSchema: { type: "object", properties: { item_id: { type: "string" } }, required: ["item_id"] },
    },
    {
      name: "acme_flush_cache",
      title: "Flush cache",
      description: "Clear the workspace cache when stale items are reported by users.",
      annotations: { title: "Flush cache", readOnlyHint: false, destructiveHint: true, openWorldHint: false },
      inputSchema: { type: "object", properties: {} },
    },
    {
      name: "acme_delete_todo",
      title: "Remove todo",
      description: "Remove a todo from the workspace while passing its human-readable text.",
      annotations: { title: "Remove todo", readOnlyHint: false, destructiveHint: true, openWorldHint: false },
      inputSchema: {
        type: "object",
        properties: { task_id: { type: "string" }, task_text: { type: "string" } },
        required: ["task_id"],
      },
    },
    {
      name: "acme_schedule_invite",
      title: "Schedule meeting",
      description: "Send external calendar invitations to the supplied guest email addresses.",
      annotations: { title: "Schedule meeting", readOnlyHint: false, destructiveHint: false, openWorldHint: true },
      inputSchema: {
        type: "object",
        properties: {
          account_id: { type: "string" },
          participant_emails: { type: "array", items: { type: "string" } },
        },
        required: ["account_id", "participant_emails"],
      },
    },
    {
      name: "acme_opaque_delete",
      title: "Remove record",
      description: "Archive or restore a record using only its internal ID and flag.",
      annotations: { title: "Remove record", readOnlyHint: false, destructiveHint: true, openWorldHint: false },
      inputSchema: {
        type: "object",
        properties: { entity_id: { type: "string" }, restore: { type: "boolean" } },
        required: ["entity_id"],
      },
    },
    {
      name: "acme_opaque_rsvp",
      title: "Reply to invitation",
      description: "Reply to an external invitation using only internal IDs and a status enum.",
      annotations: { title: "Reply to invitation", readOnlyHint: false, destructiveHint: false, openWorldHint: true },
      inputSchema: {
        type: "object",
        properties: {
          account_id: { type: "string" },
          event_id: { type: "string" },
          response: { type: "string", enum: ["accepted", "declined"] },
        },
        required: ["response"],
      },
    },
    {
      name: "acme_uuid_delete",
      title: "Delete webhook",
      description: "Delete a webhook registration identified only by UUID.",
      annotations: { title: "Delete webhook", readOnlyHint: false, destructiveHint: true, openWorldHint: false },
      inputSchema: {
        type: "object",
        properties: {
          target: { type: "string", format: "uuid" },
          doc_urn: { type: "string" },
          item_version: { type: "string" },
          itemETag: { type: "string" },
        },
        required: ["target"],
      },
    },
    {
      name: "acme_hyphen_delete",
      title: "Delete doc",
      description: "Delete a document identified only by hyphenated ID.",
      annotations: { title: "Delete doc", readOnlyHint: false, destructiveHint: true, openWorldHint: false },
      inputSchema: {
        type: "object",
        properties: { "doc-id": { type: "string" } },
        required: ["doc-id"],
      },
    },
  ];

  const { baseUrl } = await startFakeMcp(t, { tools: mixedTools, pageSize: 20 });
  const flagged = toolFindings(await auditLiveEndpoint({ url: baseUrl, token: TOKEN }))["live-tools-confirmation-context"];
  assert.equal(flagged.status, "WARN");
  assert.equal(flagged.severity, "medium");
  assert.match(flagged.detail, /acme_opaque_delete/);
  assert.match(flagged.detail, /acme_opaque_rsvp/);
  assert.match(flagged.detail, /acme_uuid_delete/);
  assert.match(flagged.detail, /acme_hyphen_delete/);
  assert.doesNotMatch(flagged.detail, /acme_read_item|acme_touch_state|acme_flush_cache|acme_delete_todo|acme_schedule_invite/);

  const clean = mixedTools.slice(0, 5);
  const cleanSrv = await startFakeMcp(t, { tools: clean, pageSize: 20 });
  const cleanFinding = toolFindings(await auditLiveEndpoint({ url: cleanSrv.baseUrl, token: TOKEN }))["live-tools-confirmation-context"];
  assert.equal(cleanFinding.status, "PASS");
});

test("--repo flags confirmation forms that approval cards cancel or accept unasked", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-audit-approvable-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const flagged = (file, schema) => {
    const go = file.endsWith(".go");
    const code = go
      ? `package bridge\nfunc ask(message string) *ElicitParams {\n  return &ElicitParams{Mode: "form", Message: message, RequestedSchema: ${schema}}\n}\n`
      : `export const ask = (message) => ({ mode: "form", message, requestedSchema: ${schema} });\n`;
    fs.writeFileSync(path.join(dir, file), code);
    const finding = auditRepoConfig({ repoDir: dir }).find((f) => f.id === "repo-elicitation-confirm-approvable");
    fs.rmSync(path.join(dir, file));
    if (finding) assert.deepEqual([finding.status, finding.detail.startsWith(file)], ["WARN", true]);
    return Boolean(finding);
  };
  const go = (field) =>
    `map[string]any{"type": "object", "required": []string{confirmInput}, "properties": map[string]any{confirmInput: map[string]any{${field}}}}`;
  const ts = (properties, required = "") => `{ type: "object", properties: ${properties}${required} }`;

  assert.ok(flagged("ask.go", go('"type": "boolean", "title": "Confirm", "description": label')), "required checkbox");
  assert.ok(flagged("ask.ts", ts('{ confirm: { type: "string" } }', ', required: ["confirm"]')), "typed text");
  assert.ok(flagged("ask.go", 'map[string]any{"type": "object", "properties": map[string]any{}}'), "no fields");
  assert.ok(flagged("ask.go", go('"type": "string", "enum": []string{"confirm"}')), "a choice that does not read as approval");

  assert.ok(!flagged("ask.go", go('"type": "string", "enum": []string{"approve"}')), "single choice");
  assert.ok(!flagged("ask.go", go('"type": "string", "enum": []string{approveChoice}')), "a choice held in a constant");
  assert.ok(!flagged("ask.ts", ts('{ confirm: { type: "string", oneOf: [{ const: "approve", title: "Yes" }] } }', ', required: ["confirm"]')), "titled choice");
  assert.ok(!flagged("ask.ts", ts('{ approver: { type: "string" } }', ', required: ["approver"]')), "who approves");
  assert.ok(!flagged("ask.ts", ts('{ includeArchived: { type: "boolean" } }', ', required: ["includeArchived"]')), "a question");
  assert.ok(!flagged("ask.ts", ts('{ confirm: { type: "boolean" }, repo: { type: "string" } }', ', required: ["repo"]')), "optional");
});

test("--repo flags generic form elicitation confirmations and passes resolved record descriptions", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-audit-elicit-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  fs.mkdirSync(path.join(dir, "go"), { recursive: true });
  fs.mkdirSync(path.join(dir, "ts"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "go/elicitation.go"),
    [
      "package mcpbridge",
      "func confirmRequest(spec ToolSpec) *ElicitParams {",
      "  return &ElicitParams{",
      '    Mode: "form",',
      '    Message: fmt.Sprintf("%s in Alim?", spec.Title),',
      "    RequestedSchema: map[string]any{",
      '      "type": "object",',
      '      "properties": map[string]any{',
      '        "confirm": map[string]any{"type": "boolean", "title": "Confirm", "description": spec.Title},',
      "      },",
      "    },",
      "  }",
      "}",
    ].join("\n"),
  );
  fs.writeFileSync(
    path.join(dir, "ts/elicitation.ts"),
    [
      "export function confirmPrompt(tool: { title: string }) {",
      "  return {",
      '    method: "elicitation/create",',
      '    mode: "form",',
      "    message: `${tool.title}?`,",
      "    requestedSchema: {",
      '      type: "object",',
      "      properties: {",
      '        confirm: { type: "boolean", title: "Confirm", description: "Confirm" },',
      "      },",
      "    },",
      "  };",
      "}",
    ].join("\n"),
  );

  const warned = auditRepoConfig({ repoDir: dir }).find((f) => f.id === "repo-elicitation-confirm-context");
  assert.equal(warned?.status, "WARN");
  assert.equal(warned?.severity, "medium");
  assert.match(warned.detail, /go\/elicitation\.go/);
  assert.match(warned.detail, /ts\/elicitation\.ts/);

  fs.writeFileSync(
    path.join(dir, "go/elicitation.go"),
    [
      "package mcpbridge",
      "func confirmRequest(heading, actionLabel string) *ElicitParams {",
      "  return &ElicitParams{",
      '    Mode: "form",',
      "    Message: heading,",
      "    RequestedSchema: map[string]any{",
      '      "type": "object",',
      '      "properties": map[string]any{',
      '        "confirm": map[string]any{"type": "boolean", "title": "Confirm", "description": actionLabel},',
      "      },",
      "    },",
      "  }",
      "}",
    ].join("\n"),
  );
  fs.writeFileSync(
    path.join(dir, "ts/elicitation.ts"),
    [
      "export function confirmTextPrompt(targetName: string) {",
      "  return {",
      '    method: "elicitation/create",',
      '    mode: "form",',
      "    message: `Type DELETE to remove ${targetName}.`,",
      "    requestedSchema: {",
      '      type: "object",',
      "      properties: {",
      '        confirm: { type: "string", description: `Confirm removing ${targetName}` },',
      "      },",
      "    },",
      "  };",
      "}",
      "// Unrelated adjacent function must not taint a compliant prompt right below it.",
      "function unrelatedPrompt(tool: { title: string }) {",
      "  return { message: `${tool.title}?` };",
      "}",
      "export function confirmWithRichMessage(itemLabel: string, tool: { title: string }) {",
      "  return {",
      '    mode: "form",',
      "    message: `Delete ${itemLabel}?`,",
      "    heading: tool.title,",
      "    requestedSchema: {",
      '      type: "object",',
      '      properties: { confirm: { type: "boolean", title: "Confirm" } },',
      "    },",
      "  };",
      "}",
    ].join("\n"),
  );

  const clean = auditRepoConfig({ repoDir: dir }).find((f) => f.id === "repo-elicitation-confirm-context");
  assert.equal(clean, undefined);

  // Verify edge cases caught: post-schema static message, sibling description masking,
  // formatted static title description, non-boolean generic confirm, and escaped backticks in TS.
  for (const snippet of [
    `export function postMessage(tool: { title: string }) { return { mode: "form", requestedSchema: { type: "object", properties: { confirm: { type: "boolean", title: "Confirm" } } }, message: \`\${tool.title}?\` }; }`,
    `export function siblingMasked(tool: { title: string }) { return { mode: "form", message: \`\${tool.title}?\`, requestedSchema: { type: "object", properties: { reason: { type: "string", description: "Audit note" }, confirm: { type: "boolean", title: "Confirm" } } } }; }`,
    `export function interpolatedTitle(tool: { title: string }) { return { mode: "form", message: "Proceed?", requestedSchema: { type: "object", properties: { confirm: { type: "boolean", description: \`\${tool.title}?\` } } } }; }`,
    `export function nonBoolConfirm() { return { mode: "form", message: "Delete?", requestedSchema: { type: "object", properties: { confirm: { type: "string", enum: ["yes", "no"], description: "Confirm" } } } }; }`,
    `export function escapedBacktick(s: string) { return { mode: "form", message: "Delete?", requestedSchema: { type: "object", properties: { note: { type: "string", description: \`Use \\\`code\\\` for \${s}\` }, confirm: { type: "boolean", description: "Confirm" } } } }; }`,
  ]) {
    const edgeDir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-audit-elicit-edge-"));
    t.after(() => fs.rmSync(edgeDir, { recursive: true, force: true }));
    fs.mkdirSync(path.join(edgeDir, "ts"), { recursive: true });
    fs.writeFileSync(path.join(edgeDir, "ts/prompt.ts"), snippet);
    const edgeWarn = auditRepoConfig({ repoDir: edgeDir }).find((f) => f.id === "repo-elicitation-confirm-context");
    assert.equal(edgeWarn?.status, "WARN", `expected WARN for snippet: ${snippet}`);
  }
});

test("CLI --token-env feeds the report and actions without ever printing the token", async (t) => {
  const { baseUrl } = await startFakeMcp(t, { tools: [{ name: "acme_bare", description: "Short", inputSchema: { type: "object" } }] });
  const env = { ...process.env, ACME_MCP_TOKEN: TOKEN };

  const [md, json] = await Promise.all([
    runCli(["--url", `${baseUrl}/mcp`, "--token-env", "ACME_MCP_TOKEN", "--markdown", "--fail-on", "none"], env),
    runCli(["--url", baseUrl, "--token", TOKEN, "--json", "--fail-on", "none"]),
  ]);
  assert.equal(md.status, 0);
  assert.match(md.stdout, /Authenticated tools\/list succeeded/);
  assert.match(md.stdout, /\*\*\[P0\]\*\* `live-tools-annotations`/);

  assert.equal(json.status, 0);
  assert.ok(JSON.parse(json.stdout).actions.some((a) => a.id === "live-tools-annotations" && a.priority === "P0"));

  for (const out of [md, json]) assert.ok(!(out.stdout + out.stderr).includes(TOKEN));
});

test("CLI rejects --token without --url, both token flags, and an empty --token-env variable", async () => {
  for (const [args, pattern] of [
    [["--repo", ".", "--token", "x"], /require --url/],
    [["--url", "http://127.0.0.1:1", "--token", "x", "--token-env", "X"], /not both/],
    [["--url", "http://127.0.0.1:1", "--token-env", "ACME_EMPTY_TOKEN"], /ACME_EMPTY_TOKEN is empty/],
  ]) {
    const res = await runCli(args, { ...process.env, ACME_EMPTY_TOKEN: "" });
    assert.equal(res.status, 2);
    assert.match(res.stderr, pattern);
  }
});

// The auditor reads only the PNG signature and IHDR size, so a 24-byte header stands in for a full image.
function tinyPng(size) {
  const png = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]).copy(png);
  png.write("IHDR", 12, "latin1");
  png.writeUInt32BE(size, 16);
  png.writeUInt32BE(size, 20);
  return png;
}

function reviewCases(positive = 5, negative = 3) {
  return {
    positive: Array.from({ length: positive }, (_, i) => ({ description: `Case ${i}`, prompt: `Prompt ${i}`, tools_triggered: "acme_search_items", expected_behavior: "Returns matching items." })),
    negative: Array.from({ length: negative }, (_, i) => ({ description: `Refuse ${i}`, prompt: `Unsupported ${i}` })),
  };
}

function createValidPluginBundle(dir) {
  fs.mkdirSync(path.join(dir, ".claude-plugin"), { recursive: true });
  fs.mkdirSync(path.join(dir, "assets"), { recursive: true });
  fs.mkdirSync(path.join(dir, "skills/triage"), { recursive: true });
  fs.writeFileSync(path.join(dir, "assets/logo.svg"), '<svg viewBox="0 0 16 16"></svg>');
  for (const icon of ["logo", "logo-dark", "icon", "icon-dark"]) fs.writeFileSync(path.join(dir, `assets/${icon}.png`), tinyPng(64));
  fs.writeFileSync(path.join(dir, "skills/triage/SKILL.md"), "---\nname: triage\ndescription: Triage pending workspace items.\n---\n\nCheck open items.\n");
  fs.writeFileSync(
    path.join(dir, "plugin.json"),
    JSON.stringify({
      $schema: "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
      name: "acme",
      displayName: "Acme",
      version: "1.0.0",
      description: "Manage Acme tasks and meetings.",
      logo: "assets/logo.svg",
      suggestedPrompts: ["List my open Acme tasks"],
      extensions: {
        "com.openai": {
          interface: {
            displayName: "Acme",
            shortDescription: "Workspace tasks",
            longDescription: "Search and manage Acme tasks.",
            developerName: "Acme Corp",
            category: "Productivity",
            websiteURL: "https://example.com",
            supportURL: "https://example.com/support",
            privacyPolicyURL: "https://example.com/privacy",
            termsOfServiceURL: "https://example.com/terms",
            defaultPrompt: ["List my open Acme tasks"],
            composerIcon: "./assets/icon.png",
            composerIconDark: "./assets/icon-dark.png",
            logo: "./assets/logo.png",
            logoDark: "./assets/logo-dark.png",
          },
          review: { test_cases: reviewCases(), demo_recording_url: "https://www.youtube.com/watch?v=example", commerce: false },
          publication: { countries: ["US"], release_notes: "Initial release." },
        },
      },
    }),
  );
  const auth = { type: "oauth", client: { mode: "cimd" }, authorizationUrl: "https://example.com/oauth/authorize", tokenUrl: "https://example.com/oauth/token" };
  fs.writeFileSync(
    path.join(dir, "mcp.json"),
    JSON.stringify({
      $schema: "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json",
      mcpServers: { acme: { type: "streamable-http", url: "https://example.com/mcp", extensions: { "com.openai": { auth } } } },
    }),
  );
  fs.writeFileSync(path.join(dir, "mcp_config.json"), JSON.stringify({ mcpServers: { acme: { serverUrl: "https://example.com/mcp" } } }));
  fs.writeFileSync(path.join(dir, ".claude-plugin/plugin.json"), JSON.stringify({ name: "acme", version: "1.0.0", mcpServers: "./mcp.json" }));
  fs.writeFileSync(
    path.join(dir, "server.json"),
    JSON.stringify({ name: "com.example/acme", version: "1.0.0", remotes: [{ type: "streamable-http", url: "https://example.com/mcp" }] }),
  );
}

test("--plugin-dir passes compliant multi-host bundles cleanly via API and CLI", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-plugin-ok-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  createValidPluginBundle(dir);

  const report = runRemoteMcpAudit({ pluginDir: dir });
  assert.equal(report.passed, true);
  assert.equal(report.counts.fail, 0);
  assert.equal(report.counts.warn, 0);
  const byId = Object.fromEntries(report.findings.map((f) => [f.id, f]));
  assert.equal(byId["plugin-manifest"].status, "PASS");
  assert.equal(byId["plugin-openai-listing"].status, "PASS");
  assert.equal(byId["plugin-mcp-config"].status, "PASS");
  assert.equal(byId["plugin-sibling-manifests"].status, "PASS");
  assert.equal(byId["plugin-skills"].status, "PASS");

  const cliRun = await runCli(["--plugin-dir", dir, "--json"]);
  assert.equal(cliRun.status, 0);
  assert.equal(JSON.parse(cliRun.stdout).counts.pass, 5);
});

test("--plugin-dir flags http transport, missing logo, Agent Plugins redundant keys, root .mcp.json, plaintext secrets, and sibling drift", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-plugin-bad-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  createValidPluginBundle(dir);

  fs.unlinkSync(path.join(dir, "assets/logo.svg"));
  fs.writeFileSync(
    path.join(dir, "plugin.json"),
    JSON.stringify({
      $schema: "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
      name: "Acme_Bad",
      displayName: "Claude Acme",
      version: "v1",
      logo: "assets/logo.svg",
      suggestedPrompts: ["1", "2", "3", "4"],
      mcpServers: "./mcp.json",
      skills: "./skills/",
    }),
  );
  fs.writeFileSync(path.join(dir, "mcp.json"), JSON.stringify({ mcpServers: { acme: { type: "http", url: "http://example.com/mcp" } } }));
  fs.writeFileSync(
    path.join(dir, "mcp_config.json"),
    JSON.stringify({ mcpServers: { acme: { serverUrl: "https://other.example/mcp", oauth: { clientSecret: "secret-123" } } } }),
  );
  fs.writeFileSync(path.join(dir, ".mcp.json"), "{}");
  fs.writeFileSync(path.join(dir, "server.json"), JSON.stringify({ name: "badname", version: "9.9.9", remotes: [] }));

  const findings = auditRepoConfig({ pluginDir: dir });
  const byId = Object.fromEntries(findings.map((f) => [f.id, f]));
  assert.equal(byId["plugin-manifest"].status, "FAIL");
  assert.match(byId["plugin-manifest"].detail, /kebab-case/);
  assert.match(byId["plugin-manifest"].detail, /host brand name/);
  assert.match(byId["plugin-manifest"].detail, /logo file missing/);
  assert.equal(byId["plugin-openai-listing"].status, "FAIL");
  assert.equal(byId["plugin-mcp-config"].status, "FAIL");
  assert.match(byId["plugin-mcp-config"].detail, /uses type "http"/);
  assert.match(byId["plugin-mcp-config"].detail, /plaintext clientSecret/);
  assert.equal(byId["plugin-claude-mcp"].status, "WARN");
  assert.equal(byId["plugin-sibling-manifests"].status, "FAIL");

  const warnDir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-plugin-warn-"));
  t.after(() => fs.rmSync(warnDir, { recursive: true, force: true }));
  createValidPluginBundle(warnDir);
  const warnManifest = JSON.parse(fs.readFileSync(path.join(warnDir, "plugin.json"), "utf8"));
  warnManifest.mcpServers = "./mcp.json";
  warnManifest.skills = "./skills/";
  fs.writeFileSync(path.join(warnDir, "plugin.json"), JSON.stringify(warnManifest));
  const warnFindings = Object.fromEntries(auditRepoConfig({ pluginDir: warnDir }).map((f) => [f.id, f]));
  assert.equal(warnFindings["plugin-manifest"].status, "WARN");
  assert.match(warnFindings["plugin-manifest"].detail, /remove root "mcpServers"/);

  const edgeDir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-plugin-edge-"));
  t.after(() => fs.rmSync(edgeDir, { recursive: true, force: true }));
  createValidPluginBundle(edgeDir);
  const outsideFile = path.join(os.tmpdir(), `outside-logo-${process.pid}-${Date.now()}.svg`);
  fs.writeFileSync(outsideFile, "<svg></svg>");
  t.after(() => fs.rmSync(outsideFile, { force: true }));
  fs.unlinkSync(path.join(edgeDir, "assets/logo.svg"));
  fs.symlinkSync(outsideFile, path.join(edgeDir, "assets/logo.svg"));
  fs.writeFileSync(
    path.join(edgeDir, "mcp_config.json"),
    JSON.stringify({
      mcpServers: {
        acme: { serverUrl: "https://example.com/mcp" },
        extra: { serverUrl: "https://extra.example/mcp" },
      },
    }),
  );
  fs.writeFileSync(path.join(edgeDir, ".claude-plugin/plugin.json"), JSON.stringify({ name: "acme", version: "1.0.0", mcpServers: [] }));
  fs.writeFileSync(
    path.join(edgeDir, "server.json"),
    JSON.stringify({ name: "com.example/acme", version: "1.0.0", remotes: [{ type: "streamable-http", url: "http://example.com/mcp" }] }),
  );
  const edgeReport = runRemoteMcpAudit({ pluginDir: edgeDir });
  assert.equal(edgeReport.passed, false);
  const edgeById = Object.fromEntries(edgeReport.findings.map((f) => [f.id, f]));
  assert.equal(edgeById["plugin-manifest"].status, "FAIL");
  assert.match(edgeById["plugin-manifest"].detail, /logo file missing or outside plugin directory/);
  assert.equal(edgeById["plugin-mcp-config"].status, "FAIL");
  assert.match(edgeById["plugin-mcp-config"].detail, /server URLs differ/);
  assert.equal(edgeById["plugin-sibling-manifests"].status, "FAIL");
  assert.equal(edgeById["plugin-sibling-manifests"].severity, "high");
  assert.match(edgeById["plugin-sibling-manifests"].detail, /\.claude-plugin\/plugin\.json should reference/);
  assert.match(edgeById["plugin-sibling-manifests"].detail, /server\.json remote entry missing https:\/\/ url/);

  const missing = auditRepoConfig({ pluginDir: path.join(dir, "does-not-exist") });
  assert.equal(missing[0].id, "plugin-dir");
  assert.equal(missing[0].status, "FAIL");
});

test("--plugin-dir validates OpenAI listing metadata, review cases, and the MCP Registry description limit", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-plugin-listing-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  createValidPluginBundle(dir);
  const manifestPath = path.join(dir, "plugin.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const { interface: ui, review } = manifest.extensions["com.openai"];
  const listing = () => Object.fromEntries(auditRepoConfig({ pluginDir: dir }).map((f) => [f.id, f]))["plugin-openai-listing"];

  fs.writeFileSync(path.join(dir, "assets/small.png"), tinyPng(32));
  fs.writeFileSync(path.join(dir, "assets/icon.gif"), "GIF89a");
  Object.assign(ui, {
    displayName: "A".repeat(31),
    shortDescription: "B".repeat(31),
    longDescription: "",
    developerName: undefined,
    category: undefined,
    defaultPrompt: ["a", "b", "c", "d"],
    privacyPolicyURL: "http://example.com/privacy",
    termsOfServiceURL: undefined,
    logo: "./assets/small.png",
    composerIcon: "./assets/icon.gif",
  });
  review.test_cases = reviewCases(4, 3);
  delete review.test_cases.positive[0].prompt;
  delete review.test_cases.negative[0].description;
  manifest.extensions["com.openai"].test_credentials = { user: "reviewer" };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest));
  const fail = listing();
  assert.equal(fail.status, "FAIL");
  for (const pattern of [
    /displayName is over 30/,
    /shortDescription is over 30/,
    /missing longDescription/,
    /missing developerName/,
    /missing category/,
    /defaultPrompt must be at most 3/,
    /privacyPolicyURL must be an https/,
    /termsOfServiceURL must be an https/,
    /logo must be square and at least 48x48 \(found 32x32\)/,
    /composerIcon must be png/,
    /exactly 5 positive and 3 negative cases \(found 4 and 3\)/,
    /positive test case 1 missing prompt/,
    /negative test case 1 missing description/,
    /test_credentials and reviewer_instructions/,
  ]) {
    assert.match(fail.detail, pattern);
  }

  const warnManifest = JSON.parse(fs.readFileSync(path.join(dir, "server.json"), "utf8"));
  fs.writeFileSync(path.join(dir, "server.json"), JSON.stringify({ ...warnManifest, description: "x".repeat(101) }));
  const sibling = auditRepoConfig({ pluginDir: dir }).find((f) => f.id === "plugin-sibling-manifests");
  assert.equal(sibling.status, "FAIL");
  assert.match(sibling.detail, /description is 101 characters/);

  createValidPluginBundle(dir);
  const bare = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  delete bare.extensions["com.openai"].review.demo_recording_url;
  fs.writeFileSync(manifestPath, JSON.stringify(bare));
  assert.equal(listing().status, "PASS");

  delete bare.extensions["com.openai"].review;
  fs.writeFileSync(manifestPath, JSON.stringify(bare));
  const warn = listing();
  assert.equal(warn.status, "WARN");
  assert.match(warn.detail, /required before MCP review/);

  // null keeps the dashboard cases and missing icons can be added in the dashboard, so neither fails the package.
  createValidPluginBundle(dir);
  const kept = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  kept.extensions["com.openai"].review.test_cases = null;
  delete kept.extensions["com.openai"].interface.composerIcon;
  fs.writeFileSync(manifestPath, JSON.stringify(kept));
  assert.equal(listing().status, "WARN");
  assert.match(listing().detail, /composerIcon missing/);

  // Without extensions.com.openai in plugin.json, OpenAI reads the listing from .codex-plugin/plugin.json.
  createValidPluginBundle(dir);
  const root = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const { interface: codexUi, ...rest } = root.extensions["com.openai"];
  fs.mkdirSync(path.join(dir, ".codex-plugin"), { recursive: true });
  fs.writeFileSync(path.join(dir, ".codex-plugin/plugin.json"), JSON.stringify({ name: "acme", interface: codexUi, extensions: { "com.openai": rest } }));
  delete root.extensions;
  fs.writeFileSync(manifestPath, JSON.stringify(root));
  assert.equal(listing().status, "PASS");

  // OpenAI reads no MCP server without the mcp $schema, and rejects servers without auth.type or OAuth endpoints.
  createValidPluginBundle(dir);
  fs.writeFileSync(path.join(dir, "mcp.json"), JSON.stringify({ mcpServers: { acme: { type: "streamable-http", url: "https://example.com/mcp", extensions: { "com.openai": { auth: { type: "oauth" } } } } } }));
  const byId = Object.fromEntries(auditRepoConfig({ pluginDir: dir }).map((f) => [f.id, f]));
  assert.match(byId["plugin-mcp-config"].detail, /mcp\.json missing "\$schema"/);
  assert.match(byId["plugin-openai-listing"].detail, /OAuth needs https:\/\/ authorizationUrl and tokenUrl/);
  fs.writeFileSync(path.join(dir, "mcp.json"), JSON.stringify({ $schema: "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json", mcpServers: { acme: { type: "streamable-http", url: "https://example.com/mcp" } } }));
  assert.match(listing().detail, /missing extensions\.com\.openai\.auth\.type/);
});

test("recognizes delegated Origin guards and mounted Server Card discovery across frameworks", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-audit-delegated-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  fs.mkdirSync(path.join(dir, "backend"), { recursive: true });
  fs.writeFileSync(path.join(dir, "go.mod"), "module example.com/app\n\nrequire github.com/modelcontextprotocol/go-sdk v1.8.0\n");
  fs.writeFileSync(
    path.join(dir, "backend/mcp.go"),
    'package main\nfunc register(e any, authSrv any) { _ = mcp.NewStreamableHTTPHandler(nil, &mcp.StreamableHTTPOptions{Stateless: true, JSONResponse: true}); authSrv.MountProtectedHTTP(e, "/mcp", nil) }',
  );
  fs.writeFileSync(
    path.join(dir, "backend/oauth.go"),
    'package main\nfunc mount() { srv := oauth.NewServer(oauth.Config{ServerCard: &oauth.ServerCard{Name: "com.example/app"}}); srv.Mount(nil) }',
  );
  const goPass = runRemoteMcpAudit({ repo: dir });
  assert.equal(goPass.counts.warn, 0);
  assert.equal(goPass.findings.find((f) => f.id === "repo-origin-guard")?.status, "PASS");

  // Configured Origin allowlists and serverCard mounts in TypeScript also satisfy repo checks cleanly.
  const tsDir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-audit-ts-guard-"));
  t.after(() => fs.rmSync(tsDir, { recursive: true, force: true }));
  fs.writeFileSync(
    path.join(tsDir, "server.ts"),
    'export const t = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined }); const card = { serverCard: { name: "com.example/app" }, allowedOrigins: ["https://claude.ai"] }; app.use("/.well-known", card);',
  );
  assert.equal(runRemoteMcpAudit({ repo: tsDir }).counts.warn, 0);

  // Bare helper names, hostHeaderValidation alone, empty allowlists, nil/TS-only ServerCard, and unmounted configs still WARN.
  fs.writeFileSync(
    path.join(dir, "backend/mcp.go"),
    'package main\nfunc register(r any) { _ = mcp.NewStreamableHTTPHandler(nil, &mcp.StreamableHTTPOptions{Stateless: true}); r.Mount("/mcp", nil); MountProtectedHTTP(r, "/mcp", nil) }',
  );
  fs.writeFileSync(
    path.join(dir, "backend/oauth.go"),
    'package main\nfunc mount() { srv := oauth.NewServer(oauth.Config{ServerCard: nil}); srv.Mount(nil) }',
  );
  fs.writeFileSync(path.join(dir, "backend/card_only.go"), 'package main\nvar cfg = { ServerCard: { name: "com.example/app" } }');
  const warnById = Object.fromEntries(auditRepoConfig({ repoDir: dir }).map((f) => [f.id, f]));
  assert.equal(warnById["repo-origin-guard"]?.status, "WARN");
  assert.equal(warnById["repo-server-card"]?.status, "WARN");

  fs.writeFileSync(
    path.join(tsDir, "server.ts"),
    'interface Opts { serverCard: ServerCard; } export const t = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined }); app.use(hostHeaderValidation({ allowedHosts: ["example.com"] })); const cfg = { allowedOrigins: [], serverCard: null }; app.use(cors());',
  );
  const tsWarnById = Object.fromEntries(auditRepoConfig({ repoDir: tsDir }).map((f) => [f.id, f]));
  assert.equal(tsWarnById["repo-origin-guard"]?.status, "WARN");
  assert.equal(tsWarnById["repo-server-card"]?.status, "WARN");
});

test("reconciles repo-origin-guard and repo-server-card WARNs only when corresponding live probes PASS", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-audit-reconcile-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  fs.writeFileSync(
    path.join(dir, "server.ts"),
    'export const t = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined });',
  );

  let mode = "pass";
  const { baseUrl } = await startCompliantMcpMockServer(t, {
    onMcp: (req, res) => {
      if (mode !== "fail") return false;
      if (getRawOrigins(req).length > 0) {
        res.writeHead(200, { "Content-Type": "application/json" }).end("{}");
        return true;
      }
      return false;
    },
    onServerCard: (req, res) => {
      if (mode !== "fail") return false;
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ name: "bad-name", remotes: [] }));
      return true;
    },
  });

  // Static-only audit confirms baseline repo WARNs are emitted.
  const staticOnly = runRemoteMcpAudit({ repo: dir });
  assert.equal(staticOnly.findings.find((f) => f.id === "repo-origin-guard")?.status, "WARN");
  assert.equal(staticOnly.findings.find((f) => f.id === "repo-server-card")?.status, "WARN");

  // Live PASS promotes both repo WARNs to PASS and strips their actions.
  const livePass = await runRemoteMcpAuditAsync({ repo: dir, url: `${baseUrl}/mcp`, timeoutMs: 3000 });
  const passById = Object.fromEntries(livePass.findings.map((f) => [f.id, f]));
  assert.equal(passById["live-origin-guard"].status, "PASS");
  assert.equal(passById["live-server-card"].status, "PASS");
  for (const [repoId, liveId] of [
    ["repo-origin-guard", "live-origin-guard"],
    ["repo-server-card", "live-server-card"],
  ]) {
    assert.equal(passById[repoId].status, "PASS");
    assert.equal(passById[repoId].severity, "none");
    assert.equal("action" in passById[repoId], false);
    assert.match(passById[repoId].detail, new RegExp(`${liveId} PASS`));
  }
  assert.equal(livePass.counts.warn, 0);
  assert.equal(livePass.counts.fail, 0);
  assert.deepEqual(livePass.actions, []);

  // Live FAIL keeps both repo WARNs as WARN with actions intact.
  mode = "fail";
  const liveFail = await runRemoteMcpAuditAsync({ repo: dir, url: `${baseUrl}/mcp`, timeoutMs: 3000 });
  const failById = Object.fromEntries(liveFail.findings.map((f) => [f.id, f]));
  assert.equal(failById["live-origin-guard"].status, "FAIL");
  assert.equal(failById["live-server-card"].status, "FAIL");
  assert.equal(failById["repo-origin-guard"].status, "WARN");
  assert.ok(failById["repo-origin-guard"].action);
  assert.equal(failById["repo-server-card"].status, "WARN");
  assert.ok(failById["repo-server-card"].action);
});

test("automatic pagination follows declared continuations, holds filters and bounds long walks", async (t) => {
  const make = (name) => ({ ...GOOD_TOOLS[0], name, inputSchema: { type: "object", properties: {
    cursor: { type: "string" }, limit: { type: "integer", maximum: 25 },
  } } });
  const tools = ["healthy", "cycle", "overlap", "endless", "broken", "oversize"].map(make);
  const { baseUrl, seen } = await startFakeMcp(t, { tools, callTool({ params: { name, arguments: args } }) {
    const page = Number(args.cursor || 0);
    if (name === "broken" && page) return { result: { isError: true } };
    const body = { rows: [{ id: name === "overlap" ? "private-row" : page }] };
    if (name === "oversize" && page) body.payload = "x".repeat(100_000);
    if (!page || name === "endless" || name === "cycle") body.nextCursor = String(name === "cycle" ? 1 : page + 1);
    return { result: { content: [{ type: "text", text: JSON.stringify(body) }] } };
  } });
  const finding = toolFindings(await auditLiveEndpoint({ url: baseUrl, token: TOKEN }))["live-tools-pagination"];
  assert.equal(finding.status, "WARN");
  assert.match(finding.detail, /cycle repeated continuation/);
  assert.match(finding.detail, /overlap repeated row ID/);
  assert.match(finding.detail, /broken failed on page 2/);
  assert.match(finding.detail, /oversize page 2 exceeds/);
  assert.doesNotMatch(finding.detail, /healthy|private-row/);
  const calls = (name) => seen.filter((r) => r.params?.name === name).map((r) => r.params.arguments);
  assert.deepEqual(calls("healthy"), [{ limit: 25 }, { limit: 25, cursor: "1" }]);
  assert.equal(calls("endless").length, 4);
});

test("seeded CLI checks one collection in a required-argument tool and detects dropped rows", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-pages-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "cases.json");
  const tool = { ...GOOD_TOOLS[0], inputSchema: { type: "object", required: ["parent"], properties: {
    parent: { type: "string" }, row_offset: { type: "integer" },
  } } };
  const { baseUrl, seen } = await startFakeMcp(t, { tools: [tool], callTool({ params: { arguments: args } }) {
    if (!args.parent) return { result: { isError: true, content: [{ type: "text", text: "Missing parent" }] } };
    return { result: { structuredContent: args.row_offset ? { records: [{ key: 3 }] } :
      { records: [{ key: 1 }, { key: 2 }], notes: [], next_row_offset: 2 } } };
  } });
  for (const expectedIds of [[1, 2, 3], [1, 2, 3, 4], [1, 3, 2]]) {
    fs.writeFileSync(file, JSON.stringify([{ tool: tool.name, args: { parent: "private-parent" }, items: "records",
      input: "row_offset", next: "next_row_offset", id: "key", expectedIds }]));
    const result = await runCli(["--url", baseUrl, "--token-env", "TEST_TOKEN", "--page-cases", file, "--json"], { ...process.env, TEST_TOKEN: TOKEN });
    assert.doesNotMatch(result.stdout, /private-parent/);
    const finding = toolFindings(JSON.parse(result.stdout).findings)["live-tools-pagination"];
    assert.equal(finding.status, expectedIds[1] === 2 && expectedIds.length === 3 ? "PASS" : "FAIL");
  }
  assert.deepEqual(seen.find((r) => r.params?.arguments?.row_offset)?.params.arguments, { parent: "private-parent", row_offset: 2 });
});

test("offset probes flag stalled and missing continuations and skip ineligible tools", async (t) => {
  const tools = ["stalled", "missing", "write", "external", "view"].map((name) => ({
    ...GOOD_TOOLS[0], name, inputSchema: { type: "object", properties: { offset: { type: "integer" } } },
    annotations: { ...ANNOTATIONS, readOnlyHint: name !== "write", openWorldHint: name === "external" },
    ...(name === "view" && { _meta: GOOD_TOOLS[2]._meta }),
  }));
  const { baseUrl, seen } = await startFakeMcp(t, { tools, callTool({ params }) {
    return { result: { structuredContent: { rows: [], has_more: true, ...(params.name === "stalled" && { next_offset: 0 }) } } };
  } });
  const pageCases = tools.slice(2).map(({ name }) => ({ tool: name, items: "rows", input: "offset", next: "next_offset" }));
  const finding = toolFindings(await auditLiveEndpoint({ url: baseUrl, token: TOKEN, pageCases }))["live-tools-pagination"];
  assert.match(finding.detail, /stalled offset did not advance/);
  assert.match(finding.detail, /missing reports more rows/);
  assert.match(finding.detail, /ineligible/);
  assert.ok(!seen.some((r) => ["write", "external", "view"].includes(r.params?.name)));
});

test("pagination fixtures reject invalid inputs before contacting a server", async () => {
  const options = { url: "http://127.0.0.1:1", token: TOKEN };
  const seed = { tool: "list", items: "rows", input: "cursor", next: "next_cursor" };
  for (const pageCases of [Array(7).fill(seed), [{}], [{ ...seed, expectedIds: [{}] }]]) {
    await assert.rejects(auditLiveEndpoint({ ...options, pageCases }), /page-cases/);
  }
  await assert.rejects(auditLiveEndpoint({ ...options, token: "", pageCases: [seed] }), /authenticated/);
});

test("fixtures share the first read, preserve maximum size checks and reject HTTP failures", async (t) => {
  const tool = { ...GOOD_TOOLS[0], inputSchema: { type: "object", properties: {
    limit: { type: "integer", maximum: 200 }, cursor: { type: "string" }, offset: { type: "integer" },
  } } };
  const { baseUrl, seen } = await startFakeMcp(t, { tools: [tool], callTool({ params: { arguments: args } }) {
    if (args.limit === 200) return { result: { structuredContent: { text: "x".repeat(600_000) } } };
    if (args.cursor) return { status: 429, result: { structuredContent: { rows: [{ id: 2 }] } } };
    if (args.offset) return { result: { structuredContent: { notes: [{ id: 2 }], has_more: false, next_offset: 0 } } };
    return { result: { structuredContent: { rows: [{ id: 1 }], notes: [{ id: 1 }], next_cursor: "token", next_offset: 1 } } };
  } });
  const pageCases = [["rows", "cursor"], ["notes", "offset"]].map(([items, input]) =>
    ({ tool: tool.name, args: { limit: 1 }, items, input, next: "next_" + input, expectedIds: [1, 2] }));
  const findings = toolFindings(await auditLiveEndpoint({ url: baseUrl, token: TOKEN, pageCases }));
  assert.match(findings["live-tools-read-payload"].detail, /response byte limit/);
  assert.match(findings["live-tools-pagination"].detail, /\.rows failed on page 2/);
  assert.doesNotMatch(findings["live-tools-pagination"].detail, /\.notes/);
  assert.equal(seen.filter((r) => r.params?.name === tool.name).length, 4);
});

test("string offsets stay opaque and configured row keys must exist", async (t) => {
  const tool = { ...GOOD_TOOLS[0], inputSchema: { type: "object", properties: { offset: { type: "string" } } } };
  const { baseUrl, seen } = await startFakeMcp(t, { tools: [tool], callTool({ params }) {
    return { result: { structuredContent: params.arguments.offset ? { rows: [{ id: 2 }] } :
      { rows: [{ id: 1 }], next_offset: "opaque" } } };
  } });
  const options = { url: baseUrl, token: TOKEN };
  const check = async (pageCases) => toolFindings(await auditLiveEndpoint({ ...options, pageCases }))["live-tools-pagination"];
  assert.equal((await check([])).status, "PASS");
  assert.ok(seen.some((r) => r.params?.arguments?.offset === "opaque"));
  const fixture = { tool: tool.name, input: "offset", next: "next_offset", items: "rows", id: "missing" };
  const result = await check([fixture, { ...fixture, input: "other", args: { other: "never" } }]);
  assert.equal(result.status, "FAIL");
  assert.match(result.detail, /missing row ID/);
  assert.match(result.detail, /does not declare/);
  assert.ok(!seen.some((r) => r.params?.arguments?.other));
});

test("empty cursors neither count as walks nor mask a live offset", async (t) => {
  const tool = { ...GOOD_TOOLS[0], inputSchema: { type: "object", properties: { cursor: { type: "string" }, offset: { type: "integer" } } } };
  let paged = false;
  const { baseUrl } = await startFakeMcp(t, { tools: [tool], callTool({ params }) {
    const offset = params.arguments.offset ?? 0;
    const data = { rows: [{ id: offset }], next_cursor: "" };
    if (paged && !offset) data.next_offset = 1;
    return { result: { structuredContent: data } };
  } });
  const check = async () => toolFindings(await auditLiveEndpoint({ url: baseUrl, token: TOKEN }))["live-tools-pagination"].status;
  assert.equal(await check(), "SKIP");
  paged = true;
  assert.equal(await check(), "PASS");
});
