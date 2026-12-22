---
version: alpha
name: Alpine Peak
description: Trail and weather companion for skiers, built for glare, gloves and fast decisions on the slope.
colors:
  primary: "#12355b"
  on-primary: "#ffffff"
  secondary: "#c2410c"
  on-secondary: "#ffffff"
  surface: "#f7f5f2"
  on-surface: "#1c1a17"
  surface-container: "#efebe5"
  on-surface-variant: "#5d564e"
  default: "#e8e2da"
  selected: "#e4ded5"
  overlay: "#ffffff"
  outline: "#d8d2c9"
  error: "#b91c1c"
  on-error: "#ffffff"
  dark:
    primary: "#9cc3ec"
    on-primary: "#0b2440"
    surface: "#12110f"
    on-surface: "#f1ede7"
    surface-container: "#1c1a17"
    on-surface-variant: "#b8b0a5"
    default: "#26231f"
    selected: "#2e2b27"
    overlay: "#2a2723"
typography:
  display-lg:
    fontFamily: Inter
    fontSize: 40px
    fontWeight: 700
    lineHeight: 48px
    letterSpacing: -0.02em
  headline-md:
    fontFamily: Inter
    fontSize: 22px
    fontWeight: 600
    lineHeight: 28px
  body-md:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
  label-md:
    fontFamily: Lexend
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    fontFeature: '"tnum"'
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  gutter: 16px
  margin-mobile: 20px
rounded:
  sm: 8px
  md: 12px
  dock-item: 15px
  dock: 20px
  full: 999px
---

## Overview

Alpine Peak helps skiers check trail status, lift lines and weather in a few seconds, often with gloves on and the sun on the screen. The interface is calm and dense: warm opaque neutrals, dark ink and one strong accent that only appears where a decision is needed.

Content lives on opaque surfaces so text stays legible in glare. Translucent glass is reserved for the chrome that floats over the trail map, the pinned top bar and the bottom dock, where a soft blur keeps the map readable underneath without hurting the text inside.

## Colors

**Peak Navy** (`primary`) carries primary actions, focus and the `2px` selection bar. **Sunlit Powder** (`surface`) is the canvas, and **Fresh Snow** (`surface-container`) holds cards and the open item pane without borders.

**Safety Orange** (`secondary`) is limited to closures, hazard alerts and emergency calls, so it never competes with ordinary actions. **Alert Red** (`error`) marks failed saves and lost connection. Trail difficulty uses the industry marks (green circle, blue square, black diamond) and always pairs each mark with its text label.

**Selection** is neutral. Selected rows, tabs and dock items sit on **Packed Snow** (`selected`), and a selected list row adds a `2px` Peak Navy bar on its leading edge. Accent washes never fill a selected row, tab or toast.

The dark theme keeps the same roles. Surfaces step up in lightness as they rise, `dark.overlay` sits one step above both dark surfaces so popovers and toasts separate from cards, and accents lighten so text on them stays above `4.5:1`.

The web app sets every neutral its component kit ships, so no default cool gray from the kit leaks between these warm steps:

| Token | Light | Dark | Role |
| --- | --- | --- | --- |
| `--background` | `#f7f5f2` (`surface`) | `#12110f` | Page canvas |
| `--surface` | `#efebe5` (`surface-container`) | `#1c1a17` | Cards and the open item pane |
| `--surface-secondary` | `#e9e4dd` | `#24211e` | Hover on cards |
| `--surface-tertiary` | `#e0dad1` | `#2b2824` | Pressed fill and segmented track |
| `--default` | `#e8e2da` (`default`) | `#26231f` | Chips and quiet buttons |
| `--selected` | `#e4ded5` (`selected`) | `#2e2b27` | Selected rows, tabs and dock items |
| `--overlay` | `#ffffff` (`overlay`) | `#2a2723` | Popovers, menus and dark toasts |
| `--border` | `#d8d2c9` (`outline`) | `#38342f` | Pane and card hairlines |
| `--separator` | `#e4dfd8` | `#2a2723` | Row dividers |
| `--field-border` | `#8c8479` | `#757068` | Field outlines at `3:1` or more |
| `--muted` | `#5d564e` (`on-surface-variant`) | `#b8b0a5` | Metadata and placeholders |
| `--foreground` | `#1c1a17` (`on-surface`) | `#f1ede7` | Ink |

## Typography

**Inter** sets all reading and interface text. **Lexend** with tabular figures sets labels and live numbers such as wait times, temperature and vertical drop, so digits do not shift as they update.

