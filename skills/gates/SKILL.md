---
name: gates
description: Runs the mechanical quality gates on a feature branch - merge conflicts, test and lint commands, skip markers, debug leftovers, and placeholder copy on added lines, AI attribution in commit messages, protected files, and branch freshness. Used by the coordinator before the Reviewer.
user-invocable: false
---

# Gates

The gates are a script, not a judgment call. Run it, read its result, and do not re-check by hand what it already checked.

## When to Run

- After the build (and after QA, when QA ran), before the Reviewer.
- Again after any fix, before the Reviewer looks at the branch again.

Only the coordinator runs the gates. The Integrator never does: it relies on the pass the coordinator records in `## Gates` of `status.md`.

## How to Run

Run from the root of the project being checked, on the feature branch:

```bash
node "${CLAUDE_SKILL_DIR}/scripts/gates.mjs" \
  --base <base-branch> \
  --test "<test command>" \
  --test-rerun "<test rerun command>" \
  --lint "<lint command>" \
  --protected <path,path> \
  --allow-console <path,path> \
  --notes .gsd/<slug>/notes.md
```

If `${CLAUDE_SKILL_DIR}` is not substituted in your environment, the script is at `scripts/gates.mjs` inside this skill's folder.

Where the values come from:

| Flag | Source |
|---|---|
| `--base` | The **Base Branch** in `.gsd/<slug>/spec.md`, as a plain branch name. For a stacked branch whose parent has merged, the branch the parent merged into (`state-machine` Section 3). The script compares with `origin/<base>`, after a best-effort fetch, when that ref exists, else with the local base |
| `--test`, `--lint` | The `## Commands` section of `.gsd/project-context.md`. Omit the flag when the entry is `none` |
| `--test-rerun` | The `test rerun` line of `## Commands`. Omit the flag when there is none or it reads `none`. A value without `{files}` is a usage error |
| `--protected` | The **Protected files** entry of `## Conventions` in `.gsd/project-context.md`, comma-separated. Omit when there are none |
| `--allow-console` | The **Console output paths** entry of `## Conventions` in `.gsd/project-context.md`, comma-separated. Omit when there are none |
| `--notes` | Always pass it. The script records its own findings, so no role has to restate them |

Add `--json` for a machine-readable result.

## What It Checks

| Check | Result | Finding route |
|---|---|---|
| `merge-conflict` - the branch conflicts with its base. The test and lint commands are then not run | Fails | architect |
| `test` - the test command exits non-zero, and no rerun passes (see **Rerun**) | Fails | architect |
| `lint` - the lint command exits non-zero | Fails | direct |
| `skip-marker` - a skipped, focused, or pending test on a line this branch added, in a test file | Fails | qa |
| `debug-leftover` - console output, a debugger statement, or an unresolved marker comment on a line this branch added, outside prose and data files. Console output is not flagged in a file that is, or is inside, an `--allow-console` path | Fails | direct |
| `placeholder-copy` - a phrase that marks copy or a value as not final (draft copy, placeholder text, for QA, to be confirmed, TBC, TBD, lorem ipsum) on a line this branch added, outside prose and data files | Fails | user |
| `ai-attribution` - AI attribution in a commit message on the branch (Rule Zero of the `git-standards` skill) | Fails | user |
| `protected-file` - CI or deploy configuration, a dependency manifest or lockfile, build configuration, or a path given with `--protected` was changed | Warning | none |
| `branch-freshness` - the base branch has commits this branch does not | Warning | none |
| `flaky-test` - the test command failed, and its failing test files passed on one rerun. The warning names them | Warning | none |

The `merge-conflict` check runs first, with `git merge-tree`, so it changes nothing in the checkout. When git cannot check (a version older than 2.38), it is a `merge-conflict` warning instead and the run continues.

### Rerun

With `--test-rerun`, a failed test command gets one rerun of its failing test files, so a load timeout in an untouched test does not fail the gates. The script reads them from the failure lines of the output (`FAIL`, `FAILED`, `ERROR`, or an unhandled error or rejection), and runs the rerun command with their paths in place of `{files}`. If the rerun passes, it is a `flaky-test` warning. If it fails, it is the `test` failure, with the rerun's output.

There is no rerun, and the gates fail on the first run, when:
- the output has no failure line, or one that names no tracked test file;
- the branch changed one of the named test files;
- a named path holds a character the shell reads inside double quotes (`"`, `$`, a backtick, `%`, `!`).

The script cannot see test files that never ran. `test rerun` may therefore be set only when `test` runs every test file whatever fails, so without `--bail` or `-x`, and for pytest with `--continue-on-collection-errors` (`state-machine` Section 4). Otherwise a real failure in a file that never ran passes as flaky.

"A line this branch added" means a `+` line of `git diff <base-ref>...HEAD`, where the base ref is `origin/<base>` or the local base as the `--base` row says. Anything that was already there is not the branch's doing and is not flagged.

## Reading the Result

- The first line of output is always `Gates: PASSED` or `Gates: FAILED` (or a JSON object with `--json`). **No output means the script did not run.** Never record a pass you did not see printed.
- **Exit 0:** nothing failed. Warnings may still be listed.
- **Exit 1:** at least one check failed. Each failure is already written to `## Findings` in `notes.md` with its route. A failure that matches an earlier finding (same check and file and added line, or the same commit for `ai-attribution`; line numbers are ignored) is handled by that finding's status:
  - `accepted by user`: the failure is honored. It does not fail the gates, nothing is written, and it is listed as a warning naming the accepted finding.
  - `open` or `planned`: already recorded. Nothing new is written, and the failure still fails the gates.
  - only `resolved (...)`, fixed or answered: the failure still fails and is written once with `route: user`, naming the earlier finding. A re-run does not write it again.
  - no match: written as a new finding with its normal route.

  `merge-conflict`, `test`, and `lint` failures have no line or commit to match, so they are never honored or escalated: each failing run without an open finding for that check writes a new one.
- **Exit 2:** the script was called wrongly (missing `--base`, a `--test-rerun` without `{files}`, or a base branch that exists neither on `origin` nor locally). Fix the call.

The coordinator records a pass, with its warnings, in `## Gates` of `status.md`.

Warnings never block. A protected-file warning for a file the plan explicitly called for needs no action. Every other warning is mentioned to the user, and is listed in the PR description only when the `pr-standards` skill allows it under "Notes for reviewers".

The script does not fix anything, and neither do you on its behalf. Findings are resolved by the role their route names.
