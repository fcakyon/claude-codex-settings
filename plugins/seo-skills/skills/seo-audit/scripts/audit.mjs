#!/usr/bin/env node
import { setDefaultResultOrder } from 'node:dns'
import { parseArgs } from 'node:util'
import { gunzipSync } from 'node:zlib'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'parse5'
import { XMLParser, XMLValidator } from 'fast-xml-parser'
import robotsParser from 'robots-parser'
import {
  ABSOLUTE_URL,
  SLOW_TTFB_MS,
  allowsLargeImagePreview,
  canonicalJsonKey,
  checkHead,
  describeSetCookies,
  describeSlowTtfb,
  fetchWithRetry,
  findMetaAttributeMismatches,
  formatRateLimitMessage,
  getSetCookieNames,
  googleRules,
  hasNoindexHeader,
  hasNoindexRules,
  inferPreviewOrigin,
  inspectJsonLd,
  isGeneratedImageRoute,
  isLoopbackHost,
  leakedLocalhostUrl,
  renderDomWithChrome,
  snippetLengthWarnings,
  toPreviewUrl,
  twitterCardWarning,
} from './check_head.mjs'

setDefaultResultOrder('ipv4first')

const MAX_BYTES = 5 * 1024 * 1024
const MAX_SITEMAPS = 10
const MAX_ROBOTS_ALLOW_PROBES = 5
const TIMEOUT = 10000
const SOURCES = {
  robots: 'https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec',
  indexing: 'https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag',
  sitemap: 'https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap',
  canonical: 'https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls',
  hreflang: 'https://developers.google.com/search/docs/specialty/international/localized-versions',
  ai: 'https://developers.google.com/search/docs/fundamentals/ai-optimization-guide',
}
const asArray = (value) => value === undefined ? [] : Array.isArray(value) ? value : [value]
const textOf = (node) => node.nodeName === '#text' ? node.value : (node.childNodes ?? []).map(textOf).join(' ')
const compact = (text) => text.replace(/\s+/g, ' ').trim()
const urlOf = (value, base) => {
  const url = URL.parse(value, base)
  if (!url || !/^https?:$/.test(url.protocol) || url.username || url.password) return null
  url.hash = ''
  return url.href
}

