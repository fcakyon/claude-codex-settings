## Structural and anti-drift contract tests

- Keep architectural guards that stop a retired surface or cross-layer drift
  from returning: retired-surface tombstones, exhaustive allow/deny
  classification maps, single-seam AST checks, registry-to-QA or
  registry-to-doc parity tests. They own a contract, unlike copied inventories
  or source greps.
- Each guard must:
  - Assert a non-zero scanned file count (`scanned > 0`), so a walk that skips
    its root (`.`) or an empty glob fails.
  - Compare against canonical exported symbols, never a duplicated hardcoded list.
  - Keep exemptions narrow: tests and historical migrations only.
  - Name the canonical replacement in each tombstone.
