import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { surfaceCandidates } from "../skills/test-audit/scripts/surface-candidates.mjs";

const PLUGIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPO = path.resolve(PLUGIN, "../..");
const CLI = path.join(PLUGIN, "skills/test-audit/scripts/surface-candidates.mjs");

function fixture(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "test-audit-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [rel, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), content);
  }
  return root;
}

test("testOnlySeams splits Go same-package, external-package and other-directory test callers", (t) => {
  const root = fixture(t, {
    "go.mod": "module example.com/demo\n",
    "lib/lib.go": "package lib\n\n// Helper returns one.\nfunc Helper() int { return 1 }\n\nfunc Used() int { return 2 }\n\nfunc init() {}\n\nconst (\n\tLimit = 3\n)\n",
    "lib/lib_test.go": "package lib\n\nimport \"testing\"\n\nfunc TestHelper(t *testing.T) { if Helper() != 1 || Limit != 3 { t.Fatal(\"bad\") } }\n",
    "lib/external_test.go": "package lib_test\n\nimport \"testing\"\n\nfunc TestExternal(t *testing.T) { if lib.Helper() != 1 { t.Fatal(\"bad\") } }\n",
    "cmd/cmd_test.go": "package main\n\nimport \"testing\"\n\nfunc TestCmd(t *testing.T) { if lib.Helper() != lib.Used() { t.Error(\"bad\") } }\n",
    "cmd/main.go": "package main\n\nfunc main() { println(lib.Used()) }\n",
  });
  const seams = surfaceCandidates(root).testOnlySeams;
  assert.deepEqual(seams, [
    { symbol: "Helper", definedIn: "lib/lib.go", nonTestCallers: 0, samePkgTestCallers: 1, otherPkgTestCallers: 2 },
    { symbol: "Limit", definedIn: "lib/lib.go", nonTestCallers: 0, samePkgTestCallers: 1, otherPkgTestCallers: 0 },
  ]);
});

test("testOnlySeams flags JS exports and Python top-level names used only by tests", (t) => {
  const root = fixture(t, {
    "package.json": "{}\n",
    "src/a.mjs": "export function onlyTested() { return 1 }\nexport const prod = 2\nexport default function main() {}\n/*\nexport function commentedOut() {}\n*/\n",
    "src/b.mjs": "import { prod } from './a.mjs'\nconsole.log(prod)\n",
    "src/c.mjs": "export function onlyTested() { return 3 }\n",
    "tests/a.test.mjs": "import { onlyTested, prod } from '../src/a.mjs'\ntest('a', () => assert.equal(onlyTested() + prod, 3))\nconst commentedOut = () => 0\ncommentedOut()\n",
    "pkg/mod.py": "LIMIT = 3\n\ndef helper():\n    return LIMIT\n\ndef used():\n    return 1\n",
    "pkg/app.py": "from pkg.mod import used\nused()\n",
    "pkg/tests/test_mod.py": "from pkg.mod import helper, used\n\ndef test_helper():\n    assert helper() == used() + 2\n",
  });
  const seams = surfaceCandidates(root).testOnlySeams.map(({ symbol, definedIn }) => `${definedIn}:${symbol}`);
  assert.deepEqual(seams, ["pkg/mod.py:helper", "src/a.mjs:onlyTested", "src/c.mjs:onlyTested"]);
});

test("undercountedScripts needs five assertions and no runner declarations", (t) => {
  const asserts = (count) => Array.from({ length: count }, (_, i) => `assert.equal(${i}, ${i})\n`).join("");
  const root = fixture(t, {
    "tests/script.test.mjs": `import assert from 'node:assert/strict'\nassert.ok(/a/.test('a'))\n${asserts(4)}`,
    "tests/declared.test.mjs": `test('declared', () => {\n${asserts(5)}})\n`,
    "tests/short.test.mjs": asserts(4),
    "lib/helpers_test.go": `package lib\n\nfunc check(t *testing.T) {\n${"\tt.Fatal(\"bad\")\n".repeat(5)}}\n`,
  });
  assert.deepEqual(surfaceCandidates(root).undercountedScripts, [{ testFile: "tests/script.test.mjs", assertionCount: 5, declarationCount: 0 }]);
});

test("bundleGrepsWithBuildGuards needs a build config above the source-reading test", (t) => {
  const grep = "const text = fs.readFileSync('dist/main.js', 'utf8')\ntest('no fixture', () => assert.ok(!text.includes('fixture')))\n";
  const root = fixture(t, {
    "app/vite.config.mts": "export default {}\n",
    "app/tests/bundle.test.mjs": grep,
    "app/tests/plain.test.mjs": "test('math', () => assert.equal(1 + 1, 2))\n",
    "lib/tests/bundle.test.mjs": grep,
  });
  assert.deepEqual(surfaceCandidates(root).bundleGrepsWithBuildGuards, [{ testFile: "app/tests/bundle.test.mjs", buildConfigs: ["app/vite.config.mts"] }]);
});

test("assertion-free tests are separated from skipped and environment-gated tests", (t) => {
  const root = fixture(t, {
    "web/cases.test.mjs": [
      "function check(value) { assert.ok(value) }",
      "// make it (really) fast",
      "test('empty', () => { compute() })",
      "test('through helper', () => { check(compute()) })",
      "test.skip('skipped', () => {})",
      "test('gated', () => { if (!process.env.LIVE) return })",
      "test.each([[1]])('table %s', (value) => { expect(value).toBe(1) })",
      "",
    ].join("\n"),
    "svc/svc_test.go": [
      "package svc",
      "",
      "func TestEmpty(t *testing.T) {",
      "\trun()",
      "}",
      "",
      "func TestSkipped(t *testing.T) {",
      "\tt.Skip(\"live only\")",
      "}",
      "",
      "func (e *env) call(t *testing.T) { t.Fatalf(\"bad\") }",
      "",
      "func TestHelper(t *testing.T) {",
      "\tnewEnv().call(t)",
      "}",
      "",
    ].join("\n"),
    "py/test_cases.py": [
      "import pytest",
      "",
      "def test_multiline(",
      "    value=1,",
      "):",
      "    assert value == 1",
      "",
      "def test_empty():",
      "    run()",
      "",
      "@pytest.mark.skip(reason='live')",
      "def test_marked():",
      "    run()",
      "",
    ].join("\n"),
  });
  const report = surfaceCandidates(root);
  const names = (items) => items.map(({ testFile, name, line }) => `${testFile}:${line}:${name}`);
  assert.deepEqual(names(report.assertionFreeTests), ["py/test_cases.py:8:test_empty", "svc/svc_test.go:3:TestEmpty", "web/cases.test.mjs:3:empty"]);
  assert.deepEqual(
    report.envGatedOrSkippedTests.map(({ testFile, name, line, guards }) => `${testFile}:${line}:${name}:${guards.join(",")}`),
    ["py/test_cases.py:12:test_marked:pytest.mark.skip", "svc/svc_test.go:7:TestSkipped:t.Skip", "web/cases.test.mjs:5:skipped:test.skip", "web/cases.test.mjs:6:gated:process.env"],
  );
});

