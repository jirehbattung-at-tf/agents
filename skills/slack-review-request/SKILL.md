---
name: slack-review-request
description: Drafts the team's Slack review-request message for open and merged PRs and their tickets (ready for review, plus ready for QA). Use when asked to "draft the PR review request", "ask for reviews in Slack", or "post my PRs for review". Draft only, never sends.
---

# Slack review request

Draft one Slack message that asks for review of open PRs and hands merged work to QA.
Always create a **draft** (`slack_send_message_draft`). Never send it. The user sends it.

## Inputs

Take the channel, the people and their Slack IDs, and the ClickUp link pattern from the
project's memory or context (technical reviewer, business sign-off, QA). If any is
missing, look the person up with `slack_search_users` and the channel with
`slack_search_channels`, or ask. Never invent an ID, and ask when a search is ambiguous.
Take the open and merged PRs from `gh pr list --author @me` and each PR's ticket id.

## Format

```
[Greeting, e.g. "Hi team, update on PRs and tickets:"]

_Ready for review_ - <@TECHNICAL_REVIEWER> requesting your review
- [#<PR>](<PR url>) - [TF-<n>](<ClickUp url>) - short description (the PR title is fine if it says enough)
    - sub-bullets only when someone else is needed

_For QA_ - <@QA>, these are merged and ready for QA testing
- [TF-<n>](<ClickUp url>) - [#<PR>](<PR url>) - 1-2 sentences on what changed and where to see it (e.g. the route, as which role). Merged work is live in production.
```

## Rules

- Leave out a stacked PR (its base is another PR's branch) and any draft PR, and tell the user which
  you left out. Review is requested once the PR targets the main branch and its CI has passed.
- Omit "For QA" when nothing is merged.
- Add the business sign-off person as a sub-bullet when the PR changes business or payout
  logic, or clipper-facing copy.
- Proposal-only PRs (docs): tag the QA person and the business sign-off, with a brief
  "what the ticket is for", the Claude artifact link, and a request to review and sign off.
- Re-review after pushes: say so on that PR's line.
- Real Slack mentions use <@USERID>. Italics use underscores.
- Never use an em dash; use a plain "-".
- No co-author lines, no session links, no AI attribution.
- Show the user the draft text and link to the Slack draft. Do not send.
