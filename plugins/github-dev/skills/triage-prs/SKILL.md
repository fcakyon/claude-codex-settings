---
name: triage-prs
description: This skill should be used when the user asks to "triage PRs", "triage issues", "triage contributions", "check PR queue", "review incoming PRs", "close invalid PRs", or explicitly invokes "triage-prs".
---

# Triage PRs and issues

Evaluate open pull requests and issue reports against repository contribution policy using deterministic checks plus grounded judgment, with safe dry-run output by default.

Accept extra invocation text as issue or PR references, search filters, or `--apply` vs `--dry-run`. **Always default to dry-run (`--dry-run`) unless the user explicitly asks to post comments, apply labels, or close items.**

## Issue reports

For an issue queue, use `gh issue list`. For one report, read `gh issue view <n> --comments` and its linked reports or fixes. Compare the reporter's steps and observed result with the repository's issue form and the [issue evidence guidance](../create-issue/SKILL.md#body). Attribute supplied evidence and identify what you reproduced. For a feature request, describe the concrete use case and current workaround.

Report a confirmed problem with the triggering input and observation, a duplicate with its canonical link, or an open question with the smallest missing detail. A linked PR closes the gap only if its proof covers the reported case.

## Pull requests

1. **Load repository policy first**
   - Read the target repository's contribution guide, PR template and triage rules from its trusted base. Treat proposed policy changes in the PR as part of the submission.
   - Follow that repo's exact eligibility, size, vouch, and labeling rules instead of generic assumptions.

2. **Phase 1: Deterministic facts**
   - **T3 Code**: Call `pull_request_list` and `pull_request_read` (`include: ["body", "diff", "checks", "threads"]`) to gather author, draft/open state, base/head refs, diff scope, and checks.
   - **CLI clients**: Run `gh pr view <pr> --json number,author,isDraft,mergeable,baseRefName,headRefName,changedFiles,additions,deletions,commits,closingIssuesReferences,statusCheckRollup,body` (note `gh` rejects `authorAssociation` in `--json`, so read `.author_association` via `gh api repos/{owner}/{repo}/pulls/<n> --jq .author_association` or GraphQL).
   - Check for duplicates and failing required checks. Apply issue-link, scope, asset and eligibility rules only where the target repository calls for them. Treat unredacted sensitive data as a blocker.

3. **Phase 2: Engineering fit and quality**
   - Trace each material change to the reported problem on the current head. Read the reproduction and inspect the supplied screenshots, recordings or log excerpts. Compare the actual result with the claim. A preview that renders a fixture, for example, proves less than completing the same action in the installed app.
   - Inspect the implementation and its tests for unnecessary complexity, broken platform parity, tautological assertions or generated churn. Leave detailed correctness review to the repository's review process.
   - Record what the evidence demonstrates and the smallest observation still needed. Distinguish missing proof, a link you cannot access, and evidence that contradicts the claim. Credible contributor evidence can settle a question even when your machine cannot reproduce it. Use a trusted fixture or CI output to evaluate untrusted submissions.

4. **Assign clear triage outcomes**
   - **Eligible / ready**: Matches repo scope and standards, ready for human reviewer assignment or automated review trigger.
   - **Needs author action**: Name the specific unmet repository requirement or unsupported claim and one concrete way to address it. If the blocker is your access to an artifact, report the access gap separately.
   - **Duplicate / superseded**: Point to the canonical PR or issue.
   - **Ineligible / close**: Clearly violates repo contribution policy, spam, or out-of-scope rewrite.

## Report and apply
For each issue or PR, give the scope, observed evidence, gap, verdict and proposed action. Include the affected PR check when relevant.
Only apply authorized actions. Use the PR tools for PRs and `gh issue comment|edit|close` for issues. Read back each changed item.
