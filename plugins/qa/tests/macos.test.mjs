import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile, writeFile, rm, mkdir} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {macos, assertSwiftTests} from '../scripts/macos.mjs';
import {command, Blocked} from '../scripts/process.mjs';

const cli = new URL('../scripts/macos.mjs', import.meta.url).pathname;
const qaCLI = new URL('../scripts/qa.mjs', import.meta.url).pathname;
const sourceSHA256 = 'a'.repeat(64);

test('macOS protocol preserves argv and classifies blocked, failed and malformed replies', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'qa-macos-protocol-'));
  try {
    const driver = path.join(root, 'driver with spaces');
    // This process is a protocol peer, never a substitute for live native acceptance.
    await writeFile(driver, `#!/usr/bin/env node
let input = ''
for await (const chunk of process.stdin) input += chunk
const request = JSON.parse(input)
if (request.params.target === 'malformed') { console.log('not json') }
else if (request.params.target === 'blocked') { console.log(JSON.stringify({protocol: 1, status: 'blocked', reason: 'GUI unavailable'})); process.exitCode = 2 }
else if (request.params.target === 'failed') { console.log(JSON.stringify({protocol: 1, status: 'error', reason: 'Frozen bundle changed'})); process.exitCode = 1 }
else if (request.params.target === 'version') { console.log(JSON.stringify({protocol: 2, status: 'ok', data: {}})) }
else console.log(JSON.stringify({protocol: 1, status: 'ok', data: request.operation === 'identity' ? {bundleID: request.contract.bundleID, binarySHA256: '${'b'.repeat(64)}', cdHash: '${'c'.repeat(40)}'} : request.params}))
`, {mode: 0o700});
    const contract = {appPath: '/tmp/Example.app', bundleID: 'com.example.qa', targets: {}};
    const observer = await macos({driver, contract});
    contract.frozen = await observer.freeze(sourceSHA256);
    assert.equal(contract.frozen.projectSourceSHA256, sourceSHA256);
    assert.match(contract.frozen.driverSHA256, /^[a-f0-9]{64}$/);
    assert.match(contract.frozen.driverSourceSHA256, /^[a-f0-9]{64}$/);
    const contractFile = path.join(root, 'contract.json');
    await writeFile(contractFile, JSON.stringify(contract));
    const params = {target: 'owned list', output: '/tmp/a $(never-execute).png'};
    const ok = await command(process.execPath, [cli, 'call', 'snapshot', '--driver', driver, '--contract', contractFile, '--params', JSON.stringify(params)]);
    assert.equal(ok.code, 0, ok.stderr);
    assert.deepEqual(JSON.parse(ok.stdout), params, 'JSON crosses stdin without shell expansion');
    for (const [target, code, reason] of [['blocked', 2, /GUI unavailable/], ['failed', 1, /Frozen bundle changed/], ['malformed', 1, /one JSON reply/], ['version', 1, /Unsupported macOS protocol/]]) {
      const result = await command(process.execPath, [cli, 'call', 'snapshot', '--driver', driver, '--contract', contractFile, '--params', JSON.stringify({target})]);
      assert.equal(result.code, code, result.stderr);
      assert.match(result.stderr, reason);
    }
    await assert.rejects(observer.call('drag', {target: 'owned list'}), Blocked);
    const manual = await macos({driver, contract, mode: 'manual-live'});
    assert.deepEqual(await manual.call('drag', params), params);
    const fixture = await macos({driver, contract, mode: 'fixture'});
    assert.deepEqual(await fixture.call('click', params), params);
    assert.deepEqual(await fixture.call('click', {...params, allowBackground: true}), {...params, allowBackground: true});
    await writeFile(driver, '\n', {flag: 'a'});
    await assert.rejects(manual.call('snapshot', params), /Driver changed/);
  } finally { await rm(root, {recursive: true, force: true}); }
});

test('macOS runner reports blocked prerequisites without opening a browser or counting dispatch as an assertion', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'qa-macos-runner-'));
  try {
    await mkdir(path.join(root, '.agents/qa'), {recursive: true});
    const driver = path.join(root, 'driver');
    await writeFile(driver, `#!/usr/bin/env node
for await (const chunk of process.stdin) {}
console.log(JSON.stringify({protocol: 1, status: 'blocked', reason: 'Harness AX access missing'}))
process.exitCode = 2
`, {mode: 0o700});
    await writeFile(path.join(root, '.agents/qa/config.json'), JSON.stringify({name: 'macos-contract'}));
    await writeFile(path.join(root, '.agents/qa/suite.mjs'), `export const cases = [
{id:'native.preflight',surface:'macos',async run(qa) { const mac = await qa.macos({driver:${JSON.stringify(driver)},contract:{targets:{}}}); await mac.call('preflight') }},
{id:'native.dispatch-only',surface:'macos',async run(qa) { await qa.command(process.execPath,['-e','process.exit(0)']) }},
{id:'native.owner-result',surface:'macos',async run(qa) { qa.evidence('swift',qa.swiftTests({code:0,stdout:'Test run with 1 test passed'})) }}
]`);
    const output = path.join(root, 'results');
    const run = await command(process.execPath, [qaCLI, 'run', '--root', root, '--output', output], {env: {...process.env, QA_STATE_DIR: path.join(root, 'private')}});
    assert.equal(run.code, 1, run.stdout);
    const report = JSON.parse(await readFile(path.join(output, 'report.json'), 'utf8'));
    assert.deepEqual(report.results.map(({status}) => status), ['blocked', 'fail', 'pass']);
    assert.deepEqual(report.results[2].evidence.swift, {passed: 1, skipped: 0});
    assert.match(report.results[0].reason, /Harness AX access missing/);
    assert.match(report.results[1].reason, /explicit outcome assertion/);
  } finally { await rm(root, {recursive: true, force: true}); }
});

