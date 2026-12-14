#!/bin/bash
# Sync the merged App Store Connect CLI skill and MobileBuildMCP CLI skill from upstream commits.
# Usage: sync-apple-app-skills.sh [asc-skills-ref] [mobilebuildmcp-ref]
set -euo pipefail
source "$(dirname "$0")/_helpers.sh"

PLUGIN=plugins/apple-app-skills
ASC_REPO=rorkai/app-store-connect-cli-skills
BUILD_REPO=getsentry/MobileBuildMCP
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
ASC_OUT="$TARGET/asc"

# Merge the asc-* skills into one router skill plus references/ and patch mobilebuildmcp-cli.
python3 - "$ASC_SRC" "$BUILD_SRC/skills" "$ASC_OUT" <<'PY'
import re
import shutil
import sys
from pathlib import Path

ASC_SLUGS = (
    ("cli-usage", "CLI usage and auth", "Discover commands and schemas, pick native verbs, configure auth or Apple Ads, set timeouts"),
    ("id-resolver", "ID resolver", "Resolve app, build, version, IAP, subscription, TestFlight and submission IDs"),
    ("signing-setup", "Signing setup", "Register bundle IDs, enable capabilities, manage certificates, profiles and `asc signing sync`"),
    ("xcode-build", "Xcode build and export", "Manage version/build numbers, run `asc xcode build`/`archive`/`export`, `.pkg` and portable iOS builds"),
    ("build-lifecycle", "Build lifecycle", "Track build processing, pick next build numbers, inspect TestFlight state and expire builds"),
    ("notarization", "Notarization (Developer ID)", "Archive and export Mac apps with Developer ID, notarize `.zip`/`.dmg`/`.pkg` and staple"),
    ("release-flow", "App Store release flow", "Stage metadata, attach builds, run readiness validation, submit and handle multi-item releases"),
    ("testflight-orchestration", "TestFlight orchestration", "Export TestFlight config, manage groups and testers, distribute builds and update test notes"),
    ("submission-health", "Submission health", "Diagnose blocked versions, repair readiness, prepare digital goods, monitor or cancel reviews"),
)
SLUG_NAMES = {slug for slug, _, _ in ASC_SLUGS}
SLUG_ALT = "|".join(sorted(SLUG_NAMES))
CROSS_LINK_RE = re.compile(rf"`asc-({SLUG_ALT})`")
LEFTOVER_RE = re.compile(rf"asc-(?:{SLUG_ALT})\b")

