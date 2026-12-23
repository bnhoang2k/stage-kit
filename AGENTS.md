# stage-kit

stage-kit is the frame layer on three.js. It gives a page one canvas, one clock and one finishing pass, so a scene is cued, not scripted. An agent reads this file to build a stage; REFERENCE.md lists the API.

## 1. Name the moment

Say in one sentence what happens on the page, before you write any code. For example: "The room hands off to a window at dusk, then the lamp switches on."

A moment has a cause, a cast and an end state. The cause is a scroll position, a tap, a load or a time. The cast is every element that moves. The end state is what stays on screen when it stops. If you cannot name all three, ask. Do not guess.

Decide first whether the moment should move at all. A moment that people see often, or that carries information, may be better still. Cut it before you build it.

These laws hold in every stage-kit page. The gate checks most of them.

- One canvas, one clock, one finishing pass. The stage owns all three. A page never makes its own renderer, loop or timer.
- A scene draws only into the target it is given. It never draws to the screen. It never tone-maps, grains or encodes its own picture.
- Light may exceed 1.0 in linear light. The finishing pass compresses it once, at the end. Never clamp a light to 1.0.
- Every number that times motion comes from a cue sheet, and every cue says where its numbers come from (`src`). Do not pick a number so that a check passes.
- A scene is a pure function of the clock and the input log. Use `ctx.random`, never `Math.random`. Keep live state in `reset`.
- A hand-off equals its first side at `p = 0` and its second side at `p = 1`. A reversed hand-off is the forward one mirrored.
- Interruption speeds a moment up. It never skips or drops an input. One carve-out: a direct pick of a named section (a section list, a rail) cuts to it through the logged clock's `go(beat)`; an interruption (next, back mid-step) still speeds up.
- A section that opens on a click opens through the stage. The click calls `stage.setFlag(name, v)`, and the open's work (its DOM state, a landing player, the arm) runs in `stage.onFlag(name, fn)`. Under `?stage-test` the stage logs the flag, so a seek opens the section again. Navigation and flags set inside a frame or a flag listener are the page's response to the stage: a replay makes them again, so they are not logged.
- A CSS transition or animation under an element the stage binds (`stage.bind`) runs on the page clock: the stage adopts it the step it appears and sets its time from then, so a seek lands it where live play had it. A `bindAnimations` root is cue-owned instead: its animations follow the cue, so author those with linear timing.
- React commits inside each stage step. `StageProvider` passes `flushSync` as the stage's `commit`, so React content that follows a flag, a value or the clock (a bus read with `useSyncExternalStore`, state set in `onFlag`) appears in the step it follows, live and in a replay, and its CSS motion is adopted the step after. A state set in a passive effect (`useEffect`) runs at React's default priority and still lands after a seek: derive it in render, or set it from the stage (`onFlag`, a bind write). A page that makes its stage with `createStage` and renders with React passes `commit: flushSync` itself.
- A window reading (a scroll, an IntersectionObserver, a media query) is never logged as an input: it goes to the scheduler (`scheduler.setFlag`). A page flag the page derives from one, when a seek must land it (a scroll-position flag, for example), goes through `stage.setFlag`: it is logged as a flag and a seek replays it. A seeked page ignores its own sets, so its own readings never reach the replay (`ownAfterSeek`). A flag set in a binding must be a function of the clocks each frame, or be set by a listener of an input flag.
- A stall is an input. The page clock moves at most `MAX_DT` (0.05 s) a frame, so a frame the main thread blocks moves it less than the wall clock. A page player that must run on at wall speed through a stall adds `PlayerHooks.step`'s `gapMs` (the time the cap cut off that live frame) and never reads `performance.now()` itself. Under `?stage-test` the stage logs each gap (`{ kind: "gap", ms }`) and a seek replays it, so the player lands where live play had it.
- A page at rest draws nothing. After a live frame in which every view answers `same` with its beat clock still and nothing else moves, the stage runs no frame until something can change the picture (an input, a flag, a scroll, a resize, a DOM or style change, a CSS animation starting). Answer `same` once your picture holds still; `rest` keeps the stage awake, since it says the picture moves on its clock. A player with a `step` hook keeps it awake unless `PlayerHooks.rest()` answers true. Start a script animation (`el.animate`) over a view from a flag or a binding: it fires no event, so it cannot wake a sleeping stage. The page clock follows the wall clock while the stage sleeps, so logs and seeks are unchanged.
- Reduced motion collapses the choreography to its end states. A scene reads `s.reduced`. It never reads the media query.
- Text and page content stay in the page, above the canvas. The scene draws the picture only.

