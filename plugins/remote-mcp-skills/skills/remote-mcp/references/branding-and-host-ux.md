# Branding and host UX

Set `serverInfo.name` to a stable machine identifier and `title` to the product name. Give it a one-sentence `description`, a semver `version`, and a public HTTPS `websiteUrl`. Serve `icons` with explicit `src`, `mimeType`, and `sizes` (PNGs at 180, 192, and 512 pixels plus an SVG with size `any`) from unauthenticated image URLs that never fall back to an HTML SPA shell, and keep a root favicon as fallback. [MCP server discovery](https://modelcontextprotocol.io/specification/2026-07-28/server/discover)

Keep the Server Card (`<endpoint>/server-card`) identity fields (`title`, `version`, `description`, `websiteUrl`, `icons`) consistent with `server/discover` while using reverse-DNS format (`com.example/app`) for the Server Card's `name`.

Keep the first paragraph of `instructions` at or below 512 characters and make it stand on its own: state what the connector does and which workflow tool to try first. Move multi-step playbooks into **Skills over MCP** (`io.modelcontextprotocol/skills`, appearing in Claude Code menus as `server:skill`) instead of bloating `instructions`.

## Profile, annotations, and security schemes

- Expose one authenticated read-only `whoami` (or equivalent) tool with an empty input object, an `outputSchema`, and `_meta["openai/profile"] = true`. Return a stable opaque profile ID in `structuredContent.id` with optional display `name`, `email`, or `nickname`, plus the same JSON in a text content block for older clients. Verify with two distinct test accounts and confirm reconnecting the same account returns the identical ID. [OpenAI profile tool requirements](https://developers.openai.com/plugins/build/auth)
- Give every tool a human-readable `title`, a clear description (> 8 words covering purpose, alternatives, and input examples), and accurate `readOnlyHint`, `destructiveHint`, `idempotentHint`, and `openWorldHint` annotations. Never mark a tool both `readOnlyHint: true` and `destructiveHint: true`.
- Publish `securitySchemes` on tools when hosts read them, and always enforce scopes server-side inside every tool handler. [MCP tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools)

## Host compatibility checks

Verify these deployment behaviors on your target chat hosts.

| Symptom                                                                 | Check                                                                                                                                                                    |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| ChatGPT lists a custom developer-mode connector under `Category: Other` | Custom categories are host-assigned. Test MCP title and description updates independently.                                                                               |
| ChatGPT connector editor lacks an icon edit control after creation      | Verify icon URLs and MIME types before initial registration, then test edits against a fresh connection without breaking user installs.                                  |
| Claude falls back to plain text and hides an MCP App view               | Check serialized tool output size (deployments can degrade near 150,000 chars). Keep payloads under 100,000 chars and verify `resources/read` and `_meta.ui` separately. |
| Claude displays the site favicon instead of `serverInfo.icons`          | Verify unauthenticated `HTTP 200` and exact `image/*` MIME types on every icon URL and keep the root favicon reachable.                                                  |
| Claude auto-connect fails with `invalid_grant` or falls back to OAuth   | Confirm ASM `jwt-bearer`/CIMD metadata, then verify the ID-JAG checks and workspace membership in [OAuth and security](oauth-and-security.md).                           |
| Client rejects or hangs on tool response                                | Verify stateless JSON (`no Mcp-Session-Id`), clean `isError: true` format, and `taskSupport` / MRTR capability detection before emitting extensions.                     |

Capture host name, build, protocol revision, and serialized response size when diagnosing host issues. [Claude custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)

## Enterprise auto-connect host support

- **Claude Team and Enterprise**: Supports corporate IdPs and Claude-issued assertions under `SEP-990`, plus Express Admin Setup (`ema_issuer:manage`). After verifying zero-click sign-in with a second organization member, request a directory review to display the **Auto-connect** badge.
- **VS Code and GitHub Copilot**: Support IdP-managed `SEP-990` flows (such as Microsoft Entra ID), without a host-issued issuer or `ema_issuer:manage`.
- **ChatGPT and Gemini**: Neither natively supports `SEP-990` auto-connect yet. ChatGPT relies on interactive OAuth (`https://chatgpt.com/connector_platform_oauth_redirect` with RFC 9207 `iss` validation) and workspace admin RBAC controls.

## Public marketplace packaging and submission

Third-party directory submissions across ChatGPT, Claude, Antigravity, Gemini CLI, and the MCP Registry use official portals, forms, or registries rather than pull requests (`anthropics/claude-plugins-official` no longer monitors third-party PRs).

| Ecosystem                        | Submission channel                                                                     | Artifact and verification                                                                                                                                                               |
| -------------------------------- | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **ChatGPT and Codex Directory**  | OpenAI Developer Platform Plugins Dashboard (`https://platform.openai.com`) ZIP upload | Archive containing root `plugin.json` (with `extensions.com.openai.interface`), `mcp.json`, `skills/`, and `assets/logo.svg`                                                            |
| **Claude Directory and Plugins** | Claude Directory portal (`https://claude.ai/directory/manage`)                         | Remote MCP endpoint + OAuth 2.1 + reviewer test account, or public GitHub repo validated with `claude plugin validate`                                                                  |
| **Antigravity Marketplace**      | Antigravity Marketplace partner intake form (`https://forms.gle/2EX5RFYPoJe1UgxR9`)    | Public repo or bundle validated with `agy plugin validate --strict` and OAuth callbacks allowlisted for `antigravity.google/oauth-callback` and `antigravity.google.com/oauth/callback` |
| **Gemini CLI Extension Gallery** | Automated GitHub crawler                                                               | Public GitHub repository carrying root `gemini-extension.json` and topic `gemini-cli-extension`                                                                                         |
| **Official MCP Registry**        | `mcp-publisher` CLI against `registry.modelcontextprotocol.io`                         | `server.json` with reverse-DNS `name` matching `<endpoint>/server-card` and domain or GitHub namespace proof                                                                            |

Follow these multi-host layout rules so one plugin directory validates cleanly with zero warnings across `agy plugin validate --strict`, `claude plugin validate`, and OpenAI ZIP packaging:

1. **Agent Plugins 1.0.0 root manifest (`plugin.json`)**: Set `"$schema": "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json"`, lowercase kebab-case `name`, product `displayName` (never starting with `Antigravity`, `Gemini`, `Claude`, `Cursor`, or `ChatGPT`), semver `version`, `description`, bundled 1:1 square `logo` (such as `assets/logo.svg`), up to 3 `suggestedPrompts`, `author`, `homepage`, `repository`, `license`, `keywords`, and `extensions.com.openai.interface` (`shortDescription` and `longDescription`). Omit root `mcpServers` and `skills` fields from `plugin.json` because Agent Plugins 1.0.0 discovers `mcp.json` and `skills/*/SKILL.md` automatically and strict validators warn on redundant keys.
2. **Remote MCP configs (`mcp.json` and `mcp_config.json`)**: Ship both `mcp.json` (`"type": "streamable-http"`, never `"type": "http"`) and `mcp_config.json` (`"serverUrl"`) without any plaintext `clientSecret`. Pre-register or allowlist both `https://antigravity.google/oauth-callback` (plus CIMD `https://antigravity.google/oauth/client-metadata.json`) and `https://antigravity.google.com/oauth/callback`.
3. **Claude, Gemini CLI, and MCP Registry manifests**: Keep `.claude-plugin/plugin.json` pointing to `"mcpServers": "./mcp.json"` rather than shipping a duplicate root `.mcp.json` file (which warns under strict Antigravity validation), and include `gemini-extension.json` plus `server.json` in the same directory ([Templates](dependencies-and-schemas.md#multi-host-plugin-marketplace-bundle)).
