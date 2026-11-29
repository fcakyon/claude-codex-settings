# Chats, messages and API access

Read the deployed server's `contracts/api.md` and `contracts/agent.md` when an operation is not covered here. Upstream: [OpenDesk contracts](https://github.com/useopendesk/opendesk/tree/main/contracts). Match the deployed commit because endpoint and scope support can change.

## OpenDesk CLI

`scripts/opendesk.mjs` (installed on `PATH` as `opendesk` via `~/.local/bin/opendesk` on both `fca-m5max` and `akyon-server`) wraps OpenDesk REST workflows with automatic config discovery (`support/opendesk.json` from `cwd`, `--root <dir>`, or `--app <name>` under `~/dev/<name>`), `.env` loading, secret redaction, HTML paragraph formatting for `--text`, idempotency keys on `reply`/`note`, and `--dry-run` on mutations.

- Inspect workspace and scopes: `opendesk status --app muvisafe [--json]`
- List recent chat/all tickets: `opendesk chats --app muvisafe --limit 20 [--all] [--status open] [--q "..."]`
- Read full conversation and `Why?` AI activities: `opendesk chat <ticketId> --app muvisafe [--no-activities] [--raw]`
- Cross-address tickets and reports: `opendesk customer-tickets <ticketId>`, `opendesk reports [overview|agents]`
- Respond or triage tickets:
  - Stage an unsent team draft: `opendesk draft <ticketId> --text "..." [--dry-run]`
  - Add an internal team note: `opendesk note <ticketId> --text "..." [--status pending] [--dry-run]`
  - Send a customer reply: `opendesk reply <ticketId> --text "..." [--status solved] [--cc a@b.com] [--dry-run]` (or `--html` / `--file` / `--stdin`)
  - Update status, priority, severity, subject or tags: `opendesk ticket-update <ticketId> --status solved --add-tags triaged [--dry-run]`
- Read and patch workspace/AI/brand/widget/bot settings:
  - `opendesk settings get [workspace|ai|brand|widget|bot|knowledge|all]`
  - `opendesk settings set <workspace|ai|brand|widget|bot> --patch '{"...":...}' [--dry-run]`
- Knowledge sync and generic endpoints: `opendesk sync [--test]` and `opendesk api <METHOD> /v1/... [--body JSON] [--dry-run]`

Install `opendesk` anywhere with a tiny executable shim in `~/.local/bin/opendesk` pointing `exec node /path/to/plugins/reusable-app-components/skills/opendesk-support/scripts/opendesk.mjs "$@"`.

## REST

Management requests use `Authorization: Bearer <workspace API key>` and `OD-Workspace: <workspace ID>`. API keys are already workspace-bound. Keep one key per product and only grant the required scopes. Widget public keys and visitor tokens cannot administer the workspace.

Use a secret-aware client that reads the app's ignored `.env` or an environment variable. Do not print authorization headers, interpolate secret values into shell commands, or log full raw responses by default. Retrieve only the requested workspace and conversations.

| Task                             | Method and path                                                         | Role, scope and request                                                                      |
| -------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Recent chat tickets              | `GET /v1/tickets?channel=chat&sort=last_message_at&order=desc&limit=20` | `tickets:read` (also `whatsapp`, `team_members=true`, `q=`)                                  |
| Ticket details                   | `GET /v1/tickets/{id}`                                                  | `tickets:read`                                                                               |
| Cross-address ticket history     | `GET /v1/tickets/{id}/customer-tickets`                                 | `tickets:read` (`contacts:read` also required for API keys)                                  |
| Messages                         | `GET /v1/tickets/{id}/messages`                                         | `tickets:read`, ascending order                                                              |
| Customer reply                   | `POST /v1/tickets/{id}/messages`                                        | `tickets:write`, `{kind:"reply",body_html:"<p>Approved response</p>"}` (`cc?` for Reply all) |
| Internal note                    | Same message endpoint                                                   | `tickets:write`, `kind:"note"`                                                               |
| Shared ticket draft              | `PUT /v1/tickets/{id}/draft`                                            | `tickets:write`, `{body_html:"<p>Draft response</p>"}`                                       |
| Status or assignment             | `PATCH /v1/tickets/{id}`                                                | `tickets:write`, only the intended changed fields                                            |
| Localized AI summary             | `POST /v1/tickets/{id}/ai/summary`                                      | `agent` (`tickets:read`), `{language?: "<BCP 47>"}`                                          |
| Attachment stream                | `GET /v1/attachments/{id}?stream=1`                                     | member (`tickets:read`, `wiki:read`, `kb:read`, or `changelog:read`)                         |
| Ticket panel lookup              | `GET /v1/tickets/{id}/panels/{panelId}`                                 | `viewer` (`tickets:read`), `?refresh=true&locale=en`                                         |
| Ticket panel action              | `POST /v1/tickets/{id}/panels/{panelId}/actions`                        | signed-in `agent` (`tickets:write`, API keys `403`), `{action, inputs?, locale?}`            |
| Bulk customer message & preview  | `POST /v1/contacts/message`, `.../preview`                              | signed-in `agent` (`tickets:write` / `contacts:read`, API keys `403`)                        |
| CSV contacts import / export     | `POST /v1/contacts/imports`, `/v1/contacts/export`                      | `agent` (`contacts:write` / `contacts:read`)                                                 |
| Reports                          | `GET /v1/reports/overview`, `/v1/reports/agents`                        | `tickets:read` (`settings:read` for `online_minutes`)                                        |
| WhatsApp state and template send | `GET /v1/tickets/{id}/whatsapp`, `POST .../whatsapp-template`           | `viewer` (`tickets:read`) / `agent` (`tickets:write`)                                        |
| AI settings and bots             | `/v1/ai/settings`, `/v1/bots/{id}`                                      | `settings:read` or `settings:write`                                                          |
| Knowledge sources                | `/v1/ai/knowledge`                                                      | `settings:read` or `settings:write`                                                          |
| Clear Collab AI queue skips      | `POST /v1/collab/ai-queue/skips/clear`                                  | AI API key (`collab:draft`), `{account_id?, reason?}`                                        |

