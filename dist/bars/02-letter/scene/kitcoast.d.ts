import type * as T from "three";
import { type KitCoastSurface } from "./surfaces.js";
import { type Coast } from "./coast.js";
/** Where the coast's packs live, under bars/02-letter. */
export declare const KIT_COAST_DIR = "models/coast/";
export declare const KIT_COAST_FILES: {
    readonly cottage: "coast_cottage.glb";
    readonly bank: "coast_bank.glb";
    readonly trees: "trees/coast_trees.glb";
};
/** The coast's scale: units per metre (models/coast/SIZES.md: the door, 4.6 units, is 2.0 m). */
export declare const COAST_UPM = 2.3;
export type KitCoastAssets = {
    cottage: T.Object3D;
    bank: T.Object3D;
    trees: T.Object3D;
    /** The slots' picture sets by file name (surfaces/<file>). */
    sets: Map<string, T.Texture>;
    /** The ground scan: colour, normal, roughness. */
    ground: {
        color: T.Texture;
        normal: T.Texture;
        rough: T.Texture;
    };
};
/** Loads the two packs, the trees (Draco: the gltf loader must carry a Draco loader) and every picture the coast's slots read. */
export declare function loadKitCoast(THREE: typeof T, gltf: {
    loadAsync(url: string): Promise<{
        scene: T.Object3D;
    }>;
}): Promise<KitCoastAssets>;
/** One coast slot's material: its set on the model's metre UVs (or the model's own colour), lit live; nothing baked, nothing wet. */
export declare function coastMaterial(THREE: typeof T, slot: string, s: KitCoastSurface, own: T.MeshStandardMaterial, a: Pick<KitCoastAssets, "sets" | "ground">): T.MeshStandardMaterial;
/**
 * The slots whose pictures are laid on in the world, not on the model's own texture coordinates: the
 * dressed stone of the plinth and the step, the quay's flags and the brook's stones. Their per-part unwrap stretched the picture
 * across some faces of a block (on the plinth, a fine horizontal stripe like corduroy) and gave each block its own scale. Laid on
 * from the three axes and blended by the face's direction, every face of every block takes the picture at its real size. The
 * rubble walls keep their unwrap (their stone beds must lie level along each face) and the slates theirs (courses up the slope).
 */
export declare const WORLD_MAPPED: ReadonlySet<string>;
/**
 * Where the trees stand (pure: a fixed seed, so every load places them the same). The code coast's trees stood 8.5 to 24.5 units off
 * the brook's middle from z -44 to -70; the kit's card copies stand in the same band, with these rules: a crown's edge stays back of the
 * waterline (no trunk in the water and no crown over the boat's path); no crown reaches the cottage or its quay (so none hides its walls
 * or its door, which faces the sea, away from every tree); no tree stands in front of the outlet's head wall; and trunks keep apart by
 * most of their two crowns. A crown's shade may fall across the brook (trees' shadows on the bank
 * and the water; the blocky shade on the boat that once kept them off is now soft, cardDepth). `pieces`: each piece's crown half width
 * and top, in units at k = 1. `near`: within NEAR of the brook's middle, where the camera passes close, so the copy keeps its shoots
 * and twigs.
 */
export declare const TREE_RULES: {
    readonly n: 30;
    readonly seed: 23;
    readonly tries: 6000;
    readonly z: readonly [-69.5, -43.5];
    readonly off: readonly [6, 30];
    readonly waterline: 2.6;
    readonly k: readonly [0.92, 1.08];
    readonly near: 13;
    readonly houseGap: 1.5;
};
export type TreeSpot = {
    piece: number;
    x: number;
    y: number;
    z: number;
    yaw: number;
    k: number;
    near: boolean;
};
/** The cottage and its quay in plan (coast units): the kit's measured bounds (models/coast/SIZES.md), with its eaves. */
export declare const HOUSE_PLAN: {
    readonly x0: number;
    readonly x1: number;
    readonly z0: -82.7;
    readonly z1: number;
};
export type TreePiece = {
    half: number;
    top: number;
};
export declare function placeTrees(pieces: readonly TreePiece[], groundAt?: (x: number, z: number) => number): TreeSpot[];
/**
 * What the take's camera makes of one tree copy (pure): whether any of it is ever in frame from TREE_VIEW.from to TREE_VIEW.to (its
 * crown's bounding sphere against the camera's frustum, every TREE_VIEW.step seconds; while the brook mirrors, BROOK_HELD, its image
 * turned over in the water counts too), and how close the camera's eye comes to its trunk while it is in frame. The page's box is
 * 16 by 10 (index.html .ph), so the camera's aspect is 1.6; the frustum is taken a little wider (TREE_VIEW.aspect), with margin.
 */
