import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { RULES, audit, maskSource } from "../skills/product-ui-design/scripts/audit-ui-slop.mjs";

const CLI = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../skills/product-ui-design/scripts/audit-ui-slop.mjs",
);

function fixture(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ui-slop-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(root, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }
  return root;
}

function runAudit(t, files, opts = {}) {
  const root = fixture(t, files);
  return { root, ...audit({ paths: [root], ...opts }) };
}

test("maskSource masks comments across JSX apostrophes, regex literals, switch labels, and Vue blocks", () => {
  const src = [
    '// .alert { border-left: 4px solid red; border-radius: 8px; }',
    'const url = "https://example.com"; /* transition: all; */',
    'const cls = "rounded-xl border-l-4 border-amber-500";',
    "<!-- <aside class='border-s-2 border-primary'>ignored</aside> -->",
    "<p>It's ready</p> {/* <div className=\"transition-all\" /> */}",
    "const sep = /`/;",
    "// <div className=\"rounded-xl border-l-4 border-amber-500\" />",
    "switch (n) { case 1:// border-left: 4px solid red;\n  break; }",
  ].join("\n");
  const masked = maskSource(src, ".tsx");
  assert.equal(masked.split("\n").length, src.split("\n").length);
  assert.ok(!masked.includes("transition: all"));
  assert.ok(!masked.includes("border-left: 4px"));
  assert.ok(!masked.includes("border-s-2"));
  assert.ok(!masked.includes("border-amber-500\" />"));
  assert.ok(masked.includes("https://example.com"));
  assert.ok(masked.includes('const cls = "rounded-xl border-l-4 border-amber-500"'));

  const vueSrc = [
    '<template><p>Don\'t break</p></template>',
    '<script setup lang="ts">',
    '// const old = "<div class=\\"transition-all\\" />";',
    "</script>",
    '<style lang="scss">',
    "// .old { border-left: 4px solid red; }",
    "</style>",
  ].join("\n");
  const vueMasked = maskSource(vueSrc, ".vue");
  assert.equal(vueMasked.split("\n").length, vueSrc.split("\n").length);
  assert.ok(!vueMasked.includes("transition-all"));
  assert.ok(!vueMasked.includes("border-left: 4px"));
});

