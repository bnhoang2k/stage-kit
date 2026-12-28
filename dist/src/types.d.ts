import type * as THREE from "three";
import type { EaseName } from "./clock/ease.js";
import type { LensReport } from "./lens/types.js";
import type { ViewCamera } from "./stage/camera.js";
/** A rectangle in CSS px, viewport-relative. */
export type Box = {
    x: number;
    y: number;
    w: number;
    h: number;
};
/** A point or direction in three.js world units. */
export type Vec3 = [number, number, number];
/** How a beat advances: on its own, on a tap, with scroll, or after an interaction. */
export type Drive = "time" | "step" | "scroll" | "input";
/** One moving element in a beat. Its timing is `dur` plus `ease`, or a `spring`. */
export type Cue = {
    id: string;
    role: "lead" | "support" | "decoration" | "static";
    start: number;
    src: string;
    motion: string;
    rel: string;
} & ({
    dur: number;
    ease: EaseName;
} | {
    spring: {
        visualDuration: number;
        bounce: number;
    };
});
/**
 * One beat of a sheet. `clock: true` marks a `time` or `step` beat that is a clock, not a motion: the page reads its time (a hand that writes
 * while it runs) or counts its cues from input or idle, not from the beat (a schedule of idle secrets), and starts it again at its end, so its end
 * is never a moment the page settles at. The seek checks' moments rule (`momentsOf`, `beatEnds`, and so `logMoments`' settle) ends the sheet
 * before such a beat.
 * `after`: the id of the beat this beat hangs off, written earlier in the sheet. Left out, a beat hangs off the beat before it, so the sheet is a
 * line. With it, the sheet is a tree: a side stop is a beat whose `after` names the stop it branches from.
 */
export type Beat = {
    id: string;
    drive: Drive;
    delay?: number;
    dur?: number;
    hold?: number;
    clock?: boolean;
    after?: string;
    cues: Cue[];
};
export type CueSheet = {
    scene: string;
    beats: Beat[];
};
export type Cost = "heavy" | "light";
export type Participant = {
    id: string;
    cost: Cost;
    priority: number;
    kind: "view" | "actor";
};
export type Condition = {
    flag: string;
    is: boolean;
} | {
    participant: string;
    state: "on" | "off";
};
export type Hold = {
    when: Condition[];
    hold: string[];
};
export type Admission = {
    kind: "build" | "engine";
    when: Condition[];
    deny: string[];
};
export type HoldReason = "hidden" | "offscreen" | "held";
export type Decision = {
    id: string;
    mode: "update" | "hold" | "park";
    reason?: HoldReason;
};
/**
 * What the stage reads from a placeholder each frame. All boxes are CSS px, viewport-relative.
 * `fixed`: the placeholder or an ancestor is `position: fixed`, so the box moves with the window, not the page.
 */
export type Cutout = {
    box: Box;
    opacity: number;
    radius: number;
    clip: Box | null;
    hidden: boolean;
    fixed: boolean;
};
/** One fade width: CSS px, or `{ share }`, a fraction of the box's side (its width for left and right, its height for top and bottom), read each frame. */
export type EdgeWidth = number | {
    share: number;
};
/** Fade widths at the edges of a view. Declared on the view, never read from CSS. */
export type FadeEdges = {
    top?: EdgeWidth;
    right?: EdgeWidth;
    bottom?: EdgeWidth;
    left?: EdgeWidth;
};
/**
 * Grain by depth (`SceneDef.grainDepth`): the view's grain at full strength up to `from` metres from the camera, `amount` times it from `to`
 * metres on, a smoothstep between. Depth is the camera's view-space distance, read from the view target's own resolved depth.
 */
