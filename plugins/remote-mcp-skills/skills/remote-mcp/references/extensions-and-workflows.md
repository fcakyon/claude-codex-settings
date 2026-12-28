# Extensions and workflows

Use November 2026 MCP extensions so agents learn workflows on demand, run slow operations safely in the background, ask users before risky mutations, and move files without filling the context window.

Official SDKs may not ship the Skills or Tasks extensions yet, so verify SDK support before planning either.

## Skills over MCP (`io.modelcontextprotocol/skills`, Public Beta)

Skills over MCP (`SEP-2640`) lets a remote server distribute operational playbooks (`SKILL.md` plus optional reference files) alongside tools so hosts load multi-step guidance only when a task needs it.

- **Capability advertisement**: Declare `"resources": {}` alongside `"extensions": { "io.modelcontextprotocol/skills": { "directoryRead": true } }` in discovery capabilities (omit `directoryRead` if files are flat).
- **Discovery methods**:
  - `skills/list`: Returns paginated lightweight `Skill` objects (`uri`, `frontmatter` with `name` and `description`, `resources` array with `uri`, `size`, and `sha256:` `digest`, or `"dynamic"` when generated dynamically).
  - `skills/get`: Returns a single skill descriptor by `uri`.
- **Content loading**: Hosts read `skill://<name>/SKILL.md` via standard `resources/read` and list directory entries via `resources/directory/read` when `directoryRead: true`.
- **Keep skills lean and safe**: Put only operational guidance and tool-chaining order in `SKILL.md`, keep static digests accurate so verification passes, and never assume reading a skill grants elevated authorization.

## Tasks (`io.modelcontextprotocol/tasks`, GA)

The GA Tasks extension (`SEP-2663`) handles long-running jobs cleanly across stateless replicas. Unlike the dropped 2025-11-25 experimental draft, **the server decides per request** whether to return an immediate result or a task handle.

- **Negotiation**: Clients advertise `"io.modelcontextprotocol/tasks": {}` under `params._meta["io.modelcontextprotocol/clientCapabilities"].extensions`. Tools can also publish `execution.taskSupport` (`"optional"`, `"required"`, or `"forbidden"`).
- **Task creation**: Return `resultType: "task"` with `taskId`, `status: "working"`, `createdAt`, `lastUpdatedAt`, `ttlMs`, `pollIntervalMs`, and an optional `statusMessage`.
- **Lifecycle methods**:
  - `tasks/get`: Client polls for status (`working`, `input_required`, `completed`, `failed`, `cancelled`). When `completed`, return `resultType: "complete"` with the full tool payload (`content`, `structuredContent`, `isError: true` for tool-level errors) inline inside `tasks/get`. When `failed`, return a protocol/JSON-RPC `error`. Never implement deprecated `tasks/result` or `tasks/list`.
  - `tasks/update`: Client submits `inputResponses` when a running task enters `input_required`.
  - `tasks/cancel`: Cooperative cancellation signal acknowledging intent to stop work.
- **Stateless persistence and ownership**: Store task rows in the web app's durable database or queue, enforce `pollIntervalMs` minimums, and bind every `taskId` lookup, update, and cancel call strictly to the authenticated user/tenant from the bearer token. Return a clean JSON-RPC invalid-params or not-found error on unknown or cross-tenant IDs, never an HTTP 500 stack trace.

## Elicitation (GA)

Elicitation lets tools pause cleanly for confirmations, cost approvals, or missing parameters instead of failing or forcing the model to guess.

- **Transport path**: Under `2026-07-28`, run elicitation through stateless MRTR (`resultType: "input_required"` + `inputRequests` containing `elicitation/create` + `requestState`) or via a task in `input_required` status resolved through `tasks/update`.
- **Form mode (`mode: "form"`)**: Send a clear human-readable `message` and a flat `requestedSchema` object containing primitive fields (`string`, `number`, `boolean`, `enum`) for confirmations, typed repo/project names before deletion, or missing choices.
- **Resolve authoritative confirmation context server-side**: Before returning a form confirmation prompt for an ID-based tool, look up the owned record on the server (failing fast on missing, cross-tenant, or policy-restricted IDs), never trust model-supplied label arguments over stored data, and write the resolved summary (such as item text, record type, dates, or recipients) into `message`, and into the confirm field `description` if it has one, rather than repeating a generic `"Confirm"` or a static tool title (`repo-elicitation-confirm-context`).
- **Make the confirmation answerable by an approval card**: Ask with one required single-choice field (`{ "type": "string", "enum": ["approve"] }`) and run the tool only for `accept` with that value. Clients that show only Approve and Decline (AlCode) fill it in, but cancel a required checkbox, text box or a choice named otherwise, such as `confirm` or `yes`, without showing a prompt. Never send a form without fields, because Codex in full access accepts it without asking anyone (`repo-elicitation-confirm-approvable`). A typed confirmation is a deliberate extra step that such clients cannot complete.
- **URL mode (`mode: "url"`)**: Redirect users out-of-band to an HTTPS app route for billing checkout, payment confirmation, API keys, or third-party OAuth so sensitive credentials never pass through the chat host or LLM context.
- **Fallback when the client cannot elicit**: Elicit through MRTR only when the client negotiated `2026-07-28` AND advertises the elicitation capability. Otherwise run the tool directly and rely on host tool approval plus `destructiveHint`, and return URL-mode targets (such as an OAuth connect link) in the result text.
- **Bind `requestState`**: Use an HMAC over user, grant, tool, and canonical arguments with a short expiry, and reject a retry whose arguments differ.
- **Handle every user action**: Support `"accept"`, `"decline"`, and `"cancel"` in `inputResponses`, returning a clear non-mutating result if the user declines or cancels.

## File uploads and downloads (`io.modelcontextprotocol/files`, Experimental Draft)

For PDFs, spreadsheets, images, and media, avoid stuffing large base64 payloads into JSON-RPC bodies or model context.

- **Experimental draft extension**: `io.modelcontextprotocol/files` defines `maxInlineBytes` for small inline payloads, an `upload_required` / `UploadTarget` handshake so clients `PUT` large binaries directly to object storage, and `DownloadTarget` entries in result `_meta` for direct HTTPS `GET` downloads.
- **Practical web app guidance today**: Until every target host ships `io.modelcontextprotocol/files`, treat it as experimental and verify host support explicitly. When a host does not advertise `io.modelcontextprotocol/files`, issue short-lived grant-scoped signed upload/download URLs (`Upload`/`Download` or view media links) and keep signed URLs and raw file bytes out of logs and model-visible text.