## 2. Write the cue sheet

The cue sheet is JSON beside the scene. A scene is a list of beats, and each beat holds cues. `parseCueSheet` checks it. `cueTable` prints the Markdown table a person reads. The beat clock (`createBeatClock`) turns time into per-beat progress `p[]` and one eased value `k(cueId)` per cue. A scene reads only cues that are in its sheet.

**A beat** has `id`, `drive`, optional `delay`, `dur` and `hold` (seconds), and `cues`. Its `dur` defaults to the end of its last cue. The `drive` is one of four:

- `time`: plays on its own, then moves on after `delay + dur + hold`. `hold` defaults to 3 seconds.
- `step`: plays to the end, then waits for `advance()`.
- `scroll`: `p` follows the value passed to `scroll(progress)`. It never moves on by itself. The page calls it: `stage.view` returns a `ViewHandle`, whose `clock` is the view's beat clock, and the page's scroll listener passes `handle.clock.scroll(progress)` the 0 to 1 progress it measures.
- `input`: waits at 0 (`waiting` is true) until `input()`, then plays like a `time` beat.

**A side beat.** A beat hangs off the beat written before it, so a sheet is a line. Give a beat `after` (the id of a beat written earlier) to hang it off that beat instead. The sheet is then a tree, and that beat is a side stop: a view the page reaches from one stop without passing the others. The beats on the way to the current beat catch up 3 times as fast, and the current beat plays. Every beat that is not on the way to it drains. Write side stops last: a beat written after a side beat must give its own `after`, and `parseCueSheet` refuses one that does not. `advance()` and a `time` beat's own move on take the first beat that follows the current one. `back()` goes to the beat the current one hangs off. Reach a side beat with `go(beat)`, then `input()` if it waits. The gate walks the line a sheet plays by itself, so its checks reach a side beat only through an input log (`--log`).

**A cue** has `id`, `role`, `start`, `src`, `motion`, `rel`, and one timing form: `dur` plus `ease` (a name from `EASES`), or `spring` with `visualDuration` and `bounce`. A spring may pass 1 before it settles. Every cue id is unique in the whole sheet.

**The `src` rule.** Every cue says in `src` where its numbers come from: a file and symbol, a bar and its knobs, or a measured source. A cue with no `src` fails `parseCueSheet`. Write numbers only. The words calm, sleek, snappy and whimsical are banned as keys and as timing values, and the parser rejects them.

**Cast first, then time.** List every element that moves for the event, and give each a role before you write any timing.

- `lead`: the one thing the viewer must notice. It moves first, travels most and stays longest. If two elements want to lead, the design has a hierarchy problem that motion cannot fix. Say so.
- `support`: follows the lead with a shorter, smaller motion.
- `decoration`: fades only, or does not move.
- `static`: does not move. This includes a container whose content moves. A panel that enters carries its items. Do not also stagger them.

Cut moving parts before you add timing. Most groups shrink when you cast them.

**Relate each pair on purpose.** Write the choice in `rel`.

- together: same start, same timing family. Use it when two parts are one object or one moment, or when the order carries no meaning.
- overlap: the second starts while the first still moves (a stagger). Use it when order matters but showing both at once is fine.
- sequence: the second starts as the first ends, or just before. Use it only when both at once would look broken, such as one element passing through another.
- carry: you cannot move the child, so move its parent and let the child ride.

Order follows importance and reading order, not file order. Do not give every item the same delay, distance and curve.

**Exits are shorter and together.** A leaving element stops taking space at once. Do not reverse-stagger an exit. An exit matches its entry.

**Interruption.** A beat can be left at any moment. A press mid-way must stop the motion in flight before new motion starts, and never stack two runs. `back()` and `go()` rely on the clock for this: the beats on the way to the current beat catch up, every other beat drains, and progress never snaps.

