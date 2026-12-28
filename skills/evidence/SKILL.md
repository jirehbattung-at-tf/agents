---
name: evidence
description: 'Runs the local app in a signed-in headless browser: before and after screenshots for the PR (Integrator), browser checks of UI behavior (QA Engineer), comparing the built UI with its approved mockups (Reviewer), and fixing the local environment when a browser run cannot run (environment fixer).'
user-invocable: false
---

# Evidence

Everything that needs the app running in a real browser goes through this skill:

- **Page evidence:** before and after screenshots of the pages a feature changes, for the PR. Run by the Integrator.
- **Browser checks:** UI behaviors checked in the browser against this branch's app. Run by the QA Engineer.
- **Mockup comparison:** the built screens compared with their approved mockups. Run by the Reviewer.
- **Fixing the environment:** making a failed browser run possible again. Run by the environment fixer that the coordinator starts.

Screenshots are required for a change with a visible UI. A run that cannot capture or check what it was asked to is never skipped and never shipped around: it becomes an `environment` finding (see Environment Failures).

## Setup (once per machine)

In this skill's folder (`${CLAUDE_SKILL_DIR}`; if it is not substituted, the folder holding this file), run `npm install` and then `npx playwright install chromium`. A missing `node_modules` or browser is an environment failure.

## Project Inputs

From `.gsd/project-context.md`:

- `## Commands`:
  - `start`, the command that starts the app from a fresh checkout;
  - `app url`, where it answers;
  - `auth state`, the saved browser session (a file under `.gsd/`, so it is never committed), or `none` when the app needs no sign-in.
- `## Local sign-in`, when `auth state` is not `none`:
  - `script`: the project's sign-in script, under `.gsd/`. Its default export is `async ({ page, baseURL }) => void`, and it leaves `page` signed in. It reads any secret it needs from the project's local env files at run time and never prints it.
  - `sign-in path`: the path the app redirects to when the session is missing or expired, for example `/login`.
  - any other line: a local setup step the sign-in depends on, run by the environment fixer.

Missing `auth state` for an app that has pages to show is an environment failure.

## The Runner

`${CLAUDE_SKILL_DIR}/scripts/browser.mjs` drives a headless Chromium with the pinned Playwright. Pass `--storage <auth state> --sign-in-path <sign-in path>` on every run except `sign-in`. Leave both out when `auth state` is `none`.

| Mode | Command | Does |
|---|---|---|
| `sign-in` | `node browser.mjs sign-in --base-url <app url> --script <script> --save-storage <auth state>` | Runs the sign-in script and saves the session |
| `session` | `node browser.mjs session --base-url <app url> ...` | Confirms the app answers and the session signs in |
| `pages` | `node browser.mjs pages --base-url <app url> ... --out <dir> --side before\|after --pages '<json>'` | Screenshot of what is visible in the window (not the full page) of each page at each width, as `<side>-<label>-<width>.png` |
| `checks` | `node browser.mjs checks --base-url <app url> ... --out <dir> --script <checks file>` | Runs each check, screenshots its end state as `check-<name>.png`, writes `results.json` |

`--pages` is a JSON array of `{ "path": "/x", "label": "x", "widths": [1280, 390] }`, and the width defaults to 1280.

Exit codes: `0` done, `1` a check failed, `2` bad call (fix the call), `3` environment (the app did not answer, there is no saved session, or the session expired).

From Git Bash, set `MSYS_NO_PATHCONV=1` first, or Git Bash rewrites `--sign-in-path /login` into a Windows path and an expired session goes unnoticed.

## Running the App

1. **Free the port.** If anything answers at `app url`, stop the process listening on its port, even the user's own dev server. On Windows: `netstat -ano | findstr :<port>`, then `taskkill /PID <pid> /T /F`. On macOS or Linux: `lsof -ti tcp:<port> | xargs kill`.
2. **Start it.** In the folder being captured, run `start` as a tracked background process (Claude Code: Bash with `run_in_background`; Codex: a background process whose ID you keep). Never detach it with `&`, `nohup`, or `start`.
3. **Wait.** Poll `app url` until it answers, for 5 minutes at most.
4. **Check the session** with the `session` mode before anything else.
5. **Stop it** when you are done, with the process you started.

## Page Evidence (Integrator)

1. Delete `.gsd/<slug>/evidence/` if it exists, so it holds only files from this run.
2. Skip, and record the reason, only when the spec's `Evidence:` line is `none` or missing, or `start` is `none`.
3. Read the spec's `Evidence:` entries, each `<path> - <label>` with optional widths `@<width>,<width>`. Build the `--pages` JSON from them.
4. **Before:** `git worktree add --detach <scratch dir>/before <base-ref>`, with the base ref as `state-machine` Section 3 defines it. Run the app there, run `pages` with `--side before` and `--out` the absolute path of `.gsd/<slug>/evidence/`, stop the app, then `git worktree remove --force` the worktree.
5. **After:** the same in the current checkout at `HEAD`, with `--side after`.
6. **Output:** the list of before and after pairs, with labels and widths.

## Browser Checks (QA Engineer)

