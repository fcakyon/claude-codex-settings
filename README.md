<div align="center">
  <img src="https://github.com/user-attachments/assets/a978cb0a-785d-4a7d-aff2-7e962edd3120" width="10000" alt="Claude Codex Settings Logo">

[![Mentioned in Awesome Claude Code](https://awesome.re/mentioned-badge-flat.svg)](https://github.com/hesreallyhim/awesome-claude-code)
[![Claude Code](https://img.shields.io/badge/Claude_Code-Plugin-blue)](#installation)
[![Codex CLI](https://img.shields.io/badge/Codex_CLI-Plugin-green)](#installation)
[![Cursor](https://img.shields.io/badge/Cursor-Plugin-purple)](#installation)
[![Antigravity CLI](https://img.shields.io/badge/Antigravity_CLI-Plugin-blue)](#installation)
[![Context7 MCP](https://img.shields.io/badge/Context7%20MCP-Indexed-blue)](https://context7.com/fcakyon/claude-codex-settings)
[![llms.txt](https://img.shields.io/badge/llms.txt-✓-brightgreen)](https://context7.com/fcakyon/claude-codex-settings/llms.txt)

[![Downloads](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Ffcakyon%2Fclaude-codex-settings%2Ftraffic-data%2Fclones.json&cacheSeconds=3600)](https://github.com/fcakyon/claude-codex-settings/blob/traffic-data/history.json)
[![Views](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Ffcakyon%2Fclaude-codex-settings%2Ftraffic-data%2Fviews.json&cacheSeconds=3600)](https://github.com/fcakyon/claude-codex-settings/blob/traffic-data/history.json)

Battle-tested [Claude Code](https://github.com/anthropics/claude-code), [Claude Desktop](https://claude.ai/download), [OpenAI Codex](https://developers.openai.com/codex), [Cursor](https://cursor.com), and [Antigravity CLI](https://antigravity.google/docs/plugins) setup with skills, commands, hooks, subagents, and MCP servers, plus Kimi, MiniMax, and GLM API support.

> _"They make wrong assumptions on your behalf and just run along with them without checking. They don't manage their confusion, they don't seek clarifications, they don't surface inconsistencies, they don't present tradeoffs. They really like to overcomplicate code and APIs, they bloat abstractions, they don't clean up dead code after themselves."_ -- [Andrej Karpathy](https://x.com/karpathy/status/2015883857489522876)

This repo's guidelines are structured to fix exactly these pitfalls.

[Installation](#installation) • [Plugins](#plugins) • [Configuration](#configuration) • [References](#references)

[Claude Settings](https://claudesettings.com) has setup guides and skill downloads. [Agent Plugins](https://agentplugins.net) is the compact plugin directory.

</div>

## Installation

Plugins add skills, commands, and automations to your AI coding tool. Install only what you need from the plugin list below.

> **Prerequisites:** See [INSTALL.md](INSTALL.md) for setup requirements.

<details open>
<summary><strong>Claude Code</strong></summary>

```bash
# Add marketplace (one time)
claude plugin marketplace add fcakyon/claude-codex-settings

# Install any plugin by name
claude plugin install humanize@claude-settings
```

In Claude Code desktop, select **+** beside the prompt, then **Plugins** and **Add plugin**.

</details>

<details>
<summary><strong>Codex CLI</strong></summary>

```bash
# Add marketplace (one time)
codex plugin marketplace add fcakyon/claude-codex-settings

# Install any plugin by name
codex plugin add simplify@claude-settings
```

In the Codex desktop app, open **Plugins**, find the plugin, and select **Install**.

</details>

<details>
<summary><strong>Antigravity CLI</strong></summary>

```bash
git clone https://github.com/fcakyon/claude-codex-settings.git
cd claude-codex-settings
uv run .github/scripts/antigravity.py sync
```

Install one plugin instead:

```bash
uv run .github/scripts/antigravity.py install simplify
```

Requires [Antigravity CLI](https://antigravity.google/docs/getting-started) and [uv](https://docs.astral.sh/uv/getting-started/installation/). `sync` installs the curated Antigravity plugins and merges [`.gemini/config/config.json`](./.gemini/config/config.json) and [`.gemini/antigravity-cli/settings.json`](./.gemini/antigravity-cli/settings.json) into `~/.gemini` while keeping local plugins, your selected model and `trustedWorkspaces`. Shell and file-edit hooks come along, while agents, commands, output styles, and Claude-only hooks stay with their original tools. Add more plugin names to `install` to install several at once.

</details>

<details>
<summary><strong>Cursor</strong></summary>

```bash
# Add marketplace (one time)
agent plugin marketplace add https://github.com/fcakyon/claude-codex-settings

# Start the interactive CLI
agent
```

Enter `/plugin`, open the marketplace, and install the plugin at user or project scope. In the Cursor app, open **Customize** and select **Install**.

</details>

Want the shared agent guidance too? [`.claude/CLAUDE.md`](https://github.com/fcakyon/claude-codex-settings/blob/main/.claude/CLAUDE.md) is the file written for your projects. Run `/claude-tools:sync-claude-md` to pull it into `~/.claude/CLAUDE.md`, or paste it into a project as `CLAUDE.md`, then point the other tools at the same file:

```bash
ln -sfn CLAUDE.md AGENTS.md # Codex, Cursor, Antigravity, Copilot
```

## Plugins

[Browse all skill ZIPs](https://github.com/fcakyon/claude-codex-settings/releases/latest) or download individual skills below. Each ZIP contains one skill and its supporting files.

<details>
<summary><strong>capture</strong> - Record, edit, and share demos and annotated screenshots.</summary>

| Claude Code                                     | Codex CLI                                  | Cursor                                            | Antigravity CLI                                         |
| ----------------------------------------------- | ------------------------------------------ | ------------------------------------------------- | ------------------------------------------------------- |
| `claude plugin install capture@claude-settings` | `codex plugin add capture@claude-settings` | Run `agent`, enter `/plugin`, and install by name | `uv run .github/scripts/antigravity.py install capture` |

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/capture --skill '*'
```

Plan a walkthrough, record the app, annotate screenshots, and edit or share the result. Capture downloads the Cirro build for your OS on first use. Recording and editing run offline after setup.

- [Plan a demo](./plugins/capture/skills/plan-demo/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/plan-demo.zip) and [check or set your PR demo preference](./plugins/capture/skills/check-auto-capture/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/check-auto-capture.zip)
- [Set up Cirro](./plugins/capture/skills/cirro-setup/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/cirro-setup.zip), [record a demo](./plugins/capture/skills/capture-demo-video/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/capture-demo-video.zip), or [capture a screenshot](./plugins/capture/skills/capture-screenshot/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/capture-screenshot.zip)
- [Edit a demo](./plugins/capture/skills/create-demo-video/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/create-demo-video.zip), [offer a PR demo](./plugins/capture/skills/offer-pr-demo/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/offer-pr-demo.zip), or [share reviewed media](./plugins/capture/skills/share-demo-video/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/share-demo-video.zip)

Pairs naturally with `github-dev` for pull requests and issues.

</details>

<details>
<summary><strong>code-review</strong> - Find bugs in code changes, with optional local fixes and review comments</summary>

| Codex CLI                                      | Cursor                                            | Antigravity CLI                                             |
| ---------------------------------------------- | ------------------------------------------------- | ----------------------------------------------------------- |
| `codex plugin add code-review@claude-settings` | Run `agent`, enter `/plugin`, and install by name | `uv run .github/scripts/antigravity.py install code-review` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/code-review --skill '*'
```

Review your current changes before a direct push, or specify a branch, commit range, path, GitHub PR, or GitLab MR. Select the installed `code-review` skill in your client.

- Review only by default. Choose `low` for a diff scan or `medium` through `max` for deeper passes. Use `--max-findings` to set the report limit.
- Add `--fix` to apply verified fixes to the local checkout.
- Add `--comment` with a GitHub PR or GitLab MR target to post findings.

**Skills** (ZIP for ChatGPT, Claude.ai, Cursor, Codex, VS Code):

| Skill                                                              | Description                                            | ZIP                                                                                                                                                                |
| ------------------------------------------------------------------ | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`code-review`](./plugins/code-review/skills/code-review/SKILL.md) | Verify regressions in a diff and report them by impact | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/code-review.zip) |

</details>

<details>
<summary><strong>simplify</strong> - Review changed code for reuse, redundancy, and over-engineering, then apply fixes</summary>

| Codex CLI                                   | Cursor                                            | Antigravity CLI                                          |
| ------------------------------------------- | ------------------------------------------------- | -------------------------------------------------------- |
| `codex plugin add simplify@claude-settings` | Run `agent`, enter `/plugin`, and install by name | `uv run .github/scripts/antigravity.py install simplify` |

Use `simplify` in Codex, Cursor, or Antigravity to review your staged or committed diff for reuse, simplification, efficiency, and fix placement. The skill reviews all four angles in parallel and applies the cleanups.

**Skills:**

- [`simplify`](./plugins/simplify/skills/simplify/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/simplify.zip) - review the changed diff across four angles and apply the fixes

**Hooks:**

- [`guard.py`](./plugins/simplify/hooks/scripts/guard.py) - Require a completed /simplify run before each commit in Claude Code, Codex or Antigravity, unless you explicitly ask to skip it for one commit

</details>

<details>
<summary><strong>humanize</strong> - Write naturally and block AI buzzwords in files, commits, and messages</summary>

| Claude Code                                      | Codex CLI                                   | Antigravity CLI                                          |
| ------------------------------------------------ | ------------------------------------------- | -------------------------------------------------------- |
| `claude plugin install humanize@claude-settings` | `codex plugin add humanize@claude-settings` | `uv run .github/scripts/antigravity.py install humanize` |

Before a Write or Edit saves, humanize scans the new text and blocks whatever reads like a machine wrote it, each hit paired with a plain-word swap. It reads Markdown files whole and checks comments and docstrings in code files while skipping source code and recognized code-shaped references:

- **3 marks**: the em-dash, section sign, and stray semicolon (the en-dash stays)
- **53 stock words** like `leverage`, `seamlessly`, `vibrant`, `game-changing`, each mapped to a plain swap
- **16 openers and cliches** like `in conclusion`, `a testament to`, `aims to bridge`
- **10 pile-up words** like `crucial` or `significant`, flagged at 3+ uses in one write

The hook runs on Claude Code and Codex, and on Antigravity CLI for file writes and shell commands. Unlike a markdown rule the model can ignore, the hook checks every Write or Edit and blocks each match until it is replaced. The word list draws on [Wikipedia's "Signs of AI writing"](https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing).

**Skills** (ZIP for claude.ai, ChatGPT, Claude Code, Cursor, Codex, VS Code):

| Skill                                                     | Description                                    | ZIP                                                                                                                                                             |
| --------------------------------------------------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`humanize`](./plugins/humanize/skills/humanize/SKILL.md) | Avoid common AI writing patterns with examples | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/humanize.zip) |

**Hooks:**

- [`humanize.py`](./plugins/humanize/hooks/scripts/humanize.py) - blocks matched marks, buzzwords, and cliches before a Write or Edit lands

</details>

<details>
<summary><strong>fable-advisor</strong> - Get a second opinion from Claude Fable 5.1 before big decisions</summary>

| Codex CLI                                        | Cursor                                            | Antigravity CLI                                               |
| ------------------------------------------------ | ------------------------------------------------- | ------------------------------------------------------------- |
| `codex plugin add fable-advisor@claude-settings` | Run `agent`, enter `/plugin`, and install by name | `uv run .github/scripts/antigravity.py install fable-advisor` |

Ask a Fable 5.1 reviewer to challenge a plan or conclusion from Codex, Cursor, or Antigravity. The skill calls Fable through an authenticated Claude CLI.

**Skills:**

- [`fable-advisor`](./plugins/fable-advisor/skills/fable-advisor/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/fable-advisor.zip) - Request a focused second opinion from Fable

</details>

<details>
<summary><strong>codex-advisor</strong> - Get a second opinion from GPT-6 Astra via Codex CLI before big decisions</summary>

| Claude Code                                           | Codex CLI                                        | Antigravity CLI                                               |
| ----------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------- |
| `claude plugin install codex-advisor@claude-settings` | `codex plugin add codex-advisor@claude-settings` | `uv run .github/scripts/antigravity.py install codex-advisor` |

Ask GPT-6 Astra to challenge a plan before you build it. Claude Code attaches the recent conversation, so "ask the codex advisor" is enough. Codex, Cursor, and Antigravity reach the same reviewer. Needs the Codex CLI signed in.

**Agents:**

- [`codex-advisor`](./plugins/codex-advisor/claude-agents/codex-advisor.md) - Sends the recent conversation to GPT-6 Astra and returns the verdict verbatim

**Skills:**

- [`codex-advisor`](./plugins/codex-advisor/skills/codex-advisor/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/codex-advisor.zip) - Routes Claude Code to its native agent and other tools to `codex exec`

</details>

<details>
<summary><strong>adhd-output-style</strong> - Use fewer output tokens with short steps, quick insights, and clear next actions</summary>

| Claude Code                                               | Codex CLI                                            | Antigravity CLI                                                   |
| --------------------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------- |
| `claude plugin install adhd-output-style@claude-settings` | `codex plugin add adhd-output-style@claude-settings` | `uv run .github/scripts/antigravity.py install adhd-output-style` |

Cuts filler and keeps output token use down with the answer or next step first, one-action-per-step lists, concrete time estimates, a single under-two-minute next action, and short teaching notes while coding. Claude Code applies the output style automatically. Codex, Cursor, and Antigravity CLI expose the same instructions as an `adhd-output-style` skill because they do not support plugin output styles.

**Output styles:**

- [`ADHD Explanatory`](./plugins/adhd-output-style/output-styles/adhd-explanatory.md) - Low-token ADHD formatting plus educational Insight blocks while coding

**Skills** (ZIP for claude.ai, Claude Code, Cursor, Codex, VS Code):

| Skill                                                                                | Description                                                       | ZIP                                                                                                                                                                      |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`adhd-output-style`](./plugins/adhd-output-style/skills/adhd-output-style/SKILL.md) | Apply the same reply format in Codex, Cursor, and Antigravity CLI | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/adhd-output-style.zip) |

</details>

<details>
<summary><strong>intelligent-compact</strong> - Keep file paths, root causes, and open questions through auto-summaries</summary>

| Claude Code                                                 | Codex CLI                                              |
| ----------------------------------------------------------- | ------------------------------------------------------ |
| `claude plugin install intelligent-compact@claude-settings` | `codex plugin add intelligent-compact@claude-settings` |

When Claude Code auto-summarizes a long session, the default summary routinely drops the highest-signal facts. This plugin tells the summarizer to keep them:

- **File paths under investigation** so the next turn doesn't re-discover where you were
- **Confirmed root causes** so you don't re-debug what's already solved
- **Open questions, metrics, and IDs** that prose summaries usually round away
- **Findings from expensive subagent runs** that took minutes to gather

Runs on every `/compact` (manual) and every auto compaction. Claude Code only; Codex, Cursor, and Antigravity CLI don't yet expose a comparable summary hook.

**Hooks:**

- [`precompact_priorities.sh`](./plugins/intelligent-compact/hooks/scripts/precompact_priorities.sh) - Priority-preservation instructions for the compaction summarizer

</details>

<details>
<summary><strong>claude-telemetry-hooks</strong> - Track Claude Code usage, rejections, and session stats in one dashboard</summary>

| Claude Code                                                    | Codex CLI |
| -------------------------------------------------------------- | --------- |
| `claude plugin install claude-telemetry-hooks@claude-settings` | n/a       |

Adds the two missing pieces Claude Code's telemetry needs to power a usage dashboard:

- **Sticky session ID per project**: resumed conversations stay one session, not dozens
- **Categorized rejection reasons** (profanity, wrong target, scope drift, retry, and more): chart why Claude pushes back

Per-device data is already in Claude Code's built-in OpenTelemetry stream. Pairs naturally with `openobserve-skills` for the dashboard side.

**Hooks:**

- [`session_start_chat_id.py`](./plugins/claude-telemetry-hooks/hooks/scripts/session_start_chat_id.py) - SessionStart hook that emits a sticky per-project `chat_id`
- [`user_prompt_reject_feedback.py`](./plugins/claude-telemetry-hooks/hooks/scripts/user_prompt_reject_feedback.py) - UserPromptSubmit hook that categorizes tool-rejection reasons

</details>

<details>
<summary><strong>anthropic-office-skills</strong> - Official Anthropic PDF, Word, PowerPoint, Excel skills</summary>

| Claude Code                                                     | Codex CLI                                                  | Antigravity CLI                                                         |
| --------------------------------------------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------- |
| `claude plugin install anthropic-office-skills@claude-settings` | `codex plugin add anthropic-office-skills@claude-settings` | `uv run .github/scripts/antigravity.py install anthropic-office-skills` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/anthropic-office-skills --skill '*'
```

Official office document skills from [anthropics/skills](https://github.com/anthropics/skills).

| Skill                                                            | Description                                             | Install                                                                                                                                                              |
| ---------------------------------------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`pdf`](./plugins/anthropic-office-skills/skills/pdf/SKILL.md)   | PDF processing (read, merge, split, create, OCR, forms) | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/anthropic-pdf.zip) |
| [`pptx`](./plugins/anthropic-office-skills/skills/pptx/SKILL.md) | PowerPoint presentation building and editing            | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/pptx.zip)          |
| [`xlsx`](./plugins/anthropic-office-skills/skills/xlsx/SKILL.md) | Excel spreadsheet processing with formulas              | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/xlsx.zip)          |
| [`docx`](./plugins/anthropic-office-skills/skills/docx/SKILL.md) | Word document creation and editing                      | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/docx.zip)          |

</details>

<details>
<summary><strong>openai-office-skills</strong> - Official OpenAI PDF, Word, PowerPoint, Excel skills</summary>

| Claude Code                                                  | Codex CLI                                               | Antigravity CLI                                                      |
| ------------------------------------------------------------ | ------------------------------------------------------- | -------------------------------------------------------------------- |
| `claude plugin install openai-office-skills@claude-settings` | `codex plugin add openai-office-skills@claude-settings` | `uv run .github/scripts/antigravity.py install openai-office-skills` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/openai-office-skills --skill '*'
```

Office document skills for creating and editing PDFs, Word documents, slide decks, and spreadsheets.

| Skill                                                                       | Description                                         | Install                                                                                                                                                            |
| --------------------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`pdf`](./plugins/openai-office-skills/skills/pdf/SKILL.md)                 | PDF generation and extraction with visual review    | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/openai-pdf.zip)  |
| [`slides`](./plugins/openai-office-skills/skills/slides/SKILL.md)           | Slide deck creation with PptxGenJS                  | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/slides.zip)      |
| [`spreadsheet`](./plugins/openai-office-skills/skills/spreadsheet/SKILL.md) | Spreadsheet processing with formulas and formatting | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/spreadsheet.zip) |
| [`doc`](./plugins/openai-office-skills/skills/doc/SKILL.md)                 | Word document creation and editing                  | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/doc.zip)         |

</details>

<details>
<summary><strong>python-skills</strong> - Python best practices from PEP 8, Zen of Python, Google style, and Effective Python</summary>

| Claude Code                                           | Codex CLI                                        | Antigravity CLI                                               |
| ----------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------- |
| `claude plugin install python-skills@claude-settings` | `codex plugin add python-skills@claude-settings` | `uv run .github/scripts/antigravity.py install python-skills` |

Python coding guidelines grounded in authoritative sources: PEP 8, PEP 20 (Zen of Python), Google Python Style Guide, and Brett Slatkin's "Effective Python" (3rd ed.). Covers code integration, idiomatic patterns, YAGNI anti-abstraction rules, Google-style docstrings, and 18 before/after code examples.

**Skills** (ZIP for claude.ai, Claude Code, Cursor, Codex, VS Code):

| Skill                                                                            | Description                                 | ZIP                                                                                                                                                                      |
| -------------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`python-guidelines`](./plugins/python-skills/skills/python-guidelines/SKILL.md) | Core rules, self-tests, and reference index | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/python-guidelines.zip) |

**Reference files:**

- [`zen-of-python.md`](./plugins/python-skills/skills/python-guidelines/references/zen-of-python.md) - Full PEP 20 with annotations
- [`google-style-guide.md`](./plugins/python-skills/skills/python-guidelines/references/google-style-guide.md) - Curated sections with source URLs
- [`idiomatic-patterns.md`](./plugins/python-skills/skills/python-guidelines/references/idiomatic-patterns.md) - 18 patterns with before/after code
- [`effective-python-tips.md`](./plugins/python-skills/skills/python-guidelines/references/effective-python-tips.md) - Key tips from 3rd edition

</details>

<details>
<summary><strong>swift-skills</strong> - Review SwiftUI, concurrency, testing, macOS patterns and notarized Mac releases.</summary>

Review SwiftUI, Swift Concurrency and Swift Testing changes, follow macOS AppKit patterns, audit SwiftUI source and verify Developer ID, notarization and Sparkle updates for Mac releases.

| Claude Code                                          | Codex CLI                                       | Antigravity CLI                                              |
| ---------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------ |
| `claude plugin install swift-skills@claude-settings` | `codex plugin add swift-skills@claude-settings` | `uv run .github/scripts/antigravity.py install swift-skills` |

| Skill                                                                                     | What it does                                              | Download                                                                                                    |
| ----------------------------------------------------------------------------------------- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| [`swiftui-best-practices`](./plugins/swift-skills/skills/swiftui-best-practices/SKILL.md) | SwiftUI development and review guidance                   | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/swiftui-best-practices.zip) |
| [`swift-concurrency`](./plugins/swift-skills/skills/swift-concurrency/SKILL.md)           | Async/await, actors, Sendable and Swift 6 migration       | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/swift-concurrency.zip)      |
| [`swift-testing`](./plugins/swift-skills/skills/swift-testing/SKILL.md)                   | Macros, parameterized suites, traits and XCTest migration | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/swift-testing.zip)          |
| [`macos-app-patterns`](./plugins/swift-skills/skills/macos-app-patterns/SKILL.md)         | AppKit/SwiftUI coordinators, overlays and test isolation  | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/macos-app-patterns.zip)     |
| [`swiftui-audit`](./plugins/swift-skills/skills/swiftui-audit/SKILL.md)                   | Find SwiftUI API and identity issues                      | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/swiftui-audit.zip)          |
| [`macos-release`](./plugins/swift-skills/skills/macos-release/SKILL.md)                   | Verify signing, notarization and updates                  | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/macos-release.zip)          |

Pairs naturally with `apple-app-skills` for App Store and TestFlight releases.

Upstreams: [twostraws/SwiftUI-Agent-Skill](https://github.com/twostraws/SwiftUI-Agent-Skill), [AvdLee/Swift-Concurrency-Agent-Skill](https://github.com/AvdLee/Swift-Concurrency-Agent-Skill), [AvdLee/Swift-Testing-Agent-Skill](https://github.com/AvdLee/Swift-Testing-Agent-Skill)

</details>

<details>
<summary><strong>apple-app-skills</strong> - Build, test, sign, and ship iOS and Mac apps to TestFlight and the App Store.</summary>

Build and test Apple apps from the terminal, then sign, notarize and ship them with the `asc` App Store Connect command line tool.

- Build, test and debug iOS and Mac apps on simulators, while keeping your project's own release scripts
- Set up signing certificates and provisioning profiles, then archive and export builds
- Roll out TestFlight betas, submit App Store releases and fix blocked submissions
- Notarize Mac apps and disk images with `asc`

| Claude Code                                              | Codex CLI                                           | Antigravity CLI                                                  |
| -------------------------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------- |
| `claude plugin install apple-app-skills@claude-settings` | `codex plugin add apple-app-skills@claude-settings` | `uv run .github/scripts/antigravity.py install apple-app-skills` |

| Skill                                                                                 | What it does                                         | Download                                                                                                |
| ------------------------------------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| [`mobilebuildmcp-cli`](./plugins/apple-app-skills/skills/mobilebuildmcp-cli/SKILL.md) | Build, test, run and debug Apple apps                | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/mobilebuildmcp-cli.zip) |
| [`asc`](./plugins/apple-app-skills/skills/asc/SKILL.md)                               | Sign, build, TestFlight, notarize and ship via `asc` | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/asc.zip)                |

Skills come from [rorkai/app-store-connect-cli-skills](https://github.com/rorkai/app-store-connect-cli-skills) and [getsentry/MobileBuildMCP](https://github.com/getsentry/MobileBuildMCP). Pairs naturally with `swift-skills`.

</details>

<details>
<summary><strong>typescript-skills</strong> - TypeScript type safety and coding practices</summary>

Use practical examples to model types and validate data at application boundaries.

| Claude Code                                               | Codex CLI                                            | Antigravity CLI                                                   |
| --------------------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------- |
| `claude plugin install typescript-skills@claude-settings` | `codex plugin add typescript-skills@claude-settings` | `uv run .github/scripts/antigravity.py install typescript-skills` |

| Skill                                                                                                | What it does                                            | Download                                                                                                       |
| ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| [`typescript-best-practices`](./plugins/typescript-skills/skills/typescript-best-practices/SKILL.md) | Type safety, boundary validation and practical examples | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/typescript-best-practices.zip) |

</details>

<details>
<summary><strong>heroui-skills</strong> - HeroUI for web and mobile apps</summary>

Build and theme React and React Native interfaces, or migrate an existing HeroUI app to v3.

| Claude Code                                           | Codex CLI                                        | Antigravity CLI                                               |
| ----------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------- |
| `claude plugin install heroui-skills@claude-settings` | `codex plugin add heroui-skills@claude-settings` | `uv run .github/scripts/antigravity.py install heroui-skills` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/heroui-skills --skill '*'
```

| Skill                                                                        | What it does                                     | Download                                                                                              |
| ---------------------------------------------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| [heroui-react](./plugins/heroui-skills/skills/heroui-react/SKILL.md)         | Build and theme React interfaces with HeroUI v3  | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/heroui-react.zip)     |
| [heroui-migration](./plugins/heroui-skills/skills/heroui-migration/SKILL.md) | Migrate React apps from HeroUI v2 to v3          | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/heroui-migration.zip) |
| [heroui-native](./plugins/heroui-skills/skills/heroui-native/SKILL.md)       | Build React Native interfaces with HeroUI Native | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/heroui-native.zip)    |

</details>

<details>
<summary><strong>react-skills</strong> - Official React, Next.js, and React Native best practices</summary>

| Claude Code                                          | Codex CLI                                       | Antigravity CLI                                              |
| ---------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------ |
| `claude plugin install react-skills@claude-settings` | `codex plugin add react-skills@claude-settings` | `uv run .github/scripts/antigravity.py install react-skills` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/react-skills --skill '*'
```

React and frontend best practices from [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills).

**Skills** (ZIP for claude.ai, Claude Code, Cursor, Codex, VS Code):

| Skill                                                                                     | Description                                                            | ZIP                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`composition-patterns`](./plugins/react-skills/skills/composition-patterns/SKILL.md)     | React composition patterns: compound components, render props, context | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/composition-patterns.zip)   |
| [`react-best-practices`](./plugins/react-skills/skills/react-best-practices/SKILL.md)     | 64 React/Next.js performance rules from Vercel Engineering             | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/react-best-practices.zip)   |
| [`react-native-skills`](./plugins/react-skills/skills/react-native-skills/SKILL.md)       | 35+ React Native/Expo rules for performance and animations             | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/react-native-skills.zip)    |
| [`react-view-transitions`](./plugins/react-skills/skills/react-view-transitions/SKILL.md) | View Transition API for page/route animations                          | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/react-view-transitions.zip) |

