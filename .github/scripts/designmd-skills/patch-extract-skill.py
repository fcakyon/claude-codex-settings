import re
import sys
from pathlib import Path

skill_md = Path(sys.argv[1])
text = skill_md.read_text(encoding="utf-8")

# Normalize frontmatter cleanly to match local plugin rules & triggers
parts = text.split("---\n", 2)
if len(parts) == 3:
    fm = """name: extract-design-md
description: This skill should be used when the user asks to "extract DESIGN.md", "pull design tokens from code", "audit styling", or "reverse-engineer a design system" from frontend source files or a live URL.
license: Apache-2.0
allowed-tools:
  - "stitch*:*"
  - "Bash"
  - "Read"
  - "Write"
  - "web_fetch"
"""
    body = parts[2]
else:
    fm = ""
    body = text

PHASE_3 = """### Phase 3: Write the DESIGN.md

Write `DESIGN.md` at the repository root. Inside a Stitch workspace without a
root file, use `.stitch/DESIGN.md`. Follow the Google `DESIGN.md` format
(`version: alpha`) that the `design-md` skill audits, and start from the
template at [examples/DESIGN.md](examples/DESIGN.md).

> [!IMPORTANT]
> Start the file with YAML front matter holding `version: alpha`, `name`,
> `description`, and the `colors`, `typography`, `spacing` and `rounded`
> tokens, with `colors.primary` at the top level. Add a `components:` block
> under `## Components` whose entries reference those tokens, such as
> `{colors.primary}`, so other skills can parse the system and the audit can
> check contrast.

Use only these `##` headings, in this order, and omit the ones you have
nothing for:

```markdown
## Overview
## Colors
## Typography
## Layout
## Elevation & Depth
## Shapes
## Motion & Micro-interaction
## Voice & Content Strategy
## Components
## Do's and Don'ts
```

Map the Phase 2 findings onto them: atmosphere to `Overview`, palette roles to
`Colors`, the type scale to `Typography`, grid and spacing to `Layout`,
surfaces and shadows to `Elevation & Depth`, radii to `Shapes`, component
styles to `Components`, and generation notes to `Do's and Don'ts`. Put
product-specific detail, such as navigation or domain components, in `###`
subsections under these headings.

For an app with lists or panes, also read how the source handles scroll bars,
pane resizing, truncated names, empty states and failures, and state each in
`Layout` or `Components`. Mark one the code never handles as undecided instead
of inventing it.

---

### Phase 4: Integration (Optional)

To push the design system into Stitch, pass the written `DESIGN.md` to the
connected Stitch MCP tools. If the user just wants the document, you're done
after Phase 3.

---

"""

GENERATION_NOTES = """#### 6. Generation Notes

Write the guidance another agent or Stitch needs to recreate the feel: name
colors by role and value, describe 2-3 key components in plain language, and
note what to avoid. These notes go into `## Components` and
`## Do's and Don'ts` in Phase 3.
"""

# Each pattern rewrites upstream text that names skills this repo does not ship, uses the old numbered
# sections, or breaks the writing rules. Missing anchors are fine, the checks below catch leftovers.
REPLACEMENTS = [
    (
        r"Analyze frontend source code to extract a comprehensive design system document\s+\(DESIGN\.md\)[\s\S]*?render the application\.",
        "Read frontend source code and write a `DESIGN.md` that captures the project's\n"
        "colors, typography, spacing, components and layout straight from the source\n"
        "files, without building or rendering the app.",
    ),
    (r"## Why This Exists\n[\s\S]*?(?=\n## )", ""),
    (r"\)\s+— the same headless Chrome tooling the `extract-static-html` skill uses\.", ")."),
    (r"Puppeteer, the same\s+approach the `extract-static-html` skill uses for its snapshot script\.", "Puppeteer."),
    (r"rendered page — (palette, fonts,\s+type scale, spacing, and button styles) — which", r"rendered page (\1), which"),
    (r"§1 Visual Theme & Atmosphere; color role assignment in Phase 2", "`## Overview` and color roles in Phase 2"),
    (r"§2 Accent & Interactive \(link color\)", "`## Colors` (link color)"),
    (r"§4 Buttons; cross-check", "`## Components` buttons, cross-check"),
    (r"Brand assets note in §1", "Brand assets note in `## Overview`"),
    (r"Read it in Phase 2 §1 to write the atmosphere paragraph", "Read it in Phase 2 step 1 to write `## Overview`"),
    (r"#### 6\. Stitch Generation Notes\n[\s\S]*?(?=\n---\n)", GENERATION_NOTES),
    (r"### Phase 3: Write the DESIGN\.md\n[\s\S]*?(?=## Quality Checklist)", PHASE_3),
    (
        r"Stitch generation notes use natural language, not CSS syntax",
        "Headings follow the canonical order and every `components:` reference resolves",
    ),
    (r"The atmosphere section reads", "`## Overview` reads"),
    (r"needed — this skill", "needed, since this skill"),
    (r"Consolidate them", "Merge them"),
    (r"are consolidated", "are merged"),
    (r" — ", ": "),
]
for pattern, replacement in REPLACEMENTS:
    body = re.sub(pattern, replacement, body)


def end_clause(match):
    """Turn a text semicolon into a period, leaving code spans and fenced blocks alone."""
    if match.group("code"):
        return match.group("code")
    return f".{match.group('space')}{match.group('next').upper()}"


body = re.sub(r"(?P<code>```[\s\S]*?```|`[^`\n]*`)|;(?P<space>\s+)(?P<next>\w)", end_clause, body)

footer = """
## Validate Extracted Output

After writing `DESIGN.md` (prefer repository root `DESIGN.md`, or `.stitch/DESIGN.md` inside Stitch workspaces), validate it with the `design-md` skill and run its audit:

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/design-md/scripts/audit-design-md.mjs" .
npx --yes @google/design.md lint DESIGN.md
```
"""

if "## Validate Extracted Output" not in body:
    body = body.rstrip() + "\n" + footer

leftovers = re.sub(r"```[\s\S]*?```|`[^`\n]*`", "", body)
for banned in ("—", ";", "§", "extract-static-html", "manage-design-system", "comprehensive", "onsolidat"):
    if banned in leftovers:
        raise SystemExit(f"extract-design-md: upstream text still contains {banned!r}, update {__file__}")
if PHASE_3 not in body:
    raise SystemExit(f"extract-design-md: Phase 3 anchor not found, update {__file__}")

skill_md.write_text(f"---\n{fm}---\n{body}", encoding="utf-8")
