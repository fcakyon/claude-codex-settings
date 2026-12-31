import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp, mkdir, readFile, stat, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {command, openBrowser} from '../scripts/runtime.mjs';

const noThrow = {equal() {}};

test('fresh extension runs preserve login state without delivering startup telemetry', {skip: !process.env.QA_BROWSER_EXECUTABLE}, async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'qa-browser-contract-'));
  let hits = 0;
  const server = createServer((req, res) => { if (req.url === '/sendToGA') hits++; res.end('<html><body>Session fixture</body></html>'); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const endpoint = `http://127.0.0.1:${server.address().port}/sendToGA`;
  const extension = path.join(dir, 'extension');
  await mkdir(extension);
  await writeFile(path.join(extension, 'manifest.json'), JSON.stringify({manifest_version: 3, name: 'QA transport contract', version: '1.0.0', host_permissions: ['http://127.0.0.1/*'], background: {service_worker: 'background.js'}}));
  await writeFile(path.join(extension, 'background.js'), `chrome.runtime.onInstalled.addListener(() => fetch(${JSON.stringify(endpoint)}, {method:'POST',body:'{"events":[{"name":"fixture"}]}'}));`);
  let context;
  try {
    const config = {root: dir, extension: 'extension', telemetry: {urls: ['**/sendToGA']}};
    for (let run = 0; run < 2; run++) {
      const events = [];
      context = await openBrowser(config, dir, events);
      const deadline = Date.now() + 10000;
      while (!events.length && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 50));
      assert.equal(events.filter(item => item.events.some(event => event.name === 'fixture')).length, 1);
      assert.equal(hits, 0);
      assert.ok(context.qaExtensionId);
      const page = await context.newPage();
      await page.goto(new URL('/', endpoint).href);
      if (!run) {
        await context.addCookies([{name:'qa_session',value:'retained',domain:'example.test',path:'/'}]);
        await page.evaluate(async () => {
          localStorage.setItem('login-token', 'fixture-token');
          const key = await crypto.subtle.generateKey({name:'AES-GCM',length:128}, false, ['encrypt']);
          await new Promise((resolve, reject) => {
            const request = indexedDB.open('provider-player', 1);
            request.onupgradeneeded = () => request.result.createObjectStore('state');
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
              const tx = request.result.transaction('state', 'readwrite');
              tx.objectStore('state').put(key, 'session-key');
              tx.oncomplete = () => { request.result.close(); resolve(); };
              tx.onerror = () => reject(tx.error);
            };
          });
        });
      } else {
        assert.equal((await context.cookies('https://example.test/')).find(cookie=>cookie.name==='qa_session')?.value, 'retained');
        assert.equal(await page.evaluate(() => localStorage.getItem('login-token')), 'fixture-token');
        assert.deepEqual(await page.evaluate(async () => (await indexedDB.databases()).map(db => db.name)), [], 'Provider databases must not be replayed into a fresh browser');
      }
      await context.qaSave();
      await context.close();
      context = null;
    }
  } finally {
    if (context) await context.close();
    await new Promise(resolve => server.close(resolve));
    await rm(dir, {recursive: true, force: true});
  }
});

test('cookie recovery scopes origins and closes only its temporary source tab', {skip: !process.env.QA_BROWSER_EXECUTABLE}, async () => {
  const {chromium} = await import('playwright-core');
  const {importCookies} = await import('../scripts/session.mjs');
  const dir = await mkdtemp(path.join(tmpdir(), 'qa-source-contract-'));
  const source = await chromium.launchPersistentContext(dir, {executablePath: process.env.QA_BROWSER_EXECUTABLE, headless: true, args: ['--remote-debugging-port=0']});
  try {
    await source.addCookies([{name:'authorized',value:'fixture',domain:'provider.test',path:'/'},{name:'unrelated',value:'private-fixture',domain:'elsewhere.test',path:'/'}]);
    const original = source.pages();
    const before = original.length;
    const [port, endpoint] = (await readFile(path.join(dir, 'DevToolsActivePort'), 'utf8')).trim().split('\n');
    for (const address of [`http://127.0.0.1:${port}`, `ws://127.0.0.1:${port}${endpoint}`]) {
      const closed = source.waitForEvent('page').then(page => page.waitForEvent('close'));
      const [imported] = await Promise.all([importCookies(address, ['https://provider.test/']), closed]);
      assert.deepEqual(imported.map(cookie => cookie.name), ['authorized']);
    }
    assert.equal(source.pages().length, before);
    assert.ok(original.every(page => !page.isClosed()));
    assert.equal((await source.cookies('https://elsewhere.test/')).length, 1);
  } finally { await source.close(); await rm(dir, {recursive: true, force: true}); }
});

test('cookie recovery reports unavailable HTTP discovery', async () => {
  const {importCookies} = await import('../scripts/session.mjs');
  const server = createServer((req, res) => res.writeHead(404).end());
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    await assert.rejects(importCookies(`http://127.0.0.1:${server.address().port}`, ['https://provider.test/']), /Browser discovery is unavailable/);
  } finally { await new Promise(resolve => server.close(resolve)); }
});

test('network capture exports and stops after success or journey failure', {skip: !process.env.QA_BROWSER_EXECUTABLE || !process.env.BROWSER_NETWORK_CLI}, async () => {
  const {chromium} = await import('playwright-core');
  const {withNetwork} = await import('../scripts/network.mjs');
  const dir = await mkdtemp(path.join(tmpdir(), 'qa-network-contract-'));
  const server = createServer((req, res) => res.end('fixture'));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const profile = path.join(dir, 'browser');
  const source = await chromium.launchPersistentContext(profile, {executablePath: process.env.QA_BROWSER_EXECUTABLE, headless: true, args: ['--remote-debugging-port=0']});
  const exports = [];
  try {
    const page = await source.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    const [port, endpoint] = (await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).trim().split('\n');
    for (const fail of [false, true]) {
      const result = withNetwork({outputDir: dir, evidence: (name, value) => exports.push(value)}, ['--cdp', `ws://127.0.0.1:${port}${endpoint}`, '--host', '127.0.0.1'], async network => {
        const targets = await network('targets');
        assert.equal(targets.length, 1);
        await page.evaluate(() => fetch('/probe', {method: 'POST'}));
        const request = await network('wait', ['--contains', '/probe', '--method', 'POST', '--status', '200']);
        assert.equal(request.target.id, targets[0].id);
        if (fail) throw new Error('Expected journey failure');
      });
      if (fail) await assert.rejects(result, /Expected journey failure/);
      else await result;
      const report = JSON.parse(await readFile(exports.at(-1), 'utf8'));
      assert.ok(report.entries.some(entry => entry.url.endsWith('/probe') && entry.status === 200));
      assert.equal((await stat(exports.at(-1))).mode & 0o777, 0o600);
      for (const file of ['state.json', 'state.json.lock']) await assert.rejects(stat(path.join(path.dirname(exports.at(-1)), file)), {code: 'ENOENT'});
      assert.equal(page.isClosed(), false);
    }
  } finally {
    await source.close();
    await new Promise(resolve => server.close(resolve));
    await rm(dir, {recursive: true, force: true});
  }
});

test('touch gestures report mid-gesture state and browser scroll takeover', {skip: !process.env.QA_BROWSER_EXECUTABLE}, async () => {
  const {emulateTouch, gestures, touchGesture} = await import('../scripts/touch.mjs');
  const dir = await mkdtemp(path.join(tmpdir(), 'qa-touch-contract-'));
  // A hold engages the box and blocks scrolling, like a photo loupe. Unengaged vertical swipes scroll its container.
  const page = frame => `<!doctype html><meta name="viewport" content="width=device-width"><body style="margin:0">${frame}<script>
let hold;
box.addEventListener('pointerdown', () => { hold = setTimeout(() => (box.dataset.engaged = 'yes'), 250); });
box.addEventListener('pointermove', () => clearTimeout(hold));
for (const type of ['pointerup', 'pointercancel']) box.addEventListener(type, () => { clearTimeout(hold); delete box.dataset.engaged; });
box.addEventListener('touchmove', event => box.dataset.engaged && event.preventDefault(), {passive: false});
</script>`;
  const box = '<div id="box" style="margin-top:400px;height:300px;background:#888;touch-action:pan-y"></div>';
  const pages = {'/': page(`<div style="height:4000px">${box}</div>`), '/inner': page(`<main style="position:fixed;inset:0;overflow:auto"><div style="height:4000px">${box}</div></main>`), '/leave': '<button id="go" onclick="location.href=\'/slow\'">Go</button><button id="gone" onclick="this.remove()">Gone</button>'};
  // The next page answers after the gesture settles, so the after sample runs while the tap's navigation is pending.
  const server = createServer((req, res) => setTimeout(() => res.end(pages[req.url]), req.url === '/slow' ? 500 : 0));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const context = await openBrowser({root: dir, browser: {actionDelayMs: 0}}, dir, []);
  try {
    const tab = await context.newPage();
    await emulateTouch(tab);
    const observe = element => element.dataset.engaged === 'yes';
    const run = async (steps, route = '/') => {
      await tab.goto(`${base}${route}`);
      return touchGesture(tab, '#box', steps, {observe});
    };
    const hold = await run(gestures.hold);
    assert.equal(hold.during.state, true, 'A held finger is observed before release');
    assert.equal(hold.after.state, false);
    await tab.screenshot();
    assert.deepEqual(await tab.evaluate(() => [innerWidth, matchMedia('(pointer: coarse)').matches]), [390, true], 'Screenshots keep the phone emulation');
    await emulateTouch(tab);
    assert.deepEqual(await tab.evaluate(() => [innerWidth, matchMedia('(pointer: coarse)').matches, navigator.maxTouchPoints]), [390, true, 5], 'Repeated emulateTouch reuses emulation cleanly');
    for (const route of ['/', '/inner']) {
      const drag = await run(gestures.holdThenDragUp, route);
      assert.equal(drag.during.state, true);
      assert.deepEqual(drag.after.scrolled, {x: 0, y: 0}, `An engaged drag must not scroll ${route}`);
      assert.ok(!drag.after.events.includes('pointercancel'));
      const swipe = await run(gestures.swipeUp, route);
      assert.ok(swipe.after.scrolled.y > 0, `An unengaged vertical swipe scrolls ${route}`);
      assert.ok(swipe.after.events.includes('pointercancel'), 'The browser cancels the pointer when it takes the gesture over');
    }
    const sideways = await run(gestures.swipeRight);
    assert.equal(sideways.during.state, false);
    assert.deepEqual(sideways.after.events, ['pointerdown', 'pointermove', 'pointerup']);
    await assert.rejects(touchGesture(tab, '#box', gestures.tap, {observe: () => { throw new Error('observe failed'); }}), /observe failed/);
    assert.deepEqual((await touchGesture(tab, '#box', gestures.tap)).after.events, ['pointerdown', 'pointerup'], 'A failed gesture does not break the next one');
    await tab.goto(`${base}/leave`);
    assert.equal((await touchGesture(tab, '#gone', gestures.tap, {observe: () => true})).after.state, null, 'A tap that removes its control still reports');
    assert.deepEqual((await touchGesture(tab, '#go', gestures.tap)).after, {navigated: `${base}/slow`}, 'A tap that leaves the page reports where it went');
    await tab.close();
  } finally {
    await context.close();
    await new Promise(resolve => server.close(resolve));
    await rm(dir, {recursive: true, force: true});
  }
});