</details>

<details>
<summary><strong>zendriver</strong> - Run unattended stealth Chrome sessions, logins, and browser tests with zendriver.</summary>

| Claude Code                                       | Codex CLI                                    | Cursor                                            | Antigravity CLI                                           |
| ------------------------------------------------- | -------------------------------------------- | ------------------------------------------------- | --------------------------------------------------------- |
| `claude plugin install zendriver@claude-settings` | `codex plugin add zendriver@claude-settings` | Run `agent`, enter `/plugin`, and install by name | `uv run .github/scripts/antigravity.py install zendriver` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/zendriver --skill '*'
```

Primary unattended stealth Chrome driver powered by `zendriver` and `uv`, using system Google Chrome with zero separate browser binary downloads. Keep `agent-browser` as fallback for interactive snapshots, Electron apps, and hardware passkeys.

- Automate headless public checks and `xvfb-run` headed Linux runs for login, Google BotGuard, and anti-bot workflows without Playwright binary setup.
- Authenticate unattended into Google and TOTP-protected sites using in-memory `op --otp` reads and persistent per-host Chrome profiles.
- Run repeatable DOM inspections, JavaScript evaluations over `stdin`, and clean CDP cookie-flushing shutdowns via bundled `zd_browse.py`.

**Skills** (ZIP for claude.ai, Claude Code, Cursor, Codex, VS Code):

| Skill                                                        | Description                                                                        | ZIP                                                                                                                                                              |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`zendriver`](./plugins/zendriver/skills/zendriver/SKILL.md) | Run unattended Chrome tests, Google TOTP logins, and isolated stealth browser runs | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/zendriver.zip) |

Pairs naturally with [`onepassword-skills`](./plugins/onepassword-skills).

</details>

<details>
<summary><strong>agent-browser</strong> - Drive browsers and Electron apps, dogfood sites, and turn websites into API clients</summary>

| Claude Code                                           | Codex CLI                                        | Antigravity CLI                                               |
| ----------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------- |
| `claude plugin install agent-browser@claude-settings` | `codex plugin add agent-browser@claude-settings` | `uv run .github/scripts/antigravity.py install agent-browser` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/agent-browser --skill '*'
```

