# stage-kit reference

One line per export: the name, its signature, and the file it lives in. The list comes from `src/index.ts` and the `exports` of `package.json`. Entry points: `stage-kit` (`src/index.ts`), `stage-kit/react` (`src/react/index.tsx`), `stage-kit/react/story` (`src/react/story.tsx`) and `stage-kit/embed` (`src/embed.ts`). Three.js is `0.170.0`. Read AGENTS.md first for how to use them.

## Stage

- `createStage(opts?: StageOptions): Stage`. Makes the one canvas, renderer, clock, scheduler and finishing pass (`src/stage/stage.ts`).
- `StageOptions`. `{ stock?, headless?, maxHeavy?, holds?, admissions?, scheduler?, margin?, commit? }`. `commit(step)` runs each live frame and each part of a seek (the reset of the page flags and values, each replayed event, each fixed step); default: calls `step`. Not `seekScene` or a hand-off still (`src/stage/stage.ts`).
- `Stage`. `view(el, def, opts?)`, `actor(p)`, `handoff(at, from, to, def)`, `guest(at, make, { model })`, `setFlag(name, v)`, `onFlag(name, fn)` (`fn(v, at)`: `at` is the page time the set is logged at, the same live and replayed; a set that is not logged, a seek's put-back or a derived set inside a frame or a listener, passes none), `onContext(fn)` (the loss signal: `fn(true)` when the WebGL context is lost and the stage stops stepping, `fn(false)` when it is restored), `setValue(name, value)`, `value(name)`, `onValue(name, fn)` (a named string value, logged and replayed like a flag), `bind(el, owner, cueId, write)`, `bindAnimations(root, owner, cueId)`, `bound()` (the elements bound now, by `bind` or `bindAnimations`: their CSS is the stage's), `player(sheet, hooks?)`, `seek(ms, log?)`, `pending(work, label?)`, `seekScene(id, beat, t)`, `ready(id)` (resolves once `id` is a view whose scene is made, its `create` settled, or a page player; a view registered later resolves it then; never rejects), `reduced`, `renderer`, `dispose()` (`src/stage/stage.ts`).
- The pending barrier. `pending(work: PromiseLike, label?)` registers async work that changes the stage off the page clock (an engine import and build, a lazily mounted section, a warm-up). A seek, and a log the gate feeds (the `hold` test hook, which `playLog` turns on), hold the page clock at the moment they reached while work is pending, so the work lands at the same page-clock moment in every replay. Live play never waits. While a seek holds, the window waits at the scroll position the seek ends at (the last scroll it feeds, `seekEndScroll`), so the page's observers never act on a position the replay only passes through; the replay's own position comes back after the hold. An async scene `create` is registered by the stage itself. `seek` returns a promise: resolved at once when nothing was pending, later when it held. `state().pending` is `{ count, labels, late }`; work a replay has held `PENDING_LIMIT_FRAMES` frames for (3600, 60 s at 60 Hz, a hang guard) is dropped and listed in `late`, and seek-twice fails on it (`src/stage/pending.ts`, `src/stage/seek.ts`). Register only work that finishes with no more input: work that waits on a later logged input (a scroll into view) deadlocks a replay, which holds that input back while the work is pending.
- Page CSS under a bound element. Every CSS transition or animation under an element bound with `bind` runs on the page clock: adopted (paused) the step it appears, then set to the page time since, in live frames and seek steps alike; a seek's reset cancels the transitions, so the replay makes them again. An animation already running when its root is first bound keeps its phase. When the stage stops stepping (context loss, `dispose()`) it hands every adopted animation back to the document timeline from where it stands, and adopts again after a restore. A `bindAnimations` root's animations follow their cue instead. `__stage.clocked()` lists the clocked elements and `__stage.state().pageAnimations` counts the adopted ones (`src/stage/page-anims.ts`). `createPageAnimations()` is exported for page code that clocks more of the document on its own page time: `run(roots, t, { skip, from })` leaves out what `skip` names (another clock's animation; one adopted before is handed back to the document timeline) and stamps a new animation at `from` (a step's start on the seek's grid), whatever its current time, instead of where it stands: only one first seen in that run whose current time is at most `fresh` ms (one frame of the document's clock); one already running when first seen, or seen before, keeps its phase. `since(stamp, t)` is the caller's clock in ms from page time `stamp` to `t` (default the page time between them; a clock that carries stalls adds them); `reset(roots, { skip })`.
- View order. The stage keeps its views in a fixed order: placeholders in the document first, in document order, then those not in it; equal positions by view id. `state().views`, the draw order and the scheduler's tie order all follow it, never the order the views registered in (`src/stage/stage.ts`, `viewOrder`).
- `ViewHandle`. `{ id, clock: BeatClock, dispose() }`. What `stage.view` returns (`src/stage/stage.ts`).
- `ActorHandle`. `{ setOn(on), allowed, dispose() }`. A scheduler participant with no view (`src/stage/stage.ts`).
- `PlayerHandle`. `{ clock: BeatClock, dispose() }`. A beat clock with no view. The stage steps it each frame unless a hold names its id (`scheduler.isHeld(id)`): a hand waits while a film runs, and a player no hold names steps as before (`src/stage/stage.ts`).
- `PlayerHooks`. `{ step?(dt, gapMs), reset?() }`. `step(dt, gapMs)` hears each step of the player's clock (seconds, live frames and a seek's fixed steps alike, never while held or in a hidden tab), right after it, inside `commit`; `reset()` hears a seek's reset, inside `commit`. Page code that keeps its own time on a player sums the steps, so live play and a seek reach the same time. `gapMs` is the wall time (ms) the page clock's `MAX_DT` cap cut off this live frame (a stall: a frame of 600 ms gives 500), else 0. It is 0 for a frame after the `hold` hook held the clock, the first frame after a hidden tab or a lost context, and every seek step, except the step a seek feeds a logged `gap` event before, which gives that gap. A player that runs on through a stall at wall speed (a step player, for example) adds it to its time; one on page time (the film) ignores it; the page clock never moves by it (`src/stage/stage.ts`).
- `Arriving`. `{ def: HandoffDef, from: Side }`. Declares the hand-off that will bring a view's scene in, so warm-up compiles it (`src/stage/stage.ts`).
- `createScheduler(opts: { maxHeavy?, holds?, admissions? }): Scheduler`. The rules for who may update each frame (`src/stage/scheduler.ts`).
- `Scheduler`. `register(p)`, `unregister(id)`, `setFlag(name, v)`, `setOn(id, on)`, `frame(input): Decision[]`, `admits(kind, id)`, `isHeld(id)` (a hold whose conditions are all true names `id` now), `inspect()`. `input.order` (optional) is the order to decide in and to break priority ties in: the ids it names first, then the rest in registration order. The stage passes its views in their fixed order (`src/stage/scheduler.ts`).
- `Participant`. `{ id, cost, priority, kind: "view" | "actor" }` (`src/types.ts`).
- `Cost`. `"heavy" | "light"` (`src/types.ts`).
- `Condition`. `{ flag, is } | { participant, state: "on" | "off" }` (`src/types.ts`).
- `Hold`. `{ when: Condition[], hold: string[] }`. While `when` is true, the named participants do not update (`src/types.ts`).
- `Admission`. `{ kind: "build" | "engine", when: Condition[], deny: string[] }`. A `build` admission gates a view's warm-up before every draw, not only its start: while the build is denied the warm-up waits, then goes on (`src/types.ts`, `src/stage/warm.ts`).
- `Decision`. `{ id, mode: "update" | "hold" | "park", reason?: HoldReason }` (`src/types.ts`).
- `HoldReason`. `"hidden" | "offscreen" | "build" | "user" | "reduced" | "held"` (`src/types.ts`).
- `HandoffDef`. `{ id, dur, create(ctx) => { render({ A, B, p, out, a, b, box, t }), page?(p, a, b) } }` (`src/types.ts`).
- `HandoffRun`. `{ p, press(), back(), queued }`. What `stage.handoff` returns (`src/types.ts`).
- `Side`. `{ kind: "scene", scene } | { kind: "still", texture } | { kind: "page", el }` (`src/types.ts`).
- `crossfade: HandoffDef`. The reference hand-off: a 0.7 s smoothstep blend (`src/handoffs/crossfade.ts`).
- `fold: HandoffDef`. A physical hand-off: A swings on the hinge `a.anchor("fold")`, B lands on `b.anchor("land")`. Dur 1.64 s (`src/handoffs/fold.ts`).
- `SPEED_UP: 3.5`. The speed a press gives a running hand-off (`src/stage/handoff.ts`).
- `REVERSE_SCALE: 0.55`. A reversed hand-off runs at this share of its length (`src/stage/handoff.ts`).
- `createRunCore(dur: number, deliver: () => void): RunCore`. The clock of one hand-off run, with no GPU or DOM (`src/stage/handoff.ts`).
- `RunCore`. `{ p, dir, speed, queued, active, press(), back(), step(dt), pin(u, dir?), reset() }` (`src/stage/handoff.ts`).
- `createRandom(seed: number): () => number`. A seeded random stream (`src/stage/random.ts`).
- `seedOf(name: string): number`. A seed from a view's name (`src/stage/random.ts`).
- `createInputLog(): InputLog`. Records pointer and step events on the page clock (`src/stage/input-log.ts`).
- `InputLog`. `{ push(e), events(), load(e[]), clear() }` (`src/stage/input-log.ts`).
- `InputEvent`. A pointer event, a `step`, `back` or `input` event, a `scroll` event, a `flag` event (`{ kind: "flag", name, v }`, a page flag set from outside a frame), a `go` event (`{ kind: "go", owner, beat }`, a direct pick through the logged clock's `go`: a cut), a `value` event (`{ kind: "value", name, value }`, a named string value set from outside a frame), or a `gap` event (`{ kind: "gap", ms }`, a live frame the `MAX_DT` cap cut, logged at the page time the frame started, `ms` as `PlayerHooks.step`'s `gapMs`; a seek hands it to the players in the step it feeds it before; `feed` skips it, as a live page logs its own), each with its time (`src/stage/input-log.ts`). Only live play logs: once a seek (or a still) has halted the live loop, nothing the page does is logged, so the next default seek replays live play's inputs only (`note`, `src/stage/stage.ts`). A page's own `setFlag` or `setValue` (from outside a frame or a listener) during a seek's replay or after it is not applied either (`ownAfterSeek`).
- `logNavigation(clock, owner, record, now): BeatClock`. Wraps a beat clock so its `advance`, `back`, `input` and `go` (a direct pick: a cut) are logged (`src/stage/input-log.ts`).
- `seek(host: SeekHost, ms: number, log?): void | Promise<void>`. Replays a page to `ms` in fixed steps; a promise once it held at the pending barrier (`src/stage/seek.ts`).
- `SeekHost`. `{ reset(), deliver(e), step(dt, draw), held?() }`. `held()` is null with nothing pending, else a promise of true (go on) or false (a later seek overtook this one) (`src/stage/seek.ts`).
- `seekPlan(ms, log): SeekPlan` and `seekEndScroll(ms, log): number`. The one rule a seek feeds by: each step's length and each fed event with its step (an event later than the start of the last step is dropped); the scroll the seek ends at is the last fed scroll, or 0. A held seek waits there (`src/stage/seek.ts`).
- `placeBeat(clock: BeatClock, beat: number, t: number): void`. Puts one clock at beat `beat`, `t` seconds in (`src/stage/seek.ts`).
- `SeekState`. `{ values, events, units, objects }`. What a page reports to the seek checks (`src/stage/hooks.ts`).
- `isReduced(): boolean`. Reads `prefers-reduced-motion` and `<html data-motion="reduced">` (`src/stage/reduced.ts`).
- `watchReduced(onChange: (reduced: boolean) => void): () => void`. Calls back when the switch changes. Returns the stop function (`src/stage/reduced.ts`).
- `readCutout(el: Element): Cutout | null`. Reads a placeholder's box, opacity, radius and clip (`src/stage/cutout.ts`).
- `Cutout`. `{ box, opacity, radius, clip, hidden, fixed }` (`src/types.ts`).
- `pixelRatioFor(width: number, height: number, dpr: number, gpu?: { side: number; canvasHeight: number }): number`. The canvas's buffer px per CSS px for a window of `width` x `height` CSS px: the device's own ratio (no cap at 2, a deliberate choice: phones draw at their own ratio), scaled down when the window's buffer would pass 2560 x 1600 px. The stage passes the window's size, not the canvas's, so the riding canvas's margin never lowers the ratio for that cap. With `gpu`, the ratio is also lowered until the canvas (`width` x `canvasHeight`, the margin included) fits within `side` buffer px on each side; the stage passes its `TargetCaps.maxSize`, the smallest of the GPU's MAX_TEXTURE_SIZE, MAX_RENDERBUFFER_SIZE and MAX_VIEWPORT_DIMS, so the browser never shrinks the drawing buffer under the views (`src/stage/targets.ts`).
- `readCamera(camera, frame: CameraFrame, into?): ViewCamera`. A camera's matrices and eye for a guest (`src/stage/camera.ts`).
- `CameraFrame`. `{ boxCss, dpr, q }` (`src/stage/camera.ts`).
- `ViewCamera`. `{ view, projection, inverseViewProjection, eye, boxPx, boxCss, dpr, q }` (`src/stage/camera.ts`).
- `paintHost(view: HostView, opts: { model: Float32Array }): PaintHostShape`. The host a guest (paint-kit) draws through (`src/guests/paint-host.ts`).
- `GuestMake`. `(host: PaintHostShape) => Painter` (`src/guests/paint-host.ts`).
- `HostView`. `{ renderer, element, layer(), camera() }` (`src/guests/paint-host.ts`).
- `PaintHostShape`. `{ gl, framebuffer, rect, size, dpr, surfaceRect, pointerElement, camera, quality }` (`src/guests/paint-host.ts`).
- `Painter`. `{ draw(t), dispose?() }` (`src/guests/paint-host.ts`).
- `RENDERER_KEYS`. The renderer settings the stage guards (`src/stage/hygiene.ts`).
- `RendererKey`. One of `RENDERER_KEYS` (`src/stage/hygiene.ts`).
- `RendererSnapshot`. The renderer's settings at one moment (`src/stage/hygiene.ts`).
- `snapshotRenderer(r): RendererSnapshot`, `diffRenderer(a, b): string[]`, `restoreRenderer(r, s): void`, `driftRenderer(r, base, bans): string[]`, `banRenderer(r)` (returns a ban handle whose type is not exported), `guardRenderer(r, opts?): { release(): string[] }`. The shared-renderer guard (`src/stage/hygiene.ts`).
- `StageRuleError`. Thrown when a scene calls a banned renderer method, such as `dispose` (`src/stage/hygiene.ts`).
- `Box`. `{ x, y, w, h }` in CSS px, viewport-relative (`src/types.ts`).
- `Vec3`. `[number, number, number]` in three.js world units (`src/types.ts`).

