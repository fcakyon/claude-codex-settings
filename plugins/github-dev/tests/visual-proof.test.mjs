import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {test} from 'node:test'
import {fileURLToPath} from 'node:url'

const hook = fileURLToPath(new URL('../hooks/scripts/require_visual_proof.py', import.meta.url))
const git = (cwd, ...args) => {
  const result = spawnSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], {encoding: 'utf8'})
  assert.equal(result.status, 0, result.stderr)
}
const button = variant => `export const Save = () => (\n  <Button\n    variant="${variant}"\n  />\n)`

// [file, content, needs visual proof, content on the base branch]
const CASES = [
  ['Sources/CodexBarCore/Fetcher.swift', 'let balance = try decoder.decode(Credits.self, from: data)', false],
  ['Sources/App/MenuView.swift', 'struct MenuView: View {\n  var body: some View { Text("Hi").padding(4) }\n}', true],
  ['Sources/App/SaveView.swift', 'struct SaveView: View {\n  var body: some View {\n    Text("Delete")\n  }\n}', true, 'struct SaveView: View {\n  var body: some View {\n    Text("Save")\n  }\n}'],
  ['app/screens/Home.tsx', 'export const Home = () => <View style={styles.card}><Text>Hi</Text></View>', true],
  ['app/screens/Save.tsx', button('danger'), true, button('primary')],
  ['app/screens/Save.tsx', `${button('primary')}\nconst limit = 2`, false, `${button('primary')}\nconst limit = 1`],
  ['app/screens/Save.tsx', 'export const Save = ({onSave}) => (\n  <Button\n    variant="primary"\n    onPress={onSave}\n  />\n)', false, 'export const Save = ({onClick}) => (\n  <Button\n    variant="primary"\n    onPress={onClick}\n  />\n)'],
  ['app/screens/Save.tsx', 'export const Save = () => (\n  <Button\n    variant="primary"\n    data-testid="save-btn"\n  />\n)', false, 'export const Save = () => (\n  <Button\n    variant="primary"\n    data-testid="old-btn"\n  />\n)'],
  ['apps/macos/Tests/AppTests/ViewTests.swift', 'struct Fake: View {\n  var body: some View { Text("Hi") }\n}', false],
  ['Sources/App/MenuViewTests.swift', 'let v = Text("Hi").padding(4)', false],
  ['src/server/context.tsx', 'export const Ctx = createContext<Session | null>(null)', false],
  ['app/theme/styles.ts', 'export const styles = StyleSheet.create({card: {padding: 8}})', true],
  ['src/render/svg.ts', 'const bar = `<rect width="${w}" height="4" fill="${color}"/>`', true],
  ['src/codexbar.ts', 'const cache = new Map<string, Promise<number>>()', false],
  ['web/index.css', '.card { padding: 8px }', true],
  ['web/latin.css', '.card { content: "\xff" }', true],
  ['app/screens/Home.test.tsx', 'render(<Home />)', false],
  ['.github/scripts/test_seo_audit.mjs', 'const fixture = "<svg><title>Chart</title></svg>"', false],
  ['test_helper.mjs', 'const s = "<svg><rect /></svg>"', false],
  ['scripts/test-banner.mjs', 'const html = "<div className=\\"card\\"></div>"', false],
  ['plugins/foo/tests/fixture.tsx', 'export const F = () => <button />', false],
  ['src/__tests__/card.ts', 'const s = "className=\\"x\\""', false],
  ['apps/web/src/app/[lang]/faq/page.js', 'export default function Page() {\n  const items = [1, 2, 3, 4]\n  return <Faq items={items} />\n}', true, 'export default function Page() {\n  const items = [1, 2, 3]\n  return <Faq items={items} />\n}'],
  ['apps/web/src/component/Banner.js', 'export const Banner = () => <section><h2>Hi</h2></section>', true],
  ['apps/web/src/app/api/health/route.js', 'export async function GET() { return Response.json({ok: true}) }', false],
  ['apps/web/src/util/compare.js', 'export const lt = (a, b) => a < b && b > 0', false],
  ['apps/web/dictionaries/en.json', '{"faq": {"title_1": "Updated"}}', true],
  ['apps/web/locales/pt-BR.json', '{"hello": "Ola"}', true],
  ['apps/web/dictionaries/schema.json', '{"type": "object"}', false],
  ['support/questions.json', '[{"question": "Hi"}]', false],
]

test('only branches whose changed lines touch UI need visual proof', t => {
  const repo = mkdtempSync(path.join(tmpdir(), 'visual-proof-'))
  t.after(() => rmSync(repo, {recursive: true, force: true}))
  git(repo, 'init', '-q')
  git(repo, 'commit', '-q', '--allow-empty', '--no-verify', '-m', 'base')
  git(repo, 'branch', 'root')
  mkdirSync(path.join(repo, 'nested'))
  for (const [file, content, visual, before] of CASES) {
    git(repo, 'checkout', '-q', '-B', 'case', 'root')
    mkdirSync(path.join(repo, path.dirname(file)), {recursive: true})
    const commit = text => {
      // latin1 keeps every case ASCII except the raw 0xff byte that makes the diff invalid UTF-8
      writeFileSync(path.join(repo, file), `${text}\n`, 'latin1')
      git(repo, 'add', '-A')
      git(repo, 'commit', '-q', '--no-verify', '-m', 'case')
    }
    if (before !== undefined) commit(before)
    git(repo, 'update-ref', 'refs/remotes/origin/main', 'HEAD')
    commit(content)
    // run from a subfolder with prefix-less diffs too, since both once hid every UI change
    for (const [cwd, env] of [[repo, {}], [path.join(repo, 'nested'), {GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'diff.noprefix', GIT_CONFIG_VALUE_0: 'true'}]]) {
      const result = spawnSync('python3', [hook], {
        input: JSON.stringify({tool_name: 'Bash', cwd, tool_input: {command: "gh pr create --title t --body 'Fix parsing.'"}}),
        encoding: 'utf8',
        env: {...process.env, ...env},
      })
      assert.equal(result.status, 0, result.stderr)
      assert.equal(result.stdout.includes('visual proof'), visual, `${file} from ${cwd}`)
    }
  }
})