Lists normally return `{data,next_cursor}`. Follow the cursor only as far as the requested range requires. Ticket reads can include private internal notes. Summarize relevant details rather than exporting unrelated customer content.

Before sending, re-read the intended ticket and check workspace, recipient, channel and latest message. An internal note and a public reply have different audiences. For an authorized POST, use a unique `Idempotency-Key` for that logical operation, reused with the same route and body on retry. Keys last 24 hours. After an ambiguous failure, inspect the thread before sending again. Do not blindly retry a customer-visible action.

For events, use signed webhooks such as `message.created` and `ticket.created`. Verify the deployed webhook signature contract, deduplicate event IDs, and enqueue work rather than sending duplicate replies from webhook retries.

## Actionable HTTP ticket panels

HTTP ticket panels (`contracts/integrations.md`) fetch context beside a ticket and can expose action buttons for account, billing, or plan updates.

- OpenDesk signs `POST <url>` requests with `OD-Panel-Id`, `OD-Signature: t=<unix>,v1=<hex>` (HMAC-SHA256 over `"<t>.<body>"` using the panel secret), `OD-Panel-Event` (`lookup` or `action`), and `OD-Request-Id` on actions so callbacks can deduplicate retries.
- Return version 2 `blocks` (`card`, `fields`, `list`, `note`, and `actions` with up to 4 buttons). Each action supports `id`, `label`, `tone` (`neutral` or `danger`), `confirm` (up to 200 characters), and up to 4 `inputs` (`text`, `textarea`, or `select`).
- Button presses check the panel's current answer (`409 action_unavailable`), enforce a 10 s timeout, drop cached lookups, and log `panel_action` and `ticket_panel.action` without storing submitted field values.
- Return JSON `{ message?, tone?, blocks? }` on `2xx`. `400`, `409`, and `422` show your `message` as a danger failure, while `401` and `403` mark the panel `error`.

## AI diagnostics and ticket workflows