### React (`stage-kit/react`)

- `StageProvider({ options?, children })`. Makes one stage for a React tree, with `commit: flushSync` unless `options` names one, so React commits inside each stage step. Call `seek` outside React's render and effects: a `flushSync` there cannot flush (`src/react/index.tsx`).
- `StageSuspense({ label, fallback?, children })`. A `Suspense` boundary whose loading is pending work (`Stage.pending`) from its mount until its children have committed: wrap a lazily mounted section in it so a replay holds until the section is in (`src/react/index.tsx`).
- `View({ scene: SceneDef, edges?, className? })`. A placeholder bound to a scene (`src/react/index.tsx`).
- `useStage(): Stage | null`. The tree's stage (`src/react/index.tsx`).
- `StageContext` (value, from `stage-kit/react`; not the type of the same name above). The React context that holds the stage (`src/react/index.tsx`).
- `InStageContext` (value, from `stage-kit/react`). True below a `StageProvider` from its first render, while the stage is still null. `withStage` reads it to reuse an enclosing provider (`src/react/index.tsx`).
- `withStage(args: { scene, beat, t, options? } | { player, ms, log?, options? })`. A Storybook decorator: the story shows the real scene at a real moment. With no `options` inside a `StageProvider` (a preview that gives every story one), it seeks that stage and makes no second one; otherwise it mounts its own provider. Once the view is made or the page player registered (`Stage.ready`), it calls `seekScene(scene, beat, t)`, or `seek(ms, log ?? [])` for the page around a page player (a player has no view to seek alone). The seek halts the live loop, so the story is a still. The returned decorator carries `moment` (`StoryMoment`) for a test to check (`src/react/story.tsx`, also exported from `stage-kit/react/story`).