test('failures name the pages a case opened and capture the open ones', {skip: !process.env.QA_BROWSER_EXECUTABLE}, async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'qa-pages-contract-'));
  const server = createServer((req, res) => res.end('<title>fixture</title>'));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await mkdir(path.join(root, '.agents/qa'), {recursive: true});
    await writeFile(path.join(root, '.agents/qa/config.json'), JSON.stringify({name: 'pages-contract', baseUrl: base, browser: {actionDelayMs: 0}}));
    await writeFile(path.join(root, '.agents/qa/suite.mjs'), `export const cases = [{id: 'pages', surface: 'website', async run(qa) {
      const context = await qa.browser();
      const closed = await context.newPage();
      await closed.goto(qa.config.baseUrl + '/login?code=private');
      await closed.close();
      const open = await context.newPage();
      await open.goto(qa.config.baseUrl + '/dashboard#tab');
      await open.getByText('Saved').waitFor({timeout: 100});
    }}];`);
    const result = await command(process.execPath, [new URL('../scripts/qa.mjs', import.meta.url).pathname, 'run', '--root', root, '--output', path.join(root, 'results')], {env: {...process.env, QA_STATE_DIR: path.join(root, 'private')}});
    assert.equal(result.code, 1, result.stdout);
    const {pages} = JSON.parse(await readFile(path.join(root, 'results/report.json'), 'utf8')).results[0];
    assert.deepEqual(pages.map(page => page.url), [`${base}/login`, `${base}/dashboard`], 'Pages keep their last address without the query');
    assert.equal(pages[0].screenshot, undefined, 'A closed page has no screenshot');
    assert.ok((await stat(pages[1].screenshot)).size > 0, 'An open page is captured at the failure');
    assert.match(result.stdout, new RegExp(`page ${base}/dashboard ${pages[1].screenshot}`));
  } finally {
    await new Promise(resolve => server.close(resolve));
    await rm(root, {recursive: true, force: true});
  }
});

test('scripted microphone speaks clips on demand and the meter hears played audio', {skip: !process.env.QA_BROWSER_EXECUTABLE}, async () => {
  const {captureAudio} = await import('../scripts/audio.mjs');
  const dir = await mkdtemp(path.join(tmpdir(), 'qa-audio-contract-'));
  // Half a second of a 440 Hz tone as 16-bit mono WAV.
  const rate = 16000;
  const pcm = Buffer.alloc(rate / 2 * 2);
  for (let i = 0; i < rate / 2; i++) pcm.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 440 * i / rate) * 12000), i * 2);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0); header.writeUInt32LE(36 + pcm.length, 4); header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22); header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28); header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34); header.write('data', 36); header.writeUInt32LE(pcm.length, 40);
  const clip = path.join(dir, 'clip.wav');
  await writeFile(clip, Buffer.concat([header, pcm]));
  // A tone straight to the speakers, and one through an <audio> element as WebRTC players do.
  const html = `<!doctype html><button id=mic>mic</button><button id=speaker>speaker</button><button id=element>element</button><audio id=player></audio><script>
window.heard = 0;
const tone = (context, target) => { const oscillator = context.createOscillator(); oscillator.connect(target); oscillator.start(); oscillator.stop(context.currentTime + 0.4); };
mic.onclick = async () => {
  const context = new AudioContext();
  const analyser = context.createAnalyser();
  context.createMediaStreamSource(await navigator.mediaDevices.getUserMedia({audio: {echoCancellation: true}})).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  setInterval(() => { analyser.getFloatTimeDomainData(samples); window.heard = Math.max(window.heard, ...samples.map(Math.abs)); }, 20);
  window.listening = true;
};
speaker.onclick = () => { const context = new AudioContext(); tone(context, context.destination); };
element.onclick = () => { const context = new AudioContext(); const stream = context.createMediaStreamDestination(); tone(context, stream); player.srcObject = stream.stream; player.play(); };
</script>`;
  const server = createServer((req, res) => res.end(html));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const context = await openBrowser({root: dir, browser: {actionDelayMs: 0}}, dir, []);
  try {
    const page = await context.newPage();
    const audio = await captureAudio(page);
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    assert.ok(await page.evaluate(async () => (await navigator.mediaDevices.enumerateDevices()).some(device => device.kind === 'audioinput')), 'The page can list a microphone');
    await assert.rejects(audio.say(clip), /has not opened the microphone/);
    await page.click('#mic');
    await page.waitForFunction(() => window.listening);
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => window.heard), 0, 'The microphone is silent until a clip is said');
    const started = Date.now();
    await audio.say(clip);
    assert.ok(Date.now() - started >= 450, 'Saying a clip waits for it to finish');
    assert.ok(await page.evaluate(() => window.heard) > 0.1, 'The page hears the clip through its microphone');
    assert.deepEqual(await audio.output(), {peak: 0, activeMs: 0}, 'A clip on the microphone is not counted as played audio');
    for (const button of ['#speaker', '#element']) {
      const before = (await audio.output()).activeMs;
      await page.click(button);
      await page.waitForFunction(before => window.__qaAudio.activeMs >= before + 200, before);
      await page.waitForTimeout(400);
      const quiet = (await audio.output()).activeMs;
      await page.waitForTimeout(300);
      assert.equal((await audio.output()).activeMs, quiet, `Audible time stops when the ${button.slice(1)} tone ends`);
    }
    assert.ok((await audio.output()).peak > 0.1, 'Played audio reaches the meter');
  } finally {
    await context.close();
    await new Promise(resolve => server.close(resolve));
    await rm(dir, {recursive: true, force: true});
  }
});

test('uncaught page errors fail a case unless it allows them, and overflow names the wide elements', {skip: !process.env.QA_BROWSER_EXECUTABLE}, async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'qa-errors-contract-'));
  const pages = {
    '/error?code=private': '<title>fixture</title><script>throw new Error("boom")</script>',
    '/fits': '<body style="margin:0"><div style="overflow-x:auto"><div style="width:3000px">strip</div></div></body>',
    '/wide': '<body style="margin:0"><div id="wide" class="strip row" style="width:2000px">wide</div></body>',
  };
  const server = createServer((req, res) => res.end(pages[req.url]));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await mkdir(path.join(root, '.agents/qa'), {recursive: true});
    await writeFile(path.join(root, '.agents/qa/config.json'), JSON.stringify({name: 'errors-contract', baseUrl: base, browser: {actionDelayMs: 0}}));
    await writeFile(path.join(root, '.agents/qa/suite.mjs'), `const error = async qa => {
      const page = await (await qa.browser()).newPage();
      await Promise.all([page.waitForEvent('pageerror'), page.goto(qa.config.baseUrl + '/error?code=private')]);
      qa.assert.equal(await page.title(), 'fixture');
      await page.close();
    };
    export const cases = [
      {id: 'error', surface: 'website', run: error},
      {id: 'allowed', surface: 'website', allowPageErrors: true, run: error},
      {id: 'label-height', surface: 'website', async run(qa) {
        const page = await (await qa.browser()).newPage();
        await page.setContent('<button style="width:100px;height:24px;padding:0"><span style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">A long label with several words in it</span></button>');
        const control = page.getByRole('button');
        await control.locator('span').evaluate(el => el.innerHTML = '<b style="visibility:hidden">Hidden label</b><i style="display:inline-block;height:16px;width:16px"></i>');
        await qa.assert.rejects(qa.assertLabelFitsHeight(control, 'span'), /Expected rendered label text/);
        await control.locator('span').evaluate(el => el.innerHTML = '<b>A long label with several words in it</b><i style="position:absolute;top:500px;height:8px"></i>');
        await qa.assertLabelFitsHeight(control, 'span');
        await control.locator('i').evaluate(el => el.textContent = 'suffix');
        await qa.assert.rejects(qa.assertLabelFitsHeight(control, 'span'), /Label spans y=/);
        await control.locator('i').evaluate(el => el.remove());
        await control.locator('span').evaluate(el => el.style.whiteSpace = 'normal');
        qa.assert.deepEqual(await qa.overflow(page), [], 'The broken control still fits the viewport');
        await qa.assertLabelFitsHeight(control, 'span');
      }},
      {id: 'overflow', surface: 'website', async run(qa) {
        const page = await (await qa.browser()).newPage();
        await page.goto(qa.config.baseUrl + '/fits');
        qa.assert.deepEqual(await qa.overflow(page), [], 'A scrolling strip fits');
        await page.goto(qa.config.baseUrl + '/wide');
        qa.assert.deepEqual(await qa.overflow(page), [], 'The page fits');
      }},
    ];`);
    const result = await command(process.execPath, [new URL('../scripts/qa.mjs', import.meta.url).pathname, 'run', '--root', root, '--output', path.join(root, 'results')], {env: {...process.env, QA_STATE_DIR: path.join(root, 'private')}});
    assert.equal(result.code, 1, result.stdout);
    const [error, allowed, labelHeight, overflow] = JSON.parse(await readFile(path.join(root, 'results/report.json'), 'utf8')).results;
    assert.equal(error.status, 'fail');
    assert.equal(error.reason, 'Uncaught page error: boom');
    assert.deepEqual(error.pageErrors, [{url: `${base}/error`, message: 'boom'}], 'Errors keep their page address without the query');
    assert.match(result.stdout, new RegExp(`^ {2}pageerror ${base}/error boom$`, 'm'));
    assert.equal(allowed.status, 'pass');
    assert.equal(labelHeight.assertions, 6);
    assert.match(labelHeight.reason, /Label spans y=/);
    assert.equal(overflow.reason, `AssertionError: The page fits (actual [ 'div#wide.strip.row right=2000' ], expected [])`);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await rm(root, {recursive: true, force: true});
  }
});

test('keyboard activation survives an added tab stop and flags an unreachable control', {skip: !process.env.QA_BROWSER_EXECUTABLE}, async t => {
  const {tabTo} = await import('../scripts/keyboard.mjs');
  const dir = await mkdtemp(path.join(tmpdir(), 'qa-keyboard-'));
  t.after(() => rm(dir, {recursive: true, force: true}));
  const context = await openBrowser({root: dir, browser: {actionDelayMs: 0}}, dir, []);
  t.after(() => context.close());
  const page = await context.newPage();
  const save = page.getByRole('button', {name: 'Save'});
  for (const before of ['', '<a href="#help">Help</a>']) {
    await page.setContent(before + '<input aria-label="Email"><button onclick="this.textContent=\'Saved\'">Save</button>');
    await tabTo(save);
    await page.keyboard.press('Enter');
    assert.equal(await page.getByRole('button', {name: 'Saved'}).count(), 1);
  }
  await page.setContent('<input aria-label="Email"><script>document.querySelector("input").onfocus = () => document.body.insertAdjacentHTML("beforeend", "<button>Save</button>")</script>');
  await tabTo(save, {timeout: 1000});
  assert.ok(await save.evaluate(el => el.matches(':focus')));
  await page.setContent('<button disabled>Save</button>');
  await assert.rejects(tabTo(save, {timeout: 300}), /Tab did not reach/);
});

test('browser timeouts capture visible controls with secret scrubbing and missing extension path fails clearly', {skip: !process.env.QA_BROWSER_EXECUTABLE}, async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'qa-timeout-controls-'));
  const previousExt = process.env.QA_EXTENSION_DIST;
  const longSecret = 'tok_' + 'x'.repeat(80) + '_end';
  const html = `<!doctype html><title>fixture</title><button>Violence 4 scenes</button><a href="/home">Home</a><button style="display:none">Hidden Control</button><button aria-label="Token my-super-secret-value">Secret Action</button><button aria-label="Bearer ${longSecret} action">Long Secret</button>`;
  const server = createServer((req, res) => res.end(html));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    delete process.env.QA_EXTENSION_DIST;
    await mkdir(path.join(root, '.agents/qa'), {recursive: true});
    await writeFile(path.join(root, '.agents/qa/config.json'), JSON.stringify({name: 'timeout-controls', baseUrl: base, browser: {actionDelayMs: 0}}));
    await writeFile(path.join(root, '.agents/qa/suite.mjs'), `export const cases = [{id: 'drift', surface: 'website', async run(qa) {
      await qa.secret('QA_FIXTURE_SECRET');
      await qa.secret('QA_LONG_SECRET');
      const page = await (await qa.browser()).newPage();
      await page.goto(qa.config.baseUrl + '/title');
      await page.getByRole('button', {name: 'Watch on Netflix'}).click({timeout: 100});
    }}];`);
    const childEnv = {...process.env, QA_STATE_DIR: path.join(root, 'private'), QA_FIXTURE_SECRET: 'my-super-secret-value', QA_LONG_SECRET: longSecret};
    delete childEnv.QA_EXTENSION_DIST;
    const result = await command(
      process.execPath,
      [new URL('../scripts/qa.mjs', import.meta.url).pathname, 'run', '--root', root, '--output', path.join(root, 'results')],
      {env: childEnv},
    );
    assert.equal(result.code, 1, result.stdout);
    const report = JSON.parse(await readFile(path.join(root, 'results/report.json'), 'utf8'));
    const controls = report.results[0].pages[0].visibleControls;
    assert.deepEqual(controls, ['Violence 4 scenes', 'Home', 'Token [hidden]', 'Bearer [hidden] action']);
    assert.ok(!result.stdout.includes('my-super-secret-value'));
    assert.ok(!result.stdout.includes(longSecret));
    assert.match(result.stdout, /  controls: Violence 4 scenes \| Home \| Token \[hidden\] \| Bearer \[hidden\] action/);

    await assert.rejects(
      openBrowser({root, browser: {actionDelayMs: 0}, extension: 'does-not-exist'}, root, []),
      /Extension directory not found: .*does-not-exist/,
    );
    await mkdir(path.join(root, 'env-ext'), {recursive: true});
    process.env.QA_EXTENSION_DIST = 'env-ext';
    await assert.rejects(
      openBrowser({root, browser: {actionDelayMs: 0}}, root, [], 'cli-override-missing'),
      /Extension directory not found: .*cli-override-missing/,
    );
  } finally {
    if (previousExt === undefined) delete process.env.QA_EXTENSION_DIST;
    else process.env.QA_EXTENSION_DIST = previousExt;
    await new Promise(resolve => server.close(resolve));
    await rm(root, {recursive: true, force: true});
  }
});

