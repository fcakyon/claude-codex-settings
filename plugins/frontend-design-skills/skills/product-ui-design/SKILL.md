---
name: product-ui-design
description: This skill should be used when the user asks to "polish the UI", "improve product UX", "design app controls", "reduce friction", "review my UI", "check accessibility", "audit design", or "create design rules". Design and review usable, distinctive product interfaces for new or existing apps.
---

# Product UI design

## Start with the journey

Walk the shortest real path from the user's starting point to their intended result. Include Back, interruptions and a failed attempt. For each step, ask what decision the user makes there. Remove repeated input, automatic work and confirmations that add no decision. Keep consequential choices and their effects visible before the action commits.

Carry the user's place, selection and draft through sign-in, navigation and retries. Retry the failed operation in place. A second attempt should pick up where the first stopped. See [resume after sign-in](references/control-examples.md#resume-after-sign-in) and [save and retry](references/control-examples.md#save-and-retry).

## Choose the smallest surface that fits

| When someone needs to…            | Give them…                                                                                                                                                                                                                                            |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Change one preference             | A labeled control beside its current value. Wrap the row when space runs out. [Compact preferences](references/control-examples.md#compact-preferences-and-collection-entry-points)                                                                   |
| Work through a growing collection | A dedicated list with search and row actions. Keep query, scroll and focus on return. Use a settings entry point for occasional management and a workspace for frequent work. [Scrollable manager](references/control-examples.md#scrollable-manager) |
| Distinguish similar items         | The field that tells them apart beside the label. Offer more detail on hover and keyboard focus when helpful, with a separate touch target. [Bulk selection](references/control-examples.md#bulk-selection)                                           |
| Act on several items              | Align Select all with its rows and show partial selection. Put choices that affect the outcome beside the final action. Keep both reachable on a phone. [Bulk selection](references/control-examples.md#bulk-selection)                               |
| Scan results or activity          | Show the matching passage, connection or change. Group by the date used for ordering. Keep an item's other dates with that item. [Result with evidence](references/control-examples.md#result-with-evidence)                                          |
| Recognize or compare content      | Show a representative sample where the decision happens. Give it a direct path to the underlying item. [Linked previews](references/control-examples.md#linked-previews)                                                                              |

Let independent setup actions run in any order. Sequence steps when one actually needs the outcome of another. Open occasional creation forms from the surface where the result belongs. For OS permissions and updates, use the platform flow, retain the interrupted task and defer a restart while work is active.

## Avoid AI-slop templates and ship tasteful visuals

Reject generic SaaS page patterns:

- **No slop kickers or stat rows**: skip centered `PRODUCT · TAGLINE` uppercase eyebrows, generic 3-card stat strips, and walls of repetitive marketing copy. Prefer focused hero layouts pairing a concise outcome headline and real action with a live interactive component or concrete sample above the fold.
- **Logo-rich integration views**: embed verified official SVGs wherever integrations, OAuth providers, AI clients or comparison rows appear. Preserve each brand's real multicolor artwork (fills and gradients) instead of flat monochrome approximations, and verify current product names before rendering client lists (no dead or rebranded names).
- **Stick to brand palette in charts and share cards**: render comparison bars and Open Graph previews in the product's actual accent color rather than unrelated default chart colors, use linear scales where magnitude is the point, and check OG previews at 360 px phone scale so every mark and subtitle stays legible.
- **Keep published library bundles isolated**: when using HeroUI v3 or Tailwind v4 for a landing page or docs site in a repo that also publishes a lightweight UI package, keep the framework inside `devDependencies` only and exclude landing sources from the published package entrypoint.

## Use the product's visual language

Read the existing design document and inspect shipping screens, assets and controls. For a new product, work from the audience, task and representative content. Choose hierarchy, type, spacing, color roles, icons and density together. When a change is accepted, update the existing design rules and their token or component references. Keep product-specific placements and brand choices there.

Place frequent actions where people use them. Keep related controls aligned as the layout wraps. Use verified integration marks and a readable account identifier when people must choose among connections. Give icon-only controls accessible names. See [bad vs good control examples](references/control-examples.md) for OTP slots, OAuth consent, brand-colored bar comparisons, mobile tab strips and account rows.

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

On an entry page, demonstrate the product with a real component or sample. Lead with the action that delivers the user's goal. Place specialist documentation where its audience can find it. Give motion a still equivalent when reduced motion is enabled. For a new visual direction, consult anthropic-frontend-design or openai-frontend-design.

## Verify the journey

Exercise the primary action, its failure and recovery with keyboard, pointer and touch where supported. Try an empty view and a realistically crowded one with long labels. Check focus after dismissal, the selected item after Back, and access to the final action while the list scrolls. Use `frontend-testing-debugging` for desktop, `390 px` mobile, light/dark PNG, and `360 px` OG verification and show actual captures with representative data. Label recreations and state what remains unverified.
