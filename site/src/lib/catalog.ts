import assert from "node:assert/strict"
import catalog from "./catalog-seo.json" with { type: "json" }

export interface SkillExample {
  prompt: string
  outcome: string
  demo?: string
}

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

export const demoLink = (url?: string) => url ? ` [Watch demo](<${url}>)` : ""

export default catalog
