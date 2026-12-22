# Native macOS permission journeys

The plugin supplies native mechanics. The project owns selectors, fixtures, permission state, app-owned status checks and expected outcomes. Use `qa.macos` from a tracked journey or call `scripts/macos.mjs` directly. Node 22 and the macOS SDK are required on the Mac running the native driver. The driver reads one JSON request from stdin and writes one JSON reply. It never opens Settings, installs an app, requests consent, edits TCC or Keychain, or resets permissions.

## Capture readiness before UI work

Live pixels are required for native UI acceptance. Check capture readiness before running the journey, changing app grants or collecting functional-only results. The agent captures and inspects images, calling the user only when macOS requires consent, authentication or source selection.

1. Use the same execution route for preflight and capture. The app under test and the automation transport hold separate grants, so an app-owned Screen Capture flag never authorizes an SSH helper.
2. When preflight is false, identify the responsible client from the owned probe's ScreenCapture activity and TCC attribution (scoped to that probe). Unknown preflight is unavailable authorization, not proof the user denied access. Never read or edit TCC storage.
3. Prefer an already-authorized GUI provider with an exact-window or bounded-region API, verified in its GUI service rather than through SSH. Never capture a full desktop and crop afterward.
4. When no suitable provider exists, prepare the exact Settings destination and observed identity, explain the grant scope, and request only the required approval. SSH routes can attribute capture to `/usr/libexec/sshd-keygen-wrapper` (`com.apple.sshd-keygen-wrapper`), covering the SSH domain beyond one QA executable. Never enable it silently or ask to re-enable an already-authorized app.
5. Keep the granted identity and recheck through the same transport after approval. Check signing identity before blaming rebuilds: identical builds in temporary folders do not prove an identity change, and a stable driver path alone does not prove separate TCC responsibility.
6. Prove readiness with a narrow live capture of a controlled window and inspect the image dimensions and content. A preflight boolean, exit zero, file existence or isolated render is insufficient. During the journey, capture the guide and Settings destination and inspect arrow direction, adjacency, occlusion, text and clutter.

CleanShot's [URL API](https://cleanshot.com/docs-api) can provide bounded captures via `capture-area` (`x`, `y`, `width`, `height`, `display` from lower-left coordinates, `action=annotate`), exported to the private QA directory. Wait for any external-control approval rather than approving on the user's behalf, preserve clipboard and format preferences, and close only the QA annotation.

Inspect captures with the image-viewing tool and record the verdict beside the candidate and image fingerprints. Unattended SDK checks and functional CI stay separately labelled. Missing capture or review blocks UI acceptance.

## Pictures of a native app

A snapshot command draws what its code builds, so a shortcut there shows an app no user has.

- Build each window through the app's own constructors with the app's real dependencies. Never add an optional parameter that only snapshots leave out.
- Load the real page into embedded web views, wait for its ready signal and fail when it never arrives. A blank or placeholder page is not a picture.
- Keep harness windows clear with `alphaValue = 0` and set `ignoresMouseEvents = true`. macOS moves titled windows back onto the display from any off-screen origin, and a clear window still takes the clicks and scrolls of whoever uses that Mac.
- Look at the pictures after every redesign. A passing command only proves that files were written.

## Missing menu bar items and stale app names

Inspect the GUI user's running app, bundle URL, build, crash reports, and `AXExtrasMenuBar` children on the target Mac, comparing button bounds against active displays. Visibility or occlusion claims still need a bounded capture.

For a renamed app, compare installed filename, display metadata, Launch Services selection, and all matching bundle ID registrations (including mounted installers). Refresh each affected Settings pane to verify the label and toggle match the running app, recheck access and sign-in after relaunch, preserve working grants, and remove obsolete copies only when authorized.

## Build and freeze

For scratch renders, resolve Swift binaries using the suite's configuration, scratch path and build flags, never bare `swift build --show-bin-path`. Installed acceptance inspects the exact frozen signed candidate against the tested revision, verifying any updated UI string appears in the rendered capture.

Build the driver once into a mode-700 directory and keep that exact binary after granting automation access so its permission identity does not churn:

```sh
node <plugin-root>/scripts/macos.mjs build --output /private/tmp/qa-native/driver
node <plugin-root>/scripts/macos.mjs freeze --driver /private/tmp/qa-native/driver --contract .agents/qa/macos.json --source-sha256 <project-source-manifest-sha256> --output /private/tmp/qa-native/frozen.json
```

The project build owner verifies a source hash manifest across uncommitted changes before and after the run. `freeze` records that SHA256 plus the installed executable SHA256, code-directory hash, driver SHA256 and driver-source SHA256, and the driver re-verifies the bundle signature and executable on every window call.

Illustrative project contract (sample identifiers only):

```json
{
  "appPath": "/Applications/Example.app",
  "bundleID": "com.example.recorder",
  "targets": {
    "guide": {
      "bundleID": "com.example.recorder",
      "window": { "role": "AXWindow", "descendantIdentifier": "permission-guide" },
      "element": { "role": "AXImage", "identifier": "permission-app-file" }
    },
    "permissionList": {
      "bundleID": "com.apple.systempreferences",
      "window": { "role": "AXWindow", "title": "Accessibility" },
      "element": { "role": "AXList", "path": [0, 1, 2] }
    }
  }
}
```

Resolve exact window titles, roles and identifiers from the frozen app and target OS locale (`inspect` returns roles, identifiers, structural paths and bounds without text). An element selector may match exact accessible `description` or string `value` without exporting that value. Window selectors require an identifier, exact title, or (for frozen-app borderless windows only) one unique `descendantIdentifier`. Zero or multiple matches block actions, while `snapshot` returns zero matches so guide dismissal can be asserted. Store `freeze` under `contract.frozen` in a private run copy, and hash sensitive saved selections in app checks without exporting tokens, emails or URLs.

