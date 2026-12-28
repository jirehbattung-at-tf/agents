# Mockups for the Architect

The Architect reads this file in Standard Mode when the work changes any UI, and in Remediation Mode when a fix would add or change a mockup. It applies whatever the Visual alignment workflow option says: the option only decides where the user reviews the mockup.

## When a mockup is required

- **Required:** a new screen (a page, dialog, drawer, or panel), or a change to how an existing screen is arranged, at any width.
- **Not required:** any other UI change, such as a label, spacing, a color, or one more column, field, or menu item in an existing place.

State in the proposal which applies to the work, with the reason, so the user can overrule it. When none is required, stop reading here.

A one-shot subagent cannot get a mockup approved. When one is required and your prompt does not name an approved mockup file, write no files and return that this work needs an interactive `/architect` session.

## Build the mockup

1. Write one HTML file per screen, `<screen>.html` in kebab-case, in `.lavish/<slug>/` on the Lavish route and in `.gsd/proposals/<slug>/` otherwise. On the Lavish route, run step 2 of `architect-alignment.md` (the git exclude) before you create the folder.
2. Render it in the project's own design system: its existing components, tokens, and layout patterns. When the ticket comes with a design, build the mockup from that design.
3. Keep it self-contained (inline styles and images, no local asset files) and responsive to every width the work changes.
4. Show every state the work adds or changes (for example populated, empty, error), each reachable by the URL hash `#<state>` and by a visible switcher. The page without a hash shows the default state. Keep the switcher out of the layout, so it is not taken for part of the design.

## Get it approved

The mockup is approved together with the proposal, not at a stop of its own.

- **Lavish route:** `architect-alignment.md` embeds the mockups in the review page.
- **Any other route:** before you present the proposal, open each file in the user's default browser (`start "" <file>` on Windows, `open <file>` on macOS, `xdg-open <file>` on Linux). Name the files in the proposal and say that approving it approves them.

After a requested change, update the file and show it again. Approval applies to the file as last shown.

## Record it

In Phase 4, copy each approved file unchanged to `.gsd/<slug>/mockups/<screen>.html` and list it on the spec's `Mockups:` line. The plan task that builds a screen names its mockup file.

## Change it later

An approved mockup changes only with the user's approval. When a finding needs a different mockup, write the new version to `.gsd/<slug>/mockups/<screen>.proposed.html` and name it in the `remediation-approval` stop. On approval, replace the original with it and update the `Mockups:` line. If the user declines, delete it.
