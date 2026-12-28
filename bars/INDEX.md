# Bars

A stage-kit bar is a finished page that passes the gate and that is kept by eye. An agent copies the nearest bar, or builds a new one with the same contracts. Each bar's folder holds `index.html`, `page.ts` (the one module the page loads), its scene code, a cue sheet beside it (`*.cues.json`), `bar.json`, `notes.md` and its gate tests (`gate*.test.ts`).

Run a bar's gate with `pnpm test:page bars/<slug>/gate` (every `gate*.test.ts` of the folder), or on the page alone with `stage-kit gate bars/<slug>/index.html`.

| Bar | Moment | Fits when | Wrong for | Folder |
|---|---|---|---|---|
| [02-letter](02-letter/index.html) | One object carries the eye through many places, filmed by several cameras | A page with one box where a film follows one thing through several places: a letter on a desk flies out of the window, crosses a town and a storm, a gutter, a river and the sea, and slides under a door onto a second desk (46 s, 16 shots, each camera flying along with it). The places join through real openings (a window, a pipe's end, the gap under a door), drawn as one hand-off whose far side holds every place after the first. Lamp, moon and sun light with real shadows. | Copying its look, which belongs to its own story. Several boxes down a scrolling page: a later bar. A move that must wait for a tap or a scroll: the run starts at load. | `bars/02-letter/` |
