# claude-settings

> `AGENTS.md` is a symlink to this file for Codex, Cursor, and Antigravity CLI.

Multi-tool plugin marketplace. Plugins under `plugins/` support Claude Code, Codex CLI, and Cursor; plugins with skills or MCP servers also support Antigravity CLI.

## Repo Structure

```
claude-settings/
  CLAUDE.md                              # this file (repo dev guide)
  AGENTS.md -> CLAUDE.md                 # Codex CLI reads this
  .claude/CLAUDE.md                      # user-facing global config (synced to ~/.claude/CLAUDE.md)
  .claude/settings.json                  # Claude Code settings
  .claude-plugin/marketplace.json        # Claude Code marketplace
  .agents/plugins/marketplace.json       # Codex CLI marketplace
  .cursor-plugin/marketplace.json        # Cursor marketplace
  .codex/config.toml                     # Codex CLI config
  .gemini/
    config/config.json                   # Antigravity enabled plugins
    antigravity-cli/settings.json        # Antigravity CLI defaults and permissions
  .github/scripts/                       # repo maintenance scripts
    _helpers.sh                          # shared sync/zip functions
    sync-<vendor>-skills.sh              # per-vendor skill sync
    sync-versions.sh                     # version alignment
    release.sh                           # GitHub release creation
    sync_plugins.py                      # cross-tool plugin updater
    test_sync_plugins.py                 # cross-tool plugin updater tests
    validate_plugins.py                  # CI plugin validation
  plugins/
    <name>/
      .claude-plugin/plugin.json         # Claude Code manifest
      .codex-plugin/plugin.json          # Codex CLI manifest
      .cursor-plugin/plugin.json         # Cursor manifest
      .antigravity-plugin/plugin.json    # Antigravity metadata for skill/MCP bundles
      skills/<skill>/SKILL.md            # universal across all tools
      agents/<agent>.md                  # Claude Code + Cursor
      hooks/hooks.json + scripts/        # Claude Code + Codex CLI, converted for Antigravity
      commands/<cmd>.md                  # Claude Code + Cursor
      output-styles/<style>.md           # Claude Code only
```

## Cross-Tool Plugin Format Reference

### Plugin Manifests

Claude Code metadata is the source of truth. Codex and Cursor keep compatibility manifests; plugins with skills or MCP servers also have generated Antigravity metadata.

| Tool            | Path                              | Format                                                                  |
| --------------- | --------------------------------- | ----------------------------------------------------------------------- |
| Claude Code     | `.claude-plugin/plugin.json`      | JSON: name, version, description, author, homepage, repository, license |
| Codex CLI       | `.codex-plugin/plugin.json`       | JSON: same fields as Claude Code                                        |
| Cursor          | `.cursor-plugin/plugin.json`      | JSON: same fields as Claude Code                                        |
| Antigravity CLI | `.antigravity-plugin/plugin.json` | JSON: native schema and shared metadata                                 |

Docs:

- Claude Code: https://code.claude.com/docs/en/plugins-reference
- Codex CLI: https://developers.openai.com/plugins/build/plugins
- Codex CLI hooks: https://learn.chatgpt.com/docs/hooks
- Cursor: https://cursor.com/docs/reference/plugins
- Antigravity CLI: https://antigravity.google/docs/plugins
- AGENTS.md spec: https://agents.md/
- Agent Skills spec: https://agentskills.io/specification

### Root Marketplace Files

| Tool            | Path                               | Notes                                                                                            |
| --------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------ |
| Claude Code     | `.claude-plugin/marketplace.json`  | local sources only (use sync scripts for external repos)                                         |
| Codex CLI       | `.agents/plugins/marketplace.json` | local sources only; use `./`-prefixed `source.path` plus plugin `policy` fields                  |
| Cursor          | `.cursor-plugin/marketplace.json`  | needs top-level `name`, `owner`, and `plugins`, entries need `name` and use local `source` paths |
| Antigravity CLI | none                               | per-plugin install: `uv run .github/scripts/antigravity.py install <name>`                       |

#### Claude Code marketplace entry

```json
{
  "name": "<plugin-name>",
  "source": "./plugins/<plugin-name>",
  "description": "...",
  "version": "1.0.0",
  "keywords": ["keyword1", "keyword2"],
  "category": "<category>",
  "tags": ["tag1", "tag2"]
}
```

