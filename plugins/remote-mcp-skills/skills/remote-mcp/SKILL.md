---
name: remote-mcp
description: This skill should be used when user asks to "build a remote MCP server", "add MCP to an existing web app", "design an MCP-native web app", "add MCP OAuth", "add Claude auto-connect", "set up Claude as a trusted issuer", "implement Enterprise-Managed Authorization", "build an MCP App UI", "publish Skills over MCP", "implement MCP tasks or elicitation", "add MCP subscriptions or notifications", "add an MCP server card", "audit a remote MCP server", "fix ChatGPT or Claude connector issues", or "support MCP 2026-07-28".
---

# Remote MCP

Design and ship MCP-native web apps and remote connectors on the `2026-07-28` specification and November 2026 extensions without deprecated protocol patterns.

1. **Design web apps MCP-natively from the domain layer**: Treat `/mcp` as a primary surface beside the web UI and HTTP APIs, sharing one domain service layer, RBAC check, typed schema source, and job store. Never wrap REST CRUD endpoints 1:1. Map each workflow to the right November 2026 primitive: synchronous workflow tools, **MCP Apps** views (`ui://`), **Skills over MCP** playbooks, async **Tasks**, stateless **Elicitation**, `subscriptions/listen` or POST-scoped progress notifications, and out-of-band file links. Decide between server-side `/mcp`, browser **WebMCP** (`document.modelContext`), or both via [Web app integration](references/web-app-integration.md).
2. **Serve stateless `2026-07-28` HTTP with OAuth 2.1 and discovery**: Mount one stateless JSON endpoint at `/mcp`, enforce an `Origin` allowlist, and use `server/discover` plus `params._meta`, `MCP-Protocol-Version`, `Mcp-Method`, and `Mcp-Name`. Require OAuth 2.1 with S256 PKCE, RFC 8707 resource binding, and Client ID Metadata Documents (CIMD). Publish RFC 9728 protected resource metadata, RFC 8414 authorization server metadata, and a static SEP-2127 Server Card (`<endpoint>/server-card` and `/.well-known/ai-catalog.json`). Avoid removed or deprecated patterns such as sessions, `Mcp-Session-Id`, standalone GET streams, HTTP+SSE, `ping`, `resources/subscribe`, `tasks/result`, Roots, Sampling, protocol Logging, and DCR. Keep installed endpoint aliases working during migrations.
3. **Build focused tools and modern extensions**: Namespace tools (`<app>_<verb>_<object>`), keep the active tool list compact, return structured domain context with concise text and self-correcting `isError: true` errors, set explicit safety annotations, and expose an authenticated `openai/profile` tool. Move multi-step guides into **Skills over MCP** (`io.modelcontextprotocol/skills`), run slow jobs as **Tasks** (`io.modelcontextprotocol/tasks`), gate risky or missing-input steps via stateless MRTR **Elicitation**, and serve inline **MCP Apps** using `_meta.ui.resourceUri` (`@modelcontextprotocol/ext-apps` 2.1.0).
4. **Run the pre-deploy static auditor against the repo, widgets, and skill files**:
   ```sh
   node <skill-dir>/scripts/audit-remote-mcp.mjs \
     --repo . \
     --widget-file dist-widget/widget.html \
     --skills-dir ./skills \
     --markdown
   ```
   Fix outdated SDK pins, stateful or SSE handlers, missing `Origin` checks, uninlined widget assets, and invalid skill manifests before deploying.
5. **Verify live endpoints with `qa` and `compliance`, then test chat hosts**: Run tracked `qa.mcp` journeys (`qa` plugin: OAuth/CIMD, Server Card, stateless `2026-07-28`, tools, Skills, Tasks, and MCP Apps) and OAuth/OWASP header and privacy checks (`compliance` plugin's `casa-audit`), then verify consent, displayed account, first rendered view, interactive action, and reconnect in each supported chat host.

## References

- [Web app integration](references/web-app-integration.md) covers MCP-native architecture, workflow tool design, November 2026 primitive selection, browser WebMCP vs remote MCP, governance, and tool evaluations.
- [Protocol and transport](references/protocol-and-transport.md) covers `2026-07-28` stateless HTTP, MRTR, `subscriptions/listen` and progress notifications, Server Cards, caching, and the deprecated-feature migration table.
- [Extensions and workflows](references/extensions-and-workflows.md) covers Skills over MCP, GA Tasks (`io.modelcontextprotocol/tasks`), GA Elicitation, and experimental File Uploads.
- [OAuth and security](references/oauth-and-security.md) covers RFC 9728/8414/9207/8707, CIMD SSRF protections, incremental scopes, Enterprise-Managed Authorization (SEP-990), Claude auto-connect and Express Admin Setup (`ema_issuer:manage`), token rotation, and MRTR/task trust boundaries.
- [Branding and host UX](references/branding-and-host-ux.md) covers `serverInfo`, Server Card parity, `openai/profile`, tool annotations, `server:skill` naming, and host checks.
- [MCP Apps UI](references/mcp-apps-ui.md) covers `_meta.ui.resourceUri`, singlefile builds, bridge lifecycle, WebMCP interop, payload caps, and host theme variables.
- [Dependencies and schemas](references/dependencies-and-schemas.md) lists verified pins, Go and TypeScript v2 stateless server code, Vite config, and JSON examples for Server Cards, Skills, Tasks, MRTR, and Claude Express Admin Setup.
