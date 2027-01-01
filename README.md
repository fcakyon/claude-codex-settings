<p align="center">
  <a href="https://agentplugins.net/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/e27315aa4c3b6bd1/readme/hero.webp" width="100%" alt="A mechanical keyboard whose keys are plugins, with 54 plugins and 153 skills for Claude Code, Codex, Grok Build and Antigravity"></a>
</p>

<h1 align="center">Claude &amp; Codex Settings</h1>

<p align="center">Battle-tested skills, plugins, hooks and settings for Claude Code, Codex, Antigravity, Grok Build, Kimi and more.</p>

<p align="center">
  <a href="#installation"><strong>Install</strong></a> ·
  <a href="https://agentplugins.net/">Search plugins</a> ·
  <a href="https://claudesettings.com/skills/">All skills</a> ·
  <a href="https://claudesettings.com/">Setup guides</a> ·
  <a href="#configuration">Configuration</a>
</p>

<p align="center"><a href="https://github.com/fcakyon/claude-codex-settings/blob/traffic-data/history.json"><img src="https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Ffcakyon%2Fclaude-codex-settings%2Ftraffic-data%2Fclones.json&cacheSeconds=3600" alt="Downloads"></a> <a href="https://github.com/fcakyon/claude-codex-settings/blob/traffic-data/history.json"><img src="https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Ffcakyon%2Fclaude-codex-settings%2Ftraffic-data%2Fviews.json&cacheSeconds=3600" alt="Views"></a></p>

## Installation

Add the marketplace once, then install any plugin by name. Some plugins need [extra setup](INSTALL.md).

<details open>
<summary><a href="https://code.claude.com/docs/en/plugins-reference"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/3f7251a3734fa17f/keycaps/tool-claude.svg" height="32" align="absmiddle" alt=""></a> <strong>Claude Code</strong></summary>

```bash
claude plugin marketplace add fcakyon/claude-codex-settings
claude plugin install humanize@claude-settings
```

Desktop app: **+** → **Plugins** → **Add plugin**

</details>

<details>
<summary><a href="https://developers.openai.com/plugins/build/plugins"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/2e1f51dda8e56869/keycaps/tool-codex.svg" height="32" align="absmiddle" alt=""></a> <strong>Codex</strong></summary>

```bash
codex plugin marketplace add fcakyon/claude-codex-settings
codex plugin add simplify@claude-settings
```

Desktop app: **Plugins** → pick one → **Install**

</details>

<details>
<summary><a href="https://cursor.com/docs/reference/plugins"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/737908111b8f5f8c/keycaps/tool-cursor.svg" height="32" align="absmiddle" alt=""></a> <strong>Grok Build</strong></summary>

```bash
grok plugin marketplace add fcakyon/claude-codex-settings
grok plugin install humanize --trust
```

`--trust` lets the plugin's hooks and MCP servers run. Desktop app: **Customize** → **Install**

</details>

<details>
<summary><a href="https://antigravity.google/docs/plugins"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/085c9bfe9d9964c9/keycaps/tool-antigravity.svg" height="32" align="absmiddle" alt=""></a> <strong>Antigravity</strong></summary>

```bash
git clone https://github.com/fcakyon/claude-codex-settings.git
cd claude-codex-settings
uv run .github/scripts/antigravity.py install simplify
```

