---
name: state-machine
description: Defines the .gsd state directory - the per-feature folder layout, the status and notes files, the finding format and routes, and the stop protocol every role follows.
user-invocable: false
---

# State Machine Protocol (.gsd)

Roles never hand work to each other in conversation. They hand it off through the files below. Every role reads its inputs from these files and writes its results to them, so a role can be stopped, replaced, or restarted at any point without losing anything.

Git already records what changed. These files record only what git cannot: what was approved, where the pipeline is, and what went differently.

## 1. Layout

```
.gsd/
  project-context.md          shared by every feature
  <slug>/
    spec.md                   what was approved
    plan.xml                  the tasks
    mockups/                  the approved mockups, one HTML file per screen
    status.md                 where the pipeline is, and any open stop
    notes.md                  decisions, deviations, findings, test ledger
    review.md                 the Reviewer's last self review
    pr.md                     the PR draft awaiting ship approval
    checks/                   the QA Engineer's browser checks and their results (never committed)
    mockup-check/             the Reviewer's captures of each mockup and its built screen
    evidence/                 the Integrator's before and after screenshots
    rfc.md                    the approved RFC (RFC Mode, `repo` location)
  peer-reviews/<slug>.md      Reviewer output for another developer's PR
  proposals/<slug>.md         the Architect's proposal under review, before approval
  proposals/<slug>/           its mockups, when they are not reviewed in Lavish
```

Each feature has its own folder. Folders coexist, so several features can be in progress at once. Finished features stay where they are.

## 2. Setup Rule

Before reading or writing `.gsd/` for the first time in a run, run this from the repository:

```bash
node "${CLAUDE_SKILL_DIR}/scripts/gsd-setup.mjs"
```

It creates `.gsd/`, git-excludes it, sets up Orca's shared `.gsd` (`orca.yaml`, and the link from a linked worktree). From a linked worktree it also copies each git-ignored `.env` or `.env.*` file at the primary checkout's root that the worktree lacks: it never overwrites a file, prints file names only, and later changes in the main checkout do not carry over to a copy. It is safe to run every time. If it exits non-zero, stop and show the user its message. If it warns about `orca.yaml`, pass the warning on to the user.

If `${CLAUDE_SKILL_DIR}` is not substituted in your environment, the script is at `scripts/gsd-setup.mjs` inside this skill's folder.

Never stage or commit anything under `.gsd/`.

## 3. Slug and Active Feature

- **Slug:** the kebab-case short description of the branch name. Branch `feature/add-net-worth-component` gives the slug `add-net-worth-component`.
- **Active feature:** the folder whose name matches the slug of the current branch (`git branch --show-current`).
- If no folder matches the current branch, do not pick another one. Say which folders exist and ask.
- **Base ref:** what a branch is compared with. Run `git fetch origin +refs/heads/<Base Branch>:refs/remotes/origin/<Base Branch>` as best effort. The base ref is `origin/<Base Branch>` when that ref exists, else the local `<Base Branch>`. The destination is spelled out because `git fetch origin <branch>` can succeed and update only `FETCH_HEAD`, leaving `origin/<branch>` stale. Roles that diff, log, or check out a branch's base use the base ref.
- **Stacked branch:** its spec's **Base Branch** is its parent, the branch of another feature's PR. Once `gh pr view <parent branch> --json state,baseRefName` shows `MERGED`, every role uses that PR's `baseRefName` as the Base Branch instead of the parent. The spec is not edited for this.
- Read and write only the active feature's folder and `project-context.md`. Other features' folders belong to other work.

## 4. Project Context

`.gsd/project-context.md` is the repository's memory across features.

