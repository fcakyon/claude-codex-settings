# OAuth and security

Use OAuth 2.1 authorization code with S256 PKCE for account access. Tie each code to the client, redirect URI, user consent, scopes, RFC 8707 `resource`, and PKCE challenge. Match registered redirect URIs exactly, with the loopback port exception for native clients when supported. Consume a code once in the grant transaction. Bind every issued token to the MCP resource and validate audience and scopes at the tool boundary. [MCP authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization)

## Discovery and redirects

- Serve RFC 9728 protected resource metadata (PRM) at `/.well-known/oauth-protected-resource/mcp`. For host compatibility, serve the same document at suffixes `""`, `"/{$}"`, and `"/mcp"` relative to `/.well-known/oauth-protected-resource`. Include `resource`, `authorization_servers`, `scopes_supported`, and `bearer_methods_supported: ["header"]`. Add `resource_name`, `resource_documentation`, and `resource_policy_uri` for clear consent screens. [RFC 9728](https://www.rfc-editor.org/rfc/rfc9728)
- Serve RFC 8414 authorization server metadata (ASM) at `/.well-known/oauth-authorization-server` plus any issuer path. Include the exact `issuer`, `authorization_endpoint`, `token_endpoint`, supported grant and response types, `code_challenge_methods_supported: ["S256"]`, `client_id_metadata_document_supported: true`, and `service_documentation`. Advertise `offline_access` in `scopes_supported` when refresh is supported. If OpenID Connect discovery (`/.well-known/openid-configuration`) is also served, keep every field identical. [RFC 8414](https://www.rfc-editor.org/rfc/rfc8414)
- Advertise `authorization_response_iss_parameter_supported: true` and send the exact issuer as `iss` on authorization redirects, including error redirects to validated callback URIs. Preserve `state`. For unknown clients or unregistered callbacks, fail locally with HTTP 400 and never redirect. [RFC 9207](https://www.rfc-editor.org/rfc/rfc9207)

## Browser consent

- For a native same-origin consent POST form, set the consent document's `Referrer-Policy` to `same-origin` and keep its exact `Origin` validation. On a document served with `no-referrer`, the browser sends `Origin: null` for that form navigation. Use `no-referrer` on the final OAuth redirect so the client never receives the consent URL as a referrer. [Fetch Origin handling](https://fetch.spec.whatwg.org/#origin-header)
- For a JavaScript consent API, verify the actual fetch, session binding, and callback navigation. Its browser request semantics differ from a native form navigation. Check the effective policies after framework and edge middleware apply their headers.
- Start a fresh OAuth request for each decision with a disposable authenticated account and a registered test callback. Click the real consent controls and observe the browser-generated request headers. Verify approval returns a code with the original `state` and expected `iss`, cancellation returns `access_denied` with no code, and the callback receives no consent URL in `Referer`. Keep the callback local or within the test environment, and keep codes and session values out of reports. A direct HTTP POST with a supplied `Origin` only covers the endpoint handler.

## Client registration: CIMD first

**Client ID Metadata Documents (CIMD)** are the standard client identification mechanism. **Dynamic Client Registration (DCR)** was deprecated in the `2026-07-28` specification (`PR #2858`), but clients such as T3 Code still rely on it for automatic setup. The cross-client audit requires both `client_id_metadata_document_supported: true` and an HTTPS `registration_endpoint` in RFC 8414 metadata. Local tests may use HTTP on the same loopback origin. The audit checks discovery only. Verify actual registration and consent with each target client.

- **CIMD validation and SSRF defense**: Verify an HTTPS `client_id` URL, fetch the metadata document with a short timeout, a byte cap such as 64 KiB, and redirects disabled, and require the document's `client_id` to match the exact URL. Resolve and filter target IPs at dial time and connect directly to an approved IP while preserving the original hostname for TLS. Disable HTTP proxies on this fetch path. Reject loopback, private, unspecified, multicast, link-local, carrier-grade NAT (`100.64.0.0/10`), benchmarking addresses, and NAT64 (`64:ff9b::/96`), unmapping IPv4-mapped IPv6 first. Cache validated documents with bounded size and TTL.
- **Legacy DCR fallback**: Bound request body size, redirect URI count and length (for example max 5 HTTPS or native loopback URIs under 200 chars, rejecting fragments and userinfo), and display name length. Enforce `token_endpoint_auth_method: "none"` with S256 PKCE, rate-limit registrations, and purge stale clients.

## Incremental scopes and Enterprise-Managed Authorization

- **Incremental scope consent (`SEP-835`)**: When a token lacks privileges for a sensitive tool, respond with `403 Forbidden` and `WWW-Authenticate: Bearer error="insufficient_scope", scope="<required scopes>"`. Because several chat hosts still handle mid-session re-consent unevenly, request core baseline scopes during initial sign-in and reserve step-up scopes for clearly isolated admin or destructive actions.
- **Prefer a small coarse scope set**: Use scopes such as `<app>:read` and `<app>:write`, requested by default on one consent screen, over many fine-grained scopes that hosts handle unevenly.
- **Migrate renamed scopes**: Ship a migration that deletes grants holding the old scope names, so clients get a clean `401` and reconnect once instead of hitting silent `insufficient_scope`.
- **No scope inheritance for fallback tokens**: Never let a non-OAuth token type (such as a web session JWT) inherit every scope on `/mcp`.

### Enterprise-Managed Authorization (SEP-990) and Claude auto-connect

Implement `io.modelcontextprotocol/enterprise-managed-authorization` only on multi-tenant or workspace-scoped remote MCP servers. Skip it on single-user or consumer-only servers with no tenant boundary to bind a trusted issuer.

#### Open ID-JAG (`jwt-bearer`) contract (Claude, VS Code, Copilot, Okta, Microsoft Entra ID)

- Advertise `"urn:ietf:params:oauth:grant-type:jwt-bearer"` in RFC 8414 `grant_types_supported` and enable CIMD (`client_id_metadata_document_supported: true`). Dynamic Client Registration is bypassed during this flow.
- Maintain an explicit per-workspace allowlist of trusted issuer URLs with unique 1-to-1 issuer-to-workspace ownership. Never globally allowlist wildcard prefixes such as `https://identity.anthropic.com/issuers/*`.
- At the token endpoint (`grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer` with `assertion`, `client_id`, `resource`, and `scope`), validate in strict order and return `invalid_grant` on any mismatch:
  1. Require JWT header `typ: "oauth-id-jag+jwt"` and an allowlisted asymmetric `alg` (`ES256` or `RS256`). Reject `none` and symmetric algorithms.
  2. Match `iss` exactly against a trusted issuer registered for one workspace.
  3. Discover `jwks_uri` from `<iss>/.well-known/openid-configuration` (with RFC 8414 `/.well-known/oauth-authorization-server` fallback for IdPs without OIDC discovery), require `metadata.issuer === iss`, apply CIMD's SSRF fetch protections above to both discovery and `jwks_uri` requests, cache keys by `(iss, kid)`, and verify the signature.
  4. Verify required `exp` and `iat` with bounded clock skew and a short max lifetime (`<= 300` seconds), check `nbf` if present, match `aud` to your RFC 8414 `issuer` identifier (not `token_endpoint`), and require form `resource` (if sent) and JWT `resource` to match your MCP resource URI.
  5. Verify `client_id` matches the calling client, confirm CIMD clients declare `"urn:ietf:params:oauth:grant-type:jwt-bearer"` in `grant_types`, and authenticate confidential clients per RFC 7523.
  6. Bound requested `scope` to the assertion's `scope` claim (when present), workspace permissions, and MCP resource or tool scopes (excluding admin or setup scopes).
  7. Require `jti` and track redeemed `(iss, jti)` pairs until `exp` passes to stop replay attacks.
  8. Resolve the user inside that trusted workspace. Corporate IdPs should match immutable `(iss, sub)` when provisioned, or `email` only when `email_verified: true` is asserted. Reject non-members instead of auto-provisioning across tenants.
- Return a standard resource-bound OAuth bearer access token so `/mcp` tool handlers verify it identically to interactive OAuth tokens.

#### Claude-issued auto-connect (Claude Team and Enterprise)

- Organizations without an external corporate IdP can use Claude itself as the issuer under `https://identity.anthropic.com/issuers/<issuer-id>` (unique per organization and distinct from the raw organization ID).
- Claude-issued assertions carry an opaque `sub`, so match users via step 8's `email_verified: true` active-member lookup against the target workspace.

#### Claude Express Admin Setup (optional, Claude-specific)

- Advertise `ema_issuer:manage` in RFC 8414 `scopes_supported` for one-click **Connect** setup in Claude organization settings.
- Allow `ema_issuer:manage` only for an explicit allowlist of Claude's verified `client_id` values (its live CIMD URL such as `https://claude.ai/api/oauth/mcp-oauth-client-metadata` or your pre-registered directory client, never DCR clients), require a verified workspace admin, and keep `ema_issuer:manage` and setup tokens isolated from MCP tool scopes and `/mcp`.
- On code exchange for `ema_issuer:manage`, omit `refresh_token` and return a short-lived single-use setup token alongside `"ema_setup_endpoint"` (an HTTPS URL on the same origin as your `issuer`, `token_endpoint`, or MCP server handling `PUT` with no redirects).
- On `PUT` to `ema_setup_endpoint` (`Authorization: Bearer <setup-token>`, body `{"ema_issuer": "https://identity.anthropic.com/issuers/<issuer-id>"}`), validate the exact `https://identity.anthropic.com/issuers/<issuer-id>` format. If another workspace already claims that `ema_issuer`, return `409 Conflict` with `issuer_in_use`. Otherwise, save it to that admin's workspace allowlist, invalidate the setup token, and return `200` or `204`.

## Grant lifecycle and trust

- Rotate refresh tokens inside a transaction. Store token hashes and retain predecessor lineage to detect replay. A 60-second grace window can return the same replacement pair when client, resource, and immediate predecessor match, without extending expiration. Revoke the grant immediately on post-grace replay and test concurrent redemption, lost-response retry, and replay against a disposable grant. [OAuth security BCP](https://www.rfc-editor.org/rfc/rfc9700)
- Bind MRTR `requestState` tokens (AEAD/HMAC with short expiry) and `taskId` lookups strictly to the authenticated subject, tenant, and grant ID so callers cannot hijack or read another account's task or elicitation state.
- Rate-limit authenticated calls per grant instead of by source IP alone, since cloud connectors share egress IPs. Update `last_used_at` with throttled monotonic writes and clean up expired auth codes, tasks, and revoked grants periodically.
- Enforce authorization server-side inside every tool handler. Delimit imported documents, tool results, and widget messages as untrusted data. Never log authorization codes, bearer tokens, `requestState`, or signed URLs.
