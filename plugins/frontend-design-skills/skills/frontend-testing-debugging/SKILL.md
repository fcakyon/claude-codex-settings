---
name: frontend-testing-debugging
description: This skill should be used when user asks to "debug this UI", "verify a rendered frontend change", or "check responsive layouts". Diagnose visual and interaction problems, compare reference screenshots, and reuse project QA journeys when available.
---

# Frontend testing and debugging

Own the visual diagnosis and fix loop. Reuse project testing infrastructure for repeatable execution, sessions and reports. This skill works independently of the QA plugin.

## Choose the flow and execution path

1. Identify the entry route, user action and expected visible result. Inspect repository scripts and running servers before asking for a missing URL. Keep the requested host exact.
2. Read project testing guidance and look for an existing journey covering the change. Run that journey first. When the QA plugin and project configuration are available, follow the project's QA skill and use `qa:run-qa` for execution, session recovery, telemetry isolation and cleanup.
3. Without project QA journeys, use the repository's existing browser or e2e workflow. For interactive investigation, choose an available browser tool and read its current instructions. Do not assume a particular plugin or API exists. Respect the user's browser preference and avoid taking focus during background work. Give each task an isolated session, and on a shared CDP browser, pin each session to one tab instead of switching tabs between actions.
4. If no suitable workflow exists, use a temporary diagnostic script outside committed source. Add dependencies only when required by the task and permitted by the user. Report unavailable access or runtime support as a specific limitation.

Interactive inspection is useful for new visual issues and failed journeys. It does not replace a failing regression with an easier smoke check. Before visiting production, use the project's analytics isolation and test-account rules. If those are absent, prefer a local or staging target for diagnostic traffic.

## Inspect, fix and verify

Confirm the intended URL and meaningful rendered content. Check relevant console errors and framework overlays before diagnosing layout. Exercise the target interaction and observe its result through visible state, navigation or persisted application behavior.

For rendered validation, use the installed `ui-regression` skill when available. It owns state coverage, input contrast, asset density, screenshot inspection and the separate functional, rendered-quality and runtime verdicts. Keep investigation here and reuse the project runner for executable checks.

Without that skill, inspect desktop/mobile screenshots after media loads, exercise typed and cleared inputs, check contrast and asset sharpness at the target display density, and verify the intended surrounding layout across search results and empty states. Keep reference comparisons at matching state and viewport. Mark uninspected visuals as unverified.

For landing pages and docs, inspect the production-shaped surface: the production build served the way visitors receive it, not a dev overlay or an isolated component. Check desktop, 390 px, and 320 px in every supported theme, then:

1. Tab through the header and primary action. If sign-in opens an overlay, check visible focus, Escape dismissal and focus returning to its trigger.
2. Follow the primary action and confirm its final URL, or the downloaded filename and type.
3. Compare art, canvas and video bounds with their containers, and check `scrollWidth <= clientWidth` on both `documentElement` AND inner UI controls (headings, `[role="tablist"]`, `[role="tab"]` height `<= 36 px` so tabs never wrap onto two lines, copy/install `<code>` bars, and nav bars) at `390 px` and `320 px` mobile width. For horizontally scrollable mobile views, verify the active item scrolls into view. Check inline icon-to-text vertical centering across buttons, links, and tabs (with `qa.assertInlineAlignment(page)` when using the QA runner) so no graphic sits off-center or overflows its wrapper.
4. Open and visually inspect actual captured PNG screenshots across both light and dark themes (including desktop, `390 px` phone, separate `320 px` captures when modifying compact toolbars or view headings, and `360 px`-scaled OG social cards).
5. Emulate `prefers-reduced-motion: reduce` and confirm each animated example stops on a meaningful still frame.
6. Run `audit-design-md.mjs` when `DESIGN.md` exists, and run `seo-audit` (`check_head.mjs`, `check_llms_txt.mjs`) plus `schema` (`validate_schema.mjs`) whenever a landing page, docs route, or OG card changes.
7. Open representative docs pages and compare their screenshots and quoted labels with the current UI.

Run `qa.assertTextFit(page)` to check clipping, ellipsis, and padding inside controls after fonts load. Use `qa.assertLocaleFit(page, {locales, switchLocale, viewports})` to repeat the check across real translations at desktop and mobile widths. Have `switchLocale` wait for the new labels to render before returning.

When text changes unexpectedly between locales or screens, trace the source value through translation, formatting, Unicode normalization, JavaScript casing and CSS to the rendered result. Inspect inherited `lang`, text direction, font coverage and clipping where relevant. Distinguish translated interface copy from names, titles and identifiers whose spelling must survive presentation. Fix the owning transformation or layout rule instead of replacing individual characters, stripping accents, or forcing the whole page to one language. Use the actual content language for intentional transformations and locale formatting.

When a utility class has no visible effect, check cascade layers before specificity. Tailwind v4 puts utilities in `@layer utilities`, so any unlayered rule such as `button { color: inherit }` beats them regardless of specificity. Put resets in `@layer base`. Keep a rule unlayered only when it must override utilities, such as a 44 px minimum target under `@media (any-pointer: coarse)`.

Headless Chrome does not shrink its window below about 500 px. Check narrower layouts with viewport emulation or inside an iframe of the target width.

Make the smallest relevant edit, reload or rebuild as needed, and repeat the original failing interaction. Rerun affected project journeys. A passing build or root-page screenshot does not prove the interaction works.

Move repeatable discoveries into the existing tracked QA or e2e suite, with assertions on user-visible outcomes. Reuse its helpers instead of adding a second browser/session runner. When the QA plugin is available but the project has no suite, use `qa:setup` if creating repeatable coverage is within the task. Keep one-off diagnostic scripts and generated evidence outside Git.

## Evidence and cleanup

Report findings or verified behavior, the target URL and viewports, evidence supporting the result, and remaining gaps. Include screenshots when they prove visual changes. Distinguish automated journey results from interactive observations. Scale the response to the change rather than filling a fixed report template.

Close only task-created tabs and sessions, stop task-owned preview servers, and reset viewport overrides. Preserve unrelated tabs and saved authentication. Follow the project's evidence storage rules and do not create standalone reports unless requested.

## Related skills

Use `product-ui-design` for product UX, design rules and the desktop, mobile and supported-theme visual handoff. Use the project's tracked runner for repeatable checks and `ui-regression` for visual evidence. Consult the installed `modern-web-guidance` skill when a specific browser behavior or fallback affects the diagnosis.

Use `openai-frontend-design` for design creation or fidelity to an accepted concept. Use the installed React best-practices skill for relevant React/Next.js changes. Image generation is only needed when the task calls for new or revised visual assets.
