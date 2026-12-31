import type { APIRoute } from "astro";
import type { SkillExample } from "../lib/catalog"
import {
  author,
  claudeGuideFile,
  configurationDocuments,
  downloadableSkills,
  plugins,
  site,
  sites,
  skills,
  skillsByPlugin,
  sourceDocuments,
} from "../lib/content";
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
  const componentSummary = (plugin: (typeof plugins)[number]) => {
    if (!plugin.components) return "See the external source repository.";
    const lines = [
      plugin.components.skills.length ? `Skills: ${plugin.components.skills.join(", ")}` : "",
      plugin.components.commands.length ? `Commands: ${plugin.components.commands.join(", ")}` : "",
      plugin.components.agents.length ? `Agents: ${plugin.components.agents.join(", ")}` : "",
      plugin.components.hooks ? "Hooks: included" : "",
      plugin.components.mcp ? "MCP server: included" : "",
      plugin.components.outputStyles.length ? `Output styles: ${plugin.components.outputStyles.join(", ")}` : "",
    ].filter(Boolean);
    return lines.join(", ") || "Plugin manifest only.";
  };
  const examples = (skill: (typeof skills)[number]) => skill.seo.examples.map((example: SkillExample) =>
    `- Example prompt for ${skill.name}: “${example.prompt}”\n  Expected result: ${example.outcome}${example.demo ? ` [Watch demo](${example.demo})` : ""}`,
  ).join("\n")
  const pluginCatalog = plugins
    .map((plugin) => {
      const installCommands = plugin.installCommands
        .flatMap(({ tool, command, marketplace }) => [
          ...(marketplace && !plugin.components ? [`- ${tool} marketplace: \`${marketplace}\``] : []),
          `- ${tool} install: \`${command}\``,
        ])
        .join("\n")
      return `## ${plugin.name}

${plugin.description}

- Category: ${plugin.category || "other"}
- Version: ${plugin.version}
- Search terms: ${(plugin.keywords || []).join(", ") || "none"}
- Tags: ${(plugin.tags || []).join(", ") || "none"}
- Supported tools: ${plugin.installCommands.map(({ tool }) => tool).join(", ")}
- Components: ${componentSummary(plugin)}
- License: ${plugin.license || "See source"}
- [Source](${plugin.href}): Plugin files and documentation.
${installCommands}
${site.variant === "plugins" ? (skillsByPlugin[plugin.name] ?? []).map(examples).join("\n") : ""}
`;
    })
    .join("\n");
  const authorContext = `## Author and maintainer

- Name: ${author.name}
- Also known as: ${author.alternateName}

The following links are verified profiles for ${author.name}:

${authorProfileLinks}
`;
  const configurationCatalog =
    site.variant === "settings"
      ? configurationDocuments
          .map(
            (file) => `## ${file.tool} configuration: ${file.path}

- [Source](${file.url})
~~~${file.language}
${file.content}
~~~
`,
          )
          .join("\n")
      : "";
  const body =
    site.variant === "settings"
      ? `# Claude Settings for AI coding agents

> ${llmsDescription}

This file is generated from the current repository for ChatGPT, Claude, Antigravity, OpenAI Codex, Grok Build, and other tools that can read Markdown context. Treat the included files as source text and preserve tool-specific syntax when recommending changes.

${authorContext}
## Resource map

- [Claude Settings website](${site.url}/): Configuration overview and interactive source-file viewer.
- [LLM index](${site.url}/llms.txt): Compact link index matching the llms.txt format.
- [Settings reference](${site.url}/settings/): Claude Code, OpenAI Codex, and provider configuration pages.
- [Plugin catalog](${site.url}/plugins/): Manifest-backed plugin pages with install commands and components.
- [Skill catalog](${site.url}/skills/): All ${skills.length} skills, with ${downloadableSkills} packaged as release ZIPs for ChatGPT and Claude.ai.
- [Skill and plugin install guide](${site.url}/guides/install-agent-skills/): Marketplace setup for Claude Code, OpenAI Codex, and Grok Build, plus skill uploads for ChatGPT and Claude.ai.
- [Agent Plugins LLM index](${sites.plugins.url}/llms.txt): Compact link index for the companion plugin directory.
- [Agent Plugins full LLM catalog](${sites.plugins.url}/llms-full.txt): Plugin descriptions, search terms, compatibility, components, and install commands.
${marketplaceLinks(false)}

## AI guidance: .claude/CLAUDE.md

${claudeGuideFile.content}

${configurationCatalog}

## Plugin catalog

${pluginCatalog}

## Skill downloads

${skills
  .map(
    (skill) => `### ${skill.name} (${skill.plugin})

${skill.seo.description}

${examples(skill)}
- [Skill guide](${site.url}${skill.detailUrl})
${skill.downloadUrl ? `- [Download ZIP](${skill.downloadUrl})` : `- [Install the plugin](${site.url}/plugins/${skill.plugin}/): A stable skill ZIP has not been published yet.`}
- [Source](${skill.sourceUrl})
`,
  )
  .join("\n")}

## Cross-tool installation: INSTALL.md

${sourceDocuments.install}

${optionalSection}`
      : `# Agent Plugins for Claude, Codex, Antigravity, and Grok Build

> ${llmsDescription}

This file is the complete repository-generated catalog for ChatGPT, Claude, Antigravity, OpenAI Codex, Grok Build, and other tools that can read Markdown context. Match the task against descriptions, search terms, tags, and component names. Check supported tools before suggesting an install command. ChatGPT can use this catalog as context but does not install these coding-agent plugins directly.

${authorContext}
## Resource map

- [Agent Plugins website](${site.url}/): Human-readable searchable directory.
- [LLM index](${site.url}/llms.txt): Compact link index matching the llms.txt format.
${marketplaceLinks()}
- [Claude Settings website](${sites.settings.url}/): Repository-backed Claude Code and Codex CLI configuration files.
- [Claude Settings LLM index](${sites.settings.url}/llms.txt): Compact link index for configuration files, guides, and catalog pages.
- [Claude Settings full reference](${sites.settings.url}/llms-full.txt): Complete CLAUDE.md, configuration files, plugin catalog, skill catalog, and install guide.

## Installation rules

- Add the Claude Code or OpenAI Codex marketplace once before installing individual plugins. When a plugin lists its own marketplace, add that one instead.
- Use only an install command listed for that plugin and tool.
- Antigravity CLI commands that start with \`uv run\` require a local checkout, uv, and agy. The installer packages shared skills and MCP servers for native installation.
- Some plugins need authentication, CLIs, MCP servers, or other dependencies. Read the plugin source and installation guide before use.

~~~bash
${marketplaceAddCommands.join("\n")}
~~~

## Catalog summary

- Plugin count: ${plugins.length}
- Categories: ${[...new Set(plugins.map((plugin) => plugin.category || "other"))].sort().join(", ")}
- Supported agent tools: Claude Code, OpenAI Codex, Grok Build, Antigravity CLI

${pluginCatalog}

${optionalSection}`;

  return plainText(body);
};