The spec's Protected Behaviors with level `browser` are checked here. The checks are not committed: they live in `.gsd/<slug>/checks/checks.mjs`, one entry per behavior, named for the behavior:

```js
import assert from 'node:assert/strict';

export default [
  {
    name: 'Sorting by Paid out puts the highest payout first',
    path: '/manage/clippers',
    width: 1280,
    run: async (page) => {
      await page.getByRole('columnheader', { name: 'Paid out' }).click();
      const values = await page.locator('tbody tr td:nth-child(5)').allTextContents();
      assert.equal(values[0], [...values].sort(byAmountDesc)[0]);
    },
  },
];
```

- Drive the page the way a user does (roles, labels, visible text), and assert on what the user sees: values, order, downloaded files (`page.waitForEvent('download')`), and layout at the check's `width`.
- Run the app from `HEAD`, then run `checks` with `--out .gsd/<slug>/checks/`. Its `results.json` and screenshots are what the Integrator puts in the PR.
- A failing check (exit 1) is categorized like a failing test. A wrong selector or wrong expectation is Category A, which you fix. A real defect is Category B, which you raise as a finding with the check's name as `proof`.

## Mockup Comparison (Reviewer)

Skip this, and say so in `review.md`, only when `start` is `none`.

1. Delete `.gsd/<slug>/mockup-check/` if it exists, so it holds only files from this run.
2. From the spec's `Mockups:` line, list every screen, state, and width. Write two checks files in `.gsd/<slug>/mockup-check/`, `mockup.mjs` and `built.mjs`, in the format of Browser Checks. Each has one entry per combination, with the same name in both files: `<screen>-<state>-<width>`. Set the same `width` and `height` for a pair, with a `height` that shows the whole screen (the default is 800).
   - In `mockup.mjs`, `path` is `/<screen>.html#<state>` and `run` does nothing.
   - In `built.mjs`, `path` is the page path from the spec, and `run` brings the page to that state the way a user would. For a state the local data cannot show, intercept the page's requests (`page.route`). Never change the data or the code.
3. **Mockup:** run `checks` with `--base-url file:///<absolute path of .gsd/<slug>/mockups>`, `--script` `mockup.mjs`, and `--out .gsd/<slug>/mockup-check/mockup/`, without `--storage` and `--sign-in-path`.
4. **Built:** run the app from `HEAD`, then run `checks` with `built.mjs` and `--out .gsd/<slug>/mockup-check/built/`. Stop the app. An entry that fails because of your script is yours to fix; one that fails because the built screen lacks the state is a mismatch.
5. **Compare** by opening both images of every pair. They match when the layout and hierarchy, the components, the styling (color, type, spacing), and the states are the same, with nothing missing and nothing added. Real data in place of sample data, pixel differences, the mockup's state switcher, and a departure the user approved (in `## Deviations` or `## Decisions`) are not mismatches.
6. **Report** each mismatch as a finding: `severity: important`, `route: architect`, `proof: none`, the source file and line in `where`, and in `detail` both image paths and the difference. Report one finding per cause, not one per width.

## Environment Failures

An environment failure is any of these:

- the runner exits 3;
- `start` exits, or `app url` never answers;
- the runner's `node_modules` or browser is missing;
- `auth state` or `## Local sign-in` is missing for an app that needs it.

1. Stop whatever you started.
2. Raise one finding in `notes.md` per the `state-machine` skill:
   - `source`: your role;
   - `severity: blocker`;
   - `route: environment`;
   - `where`: `.gsd/project-context.md`;
   - `proof`: the failing command;
   - `detail`: starts with `Environment:`, then its last output lines and what you were capturing or checking. The coordinator recognizes the finding by that word when its route is `user`.
3. Set `stage` to your own step, so you run again once it is fixed: `qa` for the QA Engineer, `review` for the Reviewer, `ship` for the Integrator.
4. End your run. The Reviewer first finishes its report and its other findings. Do not draft a PR, and do not write "not checked" anywhere.

## Fixing the Environment (environment fixer)

You make the failed run possible again. You change the environment, never the work.

1. Read each open finding with `route: environment` in `.gsd/<slug>/notes.md`, and `## Commands` and `## Local sign-in` in `.gsd/project-context.md`.
2. Diagnose from the finding's output, then fix. You may:
   - stop or start any process on the app's port, the user's own dev server included;
   - run `start`, and stop and start the local services it uses (for example `supabase stop` then `supabase start`);
   - run the setup steps listed under `## Local sign-in`;
   - refresh the session with the runner's `sign-in` mode;
   - run `npm install` and `npx playwright install chromium` in this skill's folder.
3. Never edit product code, tests, or committed files, never commit, and never change accounts or settings of remote or third-party services.
4. Verify by running the app as in Running the App, including the `session` mode, then stop it so the next role starts its own.
5. When it works, set the finding's `status` to `resolved (environment)`. When it cannot be fixed here (for example the sign-in needs something only the user can do), change its `route` to `user` and append to its `detail` what is needed from the user.
6. Append a `## History` line to `status.md`. Leave `stage` and `stop` as they are.
