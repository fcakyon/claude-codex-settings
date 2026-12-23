# Native OpenShip notifications to T3 Code

Use the OpenShip notification dispatcher and an always-on T3 Code environment connected to your relay. No Docker socket, polling job or extra receiver is required. This guide depends on [OpenShip application failure notifications](https://github.com/oblien/openship/issues/2157). Check installed capabilities first.

## Check both ends

1. Use OpenShip MCP `get_permissions_workspaces` and `get_projects`. Pin the workspace with `organizationId`. Check `get_projects_by_id_deployments` for the active production revision and confirm the app emits [structured events](events.jsonl). Stderr from local development or a preview is insufficient.
2. Check `get_notifications_categories` for `application.failure`. If missing, report the unsupported version. Service health alerts cover container failures only.
3. Use `t3_project_list` and `list_scheduled_tasks` on the intended machine. Confirm the environment is online, connected to the intended T3 Connect relay and authorized to run unattended. Tasks inherit their creator’s interaction and runtime modes. Use a plan-mode thread with a read-only OpenShip credential for investigation. A managed policy can require approval for writes. Approval requests may pause unattended work. A prompt alone cannot enforce permissions. Confirm `schedule_task` supports the required `schedule.dedupe` fields, including `threadKey`.

## Configure a project

1. Generate a separate high-entropy signing secret for the channel in the operator’s secret store. Enter the same value in the T3 private input from `request_secret` to obtain a one-use secret reference. Keep URLs and keys out of prompts and repositories.
2. Pass [schedule.json](schedule.json) to `schedule_task` with the T3 project, OpenShip project ID and secret reference filled in. Save the creation-only webhook URL in the vault and verify it points at the intended relay. Read back the saved task and verify its signature, filters and deduplication settings. For updates include `scheduledTaskId` and omit `secretRef` to keep the stored secret. A spent reference cannot be reused.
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

Emit a synthetic failure with the reserved code `redalert_test` from a controlled test operation on a subscribed deployment. Check that one incident reaches OpenShip deliveries and opens one T3 thread in the selected project after the coalesce window closes. The event has `category`, `resourceType`, `resourceId`, `id` and a `payload` containing `deploymentId`, `level`, `journey`, `code`, `count` and optional `additionalFailures`. In T3, `replayKey` deduplicates retries by delivery ID, `coalesceKey` with `coalesceWindowSeconds` collapses bursts for the same project, operation and code, and `threadKey` routes follow-up alerts into the open incident thread. Never interpolate a raw body, error or free-form message into the prompt.

Verify a single recovered warning stays quiet and three matching warnings in five minutes alert once. Test expected cancellation, an unrelated project and duplicate delivery (same delivery ID returns `duplicate`, a burst within the coalesce window returns `coalesced`, and a follow-up while the thread is open queues in that thread). A bounded log tail can miss bursts. Keep independent service health and deployment notifications enabled.

OpenShip reads container stdout and stderr. If a framework writes application logs only to an internal database, see [Instrument an app](../SKILL.md#instrument-an-app) for mirroring redacted 5xx diagnostics to stderr.

To pause delivery, set `enabled` to false on the exact subscription and disable the T3 task. Rotate both ends together and repeat verification after changing either URL or key. Before repeating `redalert_test`, settle or close any open test thread and use a distinct test operation or wait past OpenShip's quiet window.

## Allow a fix PR

The sample investigates only. After verifying delivery, an operator can authorize one repository at a time. Keep the incident agent’s OpenShip access read-only. Limit Git access to the target repository and protect the default branch.

1. Pause the project's subscription. In [schedule.json](schedule.json), replace **only the first line** of the decoded prompt with the text below. Fill in the trusted repository name from the project settings. Keep the rest of the prompt, all webhook filters and all deduplication settings.

   ```text
   The operator authorizes a tested fix and one PR in REPLACE_OWNER/REPLACE_REPO only if the Redalert skill's PR criteria are met. Work in this thread's isolated worktree and check for an existing incident branch or PR before creating a fresh branch from the remote default branch. Otherwise report why no PR is warranted. Stop at the PR.
   ```

2. For a new task, call `schedule_task` from a Default mode thread with `bindToCurrentThread: false`. For an existing Plan task, changing the prompt alone keeps Plan mode. If you only have MCP access, disable the old task, create a replacement in Default mode and verify a new signed channel with its new URL. Keep only one subscription active.

   To keep the existing URL, use an authenticated T3 WebSocket RPC client with orchestration read and operate permissions. Call `scheduledTasks.subscribe` to read the task and `scheduledTasks.upsert` to save its full configuration. Keep its ID, project, title, enabled state, model, runtime permissions and signed schedule. Omit the secret and secret reference to reuse the stored key. Apply the revised prompt and these fields, substituting the repository's actual remote default branch.

   ```json
   {
     "requireExisting": true,
     "interactionMode": "default",
     "threadMode": "new_thread",
     "workspaceStrategy": { "type": "worktree", "baseRef": "origin/main", "startFromOrigin": true }
   }
   ```

3. Read back the saved task. Verify the repository, worktree, mode, signature, filters and deduplication. Repeat the channel test before resuming the subscription. Settle or close any prior `redalert_test` thread first (and use a distinct test operation or wait past OpenShip's quiet window), then confirm that `redalert_test` produces a report without a push or PR.

To revoke PR access, pause the subscription, disable the fix task and stop its active runs. Restore the original prompt and `interactionMode: "plan"` on that task or switch back to the original Plan task. Enable and verify only the investigation task before resuming its subscription.
