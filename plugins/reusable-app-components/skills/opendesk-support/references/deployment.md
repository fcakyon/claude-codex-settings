# Self-hosted deployment

Inspect the existing fork, branch, Compose files, deployed commit and environment ownership first. Preserve persistent volumes and credentials across releases. Prefer the project's existing automatic deployment path after its required checks pass.

## Service boundaries

OpenDesk has a Go application with embedded NATS, an Elixir/Phoenix realtime gateway, and PostgreSQL with pgvector. Its upstream `compose.external-proxy.yml` is an override, not a standalone deployment file.

Route `/socket` and `/socket/*` to realtime port 4000 and other requests to the app port 8080. External proxies in front of self-hosted instances must forward `/v1/whatsapp/hooks/` (when WhatsApp is enabled) and `/v1/public/chat-verification*` alongside widget and API paths, and strip `hub.verify_token` from proxy access logs. Preserve the trusted proxy chain and verify visitor IP handling against the actual topology. Do not copy `TRUSTED_PROXY_HOPS` blindly to a different chain. Set `INBOUND_AUTHSERV_ID` accurately when using trusted receiving relays for DMARC and ARC verification.

Keep database credentials, `AUTH_SECRET`, `CREDENTIALS_KEY`, NATS credentials, realtime secrets and provider keys out of tracked files and browser assets, and never print them. Back up `CREDENTIALS_KEY` with PostgreSQL and retained uploads. Losing it can make stored credentials unreadable. Pass the AI key only to the backend service that calls the provider.

Verify service health, deployed commit, certificate, widget asset and realtime connection. Environment changes need a service restart or redeploy. A successful build alone does not verify the running service.

## Release checks

Use the normal autodeploy branch and inspect CI and service logs without exposing environment values. Check health, login, the public widget script, a real chat, AI provider response, human handoff and workspace isolation. Confirm browser assets and responses contain no management or provider credentials. Remove test origins, synthetic test conversations and temporary browser sessions after verification.
