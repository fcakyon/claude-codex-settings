# Google Drive scope and data checks

Use the production project's submitted scopes and capture the authorization URL from the app's own connect flow. Check both the requested scope set and the scopes Google returned. The token response can include earlier grants.

| User action | Permission to evaluate | Test evidence |
| --- | --- | --- |
| Choose an individual file | Prefer the non-sensitive `drive.file` scope with Google Picker. It permits access to files created by the app or explicitly shared with it. | With a fresh reviewer grant and two synthetic files, pick A, read it through the app, and verify the app cannot read unshared B by ID. |
| Search the user's Drive beyond selected files | Document why per-file selection cannot implement the feature. `drive.readonly` is restricted and includes file contents. `drive.metadata.readonly` is also restricted and covers metadata. | From a search-enabled test account, find an unpicked synthetic file. Show the actual metadata or content the feature uses. Check that a Picker-only account never requests the broader scope and cannot invoke restricted search. |

Use a key restricted to the application's web origins and the Picker API when using a browser Picker key. Verify the Picker's project number and OAuth client belong to the reviewed project. Keep the access token used by Picker scoped to the feature. [Drive scope reference](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) · [Picker setup](https://developers.google.com/workspace/drive/picker/guides/overview)

Trace a synthetic file through the server, cache or index, logs and any downstream processor. Compare what actually travels and persists with the disclosures about purpose, access, transfers, retention and deletion. Exercise disconnect, Google-side revocation and the advertised deletion action separately. Check access after revocation and the fate of retained copies against the stated policy. [Workspace API user data policy](https://developers.google.com/workspace/workspace-api-user-data-developer-policy)

For restricted data stored on or transmitted through a server, check Google's assessment instructions and applicable exceptions. A reviewer entitlement controls access to the feature. Google determines the assessment requirements. Record the scope inventory, data flow, test results and any assessor evidence still due. [Restricted-scope verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification)

## Check the authorization request

In the application's integration tests, obtain the authorization URL from its real connect handler for each account type. Compare only its scope parameter with the reviewed set for that flow. Keep the URL, OAuth state and tokens out of CI logs. For example, for a Picker-only connection that requests identity and per-file access:

```js
import assert from "node:assert/strict"

const expected = ["openid", "email", "profile", "https://www.googleapis.com/auth/drive.file"]
const scopes = new URL(authUrl).searchParams.get("scope") ?? ""
assert.deepEqual(new Set(scopes.split(/\s+/).filter(Boolean)), new Set(expected))
```

Use the app's exact scope strings and add cases for gated search and ordinary sign-in. A passing test checks the URL built by that code. Compare the live Cloud submission and consent text separately. CI reports and synthetic permission tests support the assessor's review.