### Embed (`stage-kit/embed`)

- `mountScene(el: HTMLElement, def: SceneDef, opts?: MountOptions): () => void`. Puts a scene in a plain page. Returns the unmount function (`src/embed.ts`).
- `MountOptions`. `{ stage?, stageOptions?, edges?, arriving? }` (`src/embed.ts`).

## Clock

- `createPageClock(): PageClock`. The one clock for page content and 3D (`src/clock/page-clock.ts`).
- `PageClock`. `{ t, advance(realDt): number, set(t) }` (`src/clock/page-clock.ts`).
- `MAX_DT: 0.1`. The most one frame may advance, in seconds (`src/clock/page-clock.ts`).
- `STEP: number`. The fixed step a seek replays in, 1/60 s (`src/clock/page-clock.ts`).
- `createBeatClock(sheet: CueSheet): BeatClock`. The progress of every beat of a sheet (`src/clock/beat-clock.ts`).
- `BeatClock`. `{ p, beat, dir, waiting, step(dt), advance(), back(), go(beat), input(), scroll(progress), k(cueId), at(), settle(), reset(), place(beat, frac) }` (`src/clock/beat-clock.ts`).
- `CATCH_UP: 3`. Passed beats catch up this many times faster (`src/clock/beat-clock.ts`).
- `DRAIN: 2.4`. Later beats drain this many times faster (`src/clock/beat-clock.ts`).
- `EASES: Record<EaseName, (x: number) => number>`. The named curves (`src/clock/ease.ts`).
- `EaseName`. `"linear" | "out3" | "out4" | "in3" | "io3" | "quintic" | "outBack"` (`src/clock/ease.ts`).
- `springEase(visualDuration: number, bounce: number): { dur: number; at(x: number): number }`. A spring sampled from 0 to 1 (`src/clock/ease.ts`).