export declare const TREE_VIEW: {
    readonly from: 23.5;
    readonly to: 46;
    readonly step: 0.05;
    readonly aspect: 1.7;
    readonly near: 13;
};
export type TreeSight = {
    seen: boolean;
    nearest: number;
};
export declare function treeSight(s: TreeSpot, p: TreePiece): TreeSight;
/** The card material's two rules (models/coast/trees/README.md, "How the page must draw the cards"): no flipped back-face normal, and
 * the leaf picture sampled with the renderer's full anisotropy. The alpha cut stays (the loader's alphaTest 0.5). */
export declare function cardMaterial(THREE: typeof T, m: T.MeshStandardMaterial, aniso: number): void;
/**
 * A card copy's shadow caster. The leaves' holes are finer than a shadow texel, so a crown cast with the cards' own cut came out as a
 * blocky pattern (on the boat most of all). The caster reads the leaf picture CARD_SHADOW.bias mip levels coarser and cuts it at
 * CARD_SHADOW.cut, so a crown casts clumps of shade with gaps between them, as a real crown's shade has. three's shadow pass sets this
 * material's map and alpha cut from the card's own (WebGLShadowMap getDepthMaterial), so the shader does its own cut.
 */
export declare const CARD_SHADOW: {
    readonly bias: 2.5;
    readonly cut: 0.3;
};
export declare function cardDepth(THREE: typeof T): T.MeshDepthMaterial;
/**
 * The coast's height map: in plan, the highest surface over each cell of HEIGHT_AREA, from the land (groundAt) and every triangle given
 * (the packs; world positions, three per triangle). Pure. The kit surfaces read it to find how much sky each point sees (SKY_GLSL).
 */
export declare const HEIGHT_AREA: {
    readonly x: readonly [-14, 18];
    readonly z: readonly [-85, -40.5];
    readonly cell: 0.07;
};
export type HeightMap = {
    x0: number;
    z0: number;
    cell: number;
    nx: number;
    nz: number;
    h: Float32Array;
};
export declare function heightMap(tris: readonly Float32Array[], groundAt?: (x: number, z: number) => number): HeightMap;
/** The wet line where the stone meets the water: darker and glossier from the sea's rest level up a little way (the swell's reach),
 * with a band of weed at the waterline itself, its top edge broken. In units over SEA_Y. */
export declare const WET_LINE: {
    readonly top: 0.16;
    readonly fade: 0.08;
    readonly weed: readonly [-0.06, 0.06];
    readonly dark: 0.42;
    readonly weedCol: readonly [0.028, 0.036, 0.016];
    readonly rough: 0.3;
};
export type SkyMap = {
    tex: T.Texture;
    rect: T.Vector4;
};
/** The height map as a texture the shaders read (half floats, linear). */
export declare function skyMap(THREE: typeof T, m: HeightMap): SkyMap;
/**
 * The light a surface in shade still gets (the cottage's side wall went black as the sun moved off it, and
 * its pale mortar alone showed). Real shade is lit twice over: by the sun's light thrown back off the lit ground and walls round it,
 * and by the open sky. The code coast's hemisphere light gives the sky's share weakly and none of the bounce, so a face out of the sun
 * fell to about a fiftieth of the lit face. `bounce`: the share of the sun's light (on level ground) that comes back off the ground and
 * the lit walls to a face looking down or sideways (ground and stone of albedo about 0.2 to 0.3). `sky`: how much more of the hemisphere's sky light a
 * face looking up or sideways gets. Both scale with the sky the point sees (kcSky) by `occl`, so the contact shade stays.
 */