Sizes come only from the role ladder in whole pixels: `14px` labels, `16px` body and input text, `22px` headlines and `40px` display, never fractional sizes. Input text never drops below `16px`, so phones do not zoom on focus, and body text keeps a line height near 1.5. Headings use sentence case. Labels never use uppercase tracking as decoration.

## Layout

A 4px base rhythm drives spacing. Pages use a single column on phones with `margin-mobile` side padding, and split into a list and detail pair from tablet width up. The split is flush: the list sits on `surface`, the open item fills the remaining height on `surface-container`, and one `1px` `outline` hairline divides them, never a card floating inside a card. The hairline drags to resize, steps with arrow keys and keeps its width between visits.

Scroll bars are thin with no track and stay hidden until a pane scrolls. A truncated name shows in full, with its details, on hover and keyboard focus. The empty state of the detail pane shows what comes next and the action that starts it, never a prompt to select an item. The app retries temporary failures itself and shows the rest with their cause and one fitting action.

Each pane keeps one left axis for its first glyph, field edge, checkbox and avatar. Row hover and selected fills bleed outward with a negative inline margin and matching padding instead of pushing content in.

Touch targets reach at least 48px for gloved hands, and a smaller control such as a `28px` chip extends its hit area to 48px without growing its pill. Floating chrome measures its live height and reserves the same space at the end of scrollable content, so the last row and an active caret never hide behind the dock.

## Elevation & Depth

Depth comes from surface steps, a `1px` `outline` hairline and four elevation steps, not heavy shadows:

| Step | Use | Light | Dark |
| --- | --- | --- | --- |
| `elev-0` | Canvas, panes and list rows | None | None |
| `elev-1` | Raised cards and the selected segment | `0 1px 2px` at 6% ink | `1px` top inner highlight at 4% white |
| `elev-2` | Popovers, menus and hover cards on `overlay` | `0 8px 24px -6px` at 14% ink | `overlay` fill, hairline, `0 12px 28px -8px` at 60% black |
| `elev-3` | Toasts | `0 12px 32px -8px` at 28% ink | `overlay` fill, hairline, `0 16px 36px -8px` at 70% black |

Modals sit on a dimmed scrim with a solid surface, never a blurred panel. The top bar and bottom dock use `surface` at 82% opacity with a 16px backdrop blur and `elev-1`. Apply blur on the floating element itself or on a pseudo-element behind it. Never put `backdrop-filter`, `transform` or `filter` on a header that contains a fixed dock, because that turns the header into the dock's containing block.

## Shapes

Corners come from one ladder, `8px`, `12px`, `15px`, `20px` and `999px`, and stay concentric. Nested shapes subtract the gap between them, so the 20px dock capsule holds a 15px active indicator with a 4px inset and a 1px border. Use `full` for chips and detached circular icon buttons, such as the Ask button beside the dock, never for narrow icon-over-label tab indicators, where it pinches into an oval.

Cards, inputs, popovers and toasts use `md`. Small buttons use `sm`.

## Motion & Micro-interaction

| Interaction | Duration | Easing |
| --- | --- | --- |
| State change on a control | 120ms | ease-out |
| Sheet or popover open | 200ms | cubic-bezier(0.2, 0, 0, 1) |
| Toast in | 160ms | ease-out |
| Live tool step to checkmark | 160ms | ease-out |
| Reduced motion | 0ms | none |

Animate only color, opacity and transform. Motion explains a change in place, such as a new report sliding into its sorted position, and never loops for attention.

## Voice & Content Strategy

Copy is short, literal and written for someone standing in the cold. Lead with the state that changes a decision: `Lift 4 closed until 13:00`, not `Status update`. Name items by what they are, such as `Trail map PDF` or `Avalanche bulletin`, and skip origin notes that restate the default. Buttons name the result, such as `Save route` or `Call patrol`.

## Components

