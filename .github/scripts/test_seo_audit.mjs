import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdtemp, mkdir, writeFile, readFile, cp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { gzipSync } from 'node:zlib'
import { auditSite } from '../../plugins/seo-skills/skills/seo-audit/scripts/audit.mjs'
import { checkHead, findChromePath, inspectRichResults, snippetLengthWarnings } from '../../plugins/seo-skills/skills/seo-audit/scripts/check_head.mjs'
import { checkLlmsTxt } from '../../plugins/seo-skills/skills/seo-audit/scripts/check_llms_txt.mjs'
import { loadTables, validateDocument, validateFromUrl } from '../../plugins/seo-skills/skills/schema/scripts/validate_schema.mjs'

const exec = promisify(execFile)
const scripts = resolve('plugins/seo-skills/skills/seo-audit/scripts')
const schemaScripts = resolve('plugins/seo-skills/skills/schema/scripts')
const html = (origin, path, extra = '', body = '', title = path, description = `About ${path}`) => `<!doctype html><html><head><title>${title}</title><meta name="description" content="${description}"><link rel="canonical" href="${origin}${path}">${extra}</head><body><h1>${title}</h1>${body}</body></html>`
const fakePng = (width, height) => {
  const buf = Buffer.alloc(24)
  buf.write('\x89PNG\r\n\x1a\n', 0, 'latin1')
  buf.writeUInt32BE(width, 16)
  buf.writeUInt32BE(height, 20)
  return buf
}

async function serve(t, route) {
  const hits = []
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`)
    hits.push(url.pathname)
    const reply = await route(url, req, res)
    if (res.writableEnded || req.socket.destroyed) return
    const payload = reply ?? { status: 404, body: 'Not found' }
    res.writeHead(payload.status ?? 200, { 'content-type': payload.type ?? 'text/html', ...payload.headers })
    res.end(payload.body ?? '')
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.closeAllConnections(); server.close() })
  return { origin: `http://127.0.0.1:${server.address().port}`, hits }
}

const failures = (result) => result.findings.filter((f) => f.status === 'fail')

test('reports date-only profile timestamps on discovered pages', async (t) => {
  const { origin } = await serve(t, (u) => {
    if (u.pathname === '/robots.txt') return { type: 'text/plain', body: 'User-agent: *\nAllow: /' }
    if (u.pathname === '/') return { body: html(u.origin, '/', '', '<a href="/profile">Profile</a>') }
    if (u.pathname === '/profile') return { body: html(u.origin, '/profile', `<script type="application/ld+json">${JSON.stringify({ '@type': 'ProfilePage', dateCreated: '2026-11-08', dateModified: '2026-11-08T21:03:10+03:00' })}</script>`) }
  })
  const result = await auditSite(origin)
  const dates = result.findings.filter((f) => f.rule === 'schema.profile-date')
  assert.equal(dates.length, 1)
  assert.equal(dates[0].url, `${origin}/profile`)
  assert.match(dates[0].evidence, /dateCreated/)
  assert.doesNotMatch(dates[0].evidence, /dateModified/)
})

test('audits XML indexes, locale pairs, HTTP canonicals, and crawler policies without false failures', async (t) => {
  const { origin } = await serve(t, (u) => {
    const locales = ['en', 'fr'].map((lang) => `<link rel="alternate" hreflang="${lang}" href="${u.origin}/${lang}">`).join('')
    if (u.pathname === '/robots.txt') return { type: 'text/plain', body: `User-agent: *\nAllow: /\nUser-agent: GPTBot\nDisallow: /\nSitemap: ${u.origin}/index.xml` }
    if (u.pathname === '/index.xml') return { type: 'application/xml', body: `<sitemapindex><sitemap><loc>${u.origin}/pages.xml</loc></sitemap></sitemapindex>` }
    if (u.pathname === '/pages.xml') return { type: 'application/xml', body: `<urlset>${['/en', '/fr', '/headers'].map((p) => `<url><loc>${u.origin}${p}</loc></url>`).join('')}</urlset>` }
    if (u.pathname === '/headers') return { headers: { Link: `<${u.origin}/headers>; rel="canonical"` }, body: '<html><head><title>HTTP canonical</title></head><body><h1>HTTP canonical</h1></body></html>' }
    if (['/en', '/fr'].includes(u.pathname)) return { body: html(u.origin, u.pathname, locales) }
    if (u.pathname === '/') return { body: html(u.origin, '/', '', '<a href="/en">English</a>') }
  })
  const result = await auditSite(origin)
  assert.deepEqual(failures(result), [])
  assert.equal(result.coverage.parsedPages, 4)
  assert.equal(result.coverage.sitemaps, 2)
  assert.equal(result.coverage.crawlComplete, true)
  assert.equal(result.findings.find((f) => f.rule === 'robots.agent' && f.evidence.agent === 'GPTBot').evidence.allowed, false)
  assert.equal(result.pages.find((p) => p.url.endsWith('/headers')).canonical[0].url, `${origin}/headers`)
})

test('finds broken sitemap, canonical, locale and internal-link contracts without crawling disallowed pages', async (t) => {
  const { origin, hits } = await serve(t, (u) => {
    if (u.pathname === '/robots.txt') return { type: 'text/plain', body: `User-agent: *\nDisallow: /blocked\nSitemap: ${u.origin}/sitemap.xml` }
    if (u.pathname === '/sitemap.xml') return { type: 'application/xml', body: `<urlset>${['/blocked', '/private', '/old'].map((p) => `<url><loc>${u.origin}${p}</loc></url>`).join('')}</urlset>` }
    if (u.pathname === '/private') return { headers: { 'X-Robots-Tag': 'googlebot: noindex' }, body: html(u.origin, u.pathname) }
    if (u.pathname === '/old') return { status: 301, headers: { location: '/new' } }
    if (u.pathname === '/new') return { body: html(u.origin, u.pathname) }
    if (u.pathname === '/en') return { body: html(u.origin, u.pathname, `<link rel="alternate" hreflang="en" href="${u.origin}/en"><link rel="alternate" hreflang="fr" href="${u.origin}/fr">`) }
    if (u.pathname === '/fr') return { body: html(u.origin, u.pathname) }
    if (u.pathname === '/') return { body: html(u.origin, '/', `<link rel="canonical" href="${u.origin}/private"><script type="application/ld+json">{broken}</script>`, '<a href="/missing">Missing page</a><a href="/en">English</a>') }
  })
  const result = await auditSite(origin)
  const rules = new Set(failures(result).map((f) => f.rule))
  for (const rule of ['sitemap.blocked', 'page.indexing', 'page.redirect', 'page.status', 'canonical.conflict', 'canonical.noindex', 'hreflang.return', 'schema.json']) assert(rules.has(rule), rule)
  assert.equal(hits.includes('/blocked'), false)
  assert.equal(result.valid, false)
})

test('bounds discovery, reports unvisited targets, and does not fetch external canonicals', async (t) => {
  const foreign = await serve(t, () => ({ body: '<title>External</title>' }))
  const { origin, hits } = await serve(t, (u) => {
    if (u.pathname === '/robots.txt') return { type: 'text/plain', body: 'User-agent: *\nAllow: /' }
    if (u.pathname === '/') return { body: html(u.origin, '/', `<link rel="canonical" href="${foreign.origin}/">`, '<a href="/ignored" rel="nofollow">Ignored</a><a href="/one">One</a><a href="/two">Two</a><a href="/three">Three</a>') }
    if (['/one', '/two', '/three'].includes(u.pathname)) return { body: html(u.origin, u.pathname) }
  })
  const result = await auditSite(origin, { maxPages: 2 })
  assert.equal(result.coverage.visited, 2)
  assert.equal(result.coverage.crawlComplete, false)
  assert(result.findings.some((f) => f.rule === 'crawl.limit'))
  assert.equal(hits.includes('/ignored'), false)
  assert.equal(hits.includes('/two'), false)
  assert.equal(hits.includes('/three'), false)
  assert.deepEqual(foreign.hits, [])
})

test('treats expected noindex, missing optional files, and training restrictions as policy rather than SEO errors', async (t) => {
  const { origin } = await serve(t, (u) => u.pathname === '/' ? { headers: { 'X-Robots-Tag': 'none, nosnippet' }, body: html(u.origin, '/') } : undefined)
  const result = await auditSite(origin, { expectNoindex: true })
  assert.deepEqual(failures(result), [])
  assert(result.findings.some((f) => f.rule === 'page.snippets' && f.status === 'review'))
  assert.equal(result.pages[0].noindex, true)
  assert.equal(result.pages[0].nofollow, true)
  const publicAudit = await auditSite(origin)
  assert(publicAudit.findings.some((f) => f.rule === 'page.indexing' && f.status === 'fail'))
})

test('reports unavailable robots as unchecked and does not crawl discovered pages', async (t) => {
  const { origin, hits } = await serve(t, (u) => {
    if (u.pathname === '/robots.txt') return { status: 503, type: 'text/plain', body: 'Try later' }
    if (u.pathname === '/') return { body: html(u.origin, '/', '', '<a href="/not-crawled">Later</a>') }
  })
  const result = await auditSite(origin)
  assert.equal(result.coverage.crawlComplete, false)
  assert(result.findings.some((f) => f.rule === 'robots.fetch' && f.status === 'unchecked'))
  assert.equal(hits.includes('/not-crawled'), false)
})

test('preserves query strings and XML entities while matching sitemap and HTML locale annotations', async (t) => {
  const { origin } = await serve(t, (u) => {
    if (u.pathname === '/robots.txt') return { type: 'text/plain', body: `User-agent: *\nAllow: /\nSitemap: ${u.origin}/sitemap.xml` }
    if (u.pathname === '/sitemap.xml') return { type: 'application/xml', body: `<urlset xmlns:xhtml="http://www.w3.org/1999/xhtml"><url><loc>${u.origin}/?lang=en&amp;page=1</loc><xhtml:link rel="alternate" hreflang="en" href="${u.origin}/?lang=en&amp;page=1"/></url></urlset>` }
    if (u.pathname === '/') return { body: html(u.origin, '/?lang=en&amp;page=1', '<!-- <link rel="canonical" href="/wrong"> -->') }
  })
  const result = await auditSite(`${origin}/?lang=en&page=1`)
  assert.deepEqual(failures(result), [])
  assert.equal(result.pages[0].canonical[0].url, `${origin}/?lang=en&page=1`)
  assert.equal(result.pages[0].alternates[0].url, `${origin}/?lang=en&page=1`)
})

test('keeps CLI JSON and exit behavior usable without turning crawler warnings into errors', async (t) => {
  const { origin } = await serve(t, (u) => u.pathname === '/' ? { body: html(u.origin, '/') } : undefined)
  const { stdout } = await exec(process.execPath, [join(scripts, 'audit.mjs'), origin, '--json', '--max-pages', '1'])
  const result = JSON.parse(stdout)
  assert.equal(result.valid, true)
  assert.equal(result.coverage.visited, 1)
  const head = JSON.parse((await exec(process.execPath, [join(scripts, 'check_head.mjs'), origin, '--json'])).stdout)
  assert.equal(head.agents.length, 6)
  assert.equal(head.agents[0].title.text, '/')
  await assert.rejects(exec(process.execPath, [join(scripts, 'audit.mjs'), origin, '--max-pages', '0']), (e) => e.code === 2)
})

