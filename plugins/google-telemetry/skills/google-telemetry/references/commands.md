# Reporting recipes

Replace example property IDs, dates and domains. Use JSON stdout and inspect the CLI exit code. These commands read data, except the Admin and sitemap write recipes. Keep the raw API metadata when summarizing results.

## Discover the app

```bash
google-analytics-cli accounts
google-analytics-cli property 123456789
google-analytics-cli data-streams 123456789
google-analytics-cli custom-dims 123456789
google-search-console-cli sites
```

Before adding a custom dimension, list the existing ones with `admin-custom-dimensions 123456789` and reuse them, since GA4 caps them per property.

Use `metadata` to find exact standard/custom reporting names and `check-compatibility --dimensions ... --metrics ...` when a combination is uncertain. Do not dump the whole metadata response when a targeted lookup suffices.

## Daily activity and events

```bash
google-analytics-cli report 123456789 \
  --dimensions date \
  --metrics activeUsers,totalUsers,sessions,eventCount \
  --date-ranges '[{"startDate":"2026-10-17","endDate":"2026-10-23"}]' \
  --limit 100 --return-property-quota

google-analytics-cli report 123456789 \
  --dimensions eventName \
  --metrics eventCount,totalUsers \
  --date-ranges '[{"startDate":"2026-10-17","endDate":"2026-10-23"}]' \
  --limit 100 --return-property-quota
```

For whole-interval totals, use a `batch-report` request with no dimensions. Do not add daily distinct users:

```bash
google-analytics-cli batch-report 123456789 \
  --requests '[{"dateRanges":[{"startDate":"2026-10-17","endDate":"2026-10-23"}],"metrics":[{"name":"activeUsers"},{"name":"totalUsers"},{"name":"sessions"},{"name":"eventCount"}],"returnPropertyQuota":true}]'
```

`batch-report` accepts at most five report requests. `report` pagination uses `--limit` and `--offset`. Filter website reports with `hostName` if the property receives several hosts.

## Versions and outcomes

After confirming a custom user dimension named `extension_version` exists:

```bash
google-analytics-cli report 123456789 \
  --dimensions customUser:extension_version,eventName \
  --metrics totalUsers,eventCount \
  --date-ranges '[{"startDate":"2026-10-22","endDate":"2026-10-24"}]' \
  --dimension-filter '{"filter":{"fieldName":"customUser:extension_version","stringFilter":{"matchType":"EXACT","value":"1.0.9"}}}' \
  --limit 100 --return-property-quota
```

The dimension and version are examples, not defaults for other apps. For an event-scoped release parameter, use its discovered `customEvent:` name. Registered dimensions may not cover earlier events. Query event names and parameters used by the actual app rather than assuming `purchase`, `playback_started` or `form_submit` exists or represents success.

```bash
google-analytics-cli realtime 123456789 \
  --dimensions eventName --metrics eventCount \
  --limit 50 --return-property-quota
```

Realtime has a smaller dimension/metric catalog than core reports, and `eventName` cannot be combined with `activeUsers`. Query `activeUsers` by `unifiedScreenName` or `minutesAgo` instead. Check its schema rather than sending every core custom dimension. The current CLI does not expose alpha funnels. For ordered journeys use Google's [runFunnelReport](https://developers.google.com/analytics/devguides/reporting/data/v1/rest/v1alpha/properties/runFunnelReport) via an authorized raw request, or state that a true funnel was not queried. Independent event counts are not an ordered funnel.

## Admin writes

The CLI cannot write. Run this only when the user asks for the change, and replace the example key event with the requested one. Use a raw Admin API call with the service account key, and never print the key or tokens. Non-interactive shells skip `~/.bashrc`, so set `GOOGLE_APPLICATION_CREDENTIALS=<key path>` on the command when it is unset:

```bash
uv run --with google-auth --with requests python -I - <<'PY'
import os
from google.oauth2 import service_account
from google.auth.transport.requests import AuthorizedSession

creds = service_account.Credentials.from_service_account_file(
    os.environ["GOOGLE_APPLICATION_CREDENTIALS"],
    scopes=["https://www.googleapis.com/auth/analytics.edit"],
)
r = AuthorizedSession(creds).post(
    "https://analyticsadmin.googleapis.com/v1beta/properties/123456789/keyEvents",
    json={"eventName": "sign_up"},
)
print(r.status_code, r.text)
PY
```

## Search totals, dates, queries and pages

