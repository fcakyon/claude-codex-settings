import assert from "node:assert/strict"
import { readFileSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"
import { cell } from "./readme-cell.mjs"
import catalog, { demoLink, questByPlugin } from "../src/lib/catalog.ts"

const root = resolve(import.meta.dirname, "../..")
const { plugins, skills } = catalog
const path = resolve(root, "README.md")
const readme = readFileSync(path, "utf8")
for (const plugin of Object.keys(plugins)) {
  assert.ok(readme.includes(`href="https://claudesettings.com/plugins/${plugin}/"`), `README missing plugin link for ${plugin}`)
}
const tables = new Map()

for (const [key, { examples }] of Object.entries(skills)) {
  const [plugin, name] = key.split("/")
  assert.ok(readme.includes(`](https://claudesettings.com/plugins/${plugin}/skills/${name}/)`), `README missing skill link for ${key}`)
  const rows = tables.get(plugin) ?? ["| Skill | Example prompt | Expected result |", "| --- | --- | --- |"]
  for (const { prompt, outcome, demo } of examples) {
    rows.push(`| \`${name}\` | ${cell(prompt)} | ${cell(outcome)}${demoLink(demo).replaceAll("|", "%7C")} |`)
  }
  tables.set(plugin, rows)
}

const walkthroughs = [
  "| Plugin | What it does | Demo |",
  "| --- | --- | --- |",
  ...Array.from(questByPlugin, ([plugin, { src }]) =>
    `| [${plugin}](https://claudesettings.com/plugins/${plugin}/) | ${cell(plugins[plugin].title)} | [Watch](${src}) |`,
  ),
].join("\n")
const withDemos = readme.replace(/<!-- walkthroughs -->[\s\S]*?<!-- end-walkthroughs -->/, () =>
  `<!-- walkthroughs -->\n\n${walkthroughs}\n\n<!-- end-walkthroughs -->`,
)
const updated = withDemos.replace(/<details>[\s\S]*?(?=<\/details>)/g, (section) => {
  const plugin = section.match(/<!-- skill-examples (\S+) -->/)?.[1] ?? section.match(/href="https:\/\/claudesettings\.com\/plugins\/([^/]+)\/"/)?.[1]
  if (!plugin) return section
  const quest = questByPlugin.get(plugin)
  const body = section
    .replace(/<!-- quest -->[\s\S]*?<!-- end-quest -->\n\n/, "")
    .replace("</summary>\n\n", quest ? `</summary>\n\n<!-- quest -->\n[![${quest.description}](${quest.animation})](${quest.src})\n<!-- end-quest -->\n\n` : "</summary>\n\n")
    .replace(/<!-- skill-examples[^>]*-->\n[\s\S]*?<!-- end-skill-examples -->\n\n/, "")
  const rows = tables.get(plugin)
  tables.delete(plugin)
  return rows ? body + `<!-- skill-examples ${plugin} -->\n\n${rows.join("\n")}\n\n<!-- end-skill-examples -->\n\n` : body
})
assert.equal(tables.size, 0, `Missing README plugin sections: ${[...tables.keys()].join(", ")}`)
if (process.argv.includes("--write")) writeFileSync(path, updated)
else assert.ok(updated === readme, "Refresh README examples with npm run examples --prefix site")