test('SEO sync preserves local scripts, guidance, and references and excludes installed dependencies from archives', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'seo-sync-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const scriptDir = join(root, '.github/scripts')
  await mkdir(scriptDir, { recursive: true })
  for (const name of ['sync-seo-skills.sh', '_helpers.sh']) await cp(resolve('.github/scripts', name), join(scriptDir, name))
  const bin = join(root, 'bin')
  await mkdir(bin)
  await writeFile(join(bin, 'git'), '#!/bin/sh\necho "Upstream access is forbidden in packaging" >&2\nexit 91\n', { mode: 0o755 })
  const sources = new Map()
  for (const skill of ['seo-audit', 'ai-search-seo', 'programmatic-seo', 'schema', 'site-architecture']) {
    const dir = join(root, 'plugins/seo-skills/skills', skill)
    for (const [name, value] of [['SKILL.md', `# ${skill}\nKeep local guidance.\n`], ['scripts/custom.mjs', 'console.log("custom rule")\n'], ['references/local.md', 'Keep local evidence.\n'], ['scripts/package-lock.json', '{"lockfileVersion":3}\n']]) {
      const file = join(dir, name)
      await mkdir(resolve(file, '..'), { recursive: true })
      await writeFile(file, value)
      sources.set(file, value)
    }
    await mkdir(join(dir, 'scripts/node_modules/dependency'), { recursive: true })
    await writeFile(join(dir, 'scripts/node_modules/dependency/unwanted.txt'), 'Do not package installed dependencies.')
  }
  const hashes = []
  for (let run = 0; run < 2; run++) {
    const { stderr } = await exec('bash', [join(scriptDir, 'sync-seo-skills.sh')], { env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } })
    assert.equal(stderr.trim(), '')
    for (const [file, expected] of sources) assert.equal(await readFile(file, 'utf8'), expected)
    const archive = join(root, 'plugins/seo-skills/skills/seo-audit/seo-audit.zip')
    hashes.push(await readFile(archive))
    const aiSearchArchive = join(root, 'plugins/seo-skills/skills/ai-search-seo/ai-search-seo.zip')
    assert((await readFile(aiSearchArchive)).length > 0)
    const entries = (await exec('unzip', ['-Z1', archive])).stdout
    assert(entries.includes('seo-audit/scripts/custom.mjs'))
    assert(entries.includes('seo-audit/references/local.md'))
    assert(entries.includes('seo-audit/scripts/package-lock.json'))
    assert(!entries.includes('node_modules'))
  }
  assert.deepEqual(hashes[0], hashes[1])
})


test('checks gzip sitemaps and skips repeated index URLs without an unbounded walk', async (t) => {
  const { origin } = await serve(t, (u) => {
    if (u.pathname === '/robots.txt') return { type: 'text/plain', body: 'Sitemap: '+u.origin+'/sitemap.xml' }
    if (u.pathname === '/sitemap.xml') return { type: 'application/xml', body: '<sitemapindex><sitemap><loc>'+u.origin+'/sitemap.xml</loc></sitemap><sitemap><loc>'+u.origin+'/pages.xml.gz</loc></sitemap></sitemapindex>' }
    if (u.pathname === '/pages.xml.gz') return { type: 'application/gzip', body: gzipSync('<urlset><url><loc>'+u.origin+'/</loc></url></urlset>') }
    if (u.pathname === '/') return { body: html(u.origin, '/') }
  })
  const result = await auditSite(origin)
  assert.equal(result.coverage.sitemaps, 2)
  assert.deepEqual(failures(result), [])
})

test('separates malformed sitemaps and duplicate metadata from client-rendered content that was not inspected', async (t) => {
  const { origin } = await serve(t, (u) => {
    if (u.pathname === '/robots.txt') return { type: 'text/plain', body: 'User-agent: *\nAllow: /' }
    if (u.pathname === '/sitemap.xml') return { type: 'application/xml', body: '<urlset><url></urlset>' }
    if (u.pathname === '/') return { body: html(u.origin, '/', '', '<a href="/duplicate">Duplicate</a><a href="/app">App</a>', 'Shared title') }
    if (u.pathname === '/duplicate') return { body: html(u.origin, u.pathname, '', '<img src="/picture.png"><link rel="canonical" href="/body-canonical-ignored">', 'Shared title') }
    if (u.pathname === '/app') return { body: '<html><head><script src="/app.js"></script></head><body><div id="root"></div></body></html>' }
  })
  const result = await auditSite(origin)
  assert(result.findings.some((f) => f.rule === 'sitemap.xml' && f.status === 'fail'))
  assert(result.findings.some((f) => f.rule === 'duplicate.titles' && f.status === 'review'))
  assert(result.findings.some((f) => f.rule === 'page.image-alt' && f.status === 'review'))
  assert(!failures(result).some((f) => f.url.endsWith('/app')))
  assert.equal(result.pages.find((p) => p.url.endsWith('/duplicate')).canonical.length, 1)
  assert(result.coverage.unchecked.includes('Rendered content and layout'))
})

test('keeps blocked user-agent probes and rate limits out of confirmed SEO failures', async (t) => {
  const { origin } = await serve(t, (u) => {
    if (u.pathname === '/robots.txt') return { type: 'text/plain', body: 'User-agent: *\nAllow: /' }
    if (u.pathname === '/') return { status: 403, body: '<title>Challenge</title>' }
  })
  const result = await auditSite(origin)
  assert.deepEqual(failures(result), [])
  assert.equal(result.coverage.crawlComplete, false)
  assert(result.findings.some((f) => f.rule === 'head.error' && f.status === 'unchecked'))
})


test('does not follow a discovered redirect into a robots-disallowed path', async (t) => {
  const { origin, hits } = await serve(t, (u) => {
    if (u.pathname === '/robots.txt') return { type: 'text/plain', body: 'User-agent: *\nDisallow: /blocked' }
    if (u.pathname === '/') return { body: html(u.origin, '/', '', '<a href="/go">Go</a>') }
    if (u.pathname === '/go') return { status: 302, headers: { location: '/blocked' } }
    if (u.pathname === '/blocked') return { body: html(u.origin, '/blocked') }
  })
  const result = await auditSite(origin)
  assert.equal(hits.includes('/blocked'), false)
  assert(result.findings.some((f) => f.url.endsWith('/go') && f.status === 'unchecked'))
})

test('keeps entry redirects separate from the canonical sitemap destination', async (t) => {
  const { origin } = await serve(t, (u) => {
    if (u.pathname === '/') return { status: 307, headers: { location: '/en' } }
    if (u.pathname === '/robots.txt') return { type: 'text/plain', body: 'User-agent: *\nAllow: /' }
    if (u.pathname === '/sitemap.xml') return { type: 'application/xml', body: `<urlset><url><loc>${u.origin}/en</loc></url></urlset>` }
    if (u.pathname === '/en') return { body: html(u.origin, '/en') }
  })
  const result = await auditSite(origin)
  assert.deepEqual(failures(result), [])
  assert(result.findings.some((f) => f.rule === 'page.redirect' && f.url === `${origin}/` && f.status === 'review'))
  assert(!result.findings.some((f) => f.rule === 'page.redirect' && f.url === `${origin}/en`))
})

test('flags redirect chains, canonical chains, subpage email obfuscation, and unindexed non-HTML links while deduplicating shared hreflang targets', async (t) => {
  const { origin, hits } = await serve(t, (u) => {
    const locales = `<link rel="alternate" hreflang="en" href="${u.origin}/en"><link rel="alternate" hreflang="x-default" href="${u.origin}/en">`
    if (u.pathname === '/robots.txt') return { type: 'text/plain', body: 'User-agent: *\nAllow: /' }
    if (u.pathname === '/sitemap.xml') return { type: 'application/xml', body: `<urlset><url><loc>${u.origin}/</loc></url></urlset>` }
    if (u.pathname === '/') return { body: html(u.origin, '/', locales, '<a href="/legacy">Legacy</a><a href="/sub">Sub</a><a href="/chain-a">Chain A</a><a href="/llms.txt">LLMs</a>') }
    if (u.pathname === '/legacy') return { status: 308, headers: { location: '/mid' } }
    if (u.pathname === '/mid') return { status: 307, headers: { location: '/sub' } }
    if (u.pathname === '/sub') return { body: html(u.origin, '/sub', '', '<a href="/cdn-cgi/l/email-protection#deadbeef">[email&#160;protected]</a>') }
    if (u.pathname === '/chain-a') return { body: html(u.origin, '/chain-b').replace(`<h1>/chain-b</h1>`, '<h1>/chain-a</h1><a href="/chain-b">B</a>') }
    if (u.pathname === '/chain-b') return { body: html(u.origin, '/').replace('<h1>/</h1>', '<h1>/chain-b</h1>') }
    if (u.pathname === '/en') return { status: 429, body: 'Rate limited' }
    if (u.pathname === '/llms.txt') return { type: 'text/plain', body: '# Site\n> Summary\n## Docs\n- [Home](' + u.origin + '/): Home' }
  })
  const result = await auditSite(origin, { maxPages: 10 })
  assert(result.findings.some((f) => f.rule === 'page.redirect-chain' && f.url === `${origin}/legacy` && f.status === 'fail'))
  assert(result.findings.some((f) => f.rule === 'canonical.chain' && f.url === `${origin}/chain-a` && f.status === 'fail'))
  assert(result.findings.some((f) => f.rule === 'page.email-obfuscation' && f.url === `${origin}/sub` && f.status === 'review'))
  assert(result.findings.some((f) => f.rule === 'page.non-html-indexable' && f.url === `${origin}/llms.txt` && f.status === 'review'))
  assert.equal(hits.includes('/cdn-cgi/l/email-protection'), false)
  assert.equal(result.findings.filter((f) => f.rule === 'hreflang.target' && f.url === `${origin}/`).length, 1)
})

test('surfaces missing noindex on sitemaps, unlinked llms.txt, and generated social image routes', async (t) => {
  const { origin } = await serve(t, (u) => {
    if (u.pathname === '/robots.txt') return { type: 'text/plain', body: `User-agent: *\nAllow: /\nSitemap: ${u.origin}/sitemap.xml` }
    if (u.pathname === '/sitemap.xml') return { type: 'application/xml', body: `<urlset><url><loc>${u.origin}/</loc></url></urlset>` }
    if (u.pathname === '/llms.txt') return { type: 'text/plain', body: `# Site\n> Summary\n## Docs\n- [Home](${u.origin}/): Home` }
    if (u.pathname === '/en/opengraph-image') return { type: 'image/png', body: fakePng(1200, 630) }
    if (u.pathname === '/favicon.png') return { type: 'image/png', body: fakePng(96, 96) }
    if (u.pathname === '/') {
      return {
        body: html(
          u.origin,
          '/',
          `<meta property="og:image" content="${u.origin}/en/opengraph-image"><link rel="icon" type="image/png" sizes="96x96" href="${u.origin}/favicon.png">`
        ),
      }
    }
  })
  const result = await auditSite(origin)
  assert.deepEqual(failures(result), [])
  assert(result.findings.some((f) => f.rule === 'sitemap.indexable' && f.url === `${origin}/sitemap.xml`))
  assert(result.findings.some((f) => f.rule === 'page.non-html-indexable' && f.url === `${origin}/llms.txt`))
  assert(result.findings.some((f) => f.rule === 'page.non-html-indexable' && f.url === `${origin}/en/opengraph-image`))
  assert(!result.findings.some((f) => f.url === `${origin}/favicon.png`))
})

test('checks nested ItemList Dataset schemas, Dataset warnings, and --url schema validation', async (t) => {
  const listSchema = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    itemListElement: [
      { '@type': 'Dataset', name: 'Sample Set', description: 'Rows.', url: 'https://example.com/d', sameAs: ['http://localhost:3033/x'] },
    ],
  }
  const { origin } = await serve(t, (u) => {
    if (u.pathname === '/robots.txt') return { type: 'text/plain', body: 'User-agent: *\nAllow: /' }
    if (u.pathname === '/') return { body: html(u.origin, '/', `<script type="application/ld+json">${JSON.stringify(listSchema)}</script>`) }
  })
  const result = await auditSite(origin)
  const rec = result.findings.find((f) => f.rule === 'schema.recommended' && f.url === `${origin}/`)
  assert(rec && /Dataset\.creator/.test(rec.evidence) && /Dataset\.license/.test(rec.evidence))
  assert(failures(result).some((f) => f.rule === 'metadata.localhost-url' && /sameAs/.test(f.evidence)))

  const { stdout } = await exec(process.execPath, [join(schemaScripts, 'validate_schema.mjs'), '--url', `${origin}/`]).catch((e) => e)
  const cliReport = JSON.parse(stdout)
  assert.equal(cliReport.valid, false)
  assert(cliReport.types.includes('Dataset'))
  assert(cliReport.warnings.some((w) => w.includes('recommended property "creator"')))
  assert(cliReport.errors.some((e) => e.includes('local host')))

  const validDataset = validateDocument({
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    name: 'Valid Set',
    description: 'Clean.',
    url: 'https://example.com/d',
    license: 'https://creativecommons.org/licenses/by/4.0/',
    creator: { '@type': 'Person', name: 'Author' },
  }, { required: { Dataset: ['name', 'description'] }, recommended: { Dataset: ['creator', 'license'] } })
  assert.equal(validDataset.valid, true)
  assert.deepEqual(validDataset.warnings, [])

  const wrappedList = validateDocument({
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, item: { '@type': 'Dataset', name: 'Wrapped', creator: [] } },
    ],
  }, { required: { Dataset: ['name', 'description'] }, recommended: { Dataset: ['creator', 'license'] } })
  assert.equal(wrappedList.valid, false)
  assert(wrappedList.errors.some((e) => e.includes('missing the required property "description"')))
  assert(wrappedList.warnings.some((w) => w.includes('recommended property "creator"')))

  await assert.rejects(exec(process.execPath, [join(schemaScripts, 'validate_schema.mjs'), '--url', 'not-a-url']), (e) => e.code === 2)
})

