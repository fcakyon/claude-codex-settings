#!/bin/bash
# Sync react and frontend skills into plugins/react-skills.
# Usage: bash .github/scripts/sync-react-skills.sh

set -euo pipefail
source "$(dirname "$0")/_helpers.sh"

clone_or_update https://github.com/vercel-labs/agent-skills vercel-agent-skills

SRC="$HOME/dev/vercel-agent-skills/skills"

RULES_SKILLS=(composition-patterns react-best-practices react-native-skills)
for skill in "${RULES_SKILLS[@]}"; do
  sync_dir "$SRC/$skill" "plugins/react-skills/skills/$skill" "SKILL.md" "rules/"
  ensure_license "plugins/react-skills/skills/$skill" MIT
  create_zip "plugins/react-skills/skills/$skill"
done

sync_dir "$SRC/react-view-transitions" "plugins/react-skills/skills/react-view-transitions" "SKILL.md" "references/"
ensure_license "plugins/react-skills/skills/react-view-transitions" MIT
create_zip "plugins/react-skills/skills/react-view-transitions"

echo "Done syncing react-skills."
