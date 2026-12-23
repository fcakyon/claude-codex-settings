import test from 'node:test'
import assert from 'node:assert/strict'
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const repo = resolve(import.meta.dirname, '../..')
const skills = 'plugins/frontend-design-skills/skills'
const patcher = join(repo, '.github/scripts/frontend-design-skills/patch-writing-guidelines.mjs')
const pointer = '[product pages and docs](references/product-pages.md)'
const git = (cwd, ...args) => exec('git', ['-c', 'user.name=fixture', '-c', 'user.email=fixture@example.com', ...args], { cwd })

// Minimal upstream trees that carry every anchor the sync patches.
const renderers = ['core', 'react', 'react-native']
const upstreams = {
  'vercel-json-render': {
    LICENSE: 'Fixture license',
    ...Object.fromEntries(renderers.map(name => [`skills/${name}/SKILL.md`, `---\nname: ${name}\ndescription: Render UI\n---\n\n# ${name}\n`])),
  },
  'vercel-writing-guidelines': {
    'command.md': '---\ndescription: Review docs/prose for Vercel Writing Guidelines compliance\nargument-hint: <file-or-pattern>\n---\n\n# Writing Guidelines\n\nReview these files for compliance: $ARGUMENTS\n\n## Rules\n\n### Planning & content type\n\n- Every page has a plan referenced\n- Title is user-shaped (the user\'s question), not feature-shaped (the engineer\'s name)\n- Content type declared in `meta.contentType`: `Landing`\n- Every page opens with a one-paragraph summary of what the page covers\n- Every major section opens with a summary sentence\n- Acronyms spelled out on first use: "Content Security Policy (CSP) blocks inline scripts"\n- Define every term the first time you use it (link to its conceptual page)\n- Explain what every code block does in text (don\'t drop and run)\n- Define every term the first time it appears, link to its conceptual page\n- Multi-step flows wrapped in `<Steps/>` so structure is visible\n- Curly quotes `"` `"` and `\'` `\'`, not straight `"` or `\'`\n- Non-breaking spaces in `10&nbsp;MB`\n- Limit `we`: only for deliberate Vercel actions\n- `very`, `just`: filler; cut or rewrite\n- **Accuracy**: code samples run; screenshots use the ACME demo account\n- **Readability**: topics start with summaries\n- **Commands**: `lint; test` runs in order\n\n```ts\nconst ok = true; run(ok)\n```\n\ncontent/docs/ai-gateway.mdx:18 - acronym AI Gateway used before being spelled out\n\n### Review\n\n- Ping the team via the PR link\n\n### AI workflow\n\n- Use plan-mode in your editor (Cursor, Claude) before letting the model write\n\n### Anti-patterns (flag these)\n\n- Straight quotes (`"`, `\'`) instead of curly\n',
  },
  'openai-plugins': {
    'plugins/build-web-apps/skills/frontend-app-builder/SKILL.md': '---\nname: frontend-app-builder\ndescription: Build Web Apps upstream\n---\n\n# Frontend App Builder\n\nBuild things.\n',
  },
  'anthropic-claude-plugins-official': {
    'plugins/frontend-design/skills/frontend-design/SKILL.md': '---\nname: frontend-design\ndescription: upstream\nlicense: Complete terms in LICENSE.txt\n---\n\n# Frontend Design\n\nDesign things.\n',
  },
}

async function tempDir(t, prefix) {
  const dir = await mkdtemp(join(tmpdir(), prefix))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}

async function files(dir) {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true })
  const paths = entries.filter((e) => e.isFile() && !e.name.endsWith('.zip')).map((e) => join(e.parentPath, e.name))
  return Object.fromEntries(await Promise.all(paths.sort().map(async (p) => [relative(dir, p), await readFile(p, 'utf8')])))
}

async function fixture(t) {
  const root = await tempDir(t, 'frontend-sync-')
  const work = join(root, 'repo')
  for (const path of ['.github/scripts/_helpers.sh', '.github/scripts/sync-frontend-skills.sh', '.github/scripts/frontend-design-skills', 'plugins/frontend-design-skills']) {
    await cp(join(repo, path), join(work, path), { recursive: true })
  }
  const clones = join(root, 'clones')
  for (const [name, tree] of Object.entries(upstreams)) {
    const source = join(root, 'upstream', name)
    for (const [path, body] of Object.entries(tree)) {
      await mkdir(join(source, path, '..'), { recursive: true })
      await writeFile(join(source, path), body)
    }
    await git(source, 'init', '-q', '-b', 'main')
    await git(source, 'add', '.')
    await git(source, 'commit', '-qm', 'fixture')
    await mkdir(clones, { recursive: true })
    await git(root, 'clone', '-q', source, join(clones, name))
  }
  const sync = () => exec('bash', [join(work, '.github/scripts/sync-frontend-skills.sh')], { cwd: work, env: { ...process.env, FRONTEND_SKILLS_UPSTREAM_DIR: clones } })
  return { work, sync }
}

