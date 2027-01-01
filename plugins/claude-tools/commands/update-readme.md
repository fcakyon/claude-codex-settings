---
allowed-tools: Read, Glob, Grep, Edit, Bash(npm run examples --prefix site)
description: Update README.md plugin sections and download links
---

# Update README.md

Regenerate the Plugins section of README.md based on current plugin structure and marketplace data.

## Steps

1. Read `.claude-plugin/marketplace.json` to get the full list of plugins with descriptions, versions, and metadata.

2. For each plugin, scan `plugins/<name>/` to discover:
   - Skills: `plugins/<name>/skills/*/SKILL.md`
   - Commands: `plugins/<name>/commands/*.md`
   - Agents: use `.claude-plugin/plugin.json` `agents` paths when set, otherwise `plugins/<name>/agents/*.md`
   - Hooks: use `.claude-plugin/plugin.json` `hooks` paths when set, otherwise `plugins/<name>/hooks/hooks.json`
   - MCP: `plugins/<name>/.mcp.json`
   - Antigravity: include its install command only when `.antigravity-plugin/plugin.json` exists. The installer packages skills, MCP servers, and shell and file-edit hooks, not agents

3. Update each plugin's `<details>` block in README.md. Each plugin appears once, under the `###` group for its job. Use this format:

````markdown
<details>
<summary><a href="https://claudesettings.com/plugins/plugin-name/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/<hash>/keycaps/plugin-name.svg" height="32" align="absmiddle" alt=""> <strong>plugin-name</strong></a> - Short description</summary>

```bash
# Claude Code
claude plugin install plugin-name@claude-settings
# Codex
codex plugin add plugin-name@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install plugin-name
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/plugin-name --skill '*'
```

One-line description.

<!-- skill-examples plugin-name -->
<!-- end-skill-examples -->

**Commands:** (if any)

- [`/plugin-name:cmd`](./plugins/plugin-name/commands/cmd.md) - Description from frontmatter

**Agents:** / **Hooks:** / **MCP:** (if applicable)

</details>
````

4. Leave out the keycap `<img>` when no image exists yet. Maintainers draw and upload it from `.media-source/` (see CLAUDE.md). Keep only the install commands the plugin supports. Add the `npx skills` line and the `skill-examples` markers only when `plugins/<name>/skills/*/SKILL.md` exists.
   - Do not add per-skill `npx skills add` commands or `--list`.
   - Do not mention maintainer sync scripts or link to `skills.sh`.

5. Do not write skill lists or ZIP links by hand. Step 8 fills the `skill-examples` markers with every skill, its website link, ZIP and example, and the `quests` markers with the walkthrough animations.

6. Also update the Installation section if plugin names have changed.
   - Grok Build (formerly Cursor) uses `grok plugin marketplace add fcakyon/claude-codex-settings`, then `grok plugin install <name> --trust`. Keep it in the Installation section and the Plugins intro, not in every plugin block.

7. Do NOT modify non-plugin sections (header, Configuration, TODO, References, Star History).

8. Run `npm run examples --prefix site` to refresh the example tables and animations from `site/src/lib/catalog-seo.json`.