## Cues

- `CueSheet`. `{ scene: string, beats: Beat[] }` (`src/types.ts`).
- `Beat`. `{ id, drive, delay?, dur?, hold?, clock?, cues: Cue[] }`. `clock: true` (a `time` or `step` beat; `parseCueSheet` refuses it on an `input` or `scroll` beat, which plays nothing by itself) marks a beat that is a clock, not a motion: the page reads its time, or counts its cues from input or idle rather than from the beat, and starts it again at its end (a hand that writes while it runs; idle secrets, which start over after the last). The seek checks' moments (`momentsOf`, `beatEnds`) end the sheet before it, so its midpoint and end are never moments and never the settle `--log` adds after the last input (`src/types.ts`, `src/checks/moments.ts`).
- `Cue`. `{ id, role, start, src, motion, rel }` plus `{ dur, ease }` or `{ spring: { visualDuration, bounce } }` (`src/types.ts`).
- `Drive`. `"time" | "step" | "scroll" | "input"` (`src/types.ts`).
- `parseCueSheet(json: unknown): CueSheet`. Checks a sheet. Throws `CueSheetError` (`src/clock/cue-sheet.ts`).
- `CueSheetError`. Names the cue or beat at fault (`src/clock/cue-sheet.ts`).
- `cueTable(sheet: CueSheet): string`. The Markdown table a person reads (`src/clock/cue-table.ts`).