export declare const KIT_FILL: {
    readonly bounce: 0.3;
    readonly sky: 0.9;
    readonly occl: 0.6;
};
/** The fill's two colours, set each frame from the coast's sun and hemisphere light (kitcoast.ts makeKitCoast update). */
export type CoastFill = {
    uKcFillB: {
        value: T.Color;
    };
    uKcFillS: {
        value: T.Color;
    };
};
/**
 * Gives a kit coast surface its contact: the sky it sees (kcSky) scales its sky light, and with `wet` its stone darkens and shines
 * at the waterline under a band of weed; and its fill in shade (KIT_FILL). Chains onto the material's own shader changes.
 */
export declare function finishCoast(THREE: typeof T, m: T.MeshStandardMaterial, sky: SkyMap, wet: boolean, fill: CoastFill): void;
/** The shore under the look: the beach's waterline wanders (the code's ran straight along x, and the sea cut the sand in a ruled line
 * beside the cottage). Only where the land turns into beach (coast.ts ground's shore share), so the brook's banks keep their shape. */
export declare function shoreGround(x: number, z: number): number;
/** The bank pack's turf tops and the parts no blade grows through (stones, the eroded soil), on a grid in plan. */
export type BankGrid = {
    x0: number;
    z0: number;
    cell: number;
    nx: number;
    nz: number;
    top: Float32Array;
    block: Uint8Array;
};
export declare const BLADE_AREA: {
    readonly x: readonly [number, number];
    readonly z: readonly [-69.8, -42.2];
};
/** Rasterizes triangles (world positions, three per triangle) into the grid: each cell centre inside a triangle takes its height. */
export declare function rasterBank(turf: readonly Float32Array[], block: readonly Float32Array[], cell?: number): BankGrid;
/**
 * Where the tufts stand (pure, a fixed seed). Grass: from the waterline back, densest and tallest at the water's edge and thinning to
 * none about 9 units (4 m) off the brook's middle, the camera's path. Rushes: a narrow band at the edge, standing in the shallows. No
 * tuft on a stone or on bare soil; a tuft on the bank pack's turf stands on the turf, elsewhere on the height field. Per tuft: x, y, z, yaw,
 * height and width scale.
 */
export declare const BLADE_RULES: {
    readonly seed: 7;
    readonly grass: {
        readonly n: 7000;
        readonly tries: 90000;
        readonly off: readonly [2.45, 9];
        readonly fall: 2.2;
        readonly h: readonly [0.16, 0.36];
        readonly edgeBoost: 0.5;
        readonly thin: {
            readonly from: 5;
            readonly keep: 0.6;
        };
    };
    readonly rush: {
        readonly n: 90;
        readonly tries: 20000;
        readonly off: readonly [2.35, 3.2];
        readonly h: readonly [0.8, 1.6];
        readonly deep: 0.08;
    };
};
/** `keepFar`: the share of grass kept beyond thin.from (1 places it as before the cut). */
export declare function placeBlades(kind: "grass" | "rush", grid: BankGrid | null, groundAt?: (x: number, z: number) => number, keepFar?: number): Float32Array;
/**
 * One tuft: `blades` thin curved blades from one root, each `segs` segments, tapering to a point, its tip leaning out and drooping by
 * `bend`. Unit height (the instance scales it). Vertex colours from `base` to `tip` (linear). Normals lean toward up, so a blade reads
 * as part of a lit sward and not as a ribbon edge-on to the sun.
 */
