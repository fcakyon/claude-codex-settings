# Product pages and docs

Apply these rules with the main guidelines when the files are a landing page, a marketing section or product docs. `product-ui-design` owns page layout and navigation, and this file owns the words.

## Landing copy

Review landing copy against these rules:

- Headline states the outcome in 4 to 7 sharp words, not corporate boilerplate or mechanism jargon (`PocketBase auth, minus the bloat.`, not `Unified Authentication Infrastructure Platform`)
- Supporting line names who it is for and what it works with in one crisp sentence
- Keep modern developer voice: direct, concrete, confident, zero boomer corporate filler, zero rhetorical questions, zero em dashes or semicolons in text
- Primary action label names the real artifact: **Download for Mac**, **Open playground**, or **Add to Chrome**, not **Get started** or **Learn more**
- Proof states only verified facts: real counts, integrations that work today and attributed quotes from real users. Remove a claim the repository or live product cannot confirm rather than soften it
- A caption for an animated example names the one behavior it shows
- Flag internal codenames, build names and roadmap items presented as shipped

## SEO and share snippets

- Keep page `<title>` values under 60 characters and meta / OG / X descriptions within 90 to 120 characters so search results and phones never truncate mid-thought
- Keep Open Graph card headlines short and subtitles under 6 words, relying on the product visual instead of paragraph text
- Verify current tool, client, model and SDK names and their canonical root domains before publishing examples (never dead or rebranded tools such as Windsurf, Gemini CLI or Cursor, or stale subdomains)

## Docs pages

Review product docs against these rules:

- One task path per page, with a title that states the task (`Connect a calendar`)
- Quote settings, menu and button labels exactly as the current UI renders them, in bold, with their path: **Settings** › **Calendars** › **Connect**
- Numbered steps for sequences, tables or charts for options, limits and comparisons, and inline copyable code blocks for commands and config
- A screenshot shows the step it illustrates, from the current UI, cropped to the relevant area
- An instruction needed on several pages lives on one canonical page, and the others link to it with a one-line summary instead of repeating its steps
- Give privacy choices such as opting out of analytics in one clear instruction. State what is collected, who receives it, how long it is kept and how to remove it once in the policy
- Flag a quoted label the UI no longer shows