test('fails on localhost leaks and surfaces noindex canonical conflicts, subpage previews, and full-sitemap slug hygiene', async (t) => {
  const { origin } = await serve(t, (u) => {
    if (u.pathname === '/robots.txt') return { type: 'text/plain', body: `User-agent: *\nAllow: /\nSitemap: ${u.origin}/sitemap.xml` }
    if (u.pathname === '/sitemap.xml') {
      return {
        headers: { 'X-Robots-Tag': 'noindex' },
        type: 'application/xml',
        body: `<urlset><url><loc>${u.origin}/</loc></url><url><loc>${u.origin}/sub</loc></url><url><loc>${u.origin}/</loc></url><url><loc>${u.origin}/en/titles/-tt22695402</loc></url><url><loc>${u.origin}/en//bad</loc></url></urlset>`,
      }
    }
    if (u.pathname === '/') {
      return {
        body: html(
          u.origin,
          '/',
          '<meta name="robots" content="max-image-preview:large"><meta property="og:image" content="http://localhost:3033/og.png">',
          '<a href="/sub">Sub</a><a href="/configure">Configure</a>'
        ),
      }
    }
    if (['/sub', '/en/titles/-tt22695402', '/en//bad'].includes(u.pathname)) return { body: html(u.origin, u.pathname) }
    if (u.pathname === '/configure') return { headers: { 'X-Robots-Tag': 'noindex' }, body: html(u.origin, '/') }
  })
  const full = await auditSite(origin, { maxPages: 10 })
  const fails = failures(full)
  assert(fails.some((f) => f.rule === 'metadata.localhost-url' && f.url === `${origin}/`))
  assert(full.findings.some((f) => f.rule === 'canonical.noindex-conflict' && f.url === `${origin}/configure`))
  assert(full.findings.some((f) => f.rule === 'page.max-image-preview' && f.url === `${origin}/sub`))
  const bounded = await auditSite(origin, { maxPages: 2 })
  assert(bounded.findings.some((f) => f.rule === 'sitemap.duplicate-loc'))
  assert(bounded.findings.some((f) => f.rule === 'sitemap.malformed-slug' && f.evidence.examples.some((u) => u.endsWith('/-tt22695402'))))
  assert(bounded.findings.some((f) => f.rule === 'sitemap.malformed-url' && f.evidence.examples.some((u) => u.includes('/en//bad'))))
})

test('checkHead catches meta property mismatches, small favicons masked by apple-touch-icon, unknown canonical leaks, and redirect chains', async (t) => {
  const { origin } = await serve(t, (u) => {
    if (u.pathname === '/old') return { status: 301, headers: { location: '/mid' } }
    if (u.pathname === '/mid') return { status: 302, headers: { location: '/' } }
    if (u.pathname === '/icon-48.png') return { type: 'image/png', body: fakePng(48, 48) }
    if (u.pathname === '/apple-touch-icon.png') return { type: 'image/png', body: fakePng(180, 180) }
    if (u.pathname === '/share.png') return { type: 'image/png', body: fakePng(1200, 630) }
    if (u.pathname === '/') {
      return {
        body: html(
          u.origin,
          '/',
          `<meta property="twitter:card" content="summary_large_image"><meta property="og:title" content="Home"><meta property="og:description" content="Desc"><meta property="og:url" content="${u.origin}/"><meta property="og:image" content="${u.origin}/share.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="Home"><link rel="icon" type="image/png" sizes="48x48" href="${u.origin}/icon-48.png"><link rel="apple-touch-icon" href="${u.origin}/apple-touch-icon.png">`
        ),
      }
    }
    return { status: 404, body: html(u.origin, '/') }
  })
  const report = await checkHead(`${origin}/old`)
  const agentWarnings = report.agents[0].warnings
  const siteWarnings = report.site.warnings
  assert(agentWarnings.some((w) => /Use name="twitter:card"/.test(w)))
  assert(agentWarnings.some((w) => /2 redirects/.test(w)))
  assert(siteWarnings.some((w) => /largest raster favicon is 48px/.test(w)))
  assert(siteWarnings.some((w) => /unknown URL declares canonical/.test(w)))
})

test('ignores non-sitemap HTML fallback for sitemap.indexable and catches subpage root-canonical leaks on 404', async (t) => {
  const { origin } = await serve(t, (u) => {
    if (u.pathname === '/robots.txt') return { type: 'text/plain', body: 'User-agent: *\nAllow: /' }
    if (u.pathname === '/sitemap.xml') return { status: 200, type: 'text/html', body: '<html><body>Not a sitemap</body></html>' }
    if (u.pathname === '/pricing') return { body: html(u.origin, '/pricing') }
    return { status: 404, body: html(u.origin, '/') }
  })
  const audit = await auditSite(`${origin}/pricing`)
  assert(!audit.findings.some((f) => f.rule === 'sitemap.indexable'))
  assert(audit.findings.some((f) => f.rule === 'sitemap.format' && f.status === 'unchecked'))
  const head = await checkHead(`${origin}/pricing`)
  assert(head.site.warnings.some((w) => /unknown URL declares canonical/.test(w)))
})

test('packaged seo-audit.zip runs standalone without cross-skill imports', async (t) => {
  const { origin } = await serve(t, (u) => u.pathname === '/' ? { body: html(u.origin, '/') } : undefined)
  const tmp = await mkdtemp(join(tmpdir(), 'seo-zip-run-'))
  t.after(() => rm(tmp, { recursive: true, force: true }))
  await exec('bash', [resolve('.github/scripts/sync-seo-skills.sh')])
  await exec('unzip', ['-q', resolve('plugins/seo-skills/skills/seo-audit/seo-audit.zip'), '-d', tmp])
  const zipScripts = join(tmp, 'seo-audit/scripts')
  await exec('ln', ['-s', join(scripts, 'node_modules'), join(zipScripts, 'node_modules')])
  const { stdout } = await exec(process.execPath, [join(zipScripts, 'audit.mjs'), origin, '--json'])
  assert.equal(JSON.parse(stdout).valid, true)
})

test('checkHead surfaces uncompressed HTML/CSS/JS, missing static Cache-Control, and broken manifests', async (t) => {
  const bigHtml = `${html('http://127.0.0.1', '/', '<link rel="stylesheet" href="/app.css"><script src="/app.js"></script><link rel="manifest" href="/site.webmanifest">', 'x'.repeat(1200))}`
  const bigAsset = '/* pad */'.repeat(180)

  const unoptimized = await serve(t, (u) => {
    if (u.pathname === '/app.css') return { type: 'text/css', body: bigAsset }
    if (u.pathname === '/app.js') return { type: 'application/javascript', body: bigAsset }
    if (u.pathname === '/site.webmanifest') return { type: 'text/html', body: '<!doctype html><p>SPA</p>' }
    if (u.pathname === '/') return { body: bigHtml.replaceAll('http://127.0.0.1', u.origin) }
  })
  const bad = await checkHead(unoptimized.origin)
  assert.equal(bad.valid, false)
  assert(bad.site.warnings.some((w) => /HTML response was served uncompressed/.test(w)))
  assert(bad.site.warnings.some((w) => /app\.css was served uncompressed/.test(w)))
  assert(bad.site.warnings.some((w) => /app\.js has no Cache-Control header/.test(w)))
  assert(bad.site.errors.some((e) => /web app manifest.*not a JSON manifest/.test(e)))

  const optimized = await serve(t, (u) => {
    const gzHeaders = { 'content-encoding': 'gzip', 'cache-control': 'public, max-age=31536000, immutable' }
    if (u.pathname === '/app.css') return { type: 'text/css', headers: gzHeaders, body: gzipSync(bigAsset) }
    if (u.pathname === '/app.js') return { type: 'application/javascript', headers: gzHeaders, body: gzipSync(bigAsset) }
    if (u.pathname === '/icon-192.png') return { type: 'image/png', body: fakePng(192, 192) }
    if (u.pathname === '/site.webmanifest') {
      return {
        type: 'application/manifest+json',
        headers: { 'cache-control': 'public, max-age=86400' },
        body: JSON.stringify({ name: 'App', icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }] }),
      }
    }
    if (u.pathname === '/') {
      const originHtml = html(
        u.origin,
        '/',
        `<link rel="stylesheet" href="/app.css"><script src="/app.js"></script><link rel="manifest" href="/site.webmanifest"><link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png">`,
        'x'.repeat(1200),
      )
      return { headers: { 'content-encoding': 'gzip' }, body: gzipSync(originHtml) }
    }
  })
  const good = await checkHead(optimized.origin)
  assert.equal(good.valid, true, JSON.stringify(good.site.errors))
  assert(!good.site.warnings.some((w) => /uncompressed|Cache-Control|manifest/i.test(w)), JSON.stringify(good.site.warnings))

  const preloads = Array.from({ length: 5 }, (_, i) => `<link rel="modulepreload" href="/chunk-${i}.js">`).join('')
  const priorityServer = await serve(t, (u) => {
    const gz = { 'content-encoding': 'gzip', 'cache-control': 'public, max-age=31536000' }
    if (/^\/chunk-\d\.js$/.test(u.pathname)) return { type: 'application/javascript', headers: gz, body: gzipSync('export default 1;') }
    if (u.pathname === '/main.css') return { type: 'text/css', body: bigAsset }
    if (u.pathname === '/main.js') return { type: 'application/javascript', body: bigAsset }
    if (u.pathname === '/big.webmanifest') return { type: 'application/manifest+json', body: 'x'.repeat(520 * 1024) }
    if (u.pathname === '/') {
      const page = html(
        u.origin,
        '/',
        `${preloads}<link rel="stylesheet" href="/main.css"><script src="/main.js"></script><link rel="manifest" href="/big.webmanifest">`,
        'x'.repeat(1200),
      )
      return { headers: { 'content-encoding': 'gzip' }, body: gzipSync(page) }
    }
  })
  const prioritized = await checkHead(priorityServer.origin)
  assert.equal(prioritized.valid, false)
  assert(prioritized.site.warnings.some((w) => /main\.css was served uncompressed/.test(w)))
  assert(prioritized.site.warnings.some((w) => /main\.js has no Cache-Control header/.test(w)))
  assert(prioritized.site.errors.some((e) => /web app manifest.*exceeds 512 KB/.test(e)))
})

test('surfaces missing noindex on static .png social image routes and distinct twitter:image', async (t) => {
  const { origin } = await serve(t, (u) => {
    if (u.pathname === '/robots.txt') return { type: 'text/plain', body: 'User-agent: *\nAllow: /' }
    if (u.pathname === '/opengraph-image.png') return { type: 'image/png', body: fakePng(1200, 630) }
    if (u.pathname === '/twitter-image.png') return { type: 'image/png', body: fakePng(1200, 630) }
    if (u.pathname === '/sub/twitter-image.png') return { type: 'image/png', headers: { 'X-Robots-Tag': 'noindex' }, body: fakePng(1200, 630) }
    if (u.pathname === '/') {
      return {
        body: html(
          u.origin,
          '/',
          `<meta property="og:image" content="${u.origin}/opengraph-image.png"><meta name="twitter:image" content="${u.origin}/twitter-image.png">`,
          '<a href="/sub">Sub</a>'
        ),
      }
    }
    if (u.pathname === '/sub') {
      return {
        body: html(
          u.origin,
          '/sub',
          `<meta property="og:image" content="${u.origin}/opengraph-image.png"><meta name="twitter:image" content="${u.origin}/sub/twitter-image.png">`
        ),
      }
    }
  })
  const result = await auditSite(origin)
  assert.deepEqual(failures(result), [])
  assert(result.findings.some((f) => f.rule === 'page.non-html-indexable' && f.url === `${origin}/opengraph-image.png`))
  assert(result.findings.some((f) => f.rule === 'page.non-html-indexable' && f.url === `${origin}/twitter-image.png`))
  assert(!result.findings.some((f) => f.rule === 'page.non-html-indexable' && f.url === `${origin}/sub/twitter-image.png`))

  const head = await checkHead(origin)
  assert(head.site.warnings.some((w) => w.includes(`${origin}/opengraph-image.png`) && /no X-Robots-Tag: noindex/.test(w)))
  assert(head.site.warnings.some((w) => w.includes(`${origin}/twitter-image.png`) && /no X-Robots-Tag: noindex/.test(w)))
})

