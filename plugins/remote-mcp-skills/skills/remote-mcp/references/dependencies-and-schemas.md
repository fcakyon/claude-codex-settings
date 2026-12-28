# Dependencies and schemas

Verified pins from the official Go and TypeScript SDKs and MCP Apps ecosystem. Verify changelog notes before bumping across major versions.

| Dependency                               | Pin      | Use                                                                                |
| ---------------------------------------- | -------- | ---------------------------------------------------------------------------------- |
| `github.com/modelcontextprotocol/go-sdk` | `v1.8.0` | `/mcp` server, tools, resources, `/auth` bearer middleware, `/oauthex` metadata    |
| `github.com/google/jsonschema-go`        | `v0.4.3` | `/jsonschema` typed tool input and output schemas                                  |
| `@modelcontextprotocol/server`           | `2.4.0`  | TypeScript v2 server SDK (`McpServer`, `WebStandardStreamableHTTPServerTransport`) |
| `@modelcontextprotocol/client`           | `2.4.0`  | TypeScript v2 client SDK and `ext-apps` peer dependency                            |
| `@modelcontextprotocol/ext-apps`         | `2.1.0`  | MCP Apps bridge, React hooks, `registerAppTool`, WebMCP interop                    |
| `vite-plugin-singlefile`                 | `2.3.4`  | Inline JS and CSS into one HTML view artifact                                      |

```sh
go get github.com/modelcontextprotocol/go-sdk@v1.8.0 github.com/google/jsonschema-go@v0.4.3
npm install --save-exact @modelcontextprotocol/server@2.4.0 @modelcontextprotocol/client@2.4.0 @modelcontextprotocol/ext-apps@2.1.0
npm install --save-dev --save-exact vite-plugin-singlefile@2.3.4
```

Avoid the deprecated monolithic `@modelcontextprotocol/sdk` v1.x package on new TypeScript services. Resolve React, Vite, and Zod v4.2+ peer versions against the app's lockfile.

## Go stateless server

Mount the same origin-checked and bearer-authenticated handler at `/mcp` and any retained migration alias. Use `auth.TokenInfoFromContext(ctx)` inside handlers and configure `ServerOptions.SetCacheable` only for public metadata.

```go
func mountMCP(mux *http.ServeMux, server *mcp.Server, verify auth.TokenVerifier, publicOrigin string) {
	transport := mcp.NewStreamableHTTPHandler(func(*http.Request) *mcp.Server {
		return server
	}, &mcp.StreamableHTTPOptions{Stateless: true, JSONResponse: true})
	protected := auth.RequireBearerToken(verify, &auth.RequireBearerTokenOptions{
		ResourceMetadataURL: publicOrigin + "/.well-known/oauth-protected-resource/mcp",
	})(transport)

	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origins := r.Header.Values("Origin")
		if len(origins) > 1 || (len(origins) == 1 && origins[0] != publicOrigin) {
			http.Error(w, "Forbidden origin", http.StatusForbidden)
			return
		}
		protected.ServeHTTP(w, r)
	})
	for _, path := range []string{"/mcp", "/legacy/mcp"} {
		mux.Handle(path, handler)
	}
}
```

## TypeScript v2 stateless server (Web Standards)

`WebStandardStreamableHTTPServerTransport` runs on Node 22+, Cloudflare Workers, Deno, and Bun. Guard `Origin` (403), enforce OAuth bearer verification (401 + PRM `WWW-Authenticate`), reject non-POST methods (`405 Allow: POST`), then handle each POST statelessly:

```ts
import { McpServer, WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/server";
import { z } from "zod";

export async function handleStatelessMcpPost(req: Request): Promise<Response> {
  const server = new McpServer({ name: "acme-app", version: "1.1.0" });
  server.registerTool(
    "acme_search_items",
    {
      title: "Search items",
      description: "Search workspace items by query and optional status filter.",
      inputSchema: z.object({ query: z.string().min(1), status: z.enum(["open", "closed"]).optional() }),
      annotations: { title: "Search items", readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    async ({ query, status }) => ({ content: [{ type: "text", text: `Searched ${query} (${status ?? "all"})` }] }),
  );

  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  return transport.handleRequest(req);
}
```