export declare function tuftGeometry(THREE: typeof T, o: {
    blades: number;
    segs: number;
    width: number;
    bend: number;
    spread: number;
    base: readonly [number, number, number];
    tip: readonly [number, number, number];
    seed: number;
}): T.BufferGeometry;
export declare const GRASS_TUFT: {
    readonly blades: 8;
    readonly segs: 3;
    readonly width: 0.06;
    readonly bend: 0.38;
    readonly spread: 0.12;
    readonly base: readonly [0.03, 0.045, 0.012];
    readonly tip: readonly [0.15, 0.19, 0.06];
    readonly seed: 3;
};
export declare const RUSH_TUFT: {
    readonly blades: 9;
    readonly segs: 4;
    readonly width: 0.022;
    readonly bend: 0.12;
    readonly spread: 0.05;
    readonly base: readonly [0.035, 0.05, 0.022];
    readonly tip: readonly [0.11, 0.13, 0.05];
    readonly seed: 5;
};
/**
 * The triangle cut: the grass's tuft by how far it stands off the brook's middle, the camera's path from 24 to 31 s. Within
 * 3.5 units (1.5 m) the full tuft; to 5 units the same blades with two segments; beyond, five wider blades with two.
 */
export declare const GRASS_TIERS: readonly [{
    readonly to: 3.5;
    readonly tuft: {
        readonly blades: 8;
        readonly segs: 3;
        readonly width: 0.06;
        readonly bend: 0.38;
        readonly spread: 0.12;
        readonly base: readonly [0.03, 0.045, 0.012];
        readonly tip: readonly [0.15, 0.19, 0.06];
        readonly seed: 3;
    };
}, {
    readonly to: 5;
    readonly tuft: {
        readonly segs: 2;
        readonly blades: 8;
        readonly width: 0.06;
        readonly bend: 0.38;
        readonly spread: 0.12;
        readonly base: readonly [0.03, 0.045, 0.012];
        readonly tip: readonly [0.15, 0.19, 0.06];
        readonly seed: 3;
    };
}, {
    readonly to: number;
    readonly tuft: {
        readonly blades: 5;
        readonly segs: 2;
        readonly width: 0.075;
        readonly bend: 0.38;
        readonly spread: 0.12;
        readonly base: readonly [0.03, 0.045, 0.012];
        readonly tip: readonly [0.15, 0.19, 0.06];
        readonly seed: 3;
    };
}];
/** The kit panes' evening glow: the code's glass glow (its porch lamps' share, 0 at midday, 0.6 at the golden hour, 2.4 at dusk) less
 * `from`, times `k`, so the panes are dark by day and as bright as the code's at dusk. */
export declare const GLASS_GLOW: {
    readonly from: 0.6;
    readonly k: number;
};
/**
 * The letter on the coast under the look (it was a flat grey card in shade, a glowing white one in the sun
 * and pale and see-through in between). One paper, lit by the coast's own sun and sky in every shot: a little less white than the
 * code's sheet (`albedo`, a fine writing paper is about 0.8), the fill in shade the kit surfaces get (KIT_FILL), and the sun's light
 * that comes through a thin sheet to its far side (`through`, a share of what its lit side gets; the sun's shadow stops it).
 */
export declare const PAPER: {
    readonly albedo: 0.85;
    readonly through: 0.22;
    readonly contact: {
        readonly dark: 0.6;
        readonly reach: 0.18;
    };
};
/** `pre`: the brook's mirror pass (coastlook.ts brookMirror), which the side's render calls before it draws the coast; it returns
 * whether it drew. */
export type KitCoast = {
    group: T.Group;
    counts: Record<string, number>;
    update(t: number, time: number): void;
    pre(r: T.WebGLRenderer, w: number, h: number): boolean;
};
/** The coast's grade under a look (look.ts `coastGrade`), in linear light: gain, contrast round a pivot, saturation, cool shadows. */
export type CoastGrade = {
    gain: readonly [number, number, number];
    pivot: number;
    contrast: number;
    sat: number;
    cool: readonly [number, number, number];
    fade: readonly [number, number];
};
/** How much of the grade a road time t gets: all of it to fade[0], none from fade[1] (the sunset frames keep their own light). */
export declare const gradeShare: (g: CoastGrade, t: number) => number;
/**
 * Grades every surface of the coast's scene (its sky dome too) at the end of its shader, by a share the take's clock sets. At share 0 a
 * surface draws exactly as before. The gap under the door (NoBlending, alpha 0) is left alone.
 */