**Reduced motion collapses the choreography.** Under reduced motion the stage jumps every beat to its end, shows `input` beats at their end state and cuts hand-offs, so do not write opacity fades as a reduced fallback: the end state is what shows. Read `s.reduced` to stop idle loops and to jump a sequence that is the explanation between its frames. Never read the media query yourself.

Verify by stepping the clock and reading `k`, not by reading the code.

## 3. Find the nearest bar

A bar is a finished page that passes the gate and is kept by eye. Copy the nearest one. Do not start from a blank page.

1. Open `bars/INDEX.md`. Read the "Fits when" and "Wrong for" columns.
2. Pick the bar whose moment matches yours. Today that is `bars/02-letter/`: one box, one 46 s camera move through eight places, joined by real openings inside one hand-off, lit by a lamp, the moon and the sun. Copy its motion and its hand-off, not its look, which belongs to its own story (`bars/02-letter/notes.md`).
3. Copy its folder: `index.html`, `page.ts`, the scene code (`scene/`), the cue sheet (`*.cues.json`), `bar.json`, `notes.md` and `gate.test.ts`. Change the scenes and the sheet. Keep the page shell and the contracts.
4. If no bar fits, build one from sections 2 and 4, and say in your report that no bar covered the moment.

What the page shell must keep:

- `html` holds the page background. `body` and every ancestor of a placeholder stay transparent. An opaque ancestor hides the canvas, and the `occluded` check fails.
- A placeholder is a plain element with a size, such as `<div id="letter" class="ph">`. Give it an `aspect-ratio` or a height. The stage draws the scene inside it and follows its box, opacity, radius and clip.
- The page loads one module script from `/dist/...`. Run `pnpm build` after every edit. The gate loads the page with `?stage-test&headless`.
- The script calls `createStage` once, then `stage.view(el, sceneDef)` for each placeholder. It reads the cue sheet with `parseCueSheet`.
- A scene that declares a light lists it in `SceneDef.lights` as `{ x, y }`, fractions of its box from the top-left (0 to 1), where the bulb or the sun shows on screen; `beats` names the beats it is lit in. The `hdr-headroom` check then reads the target there.
- A view that fades into the page declares `edges` (FadeEdges), never a CSS mask: a mask does not reach the stage's canvas. Give a side in CSS px, or as `{ share }` of the box when the fade is a percentage of a box that changes size.
- Keep the box's aspect fixed (the bar uses 16:10). Then a point on screen is a fixed fraction of the box, and the declared light stays true at every width.

To make a new bar, add a folder `bars/<nn>-<slug>/` with the same files and an entry in `bars/INDEX.md`. A new bar is kept only after a person has judged it by eye.

How the bar is built, as a recipe. `scene/set.ts` is a small place kit: a `Set3` is one three.js scene with its own camera, a hemisphere light, an optional sun and the letter, plus helpers to add boxes and pose the letter. Each place (`scene/take.ts`, `street.ts`, `coast.ts`, `room2.ts`) builds a `Set3` and returns a `SceneInstance`. Every surface is asked for by name from `scene/surfaces.ts`, the one file that says what fills it. The camera's route is a list of keys `[t, ...values]` in `scene/route.ts`, read as a smooth curve of the run's time.

## 4. Scenes and hand-offs

**A scene** is a `SceneDef` (`id`, `sheet`, `cost`, `create`) and the `SceneInstance` that `create` returns. `update(s)` advances the scene's own state and never draws. `render(target, s)` draws only into `target`. `enter(p, s)` and `exit(p, s)` receive hand-off progress. `resize(box)` runs when the view's box changes. `anchor(name)` names a place (a `Box` in CSS px, relative to the view) that a hand-off may use. `reset()` puts live state back. `warm` lists moments to draw ahead (below). `dispose()` frees the scene's own resources, never the renderer. Nothing calls `dispose()` on a hand-off side scene you made yourself. The stage frees only the side targets it made. Call `dispose()` on the side yourself when you drop the run.

