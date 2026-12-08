#!/usr/bin/env bash
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/_helpers.sh"

skill_path=plugins/github-dev/skills/capture
skill_dir="$REPO_ROOT/$skill_path"
source_dir="$REPO_ROOT/.github/vendor/cirro"
pin="$skill_dir/cirro-release.lock"
read -r release < "$pin"
upstream="https://persistent.oaistatic.com/cirro/$release"

staging="$(mktemp -d)"
trap 'rm -rf "$staging"' EXIT
mkdir "$staging/runtime"

assets=(cirro-{linux,macos,windows}-{x64,arm64}.zip cirro-source.tar.gz)
curl --parallel --parallel-max 4 --fail-early --fail --silent --show-error --retry 2 --max-time 90 \
  --output-dir "$staging" --remote-name-all "${assets[@]/#/$upstream/}"
for asset in "${assets[@]}"; do
  (cd "$staging" && awk -v name="$asset" '$2 == name' "$pin" | shasum -a 256 --check --strict)
done

for platform in cirro-{linux,macos,windows}-{x64,arm64}; do
  unzip -q "$staging/$platform.zip" -d "$staging/runtime"
done
tar -xOzf "$staging/cirro-source.tar.gz" LICENSE > "$staging/runtime/LICENSE"
cp "$pin" "$staging/cirro-release.lock"
(
  cd "$staging"
  shasum -a 256 cirro-release.lock
  find runtime -type f -print | LC_ALL=C sort | tr '\n' '\0' | xargs -0 shasum -a 256
) > "$staging/runtime.sha256"

if ! diff -qr "$staging/runtime" "$skill_dir/runtime" >/dev/null 2>&1; then
  rm -rf "$skill_dir/runtime"
  mv "$staging/runtime" "$skill_dir/runtime"
fi
mkdir -p "$source_dir"
for file in cirro-source.tar.gz runtime.sha256; do
  if ! cmp -s "$staging/$file" "$source_dir/$file"; then
    mv "$staging/$file" "$source_dir/$file"
  fi
done
create_zip "$skill_path"
