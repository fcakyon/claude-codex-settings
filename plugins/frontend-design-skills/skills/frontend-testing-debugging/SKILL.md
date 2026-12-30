---
name: frontend-testing-debugging
description: This skill should be used when user asks to "debug this UI", "verify a rendered frontend change", or "check responsive layouts". Diagnose visual and interaction problems, compare reference screenshots, and reuse project QA journeys when available.
---

# Frontend testing and debugging

Own the visual diagnosis and fix loop, reusing project testing infrastructure for repeatable runs. Works independently of the QA plugin.

## Choose the flow and execution path

1. Identify the entry route, user action and expected visible result, checking repo scripts and running servers before asking for a URL. Keep the requested host exact.
2. Run any existing QA journey first. When configured, follow the project's QA skill and `qa:run-qa` for execution, session recovery, telemetry isolation and cleanup.
3. Otherwise use the repo's browser suite or an available interactive browser tool (respecting user preference and avoiding focus theft). Give each task an isolated `--session` and pin one tab instead of switching tabs mid-task.
4. Without a browser runner, use a temporary outside-repo script. Report missing access or runtime support concretely.

Interactive checks aid diagnosis without replacing failing regressions. Prefer local or staging targets with isolated telemetry before visiting production.

## Inspect, fix and verify

Confirm the target URL, rendered content, console errors and framework overlays, then exercise the action through visible state or persisted behavior.

Delegate state coverage, coverage ledgers, text/locale fit, icon alignment and separate functional, rendered-quality and runtime verdicts to `ui-regression` when installed. Without it, still check control text fit across real translations after fonts load, empty/typed/cleared inputs, contrast and asset sharpness, search results, empty and failure states, long names on hover and focus, pane dividers by drag and arrow keys, and scroll bars at rest. Headless Chromium hides scroll bars unless launched without `--hide-scrollbars`.

**Capture matrix.** Capture desktop and `390 px` PNGs across supported themes, close-ups of changed compact controls, `320 px` PNGs when toolbars, headings, tabs or multi-column control grids change, and `360 px` cards when OG images change. At `390 px` and `320 px`, assert `scrollWidth <= clientWidth` and unshrunk control icons, verify computed interactive control heights `>= 44 px` under `hasTouch: true` (`any-pointer: coarse`, see cascade layers below), and reach the final control via real wheel or touch scroll. Inspect every capture after media decodes, compare references at matching state and viewport, and mark uninspected visuals unverified.

For landing pages and docs, inspect the production build as visitors receive it across the matrix, then verify:

1. Header keyboard Tab order, plus focus visibility, Escape dismissal and focus return on any sign-in overlay.
2. Primary action destination URL or downloaded filename and type.
3. Artwork bounds vs containers, mobile `scrollWidth <= clientWidth` on `documentElement` and inner bars (headings, `[role="tablist"]`, `<code>` bars, nav), single-line tabs, and active mobile tab scrolled into view.
4. Interactive tabbed preview stability: click through every tab and assert `0 px` vertical shift on the tablist and sibling column across `raf1`, `50 ms`, and `300 ms`. Inspect computed `fontFamily` / `fontSize` distribution and theme-toggle icon state in both light and dark themes.
5. Static complete finished frame under `prefers-reduced-motion: reduce`, with playback controls matching whether auto-play is active.
6. `audit-design-md.mjs` (`DESIGN.md` present), plus `seo-audit` (`check_head.mjs`, `check_llms_txt.mjs`) and `schema` (`validate_schema.mjs`) on landing, docs or OG changes.
7. Docs screenshots and quoted UI labels matching the current UI.
8. Staggered reveals: verify keyboard Tab reaches controls immediately without waiting on entrance delays or trapping focus, alongside the arrow-key and `<code>` checks in `product-ui-design` (`UI engineering hygiene`).

When text shifts across locales or screens, trace source value, translation, Unicode normalization, JS casing, CSS transforms, inherited `lang`, text direction and font fallback. Fix the owning transform or layout rule instead of stripping accents or forcing one language.

When utility classes appear ignored, check cascade layers: Tailwind v4 utilities live inside `@layer utilities`, so unlayered element resets (`button { color: inherit }`) override them regardless of specificity. Keep resets in `@layer base`, leaving rules unlayered only for deliberate utility overrides (such as 44 px coarse-pointer targets). Also check that unlayered component stylesheets do not beat global coarse-pointer rules with higher-specificity selectors (for example `.switch button` overriding `button { min-height: 44px }`).

Check native `date`, `month`, and `time` inputs and `position: fixed` overlays in WebKit at `390 px` and `320 px` as well as Chromium, because iOS WebKit enforces wider intrinsic chrome on date controls. Avoid `contain: layout`, `paint`, `strict`, or `content` on ancestors that host fixed sheets or dialogs, and check that scrolled sheet controls actually receive pointer hits rather than sitting under a trapped backdrop.

Headless Chrome clamps windows near 500 px minimum width, so test narrower viewports via emulation or a sized iframe.

After editing and rebuilding, re-run the failing interaction and affected journeys. Promote repeatable checks into the tracked QA/e2e suite (`qa:setup` when available) and keep scratch scripts and evidence outside Git.

## Cleanup and related skills

Report tested URLs, viewports, findings, visual evidence and remaining gaps concisely. Close only task-created tabs, sessions and preview servers, restoring viewport overrides.

Pairs with `product-ui-design` (UI/UX rules and new visual direction), `ui-regression` (state/locale coverage and verdicts), `modern-web-guidance` (browser API behavior), React skills and image generation (when new assets are requested).