#### Codex CLI marketplace entry

```json
{
  "name": "<plugin-name>",
  "source": { "source": "local", "path": "./plugins/<plugin-name>" },
  "policy": { "installation": "AVAILABLE", "authentication": "ON_INSTALL" },
  "category": "<category>"
}
```

`source.path` must point to a local folder with a `./`-prefixed path relative to the marketplace root.

`policy.installation` values: `AVAILABLE`, `INSTALLED_BY_DEFAULT`, `NOT_AVAILABLE`.

`policy.authentication` controls whether auth happens on install or first use.

#### Codex CLI personal marketplace example

Use this only for generic Codex marketplace docs and maintainer examples. User-facing installation docs should stay specific to this repo's bundled marketplace.

```json
{
  "name": "personal-plugins",
  "interface": {
    "displayName": "Personal Plugins"
  },
  "plugins": [
    {
      "name": "my-plugin",
      "source": { "source": "local", "path": "./.codex/plugins/my-plugin" },
      "policy": { "installation": "AVAILABLE", "authentication": "ON_INSTALL" },
      "category": "<category>"
    }
  ]
}
```

Store this at `~/.agents/plugins/marketplace.json`, keep plugin folders under `~/.codex/plugins/`, and keep every `source.path` `./`-prefixed relative to the marketplace root.

#### Cursor marketplace entry

```json
{
  "name": "<plugin-name>",
  "source": "./plugins/<plugin-name>",
  "description": "...",
  "version": "1.0.0"
}
```

### Skills Format

Path: `skills/<name>/SKILL.md`

```yaml
---
name: skill-name
description: This skill should be used when user asks to "do X", "do Y", or "do Z".
---
[skill content - instructions, procedures, guidelines]
```

- `name`: kebab-case, max 64 chars
- `description`: start with "This skill should be used when...", max 1024 chars, include quoted trigger phrases

### Agents Format

Path: `agents/<name>.md`

```yaml
---
name: agent-name
description: |-
  Use this agent when... Examples: <example>...</example>
tools: [Bash, Glob, Grep, Read, Edit, Write]
skills: [related-skill-name]
model: inherit
color: blue
---
[system prompt - instructions for the agent]
```

- `name`: kebab-case, 3-50 chars
- `model`: inherit, sonnet, opus, haiku, fable (or a full model ID like `claude-opus-5`)
- `color`: red, blue, green, yellow, purple, orange, pink, cyan
- `tools`: YAML list of allowed tool names, without removed tools such as `BashOutput` or `MultiEdit`
- `skills`: optional YAML list of skill names to load. Antigravity skips an agent whose `tools` or `skills` is a string

If an agent selects a Claude-only model, keep it outside the shared `agents/`
directory and point to it with the Claude manifest's `agents` field. Cursor only
accepts `name` and `description` for plugin agents. Antigravity bundles exclude these agents. Give other tools a skill that calls the provider CLI.

### Hooks Format

