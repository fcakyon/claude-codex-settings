<div align="center">

[![My agent said it worked. Watch the plugin quests.](https://github.com/user-attachments/assets/2dc574e0-ef36-4633-b1a4-826290917473)](https://claudesettings.com/#quests)

**Plugins and skills for Claude Code, Codex, Cursor and Antigravity.**

Catch regressions, test the UI on a phone, and show what changed in your pull request.

[Install](#installation) · [Explore plugins](#plugins) · [Configuration](#configuration) · [Setup guides](https://claudesettings.com) · [Skill ZIPs](https://claudesettings.com/skills/)

[![Claude Code](https://img.shields.io/badge/Claude_Code-Plugin-blue)](#installation)
[![Codex CLI](https://img.shields.io/badge/Codex_CLI-Plugin-green)](#installation)
[![Cursor](https://img.shields.io/badge/Cursor-Plugin-purple)](#installation)
[![Antigravity CLI](https://img.shields.io/badge/Antigravity_CLI-Plugin-blue)](#installation)

</div>

## Installation

Choose your tool and install one plugin to start. Replace the plugin name in the example to try another.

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

[Browse the searchable directory](https://agentplugins.net) or jump to a walkthrough.

<!-- walkthroughs -->

| Plugin | What it does | Demo |
| --- | --- | --- |
| [capture](https://claudesettings.com/plugins/capture/) | Capture walkthroughs and screenshots for GitHub | [Watch](https://github.com/user-attachments/assets/07bad40c-c485-42d5-8a0d-3c3527475b72) |
| [github-dev](https://claudesettings.com/plugins/github-dev/) | GitHub issues, commits and pull request skills | [Watch](https://github.com/user-attachments/assets/9ce6284b-86e2-4763-b714-8f6e63e06650) |
| [humanize](https://claudesettings.com/plugins/humanize/) | Write naturally and remove generic AI phrasing | [Watch](https://github.com/user-attachments/assets/a1893bb9-d508-4c7d-a240-196d251faaa8) |
| [qa](https://claudesettings.com/plugins/qa/) | Run real app journeys with reusable QA tooling | [Watch](https://github.com/user-attachments/assets/f3ac652c-6c6f-4b54-b29d-f33ff22b48f9) |
| [code-review](https://claudesettings.com/plugins/code-review/) | Code review for diffs, branches and pull requests | [Watch](https://github.com/user-attachments/assets/6400dc75-a871-4a14-a645-0d9050e0ae30) |
| [simplify](https://claudesettings.com/plugins/simplify/) | Simplify code changes before committing | [Watch](https://github.com/user-attachments/assets/6a978158-3f49-4d8e-8f73-2f822f3c46d1) |
| [zendriver](https://claudesettings.com/plugins/zendriver/) | Unattended stealth Chrome testing and browser login | [Watch](https://github.com/user-attachments/assets/b66859da-deb5-44ce-b679-2b7d9aabcca0) |

<!-- end-walkthroughs -->

Expand a plugin below for install commands, example prompts and downloads.

[Browse all skill ZIPs](https://github.com/fcakyon/claude-codex-settings/releases/latest) or download individual skills below. Each ZIP contains one skill and its supporting files.

<details>
<summary><strong><a href="https://claudesettings.com/plugins/capture/">capture</a></strong> - Record, edit, and share demos and annotated screenshots.</summary>

<!-- quest -->
[![Plan walkthroughs, record and edit demos, and annotate screenshots offline after a one-time Cirro setup.](https://github.com/user-attachments/assets/90581b0d-0a04-4cad-b7d9-51654c5e492f)](https://github.com/user-attachments/assets/07bad40c-c485-42d5-8a0d-3c3527475b72)
<!-- end-quest -->

| Claude Code                                     | Codex CLI                                  | Cursor                                            | Antigravity CLI                                         |
| ----------------------------------------------- | ------------------------------------------ | ------------------------------------------------- | ------------------------------------------------------- |
| `claude plugin install capture@claude-settings` | `codex plugin add capture@claude-settings` | Run `agent`, enter `/plugin`, and install by name | `uv run .github/scripts/antigravity.py install capture` |

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/capture --skill '*'
```

Plan a walkthrough, record the app, annotate screenshots, and edit or share the result. Capture downloads the Cirro build for your OS on first use. Recording and editing run offline after setup.

- [Plan a demo](https://claudesettings.com/plugins/capture/skills/plan-demo/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/plan-demo.zip) and [check or set your PR demo preference](https://claudesettings.com/plugins/capture/skills/check-auto-capture/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/check-auto-capture.zip)
- [Set up Cirro](https://claudesettings.com/plugins/capture/skills/cirro-setup/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/cirro-setup.zip), [record a demo](https://claudesettings.com/plugins/capture/skills/capture-demo-video/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/capture-demo-video.zip), or [capture a screenshot](https://claudesettings.com/plugins/capture/skills/capture-screenshot/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/capture-screenshot.zip)
- [Edit a demo](https://claudesettings.com/plugins/capture/skills/create-demo-video/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/create-demo-video.zip), [offer a PR demo](https://claudesettings.com/plugins/capture/skills/offer-pr-demo/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/offer-pr-demo.zip), or [share reviewed media](https://claudesettings.com/plugins/capture/skills/share-demo-video/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/share-demo-video.zip)

Pairs naturally with `github-dev` for pull requests and issues.

<!-- skill-examples capture -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `capture-demo-video` | Record inviting sam@example.com from the Settings page at localhost:3000. Start before the Invite click and end when the pending invite appears. | A captioned MP4 showing the whole invite flow with a visible pointer, plus a contact sheet to review. |
| `capture-screenshot` | Compare the pricing page on main and on this branch at 390px wide in dark mode. Highlight the new annual billing toggle. | Matching before and after screenshots at the same scale, with the billing toggle highlighted in the new version. |
| `check-auto-capture` | Stop offering demos after I open pull requests on this machine. Tell me what the setting was before. | Your previous preference reported and the local setting saved as never. You can still ask for a recording directly. |
| `cirro-setup` | Set up Cirro on this Ubuntu 24.04 machine and check that it runs before I record a demo. | The pinned Cirro build in your user cache, with its checksum matched and a doctor report on the install. |
| `create-demo-video` | Edit onboarding.mov: cut the pause between 0:12 and 0:20, caption the Import CSV step and mask the email in the top-right corner. | A trimmed video with the caption and email mask in place, plus still frames to check both edits. |
| `offer-pr-demo` | I opened PR 214, which adds drag-to-reorder to the task list. Check whether reviewers need a demo and offer the right one. | One specific offer, such as a short video of a task being dragged, or a note that the PR already shows it. |
| `plan-demo` | Write a shot list for a 20-second PR demo of restoring a deleted note from Trash. Include the test data and a caption for each step. | A recording plan with the starting screen, each click, its caption, the pauses and the restored note as the final shot. |
| `share-demo-video` | Attach /tmp/demo/after.mp4 to PR 214 under the Demo heading and confirm that it plays there. | PR 214 with an inline video under Demo, its existing text unchanged and the uploaded file opened to check playback. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/code-review/">code-review</a></strong> - Find bugs in code changes, with optional local fixes and review comments</summary>

<!-- quest -->
[![Review diffs, branches and pull requests across coding agents. Apply fixes locally or post to GitHub and GitLab.](https://github.com/user-attachments/assets/4a58b997-a479-4f4f-ab4f-8e485a7909a8)](https://github.com/user-attachments/assets/6400dc75-a871-4a14-a645-0d9050e0ae30)
<!-- end-quest -->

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
| [`code-review`](https://claudesettings.com/plugins/code-review/skills/code-review/) | Verify regressions in a diff and report them by impact | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/code-review.zip) |

<!-- skill-examples code-review -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `code-review` | Review this branch against main at high effort. Pay attention to the refund logic in src/billing and leave the code unchanged. | Verified bugs ranked by severity, each with a file, a line and the input or state that triggers it. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/simplify/">simplify</a></strong> - Review changed code for reuse, redundancy, and over-engineering, then apply fixes</summary>

<!-- quest -->
[![Review changed code for reuse, extra complexity, wasted work and misplaced logic before committing your diff.](https://github.com/user-attachments/assets/f6adab50-5a9d-456d-a2d5-5b656d9dec19)](https://github.com/user-attachments/assets/6a978158-3f49-4d8e-8f73-2f822f3c46d1)
<!-- end-quest -->

| Codex CLI                                   | Cursor                                            | Antigravity CLI                                          |
| ------------------------------------------- | ------------------------------------------------- | -------------------------------------------------------- |
| `codex plugin add simplify@claude-settings` | Run `agent`, enter `/plugin`, and install by name | `uv run .github/scripts/antigravity.py install simplify` |

Use `simplify` in Codex, Cursor, or Antigravity to review your staged or committed diff for reuse, simplification, efficiency, and fix placement. The skill reviews all four angles in parallel and applies the cleanups.

**Skills:**

- [`simplify`](https://claudesettings.com/plugins/simplify/skills/simplify/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/simplify.zip) - review the changed diff across four angles and apply the fixes

**Hooks:**

- [`guard.py`](./plugins/simplify/hooks/scripts/guard.py) - Require a completed /simplify run before each commit in Claude Code, Codex or Antigravity, unless you explicitly ask to skip it for one commit

<!-- skill-examples simplify -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `simplify` | Simplify my staged changes to the invoice export before I commit. | Duplicate code, extra state and wasted work removed from the diff, with a note on each suggestion skipped. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/humanize/">humanize</a></strong> - Write naturally and block AI buzzwords in files, commits, and messages</summary>

<!-- quest -->
[![Revise docs, UI copy and messages into clear, natural prose and remove generic AI phrasing from edited text.](https://github.com/user-attachments/assets/e71d70ee-70db-4306-bbc2-9aea120e3f8a)](https://github.com/user-attachments/assets/a1893bb9-d508-4c7d-a240-196d251faaa8)
<!-- end-quest -->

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
| [`humanize`](https://claudesettings.com/plugins/humanize/skills/humanize/) | Avoid common AI writing patterns with examples | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/humanize.zip) |

**Hooks:**

- [`humanize.py`](./plugins/humanize/hooks/scripts/humanize.py) - blocks matched marks, buzzwords, and cliches before a Write or Edit lands

<!-- skill-examples humanize -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `humanize` | Make this sound like a person wrote it: We are thrilled to announce a transformative new dashboard that empowers teams to seamlessly unlock insights. | A plain rewrite in your tone that says what the dashboard does, plus a question about any fact the original leaves out. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/fable-advisor/">fable-advisor</a></strong> - Get a second opinion from Claude Fable 5.1 before big decisions</summary>

| Codex CLI                                        | Cursor                                            | Antigravity CLI                                               |
| ------------------------------------------------ | ------------------------------------------------- | ------------------------------------------------------------- |
| `codex plugin add fable-advisor@claude-settings` | Run `agent`, enter `/plugin`, and install by name | `uv run .github/scripts/antigravity.py install fable-advisor` |

Ask a Fable 5.1 reviewer to challenge a plan or conclusion from Codex, Cursor, or Antigravity. The skill calls Fable through an authenticated Claude CLI.

**Skills:**

- [`fable-advisor`](https://claudesettings.com/plugins/fable-advisor/skills/fable-advisor/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/fable-advisor.zip) - Request a focused second opinion from Fable

<!-- skill-examples fable-advisor -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `fable-advisor` | Ask Fable to challenge my plan to replace Redis locks with Postgres advisory locks in src/jobs/lock.ts. We run 12 workers through PgBouncer. | Fable's verdict on the lock change, the code it checked and any PgBouncer risk to settle before you edit. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/codex-advisor/">codex-advisor</a></strong> - Get a second opinion from GPT-6 Astra via Codex CLI before big decisions</summary>

| Claude Code                                           | Codex CLI                                        | Antigravity CLI                                               |
| ----------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------- |
| `claude plugin install codex-advisor@claude-settings` | `codex plugin add codex-advisor@claude-settings` | `uv run .github/scripts/antigravity.py install codex-advisor` |

Ask GPT-6 Astra to challenge a plan before you build it. Claude Code attaches the recent conversation, so "ask the codex advisor" is enough. Codex, Cursor, and Antigravity reach the same reviewer. Needs the Codex CLI signed in.

**Agents:**

- [`codex-advisor`](./plugins/codex-advisor/claude-agents/codex-advisor.md) - Sends the recent conversation to GPT-6 Astra and returns the verdict verbatim

**Skills:**

- [`codex-advisor`](https://claudesettings.com/plugins/codex-advisor/skills/codex-advisor/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/codex-advisor.zip) - Routes Claude Code to its native agent and other tools to `codex exec`

<!-- skill-examples codex-advisor -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `codex-advisor` | Get a GPT second opinion on docs/sharding-plan.md. Is tenant_id a safe shard key if one customer owns 40% of our rows? | GPT's verdict on the shard key, its evidence from the repo and any claim that conflicts with your files. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/adhd-output-style/">adhd-output-style</a></strong> - Use fewer output tokens with short steps, quick insights, and clear next actions</summary>

| Claude Code                                               | Codex CLI                                            | Antigravity CLI                                                   |
| --------------------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------- |
| `claude plugin install adhd-output-style@claude-settings` | `codex plugin add adhd-output-style@claude-settings` | `uv run .github/scripts/antigravity.py install adhd-output-style` |

Cuts filler and keeps output token use down with the answer or next step first, one-action-per-step lists, concrete time estimates, a single under-two-minute next action, and short teaching notes while coding. Claude Code applies the output style automatically. Codex, Cursor, and Antigravity CLI expose the same instructions as an `adhd-output-style` skill because they do not support plugin output styles.

**Output styles:**

- [`ADHD Explanatory`](./plugins/adhd-output-style/output-styles/adhd-explanatory.md) - Low-token ADHD formatting plus educational Insight blocks while coding

**Skills** (ZIP for claude.ai, Claude Code, Cursor, Codex, VS Code):

| Skill                                                                                | Description                                                       | ZIP                                                                                                                                                                      |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`adhd-output-style`](https://claudesettings.com/plugins/adhd-output-style/skills/adhd-output-style/) | Apply the same reply format in Codex, Cursor, and Antigravity CLI | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/adhd-output-style.zip) |

<!-- skill-examples adhd-output-style -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `adhd-output-style` | Use ADHD output while you help me move this Express app from Node 18 to Node 22. Give me one action per step. | A numbered upgrade plan of up to five steps with time estimates, ending in one action that takes under two minutes. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/intelligent-compact/">intelligent-compact</a></strong> - Keep file paths, root causes, and open questions through auto-summaries</summary>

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
<summary><strong><a href="https://claudesettings.com/plugins/claude-telemetry-hooks/">claude-telemetry-hooks</a></strong> - Track Claude Code usage, rejections, and session stats in one dashboard</summary>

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
<summary><strong><a href="https://claudesettings.com/plugins/anthropic-office-skills/">anthropic-office-skills</a></strong> - Official Anthropic PDF, Word, PowerPoint, Excel skills</summary>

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
| [`pdf`](https://claudesettings.com/plugins/anthropic-office-skills/skills/pdf/)   | PDF processing (read, merge, split, create, OCR, forms) | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/anthropic-pdf.zip) |
| [`pptx`](https://claudesettings.com/plugins/anthropic-office-skills/skills/pptx/) | PowerPoint presentation building and editing            | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/pptx.zip)          |
| [`xlsx`](https://claudesettings.com/plugins/anthropic-office-skills/skills/xlsx/) | Excel spreadsheet processing with formulas              | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/xlsx.zip)          |
| [`docx`](https://claudesettings.com/plugins/anthropic-office-skills/skills/docx/) | Word document creation and editing                      | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/docx.zip)          |

<!-- skill-examples anthropic-office-skills -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `docx` | In consulting-agreement.docx, change the payment term from 30 to 45 days and the notice period from 2 to 4 weeks. Show both as tracked changes. | A Word file with both edits as tracked changes you can accept or reject, with the original formatting kept. |
| `pdf` | Combine the 12 scanned receipts in receipts/ into one searchable PDF, ordered by receipt date. | A 12-receipt PDF in date order with selectable text, plus a list of any dates that need a manual check. |
| `pptx` | Use brand-template.pptx to turn q3-review.md into an 8-slide deck. Put the revenue table on slide 4 as a native chart and add speaker notes. | An editable 8-slide PowerPoint file in your template, with a native revenue chart and notes on every slide. |
| `xlsx` | Clean up orders.csv: remove duplicate order IDs and fix the mixed date formats. Then add a sheet that totals revenue by month and region. | An Excel workbook with a cleaned Orders sheet and a Summary sheet whose totals are live formulas. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/openai-office-skills/">openai-office-skills</a></strong> - Official OpenAI PDF, Word, PowerPoint, Excel skills</summary>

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
| [`pdf`](https://claudesettings.com/plugins/openai-office-skills/skills/pdf/)                 | PDF generation and extraction with visual review    | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/openai-pdf.zip)  |
| [`slides`](https://claudesettings.com/plugins/openai-office-skills/skills/slides/)           | Slide deck creation with PptxGenJS                  | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/slides.zip)      |
| [`spreadsheet`](https://claudesettings.com/plugins/openai-office-skills/skills/spreadsheet/) | Spreadsheet processing with formulas and formatting | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/spreadsheet.zip) |
| [`doc`](https://claudesettings.com/plugins/openai-office-skills/skills/doc/)                 | Word document creation and editing                  | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/doc.zip)         |

<!-- skill-examples openai-office-skills -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `doc` | Turn notes/kickoff.md into a two-page Word project brief with a title block, a milestones table and page numbers. Save it as project-brief.docx. | An editable project-brief.docx with real heading styles and a native table, checked page by page for clipped text and bad page breaks. |
| `pdf` | Extract the line items from the 12 invoices in invoices/ into one CSV, then make a one-page PDF summary with totals per supplier. | A CSV with one row per line item and its source file, plus a one-page PDF summary checked visually for alignment and legibility. |
| `slides` | Build a six-slide PowerPoint deck from q3-review.md for our board. Use a native bar chart for revenue by region so finance can edit it. | An editable 16:9 PowerPoint file with six slides and a native chart, its PptxGenJS source, and rendered slides checked for overflow. |
| `spreadsheet` | Turn expenses-2026.csv into an Excel workbook with a monthly summary by category and a chart. Use formulas so new rows update the totals. | An .xlsx workbook with the raw data, a formula-driven summary sheet and a native Excel chart, checked for formula errors and clipped text. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/python-skills/">python-skills</a></strong> - Python best practices from PEP 8, Zen of Python, Google style, and Effective Python</summary>

| Claude Code                                           | Codex CLI                                        | Antigravity CLI                                               |
| ----------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------- |
| `claude plugin install python-skills@claude-settings` | `codex plugin add python-skills@claude-settings` | `uv run .github/scripts/antigravity.py install python-skills` |

Python coding guidelines grounded in authoritative sources: PEP 8, PEP 20 (Zen of Python), Google Python Style Guide, and Brett Slatkin's "Effective Python" (3rd ed.). Covers code integration, idiomatic patterns, YAGNI anti-abstraction rules, Google-style docstrings, and 18 before/after code examples.

**Skills** (ZIP for claude.ai, Claude Code, Cursor, Codex, VS Code):

| Skill                                                                            | Description                                 | ZIP                                                                                                                                                                      |
| -------------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`python-guidelines`](https://claudesettings.com/plugins/python-skills/skills/python-guidelines/) | Core rules, self-tests, and reference index | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/python-guidelines.zip) |

**Reference files:**

- [`zen-of-python.md`](./plugins/python-skills/skills/python-guidelines/references/zen-of-python.md) - Full PEP 20 with annotations
- [`google-style-guide.md`](./plugins/python-skills/skills/python-guidelines/references/google-style-guide.md) - Curated sections with source URLs
- [`idiomatic-patterns.md`](./plugins/python-skills/skills/python-guidelines/references/idiomatic-patterns.md) - 18 patterns with before/after code
- [`effective-python-tips.md`](./plugins/python-skills/skills/python-guidelines/references/effective-python-tips.md) - Key tips from 3rd edition

<!-- skill-examples python-skills -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `python-guidelines` | Refactor export_report.py to use pathlib, inline the single-use variables and add Google-style docstrings. | A smaller export_report.py that reuses your existing helpers and documents every argument and return value. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/swift-skills/">swift-skills</a></strong> - Review SwiftUI, concurrency, testing, macOS patterns and notarized Mac releases.</summary>

Review SwiftUI, Swift Concurrency and Swift Testing changes, follow macOS AppKit patterns, audit SwiftUI source and verify Developer ID, notarization and Sparkle updates for Mac releases.

| Claude Code                                          | Codex CLI                                       | Antigravity CLI                                              |
| ---------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------ |
| `claude plugin install swift-skills@claude-settings` | `codex plugin add swift-skills@claude-settings` | `uv run .github/scripts/antigravity.py install swift-skills` |

| Skill                                                                                     | What it does                                              | Download                                                                                                    |
| ----------------------------------------------------------------------------------------- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| [`swiftui-best-practices`](https://claudesettings.com/plugins/swift-skills/skills/swiftui-best-practices/) | SwiftUI development and review guidance                   | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/swiftui-best-practices.zip) |
| [`swift-concurrency`](https://claudesettings.com/plugins/swift-skills/skills/swift-concurrency/)           | Async/await, actors, Sendable and Swift 6 migration       | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/swift-concurrency.zip)      |
| [`swift-testing`](https://claudesettings.com/plugins/swift-skills/skills/swift-testing/)                   | Macros, parameterized suites, traits and XCTest migration | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/swift-testing.zip)          |
| [`macos-app-patterns`](https://claudesettings.com/plugins/swift-skills/skills/macos-app-patterns/)         | AppKit/SwiftUI coordinators, overlays and test isolation  | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/macos-app-patterns.zip)     |
| [`swiftui-audit`](https://claudesettings.com/plugins/swift-skills/skills/swiftui-audit/)                   | Find SwiftUI API and identity issues                      | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/swiftui-audit.zip)          |
| [`macos-release`](https://claudesettings.com/plugins/swift-skills/skills/macos-release/)                   | Verify signing, notarization and updates                  | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/macos-release.zip)          |

Pairs naturally with `apple-app-skills` for App Store and TestFlight releases.

Upstreams: [twostraws/SwiftUI-Agent-Skill](https://github.com/twostraws/SwiftUI-Agent-Skill), [AvdLee/Swift-Concurrency-Agent-Skill](https://github.com/AvdLee/Swift-Concurrency-Agent-Skill), [AvdLee/Swift-Testing-Agent-Skill](https://github.com/AvdLee/Swift-Testing-Agent-Skill)

<!-- skill-examples swift-skills -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `macos-release` | Sign and notarize Notes Buddy 2.1, then check the DMG against our Sparkle feed before I publish it. | A signed, stapled DMG with its signature, version, file size and Sparkle key checked against the feed. |
| `swiftui-audit` | Scan Sources/App for deprecated SwiftUI modifiers and index-based ForEach IDs. Our target is iOS 17. | Findings by file and line, split into direct replacements and cases that need your decision. |
| `swiftui-best-practices` | Review CheckoutView.swift for VoiceOver, Dynamic Type and state handling on iOS 18. | Line-by-line issues with before and after code, followed by the fixes to make first. |
| `swift-concurrency` | Swift 6 says sending ImageCache risks causing data races in ThumbnailLoader.swift. Fix it without using @unchecked Sendable. | The smallest safe isolation change, with the project's concurrency settings and the reason it removes the race. |
| `swift-testing` | Convert PriceFormatterTests.swift from XCTest to Swift Testing and merge the six currency tests into one. | One parameterized test covering all six currencies with #expect, safe to run in parallel. |
| `macos-app-patterns` | Buttons in our menu bar popover ignore the first click when another app is in front. Find and fix the cause. | A fix that keeps the popover open through the click, checked with real mouse events while another app is active. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/apple-app-skills/">apple-app-skills</a></strong> - Build, test, sign, and ship iOS and Mac apps to TestFlight and the App Store.</summary>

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
| [`mobilebuildmcp-cli`](https://claudesettings.com/plugins/apple-app-skills/skills/mobilebuildmcp-cli/) | Build, test, run and debug Apple apps                | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/mobilebuildmcp-cli.zip) |
| [`asc`](https://claudesettings.com/plugins/apple-app-skills/skills/asc/)                               | Sign, build, TestFlight, notarize and ship via `asc` | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/asc.zip)                |

Skills come from [rorkai/app-store-connect-cli-skills](https://github.com/rorkai/app-store-connect-cli-skills) and [getsentry/MobileBuildMCP](https://github.com/getsentry/MobileBuildMCP). Pairs naturally with `swift-skills`.

<!-- skill-examples apple-app-skills -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `mobilebuildmcp-cli` | Build and run the Trailmark scheme on an iPhone simulator, tap Save on the first trail and capture the logs for the crash that follows. | The app running in the simulator, a screenshot from before the tap and the log lines around the crash. |
| `asc` | Upload build/Trailmark.ipa to TestFlight, wait for processing, then give the Beta Testers group access with the test note: Try offline maps. | A processed TestFlight build assigned to Beta Testers with your test note, plus its build ID and status. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/typescript-skills/">typescript-skills</a></strong> - TypeScript type safety and coding practices</summary>

Use practical examples to model types and validate data at application boundaries.

| Claude Code                                               | Codex CLI                                            | Antigravity CLI                                                   |
| --------------------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------- |
| `claude plugin install typescript-skills@claude-settings` | `codex plugin add typescript-skills@claude-settings` | `uv run .github/scripts/antigravity.py install typescript-skills` |

| Skill                                                                                                | What it does                                            | Download                                                                                                       |
| ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| [`typescript-best-practices`](https://claudesettings.com/plugins/typescript-skills/skills/typescript-best-practices/) | Type safety, boundary validation and practical examples | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/typescript-best-practices.zip) |

<!-- skill-examples typescript-skills -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `typescript-best-practices` | Our Payment type has optional error, receiptUrl and refundedAt fields. Make impossible combinations fail to compile. | A Payment union with one shape per status, API data validated on entry and every status handled. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/heroui-skills/">heroui-skills</a></strong> - HeroUI for web and mobile apps</summary>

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
| [heroui-react](https://claudesettings.com/plugins/heroui-skills/skills/heroui-react/)         | Build and theme React interfaces with HeroUI v3  | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/heroui-react.zip)     |
| [heroui-migration](https://claudesettings.com/plugins/heroui-skills/skills/heroui-migration/) | Migrate React apps from HeroUI v2 to v3          | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/heroui-migration.zip) |
| [heroui-native](https://claudesettings.com/plugins/heroui-skills/skills/heroui-native/)       | Build React Native interfaces with HeroUI Native | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/heroui-native.zip)    |

<!-- skill-examples heroui-skills -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `heroui-react` | Add an Invite teammate dialog to our Vite app with HeroUI v3. It needs an email field, a role select and a disabled state while sending. | A React dialog component built from HeroUI v3 parts, with labeled fields, email validation and a pending state on the submit button. |
| `heroui-migration` | Migrate src/components/UserModal.tsx and SettingsCard.tsx from HeroUI v2 to v3. The rest of the app has to stay on v2 for now. | Both components rewritten with v3 compound parts, onPress and useOverlayState, plus a package setup that lets v2 and v3 run side by side. |
| `heroui-native` | Build a sign-in screen for our Expo app with HeroUI Native. It needs email and password fields, inline errors, and light and dark themes. | A React Native screen built with HeroUI Native fields and buttons, validation messages under each field, and theme colors for both modes. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/react-skills/">react-skills</a></strong> - Official React, Next.js, and React Native best practices</summary>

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
| [`composition-patterns`](https://claudesettings.com/plugins/react-skills/skills/composition-patterns/)     | React composition patterns: compound components, render props, context | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/composition-patterns.zip)   |
| [`react-best-practices`](https://claudesettings.com/plugins/react-skills/skills/react-best-practices/)     | 64 React/Next.js performance rules from Vercel Engineering             | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/react-best-practices.zip)   |
| [`react-native-skills`](https://claudesettings.com/plugins/react-skills/skills/react-native-skills/)       | 35+ React Native/Expo rules for performance and animations             | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/react-native-skills.zip)    |
| [`react-view-transitions`](https://claudesettings.com/plugins/react-skills/skills/react-view-transitions/) | View Transition API for page/route animations                          | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/react-view-transitions.zip) |

<!-- skill-examples react-skills -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `composition-patterns` | Our Card component takes isCompact, isEditable, hasFooter and showAvatar. Replace those props with composable parts. | Card parts such as Card.Header and Card.Footer, with every existing usage updated and the four props removed. |
| `react-best-practices` | Our Next.js dashboard page awaits user, orders and invoices one after another. Review it and fix the slow parts. | Independent requests running in parallel, slow sections streamed with Suspense, and a reason for each change. |
| `react-native-skills` | The 2,000-item product list in our Expo app stutters while scrolling. Fix ProductList.tsx. | A FlashList version with memoized rows, stable callbacks and list images served through expo-image. |
| `react-view-transitions` | Animate each product photo from the grid into its detail page in our Next.js shop, and reverse it on back. | A shared photo transition in both directions, with motion turned off for people who prefer reduced motion. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/zendriver/">zendriver</a></strong> - Run unattended stealth Chrome sessions, logins, and browser tests with zendriver.</summary>

<!-- quest -->
[![Automate Chrome with zendriver and uv for unattended tests, anti-bot pages and 1Password TOTP sign-in flows.](https://github.com/user-attachments/assets/07896e86-0334-4bb9-a88f-ccb1706dfde6)](https://github.com/user-attachments/assets/b66859da-deb5-44ce-b679-2b7d9aabcca0)
<!-- end-quest -->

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
| [`zendriver`](https://claudesettings.com/plugins/zendriver/skills/zendriver/) | Run unattended Chrome tests, Google TOTP logins, and isolated stealth browser runs | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/zendriver.zip) |

Pairs naturally with [`onepassword-skills`](./plugins/onepassword-skills).

<!-- skill-examples zendriver -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `zendriver` | Sign in to Google on our Linux server with the QA account in 1Password, then screenshot our app's dashboard. | A dashboard screenshot and a saved Chrome profile for later runs, with no password or code printed. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/agent-browser/">agent-browser</a></strong> - Drive browsers and Electron apps, dogfood sites, and turn websites into API clients</summary>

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
| [`agent-browser`](https://claudesettings.com/plugins/agent-browser/skills/agent-browser/) | Browser automation: navigation, forms, clicking, screenshots, auth, sessions | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/agent-browser.zip) |
| [`electron`](https://claudesettings.com/plugins/agent-browser/skills/electron/)           | Automate Electron desktop apps (VS Code, Slack, Discord, Figma, Notion)      | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/electron.zip)      |
| [`derive-client`](https://claudesettings.com/plugins/agent-browser/skills/derive-client/) | Build a direct API client from a site's recorded browser traffic             | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/derive-client.zip) |
| [`dogfood`](https://claudesettings.com/plugins/agent-browser/skills/dogfood/)             | Explore a web app to find bugs and UX issues                                 | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/dogfood.zip)       |
| [`webmcp-gen`](https://claudesettings.com/plugins/agent-browser/skills/webmcp-gen/)       | Expose a page's workflows as WebMCP tools                                    | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/webmcp-gen.zip)    |

**CLI Tool:** [agent-browser](https://github.com/vercel-labs/agent-browser) - install via `npm i -g agent-browser && agent-browser install`

<!-- skill-examples agent-browser -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `agent-browser` | Open books.toscrape.com, go to the Travel category and save every title, price and stock status to travel-books.csv. | travel-books.csv with one row per Travel book, plus a screenshot of the category page to check it against. |
| `derive-client` | Record searches for two different cities on our store locator at localhost:3000, then build a Python CLI that returns stores by city without a browser. | A Python script that takes a city and prints matching stores as JSON, checked with live calls to each endpoint it uses. |
| `dogfood` | Dogfood the checkout at localhost:3000. Focus on coupon codes, address errors and the back button. | dogfood-output/report.md with each issue's severity, numbered repro steps and screenshots, plus videos for interactive bugs. |
| `electron` | Launch VS Code with remote debugging on port 9223, search the open workspace for TODO and screenshot the results panel. | A PNG of the VS Code search panel and a text list of the matching files it shows. |
| `webmcp-gen` | Expose the flight search form at localhost:5173 as a WebMCP tool with origin, destination and date inputs. Prove it returns the same flights as the form. | webmcp.init.js, its manifest and test cases, plus eval-report.md comparing tool calls with the form. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/frontend-design-skills/">frontend-design-skills</a></strong> - Product UI design, testing, and writing skills</summary>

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
| [`product-ui-design`](https://claudesettings.com/plugins/frontend-design-skills/skills/product-ui-design/)                   | Design product flows, polished controls and app-specific design rules             | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/product-ui-design.zip) |
| [`frontend-testing-debugging`](https://claudesettings.com/plugins/frontend-design-skills/skills/frontend-testing-debugging/) | Test rendered apps, debug interactions, and check responsive layouts              | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/frontend-testing-debugging.zip) |
| [`json-render-core`](https://claudesettings.com/plugins/frontend-design-skills/skills/json-render-core/)                     | Define component catalogs, actions and JSON specs                                 | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/json-render-core.zip)           |
| [`json-render-react`](https://claudesettings.com/plugins/frontend-design-skills/skills/json-render-react/)                   | Render interactive AI responses on the web                                        | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/json-render-react.zip)          |
| [`json-render-react-native`](https://claudesettings.com/plugins/frontend-design-skills/skills/json-render-react-native/)     | Render interactive AI responses in React Native and Expo                          | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/json-render-react-native.zip)   |
| [`writing-guidelines`](https://claudesettings.com/plugins/frontend-design-skills/skills/writing-guidelines/)                 | Review interface copy and text for clear, consistent writing                      | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/writing-guidelines.zip)         |

Pairs naturally with `designmd-skills` and `reusable-app-components`.

<!-- skill-examples frontend-design-skills -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `json-render-core` | Define a json-render catalog for our travel assistant with FlightCard, DatePicker and PriceFilter components plus a book_flight action. Generate the system prompt from it. | A typed catalog.ts with Zod props for all three components, the book_flight action, and a generated prompt that limits the model to that catalog. |
| `json-render-react` | Our support chat streams json-render specs. Render the OrderStatus and RefundForm components in React, and call /api/refunds when someone submits the form. | A React registry for both components, a renderer connected to the stream, and a submit handler that posts the form values to /api/refunds. |
| `json-render-react-native` | In our Expo fitness app, render the AI workout plan as native cards with a checkbox per exercise and a Start timer button. | A native catalog and registry, a workout screen that renders the spec, checkboxes bound to state, and a handler that starts the timer. |
| `product-ui-design` | Redesign the billing page in app/billing/page.tsx. People can't find how to change their card, and three buttons all open the same plan dialog. | An updated billing page with one clear route to change the card and one to change the plan, checked on desktop and mobile in light and dark themes. |
| `frontend-testing-debugging` | The Save button on /settings/profile disappears behind the keyboard on my phone. Reproduce it at 390 px, fix it, and check 320 px and desktop too. | A CSS or layout fix, with before and after screenshots at each width and a check that Save can be reached by scrolling and tapping. |
| `writing-guidelines` | Review docs/quickstart.mdx and docs/webhooks.mdx against the writing guidelines. List the problems by line and don't edit the files yet. | Findings grouped by file, each with a line number and the exact wording, heading, list or punctuation to change. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/mongodb-skills/">mongodb-skills</a></strong> - Official MongoDB skills for schema design, queries, indexing, and Atlas Search</summary>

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
| [`mongodb-atlas-stream-processing`](https://claudesettings.com/plugins/mongodb-skills/skills/mongodb-atlas-stream-processing/)     | Atlas stream processing patterns | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/mongodb-atlas-stream-processing.zip)   |
| [`mongodb-connection`](https://claudesettings.com/plugins/mongodb-skills/skills/mongodb-connection/)                               | Connection management            | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/mongodb-connection.zip)                |
| [`mongodb-mcp-setup`](https://claudesettings.com/plugins/mongodb-skills/skills/mongodb-mcp-setup/)                                 | MCP server setup                 | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/mongodb-mcp-setup.zip)                 |
| [`mongodb-natural-language-querying`](https://claudesettings.com/plugins/mongodb-skills/skills/mongodb-natural-language-querying/) | Natural language to queries      | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/mongodb-natural-language-querying.zip) |
| [`mongodb-query-optimizer`](https://claudesettings.com/plugins/mongodb-skills/skills/mongodb-query-optimizer/)                     | Query performance tuning         | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/mongodb-query-optimizer.zip)           |
| [`mongodb-schema-design`](https://claudesettings.com/plugins/mongodb-skills/skills/mongodb-schema-design/)                         | Schema design patterns           | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/mongodb-schema-design.zip)             |
| [`mongodb-search-and-ai`](https://claudesettings.com/plugins/mongodb-skills/skills/mongodb-search-and-ai/)                         | Atlas Search and AI integration  | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/mongodb-search-and-ai.zip)             |

<!-- skill-examples mongodb-skills -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `mongodb-atlas-stream-processing` | Set up Atlas Stream Processing to read the orders topic from Kafka, total sales per store every 5 minutes, and write to analytics.store_sales. | A stream workspace, Kafka and Atlas connections, and a validated processor with a 5-minute window and a dead letter queue for bad messages. |
| `mongodb-connection` | Our Node.js API on AWS Lambda hits the Atlas connection limit during traffic spikes. Review src/db.ts and fix the client setup. | An updated db.ts that reuses one client across warm invocations, with a reason for each pool and timeout value and the metrics to watch. |
| `mongodb-mcp-setup` | Connect the MongoDB MCP server to my Atlas account with a service account. Make it read-only and don't ask me to paste secrets in chat. | Steps to create the service account, the config lines for you to fill in on your machine, read-only mode turned on, and a connection check. |
| `mongodb-natural-language-querying` | In shop.orders, find the 10 customers who spent the most in November 2026. Leave out refunded orders and show each customer's order count. | A read-only aggregation pipeline that uses field names checked against your schema, with a short explanation of each stage. |
| `mongodb-query-optimizer` | This query is slow: db.orders.find({status: 'open', region: 'EU'}).sort({createdAt: -1}).limit(50). Check its explain output and suggest an index. | A diagnosis from the explain output and current indexes, a compound index definition, and its effect on scanning, sorting and writes. |
| `mongodb-schema-design` | Design a MongoDB schema for a blog with authors, posts and comments. Some posts get 50,000 comments, and the post page shows the newest 20. | Collections with sample documents, a reason for each embed or reference choice, validation rules, and indexes for loading the newest comments. |
| `mongodb-search-and-ai` | Add search to our recipes collection. It should handle typos like brocoli and also find matches for something warm for a cold night. | A hybrid search design with full-text and vector index definitions to approve, an embedding plan, and a query that merges both result sets. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/supabase-skills/">supabase-skills</a></strong> - Supabase skills for Postgres, Auth, Edge Functions, the JS SDK, and the CLI</summary>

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
| [`supabase-postgres-best-practices`](https://claudesettings.com/plugins/supabase-skills/skills/supabase-postgres-best-practices/) | Postgres performance and schema design across 8 categories           | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/supabase-postgres-best-practices.zip) |
| [`supabase-js`](https://claudesettings.com/plugins/supabase-skills/skills/supabase-js/)                                           | JavaScript SDK for auth, database, storage, realtime, edge functions | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/supabase-js.zip)                      |
| [`supabase-cli`](https://claudesettings.com/plugins/supabase-skills/skills/supabase-cli/)                                         | CLI for local dev, migrations, edge functions, project management    | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/supabase-cli.zip)                     |
| [`supabase`](https://claudesettings.com/plugins/supabase-skills/skills/supabase/)                                                 | Supabase security, RLS, CLI, and schema change workflow              | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/supabase.zip)                         |

<!-- skill-examples supabase-skills -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `supabase` | Signed-in users get an empty list from our Supabase projects table, but the rows exist. Find out why and fix it. | The access rule or grant causing it, a migration that fixes it and test queries as two different users. |
| `supabase-cli` | I added a due_date column in local Supabase Studio. Save it as a migration and check it on a clean local database. | A migration file for due_date, applied from scratch through a local database reset before anything is pushed. |
| `supabase-js` | Use supabase-js to load the latest 50 chat messages with author names and show new ones live. | A typed query joining messages to authors, plus a realtime subscription that closes when the chat unmounts. |
| `supabase-postgres-best-practices` | This orders query filters by customer_id and sorts by created_at, and it's slow at 5 million rows. Fix it. | An index migration for that filter and sort, with query plans to compare before and after. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/stripe-skills/">stripe-skills</a></strong> - Official Stripe skills for payments, billing, Connect, Apps, and API upgrades</summary>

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
| [`stripe-best-practices`](https://claudesettings.com/plugins/stripe-skills/skills/stripe-best-practices/)                                         | Payments, billing, Connect, Treasury integration best practices | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/stripe-best-practices.zip)                     |
| [`stripe-projects`](https://claudesettings.com/plugins/stripe-skills/skills/stripe-projects/)                                                     | Stripe Projects CLI setup and stack provisioning                | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/stripe-projects.zip)                           |
| [`upgrade-stripe`](https://claudesettings.com/plugins/stripe-skills/skills/upgrade-stripe/)                                                       | Stripe API version and SDK upgrade guide                        | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/upgrade-stripe.zip)                            |
| [`connect-recommend`](https://claudesettings.com/plugins/stripe-skills/skills/connect-recommend/)                                                 | Choose a Stripe Connect setup for marketplaces and platforms    | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/connect-recommend.zip)                         |
| [`connect-required-verification-information`](https://claudesettings.com/plugins/stripe-skills/skills/connect-required-verification-information/) | Connected account verification and KYC requirements             | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/connect-required-verification-information.zip) |
| [`metronome`](https://claudesettings.com/plugins/stripe-skills/skills/metronome/)                                                                 | Usage-based billing with Metronome                              | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/metronome.zip)                                 |
| [`stripe-apps`](https://claudesettings.com/plugins/stripe-skills/skills/stripe-apps/)                                                             | Build and review Stripe Apps                                    | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/stripe-apps.zip)                               |
| [`stripe-docs`](https://claudesettings.com/plugins/stripe-skills/skills/stripe-docs/)                                                             | Look up Stripe docs and API reference                           | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/stripe-docs.zip)                               |

<!-- skill-examples stripe-skills -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `connect-recommend` | We're building a marketplace where dog walkers get paid after each walk and we keep 15%. Which Stripe Connect setup fits? | A recommended charge type, seller dashboard and owner for fees and negative balances, with the reasons. |
| `connect-required-verification-information` | Our US platform is onboarding sole traders in Germany for card payments and payouts. What must they provide to Stripe? | The required details and documents for that setup, after you confirm the dashboard and service agreement. |
| `metronome` | Bill our AI API per million tokens by model, with $500 of prepaid credit and monthly Stripe invoices. | An event format, billable metric, rate card and credit setup, plus the Stripe invoice sync to configure. |
| `stripe-apps` | Build a Stripe App that shows a customer's open support tickets on their Dashboard page. | A working app with its manifest, a customer page panel and authenticated ticket requests, ready to preview. |
| `stripe-best-practices` | Add a $29 monthly plan to our Node app with Stripe Checkout and activate accounts only after payment. | A Checkout subscription in a sandbox, a webhook that activates paid accounts and a restricted API key setup. |
| `stripe-docs` | Look up the current Stripe docs for pausing a subscription without losing its billing date. | An answer from the current Stripe docs, with the page path and the exact API parameters to use. |
| `stripe-projects` | Find a Postgres database in Stripe Projects and add it to this app. | A provisioned database with its provider, tier and environment variable names listed, and no secret values shown. |
| `upgrade-stripe` | Upgrade our Python backend and webhook endpoint from Stripe API 2024-12-18.acacia to the current version. | Updated SDK and version pins, code fixes for breaking changes and a tested plan for switching the webhook. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/polar-skills/">polar-skills</a></strong> - Official Polar agent skills for billing, subscriptions, and local dev environment</summary>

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
| [`polar-billing`](https://claudesettings.com/plugins/polar-skills/skills/polar-billing/)                     | Polar billing system, Stripe integration, subscriptions, benefit provisioning | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/polar-billing.zip)           |
| [`polar-local-environment`](https://claudesettings.com/plugins/polar-skills/skills/polar-local-environment/) | Polar local development environment with Docker                               | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/polar-local-environment.zip) |

<!-- skill-examples polar-skills -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `polar-billing` | In the Polar codebase, trace what happens to a subscription and its Discord role when a renewal payment fails. | A step-by-step trace from past_due through payment retries to role removal, with the source file for each step. |
| `polar-local-environment` | Start Polar for this worktree while my other instance keeps running, then give me the web and API URLs. | A second healthy app stack on its own ports, with both URLs and the shared database left running. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/livekit-skills/">livekit-skills</a></strong> - Build, test, simulate, and deploy LiveKit voice AI agents</summary>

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
| [`building-livekit-agents`](https://claudesettings.com/plugins/livekit-skills/skills/building-livekit-agents/)         | Structure voice agents: latency, context size, handoffs and tasks | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/building-livekit-agents.zip)     |
| [`debugging-livekit-agents`](https://claudesettings.com/plugins/livekit-skills/skills/debugging-livekit-agents/)       | Drive a local conversation with the agent and read its tool calls | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/debugging-livekit-agents.zip)    |
| [`operating-livekit-agents`](https://claudesettings.com/plugins/livekit-skills/skills/operating-livekit-agents/)       | Deploy, roll back, and keep a live agent fast and stable          | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/operating-livekit-agents.zip)    |
| [`reading-livekit-docs`](https://claudesettings.com/plugins/livekit-skills/skills/reading-livekit-docs/)               | Look up current LiveKit APIs, CLI flags, and changelogs           | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/reading-livekit-docs.zip)        |
| [`running-livekit-simulations`](https://claudesettings.com/plugins/livekit-skills/skills/running-livekit-simulations/) | Run whole-conversation simulations before shipping                | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/running-livekit-simulations.zip) |
| [`testing-livekit-agents`](https://claudesettings.com/plugins/livekit-skills/skills/testing-livekit-agents/)           | Write turn-level agent tests with pytest or Vitest                | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/testing-livekit-agents.zip)      |
| [`writing-livekit-scenarios`](https://claudesettings.com/plugins/livekit-skills/skills/writing-livekit-scenarios/)     | Write and maintain the scenarios simulations run                  | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/writing-livekit-scenarios.zip)   |

<!-- skill-examples livekit-skills -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `building-livekit-agents` | Build a LiveKit voice agent in Python that books dental appointments. It should repeat the date and time and get a yes before saving anything. | A Python agent with separate tasks for collecting details and confirming, a booking tool that runs only after approval, and a test of the full call. |
| `debugging-livekit-agents` | Talk to my restaurant agent as a caller who changes a booking from two people to four. Find out why it still books a table for two. | The conversation turns that reproduce the bug, the wrong tool call arguments, a code or prompt fix, and a replay of the same turns. |
| `operating-livekit-agents` | Deploy my support agent to LiveKit Cloud. Then find out why the first call after each restart takes several seconds to answer. | A deployed version checked through its status and logs, the cause of the slow first call, a prewarming fix, and the rollback command. |
| `reading-livekit-docs` | Which arguments does AgentSession accept in the livekit-agents version we have installed? Show me one official example that handles interruptions. | The current arguments checked against your installed version, a link to the docs page, and an example from a LiveKit repository. |
| `running-livekit-simulations` | Run scenarios/billing.yaml against my local agent in text mode. For every failure, tell me if the agent or the scenario is wrong. | A pass or fail result for each scenario, the transcript turn where each failure starts, and a proposed fix to the agent or scenario. |
| `testing-livekit-agents` | Write pytest tests for my LiveKit agent's cancel_order tool. Cover a successful cancel, an order that already shipped and a tool error. | Three focused tests with a mocked cancel_order tool that check its arguments, the events in each turn and what the agent tells the customer. |
| `writing-livekit-scenarios` | Write simulation scenarios for our hotel booking agent. Include a caller who changes dates twice and one who asks for a sold-out room. | A scenario file with caller instructions, pass criteria and seeded room data for each case, plus the agent code that reads that data. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/cloudflare-skills/">cloudflare-skills</a></strong> - Pick Cloudflare products and build with Workers, Durable Objects, and Wrangler</summary>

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
| [`cloudflare-deploy`](https://claudesettings.com/plugins/cloudflare-skills/skills/cloudflare-deploy/)                 | Cloudflare platform: compute, storage, AI, networking, security | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/cloudflare-deploy.zip)         |
| [`agents-sdk`](https://claudesettings.com/plugins/cloudflare-skills/skills/agents-sdk/)                               | Build applications with the Agents SDK                          | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/agents-sdk.zip)                |
| [`basin`](https://claudesettings.com/plugins/cloudflare-skills/skills/basin/)                                         | Stream, catalog, and query analytics data in R2                 | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/basin.zip)                     |
| [`cloudflare-email-service`](https://claudesettings.com/plugins/cloudflare-skills/skills/cloudflare-email-service/)   | Configure email sending and routing                             | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/cloudflare-email-service.zip)  |
| [`cloudflare-one`](https://claudesettings.com/plugins/cloudflare-skills/skills/cloudflare-one/)                       | Configure Zero Trust and SASE                                   | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/cloudflare-one.zip)            |
| [`cloudflare-one-migrations`](https://claudesettings.com/plugins/cloudflare-skills/skills/cloudflare-one-migrations/) | Plan migrations to Cloudflare One                               | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/cloudflare-one-migrations.zip) |
| [`durable-objects`](https://claudesettings.com/plugins/cloudflare-skills/skills/durable-objects/)                     | Build persistent state and coordination                         | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/durable-objects.zip)           |
| [`k2`](https://claudesettings.com/plugins/cloudflare-skills/skills/k2/)                                               | Build durable logs with K2 Streams                              | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/k2.zip)                        |
| [`nextjs-on-cloudflare`](https://claudesettings.com/plugins/cloudflare-skills/skills/nextjs-on-cloudflare/)           | Deploy Next.js with vinext                                      | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/nextjs-on-cloudflare.zip)      |
| [`sandbox-migrate-to-next`](https://claudesettings.com/plugins/cloudflare-skills/skills/sandbox-migrate-to-next/)     | Migrate Sandbox stable to preview                               | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/sandbox-migrate-to-next.zip)   |
| [`sandbox-next`](https://claudesettings.com/plugins/cloudflare-skills/skills/sandbox-next/)                           | Build with the Sandbox preview SDK                              | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/sandbox-next.zip)              |
| [`sandbox-stable`](https://claudesettings.com/plugins/cloudflare-skills/skills/sandbox-stable/)                       | Maintain stable Sandbox applications                            | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/sandbox-stable.zip)            |
| [`turnstile-spin`](https://claudesettings.com/plugins/cloudflare-skills/skills/turnstile-spin/)                       | Set up and verify Turnstile                                     | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/turnstile-spin.zip)            |
| [`web-perf`](https://claudesettings.com/plugins/cloudflare-skills/skills/web-perf/)                                   | Audit loading and interaction performance                       | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/web-perf.zip)                  |
| [`workers-best-practices`](https://claudesettings.com/plugins/cloudflare-skills/skills/workers-best-practices/)       | Write and review production Workers                             | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/workers-best-practices.zip)    |
| [`cf-cli`](https://claudesettings.com/plugins/cloudflare-skills/skills/cf-cli/)                                       | Build and deploy with the Cloudflare CLI                        | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/cf-cli.zip)                    |
| [`gateway-workers`](https://claudesettings.com/plugins/cloudflare-skills/skills/gateway-workers/)                     | Transform Gateway HTTP traffic with Workers                     | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/gateway-workers.zip)           |
| [`workers-profiling`](https://claudesettings.com/plugins/cloudflare-skills/skills/workers-profiling/)                 | Profile Worker CPU usage and find hotspots                      | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/workers-profiling.zip)         |
| [`wrangler`](https://claudesettings.com/plugins/cloudflare-skills/skills/wrangler/)                                   | Configure and operate the Wrangler CLI                          | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/wrangler.zip)                  |

<!-- skill-examples cloudflare-skills -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `agents-sdk` | Build a Cloudflare support agent that remembers each customer's open tickets and sends a follow-up 24 hours after the last reply. | An Agents SDK project with saved ticket state, a scheduled follow-up and a local chat page to try it. |
| `basin` | Stream checkout events from my Worker into an Iceberg table on R2 with Cloudflare Basin. Then write a query for daily revenue by country. | A Basin pipeline configuration, the Worker code that sends events and a SQL file for the daily revenue query. |
| `cf-cli` | Use the cf CLI to add a CNAME from docs.example.com to example.pages.dev. Show me the dry run before you create it. | The request preview for your approval, then the created DNS record and its ID. |
| `cloudflare-deploy` | I'm building a photo-sharing app with uploads, thumbnails, user accounts and a nightly cleanup job. Which Cloudflare products should I use? | A short architecture that matches each need to a Cloudflare product, with the reason for each choice and the limits to check. |
| `cloudflare-email-service` | Send a receipt from orders@example.com when my Worker's /checkout route succeeds. Forward replies to support@example.com. | Worker code that sends the receipt, a reply forwarding rule and a list of any DNS records you still need. |
| `cloudflare-one` | Put grafana.internal.example.com behind Cloudflare Access for the Engineering group in Okta. Pilot it with five people first. | A tunnel and Access policy plan limited to five pilot users, with sign-in tests and rollback steps. |
| `cloudflare-one-migrations` | Map the Zscaler URL filtering rules in zia-export.json to Cloudflare Gateway policies. Tell me which rules have no direct match. | A table that covers every exported rule with its Gateway policy or a Not Migrated reason, plus a pilot rollout plan. |
| `durable-objects` | Use one Durable Object per event so two people can't book the same seat. Release unpaid seats after 10 minutes. | A Durable Object with seat storage and an expiry alarm, plus tests for simultaneous bookings and released seats. |
| `gateway-workers` | Write a Gateway Worker that adds an X-Device-Trust header to requests for wiki.example.com and passes them on to the original site. | A GatewayMiddleware Worker with missing device data handled, plus the Forward policy settings that call it. |
| `k2` | Create a K2 stream for order events. Write to it from my checkout Worker and read it from a separate fulfillment consumer. | Stream setup, producer code in the checkout Worker and a consumer that acknowledges orders and retries failures. |
| `nextjs-on-cloudflare` | Check whether this Next.js 15 App Router store can move from Vercel to Cloudflare Workers with vinext. If it can, migrate it on a new branch. | A compatibility report first, then a branch with the vinext setup and the store running locally in the Workers runtime. |
| `sandbox-migrate-to-next` | Move our code runner from stable @cloudflare/sandbox to the 1.0 preview. List every exec call that changes before you edit anything. | A list of affected calls, then matching package and container versions, updated code and a cutover checklist. |
| `sandbox-next` | Using the Cloudflare Sandbox 1.0 preview, add a /run endpoint that executes a submitted Python file and stops it after 30 seconds. | A Worker endpoint that returns the script's output and exit code, plus a test that a 60-second script is stopped. |
| `sandbox-stable` | In our stable Cloudflare Sandbox app, clone a public GitHub repo, run npm test and stream the output to the browser. Stay on the stable package. | A Worker route that streams test output as it arrives and reports the exit code, with the package line unchanged. |
| `turnstile-spin` | Add Cloudflare Turnstile to the signup form in this Next.js app. Reject signups on the server when verification fails. | A widget on the signup form, a server-side check before account creation and tests with valid and missing tokens. |
| `web-perf` | Audit the product page at localhost:3000/products/42. Find what delays the largest image and what makes the layout jump. | A Core Web Vitals table, the elements behind each problem and code fixes ranked by expected impact. |
| `workers-best-practices` | Review src/index.ts and wrangler.jsonc before launch. Look for unawaited promises, state shared between requests and missing logs or traces. | A review with file and line references, the production risk of each issue and a suggested fix. |
| `workers-profiling` | Our image-resizer Worker keeps hitting its CPU limit in production. Capture a CPU profile and find the function using the most time. | A CPU profile file, the costliest functions with their source locations and the smallest code change to try first. |
| `wrangler` | Add a KV namespace called SESSIONS to staging in this Wrangler project. Update the types and test it locally before you deploy. | A SESSIONS binding in the staging config, regenerated TypeScript types and a local read and write check. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/modern-web-guidance/">modern-web-guidance</a></strong> - Browser APIs, accessibility and Chrome extensions</summary>

| Claude Code                                                 | Codex CLI                                              | Antigravity CLI                                                     |
| ----------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------- |
| `claude plugin install modern-web-guidance@claude-settings` | `codex plugin add modern-web-guidance@claude-settings` | `uv run .github/scripts/antigravity.py install modern-web-guidance` |

- Look up a platform decision such as accessible error announcements, browser support or CSS fallbacks. The pinned CLI requires Node 22+ and npm.
- Build and publish Manifest V3 extensions with guidance for service worker startup, tab lifecycle, popup checks and store reviews.

| Skill                                                                                    | Download                                                                                                 |
| ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| [Modern Web Guidance](https://claudesettings.com/plugins/modern-web-guidance/skills/modern-web-guidance/) | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/modern-web-guidance.zip) |
| [Chrome Extensions](https://claudesettings.com/plugins/modern-web-guidance/skills/chrome-extensions/)     | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/chrome-extensions.zip)   |

[GoogleChrome upstream](https://github.com/GoogleChrome/modern-web-guidance)

<!-- skill-examples modern-web-guidance -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `modern-web-guidance` | Can we replace our JavaScript tooltip positioning with CSS anchor positioning? We support the last two versions of Chrome, Safari and Firefox. | A yes or no for your supported browsers, backed by the matching guide, with the CSS to use and the fallback for browsers that lack it. |
| `chrome-extensions` | Build a Chrome extension that saves the selected text and page URL from a right-click menu, then lists saved quotes in the side panel. | A Manifest V3 extension folder you can load in Chrome, with a context menu item, a side panel list, stored quotes and only the permissions it needs. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/openobserve-skills/">openobserve-skills</a></strong> - Search logs, metrics, and traces and build OpenObserve dashboards via curl</summary>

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
| [`openobserve-api`](https://claudesettings.com/plugins/openobserve-skills/skills/openobserve-api/) | Search SQL, streams, dashboards, panel schema, ingestion endpoints, common pitfalls | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/openobserve-api.zip) |

<!-- skill-examples openobserve-skills -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `openobserve-api` | Add a panel to our API Health dashboard in OpenObserve that shows 5xx responses per minute by service from the nginx_logs stream. | A tested SQL query, the new panel saved to the API Health dashboard through the API, and the panel JSON for your records. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/hetzner-skills/">hetzner-skills</a></strong> - Hetzner Cloud CLI skill for servers, networks, firewalls, DNS, and storage</summary>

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
| [`hetzner-deploy`](https://claudesettings.com/plugins/hetzner-skills/skills/hetzner-deploy/) | Servers, networks, firewalls, load balancers, DNS, volumes, storage | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/hetzner-deploy.zip) |

<!-- skill-examples hetzner-skills -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `hetzner-deploy` | Create an Ubuntu server called staging-web in Falkenstein on Hetzner. Allow HTTP and HTTPS from anywhere, but SSH only from 203.0.113.10. | A running server with your SSH key and a firewall attached, the hcloud commands used, and the server's IP address and monthly price. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/dokploy-skills/">dokploy-skills</a></strong> - Dokploy deployment skill for Dokploy Cloud and self-hosted dashboards</summary>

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
| [`dokploy-deploy`](https://claudesettings.com/plugins/dokploy-skills/skills/dokploy-deploy/) | Dokploy Cloud, self-hosted dashboard, Docker Compose, databases, domains, remote servers, CLI index | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/dokploy-deploy.zip) |

<!-- skill-examples dokploy-skills -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `dokploy-deploy` | Deploy this repo's docker-compose.yml to my self-hosted Dokploy server. Serve the web service at app.example.com over HTTPS and back up Postgres daily. | A Dokploy Compose app with its domain and HTTPS set up, a daily database backup and a check of the live URL. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/anthropic-essentials/">anthropic-essentials</a></strong> - Feature dev, CLAUDE.md management, skill creation</summary>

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
<summary><strong><a href="https://claudesettings.com/plugins/anthropic-plugin-dev/">anthropic-plugin-dev</a></strong> - Plugin development toolkit</summary>

Actively maintained plugin development toolkit from [anthropics/claude-plugins-official](https://github.com/anthropics/claude-plugins-official/tree/main/plugins/plugin-dev). 7 skills, 3 agents, and guided plugin creation.

**Skills:** hook-development, mcp-integration, plugin-structure, plugin-settings, command-development, agent-development, skill-development

**Agents:** agent-creator, plugin-validator, skill-reviewer

**Commands:** `/create-plugin` - Guided plugin workflow

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/labrat/">labrat</a></strong> - Reproduce papers, compare and debug ML runs, check paper claims</summary>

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
<summary><strong><a href="https://claudesettings.com/plugins/github-dev/">github-dev</a></strong> - Create issues, commits, and PRs, review diffs, babysit CI, and triage feedback.</summary>

<!-- quest -->
[![Write issues, commits and pull requests, review diffs, watch CI, triage PRs and resolve threads across agents.](https://github.com/user-attachments/assets/758dfd33-a3e1-46fa-a57c-7484fbd664c3)](https://github.com/user-attachments/assets/9ce6284b-86e2-4763-b714-8f6e63e06650)
<!-- end-quest -->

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

- [`commit-staged`](https://claudesettings.com/plugins/github-dev/skills/commit-staged/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/commit-staged.zip) - Commit staged changes with Conventional Commits and a `verification:` trailer
- [`create-issue`](https://claudesettings.com/plugins/github-dev/skills/create-issue/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/create-issue.zip) - Create or revise a scrubbed, reproducible problem report with `--attach` support
- [`create-pr`](https://claudesettings.com/plugins/github-dev/skills/create-pr/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/create-pr.zip) - Create a sanitized pull request from the full branch diff with `--attach` visuals
- [`review-pr`](https://claudesettings.com/plugins/github-dev/skills/review-pr/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/review-pr.zip) - Review a pull request diff, test signal, suppressions, and claimed checks
- [`guide-pr-review`](https://claudesettings.com/plugins/github-dev/skills/guide-pr-review/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/guide-pr-review.zip) - Generate a structured walkthrough map highlighting risky PR areas first
- [`resolve-pr-comments`](https://claudesettings.com/plugins/github-dev/skills/resolve-pr-comments/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/resolve-pr-comments.zip) - Verify GraphQL review threads, fix sibling bugs, reply concisely, and resolve threads
- [`babysit-pr`](https://claudesettings.com/plugins/github-dev/skills/babysit-pr/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/babysit-pr.zip) - Monitor CI runs, bot reviews, and merge conflicts until ready
- [`triage-prs`](https://claudesettings.com/plugins/github-dev/skills/triage-prs/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/triage-prs.zip) - Triage incoming PRs and issue reports using their evidence and repository rules, with dry-run defaults
- [`update-pr-summary`](https://claudesettings.com/plugins/github-dev/skills/update-pr-summary/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/update-pr-summary.zip) - Update PR title and description while preserving media and bot context
- [`clean-gone-branches`](https://claudesettings.com/plugins/github-dev/skills/clean-gone-branches/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/clean-gone-branches.zip) - Clean local branches deleted from remote
- [`setup`](https://claudesettings.com/plugins/github-dev/skills/setup/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/github-dev-setup.zip) - Configure GitHub CLI and verify `--attach` version support

**Hooks:**

- [`block_ai_attribution.py`](./plugins/github-dev/hooks/scripts/block_ai_attribution.py) - Block AI attribution lines in shell commits, `gh` calls, and MCP PR/issue writes
- [`block_commit_format.py`](./plugins/github-dev/hooks/scripts/block_commit_format.py) - Enforce Conventional Commit headers, `verification:` trailers, `--no-verify` protection, and clean staged assets
- [`require_visual_proof.py`](./plugins/github-dev/hooks/scripts/require_visual_proof.py) - Require `gh --attach` Before/After visuals on PRs whose changed lines touch markup, styles or views and block repo/release image URLs
- [`block_pr_body_leaks.py`](./plugins/github-dev/hooks/scripts/block_pr_body_leaks.py) - Block secrets, `file://` URIs, personal home paths, and unstripped template comments in PR/issue writes
- [`require_skill.py`](./plugins/github-dev/hooks/scripts/require_skill.py) - Block PR and issue create or rewrite until the matching github-dev skill (create-pr, update-pr-summary, create-issue) is loaded in the session

Pairs naturally with `capture` for screenshots and demo videos.

<!-- skill-examples github-dev -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `babysit-pr` | Babysit PR #482 until CI is green. Fix real test failures, rerun confirmed flakes, and answer the open bot comments. Don't merge it. | Fix commits pushed to the PR branch, open bot threads answered or resolved, and a final status that lists any check or review still blocking it. |
| `clean-gone-branches` | Clean up local branches whose remote was deleted. Keep anything with uncommitted or unmerged work and tell me what you kept. | Merged branches and their clean worktrees removed, plus a list of every deleted branch and every one kept, with the reason. |
| `commit-staged` | Commit what I've staged in src/auth. The reason is that expired refresh tokens were sending people to a blank page. | One commit of the staged files only, with a fix(auth) header, the reason in the body, and a verification line naming the checks that ran. |
| `create-issue` | File a bug: exporting a report with more than 1,000 rows to CSV drops the last row. It happens on v2.3.1 in Chrome and Firefox. | A GitHub issue with a factual title, numbered reproduction steps, current and expected behavior, and a check for existing duplicates. |
| `create-pr` | Open a PR from this branch to main for the new CSV import screen. Include before and after screenshots and request the usual reviewers. | A published pull request that explains the problem and the change, shows both screenshots, and lists the checks that ran on the final commit. |
| `guide-pr-review` | Give me a review guide for PR #317. It touches 40 files, and I want to know which session handling changes to read first. | A ranked list of the riskiest changes with file and line references, a map of the files by layer, and the paths no test covers. |
| `resolve-pr-comments` | Go through the unresolved comments on PR #205. Fix the valid ones, and draft replies for the rest so I can approve them before you post. | Tested fixes for the valid comments, plus a draft reply for each remaining thread that cites the code behind the answer. |
| `review-pr` | Review PR #911, which adds rate limiting to our login endpoint. Look for ways around the limit and for tests that don't prove anything. | Findings ranked by severity with file and line references, how each failure happens, and which claims in the PR still lack evidence. |
| `setup` | gh pr create fails with a 401 on this machine. Find out which account is active and get me access to acme/web-app again. | A diagnosis of the active account, token scopes and gh version, the login or refresh command to run, and a test read of acme/web-app. |
| `triage-prs` | Triage the open PRs in acme/ui-kit against CONTRIBUTING.md. Dry run only, so don't comment, label or close anything. | A decision for each open PR, such as ready for review, needs information or duplicate, with the evidence and the rule it rests on. |
| `update-pr-summary` | Rewrite the title and description of PR #128. We replaced the Redis queue with Postgres after it was opened, and the text still describes Redis. | An updated PR title and body that match the final diff, with the Redis text removed and existing screenshots kept. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/ultralytics-dev/">ultralytics-dev</a></strong> - YOLO training and Ultralytics Platform skills, with format and force-push hooks</summary>

| Claude Code                                             | Codex CLI                                          | Antigravity CLI                                                 |
| ------------------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------------- |
| `claude plugin install ultralytics-dev@claude-settings` | `codex plugin add ultralytics-dev@claude-settings` | `uv run .github/scripts/antigravity.py install ultralytics-dev` |

Ultralytics Platform API flows and YOLO26 training know-how, plus auto-formatting hooks for Python, JavaScript, Markdown, and Bash and a guard that blocks force-push and rebase.

**Skills** (ZIP for claude.ai, Claude Code, Cursor, Codex, VS Code):

| Skill                                                                                    | Description                                                                    | ZIP                                                                                                                                                                         |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`ultralytics-platform`](https://claudesettings.com/plugins/ultralytics-dev/skills/ultralytics-platform/) | Platform API: uploads, training, hosted inference, Moondream and AI annotation | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/ultralytics-platform.zip) |
| [`yolo-training`](https://claudesettings.com/plugins/ultralytics-dev/skills/yolo-training/)               | YOLO26 training diagnosis: read the curves, pick the knob                      | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/yolo-training.zip)        |

**Hooks:**

- [`post_write.py`](./plugins/ultralytics-dev/hooks/scripts/post_write.py) - Formats each Python, Markdown, shell, and web file you change with Ruff, shfmt, and (when configured or using Ultralytics Actions) Prettier
- [`block_force_push.py`](./plugins/ultralytics-dev/hooks/scripts/block_force_push.py) - Block force-push and rebase

Install `uv`, Node.js, and `shfmt` first ([setup](INSTALL.md#code-quality-tools)).

<!-- skill-examples ultralytics-dev -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `ultralytics-platform` | Upload my finished YOLO26 run in runs/detect/helmets to the safety project on Ultralytics Platform. | The model, its weights and per-epoch metrics in your safety project, with the resulting model path. |
| `yolo-training` | Read runs/detect/train/results.csv and tell me why mAP50 is high but mAP50-95 is stuck. | A diagnosis based on your loss and mAP curves, with one setting to change in the next run. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/ultralytics-branding/">ultralytics-branding</a></strong> - Ultralytics brand colors, fonts, logo, naming, and tone for branded content.</summary>

| Claude Code                                                  | Codex CLI                                               | Antigravity CLI                                                      |
| ------------------------------------------------------------ | ------------------------------------------------------- | -------------------------------------------------------------------- |
| `claude plugin install ultralytics-branding@claude-settings` | `codex plugin add ultralytics-branding@claude-settings` | `uv run .github/scripts/antigravity.py install ultralytics-branding` |

Official colors, Archivo typography, logo and naming rules, tone of voice, and per-format defaults from [ultralytics.com/brand](https://www.ultralytics.com/brand) for PDF/PPTX/Canva decks, DOCX documents, marketing email HTML, social posts, and web designs.

**Skills** (ZIP for claude.ai, Claude Code, Cursor, Codex, VS Code):

| Skill                                                                                         | Description                                              | ZIP                                                                                                                                                                         |
| --------------------------------------------------------------------------------------------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`ultralytics-branding`](https://claudesettings.com/plugins/ultralytics-branding/skills/ultralytics-branding/) | Brand colors, fonts, logo, naming, tone, format defaults | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/ultralytics-branding.zip) |

<!-- skill-examples ultralytics-branding -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `ultralytics-branding` | Restyle this 10-slide YOLO26 workshop deck to match the Ultralytics brand. | An updated deck with Dark Blue title slides, Archivo type, approved logos and correct YOLO26 naming. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/azure-tools/">azure-tools</a></strong> - Query and manage Azure resources through the Azure MCP server and Azure CLI login</summary>

| Claude Code                                         | Codex CLI                                      | Antigravity CLI                                             |
| --------------------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------- |
| `claude plugin install azure-tools@claude-settings` | `codex plugin add azure-tools@claude-settings` | `uv run .github/scripts/antigravity.py install azure-tools` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/azure-tools --skill '*'
```

Uses your Azure CLI login. Run `/azure-tools:setup` after install.

**Skills:**

- [`azure-usage`](https://claudesettings.com/plugins/azure-tools/skills/azure-usage/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/azure-usage.zip) - Best practices for Azure
- [`setup`](https://claudesettings.com/plugins/azure-tools/skills/setup/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/azure-tools-setup.zip) - Troubleshooting guide

**Commands:**

- [`/azure-tools:setup`](./plugins/azure-tools/commands/setup.md) - Configure Azure MCP

**MCP:** [`.mcp.json`](./plugins/azure-tools/.mcp.json) | [microsoft/mcp/Azure.Mcp.Server](https://github.com/microsoft/mcp/tree/main/servers/Azure.Mcp.Server)

<!-- skill-examples azure-tools -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `azure-usage` | List my Azure storage accounts and the blob containers in each. Flag any container with public access and leave everything unchanged. | A table of storage accounts, containers and access levels, with public containers marked for review. |
| `setup` | Azure MCP says authentication failed when I list storage accounts. Check my Azure CLI install, sign-in and Node version, then help me fix it. | The failed check named, the command to fix it and a repeat storage account listing to confirm access. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/claude-tools/">claude-tools</a></strong> - Sync CLAUDE.md + allowlist + context refresh</summary>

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
<summary><strong><a href="https://claudesettings.com/plugins/gcloud-tools/">gcloud-tools</a></strong> - Query Google Cloud logs, metrics, and traces through the Cloud Observability MCP</summary>

| Claude Code                                          | Codex CLI                                       | Antigravity CLI                                              |
| ---------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------ |
| `claude plugin install gcloud-tools@claude-settings` | `codex plugin add gcloud-tools@claude-settings` | `uv run .github/scripts/antigravity.py install gcloud-tools` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/gcloud-tools --skill '*'
```

Logs, metrics, and traces. Run `/gcloud-tools:setup` after install.

**Skills:**

- [`gcloud-usage`](https://claudesettings.com/plugins/gcloud-tools/skills/gcloud-usage/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/gcloud-usage.zip) - Best practices for GCloud Logs/Metrics/Traces
- [`setup`](https://claudesettings.com/plugins/gcloud-tools/skills/setup/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/gcloud-tools-setup.zip) - Troubleshooting guide

**Commands:**

- [`/gcloud-tools:setup`](./plugins/gcloud-tools/commands/setup.md) - Configure GCloud MCP

**MCP:** [`.mcp.json`](./plugins/gcloud-tools/.mcp.json) | [google-cloud/observability-mcp](https://github.com/googleapis/gcloud-mcp)

<!-- skill-examples gcloud-tools -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `gcloud-usage` | Our checkout-api service on Cloud Run started returning 500s around 14:00 UTC today. Find the first errors and trace one failed request. | A timeline of the failure with the log filters used, the matching error entries, the slow or failing span, and the most likely cause. |
| `setup` | The gcloud MCP server says ADC not found. Get it working with my acme-staging project and confirm it can read logs. | The login command for you to approve, acme-staging set as the active project, and a test log read that confirms access or names the missing role. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/paper-search-tools/">paper-search-tools</a></strong> - Paper Search CLI & Skills</summary>

| Claude Code                                                | Codex CLI                                             | Antigravity CLI                                                    |
| ---------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------ |
| `claude plugin install paper-search-tools@claude-settings` | `codex plugin add paper-search-tools@claude-settings` | `uv run .github/scripts/antigravity.py install paper-search-tools` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/paper-search-tools --skill '*'
```

Search papers, look up DOIs, download PDFs, and follow citations with [Paper Search CLI](https://github.com/fcakyon/paper-search-cli). Run `/paper-search-tools:setup` after install. Requires uv and Python 3.10+; no Docker or MCP server.

**Skills:**

- [`paper-search-usage`](https://claudesettings.com/plugins/paper-search-tools/skills/paper-search-usage/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/paper-search-usage.zip) - Best practices for paper search
- [`setup`](https://claudesettings.com/plugins/paper-search-tools/skills/setup/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/paper-search-tools-setup.zip) - Troubleshooting guide

**Commands:**

- [`/paper-search-tools:setup`](./plugins/paper-search-tools/commands/setup.md) - Install and verify Paper Search CLI

**CLI:** [fcakyon/paper-search-cli](https://github.com/fcakyon/paper-search-cli)

<!-- skill-examples paper-search-tools -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `paper-search-usage` | Find five arXiv papers on open-vocabulary object detection, then download the PDF of the most relevant one. | Five papers with authors, years and arXiv links, plus one PDF in your downloads folder. |
| `setup` | My shell says paper-search: command not found. Install it and check that a Crossref search works. | The paper-search command on your PATH and a Crossref test search checked for provider errors. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/tavily-tools/">tavily-tools</a></strong> - Search the web and extract pages with Tavily, and route built-in web tools to it</summary>

| Claude Code                                          | Codex CLI                                       | Antigravity CLI                                              |
| ---------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------ |
| `claude plugin install tavily-tools@claude-settings` | `codex plugin add tavily-tools@claude-settings` | `uv run .github/scripts/antigravity.py install tavily-tools` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/tavily-tools --skill '*'
```

Web search and content extraction. Run `/tavily-tools:setup` after install.

**Skills:**

- [`tavily-usage`](https://claudesettings.com/plugins/tavily-tools/skills/tavily-usage/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/tavily-usage.zip) - Best practices for Tavily Search
- [`setup`](https://claudesettings.com/plugins/tavily-tools/skills/setup/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/tavily-tools-setup.zip) - Troubleshooting guide

**Commands:**

- [`/tavily-tools:setup`](./plugins/tavily-tools/commands/setup.md) - Configure Tavily MCP

**Hooks:**

- [`webfetch_to_tavily_extract.py`](./plugins/tavily-tools/hooks/scripts/webfetch_to_tavily_extract.py) - Redirect WebFetch to Tavily extract
- [`websearch_to_tavily_search.py`](./plugins/tavily-tools/hooks/scripts/websearch_to_tavily_search.py) - Redirect WebSearch to Tavily search
- [`tavily_extract_to_advanced.py`](./plugins/tavily-tools/hooks/scripts/tavily_extract_to_advanced.py) - Upgrade Tavily extract depth

**MCP:** [`.mcp.json`](./plugins/tavily-tools/.mcp.json) | [tavily-ai/tavily-mcp](https://github.com/tavily-ai/tavily-mcp)

<!-- skill-examples tavily-tools -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `setup` | Tavily says my API key is invalid. Help me set it up again in Claude Code. | The place to get a new key, the TAVILY_API_KEY variable to set and a restart to load it. |
| `tavily-usage` | Find the official Node.js release schedule and extract the end-of-life dates for versions 22 and 24. | Both dates taken from the official page, with its link. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/overleaf-skills/">overleaf-skills</a></strong> - Pull Overleaf review comments into your .tex repo and apply the edits</summary>

| Claude Code                                             | Codex CLI                                          | Antigravity CLI                                                 |
| ------------------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------------- |
| `claude plugin install overleaf-skills@claude-settings` | `codex plugin add overleaf-skills@claude-settings` | `uv run .github/scripts/antigravity.py install overleaf-skills` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/overleaf-skills --skill '*'
```

Pull reviewer comments from an Overleaf project, locate each in your local git-tracked `*.tex` files, and apply edits you review. Auth comes from a logged-in Chrome via agent-browser, with a pasted session cookie as fallback. The same script pulls GitHub commits into Overleaf and recompiles the PDF. Pairs naturally with `github-dev` for the commit step.

**Skills:**

- [`setup`](https://claudesettings.com/plugins/overleaf-skills/skills/setup/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/overleaf-skills-setup.zip) - Capture and refresh the Overleaf session cookie
- [`review-overleaf`](https://claudesettings.com/plugins/overleaf-skills/skills/review-overleaf/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/review-overleaf.zip) - Fetch unresolved review threads and apply edits to local .tex files

<!-- skill-examples overleaf-skills -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `review-overleaf` | Fetch the unresolved comments on my Overleaf project "ICRA grasping paper" and address each one in this repo. | One LaTeX edit per comment for you to review as a diff, plus a list of comments it couldn't match to a file. |
| `setup` | Overleaf returns a 401 when I fetch my review comments. Refresh my session cookie. | A working session cookie saved to a private file, confirmed by a login check that shows your account email. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/google-telemetry/">google-telemetry</a></strong> - Read app usage and search traffic around releases</summary>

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
| [`setup`](https://claudesettings.com/plugins/google-telemetry/skills/setup/)                       | Set up and verify Google reporting access              | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/google-telemetry-setup.zip) |
| [`google-telemetry`](https://claudesettings.com/plugins/google-telemetry/skills/google-telemetry/) | Read product and search telemetry through API wrappers | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/google-telemetry.zip)       |

<!-- skill-examples google-telemetry -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `google-telemetry` | Compare Search Console clicks and GA4 signups for /pricing in the 14 days before and after our December 1 redesign. | A before and after table with exact date ranges, notes on reporting lag or missing events, and what the numbers can and can't show. |
| `setup` | Set up the Search Console CLI with a service account so my agent can read example.com. I don't need Google Analytics. | The CLI installed, steps to grant the service account access to example.com, and a test query that confirms the property is readable. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/seo-skills/">seo-skills</a></strong> - Audit SEO, AI search visibility (AEO), schema, and site architecture</summary>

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
| [`seo-audit`](https://claudesettings.com/plugins/seo-skills/skills/seo-audit/)                 | Prioritized technical, on-page, content, and credibility audit | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/seo-audit.zip)         |
| [`ai-search-seo`](https://claudesettings.com/plugins/seo-skills/skills/ai-search-seo/)         | Evidence-led AI search and answer engine (AEO/GEO) strategy    | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/ai-search-seo.zip)     |
| [`programmatic-seo`](https://claudesettings.com/plugins/seo-skills/skills/programmatic-seo/)   | Plan template-driven page sets without thin content            | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/programmatic-seo.zip)  |
| [`schema`](https://claudesettings.com/plugins/seo-skills/skills/schema/)                       | Add and validate JSON-LD structured data                       | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/schema.zip)            |
| [`site-architecture`](https://claudesettings.com/plugins/seo-skills/skills/site-architecture/) | Plan hierarchy, navigation, URLs, and internal links           | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/site-architecture.zip) |

<!-- skill-examples seo-skills -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `ai-search-seo` | Build 20 buyer questions for our bookkeeping app for freelancers and plan how to track whether AI answers mention us. | Questions grouped by buying situation, none naming your brand, with a tracking plan and pages to improve first. |
| `programmatic-seo` | We have desk prices for 400 coworking spaces in 60 cities. Decide whether to publish a page for each city. | A publish or skip decision for each city group, a page template, a URL pattern and a first batch to launch. |
| `schema` | Add Product schema to our ceramic mug page using the price, stock and photos already shown there. | A validated JSON-LD block with the page's real values, where to paste it, and any property left out with the reason. |
| `seo-audit` | Our /pricing page doesn't show up for "invoice software pricing". Audit it and tell me what to fix first. | Fixes ordered from indexing to content, each with page evidence, plus the checks that need Search Console. |
| `site-architecture` | Reorganize our 45 help articles, now all under /blog, into a docs section with clear URLs. | A page tree, a URL map, a 301 redirect for each moved article and the internal links to add. |

<!-- end-skill-examples -->

</details>

---

<details>
<summary><strong><a href="https://claudesettings.com/plugins/openship-skills/">openship-skills</a></strong> - Deploy and operate OpenShip apps with MCP and openship.json</summary>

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
| [`openship-deploy`](https://claudesettings.com/plugins/openship-skills/skills/openship-deploy/) | Deploy and operate OpenShip through MCP | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/openship-deploy.zip) |
| [`openship-config`](https://claudesettings.com/plugins/openship-skills/skills/openship-config/) | Design and validate openship.json       | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/openship-config.zip) |

References are tied to one upstream release. The two skills work together and can also be downloaded separately.

<!-- skill-examples openship-skills -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `openship-config` | Write openship.json for this repo. It has a Next.js app on port 3000 and a Postgres service whose data has to survive deploys. | A validated openship.json with only the settings this repo needs, a persistent volume for Postgres, and no secret values in the file. |
| `openship-deploy` | Deploy the main branch of our docs-site project to OpenShip, then check that docs.example.com loads over HTTPS. If the build fails, show me why. | The deployed commit, service health and a live HTTPS check, or the failing build step with its log lines and a proposed fix. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/redalert/">redalert</a></strong> - Route OpenShip alerts to T3 Code</summary>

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
| [`redalert`](https://claudesettings.com/plugins/redalert/skills/redalert/) | Monitor user journeys and triage failures | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/redalert.zip) |

<!-- skill-examples redalert -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `redalert` | Audit our Next.js app and Go API for swallowed errors, starting with failed CSV imports. | A private report of unlogged failures by file and line, with confirmed evidence separated from items to check. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/reusable-app-components/">reusable-app-components</a></strong> - Reuse tested app journeys with code, design and integration checks</summary>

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
| [app-auth](https://claudesettings.com/plugins/reusable-app-components/skills/app-auth/)                 | Email signup, verification and recovery, Google login, shared panel and QA journeys | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/app-auth.zip) |
| [email-design](https://claudesettings.com/plugins/reusable-app-components/skills/email-design/)         | Brand themes, transactional copy, HTML and text layouts, and inbox checks           | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/email-design.zip) |
| [opendesk-support](https://claudesettings.com/plugins/reusable-app-components/skills/opendesk-support/) | OpenDesk chat identity, product AI, knowledge sync and support API operations       | [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/opendesk-support.zip) |

Use [email-design](./plugins/reusable-app-components/skills/email-design/SKILL.md) to theme verification, reset, billing and notification emails with the app’s existing mail service. The layout keeps brand colors and wording separate and includes text alternatives and preview checks.

The proposed PocketBase/Go auth, mail and OpenShip standard is included as migration guidance. It is not a shipped shared backend library.

Pairs naturally with `frontend-design-skills` and `qa`.

<!-- skill-examples reusable-app-components -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `app-auth` | Add Google sign-in to our React app and return people to the invoice they opened before logging in. | A same-tab Google login that remembers the last profile, returns to that invoice and explains cancelled sign-ins. |
| `email-design` | Restyle our password reset email to match the app. Keep our current SES sender and reset link. | Matching HTML and plain-text templates, checked with sample data on desktop, mobile and with images blocked. |
| `opendesk-support` | Replace Tawk with our self-hosted OpenDesk chat and match the widget to our app theme. | A themed chat widget with verified customer identity, tested for guests, signed-in users, account switches and logout. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/qa/">qa</a></strong> - Test real app journeys and UI regressions with saved sessions</summary>

<!-- quest -->
[![Set up and run tracked QA journeys and UI regressions across websites, extensions, Android apps and backends.](https://github.com/user-attachments/assets/24a0c7df-8d61-4d8b-8e33-678ab828126f)](https://github.com/user-attachments/assets/f3ac652c-6c6f-4b54-b29d-f33ff22b48f9)
<!-- end-quest -->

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
| [setup](https://claudesettings.com/plugins/qa/skills/setup/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/qa-setup.zip)                 | Discover components and build project-specific real journeys            |
| [run-qa](https://claudesettings.com/plugins/qa/skills/run-qa/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/run-qa.zip)               | Run tracked journeys and inspect evidence                               |
| [ui-regression](https://claudesettings.com/plugins/qa/skills/ui-regression/) [ZIP](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/ui-regression.zip) | Verify actions, recovery, locales, accessibility, and real integrations |

Use `qa` to verify connector sign-in, server discovery, tool calls, background jobs, and interactive view resources over HTTP.

Pairs naturally with `reusable-app-components`.

Pairs naturally with `remote-mcp-skills`.

<!-- skill-examples qa -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `run-qa` | Run the checkout QA journey against localhost:3000 in Chromium and WebKit. | A separate pass, fail or blocked report for each browser, with failure details and private screenshots. |
| `setup` | Set up QA for our Next.js app, starting with signup and CSV import on localhost:3000. | A tracked QA suite with working signup and import journeys, plus a list of flows it doesn't cover yet. |
| `ui-regression` | Test every control on the staging settings page in English and Arabic, including failed saves and reloads. | A checklist of each control and language with its expected result, observed result and evidence. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/remote-mcp-skills/">remote-mcp-skills</a></strong> - Build and audit remote MCP servers with OAuth, skills, tasks, and app views</summary>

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
| [`remote-mcp`](https://claudesettings.com/plugins/remote-mcp-skills/skills/remote-mcp/) | MCP-native web apps, stateless HTTP, OAuth, views, and repo checks | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/remote-mcp.zip) |

Pairs naturally with `qa` and `compliance`.

<!-- skill-examples remote-mcp-skills -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `remote-mcp` | Add a remote MCP server to our invoicing app so Claude can find overdue invoices and draft reminders. | An /mcp endpoint with OAuth sign-in, two focused tools and an audit report for the code and live URL. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/compliance/">compliance</a></strong> - Audit web and OAuth apps for CASA AL1, Zoom review, headers, leaks, and privacy</summary>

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
| [`casa-audit`](https://claudesettings.com/plugins/compliance/skills/casa-audit/)                                         | Google CASA AL1, OWASP headers, and Limited Use audit       | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/casa-audit.zip)                     |
| [`google-oauth-verification-demo`](https://claudesettings.com/plugins/compliance/skills/google-oauth-verification-demo/) | Record Google OAuth consent and verify the reviewer journey | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/google-oauth-verification-demo.zip) |
| [`zoom-app-publish`](https://claudesettings.com/plugins/compliance/skills/zoom-app-publish/)                             | Prepare, audit, and submit Zoom Marketplace OAuth apps      | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/zoom-app-publish.zip)               |

Pairs naturally with `qa` and `remote-mcp-skills`.

<!-- skill-examples compliance -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `casa-audit` | Run a CASA readiness audit on https://staging.example.com and this repo. We request the gmail.readonly scope. | A Markdown report with failures by severity, the fixes to make before submission and the evidence to check by hand. |
| `google-oauth-verification-demo` | Record a Google verification demo for our calendar.events scope. Use the test reviewer account and create an event called Demo sync. | A redacted video with the full consent screen and the new calendar event, plus written steps for the reviewer. |
| `zoom-app-publish` | People outside our Zoom account see an error before they reach our OAuth callback. Find out why and list what blocks our Marketplace submission. | The cause of the sign-in error and a submission checklist for credentials, redirect URLs, legal pages and scopes. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/catch-up/">catch-up</a></strong> - Refresh active branches or close obsolete pull requests and clean up their worktrees</summary>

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
| [`catch-up`](https://claudesettings.com/plugins/catch-up/skills/catch-up/) | Refresh active work or clean up a finished task | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/catch-up.zip) |

<!-- skill-examples catch-up -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `catch-up` | Catch me up on this branch. I last touched the CSV export fix three weeks ago. | Either a rebased branch with the remaining work and one next step, or a closed PR with the reason it is no longer needed. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/test-audit/">test-audit</a></strong> - Keep only tests that catch real bugs, and prune ones that just restate the code</summary>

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
| [`test-audit`](https://claudesettings.com/plugins/test-audit/skills/test-audit/) | Gate new tests and prune low-value or duplicate ones | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/test-audit.zip) |

<!-- skill-examples test-audit -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `test-audit` | Audit tests/billing for duplicate tests and tests that only check mock calls. Remove the ones that protect nothing. | A smaller test suite with a reason for each deletion and the test that still protects each billing rule. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/designmd-skills/">designmd-skills</a></strong> - Create, extract, and audit structured DESIGN.md design systems across repos</summary>

| Claude Code                                             | Codex CLI                                          | Cursor                                            | Antigravity CLI                                                 |
| ------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------- | --------------------------------------------------------------- |
| `claude plugin install designmd-skills@claude-settings` | `codex plugin add designmd-skills@claude-settings` | Run `agent`, enter `/plugin`, and install by name | `uv run .github/scripts/antigravity.py install designmd-skills` |

**Skills CLI**

```bash
npx skills add https://github.com/fcakyon/claude-codex-settings/tree/main/plugins/designmd-skills --skill '*'
```

Keep visual tokens, typography, contrast ratios, and component rules in a single Google-spec `DESIGN.md` contract across repositories.

- [`design-md`](https://claudesettings.com/plugins/designmd-skills/skills/design-md/): Author and maintain Google-format `DESIGN.md` specs (`version: alpha`) and run the bundled zero-dependency `audit-design-md.mjs` checker across repos.
- [`extract-design-md`](https://claudesettings.com/plugins/designmd-skills/skills/extract-design-md/): Synced from [google-labs-code/stitch-skills](https://github.com/google-labs-code/stitch-skills) to extract design tokens and `DESIGN.md` specs from frontend codebases or live URLs.

| Skill                                                                              | Description                                                         | ZIP                                                                                                                                                                      |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`design-md`](./plugins/designmd-skills/skills/design-md/SKILL.md)                 | Author, align, and audit Google-spec `DESIGN.md` design systems     | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/design-md.zip)         |
| [`extract-design-md`](./plugins/designmd-skills/skills/extract-design-md/SKILL.md) | Extract `DESIGN.md` design tokens from source code or rendered URLs | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/extract-design-md.zip) |

Pairs naturally with `frontend-design-skills`.

<!-- skill-examples designmd-skills -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `design-md` | Audit DESIGN.md against Google's format. Fix unused tokens and any button text below 4.5:1 contrast. | A corrected DESIGN.md, the before and after contrast ratios and the linter report. |
| `extract-design-md` | Extract a DESIGN.md from this Tailwind app. Merge near-duplicate grays and document the button, card and input styles. | A DESIGN.md with named colors, type and spacing scales and component rules, all taken from your source files. |

<!-- end-skill-examples -->

</details>

<details>
<summary><strong><a href="https://claudesettings.com/plugins/onepassword-skills/">onepassword-skills</a></strong> - Manage logins, 2FA, and API keys across coding machines with 1Password.</summary>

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
| [`setup`](https://claudesettings.com/plugins/onepassword-skills/skills/setup/)             | Install `op`, configure Service Accounts across Linux/macOS and T3      | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/onepassword-skills-setup.zip) |
| [`onepassword`](https://claudesettings.com/plugins/onepassword-skills/skills/onepassword/) | Fill browser logins and 2FA, organize `agent-vault`, run `op run` flows | [![ZIP](https://img.shields.io/badge/⬇%20ZIP-2ea44f?style=flat-square)](https://github.com/fcakyon/claude-codex-settings/releases/latest/download/onepassword.zip)              |

Pairs naturally with [`zendriver`](./plugins/zendriver).

<!-- skill-examples onepassword-skills -->

| Skill | Example prompt | Expected result |
| --- | --- | --- |
| `setup` | Set up the 1Password CLI on my Ubuntu server so agents can read agent-vault over SSH without a prompt. It works only in my interactive shell now. | The CLI installed, a service account token file only you can read, shell startup fixed for SSH commands, and a vault read that confirms access. |
| `onepassword` | Move the secrets in this project's .env file to the agent-vault in 1Password, and start the app with op run. Don't print any values. | A .env.template with 1Password references only, a check that every field resolves, and the op run command that starts the app. |

<!-- end-skill-examples -->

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
- [Cursor Plugins](https://cursor.com/docs/reference/plugins) - Plugin format reference
- [AGENTS.md](https://agents.md/) - Cross-tool agent specification
- [Agent Skills](https://agentskills.io/) - Open format for giving agents new capabilities

## Thank you for the support!

[![Downloads](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Ffcakyon%2Fclaude-codex-settings%2Ftraffic-data%2Fclones.json&cacheSeconds=3600)](https://github.com/fcakyon/claude-codex-settings/blob/traffic-data/history.json)
[![Views](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Ffcakyon%2Fclaude-codex-settings%2Ftraffic-data%2Fviews.json&cacheSeconds=3600)](https://github.com/fcakyon/claude-codex-settings/blob/traffic-data/history.json)

[![Star History Chart](https://api.star-history.com/chart?repos=fcakyon/claude-codex-settings&type=date&legend=top-left&sealed_token=XUyolbkBvYr4r7i8K4yp7jzmFirpgK9P7VrIyfc0zXE5Lcwa5nRzf05tsD04MmQnagSYiVhl0k8nnC8itdsne9RObHgzNpCsQUaChDLQhWYZ91aNHYgHmMofaa_ErKs0SST2uheeqNPROwHsU_LdEvIYHyYbVL9YZYg5aRfVHM0oZZ4DKWSlgwaRsQ3b)](https://www.star-history.com/?repos=fcakyon%2Fclaude-codex-settings&type=date&legend=top-left)

<h3 align="center">Contributors</h3>

<p align="center">
    <a href="https://github.com/fcakyon/claude-codex-settings/graphs/contributors">
      <img src="https://contrib.rocks/image?repo=fcakyon/claude-codex-settings" />
    </a>
</p>
