# Google DESIGN.md Specification Reference (`alpha`)

Reference distilled from `google-labs-code/design.md` (`docs/spec.md`, `packages/cli/src/linter/spec-config.yaml`).

## Top-level YAML Schema

Allowed top-level keys across front matter and interleaved ` ```yaml ` code blocks (each top-level key may appear at most once):

- `version`: `"alpha"`
- `name`: string (required)
- `description`: string (optional)
- `omitted`: array of intentionally omitted sections (optional)
- `colors`: map of color strings and nested theme maps (`light`, `dark`). Keep `primary` at top level (`colors.primary`) for published `@google/design.md` CLI compatibility
- `typography`: map of typography styles (`fontFamily`, `fontSize`, `fontWeight`, `lineHeight`, `letterSpacing`, `fontFeature`, `fontVariation`)
- `spacing`: map of Dimension (`px`, `em`, `rem`) or unitless numbers
- `rounded`: map of Dimension (`px`, `em`, `rem`)
- `components`: map of component names to allowed component sub-tokens:
  `backgroundColor`, `textColor`, `typography`, `rounded`, `padding`, `size`, `height`, `width`

Note on `motion`: Although `spec-config.yaml` on `main` documents `motion:`, the published `@google/design.md` CLI emits a `token-like-ignored` warning for a top-level `motion:` YAML key. Document motion timings in a Markdown table under `## Motion & Micro-interaction` until a newer CLI release ships.

## Canonical Section Order

1. `Overview` (alias `Brand & Style`)
2. `Colors`
3. `Typography`
4. `Layout` (alias `Layout & Spacing`)
5. `Elevation & Depth` (alias `Elevation`)
6. `Shapes`
7. `Motion & Micro-interaction` (aliases `Motion & Micro-interactions`, `Motion`)
8. `Voice & Content Strategy`
9. `Components`
10. `Do's and Don'ts`

Duplicate canonical sections are an error. Subsections (`###`) inside a canonical section may cover product-specific details (branding rules, icon tables, platform styles, social OG image standards, and verification checklists).

## Linter Rules Checked by `@google/design.md lint`

| Rule | Severity | Purpose |
| --- | --- | --- |
| `broken-ref` | error | Rejects unresolved `{path.to.token}` references or unknown sub-tokens |
| `missing-primary` | warning | Requires `colors.primary` whenever colors are defined |
| `contrast-ratio` | warning | Flags component `(backgroundColor, textColor)` pairs below WCAG AA `4.5:1`. The bundled auditor reads hex, `rgb()`, `hsl()` and `oklch()` values and skips translucent backgrounds |
| `orphaned-tokens` | warning | Flags custom/nested color tokens not referenced by `components:` |
| `missing-sections` | info | Notes absent `spacing` or `rounded` sections when other tokens exist |
| `missing-typography` | warning | Requires `typography` when colors are defined |
| `section-order` | warning | Enforces canonical order across recognized `##` headings |
| `unknown-key` | warning | Detects misspelled top-level YAML schema keys |
| `token-like-ignored` | warning | Flags unknown top-level keys holding token-like values |
| `omitted-rules` | info | Validates `omitted` configuration entries |
| `dark-overlay-flat` | warning | Bundled auditor only. Flags an opaque `colors.dark.overlay` within `1.05:1` of an opaque `colors.dark.surface`, since popovers and toasts then vanish into cards |
| `app-behavior-gaps` | info | Bundled auditor only. Lists the scroll bar, pane resizing, truncated name, empty state and failure rules missing from a document that describes app panes, lists or a workspace |
| `token-summary` | info | Reports token counts per category |
