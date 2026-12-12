import {test} from 'node:test';
import {createServer} from 'node:http';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, readFile, rm} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {setup, discover} from '../scripts/setup.mjs';
import {command, resolveBrowserExecutable, resolveExtensionPath} from '../scripts/runtime.mjs';
import {sqliteQuery} from '../scripts/native.mjs';

test('setup detects components, keeps project edits and reports blocked coverage', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'qa-setup-contract-'));
  const backend = await mkdtemp(path.join(tmpdir(), 'qa-related-backend-'));
  try {
    await writeFile(path.join(root, 'package.json'), JSON.stringify({dependencies: {next: '1'}, scripts: {build: 'next build'}}));
    await writeFile(path.join(root, 'Package.swift'), 'import PackageDescription\nlet package = Package(name: "Example", platforms: [.macOS(.v14)])\n');
    // The extension sits in a nested repository, which Git lists as one entry yet still counts as project evidence.
    await mkdir(path.join(root, 'extension'));
    await command('git', ['init', '-q'], {cwd: path.join(root, 'extension')});
    await writeFile(path.join(root, 'extension/manifest.json'), JSON.stringify({manifest_version: 3, version: '1', content_scripts: [{matches: ['https://example.test/*']}]}));
    await writeFile(path.join(root, 'photo.js'), "box.addEventListener('touchmove', event => event.preventDefault(), {passive: false});\n");
    await writeFile(path.join(root, 'panes.css'), '.log { overflow-y: auto }');
    await writeFile(path.join(root, 'call.js'), "await navigator.mediaDevices.getUserMedia({audio: true});\n");
    await writeFile(path.join(root, 'player.jsx'), "export function Stage() { return <video src='/demo.mp4' />; }\n");
    await command('git', ['init', '-q'], {cwd: root});
    await writeFile(path.join(root, '.gitignore'), 'analysis/\n');
    await mkdir(path.join(root, 'analysis'));
    await writeFile(path.join(root, 'analysis/checkout.js'), "import Stripe from 'stripe';\n");
    await writeFile(path.join(backend, 'go.mod'), 'module example\nrequire github.com/pocketbase/pocketbase v0.1.0\n');
    const first = await setup(root, {baseUrl: 'https://example.test', related: [path.relative(root, backend)]});
    assert.deepEqual(new Set(first.inventory.components.map(item => item.kind)), new Set(['website', 'extension', 'macos']));
    const nativeGap = JSON.parse(await readFile(path.join(root, '.agents/qa/config.json'), 'utf8')).coverageGaps;
    assert.ok(nativeGap.some(gap => gap.includes('native owner tests on macOS CI')), 'Native setup keeps the owner-test CI gap explicit');
    assert.equal(first.inventory.capabilities.touch, 'photo.js', 'Touch handlers need a gesture journey');
    assert.equal(first.inventory.capabilities.scroll, 'panes.css');
    assert.equal(first.inventory.capabilities.voice, 'call.js', 'Microphone use needs a voice journey');
    assert.equal(first.inventory.capabilities.video, 'player.jsx', 'Video elements need a playback stability journey');
    assert.equal(first.inventory.capabilities.payments, undefined, 'Gitignored folders are not project evidence');
    await writeFile(path.join(root, 'view.tsx'), '<div className="overflow-y-auto" />');
    assert.equal((await discover(root)).capabilities.scroll, 'view.tsx');
    const suite = path.join(root, '.agents/qa/suite.mjs');
    assert.equal((await command(process.execPath, ['--check', suite])).code, 0, 'Generated suite is not executable JavaScript');
    const relatedRun = await command(process.execPath, [new URL('../scripts/qa.mjs', import.meta.url).pathname, 'run', '--root', root, '--filter', 'backend', '--output', path.join(root, 'related-results')], {env: {...process.env, QA_STATE_DIR: path.join(root, 'private')}});
    assert.equal(relatedRun.code, 2, 'An unconfigured related backend must report blocked coverage');
    const relatedReport = JSON.parse(await readFile(path.join(root, 'related-results/report.json'), 'utf8'));
    assert.equal(relatedReport.results[0].id, 'backend.unconfigured');
    const specialized = `export const cases=[{id:'missing-session',surface:'provider',async run(qa){throw new qa.Blocked('Login required')}},{id:'empty-test',surface:'backend',async run(){}}];`;
    await writeFile(suite, specialized);
    assert.deepEqual((await setup(root)).created, []);
    assert.equal(await readFile(suite, 'utf8'), specialized);
    const result = await command(process.execPath, [new URL('../scripts/qa.mjs', import.meta.url).pathname, 'run', '--verification', '--root', root, '--output', path.join(root, 'results')], {env: {...process.env, QA_STATE_DIR: path.join(root, 'private')}});
    assert.equal(result.code, 1);
    assert.match(result.stdout, /^verification: missing-session blocked, empty-test fail$/m);
    const report = JSON.parse(await readFile(path.join(root, 'results/report.json'), 'utf8'));
    assert.equal(report.counts.pass, 0);
    assert.equal(report.counts.blocked, 1);
    assert.equal(report.counts.fail, 1);
    assert.equal(report.telemetry.deliveryVerified, false);
  } finally { await rm(root, {recursive: true, force: true}); await rm(backend, {recursive: true, force: true}); }
});

