import { readFileSync, writeFileSync } from 'node:fs'

const path = process.argv[2]
const text = readFileSync(path, 'utf8')
const openai = path.includes('openai-frontend-design')
const routing = 'For product screens, controls and UX flows, use the installed `product-ui-design` skill first. It covers existing design systems and creating product-specific design rules. ' + (openai
  ? 'Use this skill when an image concept should lead and the build must match it.'
  : 'Use this skill to set a new art direction in code without image concepts.')
const description = openai
  ? 'This skill should be used when the user asks for "visual concepts", "image-led website design", or "concept fidelity". Create visual concepts and implement accepted art direction. Use product-ui-design for everyday product screens and controls.'
  : 'This skill should be used when the user asks for "art direction", "a distinctive visual identity", or "a visual redesign". Develop typography and composition for a new direction. Use product-ui-design for everyday product screens and controls.'
// Replace any earlier routing paragraph and its trailing blank lines so reruns stay idempotent.
writeFileSync(path, text.replace(/^(# .+)\n+(?:For product screens, controls and UX flows.*\n+)?/m, `$1\n\n${routing}\n\n`).replace(/^description:.*$/m, 'description: ' + description))
