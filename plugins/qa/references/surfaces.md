# Proof by surface

| Surface      | Outcome to observe                                                                                                                           | Execution                                                                                                     |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Website      | Visible result, route, persistence, mobile and localized flows                                                                               | Chromium, Playwright WebKit and HTTP                                                                                          |
| Touch        | Gesture outcome while the finger is down, after release, and page scroll                                                                     | Real touch points on an emulated phone                                                                        |
| Voice        | Provider transcript of a spoken clip, audible reply, quiet silence, closed session                                                           | Scripted microphone, output meter and provider API, see [voice](voice.md)                                     |
| Onboarding   | Each step's saved state, resume after reload, return after sign-in, first real outcome                                                       | Fresh account and empty browser storage                                                                       |
| Extension    | Built package, background auth, content-script UI and effect on host page                                                                    | Chrome for Testing and real backend                                                                           |
| Provider     | Expected session and successful authorized action                                                                                            | Saved session, scoped cookie recovery, ordinary login                                                         |
| Video        | Decoded frames, advancing time, bounded seek/stall counts across audio or track changes, keyframe cadence, Range delivery, and selected skip | Real provider subscription/player or bundled media                                                            |
| Backend      | HTTP contract, committed state, retries and rejection                                                                                        | Existing integration process or sandbox API                                                                   |
| MCP server   | Metadata, a 401 whose `WWW-Authenticate` names `resource_metadata`, consent through the real sign-in UI, and one successful tool call        | Real HTTP and browser                                                                                         |
| MCP App view | The `ui://` resource renders and acts under its declared CSP. Behavior only a real host provides stays blocked coverage                      | A small host page that loads the resource in a sandboxed iframe                                               |
| Realtime     | Every device shows the same record after each action and after one device reconnects                                                         | One browser context per device on one shared record, expecting the stored record rather than the pushed event |
| Database     | Read-after-write and cleanup                                                                                                                 | Disposable DB, read-only assertions                                                                           |
| Remote MCP   | OAuth metadata, stateless JSON, expected tool outcomes and widget resources                                                                  | `qa.mcp` against the public proxy or a disposable server                                                      |
| Auth/credits | Login/logout, protected denial, first debit, repeat-free, insufficient/unlimited                                                             | Normal account and disposable ledger                                                                          |
| Android      | UI/action outcome on explicit device and assertion count                                                                                     | ADB and project Espresso/UI Automator                                                                         |
| macOS        | Positive scratch test count, then real native actions and app-owned permission checks on one frozen installed build                          | Sandboxed `swift test`, nonmutating CI contract checks, separate [manual native acceptance](macos.md)         |
| AI output    | Non-empty result for input that has one, and empty, refused and failed answers each in their own state, never complete with zero items       | Real model call on fixed input                                                                                |

Visual evidence must show the changed element. Scroll its actual container into view or render tall enough to include it, then inspect the image. A fixed-size screenshot of the top of a settings form does not verify a changed row below the fold.

When a view follows a linked record after a rename or merge, use different values for the original label and the current name. Perform the mutation and reload. For an imported catalog item that retains its source label, check the stored value, resolved ID, visible link and export:

```js
assert.equal(source.label, "WH-02")
assert.equal(resolved.id, survivor.id)
await row.getByRole("link", { name: "West depot", exact: true }).waitFor()
assert.equal(exportedRow.location, "West depot")
```

For a record-scoped panel, give two records different saved text. Check an empty record with the other record’s history present, then send from the first and hold its response while opening the second. Release the response and verify the visible text, draft, error state and saved record IDs. Reopen the first record to check that its own reply survived. Use the same account for both fixtures to catch selection bugs that account isolation tests miss.

Exercise long labels inside their actual control on desktop and phone. A page can fit the viewport while text spills over the next row. Use `qa.assertLabelFitsHeight(control, labelSelector)` for a bounded trigger, check its neighboring actions remain reachable and open the menu to verify the full option name. Calibrate with a wrapping label and the intended clipped or multiline layout.