## Vite MCP App widget and nested metadata

```ts
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

export default defineConfig({
  plugins: [
    react(),
    {
      name: "strip-mcp-schema-descriptions",
      transform(code, id) {
        if (!id.includes("@modelcontextprotocol/")) return null;
        return code.replace(/\.describe\((?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)\)/g, "");
      },
    },
    viteSingleFile(),
  ],
  publicDir: false,
  build: {
    outDir: "dist-widget",
    rollupOptions: {
      input: "widget.html",
      treeshake: {
        moduleSideEffects: (id) => !id.includes("@modelcontextprotocol/") && !id.includes("/zod/"),
      },
    },
  },
});
```

Publish nested `_meta.ui` on tools and `resources/read` content using `@modelcontextprotocol/ext-apps/server`:

```json
{ "_meta": { "ui": { "resourceUri": "ui://example/report-a1b2.html", "visibility": ["model", "app"] } } }
```

```json
{
  "uri": "ui://example/report-a1b2.html",
  "mimeType": "text/html;profile=mcp-app",
  "text": "<!doctype html><title>Report</title>",
  "_meta": { "ui": { "csp": { "connectDomains": [], "resourceDomains": [] }, "prefersBorder": true } }
}
```

## Profile JSON schema, Server Card, and MRTR payloads