test('flags self-canonical and hreflang emitted on noindex pages', async (t) => {
  const { origin } = await serve(t, (u) => {
    if (u.pathname === '/robots.txt') return { type: 'text/plain', body: 'User-agent: *\nAllow: /' }
    if (u.pathname === '/') return { body: html(u.origin, '/', '', '<a href="/private-html">A</a><a href="/private-header">B</a><a href="/clean-noindex">C</a>') }
    if (u.pathname === '/private-html') {
      return {
        headers: { 'X-Robots-Tag': 'noindex' },
        body: html(u.origin, '/private-html', `<link rel="alternate" hreflang="en" href="${u.origin}/private-html">`),
      }
    }
    if (u.pathname === '/private-header') {
      return {
        headers: { Link: `<${u.origin}/private-header>; rel="alternate"; hreflang="en"` },
        body: '<!doctype html><html><head><title>Header Noindex</title><meta name="robots" content="noindex"></head><body><h1>Header Noindex</h1></body></html>',
      }
    }
    if (u.pathname === '/clean-noindex') {
      return {
        headers: { 'X-Robots-Tag': 'noindex' },
        body: '<!doctype html><html><head><title>Clean Noindex</title></head><body><h1>Clean Noindex</h1></body></html>',
      }
    }
  })
  const result = await auditSite(origin)
  assert(result.findings.some((f) => f.rule === 'canonical.noindex-conflict' && f.url === `${origin}/private-html` && f.status === 'review'))
  assert(result.findings.some((f) => f.rule === 'hreflang.noindex-conflict' && f.url === `${origin}/private-html` && f.status === 'review'))
  assert(result.findings.some((f) => f.rule === 'hreflang.noindex-conflict' && f.url === `${origin}/private-header` && f.status === 'review'))
  assert(!result.findings.some((f) => f.rule === 'canonical.noindex-conflict' && f.url === `${origin}/private-header`))
  assert(!result.findings.some((f) => ['canonical.noindex-conflict', 'hreflang.noindex-conflict'].includes(f.rule) && f.url === `${origin}/clean-noindex`))
})

test('checkHead warns on leaked JSON-LD and index meta robots on 404 HTML shells', async (t) => {
  const leaky = await serve(t, (u) => {
    if (u.pathname === '/') return { body: html(u.origin, '/') }
    return {
      status: 404,
      body: `<!doctype html><html><head><title>Not Found</title><meta name="robots" content="index, follow"><script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebSite', url: u.origin })}</script></head><body><h1>404</h1></body></html>`,
    }
  })
  const leakyHead = await checkHead(leaky.origin)
  assert(leakyHead.site.warnings.some((w) => /unknown URL.*JSON-LD/i.test(w)))
  assert(leakyHead.site.warnings.some((w) => /unknown URL.*robots "index" without "noindex"/i.test(w)))

  const clean = await serve(t, (u) => {
    if (u.pathname === '/') return { body: html(u.origin, '/') }
    return {
      status: 404,
      body: '<!doctype html><html><head><title>Not Found</title><meta name="robots" content="noindex, follow"><!-- <script type="application/ld+json">{}</script> --></head><body><h1>404</h1></body></html>',
    }
  })
  const cleanHead = await checkHead(clean.origin)
  assert(!cleanHead.site.warnings.some((w) => /JSON-LD|robots "index"/i.test(w)), JSON.stringify(cleanHead.site.warnings))
})

test('distinguishes temporary 302 and 307 entry redirects from permanent 301 redirects', async (t) => {
  for (const status of [302, 307, 301]) {
    const { origin } = await serve(t, (u) => {
      if (u.pathname === '/') return { status, headers: { location: '/en' } }
      if (u.pathname === '/robots.txt') return { type: 'text/plain', body: 'User-agent: *\nAllow: /' }
      if (u.pathname === '/sitemap.xml') return { type: 'application/xml', body: `<urlset><url><loc>${u.origin}/en</loc></url></urlset>` }
      if (u.pathname === '/en') return { body: html(u.origin, '/en') }
    })
    const result = await auditSite(origin)
    assert.deepEqual(failures(result), [])
    assert(result.findings.some((f) => f.rule === 'page.redirect' && f.url === `${origin}/`))
    const temp = result.findings.find((f) => f.rule === 'page.temporary-redirect' && f.url === `${origin}/`)
    if (status === 301) assert.equal(temp, undefined)
    else assert(temp && temp.status === 'review' && temp.evidence.includes(String(status)))
  }
})

test('retries transient socket resets, caps per-origin concurrency, and warns on dead literal robots.txt Allow paths', async (t) => {
  let flakyHits = 0
  let inFlight = 0
  let maxInFlight = 0
  const { origin, hits } = await serve(t, async (u, req) => {
    inFlight++
    maxInFlight = Math.max(maxInFlight, inFlight)
    try {
      await new Promise((resolve) => setTimeout(resolve, 15))
      if (u.pathname === '/robots.txt') {
        return {
          type: 'text/plain',
          body: [
            'User-agent: *',
            'Allow: /',
            'Allow: /landing/',
            'Allow: /ok/',
            'Allow: /wild/*',
            'Allow: /exact$',
            'Allow: /dead-2',
            'Allow: /dead-3',
            'Allow: /dead-4',
            'Allow: /beyond-cap',
            'Disallow: /blocked/',
          ].join('\n'),
        }
      }
      if (u.pathname === '/flaky') {
        flakyHits++
        if (flakyHits === 1) {
          req.socket.resetAndDestroy()
          return null
        }
        return { body: html(u.origin, '/flaky') }
      }
      if (u.pathname === '/always-reset') {
        req.socket.resetAndDestroy()
        return null
      }
      if (u.pathname === '/ok/') return { body: html(u.origin, '/ok/') }
      if (['/landing/', '/dead-2', '/dead-3', '/dead-4', '/beyond-cap'].includes(u.pathname)) {
        return { status: u.pathname === '/dead-2' ? 410 : 404, body: 'Missing' }
      }
      if (/^\/p\d$/.test(u.pathname)) return { body: html(u.origin, u.pathname) }
      if (u.pathname === '/') {
        const links = ['<a href="/flaky">Flaky</a>', '<a href="/always-reset">Bad</a>', ...Array.from({ length: 6 }, (_, i) => `<a href="/p${i}">P${i}</a>`)].join('')
        const assets = Array.from({ length: 4 }, (_, i) => `<link rel="stylesheet" href="/a${i}.css">`).join('')
        return { body: html(u.origin, '/', assets, links) }
      }
      if (/^\/a\d\.css$/.test(u.pathname)) return { type: 'text/css', headers: { 'cache-control': 'public, max-age=3600' }, body: 'body{}' }
    } finally {
      inFlight--
    }
  })

  const result = await auditSite(origin, { maxPages: 12 })
  assert(maxInFlight <= 4, `expected maxInFlight <= 4, got ${maxInFlight}`)
  assert(result.pages.some((p) => p.url === `${origin}/flaky`), 'flaky page should succeed after retry')
  assert.equal(hits.filter((p) => p === '/always-reset').length, 2)
  assert(result.findings.some((f) => f.rule === 'page.fetch' && f.url === `${origin}/always-reset` && f.status === 'unchecked'))
  for (const dead of ['/landing/', '/dead-2', '/dead-3', '/dead-4']) {
    assert(result.findings.some((f) => f.rule === 'robots.dead-allow' && f.url === `${origin}${dead}` && f.status === 'review'), dead)
  }
  for (const skipped of ['/ok/', '/', '/wild/*', '/exact$', '/beyond-cap']) {
    assert(!result.findings.some((f) => f.rule === 'robots.dead-allow' && f.url === `${origin}${skipped}`), skipped)
  }
  assert.equal(hits.includes('/beyond-cap'), false)
  assert.equal(hits.includes('/wild/*'), false)
  assert.equal(hits.includes('/exact$'), false)
})

test('flags unauthenticated public Set-Cookie headers by name only without leaking cookie values', async (t) => {
  const secretSession = 'secret-session-value-do-not-leak'
  const { origin } = await serve(t, (u) => {
    if (u.pathname === '/robots.txt') return { type: 'text/plain', body: 'User-agent: *\nAllow: /' }
    if (u.pathname === '/') {
      return {
        headers: {
          'set-cookie': [
            `pb_auth=${secretSession}; Path=/; HttpOnly`,
            'lang=en; Path=/',
          ],
        },
        body: html(u.origin, '/', '', '<a href="/locale-only">Locale</a><a href="/private">Private</a>'),
      }
    }
    if (u.pathname === '/locale-only') {
      return {
        headers: { 'set-cookie': 'lang=tr; Path=/' },
        body: html(u.origin, '/locale-only'),
      }
    }
    if (u.pathname === '/private') {
      return {
        headers: { 'x-robots-tag': 'noindex', 'set-cookie': 'csrf=private-csrf-value; Path=/' },
        body: html(u.origin, '/private'),
      }
    }
  })

  const result = await auditSite(origin)
  const serialized = JSON.stringify(result)
  assert.equal(serialized.includes(secretSession), false, 'Cookie values must never appear in audit output')
  assert.equal(serialized.includes('private-csrf-value'), false, 'Cookie values on private pages must not leak')

  const rootCookie = result.findings.find((f) => f.rule === 'page.set-cookie' && f.url === `${origin}/`)
  assert(rootCookie && rootCookie.status === 'review')
  assert.match(rootCookie.evidence, /pb_auth/)
  assert.match(rootCookie.evidence, /lang/)
  assert.match(rootCookie.evidence, /auth\/session cookies/i)
  assert.match(rootCookie.evidence, /locale cookies/i)

  const localeCookie = result.findings.find((f) => f.rule === 'page.set-cookie' && f.url === `${origin}/locale-only`)
  assert(localeCookie && localeCookie.status === 'review')
  assert.match(localeCookie.evidence, /locale cookies \(lang\)/i)
  assert.doesNotMatch(localeCookie.evidence, /auth\/session cookies/i)

  assert(!result.findings.some((f) => f.rule === 'page.set-cookie' && f.url === `${origin}/private`))
  assert.deepEqual(result.pages.find((p) => p.url === `${origin}/`).setCookieNames, ['pb_auth', 'lang'])
  assert.equal(result.head.agents[0].setCookieNames.includes('pb_auth'), true)
  assert.equal(result.head.agents[0].warnings.some((w) => /pb_auth/.test(w) && !w.includes(secretSession)), true)
})

test('flags slow unauthenticated HTML TTFB (> 1500 ms) and surfaces shared SSR IP 429 guidance', async (t) => {
  const slow = await serve(t, async (u) => {
    if (u.pathname === '/robots.txt') return { type: 'text/plain', body: 'User-agent: *\nAllow: /' }
    if (u.pathname === '/') {
      await new Promise((resolve) => setTimeout(resolve, 1550))
      return { body: html(u.origin, '/') }
    }
  })
  const slowResult = await auditSite(slow.origin, { maxPages: 1 })
  const ttfbFinding = slowResult.findings.find((f) => f.rule === 'page.slow-ttfb' && f.url === `${slow.origin}/`)
  assert(ttfbFinding && ttfbFinding.status === 'review')
  assert.match(ttfbFinding.evidence, /un-gated SSR auth or profile fetches/i)
  assert(slowResult.pages[0].ttfbMs > 1500)
  assert(slowResult.head.agents[0].ttfbMs > 1500)
  assert(slowResult.head.agents[0].warnings.some((w) => /un-gated SSR auth or profile fetches/i.test(w)))

  const rateLimited = await serve(t, (u) => {
    if (u.pathname === '/robots.txt') return { type: 'text/plain', body: 'User-agent: *\nAllow: /' }
    if (u.pathname === '/') return { body: html(u.origin, '/', '', '<a href="/limited">Limited</a>') }
    if (u.pathname === '/limited') return { status: 429, body: 'Too Many Requests' }
  })
  const limitedAudit = await auditSite(rateLimited.origin)
  const limitedFinding = limitedAudit.findings.find((f) => f.rule === 'page.fetch' && f.url === `${rateLimited.origin}/limited`)
  assert(limitedFinding && limitedFinding.status === 'unchecked')
  assert.match(limitedFinding.evidence, /shared SSR IP rate limits.*un-gated auth/i)

  const entry429 = await serve(t, () => ({ status: 429, body: 'Too Many Requests' }))
  const head429 = await checkHead(entry429.origin)
  assert(head429.agents[0].errors.some((e) => /shared SSR IP rate limits.*un-gated auth/i.test(e)))
})