For remote MCP, run OAuth discovery and negative checks, then use a disposable grant for the server contract and real tool calls. Assert structured results tied to a known fixture, verify icon image URLs resolve without falling back to an HTML shell, and check retired paths return 404 cleanly. Use a separate grant for rotation, replay and revocation cases. Open the connector in each supported host to verify consent, displayed account, view rendering and a real interactive action. The HTTP checks in the [runner](runner.md#remote-mcp) can identify failures before the host journey, and the `compliance` plugin covers OAuth/OWASP transport headers, secrets, and Limited Use privacy checks (`casa-audit`).

For a repaired bug, reproduce its trigger against the old behavior before changing the expectation. Extend the existing owner at the boundary that failed, then prove the repaired outcome and a nearby case that must remain distinct. A runner change belongs in the shared plugin only when the mechanism is reusable. Project selectors, provider tab selection and extraction rules stay in the project suite. Add the case or its owner command to the project CI selection and confirm it appears in `report.selected`. Native owner regressions require a macOS CI job running the actual Swift suite. Linux adapter checks and browser journeys do not cover a Mac coordinator, even when they exercise a similar sign-in flow. Keep native scratch tests, protocol checks and installed acceptance as separate evidence.

For browser extension tab selection, a tab returned by Chrome is not necessarily ready for script injection. Restored tabs can be `status: "unloaded"` with `discarded: false` even when host access is granted. Test the observed state before a loaded tab and with no loaded candidate. Assert the successful provider read and that fallback touches only tabs the relay owns. Permission denial, sign-out and an unloaded document are different failures. Fixtures should model the relevant Chrome query filters and injection failure rather than return a ready tab unconditionally.

For generated records and reruns, test a partially accepted result that rewords a previously saved record. Assert stored record identities, retained user edits and a nearby distinct record, rather than only the visible row count. When existing data needs a repair, exercise the old data through the migration and a second run to check preservation and idempotence.

For evidence links, use an actual API-backed source in a disposable instance. Follow the link to its destination, assert the source record and cited passage or timestamp, then reload. Include a zero offset when it is valid and verify source-free or unavailable evidence does not produce a fabricated jump. A callback spy alone does not prove route wiring or destination selection.

For localized text regressions, extend the existing affected journey with representative supported-language inputs and explicit expected outcomes for display, search, input, copy or formatting as applicable. Select a stable content identity rather than the first search result. Exercise the actual page/content language and direction, not only browser preferences. Assert the expected rendered or copied value without applying the same transformation as the implementation. Include visual inspection when glyphs, clipping or bidirectional layout matter.

Build the exact extension candidate and record its version. Do not modify it to bypass auth or replace provider responses. Have the build record its source commit and block extension cases when it differs from the tested revision, since the version does not change with every commit. When content scripts hook page APIs at `document_start`, pin the built bundle hashes in a test and update them only after a live acceptance, because a build change can make the hooks run after the page created its objects. Build third-party page fixtures from a real session, including the redirect chain, final URL and frame structure (iframes, shadow roots), and refresh them when field logs show the vendor changed. A fixture on a guessed DOM, such as a top-document button for a page inside a vendor iframe, passes while production fails, so treat it as blocked coverage. Popup state and provider-site UI are separate observations. Fullscreen, subtitles, title changes and reconnect need explicit journeys when supported. A toolbar is not playback proof.

Media helpers observe dimensions, frames, time, stability across state transitions, and discontinuous skips. Checking only initial `currentTime` advance misses seek storms, buffering stalls, and clock-drift loops triggered when viewers unmute, cross a split threshold, switch tracks, or wrap around a loop. Use `qa.media.assertAutoplayReady` to catch frameworks (such as React) that omit the HTML `muted` content attribute or `playsinline`/`autoplay` attributes required by iOS WebKit, use `qa.media.withNetworkThrottle` to catch mobile bandwidth saturation across multiple concurrent streams, and prefer a single stacked/composite `<video>` decoded onto `<canvas>` (with lazy Web Audio tracks) over two simultaneous `<video>` elements for mobile comparison sliders. Use `qa.media.assertPlaybackStability` across each in-place interactive transition for at least two sync-cooldown windows (`>= 1.5s`), verifying bounded `seeking`/`waiting`/`stalled` counts, target `readyState`, advancing decoded frames, circular sync drift for multi-stream comparators, and expected `playbackRate` on unmuted media (or override `expectedPlaybackRate` / `minReadyState` for custom speeds or streaming buffers). Trigger views that replace the `<video>` element before calling, and seek before a filter interval before observing the product acting, since a test-issued seek cannot count as a skip.

Verify media encoding and HTTP delivery alongside browser playback: run `qa.media.probeMediaAsset` to catch sparse keyframe intervals (which stall seeks) and missing MP4 `faststart` (`moov` before `mdat`), run `qa.media.assertRangeSupport` to confirm HTTP `206 Partial Content` with a real media `Content-Type` instead of an SPA fallback, and check that poster images match the intended initial frame rather than a post-edit frame. Unavailable titles, DRM, subscriptions and provider login failures must retain evidence and explain the precise limitation.

Invoke existing backend tests with `qa.command`. Require tests to execute because a no-match filter may exit 0, and report skipped tests as blocked. `qa.command` children find `node` on `PATH`, not the runner's Node, so pass `process.execPath` when the version matters. SQLite helpers open read-only. Mutate through application routes and restore test records in `finally`. Never treat production databases as disposable or send test purchases/webhooks to live billing.

Android requires explicit serial, installed app and test runner. `qa.androidInstrumentation` runs `adb -s <serial> shell am instrument -w -r <runner>` and requires positive `OK (N tests)` output. Project instrumentation owns UI assertions. Physical DRM/hardware playback needs a compatible physical device. Appium can run through `qa.command` when the project already uses it.

Run macOS app tests as `swift test` through `qa.command` in a scratch copy, under `sandbox-exec` that denies network except fixture ports and denies the app's data, Keychain and TCC paths. Tests never install, sign or launch the app. Require exit 0 and a positive count in the XCTest `Executed N tests` or Swift Testing `Test run with N tests` summary, and report skips as blocked. An ad hoc signed rebuild can invalidate macOS permissions and saved Keychain access. Installing is its own explicitly authorized step. Check trust through the running app as well as the Settings row, with the exact binary and signature frozen through consent and restart.

Mouse events and Playwright `tap()` never hold, drag or let the browser take a gesture over for scrolling, so touch interactions need `qa.touchGesture` on a page set up with `qa.emulateTouch`.

Assert the `during` sample as well as `after`, since a hold that only acts on release passes an after-only check. `pointercancel` in `events` means the browser took the gesture over for scrolling, which ends drags that `touch-action` lets through. Cover both outcomes: gestures that drive the control must not scroll, and vertical swipes over it must still scroll. Use the `qa.gestures` hold, hold-then-drag on each axis, sideways swipe, jittery sideways start, and fast and slow vertical swipes. A page at the top cannot scroll for a downward finger, so assert `scrolled` with upward finger moves. Navigate again before each gesture so earlier state does not carry over. Emulated touch never opens the long-press menu, so check it on a real device.

Onboarding journeys start from a new account, following [sessions](sessions.md), and clear the app origin's cookies and storage first. Walk every step through the UI and assert what each step saved, not only the next screen. Reload in the middle and assert the flow resumes at the same step with the entered values, step back once, and cross sign-in to confirm it returns to the same step. Finish with the first real outcome, such as a created item or a first result, and check the funnel events in order with `qa.telemetry`. Then repeat the visit with the same account and assert what the app promises for returning users.

Keep missing integrations blocked until scripts exist. Do not create fake Android, payment, OAuth or provider cases to fill a coverage table.

For automatic actions such as auto start, sync or join, assert a time budget from trigger to observed outcome, since an eventual-outcome check passes a sync that finishes minutes late.

A provider can accept a connection and refuse the session a moment later, for example on quota, so a connection proves nothing until real output arrives. Cover refusal, a close in the middle of a stream and quota after accept with fault fixtures, and assert the bound: one outage gives one user-facing error and a fixed number of retries, not a log or file per attempt.

For shared provider quotas, count calls at the provider fixture. Return a 429 with a known retry delay, then add work under the same quota. Assert zero further calls until expiry and successful completion afterward. If a record can change in flight, edit it before returning the 429 and verify the retry processes the new revision.

For screens that open or list user data, seed the largest record a real user has and hold the action to a time, request and size budget with `qa.assertPerformance`. An outcome check passes a screen that shows the right rows after eleven seconds. See [speed and size](runner.md#speed-and-size).

For anonymous public pages and background widgets, assert request budgets with `qa.assertRequestBudget(page, { forbidden, max }, run)` so guest visits issue zero calls to `/user/profile`, `/support/identity`, or session-polling endpoints. On streaming 404 or expired-session fault fixtures, bound retries (such as `<= 2` attempts) with `qa.assertRequestBudget` and surface a single recovery prompt instead of an unbounded retry storm. For web OAuth redirect flows, run `qa.checkOAuthRedirect({ startUrl, callbackUrl, origin, locales })` to verify PKCE `S256`, `SameSite=Lax`, `HttpOnly`, `Max-Age >= 600`, `Cache-Control: no-store`, open-redirect rejection, and `3xx` recovery back to `<origin>` with cleared state cookies and zero session cookies on missing state, mismatched state, and `error=access_denied` cancellation.

Live acceptance gates name the platform behavior they rely on, such as which browser API a provider page calls, and check it first. When it breaks, fail with that assumption named, so a platform change is not read as a product regression.

For a provider regression, compare the same browser and cookies with and without restored origin databases before assuming bot detection or changing browser identity. Verify actual media frames after the repair. A successful DRM capability call alone does not prove playback.

Record the actual package, revisions and hashed account/profile/device context so identity changes are not mistaken for deployment regressions. Use network/media metadata when screen capture affects protected playback.

## Model decisions that skip user content

Build a pair that differs in one place. For a transcript filter, start with an unusable transcript and restore one clear exchange in a copy. If the filter processes windows, put the exchange across a window boundary. In a bounded live check, import both through the configured provider and check the saved state. A filter that promises to preserve useful content should skip the first transcript and keep the second.

Record the reviewer’s keep or skip decision separately from the reason. A test recording can deserve a skip even when its caption language is correct. Keep review labels out of model inputs. With the prompt fixed, have a reviewer label fresh examples from both the flagged and kept groups. Report valid items skipped and unusable items kept. A repeat run measures agreement with the earlier run.

## Scrolling and sticky controls

A page can fit horizontally while an inner pane grows past its parent and hides the last action. Use enough items to overflow after a real interaction. Bring the center of the pane into view with user input. Pick small endpoint controls inside the pane and a persistent control outside it. Check the layout before clicking, focusing, setting `scrollTop` or using `scrollIntoView`, which can move an otherwise unreachable control.

```js
for (const [width, height] of [[1280, 720], [390, 664], [844, 390]]) {
  await page.setViewportSize({width, height})
  await qa.assertScrollReachable(page, {
    scroller: '#history', first: '#oldest', last: '#newest', pinned: '#reply'
  })
}
```

Run the same isolated journey twice with `project-qa run --filter history.scroll --browser chromium` and `--browser webkit`. Inspect the engine in each report. Use a fresh fixture for each run when the journey writes data. Keep Chromium CDP touch gestures (`qa.emulateTouch`) in separate cases from WebKit sheet and form geometry checks so WebKit runs do not fail on CDP touch setup. Use `input: "touch"` with the same endpoint selectors in Chromium. The check fails if an ancestor moves while the intended pane stays put. For a composer, shrink and offset the visual viewport in the fixture and use the composer or Send button as `pinned`. Repeat keyboard and momentum issues on the affected device. After enlarging a window with an open phone sheet, type into the composer to catch a leftover inert background.

Then check that the page holds still once the reader stops:

```js
await qa.assertScrollStability(page)
```

A title that appears in a sticky bar, or a header that shrinks, resizes the page while it scrolls. The page then jumps, and in a Mac or iOS web view WebKit can keep painting it away from where it takes clicks, so a name on screen does nothing and the empty space under it opens the link. The DOM reports the right positions all along, so a DOM or Playwright click passes. This check fails on the cause in both engines. Seeing the misplaced clicks themselves takes a capture of the real app window. Let the changing part float with `position: absolute` over room the bar makes by moving its `top`, and keep its size in the flow constant. Turning scroll anchoring off makes the content jump by the size of the change instead. Cancelling that jump with a negative margin still moved the page back near its end in WebKit.

Native `date`, `month`, and `time` inputs keep wider intrinsic chrome in iOS and WebKit than desktop browsers. Check multi-column date forms at `390` px and `320` px with `qa.assertControlFit`. Run `qa.assertControlFit(page, {root: 'dialog, [role="dialog"]', checkHitTarget: true})` after scrolling representative controls into view and assert `fit.hitChecked > 0` so covered buttons or inputs fail immediately, and avoid `contain: layout`, `paint`, `strict`, or `content` on ancestors that host `position: fixed` sheets.

For sign-in, check the first successful callback response with `qa.assertDirectRedirect` when the product promises a direct return. Verify the active session and the selected view after reload. A provider can serve an error page with HTTP 200. Check the actual consent or sign-in screen separately from the app’s redirect contract.
