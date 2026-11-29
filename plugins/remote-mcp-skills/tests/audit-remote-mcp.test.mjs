import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { auditRepoConfig, runRemoteMcpAudit } from "../skills/remote-mcp/scripts/audit-remote-mcp.mjs";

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
  assert.equal(byId["widget-inline-widget.html"].status, "FAIL");
  assert.equal(byId["widget-dev-widget.html"].status, "FAIL");
  assert.equal(byId["widget-size-widget.html"].status, "WARN");
  assert.equal(byId["widget-theme-widget.html"].status, "WARN");
  assert.equal(byId[`widget-file-${path.basename(dir)}`].status, "FAIL");
  assert.equal(byId["skills-dir"].status, "FAIL");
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

test("CLI outputs markdown/json cleanly, enforces --fail-on medium/none gates, and rejects invalid arguments", async (t) => {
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

  const medRun = await runCli(["--skills-dir", path.join(dir, "skills"), "--fail-on", "medium"]);
  assert.equal(medRun.status, 1);

  const mdRun = await runCli(["--widget-file", widget, "--fail-on", "none", "--markdown"]);
  assert.equal(mdRun.status, 0);
  assert.match(mdRun.stdout, /^# Remote MCP Static Audit Report/m);
  assert.match(mdRun.stdout, /widget-inline-bad\.html/);

  const badIntRun = await runCli(["--repo", dir, "--max-widget-bytes", "10abc"]);
  assert.equal(badIntRun.status, 2);

  const unknownFlagRun = await runCli(["--repo", dir, "--unknown-flag"]);
  assert.equal(unknownFlagRun.status, 2);
});