export type GrainDepth = {
    /** Metres: full grain up to here. */
    from: number;
    /** Metres: `amount` of the grain from here on. Above `from`. */
    to: number;
    /** The share of the grain left beyond `to`, 0 to 1. */
    amount: number;
};
/** A scene's render target: the stage's own target, or a side target from `ctx.target`. */
export type Target = THREE.WebGLRenderTarget;
/** The tone curve: the film curve (AgX, the default), ACES (Narkowicz) or none (a clamp). */
export type Tone = "agx" | "aces" | "none";
/** A view's colour and film values for the finishing pass. Scene data: a scene sets it with `s.grade` and may move it on the clock. */
export type Grade = {
    /** Linear multiplier on light before the tone curve. */
    exposure: number;
    /** Colour on linear light, after exposure and before the tone curve (see `finish/light.ts`). 1, 1, 0 changes nothing. */
    light: {
        /** Slope of the luminance about 0.16. */
        contrast: number;
        /** 0 is grey, 1 leaves colour alone. */
        saturation: number;
        /** How far the shade goes to blue and the light to amber. */
        split: number;
    };
    tone: Tone;
    /** Slope around the 0.5 pivot of the display value. */
    contrast: number;
    /** 0 is grey, 1 leaves colour alone. */
    saturation: number;
    /** The display value black maps to. */
    lift: number;
    /** The display value white maps to. */
    gain: number;
    /** Darkening at the corners of the view's box, 0 to 1. */
    vignette: number;
    /** Peak deviation of the mid-tone grain, in display units. */
    grain: number;
    bloom: {
        /** Light above this level blooms. */
        threshold: number;
        /** 1 adds the light above the threshold once. */
        strength: number;
        /** How far up the 6 pyramid levels the glow reaches, 0 to 1 (see `finish/bloom.ts`). */
        radius: number;
    };
};
/** What `s.grade` takes: any grade values, `bloom` and `light` too in part. */
export type GradeInput = Partial<Omit<Grade, "bloom" | "light">> & {
    bloom?: Partial<Grade["bloom"]>;
    light?: Partial<Grade["light"]>;
};
/** A grade key the stock may band: a number in `Grade`, with the bloom values as `bloom.<key>`. */
export type StockKey = Exclude<keyof Grade, "bloom" | "light" | "tone"> | `bloom.${keyof Grade["bloom"]}`;
/** One allowed range, with where it comes from. */
export type Band = {
    min: number;
    max: number;
    src: string;
};
/** The bands every scene's grade stays inside. Only keys a source gives a band for are present. */
export type Stock = Readonly<Partial<Record<StockKey, Band>>>;
/**
 * How the finishing pass treats a view. `film`: the view's grade, then grain, dither and the display encode. `plain`: the display
 * encode and the dither only, with no grade, tone curve, bloom, vignette or grain, for a scene that keeps a look of its own. `bypass`: raw pixels, not even the encode (for id and match passes).
 */