## Scenes

- `SceneDef`. `{ id, sheet, cost, priority?, edges?, finish?, samples?, resample?, maxRatio?, lights?, create(ctx) }` (`src/types.ts`). `maxRatio` is the most buffer px per CSS px the scene draws its own picture at, in side targets it sizes from `ctx.pixelRatio()`, which returns `min(maxRatio, the device's ratio)`; the view's target stays at the stage's ratio and the scene resamples its picture into it; left out, `ctx.pixelRatio()` is the stage's ratio (`src/stage/targets.ts` `sceneRatioFor`). A heavy scroll-driven section can declare 2, the ratio (min(2, devicePixelRatio)) its look was matched at: on a dpr-3 phone their 2x buffer is resampled once into a 3x view, and a dpr-2 desktop whose window cap holds the stage under 2 still draws them a 2x buffer (it cuts the cost of old detail). `maxRatio` acts only through side targets: a scene that draws straight into its view's target draws at the stage's ratio whatever it declares. Such a scene does that on a stage without float targets (its engine's side target needs one), so there `maxRatio` does nothing: a dpr-3 phone draws it at 3, and the scene's part-edge reach is `round(3)` (as at ef63f7f in the source site). `samples: 0` draws the view's target with no multisampling, so no pixel blends two sources (an id or match pass); left out, the stage multisamples where float targets allow. `resample: true` says the scene draws its picture into a side target of its own and only resamples it into the view's target with one quad over the box: on a float stage that target is then 8-bit sRGB, single-sample, with no depth or stencil (`src/stage/targets.ts` `viewFormat`), which keeps the pixels within the canvas's 8 bits and skips the multisampled half-float buffer, its resolve and its depth; no light above 1.0 passes it (no bloom); on a stage without float targets nothing changes. Such a scene declares it. A view's target is the box's snapped pixel extent (`round(x + w) - round(x)`, times the render scale), so it lands texel for pixel.
- `SceneInstance`. `{ camera?, update(s), render(target, s), enter?(p, s), exit?(p, s), resize?(box), pointer?(e, s), anchor?(name), reset?(), dispose() }`. `update` returns `{ same?, rest? } | void`: `same` skips the render; `rest` renders and says only motion that is a pure function of the scene's clock (`s.t`, or a clock the scene advances only by `update`'s `dt`) is left. `state().views[].restSince` is the page time the unbroken run of `same` or `rest` answers began, or null; it updates only on frames whose `update` runs (`src/types.ts`, `src/stage/stage.ts`). `anchor` returns a `Box` that is view-relative (CSS px from the view's top-left), not viewport-relative (`src/types.ts`).
- `StageContext` (type). `{ THREE, renderer, target(w, h, opts?), isMainPass(target), random(), stock, pixelRatio() }` (`src/types.ts`). `pixelRatio()` is the buffer px per CSS px the scene sizes its own side targets at, before the render scale `s.q`: the stage's ratio, or for a scene that declares `maxRatio`, that capped at the device's ratio. Read live; a scene reads it, never `devicePixelRatio`, so the stage is the one source of sharpness.
- `FrameState`. `{ t, dt, p, beat, dir, k(cueId), q, reduced, camera, grade(values) }` (`src/types.ts`).
- `StagePointer`. `{ kind: "move" | "down" | "up" | "leave" | "cancel", x, y, id }` (`src/types.ts`).
- `Target`. `THREE.WebGLRenderTarget` (`src/types.ts`).
- `FadeEdges`. `{ top?, right?, bottom?, left? }`, each an `EdgeWidth` (`src/types.ts`).
- `EdgeWidth`. `number | { share: number }`: CSS px, or a fraction of the box's side (its width for left and right, its height for top and bottom), read from the box each frame, so it follows a resize (`src/types.ts`, `src/stage/composite.ts` `edgePx`).
- `Finish`. `"film" | "plain" | "bypass"` (`src/types.ts`). `film`: the view's grade, grain, dither and the display encode. `plain`: the encode and dither only, whatever grade the scene sets (`PLAIN_GRADE`), for a scene that keeps a look of its own; `stock-drift` skips it and the gate's kit line names it. `bypass`: raw pixels, not even the encode, for id and match passes.

## Finishing pass

- `DEFAULT_GRADE: Readonly<Grade>`. The grade a view has until its scene sets one (`src/finish/stock.ts`).
- `PLAIN_GRADE: Readonly<Grade>`. The identity grade the `plain` finish applies (`src/finish/stock.ts`).
- `STOCK: Stock`. The bands every film view's grade stays inside; outside them `stock-drift` fails (`src/finish/stock.ts`).
- `checkStock(g: Grade, stock?: Stock): string[]`. Lists each grade value outside its band (`src/finish/stock.ts`).
- `mergeGrade(base: Readonly<Grade>, values: GradeInput): Grade`. `base` with `values` laid over it (`src/finish/stock.ts`).
- `Grade`. `{ exposure, tone, contrast, saturation, lift, gain, vignette, grain, bloom: { threshold, strength, radius } }` (`src/types.ts`).
- `GradeInput`. Any grade values, `bloom` in part (`src/types.ts`).
- `Tone`. `"agx" | "aces" | "none"` (`src/types.ts`).
- `Band`. `{ min, max, src }` (`src/types.ts`).
- `Stock`. A read-only map from `StockKey` to `Band` (`src/types.ts`).
- `StockKey`. A numeric grade key, or `bloom.<key>` (`src/types.ts`).

## Gate

The gate is a command, not an import. Build first (`pnpm build`), then run it.

- `stage-kit gate [<page.html>] [--checks a,b] [--source <dir>]... [--seek-ms N] [--views a,b] [--log <file.json>] [--headers <vercel.json>] [--check-limit-s N] [--all]`. Runs the checks on a page and the static scan of source folders: `--source` may be given more than once, and every folder named is scanned (with several, each failure's path starts with its folder). `--log` plays a recorded input log into the page before every per-view check and the `--views` check, so a view a logged input opens is found and tested (`playLog`, `src/checks/check.ts`). `--check-limit-s` bounds each check (default 900 s, `CHECK_LIMIT_MS`, a hang guard): a check past it fails with what its open pages still had pending (page clock and `Stage.pending` labels), and the gate stops, printing the later checks as `not run`. `--all` is a diagnostic: `page-seek` then fails with every element that differs at every moment, one line each in moment order, instead of only the first; the verdict is the same (`GateCtx.all`). A `page-seek` stall ("drew no frame for 15 s") names its page and phase, with that page's clock and pending work. Exit 0 passed, 1 failed, 2 usage mistake (`src/cli/stage-kit.ts`, `src/checks/gate.ts`).
- `stage-kit serve [dir] [--port N]`. Serves a folder with an import map and HTTP Range (`src/cli/stage-kit.ts`).
- `stage-kit probe <page-or-dir> [--port N] [--scroll] [--hand] [--walk <module>] [--headers <vercel.json>] [--out <dir>]`. Serves a page on the local network and saves a phone speed report (`src/cli/stage-kit.ts`).
- `stage-kit record <page> (--scene <id> | --handoff <id>) --out <dir> [--fps 24] [--size 960x540] [--beat N] [--seconds S] [--frames N]`. Records numbered PNGs frame by frame (`src/cli/record.ts`).
- `stage-exempt.json`. `{ file, reason }[]` beside the page or source folder. The gate prints every exemption (`src/checks/gate.ts`).
- The checks, with their files in `src/checks/`: `no-screen-writes`, `renderer-hygiene`, `occluded`, `swim`, `endpoint-identity`, `reverse-mirror`, `seek-twice`, `page-seek`, `scrub-symmetry`, `hdr-headroom`, `first-frame-spike`, `stock-drift`, `reduced-collapse`, `scheduler`, `own-loop`, `cue-source`. AGENTS.md section 5 says what each one means.
