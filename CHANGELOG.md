# Changelog

Each version starts with a short list in plain words, then the details. At release, add a
section for the new version at the top.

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
