---
description: Set up the local env and database for this branch's ticket, sign me in with the role it needs, and list the steps to test it
argument-hint: [optional context]
model: sonnet
---
Get this branch ready for me to test by hand. Do it yourself, without subagents. Do not
change code, commit, touch the PR, or write to any `.gsd/<slug>/` file.

1. Read `.gsd/<slug>/spec.md` for this branch if it exists, the diff against the base
   branch, and `.gsd/project-context.md`. Note which user roles the ticket involves.
   Then find out from the repository (docs, scripts, env examples, auth setup) how it
   runs locally, including any local Vercel setup, and how to sign in locally.
2. Check where every database URL the app and the seed will use points. If any is not on
   this machine (check every env source the app loads), stop and tell me. Do not run migrations or a seed against it.
3. Apply the branch's migrations and add the data the ticket needs, with a user for each
   role it involves. Only add: never reset, delete, or overwrite existing data unless I
   ask.
4. Start the app the way the project does and leave it running.
5. Sign me in, using the project's own local sign-in, in a visible browser window I can
   use (not headless), as the role the first step needs. If you cannot, say why and give
   me the quickest way to do it myself.
6. Give me:
   - the URL, who I am signed in as, and how to sign in as each other role;
   - numbered test steps, each with one action and its expected result, covering each
     acceptance criterion and any empty, error, or no-permission case the change can reach,
     and saying which role each step needs;
   - what you could not set up, if anything.

The steps come from reading the code, so do not say they were tested.

Use what `.gsd/project-context.md` already says about running, seeding, and signing in,
in any section. Record only what is missing, under `## Local data` (no secrets). When
something under `## Local data` is wrong or outdated, replace it instead of adding a
second version. Do not edit other sections: tell me if one is wrong.

My context: $ARGUMENTS