Fallback browser and desktop companion alongside `zendriver`, ideal for interactive snapshot-based debugging, Electron apps, API client derivation, WebMCP tools, and shared CDP Chrome sessions. [93% less context usage](https://medium.com/@richardhightower/agent-browser-ai-first-browser-automation-that-saves-93-of-your-context-window-7a2c52562f8c) than Playwright MCP by using snapshot + element refs instead of full DOM tree dumps. From [vercel-labs/agent-browser](https://github.com/vercel-labs/agent-browser).

**Skills** (ZIP for claude.ai, Claude Code, Cursor, Codex, VS Code):

| Skill                                                                    | Description                                                                  | ZIP                                                                                                                                                                  |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`agent-browser`](./plugins/agent-browser/skills/agent-browser/SKILL.md) | Browser automation: navigation, forms, clicking, screenshots, auth, sessions | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/agent-browser.zip) |
| [`electron`](./plugins/agent-browser/skills/electron/SKILL.md)           | Automate Electron desktop apps (VS Code, Slack, Discord, Figma, Notion)      | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/electron.zip)      |
| [`derive-client`](./plugins/agent-browser/skills/derive-client/SKILL.md) | Build a direct API client from a site's recorded browser traffic             | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/derive-client.zip) |
| [`dogfood`](./plugins/agent-browser/skills/dogfood/SKILL.md)             | Explore a web app to find bugs and UX issues                                 | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/dogfood.zip)       |
| [`webmcp-gen`](./plugins/agent-browser/skills/webmcp-gen/SKILL.md)       | Expose a page's workflows as WebMCP tools                                    | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/webmcp-gen.zip)    |

