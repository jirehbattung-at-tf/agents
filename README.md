# Local AI Agent Workflow

A set of AI agent roles, skills, and scripts that take a ticket from plan to pull request, with you deciding at the points that matter and nowhere else.

Setting up a new machine, or asked by the user to set this repo up? Follow **Setup** below, in order.

The workflow is built on three rules:

1. **Every role works in its own session.** No single context holds the whole feature.
2. **Roles hand off through files, never through a summary.** The files in `.gsd/` are the shared source of truth.
3. **You own the decisions.** You approve the plan, you rule on exceptions, and nothing leaves your machine until you approve it.

The repository can live at any path. It is installed into the tools that use it by a script (see **Setup**).

---

## The Roles

| Role | Invoke | What it does | Edits |
|---|---|---|---|
| **Architect** | `/architect` | Researches the codebase, proposes an approach, with a mockup for a new screen or a layout change, and after you approve, writes the spec and the plan. Accepts a ClickUp task ID or URL as the ticket. Writes RFCs for team review, as a PR or a ClickUp Doc. Also plans every fix that needs a design decision. | `.gsd/`, and RFC Docs in ClickUp |
| **Coordinator** | `/coordinator` | Runs the plan through the roles below, runs the gates, and brings you in only at a stop. It routes; it never writes content or answers for you. | Status lines only |
| **Builder** | run by the coordinator | Implements the plan's tasks, one atomic commit each. Builds only what was planned. | Source code |
| **QA Engineer** | run by the coordinator | Writes the smallest set of tests that protects what the feature changed, and checks UI behavior signed in, in a real browser. Never edits source. | Tests and browser checks |
| **Reviewer** | run by the coordinator, or `/reviewer` | Reviews the spec and plan before the build, and the finished branch against its spec and its approved mockups. Reviews only the new commits after the branch has shipped. Also reviews another developer's PR against its ticket. | Review files only |
| **Integrator** | run by the coordinator | Checks that the gates passed at the current commit, captures before and after screenshots signed in, drafts the PR, and after you approve, pushes and opens it. | The PR draft only |
| **PM** | `/pm` | Turns a PRD, rough idea, or approved RFC into prioritized ClickUp tickets. | ClickUp tasks |

`/builder`, `/qa-engineer`, and `/integrator` also exist for running a single role by hand.

`/manual-test` is not a role. Run it when you want to test a ticket yourself, usually at the ship-approval stop, in a new session on the feature branch. It sets up the local database for the ticket, starts the app, signs you in with the role the ticket needs, and lists the steps to test. It changes no code, PR, or pipeline state. If you find a problem, give it to `/architect` instead of approving. Claude Code only.

---

## How a Ticket Flows

```
you ── ticket ──> Architect ── proposal ──> you approve          (gate 1)
                      │
                      └─ spec + plan
                             │
Coordinator ──> Reviewer (spec + plan) ──> Architect revises, if needed
                      │
                      v
                   Builder ──> QA ──> gates ──> Reviewer ──> Integrator ── PR draft ──> you approve   (gate 3)
                   ^                             │                                        │
                   └──── fixes, routed by rule ──┘                                   push + PR

                    any role may stop on an exception ──> you decide                 (gate 2)
```

### The three gates

| Gate | When | What you decide |
|---|---|---|
| **1. Plan approval** | Before anything is written | The approach, the mockups when there are any, and the **Protected Behaviors**: the list of behaviors that must not break. That list is the test budget |
| **2. Exceptions** | Only when something departs from what you approved | A build deviation or blocker, a change to the test budget, a remediation phase, a finding that came back after its fix |
| **3. Ship approval** | Before anything is pushed | The PR title and description, and the commits going out |

Roles do not stop to report progress or to re-confirm approved work.

Before the build, a fresh Reviewer reviews the spec and plan once. The Architect revises them from the findings, and comes back to you only when a fix changes something you approved. A small ticket skips this review: one or two tasks, no behavior change, and nothing under Ask first.

