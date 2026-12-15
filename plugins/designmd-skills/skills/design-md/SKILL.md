---
name: design-md
description: This skill should be used when the user asks to "create DESIGN.md", "audit DESIGN.md", "align DESIGN.md to Google format", "validate design tokens", "export design tokens", or wants structured brand, UI, and social-preview rules enforced across repositories.
license: Apache-2.0
---

# DESIGN.md Design System Format & Audit

Create, maintain, and audit repository `DESIGN.md` files aligned with Google Labs' open `DESIGN.md` specification (`google-labs-code/design.md`, `version: alpha`) so humans and coding agents share one verified visual contract across apps.

## When to Use

- Creating or updating a repository root `DESIGN.md` from brand rules, feedback, or CSS/native tokens
- Auditing any repository's `DESIGN.md` before commits or UI changes across web, mobile, and desktop apps
- Converting design tokens between `DESIGN.md`, Tailwind CSS v4 `@theme`, Tailwind v3 JSON, and W3C DTCG (`tokens.json`)
- Diffing two revisions of `DESIGN.md` to catch token drift or WCAG AA contrast regressions

Use the companion `extract-design-md` skill first when pulling an initial design system from an existing codebase or live website URL, then normalize and validate the output with this skill.

## Required Format (`version: alpha`)

Combine **YAML design tokens** (top front matter and/or interleaved ` ```yaml ` code blocks, never duplicating a top-level YAML key) with **canonical Markdown sections** in strict order:

1. YAML front matter (`---`) with `version: alpha`, `name`, and `description`
2. Canonical `##` sections in exact order (omit unused sections rather than reordering):
   - `## Overview` (alias: `## Brand & Style`)
   - `## Colors` (`colors:` YAML block with top-level light-default `primary` and optional `dark:` group)
   - `## Typography` (`typography:` YAML block)
   - `## Layout` (alias: `## Layout & Spacing`, `spacing:` YAML block)
   - `## Elevation & Depth` (alias: `## Elevation`)
   - `## Shapes` (`rounded:` YAML block)
   - `## Motion & Micro-interaction` (alias: `## Motion & Micro-interactions`, Markdown timing table so published CLI linting stays zero-warning)
   - `## Voice & Content Strategy`
   - `## Components` (`components:` YAML block + `###` subsections)
   - `## Do's and Don'ts`

Read [the schema and linter reference](references/spec-reference.md) for allowed sub-tokens, unit rules, and WCAG AA contrast details.

## CLI & Audit Workflow

### 1. Run the bundled zero-dependency repo auditor

Check any repo from its root or pass a path explicitly:

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/design-md/scripts/audit-design-md.mjs" .
node "${CLAUDE_PLUGIN_ROOT}/skills/design-md/scripts/audit-design-md.mjs" /path/to/repo --json
node "${CLAUDE_PLUGIN_ROOT}/skills/design-md/scripts/audit-design-md.mjs" /path/to/repo --cli
```

Passing `--cli` also invokes `npx --yes @google/design.md lint --format json` when Node has npm access.

### 2. Run Google's official CLI directly

```bash
npx --yes @google/design.md lint DESIGN.md
npx --yes @google/design.md diff old-DESIGN.md DESIGN.md
npx --yes @google/design.md export --format css-tailwind DESIGN.md
npx --yes @google/design.md export --format dtcg DESIGN.md
```

Target `errors: 0` and `warnings: 0`.

## Critical Authoring Rules

- Define light-default `primary` directly under `colors:` (`colors.primary`), with dark tokens nested under `colors.dark:` and explicitly referenced (`{colors.dark.*}`) inside `components:` so neither `missing-primary` nor `orphaned-tokens` warns.
- Keep EVERY `components.<name>` entry limited to the 8 recognized properties (`backgroundColor`, `textColor`, `typography`, `rounded`, `padding`, `size`, `height`, `width`). Describe borders or shadows in section text rather than putting `borderColor` in YAML.
- Check every `(backgroundColor, textColor)` pair in `components:` for WCAG AA `>= 4.5:1` contrast, written as hex, `rgb()`, `hsl()` or `oklch()` (use soft accent tints with accessible text tokens for text chips or pills). Document any compact non-text icon, checkbox tick, or accent glyph exception (at `>= 3:1`) in component text rather than inside a YAML `(backgroundColor, textColor)` pair so zero-warning audits stay clean.
- Name `typography:` tokens by role, not by view: one title token shared by peer views and a compact token for titles inside toolbars, so no view picks its own heading size.
- Bind comparison charts and Open Graph social preview images to the documented brand palette tokens (`colors.primary` / `{colors.brand.*}`) with linear proportion scales and official stack SVGs, keeping `DESIGN.md` free of arbitrary off-brand accent hexes.
- Wire `DESIGN.md` from the repository's `AGENTS.md` / `CLAUDE.md` so UI agents read it before modifying components, docs, stores, or social preview cards (`og-image.png`).
