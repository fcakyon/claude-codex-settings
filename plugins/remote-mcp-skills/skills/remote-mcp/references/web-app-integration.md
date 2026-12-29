# Web app integration

Design new web apps and existing backends so `/mcp` is a native surface instead of an afterthought bolted onto REST endpoints.

## MCP-native web app architecture

Mount the remote MCP handler directly inside the application backend instead of proxying self-HTTP calls through browser-oriented REST controllers.

- **Shared domain core**: Call the same domain services, permission checks, validation schemas, and background job tables used by web routes and API handlers.
- **Stateless horizontal scaling**: Configure the `2026-07-28` stateless JSON handler so any Cloud Run, serverless worker, or container replica behind a plain load balancer can serve any request without sticky sessions.
- **Separate auth boundary**: Never accept ambient browser session cookies on `/mcp`. Require audience-bound OAuth 2.1 bearer tokens mapped to the same internal user, tenant, and RBAC checks.
- **Clean subpath mounting**: Keep `/mcp` on the app's canonical API or product origin alongside `/.well-known/oauth-protected-resource/mcp`, `<endpoint>/server-card`, and `/.well-known/ai-catalog.json`.

## Keep APIs and MCP in sync

Drift between REST, in-app chat or agent operations, and `/mcp` comes from duplicated side-effect code, so remove the duplicates instead of reviewing them.

- **One domain function per mutation**: It owns every side effect (audit history, derived projections, analytics or feedback logs, validation). HTTP routes, in-app agent ops, and MCP tools all call it, and route handlers hold no side-effect code of their own.
- **One internal tool registry**: Keep a single list of specs (name, JSON Schema, read-only flag, handler) and project an explicit allowlist of it onto `/mcp` through per-spec exposure fields (scope, title, destructive, idempotent, openWorld, confirm, view). Never hand-write a second copy of tool definitions for MCP, and never mirror REST 1:1.
- **One guard test**: Snapshot the exposed tool set (name, scope, readOnly, destructive, view) so a rename or flag change fails CI. Hosts often cache `tools/list` for minutes, so an unreviewed change strands connected clients.
- **Honest, portable input schemas**: Mark only truly required fields as required, and make write handlers treat absent keys as unchanged. A schema with every field required makes schema-following clients send empty strings that wipe stored values. Keep root `inputSchema` as an `object`, never set `additionalProperties: true` or schema-valued `additionalProperties` (use `additionalProperties: false` or omit it cleanly where legacy Gemini clients object), type every property and nested object/array `items`, use non-empty string-only `enum`s without `""`, and avoid `$ref`, `$defs`, `oneOf`/`anyOf`/`allOf`, `const`, and union type arrays so OpenAI, Claude, Antigravity, and Gemini all accept the catalog.

## Workflow-oriented tool design

Never expose database tables or REST CRUD endpoints 1:1 as MCP tools. Agents pick tools non-deterministically and pay a context tax for every tool definition.

