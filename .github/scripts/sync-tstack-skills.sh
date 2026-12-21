#!/bin/bash
# Usage: bash .github/scripts/sync-tstack-skills.sh [ref]
set -euo pipefail
source "$(dirname "$0")/_helpers.sh"

UPSTREAM=t3dotgg/tstack
SHA="$(gh api "repos/$UPSTREAM/commits/${1:-main}" --jq .sha)"
TARGET=plugins/catch-up/skills/catch-up
STAGING="$(mktemp -d)"
trap 'rm -rf "$STAGING"' EXIT

gh api "repos/$UPSTREAM/contents/skills/catch-up/SKILL.md?ref=$SHA" -H 'Accept: application/vnd.github.raw+json' > "$STAGING/SKILL.md"
gh api "repos/$UPSTREAM/license?ref=$SHA" -H 'Accept: application/vnd.github.raw+json' > "$STAGING/LICENSE"
git -C "$STAGING" apply --no-index "$REPO_ROOT/.github/scripts/catch-up/portable.patch"

sync_dir "$STAGING" "$TARGET" SKILL.md LICENSE
create_zip "$TARGET"
echo "Done syncing catch-up from $UPSTREAM@$SHA."
