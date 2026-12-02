---
name: evidence
description: 'Captures before and after screenshots of the pages a feature changes, for the PR. Loaded by the Integrator.'
user-invocable: false
---

# Evidence

Before and after screenshots of the pages a feature changes, attached to the new PR. The Integrator loads this skill in Run 1, after the gates pass.

Evidence never gates shipping. A failure is reported, never raised as a finding or a stop.

## When It Runs

First, delete `.gsd/<slug>/evidence/` if it exists, so the folder only ever holds files from this run.

Then skip, and record the reason, when:

- the spec's `Evidence:` line is `none` or missing;
- `## Commands` in `.gsd/project-context.md` has `start: none`, or has no `start` or `app url` line.

## Inputs

- The spec's `Evidence:` line, one entry per page as `<path> - <label>`. Each label becomes a kebab-case file name.
- `start` and `app url` from `## Commands`.
- The base branch from `## Conventions`.

## Capture One Side

Run this procedure twice: once for "before", once for "after".

1. **Folder.** Before: `git worktree add --detach <scratch dir>/before <base-branch>`. After: the current checkout at `HEAD`.
2. **Check the port is free.** Request `app url` once. If anything answers, stop this side as a capture failure with the reason "something already answers at <app url>" (a running dev server, or a "before" server that survived its stop).
3. **Start the app.** In that folder, run `start` as a tracked background process (Claude Code: Bash with `run_in_background`; Codex: a background process whose ID you keep). Never detach it with `&`, `nohup`, or `start`.
4. **Wait.** Poll `app url` until it answers, for about 3 minutes at most.
5. **Screenshot each page:**
   ```bash
   MSYS_NO_PATHCONV=1 docker run --rm --add-host=host.docker.internal:host-gateway -v "<abs evidence dir>:/out" mcr.microsoft.com/playwright:v1.65.2-noble npx -y playwright@1.65.2 screenshot --full-page --viewport-size=1280,800 "<app url with its host replaced by host.docker.internal><path>" /out/<side>-<label>.png
   ```
   The `MSYS_NO_PATHCONV=1` prefix stops Git Bash rewriting the container path `/out/...` into a Windows path, which would leave the mount empty. It is harmless in other POSIX shells, and is dropped when the command is run from PowerShell.
   `<side>` is `before` or `after`. `<abs evidence dir>` is the absolute path of `.gsd/<slug>/evidence/`, so the files land at `.gsd/<slug>/evidence/<side>-<label>.png`.
6. **Clean up.** Stop the process you started. For "before", run `git worktree remove --force` on the worktree.

The image tag and the `playwright@` CLI version must match. Update them together.

## On Failure

Failure means Docker is not running, `start` exits, the URL never answers, something already answers at the URL before `start`, or a screenshot fails.

- Clean up whatever you started.
- Delete any screenshot whose before or after file is missing.
- Record a one-line reason.
- Raise no finding and no stop.

## Output to the Integrator

The list of before and after pairs with their labels, or the skip or failure reason.

## Scope

Public pages only. Never read, write, or pass credentials. A login-gated screen is a manual check, not evidence.