test("rounded-accent-border and left-accent-bar handle CSS cascades, @media, styled-components, Tailwind brackets, JSX expressions, and exemptions", (t) => {
  const result = runAudit(t, {
    "styles.css": `
.alert {
  border: 1px solid var(--border);
  border-inline-start: 3px solid var(--note);
  border-radius: 10px;
}
.alert--warning { border-inline-start-color: var(--warn); }
.split-edit {
  border-left: 2px solid var(--border);
  border-radius: 0 999px 999px 0;
}
.reset-left {
  border-left: 4px solid #3b82f6;
  border-left: 0;
  border-radius: 12px;
}
.reset-radius {
  border-radius: 10px;
  border-radius: 0;
  border-left: 4px solid #3b82f6;
}
.caret {
  width: 0;
  height: 0;
  border-top: 6px solid var(--primary);
  border-radius: 2px;
}
.top-card {
  border: 1px solid var(--border);
  border-top: 4px solid #3b82f6;
  border-radius: 12px;
}
.nested-card {
  border-radius: 10px;
  @media (prefers-color-scheme: dark) {
    border-left: 4px solid #f59e0b;
  }
}
.thin-accent { border-left: 1px solid #3b82f6; }
.toc a[aria-current="true"] { border-left: 2px solid var(--accent); }
blockquote { border-left: 3px solid var(--border-strong); padding-left: 16px; }
.strip-card::before { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 4px; background: var(--primary); }
.inset-card { box-shadow: inset 4px 0 0 #3b82f6; }
.grad-card { background: linear-gradient(90deg, #00e2b4 4px, transparent 4px); }
`,
    "Card.tsx": `
import styled from "styled-components";
const BadStyled = styled.div\`border-left: 4px solid #ef4444; border-radius: 10px;\`;
const CommentedStyled = styled.div\`/* .fake { border-left: 4px solid #ef4444; border-radius: 10px; } */\`;
export function Card() {
  return (
    <>
      <div className="rounded-xl border border-border border-l-4 border-l-amber-500 p-4">Alert</div>
      <div
        style={{
          borderRadius: 10,
          borderLeft: "4px solid #ef4444",
        }}
      >Inline</div>
      <div className="border-l border-[#3b82f6] pl-3">Arb color 1px</div>
      <div className="rounded-r-lg border-l border-border pl-3">Right-only radius</div>
      <div className="rounded-xl rounded-l-none border-l border-border pl-3">Split reset radius</div>
      <div className={\`rounded-lg border \${on ? "border-primary" : "border-white/10"}\`}>All-side border</div>
      <div className={\`prefix } \${on ? "rounded-xl border-l-4 border-amber-500" : ""}\`}>Braces inside template</div>
      <input onChange={(e) => e.target.value.replace(/'/g, "")} className="rounded-xl border-l-4 border-amber-500" />
      <aside className="border-s-2 border-primary ps-5">Distinction</aside>
      <div className="ml-9 border-l-2 border-separator py-1 pl-3">Nested details</div>
      <div className="lg:border-l lg:border-separator lg:pl-6">Column divider</div>
      <div className="relative pl-4 before:absolute before:left-0 before:inset-y-0 before:w-1 before:bg-indigo-500" />
      <div className="flex"><span className="w-1 self-stretch bg-rose-500" /><p>Row</p></div>
      <div className="shadow-[inset_3px_0_0_#10b981] pl-3">Shadow bar</div>
      <div data-style="transition: all 150ms ease;" data-class="border-l-4 border-amber-500 rounded-xl" />
    </>
  );
}
`,
    "email.html": `<table><tr><td width="4" bgcolor="#2563eb"></td><td>Body</td></tr></table>`,
    "Row.swift": `
struct Row: View {
  var body: some View {
    HStack { Text("Title") }
      .overlay(alignment: .leading) {
        Rectangle().fill(Color.orange).frame(width: 3)
      }
    Text("Input")
      .overlay(alignment: .leading) { Text("Placeholder") }
    Capsule().fill(Color.gray)
      .overlay(alignment: .leading) {
        GeometryReader { geo in Capsule().frame(width: geo.size.width * 0.5) }
      }
  }
}`,
    "callout.svg": `<svg viewBox="0 0 320 96"><rect x="0" y="8" width="4" height="80" fill="#2563eb" /><rect x="16" y="8" width="280" height="80" fill="#f8fafc" /></svg>`,
    "icon.svg": `<svg viewBox="0 0 24 24"><rect x="2" y="2" width="3" height="20" fill="#2563eb" /></svg>`,
  });

  const hits = result.findings.map((f) => `${path.basename(f.file)}:${f.line}:${f.rule}:${f.confidence}`);
  assert.deepEqual(hits, [
    "callout.svg:1:left-accent-bar:review",
    "Card.tsx:3:rounded-accent-border:fix",
    "Card.tsx:8:rounded-accent-border:fix",
    "Card.tsx:12:rounded-accent-border:fix",
    "Card.tsx:15:left-accent-bar:fix",
    "Card.tsx:19:rounded-accent-border:fix",
    "Card.tsx:20:rounded-accent-border:fix",
    "Card.tsx:21:left-accent-bar:fix",
    "Card.tsx:22:left-accent-bar:review",
    "Card.tsx:24:left-accent-bar:fix",
    "Card.tsx:25:left-accent-bar:fix",
    "Card.tsx:26:left-accent-bar:fix",
    "email.html:1:left-accent-bar:fix",
    "Row.swift:5:left-accent-bar:fix",
    "styles.css:4:rounded-accent-border:fix",
    "styles.css:7:left-accent-bar:fix",
    "styles.css:9:left-accent-bar:review",
    "styles.css:20:left-accent-bar:fix",
    "styles.css:30:rounded-accent-border:fix",
    "styles.css:36:rounded-accent-border:fix",
    "styles.css:39:left-accent-bar:fix",
    "styles.css:42:left-accent-bar:fix",
    "styles.css:43:left-accent-bar:fix",
    "styles.css:44:left-accent-bar:fix",
  ]);

  const inlineHit = result.findings.find((f) => f.file.endsWith("Card.tsx") && f.line === 12);
  assert.match(inlineHit.example, /^style=\{\{/);
  const twHit = result.findings.find((f) => f.file.endsWith("Card.tsx") && f.line === 8);
  assert.match(twHit.example, /className=/);
  const swiftHit = result.findings.find((f) => f.file.endsWith("Row.swift"));
  assert.match(swiftHit.example, /^\.background\(/);
  const cssHit = result.findings.find((f) => f.file.endsWith("styles.css") && f.line === 4);
  assert.match(cssHit.example, /color-mix\(/);
});

test("sibling AI-slop rules cover both Tailwind and CSS while keeping card glows, nav blur, and SVG paths clean", (t) => {
  const longPath = "M0 0 " + "L10 10 ".repeat(350);
  const result = runAudit(t, {
    "effects.css": `
.grad-title { background: linear-gradient(90deg, #818cf8, #ec4899); background-clip: text; color: transparent; }
.blob { position: absolute; filter: blur(64px); }
.glass { backdrop-filter: blur(24px); background: rgba(255, 255, 255, 0.08); }
header.nav-bar { position: sticky; backdrop-filter: blur(24px); }
.neon { box-shadow: 0 0 28px 0 rgba(168, 85, 247, 0.55); }
article:hover { transform: scale(1.05); }
.avatar { &:hover { transform: scale(1.08); } }
.slider:hover::-webkit-slider-thumb { transform: scale(1.08); }
.play::after { border-left: 11px solid #3b82f6; border-top: 7px solid transparent; border-bottom: 7px solid transparent; }
.reset-trans { transition: all 150ms ease; transition: opacity 150ms ease; }
`,
    "Landing.tsx": `
export function Landing() {
  return (
    <main>
      <svg viewBox="0 0 24 24"><path d="${longPath}" /></svg>
      <div className="pointer-events-none fixed -top-24 left-1/2 size-96 rounded-full bg-purple-500/30 blur-3xl" />
      <p className="inline-flex items-center gap-2 text-xs uppercase tracking-widest">
        <span className="size-2 rounded-full bg-emerald-400 animate-ping" />
        PLATFORM · V2
      </p>
      <h1 className="bg-gradient-to-r from-indigo-400 to-pink-500 bg-clip-text text-transparent">Headline</h1>
      <div className="rounded-xl bg-white/10 backdrop-blur-xl p-6">Heavy glass card</div>
      <div className="rounded-xl bg-white/10 backdrop-blur-none p-6">Reset blur card</div>
      <header className="sticky top-0 border-b backdrop-blur-xl">Allowed sticky nav</header>
      <div className="fixed inset-0 bg-black/80 backdrop-blur-2xl">Allowed modal scrim</div>
      <div className="rounded-xl border border-purple-500 shadow-[0_0_32px_rgba(168,85,247,0.55)]">Highlighted card glow</div>
      <a href="/go" className="rounded-xl border p-4 transition-all hover:scale-105">Zoom card</a>
      <button type="button" className="transition-colors">🚀 Launch app</button>
      <span className={\`size-1.5 rounded-full bg-current \${recording ? "animate-pulse" : ""}\`} />
      <span className="size-1.5 rounded-full bg-current" />
      <p>Copy can mention ✨ in running text.</p>
    </main>
  );
}
`,
  });

  const got = result.findings.map((f) => `${path.basename(f.file)}:${f.line}:${f.rule}:${f.confidence}`);
  assert.deepEqual(got, [
    "effects.css:2:gradient-text:review",
    "effects.css:3:ambient-gradient-blob:review",
    "effects.css:4:heavy-glass-panel:review",
    "effects.css:7:hover-scale-card:review",
    "Landing.tsx:6:ambient-gradient-blob:review",
    "Landing.tsx:7:pulsing-kicker-badge:review",
    "Landing.tsx:8:pulsing-kicker-badge:review",
    "Landing.tsx:11:gradient-text:review",
    "Landing.tsx:12:heavy-glass-panel:review",
    "Landing.tsx:17:hover-scale-card:review",
    "Landing.tsx:17:transition-all:fix",
    "Landing.tsx:18:emoji-as-ui-icon:review",
    "Landing.tsx:19:pulsing-kicker-badge:review",
  ]);
  const coveredElsewhere = new Set([
    "double-focus-line",
    "tight-label-box",
    "rounded-accent-border",
    "left-accent-bar",
    "header-legal-link",
    "decorative-brand-pill",
    "text-only-feature-grid",
    "crowded-row-actions",
    "unaligned-inline-icon",
    "flex-icon-shrink",
    "detached-account-logout",
    "dead-end-notice",
    "wordy-helper-text",
    "version-in-copy",
    "sticky-viewport-gap",
    "layout-containment-trap",
  ]);
  for (const rule of RULES) {
    assert.ok(result.findings.some((f) => f.rule === rule) || coveredElsewhere.has(rule));
  }
});

test("review catches tactical eyebrows and decorative navigation emoji while leaving content alone", (t) => {
  const { root, findings } = runAudit(t, {
    "Page.tsx": [
      '<p className="eyebrow font-mono uppercase tracking-wider">01 // OVERVIEW</p>',
      '<p className="font-mono uppercase tracking-widest">02 — CONFIGURATION MODULE</p>',
      '<p className="eyebrow font-mono uppercase">// SYSTEM STATUS: OPTIMAL</p>',
      '<nav aria-label="Main"><a href="/projects"><span aria-hidden="true">🚀</span> Projects</a></nav>',
      '<a href="/post">🚀 Launch notes</a>',
      '<nav aria-label="Folders"><a href="/done">✅ Completed</a><a href="/favorite" aria-label="Favorites">⭐</a></nav>',
      '<nav aria-label="Topics"><a href="/emoji">Using 🚀 in release notes</a></nav>',
      '<p className="font-mono uppercase tracking-widest">01 / 12</p>',
      '<p className="eyebrow font-mono uppercase">STEP 01 / PROFILE</p>',
      '<p className="font-mono">// Example comment</p>',
      '// <p className="eyebrow font-mono uppercase">01 // COMMENTED OUT</p>',
      '<p className="eyebrow font-mono uppercase">',
      '  // SYSTEM STATUS: OPTIMAL',
      '</p>',
      '<p className="eyebrow font-mono uppercase"><span>01</span> // OVERVIEW</p>',
      '// <p>',
      '// Example close </p><button>🎉 Save</button>',
      'const snippet = "<nav>"',
      'export const outside = <a href="/post">🚀 Launch notes</a>',
      '<nav>{showReference && "</nav>"}Browse<a className="transition-all" href="/projects">🚀 Projects</a ></nav>',
      'const label = <p>Projects</p> // Example close </p><button>🎉 Save</button>',
      '<nav><p>Label // <b>notes</b></p></nav>',
      'const small = min<nav > max',
      '<a href="/notes">🚀 Release notes</a>',
      '<table><tr><th>✅</th><td>Done</td></tr><tr><th>❌</th><td>Missing</td></tr></table>',
    ].join("\n"),
    "Text.html": '<textarea><nav><a href="/sample">🚀 Sample markup</a></nav></textarea>\n<a href="/notes">🚀 Release notes</a>',
  });

  assert.deepEqual(findings.map(({ line, rule, confidence }) => [line, rule, confidence]), [
    [1, "pulsing-kicker-badge", "review"],
    [2, "pulsing-kicker-badge", "review"],
    [3, "pulsing-kicker-badge", "review"],
    [4, "emoji-as-ui-icon", "review"],
    [12, "pulsing-kicker-badge", "review"],
    [15, "pulsing-kicker-badge", "review"],
    [20, "emoji-as-ui-icon", "review"],
    [20, "transition-all", "fix"],
  ]);
  assert.deepEqual(audit({ paths: [root], rules: ["transition-all"] }).findings, findings.filter(({ rule }) => rule === "transition-all"));
});

test("ui-slop-ignore, file filtering, text output, --help, --rule, --include-tests, and exit codes behave cleanly", (t) => {
  const root = fixture(t, {
    "Card.tsx": `
// ui-slop-ignore: ROUNDED-ACCENT-BORDER
export const a = <div className="rounded-xl border-l-4 border-amber-500 transition-all p-4" />;
// ui-slop-ignore round-accent-border
export const typo = <button className="transition-all">Typo still warns</button>;
// ui-slop-ignore
export const b = <button className="transition-all">Save</button>;
<p>ui-slop-ignore should not work outside comments</p>
export const c = <button className="transition-all">Save</button>;
`,
    "Card.test.tsx": `export const t = <aside className="border-s-2 border-primary ps-5" />;`,
    "tests/fixture.css": `.x { transition: all 150ms ease; }`,
    "vendor.min.js": `const c = "rounded-xl border-l-4 border-amber-500 transition-all";`,
  });

  const defText = spawnSync(process.execPath, [CLI, root], { encoding: "utf8" });
  assert.equal(defText.status, 1);
  assert.match(defText.stdout, /Card\.tsx\n\s+L3\s+transition-all\s+\[fix\]/);
  assert.match(defText.stdout, /L5\s+transition-all\s+\[fix\]/);
  assert.match(defText.stdout, /L9\s+transition-all\s+\[fix\]/);
  assert.match(defText.stdout, /3 findings \(3 fix, 0 review\) across 1 of 1 files\./);

  const minSkip = spawnSync(process.execPath, [CLI, path.join(root, "vendor.min.js"), "--json"], { encoding: "utf8" });
  assert.equal(minSkip.status, 0);
  assert.equal(JSON.parse(minSkip.stdout).files, 0);

  const withTests = spawnSync(process.execPath, [CLI, root, "--include-tests", "--json"], { encoding: "utf8" });
  assert.equal(withTests.status, 1);
  const parsed = JSON.parse(withTests.stdout);
  assert.equal(parsed.files, 3);
  assert.ok(parsed.findings.some((f) => path.basename(f.file) === "fixture.css" && f.rule === "transition-all"));
  assert.ok(parsed.findings.some((f) => path.basename(f.file) === "Card.test.tsx" && f.rule === "left-accent-bar"));

  const help = spawnSync(process.execPath, [CLI, "--help"], { encoding: "utf8" });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /Usage: audit-ui-slop\.mjs/);
  assert.equal(RULES.every((r) => help.stdout.includes(r)), true);

  const clean = spawnSync(process.execPath, [CLI, root, "--rule", "gradient-text"], { encoding: "utf8" });
  assert.equal(clean.status, 0);

  const badRule = spawnSync(process.execPath, [CLI, root, "--rule", "nonexistent"], { encoding: "utf8" });
  assert.equal(badRule.status, 2);
  assert.match(badRule.stderr, /Unknown rule 'nonexistent'/);

  const missingPath = spawnSync(process.execPath, [CLI, path.join(root, "nope")], { encoding: "utf8" });
  assert.equal(missingPath.status, 2);
  assert.match(missingPath.stderr, /Path not found/);
});

test("header-legal-link catches privacy, terms, legal, and KVKK links in header or top-bar nav while sparing footer and settings", (t) => {
  const result = runAudit(t, {
    "HeaderCases.tsx": `
export function HeaderCases() {
  return (
    <div>
      <header className="border-b">
        <a href="/privacy">Gizlilik Politikası</a>
        <Link to="/terms">Terms of Service</Link>
        <NavLink to="/legal">Legal</NavLink>
        <button type="button" onClick={openKvkk}>KVKK</button>
        <Button variant="ghost" onPress={openCookie}>Cookie Policy</Button>
        <a href="/kullanim-kosullari">Kullanım Koşulları</a>
        <button type="button" onClick={openI18n}>{t("nav.privacy")}</button>
        <Link to={routes.legal.terms}>{copy.terms}</Link>
        <a href="/legal-cases">Legal Cases</a>
        <button type="button">Search terms</button>
        <a href="/pricing">Pricing</a>
      </header>
      <nav className="sticky top-0 border-b bg-white px-6">
        <Link to="/">Acme</Link>
        <Link to="/privacy">Privacy</Link>
      </nav>
      <footer>
        <nav aria-label="Legal">
          <a href="/privacy">Privacy</a>
          <Link to="/terms">Terms of Service</Link>
          <a href="/kvkk">KVKK</a>
          <a href="/gizlilik">Gizlilik Politikası</a>
        </nav>
      </footer>
      <div className="border-t py-6">
        <nav aria-label="Footer">
          <a href="/privacy">Privacy Policy</a>
        </nav>
      </div>
      <main>
        <nav aria-label="Settings">
          <Link to="/settings/privacy">Privacy settings</Link>
          <button type="button">Privacy</button>
        </nav>
      </main>
      <aside>
        <nav>
          <a href="/terms">Terms</a>
        </nav>
      </aside>
      <article>
        <header>
          <h2>Update</h2>
          <a href="/blog/privacy">Read more</a>
        </header>
      </article>
      {/* <header><a href="/privacy">Commented out</a></header> */}
    </div>
  );
}
`,
    "SearchNav.tsx": '<header><nav className="border-b"><a href="/">Home</a><button>{search.terms}</button></nav></header>',
    "HeaderTemplate.vue": `
<template>
  <header>
    <a href="/info">{{ t("footer.privacy") }}</a>
  </header>
  <footer>
    <a href="/privacy">Privacy</a>
  </footer>
</template>
`,
  });

  const hits = result.findings
    .filter((f) => f.rule === "header-legal-link")
    .map((f) => `${path.basename(f.file)}:${f.line}:${f.confidence}`);
  assert.deepEqual(hits, [
    "HeaderCases.tsx:6:fix",
    "HeaderCases.tsx:7:fix",
    "HeaderCases.tsx:8:fix",
    "HeaderCases.tsx:9:fix",
    "HeaderCases.tsx:10:fix",
    "HeaderCases.tsx:11:fix",
    "HeaderCases.tsx:12:fix",
    "HeaderCases.tsx:13:fix",
    "HeaderCases.tsx:20:fix",
    "HeaderTemplate.vue:4:fix",
  ]);
});

test("decorative-brand-pill catches static dot eyebrows and header lockup pills while sparing interactive triggers and semantic status", (t) => {
  const result = runAudit(t, {
    "BrandPills.tsx": `
export function BrandPills() {
  return (
    <div>
      <header className="border-b px-6 py-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <a href="/" className="flex items-center gap-2 font-semibold">
              <BrandLogo className="size-6" />
              <span>Acme</span>
            </a>
            <span className="rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-xs text-teal-800">Enterprise</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex size-8 items-center justify-center rounded-lg bg-teal-600 font-bold text-white">A</div>
            <span className="font-semibold">Acme</span>
            <Chip color="success" variant="soft" className="rounded-full">Enterprise</Chip>
          </div>
          <div className="flex items-center gap-2">
            <a href="/"><BrandLogo /><span>App</span><Badge color="teal" className="bg-teal-50">Workspace</Badge></a>
            <button type="button" className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs">Enterprise</button>
            <a href="/pricing" className="rounded-full bg-teal-50 px-3 py-1 text-xs">Pro</a>
            <button type="button" aria-haspopup="menu" className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 text-xs">
              <span>Enterprise</span>
              <ChevronDown className="size-3.5" />
            </button>
            <Menu.Button className="inline-flex items-center gap-1">
              <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs">Enterprise</span>
              <ChevronDown className="size-3.5" />
            </Menu.Button>
          </div>
          <div className="flex items-center gap-3">
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs">Synced</span>
            <button type="button">Account</button>
          </div>
        </div>
      </header>
      <header className="flex items-center justify-between px-6 py-3">
        <a href="/"><BrandLogo /><span>App</span></a>
        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs">Online</span>
      </header>
      <main>
        <span className="inline-flex items-center gap-2 rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-xs">
          <span className="size-2 rounded-full bg-teal-500" />
          Acme Platform · Operations
        </span>
        <h1>Team Schedules</h1>
        <div className="mb-3">
          <span className="inline-flex items-center rounded-full bg-emerald-50 px-3 py-1 text-xs">• Workspace · Operations</span>
        </div>
        <h2>Capabilities</h2>
        <div className="flex items-center justify-between">
          <h2>Sync Status</h2>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs">
            <span className="size-1.5 rounded-full bg-emerald-500" />
            Connected
          </span>
        </div>
        <span className="size-2 rounded-full bg-teal-500" />
        <h1>Plain heading</h1>
      </main>
      <footer>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs">
          <span className="size-1.5 rounded-full bg-emerald-500" />
          Operational
        </span>
      </footer>
    </div>
  );
}
`,
  });

  const hits = result.findings
    .filter((f) => f.rule === "decorative-brand-pill")
    .map((f) => `${f.line}:${f.confidence}`);
  assert.deepEqual(hits, [
    "12:review",
    "17:review",
    "20:review",
    "43:review",
    "49:review",
  ]);
});

test("text-only-feature-grid catches static and mapped text-only card grids while sparing icons, KPIs, and interactive cards", (t) => {
  const result = runAudit(t, {
    "FeatureGrids.tsx": `
import { Shield } from "lucide-react";

export function FeatureGrids({ features, stats }) {
  return (
    <main>
      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <h3 className="font-semibold">Automated Checks</h3>
          <p className="mt-2 text-sm text-slate-600">Enforce daily capacity limits and conflict alerts automatically</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <h3 className="font-semibold">Team Schedules</h3>
          <p className="mt-2 text-sm text-slate-600">1st and 15th day cycle planning windows across groups</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <h3 className="font-semibold">Role Access</h3>
          <p className="mt-2 text-sm text-slate-600">Encrypted member records with audited team permissions</p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {features.map((item) => (
          <div key={item.id} className="rounded-xl border bg-white p-6">
            <h3 className="font-semibold">{item.title}</h3>
            <p className="mt-1 text-sm text-slate-600">{item.description}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-xl border bg-white p-6">
          <Shield className="size-5 text-teal-600" />
          <h3 className="font-semibold">Guarded rules</h3>
          <p className="text-sm text-slate-600">Has imported Lucide icon.</p>
        </div>
        <div className="rounded-xl border bg-white p-6">
          <CalendarIcon className="size-5 text-teal-600" />
          <h3 className="font-semibold">Schedules</h3>
          <p className="text-sm text-slate-600">Has *Icon component.</p>
        </div>
        <div className="rounded-xl border bg-white p-6">
          <img src="/lock.svg" alt="" className="size-5" />
          <h3 className="font-semibold">Encrypted</h3>
          <p className="text-sm text-slate-600">Has image asset.</p>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-xl border bg-white p-4">
          <p className="text-xs text-slate-500">Active Members</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">42</p>
        </div>
        <div className="rounded-xl border bg-white p-4">
          <p className="text-xs text-slate-500">Coverage</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">98.4%</p>
        </div>
        <div className="rounded-xl border bg-white p-4">
          <p className="text-xs text-slate-500">Open Tasks</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{stats.open}</p>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border bg-white p-5">
          <h3 className="font-semibold">Notifications</h3>
          <p className="text-sm text-slate-600">Manage alert delivery.</p>
          <Switch checked={true} />
        </div>
        <Link to="/rules" className="rounded-xl border bg-white p-5">
          <h3 className="font-semibold">Rules</h3>
          <p className="text-sm text-slate-600">Configure quotas.</p>
        </Link>
      </div>

      <div className="grid gap-4 grid-cols-3">
        {[1, 2, 3].map((idx) => (
          <div key={idx} className="rounded-xl border bg-white p-5">
            <div className="h-4 w-24 animate-pulse bg-slate-200" />
            <div className="mt-2 h-3 w-full animate-pulse bg-slate-100" />
          </div>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {features.map((item) => (
          <div key={item.id} className="rounded-xl border bg-white p-6">
            <item.icon className="size-5 text-teal-600" />
            <h3 className="font-semibold">{item.title}</h3>
            <p className="mt-1 text-sm text-slate-600">{item.description}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border bg-white p-6">
          <h3 className="font-semibold">Single text card</h3>
          <p className="text-sm text-slate-600">Only one text card in grid.</p>
        </div>
        <div className="rounded-xl border bg-white p-6">
          <Shield className="size-5 text-teal-600" />
          <h3 className="font-semibold">Has icon</h3>
          <p className="text-sm text-slate-600">Sibling has icon.</p>
        </div>
      </div>

      <dl className="grid gap-4 grid-cols-2">
        <div className="rounded-xl border bg-white p-5"><dt className="font-semibold">Owner</dt><dd>Platform</dd></div>
        <div className="rounded-xl border bg-white p-5"><dt className="font-semibold">Team</dt><dd>Operations</dd></div>
      </dl>

      {/* ui-slop-ignore: text-only-feature-grid */}
      <div className="grid gap-4 grid-cols-2">
        <div className="rounded-xl border bg-white p-5"><h3>A</h3><p>Alpha</p></div>
        <div className="rounded-xl border bg-white p-5"><h3>B</h3><p>Beta</p></div>
      </div>
    </main>
  );
}
`,
    "GridTemplate.vue": `
<template>
  <section class="grid gap-4 md:grid-cols-3">
    <article v-for="item in items" :key="item.id" class="rounded-xl border bg-white p-5">
      <h3>{{ item.title }}</h3>
      <p>{{ item.summary }}</p>
    </article>
  </section>
</template>
`,
  });

  const hits = result.findings
    .filter((f) => f.rule === "text-only-feature-grid")
    .map((f) => `${path.basename(f.file)}:${f.line}:${f.confidence}`);
  assert.deepEqual(hits, [
    "FeatureGrids.tsx:7:review",
    "FeatureGrids.tsx:22:review",
    "GridTemplate.vue:3:review",
  ]);
});

test("unaligned-inline-icon catches flex icon controls missing items-center while sparing aligned, column, sr-only, and card controls", (t) => {
  const result = runAudit(t, {
    "Controls.tsx": `
import { Mail } from "lucide-react";

export function Controls() {
  return (
    <div>
      <button type="button" className="flex gap-2"><svg className="size-4" /> Save</button>
      <a href="/docs" className="inline-flex gap-2"><img src="/doc.svg" alt="" className="size-4" /> Docs</a>
      <Link to="/find" className="flex gap-1.5"><SearchIcon className="size-4" /> Find</Link>
      <label className="flex gap-2"><Mail className="size-4" /><span>Email</span></label>
      <Button className="flex gap-2"><span><BrandLogo /></span><span>Continue</span></Button>

      <button type="button" className="inline-flex items-center gap-2"><Mail className="size-4" /> Aligned</button>
      <a href="/ok" className="flex place-items-center gap-2"><svg className="size-4" /> Centered</a>
      <button type="button" className="flex align-center gap-2"><svg className="size-4" /> AlignCenter</button>
      <button type="button" className="flex items-stretch gap-2"><svg className="size-4" /> Stretched</button>
      <button type="button" className="flex gap-2" style={{ alignItems: "center" }}><svg className="size-4" /> InlineStyle</button>
      <button type="button" className="flex flex-col gap-1"><Mail className="size-4" /><span>Tab</span></button>
      <button type="button" className="flex gap-2"><svg className="size-4" /><span className="sr-only">Close</span></button>
      <button type="button" className="flex justify-between gap-2">
        <span>Ara 26</span>
        <span className="inline-flex items-center gap-1"><CheckIcon className="size-3" /> Yayında</span>
      </button>
      <a href="/guide" className="flex items-start gap-3 p-4">
        <BookIcon className="size-5 shrink-0" />
        <div><h3>Title</h3><p>Multi-line card body</p></div>
      </a>
      <label className="flex gap-2"><input type="checkbox" /><span>Remember me</span></label>
      {/* ui-slop-ignore: unaligned-inline-icon */}
      <button type="button" className="flex gap-2"><svg className="size-4" /> Ignored</button>
    </div>
  );
}
`,
    "Template.vue": `
<template>
  <button type="button" class="flex gap-2"><svg class="size-4"></svg> Save</button>
  <button type="button" class="inline-flex items-center gap-2"><svg class="size-4"></svg> Clean</button>
</template>
`,
  });

  const hits = result.findings
    .filter((f) => f.rule === "unaligned-inline-icon")
    .map((f) => `${path.basename(f.file)}:${f.line}:${f.confidence}`);
  assert.deepEqual(hits, [
    "Controls.tsx:7:review",
    "Controls.tsx:8:review",
    "Controls.tsx:9:review",
    "Controls.tsx:10:review",
    "Controls.tsx:11:review",
    "Controls.tsx:15:review",
    "Controls.tsx:16:review",
    "Template.vue:3:review",
  ]);
});

test("dead-end-notice flags a notice that names a fix but only closes, sparing ones that hold or receive the action", (t) => {
  const { findings } = runAudit(t, {
    "Bad.tsx": [
      '<div role="alert"><p>Reconnect calendar permission on the web to respond.</p><button onClick={close}>Dismiss</button></div>',
      '<Alert><Alert.Title>Your session expired. Sign in again.</Alert.Title><Button isIconOnly aria-label="Close" onPress={close}><XIcon /></Button></Alert>',
      '<Banner><p>Allow microphone access to record.</p><Button>Got it</Button></Banner>',
      '<div role="alert"><p>Reconnect your calendar to reply.</p><button onClick={close}>×</button></div>',
      '<div><p role="alert">Reconnect your calendar to reply.</p><button onClick={close}>Dismiss</button></div>',
    ].join("\n"),
    "Good.tsx": [
      '<div role="alert"><p>Allow replies as {email}</p><button onClick={reconnect}>Reconnect</button><button aria-label="Dismiss" onClick={close}><XIcon /></button></div>',
      '<Alert><p>Reconnect your calendar to reply.</p>{action}<Button>Dismiss</Button></Alert>',
      '<Alert><p>Reconnect your calendar to reply.</p><Button onPress={run}>{label}</Button><Button>Dismiss</Button></Alert>',
      '<div role="alert"><p>The event changed. Try again.</p><button>Dismiss</button></div>',
      '<p>Reconnect your calendar to reply.</p>',
      '<div role="alert"><p>Your session expired. Sign in again.</p><button onClick={go}>Close and sign in</button></div>',
      '<div><p role="alert">Reconnect your calendar to reply.</p><button onClick={run}>Reconnect</button><button onClick={close}>Dismiss</button></div>',
    ].join("\n"),
  }, { rules: new Set(["dead-end-notice"]) });
  assert.deepEqual(findings.map((f) => [path.basename(f.file), f.line]), [1, 2, 3, 4, 5].map((line) => ["Bad.tsx", line]));
});

test("wordy-helper-text flags long text under a heading that already has its control", (t) => {
  const long = "Ask answers on the plan you already pay for while this Mac is on and signed in, and our model answers otherwise.";
  const { findings } = runAudit(t, {
    "Bad.tsx": [
      `<section><h3>Use your plan</h3><p>${long}</p><button>Connect</button></section>`,
      `<Card><div><Card.Title>Use your plan</Card.Title><Card.Description>${long}</Card.Description></div><Button>Connect</Button></Card>`,
      `<section><h3>Use your plan</h3>{on ? <><p>${long}</p></> : null}<button>Connect</button></section>`,
    ].join("\n"),
    "Good.tsx": [
      `<main><section><h3>About</h3><p>${long}</p></section><section><ul><li><button>Delete</button></li></ul></section></main>`,
      '<section><h3>Sync</h3><p>{on ? "Your meetings sync every few minutes now" : "Sync is paused until you turn it on"}</p><button>Turn off</button></section>',
      "<section><h3>Connect your AI</h3><button>Connect</button></section>",
      "<section><h3>Delete recording</h3><p>This removes the audio and transcript for everyone.</p><button>Delete</button></section>",
      `<article><h2>How it works</h2><p>${long}</p><button>Copy</button></article>`,
      `<section><h2>How it works</h2><p>${long}</p><a href="/docs">Read more</a></section>`,
      `<section><h1>Meetings, remembered</h1><p>${long}</p><button>Try it</button></section>`,
      `<div role="alert"><h3>Payment failed</h3><p>${long}</p><button>Fix</button></div>`,
      `<Alert><Alert.Title>Payment failed</Alert.Title><Alert.Description>${long}</Alert.Description><Button>Fix</Button></Alert>`,
      `<section><h3>Claude</h3><p role="alert">${long}</p><button>Try again</button></section>`,
    ].join("\n"),
  }, { rules: new Set(["wordy-helper-text"]) });
  assert.deepEqual(findings.map((f) => [path.basename(f.file), f.line]), [1, 2, 3].map((line) => ["Bad.tsx", line]));
});

test("detached-account-logout catches non-interactive chrome avatars and detached icon-only logout buttons while sparing menu triggers, tables, forms, and labeled sign-out", (t) => {
  const result = runAudit(t, {
    "SidebarBad.tsx": `
export function SidebarBad({ who, signOut }) {
  return (
    <aside className="flex w-16 flex-col items-center justify-between border-r py-4">
      <header>
        <span title={who}><ResidentAvatar /></span>
      </header>
      <Button isIconOnly variant="ghost" aria-label="Sign out" onPress={signOut}>
        <Icon name="logOut" />
      </Button>
    </aside>
  );
}
`,
    "TopbarBad.tsx": `
export function TopbarBad({ user, signOut }) {
  return (
    <header className="flex items-center justify-between border-b px-6 py-3">
      <a href="/">Acme</a>
      <div className="flex items-center gap-2">
        <UserAvatar user={user} />
        <button type="button" aria-label="Log out" onClick={signOut}>
          <LogOut className="size-4" />
        </button>
      </div>
    </header>
  );
}
`,
    "HeaderAvatarOnlyBad.tsx": `
export function HeaderAvatarOnlyBad({ user }) {
  return (
    <header className="flex items-center justify-between border-b px-6 py-3">
      <a href="/">Acme</a>
      <span><UserAvatar user={user} /></span>
    </header>
  );
}
`,
    "MoreBadCases.tsx": `
export function MoreBadCases({ user, signOut }) {
  return (
    <div>
      <nav className="flex items-center gap-3 border-b px-4 py-2">
        <span className="user-avatar"><img src="/me.png" alt="" /></span>
        <button type="button" aria-label="Çıkış" onClick={signOut}>
          <ExitIcon className="size-4" />
        </button>
      </nav>
      <div className="flex items-center gap-2 p-3">
        <a href="/account"><UserAvatar user={user} /></a>
        <Button isIconOnly aria-label="Sign out" onPress={signOut}><LogOut /></Button>
      </div>
      <header>
        <Tooltip>
          <Tooltip.Trigger>
            <UserAvatar user={user} />
          </Tooltip.Trigger>
          <Tooltip.Content>{user.name}</Tooltip.Content>
        </Tooltip>
      </header>
    </div>
  );
}
`,
    "GoodCases.tsx": `
export function GoodCases({ user, rows, open, toggle, signOut }) {
  return (
    <div>
      <header className="flex items-center justify-between border-b px-6 py-3">
        <a href="/">Acme</a>
        <div className="relative">
          <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={toggle}>
            <UserAvatar user={user} />
          </button>
          {open ? (
            <div role="menu">
              <div className="px-3 py-2">
                <UserAvatar user={user} />
                <span>{user.name}</span>
              </div>
              <button type="button" role="menuitem" onClick={signOut}>Sign out</button>
            </div>
          ) : null}
        </div>
      </header>

      <aside>
        <Dropdown>
          <Dropdown.Trigger>
            <Avatar>
              <Avatar.Image src={user.avatarUrl} alt="" />
              <Avatar.Fallback>{user.initials}</Avatar.Fallback>
            </Avatar>
          </Dropdown.Trigger>
          <Dropdown.Popover>
            <Dropdown.Menu>
              <Dropdown.Item id="profile">Profile</Dropdown.Item>
              <Dropdown.Item id="signout">Sign out</Dropdown.Item>
            </Dropdown.Menu>
          </Dropdown.Popover>
        </Dropdown>
      </aside>

      <header className="flex items-center justify-between border-b px-6 py-3">
        <a href="/">Onboarding</a>
        <Button variant="ghost" onPress={signOut}>Sign out</Button>
      </header>

      <main>
        <table>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td><span><ResidentAvatar resident={row} /></span></td>
                <td>{row.name}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="rounded-xl border p-4">
          <UserAvatar user={user} />
        </div>
        <form>
          <UserAvatar user={user} />
          <input type="text" name="displayName" />
        </form>
        <Modal>
          <header>
            <UserAvatar user={user} />
          </header>
        </Modal>
        <article>
          <header>
            <UserAvatar user={user} />
            <span>Author</span>
          </header>
        </article>
      </main>
    </div>
  );
}
`,
    "Suppressed.tsx": `
export function Suppressed({ signOut }) {
  return (
    <header>
      {/* ui-slop-ignore: detached-account-logout */}
      <span><UserAvatar /></span>
      {/* ui-slop-ignore: detached-account-logout */}
      <Button isIconOnly aria-label="Sign out" onPress={signOut}><Icon name="logOut" /></Button>
    </header>
  );
}
`,
    "ChromeTemplate.vue": `
<template>
  <header class="flex items-center justify-between border-b px-4 py-2">
    <span class="avatar"><img src="/me.png" alt="Alice" /></span>
    <button type="button" aria-label="Sign out" @click="logout">
      <LogOutIcon />
    </button>
  </header>
</template>
`,
    "GoodPopover.html": `
<header>
  <button type="button" aria-haspopup="menu" aria-label="Account menu">
    <span class="avatar"><img src="/me.png" alt="Alice" /></span>
  </button>
  <div role="dialog" aria-label="Account menu">
    <div class="px-3 py-2">
      <UserAvatar></UserAvatar>
      <span>Alice</span>
    </div>
    <button type="button" aria-label="Sign out"><svg></svg></button>
  </div>
</header>
`,
  });

  const hits = result.findings
    .filter((f) => f.rule === "detached-account-logout")
    .map((f) => `${path.basename(f.file)}:${f.line}:${f.confidence}`);
  assert.deepEqual(hits, [
    "ChromeTemplate.vue:5:review",
    "HeaderAvatarOnlyBad.tsx:6:review",
    "MoreBadCases.tsx:7:review",
    "MoreBadCases.tsx:13:review",
    "MoreBadCases.tsx:18:review",
    "SidebarBad.tsx:6:review",
    "SidebarBad.tsx:8:review",
    "TopbarBad.tsx:7:review",
    "TopbarBad.tsx:8:review",
  ]);
  assert.equal(
    result.findings.filter((f) => path.basename(f.file) === "GoodCases.tsx").length,
    0,
  );
  assert.equal(
    result.findings.filter((f) => path.basename(f.file) === "GoodPopover.html").length,
    0,
  );
  assert.equal(
    result.findings.filter((f) => path.basename(f.file) === "Suppressed.tsx").length,
    0,
  );
});

test("crowded-row-actions separates repeated commands from status, menus and primary controls", (t) => {
  const { findings } = runAudit(t, {
    "Rows.tsx": [
      '<ul>{items.map(item => <li key={item.id}><span>{item.title}</span><div><Button>Edit</Button><Button>Remove</Button></div></li>)}</ul>',
      '<table><tr><td><Link>Report</Link></td><td><IconButton /><IconButton /><IconButton /></td></tr></table>',
      '<div role="listitem"><button>Edit</button><AppLink>Open</AppLink><button>Share</button></div>',
      '<li><input type="checkbox" /><span>Draft ready</span><button aria-label="More"><Dots /></button></li>',
      '<li><a href="/x">Title</a><Button><span className="sr-only">Copy</span></Button></li>',
      '<li><details><summary>More</summary><button>Edit</button><button>Delete</button></details></li>',
      '<li><div className="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"><Button>Edit</Button><Button>Copy</Button></div></li>',
      '<li><Popover><button>Title</button><Popover.Content><Button>Edit</Button><Button>Remove</Button></Popover.Content></Popover></li>',
      '<li><button>Parent</button><ul><li><button>Child</button></li></ul></li>',
      '<li><button role="checkbox">Done</button><button>Open</button></li>',
      '{/* ui-slop-ignore crowded-row-actions */}',
      '<li><button>Accept</button><button>Decline</button></li>',
      '<li><Popover><Button>{task.title}</Button></Popover><Button>{source.label}</Button><AppLink>Open draft</AppLink></li>',
      '<li><Button>{task.title}</Button><span>Draft ready</span><button aria-label="More"><Dots /></button></li>',
    ].join("\n"),
  }, { rules: ["crowded-row-actions"] });
  assert.deepEqual(findings.map((f) => [f.line, f.confidence]), [[1, "review"], [2, "review"], [3, "review"], [13, "review"]]);
});

test("crowded-row-actions checks visible rows without guessing conditional visibility", (t) => {
  const actions = "<Button>Edit</Button><Button>Remove</Button>";
  const { findings } = runAudit(t, {
    "Visibility.tsx": [
      `<li hidden>${actions}</li>`,
      `<ul hidden="hidden"><li>${actions}</li></ul>`,
      `<menu><li>${actions}</li></menu>`,
      '<li><button>Edit</button><button hidden={true}>Remove</button></li>',
      `<li hidden = {false}>${actions}</li>`,
      `<li className={busy ? "hidden" : "flex"}>${actions}</li>`,
      `<li className="hidden md:inline-flex">${actions}</li>`,
      `<div data-role="row">${actions}</div>`,
      '<li><button data-role="checkbox">Edit</button><button>Delete</button></li>',
      `<li><span>{task.title}</span><div className={cn("flex gap-1 opacity-0 group-hover:opacity-100")}>${actions}</div></li>`,
      `<li><span>{task.title}</span><div className={cn("flex gap-1 opacity-0 group-hover:opacity-100 [&_svg]:size-4 [&>button]:h-8")}>${actions}</div></li>`,
    ].join("\n"),
  }, { rules: ["crowded-row-actions"] });
  assert.deepEqual(findings.map((f) => f.line), [5, 6, 7, 9]);
});

test("crowded-row-actions allows compact named icons and flags excess or ambiguous controls", (t) => {
  const icons = '<button aria-label="Edit"><EditIcon /></button><button aria-label="Share"><svg /></button>';
  const { findings } = runAudit(t, {
    "Commands.tsx": [
      `<li><a href="/item">Title</a>${icons}<IconButton aria-label="More" /></li>`,
      `<li>${icons}<button aria-label="Delete"><TrashIcon /></button></li>`,
      `<li>${icons}<button><TrashIcon /></button></li>`,
      `<li>${icons}<IconButton aria-label="Copy" /><IconButton aria-label="More" /></li>`,
      `<li>${icons}<button aria-label="Delete">Delete</button></li>`,
      `<li>${icons}<button><TrashIcon /><span className="sr-only">Delete</span></button></li>`,
      `<li>${icons}<IconButton aria-label={undefined} /></li>`,
      `<li>${icons}<IconButton aria-label={""} /></li>`,
      `<li>${icons}<IconButton aria-labelledby={null} /></li>`,
      `<li><a href="/item">Title</a>${icons}</li>`,
    ].join("\n"),
  }, { rules: ["crowded-row-actions"] });
  assert.deepEqual(findings.map((f) => f.line), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

test("tight-label-box reviews narrow rails, fixed controls, and translated labels", (t) => {
  const marked = [
    ['<header className="@3xl/shell:w-[76px]"><nav><Button>{label}</Button></nav></header>', /navigation rail/],
    ['<aside className="md:max-w-20"><Link to="/">Settings</Link></aside>', /navigation rail/],
    ['<nav style={{maxWidth: "2rem"}}><div role="tab">Ayarlar</div></nav>', /navigation rail/],
    ['<nav className="w-[5.25rem]"><a href="/">Settings</a></nav>', /navigation rail/],
    ['<button className="w-8">{label}</button>', /visible control label/],
    ['<button className="w-8">Save</button>', /visible control label/],
    ['<Button className="md:max-w-[84px]" label="Einstellungen" />', /visible control label/],
    ['<Link style={{width: 80}} to="/">Settings</Link>', /visible control label/],
    ['<div role="tab" className="w-16">Settings</div>', /visible control label/],
    ['<div role="menuitem" className="w-20">Settings</div>', /visible control label/],
    ['<div role="option" className="w-[100px] px-4">Einstellungen</div>', /visible control label/],
    ['<a href="/" style={{width: "7rem", padding: "2px 18px"}}>{"Yapılacaklar"}</a>', /visible control label/],
    ['<button className="w-[27px]">Settings</button>', /visible control label/],
    ['<button className="w-[120px]">東京都千代田区丸の内</button>', /visible control label/],
    ['<Button className="size-16">Settings</Button>', /visible control label/],
    ['<Button className="w-16 h-16">Einstellungen</Button>', /visible control label/],
    ['<aside className="md:w-16"><a href="/"><span className="sm:hidden md:block">Settings</span></a></aside>', /navigation rail/],
  ];
  const clean = [
    '<aside className="md:w-16"><a href="/" aria-label="Settings"><Icon /><span className="md:sr-only">Settings</span></a></aside>',
    '<aside className="md:w-16"><a href="/" aria-label="Settings"><Icon /><span className="sm:hidden">Settings</span></a></aside>',
    '<header className="@3xl/shell:w-[76px]"><button aria-label="Settings"><span className="@3xl/shell:hidden">Settings</span></button></header>',
    '<nav className="w-16"><button aria-label="Settings"><Icon /><span className="sr-only">Settings</span></button></nav>',
    '<nav className="md:w-16 lg:w-64"><button><span className="sr-only lg:not-sr-only">Settings</span></button></nav>',
    '<nav className="@sm/rail:w-[76px] @md/rail:w-64"><button><span className="@sm/rail:hidden @md/rail:block">Settings</span></button></nav>',
    '<aside className="w-[92px]"><button>Settings</button></aside>',
    '<header className="w-full"><button>Settings</button></header>',
    '<button className="max-w-16"><svg aria-hidden="true"><title>Settings</title></svg></button>',
    '<Button isIconOnly className="w-16">Settings</Button>',
    '<Button className="w-16 h-16"><svg aria-hidden="true" /></Button>',
    '<Button className="size-16"><Avatar>{initials}</Avatar></Button>',
    '<button className="w-10">OK</button>',
    '<button className="max-w-20">EN</button>',
    '<a className="w-10">1/8</a>',
    '<button className="w-16">2026</button>',
    '<button className="w-[120px] px-2">Settings</button>',
    '<div className="w-16">Einstellungen</div>',
  ];
  const source = [
    'const view = <>',
    ...marked.map(([markup]) => markup),
    ...clean,
    '{/* ui-slop-ignore tight-label-box */}',
    '<button className="w-16">Einstellungen</button>',
    '</>',
  ].join("\n");
  const { findings } = runAudit(t, {"controls.tsx": source}, {rules: ["tight-label-box"]});
  assert.equal(findings.length, marked.length);
  for (const [index, finding] of findings.entries()) {
    assert.equal(finding.line, index + 2);
    assert.equal(finding.confidence, "review");
    assert.match(finding.problem, marked[index][1]);
  }
});

test("tight-label-box detects unbounded truncation in flex columns and growing row children", (t) => {
  const marked = [
    ['<div class="flex flex-col items-center"><span class="truncate">Settings</span></div>', /flex column/],
    ['<div class="flex items-start @3xl/shell:flex-col-reverse"><span class="truncate">Settings</span></div>', /flex column/],
    ['<div class="flex flex-col md:items-end"><span class="md:overflow-hidden md:text-ellipsis whitespace-nowrap">Settings</span></div>', /flex column/],
    ['<div class="flex flex-col items-baseline"><span class="truncate">Settings</span></div>', /flex column/],
    ['<div class="flex"><div class="flex-1"><span class="truncate">Settings</span></div></div>', /from shrinking/],
    ['<div class="inline-flex"><div class="grow"><div><span class="whitespace-nowrap text-ellipsis overflow-hidden">Settings</span></div></div></div>', /from shrinking/],
    ['<div class="md:flex"><div class="md:flex-auto"><span class="md:truncate">Settings</span></div></div>', /from shrinking/],
    ['<div class="flex"><div class="flex-1"><span class="md:truncate">Settings</span></div></div>', /from shrinking/],
    ['<div class="flex w-[76px]"><div class="grow overflow-clip"><span class="truncate">Settings</span></div></div>', /from shrinking/],
  ];
  const clean = [
    '<div class="flex flex-col items-stretch"><span class="truncate">Settings</span></div>',
    '<div class="flex flex-col items-center"><span class="truncate w-full">Settings</span></div>',
    '<div class="flex flex-col items-center"><span class="truncate max-w-full">Settings</span></div>',
    '<div class="flex flex-col items-start"><span class="truncate self-stretch">Settings</span></div>',
    '<div class="flex flex-col items-end"><span class="truncate max-w-20">Settings</span></div>',
    '<div class="flex flex-col md:items-center"><span class="truncate md:w-[70px]">Settings</span></div>',
    '<div class="flex flex-col items-center"><span class="truncate" style="width: 80px">Settings</span></div>',
    '<div class="flex flex-col items-center"><span class="overflow-hidden text-ellipsis">Settings</span></div>',
    '<div class="flex flex-col"><div class="grow"><span class="truncate">Settings</span></div></div>',
    '<div class="flex md:flex-col"><div class="grow"><span class="md:truncate">Settings</span></div></div>',
    '<div class="grid"><div class="grow"><span class="truncate">Settings</span></div></div>',
    '<div class="flex"><span class="flex-1 truncate">Settings</span></div>',
    ...["min-w-0", "overflow-hidden", "overflow-x-hidden", "w-0", "max-w-40"].map(token =>
      `<div class="flex"><div class="grow ${token}"><span class="truncate">Settings</span></div></div>`),
  ];
  const { findings } = runAudit(t, {"layout.html": [...marked.map(([markup]) => markup), ...clean].join("\n")}, {rules: ["tight-label-box"]});
  assert.equal(findings.length, marked.length);
  for (const [index, finding] of findings.entries()) {
    assert.equal(finding.line, index + 1);
    assert.match(finding.problem, marked[index][1]);
  }
});

test("unaligned-inline-icon keeps checking base alignment with container alignment utilities", (t) => {
  const source = '<button className="inline-flex @md:items-center"><svg />Settings</button>';
  const { findings } = runAudit(t, {"control.tsx": source}, {rules: ["unaligned-inline-icon"]});
  assert.deepEqual(findings.map(({rule, line}) => [rule, line]), [["unaligned-inline-icon", 1]]);
});

test("unaligned-inline-icon flags Select and Dropdown triggers that declare flex without items-center", (t) => {
  const source = [
    '<Select.Trigger className="inline-flex gap-2"><SelectIcon /> Due</Select.Trigger>',
    '<SelectTrigger className="flex gap-2"><SelectIcon /> Due</SelectTrigger>',
    '<Dropdown.Trigger className="inline-flex items-center gap-2"><SelectIcon /> Actions</Dropdown.Trigger>',
    '<SelectTrigger className="inline-flex items-center gap-2"><SelectIcon /> Actions</SelectTrigger>',
  ].join("\n");
  const { findings } = runAudit(t, {"triggers.tsx": source}, {rules: ["unaligned-inline-icon"]});
  assert.deepEqual(
    findings.map(({rule, line}) => [rule, line]),
    [["unaligned-inline-icon", 1], ["unaligned-inline-icon", 2]],
  );
});

test("tight-label-box reports labels that reappear at inherited narrow widths", (t) => {
  const source = [
    '<nav className="md:w-16"><button><span className="sr-only lg:not-sr-only">Settings</span></button></nav>',
    '<nav className="@sm/rail:w-[76px]"><button><span className="@sm/rail:hidden @md/rail:block">Settings</span></button></nav>',
    '<nav className="@sm/rail:w-[76px]"><button><span className="@sm/rail:hidden @lg/rail:hidden">Settings</span></button></nav>',
    '<nav className="md:w-16"><div className="hidden lg:block"><button>Settings</button></div></nav>',
  ].join("\n");
  const { findings } = runAudit(t, {"rails.tsx": source}, {rules: ["tight-label-box"]});
  assert.deepEqual(findings.map(({line, problem}) => [line, problem.match(/\d+px/)?.[0]]), [[1, "64px"], [2, "76px"], [4, "64px"]]);
});

test("tight-label-box uses stylesheet cascade order and combined viewport and container variants", (t) => {
  const marked = [
    ['<button className="size-16 md:w-32"><span className="hidden md:inline">Settings</span></button>', /visible/],
    ['<button className="w-[100px] px-0 md:p-6">Einstellungen</button>', /100px/],
    ['<button className="w-20 md:w-[76px]"><span className="hidden md:inline">Settings</span></button>', /76px/],
    ['<button className="w-[100px] md:p-6 md:ps-0 md:pr-0">Einstellungen</button>', /visible/],
    ['<button className="w-[100px] px-0 p-6">Einstellungen</button>', /visible/],
    ['<button className="w-[100px] p-6 px-0">Einstellungen</button>', /visible/],
    ['<button className="w-[100px] md:px-0 md:p-6">Einstellungen</button>', /visible/],
    ['<button className="w-32 size-16">Settings</button>', /visible/],
    ['<button className="size-16 w-32">Settings</button>', /visible/],
    ['<button className="w-[76px] size-32">Settings</button>', /76px/],
    ['<button className="size-32 w-[76px]">Settings</button>', /76px/],
    ['<nav className="md:w-16"><button><span className="@sm:hidden @md:block">Settings</span></button></nav>', /64px/],
    ['<nav className="md:w-16"><button><span className="hidden @md:block">Settings</span></button></nav>', /64px/],
    ['<nav className="md:w-16 @md:w-64"><button><span className="hidden @md:block">Settings</span></button></nav>', /visible/],
  ];
  const expected = [[2, "100px"], [3, "76px"], [10, "76px"], [11, "76px"], [12, "64px"], [13, "64px"]];
  const source = marked.map(([markup]) => markup).join("\n");
  const { findings } = runAudit(t, {"controls.tsx": source}, {rules: ["tight-label-box"]});
  assert.deepEqual(findings.map(({line, problem}) => [line, problem.match(/\d+px/)?.[0]]), expected);
});

test("neutral tokens and zero chroma colors stay off accent findings", (t) => {
  const { findings } = runAudit(t, {
    "tokens.css": [
      ".a { border-left: 1px solid var(--color-gray-200); }",
      ".b { border-left: 1px solid hsl(var(--border)); }",
      ".c { border-left: 1px solid hsl(var(--primary)); }",
      ".d { border-left: 1px solid oklch(0.8 0 0); }",
      ".e { border-left: 2px solid oklch(0.8 0 0); }",
      ".f { border-left: 1px solid hsl(0 0% 80%); }",
      ".g { border-left: 1px solid oklch(0.7 0.15 250); }",
      ".j { border-top: 3px solid var(--color-border-accent); border-radius: 8px; }",
      ".k { border-top: 3px solid var(--color-bg-brand); border-radius: 8px; }",
      ".l { border-top: 3px solid var(--color-text-primary); border-radius: 8px; }",
      ".m { border-top: 3px solid var(--color-gray-200); border-radius: 8px; }",
      ".n { border-top: 3px solid var(--color-bg-hovered); border-radius: 8px; }",
      ".o { border-top: 3px solid var(--bg-hovered); border-radius: 8px; }",
      ".p { border-top: 3px solid var(--border-accent); border-radius: 8px; }",
      ".q { border-top: 3px solid color-mix(in srgb, #cccccc 40%, transparent); border-radius: 8px; }",
      ".r { border-top: 3px solid color-mix(in oklab, var(--border) 60%, var(--brand)); border-radius: 8px; }",
    ].join("\n"),
    "Borders.tsx": [
      '<div className="border-l border-[oklch(0.8_0_0)] pl-3">Neutral</div>',
      '<div className="border-l border-[oklch(0.7_0.15_250)] pl-3">Accent</div>',
    ].join("\n"),
  });
  assert.deepEqual(findings.map((f) => `${path.basename(f.file)}:${f.line}:${f.rule}:${f.confidence}`), [
    "Borders.tsx:2:left-accent-bar:fix",
    "tokens.css:3:left-accent-bar:fix",
    "tokens.css:5:left-accent-bar:review",
    "tokens.css:7:left-accent-bar:fix",
    "tokens.css:8:rounded-accent-border:fix",
    "tokens.css:9:rounded-accent-border:fix",
    "tokens.css:14:rounded-accent-border:fix",
    "tokens.css:16:rounded-accent-border:fix",
  ]);
});

test("double-focus-line flags a gapped focus line only on a bordered control", (t) => {
  const { findings } = runAudit(t, {
    "Focus.tsx": [
      '<a className="rounded-md border-2 border-primary focus-visible:outline-2 focus-visible:outline-offset-2">Back</a>',
      '<input className="rounded-md border focus:ring-2 focus:ring-offset-[3px]" />',
      '<label className="rounded-lg border focus-within:outline-2 focus-within:outline-offset-2">Number</label>',
      '<button className="rounded-md bg-primary focus-visible:outline-2 focus-visible:outline-offset-2">Save</button>',
      '<a className="rounded-md border focus-visible:outline-2 focus-visible:outline-offset-0">Back</a>',
      '<a className="rounded-md border border-transparent focus-visible:outline-2 focus-visible:outline-offset-2">Back</a>',
      '<a className="border focus-visible:ring-offset-2">Link</a>',
      '<a className="border border-0! focus-visible:outline-2 focus-visible:outline-offset-2">Link</a>',
      '<a className="border-[0px] focus-visible:outline-2 focus-visible:outline-offset-2">Link</a>',
      '<a className="border md:border-0 md:focus-visible:outline-2 md:focus-visible:outline-offset-2">Link</a>',
      '<a className="border border-slate-400/0 focus-visible:outline-2 focus-visible:outline-offset-2">Link</a>',
      '<a className="border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:!outline-offset-0">Link</a>',
      '<a className="border focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-inset!">Link</a>',
      '<button className={outlined ? "border focus-visible:outline-2 focus-visible:outline-offset-0" : "border-0 focus-visible:outline-2 focus-visible:outline-offset-2"}>Save</button>',
      '<button className="border focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-offset-1">More</button>',
      '<button className={outlined ? "border border-slate-300" : "bg-blue-600 focus-visible:ring-2 focus-visible:ring-offset-2"}>Save</button>',
      '<button className="border md:focus-visible:ring-2 max-md:focus-visible:ring-offset-2">Save</button>',
      '<button className="border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-none">Save</button>',
      '<button className="border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-offset-[0px]!">Save</button>',
      '<a className="border-b focus-visible:outline-2 focus-visible:outline-offset-2">Tab</a>',
      '<a className="border focus-visible:outline-2 focus-visible:-outline-offset-2">Card</a>',
    ].join("\n"),
  });
  assert.deepEqual(findings.map((f) => `${f.line}:${f.rule}:${f.confidence}`), [
    "1:double-focus-line:review",
    "2:double-focus-line:review",
    "3:double-focus-line:review",
  ]);
});

test("JS strings are read as class lists only when most words look like utilities", (t) => {
  const { findings } = runAudit(t, {
    "copy.ts": [
      'export const help = "Do not use transition-all in production code";',
      'export const hint = "avoid transition-all here";',
      'export const error = "Error: transition-all";',
      'export const card = "relative flex border rounded transition-all";',
      'export const custom = "card-root transition-all";',
      'export const toggle = `rounded-xl ${active ? "bg-primary text-white" : "bg-muted"} transition-all`;',
      'export const lint = "lint transition-all";',
    ].join("\n"),
  });
  assert.deepEqual(findings.map((f) => [f.line, f.rule]), [[4, "transition-all"], [5, "transition-all"], [6, "transition-all"]]);
});

test("CSS and Tailwind share thresholds for hover scale, top borders, blur and left border width", (t) => {
  const { findings } = runAudit(t, {
    "parity.css": [
      "a.card:hover { transform: scale(1.05); }",
      ".top { border-top: 4px solid #ddd; border-radius: 8px; }",
      ".top-accent { border-top: 4px solid #3b82f6; border-radius: 8px; }",
      ".cover { filter: blur(60px); }",
      ".orb { position: absolute; filter: blur(60px); }",
      ".pop { backdrop-filter: blur(16px); }",
      ".side { border-left: 3px solid #ddd; }",
    ].join("\n"),
    "Parity.tsx": [
      '<a href="/go" className="rounded-xl hover:scale-105">Card</a>',
      '<div className="rounded-xl border-t-4 border-gray-300">Top</div>',
      '<div className="rounded-xl backdrop-blur-[16px]">Glass</div>',
      '<div className="border-l-[3px] border-gray-300">Side</div>',
    ].join("\n"),
  });
  assert.deepEqual(findings.map((f) => `${path.basename(f.file)}:${f.line}:${f.rule}:${f.confidence}`), [
    "parity.css:1:hover-scale-card:review",
    "parity.css:3:rounded-accent-border:fix",
    "parity.css:5:ambient-gradient-blob:review",
    "parity.css:7:left-accent-bar:fix",
    "Parity.tsx:1:hover-scale-card:review",
    "Parity.tsx:4:left-accent-bar:fix",
  ]);
});

test("folders named analysis or output are audited and indented Sass is not counted", (t) => {
  const { files, findings } = runAudit(t, {
    "src/features/analysis/a.css": ".x { transition: all 1s; }",
    "src/output/b.css": ".y { transition: all 1s; }",
    "c.sass": ".z\n  border-left: 4px solid red",
  });
  assert.equal(files, 2);
  assert.deepEqual(findings.map((f) => `${path.basename(f.file)}:${f.rule}`), ["a.css:transition-all", "b.css:transition-all"]);
});

test("sticky-viewport-gap reviews centered viewport tracks and spares content-sized previews and ordinary heroes", (t) => {
  const { findings } = runAudit(t, {
    "demo.css": [
      "@media (min-width: 1024px) { .pin { position: sticky; align-items: center; height: 100vh; } }",
      ".pin { position: sticky; place-items: center; min-height: 100svh; }",
      ".pin { position: sticky; align-items: center; height: min(600px, 100vh); }",
      ".hero { display: grid; align-items: center; height: 100vh; }",
      ".pin { position: sticky; align-items: start; height: 100vh; }",
    ].join("\n"),
    "Tour.tsx": [
      '<div className="sticky top-0 grid h-dvh place-items-center" />',
      '<div className="lg:sticky lg:h-screen flex flex-col justify-center" />',
      '<div className="sticky h-screen flex flex-col items-center" />',
      '<div className="lg:sticky max-md:h-screen grid items-center" />',
    ].join("\n"),
    "column.css": [
      ".pin { position: sticky; display: flex; flex-direction: column; justify-content: center; height: 100vh; }",
      ".pin { position: sticky; display: flex; flex-direction: column; align-items: center; height: 100vh; }",
    ].join("\n"),
  });
  assert.equal(findings.length, 5);
  assert.ok(findings.every((f) => f.rule === "sticky-viewport-gap" && f.confidence === "review" && f.line <= 2));
});

test("ambient-gradient-blob flags colored blur orbs positioned elsewhere and spares media and plain blurs", (t) => {
  const { findings } = runAudit(t, {
    "blob.css": [
      ".orb { filter: blur(90px); width: 500px; height: 500px; background: #a855f7; }",
      ".orb2 { filter: blur(90px); background: #a855f7; z-index: -1; }",
      '.hero::before { content: ""; filter: blur(90px); background: radial-gradient(#a855f7, transparent); inset: 0; }',
      ".glow { pointer-events: none; filter: blur(90px); }",
      ".cover { filter: blur(60px); }",
      ".photo img { filter: blur(90px); background: #ccc; }",
      "video { filter: blur(90px); background: #000; }",
      ".hero-backdrop { position: absolute; filter: blur(90px); background: #a855f7; }",
      ".hero-art { filter: blur(90px); background-image: url(a.jpg); }",
      ".panel { filter: blur(60px); background: var(--surface); }",
      ".orb3, img { position: absolute; filter: blur(90px); }",
    ].join("\n"),
    "Art.tsx": '<img className="absolute blur-3xl rounded-full" src="a.png" />',
  });
  assert.deepEqual(findings.map((f) => [f.line, f.rule]), [1, 2, 3, 4, 8, 11].map((line) => [line, "ambient-gradient-blob"]));
});

test("pb_data folders hold runtime data and are never audited", (t) => {
  const { files } = runAudit(t, {
    "apps/server/pb_data/storage/a.css": ".x { transition: all 1s; }",
    "src/b.css": ".y { transition: all 1s; }",
  });
  assert.equal(files, 1);
});

test("tight-label-box flags rows of three labeled buttons that cannot wrap while sparing pairs, wrapped, stacked, scrolling and icon rows", (t) => {
  const marked = [
    '<div className="flex gap-2"><Button>Back</Button><Button>Skip</Button><Button>Next</Button></div>',
    '<div className="flex sm:flex-wrap gap-2"><button type="button">Approve request</button><button type="button">Reject</button><button type="button">Later</button></div>',
    '<div className="flex gap-2"><Tooltip><Button>Export CSV</Button></Tooltip><Button>Print report</Button><Button>{t.cancel}</Button></div>',
    '<div role="dialog"><div className="flex justify-end gap-2"><Button>Cancel</Button><Button>Archive</Button><Button>Delete permanently</Button></div></div>',
    '<div className="flex flex-wrap flex-nowrap gap-2"><button type="button">Save draft</button><button type="button">Discard</button><button type="button">Send</button></div>',
  ];
  const clean = [
    '<div className="flex gap-2"><Button>Einstellungen speichern</Button><Button>Abbrechen</Button></div>',
    '<div className="flex gap-2"><Button>{t.save}</Button><Button>{t.cancel}</Button></div>',
    '<div className="flex flex-wrap gap-2"><Button>Edit</Button><Button>Delete</Button><Button>Other</Button></div>',
    '<div className="flex flex-wrap-reverse gap-2"><Button>Edit</Button><Button>Delete</Button><Button>Other</Button></div>',
    '<div className="flex flex-col sm:flex-row gap-2"><Button>Save</Button><Button>Cancel</Button><Button>Other</Button></div>',
    '<div className="flex flex-col-reverse md:flex-row gap-2"><Button>Save</Button><Button>Cancel</Button><Button>Other</Button></div>',
    '<div className="flex overflow-x-auto gap-2"><Button>First</Button><Button>Second</Button><Button>Other</Button></div>',
    '<div className="flex overflow-x-scroll gap-2"><Button>First</Button><Button>Second</Button><Button>Other</Button></div>',
    '<div className="flex gap-2" style={{ flexWrap: "wrap" }}><Button>Save</Button><Button>Cancel</Button><Button>Other</Button></div>',
    '<div className="sm:flex gap-2"><Button>Save</Button><Button>Cancel</Button><Button>Other</Button></div>',
    '<div className="hidden sm:flex gap-2"><Button>Save</Button><Button>Cancel</Button><Button>Other</Button></div>',
    '<div className="flex invisible gap-2"><Button>Save</Button><Button>Cancel</Button><Button>Other</Button></div>',
    '<div className="flex sr-only gap-2"><Button>Save</Button><Button>Cancel</Button><Button>Other</Button></div>',
    '<div className="flex gap-2"><Button>Save</Button></div>',
    '<div className="flex justify-end gap-2"><Button>Cancel</Button><Button>Save</Button></div>',
    '<div className="flex gap-2"><Button>Keep editing</Button><Button>Done</Button></div>',
    '<div className="flex gap-2"><Button>Save</Button><Button isIconOnly aria-label="More"><Dots /></Button></div>',
    '<div className="flex gap-2"><IconButton aria-label="Edit"><EditIcon /></IconButton><button type="button" aria-label="Delete"><TrashIcon /><span className="sr-only">Delete</span></button></div>',
    '<nav className="flex gap-2"><button type="button">Previous</button><button type="button">Next</button><button type="button">Other</button></nav>',
    '<header className="flex gap-2"><button type="button">Sign in</button><button type="button">Get started</button><button type="button">Other</button></header>',
    '<ul className="flex gap-2"><li><button type="button">One</button></li><li><button type="button">Two</button></li><li><button type="button">Three</button></li></ul>',
    '<li><div className="flex gap-2"><Button>Edit</Button><Button>Delete</Button><Button>Other</Button></div></li>',
    '<div role="row"><div className="flex gap-2"><Button>Edit</Button><Button>Delete</Button><Button>Other</Button></div></div>',
    '<div role="tablist" className="flex gap-2"><button type="button" role="tab">General</button><button type="button" role="tab">Billing</button><button type="button" role="tab">Usage</button></div>',
    '<div role="toolbar" className="flex gap-2"><button type="button">Bold</button><button type="button">Italic</button><button type="button">Other</button></div>',
    '<div role="menubar" className="flex gap-2"><button type="button">File</button><button type="button">Edit</button><button type="button">View</button></div>',
    '<Popover.Content className="flex gap-2"><Button>Apply</Button><Button>Reset</Button><Button>Other</Button></Popover.Content>',
    '<Popover.Dialog><div className="flex gap-2"><Button>Apply</Button><Button>Reset</Button><Button>Other</Button></div></Popover.Dialog>',
    '<div className="flex gap-2"><p><Button>First</Button></p><p><Button>Second</Button></p><p><Button>Third</Button></p></div>',
    '<div className="flex gap-2"><Dropdown><Dropdown.Trigger><Button>Actions</Button></Dropdown.Trigger><Dropdown.Popover><Button>Edit</Button><Button>Delete</Button></Dropdown.Popover></Dropdown></div>',
    '<div className="flex gap-4"><div className="rounded-xl border p-4"><Button>Plan A</Button></div><div className="rounded-xl border p-4"><Button>Plan B</Button></div><div className="rounded-xl border p-4"><Button>Plan C</Button></div></div>',
    '<div className="flex items-center justify-between gap-4"><div><h3>Title</h3></div><div className="flex flex-wrap gap-2"><Button>Save</Button><Button>Cancel</Button><Button>Other</Button></div></div>',
    '{/* ui-slop-ignore tight-label-box */}',
    '<div className="flex gap-2"><Button>Save</Button><Button>Cancel</Button><Button>Other</Button></div>',
  ];
  const { findings } = runAudit(
    t,
    {
      "actions.tsx": [...marked, ...clean].join("\n"),
      "actions.html": '<div class="flex gap-2" style="flex-wrap: wrap;"><button>Save changes</button><button>Discard draft</button><button>Send</button></div>\n<div class="flex gap-2"><button>Save changes</button><button>Discard draft</button><button>Send</button></div>',
    },
    { rules: ["tight-label-box"] },
  );
  const tsxHits = findings.filter((f) => path.basename(f.file) === "actions.tsx");
  assert.deepEqual(
    tsxHits.map((f) => f.line),
    marked.map((_, i) => i + 1),
  );
  for (const finding of tsxHits) {
    assert.equal(finding.confidence, "review");
    assert.match(finding.problem, /no wrap/i);
    assert.match(finding.suggestion, /flex-wrap/);
  }
  const htmlHits = findings.filter((f) => path.basename(f.file) === "actions.html");
  assert.deepEqual(
    htmlHits.map((f) => f.line),
    [2],
  );
});

test("tight-label-box flags multi-column base date/month/time grids while sparing responsive and 1-column grids", (t) => {
  const marked = [
    '<div className="grid grid-cols-2 gap-3"><input type="date" /><input type="date" /></div>',
    '<div className="inline-grid grid-cols-3 gap-2"><input type="month" /><div><button>Save</button></div></div>',
    '<div className="grid grid-cols-[1fr_1fr] gap-2"><Input type="time" /><input type="text" /></div>',
    '<div className="grid gap-2" style={{ gridTemplateColumns: "1fr 1fr" }}><input type="datetime-local" /><input type="text" /></div>',
    '<form className="grid grid-cols-2 gap-2"><div><label>Week<input type={x ? "week" : "text"} /></label></div><div><button>Go</button></div></form>',
    '<div className="grid grid-cols-2 gap-2"><div><div><div><div><div><input type="date" /></div></div></div></div></div><div><button>Ok</button></div></div>',
    '<div className="grid grid-cols-2 grid-cols-1 gap-2"><input type="date" /><input type="date" /></div>',
    '<div className="grid grid-cols-2 gap-2"><div className="grid grid-cols-1"><input type="month" /></div><div><button>1</button></div></div>',
    '<div aria-hidden="false" className="grid grid-cols-2 gap-2"><input type="date" /><input type="date" /></div>',
    '<div className="grid gap-2" style={{ gridTemplateColumns: "repeat(1, 5rem 5rem)" }}><input type="date" /><button>1</button></div>',
    '<div className="grid gap-2" style={{ gridTemplateColumns: "180px repeat(auto-fit, minmax(160px, 1fr))" }}><input type="date" /><button>1</button></div>',
  ];
  const clean = [
    '<div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><input type="date" /><input type="date" /></div>',
    '<div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2"><input type="month" /><button>1</button></div>',
    '<div className="grid grid-cols-1 gap-2 @sm:grid-cols-2"><input type="time" /><button>Now</button></div>',
    '<div className="grid grid-cols-2 grid-cols-[1fr] gap-2"><input type="date" /><input type="date" /></div>',
    '<div className="grid gap-2" style={{ gridTemplateColumns: "[start] 1fr [end]" }}><input type="date" /></div>',
    '<div className="grid grid-cols-2 gap-2"><div className="col-span-full"><input type="date" /></div><div><button>Go</button></div></div>',
    '<div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}><input type="date" /><input type="date" /></div>',
    '<div className="hidden sm:grid grid-cols-2 gap-2"><input type="date" /><input type="date" /></div>',
    '<div className="sm:grid grid-cols-2 gap-2"><input type="date" /><input type="date" /></div>',
    '<div className="grid invisible grid-cols-2 gap-2"><input type="date" /><input type="date" /></div>',
    '<div className="grid grid-cols-2 gap-2"><input type="text" /><input type="email" /></div>',
    '<section className="grid grid-cols-2"><div className="rounded-xl border p-4"><div className="grid grid-cols-1"><input type="date" /></div></div></section>',
    '{/* ui-slop-ignore tight-label-box */}',
    '<div className="grid grid-cols-2 gap-2"><input type="date" /><input type="date" /></div>',
  ];
  const { findings } = runAudit(
    t,
    {
      "dates.tsx": [...marked, ...clean].join("\n"),
      "dates.html": '<div class="grid" style="grid-template-columns: 1fr 1fr;"><input type="date"><input type="date"></div>',
    },
    { rules: ["tight-label-box"] },
  );
  const tsxHits = findings.filter((f) => path.basename(f.file) === "dates.tsx");
  assert.deepEqual(
    tsxHits.map((f) => f.line),
    marked.map((_, i) => i + 1),
  );
  for (const finding of tsxHits) {
    assert.equal(finding.confidence, "review");
    assert.match(finding.problem, /native date, month, or time input/i);
    assert.match(finding.suggestion, /grid-cols-1/);
  }
  const htmlHits = findings.filter((f) => path.basename(f.file) === "dates.html");
  assert.deepEqual(
    htmlHits.map((f) => f.line),
    [1],
  );
});

test("layout-containment-trap flags layout/paint containment across CSS, inline styles, and Tailwind while sparing safe values", (t) => {
  const { findings } = runAudit(
    t,
    {
      "contain.css": [
        ".frame-a { contain: layout; }",
        ".frame-b { contain: paint; }",
        ".frame-c { contain: strict; }",
        ".frame-d { contain: content; }",
        ".frame-e { contain: layout style; }",
        ".frame-imp { contain: layout !important; contain: none; }",
        ".safe-none { contain: none; }",
        ".safe-size { contain: size; }",
        ".safe-inline { contain: inline-size; }",
        ".safe-style { contain: style; }",
        ".safe-reset { contain: layout; contain: none; }",
        ".safe-imp-reset { contain: layout; contain: none !important; }",
        ".safe-fit { object-fit: contain; overscroll-behavior: contain; }",
        ".safe-var { contain: var(--layout-containment); }",
        ".safe-var-fallback { contain: var(--paint-mode, none); }",
        "/* ui-slop-ignore layout-containment-trap */",
        ".ignored { contain: layout; }",
      ].join("\n"),
      "Contain.tsx": [
        '<div className="contain-layout">A</div>',
        '<div className="contain-paint">B</div>',
        '<div className="contain-strict">C</div>',
        '<div className="contain-content">D</div>',
        '<div className="[contain:layout_style]">E</div>',
        '<div className="md:contain-layout">F</div>',
        '<div className="contain-none md:contain-layout">G</div>',
        '<div className="md:contain-layout contain-none">H</div>',
        '<div className="contain-layout contain-size">I</div>',
        '<div className="contain-layout contain-style">J</div>',
        '<div className="contain-none contain-layout!">K</div>',
        '<div style={{ contain: "layout" }}>L</div>',
        '<div className="contain-layout contain-none">Safe reset</div>',
        '<div className="contain-none contain-layout">Safe order independent reset</div>',
        '<div className="contain-layout [contain:none]">Safe arb reset</div>',
        '<div className="contain-style contain-size">Safe style/size</div>',
        '<div className="[contain:var(--layout)]">Safe var</div>',
        '<img className="object-contain bg-contain overscroll-contain" alt="x" />',
        "{/* ui-slop-ignore layout-containment-trap */}",
        '<div className="contain-paint">Ignored</div>',
      ].join("\n"),
    },
    { rules: ["layout-containment-trap"] },
  );
  assert.deepEqual(
    findings.map((f) => `${path.basename(f.file)}:${f.line}:${f.confidence}`),
    [
      "contain.css:1:review",
      "contain.css:2:review",
      "contain.css:3:review",
      "contain.css:4:review",
      "contain.css:5:review",
      "contain.css:6:review",
      "Contain.tsx:1:review",
      "Contain.tsx:2:review",
      "Contain.tsx:3:review",
      "Contain.tsx:4:review",
      "Contain.tsx:5:review",
      "Contain.tsx:6:review",
      "Contain.tsx:7:review",
      "Contain.tsx:8:review",
      "Contain.tsx:9:review",
      "Contain.tsx:10:review",
      "Contain.tsx:11:review",
      "Contain.tsx:12:review",
    ],
  );
});

test("--fail-on fix exits clean on review-only findings while the review default keeps failing", (t) => {
  const reviewOnly = fixture(t, { "Hero.tsx": '<h1 className="bg-gradient-to-r from-sky-500 to-violet-500 bg-clip-text text-transparent">Hi</h1>' });
  const withFix = fixture(t, { "Card.tsx": '<button className="transition-all">Save</button>' });
  const run = (root, ...args) => spawnSync(process.execPath, [CLI, root, ...args], { encoding: "utf8" });
  assert.equal(run(reviewOnly).status, 1);
  assert.equal(run(reviewOnly, "--fail-on", "review").status, 1);
  const fixGate = run(reviewOnly, "--fail-on", "fix");
  assert.equal(fixGate.status, 0);
  assert.match(fixGate.stdout, /gradient-text\s+\[review\]/);
  assert.equal(run(withFix, "--fail-on", "fix").status, 1);
  const bad = run(withFix, "--fail-on", "warn");
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /--fail-on must be 'fix' or 'review'/);
});

test("heavy-glass-panel spares floating docks, bars, menus and composers but keeps flagging content cards", (t) => {
  const { findings } = runAudit(
    t,
    {
      "glass.css": [
        ".bottom-dock { backdrop-filter: blur(24px); }",
        ".mobile-tabbar { backdrop-filter: blur(24px); }",
        ".tab-bar { -webkit-backdrop-filter: blur(30px); }",
        ".content-card { backdrop-filter: blur(24px); }",
        ".account-menu { backdrop-filter: blur(24px); }",
        ".chat-composer { backdrop-filter: blur(24px); }",
        ".zoom { position: absolute; backdrop-filter: blur(24px); }",
        ".sidebar-card { backdrop-filter: blur(24px); }",
      ].join("\n"),
      "Glass.tsx": [
        '<div className="absolute bottom-2 rounded-lg bg-popover/90 backdrop-blur-xl">Tools</div>',
        '<div className="rounded-lg bg-popover/90 backdrop-blur-xl">Card</div>',
      ].join("\n"),
    },
    { rules: ["heavy-glass-panel"] },
  );
  assert.deepEqual(findings.map((f) => [path.basename(f.file), f.line]), [["glass.css", 4], ["glass.css", 8], ["Glass.tsx", 2]]);
});

test("layout-containment-trap flags a blurred, transformed or filtered ancestor that holds a fixed descendant rule", (t) => {
  const { findings } = runAudit(
    t,
    {
      "header.css": [
        "header { backdrop-filter: blur(12px); }",
        "header .dock { position: fixed; bottom: 0; }",
        ".toolbar { transform: translateZ(0); }",
        ".toolbar > nav { position: fixed; }",
        ".app-header { filter: none; }",
        ".app-header .sheet { position: fixed; }",
        ".top-header::before { backdrop-filter: blur(16px); }",
        ".top-header .menu { position: fixed; }",
        ".sticky-header { position: sticky; backdrop-filter: blur(16px); }",
        ".modal { position: fixed; inset: 0; }",
        ".bar-header { transform: scale(1); transform: none; }",
        ".bar-header .tray { position: fixed; }",
        ".rail { filter: blur(2px); }",
        ".rail + .fab, .rail ~ .sheet { position: fixed; }",
      ].join("\n"),
      "nested.scss": ".shell-header {\n  -webkit-backdrop-filter: blur(8px);\n  .tabs { position: fixed; }\n}\n",
    },
    { rules: ["layout-containment-trap"] },
  );
  assert.deepEqual(
    findings.map((f) => `${path.basename(f.file)}:${f.line}`),
    ["header.css:1", "header.css:3", "nested.scss:2"],
  );
  assert.match(findings[0].problem, /containing block for the fixed `header \.dock`/);
  assert.match(findings[0].suggestion, /::before/);
});

test("layout-containment-trap skips a fixed rule only when its @media width range cannot meet the trapping rule", (t) => {
  const { findings } = runAudit(
    t,
    {
      "split.css": [
        "@media (min-width: 640px) { .top { backdrop-filter: blur(12px); } }",
        "@media (max-width: 639px) { .top .dock { position: fixed; } }",
        "@media (min-width: 1024px) { .bar { transform: translateZ(0); } }",
        "@media screen and (max-width: 767px) { .bar .tray { position: fixed; } }",
        "@media (width >= 40rem) { .rail { filter: blur(2px); } }",
        "@media (width < 40rem) { .rail .fab { position: fixed; } }",
        "@media (min-width: 640px) { .edge { backdrop-filter: blur(8px); } }",
        "@media (max-width: 640px) { .edge .sheet { position: fixed; } }",
        ".hero { backdrop-filter: blur(8px); }",
        "@media (max-width: 639px) { .hero .menu { position: fixed; } }",
        "@media (min-width: 640px) and (max-width: 1023px) { .nav { transform: scale(1); } }",
        "@media (min-width: 768px) { .nav .panel { position: fixed; } }",
        "@media not all and (min-width: 640px) { .tabs { filter: blur(1px); } }",
        "@media (min-width: 640px) { .tabs .menu { position: fixed; } }",
        "@media (min-width: 900px) { .pane { backdrop-filter: blur(4px); } }",
        "@media (min-width: 640px) or (max-width: 300px) { .pane .pop { position: fixed; } }",
      ].join("\n"),
      "nested.scss": [
        ".shell {",
        "  @media (min-width: 640px) { backdrop-filter: blur(8px); }",
        "  .dock { @media (max-width: 639px) { position: fixed; } }",
        "}",
        ".frame {",
        "  @media (min-width: 640px) { backdrop-filter: blur(8px); }",
        "  .dock { @media (min-width: 640px) { position: fixed; } }",
        "}",
      ].join("\n"),
    },
    { rules: ["layout-containment-trap"] },
  );
  assert.deepEqual(
    findings.map((f) => `${path.basename(f.file)}:${f.line}`),
    ["nested.scss:6", "split.css:7", "split.css:9", "split.css:11", "split.css:13", "split.css:15"],
  );
});

test("left-accent-bar lets a 3px or narrower selection rail pass however it is drawn and flags wider rails", (t) => {
  const { findings } = runAudit(t, {
    "rails.css": [
      '.list [aria-selected="true"]::before { content: ""; position: absolute; left: 0; top: 8px; bottom: 8px; width: 2px; background: var(--accent); }',
      '.nav a[aria-current="page"] { box-shadow: inset 2px 0 0 var(--accent); }',
      '.card::before { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 2px; background: var(--accent); }',
      ".card { box-shadow: inset 3px 0 0 var(--accent); }",
      '.nav a[aria-current="page"]::after { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 4px; background: var(--accent); }',
      '.tabs [aria-selected="true"] { box-shadow: inset 4px 0 0 var(--accent); }',
      '.row[aria-current="true"] { background: linear-gradient(90deg, var(--accent) 2px, transparent 2px); }',
      '.nav a[aria-current="page"] { border-left: 4px solid var(--accent); }',
      ".tab-panel { box-shadow: inset 3px 0 0 var(--accent); }",
      '.nav-card::before { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 3px; background: var(--accent); }',
    ].join("\n"),
    "Rails.tsx": [
      '<a aria-current="page" className="relative before:absolute before:left-0 before:inset-y-0 before:w-0.5 before:bg-accent">Inbox</a>',
      '<a aria-current="page" className="shadow-[inset_2px_0_0_var(--accent)]">Inbox</a>',
      '<div className="shadow-[inset_2px_0_0_#10b981] pl-3">Card</div>',
      '<a aria-current="page" className="relative before:absolute before:left-0 before:inset-y-0 before:w-1 before:bg-accent">Wide</a>',
      '<div role="tablist" className="shadow-[inset_3px_0_0_orange] p-4">Tabs</div>',
    ].join("\n"),
  });
  const bars = findings.filter((f) => f.rule === "left-accent-bar");
  assert.deepEqual(bars.map((f) => `${path.basename(f.file)}:${f.line}:${f.rule}`), [
    "rails.css:3:left-accent-bar",
    "rails.css:4:left-accent-bar",
    "rails.css:5:left-accent-bar",
    "rails.css:6:left-accent-bar",
    "rails.css:8:left-accent-bar",
    "rails.css:9:left-accent-bar",
    "rails.css:10:left-accent-bar",
    "Rails.tsx:3:left-accent-bar",
    "Rails.tsx:4:left-accent-bar",
    "Rails.tsx:5:left-accent-bar",
  ]);
});

test("structural audit spares multiline block-span buttons, literal ternaries, max-sm controls, mutually exclusive arms, full-row triggers, and binary decisions", (t) => {
  const { findings } = runAudit(t, {
    "MultiSpan.tsx": [
      'import { Mail } from "lucide-react";',
      '<button type="button" className="flex max-w-full items-start gap-2 text-left"><span className="min-w-0"><span>{text}</span><span className="block text-xs text-dim">{site}</span></span><span className="mt-0.5"><Mail className="size-4" /></span></button>',
      '<button type="button" className="flex items-start gap-2"><span className="flex flex-col"><span>Title</span><span>Sub</span></span><Mail className="size-4" /></button>',
      '<button type="button" className="flex gap-2"><Mail className="size-4" /><span className="block">Save</span></button>',
    ].join("\n"),
    "ActionBars.tsx": [
      '<div className="flex gap-2"><Button>{saving ? "Saving changes…" : "Save"}</Button><Button>Cancel</Button><Button>Share</Button></div>',
      '<div className="flex gap-2"><Button>{saving ? label : "Save"}</Button><Button>Cancel</Button><Button>Share</Button></div>',
      '<div className="flex gap-1"><Button>Unhide</Button><Button aria-label="Remove"><Icon /><span className="max-sm:sr-only">Remove from my Alim</span></Button><Button>Share</Button></div>',
      '<div className="flex gap-1"><Button>Unhide</Button><ConfirmButton trigger={<Button aria-label="Remove"><Icon /><span className="max-sm:sr-only">Remove</span></Button>}>Dialog text.</ConfirmButton><Button>Share</Button></div>',
      '<div className="flex gap-1"><Button>Cancel</Button><ConfirmButton trigger={<Button>Delete permanently</Button>}>Dialog text.</ConfirmButton><Button>Share</Button></div>',
      '<div className="flex gap-2">{editing ? <Button>Save draft</Button> : <Button>Edit note</Button>}<Button>Share</Button></div>',
      '<div className="flex gap-2">{editing ? <div><Button>Save draft</Button></div> : <div><Button>Edit note</Button></div>}<Button>Share</Button></div>',
      '<div className="flex gap-2">{editing ? <><Button>Save changes</Button><Button>Discard draft</Button></> : <Button>Edit</Button>}<Button>Share</Button></div>',
      '<div className="flex max-sm:flex-wrap gap-2"><Button>Save draft</Button><Button>Discard</Button><Button>Share</Button></div>',
      '<div className="flex max-sm:flex-col gap-2"><Button>Save draft</Button><Button>Discard</Button><Button>Share</Button></div>',
    ].join("\n"),
    "RowCases.tsx": [
      '<li><button type="button" className="w-full text-left"><span>Thread</span></button><button aria-label="Pin"><PinIcon /></button><button aria-label="Hide"><HideIcon /></button></li>',
      '<li><Popover><Button>{task.title}</Button></Popover><AppLink href="/draft">Reply draft</AppLink><Button isIconOnly aria-label={source.label}><MailIcon /></Button></li>',
      '<li><Popover><Button>{task.title}</Button></Popover><AppLink href="/draft">Reply draft</AppLink><Button>{source.label}</Button></li>',
      '<li><span>Suggested update</span><div><Button>Accept</Button><Button>Dismiss</Button></div></li>',
      '<li><span>Item</span><div><Button>Edit</Button><Button>Remove</Button></div></li>',
      '<li><span>Suggested update</span><a href="/s">Source</a><div><Button>Accept</Button><Button>Dismiss</Button></div></li>',
      '<li><span>Google</span>{confirming ? <><Button>Unlink</Button><Button>Keep</Button></> : <Button>Unlink…</Button>}</li>',
      '<li><span>Google</span>{confirming ? <><Button>Unlink</Button><Button>Keep</Button></> : <><Button>Edit</Button><Button>Remove</Button></>}</li>',
    ].join("\n"),
  }, { rules: ["unaligned-inline-icon", "tight-label-box", "crowded-row-actions"] });
  assert.deepEqual(
    findings.map((f) => `${path.basename(f.file)}:${f.line}:${f.rule}`),
    [
      "ActionBars.tsx:1:tight-label-box",
      "ActionBars.tsx:2:tight-label-box",
      "ActionBars.tsx:5:tight-label-box",
      "ActionBars.tsx:8:tight-label-box",
      "MultiSpan.tsx:4:unaligned-inline-icon",
      "RowCases.tsx:3:crowded-row-actions",
      "RowCases.tsx:5:crowded-row-actions",
      "RowCases.tsx:6:crowded-row-actions",
      "RowCases.tsx:8:crowded-row-actions",
    ],
  );
});

test("version-in-copy flags update messages that name a version", (t) => {
  const { findings } = runAudit(t, {
    "Bad.tsx": `
<button>Update to {latestVersion}</button>
<button>Update to 2.4.1</button>
<Toast title={\`Version \${app.version} is ready\`} />
`,
    "Good.tsx": `
<button>Update</button>
<dl><dt>Version</dt><dd>{version}</dd></dl>
<p>Upgrade to 2.5 GB of storage</p>
<button>Update to {conversion}</button>
`,
    "Update.swift": 'LabeledContent("Version \\(version) is ready")\nText("Alim \\(version)")\n',
  }, { rules: ["version-in-copy"] });
  assert.deepEqual(findings.map((f) => `${path.basename(f.file)}:${f.line}`).sort(), ["Bad.tsx:2", "Bad.tsx:3", "Bad.tsx:4", "Update.swift:1"]);
});

test("taste-aligned rules catch plain eyebrows, pill rosters, shrinking flex icons, wide CSS grids, mobile nowrap, and plain-CSS text card grids", (t) => {
  const { findings } = runAudit(t, {
    "styles.css": `
.wide-grid { display: grid; grid-template-columns: 46px 170px minmax(240px, 1.5fr) minmax(150px, 0.75fr) 112px; }
.safe-grid { display: grid; grid-template-columns: 36px minmax(120px, 160px) minmax(180px, 1.5fr) minmax(120px, 0.75fr) 112px; }
.scroll-grid { display: grid; grid-template-columns: 200px 200px 200px 200px; overflow-x: auto; }
.block-grid { display: block; grid-template-columns: 200px 200px 200px 200px; }
.feature-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; }
.feature-card { border: 1px solid #ddd; border-radius: 12px; background: #fff; }
.bad-tab { display: flex; flex-direction: column; }
.fixed-tab { display: flex; flex-direction: column; }
.fixed-tab svg { flex: 0 0 auto; }
.text-only-tab { display: flex; flex-direction: row; }
.desktop-safe-tab { display: flex; flex-direction: row; white-space: nowrap; }
@media (min-width: 1024px) {
  .header .desktop-safe-tab > img { flex-shrink: 0; }
}
@media (max-width: 760px) {
  .bad-tab { flex-direction: row; white-space: nowrap; }
  .grouped-tab, .tab-panel { white-space: nowrap; }
  .bad-ellipsis-tab { white-space: nowrap; text-overflow: ellipsis; }
  .good-ellipsis-tab { white-space: nowrap; text-overflow: ellipsis; overflow: hidden; }
  .text-only-tab { white-space: nowrap; }
  .fixed-tab { flex-direction: row; }
  .mobile-overflow-grid { display: grid; grid-template-columns: repeat(4, 200px); }
}
`,
    "Hero.tsx": `
export function Hero({ alt }) {
  return (
    <section>
      <p className="text-sm text-muted">Battle-tested skills, plugins &amp; settings</p>
      <h1>Teach your AI agent how to ship.</h1>
      <div className="flex gap-2">
        <span className="rounded-full border px-3">Claude Code</span>
        <span className="rounded-full border px-3">Codex</span>
        <span className="rounded-full border px-3">Antigravity</span>
      </div>
      <div className="flex gap-2">
        {alt ? <span className="rounded-full border px-3">Claude Code</span> : <span className="rounded-full border px-3">Codex</span>}
        <span className="rounded-full border px-3">Antigravity</span>
      </div>
      <ul><li><div className="flex gap-2">
        <span className="rounded-full border px-3">Alpha</span>
        <span className="rounded-full border px-3">Beta</span>
        <span className="rounded-full border px-3">Gamma</span>
      </div></li></ul>
      <div className="flex gap-2">
        <span className="rounded-full border px-3">Pro</span>
        <span className="rounded-full border px-3">Active</span>
        <span className="rounded-full border px-3">Pending</span>
      </div>
      <div className="flex gap-2">
        <span className="rounded-full border px-3"><Logo />Claude</span>
        <span className="rounded-full border px-3"><Logo />Codex</span>
        <span className="rounded-full border px-3"><Logo />Antigravity</span>
      </div>
      <div>
        <p hidden className="text-sm text-muted">Hidden eyebrow copy</p>
        {alt ? <p className="text-sm text-muted">Opposite branch copy</p> : <h1>Visible heading</h1>}
      </div>
    </section>
  );
}
`,
    "Controls.tsx": `
export function Controls() {
  return (
    <div className="grid grid-cols-2">
      <button className="inline-flex items-center gap-2 whitespace-nowrap"><Icon /><span>Claude Code</span></button>
      <button className="inline-flex items-center gap-2 whitespace-nowrap"><Icon className="shrink-0" /><span>Codex</span></button>
      <button className="inline-flex items-center gap-2 whitespace-nowrap"><Icon className="md:shrink-0" /><span>Desktop only</span></button>
      <button className="inline-flex items-center gap-2 whitespace-nowrap"><span className="w-5"><Icon className="shrink-0" /></span><span>Wrapped</span></button>
      <button className="inline-flex items-center gap-2 whitespace-nowrap"><Icon style={{ flexShrink: 0 }} /><span>Inline unitless</span></button>
      <button className="inline-flex items-center gap-2 whitespace-nowrap"><Icon style={{ flex: "1 0 auto" }} /><span>Shorthand zero</span></button>
      <button className="inline-flex items-center gap-2 whitespace-nowrap"><Icon style={{ flexShrink: 0, flex: "1 1 auto" }} /><span>Overridden</span></button>
      <button className="bad-tab"><Icon /><span>Separate block</span></button>
      <button className="fixed-tab"><svg /><span>Protected tab</span></button>
      <button className="text-only-tab"><span>Text only</span></button>
      <button className="desktop-safe-tab"><img src="a.png" alt="" /><span>Desktop only rule</span></button>
    </div>
  );
}
`,
    "ScopedA.astro": `
<style>.scoped-grid { display: grid; grid-template-columns: 1fr 1fr; } .scoped-card { border: 1px solid #ddd; border-radius: 8px; }</style>
<div class="feature-grid">
  <div class="feature-card"><h2>One</h2><p>Plain copy only.</p></div>
  <div class="feature-card"><h2>Two</h2><p>Plain copy only.</p></div>
</div>
`,
    "ScopedB.astro": `
<div class="scoped-grid">
  <div class="scoped-card"><h2>One</h2><p>Unrelated component.</p></div>
  <div class="scoped-card"><h2>Two</h2><p>Unrelated component.</p></div>
</div>
`,
  });
  assert.deepEqual(
    findings.map((f) => `${path.basename(f.file)}:${f.line}:${f.rule}`),
    [
      "Controls.tsx:5:flex-icon-shrink",
      "Controls.tsx:7:flex-icon-shrink",
      "Controls.tsx:8:flex-icon-shrink",
      "Controls.tsx:11:flex-icon-shrink",
      "Controls.tsx:12:flex-icon-shrink",
      "Controls.tsx:15:flex-icon-shrink",
      "Hero.tsx:5:pulsing-kicker-badge",
      "Hero.tsx:7:decorative-brand-pill",
      "ScopedA.astro:3:text-only-feature-grid",
      "styles.css:2:tight-label-box",
      "styles.css:17:tight-label-box",
      "styles.css:18:tight-label-box",
      "styles.css:19:tight-label-box",
      "styles.css:21:tight-label-box",
      "styles.css:23:tight-label-box",
    ],
  );
});

test("CSS cascade scoping, media widths, overflow, fragments, and local icons", (t) => {
  const { findings } = runAudit(t, {
    "A.module.css": ".mod-tab svg { flex-shrink: 0; }",
    "styles.css": `
.mod-tab { display: flex; white-space: nowrap; }
.hover-tab { display: flex; white-space: nowrap; }
.hover-tab:hover svg { flex-shrink: 0; }
.svg-hover-tab { display: flex; white-space: nowrap; }
.svg-hover-tab svg:hover { flex-shrink: 0; }
.sibling-tab { display: flex; white-space: nowrap; }
.sibling-tab + svg { flex-shrink: 0; }
.protected-tab { display: flex; white-space: nowrap; }
.protected-tab svg { flex-shrink: 0 !important; }
.protected-tab svg { flex-shrink: 1; }
.os-icon { flex: none; }
.col-tab { display: flex; flex-direction: column; white-space: nowrap; }
@media (max-width: 280px) {
  .col-tab { flex-direction: row; }
}
.reset-nowrap { display: flex; white-space: nowrap; }
@media (max-width: 760px) {
  .reset-nowrap { white-space: normal; }
}
.was-grid { display: grid; grid-template-columns: 1fr 1fr; }
.was-grid { grid-template-columns: 1fr; }
.split-grid { display: grid; grid-template-columns: 1fr 1fr; }
.split-card { border: 1px solid #ddd; }
.split-card { border-radius: 10px; }
.desktop-five { display: grid; grid-template-columns: 46px 170px minmax(240px, 1.5fr) minmax(150px, 0.75fr) 112px; gap: 14px; }
@media (max-width: 1100px) {
  .desktop-five { grid-template-columns: 42px 160px minmax(240px, 1fr) 120px; }
}
@media (max-width: 760px) {
  .desktop-five { grid-template-columns: 34px 1fr auto; }
  .narrow-grid { display: grid; grid-template-columns: 250px 250px; }
  .bad-overflow-tab { white-space: nowrap; overflow: auto; overflow-x: hidden; }
  .good-ellipsis-tab { white-space: nowrap; }
}
@media (max-width: 480px) {
  .gap-grid { display: grid; grid-template-columns: 240px 240px; gap: 16px; }
}
.good-ellipsis-tab { overflow: hidden; text-overflow: ellipsis; }
`,
    "apps/web/src/ui.tsx": `
export function Icon() {
  return <svg className="os-icon" viewBox="0 0 24 24" />;
}
`,
    "apps/ext/src/popup.tsx": `
function Icon() {
  return <svg viewBox="0 0 24 24" />;
}
export function Popup() {
  return <button className="inline-flex items-center whitespace-nowrap"><Icon /><span>Ext</span></button>;
}
`,
    "apps/web/src/Controls.tsx": `
import { Icon } from "./ui";
function BareIcon() {
  return <svg viewBox="0 0 24 24" />;
}
export function Controls({ loading }) {
  return (
    <div>
      <button className="mod-tab"><svg /><span>Mod</span></button>
      <button className="hover-tab"><svg /><span>Hover</span></button>
      <button className="svg-hover-tab"><svg /><span>SvgHover</span></button>
      <button className="sibling-tab"><svg /><span>Sibling</span></button>
      <button className="protected-tab"><svg /><span>Protected</span></button>
      <button className="col-tab"><svg /><span>Column</span></button>
      <button className="reset-nowrap"><svg /><span>Reset</span></button>
      <button className="inline-flex items-center whitespace-nowrap"><Icon /><span>LocalProtected</span></button>
      <button className="inline-flex items-center whitespace-nowrap"><BareIcon /><span>Bare</span></button>
      <button className="inline-flex items-center whitespace-nowrap">{loading ? <svg /> : <span>Save</span>}</button>
      <div className="grid grid-cols-2"><><button className="inline-flex items-center"><svg /><span>Frag</span></button></></div>
      <div className="was-grid">
        <div className="split-card"><h2>One</h2><p>Plain copy only.</p></div>
        <div className="split-card"><h2>Two</h2><p>Plain copy only.</p></div>
      </div>
      <div className="split-grid">
        <div className="split-card"><h2>One</h2><p>Plain copy only.</p></div>
        <div className="split-card"><h2>Two</h2><p>Plain copy only.</p></div>
      </div>
    </div>
  );
}
`,
  });
  assert.deepEqual(
    findings.map((f) => `${path.basename(f.file)}:${f.line}:${f.rule}`),
    [
      "popup.tsx:6:flex-icon-shrink",
      "Controls.tsx:9:flex-icon-shrink",
      "Controls.tsx:10:flex-icon-shrink",
      "Controls.tsx:11:flex-icon-shrink",
      "Controls.tsx:12:flex-icon-shrink",
      "Controls.tsx:17:flex-icon-shrink",
      "Controls.tsx:19:flex-icon-shrink",
      "Controls.tsx:24:text-only-feature-grid",
      "styles.css:26:tight-label-box",
      "styles.css:32:tight-label-box",
      "styles.css:33:tight-label-box",
      "styles.css:37:tight-label-box",
    ],
  );
  const modFinding = findings.find((f) => f.file.endsWith("Controls.tsx") && f.line === 9);
  assert.match(modFinding.example, /flex: 0 0 auto/);
});

test("cascade intervals, layers, nesting, target specificity, import binding, dedup, and visibility", (t) => {
  const { findings } = runAudit(t, {
    "styles.css": `
@layer base, utility;
.mid-grid { display: grid; grid-template-columns: repeat(4, 200px); }
@media (max-width: 399px) { .mid-grid { overflow-x: auto; } }
@media (min-width: 400px) and (max-width: 700px) { .mid-grid { overflow: hidden; } }
.img-tab { display: flex; white-space: nowrap; }
.img-tab > img { flex-shrink: 0; }
.spec-tab { display: flex; white-space: nowrap; }
.spec-tab > svg { flex-shrink: 1; }
.ic { flex-shrink: 0; }
.print-tab { display: flex; white-space: nowrap; }
@media print { .print-tab svg { flex-shrink: 0; } }
.layer-tab { display: flex; white-space: nowrap; }
@layer utility { .layer-tab svg { flex-shrink: 1; } }
@layer base { .layer-tab svg { flex-shrink: 0; } }
.nested-tab {
  @media (max-width: 760px) { white-space: nowrap; }
  white-space: normal;
}
.bg-grid { display: grid; grid-template-columns: 1fr 1fr; }
.bg-card { border-radius: 12px; background-color: red; }
.bg-reset { background: none; }
`,
    "apps/web/src/ui.tsx": `export function Icon() { return <svg className="ic" />; }`,
    "apps/web/src/AnonIcon.tsx": `export default function () { return <svg className="ic" />; }`,
    "apps/ext/src/bare.tsx": `export function Icon() { return <svg />; }`,
    "apps/web/src/App.tsx": `
import { Icon } from "../../ext/src/bare";
import AnonIcon from "./AnonIcon";
export function App() {
  return (
    <div>
      <button className="img-tab"><svg /><span>ImgOnly</span></button>
      <button className="spec-tab"><svg className="ic" /><span>SpecLost</span></button>
      <button className="print-tab"><svg /><span>Print</span></button>
      <button className="layer-tab"><svg /><span>Layer</span></button>
      <button className="inline-flex items-center whitespace-nowrap"><Icon /><span>WrongApp</span></button>
      <button className="inline-flex items-center whitespace-nowrap"><AnonIcon /><span>AnonProtected</span></button>
      <button className="inline-flex items-center whitespace-nowrap"><AnonIcon /><span>Ok</span></button><button className="inline-flex items-center whitespace-nowrap"><svg /><span>Bare</span></button>
      <button className="inline-flex items-center whitespace-nowrap"><svg hidden /><span>HiddenIcon</span></button>
      <button className="inline-flex items-center whitespace-nowrap"><svg /><span hidden>HiddenLabel</span></button>
      <div className="bg-grid">
        <div className="bg-card bg-reset"><h2>One</h2><p>Reset.</p></div>
        <div className="bg-card bg-reset"><h2>Two</h2><p>Reset.</p></div>
      </div>
    </div>
  );
}
`,
  });
  assert.deepEqual(
    findings.map((f) => `${path.basename(f.file)}:${f.line}:${f.rule}`),
    [
      "App.tsx:7:flex-icon-shrink",
      "App.tsx:8:flex-icon-shrink",
      "App.tsx:9:flex-icon-shrink",
      "App.tsx:10:flex-icon-shrink",
      "App.tsx:11:flex-icon-shrink",
      "App.tsx:13:flex-icon-shrink",
      "styles.css:3:tight-label-box",
    ],
  );
});

test("600 and 2400 media rules on .many-tab stay fast", (t) => {
  for (const count of [600, 2400]) {
    const rules = Array.from({ length: count }, (_, i) => `@media (max-width: ${400 + i}px) { .many-tab { white-space: nowrap; } }`);
    rules.push(`@media (max-width: ${400 + count + 100}px) { .many-tab { white-space: normal; } }`);
    const start = performance.now();
    const { findings } = runAudit(t, { [`many-${count}.css`]: rules.join("\n") }, { rules: ["tight-label-box"] });
    const elapsedMs = performance.now() - start;
    assert.deepEqual(findings, []);
    assert.ok(elapsedMs < 200, `expected ${count}-rule run <200ms, got ${elapsedMs.toFixed(1)}ms`);
  }
});

const findingKeys = (res) => res.findings.map((f) => `${path.basename(f.file)}:${f.line}:${f.rule}`);

test("nested siblings, hierarchical layers, CSS load order, media lists, intervals, tags, scopes, import perf, hidden wrappers, and borderless cards", (t) => {
  // 1. Nested sibling rules keep ownDecls only (color block does not restore white-space: normal)
  const nestedRes = runAudit(t, {
    "nested.css": `.tool-tab {
  display: flex;
  white-space: normal;
  @media (max-width: 760px) { white-space: nowrap; }
  @media (max-width: 600px) { color: red; }
}`,
  }, { rules: ["tight-label-box"] });
  assert.deepEqual(findingKeys(nestedRes), ["nested.css:4:tight-label-box"]);

  // 2. Hierarchical layers (low.parts < low < high) and unique anonymous layers across linked files
  const layerRes = runAudit(t, {
    "layers.css": `@layer low, high;
@layer high { .htab svg { flex-shrink: 1; } }
@layer low.parts { .htab svg { flex-shrink: 0; } }`,
    "first.css": "@layer { .atab svg { flex-shrink: 0 !important; } }",
    "second.css": "@layer { .atab svg { flex-shrink: 1 !important; } }",
    "index.html": `<!doctype html><html><head>
<link rel="stylesheet" href="layers.css">
<link rel="stylesheet" href="first.css">
<link rel="stylesheet" href="second.css">
</head><body>
<button class="flex items-center whitespace-nowrap htab"><svg /><span>Hi</span></button>
<button class="flex items-center whitespace-nowrap atab"><svg /><span>An</span></button>
</body></html>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(layerRes), ["index.html:6:flex-icon-shrink"]);

  // 3. Explicit HTML link order, unlinked CSS ignored, and conflicting unordered CSS on TSX
  const linkedRes = runAudit(t, {
    "z.css": ".ltab svg { flex-shrink: 0; }",
    "a.css": ".ltab svg { flex-shrink: 1; }",
    "linked.html": `<head><link rel="stylesheet" href="z.css"><link rel="stylesheet" href="a.css"></head>
<body><button class="flex items-center whitespace-nowrap ltab"><svg /><span>Link</span></button></body>`,
    "unlinked.html": `<head><link rel="stylesheet" href="a.css"></head>
<body><button class="flex items-center whitespace-nowrap ltab"><svg /><span>NoZ</span></button></body>`,
    "App.tsx": `export function App() { return <button className="flex items-center whitespace-nowrap ltab"><svg /><span>Unordered</span></button>; }`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(linkedRes), [
    "App.tsx:1:flex-icon-shrink",
    "linked.html:2:flex-icon-shrink",
    "unlinked.html:2:flex-icon-shrink",
  ]);

  // 4. Non-width media conditions do not grant protection, print+screen list preserves screen branch
  const mediaRes = runAudit(t, {
    "media.css": `@media (max-width: 760px) and (orientation: landscape) { .land svg { flex-shrink: 0; } }
@media print, (max-width: 760px) { .mix svg { flex-shrink: 0; } }`,
    "page.html": `<head><link rel="stylesheet" href="media.css"></head><body>
<button class="flex items-center whitespace-nowrap land"><svg /><span>Land</span></button>
<button class="flex items-center whitespace-nowrap mix"><svg /><span>Mix</span></button>
</body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(mediaRes), ["page.html:2:flex-icon-shrink"]);

  // 5. Fractional interval gap and base 2-col grid whose mobile rule flips overflow to hidden
  const intervalRes = runAudit(t, {
    "gap.css": `@media (max-width: 760px) { .ftab { white-space: nowrap; } }
@media (max-width: 400.2px) { .ftab { overflow-x: auto; } }
@media (min-width: 400.8px) { .ftab { overflow-x: auto; } }
.ov-grid { display: grid; grid-template-columns: 300px 300px; overflow-x: auto; }
@media (max-width: 760px) { .ov-grid { overflow-x: hidden; } }`,
  }, { rules: ["tight-label-box"] });
  assert.deepEqual(findingKeys(intervalRes), [
    "gap.css:1:tight-label-box",
    "gap.css:4:tight-label-box",
  ]);

  // 6. Local LogoIcon rendering <span> is not credited for svg selector. Inline style loses to !important
  const tagRes = runAudit(t, {
    "tag.css": `.tool-tab > svg { flex-shrink: 0; }
.imp-tab > svg { flex-shrink: 1 !important; }`,
    "LogoIcon.tsx": `export function LogoIcon() { return <span />; }`,
    "View.tsx": `import "./tag.css";
import { LogoIcon } from "./LogoIcon";
export function View() {
  return (<div>
    <button className="flex items-center whitespace-nowrap tool-tab"><LogoIcon /><span>Span</span></button>
    <button className="flex items-center whitespace-nowrap imp-tab"><svg style={{ flexShrink: 0 }} /><span>Imp</span></button>
  </div>);
}`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(tagRes), [
    "View.tsx:5:flex-icon-shrink",
    "View.tsx:6:flex-icon-shrink",
  ]);

  // 7. Nested Icon declaration inside Other does not shadow imported Icon in sibling App
  const scopeRes = runAudit(t, {
    "bare.tsx": `export function Icon() { return <svg />; }`,
    "App.tsx": `import { Icon } from "./bare";
export function Other() {
  const Icon = () => <svg className="shrink-0" />;
  return <button className="flex items-center whitespace-nowrap"><Icon /><span>Local</span></button>;
}
export function App() {
  return <button className="flex items-center whitespace-nowrap"><Icon /><span>Imported</span></button>;
}`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(scopeRes), ["App.tsx:7:flex-icon-shrink"]);

  // 8. Large masked block comment before `from` stays linear (wrapped so file is not treated as minified)
  const bigComment = `/*${Array.from({ length: 21 }, () => "a".repeat(100)).join("\n")}*/`;
  const impStart = performance.now();
  const impRes = runAudit(t, {
    "Icon.tsx": `export function Icon() { return <svg />; }`,
    "Big.tsx": `import React ${bigComment} from "react";
import { Icon } from "./Icon";
export function Big() { return <button className="flex items-center whitespace-nowrap"><Icon /><span>Go</span></button>; }`,
  }, { rules: ["flex-icon-shrink"] });
  const impElapsed = performance.now() - impStart;
  assert.deepEqual(findingKeys(impRes), [`Big.tsx:${21 + 2}:flex-icon-shrink`]);
  assert.ok(impElapsed < 50, `expected <50ms, got ${impElapsed.toFixed(1)}ms`);

  // 9. Hidden wrappers and ancestors skip icons, while visible aria-hidden svg still warns
  const hiddenRes = runAudit(t, {
    "Hidden.tsx": `export function Hidden() {
  return (<div>
    <button className="flex items-center whitespace-nowrap"><span><svg hidden /></span><span>WrapHidden</span></button>
    <div hidden><button className="flex items-center whitespace-nowrap"><svg /><span>AncHidden</span></button></div>
    <button className="flex items-center whitespace-nowrap"><span><svg aria-hidden="true" /></span><span>AriaVis</span></button>
  </div>);
}`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(hiddenRes), ["Hidden.tsx:5:flex-icon-shrink"]);

  // 10. border: 0 with border-color: red is not a visible card surface
  const borderRes = runAudit(t, {
    "card.css": `.g { display: grid; grid-template-columns: 1fr 1fr; }
.c { border-radius: 12px; border: 0; border-color: red; }`,
    "Card.tsx": `import "./card.css";
export function Card() {
  return <div className="g"><div className="c"><h2>One</h2><p>Text.</p></div><div className="c"><h2>Two</h2><p>Text.</p></div></div>;
}`,
  }, { rules: ["text-only-feature-grid"] });
  assert.deepEqual(borderRes.findings, []);
});

test("import qualifiers, doc order, module reachability, conditional resets, flex shorthands, TS params, prop forwarding, anon style tags, and var borders", (t) => {
  const keys = findingKeys;

  // 1. <link media>, @import media, and @import layer(base)
  const impQualRes = runAudit(t, {
    "wide.css": ".wtab svg { flex-shrink: 0; }",
    "layered.css": ".ltab svg { flex-shrink: 0; }",
    "main.css": `@import "wide.css" (min-width: 800px);
@import "layered.css" layer(base);
@layer base { .ltab svg { flex-shrink: 1; } }`,
    "page.html": `<head>
<link rel="stylesheet" href="wide.css" media="(min-width: 800px)">
<link rel="stylesheet" href="main.css">
</head><body>
<button class="flex items-center whitespace-nowrap wtab"><svg /><span>Wide</span></button>
<button class="flex items-center whitespace-nowrap ltab"><svg /><span>Layer</span></button>
</body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(keys(impQualRes), ["page.html:5:flex-icon-shrink", "page.html:6:flex-icon-shrink"]);

  // 2. HTML <style> before <link> and leading @layer order before @import
  const orderRes = runAudit(t, {
    "after.css": ".stab svg { flex-shrink: 1; }",
    "imp.css": `@layer high { .ptab svg { flex-shrink: 1; } }
@layer low { .ptab svg { flex-shrink: 0; } }`,
    "pre.css": `@layer low, high;
@import "imp.css";`,
    "doc.html": `<head>
<style>.stab svg { flex-shrink: 0; }</style>
<link rel="stylesheet" href="after.css">
<link rel="stylesheet" href="pre.css">
</head><body>
<button class="flex items-center whitespace-nowrap stab"><svg /><span>Style</span></button>
<button class="flex items-center whitespace-nowrap ptab"><svg /><span>Pre</span></button>
</body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(keys(orderRes), ["doc.html:6:flex-icon-shrink", "doc.html:7:flex-icon-shrink"]);

  // 3. Unrelated sibling app CSS cannot suppress TSX importing its own sheet. Template literal import ignored
  const graphRes = runAudit(t, {
    "apps/a/tab.css": ".tab { display: flex; white-space: nowrap; }",
    "apps/a/App.tsx": `import "./tab.css";
const sample = \`import "./sample.css";\`;
export function App() { return <button className="tab"><svg /><span>Go</span></button>; }`,
    "apps/b/other.css": ".tab svg { flex-shrink: 0; }",
    "apps/a/sample.css": ".tab svg { flex-shrink: 0; }",
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(keys(graphRes), ["App.tsx:3:flex-icon-shrink"]);

  // 4. Conditional landscape reset cannot hide portrait tight-label-box or flex-icon-shrink
  const condResetRes = runAudit(t, {
    "cond.css": `@media (max-width: 760px) { .ctab { display: flex; white-space: nowrap; } }
@media (orientation: landscape) { .ctab { white-space: normal; } }`,
    "cond.html": `<head><link rel="stylesheet" href="cond.css"></head>
<body><button class="ctab"><svg /><span>Portrait</span></button></body>`,
  }, { rules: ["tight-label-box", "flex-icon-shrink"] });
  assert.deepEqual(keys(condResetRes), ["cond.css:1:tight-label-box", "cond.html:2:flex-icon-shrink"]);

  // 5. Unordered named layers refuse filename-order guess, unlayered beats anon layered, 4800 icon rules stay fast
  const layerOrderRes = runAudit(t, {
    "a.css": "@layer l1 { .utab svg { flex-shrink: 1; } }",
    "z.css": "@layer l2 { .utab svg { flex-shrink: 0; } }",
    "anon.css": "@layer { .ntab svg { flex-shrink: 1; } }",
    "unlay.css": ".ntab svg { flex-shrink: 0; }",
    "View.tsx": `export function View() { return (<div>
  <button className="flex items-center whitespace-nowrap utab"><svg /><span>Unordered</span></button>
  <button className="flex items-center whitespace-nowrap ntab"><svg /><span>Unlayered</span></button>
</div>); }`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(keys(layerOrderRes), ["View.tsx:2:flex-icon-shrink"]);

  const manyIcons = Array.from({ length: 4800 }, (_, i) => `.mtab svg { flex-shrink: ${i % 2}; }`).join("\n") + "\n.mtab svg { flex-shrink: 0; }";
  const iconStart = performance.now();
  const iconPerfRes = runAudit(t, {
    "many-icons.css": manyIcons,
    "many.html": `<head><link rel="stylesheet" href="many-icons.css"></head><body><button class="flex items-center whitespace-nowrap mtab"><svg /><span>Many</span></button></body>`,
  }, { rules: ["flex-icon-shrink"] });
  const iconElapsed = performance.now() - iconStart;
  assert.deepEqual(iconPerfRes.findings, []);
  assert.ok(iconElapsed < 200, `expected <200ms, got ${iconElapsed.toFixed(1)}ms`);

  // 6. TS tuple/multiline/object return annotations and default+namespace import
  const tsRes = runAudit(t, {
    "Icon.tsx": `export default function () { return <svg className="shrink-0" />; }`,
    "Ts.tsx": `import Icon, * as Icons from "./Icon";
export function Tuple([Icon]: [IconComponent]) {
  return <button className="flex items-center whitespace-nowrap"><Icon /><span>T</span></button>;
}
export const Multi = (Icon: unknown):
  { a: number } => <button className="flex items-center whitespace-nowrap"><Icon /><span>M</span></button>;
export function ObjRet(Icon: unknown): { a: number } {
  return <button className="flex items-center whitespace-nowrap"><Icon /><span>O</span></button>;
}
export function Ok() {
  return <button className="flex items-center whitespace-nowrap"><Icon /><span>Ok</span></button>;
}`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(keys(tsRes), [
    "Ts.tsx:3:flex-icon-shrink",
    "Ts.tsx:6:flex-icon-shrink",
    "Ts.tsx:8:flex-icon-shrink",
  ]);

  // 7. Prop forwarding and hidden rendered roots
  const propRes = runAudit(t, {
    "NoFwdIcon.tsx": `export function NoFwdIcon() { return <svg />; }`,
    "FwdIcon.tsx": `export function FwdIcon({ className }) { return <svg className={className} />; }`,
    "HidIcon.tsx": `export function HidIcon() { return <svg hidden />; }`,
    "Use.tsx": `import { NoFwdIcon } from "./NoFwdIcon";
import { FwdIcon } from "./FwdIcon";
import { HidIcon } from "./HidIcon";
export function Use() {
  return (<div>
    <button className="flex items-center whitespace-nowrap"><NoFwdIcon className="shrink-0" /><span>NoFwd</span></button>
    <button className="flex items-center whitespace-nowrap"><FwdIcon className="shrink-0" /><span>Fwd</span></button>
    <button className="flex items-center whitespace-nowrap"><HidIcon /><span>Hid</span></button>
  </div>);
}`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(keys(propRes), ["Use.tsx:6:flex-icon-shrink"]);

  // 8. flex: auto restores shrink=1 after flex-shrink: 0
  const flexRes = runAudit(t, {
    "flex.css": ".ftab svg { flex-shrink: 0; flex: auto; }",
    "flex.html": `<head><link rel="stylesheet" href="flex.css"></head><body><button class="flex items-center whitespace-nowrap ftab"><svg /><span>Auto</span></button></body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(keys(flexRes), ["flex.html:1:flex-icon-shrink"]);

  // 9. Anonymous layers in two <style> tags stay distinct and never collide with @layer __anon_1
  const anonRes = runAudit(t, {
    "anon.html": `<head>
<style>@layer { .atab svg { flex-shrink: 0 !important; } }</style>
<style>@layer { .atab svg { flex-shrink: 1 !important; } }</style>
<style>@layer __anon_1 { .btab svg { flex-shrink: 1; } }</style>
<style>@layer { .btab svg { flex-shrink: 0; } }</style>
</head><body>
<button class="flex items-center whitespace-nowrap atab"><svg /><span>Anon</span></button>
<button class="flex items-center whitespace-nowrap btab"><svg /><span>Named</span></button>
</body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(keys(anonRes), []);

  // 10. border: 0 solid var(--border) and inline border: 0 with borderColor: red
  const varBorderRes = runAudit(t, {
    "vb.css": `.g { display: grid; grid-template-columns: 1fr 1fr; }
.c { border-radius: 12px; border: 0 solid var(--border); }`,
    "Vb.tsx": `import "./vb.css";
export function Vb() {
  return (<div>
    <div className="g"><div className="c"><h2>One</h2><p>Var.</p></div><div className="c"><h2>Two</h2><p>Var.</p></div></div>
    <div className="grid grid-cols-2">
      <div className="rounded-xl" style={{ border: 0, borderColor: "red" }}><h2>One</h2><p>Inline.</p></div>
      <div className="rounded-xl" style={{ border: 0, borderColor: "red" }}><h2>Two</h2><p>Inline.</p></div>
    </div>
  </div>);
}`,
  }, { rules: ["text-only-feature-grid"] });
  assert.deepEqual(varBorderRes.findings, []);
});

test("cyclic layered imports, style media/import, entry reachability, conditional portrait risks, prop order, TS return parens, flex unset, inline card reset, and 4800 layers", (t) => {
  // 1. Cyclic layered @import terminates without RangeError. Unlayered a.css beats layer(first) b.css
  const cycleRes = runAudit(t, {
    "a.css": `@import "b.css" layer(first);\n.cyc svg { flex-shrink: 1; }`,
    "b.css": `@import "a.css" layer(second);\n.cyc svg { flex-shrink: 0; }`,
    "cycle.html": `<head><link rel="stylesheet" href="a.css"></head><body><button class="flex items-center whitespace-nowrap cyc"><svg /><span>C</span></button></body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(cycleRes), ["cycle.html:1:flex-icon-shrink"]);

  // 2. HTML <style media> and <style>@import</style>
  const styleMediaRes = runAudit(t, {
    "exempt.css": ".imp svg { flex-shrink: 0; }\n.impw svg { flex-shrink: 0; }",
    "sm.html": `<head>
<style media="(min-width: 800px)">.sm1 svg { flex-shrink: 0; }</style>
<style media="(width > 800px)">.sm2 svg { flex-shrink: 0; }</style>
<style>@import "exempt.css";</style>
<style media="(min-width: 800px)">@import "exempt.css";</style>
</head><body>
<button class="flex items-center whitespace-nowrap sm1"><svg /><span>One</span></button>
<button class="flex items-center whitespace-nowrap sm2"><svg /><span>Two</span></button>
<button class="flex items-center whitespace-nowrap imp"><svg /><span>Imp</span></button>
</body>`,
    "smw.html": `<head><style media="(min-width: 800px)">@import "exempt.css";</style></head>
<body><button class="flex items-center whitespace-nowrap impw"><svg /><span>ImpW</span></button></body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(styleMediaRes), [
    "sm.html:7:flex-icon-shrink",
    "sm.html:8:flex-icon-shrink",
    "smw.html:2:flex-icon-shrink",
  ]);

  // 3. Pre-import @layer prelude and duplicate file imports with different media ranges both survive
  const ctxRes = runAudit(t, {
    "other.css": "@layer base { .ctab svg { flex-shrink: 1; } }",
    "child.css": `@layer base;\n@import "other.css";\n.ctab svg { flex-shrink: 0; }`,
    "Child.tsx": `import "./child.css";\nexport function Child() { return <button className="flex items-center whitespace-nowrap ctab"><svg /><span>C</span></button>; }`,
    "View.tsx": `import { Child } from "./Child";\nexport function View() { return <Child />; }`,
    "dup.css": ".dtab svg { flex-shrink: 0; }",
    "dual.css": `@import "dup.css" (min-width: 800px);\n@import "dup.css" (max-width: 760px);`,
    "Dual.tsx": `import "./dual.css";\nexport function Dual() { return <button className="flex items-center whitespace-nowrap dtab"><svg /><span>D</span></button>; }`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(ctxRes), []);

  // 4. Directed entry reachability, side-effect/namespace imports, and type-only exclusion
  const reachRes = runAudit(t, {
    "exempt.css": ".sh svg { flex-shrink: 0; }",
    "Shared.tsx": `export function Shared() { return <button className="flex items-center whitespace-nowrap sh"><svg /><span>S</span></button>; }`,
    "EntryA.tsx": `import { Shared } from "./Shared";\nexport function EntryA() { return <Shared />; }`,
    "EntryB.tsx": `import "./exempt.css";\nimport { Shared } from "./Shared";\nexport function EntryB() { return <Shared />; }`,
    "setup-exempt.css": ".settab svg { flex-shrink: 0; }",
    "setup.ts": `import "./setup-exempt.css";\nexport type X = string;\nexport const ok = true;`,
    "SideApp.tsx": `import "./setup";\nexport function SideApp() { return <button className="flex items-center whitespace-nowrap settab"><svg /><span>Side</span></button>; }`,
    "NsApp.tsx": `import * as S from "./setup";\nexport function NsApp() { return <button data-ok={S.ok} className="flex items-center whitespace-nowrap settab"><svg /><span>Ns</span></button>; }`,
    "TypeApp.tsx": `import type { X } from "./setup";\nexport function TypeApp(_x: X) { return <button className="flex items-center whitespace-nowrap settab"><svg /><span>Type</span></button>; }`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(reachRes), [
    "Shared.tsx:1:flex-icon-shrink",
    "TypeApp.tsx:2:flex-icon-shrink",
  ]);

  // 5. Conditional portrait risk is not cleared by landscape reset. Same-condition ellipsis clears it
  const portraitRes = runAudit(t, {
    "p.css": `@media (max-width: 760px) and (orientation: portrait) { .ptab { white-space: nowrap; } }
@media (orientation: landscape) { .ptab { white-space: normal; } }
@media (max-width: 760px) and (orientation: portrait) { .oktab { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } }`,
  }, { rules: ["tight-label-box"] });
  assert.deepEqual(findingKeys(portraitRes), ["p.css:1:tight-label-box"]);

  // 6. Local const class and spread-vs-explicit JSX style order
  const fwdRes = runAudit(t, {
    "ConstIcon.tsx": `export function ConstIcon() { const iconClass = "w-4"; return <svg className={iconClass} />; }`,
    "OverrideIcon.tsx": `export function OverrideIcon(props) { return <svg {...props} style={{ flexShrink: 1 }} />; }`,
    "BeforeIcon.tsx": `export function BeforeIcon(props) { return <svg style={{ ...props.style, flexShrink: 1 }} />; }`,
    "SpreadLastIcon.tsx": `export function SpreadLastIcon(props) { return <svg style={{ flexShrink: 1 }} {...props} />; }`,
    "AfterIcon.tsx": `export function AfterIcon(props) { return <svg style={{ flexShrink: 1, ...props.style }} />; }`,
    "Use.tsx": `import { ConstIcon } from "./ConstIcon";
import { OverrideIcon } from "./OverrideIcon";
import { BeforeIcon } from "./BeforeIcon";
import { SpreadLastIcon } from "./SpreadLastIcon";
import { AfterIcon } from "./AfterIcon";
export function Use() { return (<div>
  <button className="flex items-center whitespace-nowrap"><ConstIcon className="shrink-0" /><span>1</span></button>
  <button className="flex items-center whitespace-nowrap"><OverrideIcon style={{ flexShrink: 0 }} /><span>2</span></button>
  <button className="flex items-center whitespace-nowrap"><BeforeIcon style={{ flexShrink: 0 }} /><span>3</span></button>
  <button className="flex items-center whitespace-nowrap"><SpreadLastIcon style={{ flexShrink: 0 }} /><span>4</span></button>
  <button className="flex items-center whitespace-nowrap"><AfterIcon style={{ flexShrink: 0 }} /><span>5</span></button>
</div>); }`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(fwdRes), [
    "Use.tsx:7:flex-icon-shrink",
    "Use.tsx:8:flex-icon-shrink",
    "Use.tsx:9:flex-icon-shrink",
  ]);

  // 7. Parenthesized arrow return type and ternary branch param shadowing
  const parenRes = runAudit(t, {
    "Icon.tsx": `export default function () { return <svg className="shrink-0" />; }`,
    "Paren.tsx": `import Icon from "./Icon";
export const ParenRet = (Icon: IconComponent): (JSX.Element) => (
  <button className="flex items-center whitespace-nowrap"><Icon /><span>P</span></button>
);
export const Tern = (flag: boolean) => flag
  ? (Icon)
  : (Icon: IconComponent) => <button className="flex items-center whitespace-nowrap"><Icon /><span>T</span></button>;`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(parenRes), [
    "Paren.tsx:3:flex-icon-shrink",
    "Paren.tsx:7:flex-icon-shrink",
  ]);

  // 8. flex: unset and flex-shrink: unset restore initial flex-shrink: 1
  const unsetRes = runAudit(t, {
    "unset.css": ".u1 svg { flex-shrink: 0; flex: unset; }\n.u2 svg { flex-shrink: 0; flex-shrink: unset; }",
    "unset.html": `<head><link rel="stylesheet" href="unset.css"></head><body>
<button class="flex items-center whitespace-nowrap u1"><svg /><span>1</span></button>
<button class="flex items-center whitespace-nowrap u2"><svg /><span>2</span></button>
</body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(unsetRes), [
    "unset.html:2:flex-icon-shrink",
    "unset.html:3:flex-icon-shrink",
  ]);

  // 9. Inline border: 0 or border-radius: 0 removes plain-CSS card surface
  const inlineResetRes = runAudit(t, {
    "card.css": ".g { display: grid; grid-template-columns: 1fr 1fr; }\n.c { border: 1px solid #cbd5e1; border-radius: 12px; }",
    "card.html": `<head><link rel="stylesheet" href="card.css"></head><body>
<div class="g">
  <div class="c" style="border: 0"><h2>One</h2><p>Reset.</p></div>
  <div class="c" style="border-radius: 0"><h2>Two</h2><p>Reset.</p></div>
</div></body>`,
  }, { rules: ["text-only-feature-grid"] });
  assert.deepEqual(inlineResetRes.findings, []);

  // 10. 4800 distinct named layers in one unordered sheet resolve fast
  const manyLayers = Array.from({ length: 4800 }, (_, i) => `@layer l${i} { .mtab svg { flex-shrink: ${i === 4799 ? 0 : 1}; } }`).join("\n");
  const start = performance.now();
  const layerPerfRes = runAudit(t, {
    "layers.css": manyLayers,
    "View.tsx": `export function View() { return <button className="flex items-center whitespace-nowrap mtab"><svg /><span>L</span></button>; }`,
  }, { rules: ["flex-icon-shrink"] });
  const elapsed = performance.now() - start;
  assert.deepEqual(layerPerfRes.findings, []);
  assert.ok(elapsed < 200, `expected <200ms for 4800 layers, got ${elapsed.toFixed(1)}ms`);
});

test("deep chains, nested media dedup, import order, inline !important, forwarded visibility, combo media, HTML CSS ownership, style media attr, and 9600 layers", (t) => {
  // 1. Deep 5000-file acyclic TS import chain and 5000-file CSS @import chain avoid RangeError
  const tsChain = { "unrelated.css": ".u { color: red; }" };
  for (let i = 0; i < 5000; i++) {
    tsChain[`m${i}.ts`] = i < 4999 ? `import "./m${i + 1}";\nexport const v${i} = ${i};` : `export const end = 1;`;
  }
  const tsDeepRes = runAudit(t, tsChain, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(tsDeepRes.findings, []);

  const cssChain = {};
  for (let i = 0; i < 5000; i++) {
    cssChain[`c${i}.css`] = i < 4999 ? `@import "c${i + 1}.css";` : `.leaf svg { flex-shrink: 0; }`;
  }
  cssChain["deep.html"] = `<head><link rel="stylesheet" href="c0.css"></head><body><button class="flex items-center whitespace-nowrap leaf"><svg /><span>Ok</span></button></body>`;
  const cssDeepRes = runAudit(t, cssChain, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(cssDeepRes), []);

  // 2. 18-level nested orientation media list stays deduplicated and fast. Contradictions drop out
  const nestedMedia = `${Array.from({ length: 18 }, () => "@media (orientation: portrait), (orientation: landscape) {").join("\n")}
.nm svg { flex-shrink: 0; }
${"}".repeat(18)}
@media (orientation: portrait) and (orientation: landscape) { .bad svg { flex-shrink: 0; } }`;
  const mediaStart = performance.now();
  const nestedRes = runAudit(t, {
    "nm.css": nestedMedia,
    "nm.html": `<head><link rel="stylesheet" href="nm.css"></head><body>
<button class="flex items-center whitespace-nowrap bad"><svg /><span>B</span></button>
</body>`,
  }, { rules: ["flex-icon-shrink"] });
  const mediaElapsed = performance.now() - mediaStart;
  assert.deepEqual(findingKeys(nestedRes), ["nm.html:2:flex-icon-shrink"]);
  assert.ok(mediaElapsed < 100, `expected <100ms for 18-level nested media, got ${mediaElapsed.toFixed(1)}ms`);

  // 3. Re-imported CSS keeps last occurrence and mid-prelude @layer applies before later @import
  const orderRes = runAudit(t, {
    "a.css": ".rep svg { flex-shrink: 1; }",
    "b.css": ".rep svg { flex-shrink: 0; }",
    "entry.css": `@import "a.css";\n@import "b.css";\n@import "a.css";`,
    "l1.css": ".other { color: red; }",
    "l2.css": "@layer high { .mid svg { flex-shrink: 0; } }\n@layer low { .mid svg { flex-shrink: 1; } }",
    "mid.css": `@import "l1.css";\n@layer low, high;\n@import "l2.css";`,
    "order.html": `<head><link rel="stylesheet" href="entry.css"><link rel="stylesheet" href="mid.css"></head><body>
<button class="flex items-center whitespace-nowrap rep"><svg /><span>R</span></button>
<button class="flex items-center whitespace-nowrap mid"><svg /><span>M</span></button>
</body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(orderRes), ["order.html:2:flex-icon-shrink"]);

  // 4. Inline white-space/display compete with stylesheet !important rules
  const impCssRes = runAudit(t, {
    "imp.css": `.nw { white-space: nowrap !important; }
.nr { white-space: normal !important; }
.fx { display: flex !important; white-space: nowrap; }`,
    "imp.html": `<head><link rel="stylesheet" href="imp.css"></head><body>
<button class="flex items-center nw" style="white-space: normal"><svg /><span>1</span></button>
<button class="flex items-center nr" style="white-space: nowrap"><svg /><span>2</span></button>
<button class="fx" style="display: block"><svg /><span>3</span></button>
</body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(impCssRes), [
    "imp.html:2:flex-icon-shrink",
    "imp.html:4:flex-icon-shrink",
  ]);

  // 5. Icon root visibility is checked after applying forwarded caller props
  const visRes = runAudit(t, {
    "HidClsIcon.tsx": `export function HidClsIcon(props) { return <svg className="hidden" {...props} />; }`,
    "HidStyIcon.tsx": `export function HidStyIcon(props) { return <svg style={{ display: "none" }} {...props} />; }`,
    "Vis.tsx": `import { HidClsIcon } from "./HidClsIcon";
import { HidStyIcon } from "./HidStyIcon";
export function Vis() { return (<div>
  <button className="flex items-center whitespace-nowrap"><HidClsIcon className="size-4" /><span>1</span></button>
  <button className="flex items-center whitespace-nowrap"><HidClsIcon /><span>2</span></button>
  <button className="flex items-center whitespace-nowrap"><HidStyIcon style={{ display: "block" }} /><span>3</span></button>
</div>); }`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(visRes), [
    "Vis.tsx:4:flex-icon-shrink",
    "Vis.tsx:6:flex-icon-shrink",
  ]);

  // 6. Compatible media conditions combine for grid overflow. Contradictory ones do not
  const comboRes = runAudit(t, {
    "combo.css": `.grid { display: block; }
@media (orientation: portrait) { .grid { display: grid; } }
@media (max-width: 760px) and (prefers-color-scheme: dark) { .grid { grid-template-columns: 400px 400px; } }
.clash { display: block; }
@media (orientation: portrait) { .clash { display: grid; } }
@media (max-width: 760px) and (orientation: landscape) { .clash { grid-template-columns: 400px 400px; } }`,
  }, { rules: ["tight-label-box"] });
  assert.deepEqual(findingKeys(comboRes), ["combo.css:3:tight-label-box"]);

  // 7. HTML-linked CSS does not leak into unrelated module entry loaded by another HTML page
  const htmlOwnRes = runAudit(t, {
    "page2.css": ".x svg { flex-shrink: 0; }",
    "App.tsx": `export function App() { return <button className="flex items-center whitespace-nowrap x"><svg /><span>A</span></button>; }`,
    "page1.html": `<head></head><body><script type="module" src="./App.tsx"></script></body>`,
    "page2.html": `<head><link rel="stylesheet" href="page2.css"></head><body></body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(htmlOwnRes), ["App.tsx:1:flex-icon-shrink"]);

  const htmlLinkedRes = runAudit(t, {
    "page1.css": ".x svg { flex-shrink: 0; }",
    "App.tsx": `export function App() { return <button className="flex items-center whitespace-nowrap x"><svg /><span>A</span></button>; }`,
    "page1.html": `<head><link rel="stylesheet" href="page1.css"></head><body><script type="module" src="./App.tsx"></script></body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(htmlLinkedRes), []);

  // 8. <style> media parser ignores data-media and quoted media text inside other attrs
  const attrRes = runAudit(t, {
    "attr.html": `<head>
<style data-media="print">.dm svg { flex-shrink: 0; }</style>
<style data-note='media="print"'>.dn svg { flex-shrink: 0; }</style>
</head><body>
<button class="flex items-center whitespace-nowrap dm"><svg /><span>1</span></button>
<button class="flex items-center whitespace-nowrap dn"><svg /><span>2</span></button>
</body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(attrRes), []);

  // 9. 9600 named layers stay fast with Set-backed layerOrder
  const layers9600 = Array.from({ length: 9600 }, (_, i) => `@layer l${i} { .k${i} { color: red; } }`).join("\n");
  const layerStart = performance.now();
  const layerRes = runAudit(t, { "big.css": layers9600 }, { rules: ["flex-icon-shrink"] });
  const layerElapsed = performance.now() - layerStart;
  assert.deepEqual(layerRes.findings, []);
  assert.ok(layerElapsed < 200, `expected <200ms for 9600 layers, got ${layerElapsed.toFixed(1)}ms`);
});

test("layered chains, multi-prop media combos, distinct preludes, inline style ids, ESM order, hidden local icons, double-import perf, layer cache, inline-only HTML, and unquoted attrs", (t) => {
  // 1. 4000-file CSS chain with layer(n) on every @import avoids RangeError
  const layeredChain = {};
  for (let i = 0; i < 4000; i++) {
    layeredChain[`l${i}.css`] = i < 3999 ? `@import "l${i + 1}.css" layer(n${i});` : `.leaf svg { flex-shrink: 0; }`;
  }
  layeredChain["layered.html"] = `<head><link rel="stylesheet" href="l0.css"></head><body><button class="flex items-center whitespace-nowrap leaf"><svg /><span>Ok</span></button></body>`;
  const layeredRes = runAudit(t, layeredChain, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(layeredRes), []);

  // 2. Compatible multi-property media rules combine when both set columns and gap
  const multiPropRes = runAudit(t, {
    "mp.css": `@media (max-width: 760px) and (orientation: portrait) { .g { grid-template-columns: 100px 100px; gap: 100px !important; } }
@media (max-width: 760px) and (prefers-color-scheme: dark) { .g { grid-template-columns: 150px 150px; gap: 0; } }`,
  }, { rules: ["tight-label-box"] });
  assert.deepEqual(findingKeys(multiPropRes), ["mp.css:2:tight-label-box"]);

  // 3. Separate @layer prelude statements before @import keep their order
  const preludeRes = runAudit(t, {
    "sub.css": "@layer high { .p svg { flex-shrink: 0; } }\n@layer low { .p svg { flex-shrink: 1; } }",
    "entry.css": `@layer boot;\n@layer low, high;\n@import "./sub.css";`,
    "p.html": `<head><link rel="stylesheet" href="entry.css"></head><body><button class="flex items-center whitespace-nowrap p"><svg /><span>P</span></button></body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(preludeRes), []);

  // 4. Inline <style> blocks in separate HTML entries stay isolated
  const inlineIsoRes = runAudit(t, {
    "unused.css": ".u { color: red; }",
    "A.tsx": `export function A() { return <button className="flex items-center whitespace-nowrap t"><svg /><span>A</span></button>; }`,
    "B.tsx": `export function B() { return <button className="flex items-center whitespace-nowrap t"><svg /><span>B</span></button>; }`,
    "a.html": `<head><style>.t svg { flex-shrink: 0; }</style></head><body><script type="module" src="./A.tsx"></script></body>`,
    "b.html": `<head><style>.t svg { flex-shrink: 1; }</style></head><body><script type="module" src="./B.tsx"></script></body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(inlineIsoRes), ["B.tsx:1:flex-icon-shrink"]);

  // 5. Repeated static ESM CSS imports keep first-evaluation order (CSS @import still uses last occurrence)
  const esmOrderRes = runAudit(t, {
    "base.css": ".m svg { flex-shrink: 0; }",
    "override.css": ".m svg { flex-shrink: 1; }",
    "Early.ts": `import "./base.css";\nimport "./override.css";\nexport const ok = true;`,
    "App.tsx": `import { ok } from "./Early";\nimport "./base.css";\nexport function App() { return <button data-ok={ok} className="flex items-center whitespace-nowrap m"><svg /><span>M</span></button>; }`,
    "css-entry.css": `@import "./base.css";\n@import "./override.css";\n@import "./base.css";`,
    "css.html": `<head><link rel="stylesheet" href="css-entry.css"></head><body><button class="flex items-center whitespace-nowrap m"><svg /><span>C</span></button></body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(esmOrderRes), ["App.tsx:3:flex-icon-shrink"]);

  // 6. Local icon ignoring props stays flagged when caller passes hidden. Forwarding and unresolved skip
  const hiddenLocalRes = runAudit(t, {
    "Icon.tsx": `export function Icon() { return <svg className="size-4" />; }`,
    "FwdIcon.tsx": `export function FwdIcon(props) { return <svg {...props} />; }`,
    "App.tsx": `import { Icon } from "./Icon";
import { FwdIcon } from "./FwdIcon";
import { ExternalIcon } from "external-icons";
export function App() { return (<div>
  <button className="flex items-center whitespace-nowrap"><Icon className="hidden" /><span>1</span></button>
  <button className="flex items-center whitespace-nowrap"><Icon hidden /><span>2</span></button>
  <button className="flex items-center whitespace-nowrap"><FwdIcon className="hidden" /><span>3</span></button>
  <button className="flex items-center whitespace-nowrap"><FwdIcon hidden /><span>4</span></button>
  <button className="flex items-center whitespace-nowrap"><ExternalIcon className="hidden" /><span>5</span></button>
</div>); }`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(hiddenLocalRes), [
    "App.tsx:5:flex-icon-shrink",
    "App.tsx:6:flex-icon-shrink",
  ]);

  // 7. 2400-file double-importing CSS chain completes in O(V+E) time
  const doubleChain = {};
  for (let i = 0; i < 2400; i++) {
    doubleChain[`d${i}.css`] = i < 2399 ? `@import "d${i + 1}.css";\n@import "d${i + 1}.css";` : `.dbl svg { flex-shrink: 0; }`;
  }
  doubleChain["dbl.html"] = `<head><link rel="stylesheet" href="d0.css"></head><body><button class="flex items-center whitespace-nowrap dbl"><svg /><span>D</span></button></body>`;
  const dblStart = performance.now();
  const dblRes = runAudit(t, doubleChain, { rules: ["flex-icon-shrink"] });
  const dblElapsed = performance.now() - dblStart;
  assert.deepEqual(findingKeys(dblRes), []);
  assert.ok(dblElapsed < 1000, `expected <1000ms for 2400 double-import chain, got ${dblElapsed.toFixed(1)}ms`);

  // 8. 1600 controls x 1600 layers stay fast via cached layer ranks
  const cacheLayers = Array.from({ length: 1600 }, (_, i) => `@layer l${i} { .ctab svg { flex-shrink: ${i === 1599 ? 0 : 1}; } }`).join("\n");
  const cacheButtons = Array.from({ length: 1600 }, (_, i) => `<button className="flex items-center whitespace-nowrap ctab"><svg /><span>${i}</span></button>`).join("\n");
  const cacheStart = performance.now();
  const cacheRes = runAudit(t, {
    "cl.css": cacheLayers,
    "Many.tsx": `export function Many() { return <div>${cacheButtons}</div>; }`,
  }, { rules: ["flex-icon-shrink"] });
  const cacheElapsed = performance.now() - cacheStart;
  assert.deepEqual(findingKeys(cacheRes), []);
  assert.ok(cacheElapsed < 1000, `expected <1000ms for 1600 controls x 1600 layers, got ${cacheElapsed.toFixed(1)}ms`);

  // 9. Inline-only HTML <style> propagates to <script src="./App.tsx"> with zero external CSS files
  const inlineOkRes = runAudit(t, {
    "App.tsx": `export function App() { return <button className="flex items-center whitespace-nowrap x"><svg /><span>A</span></button>; }`,
    "index.html": `<head><style>.x svg { flex-shrink: 0; }</style></head><body><script type="module" src="./App.tsx"></script></body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(inlineOkRes), []);

  const inlineBadRes = runAudit(t, {
    "App.tsx": `export function App() { return <button className="flex items-center whitespace-nowrap x"><svg /><span>A</span></button>; }`,
    "index.html": `<head><style>.x svg { flex-shrink: 1; }</style></head><body><script type="module" src="./App.tsx"></script></body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(inlineBadRes), ["App.tsx:1:flex-icon-shrink"]);

  // 10. Unquoted HTML href attribute keeps path slashes
  const unquotedRes = runAudit(t, {
    "assets/ui.css": ".uq svg { flex-shrink: 0; }",
    "uq.html": `<head><link rel=stylesheet href=assets/ui.css></head><body><button class="flex items-center whitespace-nowrap uq"><svg /><span>U</span></button></body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(unquotedRes), []);
});

test("mutual cycles, HTML page scripts, active link tags, nested selector lists, layered diamond perf, hidden prop forwarding, border shorthand, repeated inline imports, and late imports", (t) => {
  // 1. Mutual cycle preserves last traversal through c.css reaching b.css after d.css
  const cycleOrderRes = runAudit(t, {
    "a.css": `@import "b.css";\n@import "d.css";\n@import "c.css";`,
    "b.css": `@import "c.css";\n.cy svg { flex-shrink: 0; }`,
    "c.css": `@import "b.css";`,
    "d.css": `.cy svg { flex-shrink: 1; }`,
    "cy.html": `<head><link rel="stylesheet" href="a.css"></head><body><button class="flex items-center whitespace-nowrap cy"><svg /><span>C</span></button></body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(cycleOrderRes), []);

  // 2. HTML page-level CSS keeps empty-CSS page flagged and combines sibling module scripts
  const multiPageRes = runAudit(t, {
    "App.tsx": `export function App() { return <button className="flex items-center whitespace-nowrap pg"><svg /><span>A</span></button>; }`,
    "a.html": `<head><style>.pg svg { flex-shrink: 0; }</style></head><body><script type="module" src="./App.tsx"></script></body>`,
    "b.html": `<head></head><body><script type="module" src="./App.tsx"></script></body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(multiPageRes), ["App.tsx:1:flex-icon-shrink"]);

  const multiScriptRes = runAudit(t, {
    "protect.css": `.ms svg { flex-shrink: 0; }`,
    "styles.ts": `import "./protect.css";\nexport const loaded = true;`,
    "App.tsx": `export function App() { return <button className="flex items-center whitespace-nowrap ms"><svg /><span>M</span></button>; }`,
    "index.html": `<head></head><body><script type="module" src="./styles.ts"></script><script type="module" src="./App.tsx"></script></body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(multiScriptRes), []);

  // 3. Inert <template>, JS string, and quoted attr do not load stylesheet links
  const fakeLinkRes = runAudit(t, {
    "protect.css": `.fk svg { flex-shrink: 0; }`,
    "fake.html": `<head><script>const s = '<link rel="stylesheet" href="protect.css">';</script></head><body>
<div data-example='<link rel="stylesheet" href="protect.css">'></div>
<template><link rel="stylesheet" href="protect.css"></template>
<button class="flex items-center whitespace-nowrap fk"><svg /><span>F</span></button>
</body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(fakeLinkRes), ["fake.html:4:flex-icon-shrink"]);

  // 4. Nested selector lists expand every parent selector branch
  const nestListRes = runAudit(t, {
    "nl.css": `.m, .n { & > svg { flex-shrink: 0; } }`,
    "nl.html": `<head><link rel="stylesheet" href="nl.css"></head><body>
<button class="flex items-center whitespace-nowrap m"><svg /><span>M</span></button>
<button class="flex items-center whitespace-nowrap n"><svg /><span>N</span></button>
</body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(nestListRes), []);

  // 5. 18-file binary layered diamond finishes in O(V+E) time
  const diamond = {};
  for (let i = 0; i < 18; i++) {
    diamond[`f${i}.css`] = i < 17 ? `@import "f${i + 1}.css" layer(a);\n@import "f${i + 1}.css" layer(b);` : `.dm svg { flex-shrink: 0; }`;
  }
  diamond["dm.html"] = `<head><link rel="stylesheet" href="f0.css"></head><body><button class="flex items-center whitespace-nowrap dm"><svg /><span>D</span></button></body>`;
  const dmStart = performance.now();
  const dmRes = runAudit(t, diamond, { rules: ["flex-icon-shrink"] });
  const dmElapsed = performance.now() - dmStart;
  assert.deepEqual(findingKeys(dmRes), []);
  assert.ok(dmElapsed < 100, `expected <100ms for 18-file layered diamond, got ${dmElapsed.toFixed(1)}ms`);

  // 6. Explicit hidden prop forwarding honors caller hidden while literal override blocks it
  const hiddenFwdRes = runAudit(t, {
    "HidIcon.tsx": `export function HidIcon({ hidden }) { return <svg hidden={hidden} />; }`,
    "NoHidIcon.tsx": `export function NoHidIcon(props) { return <svg {...props} hidden={false} />; }`,
    "Use.tsx": `import { HidIcon } from "./HidIcon";
import { NoHidIcon } from "./NoHidIcon";
export function Use() { return (<div>
  <button className="flex items-center whitespace-nowrap"><HidIcon hidden /><span>1</span></button>
  <button className="flex items-center whitespace-nowrap"><HidIcon /><span>2</span></button>
  <button className="flex items-center whitespace-nowrap"><NoHidIcon hidden /><span>3</span></button>
</div>); }`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(hiddenFwdRes), [
    "Use.tsx:5:flex-icon-shrink",
    "Use.tsx:6:flex-icon-shrink",
  ]);

  // 7. Border shorthand keeps width independent when border-color overrides transparent
  const borderRes = runAudit(t, {
    "b.css": `.g { display: grid; grid-template-columns: 1fr 1fr; }
.c { border: 1px solid transparent; border-color: red; border-radius: 8px; }
.t { border: 1px solid transparent; border-radius: 8px; }`,
    "b.html": `<head><link rel="stylesheet" href="b.css"></head><body>
<div class="g"><div class="c"><h2>One</h2><p>Card.</p></div><div class="c"><h2>Two</h2><p>Card.</p></div></div>
<div class="g"><div class="t"><h2>Three</h2><p>Clear.</p></div><div class="t"><h2>Four</h2><p>Clear.</p></div></div>
</body>`,
  }, { rules: ["text-only-feature-grid"] });
  assert.deepEqual(findingKeys(borderRes), ["b.html:2:text-only-feature-grid"]);

  // 8. 1600 repeated identical inline @imports over a 1600-file chain stay fast
  const repChain = {};
  for (let i = 0; i < 1600; i++) {
    repChain[`r${i}.css`] = i < 1599 ? `@import "r${i + 1}.css";\n.r${i} { color: red; }` : `.rep svg { flex-shrink: 0; }`;
  }
  const repImports = Array.from({ length: 1600 }, () => `@import "r0.css";`).join("\n");
  repChain["rep.html"] = `<head><style>${repImports}</style></head><body><button class="flex items-center whitespace-nowrap rep"><svg /><span>R</span></button></body>`;
  const repStart = performance.now();
  const repRes = runAudit(t, repChain, { rules: ["flex-icon-shrink"] });
  const repElapsed = performance.now() - repStart;
  assert.deepEqual(findingKeys(repRes), []);
  assert.ok(repElapsed < 500, `expected <500ms for 1600 repeated inline imports, got ${repElapsed.toFixed(1)}ms`);

  // 9. Late @import after a style rule is ignored by CSS and cannot suppress findings
  const lateImportRes = runAudit(t, {
    "protect.css": `.lt svg { flex-shrink: 0; }`,
    "index.css": `.x { color: red; }\n@import "./protect.css";`,
    "lt.html": `<head><link rel="stylesheet" href="index.css"></head><body><button class="flex items-center whitespace-nowrap lt"><svg /><span>L</span></button></body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(lateImportRes), ["lt.html:1:flex-icon-shrink"]);
});

test("skipped imports, inert style tags, shared HTML page CSS, rest prop exclusions, and media-qualified diamond perf", (t) => {
  // 1. External and print @import statements keep the prelude open and register layered names
  const skippedImportRes = runAudit(t, {
    "protect.css": `.sk svg { flex-shrink: 0; }`,
    "print.css": `.sk svg { flex-shrink: 1; }`,
    "entry.css": `@import url("https://fonts.example/css");\n@import "print.css" print;\n@import "./protect.css";`,
    "sk.html": `<head><link rel="stylesheet" href="entry.css"></head><body><button class="flex items-center whitespace-nowrap sk"><svg /><span>S</span></button></body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(skippedImportRes), []);

  const missingLayerRes = runAudit(t, {
    "layer.css": `@import "missing.css" layer(defaults);\n@layer overrides { .ml svg { flex-shrink: 1; } }\n@layer defaults { .ml svg { flex-shrink: 0; } }`,
    "ml.html": `<head><link rel="stylesheet" href="layer.css"></head><body><button class="flex items-center whitespace-nowrap ml"><svg /><span>M</span></button></body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(missingLayerRes), ["ml.html:1:flex-icon-shrink"]);

  // 2. Inert <style> inside <template>, <script>, and quoted attrs does not supply CSS
  const inertStyleRes = runAudit(t, {
    "inert.html": `<head><script>const s = "<style>.in svg { flex-shrink: 0; }</style>";</script></head><body>
<div data-example="<style>.in svg { flex-shrink: 0; }</style>"></div>
<template><style>.in svg { flex-shrink: 0; }</style></template>
<button class="flex items-center whitespace-nowrap in"><svg /><span>I</span></button>
</body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(inertStyleRes), ["inert.html:4:flex-icon-shrink"]);

  // 3. HTML markup receives CSS imported by its module script, and empty HTML pages do not fall back to unlinked CSS
  const htmlFromScriptRes = runAudit(t, {
    "protect.css": `.hs svg { flex-shrink: 0; }`,
    "main.ts": `import "./protect.css";\nexport const ok = true;`,
    "index.html": `<head></head><body><button class="flex items-center whitespace-nowrap hs"><svg /><span>H</span></button><script type="module" src="./main.ts"></script></body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(htmlFromScriptRes), []);

  const noFallbackRes = runAudit(t, {
    "orphan.css": `.nf svg { flex-shrink: 0; }`,
    "App.tsx": `export function App() { return <button className="flex items-center whitespace-nowrap nf"><svg /><span>N</span></button>; }`,
    "index.html": `<head></head><body><script type="module" src="./App.tsx"></script></body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(noFallbackRes), ["App.tsx:1:flex-icon-shrink"]);

  // 4. Destructured rest props exclude stripped keys from spread forwarding
  const restExclRes = runAudit(t, {
    "ExclIcon.tsx": `export function ExclIcon({ hidden, ...rest }) { return <svg {...rest} />; }`,
    "KeepIcon.tsx": `export function KeepIcon({ title, ...rest }) { return <svg {...rest} aria-label={title} />; }`,
    "Use.tsx": `import { ExclIcon } from "./ExclIcon";
import { KeepIcon } from "./KeepIcon";
export function Use() { return (<div>
  <button className="flex items-center whitespace-nowrap"><ExclIcon hidden /><span>1</span></button>
  <button className="flex items-center whitespace-nowrap"><KeepIcon hidden title="k" /><span>2</span></button>
</div>); }`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(restExclRes), ["Use.tsx:4:flex-icon-shrink"]);

  // 5. 16-level media-qualified binary diamond finishes in O(V+E) time
  const mediaDiamond = {};
  for (let i = 0; i < 16; i++) {
    const px = i + 1;
    mediaDiamond[`m${i}.css`] = i < 15
      ? `@import "m${i + 1}.css" (min-height: ${px}px);\n@import "m${i + 1}.css" (min-resolution: ${px}dppx);`
      : `.md svg { flex-shrink: 0; }`;
  }
  mediaDiamond["md.html"] = `<head><link rel="stylesheet" href="m0.css"></head><body><button class="flex items-center whitespace-nowrap md"><svg /><span>M</span></button></body>`;
  const mdStart = performance.now();
  const mdRes = runAudit(t, mediaDiamond, { rules: ["flex-icon-shrink"] });
  const mdElapsed = performance.now() - mdStart;
  assert.deepEqual(findingKeys(mdRes), ["md.html:1:flex-icon-shrink"]);
  assert.ok(mdElapsed < 100, `expected <100ms for 16-level media diamond, got ${mdElapsed.toFixed(1)}ms`);
});

test("66 media variants, HTML attr tag scan, classic scripts, and per-attribute class exclusions", (t) => {
  // 1. 66 distinct media-qualified imports of one file keep middle reset and protection rules
  const resetImports = Array.from({ length: 66 }, (_, i) => (i === 33 ? `@import "leaf.css" (width: 320px);` : `@import "leaf.css" (min-width: ${1000 + i}px);`)).join("\n");
  const reset66Res = runAudit(t, {
    "base.css": `.w66 svg { flex-shrink: 0; }`,
    "leaf.css": `.w66 svg { flex-shrink: 1; }`,
    "entry.css": `@import "base.css";\n${resetImports}`,
    "r66.html": `<head><link rel="stylesheet" href="entry.css"></head><body><button class="flex items-center whitespace-nowrap w66"><svg /><span>W</span></button></body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(reset66Res), ["r66.html:1:flex-icon-shrink"]);

  const protectImports = Array.from({ length: 66 }, (_, i) => (i === 33 ? `@import "p.css";` : `@import "p.css" (min-width: ${1000 + i}px);`)).join("\n");
  const protect66Res = runAudit(t, {
    "p.css": `.p66 svg { flex-shrink: 0; }`,
    "entry.css": protectImports,
    "p66.html": `<head><link rel="stylesheet" href="entry.css"></head><body><button class="flex items-center whitespace-nowrap p66"><svg /><span>P</span></button></body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(protect66Res), []);

  // 2. Unquoted semicolon and multiline quoted angle bracket do not hide later <style> tags
  const attrScanRes = runAudit(t, {
    "attrs.html": `<head>
<meta http-equiv="refresh" content=0;url=https://example.com>
<div title="line 1
<b>
line 2"></div>
<style>.ok svg { flex-shrink: 0; } .bad { transition: all 0.2s; }</style>
</head><body><button class="flex items-center whitespace-nowrap ok"><svg /><span>Ok</span></button></body>`,
  }, { rules: ["flex-icon-shrink", "transition-all"] });
  assert.deepEqual(findingKeys(attrScanRes), ["attrs.html:6:transition-all"]);

  // 3. Classic scripts do not supply ESM CSS to HTML markup
  const classicScriptRes = runAudit(t, {
    "protect.css": `.cs svg { flex-shrink: 0; }`,
    "main.ts": `import "./protect.css";\nexport const ok = true;`,
    "mod.html": `<head></head><body><button class="flex items-center whitespace-nowrap cs"><svg /><span>M</span></button><script type="module" src="./main.ts"></script></body>`,
    "classic.html": `<head></head><body><button class="flex items-center whitespace-nowrap cs"><svg /><span>C</span></button><script src="./main.ts"></script></body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(classicScriptRes), ["classic.html:1:flex-icon-shrink"]);

  // 4. Stripping class in TSX does not disable forwarding className through rest props
  const classExclRes = runAudit(t, {
    "KeepClassIcon.tsx": `export function KeepClassIcon({ class: removedClass, ...rest }) { void removedClass; return <svg {...rest} />; }`,
    "DropClassIcon.tsx": `export function DropClassIcon({ className, ...rest }) { void className; return <svg {...rest} />; }`,
    "Use.tsx": `import { KeepClassIcon } from "./KeepClassIcon";
import { DropClassIcon } from "./DropClassIcon";
export function Use() { return (<div>
  <button className="flex items-center whitespace-nowrap"><KeepClassIcon className="shrink-0" /><span>1</span></button>
  <button className="flex items-center whitespace-nowrap"><DropClassIcon className="shrink-0" /><span>2</span></button>
</div>); }`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(classExclRes), ["Use.tsx:5:flex-icon-shrink"]);

  // 5. 508 unrelated unique imports do not force lossy traversal on 3 variants of one reset sheet
  const manyUnique = {};
  const uniqueImports = [];
  for (let i = 0; i < 508; i++) {
    manyUnique[`u${i}.css`] = `.u${i} { color: red; }`;
    uniqueImports.push(`@import "u${i}.css";`);
  }
  manyUnique["base.css"] = `.r508 svg { flex-shrink: 0; }`;
  manyUnique["reset.css"] = `.r508 svg { flex-shrink: 1; }`;
  manyUnique["entry.css"] = `${uniqueImports.join("\n")}\n@import "base.css";\n@import "reset.css" (min-width: 1000px);\n@import "reset.css" (width: 320px);\n@import "reset.css" (min-width: 1001px);`;
  manyUnique["index.html"] = `<head><link rel="stylesheet" href="entry.css"></head><body><button class="flex items-center whitespace-nowrap r508"><svg /><span>R</span></button></body>`;
  assert.deepEqual(findingKeys(runAudit(t, manyUnique, { rules: ["flex-icon-shrink"] })), ["index.html:1:flex-icon-shrink"]);

  // 6. Multiline quoted attribute text mentioning type=module does not mark a classic script as a module
  const multilineScriptRes = runAudit(t, {
    "protect.css": `.ml2 svg { flex-shrink: 0; }`,
    "main.ts": `import "./protect.css";\nexport const ok = true;`,
    "index.html": `<head></head><body><button class="flex items-center whitespace-nowrap ml2"><svg /><span>M</span></button><script data-desc="line 1\ntype=module" src="./main.ts"></script></body>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(multilineScriptRes), ["index.html:1:flex-icon-shrink"]);

  // 7. Astro icon stripping class from Astro.props blocks caller class forwarding through rest props
  const astroExclRes = runAudit(t, {
    "Icon.astro": `---\nconst { class: cls, ...rest } = Astro.props;\n---\n<svg {...rest} />`,
    "Use.astro": `---\nimport Icon from "./Icon.astro";\n---\n<button class="flex items-center whitespace-nowrap"><Icon class="shrink-0" /><span>A</span></button>`,
  }, { rules: ["flex-icon-shrink"] });
  assert.deepEqual(findingKeys(astroExclRes), ["Use.astro:4:flex-icon-shrink"]);
});

test("--rule pulsing-kicker-badge runs plain eyebrow checks in isolation", (t) => {
  const { findings } = runAudit(t, {
    "Hero.tsx": '<section><p className="text-sm text-muted">Battle-tested skills and plugins</p><h1>Ship faster</h1></section>',
  }, { rules: ["pulsing-kicker-badge"] });
  assert.deepEqual(findings.map((f) => `${f.line}:${f.rule}`), ["1:pulsing-kicker-badge"]);
});

test("narrowed exemptions still flag real stripes and card zooms", (t) => {
  const { findings } = runAudit(t, {
    "a.css": [
      ".card { border-left: 4px solid #3b82f6; border-top: 1px solid transparent; border-bottom: 1px solid transparent; border-radius: 8px; }",
      ".thumbnail-card:hover { transform: scale(1.05); }",
    ].join("\n"),
    "b.tsx": [
      '<div className="absolute left-0 inset-y-0 w-1 -translate-x-1/2 bg-primary" />',
      '<span className="absolute inset-y-1 w-0.5 -translate-x-1/2 bg-primary" style={mark} />',
    ].join("\n"),
  });
  assert.deepEqual(findings.map((f) => `${path.basename(f.file)}:${f.line}:${f.rule}`), [
    "a.css:1:rounded-accent-border",
    "a.css:2:hover-scale-card",
    "b.tsx:1:left-accent-bar",
  ]);
});
