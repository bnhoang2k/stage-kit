# Changelog

Each version starts with a short list in plain words, then the details. At release, add a
section for the new version at the top.

## 0.7.0

### In plain words

- A scene can look filmed: a camera lens blurs the background and moving things, and lets light shafts through the air. It can do less work while a slow page moves; a still picture keeps full quality.
- A scene can cut between several cameras that fly along with a moving thing, and it can colour its light.
- The gate no longer says "passed" when a part of the page is missing or nothing was measured. It is also faster and stops failing some good pages. A page that passed before may fail now.
- Bar 02, the letter, is filmed anew: 16 shots, a storm over the town and livelier water.
- Taken out: the ready-made fold between two scenes, and ten older looks of bar 02. A page that uses the fold must bring its own before it updates.

### Details

- **Added**: `createLens` with the types `Lens`, `LensOptions`, `LensAir`, `LensReport` and `Shot` (`src/lens/`). With every effect off the picture is the one the scene drew. On a stage without float targets it draws the picture with no effects. A pixel the scene draws as no number or without end takes a neighbour's colour, so one bad pixel stays one pixel and does not become a black or glowing patch.
- **Added**: `createShots`, `trail`, `sway` and `aimCamera` with the types `Shots`, `CameraShot` and `Framing` (`src/shots/`). `LensOptions.at` gets the picture's own time as a second argument, for a scene that cuts. `aimCamera` needs a framing with a `fov`, by type and at run time: one camera plays every shot, so a shot without one would take the zoom of the shot before it.
- **Added**: `s.slow` (`FrameState`, `src/stage/slow.ts`): true after two missed frames in a row while a view moves, hand-offs included, until the move ends. The type requires it, so a `FrameState` made by hand, as in a test of a scene, must now give it. Pass it to a lens as `light: s.slow` (`Shot.light`): the lens then takes about half the samples while frames run slow.
- **Added**: `StageContext.lens` (`{ report, timed }`), for `createLens` only. The type requires it, so a `StageContext` made by hand must now give it.
- **Added**: `Grade.light` (`{ contrast, saturation, split }`, `src/finish/light.ts`). Its defaults change no pixel. Code that builds a whole `Grade` by hand must now give it.
- **Added**: the gate check `lens-focus`. The default run has 18 checks. A page with no lens prints `n/a`.
- **Added**: the gate check `lens-speed`, which runs only when `--checks` names it. It fails a lens that takes over 4 ms on this machine's graphics card.
- **Changed**: a gate run opens about half the pages it did. The page is walked once, for seven checks and for the list of views and hand-offs. `endpoint-identity` and `reverse-mirror` share one page for each hand-off, `hdr-headroom` and `lens-focus` one for each view.
- **Changed**: `seek-twice` also seeks to the quarter points of each hand-off that runs from load, and the walk looks at those of every hand-off. A film of 46 s was looked at for its first 0.7 s only. `page-seek` plays to the ones in the first 5 s and prints the later ones as `untested`.
- **Changed**: `rest` takes a running hand-off to its end before it waits, so a page with one longer than 15 s is judged. It waits for the page's own load first, and longer than 15 s on a page that draws slowly. An endless animation away from the views no longer makes the page `n/a`.
- **Changed**: a view that a hold, or a heavier view in the same window, keeps from drawing is `untested` in every check that reads its picture. It was a failure in some. So is one a page replaces with something still under reduced motion.
- **Removed**: the gate's `n/a: liveness-parity` line. No page could run that check. `--checks liveness-parity` is now an unknown name and ends the command with 2.
- **Fixed**: the gate failed good pages. `swim` on a page at rest; `hdr-headroom` and `scrub-symmetry` on sections as tall as the window (`100vh`) and on two heavy views; `occluded` on a cover over a view at opacity 0, one clipped away and one behind the canvas. A view behind an open modal dialog, which the browser cannot look behind, is `untested` there. `page-seek` on a page that changes its text at half a beat, now and then: it looks just past the half and the end now, where live play and a seek cannot round apart. With `--all` it could print one moment twice.
- **Fixed**: the gate passed faults. `hdr-headroom` stopped at the first view with an 8-bit target; `stock-drift` forgot a drift that was gone at the bottom of the page; `occluded` missed a cover with a negative `z-index` in front of the canvas; the walk missed sections that a page adds as it is scrolled; with `--log`, hand-offs an input makes and what the log's last inputs do were not looked at; `hdr-headroom`, `scrub-symmetry` and `reduced-collapse` missed a view that mounts on scroll; `--source` with only checks that need a page passed with nothing run.
- **Changed**: the gate fails, with a line that starts `page:`, a page that throws an error nothing catches, one on which the kit or three.js logs an error, one whose own script, style sheet, picture, font, film, model or texture does not load, one with a pixel that is no finite number, and one with a view that stays empty to the end of its beats. A page that passed before may fail now.
- **Changed**: a run in which no check measured anything, or in which no view was ever drawn, fails. That includes a run of one check that answers `n/a`: name it together with others.
- **Changed**: an empty `--views` or `--source`, a source folder that is not there, a second page and an unknown option end the command with 2. A source folder with no file to scan fails.
- **Fixed**: a check passed a value that is no number: `stock-drift` (any number of the grade), `lens-focus` (a subject with no place, also out of the frame), `endpoint-identity`, `reverse-mirror`, `scrub-symmetry`, `reduced-collapse`, `seek-twice`, `swim`, `scheduler` and the film checks. `reverse-mirror` counts a hand-off that looks the same at 0.3 and 0.7 as `untested`, and `cue-source` and `scheduler` answer `n/a` on a page with no cue and with nothing to schedule.
- **Fixed**: a page that stopped answering while it loaded held the gate for ever.
- **Added**: `stage-kit probe <page> --play` times a page that plays by itself and saves every frame's time. `--query <string>` adds the page's own switches to its address.
- **Added**: `running` in `__stage.state().handoffs[]`: the run moves now. `active` still means that it has not ended, also while it waits for its view or for a lost graphics context.
- **Changed**: bar 02 with no `?look=` cuts between the cameras of `scene/crew.ts`, flies through `scene/storm.ts`, and turns from night to day at a cut. `?look=kit-sun` keeps the one-move camera. `scene/take.ts` `through` is now a function: `through(true)` for the realistic look.
- **Changed**: bar 02's `scene/lens.ts` is gone; `scene/lensplan.ts` holds what the bar gives the kit's lens and grade. The glow at the coast and the doorstep is slightly softer, and the contact shading is lighter on open floors and on the letter's right page. `?lens=full`, `light` or `off` holds the lens at one level under `?stage-test`. A film's checksum now covers `src/lens/`, `src/shots/`, `src/stage/composite.ts` and everything in the bar's folder that a page can load. Notes, scripts, tests and review pictures no longer make a film stale.
- **Fixed**: `stage-kit film --fps` records the moments it names. Every rate asked for the times of 30 a second, so a lower one made a slow film with its end missing, and 60 a fast one that ran past the take. A rate that does not divide 60 is refused.
- **Fixed**: `stage-kit film --encode` with one codec no longer marks both videos fresh: the sidecar is written when both are from the same frames. A stopped encode leaves the old video as it was.
- **Fixed**: `stage-kit probe` posts a result for a page with a scroll beat that nothing moves, a view held or parked for good, or a failed view. It waited on one for ever. The result names the views it did not walk (`notWalked`), and such a run gets no PASS or FAIL.
- **Changed**: `stage-kit film` and the film checks read bar 02's facts from one place (`src/film/recording.ts`) and say so when a page has no film box. A page address with a `?query` is refused (it was dropped), and a take of 40 s or less is checked at moments inside it.
- **Fixed**: a film view that fails while live hands its box back to the video (it stayed empty), and the 8 s a video has to show a picture no longer counts time in a hidden tab.
- **Fixed**: `stage-kit record` says why there is no clip (it blamed a missing ffmpeg for every case) and exits 1 when ffmpeg failed. `stage-kit probe --walk <folder>` is refused; it stopped the server at the first request.
- **Changed**: bar 02's page downloads 16 MB less: the light of a lantern that is off, the first desk's wood, two height pictures and a second copy of the paper's relief are left out, and a picture that two places share is loaded once. The picture is the same. `?try=` is gone: no surface had a set to try.
- **Fixed**: after a lost graphics context a hand-off went on with scenes the stage had already disposed, and built another one that nobody saw. Now the stage keeps the scenes a hand-off moves between, and those a visitor has seen play go on from where they stood, with their next random numbers. Bar 02 draws its skies' light again after such a loss.
- **Fixed**: a hand-off that has ended on a scene that answers `same` is not drawn again on every frame while something else on the page moves.
- **Fixed**: a hand-off that waits in a view off screen or held kept the page awake, let the render scale stay down and kept `s.slow` on. Now only a run that moves does.
- **Changed**: `stage.setFlag("reduced", …)` throws. It told the scheduler and not the stage. Reduced motion comes from the page.
- **Changed**: `parseCueSheet` refuses a sheet with no beats, by the scene's name.
- **Changed**: `ctx.random` starts again after `create`. A scene that draws from it in `create` and in play now plays the numbers a seek gives it.
- **Removed**: `StageOptions.stock` and `StageContext.stock` (nothing read them), the `HoldReason` values `build`, `user` and `reduced` (no decision had them), the `reduced` input of `Scheduler.frame` (never read) and `state().inputEvents`.
- **Removed**: the hand-off `fold` and `SceneInstance.anchor`, which only `fold` read. No page in this repo used them. A hand-off of your own can still ask a scene you made for a place: give the scene's type a method for it.
- **Removed**: ten of bar 02's looks (`?look=kit`, `kit-dusk`, `kit-soft`, `L1`, `L2`, `L3`, `sun`, `dusk`, `soft` and the plain town that any other name drew), with the code, the surfaces, the lantern's light picture and the two tree packs that only they or their building used. The default and `?look=kit-sun` stay. An old name now draws the page as it is with no `?look=`, film and all.
- **Fixed**: a disposed film frees the stage for the next one, with and without WebGL2.
- **Fixed**: `seekScene`, a story, `stage-kit record --scene` and the exported `placeBeat` play an input beat. It stood at its first moment at every time. In such a still `s.t` is the time asked for.
- **Changed**: a page opened with `?scene=<id>` (one view alone) also hides a canvas of its own.
- **Fixed**: the end of a warm-up, the moments drawn before a first picture, a still and a lost context put a scene back to the start a seek gives it. `seekScene` gives one picture for one beat and time, however long the page ran before.
- **Fixed**: the stage sleeps after two quiet frames, not one, so a page change made in the last frame (by React's commit, say) is drawn.
- **Fixed**: a still taken while a seek waits for a load stays; the seek no longer draws over it.
- **Fixed**: a view that goes gives back the cursor its scene set and the pointer it held. A cursor the page set itself stays.
- **Fixed**: a scene that one view warms and another shows in a hand-off is no longer put back to its start after a seek, or in the middle of its play.
- **Fixed**: the moments a scene lists are all drawn before it plays, also when the view comes in before its warm-up is through.
- **Fixed**: the start times of a view's beats go with the view, and a second seek steps a view let go from a hold as the first did.

## 0.6.0

### In plain words

- A still picture is always drawn at full sharpness. Only a moving one may drop, and only on a slow machine.
- Straight edges and fine lines are sharp at every window size and browser zoom.
- A scene can name the pictures that need preparing, and the stage prepares them before the scene shows, so nothing freezes in the middle.
- The gate says what it could not test, and fails a page that shows nothing.
- After an edit that does not change the picture, a recorded film can be checked and kept instead of recorded again.
- Bar 02, the letter, has a new, more realistic look: an old town with varied houses, lived-in streets, moonlight and lamplight, and a camera lens with blur.

### Details

- **Changed**: one governor (`src/stage/governor.ts`) in place of two. It lowers the render scale on moving frames only, and a still picture draws at 1. Before, a slow page kept its lower scale at rest. `minScale` and `moveScale` keep their names and limits.
- **Changed**: `onFlag(name, fn)` calls `fn(v)`; the second argument, the logged time, is gone, and so is the `fedAt` export. Under the `hold` hook live play runs the 1/60 s steps a seek runs, so page code acts on an input when it hears it.
- **Added**: `SceneInstance.warm` (`WarmMoment[]`) and `state().lateBuilds`. A scene no longer warms itself; the recorder's `?film-warm` flag is gone.
- **Added**: `stage-kit film <page> --restamp`.
- **Added**: the gate counts `n/a` and `untested` on its first line and prints an `untested:` line per view or hand-off a check never reached. A page with no view fails. `own-loop` skips tests and stories and warns about an exemption that let nothing through.
- **Fixed**: the canvas, the frame target and the finishing pass share one pixel grid (`gridFor`, `src/stage/targets.ts`). At a fractional device ratio some window sizes resampled the whole picture.
- **Fixed**: a seek puts back everything a frame remembers (`src/stage/frame-memory.ts`), so a used page and a fresh one land the same.
- **Fixed**: a finished hand-off's end side answers `same` or `rest` for its view, so the grain holds over it and `restSince` is true to it.
- **Fixed**: removing a scheduler participant wakes a sleeping stage.
- **Fixed**: the gate's `page-seek` takes its live picture only once a seek to that moment would hear every logged input. A hold could stop the page clock just before the step that hears one, so a correct page failed now and then.
- **Changed**: bar 02 with no `?look=` draws the look `real`; `?look=plain` draws the one before it, live. The lane's light bake it loads is in the repo (`bars/02-letter/models/lane/bake/`, 17 MB).

## 0.5.2

### In plain words

- A camera glide can stay smooth on a slow machine or a large sharp screen: the page can let the stage draw fewer pixels only while something moves, and the still picture keeps every pixel.
- The first close-up of a new object no longer freezes a frame while three.js checks its graphics programs, if the page asks.

### Details

- `StageOptions.moveScale` (opt-in, in (0, 1]): the smallest render scale a frame where a view moves may draw at. A view moves on a frame its scene answered neither `same` nor `rest`, and while a hand-off runs. The move governor (`src/stage/move-governor.ts`) steps down one level (1, 0.84, 0.7, 0.58, 0.5) after two missed frames in a row (over 20 ms) inside a move, and up one level between moves after a move with no missed frame; a step up that misses again doubles the clean moves the next one waits for (up to 16). The first frame after a move draws at the still scale (the governor's), and the stage stays awake for it. Measured on the study room at 1920 x 1080, ratio 2: glide frames went from a median of 33.3 ms to 16.7 ms. Left out or 1: unchanged.
- `StageOptions.checkShaderErrors` (default true): false sets three.js's `renderer.debug.checkShaderErrors` off, so a program's first draw does not wait for the driver's logs (about 100 ms on ANGLE over Metal). Always on under `?headless`, `?seek` and `?stage-test`.

## 0.5.1

### In plain words

- The picture is as sharp as the screen at every window size. Before, a large window on a sharp screen was drawn with fewer pixels and stretched.

### Details

- `pixelRatioFor` no longer caps the window's buffer at 2560 x 1600 pixels (`MAX_PIXELS`, removed). The canvas draws at `devicePixelRatio` whatever the window's size; the one limit left is the GPU's largest side. A 1920 x 963 window at ratio 2 drew at 1.49 and now draws at 2 (1.8 times the pixels). A page that runs slow at full size is the governor's to handle: it lowers the render scale by measured frame time, down to `StageOptions.minScale`.

## 0.5.0

### In plain words

- A scene can ask for less film grain on what is far away, so a landscape seen through a window stays clean while the room keeps its grain.

### Details

- `SceneDef.grainDepth { from, to, amount }` (opt-in): full grain up to `from` metres from the camera, `amount` of it from `to` metres on, a smoothstep between. The view's target keeps its resolved depth as a `DEPTH24_STENCIL8` texture in place of the resolve's renderbuffer (no extra memory, no extra draw); a multisampled target then resolves depth only. The finishing pass classes each of the 3 x 3 depth samples around a pixel, averages the classes and scales only the grain. Full grain where depth is missing: a `resample` view on a float stage, a camera that is not perspective, a hand-off owning the view. `stage.view` refuses bad numbers (`checkGrainDepth`). `grainDepthFactor` mirrors the shader. Views that leave it out are unchanged.

## 0.4.0

### In plain words

- A guided tour can now have stops off to the side: a visitor can visit one and come back without passing through every other stop on the way.
- A page can set how far the picture may drop in sharpness when the device is slow, or keep it at full sharpness.

### Details

- Side stops: a beat takes `after`, the id of an earlier beat it hangs off; left out, it hangs off the beat before it, so existing sheets play as before. `advance()` takes the first beat that follows, `back()` goes to the beat the current one hangs off, `go()` cuts to any beat. New exports `beatParents`, `onBeatPath`, `nextBeat` and `mainLine`. `parseCueSheet` refuses an `after` that names no earlier beat, two beats with one id, and a beat with no `after` written after a side beat. The seek helper, the walk probe and the `moments`, `scrub-symmetry` and `reduced-collapse` checks follow the line a sheet plays by itself.
- `StageOptions.minScale`: the smallest render scale the resolution governor steps down to. `minScale: 1` keeps full resolution.

## 0.3.0

### In plain words

- A scene can play a recorded video first and switch to the live 3D scene once it is ready, so visitors see motion straight away.
- New opt-in checks catch a visible seam, a freeze or an out-of-date video at that switch.
- The coast example gains worn quay stones, eroded banks and a brook that fades into dark water.

### Details

- `stage.film` plays the recorded video first, hands over to live and back. A pure state machine and frame watcher drive it; the loop sleeps while the video rests, and live frames allocate nothing.
- `stage-kit film` records a bar's take as AV1 and H.264 video from the page's own seek, tagged BT.709, with a keyframe every second. A checksum of the take code marks a stale film.
- Film checks, opt-in: `film-seam`, `film-freeze`, `film-handback` and `film-stale`.
- Test hooks: `programs()` and a forward-only `stepTo(ms)`.
- Bar 02 opts in to the film for the take and kit-sun.
- Kit coast: rubble swatch exports, eroded banks, spits, a mortared arch, quay toe stones and a brook that draws nothing in its own mirror pass. Kit lane: the brick house keeps its body and end wall.

Earlier versions are listed on the repo's GitHub tags.
