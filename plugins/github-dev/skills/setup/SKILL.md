---
name: setup
description: This skill should be used when the user asks "how to setup GitHub CLI", "configure gh", "gh auth not working", "GitHub CLI connection failed", "gh CLI error", or needs help with GitHub authentication.
---

# GitHub CLI Setup

Configure and verify the `gh` CLI for GitHub access and visual PR/issue attachments.

## Check Status and Version

```bash
gh --version
gh auth status
```

Report:

- Whether `gh` is authenticated and which account/host is active
- Whether `gh` meets `>= 2.99.0` (`--attach` media uploads on `gh pr` and `gh issue`) and `>= 2.103.0` (`gh issue artifact`)
- Whether `github/gh-pr-artifact` is installed (`gh extension list`), which adds `gh pr-artifact` for PR **Artifacts** tabs

Optional install when it is missing: `gh extension install github/gh-pr-artifact`

## Login Flow

If authentication is missing or expired:

```bash
gh auth login
```

Select: `GitHub.com` -> `HTTPS` -> `Login with a web browser` (or supply a scoped token when headless).

## Verify Access

```bash
gh auth status
gh api user --jq '.login'
```

## Troubleshooting

1. **Check status**: `gh auth status`
2. **Refresh scopes**: `gh auth refresh -s repo,read:org`
3. **Re-authenticate**: `gh auth login`
4. **Upgrade `gh`**: upgrade via your package manager (`brew upgrade gh`, `apt`, or official release tarball) if `gh --version` is below `2.99.0` so `--attach` works without release uploads, or below `2.103.0` for `gh issue artifact`
5. **Headless or T3 Code runs**: check `gh auth status --active` and verify the target repository with `gh repo view OWNER/REPO --json nameWithOwner`. For hosted tools, check the host’s GitHub connection. For the CLI, the repository read verifies visibility under the active account. [GitHub CLI auth status](https://cli.github.com/manual/gh_auth_status)
