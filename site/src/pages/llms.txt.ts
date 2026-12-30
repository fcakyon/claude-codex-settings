import type { APIRoute } from "astro";
import { author, downloadableSkills, featured, pluginByName, plugins, site, sites, skills } from "../lib/content";
import {
  authorProfileLinks,
  llmsDescription,
  marketplaceAddCommands,
  marketplaceLinks,
  optionalSection,
  plainText,
} from "../lib/llms";

export const prerender = true;

export const GET: APIRoute = () => {
  const featuredLinks = featured
    .map((name) => pluginByName.get(name))
    .filter((plugin): plugin is NonNullable<typeof plugin> => Boolean(plugin))
    .map((plugin) => {
      const target = site.variant === "settings" ? `${site.url}/plugins/${plugin.name}/` : plugin.href;
      return `- [${plugin.name}](${target}): ${plugin.description}`;
    })
    .join("\n");

  const headerAndResources =
    site.variant === "settings"
      ? `# Claude Settings

> ${llmsDescription}

Maintained by ${author.name} (also known as ${author.alternateName}). This index links to ${plugins.length} plugins and ${skills.length} skills (${downloadableSkills} packaged as release ZIPs) for Claude Code, OpenAI Codex, Grok Build, and Antigravity CLI. Full configuration files and catalog text live in llms-full.txt.

## Core resources

- [Claude Settings website](${site.url}/): Configuration overview and interactive source-file viewer.
- [Full repository reference](${site.url}/llms-full.txt): Complete CLAUDE.md, configuration files, plugin catalog, skill downloads, and install guide.
- [Plugin catalog](${site.url}/plugins/): All ${plugins.length} plugins with tool support and install commands.
- [Skill catalog](${site.url}/skills/): All ${skills.length} skills, with ${downloadableSkills} packaged as release ZIPs for ChatGPT and Claude.ai.
- [Settings reference](${site.url}/settings/): Base Claude Code and OpenAI Codex configurations plus provider variants.
- [Install guide](${site.url}/guides/install-agent-skills/): Marketplace setup for coding agents and ZIP uploads for ChatGPT and Claude.ai.
- [CLAUDE.md guide](${site.url}/guides/claude-md/): Durable project rules for coding agents.
- [Agent Plugins index](${sites.plugins.url}/llms.txt): Companion directory index for plugins and compatibility.

## Settings and provider variants

- [Claude Code settings](${site.url}/settings/claude-code/): Permissions, hooks, environment variables, and enabled plugins.
- [OpenAI Codex config](${site.url}/settings/codex/): Model, reasoning, plugin, and project settings in TOML.
- [Kimi provider files](${site.url}/settings/providers/kimi/): Claude Code JSON and Codex TOML proxy setup for Kimi.
- [MiniMax provider files](${site.url}/settings/providers/minimax/): Claude Code and Codex configuration for MiniMax models.
- [Z.ai GLM provider files](${site.url}/settings/providers/zai/): Claude Code JSON and Codex TOML files for Z.ai GLM models.`
      : `# Agent Plugins

> ${llmsDescription}

Maintained by ${author.name} (also known as ${author.alternateName}). Add the marketplace with ${marketplaceAddCommands.map((cmd) => `\`${cmd}\``).join(" or ")}. This index covers ${plugins.length} plugins across Claude Code, OpenAI Codex, Grok Build, and Antigravity CLI. Full plugin metadata and install commands live in llms-full.txt.

## Core resources

- [Agent Plugins website](${site.url}/): Searchable directory of installable plugins and skills.
- [Full plugin catalog](${site.url}/llms-full.txt): Complete descriptions, search terms, tags, components, and install commands.
- [Claude Settings website](${sites.settings.url}/): Repository-backed Claude Code and Codex CLI configuration files.
- [Plugin catalog pages](${sites.settings.url}/plugins/): Individual pages for all ${plugins.length} plugins.
- [Skill catalog](${sites.settings.url}/skills/): All ${skills.length} skills, with ${downloadableSkills} packaged as release ZIPs for ChatGPT and Claude.ai.
- [Install guide](${sites.settings.url}/guides/install-agent-skills/): Cross-tool marketplace setup and skill uploads.`;

  return plainText(`${headerAndResources}

## Featured plugins

${featuredLinks}

## Source and marketplaces

${marketplaceLinks()}

## Maintainer

${authorProfileLinks}

${optionalSection}`);
};
