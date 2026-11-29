import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

const run = promisify(execFile)
const script = new URL('../skills/opendesk-support/scripts/opendesk.mjs', import.meta.url).pathname
const SECRET_KEY = 'od_live_1234567890abcdef_super_secret_token_value'

test('opendesk CLI reads status, chats, ticket messages/activities without leaking secrets', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'opendesk-cli-'))
  const ticketUrls = []
  let denyTickets = false
  const server = createServer((req, res) => {
    res.setHeader('content-type', 'application/json')
    if (req.headers.authorization !== `Bearer ${SECRET_KEY}` || req.headers['od-workspace'] !== 'ws-123') {
      res.writeHead(401).end(JSON.stringify({ code: 'unauthorized' }))
      return
    }
    if (req.url === '/v1/workspace') {
      res.end(JSON.stringify({ id: 'ws-123', name: 'Demo Workspace' }))
    } else if (req.url === '/v1/ai/config') {
      res.end(JSON.stringify({ enabled: true, provider: 'anthropic' }))
    } else if (req.url === '/v1/ai/knowledge') {
      res.end(JSON.stringify({ data: [{ id: 'k-1', name: 'Repository knowledge abc', status: 'ready' }] }))
    } else if (req.url?.startsWith('/v1/tickets?')) {
      ticketUrls.push(req.url)
      if (denyTickets) {
        res.writeHead(403).end(JSON.stringify({ code: 'forbidden', detail: `bad key ${SECRET_KEY}` }))
        return
      }
      res.end(JSON.stringify({
        data: [{ id: 't-1', number: 14, channel: 'chat', status: 'open', subject: 'Hello team', contact: { name: 'Visitor' }, last_message_at: '2026-11-29T09:34:40Z' }],
        next_cursor: null,
      }))
    } else if (req.url === '/v1/tickets/t-1') {
      res.end(JSON.stringify({ id: 't-1', number: 14, channel: 'chat', status: 'open', subject: 'Hello team', custom: { ai_handoff: true, ai_handoff_at: '2026-11-28T07:44:05Z', ai_handoff_bot: 'Support' } }))
    } else if (req.url === '/v1/tickets/t-1/messages') {
      res.end(JSON.stringify({
        data: [
          { id: 'm-1', kind: 'reply', sender_type: 'contact', body_html: '<p>Need help &amp; info<br>Line 2</p>', created_at: '2026-11-29T09:34:05Z' },
          { id: 'm-2', kind: 'reply', sender_type: 'system', body_html: '<p>Forwarded to team.</p>', created_at: '2026-11-29T09:34:08Z' },
        ],
      }))
    } else if (req.url === '/v1/tickets/t-1/activities') {
      res.end(JSON.stringify({
        data: [{ id: 'a-1', type: 'ai_handoff', data: { rule: 'needs_human', bot: 'Support' }, created_at: '2026-11-29T09:34:08Z' }],
      }))
    } else {
      res.writeHead(404).end(JSON.stringify({ code: 'not_found' }))
    }
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')

  try {
    const devRoot = path.join(root, 'devroot')
    const appDir = path.join(devRoot, 'demo-app')
    await mkdir(path.join(appDir, 'support/nested'), { recursive: true })
    await writeFile(path.join(appDir, 'support/opendesk.json'), JSON.stringify({
      url: `http://127.0.0.1:${server.address().port}`,
      workspaceId: 'ws-123',
      brandId: 'brand-1',
      widgetId: 'widget-1',
      botId: 'bot-1',
    }))
    await writeFile(path.join(appDir, '.env'), `OPENDESK_API_KEY=${SECRET_KEY}\nOPENDESK_WIDGET_SECRET=widget-secret-value\n`)
    const cleanEnv = { ...process.env, OPENDESK_DEV_ROOT: devRoot }
    delete cleanEnv.OPENDESK_API_KEY

    const stOk = await run(process.execPath, [script, 'status', '--root', appDir, '--json'], { env: cleanEnv })
    assert.doesNotMatch(stOk.stdout, new RegExp(SECRET_KEY))
    assert.doesNotMatch(stOk.stdout, /widget-secret-value/)
    const parsedStatus = JSON.parse(stOk.stdout)
    assert.equal(parsedStatus.keyPrefix, 'od_live_12345678…')
    assert.equal(parsedStatus.capabilities.settings_read, true)
    assert.equal(parsedStatus.capabilities.tickets_read, true)

    denyTickets = true
    const stDenied = await run(process.execPath, [script, 'status', '--app', 'demo-app', '--json'], { env: cleanEnv })
    assert.doesNotMatch(stDenied.stdout, new RegExp(SECRET_KEY))
    const parsedDenied = JSON.parse(stDenied.stdout)
    assert.equal(parsedDenied.capabilities.settings_read, true)
    assert.equal(parsedDenied.capabilities.tickets_read, false)
    assert.equal(parsedDenied.probes.tickets.status, 403)
    assert.match(parsedDenied.probes.tickets.error.detail, /\[REDACTED\]/)
    denyTickets = false

    const chatsRes = await run(process.execPath, [script, 'chats', '--json'], { cwd: path.join(appDir, 'support/nested'), env: cleanEnv })
    assert.match(chatsRes.stdout, /Hello team/)
    assert.match(ticketUrls.at(-1), /sort=last_message_at/)
    assert.match(ticketUrls.at(-1), /order=desc/)
    assert.match(ticketUrls.at(-1), /channel=chat/)

    const chatText = await run(process.execPath, [script, 'chat', 't-1', '--root', appDir], { env: cleanEnv })
    assert.match(chatText.stdout, /Need help & info\nLine 2/)
    assert.match(chatText.stdout, /ai_handoff/)
    assert.doesNotMatch(chatText.stdout, /<p>/)

    const chatRaw = await run(process.execPath, [script, 'chat', 't-1', '--root', appDir, '--raw', '--no-activities'], { env: cleanEnv })
    assert.match(chatRaw.stdout, /<p>Need help &amp; info<br>Line 2<\/p>/)
    assert.doesNotMatch(chatRaw.stdout, /Activities:/)
  } finally {
    server.closeAllConnections()
    await new Promise((r) => server.close(r))
    await rm(root, { recursive: true, force: true })
  }
})