export type Finish = "film" | "plain" | "bypass";
/** What a scene gets each frame. */
export type FrameState = {
    /** Page clock, seconds. */
    t: number;
    /** This frame's step, seconds, never above MAX_DT. */
    dt: number;
    /** Progress 0..1 of every beat of the scene's cue sheet. */
    p: readonly number[];
    beat: number;
    dir: -1 | 0 | 1;
    /** Eased value of one cue now. */
    k(cueId: string): number;
    /** Render scale, 1 or lower: the governor steps it down through 0.84, 0.7 and 0.58 when frames run slow. A scene sizes its own side targets by it. */
    q: number;
    /**
     * Frames are running slow while a view moves (two in a row over 20 ms, until the move ends), hand-off frames included: a costly effect may take
     * fewer samples. False on a still picture, under reduced motion, and under `?headless` and `?seek` unless `?live-sched` is on.
     */
    slow: boolean;
    /** Reduced motion. */
    reduced: boolean;
    /** This view's camera, read from the scene's own `camera` each time it is read, so a camera moved in `update` reads true. */
    readonly camera: ViewCamera;
    /** Sets this view's grade values; they hold until set again. Call it in `update`, with `k()` to move them. */
    grade(values: GradeInput): void;
};
export type StagePointer = {
    kind: "move" | "down" | "up" | "leave" | "cancel";
    x: number;
    y: number;
    id: number;
};
/** What a scene gets once, in `create`. */
export type StageContext = {
    THREE: typeof THREE;
    /** The shared renderer. A scene never disposes it or changes its size. */
    renderer: THREE.WebGLRenderer;
    /** A side target, tagged with its owner view so the stage can free it with the view. A parked view keeps its side targets at their size. */
    target(w: number, h: number, opts?: {
        depth?: boolean;
        samples?: number;
    }): Target;
    /** True only for the view target the stage handed to this view's current call. False for null, a side target or another view's target. */
    isMainPass(target: Target | null): boolean;
    /**
     * A seeded random stream, one per view. It starts again after `create` and each time the scene goes back to its start (a seek, a still, the end of a
     * warm-up), so a scene that draws here is a pure function of the clock and the input log. Use it, never `Math.random`.
     */
    random(): number;
    /**
     * Buffer px per CSS px a scene sizes its own side targets at, before the render scale `s.q`. Left out `maxRatio`, the stage's ratio, the one
     * the view's target is sized at; with it, `maxRatio` capped at the device's own ratio (never at the stage's, which the GPU's largest side may
     * hold lower). Read live: a resize or a move to another screen changes it. A scene reads it here, never `devicePixelRatio`, so the stage stays
     * the one source of sharpness.
     */
    pixelRatio(): number;
    /** For `createLens` only, never a scene: `report` gives the gate what one draw of a lens did, `timed` runs its passes. */
    lens: {
        report(r: LensReport): void;
        timed(run: () => void): void;
    };
};
/**
 * One picture of a scene that builds programs its first picture does not: another place, a material shown only later. `draw` poses the scene and
 * draws it into a small target nobody sees. The scene's next `update` must put it back; the stage calls `reset` first.
 */