**CLI Tool:** [agent-browser](https://github.com/vercel-labs/agent-browser) - install via `npm i -g agent-browser && agent-browser install`

</details>

<details>
<summary><strong>frontend-design-skills</strong> - Product UI design, testing, and writing skills</summary>

| Claude Code                                                    | Codex CLI                                                 | Antigravity CLI                                                        |
| -------------------------------------------------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------- |
| `claude plugin install frontend-design-skills@claude-settings` | `codex plugin add frontend-design-skills@claude-settings` | `uv run .github/scripts/antigravity.py install frontend-design-skills` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/frontend-design-skills --skill '*'
```

Product UI design and testing skills, plus writing and rendering skills from [vercel-labs/writing-guidelines](https://github.com/vercel-labs/writing-guidelines), and [vercel-labs/json-render](https://github.com/vercel-labs/json-render).

| Skill                                                                                                       | Description                                                                       | Install                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`product-ui-design`](./plugins/frontend-design-skills/skills/product-ui-design/SKILL.md)                   | Design product flows, polished controls and app-specific design rules             | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/product-ui-design.zip) |
| [`frontend-testing-debugging`](./plugins/frontend-design-skills/skills/frontend-testing-debugging/SKILL.md) | Test rendered apps, debug interactions, and check responsive layouts              | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/frontend-testing-debugging.zip) |
| [`json-render-core`](./plugins/frontend-design-skills/skills/json-render-core/SKILL.md)                     | Define component catalogs, actions and JSON specs                                 | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/json-render-core.zip)           |
| [`json-render-react`](./plugins/frontend-design-skills/skills/json-render-react/SKILL.md)                   | Render interactive AI responses on the web                                        | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/json-render-react.zip)          |
| [`json-render-react-native`](./plugins/frontend-design-skills/skills/json-render-react-native/SKILL.md)     | Render interactive AI responses in React Native and Expo                          | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/json-render-react-native.zip)   |
| [`writing-guidelines`](./plugins/frontend-design-skills/skills/writing-guidelines/SKILL.md)                 | Review interface copy and text for clear, consistent writing                      | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/writing-guidelines.zip)         |

Pairs naturally with `designmd-skills` and `reusable-app-components`.

</details>

<details>
<summary><strong>mongodb-skills</strong> - Official MongoDB skills for schema design, queries, indexing, and Atlas Search</summary>

| Claude Code                                            | Codex CLI                                         | Antigravity CLI                                                |
| ------------------------------------------------------ | ------------------------------------------------- | -------------------------------------------------------------- |
| `claude plugin install mongodb-skills@claude-settings` | `codex plugin add mongodb-skills@claude-settings` | `uv run .github/scripts/antigravity.py install mongodb-skills` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/mongodb-skills --skill '*'
```

Official MongoDB agent skills for schema design, queries, indexing, Atlas Search, and connections. From [mongodb/agent-skills](https://github.com/mongodb/agent-skills).

**Skills** (ZIP for claude.ai, Claude Code, Cursor, Codex, VS Code):

| Skill                                                                                                             | Description                      | ZIP                                                                                                                                                                                      |
| ----------------------------------------------------------------------------------------------------------------- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`mongodb-atlas-stream-processing`](./plugins/mongodb-skills/skills/mongodb-atlas-stream-processing/SKILL.md)     | Atlas stream processing patterns | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/mongodb-atlas-stream-processing.zip)   |
| [`mongodb-connection`](./plugins/mongodb-skills/skills/mongodb-connection/SKILL.md)                               | Connection management            | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/mongodb-connection.zip)                |
| [`mongodb-mcp-setup`](./plugins/mongodb-skills/skills/mongodb-mcp-setup/SKILL.md)                                 | MCP server setup                 | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/mongodb-mcp-setup.zip)                 |
| [`mongodb-natural-language-querying`](./plugins/mongodb-skills/skills/mongodb-natural-language-querying/SKILL.md) | Natural language to queries      | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/mongodb-natural-language-querying.zip) |
| [`mongodb-query-optimizer`](./plugins/mongodb-skills/skills/mongodb-query-optimizer/SKILL.md)                     | Query performance tuning         | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/mongodb-query-optimizer.zip)           |
| [`mongodb-schema-design`](./plugins/mongodb-skills/skills/mongodb-schema-design/SKILL.md)                         | Schema design patterns           | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/mongodb-schema-design.zip)             |
| [`mongodb-search-and-ai`](./plugins/mongodb-skills/skills/mongodb-search-and-ai/SKILL.md)                         | Atlas Search and AI integration  | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/mongodb-search-and-ai.zip)             |

</details>

<details>
<summary><strong>supabase-skills</strong> - Supabase skills for Postgres, Auth, Edge Functions, the JS SDK, and the CLI</summary>

| Claude Code                                             | Codex CLI                                          | Antigravity CLI                                                 |
| ------------------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------------- |
| `claude plugin install supabase-skills@claude-settings` | `codex plugin add supabase-skills@claude-settings` | `uv run .github/scripts/antigravity.py install supabase-skills` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/supabase-skills --skill '*'
```

Supabase skills covering Postgres query/schema best practices from [supabase/agent-skills](https://github.com/supabase/agent-skills), JavaScript SDK usage from [supabase/supabase-js](https://github.com/supabase/supabase-js), and CLI workflows from [supabase/cli](https://github.com/supabase/cli).

**Skills** (ZIP for claude.ai, Claude Code, Cursor, Codex, VS Code):

| Skill                                                                                                            | Description                                                          | ZIP                                                                                                                                                                                     |
| ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`supabase-postgres-best-practices`](./plugins/supabase-skills/skills/supabase-postgres-best-practices/SKILL.md) | Postgres performance and schema design across 8 categories           | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/supabase-postgres-best-practices.zip) |
| [`supabase-js`](./plugins/supabase-skills/skills/supabase-js/SKILL.md)                                           | JavaScript SDK for auth, database, storage, realtime, edge functions | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/supabase-js.zip)                      |
| [`supabase-cli`](./plugins/supabase-skills/skills/supabase-cli/SKILL.md)                                         | CLI for local dev, migrations, edge functions, project management    | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/supabase-cli.zip)                     |
| [`supabase`](./plugins/supabase-skills/skills/supabase/SKILL.md)                                                 | Supabase security, RLS, CLI, and schema change workflow              | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/supabase.zip)                         |

</details>

<details>
<summary><strong>stripe-skills</strong> - Official Stripe skills for payments, billing, Connect, Apps, and API upgrades</summary>

| Claude Code                                           | Codex CLI                                        | Antigravity CLI                                               |
| ----------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------- |
| `claude plugin install stripe-skills@claude-settings` | `codex plugin add stripe-skills@claude-settings` | `uv run .github/scripts/antigravity.py install stripe-skills` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/stripe-skills --skill '*'
```

Official Stripe agent skills for payment integration: API selection, Connect platform setup, billing/subscriptions, Treasury, and SDK upgrades. From [stripe/ai](https://github.com/stripe/ai).

**Skills** (ZIP for claude.ai, Claude Code, Cursor, Codex, VS Code):

| Skill                                                                                                                            | Description                                                     | ZIP                                                                                                                                                                                              |
| -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`stripe-best-practices`](./plugins/stripe-skills/skills/stripe-best-practices/SKILL.md)                                         | Payments, billing, Connect, Treasury integration best practices | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/stripe-best-practices.zip)                     |
| [`stripe-projects`](./plugins/stripe-skills/skills/stripe-projects/SKILL.md)                                                     | Stripe Projects CLI setup and stack provisioning                | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/stripe-projects.zip)                           |
| [`upgrade-stripe`](./plugins/stripe-skills/skills/upgrade-stripe/SKILL.md)                                                       | Stripe API version and SDK upgrade guide                        | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/upgrade-stripe.zip)                            |
| [`connect-recommend`](./plugins/stripe-skills/skills/connect-recommend/SKILL.md)                                                 | Choose a Stripe Connect setup for marketplaces and platforms    | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/connect-recommend.zip)                         |
| [`connect-required-verification-information`](./plugins/stripe-skills/skills/connect-required-verification-information/SKILL.md) | Connected account verification and KYC requirements             | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/connect-required-verification-information.zip) |
| [`metronome`](./plugins/stripe-skills/skills/metronome/SKILL.md)                                                                 | Usage-based billing with Metronome                              | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/metronome.zip)                                 |
| [`stripe-apps`](./plugins/stripe-skills/skills/stripe-apps/SKILL.md)                                                             | Build and review Stripe Apps                                    | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/stripe-apps.zip)                               |
| [`stripe-docs`](./plugins/stripe-skills/skills/stripe-docs/SKILL.md)                                                             | Look up Stripe docs and API reference                           | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/stripe-docs.zip)                               |

</details>

<details>
<summary><strong>polar-skills</strong> - Official Polar agent skills for billing, subscriptions, and local dev environment</summary>

| Claude Code                                          | Codex CLI                                       | Antigravity CLI                                              |
| ---------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------ |
| `claude plugin install polar-skills@claude-settings` | `codex plugin add polar-skills@claude-settings` | `uv run .github/scripts/antigravity.py install polar-skills` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/polar-skills --skill '*'
```

Official Polar agent skills for billing system, Stripe integration, subscription lifecycle, and local dev with Docker. From [polarsource/polar](https://github.com/polarsource/polar).

**Skills** (ZIP for claude.ai, Claude Code, Cursor, Codex, VS Code):

| Skill                                                                                       | Description                                                                   | ZIP                                                                                                                                                                            |
| ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`polar-billing`](./plugins/polar-skills/skills/polar-billing/SKILL.md)                     | Polar billing system, Stripe integration, subscriptions, benefit provisioning | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/polar-billing.zip)           |
| [`polar-local-environment`](./plugins/polar-skills/skills/polar-local-environment/SKILL.md) | Polar local development environment with Docker                               | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/polar-local-environment.zip) |

</details>

<details>
<summary><strong>livekit-skills</strong> - Build, test, simulate, and deploy LiveKit voice AI agents</summary>

| Claude Code                                            | Codex CLI                                         | Antigravity CLI                                                |
| ------------------------------------------------------ | ------------------------------------------------- | -------------------------------------------------------------- |
| `claude plugin install livekit-skills@claude-settings` | `codex plugin add livekit-skills@claude-settings` | `uv run .github/scripts/antigravity.py install livekit-skills` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/livekit-skills --skill '*'
```

Voice AI agent development with the LiveKit Agents SDK, from design and live testing to simulations and production. Works with LiveKit Cloud or a self-hosted server, and looks up current docs with the `lk` CLI when no docs server is connected. Based on [livekit/agent-skills](https://github.com/livekit/agent-skills), patched so the Cloud-only parts also cover self-hosting.

**Skills** (ZIP for claude.ai, Claude Code, Cursor, Codex, VS Code):

| Skill                                                                                                 | Description                                                       | ZIP                                                                                                                                                                                |
| ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`building-livekit-agents`](./plugins/livekit-skills/skills/building-livekit-agents/SKILL.md)         | Structure voice agents: latency, context size, handoffs and tasks | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/building-livekit-agents.zip)     |
| [`debugging-livekit-agents`](./plugins/livekit-skills/skills/debugging-livekit-agents/SKILL.md)       | Drive a local conversation with the agent and read its tool calls | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/debugging-livekit-agents.zip)    |
| [`operating-livekit-agents`](./plugins/livekit-skills/skills/operating-livekit-agents/SKILL.md)       | Deploy, roll back, and keep a live agent fast and stable          | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/operating-livekit-agents.zip)    |
| [`reading-livekit-docs`](./plugins/livekit-skills/skills/reading-livekit-docs/SKILL.md)               | Look up current LiveKit APIs, CLI flags, and changelogs           | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/reading-livekit-docs.zip)        |
| [`running-livekit-simulations`](./plugins/livekit-skills/skills/running-livekit-simulations/SKILL.md) | Run whole-conversation simulations before shipping                | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/running-livekit-simulations.zip) |
| [`testing-livekit-agents`](./plugins/livekit-skills/skills/testing-livekit-agents/SKILL.md)           | Write turn-level agent tests with pytest or Vitest                | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/testing-livekit-agents.zip)      |
| [`writing-livekit-scenarios`](./plugins/livekit-skills/skills/writing-livekit-scenarios/SKILL.md)     | Write and maintain the scenarios simulations run                  | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/writing-livekit-scenarios.zip)   |

</details>

<details>
<summary><strong>cloudflare-skills</strong> - Pick Cloudflare products and build with Workers, Durable Objects, and Wrangler</summary>

