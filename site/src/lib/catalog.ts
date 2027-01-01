import assert from "node:assert/strict"
import catalog from "./catalog-seo.json" with { type: "json" }

export interface SkillExample {
  prompt: string
  outcome: string
  demo?: string
}

export const quests = Object.entries(catalog.skills).flatMap(([key, skill]) => {
  if (!("quest" in skill)) return []
  const [plugin, name] = key.split("/")
  const { src, poster, animation, transcript } = skill.quest
  for (const url of [src, poster, animation]) assert.equal(new URL(url).protocol, "https:")
  const { description } = catalog.plugins[plugin as keyof typeof catalog.plugins]
  return [{ plugin, skill: name, description, src, poster, animation, transcript }]
})

export const questByPlugin = new Map(quests.map((quest) => [quest.plugin, quest]))
assert.equal(questByPlugin.size, quests.length, "Only one animation per plugin is supported")

const prompts = new Set<string>()
for (const [key, skill] of Object.entries(catalog.skills)) {
  const examples: SkillExample[] = skill.examples
  assert.ok(Array.isArray(examples) && examples.length, `${key} needs a prompt and expected outcome`)
  for (const example of examples) {
    const { prompt, outcome, demo } = example
    for (const value of [prompt, outcome]) {
      assert.ok(typeof value === "string" && value.trim() && !/[\r\n]/.test(value), `${key} needs single-line example text`)
    }
    assert.ok(!prompts.has(prompt), `${key} repeats a prompt`)
    prompts.add(prompt)
    if (demo !== undefined) {
      const url = new URL(demo)
      assert.equal(url.protocol, "https:", `${key} needs an HTTPS recording URL`)
      example.demo = url.href
    }
  }
}

const skillNames = Object.keys(catalog.skills).map((key) => key.split("/")[1])
// Matches the asset names in .github/scripts/_helpers.sh.
export const skillAsset = (plugin: string, name: string) => {
  if (skillNames.indexOf(name) === skillNames.lastIndexOf(name)) return `${name}.zip`
  return `${name === "pdf" ? plugin.replace(/-office-skills$/, "") : plugin}-${name}.zip`
}

export const demoLink = (url?: string) => url ? ` [Watch demo](<${url}>)` : ""

export default catalog
