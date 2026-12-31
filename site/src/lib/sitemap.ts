import { resolve } from "node:path"
import { claudeGuideFile, configurationDocuments, contentPages, plugins, site, skills, skillsByPlugin } from "./content"
import { locales } from "./i18n"
import { sourceDates } from "./lastmod"

const dates = sourceDates(resolve(process.cwd(), ".."))
const latest = (...values: (string | undefined)[]) => values.filter(Boolean).sort().at(-1)
const component = (name: string) => dates.get(`site/src/components/${name}.astro`)
const pluginDate = (name: string) => latest(dates.get(name), dates.get(`marketplace/${name}`), dates.get(`components/${name}`))
const exampleDate = latest(component("SkillExample"), component("InstallGuide"))
const pluginHub = latest(...plugins.map(({ name }) => pluginDate(name)))
const home = site.variant === "plugins"
  ? latest(pluginHub, component("PluginsPage"), component("PluginDirectory"), dates.get("site/src/lib/i18n.ts"))
  : latest(component("SettingsPage"), dates.get("site/src/lib/i18n.ts"), ...plugins.slice(0, 6).map(({ name }) => pluginDate(name)))

const modified = new Map<string, string | undefined>(Object.values(locales).map(({ path }) => [path, home]))
for (const skill of skills) {
  const related = skill.seo.related.map((key) => dates.get(`card/${key}`))
  modified.set(skill.detailUrl, latest(exampleDate, dates.get(`marketplace/${skill.plugin}`),
    dates.get(skill.key), dates.get(`plugins/${skill.plugin}/skills/${skill.name}/`), ...related))
}
for (const page of contentPages) {
  const path = `/${page.path}/`
  switch (page.kind) {
    case "plugin": {
      const items = skillsByPlugin[page.plugin] ?? []
      modified.set(path, latest(pluginDate(page.plugin), component("PluginPage"), component("InstallGuide"),
        ...(items.length ? [exampleDate, component("SkillCard"), ...items.map(({ key }) => dates.get(key))] : [])))
      break
    }
    case "pluginHub":
      modified.set(path, pluginHub)
      break
    case "skillHub":
      modified.set(path, latest(...skills.map(({ detailUrl }) => modified.get(detailUrl))))
      break
    case "configuration":
    case "provider": {
      const files = configurationDocuments.filter((file) => page.kind === "provider"
        ? file.provider === page.provider
        : file.path.startsWith(page.configuration === "claude-code" ? ".claude/" : ".codex/"))
      modified.set(path, latest(...files.map(({ path }) => dates.get(path))))
      break
    }
    case "settingsHub":
      modified.set(path, component("ContentPage"))
      break
    case "claudeGuide":
      modified.set(path, dates.get(claudeGuideFile.path))
      break
    case "installGuide":
      modified.set(path, component("InstallGuide"))
  }
}

export function sitemapLocation(path: string) {
  const date = modified.get(path)
  return `<loc>${site.url}${path}</loc>${date ? `<lastmod>${date}</lastmod>` : ""}`
}
