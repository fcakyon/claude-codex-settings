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

footer = """
## Validate Extracted Output

After writing `DESIGN.md` (prefer repository root `DESIGN.md`, or `.stitch/DESIGN.md` inside Stitch workspaces), align tokens and sections with `design-md` (`version: alpha` front matter, top-level `colors.primary`, canonical `##` section order, and WCAG AA `>= 4.5:1` component pairs) and run the audit check:

```bash
node "../design-md/scripts/audit-design-md.mjs" .
npx --yes @google/design.md lint DESIGN.md
```
"""

if "## Validate Extracted Output" not in body:
    body = body.rstrip() + "\n" + footer

skill_md.write_text(f"---\n{fm}---\n{body}", encoding="utf-8")