`update` may return `{ same: true }` (nothing changed: the stage skips the render) or `{ rest: true }` (it renders, but nothing is settling: every change left is a pure function of the scene's clock, as an idle sway is). The scene's clock is `s.t`, or a clock the scene advances only by `update`'s `dt` (a seek's replay rebuilds both). Return neither while a spring or a pass on `dt` still settles. The stage keeps `restSince` per view: the page time the unbroken run of `same` or `rest` answers began. It is updated only on frames whose `update` runs, so it stays stale while the view is held or parked. While a hand-off runs the view has no such word; once the run has ended, its end side's answer is the view's. Never answer `rest` while something that is not a function of the scene's clock still moves: the gate trusts the word. On a frame where every view answers `same` or `rest` and nothing else moves, the film grain and dither keep their seed, so a slow loop over a still picture does not make the whole picture shimmer. If your rest motion covers the picture (a sea, rain over the whole frame), declare `restGrain: "live"` in the `SceneDef`, and the grain moves with it.

**Never warm a scene yourself**, in `create`, `update` or `render`. If the scene shows something later that its first picture does not (another place, a material that comes in at beat three), list it: `warm: [{ id, draw(target) }]`, where `draw` poses that moment and draws it into the small target it gets. The stage picks the time: one a frame while the view is near and off screen, or all just before the first picture of a view that shows at once, and never behind a film. Bar 02's `scene/take.ts` lists five. `__stage.state().lateBuilds` on a real graphics card names what was built in play all the same; the gate's software drawing warms nothing, so it cannot tell you.

`update` reads cues with `s.k(cueId)`. A scene can read only cues that are in the sheet of the view it runs in. Set the grade with `s.grade({...})`, and move it with `k()` when the light moves.

**A hand-off** is a `HandoffDef` (`id`, `dur`, `create`). Its `render` gets `A`, `B`, `p`, `out`, the two sides `a` and `b`, and the `box`. A side is a live scene, a still, or a page element. The output must equal A at `p <= 0` and B at `p >= 1`, within 1/255. Draw B and A as pure functions of `p`: no clock, no state. Then the reversed run mirrors the forward one. The sides follow the same rule: a side scene moves only by the `p` its `enter` or `exit` receives, never by `s.t`, since a reversed run reaches a frame at another page time (bar 02's rain and sea run on the take's own clock). A side with an opening that the other side shows through draws what is behind the opening itself, so that side alone equals the run at its end (bar 02's room draws the night town behind its window). Ask a side for an anchor with `side.scene.anchor?.("name")` and fall back to the box's middle when there is none. `crossfade` is the plain reference. `fold` is a physical one.

How a run works, and what trips people:

- `stage.handoff(view, from, to, def)` makes the run. It plays from `p = 0` as soon as its view is on screen and updating. A view that is off screen or held does not run it, so a run made at load waits until the view comes in.
- A run owns its view's picture. The view's own scene is not updated while a run owns it. If the view's scene is also a side (the bar does this: the view's scene is side B, everything after the first room), pass that same instance as the side.
- Both sides read their cues from the clock of the view that hosts the run. Put the cues of both scenes in that view's sheet.
- Both sides keep stepping during the run. Never keep state that assumes only one of them updates.
- Declare the entry with `stage.view(el, def, { arriving: { def, from } })`. Then warm-up compiles the hand-off's programs before the view comes in, and the first live frame builds no program. Warm-up never calls the `from` scene, so a page side can stand in for it (the bar declares `from: { kind: "page", el }`, its own placeholder). A `from` scene that the page draws only inside the run builds its programs on the run's first live frame, and `first-frame-spike` fails, unless it is already drawn somewhere else (in another view).
- A press during a run speeds it to 3.5 times and queues one step. `back()` plays it reversed at 0.55 of its length.
- Under reduced motion a hand-off is a cut. The run steps to its end at once.

**Rules for the shared renderer.** The stage owns the renderer. A scene never calls `dispose()` or `forceContextLoss()` on it. It never calls `setPixelRatio` or `setSize`. It never replaces a method. It never leaves a setting changed (`shadowMap.type`, `shadowMap.autoUpdate`, `shadowMap.needsUpdate`, `localClippingEnabled`, `autoClear`, `clippingPlanes`, tone mapping, output colour space). The stage saves these before each scene's `update` and `render` and restores them after. Ask `ctx.isMainPass(target)` to tell the main pass from your own side passes. Make side targets with `ctx.target(w, h)`, sized from the view's box, never from the drawing buffer. Never create a `WebGLRenderer`. Never call `requestAnimationFrame`, `setTimeout`, `setInterval`, `performance.now` or `Date.now` in a scene. A use that times no motion carries a marker comment (`// motion-kit:not-motion`).

