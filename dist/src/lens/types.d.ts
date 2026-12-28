import type * as THREE from "three";
import type { Target, Vec3 } from "../types.js";
/**
 * A light that shafts through the air, and how thick the air is. The lens reads the light's shadow map as the scene's own drawing left it: draw the
 * place first, with `renderer.shadowMap.enabled` and the light's `castShadow` on. The light's `shadow.camera` must hold all the air the frame shows
 * out to `far`: air outside it counts as lit. Add the light's `target` to the scene, or update its world matrix yourself: three.js
 * does not, and aims the light at the origin.
 */
export type LensAir = {
    /**
     * The light. Its shadow map says where it reaches: any `shadowMap.type` but `VSMShadowMap`, whose map holds other numbers (the lens warns once). With
     * no map yet, no air is drawn.
     */
    light: THREE.DirectionalLight;
    /** The scattered light's colour and strength, per unit of air. */
    col: Vec3;
    /** The ground's height: the air is thickest from here down. */
    ground: number;
    /** How fast the air thins with height, world units: above 0. A larger value thins it more slowly. */
    fall: number;
    /** How far along each ray the light is gathered, world units. It is always 22 steps (11 with `Shot.light`), longer farther out, so a thin shaft far away needs a small `far`. */
    far: number;
    /** How strongly the air scatters forward: 0 even, toward 1 (but less than 1) only near the light. */
    g: number;
};
/** What one draw of the lens needs. A function of the scene's clock, as the scene is: the lens keeps nothing from an earlier frame. */
export type Shot = {
    /** The scene's time now, seconds, on the clock `LensOptions.at` reads. */
    t: number;
    /**
     * The camera the layers were drawn with. Any other kind than perspective throws. Its `zoom` is followed; a `setViewOffset` or a `filmOffset` is not:
     * the motion blur, the light shafts and the contact darkening are then drawn in the wrong place.
     */
    camera: THREE.PerspectiveCamera;
    /**
     * The object the shot is about: what is in focus, and the one moving object the shutter follows, with every mesh in it. Its centre is its own
     * origin. Its shape is read from the meshes' `position` points alone: the places of an `InstancedMesh`'s copies, a skinned pose and morph targets
     * are not counted, so what they move outside those points is not followed.
     *
     * While the shutter is open and the camera or the subject moves, every one of those points is read on the processor in each draw, so the cost grows
     * with their number. For a heavy model give a stand-in: a plain mesh, such as a box, of the model's size and origin, posed as the model is. Leave it
     * visible, and do not add it to the scene.
     */
    subject: THREE.Object3D;
    /** What is sharp: a point in the world, or a distance along the camera's axis. Left out, the subject. */
    focus?: {
        at: Vec3;
    } | {
        distance: number;
    };
    /** The focus distance as a share of the distance to what is in focus: 1 (the default) on it, more behind it, less in front of it. */
    offset?: number;
    /** The blur disc's radius for a point infinitely far, as a share of the frame's height. 0 (the default) is off. */
    aperture?: number;
    /** How long the shutter is open, seconds. 0 (the default) is off, and so is a lens with no `LensOptions.at`. */
    shutter?: number;
    /** Light shafts. Left out is off. */
    air?: LensAir;
    /**
     * Darkening where surfaces nearly touch: its reach in world units, and its strength, 0 to 1 (default 0.8). Left out or 0 is off. It reads only what
     * the frame shows, so a thing out of the frame or behind another darkens nothing, and a wall seen nearly edge-on little. It fades out from 40
     * to 90 times its reach away. Light above 0.9 is darkened less, and above 2 not at all.
     */
    contact?: {
        reach: number;
        strength?: number;
    };
    /**
     * The strength of the warm glow round bright lights: 1 (the default) is a faint one, 0 is off. Only light above 1.1 glows, more the brighter it is, up
     * to 30. It reaches 2% of the frame's height, whatever the light's size, and comes on top of the finishing pass's bloom.
     */
    halation?: number;
    /**
     * The strength of the frame edges' softness and fringing: 1 (the default) is slight, 0 is off. Both grow from the middle of the frame, which they leave
     * alone, to its corners. The softness is counted in pixels, so a larger picture shows it less; the fringing is a share of the frame. Keep small
     * writing away from the corners, or turn this off.
     */
    edges?: number;
    /** The subject is blurred on purpose. */
    soft?: boolean;
    /**
     * About half the samples in each effect, for a slow device: pass the scene's `s.slow`. The blur, the shafts and the darkening come out grainier,
     * and hard edges in them show fine teeth; the halation and the edges stay the same. A change of level builds no program.
     */
    light?: boolean;
    /**
     * Joins several layers into one picture: write light into `plate`'s colour and the distance along the camera's axis into its alpha, never 0. `layer` gives a
     * layer drawn before this draw, by name. Left out, the plate is the layer "main". It also runs where the lens draws no effects (`Lens.supported`): the
     * plate then has 8 bits, its alpha cannot hold the distance, and only its colour is used.
     */
    join?: (plate: Target, layer: (name: string) => Target) => void;
};
export type LensOptions = {
    /**
     * The camera and the subject at any time, for the shutter. Give it objects of its own (a second camera, a second group): posing the shot's own
     * would leave them half a shutter away from the picture. Left out, nothing has motion blur.
     *
     * `now` is the picture's own time. A scene that cuts between cameras answers with the camera of `now`'s shot, moved on to `t`: with `t`'s own, a
     * picture beside a cut is smeared from one camera to the other.
     */
    at?: (t: number, now: number) => {
        camera: THREE.PerspectiveCamera;
        subject: THREE.Object3D;
    };
    /** The last time `at` may be asked for. The first is 0. */
    end?: number;
    /** The share of its own motion blur the subject keeps, 0 to 1 (default 1). Less keeps fine writing on it from doubling. */
    ownBlur?: number;
    /**
     * Extra light in the air. `glsl` defines `vec3 airGlow(vec3 p)`, the light per unit of length at world point `p`, and declares its own uniforms, whose
     * values are in `uniforms` and may change each frame. It is added along the shafts' steps, so only while the shot has `air` whose light has a shadow
     * map. Shadows do not stop it, and anything smaller than a step (see `LensAir.far`) comes out grainy. Its names must not be the lens's: start them
     * with something of your own. The lens's own code for the air follows in the same shader, so a `#define` reaches that too: `#undef` it at the end.
     */
    airGlow?: {
        glsl: string;
        uniforms: Record<string, THREE.IUniform>;
    };
};
export type Lens = {
    /** Where a scene draws a place: a target with colour and a readable depth, `w` by `h`. Ask for it at the size of `draw`'s `out`, each frame. */
    layer(name: string, w: number, h: number): Target;
    /**
     * Runs the effects on what the layers hold and writes `out`, opaque. With an `out` that is not `supported` it writes the picture with no effects. A
     * scene that declares `resample` gives it the side target it resamples (`ctx.target`), not its view's.
     */
    draw(out: Target, shot: Shot): void;
    /**
     * False when `target` holds no light above 1: on a device whose stage has no float targets, and for the view of a scene that declares `resample`
     * (its side target holds it). A scene need not ask before it draws: it may ask to leave out work that only the effects show, such as a shadow map for `air`.
     */
    supported(target: Target): boolean;
    /** Builds every program, into a small target nobody sees. */
    warm(): void;
    /** Frees the lens's materials and programs. The stage frees its targets, as it does every `ctx.target`. */
    dispose(): void;
};
/** What one draw of a lens tells the stage, for the gate. A draw with no effects (`Lens.supported`) tells it nothing. */
export type LensReport = {
    /** The blur disc's radius at the subject's centre, as a share of the frame's height. */
    blur: number;
    /** The subject is visible and its centre is in the frame. */
    inFrame: boolean;
    /** The shot blurs its subject on purpose. */
    soft: boolean;
    level: "full" | "light";
};
