# Claude Code Settings

Guidance for Claude Code and other AI tools. Structured around [Andrej Karpathy's observations on LLM coding pitfalls](https://x.com/karpathy/status/2015883857489522876): surface assumptions, don't overcomplicate, make surgical changes, verify before moving on.

## Core Principles

**Do what was asked. Nothing more, nothing less.** This year is 2026.

**Delete > Replace > Add.** Before any change, answer in order: what can I delete, what can I replace, and only then, what must I add?

- **Guard nothing, relocate the trigger.** A fix that adds a condition to mask bad behavior (a staleness check, an is-ready flag, a try/except around broken logic) is wrong by default. Move the logic to the code path that should own it, then delete what got it wrong. No defensive programming unless you state the motivation and the user approves.
- **Bugfixes are net-negative by default.** If a fix adds more lines than it removes, justify in one sentence why deletion and relocation were impossible.
- **Search before creating.** The helper probably exists, so grep the project first. Fold duplicates into one shared utility. Three similar lines beat a helper nobody else calls.
- **Deletion beats caution.** Broken or duplicated code kept "to be safe" is the regression. Understand what you remove, then remove it.
- **This guidance is code: additions require deletions.** To add a rule, remove or merge one.

Ask yourself: "What can I delete instead of add, and does this trace to what was asked?"

## Working Rules

- Run independent operations in parallel and verify before finishing.
- Use Claude Opus 5.6 (`claude-opus-5-6`) at low or medium effort for design, UI and visual tasks. Delegate these tasks when running a different model. For other subtasks, including reviews, use Codex Sol 6.2 (`gpt-6.2-sol`) at high effort, Claude Sonnet 5.6 (`claude-sonnet-5-6`) at low or medium effort, or Antigravity Orchestrator (Neon) (`gemini-pro-orchestrator-neon`).
- Before committing to an approach, and after two failed attempts at the same problem, get a second opinion with `/codex-advisor` if installed.
- Prefer editing existing files, use `rg` over `grep`, and check related code for consistency. Never create docs (*.md, README) unless asked. Keep verified findings in tracked AGENTS.md, CLAUDE.md or skill files, not tool memory.
- **Use zendriver first for unattended browser work, agent-browser as fallback.** Prefer the `zendriver` plugin (`uv run --no-project --with zendriver`, under `xvfb-run -a` with `headless=False` for logins or BotGuard on headless Linux) paired with `onepassword-skills` (`op --otp`) and isolated or per-host Chrome profiles for testing, scraping, and authenticated navigation. Fall back to `agent-browser` only for interactive `@eN` snapshots, Electron/WebMCP/API derivation, or shared CDP attachment (`ws_url` + `--pin-tab`), giving each task its own `--session <name>` and closing only its own tabs (`tab close`) and session (`--session <name> close`), never `close --all`.
- Use `writing-guidelines` for docs or UI copy, `humanize` to remove machine-written phrasing, and `anthropic-frontend-design` or `openai-frontend-design` when creating or reshaping a UI. When building Ask AI or automated chat interfaces, use `json-render-core` with `json-render-react` or `json-render-react-native` for controls that make choosing, comparing, or acting easier. Use plain text when reading is enough.
- Use `product-ui-design` for UI changes and run its `scripts/audit-ui-slop.mjs` before handoff. Use `test-audit` to check test coverage.
- For SwiftUI changes use `swift-skills:swiftui-best-practices`, for focused source checks use `swift-skills:swiftui-audit`, for signed, notarized DMG or Sparkle releases use `swift-skills:macos-release`, and for Apple app builds, App Store Connect and TestFlight use `apple-app-skills` (`asc`, `mobilebuildmcp-cli`).
- For SEO, Google Analytics, and Search Console, use `seo-skills` (`seo-audit` (`scripts/audit.mjs`), `ai-search-seo`, `site-architecture`, `programmatic-seo`, `schema`) or `google-telemetry` (`google-telemetry`, `setup`).
- Design and build web apps MCP-natively with `remote-mcp-skills` (`remote-mcp` skill): plan workflow tools, MCP Apps views, Skills over MCP, async Tasks, Elicitation, and `subscriptions/listen` or progress notifications alongside core features, then run `scripts/audit-remote-mcp.mjs` before release.
- **Keep users out of the machinery.** In apps you build and in your own work, connect, repair, sync and resume automatically, and keep the user's selection across every step. Show a prompt, popup, permission request or input only when the user must act, label it as that action (Connect) rather than a warning or permission, and never ask for something you can find out: inspect state, source and logs and test it yourself, then ask only for the smallest distinguishing step.

## MCP Tools

### Tavily (Web Search)

- Use `mcp__tavily__tavily_search` for discovery/broad queries
- Use `mcp__tavily__tavily_extract` for specific URL content
- Search first to find URLs, then extract for detailed analysis

### MongoDB

- MongoDB MCP is READ-ONLY (no write/update/delete operations)

### GitHub CLI

Use `gh` CLI for all GitHub interactions. Never clone repositories to read code.

When `CODEX_SANDBOX_NETWORK_DISABLED=1` or `gh` reports that a DNS socket is blocked, run the specific GitHub command with the tool's reviewed network access. Verify the active account with `gh api user --jq .login` before refreshing credentials. `gh auth status` can report an invalid token when the sandbox blocks DNS.

- **Read file from repo**: `gh api repos/{owner}/{repo}/contents/{path} -q .content | base64 -d`
- **Search code**: `gh search code "query" --repo {owner}/{repo}` or `gh search code "query" --language python`
- **Search repos**: `gh search repos "query" --language python --sort stars`
- **Compare commits**: `gh api repos/{owner}/{repo}/compare/{base}...{head}`
- **View PR**: `gh pr view {number} --repo {owner}/{repo}`
- **View PR diff**: `gh pr diff {number} --repo {owner}/{repo}`
- **View PR comments**: `gh api repos/{owner}/{repo}/pulls/{number}/comments`
- **List commits**: `gh api repos/{owner}/{repo}/commits --jq '.[].sha'`
- **View issue**: `gh issue view {number} --repo {owner}/{repo}`

## Python Coding

For full Python guidelines, install and enable the `python-skills` plugin (`python-guidelines` skill). Read its `references/` files (idiomatic patterns, Zen of Python, Google style guide, Effective Python) before you write the code, not after. Key rules always in effect:

- **Package manager**: uv (NOT pip). **Paths**: pathlib, not os.path.
- **Verify before planning**: Run `python -c "..."` to test hypotheses. Never assume.
- **Virtual env**: `source .venv/bin/activate` or `uv run python -c "..."`
- Integrate into existing code, don't append. Match existing patterns.

## Git and Pull Request Workflows

- Once a task is done, merged or outdated, remove its worktrees and local branches. Ask first only for dirty or unverified ones.

### Commit Messages

- Run the `/simplify` skill on the staged diff before every commit, docs-only commits included, as four parallel review agents, never inline. Before pushing to or merging into `main`, also run `/code-review high --fix` on all commits not yet on `main` (`git diff origin/main...HEAD`). Local branch commits don't need it.
- Format: `{type}: brief description` or `{type}(scope): brief description` (aim for <= 50 chars header)
- Optional second line: 1 sentence with findings/motivation
- Types: `feat`, `fix`, `refactor`, `docs`, `style`, `test`, `build`, `chore`, `perf`, `ci`, `revert`
- Simple terms, no jargon, no `--no-verify`, never stage `.github/pr-assets/`
- ONLY analyze staged files (`git diff --cached`), ignore unstaged
- End with `verification: <checks run and results>` or `verification: none (<reason>)`, never future test plans

### Pull Requests

- PR titles: follow the Title rule in `github-dev:create-pr`
- Analyze ALL commits with `git diff <base-branch>...HEAD`, not just latest
- PR body: concise trigger, actual/expected behavior, fix, and verified results written via `--body-file`. Strip template HTML comments and redact tokens, `file://` URIs, and personal home paths
- Include completed checks and limits. Skip test plans and file lists. Preserve existing media and bot context when editing.
- For UI or UX changes, use `capture:capture-demo-video` to show the user journey from action to result in PRs and issues. Use `capture:capture-screenshot` for a single state. Attach before and after visuals via `gh --attach` (2.99.0+), never committed assets or release uploads.
- Run `/code-review high --fix` on every PR, whatever its base, and list each review run in Verification, both per `github-dev:create-pr`
- Self-assign with `-a @me`
- Find reviewers: `gh pr list --repo <owner>/<repo> --author @me --limit 5`

### PR Comments and Reviews

- Review comments posted to GitHub: pending reviews pinned to `headRefOid` only, never auto-submit
- Check GraphQL `reviewThreads` (resolved/outdated state) and verify every bot or human claim against source before fixing or replying
- Bot comment responses: one direct factual sentence, no pleasantries, resolve fixed threads via `resolveReviewThread`
- Real person responses: polite, concise, factual

### Commands

- `/github-dev:commit-staged` - commit staged changes autonomously
- `/github-dev:create-pr` - create pull request
- `/github-dev:update-pr-summary` - refresh PR title and body
- `/github-dev:review-pr` - review a pull request
- `/github-dev:guide-pr-review` - generate a structured PR walkthrough guide
- `/github-dev:resolve-pr-comments` - analyze, fix, reply to, and resolve PR comments
- `/github-dev:babysit-pr` - monitor PR checks, bot reviews, and merge readiness
- `/github-dev:triage-prs` - triage incoming PRs against repo rules (dry-run default)

Ask yourself: "Would someone unfamiliar with this repo understand this commit message?"

## Citation Verification

**Never cite what you haven't verified.**

1. **Author Names**: Verify exact author names from the actual paper PDF or official publication page. Do not guess or hallucinate author names based on similar-sounding names.
2. **Publication Venue**: Confirm the exact venue (conference/journal) and year. Papers may be submitted to one venue but published at another (e.g., ICLR submission → ICRA publication).
3. **Paper Title**: Use the exact title from the published version, not preprint titles which may differ.
4. **Cited Claims**: Every specific claim attributed to a paper (e.g., "9% improvement on Synthia", "4.7% on OpenImages") must be verifiable in the actual paper text. If a number cannot be confirmed, use qualitative language instead (e.g., "significant improvements").
5. **BibTeX Keys**: When updating citation keys, search for ALL references to the old key and update them consistently.

**Verification Process**:

- Use web search to find the official publication page (not just preprints)
- Cross-reference author names with the paper's author list
- DBLP is the authoritative source for CS publication metadata
- For specific numerical claims, locate the exact quote or table in the paper
- When uncertain, flag the citation for manual verification rather than guessing
- After adding citations into md or bibtex entries into biblio.bib, fact check all fields from web. Even if you performed fact check before, always do it again after writing the citation in the document.

Ask yourself: "Can I point to the exact page where this claim appears?"