**Light.** Use three.js lights (`SpotLight`, `PointLight`, `HemisphereLight`) and a bulb or sun coloured above 1.0 in linear light. Use a `MeshBasicMaterial` with a colour such as `color.setRGB(10, 7, 3)` for an emitter. That value is only an example: pick your own and cite where it comes from. The bloom takes only what is above its threshold. Keep the number of lights fixed in a scene, so no program is built when a light changes.

## 5. Run the gate

Build, then run the gate on the page:

```
pnpm build
node dist/src/cli/stage-kit.js gate bars/<slug>/index.html
```

The first line says `passed (...)` or `failed: <n>`. Each failure follows on its own line, and its first word is the check. Exit 0 means passed, 1 means a check failed, 2 means a usage mistake. A page that passes has no hand-written loop and no exemption.

The first line also counts what was not tested: `passed (41.2 s, 17 checks, 3 n/a, 1 untested)`. `n/a` is a check with nothing to test on this page. An `untested: <check>: view "b"` line is something the page has and the check never reached, such as a view a hold kept still: read each one, and open the view with `--log`, or say in your report that it was not tested. A page that shows no view at all fails, with a line that starts `page:`.

The gate runs 17 checks. Each line below says what the check wants.

- `no-screen-writes`: no scene draws to the screen's framebuffer. Draw into the target you are given.
- `renderer-hygiene`: no scene changes a renderer setting, replaces a method or loses the context.
- `occluded`: no opaque page element covers a view. Keep `body` transparent.
- `swim`: each drawn box equals its placeholder's box, opacity, radius and clip in the same frame.
- `endpoint-identity`: a hand-off equals A at `p = 0` and B at `p = 1`.
- `reverse-mirror`: a reversed hand-off at `p` equals the forward one at `1 - p`.
- `seek-twice`: `seek(ms)` in two fresh pages gives the same pixels. Remove any `Math.random`.
- `page-seek`: page content after `seek(ms)` equals page content after live play to `ms`.
- `scrub-symmetry`: forward, then drained back, equals a fresh frame at the start. A sheet with two or more beats needs a hold on its first beat. A step beat of length 0 (a cut) is scrubbed too: a cut in and a cut back must equal a fresh frame once the view says it rests (`same` or `rest` for 3 frames running; it fails, naming the view, if it has not rested that long by the end of its wait after the cut back: 10 s, or less when the room the beat cut out of leaves less, and no trip is planned when that wait is under 4 frames), so draw nothing from a clock that a pick restarts, and answer `same` or `rest` once your motion has settled.
- `hdr-headroom`: the view's target holds a value above 1.0 at each declared light.
- `first-frame-spike`: the first frame after a view enters is under 3 times the steady frame, and builds no new program. The steady frame is the median of the frames the stage drew after the entry, the entry's own three gaps left out: before it, a page at rest may have slept, and a sleeping stage draws nothing to compare with.
- `stock-drift`: every film view's grade is inside the stock's bands (grain 0.016 to 0.035, vignette 0.1 to 0.35), or the gate fails. A scene that must keep a look of its own declares `finish: "plain"` (no grade at all, so no bands); never move a band to pass.
- `reduced-collapse`: under reduced motion, nothing but opacity changes after a beat lands.
- `scheduler`: no more than `maxHeavy` heavy scenes update in a frame, and holds hold.
- `own-loop`: no scene calls `requestAnimationFrame`, makes a `WebGLRenderer` or starts a timer.
- `cue-source`: every cue has a `src`.
- `rest`: once the stage's facts say the page is at rest (every view answers `same` with its clock still, or is held or parked; nothing else moves), the stage runs no frame and makes no draw call for a second. A page that never comes to rest within 15 s prints `n/a`.