MOBILE_DESC = (
    'This skill should be used when the user asks to "build an iOS app", "run iOS tests", '
    '"debug a simulator app", "automate simulator UI", or use the MobileBuildMCP CLI for iOS, '
    'macOS, watchOS, tvOS or visionOS work.'
)
ASC_DESC = (
    'This skill should be used when the user asks to "use asc", "run an asc command", '
    '"configure asc authentication", "find an App Store Connect app ID", "set up code signing with asc", '
    '"archive an iOS app", "notarize a Mac app with asc", "distribute a TestFlight build", '
    '"release to the App Store", or check App Store submission readiness with asc.'
)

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
        ),
        (
            "Verify profiles with the `asc-signing-setup` skill.",
            "Verify profiles with [signing-setup.md](signing-setup.md).",
        ),
    ],
    "asc-testflight-orchestration/SKILL.md": [
        ("use the ID resolver skill when needed", "use [id-resolver.md](id-resolver.md) when needed")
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


def apply_edits(root, rel):
    """Read root/rel and apply any matching EDITS."""
    text = (root / rel).read_text()
    for old, new in EDITS.get(rel, []):
        text = replace_once(text, old, new, rel)
    return text


def rewrite_cross_links(text, depth_prefix, where):
    """Rewrite cross-skill asc-* mentions to reference file links and reject leftovers.

    Args:
        text (str): Markdown text to update.
        depth_prefix (str): Relative prefix back to references/.
        where (str): File label used in the error message.

    Returns:
        (str): Updated markdown text.
    """
    text = CROSS_LINK_RE.sub(rf"[\1.md]({depth_prefix}\1.md)", text)
    if leftover := LEFTOVER_RE.findall(text):
        sys.exit(f"ERROR: leftover asc-* reference in {where}: {leftover}")
    return text


asc_repo, build_root, asc_out = map(Path, sys.argv[1:4])
asc_root = asc_repo / "skills"

# Update mobilebuildmcp-cli in place inside build_root.
mb_rel = "mobilebuildmcp-cli/SKILL.md"
mb_text = apply_edits(build_root, mb_rel)
_, header, body = mb_text.split("---\n", 2)
header, count = re.subn(r"^description: .*$", lambda _: f"description: {MOBILE_DESC}", header, flags=re.M)
if count != 1:
    sys.exit(f"ERROR: mobilebuildmcp-cli frontmatter expected one description line, found {count}")
(build_root / mb_rel).write_text(f"---\n{header}---\n{body}")

# Build merged plugins/apple-app-skills/skills/asc staging folder.
refs_out = asc_out / "references"
refs_out.mkdir(parents=True, exist_ok=True)
shutil.copy2(asc_repo / "LICENSE", asc_out / "LICENSE")

router_rows = []
for slug, title, summary in ASC_SLUGS:
    skill_dir = f"asc-{slug}"
    raw_skill = apply_edits(asc_root, f"{skill_dir}/SKILL.md")
    if raw_skill.startswith("---\n"):
        _, _, body = raw_skill.split("---\n", 2)
    else:
        body = raw_skill
    body = body.lstrip("\n").replace("[references/", f"[{slug}/").replace("](references/", f"]({slug}/")
    body = rewrite_cross_links(body, "", f"{skill_dir}/SKILL.md")
    (refs_out / f"{slug}.md").write_text(body)

    upstream_refs = asc_root / skill_dir / "references"
    if upstream_refs.is_dir():
        dest_sub = refs_out / slug
        dest_sub.mkdir(parents=True, exist_ok=True)
        for ref_file in sorted(upstream_refs.rglob("*")):
            if not ref_file.is_file():
                continue
            rel_sub = ref_file.relative_to(asc_root)
            depth_prefix = "../" * len(ref_file.relative_to(upstream_refs).parts)
            ref_text = apply_edits(asc_root, str(rel_sub))
            ref_text = rewrite_cross_links(ref_text, depth_prefix, str(rel_sub))
            target_file = dest_sub / ref_file.relative_to(upstream_refs)
            target_file.parent.mkdir(parents=True, exist_ok=True)
            target_file.write_text(ref_text)

    router_rows.append(f"| {title} | {summary} | [references/{slug}.md](references/{slug}.md) |")

router_skill = (
    "---\n"
    "name: asc\n"
    f"description: {ASC_DESC}\n"
    "license: MIT\n"
    "---\n\n"
    "# App Store Connect CLI (`asc`)\n\n"
    "Use this router to pick the matching `asc` workflow guide and read only that file under `references/`.\n\n"
    "For direct-download Mac releases (DMG packaging, Sparkle appcasts or project release scripts), use `swift-skills:macos-release`.\n\n"
    "| Workflow | Use when | Guide |\n"
    "| --- | --- | --- |\n"
    + "\n".join(router_rows)
    + "\n"
)
(asc_out / "SKILL.md").write_text(router_skill)
PY

rm -rf "$REPO_ROOT/$PLUGIN"/skills/asc-*
sync_skill "$ASC_OUT" "$PLUGIN/skills/asc" MIT

cp "$BUILD_SRC/LICENSE" "$BUILD_SRC/skills/mobilebuildmcp-cli/LICENSE"
sync_skill "$BUILD_SRC/skills/mobilebuildmcp-cli" "$PLUGIN/skills/mobilebuildmcp-cli" MIT

printf '{\n  "%s": "%s",\n  "%s": "%s"\n}\n' "$BUILD_REPO" "$BUILD_SHA" "$ASC_REPO" "$ASC_SHA" >"$REPO_ROOT/$PLUGIN/upstream.json"
echo "Done syncing apple-app-skills at $ASC_REPO@$ASC_SHA and $BUILD_REPO@$BUILD_SHA."
