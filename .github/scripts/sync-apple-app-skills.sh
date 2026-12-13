#!/bin/bash
# Sync the App Store Connect CLI skills and the MobileBuildMCP CLI skill from their latest upstream commits.
# Usage: sync-apple-app-skills.sh [asc-skills-ref] [mobilebuildmcp-ref]
set -euo pipefail
source "$(dirname "$0")/_helpers.sh"

PLUGIN=plugins/apple-app-skills
ASC_REPO=rorkai/app-store-connect-cli-skills
BUILD_REPO=getsentry/MobileBuildMCP
ASC_SKILLS=(asc-cli-usage asc-id-resolver asc-signing-setup asc-xcode-build asc-build-lifecycle asc-notarization asc-release-flow asc-testflight-orchestration asc-submission-health)

TARGET="$(mktemp -d)"
trap 'rm -rf "$TARGET"' EXIT

# Extract one upstream commit into its own folder and print that folder.
fetch() {
  local dir="$TARGET/${1##*/}"
  mkdir "$dir" && gh api "repos/$1/tarball/$2" | tar -xz --strip-components=1 -C "$dir" && echo "$dir"
}

ASC_SHA="$(gh api "repos/$ASC_REPO/commits/${1:-main}" -q .sha)"
BUILD_SHA="$(gh api "repos/$BUILD_REPO/commits/${2:-main}" -q .sha)"
ASC_SRC="$(fetch "$ASC_REPO" "$ASC_SHA")"
BUILD_SRC="$(fetch "$BUILD_REPO" "$BUILD_SHA")"

# Rewrite descriptions to the marketplace trigger style and apply local fixes. Every edit must match exactly once.
python3 - "$ASC_SRC/skills" "$BUILD_SRC/skills" <<'PY'
import re
import sys
from pathlib import Path

DESCRIPTIONS = {
    "asc-cli-usage": 'This skill should be used when the user asks to "use asc", "run an asc command", "configure asc authentication", or look up asc flags, output formats and pagination for App Store Connect.',
    "asc-id-resolver": 'This skill should be used when the user asks to "find an App Store Connect app ID", "resolve a build ID", or map app, build, version, group or tester names to the IDs asc commands need.',
    "asc-signing-setup": 'This skill should be used when the user asks to "set up code signing with asc", "create a provisioning profile", "rotate signing certificates", or register bundle IDs and capabilities for an Apple app.',
    "asc-xcode-build": 'This skill should be used when the user asks to "archive an iOS app", "export an IPA", "bump the build number", or build an IPA or PKG for App Store Connect, TestFlight or registered-device testing.',
    "asc-build-lifecycle": 'This skill should be used when the user asks to "check build processing", "find the latest build", "clean up old builds", or manage App Store Connect build retention with asc.',
    "asc-notarization": 'This skill should be used when the user asks to "notarize a Mac app with asc", "submit a notarization via asc CLI", or staple an Apple notarization ticket after an Xcode export.',
    "asc-release-flow": 'This skill should be used when the user asks to "release to the App Store", "submit an app for review", or stage a version, upload a build and publish an App Store release with asc.',
    "asc-testflight-orchestration": 'This skill should be used when the user asks to "distribute a TestFlight build", "add TestFlight testers", or manage beta groups and What to Test notes with asc.',
    "asc-submission-health": 'This skill should be used when the user asks to "check App Store submission readiness", "fix a failed App Store submission", or diagnose a stuck review, cancel a submission or decide on a retry with asc.',
    "mobilebuildmcp-cli": 'This skill should be used when the user asks to "build an iOS app", "run iOS tests", "debug a simulator app", "automate simulator UI", or use the MobileBuildMCP CLI for iOS, macOS, watchOS, tvOS or visionOS work.',
}

