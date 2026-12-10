---
name: floo-postgres
description: This skill should be used when user asks to "use Floo Postgres", "add a database on Floo", "managed Postgres for my Floo app", "connect my app to Floo Postgres", or needs a production Postgres database provisioned and managed through Floo.
license: MIT
---

# Floo Postgres Skill

Skill for using Floo's managed Postgres as the database for apps running on Floo. The database is provisioned and managed through the same Floo MCP server as the app itself, so the agent handles schema, connection settings, and deploys in one place.

## Prerequisites

- Connect the Floo MCP server first (see the `floo-mcp` skill in this plugin); it authenticates with the `FLOO_KEY` environment variable or OAuth.
- Docs: https://getfloo.com/docs/guides/mcp

## Workflow

### "I need a database"

```text
Need Postgres?
├─ New app → create the Floo app, then attach managed Postgres to it
├─ Existing app → attach Postgres and read the connection settings Floo provides
├─ Local development → point the app at the Floo database through its connection string, kept in env vars
├─ Schema changes → apply them as migrations the app deploys with, not ad hoc edits
└─ Debugging → check data with a read-only query before changing anything
```

### Attach Postgres to an app

1. Create or select the app on Floo through the MCP tools.
2. Attach managed Postgres to the app.
3. Read the connection settings Floo injects for the app (environment variables / secrets) and make the app read its database URL from the environment; never hardcode credentials.
4. Run the app's migrations against the Floo database.
5. Deploy (see the `floo-deploy` skill) and verify with a health check or a read-only query.

## Rules

- Database credentials are secrets: keep them in environment variables or Floo secrets, out of code and out of chat output.
- Prefer migrations checked into the project over one-off manual schema edits, so production and local setups stay in sync.
- Destructive statements (`DROP`, unscoped `DELETE` or `UPDATE`) need the user's explicit confirmation and a backup plan first.