test('reports generated social image probe HTTP errors and rate-limit blocks', async (t) => {
  const broken = await serve(t, (u) => {
    if (u.pathname === '/robots.txt') return { type: 'text/plain', body: 'User-agent: *\nAllow: /' }
    if (u.pathname === '/') {
      return { body: html(u.origin, '/', '', '<a href="/guide">Guide</a><a href="/throttled">Throttled</a>') }
    }
    if (u.pathname === '/guide') {
      return {
        body: html(
          u.origin,
          '/guide',
          `<meta property="og:image" content="${u.origin}/guide/opengraph-image" />`,
          '<p>Guide</p>',
        ),
      }
    }
    if (u.pathname === '/guide/opengraph-image') return { status: 500, body: 'Error' }
    if (u.pathname === '/throttled') {
      return {
        body: html(
          u.origin,
          '/throttled',
          `<meta name="twitter:image" content="${u.origin}/throttled/twitter-image" />`,
          '<p>Throttled</p>',
        ),
      }
    }
    if (u.pathname === '/throttled/twitter-image') return { status: 429, body: 'Too Many Requests' }
  })
  const result = await auditSite(broken.origin)
  const failImg = result.findings.find(
    (f) => f.rule === 'page.status' && f.url === `${broken.origin}/guide/opengraph-image`,
  )
  assert(failImg && failImg.status === 'fail')
  assert.match(failImg.evidence, /500/)

  const rateImg = result.findings.find(
    (f) => f.rule === 'page.fetch' && f.url === `${broken.origin}/throttled/twitter-image`,
  )
  assert(rateImg && rateImg.status === 'unchecked')
  assert.match(rateImg.evidence, /shared SSR IP rate limits/i)
})

test('flags snippet text that will truncate or is too short, once per distinct text', async (t) => {
  const long = 'a'.repeat(170)
  const { origin } = await serve(t, (u) => {
    if (u.pathname === '/robots.txt') return { type: 'text/plain', body: 'User-agent: *\nAllow: /' }
    if (u.pathname === '/') return { body: html(u.origin, '/', `<meta property="og:description" content="${long}"><meta name="twitter:description" content="${long}">`, '<a href="/long">Long</a>') }
    if (u.pathname === '/long') return { body: html(u.origin, u.pathname, '', '', 'b'.repeat(70)) }
  })
  const result = await auditSite(origin)
  const messages = result.findings.filter((f) => f.rule === 'head.warning').map((f) => f.evidence.message)
  assert(messages.some((m) => m.startsWith('og:description is 170 characters')))
  assert(!messages.some((m) => m.startsWith('twitter:description')))
  assert(messages.some((m) => m.startsWith('The meta description is 7 characters, too short')))
  assert(result.findings.some((f) => f.rule === 'page.snippet-length' && f.url === `${origin}/long` && f.evidence.startsWith('<title> is 70 characters')))
  assert.deepEqual(failures(result), [])
})

test('checks each snippet against its own limit even when the title repeats the description', () => {
  assert.deepEqual(snippetLengthWarnings({ title: 'Acme Pricing', description: 'Acme Pricing' }), ['The meta description is 12 characters, too short to summarize the page. Google may show page text instead, so say what the page offers in one sentence.'])
})

test('loopback previews auto-map declared production origin across checkHead, auditSite, and checkLlmsTxt', async (t) => {
  const prod = 'https://prod.example.com'
  const { origin, hits } = await serve(t, (u) => {
    if (u.pathname === '/robots.txt') {
      return { type: 'text/plain', body: `User-agent: *\nAllow: /\nSitemap: ${prod}/sitemap.xml` }
    }
    if (u.pathname === '/sitemap.xml') {
      return {
        headers: { 'X-Robots-Tag': 'noindex' },
        type: 'application/xml',
        body: `<urlset><url><loc>${prod}/</loc></url><url><loc>${prod}/docs/oauth/</loc></url></urlset>`,
      }
    }
    if (u.pathname === '/llms.txt') {
      return {
        headers: { 'X-Robots-Tag': 'noindex' },
        type: 'text/plain',
        body: `# Prod\n\n> Example site.\n\n## Docs\n\n- [OAuth](${prod}/docs/oauth.md): Guide\n`,
      }
    }
    if (u.pathname === '/docs/oauth.md') {
      return { type: 'text/markdown', body: '# OAuth\n' }
    }
    if (u.pathname === '/og/oauth.png') {
      return { type: 'image/png', body: fakePng(1200, 630) }
    }
    if (u.pathname === '/apple-touch-icon.png' || u.pathname === '/icon.png') {
      return { type: 'image/png', body: fakePng(180, 180) }
    }
    const sharedDesc = 'Complete OAuth 2.1 consent and server configuration guide for client integrations.'
    const sharedMeta = (title) => `<meta name="robots" content="max-image-preview:large"><link rel="icon" href="${prod}/icon.png"><meta property="og:title" content="${title}"><meta property="og:description" content="${sharedDesc}"><meta property="og:image" content="${prod}/og/oauth.png"><meta name="twitter:card" content="summary_large_image">`
    if (u.pathname === '/') {
      return { body: html(prod, '/', sharedMeta('Prod Home Page'), '<a href="/docs/oauth/">OAuth</a>', 'Prod Home Page', sharedDesc) }
    }
    if (u.pathname === '/docs/oauth/') {
      return { body: html(prod, '/docs/oauth/', sharedMeta('OAuth Setup Guide'), '', 'OAuth Setup Guide', sharedDesc) }
    }
  })

  const subHead = await checkHead(`${origin}/docs/oauth/`)
  assert.equal(subHead.valid, true, JSON.stringify({ agents: subHead.agents, site: subHead.site }))
  assert.deepEqual(subHead.site.previewOriginMap, { from: prod, to: origin })
  assert.equal(subHead.site.shareImages[0].size.width, 1200)
  assert(!subHead.agents[0].warnings.some((w) => /canonical points to/i.test(w)))

  const siteAudit = await auditSite(origin)
  assert.equal(siteAudit.valid, true, JSON.stringify(siteAudit.findings))
  assert.deepEqual(siteAudit.previewOriginMap, { from: prod, to: origin })
  assert(hits.includes('/sitemap.xml'))
  assert(hits.includes('/docs/oauth/'))
  assert.equal(siteAudit.coverage.parsedPages, 2)

  const llms = await checkLlmsTxt(origin)
  assert.equal(llms.valid, true, JSON.stringify(llms))
  assert.deepEqual(llms.previewOriginMap, { from: prod, to: origin })
})

test('loopback previews preserve duplicate detection, sitemap hreflang alternates, internal prod links, and relative URLs without false localhost failures', async (t) => {
  const prod = 'https://prod.example.com'
  const { origin } = await serve(t, (u) => {
    if (u.pathname === '/sitemap.xml') {
      return {
        headers: { 'X-Robots-Tag': 'noindex' },
        type: 'application/xml',
        body: `<urlset xmlns:xhtml="http://www.w3.org/1999/xhtml"><url><loc>${prod}/en/</loc><xhtml:link rel="alternate" hreflang="en" href="${prod}/en/" /><xhtml:link rel="alternate" hreflang="tr" href="${prod}/tr/" /></url><url><loc>${prod}/tr/</loc><xhtml:link rel="alternate" hreflang="en" href="${prod}/en/" /><xhtml:link rel="alternate" hreflang="tr" href="${prod}/tr/" /></url></urlset>`,
      }
    }
    if (u.pathname === '/') return { status: 302, headers: { location: '/en/' } }
    if (u.pathname === '/llms.txt') {
      return {
        headers: { 'X-Robots-Tag': 'noindex' },
        type: 'text/plain',
        body: `# Prod\n\n> Summary.\n\n## Docs\n\n- [English](${prod}/en/guide.md): Doc\n`,
      }
    }
    if (u.pathname === '/en/guide.md') return { type: 'text/markdown', body: '# English Guide\n' }
    if (u.pathname === '/opengraph-image') return { type: 'image/png', body: fakePng(1200, 630) }
    const sharedDesc = 'Shared summary across both English and Turkish localized pages for duplicate check coverage.'
    if (u.pathname === '/en/') {
      return {
        body: `<!doctype html><html><head><!-- <link rel="canonical" href="https://wrong.example.com/en/"> --><title>English Home</title><meta name="description" content="${sharedDesc}"><link data-rel="canonical" data-href="https://ignored.example.com/en/" rel="canonical" href="/en/"><meta property="og:url" content="${prod}/en/"><meta property="og:image" content="${prod}/opengraph-image"><meta name="twitter:image" content="/opengraph-image"><link rel="alternate" hreflang="en" href="/en/"><link rel="alternate" hreflang="tr" href="${prod}/tr/"><link rel="icon" href="${prod}/opengraph-image"></head><body><h1>English</h1><a href="${prod}/extra/">Extra</a></body></html>`,
      }
    }
    if (u.pathname === '/tr/') {
      return {
        body: `<!doctype html><html><head><title>Turkish Home</title><meta name="description" content="${sharedDesc}"><link rel="canonical" href="${prod}/tr/"><meta property="og:image" content="${prod}/opengraph-image"><link rel="alternate" hreflang="en" href="${prod}/en/"><link rel="alternate" hreflang="tr" href="${prod}/tr/"><link rel="icon" href="${prod}/opengraph-image"></head><body><h1>Turkish</h1></body></html>`,
      }
    }
    if (u.pathname === '/extra/') {
      return {
        body: html(prod, '/extra/', '', '', 'Extra Page Outside Sitemap', 'Dedicated page linked via absolute production href outside sitemap XML.'),
      }
    }
  })

  const llms = await checkLlmsTxt(origin)
  assert.equal(llms.valid, true, JSON.stringify(llms))
  assert.deepEqual(llms.previewOriginMap, { from: prod, to: origin })

  const head = await checkHead(`${origin}/en/`)
  assert(!head.agents[0].errors.some((e) => /points to a local host/i.test(e)), JSON.stringify(head.agents[0].errors))
  assert(head.agents[0].warnings.some((w) => w.includes('has no version hash')), JSON.stringify(head.agents[0].warnings))

  const audit = await auditSite(`${origin}/en/`)
  assert.deepEqual(failures(audit), [], JSON.stringify(failures(audit)))
  assert(audit.pages.some((p) => p.url === `${origin}/extra/`), 'crawls absolute production links via toLocalUrl')
  assert(audit.findings.some((f) => f.rule === 'duplicate.descriptions'), 'retains duplicate description checks on mapped pages')
})

test('loopback previews fail on missing local assets and leaked loopback URLs in metadata', async (t) => {
  const prod = 'https://prod.example.com'
  const { origin } = await serve(t, (u) => {
    if (u.pathname === '/llms.txt') {
      return { type: 'text/plain', body: `# Prod\n\n> Summary.\n\n## Docs\n\n- [Missing](${prod}/docs/missing.md): Missing file\n` }
    }
    if (u.pathname === '/') {
      const ld = JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebSite', url: `http://localhost:4321/` })
      return {
        body: html(prod, '/', `<meta property="og:image" content="${prod}/og/missing.png"><meta property="twitter:image" content="${origin}/leaked.png"><script type="application/ld+json">${ld}</script>`, '', 'Prod Home Page', 'Complete OAuth 2.1 consent and server configuration guide for client integrations.'),
      }
    }
  })

  const head = await checkHead(origin)
  assert.equal(head.valid, false)
  assert(head.site.errors.some((e) => e.includes('/og/missing.png') && e.includes('404')))
  assert(head.agents[0].errors.some((e) => e.includes('twitter:image points to a local host')))
  assert(head.agents[0].errors.some((e) => e.includes('JSON-LD WebSite.url:') && e.includes('points to a local host')))

  const audit = await auditSite(origin)
  assert.equal(audit.valid, false)
  assert(audit.findings.some((f) => f.rule === 'metadata.localhost-url' && f.status === 'fail'))

  const llms = await checkLlmsTxt(origin)
  assert.equal(llms.valid, false)
  assert(llms.errors.some((e) => e.includes('/docs/missing.md') && e.includes('404')))
})

