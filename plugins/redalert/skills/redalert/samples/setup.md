# Native OpenShip notifications to T3 Code

Use the OpenShip notification dispatcher and an always-on T3 Code environment connected to your relay. No Docker socket, polling job or extra receiver is required. This guide depends on [OpenShip application failure notifications](https://github.com/oblien/openship/issues/2157). Check installed capabilities first.

## Check both ends

1. Use OpenShip MCP `get_permissions_workspaces` and `get_projects`. Pin the workspace with `organizationId`. Check `get_projects_by_id_deployments` for the active production revision and confirm the app emits [structured events](events.jsonl). Stderr from local development or a preview is insufficient.
2. Check `get_notifications_categories` for `application.failure`. If missing, report the unsupported version. Service health alerts cover container failures only.
3. Use `t3_project_list` and `list_scheduled_tasks` on the intended machine. Confirm the environment is online, connected to the intended T3 Connect relay and authorized to run unattended. Tasks inherit their creator’s interaction and runtime modes. Use a plan-mode thread with a read-only OpenShip credential for investigation. A managed policy can require approval for writes. Approval requests may pause unattended work. A prompt alone cannot enforce permissions.

## Configure a project

1. Generate a separate high-entropy signing secret for the channel in the operator’s secret store. Enter the same value in the T3 private input from `request_secret` to obtain a one-use secret reference. Keep URLs and keys out of prompts and repositories.
2. Pass [schedule.json](schedule.json) to `schedule_task` with the T3 project, OpenShip project ID and secret reference filled in. Save the creation-only webhook URL in the vault. For updates include `scheduledTaskId` and omit `secretRef` to keep the stored secret. A spent reference cannot be reused. Verify it points at the intended relay.
3. Create a webhook channel in OpenShip Settings with the saved URL and signing secret, or call `post_notifications_channels` from a private process with credentials injected from the vault. Set `config.url` and `config.hmacSecret` to the actual values there. Never pass a T3 reference to OpenShip. The creation response can echo the signing secret, so return only the channel ID. OpenShip signs the exact request body with HMAC-SHA256. T3 verifies the hex digest in `X-Openship-Signature-256` after the `sha256=` prefix.
4. Leave subscriptions off. Enable the signed, plan-only T3 task, then run `post_notifications_channels_by_id_test`. Confirm the channel is verified and T3 records `signatureVerified: true` with outcome `filtered`. The sample filters out test messages. A relay receipt alone can mean queued delivery. HTTP 409 `hook_disabled` means T3 stopped before checking the signature. Enable the task and retry. If verification fails, disable the task and resolve the delivery error before subscribing.
5. Set the following body with `put_notifications_subscriptions`. Use the OpenShip project ID after the colon. Repeat per project when the frontend and API deploy separately. The unqualified category covers all readable projects, so leave that toggle off on dedicated channels.

```json
{
  "category": "application.failure:REPLACE_OPENSHIP_PROJECT_ID",
  "channelId": "REPLACE_CHANNEL_ID",
  "enabled": true
}
```

## Verify the whole path

Emit a synthetic failure from a controlled test operation on a subscribed deployment. Check that one incident reaches OpenShip deliveries and opens one T3 thread in the selected project. The event has `category`, `resourceType`, `resourceId`, `id` and a `payload` containing `deploymentId`, `level`, `journey`, `code` and `count`. T3 deduplicates retries by delivery ID. Never interpolate a raw body, error or free-form message into the prompt.

Verify a single recovered warning stays quiet and three matching warnings in five minutes alert once. Test expected cancellation, an unrelated project and duplicate delivery. A bounded log tail can miss bursts. Keep independent service health and deployment notifications enabled.

To pause delivery, set `enabled` to false on the exact subscription and disable the T3 task. Rotate both ends together and repeat verification after changing either URL or key.