INTRO = "Use this skill when you need to notarize a macOS app for distribution outside the App Store.\n"
EDITS = {
    "asc-notarization/SKILL.md": [
        (INTRO, INTRO + "\nFor a full direct-download release with a DMG, a Sparkle appcast or the project's own release scripts, use `swift-skills:macos-release`.\n"),
        (
            """For DMG or PKG distribution, staple after creating the container:
```bash
# Create DMG
hdiutil create -volname "YourApp" -srcfolder "/tmp/YourAppExport/YourApp.app" -ov -format UDZO "/tmp/YourApp.dmg"
xcrun stapler staple "/tmp/YourApp.dmg"
```
""",
            """For DMG distribution, staple the app first. Then sign the DMG with Developer ID Application, notarize it and staple its own ticket:
```bash
hdiutil create -volname "YourApp" -srcfolder "/tmp/YourAppExport/YourApp.app" -ov -format UDZO "/tmp/YourApp.dmg"
codesign --sign "Developer ID Application: YOUR NAME (TEAM_ID)" --timestamp "/tmp/YourApp.dmg"
asc notarization submit --file "/tmp/YourApp.dmg" --wait
xcrun stapler staple "/tmp/YourApp.dmg"
```

For PKG distribution, sign and notarize the package as shown in PKG Notarization, then staple it with `xcrun stapler staple signed.pkg`.
""",
        ),
    ],
    "mobilebuildmcp-cli/SKILL.md": [
        (
            "Use MobileBuildMCP tools via the `mobilebuildmcp` executable instead of raw `xcodebuild`, `xcrun`, or `simctl`.",
            "Use the `mobilebuildmcp` executable for supported development commands on a Mac. Keep the host project's existing build, sandboxed test, and release scripts when they own signing, packaging or notarization.",
        )
    ],
    # Drop routes to upstream skills this plugin does not ship.
    "asc-xcode-build/SKILL.md": [
        (
            """`--team-id`. For device/profile reconciliation, isolated
signing, private publication, resumability, and live verification, use the
`asc-ad-hoc-distribution` skill instead of assembling those stages manually.
""",
            "`--team-id`.\n",
        )
    ],
    "asc-signing-setup/SKILL.md": [
        (
            """Review the plan before `--confirm`. Use the
`asc-ad-hoc-distribution` skill when these signing effects should be bound into
an end-to-end distribution plan hash.
""",
            "Review the plan before `--confirm`.\n",
        )
    ],
    "asc-release-flow/references/multi-item-submissions.md": [
        ("- Use `asc-in-app-events` for event readiness and `asc-metadata-sync` for Asset Library delivery and placement checks. Event", "- Event")
    ],
    "asc-submission-health/references/readiness-repairs.md": [
        ("Use `asc-screenshot-resize` or `asc-shots-pipeline` for screenshot production. Return here after the files", "Continue once the screenshot files")
    ],
}


def replace_once(text, old, new, where):
    """Replace one exact match of old, or stop the sync when upstream changed it.

    Args:
        text (str): Upstream file content.
        old (str): Exact text expected once in text.
        new (str): Replacement text.
        where (str): File label used in the error message.

    Returns:
        (str): Content with old replaced by new.
    """
    if text.count(old) != 1:
        sys.exit(f"ERROR: {where} expected one match for {old[:60]!r}, found {text.count(old)}")
    return text.replace(old, new)


asc_root, build_root = map(Path, sys.argv[1:3])
for rel in {*EDITS, *(f"{skill}/SKILL.md" for skill in DESCRIPTIONS)}:
    skill = rel.split("/")[0]
    path = (build_root if skill == "mobilebuildmcp-cli" else asc_root) / rel
    text = path.read_text()
    for old, new in EDITS.get(rel, []):
        text = replace_once(text, old, new, rel)
    if rel == f"{skill}/SKILL.md":
        _, header, body = text.split("---\n", 2)
        header, count = re.subn(r"^description: .*$", lambda _: f"description: {DESCRIPTIONS[skill]}", header, flags=re.M)
        if count != 1:
            sys.exit(f"ERROR: {skill} frontmatter expected one description line, found {count}")
        text = f"---\n{header}---\n{body}"
    path.write_text(text)
PY

for skill in "${ASC_SKILLS[@]}" mobilebuildmcp-cli; do
  src="$ASC_SRC"
  [[ "$skill" == mobilebuildmcp-cli ]] && src="$BUILD_SRC"
  cp "$src/LICENSE" "$src/skills/$skill/LICENSE"
  sync_skill "$src/skills/$skill" "$PLUGIN/skills/$skill" MIT
done

printf '{\n  "%s": "%s",\n  "%s": "%s"\n}\n' "$BUILD_REPO" "$BUILD_SHA" "$ASC_REPO" "$ASC_SHA" >"$REPO_ROOT/$PLUGIN/upstream.json"
echo "Done syncing apple-app-skills at $ASC_REPO@$ASC_SHA and $BUILD_REPO@$BUILD_SHA."