test('explicit siteOrigin maps subpaths whose canonical points elsewhere and works via CLI', async (t) => {
  const prod = 'https://staging.example.com'
  const { origin } = await serve(t, (u) => {
    if (u.pathname === '/llms.txt') {
      return { headers: { 'X-Robots-Tag': 'noindex' }, type: 'text/plain', body: `# App\n\n> Summary.\n\n## Docs\n\n- [Guide](${prod}/guide.md): Doc\n` }
    }
    if (u.pathname === '/guide.md') return { type: 'text/markdown', body: '# Guide\n' }
    if (u.pathname === '/og.png') return { type: 'image/png', body: fakePng(1200, 630) }
    if (u.pathname === '/alias') {
      return {
        body: html(prod, '/target', `<meta property="og:image" content="${prod}/og.png">`, '', 'Alias Page', 'Complete OAuth 2.1 consent and server configuration guide for client integrations.'),
      }
    }
  })

  const head = await checkHead(`${origin}/alias`, { siteOrigin: prod })
  assert.equal(head.valid, true, JSON.stringify(head.site.errors))
  assert.deepEqual(head.site.previewOriginMap, { from: prod, to: origin })

  const { stdout } = await exec(process.execPath, [join(scripts, 'check_llms_txt.mjs'), origin, '--site-origin', prod])
  const parsed = JSON.parse(stdout)
  assert.equal(parsed.valid, true)
  assert.deepEqual(parsed.previewOriginMap, { from: prod, to: origin })
})

test('ignores SVG title elements in body while still flagging HTML title elements placed in body', async (t) => {
  const { origin } = await serve(t, (u) => {
    if (u.pathname === '/robots.txt') return { type: 'text/plain', body: 'User-agent: *\nAllow: /' }
    if (u.pathname === '/') {
      return {
        body: `<!doctype html><html><head><title>Dashboard</title><meta name="description" content="Overview page"><link rel="canonical" href="${u.origin}/"></head><body><h1><svg><title>Brand</title></svg></h1><svg><title>Chart title</title></svg><a href="/body-title">Body title</a></body></html>`,
      }
    }
    if (u.pathname === '/body-title') {
      return {
        body: `<!doctype html><html><head><title>Head Title</title><meta name="description" content="Subpage"><link rel="canonical" href="${u.origin}/body-title"></head><body><h1>Subpage</h1><title>Misplaced Title</title></body></html>`,
      }
    }
  })
  const result = await auditSite(origin)
  const home = result.pages.find((p) => p.url === `${origin}/`)
  assert.deepEqual(home.titles, ['Dashboard'])
  assert.deepEqual(home.h1, ['Brand'])
  assert(!result.findings.some((f) => f.rule === 'page.title' && f.url === `${origin}/`))

  const bad = result.pages.find((p) => p.url === `${origin}/body-title`)
  assert.deepEqual(bad.titles, ['Head Title', 'Misplaced Title'])
  assert(result.findings.some((f) => f.rule === 'page.title' && f.url === `${origin}/body-title` && f.status === 'review'))
})

test('expectNoindex suppresses public SEO noise across checkHead and auditSite while keeping real errors and leaks', async (t) => {
  const cleanPrivate = await serve(t, (u) => {
    if (u.pathname === '/robots.txt') return { type: 'text/plain', body: 'User-agent: *\nAllow: /' }
    if (u.pathname === '/') return { status: 302, headers: { location: '/login' } }
    if (u.pathname === '/app.css') return { type: 'text/css', headers: { 'content-encoding': 'gzip', 'cache-control': 'public, max-age=3600' }, body: gzipSync('body{color:#000}') }
    if (u.pathname === '/share.png') return { type: 'image/png', body: fakePng(1200, 630) }
    if (u.pathname === '/login') {
      const org = JSON.stringify({ '@context': 'https://schema.org', '@type': 'Organization', name: 'Private App' })
      const body = `<!doctype html><html><head><title>Sign in</title><meta name="robots" content="noindex, nosnippet"><link rel="stylesheet" href="/app.css"><script type="application/ld+json">${org}</script></head><body><form><input name="email"></form></body></html>`
      return { headers: { 'content-encoding': 'gzip', 'set-cookie': 'sid=abc; Path=/; HttpOnly' }, body: gzipSync(body) }
    }
    if (u.pathname === '/login-og') {
      const body = `<!doctype html><html><head><title>Sign in</title><meta name="robots" content="noindex"><meta property="og:image" content="${u.origin}/share.png"><link rel="stylesheet" href="/app.css"></head><body></body></html>`
      return { headers: { 'content-encoding': 'gzip' }, body: gzipSync(body) }
    }
    return { body: '<!doctype html><html><head><title>Login shell</title></head><body><div id="app"></div></body></html>' }
  })

  const head = await checkHead(`${cleanPrivate.origin}/login`, { expectNoindex: true })
  assert.equal(head.valid, true, JSON.stringify({ agents: head.agents, site: head.site }))
  assert.deepEqual(head.agents[0].warnings, [])
  assert.deepEqual(head.agents[0].errors, [])
  assert.deepEqual(head.site.warnings, [])
  assert.deepEqual(head.site.errors, [])

  const headOg = await checkHead(`${cleanPrivate.origin}/login-og`, { expectNoindex: true })
  assert.equal(headOg.valid, true)
  assert.deepEqual(headOg.site.warnings, [])

  const { stdout } = await exec(process.execPath, [join(scripts, 'check_head.mjs'), `${cleanPrivate.origin}/login`, '--expect-noindex', '--json'])
  assert.equal(JSON.parse(stdout).valid, true)

  const audit = await auditSite(cleanPrivate.origin, { expectNoindex: true })
  assert.equal(audit.valid, true, JSON.stringify(failures(audit)))
  assert(!audit.findings.some((f) => ['page.redirect', 'page.temporary-redirect', 'sitemap.fetch', 'head.warning', 'head.error', 'page.set-cookie'].includes(f.rule)), JSON.stringify(audit.findings))
  assert(audit.findings.some((f) => f.rule === 'page.snippets' && f.status === 'review'))

  const missingNoindex = await serve(t, (u) => {
    if (u.pathname === '/robots.txt') return { type: 'text/plain', body: `User-agent: *\nAllow: /\nSitemap: ${u.origin}/declared.xml` }
    if (u.pathname === '/') return { status: 302, headers: { location: '/mid' } }
    if (u.pathname === '/mid') return { status: 302, headers: { location: '/admin' } }
    if (u.pathname === '/admin') {
      return {
        headers: { 'set-cookie': 'pb_auth=secret; Path=/' },
        body: `<!doctype html><html><head><title>Admin</title><link rel="icon" href="/missing.png"><meta property="og:url" content="http://localhost:3000/"><meta property="description" content="Admin"><div>breaker</div><script type="application/ld+json">{bad}</script></head><body></body></html>`,
      }
    }
    if (u.pathname !== '/declared.xml' && u.pathname !== '/missing.png') {
      return {
        body: `<!doctype html><html><head><title>Fallback</title><meta name="robots" content="index"><script type="application/ld+json">{}</script></head><body></body></html>`,
      }
    }
  })

  const badHead = await checkHead(`${missingNoindex.origin}/admin`, { expectNoindex: true })
  assert.equal(badHead.valid, false)
  assert(badHead.agents[0].errors.some((e) => /Expected noindex/.test(e)))
  assert(badHead.agents[0].errors.some((e) => /not valid JSON/.test(e)))
  assert(badHead.agents[0].errors.some((e) => /local host/.test(e)))
  assert(badHead.agents[0].warnings.some((w) => /ends the head early/.test(w)))
  assert(badHead.agents[0].warnings.some((w) => /Use name="description"/.test(w)))
  assert(badHead.agents[0].warnings.some((w) => /pb_auth/.test(w)))
  assert(badHead.site.errors.some((e) => /missing\.png returned 404/.test(e)))
  assert(badHead.site.warnings.some((w) => /unknown URL.*JSON-LD/i.test(w)))
  assert(badHead.site.warnings.some((w) => /unknown URL.*robots "index"/i.test(w)))
  assert(!badHead.site.warnings.some((w) => /soft 404/.test(w)))

  const badAudit = await auditSite(missingNoindex.origin, { expectNoindex: true })
  assert(badAudit.findings.some((f) => f.rule === 'page.redirect-chain' && f.status === 'fail'))
  assert(badAudit.findings.some((f) => f.rule === 'sitemap.fetch' && f.url === `${missingNoindex.origin}/declared.xml` && f.status === 'review'))
  assert(badAudit.findings.some((f) => f.rule === 'page.indexing' && f.status === 'fail'))
})

test('groups identical per-agent head findings, keeps site separate, and computes summary counts', async (t) => {
  const { origin } = await serve(t, (u, req) => {
    if (u.pathname === '/robots.txt') return { type: 'text/plain', body: 'User-agent: *\nAllow: /' }
    if (u.pathname === '/') {
      if (/PerplexityBot/i.test(req.headers['user-agent'] ?? '')) return { status: 500, body: 'Error' }
      return { body: `<!doctype html><html><head><link rel="canonical" href="${u.origin}/"></head><body><h1>Home</h1></body></html>` }
    }
  })

  const result = await auditSite(origin)
  const descWarnings = result.findings.filter(
    (f) => f.rule === 'head.warning' && f.evidence.message === 'The page has no meta description.',
  )
  assert.equal(descWarnings.length, 1)
  assert.deepEqual(descWarnings[0].evidence.agents, ['browser', 'googlebot', 'gptbot', 'claudebot', 'twitterbot'])
  assert.equal(descWarnings[0].evidence.agent, 'browser, googlebot, gptbot, claudebot, twitterbot')

  const singleErrors = result.findings.filter(
    (f) => f.rule === 'head.error' && f.evidence.message === 'The page returned 500.',
  )
  assert.equal(singleErrors.length, 1)
  assert.equal(singleErrors[0].status, 'fail')
  assert.equal(typeof singleErrors[0].evidence.agent, 'string')
  assert.equal(singleErrors[0].evidence.agent, 'perplexitybot')
  assert.deepEqual(singleErrors[0].evidence.agents, ['perplexitybot'])

  const siteWarnings = result.findings.filter((f) => f.rule === 'head.warning' && f.evidence.agent === 'site')
  assert(siteWarnings.length > 0)
  assert(siteWarnings.every((f) => !('agents' in f.evidence)))

  const counts = { pass: 0, review: 0, unchecked: 0, fail: 0 }
  for (const f of result.findings) counts[f.status]++
  assert.deepEqual(result.summary, counts)
  assert.equal(result.summary.fail, failures(result).length)
})

test('prioritizes queued hreflang targets before bulk sitemap entries within maxPages', async (t) => {
  const bulkPaths = Array.from({ length: 10 }, (_, i) => `/bulk-${i}`)
  const { origin, hits } = await serve(t, (u) => {
    const locales = `<link rel="alternate" hreflang="en" href="${u.origin}/"><link rel="alternate" hreflang="fr" href="${u.origin}/fr"><link rel="alternate" hreflang="es" href="${u.origin}/es">`
    if (u.pathname === '/robots.txt') return { type: 'text/plain', body: `User-agent: *\nAllow: /\nSitemap: ${u.origin}/sitemap.xml` }
    if (u.pathname === '/sitemap.xml') {
      const locs = [...bulkPaths, '/fr', '/es'].map((p) => `<url><loc>${u.origin}${p}</loc></url>`).join('')
      return { headers: { 'X-Robots-Tag': 'noindex' }, type: 'application/xml', body: `<urlset>${locs}</urlset>` }
    }
    if (u.pathname === '/') return { body: html(u.origin, '/', locales) }
    if (u.pathname === '/fr') return { body: html(u.origin, '/fr', locales) }
    if (u.pathname === '/es') return { body: html(u.origin, '/es', `<link rel="alternate" hreflang="es" href="${u.origin}/es">`) }
    if (bulkPaths.includes(u.pathname)) return { body: html(u.origin, u.pathname) }
  })

  const result = await auditSite(origin, { maxPages: 6 })
  assert.equal(result.coverage.visited, 6)
  assert(hits.includes('/fr'), 'expected /fr hreflang target to be crawled before draining all sitemap entries')
  assert(hits.includes('/es'), 'expected /es hreflang target to be crawled before draining all sitemap entries')
  assert(result.findings.some((f) => f.rule === 'hreflang.return' && f.url === `${origin}/` && /\/es/.test(f.evidence) && f.status === 'fail'))
  assert(!result.findings.some((f) => f.rule === 'hreflang.target' && f.status === 'unchecked'))
  assert(result.findings.some((f) => f.rule === 'crawl.limit' && f.status === 'unchecked'))
})

