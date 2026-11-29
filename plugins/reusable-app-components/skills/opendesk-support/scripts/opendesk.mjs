#!/usr/bin/env node
import { randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { parseEnv } from 'node:util'

const HELP = `Usage: opendesk <command> [options]

Workspace & repo selection (auto-discovers support/opendesk.json from cwd by default):
  --root <dir>              Repo root containing support/opendesk.json
  --app <name>              Repo folder under ~/dev/<name> (or OPENDESK_DEV_ROOT/<name>)
  --json                    Print redacted JSON output

Commands:
  status                    Check config, key prefix, and read permissions
  chats [options]           List recent tickets (--limit N, --status CSV, --q Q, --cursor C, --all)
  chat <ticketId>           Show ticket details, messages, and activities (--no-activities, --raw)
  customer-tickets <id>     List cross-address tickets for a ticket's contact
  reports [overview|agents] Read helpdesk reports (optional --team-id, --brand-id, --from, --to)
  reply <ticketId>          Send customer reply (--text|--html|--file|--stdin [--status S] [--cc CSV] [--dry-run])
  note <ticketId>           Add internal team note (--text|--html|--file|--stdin [--status S] [--dry-run])
  draft <ticketId>          Stage shared ticket draft (--text|--html|--file|--stdin [--dry-run])
  ticket-update <ticketId>  Patch ticket fields (--status, --priority, --severity, --subject, --patch JSON, --dry-run)
  settings get [target]     Read workspace|ai|brand|widget|bot|knowledge|all (default: all)
  settings set <target>     Patch workspace|ai|brand|widget|bot (--patch JSON|--file|--stdin [--dry-run])
  sync [--test]             Run support knowledge/bot instructions sync
  api <METHOD> <path>       Call /v1/... directly (--body JSON|--file|--stdin [--dry-run])
`

const SECRET_KEY_RE = /(secret|api[_-]?key|access[_-]?token|refresh[_-]?token|password|private[_-]?key)/i
const NON_SECRET_META_RE = /^(secret_available|has_.*|.*_enabled|.*_configured|own_key|decisions_own_key)$/i

export function redactSecrets(value, secrets = []) {
  if (typeof value === 'string') return sanitizeSecretText(value, secrets)
  if (Array.isArray(value)) return value.map((item) => redactSecrets(item, secrets))
  if (!value || typeof value !== 'object') return value
  const out = {}
  for (const [k, v] of Object.entries(value)) {
    if (SECRET_KEY_RE.test(k) && !NON_SECRET_META_RE.test(k) && typeof v === 'string' && v.length > 0) {
      out[k] = '[REDACTED]'
    } else {
      out[k] = redactSecrets(v, secrets)
    }
  }
  return out
}

export function sanitizeSecretText(text, secrets = []) {
  let out = String(text ?? '')
  for (const s of secrets) {
    if (s && s.length >= 8) out = out.split(s).join('[REDACTED]')
  }
  return out.replace(/\bod_live_[A-Za-z0-9_-]{9,}\b(?!…)/g, (m) => `${m.slice(0, 16)}…`)
}

export function keyPrefix(key) {
  if (!key) return null
  return key.length >= 16 ? `${key.slice(0, 16)}…` : '[set]'
}

export function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function textToHtml(text) {
  const blocks = String(text).replace(/\r\n?/g, '\n').trim().split(/\n{2,}/)
  return blocks
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, '<br>')}</p>`)
    .join('')
}

export function stripHtml(html) {
  if (!html) return ''
  return String(html)
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/\s*(p|div|li|tr|h[1-6]|blockquote)\s*>/gi, '\n')
    .replace(/<\s*li[^>]*>/gi, '- ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/gi, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function parseArgv(argv, booleanFlags) {
  const positionals = []
  const flags = {}
  const boolSet = new Set(booleanFlags)
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]
    if (token === '--') {
      positionals.push(...argv.slice(i + 1))
      break
    }
    if (!token.startsWith('--')) {
      if (token === '-h') {
        flags.help = true
        continue
      }
      if (token.startsWith('-')) throw new Error(`Unknown option: ${token}`)
      positionals.push(token)
      continue
    }
    const eq = token.indexOf('=')
    const name = eq === -1 ? token.slice(2) : token.slice(2, eq)
    if (boolSet.has(name)) {
      if (eq !== -1) throw new Error(`Option --${name} does not take a value`)
      flags[name] = true
      continue
    }
    let val = eq === -1 ? argv[++i] : token.slice(eq + 1)
    if (val === undefined) throw new Error(`Option --${name} requires a value`)
    flags[name] = val
  }
  return { positionals, flags }
}

export function findRepoRoot({ root, app, cwd = process.cwd() } = {}) {
  if (root && app) throw new Error('Pass either --root or --app, not both')
  if (app) {
    if (!/^[a-zA-Z0-9._-]+$/.test(app)) throw new Error(`Invalid app name: ${app}`)
    const base = process.env.OPENDESK_DEV_ROOT || path.join(os.homedir(), 'dev')
    const candidate = path.resolve(base, app)
    if (!existsSync(path.join(candidate, 'support/opendesk.json'))) {
      throw new Error(`No support/opendesk.json found for app "${app}" at ${candidate}`)
    }
    return candidate
  }
  if (root) {
    const candidate = path.resolve(root)
    if (!existsSync(path.join(candidate, 'support/opendesk.json'))) {
      throw new Error(`No support/opendesk.json found at ${candidate}`)
    }
    return candidate
  }
  let dir = path.resolve(cwd)
  while (true) {
    if (existsSync(path.join(dir, 'support/opendesk.json'))) return dir
    const parent = path.dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  throw new Error('Could not find support/opendesk.json in cwd or parent directories; pass --root <dir> or --app <name>')
}

let loadedApiKey = ''

export async function loadContext(opts) {
  const root = findRepoRoot(opts)
  const cfg = JSON.parse(await readFile(path.join(root, 'support/opendesk.json'), 'utf8'))
  if (!cfg.url || !cfg.workspaceId) throw new Error('support/opendesk.json must define url and workspaceId')
  cfg.url = String(cfg.url).replace(/\/+$/, '')

  let apiKey = process.env.OPENDESK_API_KEY || ''
  if (!apiKey) {
    const envPath = path.join(root, '.env')
    if (existsSync(envPath)) {
      const parsed = parseEnv(await readFile(envPath, 'utf8'))
      apiKey = parsed.OPENDESK_API_KEY || ''
    }
  }
  if (!apiKey) throw new Error(`OPENDESK_API_KEY is missing from environment and ${path.join(root, '.env')}`)
  loadedApiKey = apiKey
  return { root, cfg, apiKey }
}

async function request(ctx, method, apiPath, { body, headers = {}, allowError = false } = {}) {
  if (!apiPath.startsWith('/v1/') || apiPath.includes('://') || /(^|\/)\.\.(\/|$)/.test(apiPath) || /[\r\n]/.test(apiPath)) {
    throw new Error(`API path must stay relative under /v1/: ${apiPath}`)
  }
  const reqHeaders = {
    Authorization: `Bearer ${ctx.apiKey}`,
    'OD-Workspace': ctx.cfg.workspaceId,
    ...headers,
  }
  let payload
  if (body !== undefined) {
    reqHeaders['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }
  const res = await fetch(`${ctx.cfg.url}${apiPath}`, { method, headers: reqHeaders, body: payload })
  const raw = res.status === 204 ? '' : await res.text()
  let parsed = null
  if (raw) {
    try {
      parsed = JSON.parse(raw)
    } catch {
      parsed = raw
    }
  }
  if (!res.ok && !allowError) {
    const safeDetail = typeof parsed === 'object' && parsed
      ? parsed.detail || parsed.title || JSON.stringify(redactSecrets(parsed))
      : raw.slice(0, 300)
    throw new Error(`OpenDesk ${method} ${apiPath} failed (${res.status}): ${sanitizeSecretText(safeDetail, [ctx.apiKey])}`)
  }
  return { status: res.status, data: redactSecrets(parsed, [ctx.apiKey]) }
}

async function readStdin() {
  const chunks = []
  for await (const chunk of process.stdin) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8')
}

async function resolveJsonInput(flags, { key = 'patch', name = 'JSON payload' } = {}) {
  const sources = [flags[key] !== undefined, flags.file !== undefined, flags.stdin === true].filter(Boolean).length
  if (sources !== 1) throw new Error(`Specify exactly one of --${key}, --file, or --stdin for ${name}`)
  const raw = flags[key] !== undefined
    ? flags[key]
    : flags.file !== undefined
      ? await readFile(path.resolve(flags.file), 'utf8')
      : await readStdin()
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch (err) {
    throw new Error(`Invalid JSON in ${name}: ${err.message}`)
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`${name} must be a JSON object`)
  }
  return parsed
}

async function resolveMessageHtml(flags) {
  const sources = [flags.text !== undefined, flags.html !== undefined, flags.file !== undefined, flags.stdin === true].filter(Boolean).length
  if (sources !== 1) throw new Error('Specify exactly one of --text, --html, --file, or --stdin')
  if (flags.html !== undefined) {
    if (!String(flags.html).trim()) throw new Error('Message HTML cannot be empty')
    return String(flags.html)
  }
  if (flags.text !== undefined) {
    if (!String(flags.text).trim()) throw new Error('Message text cannot be empty')
    return textToHtml(flags.text)
  }
  const raw = flags.file !== undefined ? await readFile(path.resolve(flags.file), 'utf8') : await readStdin()
  if (!raw.trim()) throw new Error('Message body cannot be empty')
  if (flags.raw || (flags.file && /\.html?$/i.test(flags.file))) return raw
  return textToHtml(raw)
}

function formatQuery(params) {
  const search = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') search.set(k, String(v))
  }
  const q = search.toString()
  return q ? `?${q}` : ''
}

function printJson(data) {
  console.log(JSON.stringify(redactSecrets(data, [process.env.OPENDESK_API_KEY, loadedApiKey]), null, 2))
}

function outputResult(jsonMode, data, textFormatter) {
  const safeData = redactSecrets(data, [process.env.OPENDESK_API_KEY, loadedApiKey])
  if (jsonMode) {
    console.log(JSON.stringify(safeData, null, 2))
  } else {
    console.log(textFormatter(safeData))
  }
}

function resolveResourcePath(cfg, kind, explicitId, forWrite = false) {
  switch (kind) {
    case 'workspace':
      return '/v1/workspace'
    case 'ai':
      return forWrite ? '/v1/ai/settings' : '/v1/ai/config'
    case 'knowledge':
      if (forWrite) throw new Error('Use `opendesk sync` or `opendesk api` to mutate knowledge sources')
      return '/v1/ai/knowledge'
    case 'brand': {
      const id = explicitId || cfg.brandId
      return id ? `/v1/brands/${id}` : (forWrite ? null : '/v1/brands')
    }
    case 'widget': {
      const id = explicitId || cfg.widgetId
      return id ? `/v1/widgets/${id}` : (forWrite ? null : '/v1/widgets')
    }
    case 'bot': {
      const id = explicitId || cfg.botId
      return id ? `/v1/bots/${id}` : (forWrite ? null : '/v1/bots')
    }
    default:
      throw new Error(`Unknown settings target "${kind}". Expected workspace, ai, brand, widget, bot${forWrite ? '' : ', knowledge, or all'}`)
  }
}

function requireTargetPath(cfg, kind, explicitId) {
  const apiPath = resolveResourcePath(cfg, kind, explicitId, true)
  if (!apiPath) throw new Error(`No ${kind} ID in support/opendesk.json; pass --id <id>`)
  return apiPath
}

function actorLabel(m) {
  return m?.sender_type || m?.author?.type || m?.direction || '?'
}

function formatTicketChat({ ticket, messages, activities }, raw) {
  const lines = []
  const contact = ticket?.contact ? `${ticket.contact.name || 'Visitor'}${ticket.contact.email ? ` <${ticket.contact.email}>` : ''}` : 'Visitor'
  lines.push(`#${ticket?.number ?? '?'} (${ticket?.id ?? ''}) [${ticket?.channel}/${ticket?.status}]`)
  lines.push(`Subject: ${ticket?.subject || ''}`)
  lines.push(`Contact: ${contact} | Assignee: ${ticket?.assignee?.email || ticket?.assignee?.name || 'unassigned'} | Tags: ${(ticket?.tags || []).join(', ') || 'none'}`)
  lines.push(`Created: ${ticket?.created_at || ''} | Last message: ${ticket?.last_message_at || ''}`)
  if (ticket?.custom?.ai_handoff) {
    lines.push(`AI handoff: true (at ${ticket.custom.ai_handoff_at || '?'}, bot ${ticket.custom.ai_handoff_bot || '?'})`)
  }
  lines.push('', 'Messages:')
  for (const m of messages || []) {
    const body = raw ? (m.body_html || m.body_text || '') : (m.body_text || stripHtml(m.body_html) || '')
    lines.push(`  [${m.created_at}] ${m.kind}/${actorLabel(m)}: ${body}`)
  }
  if (Array.isArray(activities) && activities.length) {
    lines.push('', 'Activities:')
    for (const a of activities) {
      const info = a.data && Object.keys(a.data).length ? ` ${JSON.stringify(a.data)}` : ''
      lines.push(`  [${a.created_at}] ${a.type}${info}`)
    }
  }
  return lines.join('\n')
}

