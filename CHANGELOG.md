# Changelog

Each version starts with a short list in plain words, then the details. At release, add a
section for the new version at the top.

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
