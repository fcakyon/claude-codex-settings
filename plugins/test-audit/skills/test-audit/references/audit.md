# Audit workflow

- Use after [authoring gate](../SKILL.md#authoring-gate).
- Whole-subsystem campaigns: also require [CAMPAIGN.md](campaign.md).

## Junk patterns

Reject new matches unless [retention bar](#retention-bar) identifies independent
contract. Audit existing matches:

- Unauthenticated auth fixtures (`createServer` or `httptest.NewServer`) serving static 200 user payloads on `/profile`, `/session`, `/identity`, or `/me` without validating `Cookie` or `Authorization` headers (so cookie-free regressions pass in tests while failing in production).
- Unbounded retry-storm fault tests that only assert an initial failure or mocked success without proving bounded retry attempts, backoff, and single user-facing error output on sustained 404, 429, or 5xx responses.
- Stale QA journeys asserting retired product flows or drifted UI copy, and non-portable personal home paths in tracked `.agents/qa/config.json` files.
- Scroll tests that move the page with script and never check wheel or swipe access to the first and last actions. A width check can pass with a clipped composer. A phone viewport in Chromium leaves WebKit behavior unverified.
- Sign-in tests that accept the final URL alone when a direct return is required. Inspect the first destination to catch an intermediate login screen.
- Journeys that check only whether a control appears and miss the result, such as a download's saved filename or the page sign-in returns to.
- Exclusion tests and contributor-doc "must never" rules that do not name the precondition blocking them.
- Host-state-coupled test harnesses that assume a third-party desktop app or daemon is running on the test host, or bind ports or paths disallowed by the repository's CI sandbox wrapper.
- Assertion-free probes, self-comparisons, identity copiers, subject-generated
  expected values.
- Copied inventories/manifests/export lists; exact source/import/string greps.
- Private predicate/call-shape tests duplicating boundary proof; repeated
  invocations/provider-local replays of shared helpers.
- Test-only exports/globals/wrappers; production paths called only by tests.
- Mocks implementing asserted behavior or pretending distinct APIs match.
- Fixtures supplying receipts, admission, callback ordering owner should produce;
  persistence asserted against store path never writes.
- Capability flags asserted instead of promised delivery/acknowledgement.
- Negative controls passing on unrelated guard or unreachable rejection.
- Names promising behavior inputs/assertions never exercise.

## Retention bar

- Keep sound [structural and anti-drift contract tests](../SKILL.md#structural-and-anti-drift-contract-tests).
- Keep narrow internal OS or hardware boundary overrides (such as CoreAudio or ScreenCaptureKit tap startup) that isolate unit tests from live host desktop processes, while rejecting seams that mock business logic.
- Keep independent public API, SDK, protocol, config, migration, storage,
  security, platform, default, prompt-byte, generated cross-language, package,
  release, architecture contracts. Keep observable ordering + credible regressions.
- Source inspection valid when cheapest independent guard of user-facing key,
  byte, path, and survives identifier-only refactoring.
- Static/slow ≠ deletion reason. Baseline failure may be product bug:
  reproduce + repair owner; never delete test for it.

## Candidate evidence

- First run [candidate surfacing](surfacing.md). It lists candidates, never verdicts.
- Before editing: read full test, production owner, entry point, callers,
  callees, siblings, overlapping proof, CI routing, history. Dependency-backed
  claims: inspect dependency source/types. Read root/scoped instructions.
- Record each candidate's:
  - Exact name/location + detectable failure.
  - Non-test callers of covered production/support seam.
  - Stronger remaining owner proof, or why none needed.
  - History/reason it exists + deletion it unlocks.
  - Risk + focused validation command.
- Missing evidence: no deletion. Discovery read-only; report before edits.
  Prefer few high-confidence candidates. Parallel discovery may split independent
  owners.
- Delete obsolete seams/dead paths; move retained regressions to owner;
  consolidate generic package/dependency contracts.
- Prefer net-negative production LOC. Never add replacement implementation tests
  or turn uncertainty into cleanup.

## Validation and handoff

- Follow the repository testing guide.
  Never edit a checkout during an active test run. Run owner and sibling tests.
- Removed source greps/plan assertions: exercise owning executable/dry-run.
- Run targeted formatting, `git diff --check`, and required changed-file checks.
- Before landing removal batches, run the repository's unused dependency, file,
  and export checks when available. Removed tests can orphan support code.
- Inspect `git diff --numstat`; review the full diff.
- Report causes, removed categories/seams, retained false positives, proof/cost,
  production versus test/support LOC, PR state, follow-ups.
- Commit/push/land only when authorized through native maintainer workflow.
  Refresh from main + rediscover before another audit batch.
