# Distribution

Each platform ZIP contains Cirro, replaceable media libraries, embedded DejaVu Sans,
and license notices. Extract the whole archive and keep its directory intact.
Run the executable by absolute path or add its directory to PATH.

## Release

Run **Cirro release** (`release.yml`) on `openai/cirro` main. It builds the exact
workflow commit through the same `ci.yml` used for pull requests. No other source
repository or branch registration is needed.

1. Build and test Linux, macOS, and Windows on x64 and ARM64.
2. Sign macOS executables and libraries with Developer ID and submit the ZIPs to
   Apple notarization. Sign Windows executables and DLLs with Azure Artifact Signing.
3. Verify publisher signatures on native runners and run the Rust E2E test against
   each extracted package, including rendering and cover-frame checks.
4. Publish six platform ZIPs, `cirro-source.tar.gz`, and `SHA256SUMS` to
   `https://persistent.oaistatic.com/cirro/<version>-<commit12>/`.
5. Download every published file anonymously and compare it byte-for-byte.

Windows packaging follows direct and delay-loaded imports recursively, starting
from `cirro.exe`. It resolves app-local DLLs from the pinned media build and
the selected MSYS2 toolchain. Unknown dependencies fail the build. A library
loaded only by name at runtime needs an explicit packaging decision and a
runtime test.

Linux targets Ubuntu 24.04-compatible systems. Both Mac architectures target
macOS 13. Windows targets Windows 11. The build matrix defines the runners.
Apple notarization must return Accepted before release. ZIPs and standalone
executables cannot carry stapled tickets; macOS can retrieve tickets online.
Linux archives have no OS code signature.

Release paths are immutable. Retrying publication accepts an existing blob only
when it is identical. `SHA256SUMS` is uploaded last. A rebuild that produces different
signed bytes needs a new commit/version; do not overwrite an existing release.
Consumers must pin an archive hash from a trusted source. Downloading a checksum
beside an archive alone does not authenticate its publisher.

## Licenses

This software is based in part on the work of the Independent JPEG Group.
FFmpeg adapts the IJG forward and inverse DCT implementations in
`jfdctfst.c`, `jfdctint_template.c` and `jrevdct.c`. Cirro builds those
files as supplied by the pinned FFmpeg release, with no local modifications.
Their copyright, permission and warranty notices accompany the binary,
along with the notice for the libjpeg-turbo Arm Neon implementation.

The runtime bundle includes FFmpeg's LGPL 2.1 text. The separate source archive
retains the complete upstream sources and their licenses, including optional
components disabled in this build. CI checks the generated FFmpeg configuration,
the license reported by the relocated executable, and the final notices. The
LGPL and some permissive notices refer to the GPL. Their wording is preserved.
Both Windows builds use Clang with LLVM compiler-rt and include the MinGW runtime
and winpthreads notices.

FFmpeg, libvpx and Opus sources are pinned in `sources.lock.json`. FFmpeg uses replaceable
shared libraries with GPL, nonfree, and version-3 components disabled. Packages
keep the build configuration and dependency list in `licenses/`. Each package
includes `licenses/THIRD_PARTY_NOTICES.txt`, which lists every original notice
filename above its full text and groups identical texts. The corresponding source archive includes
Cirro, the font, and the pinned FFmpeg, libvpx and Opus sources and build scripts. Rust dependencies
are pinned by `Cargo.lock`; font provenance and hashes are in `assets/sources.json`.