- **AI `Why?` diagnostics**: `ai_handoff` activities record `data.rule` (`agent`, `visitor_request`, `reply_limit`, `needs_human`), team-only `data.reason` (the model's text to `handoff_to_human`, never sent to customers), `data.bot`, and `data.bot_id`. `ai_skipped` activities explain intentional silence with `data.reason` (`contact_limit` at 5/hr on email, `monthly_cap`, or `no_balance`). Auto-triage decisions in `custom.ai_decisions` include confidence and threshold, and unapplied `custom.ai_suggestions` carry `reason` (`below_threshold`, `field_off`, or `not_on_team`).
- **Localized AI summaries**: ticket summary requests write `summary` and `key_points` in the requested BCP 47 `language` (falling back to workspace `settings.locale`, then English), while automatic `ai.summarize` sends no `language` and uses `settings.locale` then English.
- **Copy as AI agent prompt**: the web app copies a single message, a ticket (including internal notes and internal side threads), or a Collab Mail thread as plain Markdown with attachment names and sizes without exposing signed URLs.
- **Cross-address history and search**: `customer-tickets` returns read-only visible tickets across primary, extra (`emails`), and chat `custom.widget_email` addresses without merging contacts. `GET /v1/tickets?q=`, `/v1/search`, and `/v1/ai/search` index and prioritize `From`, `To`, `Cc`, and contact addresses, and closed-ticket follow-ups link `custom.previous_ticket_id`.
- **Inbound auth and Reply all**: inbound messages expose `to`, `cc`, `reply_address` (same-org `Reply-To`), and `auth_failed`. DMARC trusts Microsoft `compauth=pass` and full trusted `arc=pass` chains (every ARC sealer trusted, instance 1 `dmarc=pass` matching `From`). Reply all adds non-workspace recipients excluding forwarding addresses and skips mail with `auth_failed`.
- **Collab snooze**: on shared accounts with `handling_enabled` on, `POST /v1/collab/threads/actions` (`action: "snooze", until`) and Send and snooze (`?snooze_until=<RFC3339>` on `POST /v1/collab/messages` or `POST /v1/collab/drafts/{id}/send`) snooze conversations until incoming mail from someone else arrives or the timer wakes.
- **Attachment stream**: `?stream=1` always streams attachment bytes directly from the API (used by the web lightbox for image, PDF, and text previews via `fetch` without cross-origin redirects).

## Bulk messaging, CSV contacts, and reports

- **Bulk customer messaging**: `POST /v1/contacts/message/preview` counts reachable recipients vs skipped (`no_email`, `blocked`). `POST /v1/contacts/message` (`{ids | query, mailbox_id, subject, body_html, label, status?}`, `1..100` explicit `ids` or a `query` matching up to 1000 contacts, 10 sends per 24 hours, 1 active per workspace) creates an isolated ticket per contact tagged with a shared `label` (default status `solved` without CSAT or `required_on_solve`). Monitor or cancel with `GET /v1/contact-messages`, `GET /v1/contact-messages/{id}`, and `POST /v1/contact-messages/{id}/cancel`.
- **CSV contact import and export**: separate from ticket history imports (`/v1/imports`), `/v1/contacts/import/upload` and the contacts import/export routes map CSV/TSV columns (`match_on`: `email` or `external_id`, `on_match`: `skip`, `fill`, or `overwrite`, up to 2 active jobs) and export up to 1000 `ids` or 50,000 `query` matches as UTF-8 BOM CSV with formula escaping that re-imports cleanly.
- **Reports filtering**: both report endpoints accept `team_id` (including `none`), `brand_id`, `mailbox_id` (including `none`), and `assignee_id` (non-admin members restricted to themselves). When workspace `settings.reports_team_members` is true and a specific `team_id` is given, `overview` also counts tickets assigned to that team's leads and members (matching `GET /v1/tickets?team_id=...&team_members=true`) and limits `by_agent` to them, whereas `agents` returns only those leads and members' rows with their full (unfiltered-by-team) ticket figures.

## WhatsApp Cloud API

WhatsApp runs as ticket channel `"whatsapp"` via Meta's Cloud API (`contracts/whatsapp.md`), separate from support channels and MCP integrations.

- Viewers (`settings:read`) can read `/v1/whatsapp/connections` and `/v1/whatsapp/templates`, while admin users (not API keys) manage connections (connect, patch, `test`, `subscribe`, delete) and `POST /v1/whatsapp/templates/sync`.
- Public Meta webhooks hit `/v1/whatsapp/hooks/{connection}` (GET verify handshake plus `X-Hub-Signature-256` HMAC-SHA256 verification on POST).
- Ticket state exposes `window_open` and `window_closes_at`. Free-form replies (`POST /v1/tickets/{id}/messages`, text up to 4096 chars or 1 file with caption up to 1024 chars, except audio which takes no caption) work only within the 24-hour customer window (`422 whatsapp_window_closed`). Send Meta-approved templates anytime via the template endpoint. Outbound `delivery_meta` tracks `provider_status` (`sent`, `delivered`, `read`, `failed`).

## MCP

Connect the operator's MCP client to `https://<instance>/mcp` using Streamable HTTP and a workspace-scoped bearer API key or the server's OAuth flow. Keep authentication in the client's secret storage, not tracked configuration. The server is stateless and does not issue `Mcp-Session-Id`. GET and DELETE return 405 by design.

Initialize the connection and call `tools/list` to discover tools allowed by the key. Useful tools include:

- `search_tickets` and `get_ticket` for conversation inspection, requiring `tickets:read`.
- `draft_reply` for an unsent shared draft, `reply_to_ticket` for a public reply, and `add_note` for an internal note, requiring `tickets:write`.
- `update_ticket` for authorized status, assignment and labels.
- `search_knowledge` and `create_kb_draft` for the knowledge base.

MCP reply tools take Markdown `body`. The REST message endpoint takes `body_html`. Discover schemas rather than passing one format to both.

This operator connection is different from `/v1/ai/mcp-servers`, which gives tools to the customer-facing bot. Do not attach the operator's helpdesk administration key or personal connectors to that bot. Enable only intended business tools with the appropriate read, confirmation and verified-visitor policies.

## Existing Akyon Labs deployment

The instance is `https://desk.akyonlabs.com`. MuviSafe (`01a1baf0-d692-7d66-bd91-b0627c9331b6`), Fast & Rational (`01a1baf0-d1b0-7a8e-8e23-b1d617c28a9f`) and My AI Patient (`01a1baf0-d501-7672-9383-2e1149f8c79b`) each keep current public IDs in their own `support/opendesk.json`, and credentials in their own ignored `.env` on both `fca-m5max` and `akyon-server` (`akyon-linux-5090`). The shared `Akyon Labs` workspace has no API key configured.

Each product repo's `OPENDESK_API_KEY` grants `tickets:read`, `tickets:write`, `contacts:read`, `kb:read`, `kb:write`, `settings:read` and `settings:write`, while web app runtime containers on OpenShip receive only `OPENDESK_WIDGET_SECRET` for `/[lang]/support/identity` (`OPENDESK_API_KEY` stays in local gitignored `.env` and CI workflow secrets). Read `.env` files by field or run `opendesk status --app <muvisafe|fastrational|myaipatient>` rather than dumping the environment.