Path: `hooks/hooks.json`

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Edit",
        "hooks": [
          {
            "type": "command",
            "command": "\"${CLAUDE_PLUGIN_ROOT}\"/hooks/scripts/my_script.py"
          }
        ]
      }
    ],
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          {
            "type": "prompt",
            "prompt": "Check if the command is safe before proceeding."
          }
        ]
      }
    ]
  }
}
```

Codex events: SessionStart, SessionEnd, UserPromptSubmit, PreToolUse, PermissionRequest, PostToolUse, PreCompact,
PostCompact, PreModelRequest, PostModelRequest, SubagentStart, SubagentStop, Stop, and Interrupt. SessionEnd and
Interrupt skip subagents. Codex skips plugin hooks until the user trusts them in `/hooks`, and a changed hook or
bundled script needs a new review.

Antigravity events: SessionStart, PreInvocation, PostInvocation, Stop, PreToolUse, and PostToolUse. Only the two tool
events take a `matcher`. There is no UserPromptSubmit or PreCompact.

Cursor hooks are partial. Plugin hooks run `command` hooks only, `ask` is not enforced on preToolUse, and Cursor names
tools `Shell`, `Write`, and `MCP:<tool_name>` instead of `Bash`, `Edit`, and `mcp__*`.

Hook types:

- `command`: runs a script that reads JSON from stdin.
- `prompt`: supported by Claude Code. Codex parses it but skips it, and the Antigravity installer converts only `command` hooks.
- `agent`: Codex parses it but skips it.

Blocking and rewrite responses are tool-specific. Follow each tool's hook response schema.

Put the executable and its arguments together in `command` for shared hooks. Claude Code supports `args` as an exec
form, but Codex does not document that field:

```json
{
  "type": "command",
  "command": "python3 \"${CLAUDE_PLUGIN_ROOT}/hooks/scripts/check.py\""
}
```

Codex normalizes shell and patch calls:

- `exec_command` reports `tool_name: "Bash"` with the command string in `tool_input.command`. It drops the `workdir`
  argument and always sends the session folder as `cwd`, so hooks cannot see where a `workdir` command runs.
- `apply_patch` provides the full patch envelope in `tool_input.command`, not a `file_path`.
- `apply_patch` matches `apply_patch`, `Edit`, or `Write`, but still reports `tool_name: "apply_patch"`.
- Hooks that need paths parse the `*** Add File:`, `*** Update File:`, and `*** Delete File:` headers of the patch
  envelope. A `*** Move to:` line after an Update header renames that file, so a pre-write hook reads it from the Update
  path and judges it by the Move to path, while a post-write hook finds it at the Move to path.

Codex marks a hook failed and runs the tool anyway when its JSON output has a field outside the Codex schema,
`permissionDecision: "ask"`, or `permissionDecision: "allow"` without `updatedInput`. It ignores plain-text PreCompact
output.

Claude Write and Edit calls continue to provide `tool_input.file_path`. Claude Code no longer has a MultiEdit tool.

Use `${CLAUDE_PLUGIN_ROOT}` for script paths and wrap it in double quotes in shell-form commands, or `claude plugin validate` warns. `matcher` matches tool names such as `Edit`, `Bash`, or
`mcp__tavily__tavily_search`.

### Commands Format

Path: `commands/<name>.md`

```yaml
---
allowed-tools: Read, Bash, Edit
description: Brief description of what this command does
argument-hint: optional argument hint
---
[command instructions - what to do when this command is invoked]
```

Commands work in Claude Code and Cursor, which reads only `name` and `description` from their frontmatter. Codex and Antigravity use skills instead.

### Component Portability

| Component                         | Claude Code | Codex CLI                   | Antigravity CLI | Cursor  |
| --------------------------------- | ----------- | --------------------------- | --------------- | ------- |
| Skills (`skills/<name>/SKILL.md`) | native      | native                      | native          | native  |
| Agents (`agents/<name>.md`)       | native      | `.codex/agents/<name>.toml` | excluded        | native  |
| Hooks (`hooks/hooks.json`)        | native      | native                      | converted       | partial |
| Commands (`commands/<name>.md`)   | native (MD) | no                          | no              | native  |
| Output styles (`output-styles/`)  | native      | no                          | no              | no      |

### Installation

- Claude Code: run `claude plugin marketplace add fcakyon/claude-codex-settings`, then `claude plugin install plugin-name@claude-settings`
- Codex CLI: run `codex plugin marketplace add fcakyon/claude-codex-settings`, then `codex plugin add plugin-name@claude-settings`
- Cursor: run `agent plugin marketplace add https://github.com/fcakyon/claude-codex-settings`, start `agent` (formerly `cursor-agent`), then enter `/plugin`
- Antigravity CLI: run `uv run .github/scripts/antigravity.py install plugin-name`

### Antigravity packaging

Use `uv run .github/scripts/antigravity.py install <plugin...>` after cloning this repo, or `uv run .github/scripts/antigravity.py sync` to install the curated plugin set and merge `.gemini/config/config.json` and `.gemini/antigravity-cli/settings.json` into `~/.gemini` while keeping local plugins, your selected model and `trustedWorkspaces`. The installer copies shared skills and their scripts/assets into a temporary native bundle, normalizes skill folder names, keeps bodies over 24,000 bytes in `INSTRUCTIONS.md`, copies `.mcp.json` to native `mcp_config.json`, and calls `agy plugin install`. It converts PreToolUse and PostToolUse command hooks on Bash, Write, Edit, MultiEdit, and portable `(?:mcp__|MCP:)` MCP matchers (including `call_mcp_tool`, see Antigravity hooks) and excludes agents, commands, output styles, and every other hook. Plugins with none of the supported components have no Antigravity manifest and no install option.

