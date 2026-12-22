import assert from 'node:assert/strict';
import http from 'node:http';
import https from 'node:https';
import {setTimeout as sleep} from 'node:timers/promises';
import {buffer} from 'node:stream/consumers';
import {brotliDecompressSync, gunzipSync} from 'node:zlib';

const round = value => Math.round(value * 10) / 10;
const kb = bytes => round(bytes / 1024);
const isText = type => /json|text|xml|javascript/.test(type);

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return round(sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2);
}

export function matchesRequest(url, pattern) {
  if (pattern instanceof RegExp) return pattern.test(url);
  if (/^https?:\/\//i.test(pattern)) return url.startsWith(pattern);
  if (!pattern.startsWith('/')) return url.includes(pattern);
  const pathname = URL.parse(url)?.pathname;
  return Boolean(pathname) && (pathname.endsWith(pattern) || pathname.includes(pattern + '/'));
}

/** What one finished browser request cost: bytes on the wire, then server wait and download apart. */
export async function responseCost(request) {
  const [response, sizes] = await Promise.all([request.response(), request.sizes()]);
  const headers = response.headers();
  const {requestStart, responseStart, responseEnd} = request.timing();
  return {
    method: request.method(), url: request.url(), type: (headers['content-type'] || '').split(';')[0],
    encoding: headers['content-encoding'] || null, transferKB: kb(sizes.responseBodySize),
    waitMs: round(responseStart - requestStart), downloadMs: round(responseEnd - responseStart),
  };
}

/** API data heavy enough to slow a screen: 100 KB sent without compression, or 500 KB with it. */
export const isHeavy = cost => isText(cost.type) && cost.transferKB >= (cost.encoding ? 500 : 100);

export const describeCost = cost =>
  `${cost.method} ${cost.url} ${cost.transferKB} KB${isText(cost.type) && !cost.encoding ? ' uncompressed' : ''}, wait ${cost.waitMs} ms, download ${cost.downloadMs} ms`;

/** The largest replies, one per address. */
export const heaviest = (costs, count) => [...new Map([...costs].sort((a, b) => a.transferKB - b.transferKB).map(cost => [cost.url, cost])).values()]
  .sort((a, b) => b.transferKB - a.transferKB).slice(0, count);

/** Read one endpoint as a browser would and return its cost, ready to return from an `assertPerformance` run. */
export async function httpCost(url, {method = 'GET', headers = {}, body} = {}, check = assert) {
  const start = performance.now();
  const response = await new Promise((resolve, reject) => {
    (url.startsWith('https:') ? https : http)
      .request(url, {method, headers: {'accept-encoding': 'gzip, br', ...headers}, signal: AbortSignal.timeout(30000)}, resolve)
      .on('error', reject)
      .end(body);
  });
  const waitMs = round(performance.now() - start);
  const wire = await buffer(response);
  const ms = round(performance.now() - start);
  check.ok(response.statusCode >= 200 && response.statusCode < 300, `${method} ${url} answered ${response.statusCode}`);
  const decode = {gzip: gunzipSync, br: brotliDecompressSync}[response.headers['content-encoding']];
  return {ms, waitMs, transferKB: kb(wire.length), decodedKB: kb((decode ? decode(wire) : wire).length)};
}

/**
 * Repeat one action and hold the median of each measurement to its budget. With `page`, `ms` runs from the action until
 * the in-page `ready` predicate holds. Without it, numbers returned by `run` become measurements, which covers native tools.
 */
export async function assertPerformance({name = 'action', page, ready, before, runs = 3, ignore = [], timeout = 30000, budget = {}}, run, check = assert, onMeasured = () => {}) {
  const limits = Object.entries(budget);
  check.ok(limits.length > 0 && limits.every(([, limit]) => Number.isFinite(limit)), 'assertPerformance requires numeric budgets');
  check.ok(Number.isInteger(runs) && runs > 0, 'assertPerformance requires at least one run');
  if (page) check.equal(typeof ready, 'function', 'A page measurement requires an in-page ready predicate');
  const samples = {};
  const costs = [];
  const unfinished = new Set();
  const measure = async () => {
    await before?.();
    if (!page) {
      const start = performance.now();
      const measured = await run();
      return {ms: round(performance.now() - start), ...measured};
    }
    check.ok(!await page.evaluate(ready), `${name}: ready already holds before the action, so its time would mean nothing`);
    const started = new Set();
    const pending = new Set();
    const finished = [];
    const counted = request => /^https?:/.test(request.url()) && !page.context().qaTelemetryRequests?.has(request) && !ignore.some(pattern => matchesRequest(request.url(), pattern));
    const onRequest = request => { if (counted(request)) { started.add(request); pending.add(request); } };
    const onFinished = request => { if (pending.delete(request)) finished.push(request); };
    const onFailed = request => pending.delete(request);
    page.on('request', onRequest).on('requestfinished', onFinished).on('requestfailed', onFailed);
    try {
      const start = performance.now();
      // Waiting starts before the action, since the runner's pause after each browser action must not count
      const shown = page.waitForFunction(ready, null, {polling: 'raf', timeout}).then(() => {
        page.off('request', onRequest);
        return performance.now();
      });
      const [end] = await Promise.all([shown, (async () => run())()]);
      if ('transferKB' in budget) {
        for (const deadline = performance.now() + timeout; pending.size && performance.now() < deadline;) await sleep(20);
        pending.forEach(request => unfinished.add(request.url()));
      }
      const received = await Promise.all(finished.map(responseCost));
      costs.push(...received);
      return {
        ms: round(end - start), requests: started.size,
        ...('transferKB' in budget && {transferKB: round(received.reduce((total, cost) => total + cost.transferKB, 0))}),
      };
    } finally {
      page.off('request', onRequest).off('requestfinished', onFinished).off('requestfailed', onFailed);
    }
  };
  for (let index = 0; index < runs && !unfinished.size; index++) {
    for (const [key, value] of Object.entries(await measure())) {
      // A native tool repeats the work itself and returns every measurement
      const numbers = [value].flat().filter(item => typeof item === 'number');
      if (numbers.length) (samples[key] ??= []).push(...numbers);
    }
  }
  for (const [key] of limits) {
    check.ok(samples[key]?.every(Number.isFinite), `${name}: nothing measured ${key}, so its budget proves nothing`);
  }
  const result = {name, runs, budget, median: Object.fromEntries(Object.entries(samples).map(([key, values]) => [key, median(values)])), samples, responses: heaviest(costs, 3)};
  onMeasured(result);
  check.equal(unfinished.size, 0, `${name}: transfer never finished for ${[...unfinished].slice(0, 3).join(', ')}. List streams in ignore`);
  const over = limits.filter(([key, limit]) => result.median[key] > limit).map(([key, limit]) => `${key} ${result.median[key]} over ${limit} (${samples[key].join(', ')})`);
  check.ok(!over.length, `${name}: ${[...over, ...result.responses.map(describeCost)].join('. ')}`);
  return result;
}
