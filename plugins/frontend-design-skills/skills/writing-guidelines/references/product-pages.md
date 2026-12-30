# Product pages and docs

Apply these rules with the main guidelines when the files are a landing page, a marketing section, interface labels, or product docs. `product-ui-design` owns page layout, navigation, and color contrast, and this file owns the words.

## Transactional email

Lead with what happened or what the reader needs to do. Cut generic greetings, welcome messages and team sign-offs when they repeat the sender or delay the action. Keep personal context, deadlines and recovery instructions that help the reader decide what to do.

## Landing copy

Review landing copy against these rules:

- Headline states the outcome in 4 to 7 sharp words, not corporate boilerplate, mechanism jargon (`Fast local search, minus the setup.`, not `Unified Enterprise Search Infrastructure Platform`) or flat inventory labels (`Installable plugins for coding agents`)
- Check the repo description, README and `llms.txt` before writing hero or meta copy so it leads with the product's core promise rather than a secondary option
- Add a supporting line only when the headline and visual leave open who it is for. Keep it to one crisp sentence, 1 or 2 balanced lines with no single-word orphan line
- Write in the audience's own lively, direct words, with zero corporate filler or buzzwords. Developer voice is for developer products
- For section subtitles, keep one only when it states a real reading rule (`Lower is better. Each metric has its own scale.`)
- Name compact hero stats with concrete nouns (`6 OAuth2`, `1 binary`) instead of cryptic shorthand (`6 + 6`), and omit raw URL slugs (`/docs/slug/`) beside titled doc links
- Primary action label names the real artifact: **Download for Mac**, **Open playground**, or **Add to Chrome**. Use **Get started** or **Sign in** only when the account itself is the product, and never **Learn more**
- One entry action carries no rollout machinery: never **Request closed beta access**, **Apply for invite**, or **Sign in** beside **Request access**. Sign-in enrolls closed-beta and waitlist accounts and reports the result, so no **Join waitlist** gate comes first
- Proof states only verified facts: real counts, integrations that work today and attributed quotes from real users. Remove a claim the repository or live product cannot confirm rather than soften it
- A caption for an animated example names the one behavior it shows
- Flag internal codenames, build names and roadmap items presented as shipped

## Comparison matrices and cost charts

- Write each feature-matrix row as a 3 to 7 word concrete outcome (`Sign-in in the same tab`, `Two Google accounts on one user`), never an abstract category (`Sign-in flow`) paired with a datasheet sentence
- Keep comparison cells scannable: use checkmarks, horizontal dashes, or 1 to 3 word distinctions (`Popup`, `Links only`, `Manual`, `Automatic`) instead of multi-clause sentences or `"Not included"`
- Pair each metric in a cost or footprint chart with a short plain takeaway (`40–80× less than Supabase`, `No database server`) and put caveats in one bottom footnote instead of repeating them per row

## SEO and share snippets

- Use short `<title>` tags (under 60 characters) and concise meta, OG, and X descriptions (roughly 50 to 120 characters) as truncation cues so search snippets and phones show one complete sentence without clipping
- Give Open Graph cards one short headline, the logo and a single product visual or unlabelled brand-logo grid, with no eyebrow, subtitle, text-pill roster, fake code mockup, small text or web address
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

Apply these checks when reviewing visible view headings, toolbar labels, and status indicators:

- **Cut sentences, keep facts.** Delete a line when people press the right control without it. A plan type, an account or a date stays as a short chip, since a bare name looks dull and says less.

  | Before | After |
  | --- | --- |
  | **Use your ChatGPT or Claude plan** and a paragraph on billing | **Connect your AI** |
  | `Claude`, "Claude Max Subscription", "Ready to answer" | `Claude` `Max` ✓ Connected |

- **Keep the words that protect people**: what gets deleted, recorded, sent or charged
- **One name per thing** in the menu, the heading, setup and the docs. Rename one of two neighbors that read alike
- Name the action in the user's words, two to four of them when that is enough. Replace a database label like **Save 3 contacts as known people** with **Save 3 contacts** when the extra words only describe how records are stored. Replace **Queued** with **File received. You can close this tab.** if processing continues after they leave. Remove phrases from the prompt or project brief unless they help someone use the screen.
- **Trim words, not meaning**: a universal icon such as `+`, search or close can stand alone with an accessible name and a tooltip. A count keeps a visible noun or sits in a row that already names it (`Pending 3`, not a bare `3`), because hover tooltips never appear on touch
- **Failures**: give each count a noun and a cause. Replace `30 failed` and **Retry failed** with `30 imports need an API key.` and **Add key**. When the app retries on its own, say so and offer no button (`The service is busy. Trying again in 5 minutes.`)
- **Leave out what only the team reads**, such as versions, IDs and queue counts. Write `Update ready`, not `Version 2.4.1 is ready`
- **Name the item, not its default story**: drop copy that restates the default origin or what the app did not do, such as `Added by you` or `link saved, content not read`. Lead with what the item is (`Q3 budget`, `Google Doc`, `owner/repo#12`) and add a next step only when one exists (`Connect Drive to read it`)
- **One line per screen**: follow a screen, popup or modal heading with at most one line of about 10 to 12 words (`We'll email you when your seat opens.`). Cut sentences that restate the heading or narrate obvious mechanics (`We are letting people in gradually`), and drop captions a mark already says, such as `Google account` under a Google `G`
- **Keep loading wording off compact spinner buttons**: show the spinner alone (`aria-label="Syncing…"`) rather than squeezing `Syncing…` beside an icon inside a fixed-size toolbar button
