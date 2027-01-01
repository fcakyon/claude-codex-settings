import assert from "node:assert/strict"
import { readFileSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"
import { cell } from "./readme-cell.mjs"
import catalog, { demoLink, questByPlugin, skillAsset } from "../src/lib/catalog.ts"

const root = resolve(import.meta.dirname, "../..")
const website = "https://claudesettings.com/plugins"
const downloads = "https://github.com/fcakyon/claude-codex-settings/releases/latest/download"
const { plugins, skills } = catalog
const path = resolve(root, "README.md")
const readme = readFileSync(path, "utf8")
for (const plugin of Object.keys(plugins)) {
  assert.equal(readme.split(`href="${website}/${plugin}/"`).length, 2, `README must list ${plugin} once`)
}

const tables = new Map()
for (const [key, { examples }] of Object.entries(skills)) {
  const [plugin, name] = key.split("/")
  const rows = tables.get(plugin) ?? ["| Skill | Ask your agent | What you get |", "| --- | --- | --- |"]
  for (const [index, { prompt, outcome, demo }] of examples.entries()) {
    const skill = index ? "" : `[\`${name}\`](${website}/${plugin}/skills/${name}/) [ZIP](${downloads}/${skillAsset(plugin, name)})`
    rows.push(`| ${skill} | ${cell(prompt)} | ${cell(outcome)}${demoLink(demo).replaceAll("|", "%7C")} |`)
  }
  tables.set(plugin, rows)
}

const quests = new Map(questByPlugin)
const take = (map, plugin) => {
  const value = map.get(plugin)
  assert.ok(value && map.delete(plugin), `Unknown or repeated README marker: ${plugin}`)
  return value
}
// GitHub swaps any link to an uploaded video for its own player and drops the image inside, so animations link to the website.
// Two fit per row on desktop and stack on phones. An odd one out leads at full width.
const gallery = (names) => names.map((plugin, index) => {
  const { animation, transcript } = take(quests, plugin)
  const width = names.length % 2 && !index ? 824 : 410
  return `<a href="${website}/${plugin}/#demo"><img src="${animation}" width="${width}" alt="${plugin} demo: ${transcript}"></a>`
}).join("\n")
const updated = readme
  .replace(/<!-- quests (.+?) -->[\s\S]*?<!-- end-quests -->/g, (_, names) =>
    `<!-- quests ${names} -->\n<p align="center">\n${gallery(names.split(" "))}\n</p>\n<!-- end-quests -->`)
  .replace(/<!-- skill-examples (\S+) -->[\s\S]*?<!-- end-skill-examples -->/g, (_, plugin) =>
    `<!-- skill-examples ${plugin} -->\n\n${take(tables, plugin).join("\n")}\n\n<!-- end-skill-examples -->`)
assert.equal(tables.size + quests.size, 0, `README misses markers for: ${[...tables.keys(), ...quests.keys()].join(", ")}`)
if (process.argv.includes("--write")) writeFileSync(path, updated)
else assert.ok(updated === readme, "Refresh README examples with npm run examples --prefix site")
