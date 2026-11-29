#!/bin/bash
# Sync extract-design-md from google-labs-code/stitch-skills and package plugins/designmd-skills skills.
# Usage: bash .github/scripts/sync-designmd-skills.sh
set -euo pipefail
source "$(dirname "$0")/_helpers.sh"

clone_or_update https://github.com/google-labs-code/stitch-skills google-stitch-skills

extract_target="plugins/designmd-skills/skills/extract-design-md"
sync_dir "$HOME/dev/google-stitch-skills/plugins/stitch-design/skills/extract-design-md" "$extract_target" .

python3 "$REPO_ROOT/.github/scripts/designmd-skills/patch-extract-skill.py" "$REPO_ROOT/$extract_target/SKILL.md"

create_zip "plugins/designmd-skills/skills/design-md"
create_zip "$extract_target"

echo "Done syncing designmd-skills."