async function cmdStatus(ctx, flags) {
  const checks = [
    ['workspace', '/v1/workspace'],
    ['ai_config', '/v1/ai/config'],
    ['knowledge', '/v1/ai/knowledge'],
    ['tickets', '/v1/tickets?limit=1'],
  ]
  const results = await Promise.all(
    checks.map(async ([name, apiPath]) => {
      try {
        const res = await request(ctx, 'GET', apiPath, { allowError: true })
        return [name, { status: res.status, ok: res.status >= 200 && res.status < 300, data: res.status === 200 ? res.data : undefined, error: res.status >= 400 ? res.data : undefined }]
      } catch (err) {
        return [name, { status: 0, ok: false, error: sanitizeSecretText(err.message, [ctx.apiKey]) }]
      }
    }),
  )
  const probes = Object.fromEntries(results)
  const summary = {
    root: ctx.root,
    url: ctx.cfg.url,
    workspaceId: ctx.cfg.workspaceId,
    workspaceName: probes.workspace.data?.name || null,
    keyPrefix: keyPrefix(ctx.apiKey),
    capabilities: {
      settings_read: probes.workspace.ok && probes.ai_config.ok && probes.knowledge.ok,
      tickets_read: probes.tickets.ok,
    },
    probes: Object.fromEntries(
      Object.entries(probes).map(([k, v]) => [k, { status: v.status, ok: v.ok, ...(v.error ? { error: v.error } : {}) }]),
    ),
  }
  outputResult(flags.json, summary, (s) => {
    const lines = [
      `Root: ${s.root}`,
      `Instance: ${s.url} | Workspace: ${s.workspaceName || s.workspaceId} (${s.workspaceId})`,
      `API key: ${s.keyPrefix}`,
      `Probes: workspace=${s.probes.workspace.status}, ai_config=${s.probes.ai_config.status}, knowledge=${s.probes.knowledge.status}, tickets=${s.probes.tickets.status}`,
      `Capabilities: settings:read=${s.capabilities.settings_read}, tickets:read=${s.capabilities.tickets_read}`,
    ]
    return lines.join('\n')
  })
  if (probes.workspace.status === 401 || probes.workspace.status === 0 || probes.tickets.status === 0) {
    process.exitCode = 1
  }
}

