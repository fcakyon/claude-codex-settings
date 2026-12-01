#!/bin/bash
# Sync frontend design and writing skills from OpenAI, Anthropic, and Vercel into plugins/frontend-design-skills.
# Usage: bash .github/scripts/sync-frontend-skills.sh

set -euo pipefail
source "$(dirname "$0")/_helpers.sh"
frontend_upstream_dir="${FRONTEND_SKILLS_UPSTREAM_DIR:-$HOME/dev}"

# --- OpenAI frontend skills ---
# No ensure_license: openai/plugins repo has no LICENSE file.
clone_or_update https://github.com/openai/plugins openai-plugins main "$frontend_upstream_dir"

skill_dir="plugins/frontend-design-skills/skills/openai-frontend-design"
sync_dir "$frontend_upstream_dir/openai-plugins/plugins/build-web-apps/skills/frontend-app-builder" "$skill_dir" .

python3 - "$REPO_ROOT/$skill_dir/SKILL.md" << 'PYEOF'
import sys
from pathlib import Path

p = Path(sys.argv[1])
t = p.read_text().replace('frontend-app-builder', 'openai-frontend-design')
t = t.replace('Build Web Apps', 'Frontend Design Skills')
t = t.replace(
    '# Frontend App Builder\n',
    '# Frontend App Builder\n\n'
    'For interface copy and supporting text, read and apply the installed `writing-guidelines` skill.\n'
    'For rendered UI testing and debugging, use the installed `frontend-testing-debugging` skill.\n',
    1,
)
p.write_text(t)
PYEOF

node "$REPO_ROOT/.github/scripts/frontend-design-skills/route-product-ui.mjs" "$REPO_ROOT/$skill_dir/SKILL.md"
create_zip "$skill_dir"

# Keep the repository-owned testing workflow and package it without upstream replacement.
create_zip "plugins/frontend-design-skills/skills/frontend-testing-debugging"
create_zip "plugins/frontend-design-skills/skills/product-ui-design"

# --- Anthropic frontend skill ---
clone_or_update https://github.com/anthropics/claude-plugins-official anthropic-claude-plugins-official main "$frontend_upstream_dir"

sync_dir "$frontend_upstream_dir/anthropic-claude-plugins-official/plugins/frontend-design/skills/frontend-design" \
  "plugins/frontend-design-skills/skills/anthropic-frontend-design" \
  "SKILL.md"

# Patch frontmatter name and license to match directory name
python3 -c "
p = '$REPO_ROOT/plugins/frontend-design-skills/skills/anthropic-frontend-design/SKILL.md'
t = open(p).read()
t = t.replace('name: frontend-design', 'name: anthropic-frontend-design')
t = t.replace('license: Complete terms in LICENSE.txt', 'license: Apache-2.0')
t = t.replace('# Frontend Design\\n', '# Frontend Design\\n\\nFor interface copy and supporting text, read and apply the installed \`writing-guidelines\` skill.\\n', 1)
open(p, 'w').write(t)
"

node "$REPO_ROOT/.github/scripts/frontend-design-skills/route-product-ui.mjs" "$REPO_ROOT/plugins/frontend-design-skills/skills/anthropic-frontend-design/SKILL.md"
create_zip "plugins/frontend-design-skills/skills/anthropic-frontend-design"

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
