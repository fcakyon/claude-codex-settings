# OAuth and security

Use OAuth 2.1 authorization code with S256 PKCE for account access. Tie each code to the client, redirect URI, user consent, scopes, RFC 8707 `resource`, and PKCE challenge. Match registered redirect URIs exactly, with the loopback port exception for native clients when supported. Consume a code once in the grant transaction. Bind every issued token to the MCP resource and validate audience and scopes at the tool boundary. [MCP authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization)

## Discovery and redirects

- Serve RFC 9728 protected resource metadata (PRM) at `/.well-known/oauth-protected-resource/mcp`. For host compatibility, serve the same document at suffixes `""`, `"/{$}"`, and `"/mcp"` relative to `/.well-known/oauth-protected-resource`. Include `resource`, `authorization_servers`, `scopes_supported`, and `bearer_methods_supported: ["header"]`. Add `resource_name`, `resource_documentation`, and `resource_policy_uri` for clear consent screens. [RFC 9728](https://www.rfc-editor.org/rfc/rfc9728)
- Serve RFC 8414 authorization server metadata (ASM) at `/.well-known/oauth-authorization-server` plus any issuer path. Include the exact `issuer`, `authorization_endpoint`, `token_endpoint`, supported grant and response types, `code_challenge_methods_supported: ["S256"]`, `client_id_metadata_document_supported: true`, and `service_documentation`. Advertise `offline_access` in `scopes_supported` when refresh is supported. If OpenID Connect discovery (`/.well-known/openid-configuration`) is also served, keep every field identical. [RFC 8414](https://www.rfc-editor.org/rfc/rfc8414)
- Advertise `authorization_response_iss_parameter_supported: true` and send the exact issuer as `iss` on authorization redirects, including error redirects to validated callback URIs. Preserve `state`. For unknown clients or unregistered callbacks, fail locally with HTTP 400 and never redirect. [RFC 9207](https://www.rfc-editor.org/rfc/rfc9207)

## Client registration: CIMD first

**Client ID Metadata Documents (CIMD)** are the standard client identification mechanism. **Dynamic Client Registration (DCR)** was deprecated in the `2026-07-28` specification (`PR #2858`), so omit `registration_endpoint` on new servers unless a specific host without CIMD still forces temporary fallback.

- **CIMD validation and SSRF defense**: Verify an HTTPS `client_id` URL, fetch the metadata document with a short timeout, a byte cap such as 64 KiB, and redirects disabled, and require the document's `client_id` to match the exact URL. Resolve and filter target IPs at dial time and connect directly to an approved IP while preserving the original hostname for TLS. Disable HTTP proxies on this fetch path. Reject loopback, private, unspecified, multicast, link-local, carrier-grade NAT (`100.64.0.0/10`), benchmarking addresses, and NAT64 (`64:ff9b::/96`), unmapping IPv4-mapped IPv6 first. Cache validated documents with bounded size and TTL.
- **Legacy DCR fallback (only if temporarily required)**: Bound request body size, redirect URI count and length (for example max 5 HTTPS or native loopback URIs under 200 chars, rejecting fragments and userinfo), and display name length. Enforce `token_endpoint_auth_method: "none"` with S256 PKCE, rate-limit registrations, purge stale clients, and remove `registration_endpoint` once target hosts adopt CIMD.

## Incremental scopes and Enterprise-Managed Authorization

- **Incremental scope consent (`SEP-835`)**: When a token lacks privileges for a sensitive tool, respond with `403 Forbidden` and `WWW-Authenticate: Bearer error="insufficient_scope", scope="<required scopes>"`. Because several chat hosts still handle mid-session re-consent unevenly, request core baseline scopes during initial sign-in and reserve step-up scopes for clearly isolated admin or destructive actions.
- **Enterprise-Managed Authorization (`SEP-990`)**: For corporate SSO deployments (`io.modelcontextprotocol/enterprise-managed-authorization`), allow identity providers using Cross-App Access / ID-JAG token exchange to provision audience-bound tokens centrally without per-app user consent popups.

## Grant lifecycle and trust

- Rotate refresh tokens inside a transaction. Store token hashes and retain predecessor lineage to detect replay. A 60-second grace window can return the same replacement pair when client, resource, and immediate predecessor match, without extending expiration. Revoke the grant immediately on post-grace replay and test concurrent redemption, lost-response retry, and replay against a disposable grant. [OAuth security BCP](https://www.rfc-editor.org/rfc/rfc9700)
- Bind MRTR `requestState` tokens (AEAD/HMAC with short expiry) and `taskId` lookups strictly to the authenticated subject, tenant, and grant ID so callers cannot hijack or read another account's task or elicitation state.
- Rate-limit authenticated calls per grant rather than only by source IP, since cloud connectors share egress IPs. Update `last_used_at` with throttled monotonic writes and clean up expired auth codes, tasks, and revoked grants periodically.
- Enforce authorization server-side inside every tool handler. Delimit imported documents, tool results, and widget messages as untrusted data. Never log authorization codes, bearer tokens, `requestState`, or signed URLs.