export type WarmMoment = {
    id: string;
    draw(target: Target): void;
};
export type SceneInstance = {
    /** The camera the scene renders with. The stage reads it for `s.camera` and for guests. Without one the view reads as identity matrices. */
    camera?: THREE.Camera;
    /**
     * Advance own state. Never draws. The return is the scene's word on this frame:
     * - `same`: nothing changed, so the picture equals the last one and the stage skips the render.
     * - `rest`: the scene renders, but nothing is settling: every change left is a pure function of the scene's clock (`s.t`, or a clock the scene advances only by `update`'s `dt`), as an idle sway is.
     * Any other return (or none) says the scene is still settling. The stage keeps `restSince` per view from these answers, and the gate's
     * `scrub-symmetry` compares a cut trip once the view says `same` or `rest`.
     */
    update(s: FrameState): {
        same?: boolean;
        rest?: boolean;
    } | void;
    /** Draws only into its target. */
    render(target: Target, s: FrameState): void;
    enter?(p: number, s: FrameState): void;
    exit?(p: number, s: FrameState): void;
    resize?(box: Box): void;
    pointer?(e: StagePointer, s: FrameState): {
        capture?: boolean;
        cursor?: string;
    } | void;
    /**
     * Puts the scene's own live state (a pointer dot, an integrator, a particle pool) back as `create` left it. A seek calls it on every
     * scene (views and both sides of a hand-off) before it replays. A scene that keeps live state and has no `reset` is a pure function
     * of the clock and the input log only on a fresh page.
     */
    reset?(): void;
    /**
     * The moments to draw before the scene shows, so that no program is built while it plays. The stage says when: one a frame while the view is near
     * and still off screen; all of them just before the first picture of a view that shows at once; never behind a film (its own warm list covers the
     * take), never once a picture has shown, and never under `?headless` or `?seek`. Under software drawing only those of a near view off screen are drawn:
     * none just before a first picture. A scene never warms itself. Programs built late all the same show in `state().lateBuilds`.
     */
    warm?: readonly WarmMoment[];
    /** Frees its own resources, never the renderer. */
    dispose(): void;
};
export type SceneDef = {
    id: string;
    sheet: CueSheet;
    cost: Cost;
    priority?: number;
    /** Declared fade edges of the cutout. */
    edges?: FadeEdges;
    /** "plain" encodes and dithers only: no grade, tone, bloom, vignette or grain. "bypass" writes the view's pixels raw: no dither or encode either. For id and match passes. */
    finish?: Finish;
    /**
     * What the film grain and dither do on a frame where this scene answers `rest`. "hold" (the default): the rest motion is ambient (an idle sway, a
     * slow drift over a still picture), so the grain keeps its seed while nothing else moves, and the still parts of the picture do not shimmer.
     * "live": the rest motion covers the picture (a sea, rain over the whole frame), so the grain moves with it, as film grain does. `same` holds
     * the grain either way.
     */
    restGrain?: "hold" | "live";
    /** `0`: the view's target is not multisampled, so no pixel blends two sources (an id or match pass). Left out, the stage's own choice. */
    samples?: 0;
    /**
     * `true`: the scene draws its picture into a side target of its own (`ctx.target`) and only resamples it into the view's target with one quad
     * over the whole box. On a stage with float targets the view's target is then 8-bit sRGB, single-sample and has no depth or stencil, which keeps
     * the pixels (within the canvas's 8 bits) and skips the multisampled half-float buffer, its resolve and its depth. Light above 1.0 does not pass
     * it: no bloom. On a stage without float targets nothing changes, and the scene draws straight into its view's target there.
     */
    resample?: true;
    /**
     * The most buffer px per CSS px the scene draws its own picture at, in side targets it sizes from `ctx.pixelRatio()`: `maxRatio` capped at
     * the device's own ratio. The view's target stays at the stage's ratio, and the scene resamples its picture into it. For a scene that draws
     * an older canvas's buffer at that canvas's ratio (a heavy scroll-driven section: 2). Left out, `ctx.pixelRatio()` is the stage's ratio.
     * It acts only through side targets: a scene that draws straight into its view's target (such a scene on a stage without
     * float targets) draws at the stage's ratio whatever it declares.
     */
    maxRatio?: number;
    /**
     * Opt-in: less grain on what is far from the camera (a landscape behind a window keeps its haze clean while the room keeps its grain). The
     * view's target then keeps its resolved depth as a texture (it replaces the resolve's own depth, so no extra memory) and the finishing pass
     * classifies each pixel by it: the far share is averaged over the 3 x 3 pixels around it, so a thin near edge over the distance (a leaf,
     * a window bar) gets no hard halo. Only the grain's amount changes, never the colour. The resolve then carries no stencil: a scene that
     * reads its view target's stencil after the draw leaves this out. A view with no usable depth (a `resample` view on a float stage, a camera
     * that is not perspective, a hand-off owning the view) keeps its full grain. Left out, nothing changes.
     */
    grainDepth?: GrainDepth;
    /**
     * Where the scene holds a light, as fractions of its view's box (`x` from the left, `y` from the top). The gate's `hdr-headroom` expects the view's
     * target to hold a value above 1.0 at each one, read at the end of each beat the light is lit in (`beats`: beat ids; left out, every beat). A scene with no light leaves it out.
     */
    lights?: {
        x: number;
        y: number;
        beats?: string[];
    }[];
    create(ctx: StageContext): SceneInstance | Promise<SceneInstance>;
};
/** One side of a hand-off: a live scene, a still, or page content above the canvas. */
export type Side = {
    kind: "scene";
    scene: SceneInstance;
} | {
    kind: "still";
    texture: THREE.Texture;
} | {
    kind: "page";
    el: HTMLElement;
};
export type HandoffDef = {
    id: string;
    dur: number;
    create(ctx: StageContext): {
        render(io: {
            A: THREE.Texture | null;
            B: THREE.Texture | null;
            p: number;
            out: Target;
            a: Side;
            b: Side;
            box: Box;
            t: number;
        }): void;
        page?(p: number, a: Side, b: Side): void;
    };
};
/** A running hand-off. `p` is 0 at the first side and 1 at the second, in both directions. */
export type HandoffRun = {
    readonly p: number;
    /** A press during the run speeds it up and queues one step, however many presses come. Idle, it steps at once. */
    press(): void;
    /** Plays the hand-off reversed at 0.55 of its length. */
    back(): void;
    /** Presses waiting for the run to end: 0 or 1. */
    readonly queued: number;
};
