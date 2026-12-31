import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { sourceDates } from "../src/lib/lastmod.ts"

test("Date each catalog entry and skill directory independently of builds and README edits", (t) => {
  const root = mkdtempSync(join(tmpdir(), "catalog-dates-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  assert.equal(sourceDates(root).size, 0)
  const git = (...args) => execFileSync("git", args, { cwd: root })
  git("init", "-q")
  const save = (day) => {
    git("add", ".")
    execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.org", "commit", "-qm", day], {
      cwd: root,
      env: { ...process.env, GIT_COMMITTER_DATE: day + "T12:00:00Z" },
    })
  }
  const catalog = join(root, "site/src/lib/catalog-seo.json")
  const skill = join(root, "plugins/demo/skills/example")
  mkdirSync(join(root, "site/src/lib"), { recursive: true })
  mkdirSync(skill, { recursive: true })
  const codex = join(root, ".agents/plugins/marketplace.json")
  mkdirSync(join(root, ".agents/plugins"), { recursive: true })
  writeFileSync(codex, JSON.stringify({ plugins: [{ name: "demo" }] }))
  const market = join(root, ".claude-plugin/marketplace.json")
  mkdirSync(join(root, ".claude-plugin"))
  writeFileSync(market, JSON.stringify({ plugins: [{ name: "external", version: "1" }] }))
  const entries = { plugins: { demo: { title: "Demo" } }, skills: { "demo/example": { title: "Example" } } }
  writeFileSync(catalog, JSON.stringify(entries))
  writeFileSync(join(skill, "SKILL.md"), "Example")
  save("2026-10-01")
  entries.plugins.demo.title = "New title"
  writeFileSync(catalog, JSON.stringify(entries, null, 2))
  writeFileSync(market, JSON.stringify({ plugins: [] }))
  writeFileSync(codex, JSON.stringify({ plugins: [] }))
  save("2026-10-02")
  writeFileSync(join(skill, "example.txt"), "Example output")
  writeFileSync(market, JSON.stringify({ plugins: [{ name: "external", version: "1" }] }))
  mkdirSync(join(root, "plugins/demo/commands"))
  writeFileSync(join(root, "plugins/demo/commands/test.md"), "Run tests")
  entries.skills["demo/example"].examples = [{ prompt: "Run tests", outcome: "A test report" }]
  writeFileSync(catalog, JSON.stringify(entries))
  save("2026-10-03")
  writeFileSync(join(root, "README.md"), "Unrelated")
  save("2026-10-04")
  const dates = sourceDates(root)
  assert.equal(dates.get("marketplace/external"), "2026-10-03")
  assert.equal(dates.get("marketplace/demo"), "2026-10-02")
  assert.equal(dates.get("components/demo"), "2026-10-03")
  assert.equal(dates.get("demo"), "2026-10-02")
  assert.equal(dates.get("demo/example"), "2026-10-03")
  assert.equal(dates.get("card/demo/example"), "2026-10-01")
  assert.equal(dates.get("plugins/demo/skills/example/"), "2026-10-03")
  writeFileSync(join(root, ".git/shallow"), git("rev-parse", "HEAD"))
  assert.equal(sourceDates(root).size, 0)
})
