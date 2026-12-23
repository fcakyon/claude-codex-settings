import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { lintDesignMarkdown, auditRepository } from "../skills/design-md/scripts/audit-design-md.mjs";

const VALID = `---
version: alpha
name: Sample
description: Clean UI token set.
---

## Overview

Neutral interface.

## Colors

\`\`\`yaml
colors:
  primary: "#111827"
  on-primary: "#ffffff"
  surface: "#ffffff"
  dark:
    primary: "#f4f4f5"
    on-primary: "#0b0e12"
\`\`\`

## Typography

\`\`\`yaml
typography:
  body-md:
    fontFamily: Geist
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1.5
\`\`\`

## Layout

\`\`\`yaml
spacing:
  md: 12px
\`\`\`

## Elevation & Depth

Hairline borders.

## Shapes

\`\`\`yaml
rounded:
  md: 8px
\`\`\`

## Motion & Micro-interaction

| Token | Duration |
| --- | --- |
| state-change | 150ms |

## Voice & Content Strategy

Direct language.

## Components

\`\`\`yaml
components:
  button-primary-light:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.body-md}"
    rounded: "{rounded.md}"
    padding: "{spacing.md}"
  button-primary-dark:
    backgroundColor: "{colors.dark.primary}"
    textColor: "{colors.dark.on-primary}"
\`\`\`

## Do's and Don'ts

- Do preserve contrast.
`;

test("valid Google-spec DESIGN.md produces zero errors and zero warnings", () => {
  const res = lintDesignMarkdown(VALID);
  assert.equal(res.summary.errors, 0, JSON.stringify(res.findings));
  assert.equal(res.summary.warnings, 0, JSON.stringify(res.findings));
});

test("catches missing primary, out-of-order sections, broken ref, bad contrast, unknown sub-token, and orphaned dark token", () => {
  const broken = `---
version: alpha
name: Broken
---

## Typography

\`\`\`yaml
typography:
  body:
    fontFamily: Inter
    fontSize: 14px
\`\`\`

## Colors

\`\`\`yaml
colors:
  surface: "#ffffff"
  dark:
    unused: "#111111"
\`\`\`

## Components

\`\`\`yaml
components:
  bad-btn:
    backgroundColor: "#ff5317"
    textColor: "#ffffff"
    borderColor: "#000000"
    rounded: "{rounded.missing}"
\`\`\`
`;
  const res = lintDesignMarkdown(broken);
  const rules = new Set(res.findings.map((f) => f.rule));
  assert.ok(rules.has("section-order"));
  assert.ok(rules.has("missing-primary"));
  assert.ok(rules.has("contrast-ratio"));
  assert.ok(rules.has("unknown-component-property"));
  assert.ok(rules.has("broken-ref"));
  assert.ok(rules.has("orphaned-tokens"));
});

test("missing DESIGN.md in non-existent dir fails cleanly", () => {
  const res = auditRepository("/tmp/does-not-exist-designmd-check");
  assert.equal(res.ok, false);
  assert.equal(res.findings[0].rule, "missing-design-md");
});

test("contrast checks read rgb, hsl and oklch colors and skip translucent backgrounds", () => {
  const pairs = (rows) =>
    VALID.replace(
      /components:\n[\s\S]*?```/,
      `components:\n${rows.map(([bg, fg], i) => `  pair-${i}:\n    backgroundColor: "${bg}"\n    textColor: "${fg}"\n`).join("")}\`\`\``,
    );
  const flagged = (rows) =>
    lintDesignMarkdown(pairs(rows))
      .findings.filter((f) => f.rule === "contrast-ratio")
      .map((f) => f.path);
  assert.deepEqual(
    flagged([
      ["rgb(255 255 255)", "rgb(17, 24, 39)"],
      ["hsl(220 40% 98%)", "hsl(222deg 47% 11%)"],
      ["oklch(0.98 0 0)", "oklch(25% 0.05 250)"],
      ["oklch(0.98 0 0)", "oklch(70% 0.1 250)"],
      ["hsl(0 0% 100%)", "hsl(0, 0%, 60%)"],
      ["#ffffff", "rgba(0, 0, 0, 0.4)"],
      ["rgb(0 0 0 / 50%)", "#ffffff"],
      ["hsl(-120 100% 50%)", "#000000"],
    ]),
    ["components.pair-3", "components.pair-4", "components.pair-5", "components.pair-7"],
  );
});

test("bundled extract-design-md example passes with zero errors and zero warnings", () => {
  const example = fs.readFileSync(new URL("../skills/extract-design-md/examples/DESIGN.md", import.meta.url), "utf8");
  const res = lintDesignMarkdown(example);
  assert.equal(res.summary.errors, 0, JSON.stringify(res.findings));
  assert.equal(res.summary.warnings, 0, JSON.stringify(res.findings));
  assert.match(example, /^---\nversion: alpha\n/);
});

test("dark-overlay-flat warns when dark.overlay matches dark.surface and passes a lifted overlay", () => {
  const withDark = (overlay) =>
    VALID.replace('    on-primary: "#0b0e12"\n', `    on-primary: "#0b0e12"\n    surface: "#171614"\n    overlay: "${overlay}"\n`);
  const flat = (overlay) => lintDesignMarkdown(withDark(overlay)).findings.filter((f) => f.rule === "dark-overlay-flat");
  assert.deepEqual(
    flat("#171614").map((f) => [f.severity, f.path]),
    [["warning", "colors.dark.overlay"]],
  );
  assert.deepEqual(flat("#25221f"), []);
});

test("flags a rule and a document too long to hold in mind", () => {
  const rules = (markdown) => lintDesignMarkdown(markdown).findings.map((f) => f.rule).filter((rule) => rule.startsWith("long-"));
  const words = (count) => Array(count).fill("word").join(" ");
  assert.deepEqual(rules(VALID), []);
  assert.deepEqual(rules(`${VALID}\n- ${words(90)}\n`), ["long-rule"]);
  assert.deepEqual(rules(`${VALID}\n- ${Array(3).fill(words(30)).join("\n  ")}\n`), ["long-rule"], "a wrapped rule counts as one");
  assert.deepEqual(rules(`${VALID}\n\`\`\`\`md\n\`\`\`js\n${words(90)}\n\`\`\`\n\`\`\`\`\n- ${words(90)}\n`), ["long-rule"], "nested fences stay code");
  assert.deepEqual(rules(`${VALID}\n| ${words(90)} |\n\n\`\`\`\n${words(90)}\n\`\`\`\n`), []);
  assert.deepEqual(rules(`${VALID}\n${`- ${words(40)}\n`.repeat(130)}`), ["long-document"]);
});