Needs [Antigravity CLI](https://antigravity.google/docs/getting-started) and [uv](https://docs.astral.sh/uv/getting-started/installation/). Use `sync` instead of `install simplify` to get the curated set [and its settings](#configuration). Agents, commands, output styles and Claude-only hooks are not included.

</details>

<details>
<summary><a href="./.claude/CLAUDE.md"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/b39b6d2e07def22e/keycaps/tool-rules.svg" height="32" align="absmiddle" alt=""></a> <strong>Shared agent rules</strong></summary>

Run `/claude-tools:sync-claude-md` to copy [`.claude/CLAUDE.md`](https://github.com/fcakyon/claude-codex-settings/blob/main/.claude/CLAUDE.md) into `~/.claude/CLAUDE.md`, or paste it into a project as `CLAUDE.md`. Then point the other tools at it:

```bash
ln -sfn CLAUDE.md AGENTS.md
```

</details>

## Plugins

Open a plugin and run the command for your tool, then try one of its prompts. In Grok Build, use `grok plugin install <name> --trust`. Each skill also has a ZIP for Claude.ai and ChatGPT, and [the latest release](https://github.com/fcakyon/claude-codex-settings/releases/latest) has them all.

### Code review, Git and writing

<!-- quests code-review simplify github-dev humanize -->
<p align="center">
<a href="https://claudesettings.com/plugins/code-review/#demo"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/ed6661678a99c354/readme/code-review.webp" width="410" alt="code-review demo: Orders from 50 should ship free. An order of exactly 50 still pays. Review the code before you merge. Code Review plugin enabled. Code Review spots the wrong sign. The agent fixes the edge case. Orders of 50 now ship free."></a>
<a href="https://claudesettings.com/plugins/simplify/#demo"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/79ef5d0b3f6e29d3/readme/simplify.webp" width="410" alt="simplify demo: Three pages show the same price. The agent wrote the same code 3 times. Clean up before you commit. Simplify plugin enabled. Four reviews run. One finds the copies. The agent merges them into one helper. Same price. 33 fewer lines."></a>
<a href="https://claudesettings.com/plugins/github-dev/#demo"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/66b1b5d33029e813/readme/github-dev.webp" width="410" alt="github-dev demo: The agent fixes a double save. Nothing shows it was tested. Ask every commit for proof. GitHub Dev plugin enabled. GitHub Dev blocks the commit. The agent tests the Save button. The test result is in the commit."></a>
<a href="https://claudesettings.com/plugins/humanize/#demo"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/f9bdf7e8c886b741/readme/humanize.webp" width="410" alt="humanize demo: AI writes the release notes. Bro, it’s dark mode. Catch the AI slop before it ships. Humanize plugin enabled. Humanize flags the hype and the dash. The agent rewrites the note. Dark mode. In Settings. Done."></a>
</p>
<!-- end-quests -->

<details>
<summary><a href="https://claudesettings.com/plugins/code-review/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/c00d8149e161958a/keycaps/code-review.svg" height="32" align="absmiddle" alt=""> <strong>code-review</strong></a> - Find bugs in code changes, with optional local fixes and review comments</summary>

```bash
# Codex
codex plugin add code-review@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install code-review
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/code-review --skill '*'
```

Review your current changes before a direct push, or specify a branch, commit range, path, GitHub PR, or GitLab MR. Select the installed `code-review` skill in your client.

- Review only by default. Choose `low` for a diff scan or `medium` through `max` for deeper passes. Use `--max-findings` to set the report limit.
- Add `--fix` to apply verified fixes to the local checkout.
- Add `--comment` with a GitHub PR or GitLab MR target to post findings.

<!-- skill-examples code-review -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`code-review`](https://claudesettings.com/plugins/code-review/skills/code-review/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/code-review.zip) | Review this branch against main at high effort. Pay attention to the refund logic in src/billing and leave the code unchanged. | Verified bugs ranked by severity, each with a file, a line and the input or state that triggers it. |

<!-- end-skill-examples -->

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/simplify/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/7de373f97ce75976/keycaps/simplify.svg" height="32" align="absmiddle" alt=""> <strong>simplify</strong></a> - Review changed code for reuse, redundancy, and over-engineering, then apply fixes</summary>

```bash
# Codex
codex plugin add simplify@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install simplify
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/simplify --skill '*'
```

Use `simplify` in Codex, Grok Build, or Antigravity to review your staged or committed diff for reuse, simplification, efficiency, and fix placement. The skill reviews all four angles in parallel and applies the cleanups.

<!-- skill-examples simplify -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`simplify`](https://claudesettings.com/plugins/simplify/skills/simplify/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/simplify.zip) | Simplify my staged changes to the invoice export before I commit. | Duplicate code, extra state and wasted work removed from the diff, with a note on each suggestion skipped. |

<!-- end-skill-examples -->

**Hooks:**

- [`guard.py`](./plugins/simplify/hooks/scripts/guard.py) - Require a completed /simplify run before each commit in Claude Code, Codex or Antigravity, unless you explicitly ask to skip it for one commit

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/github-dev/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/110f42df41d17bbe/keycaps/github-dev.svg" height="32" align="absmiddle" alt=""> <strong>github-dev</strong></a> - Create issues, commits, and PRs, review diffs, babysit CI, and triage feedback</summary>

```bash
# Claude Code
claude plugin install github-dev@claude-settings
# Codex
codex plugin add github-dev@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install github-dev
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/github-dev --skill '*'
```

Git and GitHub automation across commits, issues, PRs, reviews, CI checks, and triage. Run the `setup` skill before using GitHub operations.

<!-- skill-examples github-dev -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`babysit-pr`](https://claudesettings.com/plugins/github-dev/skills/babysit-pr/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/babysit-pr.zip) | Babysit PR #482 until CI is green. Fix real test failures, rerun confirmed flakes, and answer the open bot comments. Don't merge it. | Fix commits pushed to the PR branch, open bot threads answered or resolved, and a final status that lists any check or review still blocking it. |
| [`clean-gone-branches`](https://claudesettings.com/plugins/github-dev/skills/clean-gone-branches/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/clean-gone-branches.zip) | Clean up local branches whose remote was deleted. Keep anything with uncommitted or unmerged work and tell me what you kept. | Merged branches and their clean worktrees removed, plus a list of every deleted branch and every one kept, with the reason. |
| [`commit-staged`](https://claudesettings.com/plugins/github-dev/skills/commit-staged/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/commit-staged.zip) | Commit what I've staged in src/auth. The reason is that expired refresh tokens were sending people to a blank page. | One commit of the staged files only, with a fix(auth) header, the reason in the body, and a verification line naming the checks that ran. |
| [`create-issue`](https://claudesettings.com/plugins/github-dev/skills/create-issue/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/create-issue.zip) | File a bug: exporting a report with more than 1,000 rows to CSV drops the last row. It happens on v2.3.1 in Chrome and Firefox. | A GitHub issue with a factual title, numbered reproduction steps, current and expected behavior, and a check for existing duplicates. |
| [`create-pr`](https://claudesettings.com/plugins/github-dev/skills/create-pr/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/create-pr.zip) | Open a PR from this branch to main for the new CSV import screen. Include before and after screenshots and request the usual reviewers. | A published pull request that explains the problem and the change, shows both screenshots, and lists the checks that ran on the final commit. |
| [`guide-pr-review`](https://claudesettings.com/plugins/github-dev/skills/guide-pr-review/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/guide-pr-review.zip) | Give me a review guide for PR #317. It touches 40 files, and I want to know which session handling changes to read first. | A ranked list of the riskiest changes with file and line references, a map of the files by layer, and the paths no test covers. |
| [`resolve-pr-comments`](https://claudesettings.com/plugins/github-dev/skills/resolve-pr-comments/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/resolve-pr-comments.zip) | Go through the unresolved comments on PR #205. Fix the valid ones, and draft replies for the rest so I can approve them before you post. | Tested fixes for the valid comments, plus a draft reply for each remaining thread that cites the code behind the answer. |
| [`review-pr`](https://claudesettings.com/plugins/github-dev/skills/review-pr/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/review-pr.zip) | Review PR #911, which adds rate limiting to our login endpoint. Look for ways around the limit and for tests that don't prove anything. | Findings ranked by severity with file and line references, how each failure happens, and which claims in the PR still lack evidence. |
| [`setup`](https://claudesettings.com/plugins/github-dev/skills/setup/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/github-dev-setup.zip) | gh pr create fails with a 401 on this machine. Find out which account is active and get me access to acme/web-app again. | A diagnosis of the active account, token scopes and gh version, the login or refresh command to run, and a test read of acme/web-app. |
| [`triage-prs`](https://claudesettings.com/plugins/github-dev/skills/triage-prs/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/triage-prs.zip) | Triage the open PRs in acme/ui-kit against CONTRIBUTING.md. Dry run only, so don't comment, label or close anything. | A decision for each open PR, such as ready for review, needs information or duplicate, with the evidence and the rule it rests on. |
| [`update-pr-summary`](https://claudesettings.com/plugins/github-dev/skills/update-pr-summary/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/update-pr-summary.zip) | Rewrite the title and description of PR #128. We replaced the Redis queue with Postgres after it was opened, and the text still describes Redis. | An updated PR title and body that match the final diff, with the Redis text removed and existing screenshots kept. |

<!-- end-skill-examples -->

**Agents:**

- [`commit-creator`](./plugins/github-dev/agents/commit-creator.md) - Staged commit planning, splitting, and execution with `commit-staged`
- [`pr-creator`](./plugins/github-dev/agents/pr-creator.md) - PR creation and summary updates with `create-pr`, `update-pr-summary`, and `commit-staged`
- [`pr-reviewer`](./plugins/github-dev/agents/pr-reviewer.md) - Pinned PR diff review with `review-pr`
- [`pr-comment-resolver`](./plugins/github-dev/agents/pr-comment-resolver.md) - GraphQL review-thread verification and resolution with `resolve-pr-comments`

**Hooks:**

- [`block_ai_attribution.py`](./plugins/github-dev/hooks/scripts/block_ai_attribution.py) - Block AI attribution lines in shell commits, `gh` calls, and MCP PR/issue writes
- [`block_commit_format.py`](./plugins/github-dev/hooks/scripts/block_commit_format.py) - Enforce Conventional Commit headers, `verification:` trailers, `--no-verify` protection, and clean staged assets
- [`require_visual_proof.py`](./plugins/github-dev/hooks/scripts/require_visual_proof.py) - Require `gh --attach` Before/After visuals on PRs whose changed lines touch markup, styles or views and block repo/release image URLs
- [`block_pr_body_leaks.py`](./plugins/github-dev/hooks/scripts/block_pr_body_leaks.py) - Block secrets, `file://` URIs, personal home paths, and unstripped template comments in PR/issue writes
- [`require_skill.py`](./plugins/github-dev/hooks/scripts/require_skill.py) - Block PR and issue create or rewrite until the matching github-dev skill (create-pr, update-pr-summary, create-issue) is loaded in the session

Pairs naturally with `capture` for screenshots and demo videos.

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/humanize/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/2ff4e4d5e3e68caf/keycaps/humanize.svg" height="32" align="absmiddle" alt=""> <strong>humanize</strong></a> - Write naturally and block AI buzzwords in files, commits, and messages</summary>

```bash
# Claude Code
claude plugin install humanize@claude-settings
# Codex
codex plugin add humanize@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install humanize
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/humanize --skill '*'
```

Before a Write or Edit saves, humanize scans the new text and blocks whatever reads like a machine wrote it, each hit paired with a plain-word swap. It reads Markdown files whole and checks comments and docstrings in code files while skipping source code and recognized code-shaped references:

- **3 marks**: the em-dash, section sign, and stray semicolon (the en-dash stays)
- **53 stock words** like `leverage`, `seamlessly`, `vibrant`, `game-changing`, each mapped to a plain swap
- **16 openers and cliches** like `in conclusion`, `a testament to`, `aims to bridge`
- **10 pile-up words** like `crucial` or `significant`, flagged at 3+ uses in one write

The hook runs on Claude Code and Codex, and on Antigravity CLI for file writes and shell commands. Unlike a markdown rule the model can ignore, the hook checks every Write or Edit and blocks each match until it is replaced. The word list draws on [Wikipedia's "Signs of AI writing"](https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing).

<!-- skill-examples humanize -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`humanize`](https://claudesettings.com/plugins/humanize/skills/humanize/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/humanize.zip) | Make this sound like a person wrote it: We are thrilled to announce a transformative new dashboard that empowers teams to seamlessly unlock insights. | A plain rewrite in your tone that says what the dashboard does, plus a question about any fact the original leaves out. |

<!-- end-skill-examples -->

**Hooks:**

- [`humanize.py`](./plugins/humanize/hooks/scripts/humanize.py) - blocks matched marks, buzzwords, and cliches before a Write or Edit lands

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/test-audit/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/743e386d22276b4b/keycaps/test-audit.svg" height="32" align="absmiddle" alt=""> <strong>test-audit</strong></a> - Keep only tests that catch real bugs, and prune ones that just restate the code</summary>

```bash
# Claude Code
claude plugin install test-audit@claude-settings
# Codex
codex plugin add test-audit@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install test-audit
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/test-audit --skill '*'
```

The test review playbook from [openclaw/openclaw](https://github.com/openclaw/openclaw), adapted to work in any repository.

- Before a new test lands, it must name the bug it catches and why existing tests miss it.
- Finds tests that copy source, mock the behavior they assert, or repeat a stronger test.
- Deletes test-only exports and dead code once their last test is gone.
- A bundled script lists candidates first: test-only seams, single-script test files, source greps under build guards, assertion-free or gated tests, and unit mocks that overlap QA journeys.
- A campaign mode prunes a whole subsystem's tests with a per-test ledger and a final review for lost coverage.

<!-- skill-examples test-audit -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`test-audit`](https://claudesettings.com/plugins/test-audit/skills/test-audit/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/test-audit.zip) | Audit tests/billing for duplicate tests and tests that only check mock calls. Remove the ones that protect nothing. | A smaller test suite with a reason for each deletion and the test that still protects each billing rule. |

<!-- end-skill-examples -->

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/catch-up/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/02bc24e0bd489dac/keycaps/catch-up.svg" height="32" align="absmiddle" alt=""> <strong>catch-up</strong></a> - Refresh active branches or close obsolete pull requests and clean up their worktrees</summary>

```bash
# Claude Code
claude plugin install catch-up@claude-settings
# Codex
codex plugin add catch-up@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install catch-up
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/catch-up --skill '*'
```

Ask “catch me up” when you return to an old task. Adapted from [Tstack's Catch Up](https://github.com/t3dotgg/tstack/tree/main/skills/catch-up).

- Checks current code and pull requests to see whether the task still matters.
- If the approach still fits, rebases the branch, runs focused checks and updates an open PR with `--force-with-lease`.
- If the task is obsolete, closes its own PRs and obsolete issues, posts any handoff, removes clean task worktrees and settles the thread in T3 Code.

Saying “catch up” authorizes these actions automatically.

<!-- skill-examples catch-up -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`catch-up`](https://claudesettings.com/plugins/catch-up/skills/catch-up/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/catch-up.zip) | Catch me up on this branch. I last touched the CSV export fix three weeks ago. | Either a rebased branch with the remaining work and one next step, or a closed PR with the reason it is no longer needed. |

<!-- end-skill-examples -->

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/python-skills/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/a978e7f2b5682357/keycaps/python-skills.svg" height="32" align="absmiddle" alt=""> <strong>python-skills</strong></a> - Python best practices from PEP 8, Zen of Python, Google style, and Effective Python</summary>

```bash
# Claude Code
claude plugin install python-skills@claude-settings
# Codex
codex plugin add python-skills@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install python-skills
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/python-skills --skill '*'
```

Python coding guidelines grounded in authoritative sources: PEP 8, PEP 20 (Zen of Python), Google Python Style Guide, and Brett Slatkin's "Effective Python" (3rd ed.). Covers code integration, idiomatic patterns, YAGNI anti-abstraction rules, Google-style docstrings, and 18 before/after code examples.

<!-- skill-examples python-skills -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`python-guidelines`](https://claudesettings.com/plugins/python-skills/skills/python-guidelines/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/python-guidelines.zip) | Refactor export_report.py to use pathlib, inline the single-use variables and add Google-style docstrings. | A smaller export_report.py that reuses your existing helpers and documents every argument and return value. |

<!-- end-skill-examples -->

**Reference files:**

- [`zen-of-python.md`](./plugins/python-skills/skills/python-guidelines/references/zen-of-python.md) - Full PEP 20 with annotations
- [`google-style-guide.md`](./plugins/python-skills/skills/python-guidelines/references/google-style-guide.md) - Curated sections with source URLs
- [`idiomatic-patterns.md`](./plugins/python-skills/skills/python-guidelines/references/idiomatic-patterns.md) - 18 patterns with before/after code
- [`effective-python-tips.md`](./plugins/python-skills/skills/python-guidelines/references/effective-python-tips.md) - Key tips from 3rd edition

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/typescript-skills/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/2caa6100339acacd/keycaps/typescript-skills.svg" height="32" align="absmiddle" alt=""> <strong>typescript-skills</strong></a> - TypeScript type safety and coding practices</summary>

```bash
# Claude Code
claude plugin install typescript-skills@claude-settings
# Codex
codex plugin add typescript-skills@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install typescript-skills
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/typescript-skills --skill '*'
```

Use practical examples to model types and validate data at application boundaries.

<!-- skill-examples typescript-skills -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`typescript-best-practices`](https://claudesettings.com/plugins/typescript-skills/skills/typescript-best-practices/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/typescript-best-practices.zip) | Our Payment type has optional error, receiptUrl and refundedAt fields. Make impossible combinations fail to compile. | A Payment union with one shape per status, API data validated on entry and every status handled. |

<!-- end-skill-examples -->

</details>

### Testing and browsers

<!-- quests qa zendriver capture -->
<p align="center">
<a href="https://claudesettings.com/plugins/qa/#demo"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/020b3dd73ac3a9ad/readme/qa.webp" width="824" alt="qa demo: The ticket fits on desktop. Half the QR code is missing on mobile. Test the ticket at phone size. QA plugin enabled. QA finds 96px of overflow. The agent fixes the layout. QA retest passed. Full code visible."></a>
<a href="https://claudesettings.com/plugins/zendriver/#demo"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/4a6ea7d3bece02b4/readme/zendriver.webp" width="410" alt="zendriver demo: Find riding boots in size 42. The store blocks Playwright. Try a different browser driver. Zendriver plugin enabled. Zendriver retries in Chrome. The product page opens. Size 42 is in stock."></a>
<a href="https://claudesettings.com/plugins/capture/#demo"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/ee09ea3a8f7141c8/readme/capture.webp" width="410" alt="capture demo: The agent fixes lost team invites. Both screenshots look the same. Show reviewers the whole journey. Capture plugin enabled. Capture films the reload. Mia is gone. Same steps after the fix. Mia stays. Both videos play in the pull request."></a>
</p>
<!-- end-quests -->

<details>
<summary><a href="https://claudesettings.com/plugins/qa/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/9f7a10fdbd76007e/keycaps/qa.svg" height="32" align="absmiddle" alt=""> <strong>qa</strong></a> - Test real app journeys and UI regressions with saved sessions</summary>

```bash
# Claude Code
claude plugin install qa@claude-settings
# Codex
codex plugin add qa@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install qa
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/qa --skill '*'
```

- Discover website, extension, Android, backend and database components.
- Generate project-owned QA skills and executable journeys under .agents.
- Verify UI workflows, recovery, localization, and accessibility with browser evidence.
- Reuse authorized login sessions, test real playback and keep QA analytics out of user reports.
- Drive real touch gestures on an emulated phone, speak scripted phrases into voice apps and confirm the replies play.
- Drive native macOS permission journeys with exact windows and file drags, keeping real grants separate from CI and reporting blocked coverage honestly.

For local development from this checkout, run `npm ci --prefix plugins/qa` and `npm link` from `plugins/qa`. Then use `project-qa setup --root /path/to/project`.

Use `qa` to verify connector sign-in, server discovery, tool calls, background jobs, and interactive view resources over HTTP.

<!-- skill-examples qa -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`run-qa`](https://claudesettings.com/plugins/qa/skills/run-qa/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/run-qa.zip) | Run the checkout QA journey against localhost:3000 in Chromium and WebKit. | A separate pass, fail or blocked report for each browser, with failure details and private screenshots. |
| [`setup`](https://claudesettings.com/plugins/qa/skills/setup/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/qa-setup.zip) | Set up QA for our Next.js app, starting with signup and CSV import on localhost:3000. | A tracked QA suite with working signup and import journeys, plus a list of flows it doesn't cover yet. |
| [`ui-regression`](https://claudesettings.com/plugins/qa/skills/ui-regression/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/ui-regression.zip) | Test every control on the staging settings page in English and Arabic, including failed saves and reloads. | A checklist of each control and language with its expected result, observed result and evidence. |

<!-- end-skill-examples -->

Pairs naturally with `reusable-app-components`.

Pairs naturally with `remote-mcp-skills`.

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/zendriver/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/07b6e9988afba6e8/keycaps/zendriver.svg" height="32" align="absmiddle" alt=""> <strong>zendriver</strong></a> - Run unattended stealth Chrome sessions, logins, and browser tests with zendriver</summary>

```bash
# Claude Code
claude plugin install zendriver@claude-settings
# Codex
codex plugin add zendriver@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install zendriver
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/zendriver --skill '*'
```

Primary unattended stealth Chrome driver powered by `zendriver` and `uv`, using system Google Chrome with zero separate browser binary downloads. Keep `agent-browser` as fallback for interactive snapshots, Electron apps, and hardware passkeys.

- Automate headless public checks and `xvfb-run` headed Linux runs for login, Google BotGuard, and anti-bot workflows without Playwright binary setup.
- Authenticate unattended into Google and TOTP-protected sites using in-memory `op --otp` reads and persistent per-host Chrome profiles.
- Run repeatable DOM inspections, JavaScript evaluations over `stdin`, and clean CDP cookie-flushing shutdowns via bundled `zd_browse.py`.

<!-- skill-examples zendriver -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`zendriver`](https://claudesettings.com/plugins/zendriver/skills/zendriver/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/zendriver.zip) | Sign in to Google on our Linux server with the QA account in 1Password, then screenshot our app's dashboard. | A dashboard screenshot and a saved Chrome profile for later runs, with no password or code printed. |

<!-- end-skill-examples -->

Pairs naturally with [`onepassword-skills`](./plugins/onepassword-skills).

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/capture/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/8f0d0e7d6a959bfc/keycaps/capture.svg" height="32" align="absmiddle" alt=""> <strong>capture</strong></a> - Record, edit, and share demos and annotated screenshots</summary>

```bash
# Claude Code
claude plugin install capture@claude-settings
# Codex
codex plugin add capture@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install capture
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/capture --skill '*'
```

Plan a walkthrough, record the app, annotate screenshots, and edit or share the result. Capture downloads the Cirro build for your OS on first use. Recording and editing run offline after setup.

<!-- skill-examples capture -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`capture-demo-video`](https://claudesettings.com/plugins/capture/skills/capture-demo-video/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/capture-demo-video.zip) | Record inviting sam@example.com from the Settings page at localhost:3000. Start before the Invite click and end when the pending invite appears. | A captioned MP4 showing the whole invite flow with a visible pointer, plus a contact sheet to review. |
| [`capture-screenshot`](https://claudesettings.com/plugins/capture/skills/capture-screenshot/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/capture-screenshot.zip) | Compare the pricing page on main and on this branch at 390px wide in dark mode. Highlight the new annual billing toggle. | Matching before and after screenshots at the same scale, with the billing toggle highlighted in the new version. |
| [`check-auto-capture`](https://claudesettings.com/plugins/capture/skills/check-auto-capture/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/check-auto-capture.zip) | Stop offering demos after I open pull requests on this machine. Tell me what the setting was before. | Your previous preference reported and the local setting saved as never. You can still ask for a recording directly. |
| [`cirro-setup`](https://claudesettings.com/plugins/capture/skills/cirro-setup/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/cirro-setup.zip) | Set up Cirro on this Ubuntu 24.04 machine and check that it runs before I record a demo. | The pinned Cirro build in your user cache, with its checksum matched and a doctor report on the install. |
| [`create-demo-video`](https://claudesettings.com/plugins/capture/skills/create-demo-video/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/create-demo-video.zip) | Edit onboarding.mov: cut the pause between 0:12 and 0:20, caption the Import CSV step and mask the email in the top-right corner. | A trimmed video with the caption and email mask in place, plus still frames to check both edits. |
| [`offer-pr-demo`](https://claudesettings.com/plugins/capture/skills/offer-pr-demo/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/offer-pr-demo.zip) | I opened PR 214, which adds drag-to-reorder to the task list. Check whether reviewers need a demo and offer the right one. | One specific offer, such as a short video of a task being dragged, or a note that the PR already shows it. |
| [`plan-demo`](https://claudesettings.com/plugins/capture/skills/plan-demo/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/plan-demo.zip) | Write a shot list for a 20-second PR demo of restoring a deleted note from Trash. Include the test data and a caption for each step. | A recording plan with the starting screen, each click, its caption, the pauses and the restored note as the final shot. |
| [`share-demo-video`](https://claudesettings.com/plugins/capture/skills/share-demo-video/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/share-demo-video.zip) | Attach /tmp/demo/after.mp4 to PR 214 under the Demo heading and confirm that it plays there. | PR 214 with an inline video under Demo, its existing text unchanged and the uploaded file opened to check playback. |

<!-- end-skill-examples -->

Pairs naturally with `github-dev` for pull requests and issues.

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/agent-browser/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/fded134ea7b5b8ce/keycaps/agent-browser.svg" height="32" align="absmiddle" alt=""> <strong>agent-browser</strong></a> - Drive browsers and Electron apps, dogfood sites, and turn websites into API clients</summary>

```bash
# Claude Code
claude plugin install agent-browser@claude-settings
# Codex
codex plugin add agent-browser@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install agent-browser
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/agent-browser --skill '*'
```

Fallback browser and desktop companion alongside `zendriver`, ideal for interactive snapshot-based debugging, Electron apps, API client derivation, WebMCP tools, and shared CDP Chrome sessions. [93% less context usage](https://medium.com/@richardhightower/agent-browser-ai-first-browser-automation-that-saves-93-of-your-context-window-7a2c52562f8c) than Playwright MCP by using snapshot + element refs instead of full DOM tree dumps. From [vercel-labs/agent-browser](https://github.com/vercel-labs/agent-browser).

<!-- skill-examples agent-browser -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`agent-browser`](https://claudesettings.com/plugins/agent-browser/skills/agent-browser/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/agent-browser.zip) | Open books.toscrape.com, go to the Travel category and save every title, price and stock status to travel-books.csv. | travel-books.csv with one row per Travel book, plus a screenshot of the category page to check it against. |
| [`derive-client`](https://claudesettings.com/plugins/agent-browser/skills/derive-client/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/derive-client.zip) | Record searches for two different cities on our store locator at localhost:3000, then build a Python CLI that returns stores by city without a browser. | A Python script that takes a city and prints matching stores as JSON, checked with live calls to each endpoint it uses. |
| [`dogfood`](https://claudesettings.com/plugins/agent-browser/skills/dogfood/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/dogfood.zip) | Dogfood the checkout at localhost:3000. Focus on coupon codes, address errors and the back button. | dogfood-output/report.md with each issue's severity, numbered repro steps and screenshots, plus videos for interactive bugs. |
| [`electron`](https://claudesettings.com/plugins/agent-browser/skills/electron/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/electron.zip) | Launch VS Code with remote debugging on port 9223, search the open workspace for TODO and screenshot the results panel. | A PNG of the VS Code search panel and a text list of the matching files it shows. |
| [`webmcp-gen`](https://claudesettings.com/plugins/agent-browser/skills/webmcp-gen/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/webmcp-gen.zip) | Expose the flight search form at localhost:5173 as a WebMCP tool with origin, destination and date inputs. Prove it returns the same flights as the form. | webmcp.init.js, its manifest and test cases, plus eval-report.md comparing tool calls with the form. |

<!-- end-skill-examples -->

**CLI Tool:** [agent-browser](https://github.com/vercel-labs/agent-browser) - install via `npm i -g agent-browser && agent-browser install`

</details>

### Design and app development

<details>
<summary><a href="https://claudesettings.com/plugins/frontend-design-skills/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/a607a24fa0782977/keycaps/frontend-design-skills.svg" height="32" align="absmiddle" alt=""> <strong>frontend-design-skills</strong></a> - Product UI design, testing, and writing skills</summary>

```bash
# Claude Code
claude plugin install frontend-design-skills@claude-settings
# Codex
codex plugin add frontend-design-skills@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install frontend-design-skills
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/frontend-design-skills --skill '*'
```

Product UI design and testing skills, plus writing and rendering skills from [vercel-labs/writing-guidelines](https://github.com/vercel-labs/writing-guidelines), and [vercel-labs/json-render](https://github.com/vercel-labs/json-render).

<!-- skill-examples frontend-design-skills -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`json-render-core`](https://claudesettings.com/plugins/frontend-design-skills/skills/json-render-core/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/json-render-core.zip) | Define a json-render catalog for our travel assistant with FlightCard, DatePicker and PriceFilter components plus a book_flight action. Generate the system prompt from it. | A typed catalog.ts with Zod props for all three components, the book_flight action, and a generated prompt that limits the model to that catalog. |
| [`json-render-react`](https://claudesettings.com/plugins/frontend-design-skills/skills/json-render-react/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/json-render-react.zip) | Our support chat streams json-render specs. Render the OrderStatus and RefundForm components in React, and call /api/refunds when someone submits the form. | A React registry for both components, a renderer connected to the stream, and a submit handler that posts the form values to /api/refunds. |
| [`json-render-react-native`](https://claudesettings.com/plugins/frontend-design-skills/skills/json-render-react-native/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/json-render-react-native.zip) | In our Expo fitness app, render the AI workout plan as native cards with a checkbox per exercise and a Start timer button. | A native catalog and registry, a workout screen that renders the spec, checkboxes bound to state, and a handler that starts the timer. |
| [`product-ui-design`](https://claudesettings.com/plugins/frontend-design-skills/skills/product-ui-design/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/product-ui-design.zip) | Redesign the billing page in app/billing/page.tsx. People can't find how to change their card, and three buttons all open the same plan dialog. | An updated billing page with one clear route to change the card and one to change the plan, checked on desktop and mobile in light and dark themes. |
| [`frontend-testing-debugging`](https://claudesettings.com/plugins/frontend-design-skills/skills/frontend-testing-debugging/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/frontend-testing-debugging.zip) | The Save button on /settings/profile disappears behind the keyboard on my phone. Reproduce it at 390 px, fix it, and check 320 px and desktop too. | A CSS or layout fix, with before and after screenshots at each width and a check that Save can be reached by scrolling and tapping. |
| [`writing-guidelines`](https://claudesettings.com/plugins/frontend-design-skills/skills/writing-guidelines/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/writing-guidelines.zip) | Review docs/quickstart.mdx and docs/webhooks.mdx against the writing guidelines. List the problems by line and don't edit the files yet. | Findings grouped by file, each with a line number and the exact wording, heading, list or punctuation to change. |

<!-- end-skill-examples -->

Pairs naturally with `designmd-skills` and `reusable-app-components`.

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/designmd-skills/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/604d7c5c1520232a/keycaps/designmd-skills.svg" height="32" align="absmiddle" alt=""> <strong>designmd-skills</strong></a> - Create, extract, and audit structured DESIGN.md design systems across repos</summary>

```bash
# Claude Code
claude plugin install designmd-skills@claude-settings
# Codex
codex plugin add designmd-skills@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install designmd-skills
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/designmd-skills --skill '*'
```

Keep visual tokens, typography, contrast ratios, and component rules in a single Google-spec `DESIGN.md` contract across repositories.

`design-md` includes the `audit-design-md.mjs` checker, which needs no packages. `extract-design-md` is synced from [google-labs-code/stitch-skills](https://github.com/google-labs-code/stitch-skills).

<!-- skill-examples designmd-skills -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`design-md`](https://claudesettings.com/plugins/designmd-skills/skills/design-md/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/design-md.zip) | Audit DESIGN.md against Google's format. Fix unused tokens and any button text below 4.5:1 contrast. | A corrected DESIGN.md, the before and after contrast ratios and the linter report. |
| [`extract-design-md`](https://claudesettings.com/plugins/designmd-skills/skills/extract-design-md/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/extract-design-md.zip) | Extract a DESIGN.md from this Tailwind app. Merge near-duplicate grays and document the button, card and input styles. | A DESIGN.md with named colors, type and spacing scales and component rules, all taken from your source files. |

<!-- end-skill-examples -->

Pairs naturally with `frontend-design-skills`.

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/modern-web-guidance/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/c04c55d4eb1e8741/keycaps/modern-web-guidance.svg" height="32" align="absmiddle" alt=""> <strong>modern-web-guidance</strong></a> - Browser APIs, accessibility and Chrome extensions</summary>

```bash
# Claude Code
claude plugin install modern-web-guidance@claude-settings
# Codex
codex plugin add modern-web-guidance@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install modern-web-guidance
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/modern-web-guidance --skill '*'
```

- Look up a platform decision such as accessible error announcements, browser support or CSS fallbacks. The pinned CLI requires Node 22+ and npm.
- Build and publish Manifest V3 extensions with guidance for service worker startup, tab lifecycle, popup checks and store reviews.

[GoogleChrome upstream](https://github.com/GoogleChrome/modern-web-guidance)

<!-- skill-examples modern-web-guidance -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`modern-web-guidance`](https://claudesettings.com/plugins/modern-web-guidance/skills/modern-web-guidance/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/modern-web-guidance.zip) | Can we replace our JavaScript tooltip positioning with CSS anchor positioning? We support the last two versions of Chrome, Safari and Firefox. | A yes or no for your supported browsers, backed by the matching guide, with the CSS to use and the fallback for browsers that lack it. |
| [`chrome-extensions`](https://claudesettings.com/plugins/modern-web-guidance/skills/chrome-extensions/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/chrome-extensions.zip) | Build a Chrome extension that saves the selected text and page URL from a right-click menu, then lists saved quotes in the side panel. | A Manifest V3 extension folder you can load in Chrome, with a context menu item, a side panel list, stored quotes and only the permissions it needs. |

<!-- end-skill-examples -->

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/react-skills/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/2e3d97cdcdbe6f61/keycaps/react-skills.svg" height="32" align="absmiddle" alt=""> <strong>react-skills</strong></a> - Official React, Next.js, and React Native best practices</summary>

```bash
# Claude Code
claude plugin install react-skills@claude-settings
# Codex
codex plugin add react-skills@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install react-skills
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/react-skills --skill '*'
```

React and frontend best practices from [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills).

<!-- skill-examples react-skills -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`composition-patterns`](https://claudesettings.com/plugins/react-skills/skills/composition-patterns/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/composition-patterns.zip) | Our Card component takes isCompact, isEditable, hasFooter and showAvatar. Replace those props with composable parts. | Card parts such as Card.Header and Card.Footer, with every existing usage updated and the four props removed. |
| [`react-best-practices`](https://claudesettings.com/plugins/react-skills/skills/react-best-practices/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/react-best-practices.zip) | Our Next.js dashboard page awaits user, orders and invoices one after another. Review it and fix the slow parts. | Independent requests running in parallel, slow sections streamed with Suspense, and a reason for each change. |
| [`react-native-skills`](https://claudesettings.com/plugins/react-skills/skills/react-native-skills/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/react-native-skills.zip) | The 2,000-item product list in our Expo app stutters while scrolling. Fix ProductList.tsx. | A FlashList version with memoized rows, stable callbacks and list images served through expo-image. |
| [`react-view-transitions`](https://claudesettings.com/plugins/react-skills/skills/react-view-transitions/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/react-view-transitions.zip) | Animate each product photo from the grid into its detail page in our Next.js shop, and reverse it on back. | A shared photo transition in both directions, with motion turned off for people who prefer reduced motion. |

<!-- end-skill-examples -->

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/heroui-skills/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/3764a551e267e0e8/keycaps/heroui-skills.svg" height="32" align="absmiddle" alt=""> <strong>heroui-skills</strong></a> - HeroUI for web and mobile apps</summary>

```bash
# Claude Code
claude plugin install heroui-skills@claude-settings
# Codex
codex plugin add heroui-skills@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install heroui-skills
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/heroui-skills --skill '*'
```

Build and theme React and React Native interfaces, or migrate an existing HeroUI app to v3.

<!-- skill-examples heroui-skills -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`heroui-react`](https://claudesettings.com/plugins/heroui-skills/skills/heroui-react/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/heroui-react.zip) | Add an Invite teammate dialog to our Vite app with HeroUI v3. It needs an email field, a role select and a disabled state while sending. | A React dialog component built from HeroUI v3 parts, with labeled fields, email validation and a pending state on the submit button. |
| [`heroui-migration`](https://claudesettings.com/plugins/heroui-skills/skills/heroui-migration/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/heroui-migration.zip) | Migrate src/components/UserModal.tsx and SettingsCard.tsx from HeroUI v2 to v3. The rest of the app has to stay on v2 for now. | Both components rewritten with v3 compound parts, onPress and useOverlayState, plus a package setup that lets v2 and v3 run side by side. |
| [`heroui-native`](https://claudesettings.com/plugins/heroui-skills/skills/heroui-native/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/heroui-native.zip) | Build a sign-in screen for our Expo app with HeroUI Native. It needs email and password fields, inline errors, and light and dark themes. | A React Native screen built with HeroUI Native fields and buttons, validation messages under each field, and theme colors for both modes. |

<!-- end-skill-examples -->

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/reusable-app-components/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/7ef93316cd5d2505/keycaps/reusable-app-components.svg" height="32" align="absmiddle" alt=""> <strong>reusable-app-components</strong></a> - Reuse tested app journeys with code, design and integration checks</summary>

```bash
# Claude Code
claude plugin install reusable-app-components@claude-settings
# Codex
codex plugin add reusable-app-components@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install reusable-app-components
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/reusable-app-components --skill '*'
```

Reuse an app journey together with its code, integration rules and proof of behavior. The auth recipe covers email and Google login:

- Keep returning-account sign-in and a same-tab fallback when popups or the Google script are unavailable.
- Resume the original action while preserving the app's sessions, roles and signup policy.
- Use a configurable Muvisafe-inspired panel or keep the host design, with auth behavior independent of the shell.
- Adapt the React component, test it locally, then verify the real provider in each app.
- Track production references separately from extractions and pending migrations.

Use [email-design](./plugins/reusable-app-components/skills/email-design/SKILL.md) to theme verification, reset, billing and notification emails with the app’s existing mail service. The layout keeps brand colors and wording separate and includes text alternatives and preview checks.

The proposed PocketBase/Go auth, mail and OpenShip standard is included as migration guidance. It is not a shipped shared backend library.

<!-- skill-examples reusable-app-components -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`app-auth`](https://claudesettings.com/plugins/reusable-app-components/skills/app-auth/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/app-auth.zip) | Add Google sign-in to our React app and return people to the invoice they opened before logging in. | A same-tab Google login that remembers the last profile, returns to that invoice and explains cancelled sign-ins. |
| [`email-design`](https://claudesettings.com/plugins/reusable-app-components/skills/email-design/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/email-design.zip) | Restyle our password reset email to match the app. Keep our current SES sender and reset link. | Matching HTML and plain-text templates, checked with sample data on desktop, mobile and with images blocked. |
| [`opendesk-support`](https://claudesettings.com/plugins/reusable-app-components/skills/opendesk-support/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/opendesk-support.zip) | Replace Tawk with our self-hosted OpenDesk chat and match the widget to our app theme. | A themed chat widget with verified customer identity, tested for guests, signed-in users, account switches and logout. |

<!-- end-skill-examples -->

Pairs naturally with `frontend-design-skills` and `qa`.

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/swift-skills/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/4521bcf036185f23/keycaps/swift-skills.svg" height="32" align="absmiddle" alt=""> <strong>swift-skills</strong></a> - Review SwiftUI, concurrency, testing, macOS patterns and notarized Mac releases</summary>

```bash
# Claude Code
claude plugin install swift-skills@claude-settings
# Codex
codex plugin add swift-skills@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install swift-skills
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/swift-skills --skill '*'
```

Review SwiftUI, Swift Concurrency and Swift Testing changes, follow macOS AppKit patterns, audit SwiftUI source and verify Developer ID, notarization and Sparkle updates for Mac releases.

<!-- skill-examples swift-skills -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`macos-release`](https://claudesettings.com/plugins/swift-skills/skills/macos-release/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/macos-release.zip) | Sign and notarize Notes Buddy 2.1, then check the DMG against our Sparkle feed before I publish it. | A signed, stapled DMG with its signature, version, file size and Sparkle key checked against the feed. |
| [`swiftui-audit`](https://claudesettings.com/plugins/swift-skills/skills/swiftui-audit/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/swiftui-audit.zip) | Scan Sources/App for deprecated SwiftUI modifiers and index-based ForEach IDs. Our target is iOS 17. | Findings by file and line, split into direct replacements and cases that need your decision. |
| [`swiftui-best-practices`](https://claudesettings.com/plugins/swift-skills/skills/swiftui-best-practices/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/swiftui-best-practices.zip) | Review CheckoutView.swift for VoiceOver, Dynamic Type and state handling on iOS 18. | Line-by-line issues with before and after code, followed by the fixes to make first. |
| [`swift-concurrency`](https://claudesettings.com/plugins/swift-skills/skills/swift-concurrency/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/swift-concurrency.zip) | Swift 6 says sending ImageCache risks causing data races in ThumbnailLoader.swift. Fix it without using @unchecked Sendable. | The smallest safe isolation change, with the project's concurrency settings and the reason it removes the race. |
| [`swift-testing`](https://claudesettings.com/plugins/swift-skills/skills/swift-testing/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/swift-testing.zip) | Convert PriceFormatterTests.swift from XCTest to Swift Testing and merge the six currency tests into one. | One parameterized test covering all six currencies with #expect, safe to run in parallel. |
| [`macos-app-patterns`](https://claudesettings.com/plugins/swift-skills/skills/macos-app-patterns/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/macos-app-patterns.zip) | Buttons in our menu bar popover ignore the first click when another app is in front. Find and fix the cause. | A fix that keeps the popover open through the click, checked with real mouse events while another app is active. |

<!-- end-skill-examples -->

Pairs naturally with `apple-app-skills` for App Store and TestFlight releases.

Upstreams: [twostraws/SwiftUI-Agent-Skill](https://github.com/twostraws/SwiftUI-Agent-Skill), [AvdLee/Swift-Concurrency-Agent-Skill](https://github.com/AvdLee/Swift-Concurrency-Agent-Skill), [AvdLee/Swift-Testing-Agent-Skill](https://github.com/AvdLee/Swift-Testing-Agent-Skill)

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/apple-app-skills/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/69670e8fa2094c3b/keycaps/apple-app-skills.svg" height="32" align="absmiddle" alt=""> <strong>apple-app-skills</strong></a> - Build, test, sign, and ship iOS and Mac apps to TestFlight and the App Store</summary>

```bash
# Claude Code
claude plugin install apple-app-skills@claude-settings
# Codex
codex plugin add apple-app-skills@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install apple-app-skills
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/apple-app-skills --skill '*'
```

Build and test Apple apps from the terminal, then sign, notarize and ship them with the `asc` App Store Connect command line tool.

- Build, test and debug iOS and Mac apps on simulators, while keeping your project's own release scripts
- Set up signing certificates and provisioning profiles, then archive and export builds
- Roll out TestFlight betas, submit App Store releases and fix blocked submissions
- Notarize Mac apps and disk images with `asc`

Skills come from [rorkai/app-store-connect-cli-skills](https://github.com/rorkai/app-store-connect-cli-skills) and [getsentry/MobileBuildMCP](https://github.com/getsentry/MobileBuildMCP). Pairs naturally with `swift-skills`.

<!-- skill-examples apple-app-skills -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`mobilebuildmcp-cli`](https://claudesettings.com/plugins/apple-app-skills/skills/mobilebuildmcp-cli/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/mobilebuildmcp-cli.zip) | Build and run the Trailmark scheme on an iPhone simulator, tap Save on the first trail and capture the logs for the crash that follows. | The app running in the simulator, a screenshot from before the tap and the log lines around the crash. |
| [`asc`](https://claudesettings.com/plugins/apple-app-skills/skills/asc/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/asc.zip) | Upload build/Trailmark.ipa to TestFlight, wait for processing, then give the Beta Testers group access with the test note: Try offline maps. | A processed TestFlight build assigned to Beta Testers with your test note, plus its build ID and status. |

<!-- end-skill-examples -->

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/remote-mcp-skills/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/92a354f9e92e1290/keycaps/remote-mcp-skills.svg" height="32" align="absmiddle" alt=""> <strong>remote-mcp-skills</strong></a> - Build and audit remote MCP servers with OAuth, skills, tasks, and app views</summary>

```bash
# Claude Code
claude plugin install remote-mcp-skills@claude-settings
# Codex
codex plugin add remote-mcp-skills@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install remote-mcp-skills
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/remote-mcp-skills --skill '*'
```

Design web apps natively for AI connectors over stateless HTTP and verify repo, widget, and skill artifacts before running live `qa` checks.

- Build workflow-oriented tools on top of your app's domain layer over stateless HTTP without session lock-in.
- Add OAuth 2.1 account sign-in with client metadata discovery, pre-connection server cards, and browser WebMCP bridging.
- Ship on-demand Skills over MCP playbooks, background Tasks, user confirmation prompts, live change streams, and inline interactive views.
- Run the zero-dependency static auditor to catch outdated SDKs, stateful handlers, and broken widget bundles before testing live endpoints with `qa`.

<!-- skill-examples remote-mcp-skills -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`remote-mcp`](https://claudesettings.com/plugins/remote-mcp-skills/skills/remote-mcp/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/remote-mcp.zip) | Add a remote MCP server to our invoicing app so Claude can find overdue invoices and draft reminders. | An /mcp endpoint with OAuth sign-in, two focused tools and an audit report for the code and live URL. |

<!-- end-skill-examples -->

Pairs naturally with `qa` and `compliance`.

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/livekit-skills/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/cb16f18ab39a8b9a/keycaps/livekit-skills.svg" height="32" align="absmiddle" alt=""> <strong>livekit-skills</strong></a> - Build, test, simulate, and deploy LiveKit voice AI agents</summary>

```bash
# Claude Code
claude plugin install livekit-skills@claude-settings
# Codex
codex plugin add livekit-skills@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install livekit-skills
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/livekit-skills --skill '*'
```

Voice AI agent development with the LiveKit Agents SDK, from design and live testing to simulations and production. Works with LiveKit Cloud or a self-hosted server, and looks up current docs with the `lk` CLI when no docs server is connected. Based on [livekit/agent-skills](https://github.com/livekit/agent-skills), patched so the Cloud-only parts also cover self-hosting.

<!-- skill-examples livekit-skills -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`building-livekit-agents`](https://claudesettings.com/plugins/livekit-skills/skills/building-livekit-agents/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/building-livekit-agents.zip) | Build a LiveKit voice agent in Python that books dental appointments. It should repeat the date and time and get a yes before saving anything. | A Python agent with separate tasks for collecting details and confirming, a booking tool that runs only after approval, and a test of the full call. |
| [`debugging-livekit-agents`](https://claudesettings.com/plugins/livekit-skills/skills/debugging-livekit-agents/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/debugging-livekit-agents.zip) | Talk to my restaurant agent as a caller who changes a booking from two people to four. Find out why it still books a table for two. | The conversation turns that reproduce the bug, the wrong tool call arguments, a code or prompt fix, and a replay of the same turns. |
| [`operating-livekit-agents`](https://claudesettings.com/plugins/livekit-skills/skills/operating-livekit-agents/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/operating-livekit-agents.zip) | Deploy my support agent to LiveKit Cloud. Then find out why the first call after each restart takes several seconds to answer. | A deployed version checked through its status and logs, the cause of the slow first call, a prewarming fix, and the rollback command. |
| [`reading-livekit-docs`](https://claudesettings.com/plugins/livekit-skills/skills/reading-livekit-docs/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/reading-livekit-docs.zip) | Which arguments does AgentSession accept in the livekit-agents version we have installed? Show me one official example that handles interruptions. | The current arguments checked against your installed version, a link to the docs page, and an example from a LiveKit repository. |
| [`running-livekit-simulations`](https://claudesettings.com/plugins/livekit-skills/skills/running-livekit-simulations/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/running-livekit-simulations.zip) | Run scenarios/billing.yaml against my local agent in text mode. For every failure, tell me if the agent or the scenario is wrong. | A pass or fail result for each scenario, the transcript turn where each failure starts, and a proposed fix to the agent or scenario. |
| [`testing-livekit-agents`](https://claudesettings.com/plugins/livekit-skills/skills/testing-livekit-agents/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/testing-livekit-agents.zip) | Write pytest tests for my LiveKit agent's cancel_order tool. Cover a successful cancel, an order that already shipped and a tool error. | Three focused tests with a mocked cancel_order tool that check its arguments, the events in each turn and what the agent tells the customer. |
| [`writing-livekit-scenarios`](https://claudesettings.com/plugins/livekit-skills/skills/writing-livekit-scenarios/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/writing-livekit-scenarios.zip) | Write simulation scenarios for our hotel booking agent. Include a caller who changes dates twice and one who asks for a sold-out room. | A scenario file with caller instructions, pass criteria and seeded room data for each case, plus the agent code that reads that data. |

<!-- end-skill-examples -->

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/ultralytics-branding/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/44e369ccb10f05e4/keycaps/ultralytics-branding.svg" height="32" align="absmiddle" alt=""> <strong>ultralytics-branding</strong></a> - Ultralytics brand colors, fonts, logo, naming, and tone for branded content</summary>

```bash
# Claude Code
claude plugin install ultralytics-branding@claude-settings
# Codex
codex plugin add ultralytics-branding@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install ultralytics-branding
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/ultralytics-branding --skill '*'
```

Official colors, Archivo typography, logo and naming rules, tone of voice, and per-format defaults from [ultralytics.com/brand](https://www.ultralytics.com/brand) for PDF/PPTX/Canva decks, DOCX documents, marketing email HTML, social posts, and web designs.

<!-- skill-examples ultralytics-branding -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`ultralytics-branding`](https://claudesettings.com/plugins/ultralytics-branding/skills/ultralytics-branding/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/ultralytics-branding.zip) | Restyle this 10-slide YOLO26 workshop deck to match the Ultralytics brand. | An updated deck with Dark Blue title slides, Archivo type, approved logos and correct YOLO26 naming. |

<!-- end-skill-examples -->

</details>

### Databases, payments, hosting and monitoring

<details>
<summary><a href="https://claudesettings.com/plugins/supabase-skills/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/d4b117b54851a610/keycaps/supabase-skills.svg" height="32" align="absmiddle" alt=""> <strong>supabase-skills</strong></a> - Supabase skills for Postgres, Auth, Edge Functions, the JS SDK, and the CLI</summary>

```bash
# Claude Code
claude plugin install supabase-skills@claude-settings
# Codex
codex plugin add supabase-skills@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install supabase-skills
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/supabase-skills --skill '*'
```

Supabase skills covering Postgres query/schema best practices from [supabase/agent-skills](https://github.com/supabase/agent-skills), JavaScript SDK usage from [supabase/supabase-js](https://github.com/supabase/supabase-js), and CLI workflows from [supabase/cli](https://github.com/supabase/cli).

<!-- skill-examples supabase-skills -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`supabase`](https://claudesettings.com/plugins/supabase-skills/skills/supabase/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/supabase.zip) | Signed-in users get an empty list from our Supabase projects table, but the rows exist. Find out why and fix it. | The access rule or grant causing it, a migration that fixes it and test queries as two different users. |
| [`supabase-cli`](https://claudesettings.com/plugins/supabase-skills/skills/supabase-cli/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/supabase-cli.zip) | I added a due_date column in local Supabase Studio. Save it as a migration and check it on a clean local database. | A migration file for due_date, applied from scratch through a local database reset before anything is pushed. |
| [`supabase-js`](https://claudesettings.com/plugins/supabase-skills/skills/supabase-js/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/supabase-js.zip) | Use supabase-js to load the latest 50 chat messages with author names and show new ones live. | A typed query joining messages to authors, plus a realtime subscription that closes when the chat unmounts. |
| [`supabase-postgres-best-practices`](https://claudesettings.com/plugins/supabase-skills/skills/supabase-postgres-best-practices/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/supabase-postgres-best-practices.zip) | This orders query filters by customer_id and sorts by created_at, and it's slow at 5 million rows. Fix it. | An index migration for that filter and sort, with query plans to compare before and after. |

<!-- end-skill-examples -->

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/mongodb-skills/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/749540a931e59878/keycaps/mongodb-skills.svg" height="32" align="absmiddle" alt=""> <strong>mongodb-skills</strong></a> - Official MongoDB skills for schema design, queries, indexing, and Atlas Search</summary>

```bash
# Claude Code
claude plugin install mongodb-skills@claude-settings
# Codex
codex plugin add mongodb-skills@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install mongodb-skills
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/mongodb-skills --skill '*'
```

Official MongoDB agent skills for schema design, queries, indexing, Atlas Search, and connections. From [mongodb/agent-skills](https://github.com/mongodb/agent-skills).

<!-- skill-examples mongodb-skills -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`mongodb-atlas-stream-processing`](https://claudesettings.com/plugins/mongodb-skills/skills/mongodb-atlas-stream-processing/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/mongodb-atlas-stream-processing.zip) | Set up Atlas Stream Processing to read the orders topic from Kafka, total sales per store every 5 minutes, and write to analytics.store_sales. | A stream workspace, Kafka and Atlas connections, and a validated processor with a 5-minute window and a dead letter queue for bad messages. |
| [`mongodb-connection`](https://claudesettings.com/plugins/mongodb-skills/skills/mongodb-connection/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/mongodb-connection.zip) | Our Node.js API on AWS Lambda hits the Atlas connection limit during traffic spikes. Review src/db.ts and fix the client setup. | An updated db.ts that reuses one client across warm invocations, with a reason for each pool and timeout value and the metrics to watch. |
| [`mongodb-mcp-setup`](https://claudesettings.com/plugins/mongodb-skills/skills/mongodb-mcp-setup/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/mongodb-mcp-setup.zip) | Connect the MongoDB MCP server to my Atlas account with a service account. Make it read-only and don't ask me to paste secrets in chat. | Steps to create the service account, the config lines for you to fill in on your machine, read-only mode turned on, and a connection check. |
| [`mongodb-natural-language-querying`](https://claudesettings.com/plugins/mongodb-skills/skills/mongodb-natural-language-querying/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/mongodb-natural-language-querying.zip) | In shop.orders, find the 10 customers who spent the most in November 2026. Leave out refunded orders and show each customer's order count. | A read-only aggregation pipeline that uses field names checked against your schema, with a short explanation of each stage. |
| [`mongodb-query-optimizer`](https://claudesettings.com/plugins/mongodb-skills/skills/mongodb-query-optimizer/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/mongodb-query-optimizer.zip) | This query is slow: db.orders.find({status: 'open', region: 'EU'}).sort({createdAt: -1}).limit(50). Check its explain output and suggest an index. | A diagnosis from the explain output and current indexes, a compound index definition, and its effect on scanning, sorting and writes. |
| [`mongodb-schema-design`](https://claudesettings.com/plugins/mongodb-skills/skills/mongodb-schema-design/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/mongodb-schema-design.zip) | Design a MongoDB schema for a blog with authors, posts and comments. Some posts get 50,000 comments, and the post page shows the newest 20. | Collections with sample documents, a reason for each embed or reference choice, validation rules, and indexes for loading the newest comments. |
| [`mongodb-search-and-ai`](https://claudesettings.com/plugins/mongodb-skills/skills/mongodb-search-and-ai/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/mongodb-search-and-ai.zip) | Add search to our recipes collection. It should handle typos like brocoli and also find matches for something warm for a cold night. | A hybrid search design with full-text and vector index definitions to approve, an embedding plan, and a query that merges both result sets. |

<!-- end-skill-examples -->

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/stripe-skills/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/d6134a6b7d3e28b4/keycaps/stripe-skills.svg" height="32" align="absmiddle" alt=""> <strong>stripe-skills</strong></a> - Official Stripe skills for payments, billing, Connect, Apps, and API upgrades</summary>

```bash
# Claude Code
claude plugin install stripe-skills@claude-settings
# Codex
codex plugin add stripe-skills@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install stripe-skills
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/stripe-skills --skill '*'
```

Official Stripe agent skills for payment integration: API selection, Connect platform setup, billing/subscriptions, Treasury, and SDK upgrades. From [stripe/ai](https://github.com/stripe/ai).

<!-- skill-examples stripe-skills -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`connect-recommend`](https://claudesettings.com/plugins/stripe-skills/skills/connect-recommend/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/connect-recommend.zip) | We're building a marketplace where dog walkers get paid after each walk and we keep 15%. Which Stripe Connect setup fits? | A recommended charge type, seller dashboard and owner for fees and negative balances, with the reasons. |
| [`connect-required-verification-information`](https://claudesettings.com/plugins/stripe-skills/skills/connect-required-verification-information/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/connect-required-verification-information.zip) | Our US platform is onboarding sole traders in Germany for card payments and payouts. What must they provide to Stripe? | The required details and documents for that setup, after you confirm the dashboard and service agreement. |
| [`metronome`](https://claudesettings.com/plugins/stripe-skills/skills/metronome/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/metronome.zip) | Bill our AI API per million tokens by model, with $500 of prepaid credit and monthly Stripe invoices. | An event format, billable metric, rate card and credit setup, plus the Stripe invoice sync to configure. |
| [`stripe-apps`](https://claudesettings.com/plugins/stripe-skills/skills/stripe-apps/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/stripe-apps.zip) | Build a Stripe App that shows a customer's open support tickets on their Dashboard page. | A working app with its manifest, a customer page panel and authenticated ticket requests, ready to preview. |
| [`stripe-best-practices`](https://claudesettings.com/plugins/stripe-skills/skills/stripe-best-practices/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/stripe-best-practices.zip) | Add a $29 monthly plan to our Node app with Stripe Checkout and activate accounts only after payment. | A Checkout subscription in a sandbox, a webhook that activates paid accounts and a restricted API key setup. |
| [`stripe-docs`](https://claudesettings.com/plugins/stripe-skills/skills/stripe-docs/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/stripe-docs.zip) | Look up the current Stripe docs for pausing a subscription without losing its billing date. | An answer from the current Stripe docs, with the page path and the exact API parameters to use. |
| [`stripe-projects`](https://claudesettings.com/plugins/stripe-skills/skills/stripe-projects/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/stripe-projects.zip) | Find a Postgres database in Stripe Projects and add it to this app. | A provisioned database with its provider, tier and environment variable names listed, and no secret values shown. |
| [`upgrade-stripe`](https://claudesettings.com/plugins/stripe-skills/skills/upgrade-stripe/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/upgrade-stripe.zip) | Upgrade our Python backend and webhook endpoint from Stripe API 2024-12-18.acacia to the current version. | Updated SDK and version pins, code fixes for breaking changes and a tested plan for switching the webhook. |

<!-- end-skill-examples -->

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/polar-skills/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/156afd86a99f3b5e/keycaps/polar-skills.svg" height="32" align="absmiddle" alt=""> <strong>polar-skills</strong></a> - Official Polar agent skills for billing, subscriptions, and local dev environment</summary>

```bash
# Claude Code
claude plugin install polar-skills@claude-settings
# Codex
codex plugin add polar-skills@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install polar-skills
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/polar-skills --skill '*'
```

Official Polar agent skills for billing system, Stripe integration, subscription lifecycle, and local dev with Docker. From [polarsource/polar](https://github.com/polarsource/polar).

<!-- skill-examples polar-skills -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`polar-billing`](https://claudesettings.com/plugins/polar-skills/skills/polar-billing/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/polar-billing.zip) | In the Polar codebase, trace what happens to a subscription and its Discord role when a renewal payment fails. | A step-by-step trace from past_due through payment retries to role removal, with the source file for each step. |
| [`polar-local-environment`](https://claudesettings.com/plugins/polar-skills/skills/polar-local-environment/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/polar-local-environment.zip) | Start Polar for this worktree while my other instance keeps running, then give me the web and API URLs. | A second healthy app stack on its own ports, with both URLs and the shared database left running. |

<!-- end-skill-examples -->

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/cloudflare-skills/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/92451f6b3ca9c6d1/keycaps/cloudflare-skills.svg" height="32" align="absmiddle" alt=""> <strong>cloudflare-skills</strong></a> - Pick Cloudflare products and build with Workers, Durable Objects, and Wrangler</summary>

```bash
# Claude Code
claude plugin install cloudflare-skills@claude-settings
# Codex
codex plugin add cloudflare-skills@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install cloudflare-skills
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/cloudflare-skills --skill '*'
```

Choose the Cloudflare services your project needs, then load the relevant specialist skill. From [cloudflare/skills](https://github.com/cloudflare/skills).

- Includes Workers, Wrangler, Durable Objects, Agents SDK, Sandbox, and Turnstile guidance.
- Covers Next.js deployment, email, Zero Trust, migrations, and web performance.
- Keeps detailed references inside each skill so they are read only when needed.

<!-- skill-examples cloudflare-skills -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`agents-sdk`](https://claudesettings.com/plugins/cloudflare-skills/skills/agents-sdk/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/agents-sdk.zip) | Build a Cloudflare support agent that remembers each customer's open tickets and sends a follow-up 24 hours after the last reply. | An Agents SDK project with saved ticket state, a scheduled follow-up and a local chat page to try it. |
| [`basin`](https://claudesettings.com/plugins/cloudflare-skills/skills/basin/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/basin.zip) | Stream checkout events from my Worker into an Iceberg table on R2 with Cloudflare Basin. Then write a query for daily revenue by country. | A Basin pipeline configuration, the Worker code that sends events and a SQL file for the daily revenue query. |
| [`cf-cli`](https://claudesettings.com/plugins/cloudflare-skills/skills/cf-cli/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/cf-cli.zip) | Use the cf CLI to add a CNAME from docs.example.com to example.pages.dev. Show me the dry run before you create it. | The request preview for your approval, then the created DNS record and its ID. |
| [`cloudflare-deploy`](https://claudesettings.com/plugins/cloudflare-skills/skills/cloudflare-deploy/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/cloudflare-deploy.zip) | I'm building a photo-sharing app with uploads, thumbnails, user accounts and a nightly cleanup job. Which Cloudflare products should I use? | A short architecture that matches each need to a Cloudflare product, with the reason for each choice and the limits to check. |
| [`cloudflare-email-service`](https://claudesettings.com/plugins/cloudflare-skills/skills/cloudflare-email-service/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/cloudflare-email-service.zip) | Send a receipt from orders@example.com when my Worker's /checkout route succeeds. Forward replies to support@example.com. | Worker code that sends the receipt, a reply forwarding rule and a list of any DNS records you still need. |
| [`cloudflare-one`](https://claudesettings.com/plugins/cloudflare-skills/skills/cloudflare-one/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/cloudflare-one.zip) | Put grafana.internal.example.com behind Cloudflare Access for the Engineering group in Okta. Pilot it with five people first. | A tunnel and Access policy plan limited to five pilot users, with sign-in tests and rollback steps. |
| [`cloudflare-one-migrations`](https://claudesettings.com/plugins/cloudflare-skills/skills/cloudflare-one-migrations/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/cloudflare-one-migrations.zip) | Map the Zscaler URL filtering rules in zia-export.json to Cloudflare Gateway policies. Tell me which rules have no direct match. | A table that covers every exported rule with its Gateway policy or a Not Migrated reason, plus a pilot rollout plan. |
| [`durable-objects`](https://claudesettings.com/plugins/cloudflare-skills/skills/durable-objects/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/durable-objects.zip) | Use one Durable Object per event so two people can't book the same seat. Release unpaid seats after 10 minutes. | A Durable Object with seat storage and an expiry alarm, plus tests for simultaneous bookings and released seats. |
| [`gateway-workers`](https://claudesettings.com/plugins/cloudflare-skills/skills/gateway-workers/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/gateway-workers.zip) | Write a Gateway Worker that adds an X-Device-Trust header to requests for wiki.example.com and passes them on to the original site. | A GatewayMiddleware Worker with missing device data handled, plus the Forward policy settings that call it. |
| [`k2`](https://claudesettings.com/plugins/cloudflare-skills/skills/k2/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/k2.zip) | Create a K2 stream for order events. Write to it from my checkout Worker and read it from a separate fulfillment consumer. | Stream setup, producer code in the checkout Worker and a consumer that acknowledges orders and retries failures. |
| [`nextjs-on-cloudflare`](https://claudesettings.com/plugins/cloudflare-skills/skills/nextjs-on-cloudflare/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/nextjs-on-cloudflare.zip) | Check whether this Next.js 15 App Router store can move from Vercel to Cloudflare Workers with vinext. If it can, migrate it on a new branch. | A compatibility report first, then a branch with the vinext setup and the store running locally in the Workers runtime. |
| [`sandbox-migrate-to-next`](https://claudesettings.com/plugins/cloudflare-skills/skills/sandbox-migrate-to-next/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/sandbox-migrate-to-next.zip) | Move our code runner from stable @cloudflare/sandbox to the 1.0 preview. List every exec call that changes before you edit anything. | A list of affected calls, then matching package and container versions, updated code and a cutover checklist. |
| [`sandbox-next`](https://claudesettings.com/plugins/cloudflare-skills/skills/sandbox-next/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/sandbox-next.zip) | Using the Cloudflare Sandbox 1.0 preview, add a /run endpoint that executes a submitted Python file and stops it after 30 seconds. | A Worker endpoint that returns the script's output and exit code, plus a test that a 60-second script is stopped. |
| [`sandbox-stable`](https://claudesettings.com/plugins/cloudflare-skills/skills/sandbox-stable/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/sandbox-stable.zip) | In our stable Cloudflare Sandbox app, clone a public GitHub repo, run npm test and stream the output to the browser. Stay on the stable package. | A Worker route that streams test output as it arrives and reports the exit code, with the package line unchanged. |
| [`turnstile-spin`](https://claudesettings.com/plugins/cloudflare-skills/skills/turnstile-spin/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/turnstile-spin.zip) | Add Cloudflare Turnstile to the signup form in this Next.js app. Reject signups on the server when verification fails. | A widget on the signup form, a server-side check before account creation and tests with valid and missing tokens. |
| [`web-perf`](https://claudesettings.com/plugins/cloudflare-skills/skills/web-perf/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/web-perf.zip) | Audit the product page at localhost:3000/products/42. Find what delays the largest image and what makes the layout jump. | A Core Web Vitals table, the elements behind each problem and code fixes ranked by expected impact. |
| [`workers-best-practices`](https://claudesettings.com/plugins/cloudflare-skills/skills/workers-best-practices/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/workers-best-practices.zip) | Review src/index.ts and wrangler.jsonc before launch. Look for unawaited promises, state shared between requests and missing logs or traces. | A review with file and line references, the production risk of each issue and a suggested fix. |
| [`workers-profiling`](https://claudesettings.com/plugins/cloudflare-skills/skills/workers-profiling/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/workers-profiling.zip) | Our image-resizer Worker keeps hitting its CPU limit in production. Capture a CPU profile and find the function using the most time. | A CPU profile file, the costliest functions with their source locations and the smallest code change to try first. |
| [`wrangler`](https://claudesettings.com/plugins/cloudflare-skills/skills/wrangler/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/wrangler.zip) | Add a KV namespace called SESSIONS to staging in this Wrangler project. Update the types and test it locally before you deploy. | A SESSIONS binding in the staging config, regenerated TypeScript types and a local read and write check. |

<!-- end-skill-examples -->

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/hetzner-skills/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/452156ee462cfe63/keycaps/hetzner-skills.svg" height="32" align="absmiddle" alt=""> <strong>hetzner-skills</strong></a> - Hetzner Cloud CLI skill for servers, networks, firewalls, DNS, and storage</summary>

```bash
# Claude Code
claude plugin install hetzner-skills@claude-settings
# Codex
codex plugin add hetzner-skills@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install hetzner-skills
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/hetzner-skills --skill '*'
```

Hetzner Cloud infrastructure management via the `hcloud` CLI. Decision trees for compute, networking, storage, DNS, and common deploy workflows. Reference docs extracted from [hetznercloud/cli](https://github.com/hetznercloud/cli).

<!-- skill-examples hetzner-skills -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`hetzner-deploy`](https://claudesettings.com/plugins/hetzner-skills/skills/hetzner-deploy/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/hetzner-deploy.zip) | Create an Ubuntu server called staging-web in Falkenstein on Hetzner. Allow HTTP and HTTPS from anywhere, but SSH only from 203.0.113.10. | A running server with your SSH key and a firewall attached, the hcloud commands used, and the server's IP address and monthly price. |

<!-- end-skill-examples -->

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/dokploy-skills/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/92b538b3e4767159/keycaps/dokploy-skills.svg" height="32" align="absmiddle" alt=""> <strong>dokploy-skills</strong></a> - Dokploy deployment skill for Dokploy Cloud and self-hosted dashboards</summary>

```bash
# Claude Code
claude plugin install dokploy-skills@claude-settings
# Codex
codex plugin add dokploy-skills@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install dokploy-skills
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/dokploy-skills --skill '*'
```

Dokploy Cloud and self-hosted dashboard workflows from [Dokploy/website](https://github.com/Dokploy/website), plus a compact CLI command index generated from [Dokploy/cli](https://github.com/Dokploy/cli).

<!-- skill-examples dokploy-skills -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`dokploy-deploy`](https://claudesettings.com/plugins/dokploy-skills/skills/dokploy-deploy/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/dokploy-deploy.zip) | Deploy this repo's docker-compose.yml to my self-hosted Dokploy server. Serve the web service at app.example.com over HTTPS and back up Postgres daily. | A Dokploy Compose app with its domain and HTTPS set up, a daily database backup and a check of the live URL. |

<!-- end-skill-examples -->

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/openship-skills/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/52c922e82a9ea551/keycaps/openship-skills.svg" height="32" align="absmiddle" alt=""> <strong>openship-skills</strong></a> - Deploy and operate OpenShip apps with MCP and openship.json</summary>

```bash
# Claude Code
claude plugin install openship-skills@claude-settings
# Codex
codex plugin add openship-skills@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install openship-skills
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/openship-skills --skill '*'
```

Deploy applications to your own OpenShip instance with guidance drawn from its official documentation and source code.

- Connect to the intended instance through OpenShip MCP and verify workspace access before deploying.
- Design small `openship.json` files for builds, services, domains, and storage.
- Verify the active deployment and public URL after deployment.
- Keep server upgrades, backups, and restoration separate from application deploys.

References are tied to one upstream release. The two skills work together and can also be downloaded separately.

<!-- skill-examples openship-skills -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`openship-config`](https://claudesettings.com/plugins/openship-skills/skills/openship-config/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/openship-config.zip) | Write openship.json for this repo. It has a Next.js app on port 3000 and a Postgres service whose data has to survive deploys. | A validated openship.json with only the settings this repo needs, a persistent volume for Postgres, and no secret values in the file. |
| [`openship-deploy`](https://claudesettings.com/plugins/openship-skills/skills/openship-deploy/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/openship-deploy.zip) | Deploy the main branch of our docs-site project to OpenShip, then check that docs.example.com loads over HTTPS. If the build fails, show me why. | The deployed commit, service health and a live HTTPS check, or the failing build step with its log lines and a proposed fix. |

<!-- end-skill-examples -->

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/azure-tools/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/1bf9e0e6e584f4ff/keycaps/azure-tools.svg" height="32" align="absmiddle" alt=""> <strong>azure-tools</strong></a> - Query and manage Azure resources through the Azure MCP server and Azure CLI login</summary>

```bash
# Claude Code
claude plugin install azure-tools@claude-settings
# Codex
codex plugin add azure-tools@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install azure-tools
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/azure-tools --skill '*'
```

Uses your Azure CLI login. Run `/azure-tools:setup` after install.

<!-- skill-examples azure-tools -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`azure-usage`](https://claudesettings.com/plugins/azure-tools/skills/azure-usage/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/azure-usage.zip) | List my Azure storage accounts and the blob containers in each. Flag any container with public access and leave everything unchanged. | A table of storage accounts, containers and access levels, with public containers marked for review. |
| [`setup`](https://claudesettings.com/plugins/azure-tools/skills/setup/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/azure-tools-setup.zip) | Azure MCP says authentication failed when I list storage accounts. Check my Azure CLI install, sign-in and Node version, then help me fix it. | The failed check named, the command to fix it and a repeat storage account listing to confirm access. |

<!-- end-skill-examples -->

**Commands:**

- [`/azure-tools:setup`](./plugins/azure-tools/commands/setup.md) - Configure Azure MCP

**MCP:** [`.mcp.json`](./plugins/azure-tools/.mcp.json) | [microsoft/mcp/Azure.Mcp.Server](https://github.com/microsoft/mcp/tree/main/servers/Azure.Mcp.Server)

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/gcloud-tools/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/91788b54aba81416/keycaps/gcloud-tools.svg" height="32" align="absmiddle" alt=""> <strong>gcloud-tools</strong></a> - Query Google Cloud logs, metrics, and traces through the Cloud Observability MCP</summary>

```bash
# Claude Code
claude plugin install gcloud-tools@claude-settings
# Codex
codex plugin add gcloud-tools@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install gcloud-tools
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/gcloud-tools --skill '*'
```

Logs, metrics, and traces. Run `/gcloud-tools:setup` after install.

<!-- skill-examples gcloud-tools -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`gcloud-usage`](https://claudesettings.com/plugins/gcloud-tools/skills/gcloud-usage/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/gcloud-usage.zip) | Our checkout-api service on Cloud Run started returning 500s around 14:00 UTC today. Find the first errors and trace one failed request. | A timeline of the failure with the log filters used, the matching error entries, the slow or failing span, and the most likely cause. |
| [`setup`](https://claudesettings.com/plugins/gcloud-tools/skills/setup/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/gcloud-tools-setup.zip) | The gcloud MCP server says ADC not found. Get it working with my acme-staging project and confirm it can read logs. | The login command for you to approve, acme-staging set as the active project, and a test log read that confirms access or names the missing role. |

<!-- end-skill-examples -->

**Commands:**

- [`/gcloud-tools:setup`](./plugins/gcloud-tools/commands/setup.md) - Configure GCloud MCP

**MCP:** [`.mcp.json`](./plugins/gcloud-tools/.mcp.json) | [google-cloud/observability-mcp](https://github.com/googleapis/gcloud-mcp)

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/openobserve-skills/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/7173b6b0ce729b01/keycaps/openobserve-skills.svg" height="32" align="absmiddle" alt=""> <strong>openobserve-skills</strong></a> - Search logs, metrics, and traces and build OpenObserve dashboards via curl</summary>

```bash
# Claude Code
claude plugin install openobserve-skills@claude-settings
# Codex
codex plugin add openobserve-skills@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install openobserve-skills
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/openobserve-skills --skill '*'
```

Programmatic access to OpenObserve (Cloud or self-hosted) via the documented REST API. Covers:

- **Auth and search**: HTTP Basic auth, the search/SQL endpoint with microsecond timestamps
- **Streams and dashboards**: stream listing/schema, dashboard CRUD, the v8 panel JSON schema
- **Known pitfalls**: the `customQuery` re-aggregation bug that doubles table rows when `fields.y` carries an `aggregationFunction`

Built for AI agents: uses `curl` only, no SDK or CLI dependency. Pairs naturally with `claude-telemetry-hooks` for Claude Code usage dashboards. Reference docs are mirrored from [openobserve/openobserve-docs](https://github.com/openobserve/openobserve-docs).

<!-- skill-examples openobserve-skills -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`openobserve-api`](https://claudesettings.com/plugins/openobserve-skills/skills/openobserve-api/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/openobserve-api.zip) | Add a panel to our API Health dashboard in OpenObserve that shows 5xx responses per minute by service from the nginx_logs stream. | A tested SQL query, the new panel saved to the API Health dashboard through the API, and the panel JSON for your records. |

<!-- end-skill-examples -->

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/redalert/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/b6b8380db3432986/keycaps/redalert.svg" height="32" align="absmiddle" alt=""> <strong>redalert</strong></a> - Route OpenShip alerts to T3 Code</summary>

```bash
# Claude Code
claude plugin install redalert@claude-settings
# Codex
codex plugin add redalert@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install redalert
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/redalert --skill '*'
```

Send failed user journeys from OpenShip to signed T3 Code webhooks.

<!-- skill-examples redalert -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`redalert`](https://claudesettings.com/plugins/redalert/skills/redalert/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/redalert.zip) | Audit our Next.js app and Go API for swallowed errors, starting with failed CSV imports. | A private report of unlogged failures by file and line, with confirmed evidence separated from items to check. |

<!-- end-skill-examples -->

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/google-telemetry/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/e464097d671f1fc8/keycaps/google-telemetry.svg" height="32" align="absmiddle" alt=""> <strong>google-telemetry</strong></a> - Read app usage and search traffic around releases</summary>

```bash
# Claude Code
claude plugin install google-telemetry@claude-settings
# Codex
codex plugin add google-telemetry@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install google-telemetry
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/google-telemetry --skill '*'
```

Read Google Analytics and Search Console from your terminal to check how people use an app and find it in search.

- Set up read access with a read-only service account or a guided Google sign-in.
- Compare version adoption, product events and search traffic around releases.
- Distinguish reporting delays, missing tracking and failed access from zero use.

Uses third-party CLIs backed by Google's APIs. Requires Google API access.

<!-- skill-examples google-telemetry -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`google-telemetry`](https://claudesettings.com/plugins/google-telemetry/skills/google-telemetry/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/google-telemetry.zip) | Compare Search Console clicks and GA4 signups for /pricing in the 14 days before and after our December 1 redesign. | A before and after table with exact date ranges, notes on reporting lag or missing events, and what the numbers can and can't show. |
| [`setup`](https://claudesettings.com/plugins/google-telemetry/skills/setup/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/google-telemetry-setup.zip) | Set up the Search Console CLI with a service account so my agent can read example.com. I don't need Google Analytics. | The CLI installed, steps to grant the service account access to example.com, and a test query that confirms the property is readable. |

<!-- end-skill-examples -->

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/seo-skills/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/f1f13443d64d3448/keycaps/seo-skills.svg" height="32" align="absmiddle" alt=""> <strong>seo-skills</strong></a> - Audit SEO, AI search visibility (AEO), schema, and site architecture</summary>

```bash
# Claude Code
claude plugin install seo-skills@claude-settings
# Codex
codex plugin add seo-skills@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install seo-skills
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/seo-skills --skill '*'
```

Locally maintained SEO workflows, originally adapted from [Vercel’s SEO skills](https://github.com/vercel-labs/marketing-team-eve-template) and extended with repo-authored `ai-search-seo` (AEO/GEO). Run a bounded, framework-independent audit of crawl access, sitemaps, canonical and locale links, metadata, and share images. Findings include evidence and separate confirmed failures from review items and unchecked work. Visual quality, search intent, real indexing, and Core Web Vitals still need their own checks. Upstream sync cannot overwrite these local skills or scripts.

<!-- skill-examples seo-skills -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`ai-search-seo`](https://claudesettings.com/plugins/seo-skills/skills/ai-search-seo/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/ai-search-seo.zip) | Build 20 buyer questions for our bookkeeping app for freelancers and plan how to track whether AI answers mention us. | Questions grouped by buying situation, none naming your brand, with a tracking plan and pages to improve first. |
| [`programmatic-seo`](https://claudesettings.com/plugins/seo-skills/skills/programmatic-seo/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/programmatic-seo.zip) | We have desk prices for 400 coworking spaces in 60 cities. Decide whether to publish a page for each city. | A publish or skip decision for each city group, a page template, a URL pattern and a first batch to launch. |
| [`schema`](https://claudesettings.com/plugins/seo-skills/skills/schema/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/schema.zip) | Add Product schema to our ceramic mug page using the price, stock and photos already shown there. | A validated JSON-LD block with the page's real values, where to paste it, and any property left out with the reason. |
| [`seo-audit`](https://claudesettings.com/plugins/seo-skills/skills/seo-audit/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/seo-audit.zip) | Our /pricing page doesn't show up for "invoice software pricing". Audit it and tell me what to fix first. | Fixes ordered from indexing to content, each with page evidence, plus the checks that need Search Console. |
| [`site-architecture`](https://claudesettings.com/plugins/seo-skills/skills/site-architecture/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/site-architecture.zip) | Reorganize our 45 help articles, now all under /blog, into a docs section with clear URLs. | A page tree, a URL map, a 301 redirect for each moved article and the internal links to add. |

<!-- end-skill-examples -->

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/onepassword-skills/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/635f75476503a65b/keycaps/onepassword-skills.svg" height="32" align="absmiddle" alt=""> <strong>onepassword-skills</strong></a> - Manage logins, 2FA, and API keys across coding machines with 1Password</summary>

```bash
# Claude Code
claude plugin install onepassword-skills@claude-settings
# Codex
codex plugin add onepassword-skills@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install onepassword-skills
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/onepassword-skills --skill '*'
```

Manage browser logins, 2FA codes, `"sign in with"` SSO links, OAuth secrets, and API keys across Linux servers and macOS laptops from one shared 1Password `agent-vault` without printing raw credentials.

- Set up `op` and read-only Service Accounts across Linux non-interactive shells, macOS `~/.zshenv`, LaunchAgents (`launchctl setenv`), and T3 Code secret providers.
- Automate unattended `zendriver` Google and TOTP logins cleanly via in-memory reads and `op --otp`, falling back to `agent-browser eval --stdin` for interactive Chrome sessions.
- Inject runtime secrets without `.env` copies using `op run` and `op inject` after pruning dead HTTP `401` and superseded tokens, while organizing `agent-vault` with intact passkeys and cross-vault SSO targets.

<!-- skill-examples onepassword-skills -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`setup`](https://claudesettings.com/plugins/onepassword-skills/skills/setup/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/onepassword-skills-setup.zip) | Set up the 1Password CLI on my Ubuntu server so agents can read agent-vault over SSH without a prompt. It works only in my interactive shell now. | The CLI installed, a service account token file only you can read, shell startup fixed for SSH commands, and a vault read that confirms access. |
| [`onepassword`](https://claudesettings.com/plugins/onepassword-skills/skills/onepassword/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/onepassword.zip) | Move the secrets in this project's .env file to the agent-vault in 1Password, and start the app with op run. Don't print any values. | A .env.template with 1Password references only, a check that every field resolves, and the op run command that starts the app. |

<!-- end-skill-examples -->

Pairs naturally with [`zendriver`](./plugins/zendriver).

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/compliance/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/8433fa5d5fb1dfbe/keycaps/compliance.svg" height="32" align="absmiddle" alt=""> <strong>compliance</strong></a> - Audit web and OAuth apps for CASA AL1, Zoom review, headers, leaks, and privacy</summary>

```bash
# Claude Code
claude plugin install compliance@claude-settings
# Codex
codex plugin add compliance@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install compliance
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/compliance --skill '*'
```

Run repeatable security, dependency, privacy, and marketplace readiness audits before shipping or submitting for third-party assessments.

- Inspect live HTTPS endpoints for HSTS, CSP, framing headers, cookie flags, wildcard CORS, exposed dotfiles, and legal page routes.
- Run `govulncheck`, `npm audit --omit=dev`, secret scans, encryption/revocation checks, and `Dockerfile` user validation.
- Prepare Google CASA AL1, OAuth demo videos, and Zoom App Marketplace reviews without leaking client secrets.

<!-- skill-examples compliance -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`casa-audit`](https://claudesettings.com/plugins/compliance/skills/casa-audit/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/casa-audit.zip) | Run a CASA readiness audit on https://staging.example.com and this repo. We request the gmail.readonly scope. | A Markdown report with failures by severity, the fixes to make before submission and the evidence to check by hand. |
| [`google-oauth-verification-demo`](https://claudesettings.com/plugins/compliance/skills/google-oauth-verification-demo/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/google-oauth-verification-demo.zip) | Record a Google verification demo for our calendar.events scope. Use the test reviewer account and create an event called Demo sync. | A redacted video with the full consent screen and the new calendar event, plus written steps for the reviewer. |
| [`zoom-app-publish`](https://claudesettings.com/plugins/compliance/skills/zoom-app-publish/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/zoom-app-publish.zip) | People outside our Zoom account see an error before they reach our OAuth callback. Find out why and list what blocks our Marketplace submission. | The cause of the sign-in error and a submission checklist for credentials, redirect URLs, legal pages and scopes. |

<!-- end-skill-examples -->

Pairs naturally with `qa` and `remote-mcp-skills`.

</details>

### Research and documents

<details>
<summary><a href="https://claudesettings.com/plugins/labrat/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/590411df704c6c2e/keycaps/labrat.svg" height="32" align="absmiddle" alt=""> <strong>labrat</strong></a> - Reproduce papers, compare and debug ML runs, check paper claims</summary>

Install with `claude plugin install labrat@claude-settings` in Claude Code. For [Codex, Grok Build and Antigravity CLI](https://github.com/fcakyon/labrat#install), use Lab Rat’s own marketplace or installer.

Lab Rat, the ML research toolkit from [fcakyon/labrat](https://github.com/fcakyon/labrat) (formerly phd-skills). Paper reproduction, experiment design, run comparison, debugging, paper checks and rebuttals, with guardrail hooks that review conclusions in Claude Code.

**Skills:**

- [`compare`](https://github.com/fcakyon/labrat/blob/main/plugin/skills/compare/SKILL.md) - Compare training runs at the same epoch and write experiment reports
- [`dataset-curation`](https://github.com/fcakyon/labrat/blob/main/plugin/skills/dataset-curation/SKILL.md) - Analyze dataset bias, stratified samples and fairness
- [`debug`](https://github.com/fcakyon/labrat/blob/main/plugin/skills/debug/SKILL.md) - Diagnose failing runs from evidence before claiming a cause
- [`experiment-design`](https://github.com/fcakyon/labrat/blob/main/plugin/skills/experiment-design/SKILL.md) - Plan ablations, baselines and experiment matrices
- [`launch`](https://github.com/fcakyon/labrat/blob/main/plugin/skills/launch/SKILL.md) - Pre-flight checklist before long training jobs
- [`literature-research`](https://github.com/fcakyon/labrat/blob/main/plugin/skills/literature-research/SKILL.md) - Find related work, literature gaps and open source code
- [`paper-check`](https://github.com/fcakyon/labrat/blob/main/plugin/skills/paper-check/SKILL.md) - Check numbers, formulas and citations against code, and prepare code release
- [`paper-write`](https://github.com/fcakyon/labrat/blob/main/plugin/skills/paper-write/SKILL.md) - Write and revise paper sections and fix the LaTeX build
- [`rebuttal`](https://github.com/fcakyon/labrat/blob/main/plugin/skills/rebuttal/SKILL.md) - Anticipate reviewer questions and draft rebuttals
- [`reproduce`](https://github.com/fcakyon/labrat/blob/main/plugin/skills/reproduce/SKILL.md) - Reproduce an arxiv paper from code clone to replication runs
- [`setup`](https://github.com/fcakyon/labrat/blob/main/plugin/skills/setup/SKILL.md) - Auto-detection tour and optional notifications, allowlist and LaTeX setup

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/paper-search-tools/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/09d54c2000ce3df4/keycaps/paper-search-tools.svg" height="32" align="absmiddle" alt=""> <strong>paper-search-tools</strong></a> - Paper Search CLI & Skills</summary>

```bash
# Claude Code
claude plugin install paper-search-tools@claude-settings
# Codex
codex plugin add paper-search-tools@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install paper-search-tools
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/paper-search-tools --skill '*'
```

Search papers, look up DOIs, download PDFs, and follow citations with [Paper Search CLI](https://github.com/fcakyon/paper-search-cli). Run `/paper-search-tools:setup` after install. Requires uv and Python 3.10+; no Docker or MCP server.

<!-- skill-examples paper-search-tools -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`paper-search-usage`](https://claudesettings.com/plugins/paper-search-tools/skills/paper-search-usage/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/paper-search-usage.zip) | Find five arXiv papers on open-vocabulary object detection, then download the PDF of the most relevant one. | Five papers with authors, years and arXiv links, plus one PDF in your downloads folder. |
| [`setup`](https://claudesettings.com/plugins/paper-search-tools/skills/setup/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/paper-search-tools-setup.zip) | My shell says paper-search: command not found. Install it and check that a Crossref search works. | The paper-search command on your PATH and a Crossref test search checked for provider errors. |

<!-- end-skill-examples -->

**Commands:**

- [`/paper-search-tools:setup`](./plugins/paper-search-tools/commands/setup.md) - Install and verify Paper Search CLI

**CLI:** [fcakyon/paper-search-cli](https://github.com/fcakyon/paper-search-cli)

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/overleaf-skills/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/b02f14d9f50bdcea/keycaps/overleaf-skills.svg" height="32" align="absmiddle" alt=""> <strong>overleaf-skills</strong></a> - Pull Overleaf review comments into your .tex repo and apply the edits</summary>

```bash
# Claude Code
claude plugin install overleaf-skills@claude-settings
# Codex
codex plugin add overleaf-skills@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install overleaf-skills
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/overleaf-skills --skill '*'
```

Pull reviewer comments from an Overleaf project, locate each in your local git-tracked `*.tex` files, and apply edits you review. Auth comes from a logged-in Chrome via agent-browser, with a pasted session cookie as fallback. The same script pulls GitHub commits into Overleaf and recompiles the PDF. Pairs naturally with `github-dev` for the commit step.

<!-- skill-examples overleaf-skills -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`review-overleaf`](https://claudesettings.com/plugins/overleaf-skills/skills/review-overleaf/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/review-overleaf.zip) | Fetch the unresolved comments on my Overleaf project "ICRA grasping paper" and address each one in this repo. | One LaTeX edit per comment for you to review as a diff, plus a list of comments it couldn't match to a file. |
| [`setup`](https://claudesettings.com/plugins/overleaf-skills/skills/setup/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/overleaf-skills-setup.zip) | Overleaf returns a 401 when I fetch my review comments. Refresh my session cookie. | A working session cookie saved to a private file, confirmed by a login check that shows your account email. |

<!-- end-skill-examples -->

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/ultralytics-dev/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/55220b04a030a5c9/keycaps/ultralytics-dev.svg" height="32" align="absmiddle" alt=""> <strong>ultralytics-dev</strong></a> - YOLO training and Ultralytics Platform skills, with format and force-push hooks</summary>

```bash
# Claude Code
claude plugin install ultralytics-dev@claude-settings
# Codex
codex plugin add ultralytics-dev@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install ultralytics-dev
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/ultralytics-dev --skill '*'
```

Ultralytics Platform API flows and YOLO26 training know-how, plus auto-formatting hooks for Python, JavaScript, Markdown, and Bash and a guard that blocks force-push and rebase.

<!-- skill-examples ultralytics-dev -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`ultralytics-platform`](https://claudesettings.com/plugins/ultralytics-dev/skills/ultralytics-platform/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/ultralytics-platform.zip) | Upload my finished YOLO26 run in runs/detect/helmets to the safety project on Ultralytics Platform. | The model, its weights and per-epoch metrics in your safety project, with the resulting model path. |
| [`yolo-training`](https://claudesettings.com/plugins/ultralytics-dev/skills/yolo-training/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/yolo-training.zip) | Read runs/detect/train/results.csv and tell me why mAP50 is high but mAP50-95 is stuck. | A diagnosis based on your loss and mAP curves, with one setting to change in the next run. |

<!-- end-skill-examples -->

**Hooks:**

- [`post_write.py`](./plugins/ultralytics-dev/hooks/scripts/post_write.py) - Formats each Python, Markdown, shell, and web file you change with Ruff, shfmt, and (when configured or using Ultralytics Actions) Prettier
- [`block_force_push.py`](./plugins/ultralytics-dev/hooks/scripts/block_force_push.py) - Block force-push and rebase

Install `uv`, Node.js, and `shfmt` first ([setup](INSTALL.md#code-quality-tools)).

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/tavily-tools/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/751ac67eee6786b1/keycaps/tavily-tools.svg" height="32" align="absmiddle" alt=""> <strong>tavily-tools</strong></a> - Search the web and extract pages with Tavily, and route built-in web tools to it</summary>

```bash
# Claude Code
claude plugin install tavily-tools@claude-settings
# Codex
codex plugin add tavily-tools@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install tavily-tools
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/tavily-tools --skill '*'
```

Web search and content extraction. Run `/tavily-tools:setup` after install.

<!-- skill-examples tavily-tools -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`setup`](https://claudesettings.com/plugins/tavily-tools/skills/setup/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/tavily-tools-setup.zip) | Tavily says my API key is invalid. Help me set it up again in Claude Code. | The place to get a new key, the TAVILY_API_KEY variable to set and a restart to load it. |
| [`tavily-usage`](https://claudesettings.com/plugins/tavily-tools/skills/tavily-usage/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/tavily-usage.zip) | Find the official Node.js release schedule and extract the end-of-life dates for versions 22 and 24. | Both dates taken from the official page, with its link. |

<!-- end-skill-examples -->

**Commands:**

- [`/tavily-tools:setup`](./plugins/tavily-tools/commands/setup.md) - Configure Tavily MCP

**Hooks:**

- [`webfetch_to_tavily_extract.py`](./plugins/tavily-tools/hooks/scripts/webfetch_to_tavily_extract.py) - Redirect WebFetch to Tavily extract
- [`websearch_to_tavily_search.py`](./plugins/tavily-tools/hooks/scripts/websearch_to_tavily_search.py) - Redirect WebSearch to Tavily search
- [`tavily_extract_to_advanced.py`](./plugins/tavily-tools/hooks/scripts/tavily_extract_to_advanced.py) - Upgrade Tavily extract depth

**MCP:** [`.mcp.json`](./plugins/tavily-tools/.mcp.json) | [tavily-ai/tavily-mcp](https://github.com/tavily-ai/tavily-mcp)

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/anthropic-office-skills/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/205d22ccbcb8f944/keycaps/anthropic-office-skills.svg" height="32" align="absmiddle" alt=""> <strong>anthropic-office-skills</strong></a> - Official Anthropic PDF, Word, PowerPoint, Excel skills</summary>

```bash
# Claude Code
claude plugin install anthropic-office-skills@claude-settings
# Codex
codex plugin add anthropic-office-skills@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install anthropic-office-skills
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/anthropic-office-skills --skill '*'
```

Official office document skills from [anthropics/skills](https://github.com/anthropics/skills).

<!-- skill-examples anthropic-office-skills -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`docx`](https://claudesettings.com/plugins/anthropic-office-skills/skills/docx/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/docx.zip) | In consulting-agreement.docx, change the payment term from 30 to 45 days and the notice period from 2 to 4 weeks. Show both as tracked changes. | A Word file with both edits as tracked changes you can accept or reject, with the original formatting kept. |
| [`pdf`](https://claudesettings.com/plugins/anthropic-office-skills/skills/pdf/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/anthropic-pdf.zip) | Combine the 12 scanned receipts in receipts/ into one searchable PDF, ordered by receipt date. | A 12-receipt PDF in date order with selectable text, plus a list of any dates that need a manual check. |
| [`pptx`](https://claudesettings.com/plugins/anthropic-office-skills/skills/pptx/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/pptx.zip) | Use brand-template.pptx to turn q3-review.md into an 8-slide deck. Put the revenue table on slide 4 as a native chart and add speaker notes. | An editable 8-slide PowerPoint file in your template, with a native revenue chart and notes on every slide. |
| [`xlsx`](https://claudesettings.com/plugins/anthropic-office-skills/skills/xlsx/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/xlsx.zip) | Clean up orders.csv: remove duplicate order IDs and fix the mixed date formats. Then add a sheet that totals revenue by month and region. | An Excel workbook with a cleaned Orders sheet and a Summary sheet whose totals are live formulas. |

<!-- end-skill-examples -->

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/openai-office-skills/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/0dcb6ef6c21b0948/keycaps/openai-office-skills.svg" height="32" align="absmiddle" alt=""> <strong>openai-office-skills</strong></a> - Official OpenAI PDF, Word, PowerPoint, Excel skills</summary>

```bash
# Claude Code
claude plugin install openai-office-skills@claude-settings
# Codex
codex plugin add openai-office-skills@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install openai-office-skills
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/openai-office-skills --skill '*'
```

Office document skills for creating and editing PDFs, Word documents, slide decks, and spreadsheets.

<!-- skill-examples openai-office-skills -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`doc`](https://claudesettings.com/plugins/openai-office-skills/skills/doc/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/doc.zip) | Turn notes/kickoff.md into a two-page Word project brief with a title block, a milestones table and page numbers. Save it as project-brief.docx. | An editable project-brief.docx with real heading styles and a native table, checked page by page for clipped text and bad page breaks. |
| [`pdf`](https://claudesettings.com/plugins/openai-office-skills/skills/pdf/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/openai-pdf.zip) | Extract the line items from the 12 invoices in invoices/ into one CSV, then make a one-page PDF summary with totals per supplier. | A CSV with one row per line item and its source file, plus a one-page PDF summary checked visually for alignment and legibility. |
| [`slides`](https://claudesettings.com/plugins/openai-office-skills/skills/slides/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/slides.zip) | Build a six-slide PowerPoint deck from q3-review.md for our board. Use a native bar chart for revenue by region so finance can edit it. | An editable 16:9 PowerPoint file with six slides and a native chart, its PptxGenJS source, and rendered slides checked for overflow. |
| [`spreadsheet`](https://claudesettings.com/plugins/openai-office-skills/skills/spreadsheet/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/spreadsheet.zip) | Turn expenses-2026.csv into an Excel workbook with a monthly summary by category and a chart. Use formulas so new rows update the totals. | An .xlsx workbook with the raw data, a formula-driven summary sheet and a native Excel chart, checked for formula errors and clipped text. |

<!-- end-skill-examples -->

</details>

### Agent setup

<details>
<summary><a href="https://claudesettings.com/plugins/fable-advisor/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/adada88f135d8ea8/keycaps/fable-advisor.svg" height="32" align="absmiddle" alt=""> <strong>fable-advisor</strong></a> - Get a second opinion from Claude Fable 5.1 before big decisions</summary>

```bash
# Codex
codex plugin add fable-advisor@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install fable-advisor
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/fable-advisor --skill '*'
```

Ask a Fable 5.1 reviewer to challenge a plan or conclusion from Codex, Grok Build, or Antigravity. The skill calls Fable through an authenticated Claude CLI.

<!-- skill-examples fable-advisor -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`fable-advisor`](https://claudesettings.com/plugins/fable-advisor/skills/fable-advisor/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/fable-advisor.zip) | Ask Fable to challenge my plan to replace Redis locks with Postgres advisory locks in src/jobs/lock.ts. We run 12 workers through PgBouncer. | Fable's verdict on the lock change, the code it checked and any PgBouncer risk to settle before you edit. |

<!-- end-skill-examples -->

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/codex-advisor/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/f393f4b88fa3c153/keycaps/codex-advisor.svg" height="32" align="absmiddle" alt=""> <strong>codex-advisor</strong></a> - Get a second opinion from GPT-6 Astra via Codex CLI before big decisions</summary>

```bash
# Claude Code
claude plugin install codex-advisor@claude-settings
# Codex
codex plugin add codex-advisor@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install codex-advisor
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/codex-advisor --skill '*'
```

Ask GPT-6 Astra to challenge a plan before you build it. Claude Code attaches the recent conversation, so "ask the codex advisor" is enough. Codex, Grok Build, and Antigravity reach the same reviewer. Needs the Codex CLI signed in.

<!-- skill-examples codex-advisor -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`codex-advisor`](https://claudesettings.com/plugins/codex-advisor/skills/codex-advisor/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/codex-advisor.zip) | Get a GPT second opinion on docs/sharding-plan.md. Is tenant_id a safe shard key if one customer owns 40% of our rows? | GPT's verdict on the shard key, its evidence from the repo and any claim that conflicts with your files. |

<!-- end-skill-examples -->

**Agents:**

- [`codex-advisor`](./plugins/codex-advisor/claude-agents/codex-advisor.md) - Sends the recent conversation to GPT-6 Astra and returns the verdict verbatim

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/adhd-output-style/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/48986b3d106036f5/keycaps/adhd-output-style.svg" height="32" align="absmiddle" alt=""> <strong>adhd-output-style</strong></a> - Use fewer output tokens with short steps, quick insights, and clear next actions</summary>

```bash
# Claude Code
claude plugin install adhd-output-style@claude-settings
# Codex
codex plugin add adhd-output-style@claude-settings
# Antigravity, from a clone of this repo
uv run .github/scripts/antigravity.py install adhd-output-style
# Any other agent, skills only
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/adhd-output-style --skill '*'
```

Cuts filler and keeps output token use down with the answer or next step first, one-action-per-step lists, concrete time estimates, a single under-two-minute next action, and short teaching notes while coding. Claude Code applies the output style automatically. Codex, Grok Build, and Antigravity CLI expose the same instructions as an `adhd-output-style` skill because they do not support plugin output styles.

<!-- skill-examples adhd-output-style -->

| Skill | Ask your agent | What you get |
| --- | --- | --- |
| [`adhd-output-style`](https://claudesettings.com/plugins/adhd-output-style/skills/adhd-output-style/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/adhd-output-style.zip) | Use ADHD output while you help me move this Express app from Node 18 to Node 22. Give me one action per step. | A numbered upgrade plan of up to five steps with time estimates, ending in one action that takes under two minutes. |

<!-- end-skill-examples -->

**Output styles:**

- [`ADHD Explanatory`](./plugins/adhd-output-style/output-styles/adhd-explanatory.md) - Low-token ADHD formatting plus educational Insight blocks while coding

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/intelligent-compact/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/feeb042bb255eba4/keycaps/intelligent-compact.svg" height="32" align="absmiddle" alt=""> <strong>intelligent-compact</strong></a> - Keep file paths, root causes, and open questions through auto-summaries</summary>

```bash
# Claude Code
claude plugin install intelligent-compact@claude-settings
```

When Claude Code auto-summarizes a long session, the default summary routinely drops the highest-signal facts. This plugin tells the summarizer to keep them:

- **File paths under investigation** so the next turn doesn't re-discover where you were
- **Confirmed root causes** so you don't re-debug what's already solved
- **Open questions, metrics, and IDs** that prose summaries usually round away
- **Findings from expensive subagent runs** that took minutes to gather

Runs on every `/compact` (manual) and every auto compaction. Claude Code only; Codex, Grok Build, and Antigravity CLI don't yet expose a comparable summary hook.

**Hooks:**

- [`precompact_priorities.sh`](./plugins/intelligent-compact/hooks/scripts/precompact_priorities.sh) - Priority-preservation instructions for the compaction summarizer

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/claude-telemetry-hooks/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/a9dd0181f08a4991/keycaps/claude-telemetry-hooks.svg" height="32" align="absmiddle" alt=""> <strong>claude-telemetry-hooks</strong></a> - Track Claude Code usage, rejections, and session stats in one dashboard</summary>

```bash
# Claude Code
claude plugin install claude-telemetry-hooks@claude-settings
```

Adds the two missing pieces Claude Code's telemetry needs to power a usage dashboard:

- **Sticky session ID per project**: resumed conversations stay one session, not dozens
- **Categorized rejection reasons** (profanity, wrong target, scope drift, retry, and more): chart why Claude pushes back

Per-device data is already in Claude Code's built-in OpenTelemetry stream. Pairs naturally with `openobserve-skills` for the dashboard side.

**Hooks:**

- [`session_start_chat_id.py`](./plugins/claude-telemetry-hooks/hooks/scripts/session_start_chat_id.py) - SessionStart hook that emits a sticky per-project `chat_id`
- [`user_prompt_reject_feedback.py`](./plugins/claude-telemetry-hooks/hooks/scripts/user_prompt_reject_feedback.py) - UserPromptSubmit hook that categorizes tool-rejection reasons

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/claude-tools/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/72d0620b054336e6/keycaps/claude-tools.svg" height="32" align="absmiddle" alt=""> <strong>claude-tools</strong></a> - Sync CLAUDE.md + allowlist + context refresh</summary>

```bash
# Claude Code
claude plugin install claude-tools@claude-settings
# Codex
codex plugin add claude-tools@claude-settings
```

Commands for syncing CLAUDE.md and permissions allowlist from repository, plus context refresh for long conversations.

**Commands:**

- [`/load-claude-md`](./plugins/claude-tools/commands/load-claude-md.md) - Refresh context with CLAUDE.md instructions
- [`/sync-claude-md`](./plugins/claude-tools/commands/sync-claude-md.md) - Sync CLAUDE.md from GitHub
- [`/sync-allowlist`](./plugins/claude-tools/commands/sync-allowlist.md) - Sync permissions allowlist

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/anthropic-essentials/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/0950f5fbb332c602/keycaps/anthropic-essentials.svg" height="32" align="absmiddle" alt=""> <strong>anthropic-essentials</strong></a> - Feature dev, CLAUDE.md management, skill creation</summary>

```bash
# Claude Code
claude plugin install anthropic-essentials@claude-settings
```

Best-of bundle from [anthropics/claude-plugins-official](https://github.com/anthropics/claude-plugins-official). Cherry-picks skills, agents, and commands from multiple upstream plugins.

**Skills:**

- `claude-md-improver` - Audit and improve CLAUDE.md files across a codebase
- `skill-creator` - Create, improve, and benchmark Agent Skills with eval testing

**Agents:**

- `code-architect` - Architecture design from codebase patterns
- `code-explorer` - Deep codebase exploration and analysis
- `code-reviewer` - Code quality and review

**Commands:**

- `/feature-dev` - Guided feature development workflow
- `/revise-claude-md` - Capture session learnings into CLAUDE.md

**Hooks:**

- `Stop` (prompt) - Suggest CLAUDE.md updates after significant code changes
- `SessionEnd` (prompt) - Remind to capture learnings when session ends

</details>

<details>
<summary><a href="https://claudesettings.com/plugins/anthropic-plugin-dev/"><img src="https://cdn.akyonlabs.com/claude-codex-settings/static/8298d78ed1d24cbe/keycaps/anthropic-plugin-dev.svg" height="32" align="absmiddle" alt=""> <strong>anthropic-plugin-dev</strong></a> - Plugin development toolkit</summary>

```bash
# Claude Code
claude plugin install anthropic-plugin-dev@claude-settings
```

Actively maintained plugin development toolkit from [anthropics/claude-plugins-official](https://github.com/anthropics/claude-plugins-official/tree/main/plugins/plugin-dev). 7 skills, 3 agents, and guided plugin creation.

**Skills:** hook-development, mcp-integration, plugin-structure, plugin-settings, command-development, agent-development, skill-development

**Agents:** agent-creator, plugin-validator, skill-reviewer

**Commands:** `/create-plugin` - Guided plugin workflow

</details>

## Configuration

<details>
<summary><strong>Claude Code</strong></summary>

Configuration in [`.claude/settings.json`](./.claude/settings.json):

- **Model**: Opus 5.6 with medium effort, always-on thinking, and ultracode (multi-agent workflows)
- **Environment**: bash working directory, telemetry disabled, MCP output limits
- **Permissions**: bash commands, git operations, MCP tools
- **Auto mode**: `auto` permission mode with a custom `autoMode` classifier block in [`.claude/settings.json`](./.claude/settings.json) - see the [auto mode config reference](https://code.claude.com/docs/en/auto-mode-config) for what each rule section does, and run `claude auto-mode defaults` to print the current built-in block and allow rules
- **Plugins**: `codex-advisor` is enabled in both Claude Code and Codex. Both leave `intelligent-compact` turned off. `fable-advisor` stays enabled only in Codex

</details>

<details>
<summary><strong>Z.ai GLM-5.3 (1M context)</strong></summary>

Configuration in [`.claude/settings-zai.json`](./.claude/settings-zai.json) using [Z.ai GLM models via Anthropic-compatible API](https://docs.z.ai/devpack/tool/claude):

- **Main model**: GLM-5.3 with 1M context (dialogue, planning, coding, complex reasoning)
- **Fast model**: GLM-5.3-Flash (file search, syntax checking)
- **Cost savings**: much cheaper than frontier Claude models
- **API key**: Get from [z.ai/model-api](https://z.ai/model-api)

For Codex CLI, see the recipe at [`.codex/config-zai.toml`](./.codex/config-zai.toml). Z.ai serves a Responses endpoint at `/api/v1`, so no local proxy is needed.

</details>

<details>
<summary><strong>Kimi K3 (Fable5-level accuracy)</strong></summary>

Run Claude Code with [Kimi K3](https://www.kimi.com/blog/kimi-k3) via Anthropic-compatible API - [source](https://platform.moonshot.ai/docs/guide/claude-code-kimi):

- **Model**: `kimi-k3[1m]` - native vision, thinking mode, 1M context
- **Fast models**: `kimi-k2.7-code` (sonnet), `kimi-k2.6` (haiku) - cheaper 256K tiers
- **API key**: Get from [platform.moonshot.ai](https://platform.moonshot.ai)

```bash
export ANTHROPIC_BASE_URL=https://api.moonshot.ai/anthropic
export ANTHROPIC_AUTH_TOKEN="your-moonshot-api-key"
export ANTHROPIC_MODEL="kimi-k3[1m]"
export ANTHROPIC_DEFAULT_OPUS_MODEL="kimi-k3[1m]"
export ANTHROPIC_DEFAULT_SONNET_MODEL="kimi-k2.7-code"
export ANTHROPIC_DEFAULT_HAIKU_MODEL="kimi-k2.6"
export ANTHROPIC_DEFAULT_FABLE_MODEL="kimi-k3[1m]"
export CLAUDE_CODE_SUBAGENT_MODEL="kimi-k3[1m]"
export ENABLE_TOOL_SEARCH=false
```

Or use the settings file: [`.claude/settings-kimi.json`](./.claude/settings-kimi.json)

For Codex CLI, use Kimi K3 through the local Responses proxy in [`.codex/config-kimi.toml`](./.codex/config-kimi.toml). The recipe uses Kimi Code model ID `k3`. Use `k3-256k` in both the proxy command and config when 256K context is enough.

</details>

<details>
<summary><strong>MiniMax M3 (1M context)</strong></summary>

Run Claude Code with [MiniMax M3](https://www.minimax.io) via Anthropic-compatible API - [source](https://api.minimax.io/anthropic):

- **Model**: `MiniMax-M3[1m]` - 1M context window (512K guaranteed minimum, `[1m]` unlocks the full window)
- **Fast model**: `MiniMax-M2.7-highspeed` - high-throughput variant
- **API key**: Get from [minimax.io](https://www.minimax.io)

```bash
export ANTHROPIC_BASE_URL=https://api.minimax.io/anthropic
export ANTHROPIC_AUTH_TOKEN="your-minimax-api-key"
export ANTHROPIC_MODEL=MiniMax-M3[1m]
export ANTHROPIC_DEFAULT_OPUS_MODEL=MiniMax-M3[1m]
export ANTHROPIC_DEFAULT_SONNET_MODEL=MiniMax-M3[1m]
export ANTHROPIC_DEFAULT_HAIKU_MODEL=MiniMax-M2.7-highspeed
export CLAUDE_CODE_AUTO_COMPACT_WINDOW=400000
export ENABLE_TOOL_SEARCH=false
```

Or use the settings file: [`.claude/settings-minimax.json`](./.claude/settings-minimax.json)

For Codex CLI, see the recipe at [`.codex/config-minimax.toml`](./.codex/config-minimax.toml). Note that Codex requires a local Responses API proxy since MiniMax only exposes chat completions.

</details>

<details>
<summary><strong>OpenAI Codex</strong></summary>

Configuration in [`~/.codex/config.toml`](./.codex/config.toml):

- **Model**: `gpt-6.3-astra` with `model_reasoning_effort` set to "medium"
- **Sandbox**: `workspace-write` with network access enabled
- **Auto mode**: the "Approve for me" option under `/approvals`, set by `approvals_reviewer = "auto_review"`. A reviewer subagent judges each escalation against the `[auto_review] policy` block in [`.codex/config.toml`](./.codex/config.toml) instead of stopping to ask you, so it trades tokens for far fewer prompts. The policy mirrors the `autoMode` block in [`.claude/settings.json`](./.claude/settings.json)
- **Plugins**: a curated set enabled from this marketplace (`simplify`, `github-dev`, `python-skills`, and more)

</details>

<details>
<summary><strong>Antigravity CLI</strong></summary>

Configuration in [`.gemini/config/config.json`](./.gemini/config/config.json) and [`.gemini/antigravity-cli/settings.json`](./.gemini/antigravity-cli/settings.json):

- **Model**: Orchestrator (Neon) by default
- **Mode & Sandbox**: `auto` mode with `proceed-in-sandbox`, terminal sandbox enabled, always-on alt-screen rendering, and desktop notifications
- **Permissions**: allow rules for selected Git, GitHub CLI, search and developer commands, trusted URLs, and reads of `~/.local/bin` and installed plugin skills, plus `deny` rules blocking force pushes and `git rebase`
- **Plugins**: curated Antigravity-compatible plugin set enabled in `.gemini/config/config.json` (`agent-browser`, `apple-app-skills`, `code-review`, `codex-advisor`, `compliance`, `fable-advisor`, `frontend-design-skills`, `github-dev`, `google-telemetry`, `heroui-skills`, `humanize`, `modern-web-guidance`, `onepassword-skills`, `openai-office-skills`, `python-skills`, `qa`, `remote-mcp-skills`, `reusable-app-components`, `seo-skills`, `simplify`, `swift-skills`, `typescript-skills`, `ultralytics-dev`, `zendriver`)
- **Sync**: run `uv run .github/scripts/antigravity.py sync` to install the enabled plugins and merge settings into `~/.gemini` while keeping local plugins, your selected model and `trustedWorkspaces`

</details>

<details>
<summary><strong>VSCode</strong></summary>

Settings in [`.vscode/settings.json`](./.vscode/settings.json):

- **GitHub Copilot**: Custom instructions for automated commit messages and PR descriptions
- **Python**: Ruff formatting with auto-save and format-on-save enabled
- **Terminal**: Cross-platform compatibility configurations
- **Thinking display**: point `claudeCode.claudeProcessWrapper` at a small wrapper that forces `--thinking-display summarized`, so thinking tokens still show in the extension (works around 2.1.111+ dropping the flag)

<details>
<summary><code>~/.local/bin/claude-wrapper</code> (chmod +x)</summary>

```bash
#!/bin/bash
# Workaround for VS Code Claude Code extension 2.1.111+ not passing
# --thinking-display to the binary on Opus 4.7 (API default changed
# to "omitted", so thinking blocks arrive empty).
exec "$@" --thinking-display summarized
```

</details>

</details>

## TODO

**Visual demos:**

- [ ] Add before/after comparison slider images or GIFs for each plugin showing the value visually

**Zero-MCP goal:**

- [ ] Replace MCP-based plugins with CLI alternatives where possible (mongodb, tavily, gcloud, azure)

**New plugins/skills:**

- [x] Payments: [Stripe](https://stripe.com) best practices, [Polar](https://polar.sh) billing and local dev
- [ ] Payments: [Paddle](https://www.paddle.com) billing and checkout skills
- [x] Deployment: [Cloudflare](https://www.cloudflare.com) platform skill
- [x] Deployment: [Hetzner Cloud](https://www.hetzner.com/cloud) CLI skill
- [x] Deployment: [Dokploy](https://github.com/Dokploy/dokploy) deployment skill
- [x] Frontend design: product UI, testing, writing and json-render skills (bundled as `frontend-design-skills`)
- [ ] Frontend: [TanStack](https://tanstack.com) (Router, Query, Table, Form)
- [x] Real-time: [LiveKit](https://livekit.io) voice/video agent skill
- [x] Documents: Google Docs, PPTX, DOCX, Excel from OpenAI (bundled as `openai-office-skills`)
- [ ] Auth: Clerk, Firebase patterns
- [ ] Fullstack: FastAPI, NodeJS backends, Tailwind CSS v4, [shadcn/ui](https://github.com/shadcn-ui/ui), Sentry monitoring, [Web Vitals](https://nextjs.org/docs/app/api-reference/functions/use-report-web-vitals)

**Static website:**

- [x] Publish `agentplugins.net` as a plugin catalog site with search, category filtering, per-tool install snippets, and GitHub Pages hosting
- [x] SEO: Vercel's suggested SEO guidelines

## References

[![Mentioned in Awesome Claude Code](https://awesome.re/mentioned-badge-flat.svg)](https://github.com/hesreallyhim/awesome-claude-code)
[![Context7 MCP](https://img.shields.io/badge/Context7%20MCP-Indexed-blue)](https://context7.com/fcakyon/claude-codex-settings)
[![llms.txt](https://img.shields.io/badge/llms.txt-✓-brightgreen)](https://context7.com/fcakyon/claude-codex-settings/llms.txt)

- [Claude Code](https://github.com/anthropics/claude-code) - Official CLI for Claude
- [Claude Code Plugins](https://code.claude.com/docs/en/plugins-reference) - Plugin format reference
- [Anthropic Skills](https://github.com/anthropics/skills) - Official skill examples
- [OpenAI Codex](https://github.com/openai/codex) - Official CLI for Codex
- [Codex Plugins](https://developers.openai.com/plugins/build/plugins) - Plugin format reference
- [Antigravity CLI](https://antigravity.google/docs/getting-started) - Official CLI for Antigravity
- [Antigravity Plugins](https://antigravity.google/docs/plugins) - Plugin format reference
- [Grok Build Plugins](https://cursor.com/docs/reference/plugins) - Plugin format reference
- [AGENTS.md](https://agents.md/) - Cross-tool agent specification
- [Agent Skills](https://agentskills.io/) - Open format for giving agents new capabilities

## Thank you for the support!

[![Star History Chart](https://api.star-history.com/chart?repos=fcakyon/claude-codex-settings&type=date&legend=top-left&sealed_token=XUyolbkBvYr4r7i8K4yp7jzmFirpgK9P7VrIyfc0zXE5Lcwa5nRzf05tsD04MmQnagSYiVhl0k8nnC8itdsne9RObHgzNpCsQUaChDLQhWYZ91aNHYgHmMofaa_ErKs0SST2uheeqNPROwHsU_LdEvIYHyYbVL9YZYg5aRfVHM0oZZ4DKWSlgwaRsQ3b)](https://www.star-history.com/?repos=fcakyon%2Fclaude-codex-settings&type=date&legend=top-left)

<h3 align="center">Contributors</h3>

<p align="center">
    <a href="https://github.com/fcakyon/claude-codex-settings/graphs/contributors">
      <img src="https://contrib.rocks/image?repo=fcakyon/claude-codex-settings" />
    </a>
</p>
