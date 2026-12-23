import type * as T from "three";
import type { Set3 } from "./set.js";
/**
 * The sky under the look. `zenith`: how fast the gradient climbs from the horizon's colour to the zenith's (per unit of the view's
 * sine of elevation). `haze`: how much of the haze's colour the sky takes at the horizon (`hazeK`) and how fast that thins upward.
 * `below`: the band under the horizon that blends into the haze (the far sea and land, fogged). `mie`: the light scattered round the
 * sun (two lobes, share and sharpness), most of it low down in the haze. `sun`: the disc's angular radius (radians), its rim's
 * softness and limb darkening (as shares of the radius), and its halo: two lobes, share and width in radii.
 */
export declare const KIT_SKY: {
    readonly zenith: 5;
    readonly haze: 14;
    readonly hazeK: 0.55;
    readonly below: 0.04;
    readonly mie: readonly [0.012, 8, 0.03, 64];
    readonly sun: {
        readonly r: 0.0145;
        readonly soft: 0.14;
        readonly limb: 0.4;
        readonly halo: readonly [0.22, 0.7, 0.035, 5];
    };
};
/** How far up the sky's gradient a view at elevation sine e is: 0 at (and under) the horizon, toward 1 at the zenith. The shader's rule. */
export declare const skyShare: (e: number) => number;
/** How much of the haze's colour the sky takes at elevation sine e: hazeK at the horizon, thinning upward. The shader's rule. */
export declare const hazeShare: (e: number) => number;
export type KitSky = {
    /** Each frame, after the code coast's: the dome to the camera, the sun's colour and strength from the code's disc (its material's
     * colour, 0 when it hides it under the horizon), and the code's disc hidden. */
    update(camera: T.Object3D, disc: T.Mesh): void;
    /** The sun's disc and halo off (the brook's mirror pass: the water's own glint draws the sun on it). */
    sun(on: boolean): void;
    material: T.ShaderMaterial;
};
/** Puts the look's sky on the code's dome, sharing its colours (the day's, set by coast.ts at()). `haze`: the coast's fog colour. */
export declare function kitSky(THREE: typeof T, dome: T.Mesh, haze: T.Color): KitSky;
/**
 * The brook under the look. `mirror`: the mirror picture's size (a share of the frame), how far the ripples' tilt shifts it (a share
 * of the picture per unit of tilt) and how far it smears up and down where the water is broken. `clear`: how fast the water dims its
 * bed, per unit of the path through it (red, green, blue): clearer where the silt has settled, murkier by the outlet. `body`: the
 * water's own colour where it is deep (a peaty brown-green). `flow`: the flow's speed (units a second) by the outlet, along the
 * brook, and at the mouth, quickening over `quicken` (z, from slow to fast). `deep`: where the brook's reflection dims to the sea's
 * (z, from all of it to the code's own, toward the mouth). `ripple`: the finer ripples' scale (per unit) and height.
 */
export declare const KIT_BROOK: {
    readonly mirror: {
        readonly size: 0.75;
        readonly shift: 0.35;
        readonly smear: 0.01;
        readonly alias: 40;
    };
    readonly clear: {
        readonly settled: readonly [0.5, 0.7, 1.1];
        readonly murk: readonly [1.4, 1.7, 2.2];
    };
    readonly body: readonly [0.016, 0.02, 0.014];
    readonly flow: {
        readonly outlet: 2.4;
        readonly along: 0.7;
        readonly mouth: 2;
        readonly quicken: readonly [-60, -71];
    };
    readonly deep: readonly [-64, -74];
    readonly ripple: {
        readonly scale: 14;
        readonly height: 0.002;
    };
};
/** The flow's speed at z (units a second): fast out of the outlet (dz from it), slow along the brook, quick again toward the mouth. The shader's rule. */
export declare function brookSpeed(z: number, outletZ: number): number;
/**
 * The brook's changes as [the code's text, what takes its place] (coded.ts AQ_GLSL and codeMaterial; each must be there, or the
 * brook fails loudly: a change in the code's water would otherwise leave the look's silently off).
 */
export declare const BROOK_PATCH: readonly (readonly [string, string])[];
/** The shadow at the water from the sun (the coast's one shadowed light), read as three's lights read it. */
export declare const BROOK_SHADOW: readonly ["#include <shadowmap_pars_fragment>", "#include <shadowmap_pars_fragment>\nfloat kbShadow(){\n#if defined(USE_SHADOWMAP)&&NUM_DIR_LIGHT_SHADOWS>0\nDirectionalLightShadow ks=directionalLightShadows[0];return getShadow(directionalShadowMap[0],ks.shadowMapSize,ks.shadowIntensity,ks.shadowBias,ks.shadowRadius,vDirectionalShadowCoord[0]);\n#else\nreturn 1.;\n#endif\n}"];
/** The mirror pass's uniforms the brook reads: its picture, world to picture, and [tilt shift, smear, in the pass, on]. While the pass
 * draws, the brook draws nothing (it stays shown: hiding it there left one pixel of the next frame changed, after a seek through 30 s). */
export type BrookMirrorU = {
    uKbRefl: {
        value: T.Texture | null;
    };
    uKbReflM: {
        value: T.Matrix4;
    };
    uKbReflK: {
        value: T.Vector4;
    };
};
export declare function brookMirrorUniforms(THREE: typeof T): BrookMirrorU;
/** Puts the look's brook on the code's water material (chained onto its own shader changes). `height`: the coast's height map. */
export declare function brookUnderLook(m: T.MeshStandardMaterial, height: {
    tex: T.Texture;
    rect: T.Vector4;
}, mirror: BrookMirrorU): void;
/** Gives a mirror's target the buffers of the target the frame draws into: its sample count, and a stencil beside the depth or none. */
export declare function matchFormat(rt: T.WebGLRenderTarget, frame: T.WebGLRenderTarget | null): void;
/**
 * The brook's mirror pass (as take.ts kitMirror for the lane): the coast drawn from the camera turned over in the water's rest level
 * (SEA_Y), cut at that level (an oblique near plane), at `size` of the frame, into a half-float picture the water reads. `hide`: what
 * the picture leaves out (the sea, the gap under the door; the brook itself draws nothing in it). `during(on)`: called with true before the pass and false
 * after (the grade and the sun's disc off in it: the water grades what it shows, and draws the sun's glint itself). Every value it sets
 * is put back. `level`: the height it mirrors at (`?look=real`: the water at the boat); left out, SEA_Y. Returns whether it drew.
 */
export declare function brookMirror(THREE: typeof T, s: Set3, u: BrookMirrorU, hide: readonly T.Object3D[], during: (on: boolean, r: T.WebGLRenderer) => void, level?: () => number): (r: T.WebGLRenderer, w: number, h: number, on: boolean) => boolean;