A line that starts `n/a:` says the page has nothing for that check to test. For a page with a hand-off and a light, none of `endpoint-identity`, `reverse-mirror` or `hdr-headroom` may say `n/a`. A line that starts `warning:` does not fail the run, but read it.

Options:

- `--checks a,b` runs only the checks named. Use it to split a long run.
- Four more checks, `film-seam`, `film-freeze`, `film-handback` and `film-stale`, are for a bar with a recorded film (`film/` folder) and run only when `--checks` names them: they need the real graphics card, take minutes and `film-freeze` opens two visible windows, one after the other. For a page with no film each prints `n/a`.
- `--views a,b` limits the per-view checks to the views named. A named view that never appears fails the run (without `--log`: on a walk from top to bottom; with it: while the log plays), and so does one that no asked per-view check (seek-twice, page-seek, scrub-symmetry, reduced-collapse, renderer-hygiene, no-screen-writes, swim, hdr-headroom, occluded, stock-drift, first-frame-spike) tested: a line that starts `views:`. A per-view check that answers `n/a` tested no view, so `n/a` from any of them (hdr-headroom with no declared light, scrub-symmetry with no two-beat view) never lets a named view pass.
- `--log <file.json>` gives every per-view check a recorded input log, the events `__stage.log()` returns after a live run under `?stage-test`. A page plays it live first (`playLog` in `src/checks/check.ts`): it scrolls to the log's scroll positions, each at once (`behavior: "instant"`, as a seek does, never by the page's own `scroll-behavior: smooth`, which would pass every section in between on the wall clock), so views that mount only when their section is reached exist, then feeds each input moment when the page clock reaches its logged time, so a view a logged input opens (a stage value, a click) is listed, even one built some frames later. Those views are the ones `--views` and the per-view checks look at. The seek checks then load the log with `input(events)` before each seek; the live checks (renderer-hygiene, no-screen-writes, swim, and the walk of stock-drift, occluded and scheduler) open a fresh page per view-opening input and play the log to just before the next input first, where a view's opening input is the one after which it is first exercised (it leaves its start state or its scene runs), not the one after which it is first listed: a view built at load and held until an input opens it is walked open; reduced-collapse samples after each input moment. Use it for a view that mounts late or opens on an input: without it those checks see nothing of that view and `views:` fails. A play waits the log's own gaps, so a log whose first input is 30 s in costs about 30 s per page; record a log with short gaps for a gate run.
- Async work and the log. A seek, and the gate's live play of a log, hold the page clock while work the page registered with `stage.pending(promise, label)` is pending (an async scene `create` is registered by the stage itself; `StageSuspense` registers a lazy section). Register any work that changes the stage off the page clock and that a logged input or the page's load starts: an engine import, a build, a warm-up on a timer, a lazily mounted section. Unregistered, it lands at a wall-clock moment, and seek-twice fails on "different page state" or a view the log opens is never exercised. Register only work that finishes with no more input: a replay holds its later inputs back while work is pending, so work that waits on one (a clip that plays once it is scrolled into view) never settles. Start the registration where the input-free part starts. Work a replay held 3600 frames for is dropped and named in `state().pending.late`; seek-twice fails on it.
- `--check-limit-s N` bounds each check (default 900 s, `CHECK_LIMIT_MS` in `src/checks/gate.ts`). A check past it fails with the open pages' page clock and pending labels, and the gate stops there: the later checks print `not run`.
- `--seek-ms N` sends the seek checks to one moment.
- `--source <dir>` runs the static scan for `own-loop` over a source folder.
- `stage-exempt.json` beside the page lists `{ file, reason }` for a DOM-only tween that touches no scene. The gate prints each exemption, and warns about one that let nothing through: take that one off the list. Tests and stories (`.test`, `.spec`, `.stories`, `.browser`) are not scanned, and a single line that times no motion needs a marker comment, not an exemption. Never use one for a scene.

A page with a full scene is slow under the gate's software GL: all 17 checks on bar 02 take over 140 s. If your shell limits how long a command may run, run the 17 checks in groups with `--checks`, as `bars/02-letter/gate.test.ts` does, and run a page test with `pnpm test:page <file>`.

When a check fails, fix the page or the scene. Never edit a check, add an exemption or raise a tolerance to pass it.