```bash
google-search-console-cli query sc-domain:example.com \
  --start-date 2026-10-17 --end-date 2026-10-23 \
  --type web --data-state final

google-search-console-cli query sc-domain:example.com \
  --start-date 2026-10-17 --end-date 2026-10-23 \
  --dimensions date --type web --data-state final --row-limit 100

google-search-console-cli query sc-domain:example.com \
  --start-date 2026-10-17 --end-date 2026-10-23 \
  --dimensions query --type web --data-state final --row-limit 100

google-search-console-cli query sc-domain:example.com \
  --start-date 2026-10-17 --end-date 2026-10-23 \
  --dimensions page --type web --data-state final --row-limit 100
```

The first call returns property totals without a dimension. Query rows exclude anonymized queries and need not sum to those totals. Page grouping changes aggregation too. Do not average row CTR or position values to reconstruct the property's weighted metrics. To page, add `--start-row 100` with the same row limit, dates and filters. Google's limit is 25,000 rows per request. `--all` auto-paginates in 25,000-row pages, ignores `--row-limit`, does not guarantee every Google row and drops freshness metadata in this CLI's combined result. Prefer explicit pages when freshness matters.

Use `--data-state all` for fresh data only when partial results are useful and labeled. Dates use Search Console's Pacific time zone. Query by date to discover the returned interval instead of assuming the requested end date is finalized.

## Index state and sitemaps

```bash
google-search-console-cli inspect sc-domain:example.com https://example.com/en
google-search-console-cli sitemaps sc-domain:example.com
```

Always pass the exact `siteUrl` returned by `google-search-console-cli sites`. Domain properties (`sc-domain:example.com`) and URL-prefix properties (`https://example.com/`) are distinct resources, and mismatched forms return HTTP 403. Inspect only relevant URLs because URL Inspection has a separate quota. These are Google's recorded index state and sitemap reads. They neither test a live rendered page nor request indexing. Bulk Page Indexing and Links UI reports have no equivalent endpoint in the documented Search Console API. Use `site-add` or `site-remove` when the authenticated identity is the account whose property list should change. Those commands do not grant verified ownership or add the property to another account. Use the Search Console web UI to verify ownership when necessary or grant access to a service account.

### Search Console sitemap writes

`google-search-console-cli` cannot submit or delete sitemaps. Run this only when the user asks for the change, replacing the example `siteUrl` and sitemap URL with the requested values. Non-interactive shells skip `~/.bashrc`, so set `GOOGLE_APPLICATION_CREDENTIALS=<key path>` on the command when it is unset:

```bash
uv run --with google-auth --with requests python -I - <<'PY'
import os
from urllib.parse import quote
from google.oauth2 import service_account
from google.auth.transport.requests import AuthorizedSession

site_url = quote("sc-domain:example.com", safe="")
feedpath = quote("https://example.com/sitemap.xml", safe="")
creds = service_account.Credentials.from_service_account_file(
    os.environ["GOOGLE_APPLICATION_CREDENTIALS"],
    scopes=["https://www.googleapis.com/auth/webmasters"],
)
session = AuthorizedSession(creds)
# Use session.put(...) to submit a sitemap, or session.delete(...) to delete one.
r = session.put(f"https://www.googleapis.com/webmasters/v3/sites/{site_url}/sitemaps/{feedpath}")
print(r.status_code, r.text)
PY
```

## Audit setup and synthetic journeys

Run the read-only audit with Node.js 22 or later and `google-analytics-cli`. Repeat the event and dimension flags as needed. Omit them to check stream mapping and whether the stream has any observations. The audit scopes the report by stream ID, which also covers events sent by Measurement Protocol without a hostname.

```sh
node <skill-dir>/scripts/audit-ga4.mjs \
  --property 123456789 --origin https://example.com \
  --activation playback_start --friction ux_friction --dimension friction_reason
```

Pass `--trace <file>` by itself for an offline audit. Define expectations for each synthetic step in a JSON array. The example expects a real screen view, then checks that an automatic renewal records neither a viewer attempt nor a new start.

```json
[
  {
    "expectedCounts": {"page_view": 1},
    "allowedLocations": ["https://example.com/"],
    "allowedTitles": ["Example"],
    "events": [{"name": "page_view", "location": "https://example.com/", "title": "Example"}]
  },
  {
    "expectedCounts": {"page_view": 0, "playback_attempt": 0, "playback_start": 0, "playback_renewal": 1},
    "allowedLocations": ["https://example.com/"],
    "allowedTitles": ["Example"],
    "events": [{"name": "playback_renewal", "location": "https://example.com/", "title": "Example"}]
  }
]
```

For direct browser GA4 requests, replace a step’s `events` with `requests`, an array of objects containing the captured `url` and optional form-encoded `body`. The audit decodes the query and each line of a batched body. Use `events` for payloads your app or browser fixture already decoded. Include the location and title on each event when verifying those fields. Checks report step numbers and event names without printing page locations or titles. The script returns 0 for a clear result, 1 for findings, or 2 when inputs or API access prevent the audit.
