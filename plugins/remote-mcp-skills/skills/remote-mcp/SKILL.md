---
name: remote-mcp
description: This skill should be used when user asks to "build a remote MCP server", "add MCP to an existing web app", "design an MCP-native web app", "add MCP OAuth", "add Claude auto-connect", "set up Claude as a trusted issuer", "implement Enterprise-Managed Authorization", "build an MCP App UI", "publish Skills over MCP", "implement MCP tasks or elicitation", "add MCP subscriptions or notifications", "add an MCP server card", "audit a remote MCP server", "package an Agent Plugin", "submit an MCP plugin or connector", "fix ChatGPT or Claude connector issues", or "support MCP 2026-07-28".
---

# Remote MCP

Design and ship MCP-native web apps and remote connectors on the `2026-07-28` specification and November 2026 extensions without deprecated protocol patterns.

1. **Design web apps MCP-natively from the domain layer**: Treat `/mcp` as a primary surface beside the web UI and HTTP APIs, sharing one domain service layer, RBAC check, typed schema source, and job store. Never wrap REST CRUD endpoints 1:1. Map each workflow to the right November 2026 primitive: synchronous workflow tools, **MCP Apps** views (`ui://`), **Skills over MCP** playbooks, async **Tasks**, stateless **Elicitation**, `subscriptions/listen` or POST-scoped progress notifications, and out-of-band file links. Decide between server-side `/mcp`, browser **WebMCP** (`document.modelContext`), or both via [Web app integration](references/web-app-integration.md), including how to keep REST, in-app agent ops, and `/mcp` in sync.
2. **Serve stateless `2026-07-28` HTTP with OAuth 2.1 and discovery**: Mount one stateless JSON endpoint at `/mcp`, enforce an `Origin` allowlist, and use `server/discover` plus `params._meta`, `MCP-Protocol-Version`, `Mcp-Method`, and `Mcp-Name`. Require OAuth 2.1 with S256 PKCE, RFC 8707 resource binding, and Client ID Metadata Documents (CIMD). Publish RFC 9728 protected resource metadata, RFC 8414 authorization server metadata, and a static SEP-2127 Server Card (`<endpoint>/server-card` and `/.well-known/ai-catalog.json`). Avoid removed or deprecated patterns such as sessions, `Mcp-Session-Id`, standalone GET streams, HTTP+SSE, `ping`, `resources/subscribe`, `tasks/result`, Roots, Sampling, protocol Logging, and DCR. Keep installed endpoint aliases working during migrations.
3. **Build focused tools and modern extensions**: Namespace tools (`<app>_<verb>_<object>`), keep the active tool list compact, return structured domain context with concise text and self-correcting `isError: true` errors, set explicit safety annotations, and expose an authenticated `openai/profile` tool. Move multi-step guides into **Skills over MCP** (`io.modelcontextprotocol/skills`), run slow jobs as **Tasks** (`io.modelcontextprotocol/tasks`), gate risky or missing-input steps via stateless MRTR **Elicitation**, and serve inline **MCP Apps** using `_meta.ui.resourceUri` (`@modelcontextprotocol/ext-apps` 2.1.0).
4. **Run the auditor against the repo, built widgets, skill files, and live endpoints**:
   ```sh
   node <skill-dir>/scripts/audit-remote-mcp.mjs \
     --repo . \
     --url https://example.com/mcp \
     --timeout-ms 8000 \
     --skills-dir ./skills \
     --plugin-dir ./plugins/acme \
     --markdown
   ```
   Add `--token-env ACME_MCP_TOKEN` (or `--token <bearer>`) with `--url` to also audit the authenticated `tools/list` surface and `tools/call` error contract (annotations, cross-host schema portability, size, titles, views, required fields, sanitized error handling, and read tool result size). The token is never printed. Pass `--plugin-dir` to validate multi-host marketplace manifests (`plugin.json` with its OpenAI listing and review fields, `mcp.json`, `mcp_config.json`, `.claude-plugin/plugin.json`, `server.json`, and bundled icons).
   When `--repo` runs without `--widget-file`, built singlefile widget bundles (such as `dist-widget/*.html`, `public/mcp-app.html`, `pb_public/widget.html`, or `widget/widget.html`) are discovered automatically while Vite dev source entry HTML files are skipped. Pass `--widget-file` to target specific bundles explicitly. With `--url`, the auditor also probes unauthenticated `GET`/`POST`/`DELETE` auth challenges, evil/`null`/duplicate `Origin` rejections, RFC 9728 protected resource metadata, RFC 8414 and OIDC discovery parity, `/authorize` open-redirect and framing/cache headers, and SEP-2127 Server Card and icon responses. Work through the prioritized `P0`/`P1`/`P2` `actions` list before deploying.
   The live audit checks the public `/favicon.ico` and, with a bearer token, the first `serverInfo` icon in supported discovery replies. See [connector icon verification](references/branding-and-host-ux.md#connector-icons) for signed-out and signed-in client checks.
5. **Verify live endpoints with `qa` and `compliance`, then test chat hosts**: Run tracked `qa.mcp` journeys (`qa` plugin: OAuth/CIMD, Server Card, stateless `2026-07-28`, tools, Skills, Tasks, and MCP Apps) and OAuth/OWASP header and privacy checks (`compliance` plugin's `casa-audit`), then verify consent, displayed account, first rendered view, interactive action, and reconnect in each supported chat host.
   Exercise authenticated **Approve** and **Cancel** by clicking the real controls in a browser. Check the emitted request and registered callback. The live audit tests the unauthenticated authorization endpoint. Its repository mode warns on literal Next.js consent-page header rules that can cause a native form POST to send `Origin: null`. See [browser consent checks](references/oauth-and-security.md#browser-consent) for response policies and verification.
6. **Package and submit to public MCP and plugin marketplaces**: Bundle one multi-host plugin directory (Agent Plugins 1.0.0 `plugin.json` plus companion host manifests, bundled logo, `skills/`, and `README.md`), verify with `audit-remote-mcp.mjs --plugin-dir` and `agy plugin validate --strict`, and submit through the official portals in [Marketplace submission](references/marketplace-submission.md).

## References

- [Web app integration](references/web-app-integration.md) covers MCP-native architecture, workflow tool design, November 2026 primitive selection, browser WebMCP vs remote MCP, governance, and tool evaluations.
- [Protocol and transport](references/protocol-and-transport.md) covers `2026-07-28` stateless HTTP, MRTR, `subscriptions/listen` and progress notifications, Server Cards, caching, and the deprecated-feature migration table.
- [Extensions and workflows](references/extensions-and-workflows.md) covers Skills over MCP, GA Tasks (`io.modelcontextprotocol/tasks`), GA Elicitation, and experimental File Uploads.
- [OAuth and security](references/oauth-and-security.md) covers RFC 9728/8414/9207/8707, CIMD SSRF protections, incremental scopes, Enterprise-Managed Authorization (SEP-990), Claude auto-connect and Express Admin Setup (`ema_issuer:manage`), token rotation, and MRTR/task trust boundaries.
- [Branding and host UX](references/branding-and-host-ux.md) covers `serverInfo`, Server Card parity, `openai/profile`, tool annotations, `server:skill` naming, and host checks.
- [Marketplace submission](references/marketplace-submission.md) covers per-marketplace checklists for ChatGPT and Codex, Claude Directory, Antigravity, and the MCP Registry, plus the multi-host plugin layout rules.
- [MCP Apps UI](references/mcp-apps-ui.md) covers `_meta.ui.resourceUri`, singlefile builds, bridge lifecycle, WebMCP interop, payload caps, and host theme variables.
- [Dependencies and schemas](references/dependencies-and-schemas.md) lists verified pins, Go and TypeScript v2 stateless server code, Vite config, and JSON examples for Server Cards, Skills, Tasks, MRTR, and Claude Express Admin Setup.
