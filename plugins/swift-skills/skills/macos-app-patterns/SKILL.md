---
name: macos-app-patterns
description: This skill should be used when user asks to "build a macOS app", "fix AppKit window behavior", "isolate swift test runs", or debug MainActor coordinators, multi-display overlays, menu bar items, or resource teardown.
license: MIT
---

# macOS AppKit and SwiftUI patterns

Practical lifecycle, multi-display, memory teardown, and test isolation rules for macOS apps combining SwiftUI views with AppKit windows, panels, and menu bar items. Pair with `swiftui-best-practices` for SwiftUI views, `swiftui-audit` for static source scans, and `macos-release` for notarized packaging.

## Explicit MainActor coordinators

- Model active sessions, connection phases, and external source ownership with explicit discriminated enums instead of scattered booleans and optional IDs.
- Bind external tabs or companion sources as active only on confirmed activity (`active` or `running`). Passive `preview` or `waiting` states should expose read-only context without claiming ownership so an active session can start immediately or preempt the passive pin.
- Gate every async completion callback (auth polls, start or stop RPCs, background fetches) with a monotonic token or request ID so stale responses never revive torn-down state.
- When buffering events before a remote session ID exists, preserve start and end edges in order so an early termination flushes cleanly once creation completes.

## Multi-display overlays and windows

- On multi-monitor setups, check `selection.intersects(CGRect(origin: .zero, size: screenFrame.size))` before rendering selection frames or floating badges inside each screen-local overlay view so inactive displays draw nothing.
- Clamp floating badges and HUD pills to both lower (`max(..., margin)`) and upper bounds along both axes of the local screen rect so edge selections remain inside visible bounds.
- Place overlay panels on explicit `NSWindow.Level` tiers, reset transient hover or focus overrides on hide, and mark retained AppKit windows (`isReleasedWhenClosed = false`, checked by `swiftui-audit`) before reopening from Dock or updater callbacks.

## Memory and cache teardown

- Explicitly clear cached screenshots, window metadata arrays, and `NSImage` app icons inside `cancel()` and dismissal handlers on capture controllers so cancelled pickers release image buffers immediately.
- Clean up temporary pasteboard items or file handles on confirmed failure or completion, keeping security-scoped file bookmarks separate from session credentials.

## Menu bar items and deterministic snapshots

- Keep `@MainActor` free of blocking Keychain prompts, synchronous disk scans, and tight polling loops while updating `NSStatusItem` strips or menu bar popovers. Verify appearance-aware colors and icons in both light and dark modes.
- A popover shown without activating the app is activated by the first click inside it, on mouse-down. Dismiss it on `NSWorkspace.shared.notificationCenter`'s `didActivateApplicationNotification` only when the activated app's `processIdentifier` is not your own, or it closes before mouse-up and its `Button` actions never run. Close it in the shared window-presenting path, not in each action.
- Verify popover actions with real `CGEvent` clicks (the qa macOS driver's `click` with `allowBackground: true` for a non-activating popover, not `press`) while another app is frontmost, then check the opened window is on screen and the app is frontmost. `AXPress` and direct action calls skip activation and pass even when a real click is dropped. Without post-event access (`CGPreflightPostEventAccess()`, granted under Accessibility), the qa driver returns `blocked` and raw posted clicks drop silently.
- In `NSEvent` local or global monitors with mixed masks, gate type-restricted properties (`keyCode`, `characters`, `clickCount`, `scrollingDeltaX`/`Y`) behind an explicit `event.type` check (checked by `swiftui-audit --rule nsevent-property-mismatch`), enable `NSApplicationCrashOnExceptions` (`-NSApplicationCrashOnExceptions YES`) in `--self-test`, `--snapshot`, `swift test`, and QA launches so AppKit does not silently swallow thrown `NSException`s, and verify popover click fixes in the real built app rather than a stripped minimal repro.
- Provide offscreen `--snapshot` and `--self-test` entry points backed by temporary stores and loopback HTTP stubs so menu bar strips, popovers, panels, and settings views can be visually verified without hardware prompts or live accounts.

## Sandboxed swift test isolation

- Inject temporary storage directories, synthetic clocks, and stubbed transports into coordinators under test so `swift test` never touches user `Application Support`, `UserDefaults`, Keychain UI, microphone permissions, or Accessibility TCC grants.
- Bundle shared configuration JSON fixtures directly with the Swift package resources when running remote builds or `sandbox-exec` tests instead of assuming a wider repository checkout around `Package.swift`.
- Mark tests needing live services or hardware as explicit conditional skips rather than silent passes when fixtures are absent.
