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
  const root = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ui-slop-")), ".hidden", "app");
  t.after(() => fs.rmSync(path.dirname(path.dirname(root)), { recursive: true, force: true }));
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

test("maskSource removes comments without altering string literals or line numbers", () => {
  const src = [
    '// .alert { border-left: 4px solid red; border-radius: 8px; }',
    'const url = "https://example.com"; /* transition: all; */',
    'const cls = "rounded-xl border-l-4 border-amber-500";',
    "<!-- <aside class='border-s-2 border-primary'>ignored</aside> -->",
  ].join("\n");
  const masked = maskSource(src, ".tsx");
  assert.equal(masked.split("\n").length, src.split("\n").length);
  assert.ok(!masked.includes("transition: all"));
  assert.ok(!masked.includes("border-left: 4px"));
  assert.ok(!masked.includes("border-s-2"));
  assert.ok(masked.includes("https://example.com"));
  assert.ok(masked.includes("rounded-xl border-l-4 border-amber-500"));
});

test("rounded-accent-border catches curved left and top accent stripes while skipping split buttons and triangles", (t) => {
  const result = runAudit(t, {
    "styles.css": `
.alert {
  border: 1px solid var(--border);
  border-inline-start: 3px solid var(--note);
  border-radius: 10px;
}
.split-edit {
  border-left: 2px solid var(--border);
  border-radius: 0 999px 999px 0;
}
.reset-left {
  border-left: 0;
  border-radius: 12px;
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
`,
    "Card.tsx": `
export function Card() {
  return (
    <>
      <div className="rounded-xl border border-border border-l-4 border-l-amber-500 p-4">Alert</div>
      <div style={{ borderRadius: 10, borderLeft: "4px solid #ef4444" }}>Inline</div>
      <div className="rounded-r-lg border-l border-border pl-3">Right-only radius</div>
      <div className={\`rounded-lg border \${on ? "border-primary" : "border-white/10"}\`}>All-side border</div>
      <div className={\`rounded-xl \${on ? "border-l-4 border-amber-500" : ""}\`}>Conditional left stripe</div>
    </>
  );
}
`,
  });

  const hits = result.findings.map((f) => `${path.basename(f.file)}:${f.line}:${f.rule}:${f.confidence}`);
  assert.deepEqual(hits, [
    "Card.tsx:5:rounded-accent-border:fix",
    "Card.tsx:6:rounded-accent-border:fix",
    "Card.tsx:9:rounded-accent-border:fix",
    "styles.css:4:rounded-accent-border:fix",
    "styles.css:8:left-accent-bar:review",
    "styles.css:23:rounded-accent-border:fix",
  ]);
  for (const f of result.findings) {
    assert.ok(f.problem.length > 10 && f.suggestion.length > 10 && f.example.length > 10);
  }
});

