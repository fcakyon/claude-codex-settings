import { readFileSync } from "node:fs"
const read = (name) => readFileSync(new URL(name, import.meta.url), "utf8")
process.stdout.write(`<!--\n${read("Liberation-font-license.txt")}\n-->\n`)
process.stdout.write(
  read("index.html").replace(/<script src="([^"]+)"><\/script>/g, (_, file) => `<script>\n${read(file)}\n</script>`),
)
