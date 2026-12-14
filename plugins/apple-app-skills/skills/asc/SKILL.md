---
name: asc
description: This skill should be used when the user asks to "use asc", "run an asc command", "configure asc authentication", "find an App Store Connect app ID", "set up code signing with asc", "archive an iOS app", "notarize a Mac app with asc", "distribute a TestFlight build", "release to the App Store", or check App Store submission readiness with asc.
license: MIT
---

# App Store Connect CLI (`asc`)

Use this router to pick the matching `asc` workflow guide and read only that file under `references/`.

For direct-download Mac releases (DMG packaging, Sparkle appcasts or project release scripts), use `swift-skills:macos-release`.

| Workflow | Use when | Guide |
| --- | --- | --- |
| CLI usage and auth | Discover commands and schemas, pick native verbs, configure auth or Apple Ads, set timeouts | [references/cli-usage.md](references/cli-usage.md) |
| ID resolver | Resolve app, build, version, IAP, subscription, TestFlight and submission IDs | [references/id-resolver.md](references/id-resolver.md) |
| Signing setup | Register bundle IDs, enable capabilities, manage certificates, profiles and `asc signing sync` | [references/signing-setup.md](references/signing-setup.md) |
| Xcode build and export | Manage version/build numbers, run `asc xcode build`/`archive`/`export`, `.pkg` and portable iOS builds | [references/xcode-build.md](references/xcode-build.md) |
| Build lifecycle | Track build processing, pick next build numbers, inspect TestFlight state and expire builds | [references/build-lifecycle.md](references/build-lifecycle.md) |
| Notarization (Developer ID) | Archive and export Mac apps with Developer ID, notarize `.zip`/`.dmg`/`.pkg` and staple | [references/notarization.md](references/notarization.md) |
| App Store release flow | Stage metadata, attach builds, run readiness validation, submit and handle multi-item releases | [references/release-flow.md](references/release-flow.md) |
| TestFlight orchestration | Export TestFlight config, manage groups and testers, distribute builds and update test notes | [references/testflight-orchestration.md](references/testflight-orchestration.md) |
| Submission health | Diagnose blocked versions, repair readiness, prepare digital goods, monitor or cancel reviews | [references/submission-health.md](references/submission-health.md) |