| Claude Code                                               | Codex CLI                                            | Antigravity CLI                                                   |
| --------------------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------- |
| `claude plugin install cloudflare-skills@claude-settings` | `codex plugin add cloudflare-skills@claude-settings` | `uv run .github/scripts/antigravity.py install cloudflare-skills` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/cloudflare-skills --skill '*'
```

Choose the Cloudflare services your project needs, then load the relevant specialist skill. From [cloudflare/skills](https://github.com/cloudflare/skills).

- Includes Workers, Wrangler, Durable Objects, Agents SDK, Sandbox, and Turnstile guidance.
- Covers Next.js deployment, email, Zero Trust, migrations, and web performance.
- Keeps detailed references inside each skill so they are read only when needed.

**Skills** (ZIP for claude.ai, Claude Code, Cursor, Codex, VS Code):

| Skill                                                                                                | Description                                                     | ZIP                                                                                                                                                                              |
| ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`cloudflare-deploy`](./plugins/cloudflare-skills/skills/cloudflare-deploy/SKILL.md)                 | Cloudflare platform: compute, storage, AI, networking, security | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/cloudflare-deploy.zip)         |
| [`agents-sdk`](./plugins/cloudflare-skills/skills/agents-sdk/SKILL.md)                               | Build applications with the Agents SDK                          | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/agents-sdk.zip)                |
| [`basin`](./plugins/cloudflare-skills/skills/basin/SKILL.md)                                         | Stream, catalog, and query analytics data in R2                 | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/basin.zip)                     |
| [`cloudflare-email-service`](./plugins/cloudflare-skills/skills/cloudflare-email-service/SKILL.md)   | Configure email sending and routing                             | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/cloudflare-email-service.zip)  |
| [`cloudflare-one`](./plugins/cloudflare-skills/skills/cloudflare-one/SKILL.md)                       | Configure Zero Trust and SASE                                   | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/cloudflare-one.zip)            |
| [`cloudflare-one-migrations`](./plugins/cloudflare-skills/skills/cloudflare-one-migrations/SKILL.md) | Plan migrations to Cloudflare One                               | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/cloudflare-one-migrations.zip) |
| [`durable-objects`](./plugins/cloudflare-skills/skills/durable-objects/SKILL.md)                     | Build persistent state and coordination                         | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/durable-objects.zip)           |
| [`k2`](./plugins/cloudflare-skills/skills/k2/SKILL.md)                                               | Build durable logs with K2 Streams                              | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/k2.zip)                        |
| [`nextjs-on-cloudflare`](./plugins/cloudflare-skills/skills/nextjs-on-cloudflare/SKILL.md)           | Deploy Next.js with vinext                                      | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/nextjs-on-cloudflare.zip)      |
| [`sandbox-migrate-to-next`](./plugins/cloudflare-skills/skills/sandbox-migrate-to-next/SKILL.md)     | Migrate Sandbox stable to preview                               | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/sandbox-migrate-to-next.zip)   |
| [`sandbox-next`](./plugins/cloudflare-skills/skills/sandbox-next/SKILL.md)                           | Build with the Sandbox preview SDK                              | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/sandbox-next.zip)              |
| [`sandbox-stable`](./plugins/cloudflare-skills/skills/sandbox-stable/SKILL.md)                       | Maintain stable Sandbox applications                            | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/sandbox-stable.zip)            |
| [`turnstile-spin`](./plugins/cloudflare-skills/skills/turnstile-spin/SKILL.md)                       | Set up and verify Turnstile                                     | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/turnstile-spin.zip)            |
| [`web-perf`](./plugins/cloudflare-skills/skills/web-perf/SKILL.md)                                   | Audit loading and interaction performance                       | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/web-perf.zip)                  |
| [`workers-best-practices`](./plugins/cloudflare-skills/skills/workers-best-practices/SKILL.md)       | Write and review production Workers                             | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/workers-best-practices.zip)    |
| [`cf-cli`](./plugins/cloudflare-skills/skills/cf-cli/SKILL.md)                                       | Build and deploy with the Cloudflare CLI                        | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/cf-cli.zip)                    |
| [`gateway-workers`](./plugins/cloudflare-skills/skills/gateway-workers/SKILL.md)                     | Transform Gateway HTTP traffic with Workers                     | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/gateway-workers.zip)           |
| [`workers-profiling`](./plugins/cloudflare-skills/skills/workers-profiling/SKILL.md)                 | Profile Worker CPU usage and find hotspots                      | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/workers-profiling.zip)         |
| [`wrangler`](./plugins/cloudflare-skills/skills/wrangler/SKILL.md)                                   | Configure and operate the Wrangler CLI                          | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/wrangler.zip)                  |

</details>

<details>
<summary><strong>modern-web-guidance</strong> - Browser APIs, accessibility and Chrome extensions</summary>

| Claude Code                                                 | Codex CLI                                              | Antigravity CLI                                                     |
| ----------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------- |
| `claude plugin install modern-web-guidance@claude-settings` | `codex plugin add modern-web-guidance@claude-settings` | `uv run .github/scripts/antigravity.py install modern-web-guidance` |

- Look up a platform decision such as accessible error announcements, browser support or CSS fallbacks. The pinned CLI requires Node 22+ and npm.
- Build and publish Manifest V3 extensions with guidance for service worker startup, tab lifecycle, popup checks and store reviews.

| Skill                                                                                    | Download                                                                                                 |
| ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| [Modern Web Guidance](./plugins/modern-web-guidance/skills/modern-web-guidance/SKILL.md) | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/modern-web-guidance.zip) |
| [Chrome Extensions](./plugins/modern-web-guidance/skills/chrome-extensions/SKILL.md)     | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/chrome-extensions.zip)   |

[GoogleChrome upstream](https://github.com/GoogleChrome/modern-web-guidance)

</details>

<details>
<summary><strong>openobserve-skills</strong> - Search logs, metrics, and traces and build OpenObserve dashboards via curl</summary>

| Claude Code                                                | Codex CLI                                             | Antigravity CLI                                                    |
| ---------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------ |
| `claude plugin install openobserve-skills@claude-settings` | `codex plugin add openobserve-skills@claude-settings` | `uv run .github/scripts/antigravity.py install openobserve-skills` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/openobserve-skills --skill '*'
```

Programmatic access to OpenObserve (Cloud or self-hosted) via the documented REST API. Covers:

- **Auth and search**: HTTP Basic auth, the search/SQL endpoint with microsecond timestamps
- **Streams and dashboards**: stream listing/schema, dashboard CRUD, the v8 panel JSON schema
- **Known pitfalls**: the `customQuery` re-aggregation bug that doubles table rows when `fields.y` carries an `aggregationFunction`

Built for AI agents: uses `curl` only, no SDK or CLI dependency. Pairs naturally with `claude-telemetry-hooks` for Claude Code usage dashboards. Reference docs are mirrored from [openobserve/openobserve-docs](https://github.com/openobserve/openobserve-docs).

**Skills** (ZIP for claude.ai, Claude Code, Cursor, Codex, VS Code):

| Skill                                                                             | Description                                                                         | ZIP                                                                                                                                                                    |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`openobserve-api`](./plugins/openobserve-skills/skills/openobserve-api/SKILL.md) | Search SQL, streams, dashboards, panel schema, ingestion endpoints, common pitfalls | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/openobserve-api.zip) |

</details>

<details>
<summary><strong>hetzner-skills</strong> - Hetzner Cloud CLI skill for servers, networks, firewalls, DNS, and storage</summary>

| Claude Code                                            | Codex CLI                                         | Antigravity CLI                                                |
| ------------------------------------------------------ | ------------------------------------------------- | -------------------------------------------------------------- |
| `claude plugin install hetzner-skills@claude-settings` | `codex plugin add hetzner-skills@claude-settings` | `uv run .github/scripts/antigravity.py install hetzner-skills` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/hetzner-skills --skill '*'
```

Hetzner Cloud infrastructure management via the `hcloud` CLI. Decision trees for compute, networking, storage, DNS, and common deploy workflows. Reference docs extracted from [hetznercloud/cli](https://github.com/hetznercloud/cli).

**Skills** (ZIP for claude.ai, Claude Code, Cursor, Codex, VS Code):

| Skill                                                                       | Description                                                         | ZIP                                                                                                                                                                   |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`hetzner-deploy`](./plugins/hetzner-skills/skills/hetzner-deploy/SKILL.md) | Servers, networks, firewalls, load balancers, DNS, volumes, storage | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/hetzner-deploy.zip) |

</details>

<details>
<summary><strong>dokploy-skills</strong> - Dokploy deployment skill for Dokploy Cloud and self-hosted dashboards</summary>

| Claude Code                                            | Codex CLI                                         | Antigravity CLI                                                |
| ------------------------------------------------------ | ------------------------------------------------- | -------------------------------------------------------------- |
| `claude plugin install dokploy-skills@claude-settings` | `codex plugin add dokploy-skills@claude-settings` | `uv run .github/scripts/antigravity.py install dokploy-skills` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/dokploy-skills --skill '*'
```

Dokploy Cloud and self-hosted dashboard workflows from [Dokploy/website](https://github.com/Dokploy/website), plus a compact CLI command index generated from [Dokploy/cli](https://github.com/Dokploy/cli).

**Skills** (ZIP for claude.ai, Claude Code, Cursor, Codex, VS Code):

| Skill                                                                       | Description                                                                                         | ZIP                                                                                                                                                                   |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`dokploy-deploy`](./plugins/dokploy-skills/skills/dokploy-deploy/SKILL.md) | Dokploy Cloud, self-hosted dashboard, Docker Compose, databases, domains, remote servers, CLI index | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/dokploy-deploy.zip) |

</details>

<details>
<summary><strong>anthropic-essentials</strong> - Feature dev, CLAUDE.md management, skill creation</summary>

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
<summary><strong>anthropic-plugin-dev</strong> - Plugin development toolkit</summary>

