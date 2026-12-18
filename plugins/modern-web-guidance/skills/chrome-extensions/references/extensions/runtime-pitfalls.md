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

## Store updates for a worker that stays awake

Chrome installs a downloaded Web Store update only when the extension's process shuts down while idle, and it retries only at that moment. A worker woken by a 30 second alarm, a WebSocket keepalive, or content scripts that message every few seconds never shuts down, so users keep the old build until Chrome restarts.

- Save a flag from `chrome.runtime.onUpdateAvailable` in `chrome.storage.session`, so a worker that restarts still knows an update is waiting.
- Call `chrome.runtime.reload()` from a periodic alarm once nothing would break. It installs the pending update at once. Create that alarm in `onUpdateAvailable`, since a worker kept awake by a socket or messages may have none.
- Ask Chrome whether served tabs (`chrome.tabs.query`), popups, side panels, offscreen documents or extension pages (`chrome.runtime.getContexts`) and long jobs are open, instead of trusting worker memory. A worker that just woke has not heard from its content scripts yet.
- Filtering `chrome.tabs.query` by `url` returns no tabs without the `tabs` permission or host permissions for those URLs (see `permissions.md`), so the check would reload under open pages.
- Run the check after the alarm's own handler settles. Chrome removes a one-shot alarm before its listener runs, so a concurrent check misses the job that alarm starts and can reload in the middle of it.
- Keep in-flight work in `chrome.storage.local` under a marker such as `activeJob`, skip the reload while it is set, and clear it when startup resumes or ends the job, so neither a reload nor a crash loses or blocks anything.
- Close offscreen documents when their work ends. One kept open for good also blocks the update for good.
- Never poll `chrome.runtime.requestUpdateCheck()` to detect a pending update. Chrome throttles it to about one call per 5 hours.
- Ship the handler early. Builds without it leave every later update waiting for an idle worker or a browser restart.

```js
chrome.runtime.onUpdateAvailable.addListener(() => {
  chrome.storage.session.set({ updateReady: true })
  chrome.alarms.create('applyUpdate', { periodInMinutes: 1 })
})
chrome.alarms.onAlarm.addListener((alarm) => handleAlarm(alarm).finally(applyReadyUpdate))

async function applyReadyUpdate() {
  const [{ updateReady }, { activeJob }] = await Promise.all([
    chrome.storage.session.get('updateReady'),
    chrome.storage.local.get('activeJob'),
  ])
  if (!updateReady || activeJob) return
  const [tabs, pages] = await Promise.all([
    chrome.tabs.query({ url: SERVED_URLS }),
    chrome.runtime.getContexts({ contextTypes: ['POPUP', 'TAB', 'SIDE_PANEL', 'OFFSCREEN_DOCUMENT'] }),
  ])
  if (!tabs.length && !pages.length) chrome.runtime.reload()
}
```

A version folder in the profile's `Extensions/<extension-id>/` directory newer than the one `chrome://extensions` shows means Chrome downloaded an update but has not installed it.

## Compact popup verification

Extension popups frequently render at narrow widths and inherit host OS appearance changes.

- Test every popup view at `320px` and `390px` viewport widths in both light and dark color schemes.
- Verify status pills, long account emails, and multi-action footers wrap cleanly without horizontal overflow or clipped labels.
- Check button and caption contrast directly in dark mode rather than reusing light-mode borders or muted text tokens unchanged.
