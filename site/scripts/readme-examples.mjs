import assert from "node:assert/strict"
import { readFileSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"
import catalog, { demoLink } from "../src/lib/catalog.ts"

const root = resolve(import.meta.dirname, "../..")
const { plugins, skills } = catalog
const path = resolve(root, "README.md")
const readme = readFileSync(path, "utf8")
for (const plugin of Object.keys(plugins)) {
  assert.ok(readme.includes(`href="https://claudesettings.com/plugins/${plugin}/"`), `README missing plugin link for ${plugin}`)
}
const tables = new Map()
const cell = (text) => text.replaceAll("&", "&amp;").replaceAll("\\", "&#92;").replaceAll("|", "&#124;").replaceAll("<", "&lt;")
  .replace(/(`+)(.+?)\1/g, "<code>$2</code>")

for (const [key, { examples }] of Object.entries(skills)) {
  const [plugin, name] = key.split("/")
  assert.ok(readme.includes(`](https://claudesettings.com/plugins/${plugin}/skills/${name}/)`), `README missing skill link for ${key}`)
  const rows = tables.get(plugin) ?? ["| Skill | Example prompt | Expected result |", "| --- | --- | --- |"]
  for (const { prompt, outcome, demo } of examples) {
    rows.push(`| \`${name}\` | ${cell(prompt)} | ${cell(outcome)}${demoLink(demo).replaceAll("|", "%7C")} |`)
  }
  tables.set(plugin, rows)
}

const updated = readme.replace(/<details>[\s\S]*?(?=<\/details>)/g, (section) => {
  const plugin = section.match(/<!-- skill-examples (\S+) -->/)?.[1] ?? section.match(/href="https:\/\/claudesettings\.com\/plugins\/([^/]+)\/"/)?.[1]
  if (!plugin) return section
  const body = section.replace(/<!-- skill-examples[^>]*-->\n[\s\S]*?<!-- end-skill-examples -->\n\n/, "")
  const rows = tables.get(plugin)
  tables.delete(plugin)
  return rows ? body + `<!-- skill-examples ${plugin} -->\n\n${rows.join("\n")}\n\n<!-- end-skill-examples -->\n\n` : body
})
assert.equal(tables.size, 0, `Missing README plugin sections: ${[...tables.keys()].join(", ")}`)
if (process.argv.includes("--write")) writeFileSync(path, updated)
else assert.ok(updated === readme, "Refresh README examples with npm run examples --prefix site")
