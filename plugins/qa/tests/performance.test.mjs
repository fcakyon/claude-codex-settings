import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {gzipSync} from 'node:zlib';
import {assertPerformance, httpCost} from '../scripts/performance.mjs';
import {command} from '../scripts/runtime.mjs';

// A long meeting whose lines carry timings no screen shows, the shape that made one real app take 11 seconds to open.
const lines = Array.from({length: 400}, (_, i) => ({text: 'Line ' + i, words: Array.from({length: 12}, (_, w) => ({text: 'word', start: i * 100 + w, end: i * 100 + w + 1}))}));
const heavy = JSON.stringify(lines);
const light = JSON.stringify(lines.map(({text}) => ({text})));

async function serve(t) {
  const server = createServer((req, res) => {
    const {pathname} = new URL(req.url, 'http://localhost');
    if (pathname === '/api/heavy') return res.writeHead(200, {'content-type': 'application/json'}).end(heavy);
    if (pathname === '/api/packed') return res.writeHead(200, {'content-type': 'application/json', 'content-encoding': 'gzip'}).end(gzipSync(heavy));
    if (pathname === '/api/light') return res.writeHead(200, {'content-type': 'application/json'}).end(light);
    if (pathname === '/api/stream') return void res.writeHead(200, {'content-type': 'text/event-stream'}).write('data: 1\n\n');
    if (pathname === '/api/gone') return res.writeHead(404).end();
    res.writeHead(200, {'content-type': 'text/html'}).end(`<!doctype html><title>Meetings</title><ul></ul>
      ${['heavy', 'light', 'stream'].map(name => `<button id="${name}" onclick="open_('${name}')">${name}</button>`).join('')}
      <script>async function open_(name) {
        if (name === 'stream') { fetch('/api/stream'); name = 'light'; }
        const rows = await (await fetch('/api/' + name + '?token=private-token')).json();
        document.querySelector('ul').innerHTML = rows.map(row => '<li>' + row.text).join('');
        setTimeout(() => fetch('/api/light?later'), 100); // after the screen is ready, inside the action pause
      }</script>`);
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  return `http://127.0.0.1:${server.address().port}`;
}

test('httpCost separates wire bytes from what the reply unpacks to, so compression cannot hide unused fields', async t => {
  const base = await serve(t);
  const [raw, packed] = await Promise.all(['heavy', 'packed'].map(name => httpCost(`${base}/api/${name}`)));
  assert.equal(raw.transferKB, raw.decodedKB);
  assert.equal(packed.decodedKB, raw.decodedKB);
  assert.ok(packed.transferKB < raw.transferKB / 5);
  assert.ok(packed.ms >= packed.waitMs);
  await assert.rejects(httpCost(`${base}/api/gone`), /answered 404/);
  await assert.rejects(assertPerformance({name: 'read', budget: {decodedKB: 50}}, () => httpCost(`${base}/api/packed`)), /read: decodedKB \d+.* over 50/);
});

test('assertPerformance holds the median of native measurements to a budget and rejects one nothing measured', async () => {
  const native = () => ({openMs: [90, 100, 900], device: 'Mac'});
  const result = await assertPerformance({runs: 1, budget: {openMs: 120}}, native);
  assert.equal(result.median.openMs, 100);
  assert.ok(!('device' in result.median));
  await assert.rejects(assertPerformance({runs: 1, budget: {openMs: 80}}, native), /openMs 100 over 80 \(90, 100, 900\)/);
  await assert.rejects(assertPerformance({runs: 1, budget: {launchMs: 80}}, native), /nothing measured launchMs/);
  await assert.rejects(assertPerformance({runs: 1, budget: {openMs: 80}}, () => ({openMs: NaN})), /nothing measured openMs/);
  await assert.rejects(assertPerformance({}, native), /requires numeric budgets/);
});

for (const engine of process.env.QA_WEBKIT ? ['chromium', 'webkit'] : ['chromium']) test(`a ${engine} journey times a screen without the action pause, names the reply that broke the budget and lists heavy replies`, {skip: engine === 'chromium' && !process.env.QA_BROWSER_EXECUTABLE}, async t => {
  const base = await serve(t);
  const root = await mkdtemp(path.join(tmpdir(), 'qa-performance-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  await mkdir(path.join(root, '.agents/qa'), {recursive: true});
  // A real pause after each action, which must stay out of the measured time
  await writeFile(path.join(root, '.agents/qa/config.json'), JSON.stringify({name: 'performance-contract', baseUrl: base, browser: {actionDelayMs: 300}}));
  await writeFile(path.join(root, '.agents/qa/suite.mjs'), `
    const open = (id, budget, extra = {}) => ({id: 'open.' + id, surface: 'website', async run(qa) {
      const page = await (await qa.browser()).newPage();
      try {
        await qa.assertPerformance({
          name: 'open ' + id, page, runs: 2, budget, before: () => page.goto(qa.config.baseUrl),
          ready: () => document.querySelectorAll('li').length === 400, ...extra,
        }, () => page.click('#' + id));
      } finally { await page.close(); }
    }});
    export const cases = [
      open('light', {ms: 500, requests: 1, transferKB: 20}),
      open('heavy', {transferKB: 100}),
      open('stream', {transferKB: 20}, {timeout: 1000}),
      {...open('stream', {transferKB: 20}, {ignore: ['/api/stream']}), id: 'ignored-stream'},
      {...open('light', {ms: 500}, {ready: () => true}), id: 'already-ready'},
      {id: 'broken-action', surface: 'website', async run(qa) {
        const page = await (await qa.browser()).newPage();
        try { await qa.assertPerformance({page, ready: () => false, budget: {ms: 1}}, () => { throw new Error('broken action'); }); }
        finally { await page.close(); }
      }},
      {id: 'navigate', surface: 'website', async run(qa) {
        const page = await (await qa.browser()).newPage();
        try { await qa.assertPerformance({page, runs: 1, ready: () => document.title === 'Meetings', budget: {ms: 3000}}, () => page.goto(qa.config.baseUrl)); }
        finally { await page.close(); }
      }},
      {id: 'no-budget', surface: 'website', async run(qa) {
        const page = await (await qa.browser()).newPage();
        try { await page.goto(qa.config.baseUrl); await page.click('#heavy'); await page.waitForSelector('li'); qa.assert.equal(await page.locator('li').count(), 400); }
        finally { await page.close(); }
      }},
    ];`);
  const output = path.join(root, 'run');
  const run = await command(process.execPath, [path.resolve(import.meta.dirname, '../scripts/qa.mjs'), 'run', '--root', root, '--browser', engine, '--output', output], {env: {...process.env, QA_STATE_DIR: path.join(root, 'state')}});
  const report = JSON.parse(await readFile(path.join(output, 'report.json'), 'utf8'));
  const result = Object.fromEntries(report.results.map(item => [item.id, item]));
  assert.deepEqual(report.results.map(item => [item.id, item.status]), [
    ['open.light', 'pass'], ['open.heavy', 'fail'], ['open.stream', 'fail'], ['ignored-stream', 'pass'], ['already-ready', 'fail'], ['broken-action', 'fail'], ['navigate', 'pass'], ['no-budget', 'pass'],
  ], run.stdout);
  assert.equal(result['open.light'].performance[0].median.requests, 1);
  assert.ok(result['open.light'].performance[0].median.ms < 300);
  assert.deepEqual(Object.keys(result.navigate.performance[0].median), ['ms', 'requests']);
  assert.match(result['open.heavy'].reason, /transferKB [\d.]+ over 100 .*GET \S+\/api\/heavy [\d.]+ KB uncompressed, wait [\d.]+ ms, download/);
  assert.match(result['open.stream'].reason, /transfer never finished for \S+\/api\/stream/);
  assert.match(result['already-ready'].reason, /ready already holds before the action/);
  // A journey nobody gave a budget still names the reply
  assert.deepEqual(result['no-budget'].heavyResponses.map(cost => new URL(cost.url).pathname), ['/api/heavy']);
  assert.match(run.stdout, /PASS no-budget\n {2}heavy-response GET \S+\/api\/heavy [\d.]+ KB uncompressed/);
  assert.match(run.stdout, /performance open light: ms [\d.]+\/500, requests 1\/1, transferKB [\d.]+\/20/);
  assert.ok(!(run.stdout + JSON.stringify(report)).includes('private-token'));
});
