---
name: run-qa
description: This skill should be used when user asks to "run QA", "verify real playback", "test provider connections", "test mobile touch gestures", or "check website, extension, Android or native macOS flows" with tracked journeys.
---

# Run project QA

Read `.agents/skills/qa/SKILL.md` and `.agents/qa/config.json`, then run `project-qa run --root <repo>` (or `node <plugin-root>/scripts/qa.mjs run --root <repo>` when `project-qa` is not on `PATH`). `--filter <id-substring>` limits a follow-up run and repeats, so run a fixed CI case list with one `--filter` per case in one invocation. Use `--exclude <id-substring>` to skip specific cases and `--read-only` to omit cases marked `mutates: true` without touching live state. `--base-url <url>` selects a temporary website target and `--extension <dir>` (or `QA_EXTENSION_DIST`) overrides the built extension directory without editing project settings. Check `report.json` for the effective `baseUrl`, tested revision, `omittedDetails` and `selected` cases, then confirm the browser destination. API and auth URLs remain separately configured.

Select journeys for the changed behavior and follow each action through to its result. Check the saved filename, the page sign-in returns to, the selected account after reconnect, or the source a citation opens. Put one check at the closest boundary that sees the outcome. When feasible, confirm it fails on the old behavior. Update or remove journeys for retired controls or labels. Before opening or updating a PR, search `.agents/qa/suite.mjs` for every journey that mentions a changed route, status code, error text, or dialog label, not only the main feature journey, and run each matching case the local setup supports.

For scrolling or Safari reports, run the affected website case with `--browser chromium` and again with `--browser webkit` using separate output directories. Confirm `report.browser.engine` for each run. A missing engine is a coverage gap. Label Playwright WebKit separately from Safari or a physical iPhone. Keep Chrome extensions, CDP touch gestures and provider sign-in in their supported environments. See [scroll checks](../../references/surfaces.md#scrolling-and-sticky-controls).

Run deterministic fixtures and test accounts in CI. Run public deployment checks separately with `--read-only`. Use `run --verification` for the lowercase commit trailer, and read the report to confirm the tested version and results. [Claude Code team's verification practices](https://claude.dev/blog/how-the-claude-code-team-thinks-about-verification)

Treat an empty or null result from a delegated or scripted check as a failed check, never a pass. Require explicit results and observed evidence before reporting success. This does not change journey APIs that return nothing and assert outcomes internally.

Use deterministic scripts. Interactive investigation can repair a failed journey, then put repeatable steps in its tracked suite. Never replace failed live behavior with mocked success.

Before claiming native coverage, verify the macOS job executed the actual Swift owner suite and app self-test on this commit. Linux adapter and browser pairing results do not exercise the native coordinator. Use `qa.swiftTests(result, {selfTest: true})` for a project command result or the shared macOS test CLI, and reject zero tests, failed runs, skips, and emitted AppKit or Objective-C exceptions. Enable `NSApplicationCrashOnExceptions` in `--self-test`, `--snapshot`, and native GUI tests so AppKit crashes rather than dropping bad events silently.

Reports distinguish pass, fail and blocked, record Git revision, and keep screenshots private. Exit 0 means selected cases passed, 1 means failure, 2 means blocked. Start a fix from the failure details the runner prints and records, listed in the Runner API. When several journeys fail together, fix the first one, since later ones often share its cause. Report omitted cases and configured gaps separately. A passing journey proves its assertions, not uninspected visual quality or runtime health. Mouse or tap-only journeys do not prove touch holds, drags or scrolling. For a UI audit, use the sibling [`ui-regression`](../ui-regression/SKILL.md) skill and report functional, rendered-quality and runtime verdicts separately.

If a CI failure appears timing-sensitive and unrelated to the change, rerun only the failed job once and record the test name and both outcomes. Never merge on a red check. A second failure needs investigation.

Read the `performance` and `heavy-response` lines of passing journeys too. When a change adds a reply, a list, a field or a query, measure the affected action on the largest realistic record with `qa.assertPerformance` ([speed and size](../../references/runner.md#speed-and-size)). Report the measured numbers, never an estimate.

Media and video journeys must verify playback stability across unmute, track or split switches, and loop wraps with bounded seek/stall counts (`qa.media.assertPlaybackStability`) alongside Range delivery, keyframe spacing, and iOS WebKit autoplay DOM attributes (`qa.media.assertAutoplayReady` and `qa.media.withNetworkThrottle`), not only initial frame advance. OAuth redirect checks (`qa.checkOAuthRedirect`) and request-budget checks (`qa.assertRequestBudget`) catch anonymous session/identity polling and unbounded 404 retry loops directly inside tracked runs.

Read [sessions](../../references/sessions.md) before recovering login, [telemetry](../../references/telemetry.md) before production traffic, [voice](../../references/voice.md) before microphone or speech journeys, and [surface requirements](../../references/surfaces.md) for relevant components. [Runner API](../../references/runner.md) defines executable cases and optional browser-network-cli diagnostics, including installation when needed.

Verify cleanup of created data and tabs. Keep saved sessions for the next run. Do not close personal browser tabs, log out providers after each test, or run suites sharing a `stateGroup` concurrently. Use one run per working directory, including scratch checkouts and render commands. Wait for the current run to finish or use a separate checkout. Separate output directories alone do not isolate build artifacts. Parallel runs each need their own checkout, server port and `QA_STATE_DIR`.

Read [the native workflow](../../references/macos.md) before native macOS GUI work.