Actively maintained plugin development toolkit from [anthropics/claude-plugins-official](https://github.com/anthropics/claude-plugins-official/tree/main/plugins/plugin-dev). 7 skills, 3 agents, and guided plugin creation.

**Skills:** hook-development, mcp-integration, plugin-structure, plugin-settings, command-development, agent-development, skill-development

**Agents:** agent-creator, plugin-validator, skill-reviewer

**Commands:** `/create-plugin` - Guided plugin workflow

</details>

<details>
<summary><strong>labrat</strong> - Reproduce papers, compare and debug ML runs, check paper claims</summary>

Install with `claude plugin install labrat@claude-settings` in Claude Code. For [Codex, Cursor and Antigravity CLI](https://github.com/fcakyon/labrat#install), use Lab Rat’s own marketplace or installer.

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
<summary><strong>github-dev</strong> - Create issues, commits, and PRs, review diffs, babysit CI, and triage feedback.</summary>

| Claude Code                                        | Codex CLI                                     | Cursor                                            | Antigravity CLI                                            |
| -------------------------------------------------- | --------------------------------------------- | ------------------------------------------------- | ---------------------------------------------------------- |
| `claude plugin install github-dev@claude-settings` | `codex plugin add github-dev@claude-settings` | Run `agent`, enter `/plugin`, and install by name | `uv run .github/scripts/antigravity.py install github-dev` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/github-dev --skill '*'
```

Git and GitHub automation across commits, issues, PRs, reviews, CI checks, and triage. Run the `setup` skill before using GitHub operations.

**Agents:**

- [`commit-creator`](./plugins/github-dev/agents/commit-creator.md) - Staged commit planning, splitting, and execution with `commit-staged`
- [`pr-creator`](./plugins/github-dev/agents/pr-creator.md) - PR creation and summary updates with `create-pr`, `update-pr-summary`, and `commit-staged`
- [`pr-reviewer`](./plugins/github-dev/agents/pr-reviewer.md) - Pinned PR diff review with `review-pr`
- [`pr-comment-resolver`](./plugins/github-dev/agents/pr-comment-resolver.md) - GraphQL review-thread verification and resolution with `resolve-pr-comments`

**Skills:**

- [`commit-staged`](./plugins/github-dev/skills/commit-staged/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/commit-staged.zip) - Commit staged changes with Conventional Commits and a `verification:` trailer
- [`create-issue`](./plugins/github-dev/skills/create-issue/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/create-issue.zip) - Create or revise a scrubbed, reproducible problem report with `--attach` support
- [`create-pr`](./plugins/github-dev/skills/create-pr/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/create-pr.zip) - Create a sanitized pull request from the full branch diff with `--attach` visuals
- [`review-pr`](./plugins/github-dev/skills/review-pr/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/review-pr.zip) - Review a pull request diff, test signal, suppressions, and claimed checks
- [`guide-pr-review`](./plugins/github-dev/skills/guide-pr-review/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/guide-pr-review.zip) - Generate a structured walkthrough map highlighting risky PR areas first
- [`resolve-pr-comments`](./plugins/github-dev/skills/resolve-pr-comments/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/resolve-pr-comments.zip) - Verify GraphQL review threads, fix sibling bugs, reply concisely, and resolve threads
- [`babysit-pr`](./plugins/github-dev/skills/babysit-pr/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/babysit-pr.zip) - Monitor CI runs, bot reviews, and merge conflicts until ready
- [`triage-prs`](./plugins/github-dev/skills/triage-prs/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/triage-prs.zip) - Triage incoming PRs and issue reports using their evidence and repository rules, with dry-run defaults
- [`update-pr-summary`](./plugins/github-dev/skills/update-pr-summary/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/update-pr-summary.zip) - Update PR title and description while preserving media and bot context
- [`clean-gone-branches`](./plugins/github-dev/skills/clean-gone-branches/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/clean-gone-branches.zip) - Clean local branches deleted from remote
- [`setup`](./plugins/github-dev/skills/setup/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/github-dev-setup.zip) - Configure GitHub CLI and verify `--attach` version support

**Hooks:**

- [`block_ai_attribution.py`](./plugins/github-dev/hooks/scripts/block_ai_attribution.py) - Block AI attribution lines in shell commits, `gh` calls, and MCP PR/issue writes
- [`block_commit_format.py`](./plugins/github-dev/hooks/scripts/block_commit_format.py) - Enforce Conventional Commit headers, `verification:` trailers, `--no-verify` protection, and clean staged assets
- [`require_visual_proof.py`](./plugins/github-dev/hooks/scripts/require_visual_proof.py) - Require `gh --attach` Before/After visuals on PRs whose changed lines touch markup, styles or views and block repo/release image URLs
- [`block_pr_body_leaks.py`](./plugins/github-dev/hooks/scripts/block_pr_body_leaks.py) - Block secrets, `file://` URIs, personal home paths, and unstripped template comments in PR/issue writes
- [`require_skill.py`](./plugins/github-dev/hooks/scripts/require_skill.py) - Block PR and issue create or rewrite until the matching github-dev skill (create-pr, update-pr-summary, create-issue) is loaded in the session

Pairs naturally with `capture` for screenshots and demo videos.

</details>

<details>
<summary><strong>ultralytics-dev</strong> - YOLO training and Ultralytics Platform skills, with format and force-push hooks</summary>

| Claude Code                                             | Codex CLI                                          | Antigravity CLI                                                 |
| ------------------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------------- |
| `claude plugin install ultralytics-dev@claude-settings` | `codex plugin add ultralytics-dev@claude-settings` | `uv run .github/scripts/antigravity.py install ultralytics-dev` |

Ultralytics Platform API flows and YOLO26 training know-how, plus auto-formatting hooks for Python, JavaScript, Markdown, and Bash and a guard that blocks force-push and rebase.

**Skills** (ZIP for claude.ai, Claude Code, Cursor, Codex, VS Code):

| Skill                                                                                    | Description                                                                    | ZIP                                                                                                                                                                         |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`ultralytics-platform`](./plugins/ultralytics-dev/skills/ultralytics-platform/SKILL.md) | Platform API: uploads, training, hosted inference, Moondream and AI annotation | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/ultralytics-platform.zip) |
| [`yolo-training`](./plugins/ultralytics-dev/skills/yolo-training/SKILL.md)               | YOLO26 training diagnosis: read the curves, pick the knob                      | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/yolo-training.zip)        |

**Hooks:**

- [`post_write.py`](./plugins/ultralytics-dev/hooks/scripts/post_write.py) - Formats each Python, Markdown, shell, and web file you change with Ruff, shfmt, and (when configured or using Ultralytics Actions) Prettier
- [`block_force_push.py`](./plugins/ultralytics-dev/hooks/scripts/block_force_push.py) - Block force-push and rebase

Install `uv`, Node.js, and `shfmt` first ([setup](INSTALL.md#code-quality-tools)).

</details>

<details>
<summary><strong>ultralytics-branding</strong> - Ultralytics brand colors, fonts, logo, naming, and tone for branded content.</summary>

| Claude Code                                                  | Codex CLI                                               | Antigravity CLI                                                      |
| ------------------------------------------------------------ | ------------------------------------------------------- | -------------------------------------------------------------------- |
| `claude plugin install ultralytics-branding@claude-settings` | `codex plugin add ultralytics-branding@claude-settings` | `uv run .github/scripts/antigravity.py install ultralytics-branding` |

Official colors, Archivo typography, logo and naming rules, tone of voice, and per-format defaults from [ultralytics.com/brand](https://www.ultralytics.com/brand) for PDF/PPTX/Canva decks, DOCX documents, marketing email HTML, social posts, and web designs.

**Skills** (ZIP for claude.ai, Claude Code, Cursor, Codex, VS Code):

| Skill                                                                                         | Description                                              | ZIP                                                                                                                                                                         |
| --------------------------------------------------------------------------------------------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`ultralytics-branding`](./plugins/ultralytics-branding/skills/ultralytics-branding/SKILL.md) | Brand colors, fonts, logo, naming, tone, format defaults | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/ultralytics-branding.zip) |

</details>

<details>
<summary><strong>azure-tools</strong> - Query and manage Azure resources through the Azure MCP server and Azure CLI login</summary>

| Claude Code                                         | Codex CLI                                      | Antigravity CLI                                             |
| --------------------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------- |
| `claude plugin install azure-tools@claude-settings` | `codex plugin add azure-tools@claude-settings` | `uv run .github/scripts/antigravity.py install azure-tools` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/azure-tools --skill '*'
```

Uses your Azure CLI login. Run `/azure-tools:setup` after install.

**Skills:**

- [`azure-usage`](./plugins/azure-tools/skills/azure-usage/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/azure-usage.zip) - Best practices for Azure
- [`setup`](./plugins/azure-tools/skills/setup/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/azure-tools-setup.zip) - Troubleshooting guide

**Commands:**

- [`/azure-tools:setup`](./plugins/azure-tools/commands/setup.md) - Configure Azure MCP

**MCP:** [`.mcp.json`](./plugins/azure-tools/.mcp.json) | [microsoft/mcp/Azure.Mcp.Server](https://github.com/microsoft/mcp/tree/main/servers/Azure.Mcp.Server)

</details>

<details>
<summary><strong>claude-tools</strong> - Sync CLAUDE.md + allowlist + context refresh</summary>

| Claude Code                                          | Codex CLI                                       |
| ---------------------------------------------------- | ----------------------------------------------- |
| `claude plugin install claude-tools@claude-settings` | `codex plugin add claude-tools@claude-settings` |

Commands for syncing CLAUDE.md and permissions allowlist from repository, plus context refresh for long conversations.

**Commands:**

- [`/load-claude-md`](./plugins/claude-tools/commands/load-claude-md.md) - Refresh context with CLAUDE.md instructions
- [`/sync-claude-md`](./plugins/claude-tools/commands/sync-claude-md.md) - Sync CLAUDE.md from GitHub
- [`/sync-allowlist`](./plugins/claude-tools/commands/sync-allowlist.md) - Sync permissions allowlist

</details>

<details>
<summary><strong>gcloud-tools</strong> - Query Google Cloud logs, metrics, and traces through the Cloud Observability MCP</summary>

| Claude Code                                          | Codex CLI                                       | Antigravity CLI                                              |
| ---------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------ |
| `claude plugin install gcloud-tools@claude-settings` | `codex plugin add gcloud-tools@claude-settings` | `uv run .github/scripts/antigravity.py install gcloud-tools` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/gcloud-tools --skill '*'
```

Logs, metrics, and traces. Run `/gcloud-tools:setup` after install.

**Skills:**

- [`gcloud-usage`](./plugins/gcloud-tools/skills/gcloud-usage/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/gcloud-usage.zip) - Best practices for GCloud Logs/Metrics/Traces
- [`setup`](./plugins/gcloud-tools/skills/setup/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/gcloud-tools-setup.zip) - Troubleshooting guide

**Commands:**

- [`/gcloud-tools:setup`](./plugins/gcloud-tools/commands/setup.md) - Configure GCloud MCP

**MCP:** [`.mcp.json`](./plugins/gcloud-tools/.mcp.json) | [google-cloud/observability-mcp](https://github.com/googleapis/gcloud-mcp)

</details>

<details>
<summary><strong>paper-search-tools</strong> - Paper Search CLI & Skills</summary>

| Claude Code                                                | Codex CLI                                             | Antigravity CLI                                                    |
| ---------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------ |
| `claude plugin install paper-search-tools@claude-settings` | `codex plugin add paper-search-tools@claude-settings` | `uv run .github/scripts/antigravity.py install paper-search-tools` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/paper-search-tools --skill '*'
```

Search papers, look up DOIs, download PDFs, and follow citations with [Paper Search CLI](https://github.com/fcakyon/paper-search-cli). Run `/paper-search-tools:setup` after install. Requires uv and Python 3.10+; no Docker or MCP server.

**Skills:**

- [`paper-search-usage`](./plugins/paper-search-tools/skills/paper-search-usage/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/paper-search-usage.zip) - Best practices for paper search
- [`setup`](./plugins/paper-search-tools/skills/setup/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/paper-search-tools-setup.zip) - Troubleshooting guide

**Commands:**

- [`/paper-search-tools:setup`](./plugins/paper-search-tools/commands/setup.md) - Install and verify Paper Search CLI

**CLI:** [fcakyon/paper-search-cli](https://github.com/fcakyon/paper-search-cli)

</details>

<details>
<summary><strong>tavily-tools</strong> - Search the web and extract pages with Tavily, and route built-in web tools to it</summary>

| Claude Code                                          | Codex CLI                                       | Antigravity CLI                                              |
| ---------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------ |
| `claude plugin install tavily-tools@claude-settings` | `codex plugin add tavily-tools@claude-settings` | `uv run .github/scripts/antigravity.py install tavily-tools` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/tavily-tools --skill '*'
```

Web search and content extraction. Run `/tavily-tools:setup` after install.

**Skills:**

- [`tavily-usage`](./plugins/tavily-tools/skills/tavily-usage/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/tavily-usage.zip) - Best practices for Tavily Search
- [`setup`](./plugins/tavily-tools/skills/setup/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/tavily-tools-setup.zip) - Troubleshooting guide

**Commands:**

- [`/tavily-tools:setup`](./plugins/tavily-tools/commands/setup.md) - Configure Tavily MCP

**Hooks:**

- [`webfetch_to_tavily_extract.py`](./plugins/tavily-tools/hooks/scripts/webfetch_to_tavily_extract.py) - Redirect WebFetch to Tavily extract
- [`websearch_to_tavily_search.py`](./plugins/tavily-tools/hooks/scripts/websearch_to_tavily_search.py) - Redirect WebSearch to Tavily search
- [`tavily_extract_to_advanced.py`](./plugins/tavily-tools/hooks/scripts/tavily_extract_to_advanced.py) - Upgrade Tavily extract depth

**MCP:** [`.mcp.json`](./plugins/tavily-tools/.mcp.json) | [tavily-ai/tavily-mcp](https://github.com/tavily-ai/tavily-mcp)

</details>

<details>
<summary><strong>overleaf-skills</strong> - Pull Overleaf review comments into your .tex repo and apply the edits</summary>

| Claude Code                                             | Codex CLI                                          | Antigravity CLI                                                 |
| ------------------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------------- |
| `claude plugin install overleaf-skills@claude-settings` | `codex plugin add overleaf-skills@claude-settings` | `uv run .github/scripts/antigravity.py install overleaf-skills` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/overleaf-skills --skill '*'
```

Pull reviewer comments from an Overleaf project, locate each in your local git-tracked `*.tex` files, and apply edits you review. Auth comes from a logged-in Chrome via agent-browser, with a pasted session cookie as fallback. The same script pulls GitHub commits into Overleaf and recompiles the PDF. Pairs naturally with `github-dev` for the commit step.

**Skills:**

- [`setup`](./plugins/overleaf-skills/skills/setup/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/overleaf-skills-setup.zip) - Capture and refresh the Overleaf session cookie
- [`review-overleaf`](./plugins/overleaf-skills/skills/review-overleaf/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/review-overleaf.zip) - Fetch unresolved review threads and apply edits to local .tex files

</details>

<details>
<summary><strong>google-telemetry</strong> - Read app usage and search traffic around releases</summary>

| Claude Code                                              | Codex CLI                                           | Cursor                                            | Antigravity CLI                                                  |
| -------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------- | ---------------------------------------------------------------- |
| `claude plugin install google-telemetry@claude-settings` | `codex plugin add google-telemetry@claude-settings` | Run `agent`, enter `/plugin`, and install by name | `uv run .github/scripts/antigravity.py install google-telemetry` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/google-telemetry --skill '*'
```

Read Google Analytics and Search Console from your terminal to check how people use an app and find it in search.

- Set up read access with a read-only service account or a guided Google sign-in.
- Compare version adoption, product events and search traffic around releases.
- Distinguish reporting delays, missing tracking and failed access from zero use.

Uses third-party CLIs backed by Google's APIs. Requires Google API access.

**Skills** (ZIP for claude.ai, Claude Code, Cursor, Codex, VS Code):

| Skill                                                                             | Description                                            | ZIP                                                                                                                                                                           |
| --------------------------------------------------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`setup`](./plugins/google-telemetry/skills/setup/SKILL.md)                       | Set up and verify Google reporting access              | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/google-telemetry-setup.zip) |
| [`google-telemetry`](./plugins/google-telemetry/skills/google-telemetry/SKILL.md) | Read product and search telemetry through API wrappers | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/google-telemetry.zip)       |

