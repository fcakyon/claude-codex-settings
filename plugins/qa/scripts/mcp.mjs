import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

const version = '2026-07-28';
const resultLimit = 100_000;
const invalidOrigin = 'https://untrusted.example.invalid';
const uiMime = 'text/html;profile=mcp-app';
const jsonType = /^application\/json\s*(?:;|$)/i;
const externalBundleRef = /<script\b[^>]*?(?<![-:\w])src\s*=|<link\b[^>]*\brel\s*=\s*(?:["']?stylesheet\b|["'][^"']*\bstylesheet\b)/i;
const inlineScriptStyle = /<script\b(?![^>]*?(?<![-:\w])src\s*=)[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>/gi;
const devServerUrlRef = /(?:\/@vite\b|https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?)/i;
const reverseDnsName = /^[a-zA-Z0-9.-]+\/[a-zA-Z0-9._-]+$/;
const serverCardSchema = 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json';
const deprecatedCapabilities = ['roots', 'sampling', 'logging'];
const validTaskSupport = new Set(['optional', 'required', 'forbidden']);
const stackTraceLeak = /\bat\s+(?:file:\/\/|\/|[A-Za-z]:\\|\S+\s+\()\S*:\d+|\bat\s+\S+\s+\(|goroutine\s+\d+|panic:|Traceback \(most recent call/i;
const object = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const loopbackHost = hostname => hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]';
const trimSlash = pathname => pathname.replace(/\/$/, '');

function parseUrl(raw, base) {
  const str = String(raw ?? '');
  return nonempty(str) ? URL.parse(str, base) : null;
}

function request(url, options = {}, timeoutMs = 30_000) {
  return fetch(url, {...options, redirect: 'manual', signal: AbortSignal.timeout(timeoutMs)});
}

function challengeHeader(headers) {
  return headers.get('www-authenticate')?.match(/(?:^|,\s*)Bearer\b(.*?)(?=,\s*\w+\s+(?!\s*=)|$)/i)?.[1] || '';
}

async function call(endpoint, {token, method, params = {}, protocolVersion = version, headers, timeoutMs} = {}) {
  const requestHeaders = new Headers({
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
    'mcp-protocol-version': protocolVersion,
    ...(token && {authorization: `Bearer ${token}`}),
  });
  if (protocolVersion >= version) {
    requestHeaders.set('Mcp-Method', method);
    const name = ['resources/read', 'skills/get'].includes(method) ? params.uri : ['tools/call', 'prompts/get'].includes(method) && params.name;
    if (name) requestHeaders.set('Mcp-Name', name);
    params = {...params, _meta: {
      'io.modelcontextprotocol/clientInfo': {name: 'project-qa', version: '1.0.0'},
      'io.modelcontextprotocol/clientCapabilities': {},
      ...params._meta,
      'io.modelcontextprotocol/protocolVersion': protocolVersion,
    }};
  }
  for (const [key, value] of new Headers(headers)) requestHeaders.set(key, value);
  const response = await request(endpoint, {
    method: 'POST', headers: requestHeaders, body: JSON.stringify({jsonrpc: '2.0', id: 1, method, params}),
  }, timeoutMs);
  const contentType = response.headers.get('content-type') || '';
  let body = null;
  if (/^text\/event-stream\s*(?:;|$)/i.test(contentType)) await response.body?.cancel();
  else if (jsonType.test(contentType)) body = await response.json();
  else body = await response.text();
  const {result, error} = object(body) ? body : {};
  const payload = result ?? error;
  return {status: response.status, headers: response.headers, body, result, error, chars: payload === undefined ? 0 : JSON.stringify(payload).length};
}

export function createMcpChecks(check = assert) {
  function assertValidUrl(raw, label, {base, allowLoopbackHttp = false} = {}) {
    const parsed = parseUrl(raw, base);
    check.ok(parsed, `${label} is a valid URL`);
    if (allowLoopbackHttp) {
      check.ok(
        parsed.protocol === 'https:' || (parsed.protocol === 'http:' && loopbackHost(parsed.hostname)),
        `${label} uses HTTPS or loopback HTTP`,
      );
    }
    return parsed;
  }

  function assertChallenge(response, label) {
    check.equal(response.status, 401, `${label} requires a bearer token`);
    const metadata = challengeHeader(response.headers).match(/\bresource_metadata\s*=\s*"([^"]+)"/i)?.[1];
    check.ok(metadata, `${label} advertises Bearer resource_metadata`);
    return metadata;
  }

  async function metadataDocument(url, label, timeoutMs) {
    const response = await request(url, {}, timeoutMs);
    if (!response.ok) await response.body?.cancel();
    check.equal(response.status, 200, `${label} returns HTTP 200`);
    const document = await response.json();
    check.ok(object(document), `${label} returns a JSON object`);
    return document;
  }

  function assertRpc(response, label, {expectRpcError = false, maxChars = resultLimit} = {}) {
    const {status, headers, body, result, error, chars} = response;
    check.ok(status === 200 || (expectRpcError && error && status >= 400 && status < 500), `${label} returns an MCP response (HTTP ${status})`);
    check.ok(jsonType.test(headers.get('content-type')), `${label} uses application/json`);
    check.ok(!headers.has('mcp-session-id'), `${label} has no MCP session ID`);
    const matched = (object(result) && error === undefined) || (object(error) && result === undefined);
    check.ok(body?.jsonrpc === '2.0' && body.id === 1 && matched, `${label} returns a matched JSON-RPC envelope`);
    check.ok(expectRpcError || !error, `${label} succeeds without a JSON-RPC error`);
    check.ok(chars <= maxChars, `${label} result is ${chars} characters, limit ${maxChars}`);
    return result;
  }

  async function rpcCall(endpoint, {token, protocolVersion, timeoutMs}, method, params, rpcOpts = {}) {
    return assertRpc(await call(endpoint, {token, protocolVersion, method, params, timeoutMs}), rpcOpts.label || method, rpcOpts);
  }

  async function paginate(endpoint, {token, protocolVersion, maxChars = resultLimit, timeoutMs, maxPages = 25}, method, itemKey) {
    const items = [];
    const cursors = new Set();
    let cursor;
    let totalChars = 0;
    let pages = 0;
    do {
      check.ok(pages < maxPages, `MCP ${method} pagination exceeded ${maxPages} pages`);
      const response = await call(endpoint, {token, protocolVersion, method, params: cursor ? {cursor} : undefined, timeoutMs});
      totalChars += response.chars;
      const page = assertRpc(response, method, {maxChars});
      check.ok(Array.isArray(page[itemKey]), `MCP ${method} returns ${itemKey}`);
      items.push(...page[itemKey]);
      cursor = page.nextCursor;
      pages += 1;
      check.ok(!cursor || !cursors.has(cursor), `MCP ${method} does not repeat a cursor`);
      cursors.add(cursor);
    } while (cursor);
    return {items, totalChars};
  }

  async function verifyIcon(icon, iconUrl, timeoutMs) {
    if (iconUrl.protocol === 'data:') {
      check.match(icon.src, /^data:image\/[^;,]+(?:;[^,]+)?,.+/i, 'Inline MCP server icon uses an image data URI');
      return;
    }
    const response = await request(iconUrl, {}, timeoutMs);
    const contentType = (response.headers.get('content-type') || '').toLowerCase().split(';', 1)[0].trim();
    const bytes = await response.arrayBuffer();
    check.equal(response.status, 200, `MCP icon ${iconUrl.pathname} returns HTTP 200`);
    check.match(contentType, /^image\//, `MCP icon ${iconUrl.pathname} serves an image content-type`);
    if (nonempty(icon.mimeType)) check.equal(contentType, icon.mimeType.toLowerCase(), `MCP icon ${iconUrl.pathname} matches declared mimeType`);
    check.ok(bytes.byteLength > 0, `MCP icon ${iconUrl.pathname} is non-empty`);
  }

  async function discoverOAuth(endpoint, {
    expectedIssuer, expectedResource = String(endpoint), extraProtectedResourcePaths = [],
    removedPaths = [], checkPreflight = false, preflightOrigin = invalidOrigin, checkOpenIDConfig = false,
    requireCimd = false, disallowDcr = false, requireRfc9207 = false, timeoutMs,
  } = {}) {
    const origin = assertValidUrl(endpoint, 'MCP endpoint').origin;
    const response = await request(endpoint, {}, timeoutMs);
    await response.body?.cancel();
    const metadataUrl = assertValidUrl(assertChallenge(response, 'Unauthenticated MCP GET'), 'Bearer resource_metadata');
    check.equal(metadataUrl.origin, origin, 'MCP advertises protected resource metadata on its own origin');
    const urls = new Set([metadataUrl.href, ...extraProtectedResourcePaths.map(path => {
      const url = assertValidUrl(path, `Protected resource metadata path ${path}`, {base: origin});
      check.equal(url.origin, origin, 'Protected resource metadata paths stay on the MCP origin');
      return url.href;
    })]);
    const documents = await Promise.all([...urls].map(url => metadataDocument(url, 'Protected resource metadata', timeoutMs)));
    const protectedResource = documents[0];
    const issuer = expectedIssuer ?? protectedResource.authorization_servers?.[0];
    check.ok(nonempty(issuer), 'Protected resource metadata names an authorization server');
    for (const document of documents) {
      check.equal(document.resource, expectedResource, 'Protected resource metadata names the expected resource');
      check.ok(Array.isArray(document.authorization_servers) && document.authorization_servers.includes(issuer), 'Protected resource metadata lists the expected issuer');
    }
    const issuerUrl = assertValidUrl(issuer, 'Authorization server issuer');
    check.ok(expectedIssuer || issuerUrl.origin === origin, 'Set expectedIssuer to verify metadata on a different origin');
    const authorizationServerUrl = new URL(`/.well-known/oauth-authorization-server${trimSlash(issuerUrl.pathname)}`, issuerUrl);
    const authorizationServer = await metadataDocument(authorizationServerUrl, 'Authorization server metadata', timeoutMs);
    check.equal(authorizationServer.issuer, issuer, 'Authorization server metadata names the expected issuer');
    check.ok(nonempty(authorizationServer.authorization_endpoint) && nonempty(authorizationServer.token_endpoint), 'Authorization server metadata names authorization and token endpoints');
    check.ok(Array.isArray(authorizationServer.code_challenge_methods_supported) && authorizationServer.code_challenge_methods_supported.includes('S256'), 'Authorization server metadata advertises S256 PKCE');
    if (requireCimd) check.equal(authorizationServer.client_id_metadata_document_supported, true, 'Authorization server metadata advertises CIMD');
    if (disallowDcr) check.ok(!nonempty(authorizationServer.registration_endpoint), 'Authorization server metadata omits deprecated DCR registration_endpoint');
    if (requireRfc9207) check.equal(authorizationServer.authorization_response_iss_parameter_supported, true, 'Authorization server metadata advertises RFC 9207 iss parameter');

    if (checkOpenIDConfig) {
      const oidcUrl = new URL(`${trimSlash(issuerUrl.pathname)}/.well-known/openid-configuration`, issuerUrl);
      const oidc = await metadataDocument(oidcUrl, 'OpenID configuration', timeoutMs);
      check.equal(oidc.issuer, authorizationServer.issuer, 'OpenID configuration issuer matches authorization server');
      check.equal(oidc.authorization_endpoint, authorizationServer.authorization_endpoint, 'OpenID authorization_endpoint matches authorization server');
      check.equal(oidc.token_endpoint, authorizationServer.token_endpoint, 'OpenID token_endpoint matches authorization server');
    }

    if (checkPreflight) {
      for (const target of [metadataUrl.href, authorizationServerUrl.href]) {
        const preflight = await request(target, {
          method: 'OPTIONS',
          headers: {origin: preflightOrigin, 'access-control-request-method': 'GET'},
        }, timeoutMs);
        await preflight.body?.cancel();
        check.ok(preflight.ok, `OPTIONS preflight accepted for ${new URL(target).pathname}`);
        check.ok(['*', preflightOrigin].includes(preflight.headers.get('access-control-allow-origin')), 'OPTIONS preflight allows origin');
      }
    }

    for (const removed of removedPaths) {
      const target = assertValidUrl(removed, `Removed path ${removed}`, {base: origin});
      for (const method of ['GET', 'POST']) {
        const gone = await request(target, {method}, timeoutMs);
        await gone.body?.cancel();
        check.equal(gone.status, 404, `Removed endpoint ${method} ${target.pathname} returns 404`);
        check.ok(!gone.headers.has('www-authenticate'), `Removed endpoint ${method} ${target.pathname} omits WWW-Authenticate`);
      }
    }

    return {protectedResource, authorizationServer};
  }

  async function assertServerCard(endpoint, {requireCatalog = false, timeoutMs} = {}) {
    const parsed = assertValidUrl(endpoint, 'MCP endpoint');
    const cardUrl = `${parsed.origin}${trimSlash(parsed.pathname)}/server-card`;
    const catalogUrl = new URL('/.well-known/ai-catalog.json', parsed.origin).href;
    const [serverCard, aiCatalog] = await Promise.all([
      metadataDocument(cardUrl, 'MCP Server Card', timeoutMs),
      requireCatalog ? metadataDocument(catalogUrl, 'AI Catalog', timeoutMs) : Promise.resolve(null),
    ]);

    check.equal(serverCard.$schema, serverCardSchema, 'MCP Server Card declares expected $schema');
    check.match(String(serverCard.name ?? ''), reverseDnsName, 'MCP Server Card uses reverse-DNS name');
    check.ok(nonempty(serverCard.version), 'MCP Server Card declares version');
    check.ok(nonempty(serverCard.description), 'MCP Server Card declares description');
    const streamableRemotes = Array.isArray(serverCard.remotes)
      ? serverCard.remotes.filter(r => r?.type === 'streamable-http' && nonempty(r?.url))
      : [];
    check.ok(streamableRemotes.length > 0, 'MCP Server Card lists a streamable-http remote');
    for (const remote of streamableRemotes) {
      assertValidUrl(remote.url, 'MCP Server Card remote URL', {base: endpoint, allowLoopbackHttp: true});
    }
    check.ok(
      serverCard.tools === undefined && serverCard.resources === undefined && serverCard.prompts === undefined,
      'MCP Server Card omits per-user tools, resources, and prompts',
    );
    if (requireCatalog) {
      check.equal(aiCatalog.specVersion, '1.0', 'AI Catalog declares specVersion 1.0');
      check.ok(
        Array.isArray(aiCatalog.entries) && aiCatalog.entries.some(e => {
          if (e?.type !== 'application/mcp-server-card+json') return false;
          const resolvedUrl = nonempty(e.url) ? parseUrl(e.url, parsed.origin)?.href : '';
          const validInline = object(e.data) && e.data.$schema === serverCardSchema && e.data.name === serverCard.name;
          return resolvedUrl === cardUrl || validInline;
        }),
        'AI Catalog links or embeds the MCP Server Card',
      );
    }
    return {serverCard, aiCatalog};
  }

  async function assertToolCall(endpoint, {token, name, arguments: args = {}, expectError = false, maxChars = resultLimit, protocolVersion = version, timeoutMs} = {}) {
    const response = await call(endpoint, {token, method: 'tools/call', params: {name, arguments: args}, protocolVersion, timeoutMs});
    const label = `Tool ${name}`;
    const result = assertRpc(response, label, {expectRpcError: expectError, maxChars});
    check.equal(Boolean(response.error || result?.isError === true), expectError, `${label} has the expected error status`);
    return response;
  }

  async function assertTransport(endpoint, {token, protocolVersion, timeoutMs}) {
    await Promise.all(['GET', 'DELETE'].map(async method => {
      const headers = {accept: 'text/event-stream', 'mcp-protocol-version': protocolVersion};
      const anonymous = await request(endpoint, {method, headers}, timeoutMs);
      await anonymous.body?.cancel();
      assertChallenge(anonymous, `Unauthenticated MCP ${method}`);
      const authenticated = await request(endpoint, {method, headers: {...headers, authorization: `Bearer ${token}`}}, timeoutMs);
      await authenticated.body?.cancel();
      check.equal(authenticated.status, 405, `Authenticated MCP ${method} is disabled`);
      check.equal(authenticated.headers.get('allow'), 'POST', `MCP ${method} allows POST only`);
    }));
    assertChallenge(await call(endpoint, {method: 'tools/list', protocolVersion, timeoutMs}), 'Unauthenticated MCP POST');
    const forbidden = await call(endpoint, {token, method: 'tools/list', protocolVersion, headers: {origin: invalidOrigin}, timeoutMs});
    check.equal(forbidden.status, 403, 'MCP rejects a foreign Origin even with a valid token');
  }

  async function assertIcons(endpoint, icons, verifyIconUrls, timeoutMs) {
    check.ok(Array.isArray(icons) && icons.some(icon => nonempty(icon?.src)), 'MCP serverInfo contains icons');
    if (!verifyIconUrls) return;
    const endpointOrigin = new URL(endpoint).origin;
    const eligible = [];
    for (const icon of icons) {
      if (!nonempty(icon?.src)) continue;
      const iconUrl = assertValidUrl(icon.src, 'MCP icon URL', {base: endpoint});
      if (verifyIconUrls === 'all' || iconUrl.protocol === 'data:' || iconUrl.origin === endpointOrigin) {
        eligible.push({icon, iconUrl});
      }
    }
    await Promise.all(eligible.map(({icon, iconUrl}) => verifyIcon(icon, iconUrl, timeoutMs)));
  }

  async function assertDiscovery(endpoint, ctx, {requireIcons, verifyIconUrls, requireWebsite, requireDescription, maxInstructionsParagraph, maxResultChars}) {
    const legacy = ctx.protocolVersion < version;
    const discovery = legacy
      ? await rpcCall(endpoint, ctx, 'initialize', {protocolVersion: ctx.protocolVersion, capabilities: {}, clientInfo: {name: 'project-qa', version: '1.0.0'}}, {maxChars: maxResultChars})
      : await rpcCall(endpoint, ctx, 'server/discover', {}, {maxChars: maxResultChars});
    if (legacy) {
      check.equal(discovery.protocolVersion, ctx.protocolVersion, 'MCP negotiates the requested legacy version');
    } else {
      check.ok(discovery.supportedVersions?.includes(ctx.protocolVersion), 'MCP advertises the requested protocol version');
      if (object(discovery.capabilities)) {
        for (const cap of deprecatedCapabilities) {
          check.ok(!(cap in discovery.capabilities), `MCP discovery omits deprecated capability ${cap}`);
        }
      }
    }
    if (discovery.ttlMs !== undefined) {
      check.ok(Number.isInteger(discovery.ttlMs) && discovery.ttlMs >= 0, 'MCP discovery ttlMs is a non-negative integer');
    }
    if (discovery.cacheScope !== undefined) {
      check.ok(['public', 'private'].includes(discovery.cacheScope), 'MCP discovery cacheScope is public or private');
    }
    const serverInfo = legacy ? discovery.serverInfo : discovery._meta?.['io.modelcontextprotocol/serverInfo'];
    check.ok(nonempty(serverInfo?.name) && nonempty(serverInfo.version), 'MCP discovery returns serverInfo name and version');
    if (requireIcons) await assertIcons(endpoint, serverInfo.icons, verifyIconUrls, ctx.timeoutMs);
    if (requireWebsite) check.ok(nonempty(serverInfo.websiteUrl), 'MCP serverInfo contains websiteUrl');
    if (nonempty(serverInfo.websiteUrl)) {
      assertValidUrl(serverInfo.websiteUrl, 'MCP serverInfo.websiteUrl', {allowLoopbackHttp: true});
    }
    if (requireDescription) check.ok(nonempty(serverInfo.description), 'MCP serverInfo contains a description');
    const paragraph = (discovery.instructions ?? '').trim().split(/\r?\n[ \t]*\r?\n/, 1)[0];
    check.ok(paragraph.length <= maxInstructionsParagraph, `MCP instructions first paragraph exceeds ${maxInstructionsParagraph} characters`);
    return {discovery, serverInfo};
  }

  async function assertToolsContract(endpoint, ctx, {requiredTools, requireToolAnnotations, requireProfileTool, maxTools, maxToolListChars, maxResultChars}) {
    const {items: tools, totalChars: totalToolListChars} = await paginate(endpoint, {...ctx, maxChars: maxResultChars}, 'tools/list', 'tools');
    if (maxTools !== undefined) check.ok(tools.length <= maxTools, `MCP tool count ${tools.length} exceeds limit ${maxTools}`);
    if (maxToolListChars !== undefined) check.ok(totalToolListChars <= maxToolListChars, `MCP tools/list size ${totalToolListChars} exceeds limit ${maxToolListChars}`);
    for (const name of requiredTools) check.ok(tools.some(tool => tool.name === name), `MCP tools/list includes ${name}`);
    for (const tool of tools) {
      if (requireToolAnnotations) {
        check.ok(
          object(tool.annotations) && ['readOnlyHint', 'destructiveHint', 'openWorldHint'].some(key => typeof tool.annotations[key] === 'boolean'),
          `Tool ${tool.name} declares safety annotations`,
        );
      }
      if (object(tool.annotations)) {
        check.ok(!(tool.annotations.readOnlyHint === true && tool.annotations.destructiveHint === true), `Tool ${tool.name} annotations do not contradict`);
      }
      if (tool.execution?.taskSupport !== undefined) {
        check.ok(validTaskSupport.has(tool.execution.taskSupport), `Tool ${tool.name} declares valid taskSupport`);
      }
    }
    if (requireProfileTool) {
      const profiles = tools.filter(tool => tool._meta?.['openai/profile'] === true);
      check.equal(profiles.length, 1, 'MCP has one designated profile tool');
      const [profile] = profiles;
      check.ok(object(profile.outputSchema) && profile.annotations?.readOnlyHint === true, 'MCP profile tool is read-only and publishes an outputSchema');
      const {result} = await assertToolCall(endpoint, {token: ctx.token, name: profile.name, protocolVersion: ctx.protocolVersion, maxChars: maxResultChars, timeoutMs: ctx.timeoutMs});
      check.ok(nonempty(result.structuredContent?.id), 'MCP profile returns a non-empty structured id');
    }
    return tools;
  }

  async function assertUiViews(endpoint, ctx, tools, {allowFlatUiUri, noExternalBundleRefs, expectedAppHashes}) {
    const expectedApps = Object.entries(expectedAppHashes);
    const views = new Map();
    for (const tool of tools) {
      const uri = tool._meta?.ui?.resourceUri;
      const flat = tool._meta?.['ui/resourceUri'];
      if (uri === undefined && flat === undefined) continue;
      check.ok(typeof uri === 'string' && uri.startsWith('ui://'), `Tool ${tool.name} declares a valid nested ui.resourceUri`);
      if (!allowFlatUiUri) check.equal(flat, undefined, `Tool ${tool.name} omits deprecated flat ui/resourceUri`);
      else if (flat !== undefined) check.equal(flat, uri, `Tool ${tool.name} declares matching ui.resourceUri and ui/resourceUri`);
      views.set(uri, undefined);
    }
    await Promise.all([...views.keys()].map(async uri => {
      const result = await rpcCall(endpoint, ctx, 'resources/read', {uri}, {maxChars: Infinity});
      const view = result.contents?.find(item => item.uri === uri && item.mimeType === uiMime);
      check.ok(nonempty(view?.text), 'MCP app resource returns HTML with the MCP app MIME type');
      check.ok(object(view._meta?.ui?.csp), 'MCP app resource declares ui.csp');
      if (noExternalBundleRefs) {
        check.ok(!externalBundleRef.test(view.text.replace(inlineScriptStyle, '')), `MCP app resource ${uri} inlines scripts and stylesheets without external bundle tags`);
        check.ok(!devServerUrlRef.test(view.text), `MCP app resource ${uri} omits dev-server URLs`);
      }
      if (expectedApps.length) views.set(uri, createHash('sha256').update(view.text).digest('hex'));
    }));
    for (const [name, hash] of expectedApps) {
      const uri = tools.find(tool => tool.name === name)?._meta?.ui?.resourceUri;
      check.ok(views.has(uri), `${name} advertises an MCP app`);
      check.equal(views.get(uri), hash, `${name} serves the expected MCP app build`);
    }
  }

  async function assertServerContract(endpoint, {
    token, protocolVersion = version, requiredTools = [], requireProfileTool = false, requireIcons = false,
    verifyIconUrls = true, requireToolAnnotations = false, noExternalBundleRefs = true,
    requireWebsite = false, requireDescription = false, maxInstructionsParagraph = 512, maxResultChars = resultLimit,
    maxTools, maxToolListChars, allowFlatUiUri = protocolVersion < version, expectedAppHashes = {}, timeoutMs,
  } = {}) {
    check.ok(nonempty(token), 'Provide a QA bearer token for the authenticated MCP contract');
    const ctx = {token, protocolVersion, timeoutMs};
    await assertTransport(endpoint, ctx);
    const {discovery, serverInfo} = await assertDiscovery(endpoint, ctx, {
      requireIcons, verifyIconUrls, requireWebsite, requireDescription, maxInstructionsParagraph, maxResultChars,
    });
    const tools = await assertToolsContract(endpoint, ctx, {
      requiredTools, requireToolAnnotations, requireProfileTool, maxTools, maxToolListChars, maxResultChars,
    });
    await assertUiViews(endpoint, ctx, tools, {allowFlatUiUri, noExternalBundleRefs, expectedAppHashes});
    return {serverInfo, instructions: discovery.instructions, capabilities: discovery.capabilities, tools};
  }

  async function assertSkillsExtension(endpoint, {token, protocolVersion = version, maxSampled = 5, timeoutMs} = {}) {
    check.ok(nonempty(token), 'Provide a QA bearer token for Skills over MCP verification');
    const ctx = {token, protocolVersion, timeoutMs};
    const {items: skills} = await paginate(endpoint, ctx, 'skills/list', 'skills');
    const readCache = new Map();
    const readResourceText = uri => {
      if (!readCache.has(uri)) {
        readCache.set(
          uri,
          rpcCall(endpoint, ctx, 'resources/read', {uri}, {label: `resources/read ${uri}`, maxChars: Infinity})
            .then(read => read.contents?.find(c => c?.uri === uri)?.text ?? ''),
        );
      }
      return readCache.get(uri);
    };

    for (const skill of skills) {
      check.ok(nonempty(skill?.uri) && skill.uri.startsWith('skill://'), `Skill ${skill?.uri || '<unknown>'} declares a skill:// URI`);
      check.ok(nonempty(skill?.frontmatter?.name) && nonempty(skill?.frontmatter?.description), `Skill ${skill.uri} declares frontmatter name and description`);
      check.ok(skill?.resources === 'dynamic' || Array.isArray(skill?.resources), `Skill ${skill.uri} declares resources array or dynamic`);
    }
    await Promise.all(skills.slice(0, maxSampled).map(async skill => {
      const [detail, mainText] = await Promise.all([
        rpcCall(endpoint, ctx, 'skills/get', {uri: skill.uri}, {label: `skills/get ${skill.uri}`}),
        readResourceText(skill.uri),
      ]);
      check.equal(detail.skill?.uri, skill.uri, `skills/get returns skill descriptor for ${skill.uri}`);
      check.ok(nonempty(mainText), `Skill resource ${skill.uri} returns SKILL.md content`);
      const staticEntries = Array.isArray(skill.resources) ? skill.resources.slice(0, maxSampled) : [];
      await Promise.all(staticEntries.map(async entry => {
        if (!nonempty(entry?.uri) || !nonempty(entry?.digest)) return;
        check.ok(entry.digest.startsWith('sha256:'), `Skill resource ${entry.uri} uses sha256: digest`);
        const resText = await readResourceText(entry.uri);
        check.ok(nonempty(resText), `Skill resource ${entry.uri} returns content`);
        const expectedHex = entry.digest.slice('sha256:'.length).toLowerCase();
        check.equal(createHash('sha256').update(resText, 'utf8').digest('hex'), expectedHex, `Skill ${entry.uri} content matches SHA-256 digest`);
      }));
    }));
    return {skills};
  }

  async function assertTasksExtension(endpoint, {token, protocolVersion = version, unknownTaskId = 'qa-nonexistent-task-0000', timeoutMs} = {}) {
    check.ok(nonempty(token), 'Provide a QA bearer token for Tasks extension verification');
    const response = await call(endpoint, {token, protocolVersion, method: 'tasks/get', params: {taskId: unknownTaskId}, timeoutMs});
    assertRpc(response, 'tasks/get unknown ID', {expectRpcError: true});
    const data = response.error?.data;
    const rawData = typeof data === 'string' ? data : data !== undefined ? JSON.stringify(data) : '';
    const detailText = [response.error?.message, rawData].filter(Boolean).join(' ');
    check.ok(!stackTraceLeak.test(detailText), 'tasks/get error omits stack traces');
    return response;
  }

  async function assertOAuthNegativeBoundaries(baseUrl, {registerEndpoint, authorizeEndpoint, tokenEndpoint, protectedResource} = {}) {
    const resource = new URL(protectedResource, baseUrl).href;
    if (registerEndpoint) {
      const response = await request(new URL(registerEndpoint, baseUrl), {
        method: 'POST', headers: {'content-type': 'application/json'},
        body: JSON.stringify({client_name: 'Project QA invalid registration', redirect_uris: [invalidOrigin + '/callback#invalid']}),
      });
      check.equal(response.status, 400, 'OAuth registration rejects an invalid redirect URI');
      check.equal((await response.json()).error, 'invalid_redirect_uri', 'OAuth registration reports invalid_redirect_uri');
    }

    const authorizeUrl = new URL(authorizeEndpoint, baseUrl);
    for (const [key, value] of Object.entries({
      response_type: 'code', client_id: 'qa-invalid-client', redirect_uri: invalidOrigin + '/callback',
      resource,
    })) authorizeUrl.searchParams.set(key, value);
    const authorization = await request(authorizeUrl);
    await authorization.body?.cancel();
    check.ok(!authorization.headers.has('location'), 'OAuth authorization does not redirect to an unregistered URI');
    check.equal(authorization.status, 400, 'OAuth authorization rejects an unknown client and unregistered redirect');

    for (const [grant_type, credential, expectedErrors] of [
      ['password', {}, ['unsupported_grant_type']],
      ['authorization_code', {code: 'qa-invalid-code'}, ['invalid_grant', 'invalid_request']],
      ['refresh_token', {refresh_token: 'qa-invalid-refresh'}, ['invalid_grant']],
    ]) {
      const response = await request(new URL(tokenEndpoint, baseUrl), {
        method: 'POST', body: new URLSearchParams({grant_type, client_id: 'qa-invalid-client', resource, ...credential}),
      });
      check.ok([400, 401].includes(response.status), `OAuth token endpoint rejects ${grant_type}`);
      const body = await response.json();
      check.ok(
        body.error === 'invalid_client' || (response.status === 400 && expectedErrors.includes(body.error)),
        `OAuth token endpoint reports invalid_client or ${expectedErrors.join('/')}`,
      );
      check.ok(!body.access_token && !body.refresh_token, 'OAuth rejection issues no tokens');
    }
  }

  return {
    discoverOAuth,
    assertServerCard,
    call,
    assertServerContract,
    assertToolCall,
    assertSkillsExtension,
    assertTasksExtension,
    assertOAuthNegativeBoundaries,
  };
}