### Changes after the PR is open

After a late commit, a fix, or a merge from main, review only what is new:

- `/reviewer late` runs one Reviewer over the commits since the last review, and nothing else. For a merge it reads only what was changed by hand, and it checks that every changed test expectation is right. It pushes nothing.
- `/coordinator` on the same branch runs the gates, the same late review, and then the usual ship approval before it pushes.

### Stacked PRs

Each stacked branch is its own feature, with its own folder and its own QA, gates, and review. Its PR opens as a draft. After the PR below it merges, merge the new base into the branch and run `/coordinator`: at your ship approval the Integrator retargets the PR, pushes, and marks it ready, so CI runs before you ask for review.

### Mockups

A new screen (a page, dialog, drawer, or panel) or a layout change needs a mockup you approve with the plan. Other UI changes, such as a label or spacing, skip it; the Architect says which applies and why. After the build, the Reviewer captures the built screen signed in and compares it with the mockup. A mismatch goes to the Architect like any other finding, so you decide whether to fix it. The captures of both are there for you to compare at ship approval.

### How fixes are routed

Every problem a role raises is a **finding** with a route. The first rule that matches wins:

| Route | When | Who fixes it |
|---|---|---|
| `user` | AI attribution in commit history, copy still marked as a placeholder, or a finding that came back after its fix | You decide |
| `qa` | The finding concerns test code only | QA Engineer |
| `direct` | It names the exact location to change, changes no protected behavior, and a failing test or gate check already proves it | Builder, with no re-planning |
| `architect` | Everything else | Architect plans a phase, you approve it, Builder builds it. Before the build, the Architect revises the plan in place |

The Reviewer also names the lint rule, type, test, or gates check that would have caught each finding. When the Architect plans the fix, it plans that check with it, and you approve both together. A check that flags existing code, needs a new dependency or tool, changes CI, or belongs in the gates script is left out of the plan and offered to you at the same stop.

When the spec's Protected Behaviors read `None - this work changes no behavior`, QA is skipped.

---

## State (`.gsd/`)

All state lives in a `.gsd/` folder in the project, excluded from git. Each feature has its own folder, named after its branch, so several features can be in progress at once.

```
.gsd/
  project-context.md        stack, conventions, commands, workflow options
  <slug>/
    spec.md                 what you approved
    plan.xml                the tasks
    mockups/                the mockups you approved
    status.md               where the pipeline is, and any open stop
    notes.md                decisions, deviations, findings, test ledger
    review.md               the Reviewer's last review
    pr.md                   the PR draft awaiting your approval
  peer-reviews/<slug>.md    reviews of other developers' PRs
```

Git records what changed. These files record only what git cannot: what was approved, where things stand, and what went differently. The full protocol is the `state-machine` skill.

---

## Skills (`skills/`)

### Roles

| Skill | Description |
|---|---|
| `architect` | The Architect's definition. Invoked as `/architect`. |
| `coordinator` | The coordinator's definition. Invoked as `/coordinator`. |
| `pm` | The PM's definition. Invoked as `/pm`. |
| `builder-role`, `qa-role`, `reviewer-role`, `integrator-role` | The Builder, QA Engineer, Reviewer, and Integrator definitions. The Claude agent of each role loads its skill; in Codex the coordinator runs it as `$builder-role` and so on. Not invoked directly in Claude (use `/builder`, `/qa-engineer`, `/reviewer`, `/integrator`). |

### Workflow