test('validates WebApplication, MobileApplication, SoftwareApp rich-result cues, retired FAQPage/HowTo/SearchAction, and Event locations', async (t) => {
  const tables = await loadTables()
  assert.deepEqual(tables.required.WebApplication, ['name', 'offers'])
  assert.deepEqual(tables.required.MobileApplication, ['name', 'offers'])

  const missingOffers = validateDocument({
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'OpenStage',
  }, tables)
  assert.equal(missingOffers.valid, false)
  assert(missingOffers.errors.some((e) => e.includes('WebApplication is missing the required property "offers"')))
  assert.equal(missingOffers.richResults[0].status, 'ineligible')

  const missingCurrency = validateDocument({
    '@context': 'https://schema.org',
    '@type': 'MobileApplication',
    name: 'Stage Mobile',
    offers: { '@type': 'Offer', price: '4.99' },
    aggregateRating: { '@type': 'AggregateRating', ratingValue: '4.8', ratingCount: '22' },
  }, tables)
  assert.equal(missingCurrency.valid, true)
  assert.equal(missingCurrency.richResults[0].status, 'ineligible')
  assert(missingCurrency.richResults[0].missing.includes('offers.priceCurrency'))
  assert(missingCurrency.warnings.some((w) => w.includes('offers.priceCurrency')))

  const freeWithoutReviews = validateDocument({
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'OpenStage',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  }, tables)
  assert.equal(freeWithoutReviews.valid, true)
  assert.equal(freeWithoutReviews.richResults[0].status, 'ineligible')
  assert.deepEqual(freeWithoutReviews.richResults[0].missing, ['aggregateRating or review'])
  assert(freeWithoutReviews.warnings.some((w) => w.includes('aggregateRating or review')))

  const eligibleApp = validateDocument({
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Pro App',
    offers: { '@type': 'Offer', price: 0 },
    review: { '@type': 'Review', author: { '@type': 'Person', name: 'Ada' }, reviewRating: { '@type': 'Rating', ratingValue: '5' } },
  }, tables)
  assert.equal(eligibleApp.valid, true)
  assert.deepEqual(eligibleApp.warnings, [])
  assert.equal(eligibleApp.richResults[0].status, 'eligible')

  const retiredAndEvent = validateDocument({
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'FAQPage', mainEntity: [{ '@type': 'Question', name: 'Q?', acceptedAnswer: { '@type': 'Answer', text: 'A.' } }] },
      { '@type': 'HowTo', name: 'Steps', step: [{ '@type': 'HowToStep', text: 'Do it.' }] },
      {
        '@type': 'WebSite',
        name: 'Example',
        url: 'https://example.com',
        potentialAction: { '@type': 'SearchAction', target: 'https://example.com/search?q={q}', 'query-input': 'required name=q' },
      },
      {
        '@type': 'Event',
        name: 'Online Webinar',
        startDate: '2026-12-01T10:00:00Z',
        location: { '@type': 'VirtualLocation', url: 'https://example.com/live' },
      },
    ],
  }, tables)
  assert.equal(retiredAndEvent.valid, true)
  assert.equal(retiredAndEvent.richResults.find((r) => r.type === 'FAQPage')?.status, 'retired')
  assert.equal(retiredAndEvent.richResults.find((r) => r.type === 'HowTo')?.status, 'retired')
  const searchBox = retiredAndEvent.richResults.find((r) => r.type === 'WebSite' && r.feature === 'SearchAction')
  assert.equal(searchBox?.status, 'retired')
  assert.match(searchBox.detail, /name.*url.*site name/i)
  const virtualEvent = retiredAndEvent.richResults.find((r) => r.type === 'Event')
  assert.equal(virtualEvent?.status, 'ineligible')
  assert(retiredAndEvent.warnings.some((w) => /VirtualLocation/i.test(w) && /Place/i.test(w)))

  const missingLocEvent = await validateDocument({
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: 'OpenStage Conf',
    startDate: '2026-12-20T10:00:00Z',
  }, tables)
  assert.equal(missingLocEvent.richResults.find((r) => r.type === 'Event')?.status, 'ineligible')

  const { origin } = await serve(t, (u) => {
    if (u.pathname === '/robots.txt') return { type: 'text/plain', body: 'User-agent: *\nAllow: /' }
    if (u.pathname === '/') {
      const ld = JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebApplication', name: '<!-- note --> Stage' })
      return { body: html(u.origin, '/', `<script type="application/ld+json; charset=utf-8">${ld}</script>`) }
    }
    if (u.pathname === '/api.json') return { type: 'application/json', body: '{"ok":true}' }
  })
  const head = await checkHead(origin)
  assert(head.agents[0].warnings.some((w) => w.includes('WebApplication.offers is missing')))
  assert(head.agents[0].warnings.some((w) => w.includes('Software App rich-result eligibility')))
  const site = await auditSite(origin)
  assert(site.findings.some((f) => f.rule === 'schema.required' && /WebApplication\.offers/.test(f.evidence)))
  const schemaHtmlEdge = await validateFromUrl(new URL(`${origin}/`), tables, { render: false })
  assert.equal(schemaHtmlEdge.blocks, 1)
  assert(!schemaHtmlEdge.errors.some((e) => /not valid JSON/i.test(e)))
  assert.deepEqual(schemaHtmlEdge.types, ['WebApplication'])
  const nonHtmlSchema = await validateFromUrl(new URL(`${origin}/api.json`), tables, { render: true })
  assert.equal(nonHtmlSchema.rendered.available, false)
  assert.match(nonHtmlSchema.rendered.error, /did not return HTML/i)
  assert.equal(nonHtmlSchema.warnings.some((w) => /Headless Chrome unavailable/.test(w)), false)
  assert.equal(nonHtmlSchema.warnings.some((w) => /Entry URL did not return HTML/.test(w)), true)
  const nonHtmlAudit = await auditSite(`${origin}/api.json`, { render: true })
  assert.equal(nonHtmlAudit.render.error, 'Entry URL did not return HTML.')
  assert.match(nonHtmlAudit.coverage.mode, /did not return HTML/i)
  const missingPageAudit = await auditSite(`${origin}/missing`, { render: true })
  assert.match(missingPageAudit.coverage.mode, /entry URL returned HTTP 404/i)
})

test('validate_schema --render and audit --render handle unavailable Chrome, --no-sandbox fallback, and client-side DOM/JSON-LD injection', async (t) => {
  const tables = await loadTables()
  const serverSchema = { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Client App', url: 'https://example.com' }
  const clientSchema = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'Client App',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  }
  const { origin } = await serve(t, (u) => {
    if (u.pathname === '/robots.txt') return { type: 'text/plain', body: 'User-agent: *\nAllow: /' }
    if (u.pathname === '/') {
      return {
        body: `<!doctype html><html><head><title>Raw Title</title><script type="application/ld+json">${JSON.stringify(serverSchema)}</script><script>
document.title = "Rendered App Title";
const addMeta = (name, content) => { const m = document.createElement("meta"); m.name = name; m.content = content; document.head.appendChild(m); };
addMeta("description", "Rendered client description for search snippets and social cards.");
addMeta("robots", "index, follow");
const canon = document.createElement("link"); canon.rel = "canonical"; canon.href = "${u.origin}/"; document.head.appendChild(canon);
const ld = document.createElement("script"); ld.type = "application/ld+json"; ld.textContent = ${JSON.stringify(JSON.stringify(clientSchema))}; document.head.appendChild(ld);
window.addEventListener("DOMContentLoaded", () => {
  const h1 = document.createElement("h1"); h1.textContent = "Rendered App Title"; document.body.appendChild(h1);
});
</script></head><body><div id="root"></div></body></html>`,
      }
    }
  })

  // Missing Chrome binary reports cleanly without failing server HTML validation.
  const unavailableSchema = await validateFromUrl(new URL(`${origin}/`), tables, { render: true, chromePath: '/nonexistent/chrome' })
  assert.equal(unavailableSchema.valid, true)
  assert.equal(unavailableSchema.rendered.available, false)
  assert(unavailableSchema.warnings.some((w) => /Headless Chrome unavailable/i.test(w)))

  const unavailableAudit = await auditSite(origin, { render: true, chromePath: '/nonexistent/chrome' })
  assert.equal(unavailableAudit.render.available, false)
  assert(unavailableAudit.findings.some((f) => f.rule === 'render.browser' && f.status === 'unchecked'))
  assert.match(unavailableAudit.coverage.mode, /headless Chrome unavailable/i)

  // Mock Chrome executable verifies --no-sandbox fallback path deterministically.
  const mockDir = await mkdtemp(join(tmpdir(), 'mock-chrome-'))
  t.after(() => rm(mockDir, { recursive: true, force: true }))
  const mockChrome = join(mockDir, 'chrome')
  const renderedHtml = `<!doctype html><html><head><title>Rendered App Title</title><meta name="description" content="Rendered client description for search snippets and social cards."><meta name="robots" content="index, follow"><link rel="canonical" href="${origin}/"><script type="application/ld+json">${JSON.stringify(serverSchema)}</script><script type="application/ld+json">${JSON.stringify(clientSchema)}</script></head><body><h1>Rendered App Title</h1></body></html>`
  await writeFile(
    mockChrome,
    `#!/bin/sh
case "$*" in
  *--no-sandbox*) printf '%s' ${JSON.stringify(renderedHtml)}; exit 0 ;;
  *) echo "No usable sandbox" >&2; exit 1 ;;
esac
`,
    { mode: 0o755 },
  )
  const fallbackSchema = await validateFromUrl(new URL(`${origin}/`), tables, { render: true, chromePath: mockChrome })
  assert.equal(fallbackSchema.valid, true)
  assert.equal(fallbackSchema.rendered.available, true)
  assert.equal(fallbackSchema.rendered.usedNoSandbox, true)
  assert.deepEqual(fallbackSchema.sources, { server: 1, 'client-only': 1 })

  // Real headless Chrome verification when available (skips in environments without Chrome).
  const chromeBin = findChromePath()
  await t.test('real headless Chrome renders client DOM and JSON-LD', { skip: !chromeBin && 'Chrome/Chromium binary unavailable' }, async () => {
    const { stdout: schemaStdout } = await exec(process.execPath, [
      join(schemaScripts, 'validate_schema.mjs'),
      '--url',
      `${origin}/`,
      '--render',
      '--chrome',
      chromeBin,
    ])
    const schemaReport = JSON.parse(schemaStdout)
    assert.equal(schemaReport.valid, true)
    assert.equal(schemaReport.rendered.available, true)
    assert.deepEqual(schemaReport.sources, { server: 1, 'client-only': 1 })
    assert.equal(schemaReport.blockDetails[0].source, 'server')
    assert.deepEqual(schemaReport.blockDetails[0].types, ['WebSite'])
    assert.equal(schemaReport.blockDetails[1].source, 'client-only')
    assert.deepEqual(schemaReport.blockDetails[1].types, ['WebApplication', 'Offer'])
    const appRich = schemaReport.richResults.find((r) => r.type === 'WebApplication')
    assert.equal(appRich?.source, 'client-only')
    assert.equal(appRich?.status, 'ineligible')

    const { stdout: auditStdout } = await exec(process.execPath, [
      join(scripts, 'audit.mjs'),
      origin,
      '--render',
      '--chrome',
      chromeBin,
      '--json',
    ])
    const renderedAudit = JSON.parse(auditStdout)
    assert.equal(renderedAudit.valid, true)
    assert.equal(renderedAudit.render.available, true)
    assert.deepEqual(renderedAudit.render.raw.titles, ['Raw Title'])
    assert.deepEqual(renderedAudit.render.rendered.titles, ['Rendered App Title'])
    assert.deepEqual(renderedAudit.render.raw.h1, [])
    assert.deepEqual(renderedAudit.render.rendered.h1, ['Rendered App Title'])
    assert.equal(renderedAudit.render.raw.jsonLdBlocks, 1)
    assert.equal(renderedAudit.render.rendered.jsonLdBlocks, 2)
    assert.equal(renderedAudit.render.rendered.clientOnlyJsonLdBlocks, 1)
    for (const field of ['title', 'description', 'h1', 'canonical', 'robots', 'jsonLd']) {
      assert(renderedAudit.render.differences.some((d) => d.field === field), `expected render diff for ${field}`)
    }
    assert(renderedAudit.findings.some((f) => f.rule === 'render.dom-diff' && f.status === 'review'))
    assert(renderedAudit.findings.some((f) => f.rule === 'render.jsonld-client-only' && f.status === 'review'))
    assert(renderedAudit.findings.some((f) => f.rule === 'schema.rich-result' && /\[client-only\] WebApplication/.test(f.evidence)))
    assert.match(renderedAudit.coverage.mode, /headless Chrome DOM render/i)
    assert(!renderedAudit.coverage.unchecked.includes('Rendered content and layout'))
    assert(renderedAudit.coverage.unchecked.some((item) => /Google Rich Results Test/i.test(item)))
    assert(renderedAudit.coverage.unchecked.some((item) => /Search Console/i.test(item)))
  })

  // Typed @id stub overwrite resistance and strict offer price / blank string checks.
  const priceTables = { required: {}, recommended: {} }
  const typedIdDoc = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'Offer', '@id': '#offer', price: '4.99', priceCurrency: 'USD' },
      {
        '@type': 'WebApplication',
        name: 'App',
        offers: { '@type': 'Offer', '@id': '#offer' },
        aggregateRating: { '@type': 'AggregateRating', ratingValue: '4.8', ratingCount: '12' },
      },
      { '@type': 'Offer', '@id': '#offer' },
    ],
  }
  const typedIdResult = validateDocument(typedIdDoc, priceTables)
  assert.equal(typedIdResult.richResults.find((r) => r.type === 'WebApplication')?.status, 'eligible')
  assert.equal(inspectRichResults(typedIdDoc).richResults.find((r) => r.type === 'WebApplication')?.status, 'eligible')

  for (const badPrice of ['   ', false, true, -5, '$4.99', {}]) {
    const doc = {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'App',
      offers: { '@type': 'Offer', price: badPrice, priceCurrency: 'USD' },
      aggregateRating: { '@type': 'AggregateRating', ratingValue: '4.8', ratingCount: '12' },
    }
    assert.deepEqual(validateDocument(doc, priceTables).richResults[0].missing, ['offers.price'], `expected offers.price missing for ${JSON.stringify(badPrice)}`)
    assert.deepEqual(inspectRichResults(doc).richResults[0].missing, ['offers.price'])
  }

  const credUrl = new URL(origin)
  credUrl.username = 'user'
  credUrl.password = 'pass'
  const credRes = await validateFromUrl(credUrl, priceTables, { render: true })
  assert.equal(credRes.url, `${origin}/`)
  assert.equal(credRes.rendered?.available, false)
})

