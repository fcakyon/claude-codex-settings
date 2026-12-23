---
name: design-md
description: This skill should be used when the user asks to "create DESIGN.md", "audit DESIGN.md", "align DESIGN.md to Google format", "validate design tokens", "export design tokens", or wants structured brand, UI, and social-preview rules enforced across repositories.
license: Apache-2.0
---

# DESIGN.md format and audit

Create, shorten and audit a repository `DESIGN.md` in Google Labs' open format (`google-labs-code/design.md`, `version: alpha`), so people and agents build from one visual contract. To pull a first version from existing code or a live URL, run `extract-design-md`, then normalize the result here.

## Keep it short enough to hold in mind

An agent reads the whole file before touching one button. Most products need 1000 to 3000 words.

- **One rule per bullet**, at most two sentences, starting with what to do. `Settings live on one page.` beats the story of how three pages became one.
- **Write what is true everywhere.** A rule for a single screen belongs in that component's code or test. Delete it here.
- **Delete before adding.** For every new rule, look for one it replaces, repeats or contradicts. No dates, PR numbers, old behavior or reasons a reader can guess.
- **Let tokens speak.** Never repeat in text a size, color or radius the YAML holds.
- **Shortening an existing file:** keep the YAML, merge rules that say the same thing, drop history and one-screen details, then run the project's tests, since some check section names.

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

Target `errors: 0` and `warnings: 0`, including `long-rule` (over 80 words in one rule) and `long-document` (over 5000 words).

## Tokens

- Define light `primary` directly under `colors:` and dark tokens under `colors.dark:`, and reference both from `components:`, or `missing-primary` and `orphaned-tokens` warn.
- Component entries take only `backgroundColor`, `textColor`, `typography`, `rounded`, `padding`, `size`, `height` and `width`. Describe borders and shadows in text.
- Each background and text pair reaches 4.5:1. Note an icon or tick exception (at least 3:1) in text, not in the YAML pair.
- Name type by role, not by view, in whole pixels: `13` labels, `14` text, `17` and `20` titles. Peer views share one title token. Corners use a ladder such as `4, 8, 12`.
- On HeroUI, shadcn, Tailwind or another kit, map every neutral it ships in one light and dark table under `## Colors`, from `--background` and `--surface` to `--border`, `--muted` and `--field-border`. Overriding only `--background` leaves the kit's cool grays elsewhere.
- Keep `dark.overlay` one visible step above `dark.surface` (`dark-overlay-flat`).

## Rules worth stating once

- **Elevation:** `elev-0` flat, `elev-1` raised pane, `elev-2` popover or menu, `elev-3` toast.
- **Selection:** a neutral `selected` fill, with an optional `2px` leading bar on list rows. `accent-soft` tints only highlights, mentions and chips.
- **Tabs:** one control per purpose, such as ghost tabs for spaces, underline tabs for collections and a segmented track for view modes.
- **App behavior:** scroll bars, pane resizing, cut names, empty states and failures.
- **Toast:** `12px` corners and a lifted fill, bottom right clear of panels on desktop and above the dock on phones.
- **Modal:** one job, at most one supporting line of about 12 words, one primary button beside a quiet one.
- **Interface copy:** action names of two to four everyday words, and no text while all is well. `writing-guidelines` holds the full rules.
- **Entry button:** one label per page that names the artifact, such as **Download for Mac**. Sign-in enrolls closed-beta accounts, so nothing reads **Request access**.
- **Charts and social images:** the documented palette, linear scales and official logos.

Link `DESIGN.md` from `AGENTS.md` so agents read it before changing UI, docs or social images.