- **Merge-only:** add new patterns, stack details, and discoveries. Never delete or overwrite what is there.
- **Four sections reflect the present, not history, and are updated in place** when the user gives new or corrected information:
  - `## Conventions` - base branch, branch naming, commit format, PR template, ticket reference, protected files, other team rules. Two entries are optional and asked by the role that first needs them: `RFC location` (`repo <folder>` or `clickup-doc <space or folder>`, asked by the Architect) and `ClickUp list` (`<name> (<id>)`, asked by the PM). A third optional entry, `Console output paths`, is maintained by the user: the files and folders, comma-separated, where console output is intended.
  - `## Commands` - the exact commands the gates and the `evidence` skill use, one per line:
    ```markdown
    ## Commands
    - test: <command>
    - test rerun: <command with {files}>
    - lint: <command>
    - start: <command>
    - app url: <url>
    - auth state: <file under .gsd/, or none>
    ```
    `start` starts the app from a fresh checkout, including installing dependencies. `app url` is where it answers locally. `auth state` is the saved browser session the `evidence` skill signs in with, or `none` when the app needs no sign-in. Write `none` for a command the project does not have. `test rerun` is optional: the gates use it to run the failing test files once more after `test` fails. It holds `{files}` where those files go, must take them as literal paths and run every one of them (for Jest, `--runTestsByPath`), and must also run every other step of `test`, such as a build. Set it only when `test` runs every test file whatever fails, because the rerun covers only the files the output names. A `test` that stops at its first failure (`--bail` in Jest and Vitest, `-x` in pytest), on the command line or in the runner's config, does not qualify. Pytest also needs `--continue-on-collection-errors` in `test`: by default, one file that fails to import keeps every other file from running.
  - `## Local sign-in` (only when `auth state` is not `none`) - how the `evidence` skill signs in locally: `script` (the sign-in script under `.gsd/`), `sign-in path` (where the app redirects when signed out), and any local setup step the sign-in depends on.
  - `## Workflow options` - which optional parts of the workflow this project uses:
    ```markdown
    ## Workflow options
    - Visual alignment (Lavish): on | off
    ```
    When an option is `off` or the section is missing, do not read the skills or files that option covers.
  - `## Role runtimes` (optional) - which tool runs each role by default, `claude` or `codex`, one line per role key (`architect`, `coordinator`, `builder`, `qa`, `reviewer`, `integrator`):
    ```markdown
    ## Role runtimes
    - builder: codex
    - qa: claude
    ```
    A role that is missing, or a missing section, means `claude`. The user maintains this section; no role edits it.

## 5. The Plan

`plan.xml` keeps the `<phase>` and `<task>` structure. Every task has an `id` (`<task id="2.1">`), a `<name>`, an `<action>`, and a `<verify>`.

- Never write completion status into the plan. Progress lives in `status.md`.
- Only the Architect edits the plan. Fixes are appended as a new phase, never by rewriting earlier phases. The one exception: at `stage: plan-review` nothing is built yet, so the Architect revises the plan in place.

## 6. The Status File

`status.md` says where the pipeline is. The coordinator decides what happens next from this file and from the `route` and `status` lines of the findings in `notes.md`, and from nothing else.

```markdown
# Status: <slug>

stage: planning | plan-review | build | qa | gates | review | ship | done
stop: none | deviation | blocker | budget | remediation-approval | findings | ship-approval
runtimes: <empty, or role=tool pairs, e.g. qa=codex, reviewer=claude>
reviewed: <empty, or the full hash of the last commit the Reviewer reviewed>
stop_detail: <empty, or the stop block (Section 9) on the lines below, up to ## Tasks>

## Tasks
- [x] 1.1 <task name> (<commit hash>)
- [ ] 1.2 <task name>

## Gates
- commit: <full commit hash>
- test: `<command>` - passed
- lint: `<command>` - passed
- warnings: none

## History
- <date> <role>: <one-line outcome>
```

Rules:

