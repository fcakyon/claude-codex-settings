---
name: floo-deploy
description: This skill should be used when user asks to "deploy to Floo", "ship an app on Floo", "host my app with Floo", "deploy with my agent", or wants a web app running in production with hosting, auth, scheduled jobs, storage, secrets, and logs managed through the Floo MCP server.
license: MIT
---

# Floo Deploy Skill

Skill for building and running production web apps on Floo through its MCP server. Floo gives the agent what it needs to ship and run applications: hosting, Postgres, auth, scheduled jobs, and storage, all managed through MCP instead of a separate dashboard workflow.

## Prerequisites

- Connect the Floo MCP server first (see the `floo-mcp` skill in this plugin). The plugin bundles it in `.mcp.json`; it needs a Floo API key in the `FLOO_KEY` environment variable, or an OAuth sign-in.
- Confirm the key is set before deploying:

```bash
test -n "$FLOO_KEY" && echo "FLOO_KEY is set"
```

Get a key from your Floo account at https://getfloo.com. Docs: https://getfloo.com/docs/guides/mcp

## Workflow

### "I need to deploy an app"

```text
Need to ship a web app?
├─ New app → create the app on Floo through the MCP tools, then deploy the project
├─ Existing app → deploy the current project to its Floo app
├─ Needs a database → attach Floo managed Postgres (see the `floo-postgres` skill)
├─ Needs sign-in → enable Floo auth for people and agents
├─ Needs background work → add a scheduled job (cron) on Floo
├─ Needs file uploads → use Floo storage
├─ Needs config → set secrets and environment variables on the app, never in code
└─ Something broke → read the app's logs through the MCP tools before changing code
```

### Deploy steps

1. Make sure the project builds locally the way it will run in production.
2. Create or select the Floo app for the project through the MCP tools.
3. Attach the managed services the app needs (Postgres, auth, storage) before the first deploy, so connection settings and secrets are in place.
4. Set required secrets and environment variables on the app.
5. Deploy through the MCP tools and wait for the deploy to finish.
6. Open the deployed URL and check the app's logs; fix and redeploy on errors instead of guessing.

## Rules

- Never hardcode the Floo API key or app secrets in source code; use `FLOO_KEY` and per-app secrets/environment variables.
- Treat production deploys as user-facing changes: state what will deploy and where before running it.
- Prefer the MCP tools over manual workarounds; Floo manages hosting, Postgres, auth, scheduled jobs, storage, secrets, and logs through the same server.