test('Swift owner evidence rejects adapter success, skipped tests, failure and missing app self-test', () => {
  const result = {code: 0, signal: null, stdout: '\u001b[32mTest run with 72 tests in 1 suite passed after 1 second.\u001b[0m\n{\n  "passed": true\n}\n'};
  assert.deepEqual(assertSwiftTests(assert, result, {selfTest: true}), {passed: 72, skipped: 0, selfTest: true});
  const noisy = {code: 0, signal: null, stdout: 'Test test_skipped_frame_recovery() passed\n{\n  not valid json\n}\n' + result.stdout};
  assert.deepEqual(assertSwiftTests(assert, noisy, {selfTest: true}), {passed: 72, skipped: 0, selfTest: true});
  for (const [change, reason] of [
    [{stdout: '9 adapter tests passed'}, /Swift Testing reported/],
    [{stdout: 'Test run with 0 tests passed'}, /actually ran/],
    [{stdout: result.stdout + 'Test missingDevice skipped'}, /skipped coverage/],
    [{stdout: 'Test run with 72 tests failed'}, /Every native test run passed/],
    [{code: 1}, /completed successfully/],
    [{stdout: 'Test run with 72 tests passed'}, /App self-test/],
    [{stdout: 'Test run with 72 tests passed\n{\n  "passed": false\n}\n'}, /App self-test/],
    [{stderr: '2026-12-16 12:00:00.000 Alim[1:1] Invalid message sent to event "NSEvent: type=LMouseDown"', stdout: result.stdout}, /AppKit or ObjC exceptions/],
    [{stderr: '*** Terminating app due to uncaught exception \'NSInternalInconsistencyException\'', stdout: result.stdout}, /AppKit or ObjC exceptions/],
  ]) assert.throws(() => assertSwiftTests(assert, {...result, ...change}, {selfTest: true}), reason);
});

if (process.platform !== 'darwin') test('native test CLI blocks on Linux before executing the project script', async () => {
  const result = await command(process.execPath, [cli, 'test', '--script', '/does-not-exist']);
  assert.equal(result.code, 2);
  assert.match(result.stderr, /require a macOS runner/);
});

test('Swift failure diagnostics stay visible ahead of trailing swift-frontend dumps', () => {
  const compilerDump = `Command line: /usr/bin/swift-frontend -frontend -c ${'-I /path/to/mod '.repeat(350)} -Xcc -DTARGET`;
  const compileStderr = [
    '/tmp/Tests/OpenScribeCoreTests.swift:2601:20: error: recursive expansion of macro \'require\'',
    '  let row = try #require(try decoder.decode(Row.self, from: #require(data)))',
    '                   ^~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
    '/tmp/Tests/OpenScribeCoreTests.swift:2601:24: note: in expansion of macro \'require\'',
    compilerDump,
  ].join('\n');
  assert.throws(
    () => assertSwiftTests(assert, {code: 1, stderr: compileStderr, stdout: ''}),
    err => /recursive expansion of macro 'require'/.test(err.message) && !err.message.includes('-Xcc -DTARGET'),
  );

  const testFailureOut = [
    '✘ Test "decodeRow()" recorded an issue at OpenScribeCoreTests.swift:120:5: Expectation failed: (actual == expected)',
    '  ↳ actual: "old"',
    ...Array.from({length: 120}, (_, i) => `trailing noise line ${i} ${'x'.repeat(30)}`),
  ].join('\n');
  assert.throws(
    () => assertSwiftTests(assert, {code: 1, stderr: '', stdout: testFailureOut}),
    /Expectation failed: \(actual == expected\)/,
  );

  const passingWithFailedName = Array.from(
    {length: 60},
    (_, i) => `✔ Test "request ${i} failed returns error" passed after 0.001 seconds.`,
  );
  const shadowedFailureOut = [
    ...passingWithFailedName,
    '✘ Test "decodeRow()" recorded an issue at OpenScribeCoreTests.swift:120:5: Expectation failed: (actual == expected)',
    '  ↳ actual: "old"',
    '✘ Test run with 61 tests failed after 0.1 seconds.',
  ].join('\n');
  assert.throws(
    () => assertSwiftTests(assert, {code: 1, stderr: '', stdout: shadowedFailureOut}),
    err =>
      err.message.includes('Expectation failed: (actual == expected)') &&
      !err.message.includes('request 0 failed returns error'),
  );

  assert.throws(
    () => assertSwiftTests(assert, {code: 1, stderr: 'plain trailing failure detail', stdout: ''}),
    /plain trailing failure detail/,
  );

  const exceptionStderr = [
    '2026-12-16 12:00:00.000 Alim[1:1] *** Terminating app due to uncaught exception \'NSInternalInconsistencyException\', reason: \'Invalid message sent to event\'',
    ...Array.from({length: 120}, (_, i) => `trailing noise line ${i} ${'x'.repeat(30)}`),
  ].join('\n');
  assert.throws(
    () => assertSwiftTests(assert, {code: 1, stderr: exceptionStderr, stdout: ''}),
    /NSInternalInconsistencyException/,
  );
});
