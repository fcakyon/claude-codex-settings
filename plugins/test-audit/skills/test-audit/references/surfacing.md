# Candidate surfacing

Run the surfacing script during read-only discovery, before inspecting candidate
evidence by hand. It lists candidates, never verdicts. Every listed item still
needs the full record in [candidate evidence](audit.md#candidate-evidence)
before any edit.

```bash
node <skill-root>/scripts/surface-candidates.mjs --root . [--qa-suite <path>] [--format json|markdown|text]
node <skill-root>/scripts/surface-candidates.mjs --root . --fail-on renderDrift --allow Panel.testTheme
```

Run it from the repository root. `<skill-root>` is the installed `test-audit`
skill directory, which holds `SKILL.md` and `scripts/`. The script needs
Node 22 or later and no dependencies. It reads the files `git ls-files` lists
in a Git repository and walks the tree otherwise, skipping dependency, build,
cache and artifact folders. Its `notAudited` key names the skipped folders,
unsupported languages and unreadable files.

Swift is read for `testOnlySeams` and `renderDrift` only. Test code is the usual
test files, plus app code that only draws or checks the app: `SelfTest.swift`,
`*SelfTest.swift` and `*Snapshots.swift` files, functions ending in `SelfTest`,
types ending in `SelfTest`, `Snapshot` or `Snapshots` that build a view, and
SwiftUI previews. Name any other such file or folder with a repeatable
`--harness <path-prefix>`. Outside those files and previews, a type that
conforms to `View` is always app code, whatever its name. JSX in `*.stories.*`
files counts as test code for `renderDrift` only.

`--fail-on <key[,key]>` exits 1 when a listed report key has entries, so CI can
gate on it. Each reviewed exception needs its own `--allow <symbol>` for
`testOnlySeams` or `--allow <component.parameter>` for `renderDrift`. An
exception that matches nothing is an error, so remove it with the code it
covered. Errors exit 2.

| Report key                    | What it lists                                                                                                                                                                                         | Check before acting                                                              |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `testOnlySeams`               | Top-level production symbols and Swift type members that only tests reference                                                                                                                         | Read every caller, including other packages                                      |
| `renderDrift`                 | SwiftUI views and JSX components that tests build unlike the app: `omitted-in-tests` leaves out an optional parameter every app call passes, `only-in-tests` passes one no app call does              | Read the branch it picks. A unit test may omit a callback, a picture may not     |
| `undercountedScripts`         | Test files with five or more assertions and no runner declarations                                                                                                                                    | Count assertions, not runner tests                                               |
| `bundleGrepsWithBuildGuards`  | Tests that read source or bundle text under a bundler config                                                                                                                                          | Check whether the build guard already owns it                                    |
| `assertionFreeTests`          | Test blocks with no assertion and no skip or environment guard                                                                                                                                        | Confirm the test can fail at all                                                 |
| `envGatedOrSkippedTests`      | Test blocks that skip or gate execution on environment variables                                                                                                                                      | Find the job that runs them before calling them dead                             |
| `qaSuiteOverlap`              | Unit tests that mock a route a QA journey exercises                                                                                                                                                   | Compare with the journey before keeping the mock                                 |
| `unauthenticatedAuthFixtures` | Local test servers returning static 200 user payloads on `/profile`, `/session`, `/identity`, or `/me` without checking `cookie` or `authorization` headers                                           | Require session cookies or bearer headers so cookie-free regressions do not pass |
| `qaConfigPortability`         | Tracked `.agents/qa/config.json` fields pointing to hardcoded personal home directories (`/Users/...`, `/home/...`, `C:\Users\...`)                                                                   | Replace personal machine paths with repo-relative paths or env overrides         |
| `qaBrowserProofGaps`          | Inline journeys that inspect scroll position without input, scroll without a check, wait for a final sign-in URL without observing the first destination, or check overflow without a mobile viewport | Check helpers, selected CI cases and actual engine reports before adding proof   |
| `staleQaSelectors`            | Exact string literals in `getByText` or `getByRole(..., { name })` inside QA suites that no longer appear in non-test source, dictionary, or template files                                           | Confirm whether UI copy drifted or the tested flow was intentionally retired     |

The detectors match words and simple patterns, not syntax trees. Dynamic
dispatch, reflection, re-exports and generated code cause false positives and
false negatives. An empty list is no signal, not proof. `renderDrift` matches
components by name. It cannot see renamed imports, `createElement`, `.init(...)`,
story `args` or a value that is empty at run time, and it skips two exported
components that share a name and Swift views with two properties in one `var`.
It also skips a component imported from an outside package, so list path aliases
in `tsconfig.json` or `jsconfig.json` `paths`, not only in a bundler config.
`testOnlySeams` skips functions in a Swift declaration that adopts a framework
delegate. In other declarations of that type it skips only names that start with
the delegate's subject, such as `menuDidClose` for `NSMenuDelegate`. One
`--allow <symbol>` covers every declaration of that name.

## Audit lessons

1. Split caller counts before deleting any symbol. Record `nonTestCallers`,
   `samePkgTestCallers` and `otherPkgTestCallers` separately. A symbol with no
   production caller but tests in another package can still be a public
   contract, while one used only by its own package tests is a test-only seam.
2. Treat build and compiler guards, such as a Vite config that fails the build
   when a debug fixture reaches a bundle, as mutation-verified keepers. Do not
   repeat them with bundle string greps, and do not delete them as redundant.
3. Do not read raw runner test counts as coverage. A single-script test file
   can run dozens of assertions while the runner reports one test.
4. End every audit handoff with an explicit `Not audited` section. Name skipped
   languages, excluded directories and unrun live or native suites, so partial
   scope never reads as a clean result.
5. A test-only optional parameter makes the harness draw another app. When the
   app always passes a value, make the parameter required and pass the real
   object in tests and snapshots, so the compiler rejects a picture of a branch
   no user sees.

## QA journeys

The sibling `qa` plugin owns the `.agents/qa/suite.mjs` coverage contract,
where each exported case has an `id`, a `surface` and the real routes it
drives. Discovery automatically loads all nested `**/.agents/qa/suite.mjs` files
(`qaSuites`) alongside the root suite and keeps them out of production token
counts. `qa` finds missing user journeys. `test-audit` prunes redundant tests
and flags unit tests that mock a route a QA journey already exercises for real,
as well as non-portable QA config paths and selector strings missing from app
sources. Keep pure algorithm tests with meaningful edge cases. Remove a mocked
transport test only after the journey proves the same contract.

A script can place a hidden control in view even when a user cannot scroll to it. Confirm that the same long-content journey uses real input, reaches both ends and keeps the primary action visible. Check separate Chromium and WebKit results for browser-specific layout bugs. For a direct sign-in return, look for the first callback destination including query and fragment, then a working session. A desktop `.overflow(` check can pass while a narrow viewport overflows or clips, so suites calling `.overflow(` should also exercise a mobile viewport with `emulateTouch`, a numeric viewport such as `viewports: [320, 390]`, or `width <= 500`. Resolve helper calls and generated cases manually. The detector uses literal case IDs and inline bodies. It infers intent from names such as `scroll` or `callback`, the `scroll` capability and the `oauth` surface. A match is a lead for review and a clean scan cannot certify coverage.
