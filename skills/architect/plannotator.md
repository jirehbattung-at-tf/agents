# Plannotator Review for the Architect

The Architect reads this file only on the Plannotator proposal route (interactive, no Lavish route applies, and `plannotator --version` succeeds) or when the user asks to review the branch's diff. One-shot subagent runs never start a Plannotator session.

## Proposal review

1. Write the proposal to `.gsd/proposals/<slug>.md` (create the folder if needed), in Markdown and laid out like the text route: the decision in one line, what you found, the approach and its ranked alternatives, the Protected Behaviors, the PR strategy, the mockup files, then your recommendation. Number any questions.
2. Run `plannotator annotate .gsd/proposals/<slug>.md --gate --json`. It runs until the user finishes in the browser.
   - In Claude Code, run it as a tracked background command (Bash `run_in_background`), which notifies you when it exits.
   - In Codex, run it in the foreground.
   - Never detach it with `&`, `nohup`, or `start`, and never kill it.
3. Tell the user in one line that the proposal is open in Plannotator.
4. Handle the JSON result:
   - **`approved`:** alignment is granted. Carry any `feedback` notes into the spec as guidance; they are not a change request.
   - **`annotated`:** answer the `feedback`, revise `.gsd/proposals/<slug>.md`, and run step 2 again.
   - **`dismissed` or empty output:** closing is not approval. Present the proposal as text in the terminal and ask as usual.
5. **Fallback:** if the command fails to launch, present the proposal as text. Never block planning on Plannotator.

## Diff review

Run `plannotator review --base <base-ref>` (the base ref as `state-machine` Section 3 defines it), with the same long-running rules as step 2 above. Hand the feedback to Remediation Mode step 1 in `SKILL.md`. An approval (LGTM) message, or "Review session closed without feedback", means there is nothing to record.

## Privacy

Never run `plannotator share` or any command that uploads content. Sharing is expected to be off through `PLANNOTATOR_SHARE=disabled` (see the README setup).