```yaml
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label-md}"
    rounded: "{rounded.sm}"
    padding: "{spacing.md}"
    height: 48px
  button-primary-dark:
    backgroundColor: "{colors.dark.primary}"
    textColor: "{colors.dark.on-primary}"
    typography: "{typography.label-md}"
    rounded: "{rounded.sm}"
    height: 48px
  button-alert:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.on-secondary}"
    typography: "{typography.label-md}"
    rounded: "{rounded.sm}"
    height: 48px
  card:
    backgroundColor: "{colors.surface-container}"
    textColor: "{colors.on-surface}"
    typography: "{typography.body-md}"
    rounded: "{rounded.md}"
    padding: "{spacing.lg}"
  card-dark:
    backgroundColor: "{colors.dark.surface-container}"
    textColor: "{colors.dark.on-surface}"
    rounded: "{rounded.md}"
    padding: "{spacing.lg}"
  card-meta:
    backgroundColor: "{colors.surface-container}"
    textColor: "{colors.on-surface-variant}"
    typography: "{typography.label-md}"
  card-meta-dark:
    backgroundColor: "{colors.dark.surface-container}"
    textColor: "{colors.dark.on-surface-variant}"
  chip:
    backgroundColor: "{colors.default}"
    textColor: "{colors.on-surface}"
    typography: "{typography.label-md}"
    rounded: "{rounded.full}"
    height: 28px
  chip-dark:
    backgroundColor: "{colors.dark.default}"
    textColor: "{colors.dark.on-surface}"
    rounded: "{rounded.full}"
    height: 28px
  list-row-selected:
    backgroundColor: "{colors.selected}"
    textColor: "{colors.on-surface}"
    typography: "{typography.body-md}"
    rounded: "{rounded.sm}"
    padding: "{spacing.sm}"
  list-row-selected-dark:
    backgroundColor: "{colors.dark.selected}"
    textColor: "{colors.dark.on-surface}"
    rounded: "{rounded.sm}"
    padding: "{spacing.sm}"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    typography: "{typography.body-md}"
    rounded: "{rounded.md}"
    height: 48px
  popover:
    backgroundColor: "{colors.overlay}"
    textColor: "{colors.on-surface}"
    typography: "{typography.body-md}"
    rounded: "{rounded.md}"
    padding: "{spacing.md}"
  toast:
    backgroundColor: "{colors.on-surface}"
    textColor: "{colors.surface}"
    typography: "{typography.label-md}"
    rounded: "{rounded.md}"
    height: 44px
  toast-dark:
    backgroundColor: "{colors.dark.overlay}"
    textColor: "{colors.dark.on-surface}"
    typography: "{typography.label-md}"
    rounded: "{rounded.md}"
    height: 44px
  dock:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface-variant}"
    rounded: "{rounded.dock}"
    height: 64px
  dock-dark:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.on-surface}"
    rounded: "{rounded.dock}"
    height: 64px
  dock-item-active:
    backgroundColor: "{colors.selected}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.dock-item}"
  ask-button:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.full}"
    size: 56px
  error-banner:
    backgroundColor: "{colors.error}"
    textColor: "{colors.on-error}"
    typography: "{typography.label-md}"
    rounded: "{rounded.sm}"
```

### Tabs

One control serves each purpose at every level. The bottom dock holds the top-level spaces, each an icon over a short label, and the current one sits on a `dock-item-active` fill whose corners follow the capsule with its icon in `primary`. Collections inside a space, such as **Trails** and **Lifts**, use underline tabs with a `2px` `primary` bar. View modes and record sections, such as **Map** and **List**, use one segmented track that lifts the chosen segment with `elev-1`. Ask sits outside the dock as a detached circle. Check the dock at 320px as well as 390px, so labels such as `Trails` and `Weather` stay separated.

### Selected rows

A selected trail or lift row takes the `list-row-selected` fill and a `2px` `primary` bar on its leading edge, set on its `aria-current` or `aria-selected` state. Metadata inside it stays in `on-surface-variant`, which holds `5.4:1` on `selected`.

### Chips

Chips are `28px` pills on `default` with no border. An edit or remove action is a round icon button inside the pill at its trailing end, with no divider line, shown on hover or focus for fine pointers and always on touch, where the chip and its button each keep a 48px hit area.

### Toasts

One toast at a time, `44px` tall with `md` corners and `elev-3`. Light mode inverts the ink with `toast`, and dark mode lifts it on `overlay` with a hairline. It sits bottom right on desktop, clear of any docked panel, and centered `12px` above the dock on phones, and its **Undo** reverses exactly the change it reports.

### Trail cards

An opaque card leads with the trail name and difficulty mark, then one quiet metadata line with grooming time and lift wait. Status that changes a decision, such as `Closed`, stays visible as text and icon.

### Saved links

A saved link shows the provider icon and a readable title, such as `Avalanche bulletin` or `example.com/brief`, wrapped to two lines in `on-surface`. The raw URL never appears in accent color.

### Inputs

Inputs keep one 1px `--field-border` on a solid surface, with dictation and send actions inside that border. They never sit inside a second bordered card.

## Do's and Don'ts

- Do keep translucent glass on the top bar and the dock only
- Do pair every difficulty color with its text label
- Do mark selection with the neutral `selected` fill and a `2px` leading bar
- Do use `full` corners only for chips and detached circular buttons
- Don't fill a selected row, tab or toast with an accent wash
- Don't blur cards, sheets or modals, since glare already lowers contrast
- Don't use Safety Orange for ordinary actions
- Don't set transform, filter or backdrop-filter on a header that contains fixed elements
