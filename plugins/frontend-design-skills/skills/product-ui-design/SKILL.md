---
name: product-ui-design
description: This skill should be used when the user asks to "polish the UI", "improve product UX", "design app controls", "reduce friction", "review my UI", "check accessibility", "audit design", or "create design rules". Design and review usable, distinctive product interfaces for new or existing apps.
---

# Product UI design

## Start with the journey

Walk the shortest real path to the user's result, including Back, interruptions and one failure. Every visible control must finish the sentence "The user needs to choose this when…". Delete controls for work the app can do during connection, save or sync. See [account controls and background work](references/control-examples.md#account-identity-and-action).

Carry place, selection, focus and draft through sign-in, navigation, panels and retries. Retry in place only where a retry can succeed, otherwise name the cause and the fixing action, such as **Sign in**. Keep progress visible until the destination renders. See [resume after sign-in](references/control-examples.md#resume-after-sign-in) and [save and retry](references/control-examples.md#save-and-retry).

Keep [owner, due date and meaningful state](references/control-examples.md#bad-vs-good-row-metadata) visible. A checkmark means complete. Follow [row actions](references/control-examples.md#bad-vs-good-row-actions) for rest, hover and touch.

## One intent, one control

- **One CTA per intent.** Each bar, card group or entry screen gets one primary action. Each destination gets one verb, so **Join** never sits beside **Open**.
- **No rollout machinery on entry.** Offer one sign-in, never a second sign-in elsewhere or a **Request access**, **Apply for invite** or **Join waitlist** gate. Enroll gated accounts inside sign-in and show the result after. Prefer artifact labels such as **Download for Mac** or **Open playground**.
- **Confirm once.** After an action, show its result in one place: the changed item, or one toast whose **Undo** reverses that exact change. Never also add a banner, badge and dialog for the same event. See [single toast slot](references/control-examples.md#bad-vs-good-single-toast-slot-and-editor-states).
- **Name side effects.** Recording, capture and sending never hide behind passive labels like **Quick Note**.
- **No dead clicks.** Every clickable-looking element acts, and every action has a visible result. Test clicks on the control itself, not only its text. See [label target controls](references/control-examples.md#bad-vs-good-label-target-controls).

Keep copy that identifies an item, explains a consequence or helps recovery. Cut hints that repeat the control. Distinguish empty, loading, saving, failed, completed and unknown states. Disable a temporarily unavailable action in place. For copy, use writing-guidelines and its `references/product-pages.md`.

## Choose the smallest surface

| When someone needs to…            | Give them…                                                                                                                                                                                                               |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Change one preference             | A labeled control beside its value. [Compact preferences](references/control-examples.md#compact-preferences-and-collection-entry-points)                                                                                |
| Work through a growing collection | A list with search and row actions that keeps query, scroll and focus on return. Never nest a fixed-height scroll box in a scrolling page. [Scrollable manager](references/control-examples.md#scrollable-manager)       |
| Act on several items              | Select all aligned with rows, partial state, and outcome choices beside the final action. [Bulk selection](references/control-examples.md#bulk-selection)                                                                |
| Scan or compare content           | The matching passage or a representative sample, linked to the real item. [Result with evidence](references/control-examples.md#result-with-evidence), [linked previews](references/control-examples.md#linked-previews) |
| Trust what is on screen           | Quiet refresh on tab return, per-source freshness and retry, unknown shown as unknown. [Fresh data](references/control-examples.md#bad-vs-good-fresh-data-and-unknown-readings)                                          |
| Edit a visible value              | The value as its own trigger, secondary actions under **More**. [In-place editing](references/control-examples.md#bad-vs-good-in-place-editing)                                                                          |
| Add an account                    | Connected accounts alone with a `+` that opens an inline picker. [Connected accounts](references/control-examples.md#bad-vs-good-connected-accounts)                                                                     |
| Change a choice already made      | The chosen answer with a quiet way to reopen options. [Answered choices](references/control-examples.md#bad-vs-good-answered-choices)                                                                                    |
| Add to a record or take notes     | One capture field or one autosaving document at `16 px`. [Adding to a record](references/control-examples.md#bad-vs-good-adding-to-a-record), [notes editors](references/control-examples.md#bad-vs-good-notes-editors)  |
| Pick a window, region or language | A direct or searchable picker, never a raw code field. [Direct pickers](references/control-examples.md#bad-vs-good-direct-pickers)                                                                                       |
| Remove a record                   | `Delete` with Undo when restorable, a one-line confirm only when not. [Reversible deletion](references/control-examples.md#bad-vs-good-reversible-deletion)                                                              |

Let independent setup steps run in any order. Use the provider or OS flow for consent, then resume the task.

**Dialogs** get one job, one line of supporting copy (about 10 to 12 words), and one primary button or one footer row with a quiet action left and a solid action right. No status banners, stacked full-width buttons or forms for other tasks. See [status modals](references/control-examples.md#bad-vs-good-closed-beta-and-status-modals).

## Panels and layout

- **Navigation vs assistant.** In a workspace, keep destinations in a collapsible left sidebar. A contextual AI or detail panel opens directly from one stable top-right icon, never through a menu. While closed, content uses the full width with no blank rail. While open, the panel sits flush against the edge with no gutter or floating gap. Closing restores focus to the trigger and keeps the draft and selection. On phones the panel becomes a bottom sheet. See [touch sizes and phone sheets](references/control-examples.md#bad-vs-good-touch-sizes-and-phone-sheets).
- **No broken layout.** Check sticky elements, hidden panels and collapsed rails at short and tall heights. A full-height sticky wrapper can strand a preview far below its heading, so use a content-sized sticky block. Top-align split heroes, give tabbed stages a stable `min-height` and keep tab panels mounted with `hidden`. See [tabbed hero stage](references/control-examples.md#bad-vs-good-tabbed-hero-stage-and-dark-mode-theme-sync).
- **Tight rhythm.** Use the spacing token scale, not large vertical gaps between related blocks. Keep a heading beside the thing it introduces.
- **Split panes.** Set a list and its open item flush with one left axis each. Mark selection with a neutral `--selected` fill and at most a `2px` leading bar on `aria-current` or `aria-selected`. See [selection and split panes](references/control-examples.md#bad-vs-good-selection-and-split-panes).
- **Toolbars.** One height and gap for peer controls, named buttons for frequent commands, [visible nouns beside counts](references/control-examples.md#bad-vs-good-compact-count-triggers), tab strips on one scrolling line at `390 px`, no `H1` repeating the active tab. See [view headings and toolbars](references/control-examples.md#bad-vs-good-view-headings-and-toolbars) and [desktop detail headers](references/control-examples.md#bad-vs-good-desktop-detail-headers).
- **Composers.** Dock dictation, attachment, mode and send inside the input's single border. See [embedded input actions](references/control-examples.md#bad-vs-good-embedded-input-and-composer-actions).

See [control examples](references/control-examples.md) for menus, consent notes, saved links, hover previews, calendars, floating docks and streaming activity.

## Visual language

Read the design document and shipping screens first. For a new product, start from audience, task and real content. When a change is accepted, update `DESIGN.md` (per `design-md` when installed). Keep product-specific placements and brand choices there.

- **Say it once.** Show a logo or product name once per view, not in the header, panel title and empty state. Let a recognized mark carry provider meaning without a caption that repeats it.
- **Icons need names.** Icon-only buttons get an `aria-label` and a tooltip. Name providers when people must choose between them.
- **No decoration.** No decorative pills, accent bars, pulsing kickers, glows or text-only card grids. The [auditor rules](#rules) list each with its replacement. See [alerts and callouts](references/control-examples.md#bad-vs-good-alerts-callouts-and-status-blocks).
- **Legible contrast.** Text at 4.5:1 and control boundaries at 3:1 in every theme. Send and primary actions use the brand color with legible foreground on the first paint after a theme switch, not only after reload. Drive theme with CSS (`data-theme`, `.dark`, `color-scheme`), not React-only state. Check focus rings and checked and mixed marks on the rendered surface. Pair status colors with a symbol or text.
- **Type.** One UI sans and one mono on a 5 to 6 step scale, `13 px` minimum. Size type by role so peer views share one title size.
- **Integrations.** Use verified official SVGs in their real colors, chosen from the integration, not an email domain. Comparison tables and charts follow [comparison matrix and cost chart](references/control-examples.md#bad-vs-good-comparison-matrix-and-cost-chart).
- **References are interaction evidence.** Borrow how a reference behaves, never its branding, colors or copy.

Use motion only to explain a transition or show progress, such as [placing a new item](references/control-examples.md#bad-vs-good-placing-a-new-item).

## UI engineering hygiene

- `tabular-nums` for numbers, `text-wrap: balance` on headings, and `min-w-0` on truncating flex children.
- Model multi-phase editors as one discriminated union in a reducer. See [editor states](references/control-examples.md#bad-vs-good-single-toast-slot-and-editor-states).
- Never block paste. Set `spellCheck={false}` on emails and codes. See [OTP codes](references/control-examples.md#bad-vs-good-otp-verification-codes).
- Transition color, opacity and transform by name, never layout properties or `all`.
- Put `position: relative` on scroll wrappers holding `sr-only` text, and `overscroll-behavior: contain` in modals and sheets.
- Mark decorative SVGs `aria-hidden`, size `<img>` elements, use `translate="no"` on names and code, and format with `Intl`.
- Keep one DOM node per control through its states so focus stays put. Keep keyboard focus visible. Remove inactive controls from the tab order.
- Guard Enter during IME composition per `modern-web-guidance`. See [keyboard handlers](references/control-examples.md#bad-vs-good-keyboard-handlers-and-client-search).
- One control-height token that reaches 44 px on coarse pointers, and 16 px input text.

## Verify the journey

1. Test with linked sample records, long labels, crowded lists and empty states. Show actual captures, label recreations and state what remains unverified.
2. Exercise the primary action, its failure and recovery with keyboard, pointer and touch. Check focus after dismissal, selection after Back, and draft after a panel closes.
3. Check light and dark on each platform at supported sizes (web at `1365 px`, `390 px` and `320 px`), including the first paint after switching themes. Use the capture matrix in `frontend-testing-debugging` and [narrow rails](references/control-examples.md#bad-vs-good-narrow-rails-and-translated-labels).
4. Look for blank rails, stranded sticky blocks, gray leaks, overlays that blend into cards, content off the pane axis and toasts over rows.
5. Demonstrate a useful result. Aim at the live control, verify the change and hold long enough to read it. Hide the idle cursor. Skip clicks that only tour tabs.

## Static UI-slop audit

Run the zero-dependency auditor (Node 18.3+) before visual QA:

```sh
node scripts/audit-ui-slop.mjs <dir-or-file...> [--json] [--rule <id[,id...]>] [--include-tests] [--fail-on <fix|review>] [--help]
```

- Skips `node_modules`, build output, minified assets and tests (`--include-tests` scans tests).
- Comments are masked. Add `ui-slop-ignore` or `ui-slop-ignore <rule-id>` on the finding's line or the line above for intentional exceptions.
- Exit `1` means findings at or above `--fail-on` (default `review`), `0` none at that threshold, `2` usage error. `--fail-on fix` passes CI on review-only findings.

### Rules

| Rule                      | Level        | Flags                                                                                                                 | Allowed                                                                        | Replacement                                                           |
| ------------------------- | ------------ | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| `rounded-accent-border`   | fix          | Rounded box with a thick or colored left border, or colored `>= 3px` top border                                       | Split buttons, triangles, neutral, tab, nav and tooltip top borders            | Uniform `1px` tinted border and leading icon                          |
| `left-accent-bar`         | fix / review | Colored or `>= 2px` left borders, pseudo bars, inset shadows, gradient or SVG edge stripes                            | `1px` dividers, neutral blockquotes, rails up to `3px` on selected states      | Top divider, `1px` inset box or indentation                           |
| `pulsing-kicker-badge`    | review       | Pinging badge dots and styled uppercase eyebrows                                                                      | Static status indicators                                                       | Steady dot, real meter or direct headline                             |
| `gradient-text`           | review       | Gradient `background-clip: text`                                                                                      | Solid ink                                                                      | Solid foreground                                                      |
| `sticky-viewport-gap`     | review       | Full-height sticky block that centers its contents                                                                    | Content-sized sticky blocks                                                    | Content-sized sticky with a top offset                                |
| `ambient-gradient-blob`   | review       | Large blurred positioned or colored orbs                                                                              | Blurred media, unpositioned blurs                                              | Whitespace and surface contrast                                       |
| `heavy-glass-panel`       | review       | Static heavy backdrop blur or translucent blurred cards                                                               | Sticky headers, docks, tab bars, scrims                                        | Solid surface token                                                   |
| `neon-glow-shadow`        | review       | Colored outer glows at `>= 0.25` alpha                                                                                | Neutral shadows, focus rings, faint highlights                                 | `1px` accent border and neutral shadow                                |
| `emoji-as-ui-icon`        | review       | Decorative emoji in headings, controls, badges and nav labels                                                         | Emoji as content in body text and cells                                        | SVG icon with `aria-hidden` or plain text                             |
| `hover-scale-card`        | review       | Cards that scale `>= 1.04` on hover                                                                                   | Images, buttons, icons, avatars, `active:scale-*`                              | Border or background transition                                       |
| `transition-all`          | fix          | `transition: all` and `transition-all`                                                                                | Named properties                                                               | Explicit property list                                                |
| `header-legal-link`       | fix          | Privacy, terms or cookie links in a header or top nav                                                                 | Footer, settings, aside                                                        | Move to `<footer>`                                                    |
| `decorative-brand-pill`   | review       | Dot eyebrow pills above headings and static brand pills beside header logos                                           | Interactive triggers, status pills, pills in lists, tables and dialogs         | Plain heading or clean logo lockup                                    |
| `text-only-feature-grid`  | review       | Multi-column bordered card grids with only heading and body text                                                      | Cards with icons, images, readouts or controls                                 | One live product surface or a table                                   |
| `unaligned-inline-icon`   | review       | Horizontal icon plus text controls without center alignment (verify library triggers with `qa.assertInlineAlignment`) | Column stacks, icon-only controls, multi-line cards                            | `items-center`                                                        |
| `detached-account-logout` | review       | Dead avatars in header, aside or nav and detached icon-only logout buttons                                            | Menu-trigger avatars, labeled **Sign out**                                     | Avatar menu with identity and **Sign out**                            |
| `crowded-row-actions`     | review       | Rows with two labeled buttons, three buttons, or two non-icon buttons and a link                                               | Decision pairs, full-row triggers, hidden actions, up to two named icons       | [Row actions](references/control-examples.md#bad-vs-good-row-actions) |
| `tight-label-box`         | review       | Fixed narrow rails or controls with visible labels, unwrapped labeled button rows, multi-column date grids            | Icon-only, short codes, rows that wrap, stack or scroll, mobile 1-column grids | Room for translations, wrapping rows                                  |
| `layout-containment-trap` | review       | Layout or paint containment, or a blur, transform or filter above a fixed descendant                                   | `contain: none`, `size`, `inline-size`, `style`, `::before` blur layers        | Remove containment, `overflow-x: clip`, `::before` blur               |

### Acting on findings

1. Apply `fix` findings with the emitted snippet and your theme tokens.
2. For `review` findings, read the surrounding component, then simplify or mark the exception with `ui-slop-ignore <rule-id>`.
3. Re-run the auditor, then [verify the journey](#verify-the-journey).
