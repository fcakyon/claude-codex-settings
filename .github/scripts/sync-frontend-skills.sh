#!/bin/bash
# Sync writing and json-render skills from Vercel into plugins/frontend-design-skills.
# Usage: bash .github/scripts/sync-frontend-skills.sh

set -euo pipefail
source "$(dirname "$0")/_helpers.sh"
frontend_upstream_dir="${FRONTEND_SKILLS_UPSTREAM_DIR:-$HOME/dev}"

# Keep the repository-owned testing workflow and package it with product-ui-design.
create_zip "plugins/frontend-design-skills/skills/frontend-testing-debugging"
create_zip "plugins/frontend-design-skills/skills/product-ui-design"

# --- Vercel writing guidelines ---
clone_or_update https://github.com/vercel-labs/writing-guidelines vercel-writing-guidelines main "$frontend_upstream_dir"

# Replace only SKILL.md so the repo-owned references/ directory survives every sync.
WRITING_DIR="plugins/frontend-design-skills/skills/writing-guidelines"
node "$REPO_ROOT/.github/scripts/frontend-design-skills/patch-writing-guidelines.mjs" \
  "$frontend_upstream_dir/vercel-writing-guidelines/command.md" "$REPO_ROOT/$WRITING_DIR/SKILL.md"
create_zip "$WRITING_DIR"

# Vercel json-render catalogs and renderers
clone_or_update https://github.com/vercel-labs/json-render vercel-json-render main "$frontend_upstream_dir"
for renderer in core react react-native; do
  skill_dir="plugins/frontend-design-skills/skills/json-render-$renderer"
  sync_dir "$frontend_upstream_dir/vercel-json-render/skills/$renderer" "$skill_dir" .
  cp "$frontend_upstream_dir/vercel-json-render/LICENSE" "$REPO_ROOT/$skill_dir/LICENSE"
  sed "s/^name: $renderer$/name: json-render-$renderer/" "$REPO_ROOT/$skill_dir/SKILL.md" > "$REPO_ROOT/$skill_dir/SKILL.md.tmp"
  mv "$REPO_ROOT/$skill_dir/SKILL.md.tmp" "$REPO_ROOT/$skill_dir/SKILL.md"
  ensure_license "$skill_dir" Apache-2.0
  create_zip "$skill_dir"
done

echo "Done syncing frontend-design-skills."