test('checkHead probes Twitterbot/1.0 on HTML and share images and validates X card rules', async (t) => {
  const fakeWebp = (width, height) => {
    const buf = Buffer.alloc(30)
    buf.write('RIFF', 0, 'latin1')
    buf.writeUInt32LE(22, 4)
    buf.write('WEBP', 8, 'latin1')
    buf.write('VP8X', 12, 'latin1')
    buf.writeUIntLE(width - 1, 24, 3)
    buf.writeUIntLE(height - 1, 27, 3)
    return buf
  }

  const blocked = await serve(t, (u, req) => {
    const isTwitter = /Twitterbot/i.test(req.headers['user-agent'] ?? '')
    if (u.pathname === '/og.png') {
      if (isTwitter) return { status: 403, type: 'text/html', body: 'Forbidden' }
      return { type: 'image/png', body: fakePng(1200, 630) }
    }
    if (u.pathname === '/tw.webp') {
      if (isTwitter && req.method === 'HEAD') return { status: 405, body: '' }
      return { type: 'image/webp', body: fakeWebp(1200, 630) }
    }
    if (u.pathname === '/redir-get-only') {
      return { status: 302, headers: { location: '/s3-get-only.png' } }
    }
    if (u.pathname === '/s3-get-only.png') {
      if (isTwitter && req.method === 'HEAD') return { status: 403, type: 'application/xml', body: '' }
      return { type: 'image/png', body: fakePng(1200, 630) }
    }
    if (u.pathname === '/gone.png') {
      if (isTwitter) return { status: 404, type: 'text/plain', body: 'Not found' }
      return { type: 'image/png', body: fakePng(1200, 630) }
    }
    if (u.pathname === '/blocked-og') {
      return {
        body: html(
          u.origin,
          '/blocked-og',
          `<meta name="twitter:card" content="SUMMARY_LARGE_IMAGE"><meta property="og:image" content="${u.origin}/og.png">`,
        ),
      }
    }
    if (u.pathname === '/redir-get') {
      return {
        body: html(
          u.origin,
          '/redir-get',
          `<meta name="twitter:card" content="summary_large_image"><meta property="og:image" content="${u.origin}/redir-get-only">`,
        ),
      }
    }
    if (u.pathname === '/gone') {
      return {
        body: html(
          u.origin,
          '/gone',
          `<meta name="twitter:card" content="summary_large_image"><meta property="og:image" content="${u.origin}/gone.png">`,
        ),
      }
    }
    if (u.pathname === '/') {
      if (isTwitter) return { status: 403, body: 'Blocked' }
      return {
        body: html(
          u.origin,
          '/',
          [
            '<meta property="og:title" content="Home">',
            '<meta property="og:description" content="Complete guide to X link previews and card validation checks.">',
            `<meta property="og:url" content="${u.origin}/">`,
            `<meta property="og:image" content="${u.origin}/og.png">`,
            '<meta property="og:image:type" content="image/jpeg">',
            '<meta property="og:image:width" content="1200">',
            '<meta property="og:image:height" content="630">',
            '<meta property="og:image:alt" content="Home card">',
            '<meta name="twitter:card" content="bogus_card">',
            `<meta name="twitter:title" content="${'T'.repeat(71)}">`,
            `<meta name="twitter:image" content="${u.origin}/tw.webp">`,
            `<meta name="twitter:image:alt" content="${'A'.repeat(421)}">`,
          ].join(''),
          '',
          'Home Page Title',
          'Complete guide to X link previews and card validation checks.',
        ),
      }
    }
  })

  const report = await checkHead(blocked.origin)
  const twAgent = report.agents.find((a) => a.agent === 'twitterbot')
  const browserAgent = report.agents.find((a) => a.agent === 'browser')
  assert.equal(twAgent.status, 403)
  assert.equal(browserAgent.status, 200)
  assert(browserAgent.warnings.some((w) => /twitter:card "bogus_card" is not a valid X card type/.test(w)))
  assert(browserAgent.warnings.some((w) => /twitter:title is 71 characters/.test(w)))
  assert(browserAgent.warnings.some((w) => /twitter:image:alt is 421 characters/.test(w)))
  assert(!report.site.warnings.some((w) => /returned 403 to Twitterbot\/1\.0/.test(w)))
  assert(!report.site.errors.some((e) => /returned 403 to Twitterbot\/1\.0/.test(e)))
  assert(report.site.warnings.some((w) => /og:image:type says "image\/jpeg", but the server returned "image\/png"/.test(w)))
  assert(!report.site.warnings.some((w) => w.includes('twitter:image is image/webp')))
  const ogShare = report.site.shareImages.find((img) => img.label === 'og:image')
  const twShare = report.site.shareImages.find((img) => img.label === 'twitter:image')
  assert.equal(ogShare.twitterbot, null)
  assert.equal(twShare.twitterbot.status, 200)
  assert.equal(twShare.twitterbot.type, 'image/webp')

  const blockedOgReport = await checkHead(`${blocked.origin}/blocked-og`)
  assert(blockedOgReport.agents[0].warnings.some((w) => /twitter:card "SUMMARY_LARGE_IMAGE" is not a valid X card type/.test(w)))
  assert(blockedOgReport.site.warnings.some((w) => /returned 403 to Twitterbot\/1\.0 \(possible bot filter or rate limit\)/.test(w)))

  const redirGetReport = await checkHead(`${blocked.origin}/redir-get`)
  assert.equal(redirGetReport.site.shareImages[0].twitterbot.status, 200)
  assert.equal(redirGetReport.site.shareImages[0].twitterbot.type, 'image/png')
  assert.equal(redirGetReport.site.shareImages[0].twitterbot.url, `${blocked.origin}/s3-get-only.png`)

  const goneReport = await checkHead(`${blocked.origin}/gone`)
  assert(goneReport.site.errors.some((e) => /returned 404 to Twitterbot\/1\.0/.test(e)))

  const bounds = await serve(t, (u) => {
    if (u.pathname === '/small.png') return { type: 'image/png', body: fakePng(280, 150) }
    if (u.pathname === '/huge.png') return { type: 'image/png', body: fakePng(4200, 2100) }
    if (u.pathname === '/missing-card') {
      return {
        body: html(
          u.origin,
          '/missing-card',
          `<meta property="og:image" content="${u.origin}/small.png"><meta name="twitter:image" content="/huge.png">`,
        ),
      }
    }
    if (u.pathname === '/small') {
      return {
        body: html(
          u.origin,
          '/small',
          `<meta name="twitter:card" content="summary_large_image"><meta property="og:image" content="${u.origin}/small.png">`,
        ),
      }
    }
    if (u.pathname === '/hash-dup') {
      return {
        body: html(
          u.origin,
          '/hash-dup',
          `<meta name="twitter:card" content="summary_large_image"><meta property="og:image" content="${u.origin}/small.png#a"><meta name="twitter:image" content="${u.origin}/small.png#b">`,
        ),
      }
    }
    if (u.pathname === '/') {
      return {
        body: html(
          u.origin,
          '/',
          `<meta name="twitter:card" content="summary_large_image"><meta property="og:image" content="${u.origin}/small.png"><meta name="twitter:image" content="${u.origin}/huge.png">`,
        ),
      }
    }
  })

  const boundsHead = await checkHead(bounds.origin)
  assert(boundsHead.site.errors.some((e) => /4200x2100, over X's 4096x4096 maximum/.test(e)))
  assert(!boundsHead.site.errors.some((e) => /280x150, under X's 300x157 minimum/.test(e)))
  const hashDupHead = await checkHead(`${bounds.origin}/hash-dup`)
  assert.equal(hashDupHead.site.shareImages.length, 1)
  const smallHead = await checkHead(`${bounds.origin}/small`)
  assert(smallHead.site.errors.some((e) => /280x150, under X's 300x157 minimum for summary_large_image/.test(e)))
  const missingCardHead = await checkHead(`${bounds.origin}/missing-card`)
  assert(missingCardHead.agents[0].warnings.some((w) => /has no twitter:card, and X has no Open Graph fallback/.test(w)))
  assert(missingCardHead.agents[0].warnings.some((w) => /twitter:image should be an absolute URL: "\/huge\.png"/.test(w)))
})

test('auditSite checks Twitterbot robots policy on HTML and share images plus subpage X card tags', async (t) => {
  const { origin } = await serve(t, (u) => {
    if (u.pathname === '/robots.txt') {
      return {
        type: 'text/plain',
        body: 'User-agent: *\nAllow: /\nUser-agent: Twitterbot\nDisallow: /cards/blocked.png',
      }
    }
    if (u.pathname === '/cards/blocked.png' || u.pathname === '/cards/ok.png') {
      return { type: 'image/png', body: fakePng(1200, 630) }
    }
    if (u.pathname === '/') {
      return {
        body: html(
          u.origin,
          '/',
          `<meta name="twitter:card" content="summary_large_image"><meta property="og:image" content="${u.origin}/cards/blocked.png">`,
          '<a href="/sub">Sub</a><a href="/bad-tw">Bad</a>',
        ),
      }
    }
    if (u.pathname === '/bad-tw') {
      return {
        body: html(
          u.origin,
          '/bad-tw',
          `<meta name="twitter:card" content="summary_large_image"><meta property="og:image" content="${u.origin}/cards/blocked.png"><meta name="twitter:image" content="http://[::1">`,
        ),
      }
    }
    if (u.pathname === '/sub') {
      return {
        body: html(
          u.origin,
          '/sub',
          `<meta name="twitter:card" content="invalid_card"><meta property="og:image" content="${u.origin}/cards/ok.png"><meta name="twitter:image" content="/cards/ok.png">`,
        ),
      }
    }
  })

  const result = await auditSite(origin)
  const twRobot = result.findings.find((f) => f.rule === 'robots.agent' && f.evidence.agent === 'Twitterbot')
  assert.equal(twRobot?.evidence.allowed, true)
  assert.equal(twRobot?.evidence.role, 'X link previews')
  assert(result.findings.some((f) => f.rule === 'robots.twitter-image' && f.status === 'fail' && f.url === `${origin}/cards/blocked.png`))
  assert(!result.findings.some((f) => f.rule === 'robots.twitter-image' && f.url === `${origin}/cards/ok.png`))
  assert(result.findings.some((f) => f.rule === 'page.twitter-card' && f.status === 'review' && f.url === `${origin}/sub`))
  assert(result.findings.some((f) => f.rule === 'page.twitter-image' && f.status === 'review' && f.url === `${origin}/sub`))
  assert(result.findings.some((f) => f.rule === 'page.twitter-image' && f.status === 'review' && f.url === `${origin}/bad-tw`))
})
