# Live Meeting Tests

`zd_browse.py call` joins a Google Meet, Zoom or Teams web call in Chrome with a fake camera and a WAV file as the microphone, holds it for `--minutes`, and can admit waiting guests. Use it to give a meeting tool under test a real call with real speech and real caption traffic.

Set `ZD=<skill-dir>/scripts/zd_browse.py` and `RUN="uv run --no-project --with zendriver python"` for the recipes below.

## What the command does

- Starts Chrome with fake camera and microphone devices, grants their permissions, and plays `--audio` as the microphone.
- Clicks through the join screen as a guest, types `--name`, and joins. It exits 1 with the last page state when it cannot reach the call within 2 minutes. Once in the call it only reads state, so an ended call is never rejoined.
- Prints JSON progress lines on stderr. The first is `{"event": "cdp", "address": "127.0.0.1:<port>"}`, so other tools can attach while the call runs. State changes follow, and stdout gets `{"url", "joined", "admitted"}` at the end.

## Audio input

Chrome reads a 16-bit PCM WAV and loops it. Append `%noloop` to the path to play it once.

```bash
ffmpeg -i speech.mp3 -ac 1 -ar 48000 -sample_fmt s16 voice.wav
```

## Google Meet: host and guest

The host needs a Google account, so give it a signed-in persistent profile (see `google-login` in [SKILL.md](../SKILL.md)). The guest stays anonymous in a throwaway profile.

```bash
# Host: create a meeting, join it and admit guests for 10 minutes
xvfb-run -a --server-args="-screen 0 1280x900x24" $RUN $ZD call https://meet.google.com/new \
  --profile ~/.config/my-app/chrome --headed --admit --minutes 10 --audio host.wav

# Guest: read the meeting URL from the host's first "state" line, then join anonymously
xvfb-run -a --server-args="-screen 0 1280x900x24" $RUN $ZD call https://meet.google.com/<code> \
  --headed --name "Test Guest" --minutes 8 --audio guest.wav
```

Meet sometimes refuses anonymous guests with "You can't join this video call". It is environmental, not a script bug: wait a minute and retry the guest, or start a fresh host meeting.

## Zoom and Teams guests

Open Zoom's browser client directly so it skips the desktop app prompt, and add `?pwd=<passcode>` from the invite when the meeting has one. For Teams, pass the full invite link: the step script presses "Continue on this browser" on its launcher. Hosts still admit guests unless the waiting room or lobby is off.

```bash
xvfb-run -a --server-args="-screen 0 1280x900x24" $RUN $ZD call https://app.zoom.us/wc/join/<meeting-id> \
  --headed --name "Test Guest" --minutes 5 --audio guest.wav
xvfb-run -a --server-args="-screen 0 1280x900x24" $RUN $ZD call "<teams-invite-url>" \
  --headed --name "Test Guest" --minutes 5 --audio guest.wav
```

## Inspecting caption and WebRTC traffic

`--init-script` registers a JavaScript file that runs before the page's own scripts on every document. The bundled [rtc_probe.js](../scripts/rtc_probe.js) records data channel, WebSocket and Worker messages in `window.__rtcProbe.log` (capped at 5000 rows).

```bash
xvfb-run -a --server-args="-screen 0 1280x900x24" $RUN $ZD call https://meet.google.com/<code> \
  --headed --name "Probe" --minutes 10 --init-script <skill-dir>/scripts/rtc_probe.js 2> call.log &

# Attach over CDP while the call runs
sleep 15
PORT=$(grep -m1 '"event": "cdp"' call.log | python3 -c "import json, sys; print(json.load(sys.stdin)['address'].split(':')[1])")
agent-browser --session rtc-probe --cdp "$PORT" eval "JSON.stringify(__rtcProbe.summary())"
agent-browser --session rtc-probe --cdp "$PORT" eval "JSON.stringify(__rtcProbe.log.slice(-20))"
agent-browser --session rtc-probe close
```

`summary()` counts rows by `via|label|dir`, for example `datachannel|captions|in`, which shows which channel to decode. Text frames land in `text`, structured Worker messages in `json`, and binary frames as base64 in `b64` with their full length in `bytes`. Closing the `agent-browser` session detaches without stopping the call.

To test a browser extension's capture code instead, pass its built main-world script (the file its manifest injects with `"world": "MAIN"`) as `--init-script`. The page runs that code before its own scripts, as with the extension installed, but without `chrome.*` APIs, so code that messages its service worker needs a stub.
