# Branding and host UX

Set `serverInfo.name` to a stable machine identifier and `title` to the product name. Give it a one-sentence `description`, a semver `version`, and a public HTTPS `websiteUrl`. [MCP server discovery](https://modelcontextprotocol.io/specification/2026-07-28/server/discover)

Keep the Server Card (`<endpoint>/server-card`) identity fields (`title`, `version`, `description`, `websiteUrl`, `icons`) consistent with `server/discover` while using reverse-DNS format (`com.example/app`) for the Server Card's `name`.

Keep the first paragraph of `instructions` at or below 512 characters and make it stand on its own: state what the connector does and which workflow tool to try first. Move multi-step playbooks into **Skills over MCP** (`io.modelcontextprotocol/skills`, appearing in Claude Code menus as `server:skill`) instead of bloating `instructions`.

## Connector icons

- Serve `/favicon.ico` at the MCP endpoint's origin without sign-in. Some clients fetch it before authorizing or use it as a fallback. T3 Code `0.1.16-nightly.20261208.176` accepts a non-empty image up to 24,576 bytes and follows at most two same-origin redirects. It also accepts an ICO response with a missing or `application/octet-stream` content type. Prefer a direct image response with the correct MIME type.
- Put a compact square PNG first in `serverInfo.icons`. Publish it in `server/discover` at `result._meta["io.modelcontextprotocol/serverInfo"]` and in `result.serverInfo` for clients you support through legacy `initialize`. Use a public same-origin HTTPS URL, explicit `mimeType` and `sizes`, and HTTP 200 with a matching image content type. PNG and JPEG are required for clients that render icons. SVG and WebP support can vary. The tested T3 Code build reads the first icon from legacy `initialize` and also accepts a `data:image/` URI up to 32,832 characters. [MCP icon schema](https://modelcontextprotocol.io/specification/2025-11-25/schema#icon)
- Keep the same artwork in Server Card metadata and any directory package. Server Cards help discovery. Marketplace and composer icons come from the host's listing configuration. [Marketplace icon requirements](marketplace-submission.md)
- Run the live audit with `--token-env` to verify the public fallback and advertised first icons in successful protocol replies. Manually add and reconnect a test MCP server in each target client. Check the icon before sign-in, after sign-in, and after a reload, including the listing and composer where applicable. Record the client build and observed icon source. The audit checks HTTP responses and metadata, while visual QA verifies what the client renders.

## Profile, annotations, and security schemes

- Expose one authenticated read-only `whoami` (or equivalent) tool with an empty input object, an `outputSchema`, and `_meta["openai/profile"] = true`. Return a stable opaque profile ID in `structuredContent.id` with optional display `name`, `email`, or `nickname`, plus the same JSON in a text content block for older clients. Verify with two distinct test accounts and confirm reconnecting the same account returns the identical ID. [OpenAI profile tool requirements](https://developers.openai.com/plugins/build/auth)
- Give every tool a human-readable `title` and the same `annotations.title` (the Claude Directory flags tools without it and shows it as the tool name), a clear description (> 8 words covering purpose, alternatives, and input examples), and accurate `readOnlyHint`, `destructiveHint`, `idempotentHint`, and `openWorldHint` annotations. Never mark a tool both `readOnlyHint: true` and `destructiveHint: true`.
- Publish `securitySchemes` on tools when hosts read them, and always enforce scopes server-side inside every tool handler. [MCP tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools)

## Host compatibility checks

Verify these deployment behaviors on your target chat hosts.

| Symptom                                                                 | Check                                                                                                                                                                                                                 |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ChatGPT lists a custom developer-mode connector under `Category: Other` | Custom categories are host-assigned. Test MCP title and description updates independently.                                                                                                                            |
| ChatGPT custom MCP app cannot edit its URL or icon after creation       | Verify the URL, icon URLs, and MIME types before initial registration. Test edits against a fresh connection without breaking user installs.                                                                          |
| Claude falls back to plain text and hides an MCP App view               | Check serialized tool output size (deployments can degrade near 150,000 chars). Keep payloads under 100,000 chars and verify `resources/read` and `_meta.ui` separately.                                              |
| Claude displays the site favicon instead of `serverInfo.icons`          | Verify unauthenticated `HTTP 200` and exact `image/*` MIME types on every icon URL and keep the root favicon reachable.                                                                                               |
| Claude auto-connect fails with `invalid_grant` or falls back to OAuth   | Confirm ASM `jwt-bearer`/CIMD metadata, then verify the ID-JAG checks and workspace membership in [OAuth and security](oauth-and-security.md).                                                                        |
| Client rejects tool catalog during `tools/list` registration            | Run `audit-remote-mcp.mjs --url <endpoint> --token-env <VAR>` and fix `live-tools-schema-portability` (no `$ref`/`$defs`/combinators/type unions/non-string enums/empty nested objects/`additionalProperties: true`). |
| Client rejects or hangs on tool response                                | Verify stateless JSON (`no Mcp-Session-Id`), clean JSON-RPC `error` or `isError: true` format (`live-tools-error-contract`), and `taskSupport` / MRTR capability detection before emitting extensions.                |

Capture host name, build, protocol revision, and serialized response size when diagnosing host issues. [Claude custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)

## Enterprise auto-connect host support

- **Claude Team and Enterprise**: Supports corporate IdPs and Claude-issued assertions under `SEP-990`, plus Express Admin Setup (`ema_issuer:manage`). After verifying zero-click sign-in with a second organization member, request a directory review to display the **Auto-connect** badge.
- **VS Code and GitHub Copilot**: Support IdP-managed `SEP-990` flows (such as Microsoft Entra ID), without a host-issued issuer or `ema_issuer:manage`.
- **ChatGPT and Gemini**: Neither natively supports `SEP-990` auto-connect yet. ChatGPT relies on interactive OAuth (`https://chatgpt.com/connector_platform_oauth_redirect` with RFC 9207 `iss` validation) and workspace admin RBAC controls.

Public marketplace packaging and submission live in [Marketplace submission](marketplace-submission.md).