test('database assertions read actual SQLite state and cannot write it', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'qa-db-contract-'));
  try {
    const db = path.join(root, 'test.db');
    assert.equal((await command('sqlite3', [db, 'create table votes(app text); insert into votes values ("android");'])).code, 0);
    assert.deepEqual(await sqliteQuery(db, 'select app from votes'), [{app: 'android'}]);
    await assert.rejects(sqliteQuery(db, 'delete from votes'));
    assert.deepEqual(await sqliteQuery(db, 'select count(*) as total from votes'), [{total: 1}]);
  } finally { await rm(root, {recursive: true, force: true}); }
});

test('run selects the requested HTTP target without rewriting project settings', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'qa-target-contract-'));
  const hits = [0, 0];
  const servers = ['configured', 'candidate'].map((name, index) => createServer((request, response) => {
    hits[index]++;
    response.end(name);
  }));
  try {
    await Promise.all(servers.map(server => new Promise(resolve => server.listen(0, '127.0.0.1', resolve))));
    const urls = servers.map(server => 'http://127.0.0.1:' + server.address().port);
    await setup(root, {baseUrl: urls[0]});
    const configPath = path.join(root, '.agents/qa/config.json');
    const config = await readFile(configPath, 'utf8');
    await writeFile(path.join(root, '.agents/qa/suite.mjs'), `export const cases=[{id:'target',surface:'website',async run(qa){qa.assert.equal(await (await qa.http(qa.config.baseUrl)).text(),process.env.QA_EXPECTED_TARGET,'Request reached the wrong target')}}];`);
    const reports = [];
    for (const [index, name] of ['configured', 'candidate'].entries()) {
      const output = path.join(root, name);
      const result = await command(process.execPath, [new URL('../scripts/qa.mjs', import.meta.url).pathname, 'run', '--root', root, '--output', output, ...(index ? ['--base-url', urls[index]] : [])], {env: {...process.env, QA_STATE_DIR: path.join(root, 'private'), QA_EXPECTED_TARGET: name}});
      assert.equal(result.code, 0, result.stdout);
      reports.push(JSON.parse(await readFile(path.join(output, 'report.json'), 'utf8')));
    }
    assert.deepEqual(hits, [1, 1], 'Each run must reach only its selected server');
    assert.deepEqual(reports.map(report => report.baseUrl), urls);
    assert.equal(await readFile(configPath, 'utf8'), config);
  } finally {
    await Promise.all(servers.map(server => new Promise(resolve => server.close(resolve))));
    await rm(root, {recursive: true, force: true});
  }
});