Native validation and hook behavior were checked with Antigravity CLI 1.5.14. Its native bundles read MCP servers from `mcp_config.json`, while portable Agent Plugins use a different schema and `mcp.json`. In Antigravity CLI 1.5.25 settings, `command()` rules match by token prefix, `regex:` targets anchor each whitespace-separated token, and deny beats allow, so an exact-command allow needs a paired deny for extra tokens. In Antigravity CLI 1.5.30, `agy acp` hard-denies `read_file` through a symlink that resolves into `~/.gemini/config/plugins` unless an allow rule covers the target. T3 profiles link each plugin there, so the template allows `read_file(~/.gemini/config/plugins)` for installed skills.

#### Antigravity hooks

- Bundles keep `hooks.json` at the root, keyed by hook group name: `{"<plugin>": {"PreToolUse": [{"matcher": "run_command", "hooks": [...]}]}}`. A top-level `description` makes the loader skip the whole file, the Claude `{"hooks": ...}` wrapper loads as one group named `hooks`, and `hooks/hooks.json` is never read.
- Commands run in the installed plugin folder, so use `./hooks/...`. `${CLAUDE_PLUGIN_ROOT}` is unset, and strict validation warns on `${PLUGIN_ROOT}` because older versions lack it.
- Input has `hookEventName`, `cwd` (the workspace), and `toolCall.name`/`toolCall.args`. Models call `write_file` and `edit_file` while the docs list `write_to_file`, `replace_file_content`, and `multi_replace_file_content`, so the adapter's `TOOLS` table maps both sets.
- PreToolUse answers `{"decision": "deny" | "ask" | "allow", "reason": "..."}` with exit 0. Version 1.5.14 blocks the call on any non-zero exit, although the docs say it fails open, so never signal through exit codes. PostToolUse answers `{}` and gets no tool output.
- `.github/scripts/antigravity_hook.py` runs every command of a converted group. It rewrites the input to Claude's `tool_name`, `tool_input`, and `cwd`, forwards `conversationId` as `session_id`, normalizes `call_mcp_tool` (and preserves `mcp_*` args), drops the `CLAUDECODE` that agy inherits when started inside Claude Code, and returns the strictest Claude deny, ask, or exit 2 as `decision`, so each hook script keeps one source for all tools. The adapter sets `hook_runtime` to `antigravity` so the simplify guard requires a fresh worktree signal for each commit even without a conversation ID. The `github-dev` hooks enforce deterministic format, attribution, visual proof, leak, and skill-loaded checks on shell commands (Claude, Codex, Antigravity, Cursor) and PR/issue MCP calls (Claude and Cursor natively, plus Antigravity bundles with `mcp_*` matchers when invoked by a compatible harness).
- For a live check without a global install, put the converted groups in a scratch workspace's `.agents/hooks.json` with absolute `cd <bundle> &&` prefixes and run `agy -p`.

Codex and Cursor both support portable Agent Plugins (`plugin.json` and `mcp.json`) as well as their compatibility layouts. Keep `.mcp.json` in the `{"mcpServers": {...}}` form that all four tools read, and set `"mcpServers": "./.mcp.json"` in `.cursor-plugin/plugin.json`, because Cursor otherwise only looks for `mcp.json`. Keep the current compatibility manifests for existing hooks and agents. Share source metadata and skills, but retain separate marketplace adapters: Codex uses `.agents/plugins/marketplace.json` with structured `source` and `policy`. Cursor uses `.cursor-plugin/marketplace.json` with its own entry fields. `agy plugin install` takes a local folder, a GitHub repo URL, or `<name>@antigravity-plugins-official`, and accepts no other marketplace name. On a raw Claude Code plugin it maps hook matchers but leaves hook inputs and outputs unconverted, so keep the bundler.

### Updating

