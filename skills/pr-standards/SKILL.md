---
name: pr-standards
description: 'Defines the PR title and description format, written for agent and human reviewers. Loaded by the Integrator.'
user-invocable: false
---

# PR Standards

The format of a PR title and description. The Integrator loads this skill when drafting.

## Precedence

- A project PR template (named in `## Conventions`, or `.github/pull_request_template.md` or `.github/PULL_REQUEST_TEMPLATE/`) is kept: its lines and checkboxes go first, each answered in one short clause, and any section it requires is filled. The sections below follow it.
- The **Ticket reference** convention in `## Conventions` defines the title.
- This skill applies to whatever neither defines.
- Rule Zero of the `git-standards` skill always applies: no AI attribution and no session link in the title or body.

## Title

Default, unconfirmed: in effect until the team confirms or replaces it through the **Ticket reference** convention.

- `[<Ticket>] <subject>` when the spec's **Ticket** is not `none`, for example `[TF-123] Add billing tab to settings`.
- Otherwise `<subject>`.

The subject is in imperative mood, has no trailing period, and the whole title is at most 72 characters including the prefix.

## Body

Short, bullets not prose, each fact once. State what changed; do not justify or explain it beyond the one why in the Summary. Every PR has the first three sections, in this order.

The body describes the change as it now stands, for a reviewer reading the diff. The workflow's own records stay in `.gsd/<slug>/`, so the body never contains:

- the build's history: departures from the plan, what was tried, what changed between runs;
- what was not done or not tested, including review suggestions left unfixed;
- placeholders or to-dos, such as a recording still to be added;
- statements that something is absent or does not apply ("no before screenshot", "none", "N/A"). When a line has nothing to say, leave it out.

### Summary

- Why this was done, in one sentence or 1 to 3 bullets, with the ticket as a link (`[TF-123](<url>)`) when the spec's **Ticket** is not `none`.
- For a change with a visible UI, the screenshots from the `evidence` skill. Each page's 1280 pair is shown inline as `![before - <label>](./evidence/before-<label>-1280.png)` and `![after - <label>](./evidence/after-<label>-1280.png)`. A new page has only its after shot, shown without comment. Its other widths go in a `<details><summary><label> at other widths</summary>...</details>` block.

### Changes

One short line per meaningful change. No supporting edits and no file-by-file listing.

A change touching authorization, data exposure, or money gets a line saying who can do what.

### How to Test

What was run and whether it passed, not what it proved. Never write that something was not checked in a browser: a check that could not run blocks the PR instead.

- Each exact command run, with pass or fail.
- Each browser check from `.gsd/<slug>/checks/results.json`: the check's name, `passed`, and its screenshot as `![<name>](./checks/check-<name>.png)`.

### Notes for reviewers

Only what must be acted on before merging. Most PRs do not have this section:

- open questions, only a decision the reviewer must make before merge that changes the code and that the workflow could not settle at a stop: each as the question, the options, and the file it affects. Never a question the spec, `notes.md`, or the code already answers, a suggestion, a follow-up idea, or a request for general feedback;
- approvals needed, including each `protected-file` gate warning unless the plan called for that file;
- merge order or rollout steps (migrations, a needed rebase).
