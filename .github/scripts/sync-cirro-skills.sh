#!/usr/bin/env bash
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/_helpers.sh"

skill_path=plugins/capture/skills/cirro-setup
pin="$REPO_ROOT/$skill_path/cirro-release.lock"
read -r current < "$pin"
release="${1:-$current}"
if [[ $# -gt 1 || ! "$release" =~ ^[0-9]+\.[0-9]+\.[0-9]+-[0-9a-f]{12}$ ]]; then
  echo "Usage: $0 [<version>-<commit12>]" >&2
  exit 1
fi

staging="$(mktemp -d)"
trap 'rm -rf "$staging"' EXIT
curl --fail --silent --show-error --retry 2 --max-time 30 \
  "https://persistent.oaistatic.com/cirro/$release/SHA256SUMS" -o "$staging/SHA256SUMS"
{
  printf '%s\n' "$release"
  for asset in cirro-{linux,macos,windows}-{x64,arm64}.zip cirro-source.tar.gz; do
    hash="$(awk -v name="$asset" 'NF == 2 && $2 == name {print $1}' "$staging/SHA256SUMS")"
    if [[ ! "$hash" =~ ^[0-9a-f]{64}$ ]]; then
      echo "Expected one SHA-256 for $asset in Cirro $release" >&2
      exit 1
    fi
    printf '%s  %s\n' "$hash" "$asset"
  done
} > "$staging/cirro-release.lock"

if ! cmp -s "$staging/cirro-release.lock" "$pin"; then
  if [ "$release" = "$current" ]; then
    echo "Checksums changed for pinned Cirro release $release" >&2
    exit 1
  fi
  mv "$staging/cirro-release.lock" "$pin"
fi
create_zip "$skill_path"