test('failures report compared values, suite lines and call logs', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'qa-failure-contract-'));
  try {
    await writeFile(path.join(root, 'helpers.mjs'), "export const status = (qa, actual) => qa.assert.equal(actual, 200, 'The session is accepted');\n");
    await mkdir(path.join(root, '.agents/qa'), {recursive: true});
    await writeFile(path.join(root, '.agents/qa/config.json'), JSON.stringify({name: 'failure-contract'}));
    await writeFile(path.join(root, '.agents/qa/suite.mjs'), [
      "import {status} from '../../helpers.mjs';",
      'export const cases = [',
      "  {id: 'custom', surface: 'backend', async run(qa) { status(qa, 401) }},",
      "  {id: 'generated', surface: 'backend', async run(qa) { qa.assert.deepEqual({rows: 1}, {rows: 2}) }},",
      "  {id: 'timeout', surface: 'website', async run() { const error = new Error('locator.waitFor: Timeout 20ms exceeded.\\nCall log:\\n\\u001b[2m  - waiting for getByText(\"Saved\")\\u001b[22m\\n'); error.name = 'TimeoutError'; throw error }},",
      "  {id: 'request', surface: 'backend', async run() { throw new Error('apiRequestContext.delete: Timeout 500ms exceeded at https://example.test/api/auth?code=private-code\\nCall log:\\n  - → DELETE https://example.test/api/auth?code=private-code\\n    - cookie: pb_auth=private-token\\n    - x-api-key: private-token\\n  - ← 401 Unauthorized\\n') }},",
      "  {id: 'fill', surface: 'website', async run(qa) { const password = await qa.secret('QA_FIXTURE_PASSWORD'); throw new Error('locator.fill: Timeout 20ms exceeded.\\nCall log:\\n  - fill(\"' + password + '\")\\n') }},",
      "  {id: 'long', surface: 'backend', async run(qa) { qa.assert.equal('ab' + await qa.secret('QA_FIXTURE_PASSWORD'), 'zz') }},",
      '];',
    ].join('\n'));
    const result = await command(process.execPath, [new URL('../scripts/qa.mjs', import.meta.url).pathname, 'run', '--root', root, '--output', path.join(root, 'results')], {env: {...process.env, QA_STATE_DIR: path.join(root, 'private'), QA_FIXTURE_PASSWORD: 'private-password' + 'x'.repeat(120)}});
    assert.equal(result.code, 1);
    const report = await readFile(path.join(root, 'results/report.json'), 'utf8');
    const [custom, generated, timeout, request, fill] = JSON.parse(report).results;
    assert.equal(custom.reason, 'AssertionError: The session is accepted (actual 401, expected 200)');
    assert.deepEqual(custom.at, ['helpers.mjs:1', '.agents/qa/suite.mjs:3'], 'Helper frames lead to the calling case');
    assert.equal(generated.reason, 'AssertionError: Expected values to be strictly deep-equal: (actual { rows: 1 }, expected { rows: 2 })');
    assert.equal(generated.detail, undefined, 'The compared values replace the generated diff');
    assert.deepEqual(timeout.detail, ['Call log:', '- waiting for getByText("Saved")'], 'Call logs keep their steps without terminal colors');
    assert.equal(request.reason, 'Error: apiRequestContext.delete: Timeout 500ms exceeded at https://example.test/api/auth');
    assert.deepEqual(request.detail, ['Call log:', '- → DELETE https://example.test/api/auth', '- ← 401 Unauthorized'], 'Request call logs keep the steps without headers or queries');
    assert.deepEqual(fill.detail, ['Call log:', '- fill("[hidden]")'], 'Typed credentials are hidden');
    assert.ok(!/private-(token|code|password)/.test(result.stdout + report), 'Credentials never reach the console or the report');
    assert.match(result.stdout, /^FAIL custom: AssertionError: The session is accepted \(actual 401, expected 200\)\n {2}at helpers\.mjs:1\n {2}at \.agents\/qa\/suite\.mjs:3$/m, 'Console output carries the cause for wrappers that delete the report');
  } finally { await rm(root, {recursive: true, force: true}); }
});