| Skill | Description |
|---|---|
| `state-machine` | The `.gsd/` layout, the status and notes files, finding routes, and the stop protocol. Loaded by every role. |
| `gates` | The mechanical checks as a script: merge conflicts with the base, test and lint commands (with one rerun of failing test files), skip markers, debug leftovers, and placeholder copy on added lines, AI attribution in commits, protected files, branch freshness. Console output is allowed on the paths listed under `Console output paths`. |
| `grilling` | The Architect's interview before it proposes, one round of numbered questions at a time. Also usable on demand ("grill me"). From Matt Pocock's skills (MIT). |
| `simplicity-standards` | What simpler code means. Loaded by the Builder's simplification pass and the `review` skill. |
| `testing-standards` | What earns a test, what never does, how strong a test must be, and how tests are pruned and judged. |
| `review` | The code quality review the Reviewer applies. Also usable on demand. |
| `git-standards` | Commit message format and the no-AI-attribution rule. |
| `evidence` | Runs the app in a signed-in headless browser: before and after screenshots for the PR (Integrator), browser checks of UI behavior (QA Engineer), the comparison with approved mockups (Reviewer), and the environment fixer the coordinator starts when a browser run cannot run. A change with a visible UI does not ship without its screenshots. |
| `pr-standards` | The PR title and description format: Summary, Changes, How to Test, and Notes for reviewers when needed. Loaded by the Integrator. |
| `rfc` | The RFC template and where an RFC is published (a PR in the repo or a ClickUp Doc). Loaded by the Architect in RFC Mode. |

### Per-project options

The Architect asks about these once per project and records the answer under `## Workflow options` in `.gsd/project-context.md`. With an option off, no role reads the files it covers.

| Option | What it turns on |
|---|---|
| **Visual alignment** | For a new screen or a layout change, the Architect presents its proposal and mockups as a `lavish` review page. When off, the mockups open as plain HTML files in your browser. Other proposals open in Plannotator when it is installed, else as text. |

### On demand

| Skill | Description |
|---|---|
| `impeccable` | Frontend design toolkit (`/impeccable <command>`). You invoke it; no role calls it. |
| `copywriting`, `copy-editing` | Marketing and page copy. Selected per ticket by the Architect when the work involves copy. |
| `lavish` | Turns plans, comparisons, and reports into reviewable HTML pages. |
| `back-prop` | Back-propagates reusable components from a deployed prototype into the canonical component library. |
| `daily-update` | Drafts your daily work update for Slack from GitHub, ClickUp, and the channel itself. Run `/daily-update` from the project; it reads `## Daily update` in that project's `.gsd/project-context.md`. It never sends. |

> To add a skill, create `skills/<name>/SKILL.md` with a `name` and a `description` in its frontmatter, then run the install script again. The Architect uses the description to decide relevance and records the skills it selects on the spec's `Skills:` line, so the Builder and QA Engineer load exactly those.

---

## Setup

This section is a runbook for a new machine (Windows or macOS). If you are an agent running it, work through the steps in order. A step marked **User** needs the person: stop, explain what is needed and why, and for a terminal command suggest they type `! <command>` so it runs in this session. Never guess an identity (name, email) or a secret (token).

### 1. Prerequisites

Check each tool first with its version command, and install only what is missing.

| Tool | Needed for | Windows (PowerShell) | macOS (Homebrew) | Check |
|---|---|---|---|---|
| Claude Code | Everything | `winget install Anthropic.ClaudeCode` | `brew install --cask claude-code` | `claude --version` |
| `git` | Everything | `winget install --id Git.Git -e --source winget` | `brew install git` | `git --version` |
| Node.js 22+ | The install script, the gates script, PR screenshots, and the optional Lavish pieces | `winget install OpenJS.NodeJS.LTS` | `brew install node` | `node --version` |
| GitHub CLI (`gh`) | The Integrator (opening PRs), the Reviewer (reading PRs), and tickets given as GitHub issues | `winget install GitHub.cli` | `brew install gh` | `gh --version` |
| Codex CLI | Running roles in Codex instead of Claude Code (optional, see **Claude or Codex per role**) | `npm install -g @openai/codex` | `npm install -g @openai/codex` | `codex --version` |
| Orca | Running each role in its own pane of the ticket's tab (see step 5) | [Download the installer](https://orca.dev/download) | `brew install --cask stablyai/orca/orca` | Open the app |
| Plannotator | Reviewing the Architect's proposals and the branch diff in the browser (optional; falls back to text) | `$env:PLANNOTATOR_MINIMAL = "1"; irm https://plannotator.ai/install.ps1 \| iex` | `curl -fsSL https://plannotator.ai/install.sh \| bash -s -- --minimal` | `plannotator --version` |

