import { readFileSync, writeFileSync } from 'node:fs'

// Usage: node patch-writing-guidelines.mjs <upstream command.md> <target SKILL.md>
// Turn the Vercel writing command into a vendor-neutral skill that links the repo-owned references.
const [source, target] = process.argv.slice(2)
const intro = 'Review the files or patterns provided by the user for compliance.'
const pointer = 'For words inside an app, apply [interface copy](references/interface-copy.md) first. It wins over the rules below. For landing pages, marketing sections, emails and product docs, also apply [product pages and docs](references/product-pages.md).'
const lineDrops = [
  /^- Every page has a plan.*\n/gm,
  /^- Content type declared in `meta\.contentType`.*\n/gm,
  /^- `meta\.title` becomes the `H1`.*\n/gm,
  /^- Multi-step flows wrapped in `<Steps\/>`.*\n/gm,
  /^- Highlight load-bearing lines:.*\n/gm,
  /^- Curly quotes.*\n/gm,
  // Menus and buttons use sentence case, and an interface does not owe every surface a docs link.
  /^- Title case for nav labels:.*\n/gm,
  /^- \*\*Findability\*\*:.*\n/gm,
  /^content\/docs\/sandbox\.mdx:12 - .*\n/gm,
  /^- Non-breaking spaces in.*\n/gm,
  /^- For image generation default:.*\n/gm,
  /^- Every page opens with a one-paragraph summary of what the page covers.*\n/gm,
  /^- Define every term the first time it appears, link to its conceptual page.*\n/gm,
  /^content\/docs\/sandbox\.mdx:1 - missing meta\.contentType\n/gm,
  /^content\/docs\/ai-gateway\.mdx:18 - acronym AI Gateway used before being spelled out\n/gm,
  // Review and AI workflow cover team process, not copy, and the anti-pattern list repeats the rules above it.
  ...['Review', 'AI workflow', 'Anti-patterns \\(flag these\\)'].map((title) => new RegExp(`^### ${title}\\n[\\s\\S]*?(?=\\n#{2,3} |(?![\\s\\S]))`, 'm')),
]
const replacements = [
  [/^description:.*$/m, 'description: This skill should be used when the user asks to "review writing", "check documentation style", "audit interface copy", "review landing page copy", or "apply writing guidelines".'],
  [/^argument-hint: (.*)$/m, 'metadata:\n  argument-hint: $1'],
  [/^Review these files for compliance: \$ARGUMENTS$/m, intro],
  [/^### Planning & content type$/m, '### Planning'],
  [/^- Title is user-shaped \(the user's question\), not feature-shaped \(the engineer's name\)$/m, '- Guide titles are task-shaped ("Configure environment variables"), while product and reference surfaces name the surface directly'],
  [/^- Every major section opens with a summary sentence$/m, '- Long-form docs open with a short summary. Skip section subtitles whenever the heading and the visual, table, tabs or controls below already explain themselves'],
  [/^- Acronyms spelled out on first use: "Content Security Policy \(CSP\) blocks inline scripts"$/m, '- Spell out unfamiliar domain acronyms on first use ("Content Security Policy (CSP)"), never ubiquitous ones like API, URL, HTML, CSS, SQL, OAuth, OTP, RTL, RAM or AI'],
  [/^- Define every term the first time you use it \(link to its conceptual page\)$/m, '- Define unfamiliar domain terms on first use and link to their conceptual page'],
  [/^- Explain what every code block does in (?:prose|text) \(don't drop and run\)$/m, '- Explain non-obvious code blocks in one short line. Skip captions that merely restate a tab label or self-evident install command'],
  [/topics start with summaries/, 'section openings add information rather than restating headings'],
  [/only for deliberate Vercel actions/, 'only for deliberate organization actions'],
  [/Caveats when self-hosting on Cloudflare/, 'Caveats when running behind a reverse proxy'],
  [/^- Never em dashes.*$/m, '- Never em dashes (`—`), semicolons in text, or dashes (`-`) as punctuation. Use colons, commas, periods, or rephrase'],
  [/ and use action verbs/, ''],
  [/; pivot straight to the next point \([^)]*\)/i, '. Start with the next point'],
  [/use the ACME demo account/, 'use representative demo data'],
  [/\(TypeScript first; `<Steps\/>` for multi-step flows\)/, '(inline runnable snippets where applicable)'],
  [/^- Dashboard deep links use.*$/m, '- Dashboard links should open the exact destination and preserve required context in the URL.'],
  [/^- Link to canonical product docs.*$/m, '- Link to canonical product documentation when relevant.'],
  [/^- AI Gateway model catalog:.*$/m, '- Link to the canonical model catalog for the selected provider when examples name models.'],
  [/sample repo in `vercel\/examples` for multi-step tutorials/, 'a sample repository for multi-step tutorials'],
  [/^(- TypeScript is the default.*)$(?!\n- Format dates)/m, '$1\n- Format dates and numbers with `Intl.DateTimeFormat` and `Intl.NumberFormat`, never hardcoded formats'],
  [/^### Models in examples\n\n- Always use the latest model strings:.*$/m, '### Models in examples\n\n- Check the provider\'s live model catalog before naming a model, and replace retired strings such as `anthropic/claude-sonnet-4`'],
  [/; use `anthropic\/claude-opus-4-7`/, ', name the current model from the provider catalog'],
  [/one-paragraph TL;DR/, 'one-paragraph summary'],
  [/concise but comprehensive/, 'concise but complete'],
  [/\bprose\b/g, 'text'],
]
let text = replacements.reduce((t, [pattern, value]) => t.replace(pattern, value), readFileSync(source, 'utf8'))
text = lineDrops.reduce((t, pattern) => t.replace(pattern, ''), text)
// The rules forbid semicolons in text. Checklist items become comma lists and other clauses end. Code spans and
// fenced code keep theirs, but the fenced `text` block of sample review output is text and gets rewritten too.
const dropSemicolons = (part) =>
  part
    .replace(/^- \*\*[^*\n]+\*\*:.*$/gm, (line) => line.replace(/(`[^`\n]*`)|; /g, (match, code) => code ?? ', '))
    .replace(/(`[^`\n]*`)|; (\S)/g, (match, code, next) => code ?? (/\p{L}/u.test(next) ? `. ${next.toUpperCase()}` : `, ${next}`))
text = text
  .split(/(^```.*\n[\s\S]*?^```$)/m)
  .map((part) => {
    const isCode = part.startsWith('```') && !part.startsWith('```text\n')
    return isCode ? part : dropSemicolons(part)
  })
  .join('')
text = text.replace(/\n{3,}/g, '\n\n')
const [, frontmatter] = text.split('---', 2)
if (frontmatter === undefined) throw new Error(`writing-guidelines: frontmatter not found, update ${import.meta.filename}`)
let nextFrontmatter = frontmatter
if (!/\nname:\s*writing-guidelines\b/.test(nextFrontmatter)) nextFrontmatter = `\nname: writing-guidelines${nextFrontmatter}`
if (!nextFrontmatter.includes('\nlicense:')) nextFrontmatter = `${nextFrontmatter.trimEnd()}\nlicense: MIT\n`
if (nextFrontmatter !== frontmatter) text = text.replace(frontmatter, nextFrontmatter)
if (/^### Review\b/m.test(text)) throw new Error(`writing-guidelines: ### Review section was not removed, update ${import.meta.filename}`)
if (!text.includes(intro)) throw new Error(`writing-guidelines: upstream intro line not found, update ${import.meta.filename}`)
if (!text.includes(pointer)) text = text.replace(intro, `${intro}\n\n${pointer}`)
if (/vercel/i.test(text)) throw new Error('writing-guidelines must remain vendor-neutral')
writeFileSync(target, text)
