---
version: alpha
name: Alpine Peak
description: Trail and weather companion for skiers, built for glare, gloves and fast decisions on the slope.
colors:
  primary: "#12355b"
  on-primary: "#ffffff"
  primary-container: "#d7e4f4"
  on-primary-container: "#0b2440"
  secondary: "#c2410c"
  on-secondary: "#ffffff"
  surface: "#f8fafc"
  on-surface: "#111827"
  surface-container: "#eef2f6"
  on-surface-variant: "#475569"
  outline: "#cbd5e1"
  error: "#b91c1c"
  on-error: "#ffffff"
  dark:
    primary: "#9cc3ec"
    on-primary: "#0b2440"
    surface: "#0f172a"
    on-surface: "#e5e9f0"
    surface-container: "#1e293b"
    on-surface-variant: "#b6c2d2"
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

Alpine Peak helps skiers check trail status, lift lines and weather in a few seconds, often with gloves on and the sun on the screen. The interface is calm and dense: solid surfaces, dark ink and one strong accent that only appears where a decision is needed.

Content lives on opaque surfaces so text stays legible in glare. Translucent glass is reserved for the chrome that floats over the trail map, the pinned top bar and the bottom dock, where a soft blur keeps the map readable underneath without hurting the text inside.

## Colors

**Peak Navy** (`primary`) carries primary actions, the active tab and selected trails. **Powder** (`surface`) is the canvas, and **Fresh Snow** (`surface-container`) separates grouped content without borders.

**Safety Orange** (`secondary`) is limited to closures, hazard alerts and emergency calls, so it never competes with ordinary actions. **Alert Red** (`error`) marks failed saves and lost connection. Trail difficulty uses the industry marks (green circle, blue square, black diamond) and always pairs each mark with its text label.

The dark theme keeps the same roles. Surfaces step up in lightness as they rise, and accents lighten so text on them stays above 4.5:1.

## Typography

**Inter** sets all reading and interface text. **Lexend** with tabular figures sets labels and live numbers such as wait times, temperature and vertical drop, so digits do not shift as they update.

Input text never drops below 16px, so phones do not zoom on focus, and body text keeps a line height near 1.5. Headings use sentence case. Labels never use uppercase tracking as decoration.

## Layout

A 4px base rhythm drives spacing. Pages use a single column on phones with `margin-mobile` side padding, and split into a list and detail pair from tablet width up.

Touch targets reach at least 48px for gloved hands. Floating chrome measures its live height and reserves the same space at the end of scrollable content, so the last row and an active caret never hide behind the dock.

## Elevation & Depth

Depth comes from surface steps and a 1px `outline` hairline, not heavy shadows. Three layers exist:

1. **Base**: solid `surface`.
2. **Content**: solid `surface-container` cards and sheets. Modals sit on a dimmed scrim with a solid surface, never a blurred panel.
3. **Floating chrome**: the top bar and bottom dock use `surface` at 82% opacity with a 16px backdrop blur and a soft 0 4px 16px shadow at 8% black.

Apply blur on the floating element itself or on a pseudo-element behind it. Never put `backdrop-filter`, `transform` or `filter` on a header that contains a fixed dock, because that turns the header into the dock's containing block.

## Shapes

Corners are soft and concentric. Nested shapes subtract the gap between them, so the 20px dock capsule holds a 15px active indicator with a 4px inset and a 1px border. Use `full` only for detached circular icon buttons, such as the Ask button beside the dock, never for narrow icon-over-label tab indicators, where it pinches into an oval.

Cards and inputs use `md`. Chips and small buttons use `sm`.

## Motion & Micro-interaction

| Interaction | Duration | Easing |
| --- | --- | --- |
| State change on a control | 120ms | ease-out |
| Sheet or popover open | 200ms | cubic-bezier(0.2, 0, 0, 1) |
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
  chip-selected:
    backgroundColor: "{colors.primary-container}"
    textColor: "{colors.on-primary-container}"
    typography: "{typography.label-md}"
    rounded: "{rounded.sm}"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    typography: "{typography.body-md}"
    rounded: "{rounded.md}"
    height: 48px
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
    backgroundColor: "{colors.primary-container}"
    textColor: "{colors.on-primary-container}"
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

### Bottom dock

A floating capsule holds four destinations, each an icon over a short label. The active item gets a `dock-item-active` fill whose corners follow the capsule. Ask sits outside the capsule as a detached circle. Check the dock at 320px as well as 390px, so labels such as `Trails` and `Weather` stay separated.

### Trail cards

An opaque card leads with the trail name and difficulty mark, then one quiet metadata line with grooming time and lift wait. Status that changes a decision, such as `Closed`, stays visible as text and icon.

### Saved links

A saved link shows the provider icon and a readable title, such as `Avalanche bulletin` or `example.com/brief`, wrapped to two lines in `on-surface`. The raw URL never appears in accent color.

### Inputs

Inputs keep one 1px border on a solid surface, with dictation and send actions inside that border. They never sit inside a second bordered card.

## Do's and Don'ts

- Do keep translucent glass on the top bar and the dock only
- Do pair every difficulty color with its text label
- Do use `full` corners only for detached circular buttons
- Don't blur cards, sheets or modals, since glare already lowers contrast
- Don't use Safety Orange for ordinary actions
- Don't set transform, filter or backdrop-filter on a header that contains fixed elements
