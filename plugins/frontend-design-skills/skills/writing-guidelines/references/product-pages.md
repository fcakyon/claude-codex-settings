# Product pages and docs

Apply these rules with the main guidelines when the files are a landing page, a marketing section or product docs. `product-ui-design` owns page layout and navigation, and this file owns the words.

## Landing copy

Review landing copy against these rules:

- Headline states the outcome in 4 to 7 sharp words, not corporate boilerplate or mechanism jargon (`Fast local search, minus the setup.`, not `Unified Enterprise Search Infrastructure Platform`)
- Supporting line names who it is for and what it works with in one crisp sentence
- Keep modern, direct developer voice with zero corporate filler or buzzwords
- Primary action label names the real artifact: **Download for Mac**, **Open playground**, or **Add to Chrome**, not **Get started** or **Learn more**
- Proof states only verified facts: real counts, integrations that work today and attributed quotes from real users. Remove a claim the repository or live product cannot confirm rather than soften it
- A caption for an animated example names the one behavior it shows
- Flag internal codenames, build names and roadmap items presented as shipped

## SEO and share snippets

- Use short `<title>` tags (under 60 characters) and concise meta, OG, and X descriptions (roughly 50 to 120 characters) as truncation cues so search snippets and phones show one complete sentence without clipping
- Keep Open Graph card headlines short and subtitles under 6 words, relying on the product visual instead of paragraph text
- Verify current tool, client, model and SDK names and their canonical root domains before publishing examples (never retired or rebranded product names, or stale subdomains)

## Docs pages

Review product docs against these rules:

- One task path per page, with a title that states the task (`Connect a calendar`)
- Quote settings, menu and button labels exactly as the current UI renders them, in bold, with their path: **Settings** › **Calendars** › **Connect**
- Numbered steps for sequences, tables or charts for options, limits and comparisons, and inline copyable code blocks for commands and config
- A screenshot shows the step it illustrates, from the current UI, cropped to the relevant area
- An instruction needed on several pages lives on one canonical page, and the others link to it with a one-line summary instead of repeating its steps
- Give privacy choices such as opting out of analytics in one clear instruction. State what is collected, who receives it, how long it is kept and how to remove it once in the policy
- Flag a quoted label the UI no longer shows

## Interface labels and chrome

Apply these checks when reviewing app headers, toolbar actions, status controls and compact indicators:

- **Drop duplicate tab headings**: never repeat the active top navigation tab (`Calendar`, `Emails`) as the main `H1` right below the tab bar when live context (such as the active date range) serves as a single-line heading
- **Trim filler nouns from self-evident controls**: use a standalone count circle (`1` with tooltip and accessible label `1 invite to answer`) instead of `Invites 1`, and an icon-only `Sync` or `+` toolbar button with a tooltip instead of repeating `Sync` text next to the icon
- **Keep loading text off spinner buttons**: show the spinner alone (`aria-label="Syncing…"`) instead of squeezing `Syncing…` beside an icon inside a fixed toolbar button
- **Format date ranges concisely**: use `Intl.DateTimeFormat.formatRange` with short weekday and month names (`Sat, Dec 5, 2026` or `Nov 30 – Dec 6, 2026`) so ranges stay on one line down to `320 px` viewports
- **Contrast exception rule**: pair pure white `#ffffff` only with compact brand glyphs or numeric count circles on vivid brand accent (`>= 3:1`), and keep body copy and status labels on soft surfaces at `>= 4.5:1` rather than white or black text on solid accent fills
