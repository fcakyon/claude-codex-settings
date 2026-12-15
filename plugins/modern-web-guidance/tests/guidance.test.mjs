import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {test} from 'node:test'
import {fileURLToPath} from 'node:url'

const guidance = fileURLToPath(new URL('../skills/modern-web-guidance/scripts/guidance', import.meta.url))
const patchScript = fileURLToPath(new URL('../../../.github/scripts/modern-web-guidance/patch-chrome-extensions.mjs', import.meta.url))
const sourcePitfalls = fileURLToPath(new URL('../../../.github/scripts/modern-web-guidance/runtime-pitfalls.md', import.meta.url))
const chromeSkillDir = fileURLToPath(new URL('../skills/chrome-extensions', import.meta.url))

const withTempDir = (t, prefix) => {
  const dir = mkdtempSync(path.join(tmpdir(), prefix))
  t.after(() => rmSync(dir, {recursive: true, force: true}))
  return dir
}

test('the packaged launcher can find and retrieve the form accessibility guide', t => {
  const cwd = withTempDir(t, 'guidance-smoke-')
  const options = {cwd, encoding: 'utf8', env: {...process.env, TMPDIR: cwd}}
  const search = spawnSync(guidance, ['search', 'announce form errors'], options)
  assert.equal(search.status, 0, search.stderr)
  const id = 'accessible-error-announcement'
  assert.ok(JSON.parse(search.stdout).some(guide => guide.id === id))
  const result = spawnSync(guidance, ['retrieve', id], options)
  assert.equal(result.status, 0, result.stderr)
  const saved = result.stdout.match(/saved to (.+?) to prevent CLI stdout truncation/)
  const content = saved ? readFileSync(saved[1], 'utf8') : result.stdout
  assert.match(content, /aria-invalid/)
})

test('checked-in chrome-extensions skill matches runtime-pitfalls source and style hygiene', () => {
  const skillMd = readFileSync(path.join(chromeSkillDir, 'SKILL.md'), 'utf8')
  const checkedInPitfalls = readFileSync(path.join(chromeSkillDir, 'references/extensions/runtime-pitfalls.md'), 'utf8')
  const expectedPitfalls = readFileSync(sourcePitfalls, 'utf8')
  assert.equal(checkedInPitfalls, expectedPitfalls)
  assert.match(skillMd, /^\| Runtime pitfalls & startup \| `references\/extensions\/runtime-pitfalls\.md` \|$/m)
  assert.equal(expectedPitfalls.includes('\u2014'), false, 'runtime-pitfalls must not contain em dashes')
  assert.equal(expectedPitfalls.includes('\u003b'), false, 'runtime-pitfalls must not contain semicolons')
})

test('patch-chrome-extensions patches the real SKILL.md cleanly and stays idempotent', t => {
  const dir = withTempDir(t, 'chrome-ext-patch-')
  const skillMdPath = path.join(dir, 'SKILL.md')
  const pitfallsPath = path.join(dir, 'references/extensions/runtime-pitfalls.md')
  const committedSkillMd = readFileSync(path.join(chromeSkillDir, 'SKILL.md'), 'utf8')
  const pitfallsRow = '\n| Runtime pitfalls & startup | `references/extensions/runtime-pitfalls.md` |'
  assert.ok(committedSkillMd.includes(pitfallsRow))

  writeFileSync(skillMdPath, committedSkillMd.replace(pitfallsRow, ''), 'utf8')
  const first = spawnSync('node', [patchScript, dir], {encoding: 'utf8'})
  assert.equal(first.status, 0, first.stderr)
  assert.equal(readFileSync(skillMdPath, 'utf8'), committedSkillMd)
  assert.equal(readFileSync(pitfallsPath, 'utf8'), readFileSync(sourcePitfalls, 'utf8'))

  const second = spawnSync('node', [patchScript, dir], {encoding: 'utf8'})
  assert.equal(second.status, 0, second.stderr)
  assert.equal(readFileSync(skillMdPath, 'utf8'), committedSkillMd)
  assert.equal(readFileSync(pitfallsPath, 'utf8'), readFileSync(sourcePitfalls, 'utf8'))
})

test('patch-chrome-extensions preserves CRLF line endings', t => {
  const dir = withTempDir(t, 'chrome-ext-crlf-')
  const skillMdPath = path.join(dir, 'SKILL.md')
  writeFileSync(
    skillMdPath,
    '# Chrome Extensions\r\n\r\n| Message passing | `references/extensions/message-passing.md` |\r\n| Icons | `references/extensions/icons.md` |\r\n',
    'utf8',
  )

  const result = spawnSync('node', [patchScript, dir], {encoding: 'utf8'})
  assert.equal(result.status, 0, result.stderr)
  assert.equal(
    readFileSync(skillMdPath, 'utf8'),
    '# Chrome Extensions\r\n\r\n| Message passing | `references/extensions/message-passing.md` |\r\n| Runtime pitfalls & startup | `references/extensions/runtime-pitfalls.md` |\r\n| Icons | `references/extensions/icons.md` |\r\n',
  )
})

test('patch-chrome-extensions fails cleanly without writing files on missing or duplicate anchors', t => {
  for (const body of [
    '# Chrome Extensions\n\nNo table here.\n',
    '# Chrome Extensions\n\n| Message passing | `references/extensions/message-passing.md` |\n| Message passing | `references/extensions/message-passing.md` |\n',
  ]) {
    const dir = withTempDir(t, 'chrome-ext-bad-anchor-')
    writeFileSync(path.join(dir, 'SKILL.md'), body, 'utf8')
    const result = spawnSync('node', [patchScript, dir], {encoding: 'utf8'})
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /Expected \d+ match/)
    assert.equal(existsSync(path.join(dir, 'references/extensions/runtime-pitfalls.md')), false)
  }
})
