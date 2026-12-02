---
name: pr-standards
description: 'Defines the PR title and description format, written for agent and human reviewers. Loaded by the Integrator.'
user-invocable: false
---

# PR Standards

The format of a PR title and description. The Integrator loads this skill when drafting.

## Precedence

- A project PR template (named in `## Conventions`, or `.github/pull_request_template.md` or `.github/PULL_REQUEST_TEMPLATE/`) defines the body. Fill every section of it instead of the layout below.
- The **Ticket reference** convention in `## Conventions` defines the title.
- This skill applies to whatever neither defines.
- Rule Zero of the `git-standards` skill always applies: no AI attribution and no session link in the title or body.

## Title

Default, unconfirmed: in effect until the team confirms or replaces it through the **Ticket reference** convention.

- `[<Ticket>] <subject>` when the spec's **Ticket** is not `none`, for example `[TF-123] Add billing tab to settings`.
- Otherwise `<subject>`.

The subject is in imperative mood, has no trailing period, and the whole title is at most 72 characters including the prefix.

## Body for Agent Readers

Short labelled sections, bullets not prose, each fact once, exact file paths and commands. Drop a section with nothing to say. In order:

1. **Summary:** 1 to 3 bullets on what changed.
2. **Why:** the problem or ticket, with the ticket ID or link.
3. **Changes:** grouped by area, with file paths.
4. **How to verify:** exact commands, then manual steps.
5. **Evidence:** the before and after pairs, each as `![before - <label>](./evidence/before-<label>.png)` and `![after - <label>](./evidence/after-<label>.png)`, or `Evidence: not captured - <reason>`. Drop it when evidence was skipped as not applicable.
6. **Known Improvements:** the suggestions in `review.md` and any `suggestion` findings in `notes.md`.
7. **Sensitive Files Changed:** each `protected-file` gate warning, unless the plan called for that file.
8. **Manual checks:** from `## Not Tested` in `notes.md`, including login-gated screens.
9. **Deviations:** from `## Deviations` in `notes.md`.
