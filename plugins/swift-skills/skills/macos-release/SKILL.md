---
name: macos-release
description: This skill should be used when the user asks to "sign a Mac app", "notarize a DMG", "publish a macOS release", "fix a Mac download", or verify or rotate a Sparkle update key.
---

# macOS release

Use the project's release script on its supported Mac runner. Direct downloads use Developer ID and the Apple notary service. App Store, TestFlight and `asc` CLI notarization have their own release paths in the `apple-app-skills` plugin (`asc-notarization`, `asc-release-flow`, `asc-testflight-orchestration`, `asc-submission-health`).

## Before building

- Check the latest public release, the web download URL and the installed app's `SUFeedURL` and `SUPublicEDKey`. Record the expected display name, DMG filename, version, build number and architectures. A new release needs a higher build number than the app it replaces.
- Confirm the Mac runner works, Xcode tools are available, and the Developer ID Application identity and Apple notary credentials work in the same user and keychain context as the release. Use the configured CI secrets or Keychain profile. If a hosted runner cannot start, use the project's authorized Mac runner with an isolated checkout. If a profile is rejected, check the team and key or password used by that profile before building again.
- Keep the Apple signing identity, Apple notary credentials, publication token and Sparkle private key separate. Pass existing secrets through the release runner's secret store and temporary files with restricted access. Keep them out of chat, command logs and source. If a credential is missing, use the available secure input mechanism.
- On a headless CI runner, set `umask 077`, keep a temporary keychain and the decoded `.p12` and `.p8` files in a private temporary folder, and delete both in an `EXIT` trap. Delete the `.p12` right after import and the `.p8` right after storing it as a `notarytool store-credentials` profile in that keychain, before the build starts.
- Unlock that keychain and run `security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k <keychain-password> <keychain>` so `codesign` can use the key without a prompt. Pass `--keychain` to `notarytool store-credentials` and `notarytool submit` so the profile goes away with that keychain, and to `codesign` or add the keychain to the search list so it finds the identity.

## Sign, notarize and publish

1. Sign nested code from the inside out, then the app bundle, with Developer ID Application. For an embedded `Sparkle.framework`, sign `XPCServices/Installer.xpc`, then `XPCServices/Downloader.xpc` with `--preserve-metadata=entitlements` so it keeps its network entitlement, then `Autoupdate` and `Updater.app`, and the framework bundle last. Use a secure timestamp and Hardened Runtime on every executable target. Check required entitlements, the bundle ID, version and architecture on the built app.
2. Before waiting on Apple, sign a small temporary file with the Sparkle private key and verify it against the app's `SUPublicEDKey`, so a mismatched key fails in seconds instead of after notarization.
3. If the release needs a stapled ticket on the inner app, submit a ZIP made with `ditto -c -k --keepParent`, wait until accepted, then staple the app before packaging. Sign the finished DMG, submit it and staple its own ticket. If the submission is still in progress, resume it by ID. If Apple rejects it, read its notary log before retrying.
4. Generate the Sparkle enclosure from the final stapled archive, since stapling changes the bytes. Use the exact published filename and versioned URL, byte length and EdDSA signature. Verify the signature against the key embedded in the app. Apply any signed-feed policy already used by installed releases.
5. Publish the archive before making the feed or website point to it. Fetch the public artifact from the same link users click. Check the response filename, compare its SHA-256 with the verified artifact, and verify the public feed refers to those bytes. Test installation or relaunch on a suitable test Mac when the release changes installation behavior.

When the app offers a manual **Check for Updates** item next to silent background updates, implement both `updater(_:willInstallUpdateOnQuit:immediateInstallationBlock:)` and `updater(_:shouldPostponeRelaunchForUpdate:untilInvokingBlock:)` on `SPUUpdaterDelegate`. Otherwise an open Sparkle window can relaunch the app during an active session or call. Hide or disable the manual check once a downloaded update is waiting to install.

## Verify the artifact

Run on macOS for a DMG with one app at its top level. Run the command from this skill directory or use the script’s full path. Pass the appcast when the project uses Sparkle.

```sh
bash scripts/verify-dmg.sh --bundle-name Product.app --executable-name Product Product.dmg appcast.xml
```

The script mounts the image read-only and checks the disk image signature, stapled ticket, Gatekeeper assessment and app signature. Use `--bundle-name` for the actual app filename Finder should show. The DMG filename and display metadata can pass while the mounted app still has an old name. With an appcast, the script also checks the enclosure's filename, version, build, size and EdDSA signature. Open the mounted image on a test Mac after a layout change and check that the next action is obvious.

## Correct a public filename or rotate a key

For a product rename, use `--executable-name` when the process name is part of the release contract. Upgrade the previous signed build in its original folder and check the running bundle URL and executable after relaunch. Exercise the disk image and updater separately when they own different install paths. Preserve the signing identity, bundle identifier and existing grants for a branding change. Verify that an occupied destination survives and a failed relaunch leaves a usable installation.

- A filename-only change can reuse the signed and stapled bytes. Upload the correct filename, confirm the digest and `Content-Disposition`, then update the download links, appcast enclosure and future packaging. Preserve existing versioned download links when bookmarks or cached feeds still use them.
- If the Sparkle private key is unavailable, check the installed Sparkle version and configuration before choosing a migration. For supported Developer ID app updates, keep the trusted Apple signing identity while changing the Sparkle key. Pre-extraction verification requires a Developer ID-signed DMG for that fallback. Signed feeds have additional restrictions. Verify an upgrade from the actual previous public build in an isolated fixture before publishing a rotation. A signature that verifies with the new bundle's key alone does not prove old clients can upgrade.

[Apple notarization guide](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution) · [Sparkle publishing guide](https://sparkle-project.org/documentation/publishing/) · [Sparkle key rotation](https://sparkle-project.org/documentation/#rotating-signing-keys)
