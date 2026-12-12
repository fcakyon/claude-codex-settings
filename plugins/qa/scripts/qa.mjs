#!/usr/bin/env node
import {parseArgs} from 'node:util';
import {discover, setup} from './setup.mjs';
import {command, runSuite, resolveBrowserExecutable, resolveExtensionPath, privateDirectory} from './runtime.mjs';
import {readFile} from 'node:fs/promises';
import path from 'node:path';

const {values, positionals} = parseArgs({allowPositionals: true, options: {
  browser: {type: 'string'}, root: {type: 'string', default: process.cwd()}, name: {type: 'string'}, 'base-url': {type: 'string'}, extension: {type: 'string'}, related: {type: 'string', multiple: true, default: []}, filter: {type: 'string', multiple: true, default: []}, exclude: {type: 'string', multiple: true, default: []}, 'read-only': {type: 'boolean'}, output: {type: 'string'}, verification: {type: 'boolean'}, 'load-suite': {type: 'boolean'}, help: {type: 'boolean'},
}});
if (values.help || !positionals.length) {
  console.log('project-qa discover|setup|doctor|run --root PATH [--load-suite] [--base-url URL] [--browser chromium|webkit] [--extension dist] [--filter ID ...] [--exclude ID ...] [--read-only] [--output PATH] [--verification]\nChromium uses QA_BROWSER_EXECUTABLE or the installed Playwright browser. WebKit uses its own Playwright installation. QA_EXTENSION_DIST overrides the built extension directory. QA_STATE_DIR selects private persistent state. QA_SOURCE_CDP optionally imports authorized provider cookies after session failure.');
} else if (positionals[0] === 'discover') console.log(JSON.stringify(await discover(values.root, {loadSuite: values['load-suite']}), null, 2));
else if (positionals[0] === 'setup') console.log(JSON.stringify(await setup(values.root, {name: values.name, baseUrl: values['base-url'], extension: values.extension, related: values.related}), null, 2));
else if (positionals[0] === 'run') {
  const report = await runSuite(values.root, {browser: values.browser, filter: values.filter, exclude: values.exclude, readOnly: Boolean(values['read-only']), output: values.output, baseUrl: values['base-url'], extension: values.extension});
  if (values.verification) console.log('verification: ' + report.results.map(item => item.id + ' ' + item.status).join(', '));
  process.exitCode = report.counts.fail ? 1 : report.counts.blocked ? 2 : 0;
} else if (positionals[0] === 'doctor') {
  for (const [name, args] of [['node', ['--version']], ['sqlite3', ['--version']], ['adb', ['version']], ['ffprobe', ['-version']]]) {
    const result = await command(name, args).catch(() => null);
    console.log(`${name}: ${result?.code === 0 ? result.stdout.trim().split('\n')[0] : 'unavailable'}`);
  }
  const config = JSON.parse(await readFile(path.join(values.root, '.agents/qa/config.json'), 'utf8').catch(() => '{}'));
  const browser = await resolveBrowserExecutable(config, privateDirectory(values.root, config), values.browser);
  console.log(`${values.browser ?? 'QA_BROWSER_EXECUTABLE'}: ${browser ? 'configured' : 'missing'}`);
  const extPath = resolveExtensionPath(values.root, config, values.extension, values.browser);
  if (extPath) {
    const manifest = await readFile(path.join(extPath, 'manifest.json'), 'utf8').then(raw => JSON.parse(raw)).catch(() => null);
    console.log(`extension: ${manifest?.version ? `ok (${manifest.version})` : 'missing'}`);
  }
} else throw new Error('Unknown command. Run project-qa --help.');
