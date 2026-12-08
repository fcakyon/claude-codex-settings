# Marketplace submission

Third-party directory submissions across ChatGPT, Claude, Antigravity, and the MCP Registry use official portals, forms, or registries rather than pull requests (`anthropics/claude-plugins-official` no longer monitors third-party PRs). Run `audit-remote-mcp.mjs --plugin-dir` before every upload (it checks OpenAI listing fields as `plugin-openai-listing` and `server.json` description limits as `plugin-sibling-manifests`), and run `audit-remote-mcp.mjs --url <endpoint> --token-env <VAR>` against a staging endpoint to verify cross-host schema portability (`live-tools-schema-portability`) and sanitized JSON-RPC `error` / `isError: true` error contracts (`live-tools-error-contract`).

| Ecosystem                        | Submission channel                                                                  | Artifact and verification                                                                                                                                                               |
| -------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **ChatGPT and Codex Directory**  | OpenAI Developer Platform Plugins dashboard (`https://platform.openai.com/plugins`) | ZIP with root `plugin.json` (`extensions.com.openai` interface, review, publication), `mcp.json`, `skills/`, and PNG icons under `assets/`                                              |
| **Claude Directory and Plugins** | Claude Directory portal (`https://claude.ai/directory/manage`)                      | Remote MCP endpoint + OAuth 2.1 + reviewer test account, or public GitHub repo validated with `claude plugin validate`                                                                  |
| **Antigravity Marketplace**      | Antigravity Marketplace partner intake form (`https://forms.gle/2EX5RFYPoJe1UgxR9`) | Public repo or bundle validated with `agy plugin validate --strict` and OAuth callbacks allowlisted for `antigravity.google/oauth-callback` and `antigravity.google.com/oauth/callback` |
| **Official MCP Registry**        | `mcp-publisher` CLI against `registry.modelcontextprotocol.io`                      | `server.json` with reverse-DNS `name` matching `<endpoint>/server-card` and domain or GitHub namespace proof                                                                            |

## Listing copy

- Lead with the outcome in the product's own voice, such as its homepage slogan, not a list of verbs. "Search, manage, save and schedule" reads like a generic utility.
- Write one tagline that fits `shortDescription` and one sentence that fits the `server.json` `description` limit. Reuse that sentence in every manifest `description` and keep `serverInfo.description` in the same voice.
- Make example prompts and bundled skills work for every audience the product serves, not one role. Keep them consistent with privacy answers such as the health data question.
- Give the public repo a README with a short product GIF, example prompts and an install table. Antigravity and GitHub visitors see it as the listing page.

## Multi-host layout rules

Follow these rules so one plugin directory validates across `agy plugin validate --strict`, `claude plugin validate`, and OpenAI ZIP packaging. The only expected strict warning is that Antigravity ignores the OpenAI `extensions` block in `mcp.json`:

