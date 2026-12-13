---
name: google-oauth-verification-demo
description: This skill should be used when the user asks to "record a Google OAuth verification video", "demonstrate Google permissions", or "prepare reviewer access instructions".
---

# Record a Google OAuth verification demo

> [!NOTE]
> **Branding-only verification requires no demo video and no CASA audit.** Non-sensitive sign-in apps using only `openid`, `email`, and `profile` scopes need only **Branding Verification** in Verification Center (verified domain ownership in Search Console, live homepage and `/privacy`, and **Audience** switched to **In production**). Follow the sensitive and restricted-scope verification workflow below only when an app requests broader Google API scopes.

## Decide what to show

Read the verification email and the submitted scopes in the production project's Verification Center. Match the client ID from the app's authorization request to the client in Console. For each sign-in or incremental connection flow, write down the exact scope, the button that requests it, Google's permission label and the visible result. Include previously approved permissions when Google asks to see them. A roadmap feature or a different project's grant does not belong in the recording. [Google's demo guidance](https://support.google.com/cloud/answer/13804565?hl=en)

Test the **reviewer's** normal sign-in method with an isolated, non-admin account and synthetic content. If the app uses Google sign-in, test the Google credentials through that button. An app-local password endpoint tests a different method. If the submitted name differs from the live name, inspect Branding and Verification Center. When Google is serving a previously verified brand during review, show the saved name and status, then the real consent screen.

## Record the real journey

Use the project's supported browser connection in a dedicated tab. With agent-browser, start on the open page, record at normal speed with the pointer visible, and stop after the result. Run the intervening clicks in the **same session and tab**. FFmpeg must be available where the recorder runs.

```sh
agent-browser --session "$review_session" record start "$clip_dir/oauth-review.mp4" --fps 24 --cursor
# Perform the sign-in, consent and feature actions here.
agent-browser --session "$review_session" record stop
```

1. Show the app name and production entry point. Choose the reviewer identity and keep Google's consent UI in English. Show the production client ID when requested, without exposing callback codes or tokens.
2. Follow each feature's normal connect button. Show the entire consent screen. Open **See access details** for each new permission. Expand the prior-access services list and click each permission there too. Scroll long dialogs so the explanation is readable before moving on.
3. Show what the app actually does with each permission. For example, open a matched synthetic email, inspect a synced calendar event, or create a Meet invitation to the test account's own alias. For Drive, use the [Drive checklist](../casa-audit/references/google-drive.md) when that integration is in the submission.
4. With a fresh test grant, record consent, return to the app and use the feature. With an already connected test account, identify prior grants on screen. If the walkthrough inspects and cancels a repeat request, say so and demonstrate the working connection. Use a fresh fixture when the reviewer needs to see a first grant. Disconnect or revoke only an account intended for that test.
5. Trim idle waits. Preserve actual clicks, redirects and reading time in the export.

## Protect personal details and check playback

Keep the synthetic workspace visible, including the reviewer address, aliases, sender, recipient, dates, guest list and resulting links or controls. Keep Google's app name, warning and permission text readable. Exclude password entry, recovery codes, tokens and personal browser chrome. Where a personal address appears in a warning or account picker, cover only that address or unrelated identity. Check the frames immediately before and after each redirect and scroll. Password-manager popups can appear between those frames even when the page looks clean afterward.

Review the export visually. Use OCR to find exposed personal addresses and check that synthetic test addresses remain readable. When upload is authorized, select **Unlisted**, verify signed-out playback of the exact video ID, and copy the link and timestamps. Provide the app URL, sign-in button, steps and expected synthetic result. Share test credentials only with the verified recipient through the authorized review channel.