function pageOf(html, url, headers) {
  const nodes = []
  const visit = (node) => {
    if (node.tagName) nodes.push({ tag: node.tagName, inHead: node.parentNode?.tagName === 'head', attrs: Object.fromEntries(node.attrs.map(({ name, value }) => [name, value])), text: node.childNodes })
    if (!['template', 'noscript', 'svg'].includes(node.tagName)) for (const child of node.childNodes ?? []) visit(child)
  }
  visit(parse(html))
  const texts = (tag) => nodes.filter((n) => n.tag === tag).map((n) => compact(n.text.map(textOf).join(' ')))
  const base = urlOf(nodes.find((n) => n.tag === 'base' && n.attrs.href)?.attrs.href ?? url, url) ?? url
  const links = nodes.filter((n) => n.tag === 'link' && n.inHead).map((n) => n.attrs)
  for (const [, href, params] of (headers.get('link') ?? '').matchAll(/<([^>]*)>((?:\s*;\s*[\w-]+\s*=\s*(?:"[^"]*"|[^,;]*))*)/g)) {
    const attrs = Object.fromEntries([...params.matchAll(/;\s*([\w-]+)\s*=\s*(?:"([^"]*)"|([^,;]*))/g)].map(([, k, quoted, bare]) => [k.toLowerCase(), quoted ?? bare.trim()]))
    links.push({ ...attrs, href })
  }
  const hasRel = (link, rel) => (link.rel ?? '').toLowerCase().split(/\s+/).includes(rel)
  const metaNodes = []
  const robotsMetas = []
  const descriptions = []
  let ogUrl = null, ogImage = null, twitterImage = null, twitterCard = null, ogDescription = null, twitterDescription = null
  for (const n of nodes) {
    if (n.tag !== 'meta') continue
    metaNodes.push({ name: n.tag, attributes: n.attrs })
    const nameKey = (n.attrs.name ?? '').toLowerCase()
    const key = (n.attrs.property ?? n.attrs.name ?? '').toLowerCase()
    const content = n.attrs.content ?? ''
    if (nameKey === 'robots' || nameKey === 'googlebot') robotsMetas.push(content)
    else if (nameKey === 'description') descriptions.push(content.trim())
    if (key === 'og:url' && !ogUrl) ogUrl = content.trim() || null
    else if ((key === 'og:image' || key === 'og:image:url') && !ogImage) ogImage = content.trim() || null
    else if ((key === 'twitter:image' || key === 'twitter:image:src') && !twitterImage) twitterImage = content.trim() || null
    else if (key === 'twitter:card' && !twitterCard) twitterCard = content.trim() || null
    else if (key === 'og:description' && !ogDescription) ogDescription = content.trim() || null
    else if (key === 'twitter:description' && !twitterDescription) twitterDescription = content.trim() || null
  }
  const rules = googleRules(robotsMetas, headers.get('x-robots-tag') ?? '')
  const canonical = links.filter((l) => hasRel(l, 'canonical')).map((l) => ({ raw: l.href, url: l.href?.trim() ? urlOf(l.href, base) : null }))
  const alternates = links.filter((l) => hasRel(l, 'alternate') && l.hreflang).map((l) => ({ lang: l.hreflang.toLowerCase(), raw: l.href?.trim() ?? '', url: l.href?.trim() ? urlOf(l.href, base) : null }))
  const anchors = nodes.filter((n) => n.tag === 'a' && n.attrs.href && !hasRel(n.attrs, 'nofollow')).map((n) => urlOf(n.attrs.href, base)).filter((u) => !u?.includes('/cdn-cgi/l/email-protection'))
  const jsonLd = nodes
    .filter((n) => n.tag === 'script' && (n.attrs.type ?? '').split(';', 1)[0].trim().toLowerCase() === 'application/ld+json')
    .map((n) => n.text.map(textOf).join(''))
  return { url, titles: texts('title'), descriptions, h1: texts('h1'), canonical, alternates, anchors, rules,
    maxImagePreviewLarge: allowsLargeImagePreview(rules),
    ogUrl,
    ogImage,
    twitterImage,
    twitterCard,
    ogDescription,
    twitterDescription,
    metaAttrMismatches: findMetaAttributeMismatches(metaNodes),
    noindex: hasNoindexRules(rules),
    nofollow: rules.some((r) => /^(nofollow|none)$/i.test(r)),
    snippetLimited: rules.some((r) => /^(nosnippet|max-snippet\s*:\s*0)$/i.test(r)),
    excludedSnippets: nodes.filter((n) => ['div', 'span', 'section'].includes(n.tag) && 'data-nosnippet' in n.attrs).length,
    emailObfuscated: html.includes('/cdn-cgi/l/email-protection'),
    missingAlt: nodes.filter((n) => n.tag === 'img' && !('alt' in n.attrs)).length, jsonLd }
}

function extractRobotsAllowPaths(text, origin, robots) {
  const seen = new Set()
  const paths = []
  let currentAgents = []
  let resetAgents = true
  for (const rawLine of text.split(/\r\n|\r|\n/)) {
    const cleanLine = rawLine.replace(/#.*$/, '')
    const colon = cleanLine.indexOf(':')
    if (colon < 0) continue
    const field = cleanLine.slice(0, colon).trim().toLowerCase()
    const value = cleanLine.slice(colon + 1).trim()
    if (!field) continue
    if (field === 'user-agent') {
      if (resetAgents) currentAgents = []
      if (value) {
        const idx = value.indexOf('/')
        currentAgents.push((idx > -1 ? value.slice(0, idx) : value).trim().toLowerCase())
      }
      resetAgents = false
      continue
    }
    resetAgents = true
    if (field !== 'allow') continue
    if (!currentAgents.some((agent) => agent === '*' || agent === 'googlebot')) continue
    if (!value.startsWith('/') || value === '/' || value.includes('*') || value.includes('$')) continue
    const resolved = urlOf(value, origin)
    if (!resolved || new URL(resolved).origin !== origin || seen.has(resolved)) continue
    if (robots.isAllowed(resolved, 'Googlebot') === false) continue
    seen.add(resolved)
    paths.push({ raw: value, url: resolved })
    if (paths.length >= MAX_ROBOTS_ALLOW_PROBES) break
  }
  return paths
}

async function probeHeaders(url, origin, isAllowed) {
  const send = (targetUrl, method) => fetchWithRetry(
    targetUrl,
    { method, redirect: 'manual', headers: { 'user-agent': 'SEOAudit/1.0' } },
    {
      timeoutMs: TIMEOUT,
      consume: async (response) => {
        await response.body?.cancel()
        return { status: response.status, headers: response.headers }
      },
    }
  )
  try {
    for (let hop = 0; hop <= 10; hop++) {
      let res = await send(url, 'HEAD')
      if (res.status === 405 || res.status === 501) res = await send(url, 'GET')
      const location = res.headers.get('location')
      if (res.status >= 300 && res.status < 400 && location) {
        const next = urlOf(location, url)
        if (!next || (origin && new URL(next).origin !== origin)) return { url, status: res.status, unchecked: 'Redirect leaves origin.' }
        if (isAllowed && !isAllowed(next)) return { url, status: res.status, unchecked: 'Redirect target is disallowed by robots.txt.' }
        url = next
        continue
      }
      return { url, status: res.status, headers: res.headers }
    }
    return { url, unchecked: 'Redirect limit reached.' }
  } catch (error) {
    return { url, unchecked: error.cause?.code ?? error.cause?.message ?? error.message }
  }
}

async function readUrl(url, origin, isAllowed) {
  const redirects = []
  try {
    for (let hop = 0; hop <= 10; hop++) {
      const res = await fetchWithRetry(
        url,
        { redirect: 'manual', headers: { 'user-agent': 'SEOAudit/1.0', accept: 'text/html,application/xml,text/plain,*/*' } },
        {
          timeoutMs: TIMEOUT,
          consume: async (response, { ttfbMs }) => {
            const location = response.headers.get('location')
            if (response.status >= 300 && response.status < 400 && location) {
              await response.body?.cancel()
              return { redirect: true, status: response.status, location }
            }
            const parts = []
            let bytes = 0
            for await (const part of response.body ?? []) {
              bytes += part.length
              if (bytes > MAX_BYTES) return { redirect: false, status: response.status, exceeded: true, ttfbMs }
              parts.push(part)
            }
            const charset = response.headers.get('content-type')?.match(/charset\s*=\s*["']?([\w-]+)/i)?.[1] ?? 'utf-8'
            let body = Buffer.concat(parts)
            if (body[0] === 0x1f && body[1] === 0x8b) body = gunzipSync(body, { maxOutputLength: MAX_BYTES })
            return {
              redirect: false,
              status: response.status,
              headers: response.headers,
              text: new TextDecoder(charset).decode(body),
              ttfbMs,
              setCookieNames: getSetCookieNames(response.headers),
            }
          },
        }
      )
      if (res.redirect) {
        const next = urlOf(res.location, url)
        redirects.push({ url, status: res.status, target: next })
        if (!next || (origin && new URL(next).origin !== origin)) return { url, status: res.status, redirects, unchecked: 'Redirect leaves the crawl origin or HTTP(S).' }
        if (isAllowed && !isAllowed(next)) return { url, status: res.status, redirects, unchecked: 'Redirect target is disallowed by robots.txt.' }
        url = next
        continue
      }
      if (res.exceeded) return { url, status: res.status, redirects, unchecked: `Response exceeds the ${MAX_BYTES}-byte audit budget.`, ttfbMs: res.ttfbMs }
      return { url, status: res.status, headers: res.headers, text: res.text, redirects, ttfbMs: res.ttfbMs, setCookieNames: res.setCookieNames ?? [] }
    }
    return { url, redirects, unchecked: 'Redirect limit reached.' }
  } catch (error) {
    return { url, redirects, unchecked: error.cause?.code ?? error.cause?.message ?? error.message }
  }
}

function validateJsonLdBlock(block, url, { origin, source = 'server', isClientOnly = false, add, richResultsOut = null }) {
  try {
    const parsed = JSON.parse(block)
    const schemaReport = inspectJsonLd(parsed, { origin })
    if (schemaReport.profileDates.length) add('schema.profile-date', 'review', url, `${schemaReport.profileDates.join(', ')} must include an ISO 8601 date and time for Google ProfilePage markup.`)
    if (schemaReport.missingRequired.length) add('schema.required', 'review', url, `Missing required schema fields: ${schemaReport.missingRequired.join(', ')}.`)
    if (schemaReport.missingRecommended.length) add('schema.recommended', 'review', url, `Missing recommended schema fields: ${schemaReport.missingRecommended.join(', ')}.`)
    if (schemaReport.relativeUrls.length) add('schema.url', 'review', url, `Schema URLs must be absolute: ${schemaReport.relativeUrls.join(', ')}.`)
    for (const leak of schemaReport.localhostUrls) add('metadata.localhost-url', 'fail', url, `JSON-LD ${leak} points to a local host.`, 'canonical')
    for (const entry of schemaReport.richResults) {
      if (richResultsOut) richResultsOut.push({ ...entry, source })
      if (entry.status !== 'eligible') {
        add('schema.rich-result', 'review', url, isClientOnly ? `[client-only] ${entry.detail}` : entry.detail)
      }
    }
  } catch (error) {
    add('schema.json', 'fail', url, isClientOnly ? `Client-injected JSON-LD: ${error.message}` : error.message)
  }
}

function flagLocalhost(add, url, label, raw, origin, previewOrigin) {
  const leaked = leakedLocalhostUrl(raw, origin, previewOrigin)
  if (leaked) add('metadata.localhost-url', 'fail', url, `${label} points to a local host (${leaked}).`, 'canonical')
}

async function evaluateRenderedEntry({ root, rawPage, renderTask, expectNoindex, origin, previewOrigin, toLocalUrl, entryRichResults, add }) {
  if (!rawPage || !renderTask) {
    const skipReason = root.unchecked ? 'entry request failed' : root.status >= 400 ? `entry URL returned HTTP ${root.status}` : 'entry URL did not return HTML'
    const reason = root.unchecked ?? (root.status >= 200 && root.status < 300 ? 'Entry URL did not return HTML.' : root.status ? `Entry URL returned HTTP ${root.status}.` : 'Entry URL did not return HTML.')
    add('render.browser', 'unchecked', root.url, reason)
    return { available: false, probed: false, skipReason, url: root.url, error: reason }
  }
  const renderRes = await renderTask
  if (!renderRes.available) {
    add('render.browser', 'unchecked', root.url, `Headless Chrome unavailable (${renderRes.error}). Rendered DOM could not be inspected.`)
    return { available: false, probed: true, url: root.url, error: renderRes.error }
  }

  const renderedPage = pageOf(renderRes.html, root.url, root.headers)
  const rawCanonicals = rawPage.canonical.map((c) => toLocalUrl(c.url) ?? c.raw ?? '').filter(Boolean)
  const renCanonicals = renderedPage.canonical.map((c) => toLocalUrl(c.url) ?? c.raw ?? '').filter(Boolean)
  const rawRobots = rawPage.rules.map((r) => r.toLowerCase())
  const renRobots = renderedPage.rules.map((r) => r.toLowerCase())

  const serverCounts = new Map()
  for (const raw of rawPage.jsonLd) serverCounts.set(canonicalJsonKey(raw), (serverCounts.get(canonicalJsonKey(raw)) ?? 0) + 1)
  const clientOnlyJsonLd = renderedPage.jsonLd.filter((block) => {
    const key = canonicalJsonKey(block)
    const n = serverCounts.get(key) ?? 0
    if (n > 0) { serverCounts.set(key, n - 1); return false }
    return true
  })

  const differences = []
  for (const [field, rawVal, renVal, isList] of [
    ['title', compact(rawPage.titles[0] ?? ''), compact(renderedPage.titles[0] ?? ''), false],
    ['description', compact(rawPage.descriptions[0] ?? ''), compact(renderedPage.descriptions[0] ?? ''), false],
    ['h1', rawPage.h1, renderedPage.h1, true],
    ['canonical', rawCanonicals, renCanonicals, true],
    ['robots', rawRobots, renRobots, true],
  ]) {
    if (isList ? JSON.stringify(rawVal) !== JSON.stringify(renVal) : rawVal !== renVal) {
      differences.push({ field, status: (isList ? rawVal.length === 0 : !rawVal) ? 'client-only' : 'changed', raw: rawVal, rendered: renVal })
    }
  }
  if (clientOnlyJsonLd.length > 0 || renderedPage.jsonLd.length !== rawPage.jsonLd.length) {
    differences.push({ field: 'jsonLd', status: rawPage.jsonLd.length === 0 && clientOnlyJsonLd.length > 0 ? 'client-only' : 'changed', raw: rawPage.jsonLd.length, rendered: renderedPage.jsonLd.length, clientOnly: clientOnlyJsonLd.length })
  }

  const rawCan = new Set(rawPage.canonical.map((c) => c.url))
  const renCan = new Set(renderedPage.canonical.map((c) => c.url))
  if (!(rawCan.size > 1 || rawCan.has(null)) && (renCan.size > 1 || renCan.has(null))) add('canonical.conflict', 'fail', root.url, renderedPage.canonical, 'canonical')
  for (const c of renderedPage.canonical) {
    if (c.raw && !rawPage.canonical.some((r) => r.raw === c.raw)) {
      flagLocalhost(add, root.url, 'canonical', c.raw, origin, previewOrigin)
    }
  }
  if (!rawPage.noindex && renderedPage.noindex) add('render.robots', expectNoindex ? 'pass' : 'fail', root.url, 'Rendered DOM injected noindex via JavaScript that was absent in server HTML.', 'indexing')
  else if (rawPage.noindex && !renderedPage.noindex) add('render.robots', 'review', root.url, 'Server HTML sets noindex while rendered DOM omits it. Search engines honor server HTML noindex before running JavaScript.', 'indexing')

  if (clientOnlyJsonLd.length > 0) {
    add('render.jsonld-client-only', 'review', root.url, `${clientOnlyJsonLd.length} JSON-LD block(s) injected client-side only. Prefer server-rendered JSON-LD so crawlers without JS execution receive it.`)
    for (const block of clientOnlyJsonLd) {
      validateJsonLdBlock(block, root.url, { origin: previewOrigin ? undefined : origin, source: 'client-only', isClientOnly: true, add, richResultsOut: entryRichResults })
    }
  }
  if (differences.length > 0) add('render.dom-diff', 'review', root.url, { differences })
  else add('render.dom', 'pass', root.url, { titleMatch: true, descriptionMatch: true, h1Match: true, canonicalMatch: true, robotsMatch: true, jsonLdMatch: true })

  return {
    available: true,
    chromePath: renderRes.chromePath,
    usedNoSandbox: renderRes.usedNoSandbox,
    url: root.url,
    raw: { titles: rawPage.titles, descriptions: rawPage.descriptions, h1: rawPage.h1, canonical: rawCanonicals, robots: rawPage.rules, noindex: rawPage.noindex, jsonLdBlocks: rawPage.jsonLd.length },
    rendered: { titles: renderedPage.titles, descriptions: renderedPage.descriptions, h1: renderedPage.h1, canonical: renCanonicals, robots: renderedPage.rules, noindex: renderedPage.noindex, jsonLdBlocks: renderedPage.jsonLd.length, clientOnlyJsonLdBlocks: clientOnlyJsonLd.length },
    differences,
    richResults: entryRichResults,
  }
}

export async function auditSite(target, { maxPages = 20, expectNoindex = false, siteOrigin = null, render = false, chromePath = null } = {}) {
  target = urlOf(target)
  if (!target || !Number.isInteger(maxPages) || maxPages < 1 || maxPages > 500) throw new Error('Use an HTTP(S) URL and --max-pages from 1 to 500.')
  const findings = []
  const add = (rule, status, url, evidence, source) => findings.push({ rule, status, url, evidence, ...(source ? { source: SOURCES[source] } : {}) })
  const root = await readUrl(target)
  if (root.redirects.length > 1 || (root.redirects.length === 1 && !expectNoindex)) {
    add(root.redirects.length > 1 ? 'page.redirect-chain' : 'page.redirect', root.redirects.length > 1 ? 'fail' : 'review', target, root.redirects, 'canonical')
    const tempRootRedirects = root.redirects.filter((hop) => hop.status === 302 || hop.status === 307)
    if (tempRootRedirects.length) {
      const statuses = [...new Set(tempRootRedirects.map((hop) => hop.status))].join('/')
      const hops = tempRootRedirects.map((hop) => `${hop.status} ${hop.url} -> ${hop.target ?? 'unknown'}`).join(', ')
      add('page.temporary-redirect', 'review', target, `Entry URL uses temporary HTTP ${statuses} redirect (${hops}) instead of permanent 301/308.`, 'canonical')
    }
  }
  const rootUrl = new URL(root.url)
  const origin = rootUrl.origin
  const rootParsed = !siteOrigin && isLoopbackHost(rootUrl.hostname) && root.text && /html/i.test(root.headers?.get('content-type') ?? '')
    ? pageOf(root.text, root.url, root.headers)
    : null
  const previewOrigin = inferPreviewOrigin(rootUrl, rootParsed?.canonical[0]?.raw ?? null, rootParsed?.ogUrl ?? null, siteOrigin)
  const toLocalUrl = (raw) => (previewOrigin && raw ? (toPreviewUrl(raw, origin, previewOrigin)?.href ?? raw) : raw)
  const requests = new Map([[target, Promise.resolve(root)]])
  let robots = null
  let robotsAllowPaths = []
  const read = (url, respectRobots = false) => {
    if (!requests.has(url)) requests.set(url, readUrl(url, origin, respectRobots ? (next) => robots.isAllowed(next, 'Googlebot') !== false : undefined))
    return requests.get(url)
  }
  const headTask = checkHead(root.url, { siteOrigin: previewOrigin, expectNoindex })
  const canRenderEntry = render && root.status >= 200 && root.status < 300 && /html/i.test(root.headers?.get('content-type') ?? '')
  const renderTask = canRenderEntry ? renderDomWithChrome(root.url, { chromePath }) : null
  const entryRichResults = []
  let llmsTask = null
  const robotsUrl = `${origin}/robots.txt`
  const robotsResponse = await read(robotsUrl)
  if (robotsResponse.unchecked || robotsResponse.status === 429 || robotsResponse.status >= 500) {
    const robotsDetail = robotsResponse.status === 429
      ? formatRateLimitMessage('HTTP 429')
      : (robotsResponse.unchecked ?? `HTTP ${robotsResponse.status}. Crawl policy could not be established.`)
    add('robots.fetch', 'unchecked', robotsUrl, robotsDetail, 'robots')
  } else if (robotsResponse.status >= 400) {
    robots = robotsParser(robotsUrl, '')
    add('robots.fetch', 'pass', robotsUrl, `HTTP ${robotsResponse.status}. Google treats this as no robots restrictions.`, 'robots')
  } else if (/html/i.test(robotsResponse.headers?.get('content-type') ?? '')) {
    add('robots.format', 'unchecked', robotsUrl, 'The robots URL returned HTML. Crawl policy could not be established.', 'robots')
  } else {
    const robotsText = Buffer.from(robotsResponse.text).subarray(0, 500 * 1024).toString('utf8')
    robots = robotsParser(robotsUrl, robotsText)
    robotsAllowPaths = extractRobotsAllowPaths(robotsText, origin, robots)
    add('robots.fetch', 'pass', robotsUrl, `HTTP ${robotsResponse.status}.`, 'robots')
    if (Buffer.byteLength(robotsResponse.text) > 500 * 1024) add('robots.size', 'review', robotsUrl, 'Google ignores robots.txt content after 500 KiB.', 'robots')
  }
  const llmsUrl = `${origin}/llms.txt`
  if (robots) {
    if (robots.isAllowed(llmsUrl, 'Googlebot') !== false) {
      llmsTask = probeHeaders(llmsUrl, origin, (next) => robots.isAllowed(next, 'Googlebot') !== false)
    }
    for (const [agent, role] of [['Googlebot', 'Google Search'], ['Twitterbot', 'X link previews'], ['OAI-SearchBot', 'AI search'], ['PerplexityBot', 'AI search'], ['GPTBot', 'model training']]) {
      add('robots.agent', 'pass', root.url, { agent, role, allowed: robots.isAllowed(root.url, agent) !== false }, 'robots')
    }
  }

  const queue = new Map([[root.url, new Set(['entry'])]])
  if (root.url !== target) requests.set(root.url, Promise.resolve({ ...root, redirects: [] }))
  const sitemapAlternates = new Map()
  const enqueue = (url, source, reportExternal = false) => {
    const parsed = url ? URL.parse(url) : null
    if (!parsed || parsed.origin !== origin) {
      if (reportExternal) add('crawl.scope', 'unchecked', url ?? root.url, `${source} target is invalid or outside ${origin}.`)
      return
    }
    if (!queue.has(parsed.href)) queue.set(parsed.href, new Set())
    queue.get(parsed.href).add(source)
  }
  const declaredMaps = new Set((robots ? robots.getSitemaps() : []).map(toLocalUrl))
  const hasDeclaredSitemap = declaredMaps.size > 0
  const maps = hasDeclaredSitemap ? declaredMaps : new Set([`${origin}/sitemap.xml`])
  const parsedMaps = new Set()
  const seenSitemapLocs = new Set()
  const recordCapped = () => ({ count: 0, examples: new Set() })
  const duplicateLocs = recordCapped()
  const malformedSlugs = recordCapped()
  const doubleSlashLocs = recordCapped()
  const xml = new XMLParser({ ignoreAttributes: false, removeNSPrefix: true, parseTagValue: false, trimValues: true })
  while ([...maps].some((u) => !parsedMaps.has(u)) && parsedMaps.size < MAX_SITEMAPS) {
    const raw = [...maps].find((u) => !parsedMaps.has(u))
    parsedMaps.add(raw)
    const url = urlOf(raw)
    if (!url || new URL(url).origin !== origin) {
      add('sitemap.scope', 'unchecked', raw, 'Cross-origin sitemap needs a separate audit.', 'sitemap')
      continue
    }
    const res = await read(url)
    if (res.unchecked || [401, 403, 429].includes(res.status)) {
      add('sitemap.fetch', 'unchecked', url, res.unchecked ?? (res.status === 429 ? formatRateLimitMessage('HTTP 429') : `HTTP ${res.status}.`), 'sitemap')
      continue
    }
    if (res.status !== 200) {
      if (!(expectNoindex && !hasDeclaredSitemap && res.status === 404)) {
        add('sitemap.fetch', 'review', url, `HTTP ${res.status}. A sitemap is optional, but a declared one should resolve.`, 'sitemap')
      }
      continue
    }
    let entries, index = false
    if (/^\s*</.test(res.text)) {
      if (/<!DOCTYPE/i.test(res.text)) {
        add('sitemap.xml', 'unchecked', url, 'Sitemaps with a DTD are not processed.', 'sitemap')
        continue
      }
      const valid = XMLValidator.validate(res.text)
      if (valid !== true) {
        add('sitemap.xml', 'fail', url, valid.err.msg, 'sitemap')
        continue
      }
      const doc = xml.parse(res.text)
      if (Object.hasOwn(doc, 'sitemapindex')) { index = true; entries = asArray(doc.sitemapindex.sitemap) }
      else if (Object.hasOwn(doc, 'urlset')) entries = asArray(doc.urlset.url)
      else {
        add('sitemap.format', 'unchecked', url, 'Only XML urlset/index and plain-text sitemaps are checked. Feeds need a separate check.', 'sitemap')
        continue
      }
    } else if (/text\/plain/.test(res.headers.get('content-type') ?? '')) {
      entries = res.text.split(/\r?\n/).filter((l) => l.trim()).map((loc) => ({ loc: loc.trim() }))
    } else {
      add('sitemap.format', 'fail', url, 'Expected sitemap XML or plain-text URLs.', 'sitemap')
      continue
    }
    if (!hasNoindexHeader(res.headers.get('x-robots-tag'))) {
      add('sitemap.indexable', 'review', url, 'Sitemap has no X-Robots-Tag: noindex header.', 'indexing')
    }
    add('sitemap.parse', 'pass', url, { type: index ? 'index' : 'urlset', entries: entries.length }, 'sitemap')
    if (entries.length > 50000) add('sitemap.count', 'fail', url, `${entries.length} entries exceeds 50,000.`, 'sitemap')
    for (const entry of entries) {
      const parsedLoc = typeof entry.loc === 'string' ? URL.parse(entry.loc) : null
      if (!parsedLoc || !/^https?:$/.test(parsedLoc.protocol) || parsedLoc.username || parsedLoc.password) {
        add('sitemap.loc', 'fail', url, 'An entry has no absolute HTTP(S) loc.', 'sitemap')
        continue
      }
      parsedLoc.hash = ''
      const loc = toLocalUrl(parsedLoc.href)
      if (index) { maps.add(loc); continue }
      const pushIssue = (bucket) => {
        bucket.count++
        if (bucket.examples.size < 10) bucket.examples.add(parsedLoc.href)
      }
      if (seenSitemapLocs.has(loc)) pushIssue(duplicateLocs)
      else seenSitemapLocs.add(loc)
      if (parsedLoc.pathname.includes('//')) pushIssue(doubleSlashLocs)
      if (/(?:^|\/)-|-(?:\/|$)/.test(parsedLoc.pathname)) pushIssue(malformedSlugs)
      enqueue(loc, 'sitemap', true)
      if (entry.lastmod && Number.isNaN(Date.parse(entry.lastmod))) add('sitemap.lastmod', 'review', loc, `Invalid lastmod: ${entry.lastmod}. Actual content freshness is not verified.`, 'sitemap')
      const alternates = asArray(entry.link).filter((l) => l['@_hreflang']).map((l) => {
        const raw = typeof l['@_href'] === 'string' ? l['@_href'].trim() : ''
        return { lang: l['@_hreflang'].toLowerCase(), raw, url: urlOf(raw) }
      })
      if (alternates.length) sitemapAlternates.set(loc, alternates)
    }
  }
  for (const [rule, bucket] of [['sitemap.duplicate-loc', duplicateLocs], ['sitemap.malformed-slug', malformedSlugs], ['sitemap.malformed-url', doubleSlashLocs]]) {
    if (bucket.count) add(rule, 'review', root.url, { count: bucket.count, examples: [...bucket.examples] }, 'sitemap')
  }
  requests.clear()
  requests.set(root.url, Promise.resolve({ ...root, redirects: [] }))
  if (maps.size > parsedMaps.size) add('sitemap.limit', 'unchecked', root.url, `${parsedMaps.size} of ${maps.size} discovered sitemaps checked.`)

  const pages = new Map()
  const visited = new Set()
  const checkedGeneratedImages = new Set()
  const checkedTwitterImages = new Set()
  const generatedImageProbes = []
  const nextBatch = (limit) => {
    const preferred = []
    const others = []
    for (const [url, sources] of queue) {
      if (visited.has(url)) continue
      if (sources.has('hreflang')) {
        preferred.push(url)
        if (preferred.length === limit) return preferred
      } else if (others.length < limit) {
        others.push(url)
      }
    }
    return preferred.concat(others).slice(0, limit)
  }
  while (visited.size < maxPages) {
    const batch = nextBatch(Math.min(4, maxPages - visited.size))
    if (!batch.length) break
    for (const url of batch) visited.add(url)
    const responses = await Promise.all(batch.map(async (url) => {
      if (url !== root.url && (!robots || robots.isAllowed(url, 'Googlebot') === false)) return { url, unchecked: robots ? 'Disallowed for Googlebot by robots.txt.' : 'Crawl policy is unavailable.' }
      return read(url, true)
    }))
    for (let i = 0; i < responses.length; i++) {
      const res = responses[i], requested = batch[i]
      requests.delete(requested)
      const sources = queue.get(requested)
      if (sources.has('sitemap') && robots?.isAllowed(requested, 'Googlebot') === false) add('sitemap.blocked', 'fail', requested, 'Sitemap URL is disallowed for Googlebot.', 'sitemap')
      if (res.unchecked || [401, 403, 429].includes(res.status)) {
        add('page.fetch', 'unchecked', requested, res.unchecked ?? (res.status === 429 ? formatRateLimitMessage('HTTP 429') : `HTTP ${res.status}.`), 'indexing')
        continue
      }
      if (res.status >= 400) { add('page.status', 'fail', requested, `HTTP ${res.status}. Referenced by ${[...sources].join(', ')}.`, 'indexing'); continue }
      if (res.redirects.length) add(res.redirects.length > 1 ? 'page.redirect-chain' : 'page.redirect', sources.has('sitemap') || res.redirects.length > 1 ? 'fail' : 'review', requested, res.redirects, 'canonical')
      if (!/html/i.test(res.headers.get('content-type') ?? '')) {
        if (!hasNoindexHeader(res.headers.get('x-robots-tag'))) add('page.non-html-indexable', sources.has('sitemap') ? 'fail' : 'review', requested, `Non-HTML response (${res.headers.get('content-type') ?? 'no type'}) has no X-Robots-Tag: noindex.`, 'indexing')
        add('page.format', 'unchecked', requested, `Not an HTML page (${res.headers.get('content-type') ?? 'no type'}).`)
        continue
      }
      const page = requested === root.url && rootParsed ? rootParsed : pageOf(res.text, res.url, res.headers)
      page.ttfbMs = res.ttfbMs ?? null
      page.setCookieNames = res.setCookieNames ?? []
      const pageAlternatesCount = page.alternates.length
      page.alternates.push(...(sitemapAlternates.get(requested) ?? []))
      pages.set(requested, page)
      if (!page.noindex && page.setCookieNames.length) add('page.set-cookie', 'review', requested, describeSetCookies(page.setCookieNames))
      if (page.ttfbMs !== null && page.ttfbMs > SLOW_TTFB_MS) add('page.slow-ttfb', 'review', requested, describeSlowTtfb(page.ttfbMs))
      const flagLocalhostForPage = (label, raw) => flagLocalhost(add, requested, label, raw, origin, previewOrigin)
      const allowed = robots?.isAllowed(res.url, 'Googlebot')
      const expectsIndex = sources.has('sitemap') || (requested === root.url && !expectNoindex)
      add('page.indexing', expectsIndex && (page.noindex || allowed === false) ? 'fail' : requested === root.url && expectNoindex && !page.noindex ? 'fail' : !robots ? 'unchecked' : 'pass', requested,
        { noindex: page.noindex, googlebotAllowed: allowed ?? null, expected: expectsIndex ? 'indexable' : requested === root.url && expectNoindex ? 'noindex' : 'not specified' }, 'indexing')
      if (page.noindex && allowed === false) add('page.hidden-noindex', 'review', requested, 'robots.txt prevents crawlers from reading the noindex directive.', 'indexing')
      if (page.snippetLimited || page.excludedSnippets) add('page.snippets', 'review', requested, { snippetLimited: page.snippetLimited, dataNosnippetElements: page.excludedSnippets, note: 'Confirm these intentional preview controls. They can limit content used in Google AI search.' }, 'ai')
      const canonicals = [...new Set(page.canonical.map((c) => c.url))]
      if (canonicals.length > 1 || canonicals.includes(null)) add('canonical.conflict', 'fail', requested, page.canonical, 'canonical')
      else if (!canonicals.length && !page.noindex) add('canonical.missing', 'review', requested, 'No canonical in HTML or HTTP Link headers. Google can still choose one.', 'canonical')
      for (const canonical of page.canonical) {
        if (canonical.raw) flagLocalhostForPage('canonical', canonical.raw)
        if (!ABSOLUTE_URL.test(canonical.raw ?? '')) add('canonical.relative', 'review', requested, canonical.raw ?? 'Empty canonical.', 'canonical')
        const resolvedCanonical = toLocalUrl(canonical.url)
        enqueue(resolvedCanonical, 'canonical', true)
        if (page.noindex && canonical.url) add('canonical.noindex-conflict', 'review', requested, `Noindex page declares canonical ${canonical.url}, sending conflicting signals.`, 'canonical')
        if (sources.has('sitemap') && resolvedCanonical !== res.url) add('sitemap.canonical', 'fail', requested, `Sitemap URL canonicalizes to ${canonical.url}.`, 'sitemap')
      }
      if (page.noindex && pageAlternatesCount) {
        add('hreflang.noindex-conflict', 'review', requested, `Noindex page emits ${pageAlternatesCount} hreflang alternate ${pageAlternatesCount === 1 ? 'link' : 'links'}, sending conflicting indexing signals.`, 'hreflang')
      }
      for (const [label, val] of [['og:url', page.ogUrl], ['og:image', page.ogImage], ['twitter:image', page.twitterImage]]) {
        if (val) flagLocalhostForPage(label, val)
      }
      if (!page.noindex) {
        if (page.titles.length !== 1 || !page.titles[0]) add('page.title', 'review', requested, { titles: page.titles })
        if (!page.descriptions.length || !page.descriptions[0]) add('page.description', 'review', requested, 'No description in server HTML.')
        if (!page.h1.length) add('page.h1', 'review', requested, 'No H1 in server HTML. Check the rendered page before concluding it is missing.')
        const parsedTwitterImage = page.twitterImage ? urlOf(page.twitterImage, res.url) : null
        if (requested !== root.url) {
          if (!page.maxImagePreviewLarge) add('page.max-image-preview', 'review', requested, 'No robots rule sets max-image-preview:large, which Google recommends for Discover.', 'indexing')
          if (page.ogImage && !ABSOLUTE_URL.test(page.ogImage)) add('page.og-image', 'review', requested, `og:image is not an absolute URL: "${page.ogImage}".`)
          if (page.twitterImage && (!ABSOLUTE_URL.test(page.twitterImage) || !parsedTwitterImage)) add('page.twitter-image', 'review', requested, `twitter:image is not a valid absolute URL: "${page.twitterImage}".`)
          const cardWarning = twitterCardWarning(page.twitterCard)
          if (cardWarning) add('page.twitter-card', 'review', requested, cardWarning)
          for (const mismatch of page.metaAttrMismatches) add('page.meta-attribute', 'review', requested, mismatch)
          const snippets = { title: page.titles[0], description: page.descriptions[0], 'og:description': page.ogDescription, 'twitter:description': page.twitterDescription }
          for (const message of snippetLengthWarnings(snippets)) add('page.snippet-length', 'review', requested, message)
        }
        const validTwitterImage = parsedTwitterImage ? page.twitterImage : null
        const xImage = validTwitterImage || page.ogImage
        const shareValues = validTwitterImage && validTwitterImage !== page.ogImage ? [page.ogImage, validTwitterImage].filter(Boolean) : [xImage].filter(Boolean)
        for (const imgVal of shareValues) {
          const parsedImg = URL.parse(imgVal, res.url)
          if (!parsedImg) continue
          parsedImg.hash = ''
          const checkRobots = Boolean(robots && imgVal === xImage)
          const isGenerated = isGeneratedImageRoute(parsedImg)
          if (!checkRobots && !isGenerated) continue
          const probeUrl = previewOrigin ? toPreviewUrl(parsedImg, origin, previewOrigin) : parsedImg
          if (probeUrl.origin !== origin) continue
          const probeHref = probeUrl.href
          if (checkRobots && !checkedTwitterImages.has(probeHref)) {
            checkedTwitterImages.add(probeHref)
            if (robots.isAllowed(probeHref, 'Twitterbot') === false) {
              add('robots.twitter-image', 'fail', parsedImg.href, 'robots.txt disallows Twitterbot from fetching this share image, which prevents X link previews.', 'robots')
            }
          }
          if (!isGenerated || checkedGeneratedImages.has(probeHref)) continue
          if (robots && robots.isAllowed(probeHref, 'Googlebot') === false) continue
          checkedGeneratedImages.add(probeHref)
          generatedImageProbes.push(probeHeaders(probeHref, origin, (next) => !robots || robots.isAllowed(next, 'Googlebot') !== false))
        }
      }
      if (page.missingAlt) add('page.image-alt', 'review', requested, `${page.missingAlt} images lack an alt attribute. Decorative images may use empty alt.`)
      if (page.emailObfuscated && requested !== root.url) add('page.email-obfuscation', 'review', requested, 'Cloudflare Email Obfuscation rewrote email addresses, so crawlers that skip JavaScript see "[email protected]".')
      for (const block of page.jsonLd) {
        validateJsonLdBlock(block, requested, {
          origin: previewOrigin ? undefined : origin,
          source: 'server',
          add,
          richResultsOut: requested === root.url ? entryRichResults : null,
        })
      }
      for (const alternate of page.alternates) {
        flagLocalhostForPage(`hreflang ${alternate.lang}`, alternate.raw)
        enqueue(toLocalUrl(alternate.url), 'hreflang', true)
      }
      if (!page.nofollow) for (const anchor of page.anchors) enqueue(toLocalUrl(anchor), `link from ${requested}`)
    }
  }
  for (const imgRes of await Promise.all(generatedImageProbes)) {
    if (imgRes.unchecked || [401, 403, 429].includes(imgRes.status)) {
      add('page.fetch', 'unchecked', imgRes.url, imgRes.unchecked ?? (imgRes.status === 429 ? formatRateLimitMessage('HTTP 429') : `HTTP ${imgRes.status}.`), 'indexing')
      continue
    }
    if (imgRes.status >= 400) {
      add('page.status', 'fail', imgRes.url, `HTTP ${imgRes.status} for generated social image route.`, 'indexing')
      continue
    }
    if (imgRes.status === 200 && !hasNoindexHeader(imgRes.headers?.get('x-robots-tag'))) {
      add('page.non-html-indexable', 'review', imgRes.url, 'Generated social image route has no X-Robots-Tag: noindex header.', 'indexing')
    }
  }
  const robotsAllowProbes = robotsAllowPaths
    .filter(({ url }) => !pages.has(url))
    .map(async (entry) => ({ entry, res: await probeHeaders(entry.url, origin, (next) => !robots || robots.isAllowed(next, 'Googlebot') !== false) }))
  for (const { entry, res } of await Promise.all(robotsAllowProbes)) {
    if (res.status === 404 || res.status === 410) {
      add('robots.dead-allow', 'review', entry.url, `Explicit robots.txt Allow path "${entry.raw}" returned HTTP ${res.status}.`, 'robots')
    }
  }
  if (llmsTask && !visited.has(llmsUrl)) {
    const llmsRes = await llmsTask
    const ct = llmsRes.headers?.get('content-type') ?? ''
    if (llmsRes.status === 200 && !/html/i.test(ct) && !hasNoindexHeader(llmsRes.headers?.get('x-robots-tag'))) {
      add('page.non-html-indexable', 'review', llmsUrl, `Non-HTML response (${ct || 'no type'}) has no X-Robots-Tag: noindex.`, 'indexing')
    }
  }

  for (const [url, page] of pages) {
    for (const canonical of page.canonical) {
      const destination = pages.get(toLocalUrl(canonical.url))
      if (!page.noindex && destination?.noindex) add('canonical.noindex', 'fail', url, `Canonical target ${canonical.url} has noindex.`, 'canonical')
      else if (destination && destination.canonical.some((c) => toLocalUrl(c.url) !== destination.url)) add('canonical.chain', 'fail', url, `Canonical target ${canonical.url} is not self-canonical.`, 'canonical')
      else if (canonical.url && !destination) add('canonical.target', 'unchecked', url, `Target ${canonical.url} was not parsed in this crawl.`, 'canonical')
    }
    const alternates = page.alternates
    if (!alternates.length) continue
    const grouped = new Map()
    for (const { lang, url: href } of alternates) {
      if (!grouped.has(lang)) grouped.set(lang, new Set())
      grouped.get(lang).add(toLocalUrl(href))
      let valid = lang === 'x-default'
      if (!valid && /^[a-z]{2}(?:-[a-z]{4})?(?:-[a-z]{2})?$/.test(lang)) {
        try { valid = new Intl.Locale(lang).toString().toLowerCase() === lang && !!new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' }).of(lang.slice(0, 2)) } catch { valid = false }
      }
      if (!valid || !href) add('hreflang.value', 'review', url, { lang, target: href }, 'hreflang')
    }
    for (const href of new Set(alternates.map((a) => a.url).filter(Boolean))) {
      const destination = pages.get(toLocalUrl(href))
      if (!destination) add('hreflang.target', 'unchecked', url, `Target ${href} was not parsed in this crawl.`, 'hreflang')
      else if (destination.noindex) add('hreflang.noindex', 'fail', url, `Target ${href} has noindex.`, 'hreflang')
      else if (destination.canonical.some((c) => toLocalUrl(c.url) !== destination.url)) add('hreflang.canonical', 'fail', url, `Target ${href} is not canonical.`, 'hreflang')
      else if (!destination.alternates.some((a) => toLocalUrl(a.url) === page.url)) add('hreflang.return', 'fail', url, `Target ${href} has no return annotation.`, 'hreflang')
    }
    if (!alternates.some((a) => toLocalUrl(a.url) === page.url)) add('hreflang.self', 'review', url, 'No self-reference in the observed alternate set.', 'hreflang')
    for (const [lang, urls] of grouped) if (urls.size > 1) add('hreflang.conflict', 'fail', url, { lang, urls: [...urls] }, 'hreflang')
  }
  for (const field of ['titles', 'descriptions']) {
    const groups = new Map()
    for (const page of pages.values()) {
      if (page.noindex || page.canonical.some((c) => toLocalUrl(c.url) !== page.url)) continue
      const text = compact(page[field][0] ?? '').toLowerCase()
      if (!text) continue
      if (!groups.has(text)) groups.set(text, new Set())
      groups.get(text).add(page.url)
    }
    for (const [text, urls] of groups) if (urls.size > 1) add(`duplicate.${field}`, 'review', [...urls][0], { text, urls: [...urls] })
  }
  const pending = [...queue.keys()].filter((url) => !visited.has(url))
  if (pending.length) add('crawl.limit', 'unchecked', root.url, { visited: visited.size, pending: pending.length, maxPages })
  const head = await headTask
  const groupedHead = new Map()
  for (const report of head.agents) {
    const errorStatus = !report.status || [401, 403, 429].includes(report.status) ? 'unchecked' : 'fail'
    for (const [rule, status, messages] of [
      ['head.error', errorStatus, report.errors],
      ['head.warning', 'review', report.warnings],
    ]) {
      for (const message of messages) {
        const key = `${rule}\0${status}\0${message}`
        let entry = groupedHead.get(key)
        if (!entry) {
          entry = { rule, status, message, agents: [] }
          groupedHead.set(key, entry)
        }
        if (!entry.agents.includes(report.agent)) entry.agents.push(report.agent)
      }
    }
  }
  for (const { rule, status, message, agents } of groupedHead.values()) {
    add(rule, status, root.url, { agent: agents.join(', '), agents, message })
  }
  if (head.site) {
    for (const message of head.site.errors) add('head.error', 'fail', root.url, { agent: 'site', message })
    for (const message of head.site.warnings) add('head.warning', 'review', root.url, { agent: 'site', message })
  }
  const renderReport = render
    ? await evaluateRenderedEntry({
        root,
        rawPage: pages.get(root.url),
        renderTask,
        expectNoindex,
        origin,
        previewOrigin,
        toLocalUrl,
        entryRichResults,
        add,
      })
    : null
  findings.sort((a, b) => a.url.localeCompare(b.url) || a.rule.localeCompare(b.rule) || JSON.stringify(a.evidence).localeCompare(JSON.stringify(b.evidence)))
  const summary = { pass: 0, review: 0, unchecked: 0, fail: 0 }
  for (const finding of findings) if (Object.hasOwn(summary, finding.status)) summary[finding.status]++
  const renderNote = !render || renderReport?.available
    ? null
    : (renderReport && !renderReport.probed ? renderReport.skipReason : 'headless Chrome unavailable')
  const coverageMode = !render
    ? 'server HTML, no JavaScript rendering'
    : renderReport?.available
      ? 'server HTML crawl with headless Chrome DOM render on entry page'
      : `server HTML, no JavaScript rendering (${renderNote})`
  const uncheckedItems = [
    !render
      ? 'Rendered content and layout'
      : renderReport?.available
        ? 'Rendered subpages beyond entry page and visual layout'
        : `Rendered content and layout (${renderNote})`,
    'Core Web Vitals',
    render ? 'Actual Google indexing and canonical selection (confirm in Search Console)' : 'Actual Google indexing and canonical selection',
    'Content quality and search intent',
    'Share-card composition',
    renderReport?.available
      ? 'Authoritative rich-result eligibility (confirm in Google Rich Results Test) and structured-data truthfulness'
      : render
        ? 'Rich-result eligibility (confirm in Google Rich Results Test) and structured-data truthfulness'
        : 'Rich-result eligibility and structured-data truthfulness',
    'Whether lastmod matches an actual content change',
  ]
  const publicRenderReport = renderReport ? (({ probed, skipReason, ...rest }) => rest)(renderReport) : null
  return { url: root.url, ...(previewOrigin ? { previewOriginMap: { from: previewOrigin, to: origin } } : {}), rulesCheckedOn: '2026-11-20', valid: summary.fail === 0, summary, findings,
    coverage: { visited: visited.size, discovered: queue.size, parsedPages: pages.size, sitemaps: parsedMaps.size, maxPages, maxSitemaps: MAX_SITEMAPS,
      crawlComplete: summary.unchecked === 0, mode: coverageMode,
      unchecked: uncheckedItems },
    ...(publicRenderReport ? { render: publicRenderReport } : {}),
    pages: [...pages.values()].map(({ anchors, jsonLd, ...page }) => page), head }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: {
        'max-pages': { type: 'string', default: '20' },
        'expect-noindex': { type: 'boolean', default: false },
        'site-origin': { type: 'string' },
        render: { type: 'boolean', default: false },
        chrome: { type: 'string' },
        json: { type: 'boolean', default: false },
      },
    })
    if (positionals.length !== 1) throw new Error('Usage: node scripts/audit.mjs <url> [--max-pages 20] [--expect-noindex] [--site-origin <origin>] [--render] [--chrome <binary>] [--json]')
    const result = await auditSite(positionals[0], {
      maxPages: Number(values['max-pages']),
      expectNoindex: values['expect-noindex'],
      siteOrigin: values['site-origin'] ?? null,
      render: values.render,
      chromePath: values.chrome ?? null,
    })
    if (values.json) console.log(JSON.stringify(result, null, 2))
    else {
      for (const f of result.findings) console.log(`${f.status}: ${f.rule} ${f.url}\n  ${typeof f.evidence === 'string' ? f.evidence : JSON.stringify(f.evidence)}`)
      console.log(`Checked ${result.coverage.parsedPages} HTML pages. Discovered-URL crawl ${result.coverage.crawlComplete ? 'complete' : 'partial'}. ${result.valid ? 'No confirmed failures.' : 'Confirmed failures found.'}`)
      console.log(`Not checked: ${result.coverage.unchecked.join(', ')}.`)
    }
    process.exitCode = result.valid ? 0 : 1
  } catch (error) {
    console.error(error.message)
    process.exitCode = 2
  }
}