## API and input scope

```js
const mac = await qa.macos({
  driver: process.env.QA_MACOS_DRIVER,
  contract: runContract,
  mode: "manual-live",
});
const before = await mac.call("snapshot", { target: "appRow" });
qa.assert.equal(before.matches, 0);
await mac.call("drag", { source: "guide", target: "permissionList" });
```

| Operation        | Params and result                                                                                              |
| ---------------- | -------------------------------------------------------------------------------------------------------------- |
| `identity`       | No params. Strict signed-bundle identity, without GUI access                                                   |
| `preflight`      | No params. `guiUnlocked`, `harnessAXTrusted`, `harnessPostEventAccess`, `harnessScreenCaptureAuthorized` (harness facts, not app trust) |
| `snapshot`       | `{target}`. Match count, frames, enabled, selected and numeric values (no text)                                |
| `inspect`        | `{target}`. Scoped roles, identifiers, paths and frames                                                        |
| `capture`        | `{target, output}`. Single visible window (at most 1000x1000 pt) to a private PNG                              |
| `click`          | `{target, allowBackground?}`. CGEvent mouse click (`allowBackground: true` targets only the frozen app, destination must otherwise be frontmost) |
| `press`          | `{target}`. AXPress (kept distinct from pointer clicks)                                                        |
| `drag`           | `{source, target}`. CGEvent drag verifying pasteboard contains only that app URL (`acceptanceVerified: false`) |
| `move`, `resize` | `{target, x, y}` or `{target, width, height}`. Window geometry within an active display                        |
| `hide`, `close`  | `{target}`. Hide selected app or close selected window                                                         |

`call` re-resolves selectors on every request (timeout 2s to 30s, default 10s). Modal dialogs stay for the user, and native drags release mouse buttons on in-process failure (leave margin inside outer deadlines). `observe` reads only, `fixture` restricts input to one temporary `com.example` app, and `manual-live` acts only on the frozen app and System Settings under explicit scope (no `tccutil reset`, direct TCC edits, Keychain dumps, full desktop captures, or retrying rejected approvals).

CLI calls share the API:

```sh
node <plugin-root>/scripts/macos.mjs call preflight --driver /private/tmp/qa-native/driver --contract /private/tmp/qa-native/run.json
node <plugin-root>/scripts/macos.mjs call snapshot --driver /private/tmp/qa-native/driver --contract /private/tmp/qa-native/run.json --params '{"target":"guide"}'
```

Replies use protocol 1 (`status: ok|blocked|error`, exit 0 returned, 2 missing prerequisite, 1 failure). `qa.macos` maps `blocked` to `qa.Blocked`. Projects must assert preflight and check the app's own trust API separately.

## Live acceptance owned by each project

1. Record source, bundle, driver and signature hashes, OS, displays and app permission state on a quiet workspace before authorized changes. Report missing absence-to-grant coverage blocked instead of resetting grants.
2. Start via the app's real Connect entry, poll boundedly for ordered guide appearance, verify the guide does not overlap the destination list, and inspect a narrow capture when making visual claims.
3. Switch panes via real `click` navigation (not `AXPress` or URL opens) to verify guide hide, then move, resize, move across displays, hide, switch apps and close the window via product UI paths.
4. For real Accessibility drops, confirm the target row is absent first, drag the installed `.app` URL from the guide into the list while Settings stays frontmost and the source stays visible, then verify the enabled row, app AX trust and guide dismissal.
5. Exercise microphone and screen-recording consent paths separately (stopping at native OS prompts, never fake dialogs), and keep visual acceptance blocked whenever live narrow captures are unavailable.
6. Quietly restart the same frozen candidate, confirm automatic sign-in settles without re-pairing, compare hashed selections and permissions, recheck fingerprints, and clean up only owned fixtures and windows.

Report functional, live visual, OS consent and preservation coverage separately. Run regressions against a failing prior candidate as a negative control when available, and never claim one that was skipped.

## Unattended CI

The plugin's Linux job runs the QA Node suite and Antigravity reference packaging check, while its Mac job tests signed driver identity, expiry and tamper checks without launching GUI apps or touching TCC or Keychain.

Project CI must run the project's sandboxed Swift suite on macOS alongside Linux adapter or browser tests:

```sh
node <plugin-root>/scripts/macos.mjs test --script .agents/qa/macos-tests.sh --self-test -- /private/tmp/project-scratch
```

Never replace the sandboxed test wrapper with bare `swift test` over SSH, since `sandbox-exec` rules catch port and device restrictions that bare runs miss. Stage every fixture or sibling config file the suite reads into the scratch tree, and keep test servers within the sandbox's allowed localhost ports (serializing tests that share a fixed test port). Enable `NSApplicationCrashOnExceptions` (`-NSApplicationCrashOnExceptions YES` or `UserDefaults.standard.register(defaults: ["NSApplicationCrashOnExceptions": true])`) in `--self-test`, `--snapshot`, and AppKit tests so AppKit exceptions fail immediately instead of silently dropping events, and gate macOS CI with `swift-skills`'s `scripts/swiftui-audit.mjs --rule nsevent-property-mismatch`.

Existing remote owners validate SSH test output with `qa.swiftTests(result, {selfTest: true})` (checking counts, zero skips, and zero AppKit or Objective-C exceptions). Keep real OS consent drops, multi-display placement and installed recovery as separately authorized live journeys.