</details>

<details>
<summary><strong>seo-skills</strong> - Audit SEO, AI search visibility (AEO), schema, and site architecture</summary>

| Claude Code                                        | Codex CLI                                     | Antigravity CLI                                            |
| -------------------------------------------------- | --------------------------------------------- | ---------------------------------------------------------- |
| `claude plugin install seo-skills@claude-settings` | `codex plugin add seo-skills@claude-settings` | `uv run .github/scripts/antigravity.py install seo-skills` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/seo-skills --skill '*'
```

Locally maintained SEO workflows, originally adapted from [Vercel’s SEO skills](https://github.com/vercel-labs/marketing-team-eve-template) and extended with repo-authored `ai-search-seo` (AEO/GEO). Run a bounded, framework-independent audit of crawl access, sitemaps, canonical and locale links, metadata, and share images. Findings include evidence and separate confirmed failures from review items and unchecked work. Visual quality, search intent, real indexing, and Core Web Vitals still need their own checks. Upstream sync cannot overwrite these local skills or scripts.

**Skills** (ZIP for claude.ai, Claude Code, Cursor, Codex, VS Code):

| Skill                                                                         | Description                                                    | ZIP                                                                                                                                                                      |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`seo-audit`](./plugins/seo-skills/skills/seo-audit/SKILL.md)                 | Prioritized technical, on-page, content, and credibility audit | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/seo-audit.zip)         |
| [`ai-search-seo`](./plugins/seo-skills/skills/ai-search-seo/SKILL.md)         | Evidence-led AI search and answer engine (AEO/GEO) strategy    | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/ai-search-seo.zip)     |
| [`programmatic-seo`](./plugins/seo-skills/skills/programmatic-seo/SKILL.md)   | Plan template-driven page sets without thin content            | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/programmatic-seo.zip)  |
| [`schema`](./plugins/seo-skills/skills/schema/SKILL.md)                       | Add and validate JSON-LD structured data                       | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/schema.zip)            |
| [`site-architecture`](./plugins/seo-skills/skills/site-architecture/SKILL.md) | Plan hierarchy, navigation, URLs, and internal links           | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/site-architecture.zip) |

</details>

---

<details>
<summary><strong>openship-skills</strong> - Deploy and operate OpenShip apps with MCP and openship.json</summary>

| Claude Code                                             | Codex CLI                                          | Cursor                                            | Antigravity CLI                                                 |
| ------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------- | --------------------------------------------------------------- |
| `claude plugin install openship-skills@claude-settings` | `codex plugin add openship-skills@claude-settings` | Run `agent`, enter `/plugin`, and install by name | `uv run .github/scripts/antigravity.py install openship-skills` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/openship-skills --skill '*'
```

Deploy applications to your own OpenShip instance with guidance drawn from its official documentation and source code.

- Connect to the intended instance through OpenShip MCP and verify workspace access before deploying.
- Design small `openship.json` files for builds, services, domains, and storage.
- Verify the active deployment and public URL after deployment.
- Keep server upgrades, backups, and restoration separate from application deploys.

**Skills** (ZIP for claude.ai, Claude Code, Cursor, Codex, VS Code):

| Skill                                                                          | Description                             | ZIP                                                                                                                                                                    |
| ------------------------------------------------------------------------------ | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`openship-deploy`](./plugins/openship-skills/skills/openship-deploy/SKILL.md) | Deploy and operate OpenShip through MCP | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/openship-deploy.zip) |
| [`openship-config`](./plugins/openship-skills/skills/openship-config/SKILL.md) | Design and validate openship.json       | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/openship-config.zip) |

References are tied to one upstream release. The two skills work together and can also be downloaded separately.

</details>

<details>
<summary><strong>redalert</strong> - Route OpenShip alerts to T3 Code</summary>

| Claude Code                                             | Codex CLI                                          | Cursor                                            | Antigravity CLI                                                 |
| ------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------- | --------------------------------------------------------------- |
| `claude plugin install redalert@claude-settings` | `codex plugin add redalert@claude-settings` | Run `agent`, enter `/plugin`, and install by name | `uv run .github/scripts/antigravity.py install redalert` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/redalert --skill '*'
```

Send failed user journeys from OpenShip to signed T3 Code webhooks.

**Skills** (ZIP for claude.ai, Claude Code, Cursor, Codex, VS Code):

| Skill                                                                          | Description                             | ZIP                                                                                                                                                                    |
| ------------------------------------------------------------------------------ | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`redalert`](./plugins/redalert/skills/redalert/SKILL.md) | Monitor user journeys and triage failures | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/redalert.zip) |

</details>

<details>
<summary><strong>reusable-app-components</strong> - Reuse tested app journeys with code, design and integration checks</summary>

| Claude Code                                                     | Codex CLI                                                  | Cursor                                            | Antigravity CLI                                                         |
| --------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------- | ----------------------------------------------------------------------- |
| `claude plugin install reusable-app-components@claude-settings` | `codex plugin add reusable-app-components@claude-settings` | Run `agent`, enter `/plugin`, and install by name | `uv run .github/scripts/antigravity.py install reusable-app-components` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/reusable-app-components --skill '*'
```

Reuse an app journey together with its code, integration rules and proof of behavior. The auth recipe covers email and Google login:

- Keep returning-account sign-in and a same-tab fallback when popups or the Google script are unavailable.
- Resume the original action while preserving the app's sessions, roles and signup policy.
- Use a configurable Muvisafe-inspired panel or keep the host design, with auth behavior independent of the shell.
- Adapt the React component, test it locally, then verify the real provider in each app.
- Track production references separately from extractions and pending migrations.

| Skill                                                                                  | Purpose                                                                             | ZIP                              |
| -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | -------------------------------- |
| [app-auth](./plugins/reusable-app-components/skills/app-auth/SKILL.md)                 | Email signup, verification and recovery, Google login, shared panel and QA journeys | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/app-auth.zip) |
| [email-design](./plugins/reusable-app-components/skills/email-design/SKILL.md)         | Brand themes, transactional copy, HTML and text layouts, and inbox checks           | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/email-design.zip) |
| [opendesk-support](./plugins/reusable-app-components/skills/opendesk-support/SKILL.md) | OpenDesk chat identity, product AI, knowledge sync and support API operations       | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/opendesk-support.zip) |

Use [email-design](./plugins/reusable-app-components/skills/email-design/SKILL.md) to theme verification, reset, billing and notification emails with the app’s existing mail service. The layout keeps brand colors and wording separate and includes text alternatives and preview checks.

The proposed PocketBase/Go auth, mail and OpenShip standard is included as migration guidance. It is not a shipped shared backend library.

Pairs naturally with `frontend-design-skills` and `qa`.

</details>

<details>
<summary><strong>qa</strong> - Test real app journeys and UI regressions with saved sessions</summary>

- Discover website, extension, Android, backend and database components.
- Generate project-owned QA skills and executable journeys under .agents.
- Verify UI workflows, recovery, localization, and accessibility with browser evidence.
- Reuse authorized login sessions, test real playback and keep QA analytics out of user reports.
- Drive real touch gestures on an emulated phone, speak scripted phrases into voice apps and confirm the replies play.
- Drive native macOS permission journeys with exact windows and file drags, keeping real grants separate from CI and reporting blocked coverage honestly.

| Claude Code                                | Codex CLI                             | Cursor                                            | Antigravity CLI                                    |
| ------------------------------------------ | ------------------------------------- | ------------------------------------------------- | -------------------------------------------------- |
| `claude plugin install qa@claude-settings` | `codex plugin add qa@claude-settings` | Run `agent`, enter `/plugin`, and install by name | `uv run .github/scripts/antigravity.py install qa` |

For local development from this checkout, run `npm ci --prefix plugins/qa` and `npm link` from `plugins/qa`. Then use `project-qa setup --root /path/to/project`.

