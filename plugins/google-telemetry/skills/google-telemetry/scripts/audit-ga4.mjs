#!/usr/bin/env node
import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { parseArgs, promisify } from 'node:util'

const run = promisify(execFile)
const options = {
  property: { type: 'string' },
  origin: { type: 'string' },
  credentials: { type: 'string' },
  activation: { type: 'string', multiple: true, default: [] },
  friction: { type: 'string', multiple: true, default: [] },
  dimension: { type: 'string', multiple: true, default: [] },
  trace: { type: 'string' },
}
let values

async function analytics(...args) {
  const credentials = values.credentials ? ['--credentials', values.credentials] : []
  const { stdout } = await run('google-analytics-cli', [...credentials, ...args], { timeout: 30000 })
  return JSON.parse(stdout)
}

const analyticsName = /^[A-Za-z][A-Za-z0-9_]{0,39}$/
const interval = { startDate: "28daysAgo", endDate: "yesterday" }
const findings = []
const flag = (code, details = {}) => findings.push({ code, ...details })

async function auditProperty() {
  if (!/^\d+$/.test(values.property ?? '') || !values.origin) {
    throw new Error('Provide a numeric --property and the canonical --origin')
  }
  const canonical = new URL(values.origin)
  if (!['http:', 'https:'].includes(canonical.protocol) || canonical.href !== canonical.origin + '/') {
    throw new Error('--origin must contain only the scheme and host')
  }

  const streams = await analytics('data-streams', values.property)
  const webStreams = streams.filter(stream => stream.type === 'WEB_DATA_STREAM')
  const matches = webStreams.filter(stream => {
    const uri = URL.parse(stream.webStreamData.defaultUri)
    return uri?.origin === canonical.origin && uri.pathname === '/'
  })
  if (matches.length !== 1) {
    flag(matches.length === 0 ? 'canonical_web_stream_missing' : 'duplicate_canonical_web_streams', {
      webStreams: webStreams.length,
      matchingStreams: matches.length,
    })
    return
  }

  const streamId = matches[0].name.split('/').at(-1)
  const events = [...new Set([...values.activation, ...values.friction])]
  const streamFilter = { filter: { fieldName: 'streamId', stringFilter: { matchType: 'EXACT', value: streamId } } }
  const reportFilter = events.length
    ? { andGroup: { expressions: [streamFilter, { filter: { fieldName: 'eventName', inListFilter: { values: events, caseSensitive: true } } }] } }
    : streamFilter
  const [report, keyEvents, dimensions] = await Promise.all([
    analytics('report', values.property, '--dimensions', events.length ? 'eventName' : 'streamId', '--metrics', 'eventCount',
      '--date-ranges', JSON.stringify([interval]),
      '--dimension-filter', JSON.stringify(reportFilter), '--limit', String(Math.max(1, events.length))),
    values.activation.length ? analytics('key-events', values.property) : [],
    values.dimension.length ? analytics('admin-custom-dimensions', values.property) : [],
  ])
  const measured = new Set((report.rows ?? []).map(row => row.dimensionValues[0].value))
  const keys = new Set(keyEvents.map(event => event.eventName))
  const eventDimensions = new Set(dimensions.filter(dimension => dimension.scope === 'EVENT').map(dimension => dimension.parameterName))
  for (const event of events) {
    if (!measured.has(event)) flag('configured_journey_event_not_observed_in_window', { event })
  }
  if (!events.length && !measured.size) flag('no_stream_events_observed_in_window')
  for (const event of new Set(values.activation)) {
    if (!keys.has(event)) flag('activation_missing_key_event', { event })
  }
  for (const parameter of new Set(values.dimension)) {
    if (!eventDimensions.has(parameter)) flag('missing_event_dimension', { parameter })
  }
  return { property: values.property, streamId, interval, metadata: report.metadata ?? {} }
}

function decodeRequests(requests) {
  return requests.flatMap(({ url, body }) => {
    const request = new URL(url)
    if (request.protocol !== 'https:' || request.pathname !== '/g/collect') {
      throw new Error('Trace requests must use HTTPS and the /g/collect path')
    }
    const lines = body?.trim().split(/\r?\n/) ?? ['']
    return lines.map(line => {
      const params = new URLSearchParams(request.search)
      for (const [key, value] of new URLSearchParams(line)) params.set(key, value)
      return { name: params.get('en'), location: params.get('dl'), title: params.get('dt') }
    })
  })
}

async function auditTrace() {
  const content = await readFile(values.trace, 'utf8').catch(() => {
    throw new Error('Could not read the synthetic trace file')
  })
  const trace = JSON.parse(content)
  if (!Array.isArray(trace) || !trace.length) throw new Error('--trace must contain at least one synthetic step')
  for (const [index, step] of trace.entries()) {
    const { expectedCounts, events, requests, allowedLocations, allowedTitles } = step
    const hasEvents = Array.isArray(events)
    const hasRequests = Array.isArray(requests)
    if (!expectedCounts || typeof expectedCounts !== 'object' || Array.isArray(expectedCounts) || hasEvents === hasRequests) {
      throw new Error('Each trace step needs expectedCounts and exactly one of events or requests')
    }
    const fields = [
      ['location', allowedLocations, 'unexpected_page_location'],
      ['title', allowedTitles, 'unexpected_page_title'],
    ]
    for (const [, allowlist] of fields) {
      if (allowlist !== undefined && !Array.isArray(allowlist)) throw new Error('Trace allowlists must be arrays')
    }
    const counts = new Map()
    for (const event of hasEvents ? events : decodeRequests(requests)) {
      if (typeof event?.name !== 'string' || !analyticsName.test(event.name)) throw new Error('Each captured event needs a valid GA4 name')
      counts.set(event.name, (counts.get(event.name) ?? 0) + 1)
      for (const [field, allowlist, code] of fields) {
        if (allowlist && !allowlist.includes(event[field])) flag(code, { step: index + 1, event: event.name })
      }
    }
    for (const [event, expected] of Object.entries(expectedCounts)) {
      if (!analyticsName.test(event)) throw new Error('Expected counts need valid GA4 event names')
      if (!Number.isSafeInteger(expected) || expected < 0) throw new Error('Expected event counts must be nonnegative integers')
      const actual = counts.get(event) ?? 0
      if (actual !== expected) flag('event_count_mismatch', { step: index + 1, event, expected, actual })
    }
  }
  return { steps: trace.length }
}

try {
  values = parseArgs({ options }).values
  if ([...values.activation, ...values.friction, ...values.dimension].some(name => !analyticsName.test(name))) {
    throw new Error('Event and dimension options need valid GA4 names')
  }
  if (values.property === '' || values.trace === '') throw new Error('Audit mode values cannot be empty')
  if (!values.property && (values.origin || values.activation.length || values.friction.length || values.dimension.length)) {
    throw new Error('Property audit options require --property')
  }
  if (!values.property && !values.trace) throw new Error('Pass --property with --origin, --trace, or both')
  const trace = values.trace ? await auditTrace() : undefined
  const property = values.property ? await auditProperty() : undefined
  console.log(JSON.stringify({ property, trace, findings }, null, 2))
  if (findings.length) process.exitCode = 1
} catch (error) {
  if (error.cmd) {
    console.error('Analytics CLI request failed. Check access and CLI availability with the equivalent read command.')
  } else {
    console.error(error instanceof SyntaxError ? 'The trace or CLI response is not valid JSON.' : error.message)
  }
  process.exitCode = 2
}