Run `uv run .github/scripts/sync_plugins.py` after pulling to update installed plugins across Claude Code, Codex CLI, Cursor, and Antigravity CLI (see [INSTALL.md](INSTALL.md#keep-plugins-updated)):

- Claude Code: updates `claude-settings`, then runs `claude plugin update <name>@claude-settings` per lagging plugin (then run `/reload-plugins` or start a new session)
- Codex CLI: runs `codex plugin marketplace upgrade claude-settings`, reinstalling configured plugins from its version-keyed cache
- Cursor: runs `agent plugin marketplace update claude-settings`, then start a new `agent` session
- Antigravity CLI: reinstalls installed repo plugins whose version changed via `antigravity.py` (re-run `antigravity.py install <name>` or `sync` to overwrite same-version local edits)
- Same-version edits will not ship, so bump the plugin `version` first (see Version alignment)

## Adding a New Plugin

1. Create `plugins/<name>/` with at minimum `skills/<skill-name>/SKILL.md`
2. Create `.claude-plugin/plugin.json`:
   ```json
   {
     "name": "<name>",
     "version": "1.0.0",
     "description": "...",
     "homepage": "https://github.com/fcakyon/claude-codex-settings#plugins",
     "repository": "https://github.com/fcakyon/claude-codex-settings",
     "license": "Apache-2.0"
   }
   ```
3. Copy `.claude-plugin/plugin.json` to `.codex-plugin/plugin.json` and `.cursor-plugin/plugin.json`
4. Run `sync-versions.sh` to generate `.antigravity-plugin/plugin.json` when the plugin has skills or MCP servers
5. Add entry to `.claude-plugin/marketplace.json` (Claude Code). See "Claude Code marketplace entry" sample above and "Marketplace entry fields" rules below.
6. Add entry to `.agents/plugins/marketplace.json` (Codex CLI). See "Codex CLI marketplace entry" sample above.
7. Add entry to `.cursor-plugin/marketplace.json` (Cursor). See "Cursor marketplace entry" sample above.
8. Run `/claude-tools:update-readme` to add the plugin's section to README.md
9. Add sync script command to `CLAUDE.md` syncing vendor skills section (if synced plugin)
10. Remove the plugin's row from `README.md` TODO section if it was listed there

## Marketplace Plugin Conventions

**Marketplace files are sinks, never sources.** Each plugin's `.claude-plugin/plugin.json` is canonical for `name`, `version`, `license`. The three marketplace files (see "Root Marketplace Files" above) are written outward by `sync-versions.sh`. To bump or relicense, edit the source-of-truth manifest and run the sync. Never hand-edit a marketplace entry for those fields.

### Source Types in Claude Code `marketplace.json`

All plugins use local sources: `"source": "./plugins/<plugin-name>"`. For external vendor skills, use sync scripts (`.github/scripts/sync-<name>-skills.sh`) to fetch and copy skills locally rather than referencing remote URLs.

### plugin.json fields

Local plugins use: `name`, `version`, `description`, `homepage`, `repository`, `license`. Author is optional (skip for third-party plugins). Give new plugins names that do not start with `claude-`, `anthropic-`, `anthropics-`, or `cc-plugin-`. `claude plugin validate` rejects those prefixes. The existing `claude-*` and `anthropic-*` plugins keep their names so installs keep updating, and CI ignores only that error.

### SKILL.md frontmatter

Two fields: `name` and `description`. Description should start with "This skill should be used when..." with quoted trigger phrases.

### Marketplace entry fields

Rich metadata (`keywords`, `category`, `tags`) lives in `marketplace.json`, not in individual `plugin.json` files. Never use vendor names in tags or keywords.

### Description handling

Codex, Cursor, and marketplace descriptions are intentionally NOT auto-synced. Each platform's audience differs (marketplace search, IDE panels, extension catalogs), so descriptions are free to diverge. Today they all match per-plugin by default. When rewriting, update the Claude, Codex, and Cursor plugin manifests plus the Claude and Cursor marketplace entries. `sync-versions.sh` generates the Antigravity description from the Claude manifest.

### Upstream license handling

When a synced plugin's upstream repo declares no LICENSE file (verified via `gh api repos/<owner>/<repo>/license` returning 404), do not fabricate one. Drop the `ensure_license` call from the sync script and omit the `license` field from the marketplace entry.

## Documentation Rules

When writing README or docs content for this repo:

- Assume users have limited knowledge about plugins, skills, and marketplaces
- Keep the learning curve low: brief plain-language explanations before install commands
- Each plugin section should explain WHAT it does and WHY a developer would want it, not just list components
- Use behavior-oriented language: "auto-formats your Python code after every edit" instead of "PostToolUse hook running ruff on Write/Edit events"
- Avoid jargon like "frontmatter", "manifest", "PostToolUse hooks" in user-facing docs
- Installation instructions must be copy-paste ready
- README plugin long blocks should be scannable bullets (3-5 max) with a short intro and tail, not paragraph walls
- When two plugins are designed to be used together, end each plugin's README long block with a "Pairs naturally with `other-plugin`" line on BOTH sides, so the pairing is asserted from both directions
- Plan for future before/after GIFs or demos per plugin to show value visually

### Website catalog pages

`site/src/lib/content.ts` discovers plugins and local skills and generates their pages, hub links and sitemaps. No selected-skill list is needed.

- `site/src/lib/catalog-seo.json` owns public titles, summaries and related skill links. Pages, cards, social tags, structured data and the LLM catalog share this copy. Detailed instructions remain in `SKILL.md`; versions, tools and install commands come from repository sources. Vendor syncs keep website copy intact.
- Each skill in `catalog-seo.json` needs an `examples` array. Give each example a concrete `prompt` and an expected `outcome` on one line each. Add an optional HTTPS `demo` URL for a recording. The plugin page shows the first example per skill. Run `npm run examples --prefix site` to refresh the README tables.
- Add, remove or rename catalog entries with their source plugin/skill. Write unique, complete task summaries and distinguish similar skills by provider or workflow. Choose related links by task, including across plugins. Do not turn invocation triggers into search snippets.
- Run `npm ci --prefix site` and `npm run build --prefix site`. Build checks cover every page, metadata uniqueness, canonical URLs, headings, social tags, schema, contextual links, sitemaps and missing/stale entries.
- `InstallGuide.astro` owns installation choices for the guide and catalog pages. Show only supported tools and link ZIP downloads to published assets. `downloads.ts` sums GitHub release assets across paginated published releases once per build. Plugin totals combine skill ZIPs and earlier plugin ZIPs without counting the same asset twice. These are download actions, not installs or unique users. The `Website` workflow redeploys daily so counts stay fresh.
- Titles use 20–60 characters and summaries use 90–120 for English pages (20–120 for non-English locales) as editorial budgets enforced across every built page in both site variants, not Google limits. Review meaning against source, since indexing, ranking and Google snippet selection are not guaranteed.

### Plugin descriptions

The `description` field in `plugin.json` and marketplace entries faces non-technical marketplace browsers. Lead with concrete user-visible outcomes, not the mechanism. Drop jargon (OTel, hook event names, internal config field names). Write one sentence of at least 40 chars ending in a period, short enough that name plus description fits the 100-char README row. CI enforces this shape.

- Bad: "PreCompact hook that injects a priority list so conversation summaries preserve unanswered questions."
- Good: "Stop Claude Code from forgetting file paths, root causes, and open questions when it auto-summarizes long sessions."

See `### Description handling` (Marketplace Plugin Conventions) for the list of files to update.

## Commit and PR Writing Style

**Before every commit (docs-only commits included), run `/simplify` as four parallel agents on the staged diff. Before opening a PR or pushing new commits to one, run `/code-review high --fix` and list each review run per `github-dev:create-pr`. Before merging into `main` without a PR, run it across `git diff origin/main...HEAD`.**

This repo contains config files (JSON settings, allowlist rules, hooks) rather than application code. Commit messages and PR descriptions should be written in plain language that anyone can understand, not just Claude Code plugin developers.

- Describe WHAT changed and WHY in everyday terms: "add a safety hook that flags dangerous shell commands for review" not "add PreToolUse command hook with regex matcher on Bash tool"
- Avoid internal jargon: say "allowlist" not "permissions allowlist entries", say "settings files" not "settings.json/settings-minimax.json/settings-zai.json"
- When listing affected files, group by purpose: "all 3 settings files" instead of naming each one
- Always name the concrete object you're acting on. "fix: add license fields" is useless (to what?). "fix: add license field to plugin manifests" tells the next reader exactly what changed
- Keep PR bodies short: lead with why, short scannable bullets (one point each), a diff or snippet, numbers over adjectives
- PR titles and bodies must read standalone months later: never reference session shorthand ("PR-cf", "the last orphan content PR"), only real PR numbers (`#176`)
- Site design changes need before/after visuals in the PR body, never a text description alone. Prefer before/after or bad/good example visuals on design skill or guideline PRs (`frontend-design-skills`, `designmd-skills`) as well.
- Host README images and animations on `cdn.akyonlabs.com` under content-hashed paths and verify delivery before linking them. GitHub signs its own attachment links for 5 minutes and swaps any link to an uploaded video for a player, which drops the image inside it, so link animations to the website. Editable sources stay in the untracked `.media-source/` folder of the main checkout: `keycaps/keycaps.py` draws the plugin keycaps, and `manifest.mjs <manifest.json>` lists everything for `npm run assets -- upload <manifest.json>` and `verify` in `akyonlabs`.
- Never commit visuals into the repo or upload them to release assets. For PRs, pass local paths via `gh pr create|edit --body-file ... --attach ...` (`gh >= 2.99.0`) and reference them inline in `--body-file` so `gh` uploads them to GitHub `user-attachments`.

## Validation

CI runs three checks on every PR. Run them locally before pushing plugin changes.

- `python .github/scripts/validate_plugins.py`: static rules no CLI enforces, including the agent, MCP, and Cursor marketplace rules above.
- `uv run .github/scripts/antigravity.py validate`: `agy plugin validate --strict` on every native bundle.
- `python .github/scripts/validate_providers.py`: `claude plugin validate` on the marketplace and every plugin, failing on any finding except reserved names and missing authors. It also installs every plugin into an empty `CODEX_HOME` and fails when Codex rejects a plugin, warns about a hook or skill, or loads fewer skills and commands than the repo declares. Codex silently drops a command file over about 3.8 KB.

Cursor has no validator, and its CLI needs a login, so its rules live in `validate_plugins.py`.

## Maintenance Scripts

Scripts in `.github/scripts/` for repo maintenance. Run from repo root.

After editing any `sync-*.sh` script:

1. Run it once and check exit 0 with no `WARNING:` or `ERROR:` output.
2. Run it AGAIN to confirm idempotency (no further file diffs, "already in sync" output where applicable).
3. Spot-check the generated diff with `git diff`. Narrow targeted edits only; reject runaway formatter churn.

Same pattern for `sync-versions.sh` and `release.sh` (dry-run).

### Syncing vendor skills

Per-vendor scripts sync official agent-skills repos into local plugins:

- `_helpers.sh` — shared functions (clone/update, copy, zip)
- `sync-<name>-skills.sh` — per-vendor: clone repo to ~/dev/, copy SKILL.md + subdirs, create zip
- Local additions: each sync overwrites the copied skill files, so keep repo-specific content in `.github/scripts/<plugin>/` and let the sync script add it. SEO is maintained locally under `plugins/seo-skills/skills/`, including its scripts and references. `sync-seo-skills.sh` only packages those files and never fetches or copies upstream content. Review upstream changes separately. Do not restore the old destructive vendor sync or duplicate field-note sources.

```bash
bash .github/scripts/sync-mongodb-skills.sh
bash .github/scripts/sync-supabase-skills.sh
bash .github/scripts/sync-supabase-js-skills.sh
bash .github/scripts/sync-supabase-cli-skills.sh
bash .github/scripts/sync-stripe-skills.sh
bash .github/scripts/sync-polar-skills.sh
bash .github/scripts/sync-livekit-skills.sh
bash .github/scripts/sync-heroui-skills.sh
bash .github/scripts/sync-react-skills.sh
bash .github/scripts/sync-modern-web-guidance.sh
bash .github/scripts/sync-swift-skills.sh
bash .github/scripts/sync-apple-app-skills.sh
bash .github/scripts/sync-typescript-skills.sh
bash .github/scripts/sync-frontend-skills.sh
bash .github/scripts/sync-designmd-skills.sh
bash .github/scripts/sync-seo-skills.sh
bash .github/scripts/sync-agent-browser-skills.sh
bash .github/scripts/sync-anthropic-office-skills.sh
bash .github/scripts/sync-openai-office-skills.sh
bash .github/scripts/sync-cirro-skills.sh
bash .github/scripts/sync-cloudflare-skills.sh
bash .github/scripts/sync-hetzner-skills.sh
bash .github/scripts/sync-dokploy-skills.sh
bash .github/scripts/sync-openship-skills.sh
bash .github/scripts/sync-openobserve-skills.sh
bash .github/scripts/sync-openclaw-skills.sh
bash .github/scripts/sync-tstack-skills.sh
```

Adding a new vendor: create `sync-<name>-skills.sh`, source `_helpers.sh`, list repos + skill paths.

Modern Web Guidance syncs both GoogleChrome skills from the npm release pinned in the web skill’s scripts/package-lock.json. Update its exact dependency and lock together, then run the sync. It preserves the local web entry point and launcher.

`frontend-testing-debugging` is maintained locally. The frontend sync packages it without replacing it from upstream.
`writing-guidelines/SKILL.md` is regenerated from the Vercel import by `frontend-design-skills/patch-writing-guidelines.mjs`. Keep custom writing rules in its repo-owned `references/` directory, which the sync never replaces. `test_frontend_skills_sync.mjs` runs the sync twice against local fixture upstreams and fails if custom content changes.
OpenClaw test-audit keeps its detailed checklist in `references/audit.md`. Sync it alongside `SKILL.md` and `CAMPAIGN.md`, and adapt repository-specific workflow links in both the skill and checklist.

Catch Up syncs from t3dotgg/tstack at the optional ref argument or main. Keep local changes in `.github/scripts/catch-up/portable.patch`. Sync applies it in a temporary directory before replacing the skill. If the patch no longer applies, review the upstream changes and refresh the patch.

The Capture plugin installs the matching Cirro build from OpenAI on first use. To refresh the pin, run `sync-cirro-skills.sh <version>-<commit12>`, review the checksum changes, and bump Capture's version. CCS releases package the setup instructions and lock in `cirro-setup.zip`.

#### When a sync script fails

Failures usually mean the upstream repo restructured. Diagnostic steps:

1. Re-read the script's `sync_dir` source paths against the actual upstream tree (`ls $HOME/dev/<vendor>/...`).
2. Use `git log --oneline -- <removed-path>` inside the upstream clone to find the rename or removal commit.
3. Decide: (a) repoint the script at the new path, (b) drop the skill block if upstream removed it, or (c) freeze the local copy as vendored content (no further upstream sync) if the skill is still useful but no longer maintained upstream.
4. Update the script accordingly. Local skill directories that were already synced remain on disk untouched until you explicitly `git rm` them.

### Version alignment

`.claude-plugin/plugin.json` is the source of truth for each plugin's version AND license. Run after bumping or seeding a license:

```bash
bash .github/scripts/sync-versions.sh
```

Propagates `version` and `license` everywhere and generates Antigravity metadata from the canonical manifest. Marketplace files are edited via narrow regex replacements that preserve their hand-tuned JSON formatting (compact arrays, etc.). Re-running on a no-op is zero-write. CI validates alignment on every PR.

### Releases

```bash
bash .github/scripts/release.sh <version>
```

Packages every skill from the committed `HEAD` in a temporary Git snapshot, verifies each ZIP against its source, and publishes the assets with a tag targeting that commit. Release notes use the committed README and auto-changelog. Use `--dry-run` to package and verify without publishing.

**Pre-flight**: run every `sync-*-skills.sh`, bump changed plugin versions, and run `bash .github/scripts/sync-versions.sh`. Resolve upstream path failures and validate the plugins before committing. The release command packages committed files without fetching upstream content or changing the checkout.

**Versioning**: bump `metadata.version` in `.claude-plugin/marketplace.json`, run `sync-versions.sh` to propagate it, then commit, merge, and check out the release commit before running `release.sh <version>`. The command requires the committed version to match. Bump minor for new plugins or skill-set additions, patch for sync refreshes, bug fixes, or copy edits.

**README zip URLs**: ZIP links use `releases/latest/download/<skill>.zip` and auto-resolve to the new tag. Do NOT manually bump these URLs after release. Run `npm run examples --prefix site` to add links for new skills.