| Skill                                                       | Purpose                                                                 |
| ----------------------------------------------------------- | ----------------------------------------------------------------------- |
| [setup](./plugins/qa/skills/setup/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/qa-setup.zip)                 | Discover components and build project-specific real journeys            |
| [run-qa](./plugins/qa/skills/run-qa/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/run-qa.zip)               | Run tracked journeys and inspect evidence                               |
| [ui-regression](./plugins/qa/skills/ui-regression/SKILL.md) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/ui-regression.zip) | Verify actions, recovery, locales, accessibility, and real integrations |

Use `qa` to verify connector sign-in, server discovery, tool calls, background jobs, and interactive view resources over HTTP.

Pairs naturally with `reusable-app-components`.

Pairs naturally with `remote-mcp-skills`.

</details>

<details>
<summary><strong>remote-mcp-skills</strong> - Build and audit remote MCP servers with OAuth, skills, tasks, and app views</summary>

| Claude Code                                               | Codex CLI                                            | Cursor                                            | Antigravity CLI                                                   |
| --------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------- | ----------------------------------------------------------------- |
| `claude plugin install remote-mcp-skills@claude-settings` | `codex plugin add remote-mcp-skills@claude-settings` | Run `agent`, enter `/plugin`, and install by name | `uv run .github/scripts/antigravity.py install remote-mcp-skills` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/remote-mcp-skills --skill '*'
```

Design web apps natively for AI connectors over stateless HTTP and verify repo, widget, and skill artifacts before running live `qa` checks.

- Build workflow-oriented tools on top of your app's domain layer over stateless HTTP without session lock-in.
- Add OAuth 2.1 account sign-in with client metadata discovery, pre-connection server cards, and browser WebMCP bridging.
- Ship on-demand Skills over MCP playbooks, background Tasks, user confirmation prompts, live change streams, and inline interactive views.
- Run the zero-dependency static auditor to catch outdated SDKs, stateful handlers, and broken widget bundles before testing live endpoints with `qa`.

| Skill                                                                  | Purpose                                                            | ZIP                                                                                                                                                               |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`remote-mcp`](./plugins/remote-mcp-skills/skills/remote-mcp/SKILL.md) | MCP-native web apps, stateless HTTP, OAuth, views, and repo checks | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/remote-mcp.zip) |

Pairs naturally with `qa` and `compliance`.

</details>

<details>
<summary><strong>compliance</strong> - Audit web and OAuth apps for CASA AL1, Zoom review, headers, leaks, and privacy</summary>

| Claude Code                                        | Codex CLI                                     | Cursor                                            | Antigravity CLI                                            |
| -------------------------------------------------- | --------------------------------------------- | ------------------------------------------------- | ---------------------------------------------------------- |
| `claude plugin install compliance@claude-settings` | `codex plugin add compliance@claude-settings` | Run `agent`, enter `/plugin`, and install by name | `uv run .github/scripts/antigravity.py install compliance` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/compliance --skill '*'
```

Run repeatable security, dependency, privacy, and marketplace readiness audits before shipping or submitting for third-party assessments.

- Inspect live HTTPS endpoints for HSTS, CSP, framing headers, cookie flags, wildcard CORS, exposed dotfiles, and legal page routes.
- Run `govulncheck`, `npm audit --omit=dev`, secret scans, encryption/revocation checks, and `Dockerfile` user validation.
- Prepare Google CASA AL1, OAuth demo videos, and Zoom App Marketplace reviews without leaking client secrets.

| Skill                                                                                                   | Purpose                                                     | ZIP                                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`casa-audit`](./plugins/compliance/skills/casa-audit/SKILL.md)                                         | Google CASA AL1, OWASP headers, and Limited Use audit       | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/casa-audit.zip)                     |
| [`google-oauth-verification-demo`](./plugins/compliance/skills/google-oauth-verification-demo/SKILL.md) | Record Google OAuth consent and verify the reviewer journey | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/google-oauth-verification-demo.zip) |
| [`zoom-app-publish`](./plugins/compliance/skills/zoom-app-publish/SKILL.md)                             | Prepare, audit, and submit Zoom Marketplace OAuth apps      | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/zoom-app-publish.zip)               |

Pairs naturally with `qa` and `remote-mcp-skills`.

</details>

<details>
<summary><strong>catch-up</strong> - Refresh active branches or close obsolete pull requests and clean up their worktrees</summary>

| Claude Code | Codex CLI | Cursor | Antigravity CLI |
| --- | --- | --- | --- |
| `claude plugin install catch-up@claude-settings` | `codex plugin add catch-up@claude-settings` | Run `agent`, enter `/plugin`, and install by name | `uv run .github/scripts/antigravity.py install catch-up` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/catch-up --skill '*'
```

Ask “catch me up” when you return to an old task. Adapted from [Tstack's Catch Up](https://github.com/t3dotgg/tstack/tree/main/skills/catch-up).

- Checks current code and pull requests to see whether the task still matters.
- If the approach still fits, rebases the branch, runs focused checks and updates an open PR with `--force-with-lease`.
- If the task is obsolete, closes its own PRs and obsolete issues, posts any handoff, removes clean task worktrees and settles the thread in T3 Code.

Saying “catch up” authorizes these actions automatically.

**Skills** (ZIP for claude.ai, Claude Code, Cursor, Codex, VS Code):

| Skill | Description | ZIP |
| --- | --- | --- |
| [`catch-up`](./plugins/catch-up/skills/catch-up/SKILL.md) | Refresh active work or clean up a finished task | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/catch-up.zip) |

</details>

<details>
<summary><strong>test-audit</strong> - Keep only tests that catch real bugs, and prune ones that just restate the code</summary>

| Claude Code                                        | Codex CLI                                     | Cursor                                            | Antigravity CLI                                            |
| -------------------------------------------------- | --------------------------------------------- | ------------------------------------------------- | ---------------------------------------------------------- |
| `claude plugin install test-audit@claude-settings` | `codex plugin add test-audit@claude-settings` | Run `agent`, enter `/plugin`, and install by name | `uv run .github/scripts/antigravity.py install test-audit` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/test-audit --skill '*'
```

The test review playbook from [openclaw/openclaw](https://github.com/openclaw/openclaw), adapted to work in any repository.

- Before a new test lands, it must name the bug it catches and why existing tests miss it.
- Finds tests that copy source, mock the behavior they assert, or repeat a stronger test.
- Deletes test-only exports and dead code once their last test is gone.
- A bundled script lists candidates first: test-only seams, single-script test files, source greps under build guards, assertion-free or gated tests, and unit mocks that overlap QA journeys.
- A campaign mode prunes a whole subsystem's tests with a per-test ledger and a final review for lost coverage.

**Skills** (ZIP for claude.ai, Claude Code, Cursor, Codex, VS Code):

| Skill                                                           | Description                                          | ZIP                                                                                                                                                               |
| --------------------------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`test-audit`](./plugins/test-audit/skills/test-audit/SKILL.md) | Gate new tests and prune low-value or duplicate ones | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/test-audit.zip) |

</details>

<details>
<summary><strong>designmd-skills</strong> - Create, extract, and audit structured DESIGN.md design systems across repos</summary>

| Claude Code                                             | Codex CLI                                          | Cursor                                            | Antigravity CLI                                                 |
| ------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------- | --------------------------------------------------------------- |
| `claude plugin install designmd-skills@claude-settings` | `codex plugin add designmd-skills@claude-settings` | Run `agent`, enter `/plugin`, and install by name | `uv run .github/scripts/antigravity.py install designmd-skills` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/designmd-skills --skill '*'
```

Keep visual tokens, typography, contrast ratios, and component rules in a single Google-spec `DESIGN.md` contract across repositories.

- [`design-md`](./plugins/designmd-skills/skills/design-md/SKILL.md): Author and maintain Google-format `DESIGN.md` specs (`version: alpha`) and run the bundled zero-dependency `audit-design-md.mjs` checker across repos.
- [`extract-design-md`](./plugins/designmd-skills/skills/extract-design-md/SKILL.md): Synced from [google-labs-code/stitch-skills](https://github.com/google-labs-code/stitch-skills) to extract design tokens and `DESIGN.md` specs from frontend codebases or live URLs.

| Skill                                                                              | Description                                                         | ZIP                                                                                                                                                                      |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`design-md`](./plugins/designmd-skills/skills/design-md/SKILL.md)                 | Author, align, and audit Google-spec `DESIGN.md` design systems     | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/design-md.zip)         |
| [`extract-design-md`](./plugins/designmd-skills/skills/extract-design-md/SKILL.md) | Extract `DESIGN.md` design tokens from source code or rendered URLs | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/extract-design-md.zip) |

Pairs naturally with `frontend-design-skills`.

</details>

<details>
<summary><strong>onepassword-skills</strong> - Manage logins, 2FA, and API keys across coding machines with 1Password.</summary>

| Claude Code                                                | Codex CLI                                             | Cursor                                            | Antigravity CLI                                                    |
| ---------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------ |
| `claude plugin install onepassword-skills@claude-settings` | `codex plugin add onepassword-skills@claude-settings` | Run `agent`, enter `/plugin`, and install by name | `uv run .github/scripts/antigravity.py install onepassword-skills` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/onepassword-skills --skill '*'
```

Manage browser logins, 2FA codes, `"sign in with"` SSO links, OAuth secrets, and API keys across Linux servers and macOS laptops from one shared 1Password `agent-vault` without printing raw credentials.

- Set up `op` and read-only Service Accounts across Linux non-interactive shells, macOS `~/.zshenv`, LaunchAgents (`launchctl setenv`), and T3 Code secret providers.
- Automate unattended `zendriver` Google and TOTP logins cleanly via in-memory reads and `op --otp`, falling back to `agent-browser eval --stdin` for interactive Chrome sessions.
- Inject runtime secrets without `.env` copies using `op run` and `op inject` after pruning dead HTTP `401` and superseded tokens, while organizing `agent-vault` with intact passkeys and cross-vault SSO targets.

**Skills** (ZIP for claude.ai, Claude Code, Cursor, Codex, VS Code):

| Skill                                                                     | Description                                                             | ZIP                                                                                                                                                                             |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`setup`](./plugins/onepassword-skills/skills/setup/SKILL.md)             | Install `op`, configure Service Accounts across Linux/macOS and T3      | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/onepassword-skills-setup.zip) |
| [`onepassword`](./plugins/onepassword-skills/skills/onepassword/SKILL.md) | Fill browser logins and 2FA, organize `agent-vault`, run `op run` flows | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/onepassword.zip)              |

Pairs naturally with [`zendriver`](./plugins/zendriver).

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

- [Claude Code](https://github.com/anthropics/claude-code) - Official CLI for Claude
- [Claude Code Plugins](https://code.claude.com/docs/en/plugins-reference) - Plugin format reference
- [Anthropic Skills](https://github.com/anthropics/skills) - Official skill examples
- [OpenAI Codex](https://github.com/openai/codex) - Official CLI for Codex
- [Codex Plugins](https://developers.openai.com/plugins/build/plugins) - Plugin format reference
- [Antigravity CLI](https://antigravity.google/docs/getting-started) - Official CLI for Antigravity
- [Antigravity Plugins](https://antigravity.google/docs/plugins) - Plugin format reference
- [Cursor Plugins](https://cursor.com/docs/reference/plugins) - Plugin format reference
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
