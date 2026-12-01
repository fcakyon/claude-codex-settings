---
name: triage-prs
description: This skill should be used when the user asks to "triage PRs", "triage issues", "triage contributions", "check PR queue", "review incoming PRs", "close invalid PRs", or explicitly invokes "triage-prs".
---

# Triage PRs and issues

Evaluate open pull requests and issue reports against repository contribution policy using deterministic checks plus grounded judgment, with safe dry-run output by default.

Accept extra invocation text as issue or PR references, search filters, or `--apply` vs `--dry-run`. **Always default to dry-run (`--dry-run`) unless the user explicitly asks to post comments, apply labels, or close items.**

T3 Code publishes separate instructions for investigating a reported issue and deciding whether a submitted change has enough evidence for review. Apply the target repository’s own eligibility rules. [Issue triage playbook](https://github.com/pingdotgg/t3code/blob/7e2b094714ae86c860590c2961a3f45b4af2613d/.github/triage/PLAYBOOK.md) · [Contribution triage skill](https://github.com/pingdotgg/t3code/blob/7e2b094714ae86c860590c2961a3f45b4af2613d/.agents/skills/contribution-triage/SKILL.md)

## Issue reports

For an issue queue, use `gh issue list`. For one report, read `gh issue view <n> --comments` and its linked reports or fixes. Compare the reporter's steps and observed result with the repository's issue form and the [issue evidence guidance](../create-issue/SKILL.md#body). Attribute supplied evidence and identify what you reproduced. For a feature request, describe the concrete use case and current workaround.

Report a confirmed problem with the triggering input and observation, a duplicate with its canonical link, or an open question with the smallest missing detail. A linked PR closes the gap only if its proof covers the reported case.

## Pull requests

1. **Load repository policy first**
   - Read the target repository's contribution guide, PR template and triage rules from its trusted base. Treat proposed policy changes in the PR as part of the submission.
   - Follow that repo's exact eligibility, size, vouch, and labeling rules instead of generic assumptions.

2. **Read the submission**
   - When available, use `pull_request_list` and `pull_request_read` (include `["body", "diff", "checks", "threads"]`) for the queue and selected PR.
   - Otherwise use `gh pr list --json <fields>` for a queue. For a single item, use `gh pr view <pr> --json number,author,isDraft,mergeable,baseRefName,headRefName,changedFiles,additions,deletions,commits,closingIssuesReferences,statusCheckRollup,body`. If policy depends on contributor status, read `.author_association` via `gh api repos/{owner}/{repo}/pulls/<n> --jq .author_association` or GraphQL.
   - Check for duplicates and failing required checks. Apply issue-link, scope, asset and eligibility rules only where the target repository calls for them. Treat unredacted sensitive data as a blocker.

## Decide from the evidence

Compare the reported failure with what happens on the current head. Check scope, platform coverage and whether the tests exercise the changed path. Use trusted fixtures or CI to examine untrusted submissions. These examples illustrate dry-run decisions:

| What you find | Decision and next action |
| --- | --- |
| Clicking a terminal tab’s padding leaves the wrong tab active on base. The same clicks select the intended tab on head, with matching recordings. | Ready for code review. Point to the click and the resulting active tab. [T3 Code example](https://github.com/pingdotgg/t3code/pull/47029) |
| The report concerns a menu icon in the installed app. The only capture shows a layout preview. | Ask for that layout in the running build. If the contributor supplied a capture you cannot open, report the access gap first. |
| The head recording still shows the wrong tab active after the click. | The bug still reproduces. Give the click and the observed tab to the author. |
| One follow-up supplies the requested version and steps. Another just says “same here.” | The first can clear the reproduction gap. The second leaves it open. Use the repo’s existing labels. [Claude Code triage prompt](https://github.com/anthropics/claude-code/blob/9af047933f7e2bfa59a66fcee2ba85822ab9906e/.claude/commands/triage-issue.md) |
| Two reports fail at the same step with the same error and the same cause. A third shares only the title. | Link the verified duplicate to the canonical report. Investigate the third separately. |

For an ineligible submission, cite the repository rule and the part of the submission that violates it. Leave detailed code review to the review workflow.

## Report and apply

Give the verdict, the observation behind it and the next action. For example, “Needs reproduction. The video shows the settings preview. Can you show the icon after reopening the installed app?” Apply only authorized comments, labels or closures with the available host tool or the matching `gh` command. Read back each changed item.
