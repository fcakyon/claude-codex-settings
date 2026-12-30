import {
  author,
  codingTools,
  rawRepositoryUrl,
  repositoryUrl,
  site,
} from "./content";
import { translations } from "./i18n";

export const llmsDescription = translations.en[site.variant].meta.description;

export const marketplaceAddCommands = codingTools
  .filter((tool): tool is typeof tool & { marketplace: string } => tool.id === "claude" || tool.id === "codex")
  .map((tool) => tool.marketplace);

export const authorProfileLinks = Object.entries(author.profiles)
  .map(([name, url]) => `- [${name}](${url}): Verified ${name} profile for ${author.name}.`)
  .join("\n");

export const marketplaceLinks = (includeInstall = true) =>
  [
    `- [GitHub repository](${repositoryUrl}): Canonical source history and repository files.`,
    includeInstall ? `- [Installation guide](${rawRepositoryUrl}/INSTALL.md): Prerequisites and cross-tool setup instructions.` : "",
    `- [Claude marketplace](${rawRepositoryUrl}/.claude-plugin/marketplace.json): Canonical plugin metadata, versions, categories, and sources.`,
    `- [Codex marketplace](${rawRepositoryUrl}/.agents/plugins/marketplace.json): OpenAI Codex plugin availability.`,
    `- [Grok Build marketplace](${rawRepositoryUrl}/.cursor-plugin/marketplace.json): Grok Build (formerly Cursor) plugin availability.`,
  ]
    .filter(Boolean)
    .join("\n");

export const optionalSection = `## Optional

- [README](${rawRepositoryUrl}/README.md): Full human-facing repository documentation.
`;

export const plainText = (body: string) =>
  new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