test('opendesk CLI replies, notes, drafts, ticket updates, settings patch, redaction, and --dry-run', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'opendesk-cli-write-'))
  const requests = []
  const server = createServer(async (req, res) => {
    const chunks = []
    for await (const c of req) chunks.push(c)
    const bodyText = Buffer.concat(chunks).toString()
    requests.push({ method: req.method, url: req.url, headers: req.headers, body: bodyText ? JSON.parse(bodyText) : null })
    res.setHeader('content-type', 'application/json')
    if (req.url === '/v1/tickets/t-2/messages' && req.method === 'POST') {
      res.writeHead(201).end(JSON.stringify({ id: 'msg-new', created_at: '2026-11-29T10:00:00Z' }))
    } else if (req.url === '/v1/tickets/t-2/draft' && req.method === 'PUT') {
      res.end(JSON.stringify({ ticket_id: 't-2', body_html: '<p>Drafted</p>' }))
    } else if (req.url === '/v1/tickets/t-2' && req.method === 'PATCH') {
      res.end(JSON.stringify({ id: 't-2', number: 2, status: 'pending' }))
    } else if (req.url === '/v1/workspace') {
      res.end(JSON.stringify({ id: 'ws-w', name: req.method === 'PATCH' ? 'Renamed' : 'WS' }))
    } else if (req.url === '/v1/ai/config') {
      res.end(JSON.stringify({ enabled: true }))
    } else if (req.url === '/v1/ai/knowledge') {
      res.end(JSON.stringify({ data: [] }))
    } else if (req.url === '/v1/brands/brand-1') {
      res.end(JSON.stringify({ id: 'brand-1', name: req.method === 'PATCH' ? 'Renamed Brand' : 'Brand' }))
    } else if (req.url === '/v1/widgets/widget-1' && req.method === 'GET') {
      res.end(JSON.stringify({ id: 'widget-1', secret_available: false, secret: 'should-never-leak', settings: { position: 'right' } }))
    } else if (req.url === '/v1/widgets/widget-1' && req.method === 'PATCH') {
      res.end(JSON.stringify({ id: 'widget-1', settings: { position: 'left' } }))
    } else if (req.url === '/v1/ai/settings' && req.method === 'PATCH') {
      res.end(JSON.stringify({ widget_max_replies: 5 }))
    } else if (req.url === '/v1/bots/bot-1') {
      res.end(JSON.stringify({ id: 'bot-1', name: req.method === 'PATCH' ? 'Helper' : 'Bot' }))
    } else if (req.url === '/v1/custom/action' && req.method === 'POST') {
      res.end(JSON.stringify({ ok: true }))
    } else {
      res.writeHead(404).end('{}')
    }
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')

  try {
    await mkdir(path.join(root, 'support'))
    await writeFile(path.join(root, 'support/opendesk.json'), JSON.stringify({
      url: `http://127.0.0.1:${server.address().port}`,
      workspaceId: 'ws-w',
      brandId: 'brand-1',
      widgetId: 'widget-1',
      botId: 'bot-1',
    }))
    await writeFile(path.join(root, '.env'), `OPENDESK_API_KEY=${SECRET_KEY}\n`)
    const cleanEnv = { ...process.env }
    delete cleanEnv.OPENDESK_API_KEY

    // Dry runs send zero HTTP requests
    const dryReply = await run(process.execPath, [script, 'reply', 't-2', '--root', root, '--text', 'Hi <team>', '--status', 'pending', '--dry-run'], { env: cleanEnv })
    assert.equal(JSON.parse(dryReply.stdout).body.body_html, '<p>Hi &lt;team&gt;</p>')
    const drySet = await run(process.execPath, [script, 'settings', 'set', 'widget', '--root', root, '--patch', '{"settings":{"position":"left"}}', '--dry-run'], { env: cleanEnv })
    assert.equal(JSON.parse(drySet.stdout).path, '/v1/widgets/widget-1')
    assert.equal(requests.length, 0)

    // Real mutations + reads
    await run(process.execPath, [script, 'reply', 't-2', '--root', root, '--text', 'Line 1\nLine 2\n\nPara 2', '--status', 'pending'], { env: cleanEnv })
    await run(process.execPath, [script, 'note', 't-2', '--root', root, '--html', '<p>Internal</p>'], { env: cleanEnv })
    await run(process.execPath, [script, 'draft', 't-2', '--root', root, '--text', 'Drafted'], { env: cleanEnv })
    await run(process.execPath, [script, 'ticket-update', 't-2', '--root', root, '--status', 'pending', '--add-tags', 'bug,triage'], { env: cleanEnv })

    const allSettings = await run(process.execPath, [script, 'settings', 'get', 'all', '--root', root], { env: cleanEnv })
    const allJson = JSON.parse(allSettings.stdout)
    assert.equal(allJson.widget.secret_available, false)
    assert.equal(allJson.widget.secret, '[REDACTED]')
    assert.equal(allJson.brand.id, 'brand-1')

    await run(process.execPath, [script, 'settings', 'set', 'widget', '--root', root, '--patch', '{"settings":{"position":"left"}}'], { env: cleanEnv })
    await run(process.execPath, [script, 'settings', 'set', 'ai', '--root', root, '--patch', '{"widget_max_replies":5}'], { env: cleanEnv })
    await run(process.execPath, [script, 'settings', 'set', 'bot', '--root', root, '--patch', '{"name":"Helper"}'], { env: cleanEnv })
    await run(process.execPath, [script, 'settings', 'set', 'brand', '--root', root, '--patch', '{"name":"Renamed Brand"}'], { env: cleanEnv })
    await run(process.execPath, [script, 'settings', 'set', 'workspace', '--root', root, '--patch', '{"name":"Renamed"}'], { env: cleanEnv })
    await run(process.execPath, [script, 'api', 'POST', '/v1/custom/action', '--root', root, '--body', '{"hello":"world"}', '--idempotency-key', 'idem-1'], { env: cleanEnv })

    assert.equal(requests[0].body.kind, 'reply')
    assert.equal(requests[0].body.body_html, '<p>Line 1<br>Line 2</p><p>Para 2</p>')
    assert.ok(requests[0].headers['idempotency-key'])
    assert.equal(requests[1].body.kind, 'note')
    assert.equal(requests[2].method, 'PUT')
    assert.equal(requests[3].body.status, 'pending')
    assert.deepEqual(requests[3].body.add_tags, ['bug', 'triage'])
    const apiReq = requests.at(-1)
    assert.equal(apiReq.url, '/v1/custom/action')
    assert.equal(apiReq.headers['idempotency-key'], 'idem-1')

    // Off-origin escape hatch rejection
    await assert.rejects(
      run(process.execPath, [script, 'api', 'GET', 'https://evil.example/v1/workspace', '--root', root], { env: cleanEnv }),
      /must stay relative under \/v1\//,
    )
  } finally {
    server.closeAllConnections()
    await new Promise((r) => server.close(r))
    await rm(root, { recursive: true, force: true })
  }
})
