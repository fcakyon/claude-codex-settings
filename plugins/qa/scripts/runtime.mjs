import assert from 'node:assert/strict';
import {tabTo} from './keyboard.mjs';
import {command, Blocked} from './process.mjs';
import {androidInstrumentation, sqliteQuery} from './native.mjs';
import {macos, assertSwiftTests} from './macos.mjs';
import {createMcpChecks} from './mcp.mjs';
export {command, Blocked} from './process.mjs';
import {mkdir, readFile, writeFile, realpath} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {homedir} from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {inspect, stripVTControlCharacters} from 'node:util';
import {chromium, webkit} from 'playwright-core';
import {importCookies} from './session.mjs';
import {signIn, checkOAuthRedirect, assertDirectRedirect} from './auth.mjs';
import {withNetwork} from './network.mjs';
import {createMediaChecks} from './media.mjs';
import {emulateTouch, gestures, touchGesture} from './touch.mjs';
import {assertScrollReachable, assertScrollStability} from './scroll.mjs';
import {assertLayout, assertLabelFitsHeight, assertControlFit, assertInlineAlignment, assertLocaleFit, assertTextFit, overflow} from './layout.mjs';
import {captureAudio} from './audio.mjs';
import {assertPerformance, describeCost, heaviest, httpCost, isHeavy, matchesRequest, responseCost} from './performance.mjs';

export function privateDirectory(root, config) {
  return process.env.QA_STATE_DIR || path.join(homedir(), '.local', 'share', 'project-qa', config.stateGroup || config.name + '-' + createHash('sha256').update(root).digest('hex').slice(0, 8));
}

