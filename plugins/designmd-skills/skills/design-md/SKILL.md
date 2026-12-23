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

Target `errors: 0` and `warnings: 0`. `long-document` (over 5000 words) is a note and never fails the audit.

## Keep it readable

An agent reads the whole file before touching one button, so give each bullet one rule and start it with what to do. When a file grows long, merge rules that say the same thing and drop dates, PR numbers and old behavior first. Move a detail that concerns one screen next to that screen's code. Keep rules, exceptions and examples that still change a decision.

## Critical Authoring Rules

- Define light-default `primary` directly under `colors:` (`colors.primary`), with dark tokens nested under `colors.dark:` and explicitly referenced (`{colors.dark.*}`) inside `components:` so neither `missing-primary` nor `orphaned-tokens` warns.
- Keep EVERY `components.<name>` entry limited to the 8 recognized properties (`backgroundColor`, `textColor`, `typography`, `rounded`, `padding`, `size`, `height`, `width`). Describe borders or shadows in section text rather than putting `borderColor` in YAML.
- Check every `(backgroundColor, textColor)` pair in `components:` for WCAG AA `>= 4.5:1` contrast, written as hex, `rgb()`, `hsl()` or `oklch()`. Document any compact non-text icon, checkbox tick, or accent glyph exception (at `>= 3:1`) in component text rather than inside a YAML `(backgroundColor, textColor)` pair so zero-warning audits stay clean.
- Name `typography:` tokens by role, not by view: one title token shared by peer views and a compact token for titles inside toolbars, so no view picks its own heading size. Declare discrete role-named type and radius ladders in whole pixels, such as `13` labels, `14` text, `17` and `20` titles, and `4, 8, 12` corners, and never fractional sizes like `12.5px`.
- Override every framework neutral. When the app runs on HeroUI, shadcn, Tailwind or another kit, add one web token map table to `## Colors` that sets each neutral the kit ships in light and dark: `--background`, `--surface`, `--surface-secondary`, `--surface-tertiary`, `--default`, `--selected`, `--overlay`, `--border`, `--separator`, `--field-border`, `--muted` and `--foreground`. Overriding only `--background` leaves the kit's cool grays (zinc at hue `286`) on every other surface. Keep `dark.overlay` one visible step above `dark.surface`, which the auditor checks as `dark-overlay-flat`.
- State each structural rule once, inside its canonical `##` section, so no two sections contradict each other:
  - **Elevation:** a four-step table in `## Elevation & Depth`, `elev-0` flat, `elev-1` raised pane, `elev-2` popover or menu and `elev-3` toast.
  - **Selection:** selected rows, tabs and dock items take a neutral `selected` fill, and a selected list row may add a `2px` leading accent bar. `accent-soft` tints only text highlights, mentions and entity chips, never a selected row, tab or toast.
  - **Tab grammar:** one control per purpose across every level, such as ghost tabs for top-level spaces, underline tabs for collections and a segmented track for view modes and record sections.
  - **App behavior:** for an app with lists or panes, state how scroll bars, pane resizing, truncated names, empty states and failures behave.
  - **Toast:** `12px` corners, a lifted `overlay` or inverted ink fill, placed bottom right clear of docked panels on desktop and centered above the dock on phones.
  - **Modal:** in `## Components`, one job per dialog, a heading plus at most one supporting line of about 10 to 12 words, brand marks and status icons instead of captions or nested alert boxes, and one row with one solid primary button beside any quiet hairline button.
  - **Entry CTA:** in `## Voice & Content Strategy`, one entry label per page. Favor artifact labels (**Download for Mac**, **Open playground**, **Add to Chrome**), and use **Get started** or **Sign in** only when the account itself is the product. Sign-in handles closed-beta and waitlist enrollment, so no button reads **Request access**, **Apply for invite** or **Join waitlist**.
- Bind comparison charts and Open Graph social preview images to the documented brand palette tokens (`colors.primary` / `{colors.brand.*}`) with linear proportion scales and official stack SVGs, keeping `DESIGN.md` free of arbitrary off-brand accent hexes.
- Wire `DESIGN.md` from the repository's `AGENTS.md` / `CLAUDE.md` so UI agents read it before modifying components, docs, stores, or social preview cards (`og-image.png`).
