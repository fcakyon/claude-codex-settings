# Product workspaces, AI and knowledge

## Configuration

Discover existing resources before creating duplicates. Under `/v1`, list `/brands`, `/widgets` and `/bots` in the selected workspace. Patch their IDs, then read back the result. A new workspace creates defaults that can be renamed.

- `PATCH /brands/{id}`: name, color and locale. Upload `logo`, `help_center_logo` or `help_center_favicon` with multipart `file` to `PUT /brands/{id}/images/{kind}`.
- `PATCH /widgets/{id}`: `bot_id` and `settings`, including `allowed_origins`, `position`, `offset_x`, `offset_y`, `show_team`, theme and sound. `show_team: false` hides the teammate faces in the widget header. Keep exact production origins and remove local test origins after verification.
- `PUT /bots/{id}/image`: multipart `file`. `PATCH /bots/{id}` sets name, language and personality. Put product instructions under `personality.instructions` (at most 4,000 characters) and the default escalation line under `personality.handoff_message` (at most 300 characters). An empty bot language follows the customer.
- Keep a recognizable chat-bubble launcher. Use product logos inside the panel and for the bot. Custom widget `avatar` or `launcher` images use `PUT /widgets/{id}/images/{kind}` and `DELETE` to restore defaults.

Choose offsets against the actual mobile footer, cookie banner and main action. Avoid copying a desktop offset to every app. Use native translated greetings when possible. Test keyboard focus, contrast, light/dark mode, language switching and RTL layout.

### CLI settings updates

Inspect and update workspace, AI, brand, widget, and bot configuration directly through `opendesk`:

```sh
opendesk settings get all
opendesk settings get widget
opendesk settings set widget --patch '{"settings":{"show_team":false}}' --dry-run
opendesk settings set bot --patch '{"personality":{"handoff_message":"..."}}' --dry-run
opendesk settings set ai --patch '{"widget_max_replies":5}' --dry-run
```

## AI provider

Inspect `GET /ai/config` first. The instance provider (`AI_PROVIDER`: `openrouter`, `anthropic` or `openai`) and its `AI_MODEL` and `AI_FAST_MODEL` apply unless the workspace saves its own key. Verify the chosen model with a real playground response.

For workspace-specific credentials, `POST /ai/provider/test` tests a provider and `PUT /ai/provider` saves `{kind,api_key,model?,fast_model?}`, where `kind` is `openrouter`, `anthropic` or `openai` (`openai` also needs `base_url` and `model`). The key is tested first, and a failure is `422 provider_test_failed`. These routes return `404 ai_disabled` when the instance has no AI provider.

`PATCH /ai/settings` controls `model`, `fast_model`, `widget_model`, `widget_answers`, `widget_max_replies`, `widget_collect_email` and `reply_language`. For direct human handoff without collecting an email first, set `widget_collect_email:false`. Ticket summary language rules live with `POST /v1/tickets/{id}/ai/summary` in [operations.md](operations.md).

## Repository knowledge

Store public product facts, supported workflows and limits in `support/knowledge.txt`. Keep `support/instructions.txt` short and focused on product-specific facts, localized URLs and domain boundaries rather than duplicating generic AI tone or prompt-injection rules handled by OpenDesk's base prompt. Tell the bot to hand feedback, bug reports and requests it cannot resolve straight to `handoff_to_human` with one warm confirmation line, and never repeat a link the visitor already called limited or unhelpful.

When tuning prompts, triage rules, or Collab AI drafting rules, inspect ticket `Why?` activities (`ai_handoff`, `ai_skipped`) or Collab `ai_skips` and clear skipped mail conversations using the routes in [operations.md](operations.md).

`support/opendesk.json` supports an optional `handoffMessage` field synced to `personality.handoff_message`:

```json
{
  "url": "https://desk.example.com",
  "workspaceId": "workspace-id",
  "brandId": "brand-id",
  "widgetId": "widget-id",
  "botId": "bot-id",
  "widgetKey": "public-widget-key",
  "handoffMessage": "I've forwarded your request to our team, and a teammate will reply to you right here."
}
```

The bundled sync command uploads a content-hashed TXT source to `/ai/knowledge/files`, waits for `ready`, patches the bot instructions, then removes older sources bearing its `Repository knowledge ` prefix. Reserve that prefix for this publisher, with one publisher per workspace. Other knowledge sources are untouched. A failed indexing job keeps the previous source. Run only one sync at a time per workspace to avoid competing updates.

For automatic updates, install the sync script and workflow as [SKILL.md](../SKILL.md) describes. Give its `OPENDESK_API_KEY` at minimum `settings:read` and `settings:write`, plus ticket and KB scopes where operators manage chats through the CLI. Serialize per-workspace runs without cancelling in-flight uploads, keep runtime secrets out of container build arguments, and fail nonzero on sync errors. A tracked file or manual sync alone does not set up automatic updates.

Use `support/questions.json` entries with either a single `question` or a multi-turn `messages` array (`role`: `"visitor"` or `"agent"`):

```json
[
  {
    "id": "wrong-product",
    "question": "Can this app export invoices?",
    "expected": "Explain this product's scope without borrowing another product's features."
  },
  {
    "id": "known-link-limit",
    "messages": [{ "role": "visitor", "text": "I already tried the pricing page and it is limited. Expand it." }],
    "expected": "Handoff to team warmly without repeating the pricing link."
  }
]
```

Review each returned answer, `sources` and `handoff` against the rubric. Include real facts, unsupported pricing or live-data claims, several languages, private data, injection, UX feedback, and multi-turn escalations after a visitor dismisses a page or limit. Keep questions synthetic. The playground runs actual model calls with `{settings:{bot_id},messages}` at `/ai/agent/playground`, limited to 30 per user per minute.

## Website sources and help center

For public pages, create `/ai/knowledge` with `{kind:"website",name,website:{url,max_pages,include,exclude,recrawl:"weekly"}}`. Include/exclude entries are path prefixes. Inspect `/ai/knowledge/{id}` status and `/docs` results. Trigger a bounded manual refresh with `POST /ai/knowledge/{id}/sync`, respecting `409` when already syncing.

Weekly website recrawling is separate from Git repository sync. Keep login pages, account routes and customer material out. Curated repository facts should not contradict crawled pages. A public knowledge base uses `/kb/*` collections and published articles, distinct from private AI knowledge sources. Enable a help center only when its intended public content is ready.