1. **Agent Plugins 1.0.0 root manifest (`plugin.json`)**: Set `"$schema": "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json"`, lowercase kebab-case `name`, product `displayName` (never starting with `Antigravity`, `Gemini`, `Claude`, `Cursor`, or `ChatGPT`), semver `version`, `description`, bundled 1:1 square `logo` (such as `assets/logo.svg`), up to 3 `suggestedPrompts`, `author`, `homepage`, `repository`, `license`, `keywords`, and the full `extensions.com.openai` block from the [bundle template](dependencies-and-schemas.md#multi-host-plugin-marketplace-bundle). Omit root `mcpServers` and `skills` fields from `plugin.json` because Agent Plugins 1.0.0 discovers `mcp.json` and `skills/*/SKILL.md` automatically and strict validators warn on redundant keys.
2. **Remote MCP configs (`mcp.json` and `mcp_config.json`)**: Ship both `mcp.json` (`"$schema": "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json"`, `"type": "streamable-http"`, never `"type": "http"`, and each server's `extensions.com.openai.auth`) and `mcp_config.json` (`"serverUrl"`) without any plaintext `clientSecret`. Pre-register or allowlist both `https://antigravity.google/oauth-callback` (plus CIMD `https://antigravity.google/oauth/client-metadata.json`) and `https://antigravity.google.com/oauth/callback`.
3. **Claude and MCP Registry manifests**: Keep `.claude-plugin/plugin.json` pointing to `"mcpServers": "./mcp.json"` rather than shipping a duplicate root `.mcp.json` file (which warns under strict Antigravity validation), and include `server.json` in the same directory. Skip `gemini-extension.json`, since Antigravity CLI replaced Gemini CLI and imports old extensions with `agy plugin import gemini`.

## ChatGPT and Codex

Source: OpenAI "Upload and submit your plugin" guide.

**Account**

- Submit as an organization owner, or as a member with **Apps Management Write**.
- Complete individual or business verification first. The directory shows the name of the verified developer identity you pick.

**Package**

- Put the MCP server in the first ZIP. Adding an MCP server to an existing skills-only plugin is not supported.
- One MCP server can be connected per plugin.
- A ZIP with `apps`, `.app.json`, or lifecycle hooks cannot be submitted.
- If `extensions.com.openai` exists in root `plugin.json`, OpenAI ignores `.codex-plugin/plugin.json`. The two files are not merged.
- Keep `keywords` to 25 entries or fewer.
- Use `./`-prefixed icon paths. Icons are PNG, JPEG, WebP, or SVG, at most 5 MiB, square, and at least 48 by 48 pixels. Raster icons are at most 4096 pixels per side.

**Listing fields in `extensions.com.openai.interface`**

- `displayName` and `shortDescription`: at most 30 characters each.
- `longDescription`: at most 4000 characters. Describe tasks, intended users, and limits.
- `developerName` (at most 80 characters) and `category`.
- `websiteURL`, `supportURL`, `privacyPolicyURL`, and `termsOfServiceURL`: all four are required for MCP review and must be HTTPS. `homepage` and `author.url` do not fill them.
- `defaultPrompt`: at most 3 unique prompts of at most 128 characters, with no app @mentions.
- Include `logo` and `composerIcon`. Codex validation requires both, and the dashboard needs a primary icon before submission. `logoDark` and `composerIconDark` are optional.

**Reviewer materials**

- `review.test_cases`: exactly 5 positive and 3 negative cases. A positive case needs `description`, `prompt`, `tools_triggered`, and `expected_behavior`. A negative case needs `description` and `prompt`.
- To record the walkthrough in ChatGPT web, reuse the custom plugin for your endpoint. If you need to create one, open **Plugins** → **Add** → **Add custom MCP server**, enter the HTTPS MCP URL and authentication settings, then select **Create as a plugin**. [Connect and test your plugin](https://developers.openai.com/plugins/deploy/connect-chatgpt#add-the-mcp-server)
- Install the plugin, connect the reviewer test account if it requires sign-in, and select **Try in chat**. Record the review prompts and their results. Provide a reviewer-accessible video URL in **Review details** or include `review.demo_recording_url` in the ZIP.
- `publication.release_notes` and `publication.countries`.
- Never put `test_credentials` or `reviewer_instructions` in the ZIP. The upload rejects them. Enter reviewer access in the dashboard **Review details** form.
- The reviewer test account must work without MFA, email or SMS codes, magic links, or private-network access. Fill it with synthetic sample data.

**Auth and domain**

- The portal supports no auth, OAuth, and mixed access. It has no API-key flow.
- `mcp.json` must declare `"$schema": "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json"`. Without it OpenAI reads no MCP server. The platform upload fails with "Plugin-level test_cases require exactly one MCP server", and a ChatGPT web "Upload plugin archive" attaches no MCP app and shows a generic placeholder icon.
- Each server declares `extensions.com.openai.auth.type` (`none`, `oauth`, `mixed`). OAuth also needs `authorizationUrl` and `tokenUrl`, even when discovery supplies them, plus `client.mode` (`cimd`, `dcr`, or `provided` with a `clientId`). See the [bundle template](dependencies-and-schemas.md#multi-host-plugin-marketplace-bundle).
- Never put `clientSecret` or a token in `mcp.json`. Public submission rejects nonempty server `headers`.
- Host the exact token from the portal as plain text at `https://<host>/.well-known/openai-apps-challenge`. Return only the token, not JSON. Serve it from an env var route that returns 404 when unset, not a static file, so self-hosted copies never serve your token.

**Gotchas**

- "Upload new version" rejects a ZIP unless `plugin.json` `version` is bumped.
- Confirm the submission’s MCP connection in the OpenAI Plugins dashboard after domain verification.
- A ChatGPT custom MCP app cannot edit its URL or icon after creation, so get both right first.
- After publication, OpenAI scans the hosted MCP server daily. Tool changes need no new ZIP, and **Rescan** runs a scan on demand. Metadata and skill changes need a new ZIP. Changing the MCP URL of a published plugin needs OpenAI support.

## Claude Directory

**Before the first connect**

- Give every tool a `title` and the same `annotations.title`. The 7-step connector form captures the tool list at first connection. "Refresh tools list" or reconnecting does not update it, so fix titles, descriptions, and annotations before the first connect.
- Upload a custom icon. Without one, the listing falls back to the favicon of the parent domain.

**Form and policy**

- Provide a reviewer test account.
- Tool descriptions may reference sibling tools in the same server. The Software Directory Policy bans instructions that coerce calls to other servers' tools.
- The form asks about personal health data. Keep listing examples consistent with your answer.

**Auto-connect**

- After zero-click sign-in works for a second organization member, request a directory review for the **Auto-connect** badge. See [OAuth and security](oauth-and-security.md).

## Antigravity

- Submit through the partner intake form with a public repo or bundle.
- Run `agy plugin validate --strict`, fix every warning and follow the [multi-host layout rules](#multi-host-layout-rules).

## MCP Registry

- `server.json` uses the `https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json` schema.
- `description` is at most 100 characters. The auditor flags longer text.
- `name` is reverse-DNS (`com.example/app`) and matches the Server Card `name`. `version` matches `plugin.json`.
- Republishing needs a new `version`.
- Prove a `com.example/*` name with a DNS TXT record on `example.com` of the form `v=MCPv1; k=ed25519; p=<pubkey>`, then run `mcp-publisher login dns --domain example.com`.
