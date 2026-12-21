import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { launchChromium } from "./chromium.mjs";
import os from "node:os";
import path from "node:path";
import {
  PERMISSION_PRESETS,
  SCENE_TEMPLATES,
  SPOTLIGHT_ASPECTS,
  assertImageDataUrl,
  readImageDataUrl,
  recordSceneDemo,
  renderBeforeAfterHtml,
  renderMacInstallHtml,
  renderOnboardingPermissionHtml,
  renderSpotlightCardHtml,
  sanitizeSnippet,
} from "../skills/capture-demo-video/scripts/scene-cirro-recorder.mjs";

const XSS = `"><script>alert(1)</script><img src=x onerror=alert(2)>`;
const PNG = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString("base64")}`;
const render = { cirroPath: "cirro", outDir: "/tmp/out", name: "scene" };
const count = (html, needle) => html.split(needle).length - 1;

/** Write an executable node script into dir and return its path. */
async function script(dir, name, body) {
  const file = path.join(dir, name);
  await fs.writeFile(file, `#!/usr/bin/env node\nimport fs from "node:fs";\nimport path from "node:path";\n${body}\n`);
  await fs.chmod(file, 0o755);
  return file;
}

/** A session stand-in that logs every beat, for checking choreography without a browser. */
function fakeSession(stepCount = 0) {
  const calls = [];
  const log =
    (name) =>
    async (...args) =>
      calls.push([name, ...args.map((arg) => arg?.selector ?? arg)]);
  const page = { locator: (selector) => ({ selector, count: async () => stepCount }) };
  const session = { page, hold: log("hold"), hover: log("hover"), drag: log("drag"), moveAndClick: log("moveAndClick"), doubleClick: log("doubleClick"), recordAction: log("recordAction") };
  return { session, calls };
}

/** Assert the hostile payload only appears escaped and the page has exactly one inline script. */
function assertEscaped(html) {
  assert.ok(!html.includes("<script>alert(1)"), "raw script tag reached the page");
  assert.ok(!html.includes("<img src=x"), "raw img tag reached the page");
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"), "payload text is missing its escaped form");
  assert.equal(count(html, "<script>"), 1);
}

const renderers = {
  "onboarding-permission": (spec) => renderOnboardingPermissionHtml(spec),
  "macos-install": (spec) => renderMacInstallHtml({ appName: "Acme", ...spec }),
  "before-after": (spec) => renderBeforeAfterHtml({ before: "old", after: "new", ...spec }),
  "spotlight-card": (spec) => renderSpotlightCardHtml({ headline: "Ship it", ...spec }),
};

test("SCENE_TEMPLATES lists the four frozen templates with render, size and choreography", () => {
  assert.deepEqual(Object.keys(SCENE_TEMPLATES), ["onboarding-permission", "macos-install", "before-after", "spotlight-card"]);
  assert.ok(Object.isFrozen(SCENE_TEMPLATES));
  for (const [name, template] of Object.entries(SCENE_TEMPLATES)) {
    assert.ok(Object.isFrozen(template), `${name} is not frozen`);
    for (const key of ["render", "size", "choreograph"]) assert.equal(typeof template[key], "function", `${name}.${key}`);
    assert.ok(template.label && template.description);
  }
  assert.deepEqual(SCENE_TEMPLATES["macos-install"].size({}), { width: 1440, height: 900 });
  assert.deepEqual(SCENE_TEMPLATES["before-after"].size({ width: 1600, height: 1000 }), { width: 1600, height: 1000 });
  assert.equal(SCENE_TEMPLATES["spotlight-card"].autoZoom, false);
});

