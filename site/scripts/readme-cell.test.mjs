import assert from "node:assert/strict"
import { test } from "node:test"
import { marked } from "marked"
import { parseFragment } from "parse5"
import { cell } from "./readme-cell.mjs"

test("Keep Markdown punctuation and shorter backtick runs literal inside one table cell", () => {
  for (const [input, expected] of [
    ["`a *b*`", "a *b*"],
    ["`a|b\\c`", "a|b\\c"],
    ["`` a` ``", "a`"],
    ["``one `two` and [three](url)``", "one `two` and [three](url)"],
  ]) {
    const row = `| ${cell(input)} | ${cell("foo\\|bar")} |`
    const html = marked.parse(`| Prompt | Result |\n| --- | --- |\n${row}`)
    const walk = (node) => [node, ...(node.childNodes ?? []).flatMap(walk)]
    const cells = walk(parseFragment(html)).filter((node) => node.tagName === "td")
    assert.equal(cells.length, 2)
    const [code] = cells[0].childNodes
    assert.equal(code.tagName, "code")
    assert.equal(code.childNodes.length, 1)
    assert.equal(code.childNodes[0].value, expected)
    assert.equal(cells[1].childNodes[0].value, "foo\\|bar")
  }
})
