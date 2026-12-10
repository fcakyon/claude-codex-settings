---
name: floo-mcp
description: This skill should be used when user asks to "connect Floo MCP", "add the Floo MCP server", "set up Floo in my agent", "configure FLOO_KEY", or wants an agent to create, deploy, and manage apps on Floo through its remote MCP server.
license: MIT
---

# Floo MCP Skill

Skill for connecting an agent to Floo's remote MCP server. Floo lets agents build and run production web apps: hosting, Postgres, auth, scheduled jobs, and storage, exposed as 40 tools over one Streamable HTTP endpoint.

## Server details

| Field | Value |
| ----- | ----- |
| URL | `https://api.getfloo.com/mcp` |
| Transport | Streamable HTTP |
| Auth | OAuth, or `Authorization: Bearer <key>` with a Floo API key |
| API key env var | `FLOO_KEY` |
| Docs | https://getfloo.com/docs/guides/mcp |

## Setup

Set the API key in the environment (get one from your Floo account at https://getfloo.com):

```bash
export FLOO_KEY=<your-floo-api-key>
```

This plugin bundles the server in `plugins/floo-skills/.mcp.json`:

```json
{
  "mcpServers": {
    "floo": {
      "type": "http",
      "url": "https://api.getfloo.com/mcp",
      "headers": {
        "Authorization": "Bearer ${FLOO_KEY}"
      }
    }
  }
}
```

For a manual setup in another client, add the same `floo` entry to that client's MCP config. Clients that support remote MCP OAuth can connect to the URL directly and sign in instead of using a key.

## Verify the connection

1. Restart or reload the agent after changing MCP config so it picks up the server.
2. List the available tools; the Floo server should report its app, deploy, database, and platform tools.
3. Run a harmless read first (for example, list apps) before creating or deploying anything.

## Troubleshooting

```text
Connection failing?
├─ 401 / unauthorized → FLOO_KEY is unset, expired, or pasted with extra whitespace
├─ Server not listed → config edited in the wrong file, or the agent was not reloaded
├─ Tools listed but calls fail → check the app and account the key belongs to
└─ Still stuck → compare your config with https://getfloo.com/docs/guides/mcp
```

## Rules

- Never print, log, or commit the value of `FLOO_KEY`; reference the variable only.
- Writes through the Floo tools (deploys, env changes, database changes) change production state; confirm the target app with the user first.
