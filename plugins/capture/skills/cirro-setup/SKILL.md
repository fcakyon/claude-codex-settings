---
name: cirro-setup
description: This skill should be used when the user asks to "set up Cirro", "install the capture recorder", or "check whether Cirro runs", and before a Capture workflow needs the executable.
---

# Set up Cirro once

On the host that will run Cirro, read [the release lock](cirro-release.lock). Its first line is the OpenAI release ID. The remaining lines pin the SHA-256 for each archive.

| Host | Archive |
| --- | --- |
| macOS 13 or newer | `cirro-macos-x64.zip` or `cirro-macos-arm64.zip` |
| Ubuntu 24.04-compatible Linux | `cirro-linux-x64.zip` or `cirro-linux-arm64.zip` |
| Windows 11 | `cirro-windows-x64.zip` or `cirro-windows-arm64.zip` |

Use `uname -sm` on Linux or macOS. On macOS, `sysctl -in hw.optional.arm64` returning `1` identifies Apple silicon even when the shell runs under Rosetta. On Windows, use `[System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture` in PowerShell. Select x64 for Intel or AMD x86-64 and ARM64 for AArch64.

1. Look for the executable in a per-user cache under `ccs-capture/<release-id>/<archive-name-without-.zip>/`. Use `${XDG_CACHE_HOME:-$HOME/.cache}` on Linux, `~/Library/Caches` on macOS, or `$env:LOCALAPPDATA` on Windows. Reuse it when present. The web, terminal, scene and native recorders in [Capture Demo Video](../capture-demo-video/SKILL.md) look there on their own, so only a copy kept elsewhere needs `cirroPath`.
2. Download only the matching archive from `https://persistent.oaistatic.com/cirro/<release-id>/<archive>` into a temporary directory. Use `curl -fSLo` on macOS or Linux, or `Invoke-WebRequest -UseBasicParsing -OutFile` on Windows. An already downloaded copy can be used offline.
3. Check the archive against the lock with `sha256sum <archive>` on Linux, `shasum -a 256 <archive>` on macOS, or `Get-FileHash -Algorithm SHA256 <archive>` on Windows. Extract with `unzip` or `Expand-Archive` only after the hashes match. Move the entire extracted platform directory into the versioned cache so Cirro can find its libraries. Reuse a copy if another run has already populated the cache.
4. Run the cached `cirro` or `cirro.exe` by absolute path. Use `doctor --json` to check the installation and then continue the requested workflow. Internet access is only needed to obtain the archive.

For source, use `cirro-source.tar.gz` from the same OpenAI release URL and check its checksum in the lock. It contains Cirro and its media library sources.