Profile (`whoami`) `outputSchema`:

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "id": { "type": "string", "minLength": 1, "pattern": "\\S" },
    "name": { "type": "string" },
    "email": { "type": "string" },
    "nickname": { "type": "string" }
  },
  "required": ["id"],
  "additionalProperties": false
}
```

Static `<endpoint>/server-card` and stateless MRTR `input_required` response:

```json
{
  "$schema": "https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json",
  "name": "com.example/acme",
  "title": "Acme Workspace",
  "version": "1.1.0",
  "description": "Manage projects and approvals over stateless remote MCP.",
  "websiteUrl": "https://example.com",
  "remotes": [{ "type": "streamable-http", "url": "https://example.com/mcp" }]
}
```

```json
{
  "resultType": "input_required",
  "requestState": "AEAD-sealed-state-token",
  "inputRequests": {
    "confirm-delete": {
      "method": "elicitation/create",
      "params": {
        "mode": "form",
        "message": "Permanently delete archive workspace-12? Nothing changes unless you approve.",
        "requestedSchema": {
          "type": "object",
          "properties": { "confirm": { "type": "string", "title": "Confirm", "enum": ["approve"] } },
          "required": ["confirm"]
        }
      }
    }
  }
}
```

## Enterprise-Managed Authorization and Claude Express Setup

RFC 8414 authorization server metadata fields for ID-JAG token exchange and optional Claude Express Admin Setup:

```json
{
  "grant_types_supported": ["authorization_code", "refresh_token", "urn:ietf:params:oauth:grant-type:jwt-bearer"],
  "scopes_supported": ["mcp:read", "mcp:write", "offline_access", "ema_issuer:manage"],
  "client_id_metadata_document_supported": true
}
```

Token response for `ema_issuer:manage` (single-use setup token without `refresh_token`) and Claude's `PUT` payload to `ema_setup_endpoint` (rules in [OAuth and security](oauth-and-security.md)):

```json
{
  "access_token": "short-lived-single-use-setup-token",
  "token_type": "Bearer",
  "expires_in": 300,
  "scope": "ema_issuer:manage",
  "ema_setup_endpoint": "https://auth.example.com/oauth/ema/trusted-issuer"
}
```

```json
{
  "ema_issuer": "https://identity.anthropic.com/issuers/<issuer-id>"
}
```

## Multi-host plugin marketplace bundle

`plugin.json`, `mcp.json`, `mcp_config.json`, `.claude-plugin/plugin.json`, and `server.json` side by side in one bundle directory:

```json
{
  "$schema": "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
  "name": "acme",
  "displayName": "Acme",
  "version": "1.0.0",
  "description": "Manage Acme records, tasks, and alerts directly from your workspace.",
  "logo": "assets/logo.svg",
  "suggestedPrompts": ["List my open Acme tasks"],
  "author": { "name": "Acme Corp", "url": "https://example.com" },
  "homepage": "https://example.com/docs/mcp/",
  "repository": "https://github.com/acme/acme",
  "license": "MIT",
  "keywords": ["acme", "tasks", "workspace"],
  "extensions": {
    "com.openai": {
      "interface": {
        "displayName": "Acme",
        "shortDescription": "Manage Acme tasks and records",
        "longDescription": "Search Acme records, manage open tasks, and save drafts over remote MCP. Acme only accesses data available to your connected account.",
        "developerName": "Acme Corp",
        "category": "Productivity",
        "websiteURL": "https://example.com",
        "supportURL": "https://example.com/support",
        "privacyPolicyURL": "https://example.com/privacy",
        "termsOfServiceURL": "https://example.com/terms",
        "defaultPrompt": ["List my open Acme tasks"],
        "brandColor": "#2357C6",
        "composerIcon": "./assets/icon.png",
        "composerIconDark": "./assets/icon-dark.png",
        "logo": "./assets/logo.png",
        "logoDark": "./assets/logo-dark.png"
      },
      "review": {
        "test_cases": {
          "positive": [
            {
              "description": "List open tasks",
              "prompt": "List my open Acme tasks.",
              "tools_triggered": "acme_list_tasks",
              "expected_behavior": "Return the open tasks of the test account with links."
            }
          ],
          "negative": [{ "description": "Unsupported payment", "prompt": "Transfer $100 to another account." }]
        },
        "demo_recording_url": "https://www.youtube.com/watch?v=example",
        "commerce": false
      },
      "publication": {
        "countries": ["US", "GB"],
        "release_notes": "Initial release."
      }
    }
  }
}
```

The template shows one test case of each kind to stay short. [Marketplace submission](marketplace-submission.md) lists the counts and limits a submission needs.

`mcp.json` (the Agent Plugins mcp `$schema`, `type: "streamable-http"`, and the OpenAI auth OpenAI's upload requires) and `mcp_config.json` (`serverUrl`):

```json
{
  "$schema": "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json",
  "mcpServers": {
    "acme": {
      "type": "streamable-http",
      "url": "https://example.com/mcp",
      "extensions": {
        "com.openai": {
          "auth": {
            "type": "oauth",
            "client": { "mode": "cimd" },
            "authorizationUrl": "https://example.com/oauth/authorize",
            "tokenUrl": "https://example.com/oauth/token"
          }
        }
      }
    }
  }
}
```

```json
{
  "mcpServers": {
    "acme": { "serverUrl": "https://example.com/mcp" }
  }
}
```

`.claude-plugin/plugin.json` and `server.json`:

```json
{
  "name": "acme",
  "version": "1.0.0",
  "description": "Manage Acme records, tasks, and alerts directly from your workspace.",
  "author": { "name": "Acme Corp", "url": "https://example.com" },
  "homepage": "https://example.com/docs/mcp/",
  "repository": "https://github.com/acme/acme",
  "license": "MIT",
  "keywords": ["acme", "tasks", "workspace"],
  "mcpServers": "./mcp.json"
}
```

```json
{
  "$schema": "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json",
  "name": "com.example/acme",
  "title": "Acme",
  "description": "Manage Acme records, tasks, and alerts directly from your workspace.",
  "version": "1.0.0",
  "websiteUrl": "https://example.com",
  "remotes": [{ "type": "streamable-http", "url": "https://example.com/mcp" }]
}
```
