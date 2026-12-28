# stage-kit

The frame layer for web pages built with paint-kit, motion-kit and model-kit: one canvas that rides the page, one clock, one finishing pass (bloom, film tone, grade, grain), a scheduler, a seekable scene clock, scene and hand-off contracts, the camera, and test hooks. A scene is cued from a cue sheet, not scripted.

- `AGENTS.md`: how to build a stage. Read it first.
- `REFERENCE.md`: every export, with its signature and file.
- `bars/INDEX.md`: finished example pages to copy. `bars/02-letter/` is the first.
- `stage-kit gate <page.html>`: the 18 checks a page must pass. Others run only when `--checks` names them, such as `lens-speed`: the camera lens takes at most 4 ms on this machine's graphics card, timed alone on an idle card (it says nothing of a phone).
