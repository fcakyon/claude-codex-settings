import { readFileSync, writeFileSync } from 'node:fs'

// Usage: node patch-writing-guidelines.mjs <upstream command.md> <target SKILL.md>
// Turn the Vercel writing command into a vendor-neutral skill that links the repo-owned product pages reference.
const [source, target] = process.argv.slice(2)
const intro = 'Review the files or patterns provided by the user for compliance.'
const pointer = 'For landing pages, marketing sections and product docs, also apply [product pages and docs](references/product-pages.md).'
const replacements = [
  [/^---\ndescription:/, '---\nname: writing-guidelines\ndescription:'],
  [/^description:.*$/m, 'description: This skill should be used when the user asks to "review writing", "check documentation style", "audit interface copy", "review landing page copy", or "apply writing guidelines".'],
  [/^argument-hint: (.*)$/m, 'metadata:\n  argument-hint: $1'],
  [/^Review these files for compliance: \$ARGUMENTS$/m, intro],
  [/only for deliberate Vercel actions/, 'only for deliberate organization actions'],
  [/^- Dashboard deep links use.*$/m, '- Dashboard links should open the exact destination and preserve required context in the URL.'],
  [/^- Link to canonical product docs.*$/m, '- Link to canonical product documentation when relevant.'],
  [/^- AI Gateway model catalog:.*$/m, '- Link to the canonical model catalog for the selected provider when examples name models.'],
  [/sample repo in `vercel\/examples` for multi-step tutorials/, 'a sample repository for multi-step tutorials'],
  [/"Vercel Sandbox"/, '"Cloud Sandbox"'],
]
let text = replacements.reduce((t, [pattern, value]) => t.replace(pattern, value), readFileSync(source, 'utf8'))
const [, frontmatter] = text.split('---', 2)
if (!frontmatter.includes('\nlicense:')) text = text.replace(frontmatter, `${frontmatter.trimEnd()}\nlicense: MIT\n`)
if (!text.includes(intro)) throw new Error(`writing-guidelines: upstream intro line not found, update ${import.meta.filename}`)
if (!text.includes(pointer)) text = text.replace(intro, `${intro}\n\n${pointer}`)
if (/vercel/i.test(text)) throw new Error('writing-guidelines must remain vendor-neutral')
writeFileSync(target, text)