test('repeated filters select their cases and a filter that matches none stops the run', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'qa-filter-contract-'));
  try {
    await mkdir(path.join(root, '.agents/qa'), {recursive: true});
    await writeFile(path.join(root, '.agents/qa/config.json'), JSON.stringify({name: 'filter-contract', extension: 'dist'}));
    await writeFile(path.join(root, '.agents/qa/suite.mjs'), `export const cases = ['auth.login', 'auth.logout', 'pages.home', 'pages.about'].map(id => ({id, surface: 'backend', async run(qa) { qa.assert.ok(id) }}));`);
    const run = (...filters) => command(process.execPath, [new URL('../scripts/qa.mjs', import.meta.url).pathname, 'run', '--root', root, '--output', path.join(root, 'results'), ...filters.flatMap(filter => ['--filter', filter])], {env: {...process.env, QA_STATE_DIR: path.join(root, 'private')}});
    assert.equal((await run('auth', 'pages.home')).code, 0, 'Cases that never open the browser run without an extension build');
    assert.deepEqual(JSON.parse(await readFile(path.join(root, 'results/report.json'), 'utf8')).selected, ['auth.login', 'auth.logout', 'pages.home']);
    const noBrowser = await command(process.execPath, [new URL('../scripts/qa.mjs', import.meta.url).pathname, 'run', '--root', root, '--browser', 'webkit'], {env: {...process.env, QA_STATE_DIR: path.join(root, 'private')}});
    assert.equal(noBrowser.code, 2);
    assert.match(noBrowser.stdout, /BLOCKED browser.webkit: No selected case opened/);
    const missing = await run('auth', 'page.home', 'checkout');
    assert.equal(missing.code, 1);
    assert.match(missing.stderr, /No QA case matches --filter page\.home, checkout/);
  } finally { await rm(root, {recursive: true, force: true}); }
});

test('discover loads only trusted suites and reports declared labels as candidate gaps', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'qa-discover-gap-'));
  try {
    await writeFile(path.join(root, 'server.js'), [
      "app.get('/.well-known/oauth-protected-resource', handler);",
      "app.get('/oauth/authorize', auth);",
      "app.get('/gmail.readonly', mail);",
      "app.get('/calendar.events', cal);",
    ].join('\n'));
    await mkdir(path.join(root, '.agents/qa'), {recursive: true});
    const missing = await discover(root, {loadSuite: true});
    assert.equal(missing.suite.status, 'missing');
    assert.equal(missing.suite.candidateGaps, null);
    await writeFile(path.join(root, '.agents/qa/imported.mjs'), "export const imported = ['calendar'].map(surface => ({id: surface + '.sync', surface}));\n");
    await writeFile(path.join(root, '.agents/qa/suite.mjs'), [
      "import {writeFileSync} from 'node:fs';",
      "import {imported} from './imported.mjs';",
      `writeFileSync(${JSON.stringify(path.join(root, 'loaded'))}, 'yes');`,
      'export const cases = [',
      `  {id: 'mcp.discovery', surface: 'backend/mcp', capabilities: ['oauth'], async run() { writeFileSync(${JSON.stringify(path.join(root, 'ran'))}, 'yes'); }},`,
      "  {id: 'email.unconfigured', surface: 'email', async run(qa) { throw new qa.Blocked('pending'); }},",
      '  ...imported,',
      '];',
    ].join('\n'));
    const cli = new URL('../scripts/qa.mjs', import.meta.url).pathname;
    const unloadedRun = await command(process.execPath, [cli, 'discover', '--root', root]);
    assert.equal(unloadedRun.code, 0, unloadedRun.stderr);
    const unloaded = JSON.parse(unloadedRun.stdout);
    assert.equal(unloaded.suite.status, 'not-loaded');
    assert.equal(unloaded.suite.candidateGaps, null);
    await assert.rejects(readFile(path.join(root, 'loaded')), {code: 'ENOENT'});
    const loadedRun = await command(process.execPath, [cli, 'discover', '--root', root, '--load-suite']);
    assert.equal(loadedRun.code, 0, loadedRun.stderr);
    const report = JSON.parse(loadedRun.stdout);
    assert.equal(report.capabilities.mcp, 'server.js');
    assert.equal(report.capabilities.oauth, 'server.js');
    assert.equal(report.capabilities.email, 'server.js');
    assert.equal(report.capabilities.calendar, 'server.js');
    assert.equal(report.suite.status, 'loaded');
    assert.deepEqual(report.suite.declaredSurfaces, ['backend', 'mcp', 'oauth', 'calendar']);
    assert.deepEqual(report.suite.candidateGaps, ['email']);
    assert.ok(report.suite.suggestedJourneys.some(item => item.surface === 'email'));
    await assert.rejects(readFile(path.join(root, 'ran')), {code: 'ENOENT'});
  } finally { await rm(root, {recursive: true, force: true}); }
});