test("qaSuiteOverlap flags unit tests that mock a QA journey route", (t) => {
  const suite = [
    "export const cases = [",
    "  {id: 'items.list', surface: 'backend', async run(qa) { await qa.http(`${base}/api/items/${id}?full=1`) }},",
    "  {id, surface: 'website', async run(qa) { await qa.page.goto('/settings') }},",
    "  {id: 'items.create', requires: ['items.list'], surface: 'backend', async run(qa) { qa.assert.ok(buildItem()) }},",
    "]",
    "",
  ].join("\n");
  const root = fixture(t, {
    ".agents/qa/suite.mjs": suite,
    "src/items.mjs": "export const buildItem = () => ({})\n",
    ".agents/qa/custom.mjs": suite,
    "web/items.test.mjs": "const fetch = vi.fn()\ntest('items', async () => { await load('/api/items/42'); expect(fetch).toHaveBeenCalled() })\n",
    "web/real.test.mjs": "test('items', async () => { assert.ok(await get('/api/items/42')) })\n",
    "web/other.test.mjs": "const fetch = vi.fn()\ntest('other', async () => { await load('/api/other'); expect(fetch).toHaveBeenCalled() })\n",
  });
  const report = surfaceCandidates(root);
  assert.deepEqual(report.qaSuite, { path: ".agents/qa/suite.mjs", caseIds: ["items.create", "items.list"], surfaces: ["backend", "website"], routes: ["/api/items/*", "/settings"] });
  assert.deepEqual(report.qaSuiteOverlap, [{ testFile: "web/items.test.mjs", routes: ["/api/items/*"], mocks: ["vi.fn"] }]);
  assert.deepEqual(report.testOnlySeams.map(({ symbol }) => symbol), ["buildItem"]);
  assert.equal(surfaceCandidates(root, { qaSuite: ".agents/qa/custom.mjs" }).qaSuite.path, ".agents/qa/custom.mjs");
  assert.throws(() => surfaceCandidates(root, { qaSuite: "missing.mjs" }), /QA suite not readable/);
  assert.equal(surfaceCandidates(fixture(t, { "a.test.mjs": "" })).qaSuite, null);
});

test("discovery uses Git listings and reports what it did not audit", (t) => {
  const root = fixture(t, {
    ".gitignore": "ignored.test.mjs\n",
    "ignored.test.mjs": "test('ignored', () => {})\n",
    "deleted.mjs": "export const gone = 1\n",
    "untracked.test.mjs": "test('untracked', () => {})\n",
    "binary.mjs": "export const a = 1\0",
    "node_modules/dep/index.test.mjs": "test('dep', () => {})\n",
    "App.kt": "class App\n",
  });
  execFileSync("git", ["init", "-q"], { cwd: root });
  execFileSync("git", ["add", "-f", "deleted.mjs", "binary.mjs", "App.kt", "node_modules/dep/index.test.mjs"], { cwd: root });
  fs.rmSync(path.join(root, "deleted.mjs"));
  const report = surfaceCandidates(root);
  assert.equal(report.discovery, "git");
  assert.deepEqual(report.assertionFreeTests.map((entry) => entry.testFile), ["untracked.test.mjs"]);
  assert.deepEqual(report.notAudited, { skippedDirectories: ["node_modules"], unsupportedLanguages: { ".kt": 1 }, unreadableFiles: ["binary.mjs", "deleted.mjs"] });

  fs.rmSync(path.join(root, ".git"), { recursive: true });
  const walked = surfaceCandidates(root);
  assert.equal(walked.discovery, "walk");
  assert.deepEqual(walked.assertionFreeTests.map((entry) => entry.testFile), ["ignored.test.mjs", "untracked.test.mjs"]);
  assert.deepEqual(walked.notAudited.skippedDirectories, ["node_modules"]);
});

test("the CLI renders every format and rejects an unknown one", (t) => {
  const root = fixture(t, { "a.test.mjs": "test('empty', () => {})\n" });
  const run = (...args) => spawnSync(process.execPath, [CLI, "--root", root, ...args], { encoding: "utf8" });
  const json = run("--format", "json");
  assert.equal(json.status, 0);
  assert.deepEqual(JSON.parse(json.stdout).assertionFreeTests, [{ testFile: "a.test.mjs", name: "empty", line: 1, assertionCount: 0 }]);
  for (const [format, heading] of [["markdown", "## Assertion-free tests (1)"], ["text", "Assertion-free tests (1)\n  a.test.mjs:1 empty"]]) {
    const result = run("--format", format);
    assert.equal(result.status, 0);
    assert.ok(result.stdout.includes(heading), result.stdout);
  }
  const bad = run("--format", "yaml");
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /Invalid --format/);
});

