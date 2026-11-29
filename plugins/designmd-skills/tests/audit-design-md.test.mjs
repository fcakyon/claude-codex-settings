import assert from "node:assert/strict";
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
