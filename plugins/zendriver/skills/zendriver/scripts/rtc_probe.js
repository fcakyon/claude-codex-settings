// Record a web meeting's realtime traffic for protocol work. Inject it before the page's own scripts run (zd_browse.py
// call --init-script, or agent-browser --init-script), then read window.__rtcProbe over CDP. It logs RTCDataChannel
// messages both ways, WebSocket frames, and messages to and from Workers, because meeting apps carry captions on all three.
(() => {
  if (window.__rtcProbe) return
  const LIMIT = 5000
  const probe = (window.__rtcProbe = { log: [] })
  // Binary frames keep their first 15000 bytes as base64, with the full length in `bytes`.
  const encode = (data) => {
    if (typeof data === 'string') return { text: data.slice(0, 20000) }
    const bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : null
    if (data instanceof Blob) return { blob: data.size }
    if (!bytes) return { json: JSON.stringify(data)?.slice(0, 20000) }
    return { bytes: bytes.length, b64: btoa(String.fromCharCode(...bytes.subarray(0, 15000))) }
  }
  // Never let the probe break the page: a value JSON cannot encode becomes an `error` row.
  const record = (via, label, dir, data) => {
    if (probe.log.length >= LIMIT) return
    let body
    try {
      body = encode(data)
    } catch (error) {
      body = { error: String(error) }
    }
    probe.log.push({ t: Date.now(), via, label, dir, ...body })
  }
  // Listen from construction, so inbound traffic is caught even before the page sends anything.
  const wrap = (name, onCreate) => {
    window[name] = new Proxy(window[name], {
      construct: (target, args, newTarget) => {
        const instance = Reflect.construct(target, args, newTarget)
        onCreate(instance)
        return instance
      },
    })
  }
  const watchChannel = (channel) =>
    channel.addEventListener('message', (event) => record('datachannel', channel.label, 'in', event.data))

  const nativeCreate = RTCPeerConnection.prototype.createDataChannel
  RTCPeerConnection.prototype.createDataChannel = function (...args) {
    const channel = nativeCreate.apply(this, args)
    watchChannel(channel)
    return channel
  }
  const nativeChannelSend = RTCDataChannel.prototype.send
  RTCDataChannel.prototype.send = function (data) {
    record('datachannel', this.label, 'out', data)
    return nativeChannelSend.call(this, data)
  }
  wrap('RTCPeerConnection', (pc) => pc.addEventListener('datachannel', ({ channel }) => watchChannel(channel)))

  wrap('WebSocket', (socket) => socket.addEventListener('message', (event) => record('websocket', socket.url, 'in', event.data)))
  const nativeSocketSend = WebSocket.prototype.send
  WebSocket.prototype.send = function (data) {
    record('websocket', this.url, 'out', data)
    return nativeSocketSend.call(this, data)
  }

  wrap('Worker', (worker) => worker.addEventListener('message', (event) => record('worker', 'worker', 'in', event.data)))
  const nativePost = Worker.prototype.postMessage
  Worker.prototype.postMessage = function (message, ...rest) {
    record('worker', 'worker', 'out', message)
    return nativePost.call(this, message, ...rest)
  }

  probe.summary = () => {
    const counts = {}
    for (const row of probe.log) {
      const key = `${row.via}|${row.label}|${row.dir}`
      counts[key] = (counts[key] ?? 0) + 1
    }
    return counts
  }
})()