- Before a role ends its run, it sets `stage` and `stop`, and appends one line to `## History`.
- The Builder ticks a task only after its `<verify>` passed and its commit exists. The one exception: `<verify>` fails only on a QA-written test that the Builder has raised as a `route: qa` finding (see the Builder's definition).
- When the Architect appends a phase to the plan, it adds that phase's tasks to `## Tasks` unticked.
- `stage` names the step that should run next, not the one that just finished.
- Only the coordinator writes `runtimes:`, when the user asks for a tool for a role in this feature. It overrides `## Role runtimes` in `project-context.md` for that feature.
- Only the Reviewer writes `reviewed:`, at the end of a self or late review. It is where the next late review starts.
- Only the coordinator writes `## Gates`. It records the last gates run when that run passed: it is replaced on every pass, removed on a failure, and absent until the first pass. `test` and `lint` read `none` when the project has no such command. Warnings are listed one per sub-bullet under `warnings:`, as printed.
- When the coordinator shows a `route: user` finding, it appends a History line containing `asked user F<n>`, so the ledger still counts it after a later change of route.

## 7. The Notes File

`notes.md` has fixed sections. A role appends to its own sections and never edits another role's entries, with one exception: the role that resolves a finding updates that finding's `status` line.

| Section | Written by | Content |
|---|---|---|
| `## Decisions` | Architect | The approach chosen, trade-offs, and findings deliberately not planned |
| `## Deviations` | Builder | Where the build departed from the plan, and why |
| `## Findings` | QA Engineer, Reviewer, gates script, Integrator (environment failures, and a failed push or PR creation), and the Architect for review feedback from people | One entry per finding, in the format of Section 8 |
| `## Test Ledger` | QA Engineer | Each test, the behavior it protects, its reason, and its failure statement |
| `## Not Tested` | QA Engineer | Behaviors deliberately not tested or left as manual checks, with reasons |

Write an entry only when there is something to record. A build that followed the plan leaves `## Deviations` empty.

## 8. Findings

Every problem one role raises for another is a finding in `notes.md`:

```markdown
### F<n> - <one-line title>
- source: builder | qa | reviewer | gates | integrator | user
- severity: blocker | important | suggestion
- route: direct | architect | qa | environment | user | none
- where: <file>:<line>
- proof: <failing test name, gate check name, or none>
- catchable-by: <lint | type | test | gates> - <the specific rule, type, test, or check>, or none
- status: open | planned (<task id>) | resolved (<commit hash>) | resolved (plan revised) | resolved (answered, no change) | resolved (environment) | accepted by user
- detail: <what is wrong, expected versus actual>
```

`planned` means the Architect has put the fix into an approved plan task; only `open` findings are routed. `<n>` is the next unused number in the file. A finding must be locatable from `where` without re-scanning the code.

`catchable-by` names the cheapest automatic check that would have caught the problem. The Reviewer writes it in self mode; other findings leave the line out. The Architect adds the named check when it plans the fix. A finding fixed without a fix plan (`direct` or `qa`) gets no added check.

### Routes

Whoever raises a finding sets its `route`. A finding from the plan review always takes `route: architect`. For every other finding, apply these rules in order and take the first that matches:

1. **`user`** - AI attribution in the branch's commit history (no role rewrites history), a `placeholder-copy` gate failure (only the user knows whether the copy is final), a failed push or PR creation, or a finding that repeats an earlier one which was already resolved or answered.
2. **`environment`** - a browser run of the `evidence` skill could not run because of the local environment: the app did not start or answer, the session is missing or expired, or the browser is not installed. Fixed by the environment fixer, never by changing the work.
3. **`qa`** - the finding concerns test code only: a `[Test Quality]` finding, a skip this branch introduced, or a protected behavior with no test.
4. **`direct`** - all three of these hold:
   - it names the exact location or locations to change (a lint failure names them in its output);
   - fixing it adds or changes no protected behavior;
   - a failing test or a gate check already proves it, or it is the removal of a `[Debug Leftover]`.
5. **`architect`** - everything else.

The Builder re-checks the three `direct` conditions before acting on such a finding. If any does not hold, it leaves the finding unfixed, changes its `route` to `architect`, and ends its run without a stop; the coordinator's loop then sends it to the Architect.

A finding is routed once. If the same finding is raised again after its fix or its answer, it is raised with `route: user` and names the earlier finding, and the user decides.

Suggestions are not routed. A finding with `severity: suggestion` takes `route: none` and stays in `notes.md`; it does not go into the PR description.

## 9. The Stop Protocol

A stop is the only time a role waits for the user. Each role's definition lists the stops it may raise. It may raise no others.

To stop:

1. Write `stop: <type>` in `status.md`, and the stop block below `stop_detail:`. The block must let the user decide without opening other files.
2. Append the `## History` line. It must contain `stop <type>` (for example `stop ship-approval`) so the ledger can count it.
3. End your run with the stop block as your final message. Do not continue past the stop in the same run. If anything reaches your session after the stop, even the user's answer typed into your own pane, do not act on it and change no file. Reply only that the answer goes to the coordinator, or, when no coordinator runs, to a fresh instance of your role started with `Resume. The user's answer to your <stop type> stop: "<their words>"`.

The stop block is laid out for reading at a glance, never as a paragraph:

```markdown
**<Stop type>: <the decision, as one question>**

**Context**
- <one fact the user needs to decide, per bullet: what happened, what it affects>

**Options**
1. <option> - <what happens if chosen>
2. <option> - <what happens if chosen>

**Recommended:** <option number>. <the reason, in one line>

**Reply:** a number, or your own words.
```

- Each option names exactly one action, taken by one role. Never put a choice inside an option ("the Architect or QA"): that forces a second stop.
- Keep each bullet to one line. Give only what the decision needs; point to a file for the full text, but never instead of the facts.
- Use no `#` headings inside the block: `status.md` uses them for its sections.
- Each role's definition says what its stops put under Context and Options.

To resume, a fresh instance of your role is started with a `Resume` instruction that quotes the user's answer. This is the only way a stop is cleared. When `status.md` shows your stop and your prompt carries that instruction, the quoted answer is the user's decision: act on it, set `stop: none`, remove the stop block below `stop_detail:`, and continue from the state files. You do not need your earlier context, and you do not need the user to repeat the answer to you directly.

An answer that leaves the choice to you ("you decide", "whatever you think is best", "you handle it") is the user's choice of your **Recommended** option. Act on it as you would on that option's number. Do not stop again to ask the same question.

Do not ask for confirmation of work that was already approved. Approved work proceeds without a stop.
