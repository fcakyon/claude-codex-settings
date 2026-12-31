const entity = (char) => `&#${char.charCodeAt(0)};`

// Match whole backtick runs. Markdown still parses punctuation inside HTML code tags.
export function cell(text) {
  return text.replace(/(?<!`)(`+)(?!`)(.+?)(?<!`)\1(?!`)|[&\\|<]/g, (match, delimiter, code) => {
    if (!delimiter) return entity(match)
    const literal = code.replace(/^ (.*\S.*) $/, "$1")
    return `<code>${literal.replace(/[!-\/:-@\[-`{-~]/g, entity)}</code>`
  })
}