test("left-accent-bar detects flat bars across CSS, Tailwind, email, SwiftUI, and SVG while skipping legitimate dividers", (t) => {
  const result = runAudit(t, {
    "alerts.css": `
.alert--warning { border-inline-start-color: var(--warn); }
.toc a[aria-current="true"] { border-left: 2px solid var(--accent); }
blockquote { border-left: 3px solid var(--border-strong); padding-left: 16px; }
.strip-card::before { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 4px; background: var(--primary); }
.inset-card { box-shadow: inset 4px 0 0 #3b82f6; }
.grad-card { background: linear-gradient(90deg, #00e2b4 4px, transparent 4px); }
`,
    "Section.tsx": `
export function Section() {
  return (
    <>
      <aside className="border-s-2 border-primary ps-5">Distinction</aside>
      <div className="ml-9 border-l-2 border-separator py-1 pl-3">Nested details</div>
      <div className="lg:border-l lg:border-separator lg:pl-6">Column divider</div>
      <div className="relative pl-4 before:absolute before:left-0 before:inset-y-0 before:w-1 before:bg-indigo-500">Pseudo</div>
      <div className="flex"><span className="w-1 self-stretch bg-rose-500" /><p>Row</p></div>
      <div className="shadow-[inset_3px_0_0_#10b981] pl-3">Shadow bar</div>
    </>
  );
}
`,
    "email.html": `
<table><tr><td width="4" bgcolor="#2563eb"></td><td>Body</td></tr></table>
`,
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
}
`,
    "callout.svg": `<svg viewBox="0 0 320 96"><rect x="0" y="8" width="4" height="80" fill="#2563eb" /><rect x="16" y="8" width="280" height="80" fill="#f8fafc" /></svg>`,
    "icon.svg": `<svg viewBox="0 0 24 24"><rect x="2" y="2" width="3" height="20" fill="#2563eb" /></svg>`,
  });

  const summary = result.findings.map((f) => `${path.basename(f.file)}:${f.line}:${f.rule}:${f.confidence}`);
  assert.deepEqual(summary, [
    "alerts.css:2:left-accent-bar:fix",
    "alerts.css:5:left-accent-bar:fix",
    "alerts.css:6:left-accent-bar:fix",
    "alerts.css:7:left-accent-bar:fix",
    "callout.svg:1:left-accent-bar:review",
    "email.html:2:left-accent-bar:fix",
    "Row.swift:5:left-accent-bar:fix",
    "Section.tsx:5:left-accent-bar:fix",
    "Section.tsx:6:left-accent-bar:review",
    "Section.tsx:8:left-accent-bar:fix",
    "Section.tsx:9:left-accent-bar:fix",
    "Section.tsx:10:left-accent-bar:fix",
  ]);
  const reviewHit = result.findings.find((f) => f.file.endsWith("Section.tsx") && f.line === 6);
  assert.match(reviewHit.suggestion, /^Needs human context:/);
});

test("sibling AI-slop rules flag clear violations and permit subtle highlighted card glow and sticky glass", (t) => {
  const result = runAudit(t, {
    "Landing.tsx": `
export function Landing() {
  return (
    <main>
      <div className="pointer-events-none fixed -top-24 left-1/2 size-96 rounded-full bg-purple-500/30 blur-3xl" />
      <p className="inline-flex items-center gap-2 text-xs uppercase tracking-widest">
        <span className="size-2 rounded-full bg-emerald-400 animate-ping" />
        PLATFORM · V2
      </p>
      <h1 className="bg-gradient-to-r from-indigo-400 to-pink-500 bg-clip-text text-transparent">Headline</h1>
      <div className="rounded-xl bg-white/10 backdrop-blur-xl p-6">Heavy glass card</div>
      <header className="sticky top-0 border-b backdrop-blur-xl">Allowed sticky nav</header>
      <div className="fixed inset-0 bg-black/80 backdrop-blur-2xl">Allowed modal scrim</div>
      <div className="rounded-xl border border-primary shadow-[0_0_32px_rgba(0,226,180,0.12)]">Subtle card highlight</div>
      <div className="rounded-xl border border-purple-500 shadow-[0_0_32px_rgba(168,85,247,0.55)]">Garish neon glow</div>
      <a href="/go" className="rounded-xl border p-4 transition-all hover:scale-105">Zoom card</a>
      <button type="button" className="transition-colors">🚀 Launch app</button>
      <span className={\`size-1.5 rounded-full bg-current \${recording ? "animate-pulse" : ""}\`} />
      <p>Prose can mention ✨ in running text.</p>
    </main>
  );
}
`,
  });

  const got = result.findings.map((f) => `${f.line}:${f.rule}:${f.confidence}`);
  assert.deepEqual(got, [
    "5:ambient-gradient-blob:review",
    "6:pulsing-kicker-badge:review",
    "7:pulsing-kicker-badge:review",
    "10:gradient-text:review",
    "11:heavy-glass-panel:review",
    "15:neon-glow-shadow:review",
    "16:hover-scale-card:review",
    "16:transition-all:fix",
    "17:emoji-as-ui-icon:review",
  ]);
});

test("ui-slop-ignore, test skipping, --include-tests, --rule, --json, and exit codes behave cleanly", (t) => {
  const root = fixture(t, {
    "Card.tsx": `
// ui-slop-ignore rounded-accent-border
export const a = <div className="rounded-xl border-l-4 border-amber-500 p-4" />;
// ui-slop-ignore
export const b = <button className="transition-all">Save</button>;
export const c = <button className="transition-all">Save</button>;
`,
    "Card.test.tsx": `export const t = <aside className="border-s-2 border-primary ps-5" />;`,
    "tests/fixture.css": `.x { transition: all 150ms ease; }`,
  });

  const def = spawnSync("node", [CLI, root, "--json"], { encoding: "utf8" });
  assert.equal(def.status, 1);
  const parsed = JSON.parse(def.stdout);
  assert.equal(parsed.files, 1);
  assert.deepEqual(
    parsed.findings.map((f) => `${path.basename(f.file)}:${f.line}:${f.rule}`),
    ["Card.tsx:6:transition-all"],
  );

  const onlyLeft = spawnSync("node", [CLI, root, "--rule", "left-accent-bar", "--include-tests", "--json"], {
    encoding: "utf8",
  });
  assert.equal(onlyLeft.status, 1);
  const leftParsed = JSON.parse(onlyLeft.stdout);
  assert.equal(leftParsed.files, 3);
  assert.deepEqual(
    leftParsed.findings.map((f) => `${path.basename(f.file)}:${f.rule}`),
    ["Card.test.tsx:left-accent-bar"],
  );

  const clean = spawnSync("node", [CLI, root, "--rule", "gradient-text"], { encoding: "utf8" });
  assert.equal(clean.status, 0);

  const badRule = spawnSync("node", [CLI, root, "--rule", "nonexistent"], { encoding: "utf8" });
  assert.equal(badRule.status, 2);

  const missingPath = spawnSync("node", [CLI, path.join(root, "nope")], { encoding: "utf8" });
  assert.equal(missingPath.status, 2);
  assert.equal(RULES.length, 10);
});