test("every template renders light and dark with the editorial base, accent and reduced-motion state", () => {
  for (const [name, renderHtml] of Object.entries(renderers)) {
    for (const theme of ["light", "dark"]) {
      const html = renderHtml({ theme, accent: "#3366ff" });
      assert.ok(html.startsWith("<!doctype html>"), name);
      assert.match(html, new RegExp(`color-scheme: ${theme};`), name);
      assert.match(html, /--accent: #3366ff;/, name);
      assert.match(html, /"Geist", "Inter", -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif/, name);
      assert.match(html, /@media \(prefers-reduced-motion: reduce\) \{[^}]*animation: none !important/, name);
      assert.match(html, /const reduce = matchMedia\("\(prefers-reduced-motion: reduce\)"\)\.matches/, name);
    }
    assert.match(renderHtml({ theme: "dark" }), /--stage: #131110;/);
    assert.throws(() => renderHtml({ theme: "sepia" }), /theme must be/, name);
    assert.throws(() => renderHtml({ accent: "url(javascript:x)" }), /accent/, name);
  }
});

test("dark text on a light accent, white text on a deep accent", () => {
  assert.match(renderOnboardingPermissionHtml({ accent: "#ffd60a" }), /--on-accent: #1c1917;/);
  assert.match(renderOnboardingPermissionHtml({ accent: "#1d4ed8" }), /--on-accent: #ffffff;/);
  assert.match(renderOnboardingPermissionHtml({ accent: "#fd0" }), /--on-accent: #1c1917;/);
});

test("every template escapes hostile strings", () => {
  assertEscaped(
    renderOnboardingPermissionHtml({ appName: XSS, heading: XSS, subheading: XSS, doneTitle: XSS, continueLabel: XSS, steps: [{ title: XSS, subtitle: XSS, actionLabel: XSS, grantedLabel: XSS }] }),
  );
  assertEscaped(renderMacInstallHtml({ appName: XSS, url: XSS, tagline: XSS, fileName: XSS, fileSize: XSS, welcomeText: XSS, startLabel: XSS }));
  assertEscaped(renderBeforeAfterHtml({ before: XSS, after: { text: XSS }, title: XSS, subtitle: XSS, caption: XSS, beforeLabel: XSS }));
  assertEscaped(renderSpotlightCardHtml({ headline: XSS, eyebrow: XSS, badge: XSS, subhead: XSS, highlights: [XSS], cta: { label: XSS, url: XSS }, media: { title: XSS } }));
  assertEscaped(renderSpotlightCardHtml({ headline: "x", chips: [XSS], appName: XSS }));
});

test("onboarding renders one centered step per permission with a single primary action and the summary", () => {
  const html = renderOnboardingPermissionHtml({ appName: "Acme", steps: Object.keys(PERMISSION_PRESETS) });
  assert.equal(count(html, '<section class="step'), 5);
  assert.equal(count(html, '<button class="btn accent primary" data-action="primary"'), 1, "one action per screen, never a grant button per step");
  for (const preset of Object.values(PERMISSION_PRESETS)) assert.ok(html.includes(`<h2>${preset.title}</h2>`), preset.title);
  for (const preview of ["pv-wave", "pv-cursor", "pv-banner", "pv-toolbar", "pv-agenda"]) assert.ok(html.includes(preview), preview);
  assert.match(html, /data-action-label="Add" data-granted-label="Added"/);
  assert.match(html, /data-action="back" disabled/);
  assert.match(html, /data-action="primary" data-next="Continue" data-finish="Finish"><span>Allow<\/span>/);
  assert.match(html, /<main class="card frame" aria-label="Set up Acme">/);
  assert.match(html, /<section class="summary"/);
  assert.equal(count(html, "<li "), 5);

  const custom = renderOnboardingPermissionHtml({ steps: [{ title: "Screen Recording", subtitle: "Capture shared slides", actionLabel: "Open Settings", grantedLabel: "Enabled", icon: PNG }] });
  assert.match(custom, /<h2>Screen Recording<\/h2>/);
  assert.match(custom, /class="pv pv-badge"/);
  assert.match(custom, /<img class="ic" src="data:image\/png;base64,/);
  assert.match(custom, /data-action-label="Open Settings" data-granted-label="Enabled"/);
  assert.match(custom, /data-action="primary"[^>]*><span>Open Settings<\/span>/);
  assert.match(renderOnboardingPermissionHtml({ steps: [{ type: "microphone", grantedLabel: "On" }] }), /data-granted-label="On"/);
});

test("onboarding stays compact: no carousel, no heading or step counter, short preset copy, no empty paragraphs", () => {
  for (const preset of Object.values(PERMISSION_PRESETS)) assert.ok(preset.subtitle.split(" ").length <= 5, preset.subtitle);
  const html = renderOnboardingPermissionHtml({ appName: "Acme", subheading: "Two clicks" });
  assert.match(html, /<h2>Microphone<\/h2><p>Hear calls and voice notes<\/p>/);
  for (const gone of ["<h1>", "Two clicks", "Step <b>", 'class="track"', "translateX(calc(${", "ghost-note", 'class="bar"']) assert.ok(!html.includes(gone), gone);
  assert.ok(!/\.card \{[^}]*overflow: hidden/.test(html), "the card must clip, not scroll, so scrollIntoView cannot shift it");
  assert.match(html, /Design review in 5 min/);
  assert.match(renderOnboardingPermissionHtml({ steps: [{ title: "Camera" }] }), /<h2>Camera<\/h2>\n<div class="pv-slot"/);
  assert.match(html, /<ul style="--cols:1">/);
  assert.match(renderOnboardingPermissionHtml({ steps: Object.keys(PERMISSION_PRESETS) }), /<ul style="--cols:2">/);
  assert.match(html, /\.done \.pv-wave \.bars i, \.step:not\(\.active\) \.pv-wave \.bars i, \.done \.ring, \.step:not\(\.active\) \.ring \{ animation-play-state: paused; \}/);
});

test("table lookups ignore prototype keys such as toString", async () => {
  assert.throws(() => renderOnboardingPermissionHtml({ theme: "toString" }), /theme must be/);
  assert.throws(() => renderOnboardingPermissionHtml({ steps: ["toString"] }), /not one of/);
  assert.throws(() => renderOnboardingPermissionHtml({ steps: [{ title: "x", icon: "constructor" }] }), /data URL/);
  assert.throws(() => renderSpotlightCardHtml({ headline: "x", aspect: "constructor" }), /aspect must be/);
  await assert.rejects(recordSceneDemo(null, { ...render, template: "toString" }), /template must be one of/);
  await assert.rejects(readImageDataUrl("/tmp/x.constructor"), /must end in/);
});

test("onboarding rejects unknown presets, untitled steps, bad previews and icons", () => {
  assert.throws(() => renderOnboardingPermissionHtml({ steps: ["camera"] }), /not one of/);
  assert.throws(() => renderOnboardingPermissionHtml({ steps: [{ subtitle: "x" }] }), /needs a title/);
  assert.throws(() => renderOnboardingPermissionHtml({ steps: [{ title: "x", preview: "fireworks" }] }), /preview must be/);
  assert.throws(() => renderOnboardingPermissionHtml({ steps: [{ title: "x", icon: "javascript:alert(1)" }] }), /data URL/);
  assert.throws(() => renderOnboardingPermissionHtml({ steps: [] }), /1 to 8/);
});

test("macos-install renders drag-to-Applications or a single-click installer", () => {
  const drag = renderMacInstallHtml({ appName: "Acme", selfInstalling: false });
  assert.match(drag, /data-action="drag-app"/);
  assert.match(drag, /class="apps-target"/);
  assert.match(drag, /Copying Acme to Applications/);
  assert.doesNotMatch(drag, /data-action="install"/);
  const self = renderMacInstallHtml({ appName: "Acme", selfInstalling: true });
  assert.match(self, /data-action="install"/);
  assert.match(self, /Double-click to install/);
  assert.doesNotMatch(self, /data-action="drag-app"/);
  for (const html of [drag, self]) {
    for (const action of ["download", "downloads", "open-dmg", "start"]) assert.ok(html.includes(`data-action="${action}"`), action);
    assert.match(html, /<span class="r"><b>1<\/b>Download<\/span>/);
    assert.match(html, /<b>Acme\.dmg<\/b><small>Done<\/small>/);
  }
  assert.match(renderMacInstallHtml({ appName: "Acme", fileSize: "84 MB" }), /<small>84 MB · Done<\/small>/);
});

test("macos-install moves toward Downloads promptly and holds the file menu open for reading", async () => {
  const { session, calls } = fakeSession();
  await SCENE_TEMPLATES["macos-install"].choreograph(session, {});
  const [, download, downloads, file] = calls;
  assert.equal(download[1], '[data-action="download"]');
  assert.ok(download[2].dwellMs < 800);
  assert.equal(downloads[1], '[data-action="downloads"]');
  assert.ok(download[2].dwellMs + downloads[2].glideMs >= 1600, "finish the download even on small screens");
  assert.ok(downloads[2].dwellMs >= 1600);
  assert.equal(downloads[2].focus, ".popover");
  assert.equal(file[1], '[data-action="open-dmg"]');
});

test("macos-install shows no filler copy unless the caller passes it", () => {
  const html = renderMacInstallHtml({ appName: "Acme" });
  assert.match(html, /<h1>Acme<\/h1><button class="btn solid cta"/);
  assert.match(html, /<span>Download for Mac<\/span><\/button><\/div>/);
  assert.match(html, /<h2>Welcome to Acme<\/h2><button class="btn accent start"/);
  const full = renderMacInstallHtml({ appName: "Acme", tagline: "Notes that write themselves", requirements: "macOS 14+", welcomeText: "Open it from the menu bar" });
  for (const line of ["<p>Notes that write themselves</p>", "<small>macOS 14+</small>", "<p>Open it from the menu bar</p>"]) assert.ok(full.includes(line), line);
});

test("macos-install uses the icon data URL or a monogram, and validates inputs", () => {
  assert.match(renderMacInstallHtml({ appName: "Acme", iconDataUrl: PNG }), /<img class="mark " src="data:image\/png;base64,/);
  assert.match(renderMacInstallHtml({ appName: "acme" }), /<span class="mark mono " aria-hidden="true"><span>a<\/span><\/span>/);
  assert.match(renderMacInstallHtml({ appName: "Acme", monogram: "AC" }), /<span>AC<\/span>/);
  assert.throws(() => renderMacInstallHtml({}), /needs an appName/);
  assert.throws(() => renderMacInstallHtml({ appName: "  " }), /needs an appName/);
  assert.throws(() => renderMacInstallHtml({ appName: "Acme", selfInstalling: "yes" }), /true or false/);
  assert.throws(() => renderMacInstallHtml({ appName: "Acme", iconDataUrl: "https://evil.test/icon.png" }), /data URL/);
  assert.throws(() => renderMacInstallHtml({ appName: "Acme", width: 99999 }), /width/);
});

test("before-after renders a split wipe with a handle and sweep stops", () => {
  const html = renderBeforeAfterHtml({ before: { image: PNG, alt: "old" }, after: { image: PNG }, sweep: [0.1, 0.9], start: 0.3 });
  assert.match(html, /class="compare frame" data-start="30"/);
  assert.match(html, /<span class="knob">/);
  assert.equal(count(html, 'class="stop"'), 2);
  assert.match(html, /data-stop="1" style="left:90\.00%"/);
  assert.match(html, /<span class="tag tag-before">Before<\/span><span class="tag tag-after">After<\/span>/);
  assert.match(html, /<img class="media" src="data:image\/png;base64,[^"]+" alt="old">/);
  assert.match(html, /clip-path: inset\(0 0 0 var\(--pos\)\)/);
  assert.match(html, /--fit: cover;/);
});

test("before-after renders side-by-side panes without a handle", () => {
  const html = renderBeforeAfterHtml({ mode: "side-by-side", before: { text: "a\nb" }, after: { html: "<b>new</b>" }, beforeLabel: "v1", afterLabel: "v2", fit: "contain" });
  assert.match(html, /<figure class="pane frame before"><div class="snippet">a\nb<\/div><span class="tag tag-before">v1<\/span><\/figure>/);
  assert.match(html, /<figure class="pane frame after"><div class="snippet"><b>new<\/b><\/div>/);
  assert.doesNotMatch(html, /class="knob"/);
  assert.match(html, /--fit: contain;/);
});

test("before-after choreography pins the camera wide for wipes and zooms each pane in one hover beat", async () => {
  const split = fakeSession();
  await SCENE_TEMPLATES["before-after"].choreograph(split.session, { sweep: [0.2, 0.8], introMs: 1, outroMs: 2 });
  assert.deepEqual(split.calls, [
    ["hold", 1],
    ["drag", ".knob", '.stop[data-stop="0"]', { dwellMs: 900, zoom: 1 }],
    ["drag", ".knob", '.stop[data-stop="1"]', { dwellMs: 900, zoom: 1 }],
    ["hold", 2],
  ]);
  const pair = fakeSession();
  await SCENE_TEMPLATES["before-after"].choreograph(pair.session, { mode: "side-by-side", zoom: 1.4, introMs: 1, outroMs: 2 });
  assert.deepEqual(pair.calls, [
    ["hold", 1],
    ["hover", ".pane.before", { dwellMs: 1600, zoom: 1.4 }],
    ["hover", ".pane.after", { dwellMs: 1600, zoom: 1.4 }],
    ["hold", 2],
  ]);
  assert.ok(!pair.calls.some(([name]) => name === "recordAction"), "a separate focus beat would reset the pinned zoom");
});

test("onboarding choreography presses the one primary action twice per step and frames the whole card", async () => {
  const { session, calls } = fakeSession(2);
  await SCENE_TEMPLATES["onboarding-permission"].choreograph(session, { steps: ["microphone", { title: "Camera", dwellMs: 700 }], introMs: 1, outroMs: 2 });
  assert.deepEqual(calls, [
    ["hold", 1],
    ["moveAndClick", '[data-action="primary"]', { dwellMs: 1500, focus: ".card" }],
    ["moveAndClick", '[data-action="primary"]', { dwellMs: 900, focus: ".card" }],
    ["moveAndClick", '[data-action="primary"]', { dwellMs: 700, focus: ".card" }],
    ["moveAndClick", '[data-action="primary"]', { dwellMs: 600, focus: ".card" }],
    ["hold", 2],
  ]);
});

test("onboarding in Chrome shows one centered step through the recorder's scroll, every transition and the summary", async (t) => {
  const browser = await launchChromium();
  if (!browser) return t.skip("Playwright Chromium is not installed (npm ci --prefix plugins/qa)");
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.setContent(renderOnboardingPermissionHtml({ steps: ["microphone", "notifications", "calendar"] }));
    const primary = page.locator('[data-action="primary"]');
    // Sample the live layout: steps that paint anything, how far the active preview sits off the card's center, and scrolled boxes.
    const sample = () =>
      page.evaluate(() => {
        const card = document.querySelector(".card").getBoundingClientRect();
        const painted = [...document.querySelectorAll(".step")].filter((s) => getComputedStyle(s).visibility === "visible" && Number(getComputedStyle(s).opacity) > 0.02);
        const pv = document.querySelector(".step.active .pv").getBoundingClientRect();
        return {
          painted: painted.length,
          offCenter: Math.abs(pv.x + pv.width / 2 - (card.x + card.width / 2)),
          inside: pv.left >= card.left && pv.right <= card.right,
          scrolled: [...document.querySelectorAll("*")].filter((el) => el.scrollLeft || el.scrollTop).length,
          label: document.querySelector('[data-action="primary"]').textContent,
          layer: Number(getComputedStyle(document.querySelector(".summary")).opacity),
          title: Number(getComputedStyle(document.querySelector(".summary h2")).opacity),
        };
      });
    const labels = [];
    for (let press = 0; press < 6; press++) {
      // Reproduce the original center scroll that displaced the carousel before the click.
      await primary.evaluate((el) => el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" }));
      await primary.click();
      for (let ms = 0; ms < 900; ms += 60) {
        const now = await sample();
        assert.ok(now.painted <= 1, `press ${press} at ${ms} ms painted ${now.painted} steps`);
        assert.equal(now.scrolled, 0, `press ${press} scrolled a box`);
        assert.ok(now.inside, `press ${press} pushed the preview past the card at ${ms} ms`);
        // The opaque summary layer covers the last step before its copy fades in, so no text ever overlaps.
        if (now.layer < 0.99) assert.ok(now.title < 0.05, `summary title at ${now.title} over a layer at ${now.layer}`);
        await page.waitForTimeout(60);
      }
      const settled = await sample();
      assert.ok(settled.offCenter < 1, `press ${press} settled ${settled.offCenter}px off center`);
      labels.push(settled.label);
    }
    assert.deepEqual(labels, ["Continue", "Allow", "Continue", "Allow", "Finish", "Finish"]);
    await page.waitForTimeout(800);
    // Nothing from the last step may paint through the summary, which agenda rows on z-index 1 once did.
    const covered = await page.evaluate(() => {
      const card = document.querySelector(".card").getBoundingClientRect();
      const hits = [];
      for (let x = card.left + 8; x < card.right; x += 24) for (let y = card.top + 8; y < card.bottom; y += 24) if (!document.elementFromPoint(x, y)?.closest(".summary")) hits.push([x, y]);
      return hits.length;
    });
    assert.equal(covered, 0, "a step element painted over the summary");
  } finally {
    await browser.close();
  }
});

test("before-after rejects bad modes, fits, sweeps, starts and remote images", () => {
  assert.throws(() => renderBeforeAfterHtml({ mode: "fade", before: "a", after: "b" }), /mode must be/);
  assert.throws(() => renderBeforeAfterHtml({ fit: "fill", before: "a", after: "b" }), /fit must be/);
  assert.throws(() => renderBeforeAfterHtml({ sweep: [1.5], before: "a", after: "b" }), /sweep/);
  assert.throws(() => renderBeforeAfterHtml({ start: -1, before: "a", after: "b" }), /start/);
  assert.throws(() => renderBeforeAfterHtml({ before: { image: "https://evil.test/a.png" }, after: "b" }), /before\.image/);
  assert.throws(() => renderBeforeAfterHtml({ before: "a" }), /after needs/);
});

test("sanitizeSnippet keeps bare formatting tags and drops everything active", () => {
  assert.equal(sanitizeSnippet('<p class="x" onclick="evil()">Hi <b>there</b></p>'), "<p>Hi <b>there</b></p>");
  assert.equal(sanitizeSnippet("<script>alert(1)</script>ok"), "ok");
  assert.equal(sanitizeSnippet("<style>body{}</style><!-- note --><em>a</em>"), "<em>a</em>");
  assert.equal(sanitizeSnippet('<a href="javascript:x">link</a><img src=x onerror=y>'), "link");
  assert.equal(sanitizeSnippet("<svg><script>x</script></svg>after"), "after");
  assert.equal(sanitizeSnippet("1 < 2 && 3 > 2 &amp; done"), "1 &lt; 2 &amp;&amp; 3 &gt; 2 &amp; done");
  assert.equal(sanitizeSnippet("<SCRIPT >x</SCRIPT >tail"), "tail");
  assert.equal(sanitizeSnippet("<script>unterminated"), "");
  assert.equal(sanitizeSnippet("<title>t</title><xmp>x</xmp><noembed>n</noembed>ok"), "ok");
  assert.equal(sanitizeSnippet(`a<!--${"<!--".repeat(20000)}`), "a");
  assert.equal(sanitizeSnippet("a<!-- one -->b<!-- open"), "ab");
});

test("spotlight-card sizes and lays out every aspect ratio", () => {
  const layouts = { "16:9": "landscape", "1:1": "square", "4:5": "portrait", "9:16": "portrait", og: "landscape" };
  for (const [aspect, [width, height]] of Object.entries(SPOTLIGHT_ASPECTS)) {
    assert.deepEqual(SCENE_TEMPLATES["spotlight-card"].size({ aspect }), { width, height });
    const html = renderSpotlightCardHtml({ aspect, headline: "Hello" });
    assert.match(html, new RegExp(`<body class="scene-spotlight ${layouts[aspect]}">`), aspect);
    assert.match(html, new RegExp(`<meta name="viewport" content="width=${width}, height=${height}">`), aspect);
  }
  assert.deepEqual(SCENE_TEMPLATES["spotlight-card"].size({ aspect: "9:16", width: 1080 }), { width: 1080, height: 1920 });
  assert.deepEqual(SCENE_TEMPLATES["spotlight-card"].size({ aspect: "4:5", width: 1001 }), { width: 1000, height: 1250 });
  assert.deepEqual(SCENE_TEMPLATES["spotlight-card"].size({ aspect: "og" }), { width: 1200, height: 630 });
  assert.match(renderSpotlightCardHtml({ aspect: "og", headline: "x" }), /<main class="card" data-aspect="og" style="--u:0\.7560">/);
  assert.match(renderSpotlightCardHtml({ headline: "x" }), /<main class="card" data-aspect="16:9">/);
});

test("spotlight-card stages a quiet eyebrow, headline, highlights, visual and the CTA beat", () => {
  const html = renderSpotlightCardHtml({ headline: "Hello", eyebrow: "Capture Studio", badge: "v1.1", subhead: "More", highlights: ["One", "Two"], cta: { label: "Try it", url: "acme.test" } });
  assert.match(html, /<p class="eyebrow in" style="--t:0.05"><i class="dot"><\/i><span>Capture Studio<\/span><span class="ver">v1.1<\/span><\/p>/);
  assert.match(renderSpotlightCardHtml({ headline: "x", badge: "v2" }), /<i class="dot"><\/i><span class="ver">v2<\/span><\/p>/);
  assert.doesNotMatch(renderSpotlightCardHtml({ headline: "x" }), /class="eyebrow/);
  assert.match(html, /<h1 class="headline in" style="--t:0.18">Hello<\/h1>/);
  assert.match(html, /<ul class="points"><li class="in" style="--t:0.90">One<\/li><li class="in" style="--t:1.00">Two<\/li><\/ul>/);
  assert.equal(count(renderSpotlightCardHtml({ headline: "x", chips: ["a", "b", "c"] }), '<li class="in"'), 3, "chips stays an alias of highlights");
  assert.match(html, /<div class="cta in" style="--t:1.20"><span class="btn solid">Try it/);
  assert.match(html, /<span class="url">acme\.test<\/span>/);
  assert.match(
    renderSpotlightCardHtml({ headline: "x", media: { image: PNG, alt: "shot" } }),
    /<figure class="shot frame in" style="--t:0.5"><img src="data:image\/png;base64,[^"]+" alt="shot"><\/figure>/,
  );
});

test("spotlight-card carries no pill badge, fake metrics, sparklines, chip boxes or glowing CTA", () => {
  const html = renderSpotlightCardHtml({ headline: "Demos that pace themselves", appName: "Capture", badge: "v1.1", highlights: ["Auto-zoom", "Scene templates"], cta: { label: "Try" } });
  const css = html.slice(html.indexOf("<style>"), html.indexOf("</style>"));
  assert.doesNotMatch(html, /class="badge"|class="chip|class="stat"|class="ui-/);
  assert.doesNotMatch(html, />(128|94%|3\.2s)</);
  assert.doesNotMatch(html, /viewBox="0 0 100 26"|text-transform: uppercase|filter: blur|backdrop-filter/);
  assert.doesNotMatch(css, /color-mix\(in oklab, var\(--accent\) 70%, transparent\)/, "the accent glow halo is gone");
  assert.match(css, /\.cta \.btn \{[^}]*box-shadow: none;/);
  assert.match(css, /\.points \{[^}]*list-style: none;[^}]*border-top: 1px solid var\(--hairline\);/);
  assert.doesNotMatch(css, /\.points li \{[^}]*(border-radius|background|box-shadow)/, "highlights are plain text, not boxed chips");
  assert.match(html, /<figure class="plate frame in" style="--t:0.5"><div class="plate-bar">.*<span>Capture<\/span>/);
  assert.match(html, /<span class="guide ring" style="--g:0"><\/span>/);
  assert.match(renderSpotlightCardHtml({ headline: "x", media: { title: "Docs" } }), /<span>Docs<\/span>/);
});

test("spotlight-card rejects missing headlines, unknown aspects, too many highlights and raw media", () => {
  assert.throws(() => renderSpotlightCardHtml({}), /needs a headline/);
  assert.throws(() => renderSpotlightCardHtml({ headline: "x", aspect: "21:9" }), /aspect must be/);
  assert.throws(() => renderSpotlightCardHtml({ headline: "x", highlights: ["1", "2", "3", "4", "5", "6", "7"] }), /up to 6/);
  assert.throws(() => renderSpotlightCardHtml({ headline: "x", highlights: "Auto-zoom" }), /highlights must be/);
  assert.throws(() => renderSpotlightCardHtml({ headline: "x", media: { video: "/tmp/a.mp4" } }), /recordSceneDemo/);
  assert.throws(() => renderSpotlightCardHtml({ headline: "x", media: { image: "/tmp/a.png" } }), /media\.image/);
});

test("assertImageDataUrl accepts base64 images only", () => {
  assert.equal(assertImageDataUrl(PNG), PNG);
  for (const bad of ["data:text/html;base64,PGI+", "data:image/svg+xml;base64,PHN2Zz4=", "data:image/png,<svg>", 'data:image/png;base64,AAA" onerror="x', "javascript:alert(1)", 42]) {
    assert.throws(() => assertImageDataUrl(bad), /data URL/, String(bad));
  }
});

test("readImageDataUrl checks extension, magic bytes and size", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "scene-test-"));
  try {
    const png = path.join(dir, "shot.png");
    await fs.writeFile(png, Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]));
    assert.match(await readImageDataUrl(png), /^data:image\/png;base64,iVBORw/);
    const webp = path.join(dir, "shot.webp");
    await fs.writeFile(webp, Buffer.concat([Buffer.from("RIFF\0\0\0\0WEBP"), Buffer.alloc(4)]));
    assert.match(await readImageDataUrl(webp), /^data:image\/webp;base64,/);
    const halfWebp = path.join(dir, "half.webp");
    await fs.writeFile(halfWebp, "00000000WEBP1234");
    await assert.rejects(readImageDataUrl(halfWebp), /is not a image\/webp file/);
    const folder = path.join(dir, "folder.png");
    await fs.mkdir(folder);
    await assert.rejects(readImageDataUrl(folder), /is not a regular file/);
    const fake = path.join(dir, "fake.jpg");
    await fs.writeFile(fake, "<svg onload=alert(1)>");
    await assert.rejects(readImageDataUrl(fake), /is not a image\/jpeg file/);
    const html = path.join(dir, "page.html");
    await fs.writeFile(html, "x");
    await assert.rejects(readImageDataUrl(html), /must end in/);
    const big = path.join(dir, "big.png");
    await fs.writeFile(big, "");
    await fs.truncate(big, 16 * 1024 * 1024);
    await assert.rejects(readImageDataUrl(big), /over the/);
    assert.equal(await readImageDataUrl(PNG), PNG);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("recordSceneDemo validates the template, spec and render target before opening a browser", async () => {
  const features = Array(7).fill({ title: "Unused", media: { video: "/not-used.webm" } });
  await assert.rejects(recordSceneDemo(null, { ...render, template: "spotlight-card", features }), /1 to 6 features/);
  await assert.rejects(recordSceneDemo(null, { ...render, template: "confetti" }), /template must be one of/);
  await assert.rejects(recordSceneDemo(null, { ...render }), /template must be one of/);
  await assert.rejects(recordSceneDemo(null, { ...render, template: "spotlight-card" }), /needs a headline/);
  await assert.rejects(recordSceneDemo(null, { ...render, template: "macos-install" }), /needs an appName/);
  await assert.rejects(recordSceneDemo(null, { ...render, template: "before-after", before: { image: "/no/such/file.gif" }, after: "b" }), /ENOENT/);
  await assert.rejects(recordSceneDemo(null, { template: "onboarding-permission" }), /cirroPath, outDir and name/);
});

test("recordSceneDemo grabs still frames through a file-only ffmpeg and rejects unsafe inputs and frames", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "scene-video-"));
  try {
    const video = path.join(dir, "clip.mp4");
    await fs.writeFile(video, "x");
    const argsLog = path.join(dir, "args.json");
    const pngFfmpeg = await script(
      dir,
      "ffmpeg-png",
      `fs.writeFileSync(${JSON.stringify(argsLog)}, JSON.stringify(process.argv.slice(2)));\nprocess.stdout.write(Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2]));`,
    );
    const textFfmpeg = await script(dir, "ffmpeg-text", 'process.stdout.write("not a png");');
    const take = (media, ffmpegPath = pngFfmpeg) => recordSceneDemo(null, { template: "spotlight-card", headline: "x", media: { still: true, ...media }, ffmpegPath });
    await assert.rejects(take({ video, atMs: 1500 }), /cirroPath, outDir and name/, "a good frame reaches the render step");
    const args = JSON.parse(await fs.readFile(argsLog, "utf8"));
    assert.deepEqual(args.slice(args.indexOf("-ss"), args.indexOf("-i") + 2), ["-ss", "1.5", "-protocol_whitelist", "file", "-i", video]);
    await assert.rejects(take({ video }, textFfmpeg), /no PNG frame/);
    for (const atMs of [-1, Number.NaN, Number.POSITIVE_INFINITY, "5"]) await assert.rejects(take({ video, atMs }), /atMs must be/, String(atMs));
    await assert.rejects(take({ video: "-filter_complex" }), /does not start with -/);
    await assert.rejects(take({ video: dir }), /is not a regular file/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("recordSceneDemo transcodes clips to a silent seekable WebM with trim, crop and rate, and rejects bad options", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "scene-clip-"));
  try {
    const video = path.join(dir, "clip.mp4");
    await fs.writeFile(video, "x");
    const argsLog = path.join(dir, "args.json");
    const webmFfmpeg = await script(dir, "ffmpeg-webm", `const args = process.argv.slice(2);\nfs.writeFileSync(${JSON.stringify(argsLog)}, JSON.stringify(args));\nfs.writeFileSync(args.at(-1), Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 1, 2]));`);
    const silentFfmpeg = await script(dir, "ffmpeg-silent", "");
    const take = (media, ffmpegPath = webmFfmpeg) =>
      recordSceneDemo(null, { template: "spotlight-card", headline: "x", features: [{ title: "Clip", media: { video, ...media } }], ffmpegPath });
    await assert.rejects(take({ atMs: 500, clipMs: 4000, rate: 1.5, crop: { x: 0.1, y: 0.2, width: 0.8, height: 0.6 } }), /cirroPath, outDir and name/, "a good clip reaches the render step");
    const args = JSON.parse(await fs.readFile(argsLog, "utf8"));
    assert.deepEqual(args.slice(args.indexOf("-ss"), args.indexOf("-i") + 2), ["-ss", "0.5", "-t", "4", "-protocol_whitelist", "file", "-i", video]);
    assert.ok(args.includes("-an") && args.includes("libvpx-vp9"));
    assert.equal(args[args.indexOf("-vf") + 1], "crop=trunc(iw*0.8/2)*2:trunc(ih*0.6/2)*2:iw*0.1:ih*0.2,scale='trunc(min(1600,iw)/2)*2':-2,setpts=PTS/1.5,fps=30");
    assert.match(args.at(-1), /\.webm$/, "a seekable file, not a pipe, so the clip keeps its duration");
    await assert.rejects(take({}, silentFfmpeg), /no WebM clip/);
    await assert.rejects(take({ rate: 8 }), /rate must be/);
    await assert.rejects(take({ clipMs: 0 }), /clipMs must be/);
    await assert.rejects(take({ crop: { x: 0.5, width: 0.8 } }), /crop needs/);
    await assert.rejects(take({ video: "-i" }), /does not start with -/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

const WEBM = `data:video/webm;base64,${Buffer.from([0x1a, 0x45, 0xdf, 0xa3]).toString("base64")}`;

test("spotlight-card tours features as beats with device frames, one progress row and a closing CTA", () => {
  const features = [
    { title: "Terminal takes", text: "Secrets are scrubbed", media: { video: WEBM } },
    { title: "Mac app", media: { image: PNG, frame: "window", title: "Pulse" } },
    { title: "Web app", media: { image: PNG, frame: "browser", url: "pulse.test" } },
    { title: "iPhone", media: { video: WEBM, frame: "phone" } },
  ];
  const html = renderSpotlightCardHtml({ headline: "Tour", features, cta: { label: "Try it" } });
  assert.match(html, /<body class="scene-spotlight landscape devices">/);
  assert.equal(count(html, '<section class="feature">'), 4);
  assert.match(html, /<section class="feature"><h2>Terminal takes<\/h2><p>Secrets are scrubbed<\/p><\/section><section class="feature"><h2>Mac app<\/h2><\/section>/);
  assert.match(html, /<figure class="device plain frame"><video class="screen" src="data:video\/webm;base64,[^"]+" muted playsinline preload="auto"/);
  assert.match(html, /<figure class="device window frame"><div class="bar"><div class="lights">.*?<span>Pulse<\/span><span><\/span><\/div><img class="screen"/);
  assert.match(html, /<span class="addr">.*?<span>pulse\.test<\/span><\/span>/);
  assert.match(html, /<figure class="device phone"><video class="screen".*?<i class="island"><\/i><\/figure>/);
  assert.match(renderSpotlightCardHtml({ headline: "x", features: [{ title: "a", media: { image: PNG, frame: "bare" } }] }), /<figure class="device bare"><img class="screen"/, "a bare scene carries no second frame");
  assert.match(html, /<div class="progress in" style="--t:0.6" aria-hidden="true"><i><\/i><i><\/i><i><\/i><i><\/i><\/div>/);
  assert.match(html, /<div class="cta tail"><span class="btn solid">Try it/, "the CTA waits for the last beat");
  assert.doesNotMatch(html, /class="device[^"]* on/, "no beat shows before the choreography starts it");
  assert.doesNotMatch(renderSpotlightCardHtml({ headline: "x", features: [features[0]] }), /class="progress/, "a single beat needs no progress row");
  assert.match(renderSpotlightCardHtml({ headline: "x", aspect: "9:16", features }), /<body class="scene-spotlight portrait devices">/);
  assert.match(renderSpotlightCardHtml({ headline: "x", media: { video: WEBM } }), /<figure class="device plain frame on in" style="--t:0.5"><video/, "a lone clip plays in place of the still");
  assertEscaped(renderSpotlightCardHtml({ headline: "x", features: [{ title: XSS, text: XSS, media: { image: PNG, frame: "browser", url: XSS, alt: XSS } }] }));
});

test("spotlight-card rejects malformed features, frames and clips", () => {
  const media = { image: PNG };
  assert.throws(() => renderSpotlightCardHtml({ headline: "x", features: [] }), /1 to 6 features/);
  assert.throws(() => renderSpotlightCardHtml({ headline: "x", features: Array.from({ length: 7 }, () => ({ title: "a", media })) }), /1 to 6 features/);
  assert.throws(() => renderSpotlightCardHtml({ headline: "x", features: [{ media }] }), /features\[0\] needs a title/);
  assert.throws(() => renderSpotlightCardHtml({ headline: "x", features: [{ title: "a" }] }), /needs a video or image/);
  assert.throws(() => renderSpotlightCardHtml({ headline: "x", features: [{ title: "a", media: { ...media, frame: "tv" } }] }), /frame must be one of/);
  assert.throws(() => renderSpotlightCardHtml({ headline: "x", features: [{ title: "a", media: { video: "data:video/mp4;base64,AAAA" } }] }), /WebM data URL/);
  assert.throws(() => renderSpotlightCardHtml({ headline: "x", features: [{ title: "a", media: { video: `${WEBM}" onerror="x` } }] }), /WebM data URL/);
});

test("spotlight-card choreography paces each beat by its clip, then reveals the close", async () => {
  const { session, calls } = fakeSession();
  const evaluated = [];
  session.page.evaluate = async (fn, arg) => {
    evaluated.push(arg ?? String(fn).match(/spotlight\.(\w+)/)[1]);
    return evaluated.length === 1 ? [4000, null] : undefined;
  };
  await SCENE_TEMPLATES["spotlight-card"].choreograph(session, { features: [{ dwellMs: 500 }, { durationMs: 2000 }], introMs: 10, outroMs: 20 });
  assert.deepEqual(evaluated, ["ready", [0, 4500], [1, 2900], "finish"]);
  assert.deepEqual(calls, [["hold", 10], ["hold", 500], ["hold", 2900], ["hold", 20]]);
  const still = fakeSession();
  still.session.page.evaluate = async () => [];
  await SCENE_TEMPLATES["spotlight-card"].choreograph(still.session, { highlights: ["a"], outroMs: 5 });
  assert.deepEqual(still.calls, [["hold", 4300], ["hold", 5]], "a card without devices keeps its fixed hold");
});

test("recordSceneDemo keeps a preset's own formats and defaults to mp4, gif and poster without one", async (t) => {
  const browser = await launchChromium();
  if (!browser) return t.skip("Playwright Chromium is not installed (npm ci --prefix plugins/qa)");
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "scene-preset-"));
  try {
    const cirro = await script(
      dir,
      "cirro",
      `const [command, ...rest] = process.argv.slice(2);
if (command === "inspect") {
  const concat = path.join(path.dirname(rest[0]), "concat.txt");
  const ms = fs.existsSync(concat) ? [...fs.readFileSync(concat, "utf8").matchAll(/^duration ([\\d.]+)$/gm)].reduce((sum, m) => sum + Number(m[1]) * 1000, 0) : 6000;
  console.log(JSON.stringify({ width: 1600, height: 900, duration_ms: ms, audio_streams: 0 }));
} else if (command === "render" || command === "frame") fs.writeFileSync(rest[rest.indexOf("--output") + 1], "");`,
    );
    const ffmpeg = await script(dir, "ffmpeg", "fs.writeFileSync(process.argv.at(-1), '');");
    const take = (name, extra = {}) =>
      recordSceneDemo(browser, {
        template: "spotlight-card",
        headline: "x",
        reducedMotion: "reduce",
        holdMs: 300,
        sampleFrames: false,
        contactSheet: false,
        cirroPath: cirro,
        ffmpegPath: ffmpeg,
        outDir: dir,
        name,
        ...extra,
      });
    const outputs = (result) => ["mp4", "webm", "gif", "poster"].filter((key) => result[key]);
    assert.deepEqual(outputs(await take("plain")), ["mp4", "gif", "poster"]);
    assert.deepEqual(outputs(await take("landing", { preset: "landing" })), ["mp4", "webm", "poster"]);
    assert.deepEqual(outputs(await take("session", { sessionOptions: { preset: "landing" } })), ["mp4", "webm", "poster"]);
    assert.deepEqual(outputs(await take("chosen", { preset: "landing", formats: ["mp4"] })), ["mp4"]);
  } finally {
    await browser.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
});
