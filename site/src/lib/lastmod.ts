import { execFileSync } from "node:child_process"
import { existsSync } from "node:fs"
import { resolve } from "node:path"

const catalog = "site/src/lib/catalog-seo.json"
const marketplace = ".claude-plugin/marketplace.json"

// A shallow checkout attributes unchanged files to its oldest available commit.
export function sourceDates(root: string) {
  const dates = new Map<string, string>()
  const git = (args: string[], input?: string) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8", input, maxBuffer: 64 * 1024 * 1024 })
  if (!existsSync(resolve(root, ".git")) || git(["rev-parse", "--is-shallow-repository"]).trim() === "true") return dates

  const history = git(["log", "--first-parent", "--format=@%cs", "--name-status", "--no-renames", "--",
    "plugins", ".claude", ".codex", "site/src/components", "site/src/lib/i18n.ts"])
  let date = ""
  for (const line of history.split("\n")) {
    if (line.startsWith("@")) {
      date = line.slice(1)
    } else if (line) {
      const [status, file] = line.split("\t")
      const component = file.match(/^plugins\/([^/]+)\/(?:commands\/|(?:claude-)?agents\/|output-styles\/|(?:claude-)?hooks\/|skills\/[^/]+\/SKILL\.md$|\.mcp\.json$|\.antigravity-plugin\/plugin\.json$)/)
      if (component && status !== "M") {
        const name = `components/${component[1]}`
        if (!dates.has(name)) dates.set(name, date)
      }
      const key = file.match(/^plugins\/[^/]+\/skills\/[^/]+\//)?.[0] ?? file
      if (!dates.has(key)) dates.set(key, date)
    }
  }

  // Read all revisions in one batch per file. A line starting with @ cannot occur in valid JSON.
  for (const path of [catalog, marketplace, ".agents/plugins/marketplace.json", ".cursor-plugin/marketplace.json"]) {
    const revisions = git(["log", "--first-parent", "--reverse", "--diff-filter=AM", `--format=%H:${path} %cs`, "--", path])
    const snapshots = git(["cat-file", "--batch=@%(rest)"], revisions)
    let previous = new Map<string, string>()
    for (const snapshot of snapshots.split(/^@/m).slice(1)) {
      const day = snapshot.slice(0, 10)
      const { plugins, skills } = JSON.parse(snapshot.slice(10))
      const entries = path === catalog
        ? { ...plugins, ...skills }
        : Object.fromEntries(plugins.map((plugin: { name: string }) => [`marketplace/${plugin.name}`, path === marketplace ? plugin : true]))
      const current = new Map<string, string>()
      for (const [key, entry] of Object.entries(entries)) {
        const value = JSON.stringify(entry)
        current.set(key, value)
        if (path === catalog && key.includes("/")) {
          const card = `card/${key}`
          const cached = previous.get(key) === value && previous.get(card)
          current.set(card, cached || JSON.stringify(entry, ["title", "description"]))
        }
      }
      for (const key of new Set([...previous.keys(), ...current.keys()])) {
        if (previous.get(key) !== current.get(key) && day > (dates.get(key) ?? "")) dates.set(key, day)
      }
      previous = current
    }
  }
  return dates
}