test("the synced skill keeps the local surfacing reference and its pointers", () => {
  const skill = path.join(PLUGIN, "skills/test-audit");
  const source = fs.readFileSync(path.join(REPO, ".github/scripts/test-audit/surfacing.md"), "utf8");
  const junk = fs.readFileSync(path.join(REPO, ".github/scripts/test-audit/audit-junk.md"), "utf8");
  const auditMd = fs.readFileSync(path.join(skill, "references/audit.md"), "utf8");
  const syncScript = fs.readFileSync(path.join(REPO, ".github/scripts/sync-openclaw-skills.sh"), "utf8");
  assert.equal(fs.readFileSync(path.join(skill, "references/surfacing.md"), "utf8"), source);
  assert.match(fs.readFileSync(path.join(skill, "SKILL.md"), "utf8"), /^## Audit and validation\n\n- .*\]\(references\/surfacing\.md\)/m);
  assert.match(auditMd, /^## Candidate evidence\n\n- .*\]\(surfacing\.md\)/m);
  const junkSection = auditMd.slice(auditMd.indexOf("## Junk patterns"), auditMd.indexOf("## Retention bar"));
  for (const bullet of junk.trim().split("\n")) {
    assert.ok(junkSection.includes(bullet), `references/audit.md under ## Junk patterns is missing bullet: ${bullet}`);
  }
  assert.match(syncScript, /audit-junk\.md/);
  assert.match(syncScript, /## Junk patterns/);
  assert.ok(!source.includes(";"), "surfacing.md prose has no semicolons");
  assert.ok(!junk.includes(";"), "audit-junk.md prose has no semicolons");
});

test("recognizes test-*.mjs and package.json scripts.test* files and flags unauthenticated auth fixtures", (t) => {
  const root = fixture(t, {
    "package.json": JSON.stringify({
      scripts: {
        test: "node scripts/run-smoke.mjs",
        "test:flow": "node --test qa/verify-flow.ts",
        build: "node scripts/build.mjs",
      },
    }),
    "apps/web/package.json": JSON.stringify({
      scripts: {
        "test:e2e": "node verify-ui.mjs",
      },
    }),
    "scripts/run-smoke.mjs": "test('smoke', () => {})\n",
    "scripts/build.mjs": "export const built = true\n",
    "qa/verify-flow.ts": "test('flow', () => {})\n",
    "apps/web/verify-ui.mjs": "test('ui', () => {})\n",
    "tests/test-playback.mjs": "test('playback', () => {})\n",
    "tests/bad-auth-fixture.test.mjs": [
      "import { createServer } from 'node:http';",
      "const server = createServer((req, res) => {",
      "  if (req.url === '/user/profile' || req.url === '/api/support/identity' || req.url === '/me') {",
      "    res.end(JSON.stringify({ id: 'u1', email: 'guest@example.test' }));",
      "  }",
      "});",
      "await fetch('http://127.0.0.1/user/profile', { headers: { authorization: 'Bearer test-only' } });",
    ].join("\n"),
    "tests/bad-go-fixture_test.go": [
      "package auth",
      "import (\"net/http\"; \"net/http/httptest\")",
      "func makeServer() *httptest.Server {",
      "  return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {",
      "    if r.URL.Path == \"/me\" { w.Write([]byte(`{\"email\":\"u@example.test\"}`)) }",
      "  }))",
      "}",
    ].join("\n"),
    "tests/good-auth-fixture.test.mjs": [
      "import { createServer } from 'node:http';",
      "const server = createServer((req, res) => {",
      "  if (req.url === '/session' && !req.headers.cookie) { res.writeHead(401).end(); return; }",
      "  if (req.url === '/profile') { res.end(JSON.stringify({ email: 'auth@example.test' })); }",
      "});",
    ].join("\n"),
    "tests/good-go-fixture_test.go": [
      "package auth",
      "import (\"net/http\"; \"net/http/httptest\")",
      "func makeAuthServer() *httptest.Server {",
      "  return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {",
      "    if r.Header.Get(\"Authorization\") == \"\" { w.WriteHeader(401); return }",
      "    w.Write([]byte(`{\"email\":\"u@example.test\"}`))",
      "  }))",
      "}",
    ].join("\n"),
    "tests/good-go-bracket-values_test.go": [
      "package auth",
      "import (\"net/http\"; \"net/http/httptest\")",
      "func makeBracketServer() *httptest.Server {",
      "  return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {",
      "    if r.URL.Path == \"/session\" && len(r.Header[\"Authorization\"]) == 0 { w.WriteHeader(401); return }",
      "    if r.URL.Path == \"/profile\" && len(r.Header.Values(\"Cookie\")) == 0 { w.WriteHeader(401); return }",
      "    w.Write([]byte(`{\"email\":\"u@example.test\"}`))",
      "  }))",
      "}",
    ].join("\n"),
    "tests/multi-server-fixture.test.mjs": [
      "import { createServer } from 'node:http';",
      "const authed = createServer((req, res) => {",
      "  if (!req.headers.cookie) { res.writeHead(401).end(); return; }",
      "  if (req.url === '/session') { res.end(JSON.stringify({ email: 'auth@example.test' })); }",
      "});",
      "const unauthed = createServer((req, res) => {",
      "  if (req.url === '/profile') { res.end(JSON.stringify({ email: 'guest@example.test' })); }",
      "});",
    ].join("\n"),
    "tests/theme-fixture.test.mjs": [
      "import { createServer } from 'node:http';",
      "const server = createServer((req, res) => {",
      "  if (req.url === '/theme') { res.end(JSON.stringify({ email: 'not-auth' })); }",
      "});",
    ].join("\n"),
  });

  const report = surfaceCandidates(root);
  const emptyFiles = report.assertionFreeTests.map((item) => item.testFile);
  for (const file of [
    "apps/web/verify-ui.mjs",
    "qa/verify-flow.ts",
    "scripts/run-smoke.mjs",
    "tests/test-playback.mjs",
  ]) {
    assert.ok(emptyFiles.includes(file), `expected ${file} to be recognized as a test file`);
  }
  assert.equal(emptyFiles.includes("scripts/build.mjs"), false);

  assert.deepEqual(report.unauthenticatedAuthFixtures, [
    { testFile: "tests/bad-auth-fixture.test.mjs", routes: ["/api/support/identity", "/me", "/user/profile"], serverKind: "createServer" },
    { testFile: "tests/bad-go-fixture_test.go", routes: ["/me"], serverKind: "httptest.NewServer" },
    { testFile: "tests/multi-server-fixture.test.mjs", routes: ["/profile"], serverKind: "createServer" },
  ]);
});

test("discovers nested monorepo QA suites, flags non-portable config paths, and detects stale QA selectors", (t) => {
  const root = fixture(t, {
    "AGENTS.md": "Never mention Watch on Netflix or Retired popup prompt in UI.\n",
    ".agents/skills/qa/SKILL.md": "Retired popup prompt\n",
    "apps/web/dictionaries/en.json": JSON.stringify({ cta: "Watch filtered", label: "Violence 4 scenes", escaped: 'Click "Continue" now' }),
    "apps/web/src/App.jsx": "export const Page = () => '<button>Continue</button>';\nconst prompt = 'Don\\'t leave';\n",
    "apps/web/src/View.svelte": "<button>Svelte Action</button>\n",
    "apps/extension/package.json": "{}\n",
    "apps/extension/src/helper.mjs": "export function unusedNestedSymbol() { return 1 }\n",
    ".agents/qa/config.json": JSON.stringify({ name: "root", baseUrl: "https://example.test" }),
    ".agents/qa/suite.mjs": [
      "/* unclosed comment check? no, closed */",
      "export const cases = [",
      "  { id: 'root.ok', surface: 'website', async run(qa) {",
      "    await qa.page.getByText('Violence 4 scenes').click();",
      '    await qa.page.getByText(\'Click "Continue" now\').click();',
      '    await qa.page.getByText("Don\'t leave").click();',
      "    await qa.page.getByRole('button', { name: 'Svelte Action' }).click();",
      "    await qa.page.getByRole('button', { name: 'Watch on Netflix', exact: true }).click();",
      "    await qa.page.getByText('Delete ' + item).click();",
      "    throw new Error(\"Expected getByText('Inside error string') to appear\");",
      "  } },",
      "];",
    ].join("\n"),
    "apps/extension/.agents/qa/config.json": JSON.stringify({ name: "ext", extension: "/Users/alice/dev/app/dist", nested: { win: "C:\\Users\\alice\\dist", winSlash: "C:/Users/alice/alt", uri: "file:///Users/alice/page.html" } }),
    "apps/extension/.agents/qa/suite.mjs": [
      "import { unusedNestedSymbol } from '../../src/helper.mjs';",
      "export const cases = [",
      "  { id: 'ext.handoff', surface: 'extension', async run(qa) {",
      "    unusedNestedSymbol();",
      "    await qa.http('/api/ext/connect');",
      "    await qa.page.getByText('Retired popup prompt').waitFor();",
      "    await qa.page.getByRole('button', { name: 'Watch filtered' }).click();",
      "  } },",
      "];",
    ].join("\n"),
    "apps/extension/tests/connect.test.mjs": "const fetch = vi.fn()\ntest('connect', async () => { await load('/api/ext/connect'); expect(fetch).toHaveBeenCalled() })\n",
  });

  const report = surfaceCandidates(root);
  assert.equal(report.qaSuite.path, ".agents/qa/suite.mjs");
  assert.deepEqual(report.qaSuites.map((s) => s.path), [".agents/qa/suite.mjs", "apps/extension/.agents/qa/suite.mjs"]);
  assert.deepEqual(report.qaSuiteOverlap, [{ testFile: "apps/extension/tests/connect.test.mjs", routes: ["/api/ext/connect"], mocks: ["vi.fn"] }]);
  assert.deepEqual(report.testOnlySeams, [{ symbol: "unusedNestedSymbol", definedIn: "apps/extension/src/helper.mjs", nonTestCallers: 0, samePkgTestCallers: 2, otherPkgTestCallers: 0 }]);
  assert.deepEqual(report.qaConfigPortability, [
    { configFile: "apps/extension/.agents/qa/config.json", field: "extension", value: "/Users/alice/dev/app/dist" },
    { configFile: "apps/extension/.agents/qa/config.json", field: "nested.win", value: "C:\\Users\\alice\\dist" },
    { configFile: "apps/extension/.agents/qa/config.json", field: "nested.winSlash", value: "C:/Users/alice/alt" },
    { configFile: "apps/extension/.agents/qa/config.json", field: "nested.uri", value: "file:///Users/alice/page.html" },
  ]);
  assert.deepEqual(report.staleQaSelectors, [
    { suiteFile: ".agents/qa/suite.mjs", line: 8, selector: "getByRole", text: "Watch on Netflix" },
    { suiteFile: "apps/extension/.agents/qa/suite.mjs", line: 6, selector: "getByText", text: "Retired popup prompt" },
  ]);

  const pkgRoot = fixture(t, {
    "apps/web/package.json": "{}\n",
    "apps/web/src/App.jsx": "export function prodHelper() { return '<button>Live Label</button>'; }\nexport function seamHelper() { return 1; }\n",
    "apps/web/src/Page.jsx": "import { prodHelper } from './App.jsx'; export const page = prodHelper();\n",
    "apps/web/custom-e2e.mjs": [
      "import { seamHelper } from './src/App.jsx';",
      "export const cases = [{ id: 'web.check', surface: 'website', async run(qa) {",
      "  seamHelper();",
      "  await qa.page.getByText('Live Label').click();",
      "  await qa.page.getByText('Stale Web Label').click();",
      "} }];",
    ].join("\n"),
  });
  const customReport = surfaceCandidates(pkgRoot, { qaSuite: "apps/web/custom-e2e.mjs" });
  assert.deepEqual(customReport.testOnlySeams, [
    { symbol: "seamHelper", definedIn: "apps/web/src/App.jsx", nonTestCallers: 0, samePkgTestCallers: 2, otherPkgTestCallers: 0 },
  ]);
  assert.deepEqual(customReport.staleQaSelectors, [
    { suiteFile: "apps/web/custom-e2e.mjs", line: 5, selector: "getByText", text: "Stale Web Label" },
  ]);
});

test("browser proof stays scoped to each journey and ignores comments and string examples", (t) => {
  const suiteFile = "web/.agents/qa/suite.mjs";
  const root = fixture(t, {
    [suiteFile]: [
      "export const cases = [",
      "  {id: 'feed.scroll', surface: 'website', async run(qa) { qa.assert.deepEqual(await qa.overflow(page), []) }},",
      "  {id: 'history', surface: 'website', capabilities: ['scroll'], fixture: {seed: 1}, run: async qa => {",
      "    // page.mouse.wheel(0, 200)",
      "    await page.evaluate(() => { list.scrollTop = list.scrollHeight })",
      "    qa.assert.ok('qa.assertScrollReachable()')",
      "  }},",
      "  {id: 'chat', surface: 'website', async run(qa) { await qa.assertScrollReachable(page, opts) }},",
      "  {id: 'signin', surface: 'oauth', run: async qa => { await page.waitForURL('/home') }},",
      "  {surface: 'oauth', id: 'oauth.callback', async run(qa) { qa.assertDirectRedirect(reply, '/home'); await page.waitForURL('/home') }},",
      "  {id: 'menu', surface: 'website', async run(qa) { await page.mouse.wheel(0, 100); qa.assert.ok(await menu.evaluate(el => el.scrollTop > 0)) }},",
      "  {id: 'mobile', surface: 'website', async run(qa) { await qa.touchGesture(page, '#log', moves); qa.assert.ok(el.scrollTop) }},",
      "  {id: 'feed.scroll-only', surface: 'website', async run(qa) { await page.mouse.wheel(0, 200) }},",
      "  {id: 'pricing.screenshot', surface: 'website', async run(qa) { await page.evaluate(() => window.scrollTo(0,0)) }},",
      "  {id: 'login.password', surface: 'website', async run(qa) { await page.waitForURL('/home') }},",
      "  {id: 'copy', surface: 'website', async run(qa) { await page.getByText('list.scrollTop').scrollIntoViewIfNeeded(); await page.waitForURL('/help') }},",
      "]",
    ].join("\n"),
  });
  const scroll = "Check real scroll input and reachable controls";
  assert.deepEqual(surfaceCandidates(root).qaBrowserProofGaps, [
    { suiteFile, line: 2, id: "feed.scroll", reason: scroll },
    { suiteFile, line: 2, id: "feed.scroll", reason: "Check overflow at a mobile viewport too" },
    { suiteFile, line: 3, id: "history", reason: scroll },
    { suiteFile, line: 9, id: "signin", reason: "Check the first destination before the final URL" },
    { suiteFile, line: 13, id: "feed.scroll-only", reason: scroll },
  ]);
  const output = execFileSync(process.execPath, [CLI, "--root", root, "--format", "markdown"], {encoding: "utf8"});
  assert.match(output, /suite.mjs:9 signin: Check the first destination/);
});

test("env config reads are not flagged as env guards while conditional env gates are", (t) => {
  const root = fixture(t, {
    "web/env.test.mjs": [
      "test('config asserted', () => { const port = process.env.PORT || 3000; assert.equal(port, 3000) })",
      "test('config empty', () => { const port = process.env.PORT || 3000; boot(port) })",
      "test('config return', () => { const read = () => { return process.env.PORT || 3000 }; read() })",
      "test('env if return', () => { if (!process.env.LIVE) return })",
      "test('env blocked', () => { if (!process.env.LIVE) throw new qa.Blocked('missing key') })",
      "test('env skip option', { skip: !process.env.LIVE }, () => { assert.ok(true) })",
      "test.skipIf(!process.env.LIVE)('env skipIf', () => { assert.ok(true) })",
      "test.skip('process.env in title', () => { const port = process.env.PORT || 3000; assert.ok(port) })",
      "",
    ].join("\n"),
    "svc/env_test.go": [
      "package svc",
      "",
      "func TestGoConfig(t *testing.T) {",
      "\tport := os.Getenv(\"PORT\")",
      "\tboot(port)",
      "}",
      "",
      "func TestGoGated(t *testing.T) {",
      "\tif os.Getenv(\"X\") == \"\" {",
      "\t\tt.Skip(\"missing X\")",
      "\t}",
      "}",
      "",
      "func TestGoReturn(t *testing.T) {",
      "\tif os.Getenv(\"X\") == \"\" {",
      "\t\treturn",
      "\t}",
      "}",
      "",
    ].join("\n"),
    "py/test_env.py": [
      "import os",
      "import pytest",
      "",
      "def test_py_config():",
      "    \"\"\"",
      "    if not os.environ.get('LIVE'):",
      "        return",
      "    \"\"\"",
      "    port = os.environ.get('PORT', '3000')",
      "    boot(port)",
      "",
      "@pytest.mark.skipif(\"not os.environ.get('LIVE')\", reason='live')",
      "def test_py_mark():",
      "    run()",
      "",
      "def test_py_if_skip():",
      "    if not os.environ.get('LIVE'):",
      "        pytest.skip('live')",
      "",
      "def test_py_if_return():",
      "    if not os.environ.get('LIVE'):",
      "        return",
      "",
    ].join("\n"),
  });
  const report = surfaceCandidates(root);
  assert.deepEqual(
    report.assertionFreeTests.map(({ testFile, name, line }) => `${testFile}:${line}:${name}`),
    ["py/test_env.py:4:test_py_config", "svc/env_test.go:3:TestGoConfig", "web/env.test.mjs:2:config empty", "web/env.test.mjs:3:config return"],
  );
  assert.deepEqual(
    report.envGatedOrSkippedTests.map(({ testFile, name, line, guards }) => `${testFile}:${line}:${name}:${guards.join(",")}`),
    [
      "py/test_env.py:13:test_py_mark:os.environ,pytest.mark.skipif",
      "py/test_env.py:16:test_py_if_skip:os.environ,pytest.skip",
      "py/test_env.py:20:test_py_if_return:os.environ",
      "svc/env_test.go:8:TestGoGated:os.Getenv,t.Skip",
      "svc/env_test.go:14:TestGoReturn:os.Getenv",
      "web/env.test.mjs:4:env if return:process.env",
      "web/env.test.mjs:5:env blocked:process.env",
      "web/env.test.mjs:6:env skip option:process.env,skip",
      "web/env.test.mjs:7:env skipIf:process.env,test.skipIf",
      "web/env.test.mjs:8:process.env in title:test.skip",
    ],
  );
});

test("desktop-only overflow checks flag once while mobile-checked suites pass", (t) => {
  const desktopOnly = fixture(t, {
    ".agents/qa/suite.mjs": [
      "export const cases = [",
      "  {id: 'landing', surface: 'website', async run(qa) { await page.setViewportSize({ width: 1280, height: 800 }); qa.assert.deepEqual(await qa.overflow(page), []) }},",
      "  // await qa.emulateTouch(page)",
      "  {id: 'skipped', surface: 'website', async run(qa) { await qa.assertLayout(page, { viewports: [320], checkOverflow: false }) }},",
      "  {id: 'desktop', surface: 'website', async run(qa) { await qa.assertLocaleFit(page, { locales: ['en'], switchLocale() {} }) }},",
      "  {id: 'pricing', surface: 'website', async run(qa) { qa.assert.ok('page.setViewportSize({ width: 390, height: 844 })'); qa.assert.deepEqual(await qa.overflow(page), []) }},",
      "  {id: 'tablet', surface: 'website', async run(qa) { await browser.newContext({ viewport: { width: 501, height: 800 } }) }},",
      "]",
    ].join("\n"),
  });
  assert.deepEqual(surfaceCandidates(desktopOnly).qaBrowserProofGaps, [
    { suiteFile: ".agents/qa/suite.mjs", line: 2, id: "landing", reason: "Check overflow at a mobile viewport too" },
  ]);

  for (const [options, count] of [["{}", 1], ["{ checkOverflow: false }", 0], ["{ viewports: [320, 1280] }", 0]]) {
    const repo = fixture(t, {
      ".agents/qa/suite.mjs": `export const cases = [{id: 'panel', surface: 'website', async run(qa) { await qa.assertLayout(page, ${options}) }}]`,
    });
    assert.equal(surfaceCandidates(repo).qaBrowserProofGaps.length, count);
  }

  for (const mobileCheck of [
    "await qa.emulateTouch(page)",
    "await qa.assertLayout(page, { viewports: [1280, 390] })",
    "await qa.assertLocaleFit(page, { locales: ['en'], viewports: [320], switchLocale() {} })",
    "await page.setViewportSize({ width: 390, height: 844 })",
    "await browser.newContext({ viewport: { width: 500, height: 800 } })",
  ]) {
    const mobileChecked = fixture(t, {
      ".agents/qa/suite.mjs": [
        "export const cases = [",
        "  {id: 'landing', surface: 'website', async run(qa) { qa.assert.deepEqual(await qa.overflow(page), []) }},",
        `  {id: 'mobile', surface: 'website', async run(qa) { ${mobileCheck}; qa.assert.deepEqual(await qa.overflow(page), []) }},`,
        "]",
      ].join("\n"),
    });
    assert.deepEqual(surfaceCandidates(mobileChecked).qaBrowserProofGaps, [], `expected no mobile overflow gap for: ${mobileCheck}`);
  }
});

const WINDOW_APP = {
  "Package.swift": "// swift-tools-version: 6.0\nlet package = Package(name: \"Demo\")\n",
  "Sources/App/PanelView.swift": [
    "struct PanelView: View {",
    "    @ObservedObject var coordinator: Coordinator",
    "    /// Snapshots pass none.",
    "    var workspace: PageWindow?",
    "    var compact = false",
    "    var body: some View { Text(\"\\(coordinator.title)\") }",
    "}",
  ].join("\n"),
};

test("renderDrift finds a SwiftUI parameter the app always passes and the snapshots leave out", (t) => {
  const main = [
    "@main struct Demo {",
    "    func open() { PanelWindow.make(PanelView(coordinator: live, workspace: window)) }",
    "}",
    "enum PanelSnapshot {",
    "    static func render() {",
    "        func panel(_ name: String, workspace: PageWindow? = nil) {",
    "            capture(PanelView(coordinator: live, workspace: workspace, compact: true))",
    "        }",
    "        panel(\"idle\")",
    "    }",
    "}",
  ].join("\n");
  const forwarded = fixture(t, { ...WINDOW_APP, "Sources/App/Main.swift": main });
  assert.deepEqual(surfaceCandidates(forwarded).renderDrift, [
    { component: "PanelView", parameter: "compact", kind: "only-in-tests", definedIn: "Sources/App/PanelView.swift", testSites: ["Sources/App/Main.swift:7"] },
    { component: "PanelView", parameter: "workspace", kind: "omitted-in-tests", definedIn: "Sources/App/PanelView.swift", testSites: ["Sources/App/Main.swift:7"] },
  ]);

  const app = "func open() { show(PanelView(coordinator: live, workspace: window)) }\n";
  for (const [call, count] of [["PanelView(coordinator: live)", 1], ["PanelView(coordinator: live, workspace: nil)", 1], ["PanelView(coordinator: live, workspace: real)", 0]]) {
    for (const [file, code] of [["Sources/App/Snapshots.swift", `func render() { ${call} }`], ["Tests/AppTests/ViewTests.swift", `func render() { ${call} }`], ["Sources/App/Preview.swift", `#Preview("Idle") { ${call} }`]]) {
      const root = fixture(t, { ...WINDOW_APP, "Sources/App/Main.swift": app, [file]: code });
      assert.equal(surfaceCandidates(root).renderDrift.length, count, `${file}: ${call}`);
    }
  }

  const gallery = fixture(t, { ...WINDOW_APP, "Sources/App/Main.swift": app, "Sources/Gallery/Gallery.swift": "func render() { PanelView(coordinator: live) }" });
  assert.deepEqual(surfaceCandidates(gallery).renderDrift, []);
  assert.deepEqual(surfaceCandidates(gallery, { harness: ["Sources/Gallery/"] }).renderDrift.map(({ testSites }) => testSites), [["Sources/Gallery/Gallery.swift:1"]]);
  assert.throws(() => surfaceCandidates(gallery, { harness: ["Sources/Gone/"] }), /--harness matches no file: Sources\/Gone\//);
});

test("renderDrift keeps a shipped view named like a snapshot in the app", (t) => {
  const root = fixture(t, {
    "Sources/Card.swift": "struct Card: View { let title: String; var compact = false; var body: some View { Text(title) } }\n",
    "Sources/Root.swift": "struct Root: View { var body: some View { Card(title: \"a\"); MeetingSnapshot() } }\nstruct MeetingSnapshot: View { var body: some View { Card(title: \"b\", compact: true) } }\n",
  });
  assert.deepEqual(surfaceCandidates(root).renderDrift, []);
});

test("renderDrift reads Swift initializers, trailing closures and same-name private views", (t) => {
  const root = fixture(t, {
    "Sources/App/Card.swift": [
      "struct Card<Content: View>: View {",
      "    init(_ title: String, tint: Color? = nil, @ViewBuilder content: () -> Content, onClose: @escaping () -> Void = {}) {}",
      "}",
      "private struct Row: View { var note: String? }",
      "func list() { Row(note: \"a, b) {\"); Card(\"One\", tint: .red) { Text(\"x\") } onClose: { stop() } }",
    ].join("\n"),
    "Sources/App/Other.swift": "private struct Row: View { var note: String? }\nfunc other() { Row() }\n",
    "Tests/AppTests/CardTests.swift": "func draw() { Card(\"One\", tint: .red) { Text(\"x\") }; Row() }\n",
  });
  assert.deepEqual(surfaceCandidates(root).renderDrift, [
    { component: "Card", parameter: "onClose", kind: "omitted-in-tests", definedIn: "Sources/App/Card.swift", testSites: ["Tests/AppTests/CardTests.swift:1"] },
  ]);
});

test("renderDrift compares JSX props and treats a spread as unknown", (t) => {
  const root = fixture(t, {
    "src/Panel.tsx": [
      "interface Props { title: string; theme?: string; onOpen?: () => void; fetcher?: Fetcher }",
      "export function Panel({ title, theme = \"light\", onOpen, fetcher }: Props) { return <p>{title}</p>; }",
    ].join("\n"),
    "src/App.tsx": "import { Panel } from \"./Panel\";\nexport const App = () => <Panel title=\"a > b\" theme={theme} onOpen={() => go()} />;\n",
    "src/Panel.test.tsx": [
      "test(\"draws\", () => {",
      "  render(<Panel title=\"x\" theme={undefined} onOpen={open} fetcher={fake} />);",
      "  render(<Panel title=\"x\" {...props} />);",
      "});",
    ].join("\n"),
  });
  assert.deepEqual(surfaceCandidates(root).renderDrift, [
    { component: "Panel", parameter: "fetcher", kind: "only-in-tests", definedIn: "src/Panel.tsx", testSites: ["src/Panel.test.tsx:2"] },
    { component: "Panel", parameter: "theme", kind: "omitted-in-tests", definedIn: "src/Panel.tsx", testSites: ["src/Panel.test.tsx:2"] },
  ]);
});

test("testOnlySeams reads Swift members and skips names a framework or protocol calls", (t) => {
  const root = fixture(t, {
    "Package.swift": "let package = Package(name: \"Demo\")\n",
    "Sources/Core/Store.swift": [
      "public protocol Clock { func now() -> Int }",
      "public final class Store: Clock {",
      "    public func now() -> Int { 1 }",
      "    /* flushForTests() /* nested */ flushForTests() */",
      "    public func flushForTests() { let quietLocal = 1; print(#\"flushForTests() \"quoted\"\"#, \"\"\"",
      "        flushForTests()",
      "        \"\"\") }",
      "    public func used() -> String { \"count \\(interpolated(\"a\"))\" }",
      "    public func interpolated(_ key: String) -> Int { 2 }",
      "    @objc func tapped() {}",
      "    override func close() {}",
      "    private func hidden() {}",
      "    public var title = \"\"",
      "    struct Payload: Codable { let wireName: String; enum CodingKeys: String, CodingKey { case wireName } }",
      "}",
      "extension Store: NSWindowDelegate { func windowWillClose(_ note: Notification) {} }",
      "enum TestClock {}",
    ].join("\n"),
    "Sources/Core/Main.swift": "@main struct Demo { static func main() { print(Store().used()) } }\n",
    "Tests/CoreTests/StoreTests.swift": "@Test func store() { let title = 1; s.flushForTests(); s.now(); s.interpolated(\"b\"); s.tapped(); s.close(); s.hidden(); s.windowWillClose(n); p.wireName; quietLocal; TestClock.self }\n",
  });
  assert.deepEqual(surfaceCandidates(root).testOnlySeams, [
    { symbol: "flushForTests", definedIn: "Sources/Core/Store.swift", nonTestCallers: 0, samePkgTestCallers: 1, otherPkgTestCallers: 0 },
    { symbol: "TestClock", definedIn: "Sources/Core/Store.swift", nonTestCallers: 0, samePkgTestCallers: 1, otherPkgTestCallers: 0 },
  ]);
});

test("renderDrift matches Swift calls through generics, closures and helpers", (t) => {
  for (const [members, app, draw, want] of [
    ["init(map: Dictionary<String, Int> = [:], late: Int? = nil) {}", "V(map: m, late: 1)", "V(map: Dictionary<String, Array<Int>>())", ["late"]],
    ["init(_: Int, late: Int? = nil) {}", "V(1, late: 1)", "V(1)", ["late"]],
    ["var late: Int?; @ViewBuilder let content: Content", "V(late: 1) { a }", "V { a }", ["late"]],
    ["var first: (() -> Void)?; var title = \"\"; var late: (() -> Void)?", "V(title: a) { b() }", "V(title: a)", ["late"]],
    ["let one: () -> Void; let two: () -> Void; var late: (() -> Void)?", "V { a() } two: { b() } late: { c() }", "V { a() } two: { b() }", ["late"]],
    ["var late: Int? { didSet { a() } }", "V(late: 1)", "V()", ["late"]],
    ["var late: Int?", "V(late: 1)", "func draw(late: Int? = nil, done: () -> Void = {}) { V(late: late) }", ["late"]],
    ["var late: Int?", "V(late: 1)", "func draw(late: Int? = nil) { guard let late else { return }; V(late: late) }", []],
    ["var late: Int?", "V(late: 1)", "func draw(late: Int? = nil) { if let late { V(late: late) } }", []],
    ["var late: Int?", "V(late: 1)", "func draw(late: Int? = nil) { let late = late ?? 3; V(late: late) }", []],
    ["var late: Int?", "V(late: 1)", "func draw(late: Int? = nil) { late.map { late in V(late: late) } }", []],
    ["@State private var a = 1; static var b = 1; let c = 1; var d: Int { 1 }; @Binding var late: Int?", "V(late: $x) // V()", "V(late: $x); print(\"V()\")", []],
  ]) {
    const root = fixture(t, { "Sources/V.swift": `struct V<Content: View>: View { ${members} }\n`, "Sources/App.swift": `func open() { ${app}\n}\n`, "Sources/Snapshots.swift": `func render() { ${draw} }\n` });
    assert.deepEqual(surfaceCandidates(root).renderDrift.map(({ parameter }) => parameter), want, members);
  }
});

test("renderDrift matches JSX calls through type arguments, wrappers and JSX text", (t) => {
  const plain = "export function V({ a, late }: P) { return null; }";
  for (const [component, app, want] of [
    [plain, "<V<(x: X) => Y> a=\"1\" late=\"2\" />", ["late"]],
    ["export const V: React.FC<P> = ({ a, late }) => null;", "<V a=\"1\" late=\"2\" />", ["late"]],
    ["export const V = forwardRef<HTMLElement, P>(({ a, late }, ref) => null);", "<V a=\"1\" late=\"2\" />", ["late"]],
    ["function V({ a, late }: P) { return null; }\nexport default memo(V);", "<V a=\"1\" late=\"2\" />", ["late"]],
    [plain, "<p>Don't</p><V a=\"1\" late=\"2\" /><p>can't</p>", ["late"]],
    [plain, "<p>https://a.b</p><V a=\"1\" late=\"2\" />", ["late"]],
    [plain, "<V a=\"1\n 2\" late=\"3\" />", ["late"]],
    [plain, "<V a=\"1\" {...rest} />", []],
  ]) {
    const root = fixture(t, { "src/V.tsx": `interface P { a: string; late?: string }\n${component}\n`, "src/App.tsx": `export const App = () => <div>${app}</div>;\n`, "src/V.test.tsx": "test(\"draws\", () => { render(<V a=\"1\" />); });\n" });
    assert.deepEqual(surfaceCandidates(root).renderDrift.map(({ parameter }) => parameter), want, `${component} ${app}`);
  }
});

test("renderDrift skips a component a file imports from an outside package", (t) => {
  for (const [from, want] of [["@heroui/react", []], ["../Button", ["tone"]], ["@/Button", ["tone"]], ["@demo/ui/button", ["tone"]], ["#ui", ["tone"]]]) {
    const root = fixture(t, {
      "package.json": "{ \"name\": \"@demo/ui\" }",
      "tsconfig.json": "{ \"compilerOptions\": { /* app */ \"paths\": { \"@/*\": [\"./src/*\"], } } }",
      "src/Button.tsx": "export function Button({ tone }: { tone?: string }) { return null; }\n",
      "src/App.tsx": "import { Button } from \"./Button\";\nexport const App = () => <Button tone=\"a\" />;\n",
      "src/P.test.tsx": `import {\n  Plain as Other,\n  Button,\n} from "${from}";\ntest("draws", () => { render(<Button />); });\n`,
    });
    assert.deepEqual(surfaceCandidates(root).renderDrift.map(({ parameter }) => parameter), want, from);
  }
});

test("stories count as test code for renderDrift and as callers for testOnlySeams", (t) => {
  const root = fixture(t, {
    "src/V.tsx": "export function V({ late }: { late?: string }) { return null; }\nexport const sample = 1;\n",
    "src/App.tsx": "import { V } from \"./V\";\nexport const App = () => <V late=\"a\" />;\n",
    "src/V.stories.tsx": "import { V, sample } from \"./V\";\nexport const Idle = () => <V key={sample} />;\n",
    "src/V.test.tsx": "test(\"draws\", () => { render(<V />); use(sample); });\n",
  });
  const report = surfaceCandidates(root);
  assert.deepEqual(report.renderDrift.map(({ parameter, testSites }) => [parameter, testSites]), [["late", ["src/V.stories.tsx:2", "src/V.test.tsx:1"]]]);
  assert.deepEqual(report.testOnlySeams, []);
});

test("testOnlySeams counts callers inside snapshot types and properties of delegates", (t) => {
  const root = fixture(t, {
    "Sources/Panel.swift": "struct Panel: View { var body: some View { a } }\nfunc open() { Panel() }\nfinal class Controller: NSObject, NSWindowDelegate {\n    var isWatching: Bool { true }\n    func resetForTests() {}\n    func windowWillClose(_ note: Notification) {}\n}\nfunc drawForTests() {}\nfunc start() { Controller() }\n",
    "Sources/Menu.swift": "extension Controller { func menuDidClose(_ menu: NSMenu) {}; func setMenuDelayForTests() {} }\n",
    "Sources/Conformance.swift": "extension Controller: NSMenuDelegate {}\n",
    "Sources/Snapshots.swift": "enum PanelSnapshot { static func render() { Panel(); drawForTests(); c.isWatching; c.windowWillClose(n); c.menuDidClose(m); c.setMenuDelayForTests() } }\n",
  });
  assert.deepEqual(surfaceCandidates(root).testOnlySeams.map(({ symbol }) => symbol), ["setMenuDelayForTests", "isWatching", "drawForTests"]);
});

test("--fail-on gates on listed keys and --allow rejects exceptions that match nothing", (t) => {
  const root = fixture(t, {
    ...WINDOW_APP,
    "Sources/App/Main.swift": "func open() { PanelView(coordinator: live, workspace: window) }\nfunc resetForTests() {}\n",
    "Tests/AppTests/ViewTests.swift": "func render() { PanelView(coordinator: live); resetForTests() }\n",
  });
  const run = (...args) => spawnSync(process.execPath, [CLI, "--root", root, ...args], { encoding: "utf8" });
  assert.equal(run().status, 0);
  assert.equal(run("--fail-on", "assertionFreeTests").status, 0);
  const failed = run("--fail-on", "assertionFreeTests,renderDrift");
  assert.equal(failed.status, 1);
  assert.match(failed.stdout, /PanelView\.workspace omitted-in-tests in Sources\/App\/PanelView\.swift: Tests\/AppTests\/ViewTests\.swift:1/);
  assert.equal(run("--fail-on", "renderDrift,testOnlySeams", "--allow", "PanelView.workspace").status, 1);
  assert.equal(run("--fail-on", "renderDrift,testOnlySeams", "--allow", "PanelView.workspace", "--allow", "resetForTests").status, 0);
  const stale = run("--fail-on", "renderDrift", "--allow", "PanelView.gone");
  assert.equal(stale.status, 2);
  assert.match(stale.stderr, /--allow matches nothing: PanelView\.gone/);
  const unknown = run("--fail-on", "renderDrfit");
  assert.equal(unknown.status, 2);
  assert.match(unknown.stderr, /Invalid --fail-on "renderDrfit"/);
});
