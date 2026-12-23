---
name: product-ui-design
description: This skill should be used when the user asks to "polish the UI", "improve product UX", "design app controls", "reduce friction", "review my UI", "check accessibility", "audit design", or "create design rules". Design and review usable, distinctive product interfaces for new or existing apps.
---

# Product UI design

## Delete first

Before adding or restyling anything, go through the screen and delete, in this order:

1. **Words.** Remove every line a person does not need to press the right control. Follow `writing-guidelines` and its `references/interface-copy.md`.
2. **Controls.** Remove what the app can do itself while connecting, saving or syncing, and every second route to the same result. See [account controls and background work](references/control-examples.md#account-identity-and-action).
3. **Boxes and marks.** Group with a small heading and spacing. A border is for something people fill in, drag or open as one thing. See [details and boxes](references/control-examples.md#bad-vs-good-details-and-boxes-nobody-needs).
4. **Surfaces.** One place per job. Two settings screens, windows or menus for the same thing become one.

A setting that needs an explanation needs a better name, a better default or no setting. See [a card that explains itself](references/control-examples.md#bad-vs-good-a-card-that-explains-itself).

## Start with the journey

Walk the shortest real path to the result, including Back, interruptions and one failure. Place, selection, focus and draft survive sign-in, navigation, panels and retries. Keep progress visible until the destination renders. See [resume after sign-in](references/control-examples.md#resume-after-sign-in).

- **The most valuable step comes first.** Put the choice most people came for at the top, not below setup for experts.
- **Failures carry their fix.** Retry temporary ones without asking. Otherwise name the cause and put the fixing button, such as **Reconnect**, in the message. See [notices that carry their fix](references/control-examples.md#bad-vs-good-notices-that-carry-their-fix) and [save and retry](references/control-examples.md#save-and-retry).
- **The row is the control.** One line of facts: mark or time, title, then [owner or date](references/control-examples.md#bad-vs-good-row-metadata). The title opens the item, where other actions live. One frequent shortcut takes the date's place on hover and focus, so nothing moves. See [row actions](references/control-examples.md#bad-vs-good-row-actions).
- **Let the app act.** Paste a link and it joins, drop a file and it uploads, an update installs while idle. Use motion to show what changed, such as [placing a new item](references/control-examples.md#bad-vs-good-placing-a-new-item).

## One intent, one control

- **One primary action** per task. Sign-in itself enrolls people in a closed beta, so no **Request access** sits beside it.
- **Label the next result**, including side effects like recording or sending. Keep a toggle's accessible name stable with `aria-pressed`, or use explicit commands such as **Mute** and **Unmute**.
- **Confirm once.** Show the changed item or one confirmation, and make **Undo** reverse that exact change. See [single toast slot](references/control-examples.md#bad-vs-good-single-toast-slot-and-editor-states).
- **Labels are targets.** Clicking a checkbox or its label toggles it exactly once. See [label target controls](references/control-examples.md#bad-vs-good-label-target-controls).
- **Share one component** where web, extension and native shells show the same view, and check name, copy and state on each.
- **Never show a missing or late value as zero.** Expert options go under **Advanced**.

## Choose the smallest surface

| When someone needs to… | Give them… |
| --- | --- |
| Change one preference | A name beside its control. [Compact preferences](references/control-examples.md#compact-preferences-and-collection-entry-points) |
| Work through a growing collection | Search and row actions that keep query, scroll and focus. [Scrollable manager](references/control-examples.md#scrollable-manager) |
| Act on several items | Select all aligned with rows, and a partial state. [Bulk selection](references/control-examples.md#bulk-selection) |
| Scan or compare content | The matching passage, linked to the item. [Result with evidence](references/control-examples.md#result-with-evidence), [linked previews](references/control-examples.md#linked-previews) |
| Trust what is on screen | Quiet refresh, with unknown, late and zero told apart. [Fresh data](references/control-examples.md#bad-vs-good-fresh-data-and-unknown-readings) |
| Edit a visible value | The value as its own trigger. [In-place editing](references/control-examples.md#bad-vs-good-in-place-editing) |
| Add an account | Connected accounts and a `+`. [Connected accounts](references/control-examples.md#bad-vs-good-connected-accounts) |
| Change a choice already made | The answer, with a quiet way to reopen it. [Answered choices](references/control-examples.md#bad-vs-good-answered-choices) |
| Add to a record or take notes | One capture field or one autosaving document. [Adding to a record](references/control-examples.md#bad-vs-good-adding-to-a-record), [notes editors](references/control-examples.md#bad-vs-good-notes-editors) |
| Pick a window, region or language | A searchable picker, never a code field. [Direct pickers](references/control-examples.md#bad-vs-good-direct-pickers) |
| Reach settings or sign out | An avatar menu of one-line rows. [User menu](references/control-examples.md#bad-vs-good-sidebar-and-topbar-user-menu) |
| Start on home or an empty screen | One box or button for the main task, then at most two short lists. [Landing views](references/control-examples.md#bad-vs-good-landing-views-and-empty-panes) |
| Connect or install another app | Its logo and one button, manual steps folded away |
| Choose a look | Small live pictures, the current one marked |
| Read a screenshot or attachment | A full-size viewer with zoom |
| Remove a record | `Delete` with Undo, a one-line confirm only when it cannot be restored. [Reversible deletion](references/control-examples.md#bad-vs-good-reversible-deletion) |

Independent setup steps run in any order. **Dialogs** hold one job, at most one line and one primary button beside a quiet one. See [status modals](references/control-examples.md#bad-vs-good-closed-beta-and-status-modals).

## Panels and layout

- **Panels.** The toggle stays in place. A docked panel meets the edge and gives its width back when closed, and becomes a [phone sheet](references/control-examples.md#bad-vs-good-touch-sizes-and-phone-sheets).
- **Split panes.** A [draggable divider](references/control-examples.md#draggable-pane-divider), one left edge per pane, and active rows that differ from disabled ones. See [selection and split panes](references/control-examples.md#bad-vs-good-selection-and-split-panes).
- **Scrolling and long names.** Scroll bars are [thin and hidden at rest](references/control-examples.md#bad-vs-good-scroll-bars), a list never scrolls inside a scrolling page, and a cut name shows in full on [hover and focus](references/control-examples.md#bad-vs-good-hover-previews).
- **Toolbars.** One height and gap, [nouns beside counts](references/control-examples.md#bad-vs-good-compact-count-triggers), tabs that scroll on one line on phones, and no `H1` repeating the active tab. See [headings and toolbars](references/control-examples.md#bad-vs-good-view-headings-and-toolbars) and [detail headers](references/control-examples.md#bad-vs-good-desktop-detail-headers).
- **Composers.** Dictation, attachment, mode and send sit inside the input's single border. See [embedded input actions](references/control-examples.md#bad-vs-good-embedded-input-and-composer-actions).
- **Sticky blocks** are sized to their contents, and tab changes never shift controls. See [tabbed hero stage](references/control-examples.md#bad-vs-good-tabbed-hero-stage-and-dark-mode-theme-sync).

See [control examples](references/control-examples.md) for consent notes, saved links, calendars, floating docks and streaming activity.

## Visual language

Read the design document and shipping screens first, or start a new product from audience, task and real content. Record accepted choices in `DESIGN.md` (per `design-md` when installed).

- **Say it once.** One logo or product name per view, and no caption that repeats a known mark.
- **Icons need names.** Icon-only buttons get an `aria-label` and a tooltip. Use the provider's real logo.
- **Restraint.** No decorative pills or edge stripes. See [alerts and callouts](references/control-examples.md#bad-vs-good-alerts-callouts-and-status-blocks).
- **Contrast.** Text at 4.5:1 and control boundaries at 3:1 in every theme, also on the first paint after a theme switch. Pair status colors with a symbol or text, and check focus rings and checked marks on the real surface.
- **Type.** Few sizes, assigned by role. Text people read or press is at least `14px`, and only short labels and trailing times drop to `13px`.
- **Charts.** Label points directly, drop the repeated legend and leave room at the axis limits. See [comparison matrix and cost chart](references/control-examples.md#bad-vs-good-comparison-matrix-and-cost-chart).
- **References** show behavior to borrow, never branding, colors or copy.

## UI engineering hygiene

- `tabular-nums` for numbers and `min-w-0` on truncating flex children.
- Keep saving, failure and completion mutually exclusive. See [editor states](references/control-examples.md#bad-vs-good-single-toast-slot-and-editor-states).
- Never block paste. Set `spellCheck={false}` on emails and codes. See [OTP codes](references/control-examples.md#bad-vs-good-otp-verification-codes).
- Transition color, opacity and transform by name, never layout properties or `all`.
- Put `position: relative` on scroll wrappers holding `sr-only` text, and `overscroll-behavior: contain` in modals and sheets.
- Mark decorative SVGs `aria-hidden`, size `<img>` elements and format with `Intl`.
- Keep one DOM node per control through its states so visible focus stays put, and drop inactive controls from the tab order.
- Guard Enter during IME composition per `modern-web-guidance`. See [keyboard handlers](references/control-examples.md#bad-vs-good-keyboard-handlers-and-client-search).
- Give touch targets at least 44 px and keep phone input text at 16 px so browsers do not zoom.

## Verify the journey

1. **Look at the capture before the code.** In a few seconds, name the main action, match every button to its item and point at any word, button or box that could go. If one could, delete it and look again.
2. Test long labels, crowded lists, empty states and linked sample records that produce realistic outcomes. Label recreations and say what remains unverified.
3. Exercise success, failure and recovery with keyboard, pointer and touch, from each surface that starts the action. Press the button on every error a person can settle, and count the steps to the fix. One is right.
4. Check focus after dismissal, selection after Back and draft after a panel closes. A drag must not also click.
5. Compare before and after captures at the same size in light and dark, using the matrix in `frontend-testing-debugging`. Look for clipped labels, stuck hover states and [narrow rails](references/control-examples.md#bad-vs-good-narrow-rails-and-translated-labels). A demo shows one useful result, held long enough to read.

## Static UI-slop audit

Run the zero-dependency auditor (Node 18.3+) before visual QA:

```sh
node scripts/audit-ui-slop.mjs <dir-or-file...> [--json] [--rule <id[,id...]>] [--include-tests] [--fail-on <fix|review>] [--help]
```

- It skips dependencies, build output, minified assets, comments and tests (`--include-tests` scans them).
- Mark an intended exception with `ui-slop-ignore <rule-id>` on the line or the line above.
- `dead-end-notice` and `wordy-helper-text` read static JSX and HTML only. Read server messages and native Swift or Kotlin views yourself.
- Exit `1` means findings at or above `--fail-on` (default `review`), `0` none, `2` usage error.

### Rules

Each finding prints its replacement.

| Rule | Level | Flags |
| --- | --- | --- |
| `rounded-accent-border` | fix | Rounded box with a thick or colored left border, or colored `>= 3px` top border |
| `left-accent-bar` | fix / review | Colored or `>= 2px` left borders, pseudo bars, inset shadows, gradient or SVG edge stripes |
| `pulsing-kicker-badge` | review | Pinging badge dots and styled uppercase eyebrows |
| `gradient-text` | review | Gradient `background-clip: text` |
| `sticky-viewport-gap` | review | Full-height sticky block that centers its contents |
| `ambient-gradient-blob` | review | Large blurred positioned or colored orbs |
| `heavy-glass-panel` | review | Static heavy backdrop blur or translucent blurred cards |
| `neon-glow-shadow` | review | Colored outer glows at `>= 0.25` alpha |
| `emoji-as-ui-icon` | review | Decorative emoji in headings, controls, badges and nav labels |
| `hover-scale-card` | review | Cards that scale `>= 1.04` on hover |
| `transition-all` | fix | `transition: all` and `transition-all` |
| `header-legal-link` | fix | Privacy, terms or cookie links in a header or top nav |
| `decorative-brand-pill` | review | Dot eyebrow pills above headings and static brand pills beside header logos |
| `text-only-feature-grid` | review | Multi-column bordered card grids with only heading and body text |
| `unaligned-inline-icon` | review | Horizontal icon plus text controls without center alignment (verify library triggers with `qa.assertInlineAlignment`) |
| `detached-account-logout` | review | Dead avatars in header, aside or nav and detached icon-only logout buttons |
| `dead-end-notice` | review | Alerts that say reconnect, sign in again or allow access but only close |
| `wordy-helper-text` | review | More than 14 words of helper text under a heading beside its control |
| `crowded-row-actions` | review | Rows with two labeled buttons, three buttons, or two non-icon buttons and a link |
| `tight-label-box` | review | Fixed narrow rails or controls with visible labels, unwrapped labeled button rows, multi-column date grids |
| `version-in-copy` | review | `Update to 2.4.1` and `Version {version} is ready` |
| `layout-containment-trap` | review | Layout or paint containment, or a blur, transform or filter above a fixed descendant |

### Acting on findings

Apply `fix` findings with the emitted snippet and your theme tokens. For `review` findings, read the component, then simplify or mark the exception with `ui-slop-ignore <rule-id>`. Re-run the auditor, then [verify the journey](#verify-the-journey).