test('discover reports suite import errors instead of treating them as missing suites', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'qa-discover-error-'));
  try {
    await mkdir(path.join(root, '.agents/qa'), {recursive: true});
    await writeFile(path.join(root, '.agents/qa/suite.mjs'), "import './missing.mjs'; export const cases = [];\n");
    await assert.rejects(discover(root, {loadSuite: true}), {code: 'ERR_MODULE_NOT_FOUND'});
  } finally { await rm(root, {recursive: true, force: true}); }
});

test('resolveBrowserExecutable prefers env/config overrides over automatic fallback', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'qa-browser-resolve-'));
  const previous = process.env.QA_BROWSER_EXECUTABLE;
  try {
    process.env.QA_BROWSER_EXECUTABLE = '/custom/env/chrome';
    assert.equal(await resolveBrowserExecutable({browser: {executablePath: '/custom/cfg/chrome'}}, root), '/custom/env/chrome');
    delete process.env.QA_BROWSER_EXECUTABLE;
    assert.equal(await resolveBrowserExecutable({browser: {executablePath: '/custom/cfg/chrome'}}, root), '/custom/cfg/chrome');
  } finally {
    if (previous === undefined) delete process.env.QA_BROWSER_EXECUTABLE;
    else process.env.QA_BROWSER_EXECUTABLE = previous;
    await rm(root, {recursive: true, force: true});
  }
});

