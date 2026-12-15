#!/bin/bash
# Sync SwiftUI, Swift Concurrency, and Swift Testing skills from upstream commits.
# Usage: bash .github/scripts/sync-swift-skills.sh [swiftui-ref] [concurrency-ref] [testing-ref]
set -euo pipefail
source "$(dirname "$0")/_helpers.sh"

PLUGIN="plugins/swift-skills"
SWIFTUI_REPO="twostraws/SwiftUI-Agent-Skill"
CONCURRENCY_REPO="AvdLee/Swift-Concurrency-Agent-Skill"
TESTING_REPO="AvdLee/Swift-Testing-Agent-Skill"

TARGET="$(mktemp -d)"
trap 'rm -rf "$TARGET"' EXIT

fetch_repo() {
  local repo="$1"
  local ref="$2"
  local name="${repo##*/}"
  local sha
  sha="$(gh api "repos/$repo/commits/$ref" -q .sha)"
  if [[ ! "$sha" =~ ^[0-9a-f]{40}$ ]]; then
    echo "ERROR: unexpected commit SHA for $repo@$ref: $sha" >&2
    exit 1
  fi
  mkdir -p "$TARGET/$name"
  gh api "repos/$repo/tarball/$sha" | tar -xz --strip-components=1 -C "$TARGET/$name"
  echo "$sha"
}

SWIFTUI_SHA="$(fetch_repo "$SWIFTUI_REPO" "${1:-main}")"
CONCURRENCY_SHA="$(fetch_repo "$CONCURRENCY_REPO" "${2:-main}")"
TESTING_SHA="$(fetch_repo "$TESTING_REPO" "${3:-main}")"

python3 - "$TARGET/SwiftUI-Agent-Skill" "$TARGET/Swift-Concurrency-Agent-Skill" "$TARGET/Swift-Testing-Agent-Skill" <<'PY'
import re
import shutil
import sys
from pathlib import Path

swiftui_root, conc_root, test_root = map(Path, sys.argv[1:4])

def replace_once(text: str, old: str, new: str, where: str) -> str:
    count = text.count(old)
    if count != 1:
        sys.exit(f"ERROR: {where} expected one match for {old!r}, found {count}")
    return text.replace(old, new)

def stage_license(repo_root: Path, skill_dir: Path, label: str) -> Path:
    skill_md = skill_dir / "SKILL.md"
    license_file = repo_root / "LICENSE"
    if not skill_md.is_file():
        sys.exit(f"ERROR: missing SKILL.md in {label}")
    if not license_file.is_file():
        sys.exit(f"ERROR: missing LICENSE in {repo_root.name}")
    shutil.copy2(license_file, skill_dir / "LICENSE")
    return skill_md

def rewrite_frontmatter_description(text: str, new_desc: str, where: str) -> str:
    match = re.match(r"^(---\r?\n)(.*?)(\r?\n---\r?\n)", text, flags=re.S)
    if not match:
        sys.exit(f"ERROR: {where} missing YAML frontmatter")
    prefix, fm, suffix = match.groups()
    if re.search(r"^description:\s*[|>][-+]?\s*$", fm, flags=re.M):
        sys.exit(f"ERROR: {where} uses unsupported multiline YAML description")
    updated_fm, count = re.subn(
        r"^description:.*$",
        f"description: {new_desc}",
        fm,
        count=1,
        flags=re.M,
    )
    if count != 1:
        sys.exit(f"ERROR: {where} expected one description field in frontmatter, found {count}")
    return prefix + updated_fm + suffix + text[match.end():]

# 1. Normalize swiftui-best-practices from twostraws/SwiftUI-Agent-Skill
swiftui_dir = swiftui_root / "swiftui-pro"
swiftui_md = stage_license(swiftui_root, swiftui_dir, "swiftui-pro")
text = swiftui_md.read_text(encoding="utf-8")
text = replace_once(text, "name: swiftui-pro\n", "name: swiftui-best-practices\n", "swiftui-pro/SKILL.md")
text = rewrite_frontmatter_description(
    text,
    'This skill should be used when user asks to "write SwiftUI code", "review SwiftUI code", or "refactor SwiftUI code" for iOS or macOS apps.',
    "swiftui-pro/SKILL.md",
)
swiftui_md.write_text(text, encoding="utf-8")

openai_yaml = swiftui_dir / "agents" / "openai.yaml"
if not openai_yaml.is_file():
    sys.exit("ERROR: missing swiftui-pro/agents/openai.yaml")
oy = openai_yaml.read_text(encoding="utf-8")
oy = replace_once(oy, "SwiftUI Pro", "SwiftUI Best Practices", "swiftui-pro/agents/openai.yaml")
oy = replace_once(oy, "$swiftui-pro", "$swiftui-best-practices", "swiftui-pro/agents/openai.yaml")
openai_yaml.write_text(oy, encoding="utf-8")

# 2. Prepare swift-concurrency from AvdLee/Swift-Concurrency-Agent-Skill
stage_license(conc_root, conc_root / "skills" / "swift-concurrency", "skills/swift-concurrency")

# 3. Prepare swift-testing in place from AvdLee/Swift-Testing-Agent-Skill
test_dir = test_root / "swift-testing-expert"
test_md = stage_license(test_root, test_dir, "swift-testing-expert")
test_skill = replace_once(
    test_md.read_text(encoding="utf-8"),
    "name: swift-testing-expert\n",
    "name: swift-testing\n",
    "swift-testing-expert/SKILL.md",
)
test_md.write_text(test_skill, encoding="utf-8")

test_index = test_dir / "references" / "_index.md"
if not test_index.is_file():
    sys.exit("ERROR: missing swift-testing-expert/references/_index.md")
index_text = replace_once(
    test_index.read_text(encoding="utf-8"),
    "- `README.md` resources section -",
    "- [Upstream README](https://github.com/AvdLee/Swift-Testing-Agent-Skill#resources) resources section -",
    "swift-testing-expert/references/_index.md",
)
test_index.write_text(index_text, encoding="utf-8")
PY

sync_skill "$TARGET/SwiftUI-Agent-Skill/swiftui-pro" "$PLUGIN/skills/swiftui-best-practices" MIT
sync_skill "$TARGET/Swift-Concurrency-Agent-Skill/skills/swift-concurrency" "$PLUGIN/skills/swift-concurrency" MIT
sync_skill "$TARGET/Swift-Testing-Agent-Skill/swift-testing-expert" "$PLUGIN/skills/swift-testing" MIT

# Package local first-party skills without overwriting their source files.
for skill in swiftui-audit macos-release macos-app-patterns; do
  create_zip "$PLUGIN/skills/$skill"
done

printf '{\n  "%s": "%s",\n  "%s": "%s",\n  "%s": "%s"\n}\n' \
  "$SWIFTUI_REPO" "$SWIFTUI_SHA" \
  "$CONCURRENCY_REPO" "$CONCURRENCY_SHA" \
  "$TESTING_REPO" "$TESTING_SHA" > "$REPO_ROOT/$PLUGIN/upstream.json"

echo "Done syncing swift-skills ($SWIFTUI_REPO@$SWIFTUI_SHA, $CONCURRENCY_REPO@$CONCURRENCY_SHA, $TESTING_REPO@$TESTING_SHA)."
