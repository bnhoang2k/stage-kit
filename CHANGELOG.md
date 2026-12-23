# Changelog

Each version starts with a short list in plain words, then the details. At release, add a
section for the new version at the top.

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
