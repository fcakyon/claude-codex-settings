---
name: product-ui-design
description: This skill should be used when the user asks to "polish the UI", "improve product UX", "design app controls", "reduce friction", "review my UI", "check accessibility", "audit design", or "create design rules". Design and review usable, distinctive product interfaces for new or existing apps.
---

# Product UI design

## Start with the journey

Walk the shortest real path from the user's starting point to their intended result. Include Back, interruptions and a failed attempt. For each visible control, finish the sentence "The user needs to choose this when…". Delete controls for work the app can already do during connection, save or sync. Reuse the existing action and keep its feedback. Keep consequential choices visible. See [account controls and background work](references/control-examples.md#account-identity-and-action).

Carry the user's place, selection and draft through sign-in, navigation and retries. Retry the failed operation in place. A second attempt should pick up where the first stopped. See [resume after sign-in](references/control-examples.md#resume-after-sign-in) and [save and retry](references/control-examples.md#save-and-retry).

Keep the context people scan for, such as owner and due date, on the row itself rather than behind a hover or click card, and drop the parts the page scope already answers. See [inline row metadata](references/control-examples.md#bad-vs-good-row-metadata).

## Choose the smallest surface that fits

| When someone needs to…            | Give them…                                                                                                                                                                                                                                            |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Change one preference             | A labeled control beside its current value. Wrap the row when space runs out. [Compact preferences](references/control-examples.md#compact-preferences-and-collection-entry-points)                                                                   |
| Work through a growing collection | A dedicated list with search and row actions. Keep query, scroll and focus on return. Use a settings entry point for occasional management and a workspace for frequent work. [Scrollable manager](references/control-examples.md#scrollable-manager) |
| Distinguish similar items         | The field that tells them apart beside the label. Offer more detail on hover and keyboard focus when helpful, with a separate touch target. [Bulk selection](references/control-examples.md#bulk-selection)                                           |
| Act on several items              | Align Select all with its rows and show partial selection. Put choices that affect the outcome beside the final action. Keep both reachable on a phone. [Bulk selection](references/control-examples.md#bulk-selection)                               |
| Scan results or activity          | Show the matching passage, connection or change. Group by the date used for ordering. Keep an item's other dates with that item. [Result with evidence](references/control-examples.md#result-with-evidence)                                          |
| Recognize or compare content      | Show a representative sample where the decision happens. Give it a direct path to the underlying item. [Linked previews](references/control-examples.md#linked-previews)                                                                              |
| Edit a visible value              | The value itself as the trigger, such as a date that opens a picker. Put other row actions in a compact icon button, not a second row. [In-place editing](references/control-examples.md#bad-vs-good-in-place-editing)                                |
| Add information to a record       | One input that infers the field type, previews it as chips and saves with Undo. Skip typed `Add <field>` menus. [Universal composer](references/control-examples.md#bad-vs-good-universal-composer)                                                   |
| Remove a record                   | A `Delete` item shown only where deletion is allowed, a one-line confirmation and an Undo toast. [Reversible deletion](references/control-examples.md#bad-vs-good-reversible-deletion)                                                                |

Let independent setup actions run in any order. Sequence steps when one actually needs the outcome of another. Open occasional creation forms from the surface where the result belongs. Use the provider or OS flow for required consent, then resume the interrupted task. Defer updates that need a restart while work is active.

Keep modals for consequential confirmations and tasks that need their own focus.

## Avoid AI-slop templates and ship tasteful visuals

Reject generic SaaS page patterns:

- **No left accent bars on cards, callouts, modals, or buttons**: skip thick or colored `border-left` / `border-inline-start` stripes, vertical edge bars, and inset left-edge shadows, especially paired with `border-radius`, which bends the stroke into a curved crescent mark. Use a uniform `1px` subtly tinted border with a quiet surface and a leading icon or concise title, or a hairline top divider for standalone notes. Reserve neutral left rules for standard prose `<blockquote>` elements and `1px` structural pane/TOC dividers. See [alerts and callouts](references/control-examples.md#bad-vs-good-alerts-callouts-and-status-blocks).
- **Use labels that orient people**. Remove generic stat strips, decorative dot eyebrow pills above headings (`<h1>` or `<h2>`), non-interactive tinted brand pills beside `<header>` logos, and uppercase kickers such as `PRODUCT · TAGLINE` or `01 // OVERVIEW`. Keep step numbers for actual sequences. Give an entry page a concise outcome headline, one primary action and a real component or sample.
- **Keep legal links in the footer**. Place Privacy, Terms, Legal, Cookie Policy, and KVKK links in `<footer>`, never in `<header>` or top navigation bars.
- **Group related content with spacing and type**. Use a divider if the boundary still needs emphasis. Give content its own card when it needs a distinct interaction, comparison surface, or live product preview, and avoid multi-column grids of plain text-only feature cards without purposeful icons, logos, or controls.
- **Logo-rich integration views**: embed verified official SVGs wherever integrations, OAuth providers, AI clients or comparison rows appear. Preserve each brand's real multicolor artwork (fills and gradients) instead of flat monochrome approximations, and verify current product names before rendering client lists (no dead or rebranded names).
- **Stick to brand palette in charts and share cards**: render comparison bars and Open Graph previews in the product's actual accent color rather than unrelated default chart colors, use linear scales where magnitude is the point, and check OG previews at 360 px phone scale so every mark and subtitle stays legible.
- **Keep published library bundles isolated**: when using HeroUI v3 or Tailwind v4 for a landing page or docs site in a repo that also publishes a lightweight UI package, keep the framework inside `devDependencies` only and exclude landing sources from the published package entrypoint.

## Use the product's visual language

Read the existing design document and inspect shipping screens, assets and controls. For a new product, work from the audience, task and representative content. Choose hierarchy, type, spacing, color roles, icons and density together. When a change is accepted, update the existing design rules and their token or component references. Keep product-specific placements and brand choices there.

Place frequent actions where people use them and keep related controls aligned as the layout wraps. Do not repeat an active navigation tab label as a visible `H1` below the tab bar: promote live page context into `H1`, or keep a visually hidden `sr-only` `H1` for landmark structure. Keep peer toolbar controls at a uniform height and spacing from the product's token scale, using tooltip- and `aria-label`-named icon actions, compact accessible count triggers with intact focus rings, clean narrow-screen grouping, and no empty action wrappers in read-only states.

When a text input or composer offers dictation, attachment (`+`, paperclip), mode, or inline send actions, dock them on the trailing edge or an inset bottom bar inside one bordered container instead of floating controls outside or nesting borders. Scope the outer focus ring on multi-button composers with `:has(:is(input, textarea):focus)` so inner buttons keep their own focus rings, and leave the field borderless.

Use verified integration marks and a readable account identifier when people must choose among connections. See [bad vs good control examples](references/control-examples.md) for embedded input and composer actions, in-place editing, row metadata, view headings, responsive toolbars, accent count triggers, OTP slots, OAuth consent, brand-colored bar comparisons, mobile tab strips and account rows.

Reuse the platform's shared controls and theme tokens. Check the actual font, focus ring, control boundary, checkbox tick and mixed mark at their rendered size in each supported theme. Check ordinary text at 4.5:1 and essential control boundaries at 3:1 against adjacent colors. Give status a signal beyond color.

## UI engineering hygiene

- Use `font-variant-numeric: tabular-nums` for numbers, metrics, and comparison columns, and `text-wrap: balance` or `text-pretty` on headings.
- Give truncating flex children `min-w-0` so long emails or labels never push row actions off screen.
- Never block paste (`onPaste` with `preventDefault`) on inputs such as OTP codes, API tokens, or emails, and set `spellCheck={false}` on emails, codes, and usernames.
- Animate only `transform` and `opacity`, and list explicit transition properties instead of `transition: all`.
- Set `color-scheme: dark` on `<html>` for dark themes so scrollbars and native controls match the dark surface.
- Set `overscroll-behavior: contain` inside modals, drawers, and sheets, and `touch-action: manipulation` on buttons and interactive controls.
- Mark decorative SVGs `aria-hidden="true"`, set explicit `width` and `height` on `<img>` elements to prevent layout shift, and wrap brand names, identifiers, and code tokens with `translate="no"`.
- Format dates and numbers with `Intl.DateTimeFormat` and `Intl.NumberFormat` and guard hydration-sensitive client state so SSR and hydrated markup match.

## Make the next action clear

Use a label that describes the result. Keep copy that identifies an item, explains a consequence or helps someone recover. Remove hints and tooltips that merely repeat the control. Distinguish empty, loading, saving, failed and completed states. Disable a temporarily unavailable action in place. Hide actions outside the user’s role unless a visible path to access helps them. Use the writing-guidelines skill for interface and product-page copy.

Nest each interactive control inside its clickable label target and test pointer clicks on the control itself, not only on its text. See [controls inside their label target](references/control-examples.md#bad-vs-good-label-target-controls).

Show a status badge when the state can affect a decision or next action. Remove badges for states that always hold on the page. Use motion to explain a transition, preserve orientation or show work in progress. Keep the same information available with reduced motion. Place specialist documentation where its audience can find it. For a new visual direction, consult anthropic-frontend-design or openai-frontend-design.

## Verify the journey

Exercise the primary action, its failure and recovery with keyboard, pointer and touch where supported. Try an empty view and a realistically crowded one with long labels. Check focus after dismissal, the selected item after Back, and access to the final action while the list scrolls. Use `frontend-testing-debugging` for desktop, `390 px` and `320 px` mobile, light/dark PNG, and `360 px` OG verification and show actual captures with representative data. Label recreations and state what remains unverified.

## Static UI-slop audit

Run the zero-dependency static auditor before visual QA to catch left accent bars, curved left borders, and common AI-slop markup/CSS patterns across React, Astro, HTML, CSS, SwiftUI, and SVG files:

```sh
node scripts/audit-ui-slop.mjs <dir-or-file...> [--json] [--rule <id[,id...]>] [--include-tests] [--help]
```

- Node 18.3+ with no dependencies. Skips `node_modules`, `.next`, `dist`, `build`, `DerivedData`, minified assets, and test files by default (`--include-tests` scans tests too).
- Comments are masked before matching, so commented-out code never triggers findings. Add `ui-slop-ignore` (or `ui-slop-ignore <rule-id>`) in a comment on the finding's line or the preceding line when an exception is intentional.
- Exit code `1` means findings were printed, `0` means clean, `2` means a usage error.

### Rules

| Rule                     | Level        | Flags                                                                                                                                                                                                | Kept off when                                                                          | Simplified replacement                                                           |
| ------------------------ | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `rounded-accent-border`  | fix          | `border-radius` + thick/colored left border (or `>= 3px` top accent border)                                                                                                                          | `border-left: 0`, split buttons (`0 999px 999px 0`), CSS triangles                     | Uniform `1px` tinted border + quiet surface tint + leading icon                  |
| `left-accent-bar`        | fix / review | Flat colored/thick left borders, `::before`/`::after` vertical bars, `inset [2-8]px 0` shadows, left gradient stripes, empty thin bars, SwiftUI leading bars, email `<td>` bars, thin SVG edge rects | Neutral `blockquote` (`<= 3px`), `1px` dividers, nav/TOC active rails (`aria-current`) | Hairline top divider (`border-t`), uniform `1px` inset box, or indentation alone |
| `pulsing-kicker-badge`   | review       | Tiny `animate-ping`/`animate-pulse` badge dots and styled uppercase eyebrows like `A · B` or `01 // OVERVIEW`                                                                                        | Static status indicators, plain section subheadings                                    | Steady indicator dot, real level meter, or direct headline                       |
| `gradient-text`          | review       | `background-clip: text` with gradients, `bg-clip-text text-transparent`                                                                                                                              | Solid foreground ink                                                                   | High-contrast solid foreground color                                             |
| `ambient-gradient-blob`  | review       | `blur-3xl` / `blur(>=48px)` decorative positioned orbs                                                                                                                                               | Subtle surface tokens                                                                  | Clean whitespace and surface contrast                                            |
| `heavy-glass-panel`      | review       | Static `backdrop-blur-xl..3xl` (`>= 16px`) or `bg-white/5..15` rounded cards                                                                                                                         | Sticky/fixed headers, nav bars, modal scrims                                           | Solid or subtly elevated surface token                                           |
| `neon-glow-shadow`       | review       | Intense (`>= 0.25` alpha or multi-layer) colored `0 0 >=20px` outer glows                                                                                                                            | Neutral shadows, focus rings (`0 0 0 Npx`), low-opacity (`< 0.25`) card highlights     | Crisp `1px` accent border and subtle neutral shadow                              |
| `emoji-as-ui-icon`       | review       | Raw decorative emoji in headings, controls and badges, or before a text label in a `<nav>` link                                                                                                      | Body prose and navigation labels containing emoji as content                           | SVG or SF Symbol icon with `aria-hidden="true"` or plain text                    |
| `hover-scale-card`       | review       | `hover:scale-105`/`110` or `:hover { transform: scale(>=1.04) }` on cards                                                                                                                            | `<img>`, `<svg>`, icons, avatars, `active:scale-*`                                     | Subtle border or background color transition                                     |
| `transition-all`         | fix          | `transition: all`, `transition-property: all`, Tailwind `transition-all`                                                                                                                             | Explicit transition properties (`transition-colors`, etc.)                             | Explicit property list (`background-color, border-color, transform`)             |
| `header-legal-link`      | fix          | Privacy, Terms, Legal, Cookie Policy, or KVKK links/buttons inside `<header>` or top-bar `<nav>`                                                                                                     | Links inside `<footer>`, settings pages, or `<aside>`                                  | Move legal and policy links to `<footer>`                                        |
| `decorative-brand-pill`  | review       | Static dot `rounded-full` eyebrow pills above `<h1>`/`<h2>` and non-interactive tinted brand pills beside `<header>` logos                                                                           | Interactive `<button>`/`<a>` triggers, semantic status badges in `<main>`/`<footer>`   | Plain orientation heading or clean logo lockup without decorative pills          |
| `text-only-feature-grid` | review       | Multi-column `grid-cols-2..4` bordered/surface card grids containing only heading and body text                                                                                                      | Cards with icons, logos, images, KPI readouts, or interactive controls                 | Add purposeful icons/logos/controls or render live product UI                    |

### Acting on findings

1. Apply `fix` findings using the emitted replacement snippet and your app's theme tokens (`border`, `surface`, `muted`, `accent`).
2. For `review` findings, inspect the surrounding component (`Needs human context: ...`) and either simplify or mark intentional exceptions with `ui-slop-ignore <rule-id>`.
3. Re-run `node scripts/audit-ui-slop.mjs` and inspect light/dark desktop and `390 px` mobile renders with `frontend-testing-debugging`.
