---
name: setup
description: This skill should be used when user asks to "set up QA", "create real integration tests", or "add project QA journeys" for websites, extensions, Android apps, native macOS apps or backends.
---

# Set up project QA

The plugin supplies the runner. The project owns journeys, selectors, fixtures and outcome assertions. Execution belongs in tracked scripts. Skills guide discovery and interpretation.

1. Run `npm ci --prefix <plugin-root>` once. Use `node <plugin-root>/scripts/qa.mjs` directly, or `npm link` from the plugin directory to install `project-qa`. In CI, pin the plugin to a commit and bump it on purpose. When CI runs as root over a checkout owned by another user, add it to git's `safe.directory`, or reports record an empty revision and a clean tree.
2. Run `project-qa discover --root <repo>`. Read the owning routes, callers, test commands, manifests and related repositories. Discovery reports source candidates and leaves suite coverage unknown. For a trusted repository, add `--load-suite` to import `.agents/qa/suite.mjs` and compare declared labels with source candidates. Importing executes module initialization, but does not run journey bodies. The resulting `candidateGaps` and `suggestedJourneys` are prompts for inspection, not proof of coverage.
3. Run `project-qa setup --root <repo> --base-url <verified-url>`, adding `--extension <built-directory>` and repeated `--related <relative-repo>` where relevant. It creates `.agents/qa/config.json`, `.agents/qa/suite.mjs` and `.agents/skills/qa/SKILL.md`. Existing files are preserved. Discovery evidence stays in command output, so runtime configuration does not become a stale copy of package manifests.
4. Replace blocked cases with real journeys. Reuse the existing integration test for each contract. Choose domain checks from [surface requirements](../../references/surfaces.md) and helpers from the [runner API](../../references/runner.md). Use `test-audit` for overlapping mocks and `casa-audit` for OAuth security or header audits.
5. Configure [sessions](../../references/sessions.md) and [telemetry isolation](../../references/telemetry.md) before live runs. Test accounts have ordinary product permissions.
6. For a native macOS project, wire its real sandboxed Swift owner suite and app self-test into a macOS CI job. Reuse the same command locally and in CI through the shared macOS test CLI or `qa.swiftTests`. Require process success, positive test counts, zero AppKit or Objective-C exceptions (with `NSApplicationCrashOnExceptions` enabled in test and self-test launches), and no skipped tests, and run `swift-skills`'s `scripts/swiftui-audit.mjs --rule nsevent-property-mismatch` in CI. Linux adapter checks cannot replace this job. Verify the job is a required release check and executes on the candidate commit.
7. Run the suite, inspect failures, repair incorrect test assumptions, and rerun affected journeys. Run setup again to verify it preserves specialization. Update the local skill with commands and observed coverage. For a repaired bug, follow the regression and CI-selection guidance in [surface requirements](../../references/surfaces.md).

For the speed budgets in [surface requirements](../../references/surfaces.md), set each limit from a measured run, then confirm the case fails when the reply grows.

For a `scroll` gap, mark the owning journey with `capabilities: ['scroll']`. Populate enough real content to overflow. Install WebKit in the pinned QA plugin and run the same filtered website case with each engine in CI. Keep the selected cases and engine in each report. Check that the CI job actually ran the changed workflow before crediting a new case.

For a changed flow, identify the user's starting selection, action, interruption and expected result. Assert the outcome across the boundary where it can break. For example, refresh during an in-flight sync and count accepted writes, or complete sign-in and check that the original selection returns. For keyboard reachability use `qa.tabTo(locator)` before activating the control. Assert an exact Tab position only if the product specifies one.

When a journey asserts a finite app-owned set, such as MCP tool names, workload labels or routes, export that set from `.agents/qa/suite.mjs` and add a sub-second unit test in the project's own runner that compares it with the canonical registry or label map. Drift then fails locally before slow browser CI. Keep the suite's module initialization free of browser and network work.

When a journey needs an existing record, use a stable product API to set it up. A citation test can save a transcript directly. Test provider-backed import in its own journey.

Calibrate a new regression journey on the original bug and its repair. For automated filters, see [model decisions that skip user content](../../references/surfaces.md#model-decisions-that-skip-user-content). When the assertion depends on layout or selectors, replay a valid neighboring state such as a Help link before the form. Include the journey in the affected CI selection after it detects the bug and accepts valid behavior. [Chrome's grader calibration](https://github.com/GoogleChrome/modern-web-guidance-src/blob/main/docs/EVALS.md)

Retain pure algorithm tests with meaningful edge cases. Remove mocked transport tests only after real journeys prove the same contract. A mocked expired-session response does not prove a provider's actual rejection.

A root-page response, discovered component or assertion-free test is not full coverage. Missing credentials, unavailable titles, MFA and absent devices are blocked coverage. Expected outcomes come from independent fixtures and user contracts, not the implementation being tested.

Read [the native workflow](../../references/macos.md) before native macOS GUI work.
