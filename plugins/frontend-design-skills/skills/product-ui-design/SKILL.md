---
name: product-ui-design
description: This skill should be used when the user asks to "polish the UI", "improve product UX", "design app controls", "reduce friction", "review my UI", "check accessibility", "audit design", "create design rules", "art direction", or "a visual redesign". Design and review usable, lively product interfaces and landing pages.
---

# Product UI design

## Start with the journey

Walk the shortest real path to the user's result, including Back, interruptions and one failure. Ask what each visible control lets the user decide, and delete controls for work the app can do itself during connection, save or sync. See [account controls and background work](references/control-examples.md#account-identity-and-action).

Carry place, selection, focus and draft through sign-in, navigation, panels and retries. Retry temporary failures without asking. Otherwise name the cause, never a bare `3 failed`, and the message holds the button that fixes it, such as **Reconnect** or **Sign in**, never just **Dismiss** or directions to another page. See [notices that carry their fix](references/control-examples.md#bad-vs-good-notices-that-carry-their-fix). Keep progress visible until the destination renders. See [resume after sign-in](references/control-examples.md#resume-after-sign-in) and [save and retry](references/control-examples.md#save-and-retry).

**The row is the control.** At rest a list row is one line of facts: mark or time, title, then the [owner or date](references/control-examples.md#bad-vs-good-row-metadata). Clicking the title opens the item, where every other action lives. The one frequent shortcut takes the time's or date's place on hover and keyboard focus, so nothing moves, and shows by itself when its moment comes, such as **Join** just before a call. In a wide list keep facts and shortcut beside the title, never across empty space. A checkmark means complete. See [row actions](references/control-examples.md#bad-vs-good-row-actions).

**Trim before you add.** Look first for a sentence or a duplicate settings screen to remove, and put the choice most people came for at the top. Stop before a screen turns bare: marks and short facts, such as a plan type, stay. See [a card that explains itself](references/control-examples.md#bad-vs-good-a-card-that-explains-itself).

**Let the app act.** Before adding a button, ask whether the app can do it by itself (paste a link and it joins, drop a file and it uploads, an update installs while idle), then whether the item's own page already holds it.

## One intent, one control

- **One route per outcome.** Keep one primary action per task. If **Use another account** already opens sign-in, remove the duplicate login button. A gated beta, for example, can enroll accounts inside sign-in instead of adding a **Request access** or waitlist button.
- **Label the next result.** Name the action, including side effects like recording or sending. Test both directions of a toggle. Keep its accessible name stable with `aria-pressed`, or use explicit commands such as **Mute** and **Unmute**.
- **Confirm once.** Show the changed item or a single confirmation. **Undo** must reverse that exact change. See [single toast slot](references/control-examples.md#bad-vs-good-single-toast-slot-and-editor-states).
- **Hit targets.** Click both the checkbox and its label. Each must toggle it exactly once. See [label target controls](references/control-examples.md#bad-vs-good-label-target-controls).
- **Consistency.** Share one component where web, extension and native shells show the same view. Verify the shipped name, logo, copy and state on each.

**Show only what changes a decision.** Keep only what identifies an item, helps recovery, or names what an irreversible step deletes, sends or charges. An app screen holds labels, state and actions, never disclaimers, cautions, privacy reminders, limits, advice or how a feature works. Those go in the docs. Versions, IDs, sync logs and queue counts belong in About or an admin page, so an update button says **Update**. Endpoints, models and other expert options go under **Advanced** or to admins. See [details and boxes](references/control-examples.md#bad-vs-good-details-and-boxes-nobody-needs). Propagate changes to every affected view. Never show a missing or delayed value as zero. For copy, use writing-guidelines and its `references/product-pages.md`.

## Choose the smallest surface

| When someone needs to…                 | Give them…                                                                                                                                                                                                               |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Change one preference                  | A labeled control beside its value. [Compact preferences](references/control-examples.md#compact-preferences-and-collection-entry-points)                                                                                |
| Work through a growing collection      | A list with search and row actions that keeps query, scroll and focus on return. Never nest a fixed-height scroll box in a scrolling page. [Scrollable manager](references/control-examples.md#scrollable-manager)       |
| Act on several items                   | Select all aligned with rows, partial state, and outcome choices beside the final action. [Bulk selection](references/control-examples.md#bulk-selection)                                                                |
| Scan or compare content                | The matching passage or a representative sample, linked to the real item. [Result with evidence](references/control-examples.md#result-with-evidence), [linked previews](references/control-examples.md#linked-previews) |
| Trust what is on screen                | Quiet refresh, per-source freshness and retry, and unknown, delayed and zero told apart. [Fresh data](references/control-examples.md#bad-vs-good-fresh-data-and-unknown-readings)                                        |
| Edit a visible value                   | The value as its own trigger, secondary actions under **More**. [In-place editing](references/control-examples.md#bad-vs-good-in-place-editing)                                                                          |
| Add an account                         | Connected accounts alone with a `+` that opens an inline picker. [Connected accounts](references/control-examples.md#bad-vs-good-connected-accounts)                                                                     |
| Change a choice already made           | The chosen answer with a quiet way to reopen options. [Answered choices](references/control-examples.md#bad-vs-good-answered-choices)                                                                                    |
| Add to a record or take notes          | One capture field or one autosaving document. [Adding to a record](references/control-examples.md#bad-vs-good-adding-to-a-record), [notes editors](references/control-examples.md#bad-vs-good-notes-editors)             |
| Pick a window, region or language      | A direct or searchable picker, never a raw code field. [Direct pickers](references/control-examples.md#bad-vs-good-direct-pickers)                                                                                       |
| Reach settings or sign out             | An avatar menu of one-line rows with no name, email, version or captions. [User menu](references/control-examples.md#bad-vs-good-sidebar-and-topbar-user-menu)                                                           |
| Land on home with nothing open         | One box that starts the main task, then at most two short lists of what comes next, never "Select an item". [Landing views](references/control-examples.md#bad-vs-good-landing-views-and-empty-panes)                    |
| Connect or install another app         | Its logo and one button that does the setup, with manual steps folded away.                                                                                                                                              |
| Choose a look, such as a theme         | Small live pictures of each choice, the current one marked.                                                                                                                                                              |
| Begin on an empty or signed-out screen | At most one short line, then the next real actions as buttons, naming the item in progress.                                                                                                                              |
| Read a screenshot or attachment        | A full-size viewer with zoom, opened on click.                                                                                                                                                                           |
| Remove a record                        | A small confirm beside the control, even for a `×` on a row. [Removing an item](references/control-examples.md#bad-vs-good-removing-an-item)                                                                             |

Let independent setup steps run in any order, and resume the task after provider or OS consent.

**Dialogs** get one job, one short line of supporting copy, and one primary button beside any quiet hairline button in the same row. No status banners, stacked full-width buttons or forms for other tasks. See [status modals](references/control-examples.md#bad-vs-good-closed-beta-and-status-modals).

## Panels and layout

- **Stable panel triggers.** Keep a frequent panel toggle in place. A docked panel meets the edge when open and gives back its width when closed. Restore focus, draft and selection. For example, a workspace can keep destinations in a collapsible left sidebar, open its AI panel from a top-right icon, and raise that panel as a phone bottom sheet. See [touch sizes and phone sheets](references/control-examples.md#bad-vs-good-touch-sizes-and-phone-sheets).
- **Sticky previews.** Check the gap from heading to preview at short and tall heights. Size sticky blocks to their contents and prevent tab changes from shifting controls. See [tabbed hero stage](references/control-examples.md#bad-vs-good-tabbed-hero-stage-and-dark-mode-theme-sync).
- **Boxes fit their contents.** Group with a small heading and spacing first. Add a border only for something people fill in, drag or open as one thing, and size it to what it holds.
- **Split panes.** Put a [draggable divider](references/control-examples.md#draggable-pane-divider) between side-by-side panes. Align each pane to one left edge. Keep owner colors on hover and selection. Active rows must look distinct from disabled rows. See [selection and split panes](references/control-examples.md#bad-vs-good-selection-and-split-panes).
- **Scroll bars and long names.** Scroll bars are [thin and hidden at rest](references/control-examples.md#bad-vs-good-scroll-bars). A truncated name shows in full on [hover and keyboard focus](references/control-examples.md#bad-vs-good-hover-previews).
- **Toolbars.** One height and gap for peer controls, named buttons for frequent commands, [visible nouns beside counts](references/control-examples.md#bad-vs-good-compact-count-triggers), tab strips that scroll on one line on phones, no `H1` repeating the active tab. See [view headings and toolbars](references/control-examples.md#bad-vs-good-view-headings-and-toolbars) and [desktop detail headers](references/control-examples.md#bad-vs-good-desktop-detail-headers).
- **Composers.** Dock dictation, attachment, mode and send inside the input's single border. See [embedded input actions](references/control-examples.md#bad-vs-good-embedded-input-and-composer-actions).

See [control examples](references/control-examples.md) for consent notes, saved links, calendars, floating docks and streaming activity.

## Visual language

Read the design document and shipping screens first, or for a new product start from audience, task and real content. Record accepted choices in `DESIGN.md` (per `design-md` when installed).

- **Alive, not bare.** Replace generated-looking decoration with something real: the product's own UI, profile photos, file and link type icons, chips or a live number. A plain gray screen of text fails too.
- **Color with a job.** Fill the main action with the brand accent, never default black. Dark neutral ink belongs only to terminal panels and the active controls attached to them. Keep status colors vivid, never mixed with the text color, and define them once as light and dark tokens shared by every app. Tell people, dates, links and kinds apart with colored chips and icons. Row actions stay monochrome.
- **Glass and light.** Use visible glass on surfaces that content passes behind: docks, pinned bars, composers, menus. Keep it to one layer, with an opaque fallback under reduced transparency. A soft glow on a highlighted card or a new item and a gradient stage behind a demo are welcome. Invert stage and window contrast so each product window lifts off its backdrop (light windows on a deep brand-lit stage, dark windows on a pale contrasting stage). Skip hover glows and gradients on small badges.
- **Motion.** In the app, animate what changed: a finished todo strikes through before the next slides up, a [new item moves into place](references/control-examples.md#bad-vs-good-placing-a-new-item), a panel grows from its trigger. Landing demos, setup guides and brand marks may move on their own: loop at a readable pace, rest on the finished frame for SSR and reduced motion, pause offscreen or while held (clock and inner loops alike), offer a **Pause** toggle when auto-playing, and reveal staggered controls on keyboard focus. See [landing chapters and guided setup stages](references/control-examples.md#bad-vs-good-landing-chapters-and-guided-setup-stages). No blinking dots or text that only flies in.
- **Compact.** Spend space on content: small headings, modest radii, side by side on wide screens, no empty reserved columns.
- **Say it once.** Show a logo, title or action once per view. A recognized mark carries provider meaning without a caption that repeats it.
- **Icons need names.** Icon-only buttons get an `aria-label` and a tooltip. Show a label when the icon alone hides the meaning. Use one icon per concept and the product's own logo in color from the project's shared brand SVGs, legible on light and dark, never a hand-drawn outline or its parent company's mark. Check current product names per `writing-guidelines/references/product-pages.md`.
- **No edge stripes.** Never decorate a card, modal, menu or button with a colored line on its left side. Only the selected row of a list may carry a thin bar. See [alerts and callouts](references/control-examples.md#bad-vs-good-alerts-callouts-and-status-blocks).
- **Legible contrast.** Text at 4.5:1 and control boundaries at 3:1 in every theme. Primary actions keep a legible foreground on the first paint after a theme switch. If white falls short on the accent, deepen the accent before turning to black content. Inspect focus rings and checked and mixed marks on the actual surface. Pair status colors with a symbol or text.
- **Type.** Few sizes, assigned by role, so peer views share one title size. Body text follows the platform, `14px` on the web and `13px` on Mac, and only short labels and trailing times go smaller.
- **Charts.** Label sparse points directly and drop a legend that repeats those labels. Leave room for labels at the axis limits. See [comparison matrix and cost chart](references/control-examples.md#bad-vs-good-comparison-matrix-and-cost-chart).
- **References are interaction evidence.** Borrow how a reference behaves, never its branding, colors or copy.
- **New looks.** Render two or three real directions with believable content before building one. A landing page opens on the working product in motion, one short benefit headline and one action. For feature overviews and multi-step setup guides, prefer one contrasting lit stage beside a hairline chapter or step rail over static bento grids, side-by-side setup cards with icon chips or numbered circles, or nested boxes. See [landing chapters and guided setup stages](references/control-examples.md#bad-vs-good-landing-chapters-and-guided-setup-stages). For docs and catalog subpages, see [tool switchers and docs subpages](references/control-examples.md#bad-vs-good-tool-switchers-and-docs-subpages). Skip stock hero kits, invented mock UI, stat blocks and enterprise phrasing.

## UI engineering hygiene

- `tabular-nums` for numbers and `min-w-0` on truncating flex children.
- Show the result of a quick answer at once and save in the background. Bring the item back with a note if the save fails, and ignore a second press that lands on the next item.
- Keep saving, failure and completion mutually exclusive. See [editor states](references/control-examples.md#bad-vs-good-single-toast-slot-and-editor-states).
- Never block paste. Set `spellCheck={false}` on emails and codes. See [OTP codes](references/control-examples.md#bad-vs-good-otp-verification-codes).
- Transition color, opacity and transform by name, never layout properties or `all`.
- Put `position: relative` on scroll wrappers holding `sr-only` text, and `overscroll-behavior: contain` in modals and sheets.
- Mark decorative SVGs `aria-hidden`, size `<img>` elements and format with `Intl`.
- Keep one DOM node per control through its states so visible focus stays put, and drop inactive controls from the tab order.
- Guard Enter during IME composition per `modern-web-guidance`, ignore `Alt`, `Ctrl` and `Meta` in arrow-key tab handlers, and keep `aria-label` off `<code>` elements. See [keyboard handlers](references/control-examples.md#bad-vs-good-keyboard-handlers-and-client-search).
- Give touch targets at least 44 px under `any-pointer: coarse` and keep phone input text at 16 px so browsers do not zoom. See [touch sizes](references/control-examples.md#bad-vs-good-touch-sizes-and-phone-sheets).

## Verify the journey

1. Look at the capture before the code. In a few seconds, name the main action, match every button to its item, and point at any button, box or line that could go. If any of that takes a second look, redesign instead of polishing.
2. Test with linked sample records that produce realistic outcomes, plus long labels, crowded lists and empty states. Show actual captures, label recreations and state what remains unverified.
3. Exercise success, failure and recovery with keyboard, pointer and touch. For every error a person can settle, press its button and count the steps to the fix. One is right. Repeat it from each surface that starts the action, since a list, a detail view and a native app often show the same failure differently or not at all. A drag must not also trigger a click. Check focus after dismissal, selection after Back, and draft after a panel closes.
4. Check light and dark on each platform at supported sizes, including the first paint after a theme switch. Use the capture matrix in `frontend-testing-debugging` and [narrow rails](references/control-examples.md#bad-vs-good-narrow-rails-and-translated-labels).
5. Show before and after captures of every UI change unasked, at the same viewport and state. Check for clipped labels, stuck hover states and overlays blocking controls.
6. Demonstrate a useful result. Aim at the live control, hold on the change long enough to read it, hide the idle cursor and skip clicks that only tour tabs.

## Static UI-slop audit

Run the zero-dependency auditor (Node 18.3+) before visual QA:

```sh
node scripts/audit-ui-slop.mjs <dir-or-file...> [--json] [--rule <id[,id...]>] [--include-tests] [--fail-on <fix|review>] [--help]
```

- Skips dependencies, build output and minified assets. Use `--include-tests` to scan tests.
- Comments are masked. Add `ui-slop-ignore` or `ui-slop-ignore <rule-id>` on the finding's line or the line above for intentional exceptions.
- `dead-end-notice` and `wordy-helper-text` read static JSX and HTML text only. Read messages that come from a server, and native Swift or Kotlin views, yourself.
- `text-only-feature-grid` flags text-only cards only, so visual review still checks static decorative icon or bento grids against **New looks**.
- Exit `1` means findings at or above `--fail-on` (default `review`), `0` none at that threshold, `2` usage error. `--fail-on fix` passes CI on review-only findings.

### Rules

| Rule                      | Level        | Flags                                                                                                                 | Allowed                                                                        | Replacement                                                           |
| ------------------------- | ------------ | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| `rounded-accent-border`   | fix          | Rounded box with a thick or colored left border, or colored `>= 3px` top border                                       | Split buttons, triangles, neutral, tab, nav and tooltip top borders            | Uniform `1px` tinted border and leading icon                          |
| `left-accent-bar`         | fix / review | Colored or `>= 2px` left borders, pseudo bars, inset shadows, gradient or SVG edge stripes                            | `1px` dividers, neutral blockquotes, rails up to `3px` on selected states      | Top divider, `1px` inset box or indentation                           |
| `pulsing-kicker-badge`    | review       | Pinging badge dots, styled uppercase eyebrows, and plain muted eyebrows right above `<h1>`                            | Static status indicators, breadcrumbs, dates, counts                           | Steady dot, real meter or direct headline                             |
| `gradient-text`           | review       | Gradient `background-clip: text`                                                                                      | Solid ink                                                                      | Solid foreground                                                      |
| `sticky-viewport-gap`     | review       | Full-height sticky block that centers its contents                                                                    | Content-sized sticky blocks                                                    | Content-sized sticky with a top offset                                |
| `ambient-gradient-blob`   | review       | Large blurred positioned or colored orbs                                                                              | Blurred media, unpositioned blurs, gradient stages                             | Real product visual on a soft gradient stage                          |
| `heavy-glass-panel`       | review       | Heavy backdrop blur on a content card in the page flow                                                                | Floating, sticky and overlay surfaces: bars, docks, menus, composers, toasts   | Glass on the bar that floats, solid cards below it                    |
| `emoji-as-ui-icon`        | review       | Decorative emoji in headings, controls, badges and nav labels                                                         | Emoji as content in body text and cells                                        | SVG icon with `aria-hidden` or plain text                             |
| `hover-scale-card`        | review       | Cards that scale `>= 1.04` on hover                                                                                   | Images, buttons, icons, avatars, `active:scale-*`                              | Border or background transition                                       |
| `transition-all`          | fix          | `transition: all` and `transition-all`                                                                                | Named properties                                                               | Explicit property list                                                |
| `header-legal-link`       | fix          | Privacy, terms or cookie links in a header or top nav                                                                 | Footer, settings, aside                                                        | Move to `<footer>`                                                    |
| `decorative-brand-pill`   | review       | Dot eyebrow pills, static brand pills beside header logos, and 3+ text-only rounded pill rosters                      | Interactive triggers, status pills, pills in lists, tables and dialogs         | Plain heading, clean logo lockup, or full-color brand logos           |
| `text-only-feature-grid`  | review       | Multi-column bordered card grids with only heading and body text                                                      | Cards with icons, images, readouts or controls                                 | One live product surface or a table                                   |
| `unaligned-inline-icon`   | review       | Horizontal icon plus text controls without center alignment (verify library triggers with `qa.assertInlineAlignment`) | Column stacks, icon-only controls, multi-line cards                            | `items-center`                                                        |
| `flex-icon-shrink`        | review       | Horizontal flex icon plus text controls with `nowrap` or in multi-column grids, where the icon can shrink             | Controls whose icon sets `shrink-0`, `flex-none` or `flex: 0 0 auto`           | `shrink-0` or `flex: 0 0 auto` on the icon, wrapping label            |
| `detached-account-logout` | review       | Dead avatars in header, aside or nav and detached icon-only logout buttons                                            | Menu-trigger avatars, labeled **Sign out**                                     | Avatar menu with **Settings** and **Sign out**                        |
| `dead-end-notice`         | review       | Alerts that say reconnect, sign in again or allow access but only close                                               | Notices that hold or receive an action                                         | The fixing action beside a small close mark                           |
| `wordy-helper-text`       | review       | More than 20 words of helper text under a heading beside its control                                                  | Articles, alerts, one short line, link-only blocks                             | One short line, or none                                               |
| `crowded-row-actions`     | review       | Rows with two labeled buttons, three buttons, or two non-icon buttons and a link                                      | Decision pairs, full-row triggers, hidden actions, up to two named icons       | [Row actions](references/control-examples.md#bad-vs-good-row-actions) |
| `tight-label-box`         | review       | Fixed narrow rails or controls, 3 unwrapped labeled buttons, multi-column date grids, wide CSS grids, mobile `nowrap` | Icon-only, short codes, wrapping, stacking or scrolling rows, ellipsis labels  | Room for translations, wrapping rows, responsive columns              |
| `version-in-copy`         | review       | `Update to 2.4.1` and `Version {version} is ready`                                                                    | The version itself on About and changelog pages                                | **Update**                                                            |
| `layout-containment-trap` | review       | Layout or paint containment, or a blur, transform or filter above a fixed descendant                                  | `contain: none`, `size`, `inline-size`, `style`, `::before` blur layers        | Remove containment, `overflow-x: clip`, `::before` blur               |
| `double-focus-line`       | review       | A bordered control whose focus ring or outline has a gap, so two lines show                                           | Borderless controls, `ring-inset`, zero offset                                 | One 2px outline directly on the border                                |

### Acting on findings

Apply `fix` findings with the emitted snippet and your theme tokens. For `review` findings, read the component, then simplify or mark the exception with `ui-slop-ignore <rule-id>`. Re-run the auditor, then [verify the journey](#verify-the-journey).
