# Manifest V3 runtime pitfalls

Common failure modes in Manifest V3 service workers, lifecycle bridges, and popups. Read this before shipping background state machines, reconnect loops, or compact popup interfaces.

## Cold-start service worker readiness

Event listeners in a Manifest V3 service worker often fire on wakeup before startup lookups resolve. Async APIs such as `chrome.runtime.getPlatformInfo()` or initial `chrome.storage` reads leave module-level flags unset during the first millisecond of activation.

- Cache a single startup promise (`const platformReady = chrome.runtime.getPlatformInfo().then(...)`) at module evaluation time and mark readiness only after it resolves.
- Gate every listener and deferred retry behind that promise, forwarding explicit target arguments captured before awaiting readiness so the worker does not act on unrelated state when resumed.
- Keep one explicit readiness gate before opening a WebSocket, connecting Native Messaging, or starting tab capture so wakeup events never race startup configuration.

## Tab-exit lifecycle for passive tabs

Companion desktop or backend integrations often distinguish between an active session and a lightweight preview or waiting state.

- Forward `idle` or `ended` transitions when a tracked tab closes (`tabs.onRemoved`), navigates away from the host URL, or changes origin, even if that tab only reached a `preview` or `waiting` phase.
- Missing exit notifications on passive tabs cause companion apps to keep stale preview state pinned after the tab closes.
- Treat confirmed active states as stronger ownership signals than preview presence so a newly opened active session is never blocked by an idle preview tab.

## Guarding discarded and unloaded tabs

Chrome unloads inactive background tabs (`tab.discarded === true` or `tab.status === "unloaded"`) to conserve memory. Messaging or injecting scripts into unloaded tabs throws or hangs when only `tab.discarded` is checked.

- Check both `Boolean(tab.discarded)` and `tab.status === "unloaded"` before calling `chrome.tabs.sendMessage`, `chrome.scripting.executeScript`, or `chrome.tabCapture.capture`.
- Skip unloaded tabs quietly during periodic polling rather than counting them as connection errors.

## Alarm-backed single-flight reconnects

- Schedule service worker retries with `chrome.alarms` paired with one shared reconnect guard (`let connectPromise = null`) so overlapping wakeup events never open duplicate sockets or native ports.
- Clear reconnect alarms once a healthy session connects, and re-arm them cleanly on disconnect.

## Compact popup verification

Extension popups frequently render at narrow widths and inherit host OS appearance changes.

- Test every popup view at `320px` and `390px` viewport widths in both light and dark color schemes.
- Verify status pills, long account emails, and multi-action footers wrap cleanly without horizontal overflow or clipped labels.
- Check button and caption contrast directly in dark mode rather than reusing light-mode borders or muted text tokens unchanged.
