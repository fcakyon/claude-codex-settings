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

`WebStandardStreamableHTTPServerTransport` works across Node 22+, Cloudflare Workers, Deno, Bun, and web frameworks using standard `Request` and `Response`.

```ts
import { McpServer } from "@modelcontextprotocol/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/server/streamableHttp.js";
import { z } from "zod";

export async function handleMcpRequest(
  req: Request,
  verifyBearer: (token: string) => Promise<boolean>,
  publicOrigin: string,
): Promise<Response> {
  const origin = req.headers.get("origin");
  if (origin !== null && origin !== publicOrigin) {
    return new Response("Forbidden origin", { status: 403 });
  }
  const token = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token || !(await verifyBearer(token))) {
    return new Response(JSON.stringify({ error: "unauthorized" }), {
      status: 401,
      headers: {
        "content-type": "application/json",
        "www-authenticate": `Bearer resource_metadata="${publicOrigin}/.well-known/oauth-protected-resource/mcp"`,
      },
    });
  }
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405, headers: { allow: "POST" } });
  }
  const server = new McpServer({ name: "acme-app", version: "1.1.0" });
  server.registerTool(
    "acme_search_items",
    {
      title: "Search items",
      description: "Search workspace items by query and optional status filter.",
      inputSchema: { query: z.string().min(1), status: z.enum(["open", "closed"]).optional() },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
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
  plugins: [react(), viteSingleFile()],
  publicDir: false,
  build: { outDir: "dist-widget", rollupOptions: { input: "widget.html" } },
});
```

Tool `_meta` and `resources/read` content use nested `_meta.ui` (register via `@modelcontextprotocol/ext-apps/server`):

```json
{
  "_meta": {
    "ui": {
      "resourceUri": "ui://example/report-a1b2.html",
      "visibility": ["model", "app"]
    }
  }
}
```

```json
{
  "uri": "ui://example/report-a1b2.html",
  "mimeType": "text/html;profile=mcp-app",
  "text": "<!doctype html><title>Report</title>",
  "_meta": {
    "ui": {
      "csp": { "connectDomains": [], "resourceDomains": [] },
      "prefersBorder": true
    }
  }
}
```

## Profile JSON schema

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

## SEP-2127 Server Card and AI Catalog

Serve `<endpoint>/server-card` and reference it from `/.well-known/ai-catalog.json`:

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
  "specVersion": "1.0",
  "entries": [
    {
      "identifier": "urn:air:example.com:mcp:acme",
      "type": "application/mcp-server-card+json",
      "url": "https://example.com/mcp/server-card"
    }
  ]
}
```

## Skills over MCP (`io.modelcontextprotocol/skills`)

```json
{
  "skills": [
    {
      "uri": "skill://triage-invoices/SKILL.md",
      "frontmatter": {
        "name": "triage-invoices",
        "description": "Review pending invoices, verify totals, and submit approval tasks."
      },
      "resources": [
        {
          "uri": "skill://triage-invoices/SKILL.md",
          "digest": "sha256:d5e68369b737495721155ece826d57521e2d66141ebdc1344a400487481ea264",
          "size": 1840
        }
      ]
    }
  ],
  "nextCursor": null
}
```

## Tasks (`io.modelcontextprotocol/tasks`) and MRTR Elicitation

`tasks/get` working and completed inline responses:

```json
{
  "resultType": "task",
  "taskId": "job-7f3a9c2e",
  "status": "working",
  "statusMessage": "Exporting 1,200 rows...",
  "pollIntervalMs": 3000,
  "ttlMs": 900000
}
```

```json
{
  "resultType": "complete",
  "taskId": "job-7f3a9c2e",
  "status": "completed",
  "content": [{ "type": "text", "text": "Export ready: report-2026-11.csv" }],
  "isError": false
}
```

MRTR `input_required` response and client retry:

```json
{
  "resultType": "input_required",
  "requestState": "AEAD-sealed-state-token",
  "inputRequests": {
    "confirm-delete": {
      "method": "elicitation/create",
      "params": {
        "mode": "form",
        "message": "Type DELETE to permanently remove archive workspace-12.",
        "requestedSchema": {
          "type": "object",
          "properties": { "confirm": { "type": "string" } },
          "required": ["confirm"]
        }
      }
    }
  }
}
```

```json
{
  "jsonrpc": "2.0",
  "id": 9,
  "method": "tools/call",
  "params": { "name": "acme_delete_workspace", "arguments": { "id": "workspace-12" } },
  "requestState": "AEAD-sealed-state-token",
  "inputResponses": {
    "confirm-delete": { "action": "accept", "content": { "confirm": "DELETE" } }
  }
}
```
