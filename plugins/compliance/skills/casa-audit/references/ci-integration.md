# Weekly Security & CASA CI Integration

Run automated dependency scanning, CASA policy checks, and passive DAST weekly so security regressions surface between assessments.

## OpenShip Actions Example (`.openship/workflows/security.yml`)

```yaml
name: Security
on:
  schedule:
    - cron: "0 4 * * 1"
  workflow_dispatch:
env:
  BASELINE_URL: https://app.example.com
permissions:
  contents: read
jobs:
  go-vuln:
    runs-on: [self-hosted, openship, linux]
    container: golang:1.27.4-alpine3.23
    defaults:
      run:
        working-directory: apps/server
    steps:
      - run: apk add --no-cache git nodejs
        working-directory: /
      - uses: actions/checkout@v7
      - name: Run govulncheck
        run: go run golang.org/x/vuln/cmd/govulncheck@v1.10.0 ./...
  npm-audit:
    runs-on: [self-hosted, openship, linux]
    container: node:24-bookworm
    steps:
      - uses: actions/checkout@v7
      - name: Audit production npm dependencies
        working-directory: apps/web
        run: npm audit --omit=dev --audit-level=moderate
  dast-zap:
    runs-on: [self-hosted, openship, linux]
    container: ghcr.io/zaproxy/zaproxy@sha256:d0fa70b1d435b883ed66ab97f8b50a5406dc75e9fbaeef80a8884293c8f9437c
    timeout-minutes: 15
    steps:
      - name: Run passive OWASP ZAP baseline scan
        run: |
          mkdir -p /tmp/zap-wrk
          cd /tmp/zap-wrk
          zap-baseline.py -t "$BASELINE_URL" -m 2 -T 10 -I
```

> [!NOTE]
> The official `ghcr.io/zaproxy/zaproxy:stable` container does not include Node.js for JavaScript checkout actions (`actions/checkout`). Keep `dast-zap` self-contained without `actions/checkout`, or mount a ZAP rules file inside a Node-enabled runner image.

Set the module and package paths to the directories containing the application's Go module and npm lockfile. Point the passive baseline at an authorized deployment. Refresh the scanner version and container digest when adopting tool updates. The baseline's `-I` keeps warnings visible without failing the job on warnings alone. Run the [per-flow scope assertion](google-drive.md#check-the-authorization-request) alongside the app’s integration tests.

Check the registered workflow and its latest scheduled run. Confirm that every expected job started and completed. A manual dispatch only verifies that invocation. If the scheduler is waiting for approval, inspect its admission reason and the workflow’s audience, fork policy and approval mode before changing access.

## GitHub Actions Usage with `casa-audit.mjs`

```yaml
- uses: actions/setup-node@v4
  with:
    node-version: 22
- name: Run CASA audit
  run: |
    node path/to/plugins/compliance/scripts/casa-audit.mjs \
      --url https://app.example.com \
      --repo . \
      --fail-on high \
      --markdown
```
