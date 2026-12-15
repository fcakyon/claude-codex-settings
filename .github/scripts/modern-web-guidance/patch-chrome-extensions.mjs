import {copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import path from 'node:path'

const ANCHOR_RE = /^\| Message passing \| `references\/extensions\/message-passing\.md` \|(?=\r?$)/m
const PITFALLS_REL = 'references/extensions/runtime-pitfalls.md'
const PITFALLS_ROW = `| Runtime pitfalls & startup | \`${PITFALLS_REL}\` |`
const EXISTING_ROW_RE = /^[ \t]*\|[^\n]*references\/extensions\/runtime-pitfalls\.md[^\n]*?(?=\r?$)/m

const skillDirArg = process.argv[2]
if (!skillDirArg) {
  console.error('Usage: node patch-chrome-extensions.mjs <chrome-extensions-skill-dir>')
  process.exit(1)
}

const skillDir = path.resolve(skillDirArg)
const sourcePitfalls = path.join(import.meta.dirname, 'runtime-pitfalls.md')
const targetPitfalls = path.join(skillDir, PITFALLS_REL)
const skillMdPath = path.join(skillDir, 'SKILL.md')

if (!existsSync(skillMdPath)) {
  console.error(`Missing SKILL.md at ${skillMdPath}`)
  process.exit(1)
}

const original = readFileSync(skillMdPath, 'utf8')
const eol = original.includes('\r\n') ? '\r\n' : '\n'

let updated = original
if (original.includes(PITFALLS_ROW)) {
  const rowMatches = original.match(new RegExp(EXISTING_ROW_RE.source, 'gm')) || []
  if (rowMatches.length !== 1) {
    console.error(`Expected 1 existing pitfalls row in ${skillMdPath}, found ${rowMatches.length}`)
    process.exit(1)
  }
} else if (EXISTING_ROW_RE.test(original)) {
  updated = original.replace(EXISTING_ROW_RE, PITFALLS_ROW)
} else {
  const anchorMatches = original.match(new RegExp(ANCHOR_RE.source, 'gm')) || []
  if (anchorMatches.length !== 1) {
    console.error(`Expected 1 match for message passing anchor in ${skillMdPath}, found ${anchorMatches.length}`)
    process.exit(1)
  }
  updated = original.replace(ANCHOR_RE, (line) => `${line}${eol}${PITFALLS_ROW}`)
}

mkdirSync(path.dirname(targetPitfalls), {recursive: true})
copyFileSync(sourcePitfalls, targetPitfalls)
if (updated !== original) {
  writeFileSync(skillMdPath, updated, 'utf8')
}
