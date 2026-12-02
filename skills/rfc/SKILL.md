---
name: rfc
description: 'Defines the RFC template and where an RFC is published (a PR in the repo or a ClickUp Doc). Loaded by the Architect in RFC Mode.'
user-invocable: false
---

# RFC

An RFC is a design document that the team reviews before any spec exists. It is written for human reviewers: concrete and short, with no workflow jargon (no task IDs, no `.gsd` paths).

## Template

```markdown
# RFC: <title>

- Author: <name>
- Date: <YYYY-MM-DD>
- Ticket: <ClickUp or GitHub reference, or none>

## Summary
One paragraph: what is proposed and why it matters.

## Problem / Motivation
What is wrong or missing today, and who is affected.

## Proposal
The design: how it works, the main components, and how they fit the existing system.

## Alternatives considered
The other approaches, and why each was not chosen.

## Risks and open questions
What could go wrong, and what is still undecided and needs the reviewers' input.

## Rollout
How and in what order it ships, including migration and rollback.
```

## Locations

The `RFC location` entry in `## Conventions` of `project-context.md` says where an RFC is published. It has one of two forms:

- `repo <folder>`: the RFC is written to `<folder>/<slug>.md` and ships as a PR through the normal pipeline. The default offered is `repo docs/rfcs/`.
- `clickup-doc <space or folder>`: the RFC is published as a ClickUp Doc. Resolve the container ID from the name with `clickup_get_workspace_hierarchy`, then create the Doc with `clickup_create_document` (visibility `PUBLIC`, `create_page: false`) and one page holding the RFC Markdown with `clickup_create_document_page`. Report the Doc URL to the user.

Without a ClickUp tool in the session, `clickup-doc` cannot be used: ask the user to switch the convention to `repo`.
