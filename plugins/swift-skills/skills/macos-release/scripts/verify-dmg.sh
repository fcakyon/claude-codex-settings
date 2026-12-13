#!/usr/bin/env bash
set -euo pipefail

expected_app=
expected_executable=
while [[ "${1:-}" == --bundle-name || "${1:-}" == --executable-name ]]; do
  if [[ -z "${2:-}" || "$2" == */* || "$2" == --* ]]; then
    printf '%s takes a filename.\n' "$1" >&2
    exit 2
  fi
  if [[ "$1" == --bundle-name ]]; then
    [[ "$2" == *.app ]] || { echo 'Expected a .app filename.' >&2; exit 2; }
    expected_app="$2"
  else
    expected_executable="$2"
  fi
  shift 2
done
if (( $# < 1 || $# > 2 )); then
  printf 'Usage: %s [--bundle-name Product.app] [--executable-name Product] <disk-image.dmg> [appcast.xml]\n' "${0##*/}" >&2
  exit 2
fi
if [[ "$(uname -s)" != Darwin ]]; then
  echo 'Run this verifier on macOS.' >&2
  exit 2
fi
dmg="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
test -f "$dmg"
appcast="${2:-}"
if [[ -n "$appcast" ]]; then
  test -f "$appcast"
fi

codesign --verify --strict --verbose=1 "$dmg"
xcrun stapler validate "$dmg"
spctl --assess --type open --context context:primary-signature --verbose=2 "$dmg"

scratch="$(mktemp -d)"
volume="$scratch/volume"
mounted=
cleanup() {
  if [[ -n "$mounted" ]]; then
    hdiutil detach "$volume" >/dev/null || return
  fi
  rmdir "$volume" "$scratch"
}
trap cleanup EXIT
mkdir "$volume"
hdiutil attach -readonly -nobrowse -mountpoint "$volume" "$dmg" >/dev/null
mounted=1

shopt -s nullglob
apps=("$volume"/*.app)
if (( ${#apps[@]} != 1 )) || [[ ! -d "${apps[0]}" || -L "${apps[0]}" ]]; then
  echo 'Expected one top-level app in the disk image.' >&2
  exit 1
fi
app="${apps[0]}"
if [[ -n "$expected_app" && "${app##*/}" != "$expected_app" ]]; then
  printf 'Expected %s inside the mounted disk image, found %s.\n' "$expected_app" "${app##*/}" >&2
  exit 1
fi
codesign --verify --deep --strict --verbose=1 "$app"
plist="$app/Contents/Info.plist"
version="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$plist")"
build="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleVersion' "$plist")"
executable="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$plist")"
if [[ -n "$expected_executable" && "$executable" != "$expected_executable" ]]; then
  printf 'Expected executable %s, found %s.\n' "$expected_executable" "$executable" >&2
  exit 1
fi
architectures="$(lipo -archs "$app/Contents/MacOS/$executable")"
printf '%s %s (build %s), executable %s, architectures: %s\n' "${app##*/}" "$version" "$build" "$executable" "$architectures"

if [[ -n "$appcast" ]]; then
  swift - "$plist" "$dmg" "$appcast" "$version" "$build" <<'SWIFT'
import CryptoKit
import Foundation

let args = CommandLine.arguments
let plist = try Data(contentsOf: URL(fileURLWithPath: args[1]))
let info = try PropertyListSerialization.propertyList(from: plist, options: [], format: nil) as? [String: Any]
let archive = URL(fileURLWithPath: args[2])
let bytes = try Data(contentsOf: archive, options: .mappedIfSafe)
let feed = try XMLDocument(contentsOf: URL(fileURLWithPath: args[3]), options: [.nodeLoadExternalEntitiesNever])
let namespace = "http://www.andymatuschak.org/xml-namespaces/sparkle"
let enclosures = try feed.nodes(forXPath: "/rss/channel/item/enclosure").compactMap { $0 as? XMLElement }

let matches = enclosures.filter { enclosure in
    let url = enclosure.attribute(forName: "url")?.stringValue.flatMap { URL(string: $0) }
    let item = enclosure.parent as? XMLElement
    func value(_ field: String) -> String? {
        item?.elements(forLocalName: field, uri: namespace).first?.stringValue
            ?? enclosure.attribute(forLocalName: field, uri: namespace)?.stringValue
    }
    return url?.lastPathComponent == archive.lastPathComponent
        && value("shortVersionString") == args[4]
        && value("version") == args[5]
}

guard matches.count == 1, let enclosure = matches.first,
      let length = enclosure.attribute(forName: "length")?.stringValue, Int(length) == bytes.count,
      let edSignature = enclosure.attribute(forLocalName: "edSignature", uri: namespace)?.stringValue,
      let signature = Data(base64Encoded: edSignature),
      let key = info?["SUPublicEDKey"] as? String,
      let publicBytes = Data(base64Encoded: key),
      try Curve25519.Signing.PublicKey(rawRepresentation: publicBytes).isValidSignature(signature, for: bytes)
else {
    fputs("No matching Sparkle enclosure with the expected size and signature.\n", stderr)
    exit(1)
}
print("Sparkle enclosure and signature verified")
SWIFT
fi