// Every credential handed to a case through qa.secret, so failure output can hide it wherever a tool echoes it.
const secrets = new Set();
// Tools echo URLs, typed values and request headers, so queries and known credentials never leave the runner.
const scrub = text => [...secrets].reduce((out, value) => out.replaceAll(value, '[hidden]'), text.replace(/([a-z][\w+.-]*:\/\/[^\s"'?#]+)[?#][^\s"']*/g, '$1'));

export async function secret(name, stateDir) {
  const value = process.env[name] || JSON.parse(await readFile(path.join(stateDir, 'credentials.json'), 'utf8').catch(error => {
    if (error.code === 'ENOENT') return '{}';
    throw error;
  }))[name];
  if (!value) throw new Blocked(`Missing credential ${name}. Set it in the environment or in ${path.join(stateDir, 'credentials.json')}.`);
  return value;
}

// Keep what a reader needs to act: the compared values, the suite lines that threw and the tool's call log.
export function failure(error, root) {
  const [summary, ...rest] = scrub(stripVTControlCharacters(String(error.message))).split('\n');
  const asserted = error.code === 'ERR_ASSERTION' && error.operator !== 'fail';
  // Values are cut after scrubbing, so a cut can never split a credential out of reach of the scrub.
  const show = value => scrub(inspect(value, {depth: 2, breakLength: Infinity, maxArrayLength: 10})).slice(0, 120);
  const reason = `${error.name}: ${summary}` + (asserted ? ` (actual ${show(error.actual)}, expected ${show(error.expected)})` : '');
  const at = [];
  for (const line of String(error.stack).split('\n')) {
    const match = line.match(/^\s+at .*?((?:file:\/\/)?\/[^\s)]+):(\d+):\d+\)?$/);
    const file = match && fileURLToPath(new URL(match[1], 'file:///'));
    const frame = file?.startsWith(root + path.sep) && !file.includes(`${path.sep}node_modules${path.sep}`) && `${path.relative(root, file)}:${match[2]}`;
    if (frame && !at.includes(frame) && at.length < 3) at.push(frame);
  }
  // Request call logs list every header, cookies included, and no header explains a failure.
  const detail = asserted ? [] : rest.map(line => line.trim()).filter(line => line && !line.startsWith('===') && !/^- [\w-]+: /.test(line)).slice(0, 10);
  return {reason, ...(at.length && {at}), ...(detail.length && {detail})};
}

export function telemetryEvent(url, body) {
  const u = new URL(url);
  if (body?.trim().startsWith('{')) {
    const data = JSON.parse(body || '{}');
    return {transport: 'relay', events: (data.events || []).map(event => ({name: event.name, params: Object.keys(event.params || {})})), version: data.user_properties?.extension_version?.value};
  }
  return {transport: 'google', events: [{name: u.searchParams.get('en') || new URLSearchParams(body || '').get('en') || 'collect'}]};
}

export async function resolveBrowserExecutable(config, stateDir, engine = 'chromium') {
  if (engine === 'webkit') return existsSync(webkit.executablePath()) ? webkit.executablePath() : null;
  if (engine !== 'chromium') throw new Error('Choose --browser chromium or --browser webkit');
  const configured = process.env.QA_BROWSER_EXECUTABLE || config?.browser?.executablePath || await secret('QA_BROWSER_EXECUTABLE', stateDir).catch(() => null);
  if (configured) return configured;
  try {
    const candidate = chromium.executablePath();
    if (candidate && existsSync(candidate)) return candidate;
  } catch {
    // No downloaded Playwright browser available.
  }
  return null;
}

export function resolveExtensionPath(root, config, override, engine) {
  if (engine === 'webkit') return null;
  const raw = override || process.env.QA_EXTENSION_DIST || config?.extension;
  return raw ? path.resolve(root, raw) : null;
}

export async function openBrowser(config, stateDir, telemetry, extensionOverride, engine = 'chromium') {
  const executablePath = await resolveBrowserExecutable(config, stateDir, engine);
  if (engine === 'webkit' && !executablePath) throw new Blocked('Install Playwright WebKit in the QA plugin with node node_modules/playwright-core/cli.js install --with-deps webkit');
  if (!executablePath) throw new Blocked(`Missing credential QA_BROWSER_EXECUTABLE. Set it in the environment, install Playwright Chromium, or add it to ${path.join(stateDir, 'credentials.json')}.`);
  const extensionTarget = resolveExtensionPath(config.root, config, extensionOverride, engine);
  let extension = null;
  if (extensionTarget) {
    try {
      extension = await realpath(extensionTarget);
    } catch (error) {
      throw new Error(`Extension directory not found: ${extensionTarget}`, {cause: error});
    }
  }
  const type = engine === 'webkit' ? webkit : chromium;
  const context = await type.launchPersistentContext('', {
    headless: process.env.QA_HEADED !== '1', slowMo: config.browser?.actionDelayMs ?? 500,
    viewport: {width: 1365, height: 900}, locale: 'en-US', serviceWorkers: 'allow',
    ...(engine === 'chromium' && {
      executablePath,
      ignoreDefaultArgs: ['--disable-extensions', '--disable-component-update'],
      args: ['--enable-unsafe-extension-debugging'],
    }),
  });
  const sessionPath = path.join(stateDir, engine === 'webkit' ? 'session.webkit.json' : 'session.json');
  context.setDefaultTimeout(20000);
  const telemetryRequests = new WeakSet();
  context.qaTelemetryRequests = telemetryRequests;
  const patterns = config.telemetry?.urls || ['**://*.google-analytics.com/**', '**://*.analytics.google.com/g/collect*'];
  for (const pattern of patterns) await context.route(pattern, async route => {
    telemetryRequests.add(route.request());
    telemetry.push(telemetryEvent(route.request().url(), route.request().postData()));
    await route.fulfill({status: 204, headers: {'access-control-allow-origin': route.request().headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST, GET, OPTIONS'}});
  });
  try {
    const saved = await readFile(sessionPath, 'utf8').catch(error => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    if (saved) await context.setStorageState(JSON.parse(saved));
    context.qaSave = async () => {
      const state = await context.storageState();
      state.origins = state.origins.filter(item => /^https?:/.test(item.origin));
      await writeFile(sessionPath, JSON.stringify(state), {mode: 0o600});
    };
    if (extension) {
      const cdp = await context.browser().newBrowserCDPSession();
      const {id} = await cdp.send('Extensions.loadUnpacked', {path: extension});
      context.qaExtensionId = id;
    }
  } catch (error) { await context.close(); throw error; }
  return context;
}

/**
 * Observe requests emitted during `run` (or `durationMs`) and enforce `forbidden` and `max` budgets.
 */
export async function assertRequestBudget(page, optionsOrRun = {}, maybeRun, check = assert) {
  const options = typeof optionsOrRun === 'function' ? {} : (optionsOrRun ?? {});
  const action = typeof optionsOrRun === 'function' ? optionsOrRun : (maybeRun ?? options.run);
  const {forbidden = [], max = {}, durationMs = 1500} = options;
  const maxEntries = Object.entries(max);
  check.ok(forbidden.length + maxEntries.length > 0, 'assertRequestBudget requires at least one forbidden or max rule');
  const captured = [];
  const onRequest = request => captured.push(request.url());
  page.on('request', onRequest);
  try {
    if (typeof action === 'function') await action();
    else await page.waitForTimeout(durationMs);
  } finally {
    page.off('request', onRequest);
  }
  const counts = {};
  const match = pattern => captured.filter(url => matchesRequest(url, pattern));
  for (const pattern of forbidden) {
    const matched = match(pattern);
    const key = String(pattern);
    counts[key] = matched.length;
    check.equal(
      matched.length,
      0,
      matched.length ? `Forbidden request matched ${key}: ${matched.slice(0, 5).map(scrub).join(', ')}` : '',
    );
  }
  for (const [pattern, limit] of maxEntries) {
    const matched = match(pattern);
    counts[pattern] = matched.length;
    check.ok(
      matched.length <= limit,
      matched.length > limit
        ? `Request budget exceeded for ${pattern}: observed ${matched.length}, limit ${limit} (${matched.slice(0, 5).map(scrub).join(', ')})`
        : '',
    );
  }
  return {totalRequests: captured.length, counts};
}

async function withDeadline(promise, ms, fallback) {
  let timer;
  try {
    return await Promise.race([
      promise.catch(() => fallback),
      new Promise(resolve => { timer = setTimeout(() => resolve(fallback), ms); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function captureVisibleControls(page) {
  const labels = await withDeadline(page.evaluate(() => {
    const seen = new Set();
    const out = [];
    for (const el of document.querySelectorAll('button, a, [role="button"], [role="link"]')) {
      const aria = el.getAttribute('aria-label');
      if (!(aria || el.textContent || '').trim()) continue;
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      const text = (aria || el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
      if (!text || seen.has(text)) continue;
      seen.add(text);
      out.push(text);
      if (out.length >= 50) break;
    }
    return out;
  }), 2000, []);
  const seen = new Set();
  const out = [];
  for (const raw of labels) {
    const clipped = scrub(raw).slice(0, 60).trim();
    if (!clipped || seen.has(clipped)) continue;
    seen.add(clipped);
    out.push(clipped);
    if (out.length >= 15) break;
  }
  return out;
}

async function capturePageState(page) {
  const fallbackViewport = page.viewportSize();
  const state = await withDeadline(page.evaluate(() => ({
    scrollY: Math.round(window.scrollY),
    viewport: {width: window.innerWidth, height: window.innerHeight},
  })), 2000, null);
  const viewport = state?.viewport || fallbackViewport;
  return {
    ...(state?.scrollY !== undefined && {scrollY: state.scrollY}),
    ...(viewport && {viewport}),
  };
}

export async function runSuite(root, {browser, filter = [], exclude = [], readOnly = false, output, baseUrl, extension} = {}) {
  root = await realpath(root);
  const config = JSON.parse(await readFile(path.join(root, '.agents/qa/config.json'), 'utf8'));
  config.root = root;
  config.baseUrl = baseUrl ?? config.baseUrl;
  const effectiveExtension = resolveExtensionPath(root, config, extension, browser);
  if (effectiveExtension) config.extension = effectiveExtension;
  const stateDir = privateDirectory(root, config);
  await mkdir(stateDir, {recursive: true, mode: 0o700});
  const outputDir = output || path.join(stateDir, 'runs', new Date().toISOString().replaceAll(':', '-'));
  await mkdir(outputDir, {recursive: true, mode: 0o700});
  const {cases} = await import(pathToFileURL(path.join(root, '.agents/qa/suite.mjs')));
  const unmatched = filter.filter(text => !cases.some(item => item.id.includes(text)));
  if (unmatched.length) throw new Error('No QA case matches --filter ' + unmatched.join(', '));
  const excludedReason = new Map();
  for (const item of cases) {
    if (readOnly && item.mutates) excludedReason.set(item.id, 'mutates');
    else if (exclude.some(text => item.id.includes(text))) excludedReason.set(item.id, 'excluded');
  }
  const wanted = new Set(
    cases
      .filter(item => !excludedReason.has(item.id) && (!filter.length || filter.some(text => item.id.includes(text))))
      .map(item => item.id),
  );
  for (let count = -1; count !== wanted.size;) {
    count = wanted.size;
    for (const item of cases.filter(item => wanted.has(item.id))) {
      for (const id of item.requires || []) {
        if (!excludedReason.has(id)) wanted.add(id);
      }
    }
  }
  const selected = cases.filter(item => wanted.has(item.id));
  if (!selected.length) throw new Error('No QA cases selected. Check --filter, --exclude, --read-only, or suite setup.');
  const omittedCases = cases.filter(item => !selected.includes(item));
  const omittedDetails = omittedCases.map(item => ({id: item.id, reason: excludedReason.get(item.id) || 'filtered'}));
  const report = {
    project: config.name,
    baseUrl: config.baseUrl,
    coverageGaps: config.coverageGaps || [],
    selected: selected.map(item => item.id),
    omitted: omittedCases.map(item => item.id),
    ...(omittedDetails.length ? {omittedDetails} : {}),
    startedAt: new Date().toISOString(),
    root,
    revision: (await command('git', ['rev-parse', 'HEAD'], {cwd: root})).stdout.trim(),
    telemetry: {mode: 'capture', deliveryVerified: false, events: []},
    results: [],
  };
  report.dirty = Boolean((await command('git', ['status', '--porcelain'], {cwd: root})).stdout.trim());
  let browserContext;
  // The last address of every page a case opened, so a failure names the page even after the case closed it, plus uncaught errors and network state.
  const visited = new Map();
  const failedRequests = [];
  const inFlight = new Set();
  const costs = [];
  const isTelemetry = request => Boolean(browserContext?.qaTelemetryRequests?.has(request));
  const watch = page => page
    .on('framenavigated', frame => frame === page.mainFrame() && visited.set(page, scrub(frame.url())))
    .on('pageerror', error => (qa.current.pageErrors ??= []).length < 5 && qa.current.pageErrors.push({url: scrub(page.url()), message: scrub(error.message)}))
    .on('request', request => inFlight.add(request))
    .on('requestfinished', request => {
      inFlight.delete(request);
      if (!['fetch', 'xhr'].includes(request.resourceType()) || isTelemetry(request)) return;
      const current = qa.current;
      // A page closed meanwhile keeps no sizes
      costs.push(responseCost(request).then(cost => isHeavy(cost) && (current.heavyResponses ??= []).push({...cost, url: scrub(cost.url)}), () => {}));
    })
    .on('requestfailed', request => {
      inFlight.delete(request);
      if (!isTelemetry(request) && failedRequests.length < 5) {
        failedRequests.push({url: scrub(request.url()), reason: scrub(request.failure()?.errorText || 'failed')});
      }
    })
    .on('response', response => {
      if (response.status() >= 400 && !isTelemetry(response.request()) && failedRequests.length < 5) {
        failedRequests.push({url: scrub(response.url()), status: response.status()});
      }
    });
  const failureShot = (page, file) => page.screenshot({path: file, timeout: 5000}).then(() => file, () => undefined);
  const layoutCheck = run => (page, options) => run(page, options, qa.assert, async (target, row, failed) => {
    const history = qa.current.layout ??= [];
    const entry = {
      locale: scrub(row.locale), viewport: row.viewport, failed,
      text: row.textFit?.checked, controls: row.controlFit?.checked,
      hits: row.controlFit?.hitChecked, alignment: row.inlineAlignment?.checked,
    };
    history.push(entry);
    // Save the failing size before the matrix restores the viewport or the case closes its page.
    if (failed) {
      const file = path.join(outputDir, `${qa.current.id}-layout-${history.length}.png`);
      entry.screenshot = await failureShot(target, file);
    }
  });
  const qa = {
    root, config, stateDir, outputDir, Blocked, command, androidInstrumentation, sqliteQuery, macos,
    assert: new Proxy(assert, {apply: (target, self, args) => { qa.current.assertions++; return Reflect.apply(target, self, args); }, get: (target, key) => typeof target[key] === 'function' ? (...args) => { qa.current.assertions++; return target[key](...args); } : target[key]}),
    swiftTests: (result, options) => assertSwiftTests(qa.assert, result, options),
    signIn: page => signIn(qa, page),
    assertDirectRedirect: (response, target) => assertDirectRedirect(response, target, qa.assert),
    assertScrollReachable: (page, opts) => assertScrollReachable(page, opts, qa.assert),
    assertScrollStability: (page, opts) => assertScrollStability(page, opts, qa.assert),
    assertLayout: layoutCheck(assertLayout),
    assertInlineAlignment: layoutCheck(assertInlineAlignment),
    assertTextFit: layoutCheck(assertTextFit),
    assertControlFit: layoutCheck(assertControlFit),
    assertLocaleFit: layoutCheck(assertLocaleFit),
    checkOAuthRedirect: opts => checkOAuthRedirect(qa, opts),
    assertRequestBudget: (page, opts, run) => assertRequestBudget(page, opts, run, qa.assert),
    assertPerformance: (options, run) => assertPerformance(options, run, qa.assert, result => {
      (qa.current.performance ??= []).push({...result, responses: result.responses.map(cost => ({...cost, url: scrub(cost.url)}))});
    }),
    httpCost: (url, options) => httpCost(url, options, qa.assert),
    network: (args, run) => withNetwork(qa, args, run),
    emulateTouch, touchGesture, gestures, captureAudio, tabTo,
    telemetry: report.telemetry.events,
    secret: async name => {
      const value = await secret(name, stateDir);
      secrets.add(value);
      return value;
    },
    browser: async () => {
      if (!browserContext) {
        browserContext = await openBrowser(config, stateDir, report.telemetry.events, effectiveExtension, browser);
        if (effectiveExtension) report.extensionVersion = JSON.parse(await readFile(path.join(effectiveExtension, 'manifest.json'), 'utf8')).version;
        browserContext.pages().forEach(watch);
        browserContext.on('page', watch);
      }
      report.browser = {engine: browserContext.browser().browserType().name(), version: browserContext.browser().version(), headless: process.env.QA_HEADED !== '1', actionDelayMs: config.browser?.actionDelayMs ?? 500};
      return browserContext;
    },
    reuseCookies: async origins => {
      let endpoint = process.env.QA_SOURCE_CDP;
      if (!endpoint) {
        const profile = await secret('QA_SOURCE_PROFILE', stateDir);
        const [port, target] = (await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).trim().split('\n');
        endpoint = `ws://127.0.0.1:${port}${target}`;
      }
      for (const origin of origins) assert.ok(config.authOrigins?.includes(origin), `Cookie origin is not configured: ${origin}`);
      const cookies = await importCookies(endpoint, origins);
      const context = await qa.browser();
      for (const {name, domain, path} of await context.cookies(origins)) await context.clearCookies({name, domain, path});
      await context.addCookies(cookies);
      return cookies.length;
    },
    evidence: (name, value) => { qa.current.evidence[name] = value; },
    assertLabelFitsHeight: (control, selector) => assertLabelFitsHeight(control, selector, qa.assert),
    overflow,
    screenshot: async (page, name) => {
      const filename = path.join(outputDir, `${qa.current.id}-${name}.png`);
      await page.screenshot({path: filename});
      qa.current.evidence[name] = filename;
    },
    http: async (url, options = {}) => {
      const response = await fetch(url, {...options, signal: AbortSignal.timeout(30000)});
      return response;
    },
  };
  qa.mcp = createMcpChecks(qa.assert);
  qa.media = createMediaChecks(qa.assert);
  qa.videoState = qa.media.videoState;
  qa.advancingVideo = qa.media.advancingVideo;
  qa.observeSkip = qa.media.observeSkip;
  try {
    for (const item of selected) {
      const start = Date.now();
      qa.current = {id: item.id, surface: item.surface, status: 'running', assertions: 0, evidence: {}};
      visited.clear();
      failedRequests.length = 0;
      inFlight.clear();
      try {
        if (browser === 'webkit' && (extension || [item.surface, item.capabilities].flat().some(label => /(?:^|\/)extension(?:-ui)?(?:$|\/)/.test(label)))) {
          throw new Blocked('Extension journeys require Chromium');
        }
        const missing = (item.requires || []).filter(id => !report.results.some(result => result.id === id && result.status === 'pass'));
        if (missing.length) {
          const omittedPrereqs = missing.filter(id => excludedReason.has(id)).map(id => `${id} (${excludedReason.get(id)})`);
          throw new Blocked(
            'Required journey did not pass: ' + missing.join(', ') +
            (omittedPrereqs.length ? ` (omitted: ${omittedPrereqs.join(', ')})` : ''),
          );
        }
        await item.run(qa);
        if (qa.current.pageErrors && !item.allowPageErrors) throw Object.assign(new Error(qa.current.pageErrors[0].message), {name: 'Uncaught page error'});
        assert.ok(qa.current.assertions > 0, 'Case completed without an explicit outcome assertion');
        qa.current.status = 'pass';
      } catch (error) {
        if (error instanceof Blocked) Object.assign(qa.current, {status: 'blocked', reason: scrub(error.message)});
        else {
          Object.assign(qa.current, {status: 'fail'}, failure(error, root));
          const scrubbedFailed = failedRequests.slice(0, 5).map(entry => ({
            url: scrub(entry.url),
            ...(entry.status !== undefined ? {status: entry.status} : {reason: scrub(entry.reason)}),
          }));
          const pendingRequests = [...inFlight]
            .filter(request => !isTelemetry(request))
            .slice(0, 5)
            .map(request => ({method: request.method(), url: scrub(request.url())}));
          if (scrubbedFailed.length) qa.current.failedRequests = scrubbedFailed;
          if (pendingRequests.length) qa.current.pendingRequests = pendingRequests;
          // A screenshot must never hang or replace the error, so a page that cannot take one keeps only its address.
          if (visited.size) qa.current.pages = await Promise.all([...visited].map(async ([page, url], index) => {
            const file = path.join(outputDir, `${item.id}-failure-${index + 1}.png`);
            if (page.isClosed()) return {url};
            const [screenshot, pageState, visibleControls] = await Promise.all([
              failureShot(page, file),
              capturePageState(page),
              error.name === 'TimeoutError' ? captureVisibleControls(page) : [],
            ]);
            return {url, ...(screenshot && {screenshot}), ...pageState, ...(visibleControls.length && {visibleControls})};
          }));
        }
      }
      qa.current.durationMs = Date.now() - start;
      await withDeadline(Promise.all(costs.splice(0)), 2000);
      if (qa.current.heavyResponses) qa.current.heavyResponses = heaviest(qa.current.heavyResponses, 5);
      report.results.push(qa.current);
      const {
        status, reason, at = [], detail = [], pages = [], pageErrors = [],
        failedRequests: reportedFailed = [], pendingRequests: reportedPending = [],
        performance: measured = [], heavyResponses = [],
      } = qa.current;
      const lines = [
        `${status.toUpperCase()} ${item.id}${reason ? ': ' + reason : ''}`,
        ...at.map(line => `  at ${line}`),
        ...detail.map(line => `  ${line}`),
        ...(qa.current.layout || []).filter(entry => entry.screenshot).map(entry => '  layout ' + entry.screenshot),
        ...measured.map(({name, budget, median}) => `  performance ${name}: ` + Object.entries(median).map(([key, value]) => `${key} ${value}${key in budget ? '/' + budget[key] : ''}`).join(', ')),
        ...heavyResponses.map(cost => '  heavy-response ' + describeCost(cost)),
        ...pages.flatMap(page => [
          `  page ${page.url}${page.screenshot ? ' ' + page.screenshot : ''}`,
          ...(page.visibleControls?.length ? [`  controls: ${page.visibleControls.join(' | ')}`] : []),
        ]),
        ...pageErrors.map(error => `  pageerror ${error.url} ${error.message}`),
        ...reportedFailed.map(request => `  failed-request ${request.url} ${request.status ?? request.reason}`),
        ...reportedPending.map(request => `  pending-request ${request.method} ${request.url}`),
      ];
      process.stdout.write(lines.join('\n') + '\n');
    }
  } finally {
    if (browserContext) {
      for (const page of browserContext.pages()) await page.evaluate(() => document.querySelectorAll('video').forEach(video => video.pause())).catch(() => {});
      try {
        await browserContext.qaSave();
      } catch (error) { report.results.push({id: 'cleanup.session', status: 'fail', ...failure(error, root)}); }
      try { await browserContext.close(); }
      catch (error) { report.results.push({id: 'cleanup.browser', status: 'fail', ...failure(error, root)}); }
    }
    if (browser && !report.browser && report.results.every(item => item.status === 'pass')) {
      const reason = 'No selected case opened the requested browser with qa.browser()';
      report.results.push({id: 'browser.' + browser, status: 'blocked', reason});
      process.stdout.write(`BLOCKED browser.${browser}: ${reason}\n`);
    }
    report.finishedAt = new Date().toISOString();
    report.counts = Object.fromEntries(['pass', 'fail', 'blocked'].map(status => [status, report.results.filter(item => item.status === status).length]));
    await writeFile(path.join(outputDir, 'report.json'), JSON.stringify(report, null, 2) + '\n', {mode: 0o600});
    process.stdout.write(`Report: ${path.join(outputDir, 'report.json')}\n`);
  }
  return report;
}
