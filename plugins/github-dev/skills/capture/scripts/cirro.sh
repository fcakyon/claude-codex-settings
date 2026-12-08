#!/usr/bin/env bash
set -euo pipefail

case "$(uname -s)" in
  Darwin) platform=macos ;;
  Linux) platform=linux ;;
  *) printf 'Run the bundled cirro.exe directly on Windows. This launcher supports macOS and Linux.\n' >&2
     exit 1 ;;
esac

case "$(uname -m)" in
  x86_64) arch=x64 ;;
  arm64|aarch64) arch=arm64 ;;
  *) printf 'Cirro requires an x64 or ARM64 host.\n' >&2
     exit 1 ;;
esac

skill_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
exec "$skill_dir/runtime/cirro-$platform-$arch/cirro" "$@"
