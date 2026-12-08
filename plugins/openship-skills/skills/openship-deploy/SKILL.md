---
name: openship-deploy
description: This skill should be used when the user asks to "deploy with OpenShip", "manage a self-hosted OpenShip instance", "debug an OpenShip deployment", or manage its domains, storage, backups, or upgrades.
---

# Deploy and operate OpenShip

Use the connected OpenShip MCP server for application deployments and remote operations. Keep application deployments separate from installing or upgrading the OpenShip control plane.

## Connect and verify OpenShip

- Use the MCP connection for the intended instance. If it is missing, copy the Streamable HTTP endpoint from OpenShip **Settings → MCP**, add it to the agent client, and complete the client's OAuth sign-in with access to the intended workspace and resources.
- Check the workspace and target project using the connected server's read tools. [OpenShip's MCP guide](https://openship.io/docs/mcp) explains workspace discovery and how tools map to operations.
- Use the dashboard for operations outside the MCP tool list. When the task requires a CLI-only operation, check the installed version and context before making a remote call. Use the bundled CLI references for [access](references/cli/access.mdx), [automation](references/cli/automation.mdx), [projects and services](references/cli/projects.mdx), and [traffic and monitoring](references/cli/edge.mdx). [upstream.json](references/upstream.json) records the bundled reference version.

## Deploy an application

1. Inspect the repository, existing project link, build entry point, service topology, and persistent volumes. Use MCP to check the project, deployment target, and current domain ownership.
2. Use the companion `openship-config` skill to author and validate a small `openship.json`. The [official config guide](https://openship.io/docs/guides/openship-json) works if only this skill is installed. Keep repeatable build and routing choices in the repository and credentials in the instance's environment settings.
3. Follow the repository's existing deployment workflow. For a manual deployment, use the matching MCP deployment tools or guided prompts when exposed. Use [an authenticated upload](references/cli/deploy.mdx) for archives that need to travel from your machine to the controller.
4. Check the deployment status, revision, service health, and logs with MCP, then verify the public URL. Report the deployed revision and any checks still pending. See [logs](references/guides/logs-monitoring.mdx) and [build failures](references/troubleshooting/deployments.mdx) when the deployment fails.

Read only the guide needed for the operation:

- [Self-hosted GitHub App](references/guides/self-hosted-github-app.mdx): repository authorization and automatic deployment.
- [Domains](references/guides/custom-domains.mdx): ownership, DNS, ports, and HTTPS. Reconcile existing ownership before moving a hostname. [Domain and SSL failures](references/troubleshooting/domains-ssl.mdx) covers certificates that do not issue.
- [Rollback and redeploy](references/guides/rollback-redeploy.mdx): return to a previous version or rebuild one from scratch.
- [Persistent storage](references/guides/persistent-storage.mdx): volumes and data that must survive redeployment.

## Maintain the self-hosted instance

Use the CLI references for [self-hosted infrastructure](references/cli/self-host.mdx) and [host lifecycle commands](references/cli/run.mdx). Inspect how the instance was installed and whether it has a custom updater before selecting an upgrade command.

- [Updates](references/guides/updating.mdx): CLI and server lifecycle.
- [Backups and restore](references/guides/backups-restore.mdx): protection and recovery of application data.
- [Instance migration](references/guides/migrate-control-plane.mdx): control-plane export and import.

Use the user's existing authorization for the requested operation. Preparing a deployment is not authorization to replace a running instance or restore over its data.