test('repeat sync keeps repo-owned frontend guidance', async (t) => {
  const { work, sync } = await fixture(t)
  await sync()
  const first = await files(join(work, skills))
  for (const name of renderers) {
    const dir = 'json-render-' + name
    assert.ok(first[dir + '/SKILL.md'].startsWith('---\nname: ' + dir + '\n'))
    assert.match(first[dir + '/SKILL.md'], /\nlicense: Apache-2.0\n/)
    assert.equal(first[dir + '/LICENSE'], upstreams['vercel-json-render'].LICENSE)
    const {stdout} = await exec('unzip', ['-p', join(work, skills, dir, dir + '.zip'), dir + '/SKILL.md'])
    assert.equal(stdout, first[dir + '/SKILL.md'])
  }
  const writing = first['writing-guidelines/SKILL.md']
  assert.equal(writing.split(pointer).length, 2, 'pointer to product pages appears exactly once')
  assert.match(writing, /^---\nname: writing-guidelines\n/)
  assert.match(writing, /\nlicense: MIT\n/)
  assert.doesNotMatch(writing, /vercel/i)
  assert.doesNotMatch(writing, /meta\.contentType|<Steps\/>|Curly quotes|Non-breaking spaces|Straight quotes|\bCursor\b|ACME demo account|### (?:Review|AI workflow|Anti-patterns)/)
  assert.match(writing, /filler\. Cut or rewrite\n- \*\*Accuracy\*\*: code samples run, screenshots use representative demo data\n/)
  assert.match(writing, /`lint; test` runs in order\n\n```ts\nconst ok = true; run\(ok\)\n```/)
  const libFiles = (await readdir(join(repo, skills, 'product-ui-design/scripts/lib')))
    .filter((name) => name.endsWith('.mjs'))
    .sort()
    .map((name) => `product-ui-design/scripts/lib/${name}`)
  assert.ok(libFiles.length > 0, 'product-ui-design/scripts/lib contains helper modules')
  for (const owned of ['writing-guidelines/references/interface-copy.md', 'writing-guidelines/references/product-pages.md', 'product-ui-design/SKILL.md', 'product-ui-design/references/control-examples.md', 'product-ui-design/scripts/audit-ui-slop.mjs', ...libFiles, 'frontend-testing-debugging/SKILL.md']) {
    assert.equal(first[owned], await readFile(join(repo, skills, owned), 'utf8'), `${owned} survives the sync unchanged`)
  }
  const { stdout: uiZipList } = await exec('unzip', ['-Z1', join(work, skills, 'product-ui-design', 'product-ui-design.zip')])
  for (const entry of ['product-ui-design/SKILL.md', 'product-ui-design/references/control-examples.md', 'product-ui-design/scripts/audit-ui-slop.mjs', ...libFiles]) {
    assert.ok(uiZipList.split('\n').includes(entry), `${entry} is packaged inside product-ui-design.zip`)
  }
  await sync()
  assert.deepEqual(await files(join(work, skills)), first, 'a second sync changes nothing')
})

test('writing patch is idempotent on the committed skill', async (t) => {
  const dir = await tempDir(t, 'writing-patch-')
  const committed = await readFile(join(repo, skills, 'writing-guidelines/SKILL.md'), 'utf8')
  await writeFile(join(dir, 'SKILL.md'), committed)
  await exec('node', [patcher, join(dir, 'SKILL.md'), join(dir, 'SKILL.md')])
  assert.equal(await readFile(join(dir, 'SKILL.md'), 'utf8'), committed)
})

test('writing patch handles reordered frontmatter and trailing Review headings and fails loudly on missing anchors', async (t) => {
  const dir = await tempDir(t, 'writing-patch-')
  await writeFile(
    join(dir, 'reordered.md'),
    '---\nargument-hint: <file>\ndescription: Review docs\n---\n\nReview these files for compliance: $ARGUMENTS\n\n## Rules\n\n### Review\n\n- Ping PR\n\n## Output Format\n\n- Clean\n'
  )
  await exec('node', [patcher, join(dir, 'reordered.md'), join(dir, 'patched.md')])
  const patched = await readFile(join(dir, 'patched.md'), 'utf8')
  assert.match(patched, /\nname: writing-guidelines\n/)
  assert.doesNotMatch(patched, /^### Review\b|Ping PR/m)
  assert.match(patched, /## Output Format/)

  await writeFile(join(dir, 'command.md'), '---\ndescription: x\n---\n\n# Writing Guidelines\n\nNew intro.\n')
  await assert.rejects(exec('node', [patcher, join(dir, 'command.md'), join(dir, 'SKILL.md')]), /intro line not found/)
})