Homebrew itself is installed from [brew.sh](https://brew.sh). Open a new terminal after installing a tool so it is on the `PATH`.

The minimal Plannotator install writes only the binary: no skills, hooks, or plugin.

### 2. User steps

These cannot be done by an agent. Each one is **User**.

1. **User:** sign in to Claude Code. Run `claude` and follow the browser prompts.
2. **User:** sign in to GitHub with `gh auth login`.
3. **User:** set the git identity. Ask which email to use, because work and personal machines differ.
   ```bash
   git config --global user.name "Your Name"
   git config --global user.email "you@example.com"
   ```
4. **User, only to run roles in Codex:** sign in to Codex with `codex login`.
5. **User, Windows only:** turn on Developer Mode (Settings, System, For developers) so symlinks can be created. Without it the install in step 4 fails.

### 3. Clone anywhere

```bash
git clone https://github.com/jgbattung/agents.git
cd agents
```

### 4. Install

The install script links each agent, skill, and command individually into the tool's folders, and links `AGENTS.md` as `~/.claude/CLAUDE.md`. It never overwrites anything: an existing path is reported and skipped.

A global install also merges `settings/claude.json` into `~/.claude/settings.json`. It adds each missing setting, creates the file if it does not exist, and never changes a value that is already there: a differing value is kept and reported as `differs`. A `settings.json` that is not valid JSON is left untouched and reported as skipped. The template includes `attribution` turned off, because the roles never add AI attribution to commits or PRs (Rule Zero of the `git-standards` skill) and the gates fail a branch that has any, so Claude Code's own default must not add it behind their back. To change a carried preference, edit `settings/claude.json`.

```bash
# See what it would do
node scripts/install.mjs --dry-run

# All projects (links into ~/.claude, merges the settings template)
node scripts/install.mjs

# One project only (links into <project>/.claude; settings are not touched)
node scripts/install.mjs --project /path/to/project

# Codex, all projects (skills into ~/.agents/skills, AGENTS.md as ~/.codex/AGENTS.md; no settings)
node scripts/install.mjs --provider codex

# Codex, one project only (skills into <project>/.agents/skills)
node scripts/install.mjs --provider codex --project /path/to/project
```

Run the script once per tool you use: the Claude install and the Codex install are separate. The Codex install links no agents or commands, because Codex has neither; it runs the roles as skills.

- If a target folder such as `~/.claude/skills` is itself a symlink to somewhere else, the script refuses to link into it and says so. Remove that link first, or use a project install.
- On Windows, an `EPERM` error on `symlink` means Developer Mode is off. Go back to the **User** step in step 2.
- After pulling new agents or skills, run the script again. Existing links are left alone.

`AGENTS.md` is the global instructions file. It carries the provider-neutral name; the script links it to the name each tool expects.

### 5. Orca

1. Install Orca (step 1).
2. **User:** sign in to Orca.
3. Open a Claude Code terminal in Orca once. Orca then writes its own hooks, status line, theme, the `ctrl+alt+g` shortcut, and its skills (`orca-cli`, `orca-computer-use`, `orchestration`). None of these are in this repository.
4. Add your repositories in Orca again. Whether signing in restores them is not confirmed, so expect to re-add them.

For sharing `.gsd/` between workspaces, see **Runtimes > Orca** below.

### 6. Browser for evidence

The `evidence` skill runs a pinned Playwright from its own folder. Once per machine, after the install:

```bash
cd skills/evidence
npm install
npx playwright install chromium
```

Per project, the Architect asks once how you sign in to the app locally, and records it in `.gsd/project-context.md` (`auth state` and `## Local sign-in`) with a sign-in script in `.gsd/`. When a session expires, the environment fixer signs in again with that script.

### 7. Optional

- **Impeccable design hooks:** in a project where you use `/impeccable`, run `impeccable hooks on`. It writes the hooks itself.
- **Plannotator sharing off:** set `PLANNOTATOR_SHARE=disabled` as a user environment variable, so no proposal or diff is ever uploaded for sharing. On Windows run `setx PLANNOTATOR_SHARE disabled`. On macOS add `export PLANNOTATOR_SHARE=disabled` to `~/.zshrc`.
- **ClickUp tickets:** in Claude Code, connect the ClickUp connector at claude.ai. In Codex, add ClickUp's remote MCP server `https://mcp.clickup.com/mcp` and sign in to it (see `codex mcp --help`). The PM uses it to create tickets, and the Architect uses it to publish RFC Docs. Without it, paste the task text to the Architect, and the PM prints its tickets as text.

### 8. Verify

1. `node scripts/install.mjs --dry-run` reports `0 would link` and every setting `already-set`. A setting reported as `differs` is not an error: the existing value was kept, so tell the user which one.
2. After a Codex install, `node scripts/install.mjs --provider codex --dry-run` reports `0 would link`.
3. `gh auth status` shows you are logged in.
4. Start a new Claude Code session in any project and type `/`. You should see `/architect`, `/coordinator`, `/pm`, `/builder`, `/qa-engineer`, `/integrator`, `/reviewer`, and `/manual-test`. If they are missing, read what the dry run reports.
5. Inside Orca, the Orca status line shows in a Claude Code terminal.

### 9. What does not carry over

Out of scope for this repository, so expect to rebuild or skip them:

- Claude Code memory (`~/.claude/projects/*/memory/`).
- In-progress `.gsd/` state in your projects.
- The permission allowlist. It is rebuilt as you approve commands.
- Orca's local repository and workspace list (see step 5).

---

## Quick Start

1. Complete **Setup**.
2. In your project, start on a branch for the ticket, or on the base branch and let the Architect create one.
3. Plan the ticket. The first run in a project also asks for the team's conventions, the test and lint commands, and the workflow options.
   ```
   /architect <ticket text, or a GitHub issue number or URL>
   ```
4. Approve the proposal. The Architect writes the spec and plan to `.gsd/<slug>/`.
5. In a fresh session on the same branch, run the pipeline (inside Orca, the Architect opens the coordinator for you, to its right):
   ```
   /coordinator
   ```
6. Answer the stops as they come. The last one is the PR draft.

To review someone else's PR, check out their branch and run `/reviewer <PR number> <acceptance criteria>`.

---

## Runtimes

| Runtime | Status | How roles run |
|---|---|---|
| **Claude Code** | Built | The Architect in its own session. Every other role as a subagent of the coordinator's session. |
| **Codex CLI** | Built | Each role in its own Orca pane. Outside Orca, the Architect, the PM, and single roles run by hand (`$architect`, `$pm`, `$builder-role`, and so on); the coordinated pipeline needs Orca. |
| **Orca ADE** | Built | Each role in its own pane of the ticket's tab, with one worktree per ticket. Each pane runs Claude Code or Codex. |

The roles, the state files, and the scripts are the same in all of them. Only the coordinator's runtime section differs.

### Claude or Codex per role

Each role can run in Claude Code or in Codex. The default is Claude.

- **Project default:** a `## Role runtimes` section in `.gsd/project-context.md`, one line per role (`architect`, `coordinator`, `builder`, `qa`, `reviewer`, `integrator`), each `claude` or `codex`. You maintain it.
  ```markdown
  ## Role runtimes
  - builder: codex
  ```
- **For one feature:** tell the coordinator, for example "use Codex for QA". It records the choice on the `runtimes:` line of the feature's `status.md`, which overrides the project default, and uses it the next time that role starts.
- **Model and effort:** a Codex role runs on the model and effort equivalent to its Claude one. The table is in the `coordinator` skill. The Claude values are also set in the agent files and in the Architect's coordinator launch, and are changed in all three together.
- **Orca required:** the coordinator starts a Codex role in an Orca pane. A role you run by hand in Codex uses that session's model.

### Orca

**Share `.gsd/` between workspaces.** Every workspace of a repository must see the same `.gsd/`, so that `project-context.md` is shared and each feature folder survives its workspace. This is set up automatically: the first time a role (Architect, PM, or Reviewer in peer mode) runs in a repository, it runs `skills/state-machine/scripts/gsd-setup.mjs`. The script creates and git-excludes `.gsd/` in the primary checkout, creates an untracked `orca.yaml` there when none exists, and, inside a linked workspace, links the workspace's `.gsd` to the primary one. There it also copies each git-ignored `.env` or `.env.*` file at the primary checkout's root that the workspace lacks. An existing file is never overwritten, and later changes in the main checkout do not carry over to a copy. To set it up by hand, `orca.yaml` at the root of the primary checkout is:

```yaml
worktree:
  sharedDirectories:
    - .gsd
```

An existing `orca.yaml` is never edited. For a hand-written `orca.yaml` that does not list `.gsd`, the script warns and prints the lines to add.

Known limits:

- If a team later commits its own `orca.yaml`, `git pull` silently replaces the ignored local copy. The next script run warns if `.gsd` is no longer listed.
- `git clean -x` in the primary checkout deletes `.gsd/`.
- Workspaces created before `.gsd/` existed in the primary are fixed by the script's link step the first time a role runs in them.

Each new workspace then gets `.gsd` as a link to the primary checkout's folder (a junction on Windows). Removing a workspace leaves the primary folder intact.

**Run a ticket.** Create a workspace for the ticket in Orca, open a Claude Code terminal in it, and run `/architect <ticket>`. After you approve the plan, the Architect opens the coordinator in a new pane to its right. The coordinator opens each role in a pane below itself and closes that pane when the role finishes. Each pane's Claude session is named after its role (Coordinator, Builder, QA, Reviewer, Integrator, Architect), which becomes its terminal title. Starting with `/coordinator <ticket>` and no plan tells you to run `/architect` instead. A stop marks the workspace unread with a comment, which fires a system notification.

**The Orca UI and the three gates.**
- **Plan approval** happens in the Architect's pane.
- **Before ship approval,** review the branch's diff by running `/architect Review the diff` (or asking the Architect in its pane). It opens the diff in Plannotator and records your annotations as findings, which it plans as a remediation phase. The coordinator also opens the PR draft (`.gsd/<slug>/pr.md`) as a tab in the workspace, where you can read it rendered or edit it before you answer. Then answer the ship-approval stop.
- **After the build,** use Design Mode in Orca's browser to point at UI elements you want adjusted. Those adjustments are unplanned work too, and go to the Architect the same way.

---

## Ledger

`skills/state-machine/scripts/ledger.mjs` turns a project's `.gsd/` histories into numbers: per feature, the review rounds, stops by type, findings by source and severity, and findings sent to you. A finding counts as sent to you once per feature when it has `route: user`, was `accepted by user`, or was shown by the coordinator (its `asked user F<n>` History line), even if it was rerouted later. Run it from the project root:

```bash
node <path to this repository>/skills/state-machine/scripts/ledger.mjs [--gsd .gsd] [--json]
```

---

## Tests

The scripts have tests. The role and skill files are verified by running a ticket through the pipeline, and the names the coordinator launches are tested too.

```bash
node --test "scripts/*.test.mjs" "skills/*/scripts/*.test.mjs"
```