async function main() {
  const rawArgs = process.argv.slice(2)
  if (!rawArgs.length || rawArgs[0] === '--help' || rawArgs[0] === '-h') {
    console.log(HELP.trimEnd())
    return
  }

  const boolFlags = ['json', 'all', 'no-activities', 'raw', 'dry-run', 'stdin', 'test', 'help']
  const { positionals, flags } = parseArgv(rawArgs, boolFlags)
  if (flags.help || !positionals.length) {
    console.log(HELP.trimEnd())
    return
  }

  const [cmd, ...rest] = positionals

  if (cmd === 'sync') {
    const root = findRepoRoot({ root: flags.root, app: flags.app })
    const syncScript = new URL('./sync-support.mjs', import.meta.url).pathname
    const args = [syncScript, root, ...(flags.test ? ['--test'] : [])]
    const res = spawnSync(process.execPath, args, { stdio: 'inherit', env: process.env })
    process.exitCode = res.status ?? 1
    return
  }

  const ctx = await loadContext({ root: flags.root, app: flags.app })

  switch (cmd) {
    case 'status':
      await cmdStatus(ctx, flags)
      return

    case 'chats': {
      const limit = flags.limit ?? '20'
      const query = formatQuery({
        channel: flags.all ? undefined : (flags.channel || 'chat'),
        sort: 'last_message_at',
        order: 'desc',
        limit,
        status: flags.status,
        priority: flags.priority,
        assignee: flags.assignee,
        q: flags.q,
        cursor: flags.cursor,
      })
      const { data } = await request(ctx, 'GET', `/v1/tickets${query}`)
      outputResult(flags.json, data, (d) => {
        const rows = d?.data || []
        if (!rows.length) return 'No tickets found.'
        const lines = rows.map((t) => {
          const contact = t.contact?.name || t.contact?.email || 'Visitor'
          return `#${t.number} ${t.id} [${t.channel}/${t.status}] ${t.last_message_at || t.created_at} | ${contact} | ${t.subject || ''}`
        })
        if (d.next_cursor) lines.push(`next_cursor: ${d.next_cursor}`)
        return lines.join('\n')
      })
      return
    }

    case 'chat':
    case 'ticket': {
      const id = rest[0]
      if (!id) throw new Error(`Usage: opendesk ${cmd} <ticketId>`)
      const reqs = [
        request(ctx, 'GET', `/v1/tickets/${encodeURIComponent(id)}`),
        request(ctx, 'GET', `/v1/tickets/${encodeURIComponent(id)}/messages`),
      ]
      if (!flags['no-activities']) {
        reqs.push(request(ctx, 'GET', `/v1/tickets/${encodeURIComponent(id)}/activities`))
      }
      const [ticketRes, msgsRes, actsRes] = await Promise.all(reqs)
      const payload = {
        ticket: ticketRes.data,
        messages: msgsRes.data?.data ?? msgsRes.data,
        ...(actsRes ? { activities: actsRes.data?.data ?? actsRes.data } : {}),
      }
      outputResult(flags.json, payload, (p) => formatTicketChat(p, flags.raw))
      return
    }

    case 'customer-tickets': {
      const id = rest[0]
      if (!id) throw new Error('Usage: opendesk customer-tickets <ticketId>')
      const { data } = await request(ctx, 'GET', `/v1/tickets/${encodeURIComponent(id)}/customer-tickets`)
      outputResult(flags.json, data, (d) => {
        const rows = d?.data || d || []
        if (!Array.isArray(rows) || !rows.length) return 'No customer tickets found.'
        return rows.map((t) => `#${t.number} ${t.id} [${t.channel}/${t.status}] ${t.last_message_at || t.created_at} | ${t.subject || ''}`).join('\n')
      })
      return
    }

    case 'reports': {
      const kind = rest[0] || 'overview'
      if (kind !== 'overview' && kind !== 'agents') throw new Error(`Unknown report "${kind}". Expected overview or agents`)
      const query = formatQuery({
        team_id: flags['team-id'],
        brand_id: flags['brand-id'],
        mailbox_id: flags['mailbox-id'],
        assignee_id: flags['assignee-id'],
        from: flags.from,
        to: flags.to,
      })
      const { data } = await request(ctx, 'GET', `/v1/reports/${kind}${query}`)
      printJson(data)
      return
    }

    case 'reply':
    case 'note': {
      const id = rest[0]
      if (!id) throw new Error(`Usage: opendesk ${cmd} <ticketId> (--text|--html|--file|--stdin)`)
      const body_html = await resolveMessageHtml(flags)
      const body = { kind: cmd, body_html }
      if (flags.status) body.status = flags.status
      if (flags.cc) {
        if (cmd !== 'reply') throw new Error('--cc applies only to reply')
        body.cc = flags.cc.split(',').map((s) => s.trim()).filter(Boolean)
      }
      const apiPath = `/v1/tickets/${encodeURIComponent(id)}/messages`
      const idempotencyKey = flags['idempotency-key'] || randomUUID()
      if (flags['dry-run']) {
        printJson({ dry_run: true, method: 'POST', path: apiPath, idempotencyKey, body })
        return
      }
      const { data } = await request(ctx, 'POST', apiPath, {
        body,
        headers: { 'Idempotency-Key': idempotencyKey },
      })
      outputResult(flags.json, data, (d) => `Sent ${cmd} message ${d?.id || ''} on ticket ${id} [${d?.created_at || 'ok'}]`)
      return
    }

    case 'draft': {
      const id = rest[0]
      if (!id) throw new Error('Usage: opendesk draft <ticketId> (--text|--html|--file|--stdin)')
      const body_html = await resolveMessageHtml(flags)
      const apiPath = `/v1/tickets/${encodeURIComponent(id)}/draft`
      const body = { body_html }
      if (flags['dry-run']) {
        printJson({ dry_run: true, method: 'PUT', path: apiPath, body })
        return
      }
      const { data } = await request(ctx, 'PUT', apiPath, { body })
      outputResult(flags.json, data, () => `Staged shared draft on ticket ${id}`)
      return
    }

    case 'ticket-update': {
      const id = rest[0]
      if (!id) throw new Error('Usage: opendesk ticket-update <ticketId> [--status S] [--patch JSON]')
      const body = flags.patch || flags.file || flags.stdin ? await resolveJsonInput(flags) : {}
      if (flags.status !== undefined) body.status = flags.status
      if (flags.priority !== undefined) body.priority = flags.priority
      if (flags.severity !== undefined) body.severity = flags.severity || null
      if (flags.subject !== undefined) body.subject = flags.subject
      if (flags['add-tags']) body.add_tags = flags['add-tags'].split(',').map((s) => s.trim()).filter(Boolean)
      if (flags['remove-tags']) body.remove_tags = flags['remove-tags'].split(',').map((s) => s.trim()).filter(Boolean)
      if (!Object.keys(body).length) throw new Error('Provide at least one field to update or --patch')
      const apiPath = `/v1/tickets/${encodeURIComponent(id)}`
      if (flags['dry-run']) {
        printJson({ dry_run: true, method: 'PATCH', path: apiPath, body })
        return
      }
      const { data } = await request(ctx, 'PATCH', apiPath, { body })
      outputResult(flags.json, data, (d) => `Updated ticket #${d?.number ?? id} [${d?.status ?? 'ok'}]`)
      return
    }

    case 'settings': {
      const sub = rest[0]
      if (sub === 'get') {
        const target = rest[1] || 'all'
        if (target === 'all') {
          const targets = ['workspace', 'ai', 'brand', 'widget', 'bot', 'knowledge']
          const entries = await Promise.all(
            targets.map(async (t) => [t, (await request(ctx, 'GET', resolveResourcePath(ctx.cfg, t, undefined, false))).data]),
          )
          printJson(Object.fromEntries(entries))
          return
        }
        const apiPath = resolveResourcePath(ctx.cfg, target, flags.id, false)
        const { data } = await request(ctx, 'GET', apiPath)
        printJson(data)
        return
      }
      if (sub === 'set') {
        const target = rest[1]
        if (!target) throw new Error('Usage: opendesk settings set <workspace|ai|brand|widget|bot> (--patch JSON|--file|--stdin)')
        const apiPath = requireTargetPath(ctx.cfg, target, flags.id)
        const patch = await resolveJsonInput(flags, { key: 'patch', name: 'settings patch' })
        if (!Object.keys(patch).length) throw new Error('Settings patch JSON cannot be empty')
        if (flags['dry-run']) {
          printJson({ dry_run: true, method: 'PATCH', path: apiPath, body: patch })
          return
        }
        const { data } = await request(ctx, 'PATCH', apiPath, { body: patch })
        printJson(data)
        return
      }
      throw new Error(`Unknown settings action "${sub || ''}". Expected get or set`)
    }

    case 'api': {
      const [methodRaw, apiPath] = rest
      if (!methodRaw || !apiPath) throw new Error('Usage: opendesk api <METHOD> <path> [--body JSON|--file|--stdin]')
      const method = methodRaw.toUpperCase()
      if (!['GET', 'POST', 'PATCH', 'PUT', 'DELETE'].includes(method)) {
        throw new Error(`Unsupported HTTP method: ${methodRaw}`)
      }
      const hasBody = flags.body !== undefined || flags.file !== undefined || flags.stdin === true
      const body = hasBody ? await resolveJsonInput(flags, { key: 'body', name: 'request body' }) : undefined
      const headers = flags['idempotency-key'] ? { 'Idempotency-Key': flags['idempotency-key'] } : {}
      if (flags['dry-run']) {
        printJson({ dry_run: true, method, path: apiPath, headers, ...(body !== undefined ? { body } : {}) })
        return
      }
      const { data } = await request(ctx, method, apiPath, { body, headers })
      if (data !== null) printJson(data)
      return
    }

    default:
      throw new Error(`Unknown command "${cmd}". Run "opendesk --help" for usage.`)
  }
}

const isEntry = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)
if (isEntry) {
  main().catch((err) => {
    console.error(sanitizeSecretText(err.message, [process.env.OPENDESK_API_KEY, loadedApiKey]))
    process.exitCode = 1
  })
}
