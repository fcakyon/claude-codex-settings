import test, { after } from "node:test";
import assert from "node:assert/strict";
import { launchChromium } from "./chromium.mjs";
import {
  TERMINAL_THEMES,
  inlineJson,
  parseAnsi,
  planTypingDelays,
  recordTerminalDemo,
  renderTerminalHtml,
  scrubTerminalSecrets,
  scrubTokens,
  splitTokenLines,
  truncateLines,
  validateTerminalSteps,
} from "../skills/capture-demo-video/scripts/terminal-cirro-recorder.mjs";

const ESC = "\u001b";
const plain = (tokens) => tokens.map((t) => t.text).join("");
const render = { cirroPath: "cirro", outDir: "/tmp/out", name: "demo" };

test("TERMINAL_THEMES ships four frozen themes with 16 hex ANSI colors each", () => {
  assert.deepEqual(Object.keys(TERMINAL_THEMES), ["midnight", "warm-studio", "obsidian", "paper-light"]);
  for (const [name, theme] of Object.entries(TERMINAL_THEMES)) {
    assert.ok(Object.isFrozen(theme) && Object.isFrozen(theme.ansi), `${name} is not frozen`);
    assert.equal(theme.ansi.length, 16);
    assert.ok(
      theme.ansi.every((c) => /^#[0-9a-f]{6}$/i.test(c)),
      `${name} has a non-hex ANSI color`,
    );
    assert.ok(["dark", "light"].includes(theme.scheme));
  }
  assert.equal(TERMINAL_THEMES["paper-light"].scheme, "light");
});

test("parseAnsi maps the 16 standard and bright colors onto theme variables", () => {
  assert.deepEqual(parseAnsi(`${ESC}[31mred${ESC}[0m ok`), [{ text: "red", fg: "var(--ansi-1)" }, { text: " ok" }]);
  assert.deepEqual(parseAnsi(`${ESC}[92;44mx`), [{ text: "x", fg: "var(--ansi-10)", bg: "var(--ansi-4)" }]);
  assert.deepEqual(parseAnsi(`${ESC}[103mx`), [{ text: "x", bg: "var(--ansi-11)" }]);
  assert.deepEqual(parseAnsi(`${ESC}[31;41mx${ESC}[39;49my`), [{ text: "x", fg: "var(--ansi-1)", bg: "var(--ansi-1)" }, { text: "y" }]);
});

test("parseAnsi resolves the 256-color palette, cube and gray ramp", () => {
  assert.equal(parseAnsi(`${ESC}[38;5;9mx`)[0].fg, "var(--ansi-9)");
  assert.equal(parseAnsi(`${ESC}[38;5;196mx`)[0].fg, "rgb(255, 0, 0)");
  assert.equal(parseAnsi(`${ESC}[38;5;67mx`)[0].fg, "rgb(95, 135, 175)");
  assert.equal(parseAnsi(`${ESC}[48;5;232mx`)[0].bg, "rgb(8, 8, 8)");
  assert.equal(parseAnsi(`${ESC}[48;5;255mx`)[0].bg, "rgb(238, 238, 238)");
  assert.equal(parseAnsi(`${ESC}[38:5:21mx`)[0].fg, "rgb(0, 0, 255)");
  assert.deepEqual(parseAnsi(`${ESC}[38;5;300mx`), [{ text: "x" }]);
});

test("parseAnsi reads truecolor in semicolon and colon forms and ignores bad values", () => {
  assert.equal(parseAnsi(`${ESC}[38;2;10;20;30mx`)[0].fg, "rgb(10, 20, 30)");
  assert.equal(parseAnsi(`${ESC}[48;2;1;2;3mx`)[0].bg, "rgb(1, 2, 3)");
  assert.equal(parseAnsi(`${ESC}[38:2::4:5:6mx`)[0].fg, "rgb(4, 5, 6)");
  assert.equal(parseAnsi(`${ESC}[38:2:7:8:9mx`)[0].fg, "rgb(7, 8, 9)");
  assert.deepEqual(parseAnsi(`${ESC}[38;2;300;0;0mx`), [{ text: "x" }]);
  // Parameters after a truecolor triple still apply.
  assert.deepEqual(parseAnsi(`${ESC}[38;2;1;2;3;1mx`), [{ text: "x", fg: "rgb(1, 2, 3)", bold: true }]);
});

test("parseAnsi tracks bold, dim, italic, underline and inverse with their resets", () => {
  assert.deepEqual(parseAnsi(`${ESC}[1;2;3;4;7mx`), [{ text: "x", bold: true, dim: true, italic: true, underline: true, inverse: true }]);
  assert.deepEqual(parseAnsi(`${ESC}[1;2mx${ESC}[22my`), [{ text: "x", bold: true, dim: true }, { text: "y" }]);
  assert.deepEqual(parseAnsi(`${ESC}[3;4;7mx${ESC}[23;24;27my`), [{ text: "x", italic: true, underline: true, inverse: true }, { text: "y" }]);
  assert.deepEqual(parseAnsi(`${ESC}[4mx${ESC}[4:0my`), [{ text: "x", underline: true }, { text: "y" }]);
  assert.deepEqual(parseAnsi(`${ESC}[1;31mx${ESC}[my`), [{ text: "x", bold: true, fg: "var(--ansi-1)" }, { text: "y" }]);
});

test("parseAnsi merges same-style neighbors and keeps newlines and tabs", () => {
  assert.deepEqual(parseAnsi(`${ESC}[32ma${ESC}[32mb${ESC}[2Kc\n\td`), [{ text: "abc\n\td", fg: "var(--ansi-2)" }]);
});

test("parseAnsi drops cursor, private-mode, OSC, DCS, charset and stray control sequences", () => {
  assert.equal(plain(parseAnsi(`${ESC}[?25l${ESC}[2J${ESC}[1;1Hhi${ESC}[?25h`)), "hi");
  assert.equal(plain(parseAnsi(`${ESC}]0;window title\u0007after`)), "after");
  assert.equal(plain(parseAnsi(`${ESC}]8;;https://evil.test${ESC}\\link${ESC}]8;;${ESC}\\`)), "link");
  assert.equal(plain(parseAnsi(`${ESC}Pq#0;2;0;0;0${ESC}\\ok`)), "ok");
  assert.equal(plain(parseAnsi(`${ESC}(Bplain${ESC}=`)), "plain");
  // \u009b is the 8-bit CSI introducer, so it consumes "e" as its final byte.
  assert.equal(plain(parseAnsi(`a\u0000b\u0007c\u007fd\u009be\u0085f`)), "abcdf");
  assert.equal(plain(parseAnsi(`${ESC}]2;never closed`)), "");
  assert.equal(plain(parseAnsi(`safe\u202eevil\u2066x`)), "safeevilx");
});

test("parseAnsi rewrites a line on a bare carriage return and honors backspace", () => {
  assert.equal(plain(parseAnsi("10%\r50%\r100%\ndone")), "100%\ndone");
  assert.equal(plain(parseAnsi("keep\nold\rnew")), "keep\nnew");
  assert.equal(plain(parseAnsi("crlf\r\nline")), "crlf\nline");
  assert.equal(plain(parseAnsi("abc\b\bX")), "aX");
});

test("parseAnsi keeps markup as inert text for textContent", () => {
  const payload = `<img src=x onerror="alert(1)"></script>`;
  assert.deepEqual(parseAnsi(`${ESC}[1m${payload}`), [{ text: payload, bold: true }]);
});

test("splitTokenLines splits styled tokens on newlines", () => {
  assert.deepEqual(splitTokenLines(parseAnsi(`${ESC}[31ma\nb${ESC}[0m\n\nc`)), [[{ text: "a", fg: "var(--ansi-1)" }], [{ text: "b", fg: "var(--ansi-1)" }], [], [{ text: "c" }]]);
});

test("scrubTerminalSecrets masks every supported token shape", () => {
  const cases = [
    "sk-proj-abcdefghijklmnopqrstuvwx",
    "sk-ant-api03-ABCDEFGHIJKLMNOP1234",
    "ghp_abcdefghijklmnopqrstuvwxyz0123456789",
    "gho_abcdefghijklmnopqrstuvwxyz0123456789",
    "ghs_abcdefghijklmnopqrstuvwxyz0123456789",
    "github_pat_11ABCDEFG0123456789_abcdefghijklmnop",
    "AKIAIOSFODNN7EXAMPLE",
    "xoxb-1234567890-abcdefghij",
    "xoxp-1234567890-abcdefghij",
    "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U",
  ];
  for (const secret of cases) {
    const out = scrubTerminalSecrets(`value ${secret} end`);
    assert.ok(!out.includes(secret), `${secret} leaked as ${out}`);
    assert.match(out, /^value \S*•{8}\S* end$/);
  }
  assert.equal(scrubTerminalSecrets("Authorization: Bearer abc123def456ghi"), "Authorization: Bearer ••••••••");
});

test("scrubTerminalSecrets masks credential assignments, flags, URLs and private keys", () => {
  assert.equal(scrubTerminalSecrets("OPENAI_API_KEY=sk-live-0000000000000000"), "OPENAI_API_KEY=••••••••");
  assert.equal(scrubTerminalSecrets('export GITHUB_TOKEN="hunter2hunter2"'), 'export GITHUB_TOKEN="••••••••"');
  assert.equal(scrubTerminalSecrets("AWS_SECRET=abc DB_PASSWORD: pa55word"), "AWS_SECRET=•••••••• DB_PASSWORD: ••••••••");
  assert.equal(scrubTerminalSecrets('{"client_secret": "s3cr3t"}'), '{"client_secret": "••••••••"}');
  assert.equal(scrubTerminalSecrets("login --password hunter2 --token=abc"), "login --password •••••••• --token=••••••••");
  assert.equal(scrubTerminalSecrets("origin https://bob:pat123@github.com/acme/app.git"), "origin https://••••••••@github.com/acme/app.git");
  const pem = "-----BEGIN RSA PRIVATE KEY-----\nMIIEpAIBAAKCAQEA\n-----END RSA PRIVATE KEY-----";
  assert.equal(scrubTerminalSecrets(pem), "-----BEGIN RSA PRIVATE KEY----- •••••••• -----END RSA PRIVATE KEY-----");
});

test("scrubTerminalSecrets shortens home directories and leaves ordinary text alone", () => {
  assert.equal(scrubTerminalSecrets("cd /Users/jane.doe/dev/app && ls /home/runner/work"), "cd ~/dev/app && ls ~/work");
  assert.equal(scrubTerminalSecrets("C:\\Users\\Jane\\repo"), "~\\repo");
  const safe = "TOKEN_COUNT=5 MONKEY=1 /Users/Shared/cache task-runner-abcdefghijklmnop git commit -m 'Bearer token docs' /var/home/x";
  assert.equal(scrubTerminalSecrets(safe), safe);
});

test("planTypingDelays is deterministic per text, counts code points and stays positive", () => {
  const a = planTypingDelays("npm run build | tee 🚀.log");
  assert.deepEqual(a, planTypingDelays("npm run build | tee 🚀.log"));
  assert.equal(a.length, [..."npm run build | tee 🚀.log"].length);
  assert.ok(a.every((ms) => Number.isInteger(ms) && ms >= 8));
  assert.notDeepEqual(planTypingDelays("abc", { seed: 1 }), planTypingDelays("abc", { seed: 2 }));
  assert.deepEqual(planTypingDelays("aaaa", { charDelayMs: 30, jitterMs: 0 }), [30, 30, 30, 30]);
});

test("truncateLines keeps head and tail around one marker", () => {
  const lines = Array.from({ length: 20 }, (_, i) => `l${i}`);
  assert.equal(
    truncateLines(lines, 0, () => "gap"),
    lines,
  );
  assert.equal(
    truncateLines(lines, 25, () => "gap"),
    lines,
  );
  const cut = truncateLines(lines, 6, (hidden) => `gap ${hidden}`);
  assert.deepEqual(cut, ["l0", "l1", "gap 15", "l17", "l18", "l19"]);
  assert.throws(() => truncateLines(lines, 2, () => ""), /at least 3/);
});

test("renderTerminalHtml themes every page through CSS variables", () => {
  for (const [name, theme] of Object.entries(TERMINAL_THEMES)) {
    const html = renderTerminalHtml({ theme: name });
    assert.ok(html.startsWith("<!doctype html>"));
    assert.match(html, new RegExp(`--surface: ${theme.surface};`));
    assert.match(html, new RegExp(`--ansi-15: ${theme.ansi[15]};`));
    assert.match(html, new RegExp(`color-scheme: ${theme.scheme};`));
    assert.match(html, /"Geist Mono", "JetBrains Mono", "SF Mono", ui-monospace, Menlo, monospace/);
  }
});

test("renderTerminalHtml draws the window chrome, caret and reduced-motion state", () => {
  const html = renderTerminalHtml({ title: "deploy", shell: "bash", caret: "bar", accent: "#ff8800" });
  assert.match(html, /<div class="lights" aria-hidden="true"><i><\/i><i><\/i><i><\/i><\/div>/);
  assert.match(html, /<div class="title"><svg[^>]*>.*<\/svg><span>deploy<\/span><\/div>/);
  assert.match(html, /<div class="badge">bash<\/div>/);
  assert.match(html, /"caret":"bar"/);
  assert.match(html, /--accent: #ff8800;/);
  assert.match(html, /@media \(prefers-reduced-motion: reduce\) \{[^}]*animation: none !important/);
  assert.match(html, /\.ln\.hl \{ background: color-mix\(in srgb, var\(--accent\) 10%, transparent\); \}/, "a highlight is a quiet wash");
  assert.doesNotMatch(html, /inset -?\d+px 0 0|border-left/, "no line draws a left edge accent");
  assert.doesNotMatch(renderTerminalHtml({ shell: null }), /class="badge"/);
  assert.match(renderTerminalHtml({ cwd: "~/app" }), /<span>~\/app<\/span>/);
});

test("renderTerminalHtml escapes chrome strings and keeps output in inert JSON", () => {
  const evil = `</script><img src=x onerror=alert(1)>`;
  const html = renderTerminalHtml({ title: evil, shell: evil, lines: `${ESC}[31m${evil}`, prompt: evil });
  assert.ok(!html.includes("<img src=x"), "raw markup reached the page");
  assert.equal(html.match(/<\/script>/g).length, 2, "an extra </script> closes the data block early");
  assert.match(html, /&lt;\/script&gt;&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(html, /\\u003c\/script\\u003e\\u003cimg src=x onerror=alert\(1\)\\u003e/);
  assert.equal(inlineJson({ a: "<\u2028>&" }), '{"a":"\\u003c\\u2028\\u003e\\u0026"}');
  assert.ok(!/innerHTML/.test(html), "the page runtime must draw with textContent");
});

test("renderTerminalHtml parses initial lines and drops one trailing blank line", () => {
  const data = JSON.parse(renderTerminalHtml({ lines: `${ESC}[32mok${ESC}[0m\nnext\n` }).match(/<script type="application\/json" id="term-data">(.*)<\/script>/)[1]);
  assert.deepEqual(data.lines, [[{ text: "ok", fg: "var(--ansi-2)" }], [{ text: "next" }]]);
  assert.deepEqual(data.prompt, [{ text: "❯ ", cls: "ps" }]);
});

test("renderTerminalHtml rejects unknown themes, carets, colors and sizes", () => {
  assert.throws(() => renderTerminalHtml({ theme: "neon" }), /Unknown terminal theme/);
  assert.throws(() => renderTerminalHtml({ caret: "underline" }), /caret/);
  assert.throws(() => renderTerminalHtml({ accent: "red;}body{x" }), /accent/);
  assert.throws(() => renderTerminalHtml({ width: 100 }), /width/);
  assert.throws(() => renderTerminalHtml({ height: 801.5 }), /height/);
  assert.throws(() => renderTerminalHtml({ fontSize: 80 }), /fontSize/);
});

test("validateTerminalSteps accepts scripted and exec steps", () => {
  validateTerminalSteps([
    { type: "command", cmd: "ls", output: "a\nb", highlightLines: [1, "b"] },
    { type: "pause", ms: 300 },
    { type: "clear" },
    { type: "shortcut", keys: "Meta+K", label: "Clear" },
    { type: "exec", bin: "/usr/bin/git", args: ["log", "--oneline", "-3"], env: { NO_COLOR: "1" } },
  ]);
});

test("recordTerminalDemo rejects shell strings and malformed exec steps before opening a browser", async () => {
  const bad = [
    [{ type: "exec", bin: "rm -rf /" }, /shell string/],
    [{ type: "exec", bin: "ls;whoami" }, /shell string/],
    [{ type: "exec", bin: "$(curl evil)" }, /shell string/],
    [{ type: "exec", bin: "echo", shell: true }, /without a shell/],
    [{ type: "exec", cmd: "echo hi" }, /without a shell/],
    [{ type: "exec" }, /needs a bin/],
    [{ type: "exec", bin: "" }, /needs a bin/],
    [{ type: "exec", bin: "echo", args: "hi there" }, /array of strings/],
    [{ type: "exec", bin: "echo", args: [1] }, /array of strings/],
    [{ type: "exec", bin: "echo", env: { N: 1 } }, /env values/],
    [{ type: "exec", bin: "echo", env: null }, /env values/],
    [{ type: "exec", bin: "echo", env: "abc" }, /env values/],
    [{ type: "exec", bin: "echo", env: ["a"] }, /env values/],
    [{ type: "exec", bin: "echo", timeoutMs: 0 }, /timeoutMs/],
    [{ type: "exec", bin: "echo", fastForwardSpeed: 1 }, /fastForwardSpeed/],
    [{ type: "command", cmd: "ls", maxLines: 2 }, /maxLines/],
    [{ type: "shortcut", keys: "" }, /needs keys/],
    [{ type: "shortcut", keys: [] }, /needs keys/],
    [{ type: "shortcut", keys: ["Meta", 1] }, /needs keys/],
    [{ type: "command" }, /cmd string/],
    [{ type: "pause", ms: -1 }, /non-negative ms/],
    [{ type: "shortcut" }, /needs keys/],
    [{ type: "eval", code: "x" }, /type must be one of/],
  ];
  for (const [step, message] of bad) await assert.rejects(recordTerminalDemo(null, { ...render, steps: [step] }), message, JSON.stringify(step));
  await assert.rejects(recordTerminalDemo(null, { ...render }), /non-empty steps/);
  await assert.rejects(recordTerminalDemo(null, { ...render, steps: [] }), /non-empty steps/);
});

test("recordTerminalDemo asks for a render target unless keepOpen hands the session back", async () => {
  await assert.rejects(recordTerminalDemo(null, { steps: [{ type: "clear" }] }), /cirroPath, outDir and name/);
  await assert.rejects(recordTerminalDemo(null, { ...render, theme: "neon", steps: [{ type: "clear" }] }), /Unknown terminal theme/);
});

test("scrubTokens masks secrets split across color codes and keeps the style at each match", () => {
  const scrubbed = (text) => plain(scrubTokens(parseAnsi(text)));
  assert.equal(scrubbed(`${ESC}[31msk-proj-${ESC}[0mabcdefghijklmnopqrstuvwx tail`), "sk-•••••••• tail");
  assert.equal(scrubbed(`${ESC}[32mAPI_KEY${ESC}[0m=mysecretvalue123`), "API_KEY=••••••••");
  assert.equal(scrubbed(`Bearer ${ESC}[1mabc123def456ghi${ESC}[0m`), "Bearer ••••••••");
  assert.equal(scrubbed(`${ESC}[34m/Users/alice/dev${ESC}[0m`), "~/dev");
  assert.deepEqual(scrubTokens(parseAnsi(`${ESC}[31msk-proj-${ESC}[0mabcdefghijklmnopqrstuvwx`)), [{ text: "sk-••••••••", fg: "var(--ansi-1)" }]);
});

test("scrubTerminalSecrets masks quoted values, headers, token URLs, unclosed keys and newer token prefixes", () => {
  const cases = [
    ['DB_PASSWORD="my pass with spaces" ok', 'DB_PASSWORD="••••••••" ok'],
    ['{"password": "my pass"}', '{"password": "••••••••"}'],
    ["login --password 'my secret' next", "login --password '••••••••' next"],
    ['--api-key="part1 part2" x', '--api-key="••••••••" x'],
    ["MY_TOKEN=abc,def;ghi done", "MY_TOKEN=•••••••• done"],
    ["Authorization: Basic dXNlcjpwYXNz", "Authorization: Basic ••••••••"],
    ["Bearer abcdefghijklmn", "Bearer ••••••••"],
    ["https://ghp_abcdefghijklmnopqrstuvwxyz0123@github.com/x", "https://••••••••@github.com/x"],
    ["-----BEGIN PRIVATE KEY-----\nMIIabc", "-----BEGIN PRIVATE KEY----- ••••••••"],
    ["Set-Cookie: sid=abc; Path=/", "Set-Cookie: ••••••••"],
    ['apiKey: "zzz" secretKey=yyy accessToken=xxx', 'apiKey: "••••••••" secretKey=•••••••• accessToken=••••••••'],
    ["AIzaSyA1234567890abcdefghijklmnopqrstu glpat-abcdefghijklmnop1234", "AIza•••••••• glpat-••••••••"],
    ["npm_abcdefghijklmnopqrstuvwxyz0123456789 xapp-1-ABC-123-abcdef", "npm_•••••••• xapp-••••••••"],
    ["cd /Users/Jane Doe/dev && dir C:\\Users\\Jane Doe\\repo", "cd ~/dev && dir ~\\repo"],
    ["curl -u bob:hunter2 https://x", "curl -u bob:•••••••• https://x"],
  ];
  for (const [input, expected] of cases) assert.equal(scrubTerminalSecrets(input), expected, input);
});

test("parseAnsi ignores an empty 256-color index and strips every bidi mark", () => {
  assert.deepEqual(parseAnsi(`${ESC}[38;5;mx`), [{ text: "x" }]);
  assert.deepEqual(parseAnsi(`${ESC}[38:5:mx`), [{ text: "x" }]);
  assert.deepEqual(parseAnsi(`${ESC}[58;5;196;31mx`), [{ text: "x", fg: "var(--ansi-1)" }], "an underline color advances past its parameters");
  assert.equal(plain(parseAnsi("a\u200fb\u061cc\u200ed")), "abcd");
});

test("renderTerminalHtml with scrub masks the title, shell badge, prompt and lines", () => {
  const html = renderTerminalHtml({ scrub: true, title: "/Users/jane/app", shell: "TOKEN=abcdef123", prompt: "jane@box /home/jane $ ", lines: `${ESC}[31msk-proj-${ESC}[0mabcdefghijklmnopqrstuvwx` });
  const data = JSON.parse(html.match(/<script type="application\/json" id="term-data">(.*)<\/script>/)[1]);
  assert.match(html, /<span>~\/app<\/span>/);
  assert.match(html, /<div class="badge">TOKEN=••••••••<\/div>/);
  assert.equal(plain(data.prompt), "jane@box ~ $ ");
  assert.equal(plain(data.lines[0]), "sk-••••••••");
  assert.match(renderTerminalHtml({ title: "/Users/jane/app" }), /<span>\/Users\/jane\/app<\/span>/, "scrub stays off unless asked");
});

// Live checks use the Playwright Chromium that the qa plugin installs, and skip when it is not there.
const liveBrowser = await launchChromium();
after(() => liveBrowser?.close());
const live = { skip: !liveBrowser && "Playwright Chromium is not installed (npm ci --prefix plugins/qa)" };

test("recordTerminalDemo swaps the first prompt, badges a silent failure and survives an off-screen highlight", live, async () => {
  const many = Array.from({ length: 80 }, (_, i) => `row ${i + 1}`).join("\n");
  const { session } = await recordTerminalDemo(liveBrowser, {
    keepOpen: true,
    introMs: 0,
    outroMs: 0,
    steps: [
      { type: "command", cmd: "echo hi", prompt: "$ ", enterDelayMs: 0, dwellMs: 0, charDelayMs: 1, jitterMs: 0 },
      { type: "exec", bin: process.execPath, args: ["-e", "console.log('\\x1b[31msk-proj-\\x1b[0mabcdefghijklmnopqrstuvwx')"], enterDelayMs: 0, dwellMs: 0, charDelayMs: 1, jitterMs: 0 },
      { type: "exec", bin: process.execPath, args: ["-e", "process.exit(3)"], enterDelayMs: 0, dwellMs: 0, charDelayMs: 1, jitterMs: 0 },
      { type: "command", cmd: "cat notes", output: "OPENAI_API_KEY=sk-live-0000000000000000", scrub: false, enterDelayMs: 0, dwellMs: 0, charDelayMs: 1, jitterMs: 0 },
      { type: "command", cmd: "seq 80", output: many, highlightLines: [1], lineDelayMs: 0, enterDelayMs: 0, dwellMs: 0, charDelayMs: 1, jitterMs: 0 },
    ],
  });
  try {
    const screen = await session.page.evaluate(() => ({
      commands: [...document.querySelectorAll(".ln.cmd")].map((el) => el.textContent),
      callouts: [...document.querySelectorAll(".callout")].map((el) => el.textContent),
      lines: [...document.querySelectorAll(".ln:not(.cmd)")].map((el) => el.textContent),
    }));
    assert.equal(screen.commands[0], "$ echo hi", "a custom prompt on the first step replaces the empty default one");
    assert.deepEqual(screen.callouts, ["exit 3"]);
    assert.ok(screen.lines.includes("sk-••••••••"), `colored exec output is masked as one token, got ${JSON.stringify(screen.lines.slice(0, 4))}`);
    assert.ok(screen.lines.includes("OPENAI_API_KEY=sk-live-0000000000000000"), "a step's scrub: false shows its output as is");
  } finally {
    await session.close();
  }
});

// Stamp each line, callout and prompt as the page inserts it, so tests read real browser timing.
function observeLines(timerLagMs) {
  if (timerLagMs) {
    const schedule = window.setTimeout;
    window.setTimeout = (fn, ms, ...args) => schedule(fn, ms + timerLagMs, ...args);
  }
  const seen = (window.__seen = []);
  new MutationObserver((records) => {
    const t = performance.now();
    for (const node of records.flatMap((r) => [...r.addedNodes])) {
      if (node.nodeType !== 1) continue;
      const kind = node.matches(".callout") ? "callout" : node.matches(".ln.cmd") ? "prompt" : node.matches(".ln:not(.running)") ? "line" : null;
      if (kind) seen.push({ t, kind });
    }
  }).observe(document, { childList: true, subtree: true });
}
const fast = { enterDelayMs: 0, dwellMs: 0, charDelayMs: 1, jitterMs: 0 };

async function recordSeen(spec, timerLagMs = 0) {
  const browser = {
    newContext: async (options) => {
      const context = await liveBrowser.newContext(options);
      await context.addInitScript(observeLines, timerLagMs);
      return context;
    },
  };
  const { session } = await recordTerminalDemo(browser, { keepOpen: true, introMs: 0, outroMs: 0, ...spec });
  try {
    const { seen, color } = await session.page.evaluate(() => ({
      seen: window.__seen,
      color: [...document.querySelectorAll(".ln")].find((el) => el.textContent === "sk-••••••••")?.firstElementChild.style.color,
    }));
    return { commands: outputs(seen), color };
  } finally {
    await session.close();
  }
}
const gaps = (marks) => marks.slice(1).map((m, i) => m.t - marks[i].t);
/** Split stamps into each command's output: the lines and callout between its prompt and the next one. */
const outputs = (seen) =>
  seen.reduce((groups, mark) => {
    if (mark.kind === "prompt") groups.push({ lines: [], callout: null, next: null });
    else if (mark.kind === "line") groups.at(-1).lines.push(mark);
    else groups.at(-1).callout = mark;
    if (mark.kind === "prompt" && groups.length > 1) groups.at(-2).next = mark;
    return groups;
  }, []);

test("recordTerminalDemo reveals scripted and exec output line by line, then its callout, then the prompt", live, async () => {
  const five = Array.from({ length: 5 }, (_, i) => `step ${i + 1}`).join("\n");
  const script = "for (let i = 1; i <= 4; i++) console.log('ok ' + i); console.log('\\x1b[31msk-proj-\\x1b[0mabcdefghijklmnopqrstuvwx')";
  const run = await recordSeen({
    steps: [
      { type: "command", cmd: "build", output: five, callout: "done", ...fast },
      { type: "exec", bin: process.execPath, args: ["-e", script], ...fast },
    ],
  });
  // The first command reuses the page's initial prompt, so its output is the first group.
  const [scripted, exec] = run.commands;
  for (const [name, out] of Object.entries({ scripted, exec })) {
    assert.equal(out.lines.length, 5, `${name} prints five lines`);
    for (const gap of gaps(out.lines)) assert.ok(gap >= 420, `${name} lines arrive one at a time, got gaps ${gaps(out.lines).map(Math.round)}`);
    assert.ok(out.next.t - out.lines.at(-1).t >= 240, `${name} rests on its last line before the prompt`);
  }
  assert.ok(scripted.callout.t - scripted.lines.at(-1).t >= 240, "the callout follows the last line after a beat");
  assert.ok(scripted.next.t - scripted.callout.t >= 480, "the callout reads before the next prompt");
  assert.equal(run.color, "var(--ansi-1)", "scrubbed exec output keeps its ANSI color");
});

test("recordTerminalDemo bounds the default reveal of large output, honors explicit delays and skips pacing under reduced motion", live, async () => {
  const rows = (n) => Array.from({ length: n }, (_, i) => `row ${i + 1}`).join("\n");
  // An extra 18 ms per timer would more than double the reveal time if delays accumulated.
  const paced = await recordSeen({ steps: [{ type: "command", cmd: "seq 4000", output: rows(4000), ...fast }] }, 18);
  const [pacedOutput] = paced.commands;
  assert.equal(pacedOutput.lines.length, 4000);
  const span = pacedOutput.lines.at(-1).t - pacedOutput.lines[0].t;
  assert.ok(span >= 3000 && span < 6000, `4000 lines reveal within the shared budget, took ${Math.round(span)}ms`);
  assert.ok(new Set(pacedOutput.lines.map((m) => m.t)).size <= 240, "large output arrives in frame-sized batches");
  const explicit = await recordSeen({ steps: [{ type: "command", cmd: "seq 40", output: rows(40), lineDelayMs: 120, ...fast }] });
  const [explicitOutput] = explicit.commands;
  assert.ok(explicitOutput.lines.at(-1).t - explicitOutput.lines[0].t >= 39 * 115, "an explicit lineDelayMs paces every line past the default budget");
  const still = await recordSeen({ reducedMotion: "reduce", steps: [{ type: "command", cmd: "ls", output: "a\nb\nc\nd", callout: "ok", ...fast }] });
  const [stillOutput] = still.commands;
  assert.ok(stillOutput.next.t - stillOutput.lines[0].t < 120, "reduced motion shows output, callout and prompt at once");
});
