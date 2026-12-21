---
name: writing-guidelines
description: This skill should be used when the user asks to "review writing", "check documentation style", "audit interface copy", "review landing page copy", or "apply writing guidelines".
metadata:
  argument-hint: <file-or-pattern>
license: MIT
---

# Writing Guidelines

Review the files or patterns provided by the user for compliance.

For interface copy, landing pages, marketing sections and product docs, also apply [product pages and docs](references/product-pages.md).

Read files, check against rules below. Output concise but complete: sacrifice grammar for brevity. High signal-to-noise.

## Rules

### Planning

- Guide titles are task-shaped ("Configure environment variables"), while product and reference surfaces name the surface directly
- Page does one job: tutorial OR how-to OR reference, not three at once
- Goal is verb-driven (Bloom's taxonomy): "configure", "explain", "debug" (testable)
- Multi-audience pages: short shared opener, then technical subsections

### Voice & tone

- Active voice. Mental test: append "by monkeys". If the sentence parses, rewrite
- Direct address: `you`, never `the user` or `one can`
- Imperative for steps: "Click **Add Project**", not "You will need to click **Add Project**"
- Sentences under 20 words target
- Contractions encouraged (`you'll`, `it's`) for warmth
- Present tense unless describing future behavior
- Limit `we`: only for deliberate organization actions ("we recommend", "we deprecated"), never as a stand-in for "you"
- No rhetorical questions (sounds like marketing)
- Second-read test: read each sentence once at speech pace. If you re-read to parse it, name the subject, the action, and the consequence (kill metaphor verbs and pronouns reaching back several sentences)

### Banned words

- `easy`, `simple`, `quick`: puts pressure on the reader and reads as marketing. Replace with concrete description ("one command", "default settings", "most projects don't need this")
- `very`, `just`, `really`: filler. Cut or rewrite

### Concision

- Earn every detail: cut a number, name, or implementation detail if a more general phrasing wouldn't change the reader's understanding or action
- Weasel words: replace vague qualifiers (`significantly`, `many`, `often`, `typically`, `generally`) with a specific number or claim
- Vague quantifiers: no `near-zero`, `sub-second`, `most requests`. Give the figure and cite it (`99.37% of requests see zero cold starts`)
- Filler/metaphor verbs: name the action instead of reaching for cadence (`moves through`, `lands`, `carries`, `hits` → the literal step)

### AI-generated tells (flag these)

- Summary-style transitions: never open a paragraph by recapping the last one (`With this setup complete…`, `Now that we've explored…`). Pivot straight to the next point (`In practice…`, `The catch is…`)
- Stop-start sentences: don't split one dependent idea into choppy fragments (`Previously this was manual. Now it's automatic. This saves time.` → one sentence). Short sentences for emphasis are fine
- Spec-sheet voice: rewrite sentences that read like a system reading a datasheet (`provides`, `is configurable`, `is explicitly labeled`)
- Cold-open paragraphs: a body paragraph whose first sentence works as a standalone heading has no antecedent. Carry the prior subject forward (`Because…`, `Once…`)
- Personified artifacts: machines don't perform human-physical actions (`hand the browser a URL` → `the browser fetches the URL`, `the token holds…` → `the token is stored…`)
- Reused framing: the angle must come from this page, not a template (`The question most teams face is whether…`)

### Tone, by content type

- **Tutorial**: warm, encouraging, predictable structure, no traps
- **How-to**: terse, direct (reader is mid-task)
- **Reference**: neutral, exhaustive, quotable
- **Conceptual**: explain like the reader will teach it back, examples and analogies welcome
- **Troubleshooting**: empathetic but not apologetic, acknowledge then fix

### Headings

- Sentence case for page headings (`H1` `H2` `H3`): "Configure environment variables", not "Configure Environment Variables"
- Title case for nav labels: "Configuring Environment Variables"
- Subheadings descriptive, not cute: "Caveats when running behind a reverse proxy", not "Caveats"
- Reader should be able to guess section content from the heading alone

### Structure

- Long-form docs open with a short summary. Skip section subtitles whenever the heading and the visual, table, tabs or controls below already explain themselves
- Spell out unfamiliar domain acronyms on first use ("Content Security Policy (CSP)"), never ubiquitous ones like API, URL, HTML, CSS, SQL, OAuth, OTP, RTL, RAM or AI
- Define unfamiliar domain terms on first use and link to their conceptual page
- Reference docs organized by surface. Education docs organized by reader task
- Keep paragraphs to 2 to 4 sentences. Split anything longer or covering two ideas

### Lists

- Three or more list-shaped items in a paragraph: convert to a list
- Bulleted for unordered. Numbered for ordered (lifecycles, sequential steps)
- Always introduce a list with a colon
- No periods at the end of list items unless they are full sentences
- Bold/description format: `- **Term**: description here` (colon after bold term)

### Code

- Code blocks need a language tag for syntax highlighting
- TypeScript is the default for new code unless the surface is genuinely language-agnostic
- Format dates and numbers with `Intl.DateTimeFormat` and `Intl.NumberFormat`, never hardcoded formats
- ≤80 columns per line in snippets
- ≤25 lines per snippet. Split longer blocks with text
- Omit defaults. Don't repeat variable definitions, use shared var
- Minimal comments in code blocks. Prefer text explanation
- Explain non-obvious code blocks in one short line. Skip captions that merely restate a tab label or self-evident install command
- Don't reference full example files at the end of guides ("See `train.py`"). The guide is the deliverable

### Placeholders

- Text placeholders: `snake_case`, descriptive: `your_access_token_here` (so reader can double-click to select before pasting)
- Number placeholders: count up `1234567890123` (recognizable as fake, predictable)
- Never `<TOKEN>`, `xxx`, `your-token`, or generic ALL_CAPS

### Data sizes & units

- Space + uppercase unit: `64 KB`, `5 KB`, `200 ms`
- Exception: seconds is bare: `30s`
- Consistent across the corpus so readers can develop scanning habits

### Money & pricing pages

- Uncompromising detail: err on "too much"
- Use tables for pricing
- Never assume reader knows the pricing model or whether their workload counts as one invocation or several
- Clarity and transparency above all else

### Emphasis

- **Bold** means UI element or critical fact, never emphasis-for-emphasis-sake
- Reaching for bold for tone: the sentence is weak. Rewrite it
- `Inline code` for paths, file extensions, identifiers, short snippets: `/api`, `.tsx`, `body`, `query`, `req`
- Rule: if it would look weird without a monospace font, monospace it

### Punctuation & typography

- Never em dashes (`—`), semicolons in text, or dashes (`-`) as punctuation. Use colons, commas, periods, or rephrase
- Ellipsis `…`, not three dots `...`
- Loading states end with `…`: `Loading…`, `Saving…`
- `&` over "and" only where space-constrained (nav labels, buttons)

### Source formatting

- Don't hard-wrap paragraphs: each paragraph is one line in source, let the editor wrap
- One blank line before headings. One blank line before and after code blocks
- No `---` horizontal rules between sections
- No extra blank lines between elements that aren't paragraph breaks

### Links

- Anchor text names the destination. Never bare URLs or `here`/`link`
- Dashboard links should open the exact destination and preserve required context in the URL.
- Link to canonical product documentation when relevant.
- Link to the canonical model catalog for the selected provider when examples name models.

### Models in examples

- Check the provider's live model catalog before naming a model, and replace retired strings such as `anthropic/claude-sonnet-4`

### Quality checklist (required boxes are non-negotiable)

- **Findability**: UI links to docs from any surface that exposes the feature
- **Accuracy**: code samples actually run, screenshots map 1:1 to current UI and use representative demo data
- **Relevance**: code samples included where applicable (inline runnable snippets where applicable)
- **Clarity**: overview addresses who/what/where/why, high-level use cases laid out, quickstart for new products, prerequisites listed on tutorials, a sample repository for multi-step tutorials, steps detailed not vague, visual aids in confusing sections, simplest path recommended when multiple exist
- **Completeness**: limits documented, all-limits tables updated, content plan followed and goals addressed
- **Readability**: nav names scannable and use action verbs, content types accurately used, subheadings descriptive, section openings add information rather than restating headings, code blocks formatted correctly, active voice where warranted

## Output Format

Group by file. Use `file:line` format (VS Code clickable). Terse findings.

```text
## content/docs/sandbox.mdx

content/docs/sandbox.mdx:12 - title "Cloud Sandbox" is feature-shaped, not user-question
content/docs/sandbox.mdx:24 - passive voice ("the sandbox is created...")
content/docs/sandbox.mdx:31 - banned word "easy"
content/docs/sandbox.mdx:47 - "..." → "…"
content/docs/sandbox.mdx:58 - code block missing language tag
content/docs/sandbox.mdx:71 - placeholder <TOKEN> → your_access_token_here
content/docs/sandbox.mdx:89 - "64KB" → "64 KB"
content/docs/sandbox.mdx:102 - H2 "Caveats" too generic. Add specificity
content/docs/sandbox.mdx:118 - em dash in text, replace with colon/comma

## content/docs/ai-gateway.mdx

content/docs/ai-gateway.mdx:5 - title case in H1. Sentence case only
content/docs/ai-gateway.mdx:34 - bold for emphasis, not UI element
content/docs/ai-gateway.mdx:52 - `anthropic/claude-sonnet-4` outdated, name the current model from the provider catalog
content/docs/ai-gateway.mdx:71 - hard-wrapped paragraph (lines 71-74)

## content/docs/cron.mdx

✓ pass
```

State issue + location. Skip explanation unless fix is non-obvious. No preamble.