- **Merge CRUD into outcomes**: Combine fine-grained endpoints (such as separate list, filter, and detail calls) into one workflow tool with sensible defaults and optional filters (`status`, `query`, `cursor`, `limit`).
- **Namespace every tool**: Use `<app>_<verb>_<object>` (such as `acme_search_invoices` or `acme_approve_payout`) so generic names never collide when a host connects multiple servers.
- **Budget the catalog**: Aim for 20 to 30 focused tools or fewer and keep serialized `tools/list` output under 32 KB. Move rarely used administrative edges into focused workflows or web settings.
- **Return domain context, not bare IDs**: Include human-readable titles, names, states, and timestamps alongside opaque record IDs in `structuredContent` and a short `content` summary so the model does not burn round-trips resolving IDs.
- **Treat schemas as prompts**: Write concrete descriptions stating what the tool does, when to use it, and when to choose a sibling tool instead. Type every field strictly, constrain finite values with `enum`, and include format examples (`YYYY-MM-DD`).
- **Budget every read result**: Hosts carry a result twice, as `structuredContent` and as escaped JSON text, so keep the structured JSON near 40% of the 100,000 character cap and measure the whole `CallToolResult`, not the handler output.
  - Project rows to an allowlist of client-facing fields and leave the full record to a detail tool. Store records carry traces, owner IDs, telemetry and related records with unbounded arrays, such as a user record holding every historical device ID, which can crowd a page down to one row.
  - Guard every list and read tool with a shrink-to-fit loop that cuts in a stated order: pageable lists first down to a floor, then secondary lists, then long text, and the records the user acts on last. Never fail with "too large". A trimmed page returns `has_more` or a cursor the data owner computed, reading the page again at a smaller limit when only the owner knows the sort key.
  - Later pages carry only the paged list, the totals and the paging fields ([MCP Apps UI](mcp-apps-ui.md#bridge-lifecycle-and-webmcp-interoperability)), and every page returns only the reference data its rows use, never a workspace-wide list. Test with production-shaped fixtures over a real MCP session, since a too-large result returns in-band as `isError` and rarely reaches server logs.
- **Return self-correcting errors**: When arguments fail validation or business rules, return `isError: true` with plain guidance explaining what failed and what valid input looks like. Never leak stack traces, SQL text, or raw HTTP status jargon.

### Pagination checks

With a token, the audit samples up to six read-only, closed-world tools without required inputs or views. It follows up to four pages when one list has an unambiguous cursor, offset or page token. It checks for repeated IDs, stalled continuations, oversized results and failed calls. A sample cannot prove that every row arrived. Use a stable test dataset for that.

Pass `--page-cases cases.json` alongside `--url` and `--token-env` for up to six explicit checks. Explicit checks also require a read-only, closed-world tool without a view, but can supply required arguments. Each selects a top-level collection and follows its own continuation for at most 20 pages. For example, seed a project with three tasks, then save this JSON locally.

```json
[
  {
    "tool": "acme_read_project",
    "args": { "project_id": "demo", "limit": 2 },
    "items": "tasks",
    "input": "task_offset",
    "next": "next_task_offset",
    "expectedIds": ["a", "b", "c"]
  }
]
```

Use a separate case for each independently paged collection. The audit keeps the original arguments and sends the returned field named by `next` as `input`. Set `id` for a row key other than `id`. Omit `expectedIds` to check progress without asserting membership. Seed enough data to force a page cut by size as well as by count. Automatic findings warn. A broken explicit case fails the high severity check. Do not include credentials or real customer data.

## Choosing November 2026 MCP primitives

Map each product capability to the right MCP primitive during design instead of stuffing everything into synchronous tool text.

| Product need                              | Recommended primitive                                                    | Why                                                                          |
| ----------------------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| Fast read or bounded mutation             | Synchronous `tools/call`                                                 | Returns typed `structuredContent` plus concise text in one POST              |
| Multi-step domain playbooks and rules     | **Skills over MCP** (`io.modelcontextprotocol/skills`)                   | Keeps `instructions` tiny and loads `SKILL.md` only when relevant            |
| Exports, builds, imports, batch runs      | **Tasks** (`io.modelcontextprotocol/tasks`)                              | Returns a durable handle backed by the app's job table instead of timing out |
| Destructive confirmation or cost approval | **Elicitation** (`mode: "form"` or `"url"`)                              | Pauses safely via MRTR without guessing or leaking secrets through chat      |
| Multi-stage call feedback                 | POST-scoped `notifications/progress`                                     | Streams step counts over one POST SSE stream when `progressToken` is sent    |
| Live catalog or record change feed        | `subscriptions/listen`                                                   | Pushes `list_changed` and resource change events over one opt-in stream      |
| Rich visual review, filters, or editing   | **MCP Apps** (`ui://` + `_meta.ui.resourceUri`)                          | Renders an inline view without inflating model context with raw UI markup    |
| PDFs, media, spreadsheets, archives       | Grant-scoped signed HTTPS links or draft `io.modelcontextprotocol/files` | Keeps binary bytes out of JSON-RPC bodies and token windows                  |

## Remote MCP vs browser WebMCP

Web apps can expose tools to backend chat connectors via `/mcp`, to browser-embedded agents via **WebMCP** (`navigator.modelContext` / `document.modelContext`), or bridge both.

| Dimension                       | Remote MCP (`/mcp`)                                    | Browser WebMCP (`document.modelContext`)                            |
| ------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------- |
| Execution environment           | Backend server over HTTPS                              | Active browser tab inside the user's DOM session                    |
| Auth model                      | OAuth 2.1 bearer tokens + RFC 8707                     | Existing authenticated browser session                              |
| Best fit                        | Cross-host connectors, cloud automation, heavy queries | In-page navigation, live form fills, replacing brittle DOM scraping |
| Headless / offline availability | Always available without an open tab                   | Active only while the web page is open                              |

When building interactive MCP App widgets that also run in WebMCP-capable browsers, `@modelcontextprotocol/ext-apps` `2.1.0` bridges `App.registerTool()` and `document.modelContext` automatically. For both surfaces, register the full tool set atomically (no partial workflows), put explicit confirmation boundaries before irreversible commits, and resolve success only after persisted application state matches the returned output.

## Governance, safety, and tool evaluations

- **Sanitize untrusted inputs and outputs**: Mark fetched third-party text (emails, tickets, web pages) as untrusted data inside server instructions, validate URLs and IDs against the authenticated grant, and add prompt-injection filtering (such as Model Armor or allowlist checks) before running privileged side effects.
- **Enforce egress and size caps**: Bound page sizes server-side and keep total serialized tool results well below 100,000 characters so chat hosts render views and structured responses reliably.
- **Run tool evaluations on real prompts**: Maintain a small fixture suite testing realistic user asks against a disposable `/mcp` endpoint. Track whether an agent picks the intended tool, passes valid schema arguments on the first try, recovers from `isError: true`, passes static `audit-remote-mcp.mjs` checks on repo/widget/skill artifacts, and passes live `qa.mcp` journeys (`qa` plugin) before every release.
