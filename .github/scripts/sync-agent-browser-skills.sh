#!/bin/bash
# Sync agent-browser skills into plugins/agent-browser.
# Usage: bash .github/scripts/sync-agent-browser-skills.sh

set -euo pipefail
source "$(dirname "$0")/_helpers.sh"

clone_or_update https://github.com/vercel-labs/agent-browser agent-browser

# Upstream renamed agent-browser to core and moved its skills under skill-data/.
SRC="$HOME/dev/agent-browser/skill-data"

sync_dir "$SRC/core" "plugins/agent-browser/skills/agent-browser" "SKILL.md" "references/" "templates/"
sed -i '' \
  -e 's/^name: core$/name: agent-browser/' \
  -e 's/^description: Core agent-browser /description: Agent-browser /' \
  "plugins/agent-browser/skills/agent-browser/SKILL.md"
ensure_license "plugins/agent-browser/skills/agent-browser" Apache-2.0
create_zip "plugins/agent-browser/skills/agent-browser"

# Hosting-specific skills (agentcore, vercel-sandbox, protected-vercel-deployments) and slack stay out.
for skill in derive-client dogfood electron webmcp-gen; do
  sync_skill "$SRC/$skill" "plugins/agent-browser/skills/$skill" Apache-2.0
done

# Leave bare QA and app testing requests to the qa plugin skills.
sed -i '' \
  -e '/^description:/s|"QA", ||' \
  -e '/^description:/s|"test this app/site/platform", ||' \
  "plugins/agent-browser/skills/dogfood/SKILL.md"
create_zip "plugins/agent-browser/skills/dogfood"

echo "Done syncing agent-browser skills."