test('touch reachability swipes the requested pane without moving it into view first', {skip: !process.env.QA_BROWSER_EXECUTABLE}, async () => {
  const {chromium} = await import('playwright-core');
  const {emulateTouch} = await import('../scripts/touch.mjs');
  const {assertScrollReachable} = await import('../scripts/scroll.mjs');
  const browser = await chromium.launch({executablePath: process.env.QA_BROWSER_EXECUTABLE, args: ['--no-sandbox']});
  try {
    const page = await browser.newPage();
    await emulateTouch(page, {width: 390, height: 650});
    await page.setContent('<style>body {margin:0} main {height:460px; overflow:auto} button {height:44px}</style>' +
      '<div style="height:120px"></div><main><button id="first">First</button><div style="height:850px"></div>' +
      '<button id="last">Last</button></main><button id="reply">Reply</button><div style="height:2000px"></div>');
    const options = {scroller: 'main', first: '#first', last: '#last', pinned: '#reply', input: 'touch', timeout: 6000};
    await page.evaluate(() => window.scrollTo(0, 80));
    await assertScrollReachable(page, options);
    assert.equal(await page.evaluate(() => window.scrollY), 80, 'the check leaves the page at its original offset');
    await page.evaluate(() => Object.defineProperty(window.visualViewport, 'height', {value: 160, configurable: true}));
    await assert.rejects(assertScrollReachable(page, {...options, pinned: undefined}), /center of main into the viewport/);
    await page.evaluate(() => delete window.visualViewport.height);
    await page.addStyleTag({content: 'main {overflow-y:hidden}'});
    await assert.rejects(assertScrollReachable(page, options), /Touch input stopped .*px from the bottom of main/);
    assert.ok(await page.evaluate(() => window.scrollY > 80), 'the outer page moved while the required pane stayed still');
  } finally {
    await browser.close();
  }
});

