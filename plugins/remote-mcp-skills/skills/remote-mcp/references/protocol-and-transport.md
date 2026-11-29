# Protocol and transport

Serve one public HTTPS endpoint at `/mcp` targeting the `2026-07-28` stateless Streamable HTTP specification. Each POST carries complete request context in headers and `params._meta`, allowing any server replica behind a standard load balancer to handle any request. [Streamable HTTP](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http)

| Wire behavior    | `2026-07-28` standard (default)                                                                                                            | `2025-11-25` stateless compatibility                              |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| Server discovery | `server/discover`                                                                                                                          | Legacy `initialize` handled statelessly                           |
| Client context   | `params._meta` (`io.modelcontextprotocol/protocolVersion`, `clientInfo`, `clientCapabilities`) per call                                    | Negotiated version returned statelessly without opening a session |
| Routing headers  | `MCP-Protocol-Version`, `Mcp-Method`, and `Mcp-Name` (tool name, prompt name, resource URI, or skill URI)                                  | `MCP-Protocol-Version` after handshake                            |
| Endpoint verbs   | POST returns `application/json` (or POST-scoped SSE when streaming progress). Authenticated GET and DELETE return `405` with `Allow: POST` | Keep stateless JSON replies without emitting `Mcp-Session-Id`     |

Prefer `EnableJsonResponse` (`JSONResponse: true`) for standard request-response tools. Upgrade a single POST response to SSE only when emitting `notifications/progress` or serving `subscriptions/listen`. Never open standalone HTTP GET event streams or require sticky sessions. [Discovery](https://modelcontextprotocol.io/specification/2026-07-28/server/discover)

## Edge and authentication order

1. Pin the public origin and hostname in server configuration. Reject any present `Origin` outside an exact allowlist with `403`. Allow an absent `Origin` for server-to-server callers. Reject `null` and repeated `Origin` headers.
2. Keep SDK localhost protection enabled during local development. When a trusted reverse proxy connects over loopback with the configured public `Host`, `DisableLocalhostProtection: true` permits that hop only when explicit `Origin` checks and bearer middleware sit in front.
3. Mount the same wrapped handler for `POST`, `GET`, and `DELETE`. Without a valid bearer token, each verb returns `401` with `WWW-Authenticate: Bearer resource_metadata="https://example.com/.well-known/oauth-protected-resource/mcp"`. With a valid token, `GET` and `DELETE` return `405` with `Allow: POST`.
4. For an existing endpoint alias during migrations, mount the same wrapped handler at both paths, keep both protected resource metadata documents accurate, and keep previously issued token audiences valid until all users reconnect.

## Multi-Round-Trip Requests (MRTR)

Stateless `2026-07-28` replaces server-initiated back-channel requests with **Multi-Round-Trip Requests** (`SEP-2322`).

1. A client invokes `tools/call` (or another round-trip-capable method).
2. If the server needs user confirmation or missing inputs, it returns a response with `resultType: "input_required"`, an `inputRequests` map (such as `elicitation/create`), and an opaque `requestState` token.
3. The host collects the user's answer and retries the original JSON-RPC method with a fresh `id`, passing `inputResponses` and echoing `requestState` verbatim.
4. Protect `requestState` with AEAD encryption or HMAC integrity bound to the authenticated grant ID and a short expiration window so no client can forge or replay mid-flight state across replicas.

## Notifications and subscriptions

- **Request-scoped progress**: Clients opt in by placing `progressToken` in `params._meta`. A server may upgrade that single POST reply to `text/event-stream` and emit `notifications/progress` frames (`progress`, `total`, `message`) before the final JSON-RPC response, with zero session state.
- **Catalog and resource updates (`subscriptions/listen`)**: Replaces removed `resources/subscribe` and standalone GET streams. Clients issue a `subscriptions/listen` request declaring filters under `params.notifications` (`toolsListChanged`, `promptsListChanged`, `resourcesListChanged`, `resourceSubscriptions`). The server responds with an SSE stream starting with `notifications/subscriptions/acknowledged` and tags events with `_meta["io.modelcontextprotocol/subscriptionId"]`.

## Pre-connection discovery (SEP-2127 Server Cards)

Publish static metadata so clients and catalogs can inspect server identity and endpoints before connecting or authenticating.

- Host a **Server Card** (`application/json`) at `<endpoint>/server-card` (for example `/mcp/server-card`) containing `$schema` (`https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json`), reverse-DNS `name` (`com.example/app`), `version`, `description`, optional `title`, `websiteUrl`, `icons`, and `remotes`.
- Link the card from `/.well-known/ai-catalog.json` (`specVersion: "1.0"`, `entries` with `type: "application/mcp-server-card+json"` and `url` or inline `data`).
- Omit per-user or dynamic `tools`, `resources`, and `prompts` from the static Server Card. Keep those behind authenticated `server/discover` and `*/list`.

## Caching (SEP-2549)

Attach `ttlMs` and `cacheScope` (`"public"` or `"private"`) on `server/discover`, `*/list`, and `resources/read` responses so clients avoid redundant metadata round-trips. In Go SDK `v1.8.0+`, configure `ServerOptions.SetCacheable` (for example `300000` ms and `"public"` only when the output is identical across all grants). Always force `"private"` scope or `ttlMs: 0` for grant-specific lists, and configure CDN/proxy HTTP headers separately. [MCP caching](https://modelcontextprotocol.io/specification/2026-07-28/server/utilities/caching)

## Deprecated and removed features to avoid

Do not introduce or recommend these removed or deprecated mechanisms in new web apps or connector refactors.

| Legacy feature                                                       | Status (`2026-07-28` / `2026-01-26`) | Modern replacement                                                                                            |
| -------------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `initialize` + `notifications/initialized` as primary flow           | Removed from core                    | `server/discover` + per-request `params._meta` (keep stateless `2025-11-25` shim only if older hosts need it) |
| Protocol sessions, `Mcp-Session-Id`, standalone GET SSE, `DELETE`    | Removed                              | Stateless JSON POST (plus `subscriptions/listen` for live updates)                                            |
| Legacy HTTP+SSE transport (`GET /sse`)                               | Deprecated / removed                 | Single `/mcp` Streamable HTTP endpoint                                                                        |
| `ping`                                                               | Removed                              | HTTP health checks                                                                                            |
| `resources/subscribe` and `resources/unsubscribe`                    | Removed                              | `subscriptions/listen` with `resourceSubscriptions`                                                           |
| `tasks/result`, `tasks/list`, client per-request `task` parameter    | Dropped in GA Tasks                  | `io.modelcontextprotocol/tasks`: server-directed `tasks/get`, `tasks/update`, `tasks/cancel`                  |
| Server-to-client back-channel requests (`elicitation/create` push)   | Replaced on HTTP                     | Stateless MRTR (`resultType: "input_required"`, `requestState`, `inputResponses`)                             |
| Roots (`notifications/roots/list_changed`) and Sampling (`SEP-2577`) | Deprecated                           | Tool parameters / resource URIs and direct LLM API calls                                                      |
| Protocol Logging (`logging/setLevel`, `SEP-2577`)                    | Deprecated                           | `stderr` for local stdio and OpenTelemetry for remote servers                                                 |
| Dynamic Client Registration (`PR #2858`)                             | Deprecated                           | Client ID Metadata Documents (CIMD)                                                                           |
| Flat `_meta["ui/resourceUri"]`                                       | Deprecated (`2026-01-26`)            | Nested `_meta.ui.resourceUri` and `_meta.ui.visibility`                                                       |
| Monolithic `@modelcontextprotocol/sdk` v1.x                          | Legacy                               | Split v2 packages `@modelcontextprotocol/server` + `@modelcontextprotocol/client`                             |
| Unofficial `/.well-known/mcp.json`                                   | Non-standard                         | SEP-2127 Server Card (`<endpoint>/server-card`) + `/.well-known/ai-catalog.json`                              |