test('resolveExtensionPath, doctor extension check, and --exclude/--read-only/nestedSuites metadata', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'qa-hygiene-contract-'));
  const previousExt = process.env.QA_EXTENSION_DIST;
  const cli = new URL('../scripts/qa.mjs', import.meta.url).pathname;
  try {
    delete process.env.QA_EXTENSION_DIST;
    assert.equal(resolveExtensionPath(root, {extension: 'dist'}), path.join(root, 'dist'));
    process.env.QA_EXTENSION_DIST = 'env-dist';
    assert.equal(resolveExtensionPath(root, {extension: 'dist'}), path.join(root, 'env-dist'));
    assert.equal(resolveExtensionPath(root, {extension: 'dist'}, 'cli-dist'), path.join(root, 'cli-dist'));
    delete process.env.QA_EXTENSION_DIST;

    await mkdir(path.join(root, '.agents/qa'), {recursive: true});
    await mkdir(path.join(root, 'extension/.agents/qa'), {recursive: true});
    await mkdir(path.join(root, 'apps/extension/.agents/qa'), {recursive: true});
    await mkdir(path.join(root, 'gitignored-agent/.agents/qa'), {recursive: true});
    await mkdir(path.join(root, 'node_modules/pkg/.agents/qa'), {recursive: true});
    await mkdir(path.join(root, 'ignored-sub/.agents/qa'), {recursive: true});
    await writeFile(path.join(root, '.gitignore'), 'ignored-sub/\ngitignored-agent/.agents/\n');
    await command('git', ['init', '-q'], {cwd: root});
    await writeFile(path.join(root, 'extension/.agents/qa/config.json'), JSON.stringify({name: 'top-ext'}));
    await writeFile(path.join(root, 'apps/extension/.agents/qa/config.json'), JSON.stringify({name: 'nested-ext'}));
    await writeFile(path.join(root, 'gitignored-agent/.agents/qa/config.json'), JSON.stringify({name: 'ignored-agent'}));
    await writeFile(path.join(root, 'node_modules/pkg/.agents/qa/config.json'), JSON.stringify({name: 'ignored-nm'}));
    await writeFile(path.join(root, 'ignored-sub/.agents/qa/config.json'), JSON.stringify({name: 'ignored-git'}));

    const configText = JSON.stringify({name: 'hygiene-contract', extension: 'missing-dist'});
    await writeFile(path.join(root, '.agents/qa/config.json'), configText);
    await writeFile(path.join(root, '.agents/qa/suite.mjs'), [
      'export const cases = [',
      "  {id: 'safe.read', surface: 'website', prerequisites: ['seed'], async run(qa) { qa.assert.ok(true); }},",
      "  {id: 'write.connect', surface: 'provider', mutates: true, async run(qa) { qa.assert.ok(true); }},",
      "  {id: 'safe.after-write', surface: 'provider', requires: ['write.connect'], async run(qa) { qa.assert.ok(true); }},",
      "  {id: 'skip.me', surface: 'website', async run(qa) { qa.assert.ok(true); }},",
      '];',
    ].join('\n'));

    const discovered = await discover(root, {loadSuite: true});
    assert.deepEqual(discovered.nestedSuites, ['apps/extension', 'extension']);
    assert.equal(discovered.suite.declaredCases.find(item => item.id === 'write.connect').mutates, true);
    assert.deepEqual(discovered.suite.declaredCases.find(item => item.id === 'safe.read').prerequisites, ['seed']);

    const docMissing = await command(process.execPath, [cli, 'doctor', '--root', root]);
    assert.equal(docMissing.code, 0);
    assert.match(docMissing.stdout, /^extension: missing$/m);

    await mkdir(path.join(root, 'alt-dist'), {recursive: true});
    await writeFile(path.join(root, 'alt-dist/manifest.json'), JSON.stringify({manifest_version: 3, name: 'Demo', version: '1.4.0'}));
    const docOverride = await command(process.execPath, [cli, 'doctor', '--root', root, '--extension', 'alt-dist'], {env: {...process.env, QA_EXTENSION_DIST: 'missing-env-dist'}});
    assert.equal(docOverride.code, 0);
    assert.match(docOverride.stdout, /^extension: ok \(1\.4\.0\)$/m);

    const result = await command(
      process.execPath,
      [cli, 'run', '--root', root, '--read-only', '--exclude', 'skip.me', '--extension', 'alt-dist', '--output', path.join(root, 'results')],
      {env: {...process.env, QA_STATE_DIR: path.join(root, 'private')}},
    );
    assert.equal(result.code, 2, result.stdout);
    const report = JSON.parse(await readFile(path.join(root, 'results/report.json'), 'utf8'));
    assert.deepEqual(report.selected, ['safe.read', 'safe.after-write']);
    assert.deepEqual(report.omitted, ['write.connect', 'skip.me']);
    assert.deepEqual(report.omittedDetails, [{id: 'write.connect', reason: 'mutates'}, {id: 'skip.me', reason: 'excluded'}]);
    assert.equal(report.results.find(item => item.id === 'safe.read').status, 'pass');
    const blockedDep = report.results.find(item => item.id === 'safe.after-write');
    assert.equal(blockedDep.status, 'blocked');
    assert.match(blockedDep.reason, /^Required journey did not pass: write\.connect \(omitted: write\.connect \(mutates\)\)$/);
    assert.equal(await readFile(path.join(root, '.agents/qa/config.json'), 'utf8'), configText);
  } finally {
    if (previousExt === undefined) delete process.env.QA_EXTENSION_DIST;
    else process.env.QA_EXTENSION_DIST = previousExt;
    await rm(root, {recursive: true, force: true});
  }
});