export declare function gradeCoast(THREE: typeof T, scene: T.Scene, g: CoastGrade): {
    uKcK: {
        value: number;
    };
};
/**
 * Puts the kit coast in the code coast's place: its cottage, quay, trees and the outlet's bank face hidden, the packs, the trees and the
 * blades added, the ground's material swapped. `aniso`: the renderer's largest anisotropy (the cards' leaf picture). `sun`: the
 * direction to the coast's first sun (look.ts `coast`), which the trees keep their shade off the brook from. `grade`: the look's grade
 * for the coast, faded out by the take's clock (gradeCoast). `real`: `?look=real`, with the letter's size at road time t: one water and a
 * clouded sky (realcoast.ts) in place of the brook, the sea and their mirrors.
 */
export declare function makeKitCoast(THREE: typeof T, coast: Coast, a: KitCoastAssets, aniso: number, grade?: CoastGrade, real?: {
    size(t: number): number;
}): KitCoast;
/**
 * The sea under the look: its surface broken by longer and finer ripples as well as the code's, so the sun's path breaks into many
 * glints and more of the warm sky shows in the tilted faces; its body a little lighter. The code's sea body is replaced by text, so
 * a change there fails loudly here.
 */
export declare const SEA_BODY: {
    readonly code: "col=vec3(.02,.05,.06);h=k*.006*w;r=.12;";
    readonly look: "float w2=fbm(vec3(p.xz*.8+uTime*vec2(.05,-.2),uTime*.25));float w3=fbm(vec3(p.xz*7.-uTime*vec2(.2,.8),uTime*.8));col=vec3(.06,.085,.09);h=k*(.012*w+.006*w3)+.035*w2;r=.1;";
    readonly env: 1;
    readonly fresnel: 0.02;
    readonly sky: 0.75;
};
/**
 * The quay in the sea (once the camera is out on it, past BROOK_HELD): its Quay and Step pieces drawn again, turned over in the sea's
 * rest level, unlit (their colour pictures tinted by the low sky's colour, the haze's, times QUAY_MIRROR.k, so the image darkens with
 * the day as the quay does), laid over the sea at QUAY_MIRROR.share only where its surface stands in front
 * (and only what stood over the water: what lies under it would turn over into the air). Without it the quay's coping met the water in
 * a cut line, and the house read as floating on it. Only the quay: every surface behind the sea's adds its light, so the whole cottage
 * turned over came out as a pale ghost of every wall at once. The swell does not move it.
 */
export declare const QUAY_MIRROR: {
    readonly k: 0.9;
    readonly share: 0.35;
    readonly plan: {
        readonly x: readonly [0.4, 15.6];
        readonly z: readonly [-82.6, -73.1];
    };
};
/**
 * The letter's mirror on the open sea (from BROOK_HELD until it climbs out at 35.95 s; the brook mirrors it itself before that): each of
 * its meshes drawn again, turned over in the sea's surface under it, faint, and only where the sea's surface stands in front of it (so
 * the quay and the letter hide it). And rings spreading from where it sits in the water.
 */
export declare const MIRROR: {
    readonly from: 31.8;
    readonly to: 35.95;
    readonly color: 13156528;
    readonly share: 0.3;
    readonly lift: readonly [0.01, 0.06];
    readonly ring: {
        readonly size: 2.6;
        readonly speed: 0.32;
        readonly alpha: 0.06;
    };
};
/** How much of the letter's mirror shows when its keel stands `rise` units over the water under it: all of it afloat, none once it is
 * lifted out (as it climbed the step at 35.5 s its image hung under it with a gap, and it read as hovering). The rings
 * go with it. */
export declare const mirrorShare: (rise: number) => number;