test('long panes need wheel travel and reachable controls in each browser', {skip: !process.env.QA_BROWSER_EXECUTABLE && !process.env.QA_WEBKIT}, async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'qa-scroll-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const dir = path.join(root, '.agents/qa');
  await mkdir(dir, {recursive: true});
  await writeFile(path.join(dir, 'config.json'), JSON.stringify({name: 'scroll', browser: {actionDelayMs: 0}}));
  await writeFile(path.join(dir, 'suite.mjs'), `
    export const cases = ['working', 'clipped', 'locked', 'covered', 'shadow', 'below', 'keyboard'].map(id => ({
      id, surface: 'website', async run(qa) {
        const page = await (await qa.browser()).newPage();
        await page.setViewportSize({width: 390, height: 600});
        await page.setContent('<style>body{margin:0;display:flex;flex-direction:column;height:100dvh;overflow:hidden}' +
          'main{min-height:0;flex:1;display:flex;flex-direction:column}#list{overflow:auto;flex:1}button{height:44px}</style>' +
          '<main><div id="list"><button id="first">First</button><div style="height:1200px"></div>' +
          '<button id="last">Last</button></div><button id="reply">Reply</button></main>');
        if (id === 'shadow') await page.evaluate(() => {
          const root = document.body.attachShadow({mode: 'open'});
          root.append(document.querySelector('style').cloneNode(true), document.querySelector('main'));
        });
        if (id === 'below') await page.addStyleTag({content: 'main{transform:translateY(2000px)}'});
        if (id === 'clipped') await page.addStyleTag({content: 'body > main{flex:1 0 auto}'});
        if (id === 'locked') await page.addStyleTag({content: '#list{overflow:hidden}'});
        if (id === 'covered') await page.addStyleTag({content: 'main:after{content:"";position:fixed;inset:auto 0 44px;height:44px;background:white}'});
        if (id === 'keyboard') await page.evaluate(() => {
          Object.defineProperty(window.visualViewport, 'height', {value: 300});
          window.visualViewport.dispatchEvent(new Event('resize'));
        });
        qa.assert.deepEqual(await qa.overflow(page), []);
        await qa.assertScrollReachable(page, {scroller: '#list', first: '#first', last: '#last', pinned: id === 'below' ? undefined : '#reply', timeout: 1500});
        await page.setViewportSize({width: 844, height: 390});
        await qa.assertScrollReachable(page, {scroller: '#list', first: '#first', last: '#last', pinned: '#reply'});
        await page.close();
      }
    }));`);
  const cli = new URL('../scripts/qa.mjs', import.meta.url).pathname;
  const env = {...process.env, QA_STATE_DIR: path.join(root, 'state')};
  for (const engine of process.env.QA_WEBKIT ? ['chromium', 'webkit'] : ['chromium']) {
    if (engine === 'webkit') {
      await writeFile(path.join(dir, 'config.json'), JSON.stringify({name: 'scroll', browser: {actionDelayMs: 0}, extension: 'dist'}));
    }
    const output = path.join(root, engine);
    const result = await command(process.execPath, [cli, 'run', '--root', root, '--browser', engine, '--output', output], {env});
    assert.equal(result.code, 1, result.stdout + result.stderr);
    const report = JSON.parse(await readFile(path.join(output, 'report.json')));
    assert.equal(report.browser?.engine, engine, result.stdout);
    const [working, clipped, locked, covered, shadow, below, keyboard] = report.results;
    assert.equal(working.status, 'pass', result.stdout);
    assert.match(clipped.reason, /#reply.*viewport/);
    assert.match(locked.reason, /Wheel input.*#list/);
    assert.match(covered.reason, /#last.*unobstructed/);
    assert.equal(shadow.status, 'pass', result.stdout);
    assert.match(below.reason, /center of #list into the viewport/);
    assert.match(keyboard.reason, /#reply.*viewport/);
    assert.equal(report.extensionVersion, undefined);
    await stat(path.join(env.QA_STATE_DIR, engine === 'webkit' ? 'session.webkit.json' : 'session.json'));
  }
  const extension = await command(process.execPath, [cli, 'run', '--root', root, '--browser', 'webkit', '--extension', 'dist', '--filter', 'working'], {env});
  assert.equal(extension.code, 2);
  assert.match(extension.stdout, /BLOCKED working: Extension journeys require Chromium/);
  const output = path.join(root, 'missing');
  const missing = await command(process.execPath, [cli, 'run', '--root', root, '--browser', 'webkit', '--filter', 'working', '--output', output],
    {env: {...env, PLAYWRIGHT_BROWSERS_PATH: path.join(root, 'empty')}});
  assert.equal(missing.code, 2, missing.stdout);
  assert.match(missing.stdout, /BLOCKED working: Install Playwright WebKit/);
});

test('assertInlineAlignment catches wrapper margin overflow and unaligned flex rows while sparing clean, vertical, multi-row, and multiline controls', {skip: !process.env.QA_BROWSER_EXECUTABLE}, async t => {
  const {assertInlineAlignment} = await import('../scripts/layout.mjs');
  const root = await mkdtemp(path.join(tmpdir(), 'qa-inline-alignment-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const context = await openBrowser({root, browser: {actionDelayMs: 0}}, root, []);
  t.after(() => context.close());
  const page = await context.newPage();

  // 1. Wrapped <svg> inside 18x18 <span class="pbauth-logo"> with button descendant svg margin-block: 4px
  await page.setContent(`
    <style>
      .button { display: inline-flex; align-items: center; gap: 8px; height: 40px; padding: 0 16px; font: 14px/20px sans-serif; }
      .pbauth-logo { display: inline-grid; place-items: center; width: 18px; height: 18px; }
      .button svg { margin-block: 4px; width: 16px; height: 16px; }
    </style>
    <button class="button">
      <span class="pbauth-logo"><svg viewBox="0 0 18 18"><circle cx="9" cy="9" r="8"/></svg></span>
      Sign in with Google
    </button>
  `);
  await assert.rejects(
    assertInlineAlignment(page),
    /Sign in with Google.*deltaY=.*descendant <svg> has asymmetric\/block margin inside wrapper/,
  );

  // 2. Horizontal display: flex button missing align-items: center with tall icon and small text
  await page.setContent(`
    <button style="display:flex;gap:8px;padding:6px 12px;font-size:12px;line-height:14px">
      <svg width="24" height="24" viewBox="0 0 24 24"><rect width="24" height="24"/></svg>
      <span>Save</span>
    </button>
  `);
  await assert.rejects(
    assertInlineAlignment(page),
    /Save.*deltaY=.*flex row missing align-items: center/,
  );

  // 3-6. Clean aligned button, vertical tab with absolute badge, multi-row button, and multiline card link
  await page.setContent(`
    <style>
      body { font: 14px/20px sans-serif; margin: 16px; }
      .button { display: inline-flex; align-items: center; gap: 8px; height: 40px; padding: 0 16px; }
      .pbauth-logo { display: inline-grid; place-items: center; width: 18px; height: 18px; }
      .pbauth-logo svg { margin: 0; width: 100%; height: 100%; }
      .inline-flex { display: inline-flex; }
      .items-center { align-items: center; }
      .tab { position: relative; display: flex; flex-direction: column; align-items: center; gap: 4px; width: 64px; padding: 8px 4px; }
      .badge { position: absolute; top: 2px; right: 6px; font-size: 11px; }
      .month-pill { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 8px 12px; }
      .card-link { display: flex; align-items: flex-start; gap: 10px; width: 180px; font: 14px/20px sans-serif; }
    </style>
    <button class="button">
      <span class="pbauth-logo"><svg viewBox="0 0 18 18"><circle cx="9" cy="9" r="8"/></svg></span>
      Sign in with Google
    </button>
    <button role="tab" class="tab">
      <svg width="20" height="20" viewBox="0 0 20 20"><circle cx="10" cy="10" r="8"/></svg>
      <span>Home</span>
      <span class="badge">2</span>
    </button>
    <button class="month-pill">
      <span>Ara 26</span>
      <span class="inline-flex items-center" style="gap:4px">
        <svg width="14" height="14" viewBox="0 0 14 14"><circle cx="7" cy="7" r="6"/></svg>
        Yayında
      </span>
    </button>
    <a href="/docs" class="card-link">
      <svg width="18" height="18" viewBox="0 0 18 18" style="flex-shrink:0"><rect width="18" height="18"/></svg>
      <span>This description wraps across three lines inside the narrow card link container.</span>
    </a>
    <button aria-label="Close">
      <svg width="16" height="16" viewBox="0 0 16 16"></svg>
      <span style="position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)">Close</span>
    </button>
    <button style="position:relative;display:inline-flex;align-items:center;padding:8px 16px">
      <span aria-hidden="true" style="position:absolute;inset:0;display:block"><svg width="100%" height="100%"></svg></span>
      <span>Backdrop</span>
    </button>
    <button class="skip-align" style="display:flex;gap:8px;font-size:12px;line-height:14px">
      <svg width="24" height="24"></svg>
      <span>Ignored</span>
    </button>
  `);
  const valid = await assertInlineAlignment(page, {ignoreSelector: '.skip-align'});
  assert.equal(valid.checked, 3);
  assert.deepEqual(valid.violations, []);

  await page.setContent(`
    <button style="font:14px/20px sans-serif"><svg width="20" height="20"></svg> Baseline</button>
  `);
  await assert.rejects(
    assertInlineAlignment(page),
    /Baseline.*deltaY=.*inline graphic sitting on text baseline/,
  );

  // Verify qa.assertInlineAlignment wiring inside runSuite
  const suiteDir = path.join(root, '.agents/qa');
  await mkdir(suiteDir, {recursive: true});
  await writeFile(path.join(suiteDir, 'config.json'), JSON.stringify({name: 'alignment-contract', browser: {actionDelayMs: 0}}));
  await writeFile(path.join(suiteDir, 'suite.mjs'), `export const cases = [
    {id: 'align-pass', surface: 'website', async run(qa) {
      const p = await (await qa.browser()).newPage();
      await p.setContent('<button style="display:inline-flex;align-items:center;gap:6px;font:14px/20px sans-serif"><svg width="16" height="16"></svg><span>Save</span></button>');
      const res = await qa.assertInlineAlignment(p);
      qa.assert.equal(res.checked, 1);
      await p.close();
    }},
    {id: 'align-fail', surface: 'website', async run(qa) {
      const p = await (await qa.browser()).newPage();
      await p.setContent('<button style="display:flex;gap:6px;font:12px/14px sans-serif"><svg width="24" height="24"></svg><span>Save</span></button>');
      await qa.assertInlineAlignment(p);
    }},
  ];`);
  const cli = new URL('../scripts/qa.mjs', import.meta.url).pathname;
  const runResult = await command(process.execPath, [cli, 'run', '--root', root, '--output', path.join(root, 'results')], {
    env: {...process.env, QA_STATE_DIR: path.join(root, 'state')},
  });
  assert.equal(runResult.code, 1, runResult.stdout + runResult.stderr);
  const report = JSON.parse(await readFile(path.join(root, 'results/report.json'), 'utf8'));
  assert.equal(report.results[0].status, 'pass');
  assert.equal(report.results[0].assertions, 2);
  assert.equal(report.results[1].status, 'fail');
  assert.match(report.results[1].reason, /Inline icon alignment failed.*flex row missing align-items: center/);
});

test('assertInlineAlignment catches positioned select indicators and off-center boxed labels while sparing badges, multi-line boxes, underlined tabs, and vertical tabs', {skip: !process.env.QA_BROWSER_EXECUTABLE}, async t => {
  const {assertInlineAlignment, assertLocaleFit} = await import('../scripts/layout.mjs');
  const root = await mkdtemp(path.join(tmpdir(), 'qa-select-alignment-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const context = await openBrowser({root, browser: {actionDelayMs: 0}}, root, []);
  t.after(() => context.close());
  const page = await context.newPage();

  // 1. HeroUI-like Select.Trigger with align-items: normal, py-0, and an absolutely centered indicator chevron
  await page.setContent(`
    <style>
      body { font: 14px/20px sans-serif; margin: 16px; }
      .select__trigger { position: relative; display: inline-flex; height: 28px; min-height: 28px; padding: 0 28px 0 10px; border: 0; border-radius: 999px; background: #e8e5e0; font-size: 13px; }
      .select__value { flex: 1; text-align: start; font-size: 14px; line-height: 20px; }
      .select__indicator { position: absolute; inset-block: 0; right: 8px; margin-block: auto; display: flex; align-items: center; justify-content: center; width: 14px; height: 14px; }
      .tab { position: relative; display: flex; flex-direction: column; align-items: center; gap: 4px; width: 64px; padding: 8px 4px; }
      .underline-tab { border: 0; border-bottom: 2px solid #111; background: transparent; padding: 2px 10px 10px; }
      .corner-dot { position: absolute; top: 8px; right: 6px; width: 8px; height: 8px; }
      .corner-badge { position: absolute; top: 6px; right: 6px; width: 16px; height: 16px; }
      .outside-badge { position: absolute; top: -4px; right: -4px; width: 10px; height: 10px; }
      .pill-btn { position: relative; display: inline-flex; align-items: center; height: 40px; padding: 0 28px 0 12px; background: #eee; border: 0; }
      .bad-text-btn { display: inline-flex; height: 32px; padding: 0 12px; background: #eee; border: 0; font: 13px/18px sans-serif; }
      .multiline-card-btn { width: 140px; height: 72px; padding: 6px 12px 18px; background: #eee; font: 14px/18px sans-serif; }
    </style>
    <div id="bad-select">
      <button role="combobox" class="select__trigger">
        <span class="select__value">Due: any time</span>
        <span class="select__indicator"><svg width="14" height="14" viewBox="0 0 16 16"></svg></span>
      </button>
      <button class="bad-text-btn">Filters</button>
      <summary style="display:inline-flex;height:32px;padding:0 12px;background:#eee"><span>Details</span></summary>
    </div>
    <div id="standalone-bad-boxed">
      <button class="bad-text-btn">Filters only</button>
    </div>
    <div id="standalone-clean-boxed">
      <button class="pill-btn" style="padding:0 12px">Centered box</button>
    </div>
    <div id="clean-controls">
      <button role="combobox" class="select__trigger" style="align-items:center">
        <span class="select__value">Due: any time</span>
        <span class="select__indicator"><svg width="14" height="14" viewBox="0 0 16 16"></svg></span>
      </button>
      <button class="pill-btn">Messages<svg class="corner-dot" viewBox="0 0 8 8"></svg></button>
      <button class="pill-btn">Unread<svg class="corner-badge" viewBox="0 0 16 16"></svg></button>
      <button class="pill-btn">Alerts<svg class="outside-badge" viewBox="0 0 10 10"></svg></button>
      <div role="button" class="multiline-card-btn">Two lines inside card button</div>
      <button role="tab" class="underline-tab">Overview</button>
      <button role="tab" class="tab">
        <svg width="20" height="20" viewBox="0 0 20 20"></svg>
        <span>Home</span>
        <svg class="corner-dot" viewBox="0 0 8 8"></svg>
      </button>
    </div>
  `);

  const badResult = await assertInlineAlignment(page, {root: '#bad-select'}, noThrow);
  assert.ok(badResult.violations.some(v => v.kind === 'positioned-indicator' && v.label === 'Due: any time' && v.diagnosis.includes('align-items: normal')), JSON.stringify(badResult.violations));
  assert.ok(badResult.violations.some(v => v.kind === 'label-off-center' && v.label === 'Filters'), JSON.stringify(badResult.violations));
  assert.ok(badResult.violations.some(v => v.kind === 'label-off-center' && v.label === 'Details'), JSON.stringify(badResult.violations));

  await assert.rejects(
    assertInlineAlignment(page, {root: '#standalone-bad-boxed'}),
    /Inline icon alignment failed \(1\/1\): button\.bad-text-btn "Filters only" deltaY=.*boxCenterY=/,
  );
  const cleanBoxResult = await assertInlineAlignment(page, {root: '#standalone-clean-boxed'});
  assert.equal(cleanBoxResult.checked, 1);

  const cleanResult = await assertInlineAlignment(page, {root: '#clean-controls'});
  assert.equal(cleanResult.checked, 4, 'Combobox plus three boxed pill buttons are checked while in-box badges, multi-line boxed button, underlined tab, and vertical tab are spared');
  assert.deepEqual(cleanResult.violations, []);

  // Verify assertLocaleFit forwarding non-interactive selectors does not trigger label-off-center on headings or table headers
  await assertLocaleFit(page, {
    locales: ['en'],
    checkInlineAlignment: true,
    selector: 'button, h2, th',
    async switchLocale(_locale, target) {
      await target.setContent(`
        <!doctype html>
        <html lang="en">
          <button style="height:32px;padding:0 12px;background:#eee;border:0">Save</button>
          <h2 style="height:48px;padding:2px 0 12px;background:#eee;border-bottom:1px solid #ccc;font:16px/20px sans-serif">Section</h2>
          <table><tr><th style="height:48px;vertical-align:top;background:#eee;padding:4px 8px">Header</th></tr></table>
        </html>
      `);
    },
  });
});

test('assertTextFit detects clipping, ellipsis, extrusion, and tight edges in translated controls', {skip: !process.env.QA_BROWSER_EXECUTABLE}, async t => {
  const {assertTextFit} = await import('../scripts/layout.mjs');
  const root = await mkdtemp(path.join(tmpdir(), 'qa-text-fit-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const context = await openBrowser({root, browser: {actionDelayMs: 0}}, root, []);
  t.after(() => context.close());
  const page = await context.newPage();
  await page.setContent(`
    <html lang="tr">
    <style>
      nav { width:76px }
      nav button { width:100%; padding:0; border:0; background:#eee; font:12px/20px monospace; white-space:nowrap; }
      .fit-clip { overflow:hidden }
      .fit-ellipsis { display:block; overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
      #clip-y,#out-y { height:8px }
      #rail #ellipsis { font-size:11px }
      .badge { position:absolute; top:-80px; left:100px }
      .sr-only { position:absolute; width:1px; height:1px; clip-path:inset(50%) }
      .sr-1px { position:absolute; width:1px; height:1px; overflow:hidden }
      .scroll { display:flex; width:76px; overflow-x:auto; }
      .scroll button { white-space:nowrap; flex:none }
      .clamp { display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; overflow:hidden; width:90px }
    </style>
    <nav id="rail">
      <button id="clip-x" class="fit-clip">Yapılacaklar</button>
      <button id="ellipsis"><span id="inner" class="fit-ellipsis">Einstellungen</span></button>
      <button id="clip-y" class="fit-clip">Save</button>
      <button id="out-x">Yapılacaklar</button>
      <button id="out-y">Save</button>
      <button id="tight">Abrechnung</button>
    </nav>
    <main id="clean">
      <nav style="width:92px"><button>Yapılacaklar</button><button style="font-size:11px">Einstellungen</button></nav>
      <div role="tablist" class="scroll"><button role="tab">Long scrolling tab label</button><button role="tab">Second tab</button></div>
      <button style="position:relative">Save<span class="badge">Absolute badge</span><span class="sr-only">Hidden label</span><span class="sr-1px">Visually hidden 1px label</span></button>
      <div hidden><button style="width:10px">Hidden ancestor</button></div>
      <button style="display:none">Zero size</button>
      <h3 class="clamp">An intentional preview of this paragraph runs over several lines.</h3>
    </main>
    <div id="custom" style="width:40px;white-space:nowrap">A custom label</div>
    </html>`);
  const result = await assertTextFit(page, {root: '#rail'}, noThrow);
  assert.equal(result.locale, 'tr');
  assert.equal(result.viewport, '1365x900');
  assert.equal(result.checked, 6);
  for (const [kind, target] of [
    ['clipped-x', 'button#clip-x'], ['truncated-ellipsis', 'span#inner'], ['clipped-y', 'button#clip-y'],
    ['extruded-x', 'button#out-x'], ['extruded-y', 'button#out-y'], ['crowded-edge', 'button#tight'],
  ]) {
    assert.ok(result.violations.some(v => v.kind === kind && v.target.startsWith(target)), JSON.stringify(result.violations));
  }
  await assert.rejects(assertTextFit(page, {root: '#rail'}), /Text fit failed.*tr 1365x900[\s\S]*Einstellungen/);
  const filtered = await assertTextFit(page, {
    root: '#rail', ignoreSelector: '#clip-x, #out-x, #tight', allowEllipsisSelector: '#ellipsis', checkVertical: false,
  });
  assert.equal(filtered.checked, 3);
  await assertTextFit(page, {root: '#ellipsis', checkEllipsis: false});
  const clean = await assertTextFit(page, {root: '#clean', extraSelector: '[role="tablist"]'});
  assert.equal(clean.checked, 7);
  const extra = await assertTextFit(page, {extraSelector: '#custom', ignoreSelector: '#rail', locale: 'de'}, noThrow);
  assert.equal(extra.locale, 'de');
  assert.ok(extra.violations.some(({target}) => target === 'div#custom'));
});

for (const engine of process.env.QA_WEBKIT ? ['chromium', 'webkit'] : ['chromium']) {
  test(`text fit detects stranded words in rendered headings and subtitles in ${engine}`, {skip: engine === 'chromium' && !process.env.QA_BROWSER_EXECUTABLE}, async t => {
    const {assertLayout, assertTextFit, assertLocaleFit, overflow} = await import('../scripts/layout.mjs');
    const root = await mkdtemp(path.join(tmpdir(), 'qa-stranded-'));
    t.after(() => rm(root, {recursive: true, force: true}));
    const context = await openBrowser({root, browser: {actionDelayMs: 0}}, root, [], undefined, engine);
    t.after(() => context.close());
    const page = await context.newPage();
    await page.setContent(`
      <style>
        h1,h2,h3,p,div { font: 16px/24px monospace; margin:0; width:25ch }
        #split { width:12ch }
        #rtl { width:max-content }
        #balanced { width:18ch }
        .center { width:19ch; text-align:center }
      </style>
      <header id="intro">
        <h1>Make room for more movie nights.</h1>
        <p>Choose what to skip. Keep love.</p>
      </header>
      <h2 id="split">Hemen <em>film</em> <b>iz<span hidden> </span>le</b><span style="position:absolute"><br>badge</span><br hidden><span hidden> hidden words</span></h2>
      <div id="rtl" role="heading" dir="rtl">نختار هذا الفيلم</div>
      <h2 id="mixed" style="width:12ch">Visit <bdo dir="rtl">any alternative</bdo></h2>
      <h2 id="vertical" style="writing-mode:vertical-rl;height:12ch;width:auto">First second third</h2>
      <h2 class="center" id="short">Your next meeting, now.</h2>
      <h2 class="center" id="offset" style="text-align-last:left">Your next meeting, remembered.</h2>
      <h2 class="center" id="three">Bring everyone to your next meeting, remembered.</h2>
      <header><h3>Why it matters</h3><p class="center" id="subtitle">Your next meeting, remembered.</p></header>
      <section>
        <h2 class="center">Your next meeting, remembered.</h2>
        <h2 class="center" style="width:16ch">Keep this draft available</h2>
        <div class="center" role="heading">Your <em>next</em> meeting, <b>remem</b>bered.</div>
        <h3>Choose any <span style="display:flex">plan</span></h3>
        <h3>Choose any <span style="display:grid">plan</span></h3>
        <h3>Choose any <span style="display:inline-block;width:4ch">free plan</span></h3>
        <h3 style="white-space:pre-line">Choose any\nplan</h3>
        <h3>Choose <span style="vertical-align:1em">any</span> plan</h3>
        <h2 id="balanced">Make room for more movie nights.</h2>
        <h2>Make room for more movie<br>nights.</h2>
        <h3>Make room for more movie <span style="display:block">nights.</span></h3>
        <h2 style="width:18ch">Make room for mo<em>vie</em> nights.</h2>
        <h3 style="width:7ch">Monthly plans</h3>
        <p>Make room for more movie nights.</p>
      </section>
    `);
    await page.locator('#rtl').evaluate(el => {
      const range = document.createRange();
      range.setStart(el.firstChild, 0);
      range.setEnd(el.firstChild, el.textContent.lastIndexOf(' '));
      el.style.width = Math.ceil(range.getBoundingClientRect().width + 1) + 'px';
    });
    assert.deepEqual(await overflow(page), []);
    const result = await assertTextFit(page, {}, noThrow);
    assert.deepEqual(result.violations.map(v => [v.kind, v.target, v.word]), [
      ['stranded-word', 'h1', 'nights.'], ['stranded-word', 'p', 'love.'],
      ['stranded-word', 'h2#split', 'izle'], ['stranded-word', 'div#rtl', 'الفيلم'],
      ['stranded-word', 'h2#mixed', 'alternative'], ['stranded-word', 'h2#vertical', 'third'],
      ['stranded-word', 'h2#short.center', 'now.'], ['stranded-word', 'h2#offset.center', 'remembered.'],
      ['stranded-word', 'h2#three.center', 'remembered.'],
      ['stranded-word', 'p#subtitle.center', 'remembered.'],
    ]);
    await assert.rejects(assertLayout(page, {root: 'header', viewports: [390]}), /390x900.*stranded-word.*nights.*text-wrap: balance/);
    await assertTextFit(page, {root: 'section'});
    await assertTextFit(page, {root: 'header', allowStrandedWordSelector: 'header'});
    await page.addStyleTag({content: 'header { text-wrap: balance }'});
    await assertLocaleFit(page, {root: '#intro', locales: ['en'], switchLocale: async () => {}});
  });
}

test('default text fit catches boxed labels inside roomy controls and standalone badges', {skip: !process.env.QA_BROWSER_EXECUTABLE}, async t => {
  const {assertTextFit, overflow} = await import('../scripts/layout.mjs');
  const root = await mkdtemp(path.join(tmpdir(), 'qa-badge-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const context = await openBrowser({root, browser: {actionDelayMs: 0}}, root, []);
  t.after(() => context.close());
  const page = await context.newPage();
  await page.setContent(`
    <style>
      button { width:260px }
      span { display:inline-flex; font:16px/24px monospace; white-space:nowrap; width:18px }
      #nested { border:1px solid green }
      #solo, #grid { background:#eee; white-space:normal }
      #grid { display:inline-block }
    </style>
    <button><span id="nested"><i></i>AHP</span></button>
    <div style="display:flex"><span id="solo"><b>SHM</b></span></div>
    <div style="display:grid"><span id="grid"><b>ABC</b></span></div>
    <span>Unboxed</span>
  `);
  assert.deepEqual(await overflow(page), []);
  await assertTextFit(page, {selector: 'button'});
  const result = await assertTextFit(page, {}, noThrow);
  assert.deepEqual(result.violations.map(v => [v.kind, v.label]), [['extruded-x', 'AHP'], ['extruded-x', 'SHM'], ['extruded-x', 'ABC']]);
  await assert.rejects(assertTextFit(page, {root: 'button'}), /extruded-x span#nested "AHP"/);
  await page.addStyleTag({content: 'span { width:max-content }'});
  await assertTextFit(page);
});

test('layout measures the preview inside a sticky wrapper at each viewport height', {skip: !process.env.QA_BROWSER_EXECUTABLE}, async t => {
  const {assertLayout} = await import('../scripts/layout.mjs');
  const root = await mkdtemp(path.join(tmpdir(), 'qa-gap-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const context = await openBrowser({root, browser: {actionDelayMs: 0}}, root, []);
  t.after(() => context.close());
  const page = await context.newPage();
  await page.setContent('<main><p style="margin:0">Tour</p><div style="position:sticky;top:0;display:grid;align-items:center;height:100vh"><section style="height:500px"></section></div></main>');
  const options = {root: 'main', viewports: [{width: 1200, height: 600}, {width: 1200, height: 1000}],
    verticalGap: {from: 'p', to: 'section', maxPx: 64}};
  await assert.rejects(assertLayout(page, options), /1200x1000.*Vertical gap from p to section is 250px/);
  await page.addStyleTag({content: 'main > div {height:auto !important;margin-top:40px}'});
  const result = await assertLayout(page, options);
  assert.deepEqual(result.locales.map(row => row.verticalGap.px), [40, 40]);
  await page.locator('section').evaluate(el => { el.hidden = true; });
  await assert.rejects(assertLayout(page, options), /visible verticalGap target/);
});

test('layout rejects empty scopes, runs requested hit tests and restores numeric viewports', {skip: !process.env.QA_BROWSER_EXECUTABLE}, async t => {
  const {assertLayout, assertLocaleFit, assertTextFit, assertControlFit, assertInlineAlignment} = await import('../scripts/layout.mjs');
  const root = await mkdtemp(path.join(tmpdir(), 'qa-layout-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const context = await openBrowser({root, browser: {actionDelayMs: 0}}, root, []);
  t.after(() => context.close());
  const page = await context.newPage();
  await page.setContent('<main><button>Save</button></main><aside hidden><button>Hidden</button></aside>');
  for (const run of [assertTextFit, assertControlFit, assertInlineAlignment, assertLayout]) {
    await assert.rejects(run(page, {root: 'aside'}), /No visible/);
    await assert.rejects(run(page, {selector: '.missing'}), /No visible/);
  }
  await assert.rejects(assertLayout(page, {selector: '.missing', extraSelector: 'button'}), /No visible/);
  await page.locator('main').evaluate(el => el.insertAdjacentHTML('beforeend', '<div class="empty" style="height:10px"></div>'));
  await assert.rejects(assertLayout(page, {selector: '.empty'}), /No visible/);
  const original = page.viewportSize();
  const result = await assertLayout(page, {root: 'main', viewports: [320, 390, 768, 1280]});
  assert.deepEqual(result.locales.map(row => row.viewport), [320, 390, 768, 1280].map(width => width + 'x' + original.height));
  for (const row of result.locales) {
    assert.equal(row.textFit.checked, 1);
    assert.equal(row.controlFit.hitChecked, 1);
    assert.ok(row.inlineAlignment);
  }
  assert.deepEqual(page.viewportSize(), original);
  await page.addStyleTag({content: 'main:after { content:""; position:fixed; inset:0; background:#aaa }'});
  await assert.rejects(assertLocaleFit(page, {locales: ['en'], switchLocale() {}, checkHitTarget: true}), /occluded/);
  await assert.rejects(assertLayout(page, {viewports: [320]}), /occluded/);
  await page.setContent('<button>Background</button><dialog><button>Close</button></dialog>');
  await page.locator('dialog').evaluate(dialog => dialog.showModal());
  const modal = await assertLayout(page);
  assert.equal(modal.locales[0].controlFit.hitChecked, 1);
  await page.setContent('<h2>Title</h2><button style="display:flex;align-items:start"><svg height="36" width="12"></svg>Save</button>');
  await assert.rejects(assertLayout(page, {selector: 'h2'}), /alignment failed/);
  await page.setContent('<details><summary>Expand</summary></details><button style="pointer-events:none">Save</button>');
  await assert.rejects(assertLayout(page), /occluded button/);
  await page.addStyleTag({content: 'details:after { content:""; position:fixed; inset:0 }'});
  await assert.rejects(assertLayout(page), /occluded summary/);
  await page.setContent('<h2>Title</h2><button>Save</button><div style="position:fixed;inset:0"></div>');
  await assert.rejects(assertLocaleFit(page, {locales: ['en'], switchLocale() {}, selector: 'h2', checkHitTarget: true}), /occluded button/);
  assert.deepEqual(page.viewportSize(), original);
});

test('assertLocaleFit checks each locale and viewport, restores the original viewport, and counts one suite assertion', {skip: !process.env.QA_BROWSER_EXECUTABLE}, async t => {
  const {assertLocaleFit} = await import('../scripts/layout.mjs');
  const root = await mkdtemp(path.join(tmpdir(), 'qa-locale-fit-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const context = await openBrowser({root, browser: {actionDelayMs: 0}}, root, []);
  t.after(() => context.close());
  const page = await context.newPage();
  const original = page.viewportSize();
  const viewports = [{width: 1280, height: 800}, {width: 390, height: 844}];
  const locales = ['en', 'tr', 'de'];
  const labels = {en: 'Settings', tr: 'Yapılacaklar', de: 'Einstellungen'};
  const calls = [];
  const switchLocale = async (locale, target) => {
    calls.push([locale, target.viewportSize().width]);
    await target.setContent(`<!doctype html><html lang="${locale}"><button style="white-space:nowrap;padding:0 12px">${labels[locale]}</button></html>`);
  };
  const options = {locales, switchLocale, viewports, checkInlineAlignment: true};
  const result = await assertLocaleFit(page, options);
  assert.deepEqual(calls, locales.flatMap(locale => viewports.map(({width}) => [locale, width])));
  assert.deepEqual(result.locales.map(({locale, viewport}) => [locale, viewport]), locales.flatMap(locale => ['1280x800', '390x844'].map(viewport => [locale, viewport])));
  assert.ok(result.locales.every(({textFit, inlineAlignment, overflow}) => textFit.checked === 1 && !inlineAlignment.violations.length && !overflow.length));
  assert.deepEqual(page.viewportSize(), original);
  await assert.rejects(assertLocaleFit(page, {switchLocale}), /at least one locale/);
  await assert.rejects(assertLocaleFit(page, {locales}), /switchLocale function/);

  await assert.rejects(assertLocaleFit(page, {...options, switchLocale: async (locale, target) => {
    await switchLocale(locale, target);
    if (locale !== 'en') {
      await target.addStyleTag({content: `
        button { width:42px; overflow:hidden }
        @media (max-width: 400px) { body { min-width:500px } }
      `});
    } else {
      await target.locator('button').evaluate(button => {
        button.style.display = 'flex';
        button.insertAdjacentHTML('afterbegin', '<svg width="30" height="40"></svg>');
      });
    }
  }}), error => {
    assert.match(error.message, /Locale fit failed[\s\S]*\[en 1280x800\][\s\S]*Inline icon alignment failed/);
    for (const locale of ['tr', 'de']) {
      for (const viewport of ['1280x800', '390x844']) assert.ok(error.message.includes(`[${locale} ${viewport}]`));
    }
    assert.match(error.message, /Viewport overflow/);
    return true;
  });
  assert.deepEqual(page.viewportSize(), original);
  const cause = new Error('Switch failed');
  await assert.rejects(assertLocaleFit(page, {...options, async switchLocale(locale, target) {
    if (locale === 'tr') throw cause;
    await switchLocale(locale, target);
    await target.locator('button').evaluate(button => Object.assign(button.style, {width: '24px', overflow: 'hidden'}));
  }}), error => {
    assert.equal(error.cause, cause);
    assert.match(error.message, /Locale switch failed \[tr 1280x800\] Switch failed/);
    for (const viewport of ['1280x800', '390x844']) {
      assert.ok(error.message.includes(`[en ${viewport}] Text fit failed`));
    }
    return true;
  });
  assert.deepEqual(page.viewportSize(), original);
  await page.close();

  const suiteDir = path.join(root, '.agents/qa');
  await mkdir(suiteDir, {recursive: true});
  await writeFile(path.join(suiteDir, 'config.json'), JSON.stringify({name: 'locale-fit-contract', browser: {actionDelayMs: 0}}));
  await writeFile(path.join(suiteDir, 'suite.mjs'), `export const cases = [
    {id: 'fit-pass', surface: 'website', async run(qa) {
      const page = await (await qa.browser()).newPage()
      await page.setContent('<button>Save</button>')
      await qa.assertTextFit(page)
      await qa.assertLocaleFit(page, {locales: ['en'], switchLocale: async () => {}})
      await page.close()
    }},
    {id: 'fit-fail', surface: 'website', async run(qa) {
      const page = await (await qa.browser()).newPage()
      await page.setContent('<button style="width:24px;white-space:nowrap;overflow:hidden">Settings</button>')
      try {
        await qa.assertLayout(page, {locales: ['en', 'tr'], viewports: [320], switchLocale: async () => {}})
      } finally { await page.close() }
    }},
    {id: 'locale-error', surface: 'website', async run(qa) {
      const page = await (await qa.browser()).newPage()
      try {
        await qa.assertLayout(page, {locales: ['tr'], viewports: [390], switchLocale() { throw new Error('Unloaded') }})
      } finally { await page.close() }
    }},
    {id: 'measurement-error', surface: 'website', async run(qa) {
      const page = await (await qa.browser()).newPage()
      try { await qa.assertTextFit(page, {root: '['}) } finally { await page.close() }
    }},
  ]`);
  const cli = new URL('../scripts/qa.mjs', import.meta.url).pathname;
  const runResult = await command(process.execPath, [cli, 'run', '--root', root, '--output', path.join(root, 'results')], {
    env: {...process.env, QA_STATE_DIR: path.join(root, 'state')},
  });
  assert.equal(runResult.code, 1, runResult.stdout + runResult.stderr);
  const report = JSON.parse(await readFile(path.join(root, 'results/report.json'), 'utf8'));
  assert.equal(report.results[0].status, 'pass');
  assert.equal(report.results[0].assertions, 2);
  assert.equal(report.results[1].status, 'fail');
  assert.equal(report.results[1].assertions, 1);
  assert.match(report.results[1].reason, /Layout failed.*\[en 320x900\].*\[tr 320x900\]/);
  const [en, tr] = report.results[1].layout;
  assert.equal(en.text, 1);
  assert.equal(en.hits, 1);
  assert.equal(tr.locale, 'tr');
  assert.equal(tr.viewport, '320x900');
  const shot = await readFile(en.screenshot);
  assert.equal(shot.readUInt32BE(16), 320);
  assert.match(report.results[2].reason, /Locale switch failed.*Unloaded/);
  assert.equal((await readFile(report.results[2].layout[0].screenshot)).readUInt32BE(16), 390);
  assert.equal(report.results[3].status, 'fail');
  assert.ok((await stat(report.results[3].layout[0].screenshot)).size > 0);
});

test('text fit reports clipping at nested targets and ancestors on the physical start edges', {skip: !process.env.QA_BROWSER_EXECUTABLE}, async t => {
  const {assertTextFit} = await import('../scripts/layout.mjs');
  const root = await mkdtemp(path.join(tmpdir(), 'qa-clip-edges-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const context = await openBrowser({root, browser: {actionDelayMs: 0}}, root, []);
  t.after(() => context.close());
  const page = await context.newPage();
  await page.setContent(`
    <a id="nested"><h2>Account settings</h2></a>
    <div id="ancestor"><h2>Account settings</h2></div>
    <a id="left"><span>Account settings</span></a>
    <a id="top"><span>Account settings</span></a>
  `);
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('a, div')) {
      Object.assign(el.style, {display: 'block', overflow: 'hidden', width: '180px', height: '28px', font: '12px/18px monospace'});
    }
    for (const heading of document.querySelectorAll('h2')) Object.assign(heading.style, {width: '180px', margin: 0, font: 'inherit'});
    for (const id of ['nested', 'ancestor']) document.getElementById(id).style.width = '40px';
    document.querySelector('#left span').style.transform = 'translateX(-60px)';
    document.querySelector('#top span').style.transform = 'translateY(-12px)';
    for (const span of document.querySelectorAll('span')) span.style.display = 'block';
  });
  const scrollOverflow = await page.evaluate(() => {
    const left = document.querySelector('#left');
    const top = document.querySelector('#top');
    return [left.scrollWidth - left.clientWidth, top.scrollHeight - top.clientHeight];
  });
  assert.deepEqual(scrollOverflow, [0, 0]);
  const result = await assertTextFit(page, {}, {equal() {}});
  assert.equal(result.checked, 5);
  assert.deepEqual(result.violations.map(({kind, target, label}) => [kind, target, label]), [
    ['clipped-x', 'a#nested', 'Account settings'],
    ['clipped-x', 'div#ancestor', 'Account settings'],
    ['clipped-x', 'a#left', 'Account settings'],
    ['clipped-y', 'a#top', 'Account settings'],
  ]);
});

test('text fit allows horizontal ellipsis while checking vertical clipping and extrusion', {skip: !process.env.QA_BROWSER_EXECUTABLE}, async t => {
  const {assertTextFit} = await import('../scripts/layout.mjs');
  const root = await mkdtemp(path.join(tmpdir(), 'qa-ellipsis-axes-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const context = await openBrowser({root, browser: {actionDelayMs: 0}}, root, []);
  t.after(() => context.close());
  const page = await context.newPage();
  await page.setContent('<a id="extrusion"><span>Account settings</span></a><a id="clipping">Account settings</a>');
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('a')) {
      Object.assign(el.style, {display: 'block', width: '40px', height: '12px', font: '16px/24px monospace'});
    }
    for (const el of document.querySelectorAll('span, #clipping')) {
      Object.assign(el.style, {display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'});
    }
  });
  const options = {allowEllipsisSelector: 'a'};
  const result = await assertTextFit(page, options, {equal() {}});
  assert.deepEqual(result.violations.map(({kind, target}) => [kind, target]), [
    ['extruded-y', 'a#extrusion'], ['clipped-y', 'a#clipping'],
  ]);
  await assertTextFit(page, {...options, checkVertical: false});
});

test('layout checks use rendered visibility for text and controls', {skip: !process.env.QA_BROWSER_EXECUTABLE}, async t => {
  const {assertInlineAlignment, assertTextFit} = await import('../scripts/layout.mjs');
  const root = await mkdtemp(path.join(tmpdir(), 'qa-rendered-visibility-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const context = await openBrowser({root, browser: {actionDelayMs: 0}}, root, []);
  t.after(() => context.close());
  const page = await context.newPage();
  await page.setContent(`
    <a id="aria"><span aria-hidden="true">Account settings</span></a>
    <a id="class"><span class="sr-only">Account settings</span></a>
    <a id="invisible"><span>Account settings</span></a>
    <a id="override"><span>Account settings</span></a>
    <button hidden id="visible"><svg width="24" height="24"></svg><span aria-hidden="true">Save</span></button>
    <button id="transparent"><svg width="24" height="24"></svg><span>Save</span></button>
  `);
  await page.evaluate(() => {
    for (const link of document.querySelectorAll('a')) {
      Object.assign(link.style, {display: 'block', width: '40px', whiteSpace: 'nowrap', overflow: 'hidden'});
    }
    document.querySelector('#invisible span').style.visibility = 'hidden';
    document.querySelector('#override').style.visibility = 'hidden';
    document.querySelector('#override span').style.visibility = 'visible';
    for (const button of document.querySelectorAll('button')) {
      Object.assign(button.style, {display: 'inline-flex', alignItems: 'start', font: '12px/14px sans-serif'});
    }
    document.querySelector('#transparent').style.opacity = '0';
  });
  const fit = await assertTextFit(page, {selector: 'a', extraSelector: '#override span'}, {equal() {}});
  const clips = fit.violations.filter(({kind}) => kind === 'clipped-x');
  assert.deepEqual(clips.map(({target}) => target), ['a#aria', 'a#class', 'a#override']);
  const alignment = await assertInlineAlignment(page, {selector: 'button'}, {equal() {}});
  assert.equal(alignment.checked, 1);
  assert.deepEqual(alignment.violations.map(({target, label}) => [target, label]), [['button#visible > svg', 'Save']]);
});

test('text fit bounds a pending web font request and reports the locale and viewport', {skip: !process.env.QA_BROWSER_EXECUTABLE, timeout: 10000}, async t => {
  const {assertLocaleFit} = await import('../scripts/layout.mjs');
  const root = await mkdtemp(path.join(tmpdir(), 'qa-font-timeout-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const context = await openBrowser({root, browser: {actionDelayMs: 0}}, root, []);
  t.after(() => context.close());
  const page = await context.newPage();
  const url = 'https://example.test/settings';
  await page.route(url, route => route.fulfill({contentType: 'text/html', body: '<!doctype html><button>Save</button>'}));
  const {promise: requested, resolve: requestStarted} = Promise.withResolvers();
  await page.route('**/pending.woff2', route => requestStarted(route));
  await page.goto(url);
  await page.evaluate(() => {
    const font = new FontFace('Pending', 'url(/pending.woff2)');
    document.fonts.add(font);
    document.querySelector('button').style.fontFamily = 'Pending';
    void font.load().catch(() => {});
  });
  const pending = await requested;
  try {
    await assert.rejects(assertLocaleFit(page, {
      locales: ['de'], viewports: [{width: 390, height: 844}], switchLocale() {},
    }), /Fonts did not load within 3000ms at https:\/\/example\.test\/settings \[de 390x844\]/);
    assert.deepEqual(page.viewportSize(), {width: 1365, height: 900});
  } finally {
    await pending.abort();
  }
});

test('text fit allows tight display heading line-height while catching vertical box extrusion', {skip: !process.env.QA_BROWSER_EXECUTABLE}, async t => {
  const {assertTextFit} = await import('../scripts/layout.mjs');
  const root = await mkdtemp(path.join(tmpdir(), 'qa-heading-line-height-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const context = await openBrowser({root, browser: {actionDelayMs: 0}}, root, []);
  t.after(() => context.close());
  const page = await context.newPage();
  await page.setContent(`
    <h1 style="margin:0;font:600 30px/1.12 sans-serif;max-width:400px">Rotations, leave and tasks in one plan</h1>
    <button style="display:block;height:12px;border:0;padding:0 12px;font:16px/24px monospace">Save</button>
  `);
  const result = await assertTextFit(page, {}, {equal() {}});
  assert.deepEqual(result.violations.map(({kind, target}) => [kind, target]), [['extruded-y', 'button']]);
});

test('assertControlFit catches container overflow and sibling overlap while passing wrapped rows, horizontal scroll strips, and overlays', {skip: !process.env.QA_BROWSER_EXECUTABLE}, async t => {
  const {assertControlFit, assertLocaleFit} = await import('../scripts/layout.mjs');
  const root = await mkdtemp(path.join(tmpdir(), 'qa-control-fit-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const context = await openBrowser({root, browser: {actionDelayMs: 0}}, root, []);
  t.after(() => context.close());
  const page = await context.newPage();

  await page.setContent(`
    <style>
      body { margin: 16px; font: 14px/20px sans-serif; }
      .bordered-card { width: 140px; border: 1px solid #cbd5e1; padding: 8px; }
      .bg-card { width: 140px; background: #f1f5f9; padding: 8px; }
      .clipped-card { width: 140px; overflow-x: hidden; padding: 8px; }
      .row { display: flex; align-items: center; }
    </style>
    <div id="bad">
      <div id="right-card" class="bordered-card">
        <button id="overflow-right" style="width:180px;white-space:nowrap">Exceeds border right</button>
      </div>
      <div id="left-card" class="bg-card">
        <a id="overflow-left" href="#left" style="display:inline-block;margin-left:-24px">Exceeds bg left</a>
      </div>
      <div id="clip-card" class="clipped-card">
        <div id="overflow-clip" role="button" style="width:180px">Clipped control</div>
      </div>
      <div id="overlap-row" class="row">
        <button id="sib-a" style="width:90px;height:32px">First</button>
        <button id="sib-b" style="width:90px;height:32px;margin-left:-16px">Second</button>
      </div>
    </div>
    <div id="clean">
      <div class="bordered-card" style="width:220px;display:flex;flex-wrap:wrap;gap:8px">
        <button>Wrapped one</button>
        <button>Wrapped two</button>
        <button>Wrapped three</button>
        <button>Wrapped four</button>
      </div>
      <div class="row" style="margin-top:8px">
        <button style="border:1px solid #999;padding:6px 10px">Left</button>
        <button style="border:1px solid #999;padding:6px 10px;margin-left:-1px">Right</button>
      </div>
      <div class="bordered-card" style="width:160px;margin-top:8px">
        <div role="tablist" style="display:flex;gap:8px;overflow-x:auto">
          <button role="tab" style="flex:none;width:90px">Tab One</button>
          <button role="tab" style="flex:none;width:90px">Tab Two</button>
          <button role="tab" style="flex:none;width:90px">Tab Three</button>
          <button role="tab" style="flex:none;width:90px">Tab Four</button>
        </div>
      </div>
      <p style="width:180px;line-height:24px">
        Read <a href="#terms">our very long terms of service agreement</a> and <a href="#privacy">privacy policy</a> before continuing.
      </p>
      <div class="bordered-card" style="position:relative;width:120px">
        <button>Base</button>
        <div style="position:absolute;top:100%;left:0;width:200px;background:#fff;border:1px solid #ccc;padding:4px">
          <button style="width:180px">Dropdown item</button>
        </div>
        <button style="position:absolute;top:-8px;right:-20px;width:48px">Badge</button>
        <button style="position:fixed;inset:0;width:40px;height:40px;pointer-events:none">Fixed</button>
        <button style="display:none;width:300px">Hidden</button>
        <button style="visibility:hidden;width:300px">Invisible</button>
        <button style="opacity:0;width:300px">Transparent</button>
        <button style="width:0;height:0;padding:0;border:0;overflow:hidden"></button>
        <button class="ignored" style="width:300px">Ignored</button>
      </div>
    </div>
  `);

  const badResult = await assertControlFit(page, {root: '#bad'}, {equal() {}});
  assert.equal(badResult.checked, 5);
  assert.equal(badResult.violations.length, 4);
  assert.ok(badResult.violations.some(v => v.kind === 'container-overflow' && v.target === 'button#overflow-right' && v.container === 'div#right-card.bordered-card'));
  assert.ok(badResult.violations.some(v => v.kind === 'container-overflow' && v.target === 'a#overflow-left' && v.container === 'div#left-card.bg-card'));
  assert.ok(badResult.violations.some(v => v.kind === 'container-overflow' && v.target === 'div#overflow-clip' && v.container === 'div#clip-card.clipped-card'));
  assert.ok(badResult.violations.some(v => v.kind === 'sibling-overlap' && v.target === 'button#sib-a' && v.other === 'button#sib-b'));
  await assert.rejects(assertControlFit(page, {root: '#bad'}), /Control fit failed.*overflow-right.*sibling-overlap/);

  const cleanResult = await assertControlFit(page, {root: '#clean', ignoreSelector: '.ignored'});
  assert.equal(cleanResult.violations.length, 0);
  assert.ok(cleanResult.checked >= 12);

  await assert.rejects(
    assertLocaleFit(page, {
      locales: ['en', 'de'],
      checkControlFit: true,
      async switchLocale(locale, target) {
        const label = locale === 'en' ? 'Save' : 'Einstellungen speichern';
        await target.setContent(`<!doctype html><html lang="${locale}"><div style="width:100px;border:1px solid #ccc;padding:4px"><button style="white-space:nowrap">${label}</button></div></html>`);
      },
    }),
    /Locale fit failed[\s\S]*\[de 1365x900\][\s\S]*Control fit failed/,
  );

  const suiteDir = path.join(root, '.agents/qa');
  await mkdir(suiteDir, {recursive: true});
  await writeFile(path.join(suiteDir, 'config.json'), JSON.stringify({name: 'control-fit-contract', browser: {actionDelayMs: 0}}));
  await writeFile(path.join(suiteDir, 'suite.mjs'), `export const cases = [
    {id: 'control-pass', surface: 'website', async run(qa) {
      const p = await (await qa.browser()).newPage();
      await p.setContent('<div style="width:200px;border:1px solid #ccc;padding:8px"><button>Save</button></div>');
      const res = await qa.assertControlFit(p);
      qa.assert.equal(res.checked, 1);
      await p.close();
    }},
    {id: 'control-fail', surface: 'website', async run(qa) {
      const p = await (await qa.browser()).newPage();
      await p.setContent('<div style="width:80px;border:1px solid #ccc;padding:4px"><button style="width:140px;white-space:nowrap">Overflowing action</button></div>');
      await qa.assertControlFit(p);
    }},
  ];`);
  const cli = new URL('../scripts/qa.mjs', import.meta.url).pathname;
  const runResult = await command(process.execPath, [cli, 'run', '--root', root, '--output', path.join(root, 'results')], {
    env: {...process.env, QA_STATE_DIR: path.join(root, 'state')},
  });
  assert.equal(runResult.code, 1, runResult.stdout + runResult.stderr);
  const report = JSON.parse(await readFile(path.join(root, 'results/report.json'), 'utf8'));
  assert.equal(report.results[0].status, 'pass');
  assert.equal(report.results[0].assertions, 2);
  assert.equal(report.results[1].status, 'fail');
  assert.match(report.results[1].reason, /Control fit failed.*container-overflow/);

  await t.test('checks form inputs, cross-parent overlaps, sticky/trapped fixed containment, and hit targets', async () => {
    await page.setViewportSize({width: 390, height: 420});
    await page.setContent(`
      <style>
        body { margin: 8px; font: 14px/20px sans-serif; }
        .card { width: 140px; border: 1px solid #cbd5e1; padding: 8px; }
        .grid2 { display: grid; grid-template-columns: 110px 1fr; gap: 8px; width: 220px; }
      </style>
      <div id="bad-forms">
        <div class="card">
          <label for="start-date">Start date</label>
          <input id="start-date" type="date" value="2026-12-14" style="width:180px;box-sizing:border-box">
        </div>
        <div class="grid2" style="margin-top:8px">
          <div><input id="month-pick" type="month" value="2027-02" style="width:150px;box-sizing:border-box"></div>
          <div style="display:flex;gap:4px"><button id="dur-1">1</button><button id="dur-2">2</button></div>
        </div>
        <div style="display:flex;margin-top:8px">
          <div style="position:sticky;top:0"><button id="sticky-a" style="width:90px">Sticky</button></div>
          <div><button id="flow-b" style="margin-left:-16px;width:90px">Next</button></div>
        </div>
        <div style="display:contents;overflow:hidden">
          <button id="contents-a" style="width:90px;height:30px">Alpha</button>
          <button id="contents-b" style="width:90px;height:30px;margin-left:-16px">Beta</button>
        </div>
        <div style="display:contents;contain:layout">
          <button id="contents-fixed" style="position:fixed;bottom:4px;left:4px;pointer-events:none">Safe fixed</button>
        </div>
        <span id="inline-contain" style="contain:layout">
          <button id="inline-fixed" style="position:fixed;bottom:24px;left:4px;pointer-events:none">Safe inline fixed</button>
        </span>
        <div id="contain-paint" style="contain:paint;width:100px;height:40px;margin-top:4px">
          <button id="paint-clipped" style="width:220px;height:36px;text-align:left">Paint clipped</button>
        </div>
        <div id="contain-host" style="contain:layout;margin-top:8px;height:40px">
          <div id="trapped-sheet" role="dialog" style="position:fixed;inset:0">
            <p>Private patient note: tc 12345678901</p>
            <button id="sheet-close" style="position:absolute;top:4px;right:4px">Close</button>
          </div>
          <dialog id="modal-dialog"><button id="modal-save" style="width:300px">Save modal</button></dialog>
        </div>
      </div>
      <div id="occluded-wrap" style="position:relative;margin-top:16px;width:200px;height:48px">
        <button id="covered-btn" style="width:140px;height:36px">Blocked action</button>
        <div id="blocker" style="position:absolute;inset:0;background:rgba(0,0,0,0.2)"></div>
      </div>
      <div id="escaped-wrap" style="position:relative;margin-top:8px;width:160px;height:40px">
        <div style="overflow:hidden;width:20px;height:40px">
          <button id="abs-escaped" style="position:absolute;top:0;left:40px;width:100px;height:32px">Abs escaped</button>
        </div>
        <div id="escaped-abs-blocker" style="position:absolute;inset:0;background:rgba(0,0,0,0.1)"></div>
      </div>
      <div id="outer-clip" style="overflow:hidden;width:100px;margin-top:8px">
        <div id="inner-scope">
          <button id="clipped-hit" style="width:220px;height:36px;text-align:left">Partly visible</button>
        </div>
      </div>
      <div id="shadow-and-disabled" style="margin-top:8px;position:relative">
        <div id="shadow-host" role="button" tabindex="0"></div>
        <fieldset disabled style="border:0;padding:0;margin:4px 0 0;position:relative">
          <button id="fieldset-btn">Disabled btn</button>
          <div style="position:absolute;inset:0"></div>
        </fieldset>
      </div>
      <div id="clean-forms" style="margin-top:16px">
        <div style="display:grid;grid-template-columns:1fr;gap:8px;width:220px">
          <label style="display:flex;align-items:center;gap:6px"><input id="agree-box" type="checkbox"> Agree</label>
          <input id="clean-date" type="date" value="2026-12-14" style="width:100%;box-sizing:border-box">
          <button id="clean-submit">Submit</button>
        </div>
        <div style="height:600px"></div>
        <button id="below-fold">Below fold</button>
      </div>
    `);
    await page.evaluate(() => {
      const host = document.querySelector('#shadow-host');
      const rootShadow = host.attachShadow({mode: 'open'});
      const span = document.createElement('span');
      span.textContent = 'Shadow action';
      rootShadow.appendChild(span);
    });

    const formsResult = await assertControlFit(page, {root: '#bad-forms', checkHitTarget: true}, noThrow);
    assert.ok(formsResult.violations.some(v => v.kind === 'container-overflow' && v.target === 'input#start-date' && v.label === 'Start date'), JSON.stringify(formsResult.violations));
    assert.ok(formsResult.violations.some(v => v.kind === 'control-overlap' && v.target === 'input#month-pick' && v.other === 'button#dur-1'), JSON.stringify(formsResult.violations));
    assert.ok(formsResult.violations.some(v => v.kind === 'control-overlap' && v.target === 'button#sticky-a' && v.other === 'button#flow-b'), JSON.stringify(formsResult.violations));
    assert.ok(formsResult.violations.some(v => v.kind === 'sibling-overlap' && v.target === 'button#contents-a' && v.other === 'button#contents-b'), JSON.stringify(formsResult.violations));
    assert.ok(!formsResult.violations.some(v => v.kind === 'fixed-in-contain' && v.target === 'button#contents-fixed'), JSON.stringify(formsResult.violations));
    assert.ok(!formsResult.violations.some(v => v.kind === 'fixed-in-contain' && v.target === 'button#inline-fixed'), JSON.stringify(formsResult.violations));
    assert.ok(!formsResult.violations.some(v => v.kind === 'occluded' && v.target === 'button#paint-clipped'), JSON.stringify(formsResult.violations));
    const trapped = formsResult.violations.find(v => v.kind === 'fixed-in-contain' && v.target === 'div#trapped-sheet' && v.container === 'div#contain-host');
    assert.ok(trapped, JSON.stringify(formsResult.violations));
    assert.equal(trapped.label, undefined);
    await assert.rejects(assertControlFit(page, {root: '#trapped-sheet', checkHitTarget: true}), /fixed-in-contain/);
    assert.ok(!JSON.stringify(formsResult.violations).includes('12345678901'));
    assert.ok(formsResult.hitChecked >= 6);

    await page.evaluate(() => document.querySelector('#modal-dialog').showModal());
    const modalResult = await assertControlFit(page, {root: '#contain-host dialog#modal-dialog', checkHitTarget: true});
    assert.equal(modalResult.hitChecked, 1);
    assert.equal(modalResult.violations.length, 0);
    await page.evaluate(() => document.querySelector('#modal-dialog').close());

    const occludedResult = await assertControlFit(page, {root: '#occluded-wrap', checkHitTarget: true}, noThrow);
    assert.equal(occludedResult.hitChecked, 1);
    assert.ok(occludedResult.violations.some(v => v.kind === 'occluded' && v.target === 'button#covered-btn' && v.blocker === 'div#blocker'), JSON.stringify(occludedResult.violations));

    const escapedResult = await assertControlFit(page, {root: '#escaped-wrap', checkHitTarget: true}, noThrow);
    assert.equal(escapedResult.hitChecked, 1);
    assert.equal(escapedResult.violations.filter(v => v.kind === 'occluded').length, 1, JSON.stringify(escapedResult.violations));

    const outerClipHit = await assertControlFit(page, {root: '#inner-scope', checkHitTarget: true});
    assert.equal(outerClipHit.hitChecked, 1);

    const shadowAndFieldset = await assertControlFit(page, {root: '#shadow-and-disabled', checkHitTarget: true});
    assert.equal(shadowAndFieldset.hitChecked, 1);

    await page.evaluate(() => document.querySelector('#clean-forms').scrollIntoView(true));
    const cleanResult = await assertControlFit(page, {root: '#clean-forms', checkHitTarget: true});
    assert.equal(cleanResult.violations.length, 0);
    assert.equal(cleanResult.hitChecked, 3);
  });

  await t.test('detects occluded fixed button escaping static overflow clipping', async () => {
    await page.setViewportSize({width: 390, height: 420});
    await page.setContent(`<!doctype html><html><body style="margin:12px">
      <div id="fixed-wrap" style="overflow:hidden;width:120px;height:40px">
        <button id="fixed-escaped" style="position:fixed;top:16px;left:16px;width:120px;height:32px">Fixed escaped</button>
      </div>
      <div id="fixed-blocker" style="position:fixed;inset:0;background:rgba(0,0,0,0.1)"></div>
    </body></html>`);
    const fixedEscaped = await assertControlFit(page, {root: '#fixed-wrap', checkHitTarget: true}, noThrow);
    assert.equal(fixedEscaped.hitChecked, 1);
    assert.ok(fixedEscaped.violations.some(v => v.kind === 'occluded' && v.target === 'button#fixed-escaped'), JSON.stringify(fixedEscaped.violations));
  });

  await t.test('catches native 320px month overflow/overlap without forced input width', async () => {
    await page.setViewportSize({width: 320, height: 420});
    await page.setContent(`<!doctype html><html><body style="margin:12px">
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;padding:12px;border:1px solid #ccc">
        <div style="min-width:0;border:1px solid #ddd;padding:6px"><input id="native-month" type="month" value="2027-02" style="font-size:16px"></div>
        <div style="min-width:0;display:flex;gap:4px"><button id="m1">1</button><button id="m2">2</button></div>
      </div>
    </body></html>`);
    const native320 = await assertControlFit(page, {checkHitTarget: true}, noThrow);
    assert.ok(native320.violations.some(v => v.kind === 'container-overflow' || v.kind === 'control-overlap'), JSON.stringify(native320.violations));
  });

  await t.test('catches containment traps placed on documentElement', async () => {
    await page.setViewportSize({width: 390, height: 420});
    await page.setContent('<!doctype html><html style="contain:layout;width:200px"><body style="margin:0"><button id="root-trapped" style="position:fixed;right:0;top:0">Fixed</button></body></html>');
    const htmlTrap = await assertControlFit(page, {}, noThrow);
    assert.ok(htmlTrap.violations.some(v => v.kind === 'fixed-in-contain' && v.container === 'html'), JSON.stringify(htmlTrap.violations));
  });
});

test('failures capture scrubbed failedRequests, pendingRequests, and open-page scrollY and viewport across closed pages', {skip: !process.env.QA_BROWSER_EXECUTABLE}, async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'qa-request-diag-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const diagSecret = 'diag_secret_token_9876';
  const pendingSockets = [];
  const server = createServer((req, res) => {
    const pathname = new URL(req.url, `http://${req.headers.host}`).pathname;
    if (pathname.startsWith('/api/fail')) {
      res.writeHead(500).end('boom');
      return;
    }
    if (pathname.startsWith('/api/hang')) {
      pendingSockets.push(res);
      return;
    }
    if (pathname === '/page') {
      res.setHeader('content-type', 'text/html');
      res.end(`<!doctype html><title>Diag</title><script>
        window.requestsDispatched = Promise.allSettled([
          fetch('/analytics?en=page_view&token=' + ${JSON.stringify(diagSecret)}),
          fetch('/api/fail/${diagSecret}?token=' + ${JSON.stringify(diagSecret)}),
          fetch('http://127.0.0.1:1/dead/${diagSecret}?key=' + ${JSON.stringify(diagSecret)}),
        ]);
        fetch('/api/hang/${diagSecret}?key=' + ${JSON.stringify(diagSecret)}).catch(() => {});
      </script>`);
      return;
    }
    if (pathname === '/open-page') {
      res.setHeader('content-type', 'text/html');
      res.end('<!doctype html><body style="margin:0;height:2400px"><button>Top</button></body>');
      return;
    }
    res.setHeader('content-type', 'text/html');
    res.end('<!doctype html><title>Clean</title><button>OK</button>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    for (const res of pendingSockets) res.destroy();
    server.closeAllConnections();
    server.close();
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  await mkdir(path.join(root, '.agents/qa'), {recursive: true});
  await writeFile(path.join(root, '.agents/qa/config.json'), JSON.stringify({
    name: 'request-diagnostics-contract',
    baseUrl: base,
    browser: {actionDelayMs: 0},
    telemetry: {urls: ['**/analytics*']},
  }));
  await writeFile(path.join(root, '.agents/qa/suite.mjs'), `export const cases = [
    {id: 'closed-failure', surface: 'website', async run(qa) {
      await qa.secret('QA_DIAG_SECRET');
      const page = await (await qa.browser()).newPage();
      try {
        await page.goto(qa.config.baseUrl + '/page?session=private');
        await page.evaluate(() => window.requestsDispatched);
        await page.waitForTimeout(100);
        throw new Error('Journey failed while requests were broken or pending');
      } finally {
        await page.close();
      }
    }},
    {id: 'open-failure', surface: 'website', async run(qa) {
      const page = await (await qa.browser()).newPage();
      await page.setViewportSize({width: 800, height: 600});
      await page.goto(qa.config.baseUrl + '/open-page?tab=1');
      await page.evaluate(() => window.scrollTo(0, 240));
      qa.assert.equal(1, 2, 'Scrolled page assertion failed');
    }},
    {id: 'clean-after', surface: 'website', async run(qa) {
      const page = await (await qa.browser()).newPage();
      await page.goto(qa.config.baseUrl + '/clean');
      qa.assert.equal(await page.title(), 'Clean');
      await page.close();
    }},
  ];`);

  const cli = new URL('../scripts/qa.mjs', import.meta.url).pathname;
  const result = await command(
    process.execPath,
    [cli, 'run', '--root', root, '--output', path.join(root, 'results')],
    {env: {...process.env, QA_STATE_DIR: path.join(root, 'private'), QA_DIAG_SECRET: diagSecret}},
  );
  assert.equal(result.code, 1, result.stdout + result.stderr);
  const reportText = await readFile(path.join(root, 'results/report.json'), 'utf8');
  assert.ok(!reportText.includes(diagSecret), 'Secrets must not appear in report.json');
  assert.ok(!result.stdout.includes(diagSecret), 'Secrets must not appear in stdout');
  assert.ok(!reportText.includes('?token='), 'Query strings must be scrubbed from report.json');
  assert.ok(!reportText.includes('?key='), 'Query strings must be scrubbed from report.json');

  const [closedFailure, openFailure, cleanAfter] = JSON.parse(reportText).results;
  assert.equal(closedFailure.status, 'fail');
  assert.deepEqual(closedFailure.pages, [{url: `${base}/page`}]);
  assert.equal(closedFailure.failedRequests.length, 2, JSON.stringify(closedFailure.failedRequests));
  assert.ok(closedFailure.failedRequests.some(req => req.url === `${base}/api/fail/[hidden]` && req.status === 500));
  assert.ok(closedFailure.failedRequests.some(req => req.url === 'http://127.0.0.1:1/dead/[hidden]' && typeof req.reason === 'string' && req.reason.length > 0));
  assert.ok(!closedFailure.failedRequests.some(req => req.url.includes('/analytics')));
  assert.deepEqual(closedFailure.pendingRequests, [{method: 'GET', url: `${base}/api/hang/[hidden]`}]);
  assert.match(result.stdout, new RegExp(`^ {2}failed-request ${base}/api/fail/\\[hidden\\] 500$`, 'm'));
  assert.match(result.stdout, new RegExp(`^ {2}failed-request http://127\\.0\\.0\\.1:1/dead/\\[hidden\\] `, 'm'));
  assert.match(result.stdout, new RegExp(`^ {2}pending-request GET ${base}/api/hang/\\[hidden\\]$`, 'm'));

  assert.equal(openFailure.status, 'fail');
  assert.equal(openFailure.pages[0].url, `${base}/open-page`);
  assert.equal(openFailure.pages[0].scrollY, 240);
  assert.deepEqual(openFailure.pages[0].viewport, {width: 800, height: 600});
  assert.ok((await stat(openFailure.pages[0].screenshot)).size > 0);
  assert.equal(openFailure.failedRequests, undefined);
  assert.equal(openFailure.pendingRequests, undefined);

  assert.equal(cleanAfter.status, 'pass');
  assert.equal(cleanAfter.failedRequests, undefined);
  assert.equal(cleanAfter.pendingRequests, undefined);
});
