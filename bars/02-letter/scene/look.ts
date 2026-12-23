// A look test (spike, not a round): three switchable looks of the dawn town, behind ?look=L1|L2|L3 (page.ts). With no ?look nothing
// here runs and the take is drawn as before. Each look is light and lens only: the same geometry, camera and clock.
// L1 "overcast, done properly": a soft key from the sky's bright side with real shadows, deep sky occlusion, height haze, soft rain, a grade.
// L2 "blue hour with lamps": darker and bluer, some windows lit, the three wall lanterns lit and lighting the walls, the setts and the water.
// L3: the mix judged nearest the first room (look-report.md).
// kit: the kit proof (kitlane.ts): L1's light on the lane's end rebuilt through model-kit and paint-kit, with the page-side tells of
// that frame fixed here only: softer rain, broken and varied rain rings on the channel's water, and the boat in contact with it.
// Every patched surface reads one shared set of uniforms. uLkOn is 1 only while the dawn town draws (its scene's onBeforeRender), so a
// surface the town shares with another place (the letter's paper) draws there exactly as before.
import type * as T from "three";
import { COPE_Y, END_Z, LANE_X, OUTLET, PIPE } from "./route.js";
import type { SkyLook } from "./sky.js";
import { LAMP_GLSL } from "./night.js";

type V = [number, number, number];
/** The three lights, each on the code's lane and on the kit's (kit-...): the same light, two lanes. */
export type LightName = "sun" | "dusk" | "soft";
export type LookName = "L1" | "L2" | "L3" | "kit" | LightName | `kit-${LightName}` | "real";
export const isLook = (s: string | null | undefined): s is LookName => !!s && Object.prototype.hasOwnProperty.call(LOOKS, s);

export type LookParams = {
  /** The key: the direction to it (world), its colour and strength, and its shadow's softness (the existing map's radius). */
  key: { to: V; color: number; i: number; radius: number };
  /** The fill: hemisphere light (sky, ground, strength) and the environment's strength. */
  hemi: [number, number, number];
  env: number;
  /** The gutter water's own environment (it keeps its own light): scaled with the rest. */
  waterEnv: number;
  /** Sky occlusion: the power on each surface's own sky term (sAO), and a wall's foot [least, height over the street]. */
  ao: number;
  foot: [number, number];
  /** Haze: an even part and a ground part (per unit), the ground part's fall with height (units); its colour away from and toward the key. */
  haze: { even: number; ground: number; fall: number; col: V; sun: V; low: number };
  /** The visible sky: zenith, horizon (sRGB hex) and the glow toward the key. */
  sky: { zen: number; hor: number; glow: number };
  /** What the wet ground's film shows of the sky, on its own value (the film reads a fixed sky). */
  skyK: number;
  /** The grade, in linear light: gain (white balance and exposure), contrast round a pivot, saturation, how much warm hues lose, cool shadows. */
  grade: { gain: V; pivot: number; contrast: number; sat: number; warmCut: number; cool: V };
  /** The rain: drops, alpha, streak length (units), fall speed (units/s), colour as a share of the haze. `soft`: a streak's least
   * width in pixels (1 when left out): wider and fainter in step, so a drop reads as a blur, not a hairline. */
  rain: { n: number; alpha: number; len: number; speed: number; lift: number; soft?: number };
  /** The wall lanterns: light on surfaces, their glass's glow, their mirror on the wet ground, their glow in the haze. 0: unlit. */
  lamps: { i: number; glass: number; mirror: number; air: number };
  /** The share of the town's windows lit. */
  lit: number;
  /** The letter's own glow (its paper's emissive), as a share: it is set for the day, and stands out in a dark town. */
  paperGlow: number;
  /** The kit proof (kitlane.ts): the kit's lane end stands in for the code's, and the frame's page-side tells are fixed. */
  kit?: true;
  /** The kit lane's baked light under this look (kitlane.ts KitLight). Left out: the kit look's own. */
  kitLight?: { sky: number; skyColor: V; lantern: number; glass: number; window: number };
  /** The coast as the boat comes out of the culvert (coast.ts coastDay): this look's own light there, in place of the take's midday. */
  coast?: { sun: V; sunCol: number; sunI: number; zen: number; hor: number; glow: number; sky: number; hemiI: number; fog: number };
  /** The kit water's mirror: how far a ripple smears the lane's picture up and down (a share of the picture's height). Left out: 0.014. */
  smear?: number;
  /** The culvert's inside (past the lane's end wall): the daylight that comes in at its far opening, on the letter and the pipe. */
  culvert?: V;
  /** The kit coast (kitcoast.ts): the coast's cottage, quay, trees, banks and ground built through the kits, lit live by its sun. */
  kitCoast?: true;
  /** The kit coast's own grade (kitcoast.ts gradeCoast), so its morning sits beside the graded lane; faded out by the sunset. */
  coastGrade?: { gain: V; pivot: number; contrast: number; sat: number; cool: V; fade: [number, number] };
  /** `real`, the page with no ?look= (REAL below): its own sky, soft contact-hardened shadows, bounced light, muted surfaces and the light in the air. */
  real?: RealLight;
};

/** What `real` adds to a town's light (sky.ts, night.ts, lens.ts read the rest of it). */
export type RealLight = {
  sky: SkyLook;
  /** How much of each surface's own colour is kept (1: all), and how light the surfaces are. */
  mute: [number, number];
  /** Light thrown back by the lit walls across the street and by the lit ground: its colour (linear, before the surface's own). */
  bounce: V;
  /** The light's angular size (radians, half its width; wider than life, so the edges read soft) for the shadows' penumbra. */
  size: number;
  /** How much a wet, level surface shines back the light and the sky. */
  wet: number;
  /** The street lamps' light on surfaces and in the air (night only). */
  street: { on: V; air: V } | null;
  /** How much of the sky's light the letter takes against the rest (thin, pale paper, kept readable against a dark town), and how much of
   * the sun's or the moon's (held under white, so its writing and its folds stay). */
  paper: [number, number];
  /** The most a wet slate or a pane gives back of the sun or the moon itself (linear), and how fast that falls with distance (per unit): a far roof
   * is many small facets, so its glint is broken and dim, never a white patch. */
  glint: [number, number];
  /** The light scattered in the air toward the lens, how high the thick air reaches (units), and how forward it scatters. */
  air: { col: V; fall: number; far: number; g: number };
};

const LAMP_COL: V = [1.0, 0.56, 0.24];

const TESTED: Record<"L1" | "L2" | "L3", LookParams> = {
  L1: {
    key: { to: [-0.12, 0.75, -0.65], color: 0xfff1de, i: 3.0, radius: 7 },
    hemi: [0xc9d1dc, 0x2b2a27, 0.2],
    env: 0.3,
    waterEnv: 0.5,
    ao: 2.2,
    foot: [0.32, 0.34],
    haze: { even: 0.02, ground: 0.025, fall: 1.0, col: [0.25, 0.28, 0.315], sun: [0.42, 0.4, 0.37], low: 0.3 },
    sky: { zen: 0x7a8592, hor: 0x8f99a3, glow: 0x2a2620 },
    skyK: 0.7,
    grade: { gain: [1.25, 1.25, 1.25], pivot: 0.16, contrast: 1.22, sat: 0.9, warmCut: 0.45, cool: [0.9, 0.97, 1.1] },
    rain: { n: 1100, alpha: 0.5, len: 0.07, speed: 3.2, lift: 2.2 },
    lamps: { i: 0, glass: 0, mirror: 0, air: 0 },
    lit: 0,
    paperGlow: 0.5,
  },
  L2: {
    key: { to: [-0.12, 0.75, -0.65], color: 0xa9bde6, i: 0.15, radius: 9 },
    hemi: [0x6a7ba3, 0x15161a, 0.17],
    env: 0.14,
    waterEnv: 0.2,
    ao: 2.2,
    foot: [0.3, 0.34],
    haze: { even: 0.02, ground: 0.03, fall: 1.0, col: [0.032, 0.046, 0.08], sun: [0.06, 0.07, 0.1], low: 0.5 },
    sky: { zen: 0x1a2744, hor: 0x3c4b6c, glow: 0x161a26 },
    skyK: 0.22,
    grade: { gain: [1.2, 1.2, 1.2], pivot: 0.06, contrast: 1.15, sat: 0.95, warmCut: 0.15, cool: [0.88, 0.96, 1.12] },
    rain: { n: 1100, alpha: 0.5, len: 0.07, speed: 3.2, lift: 2.2 },
    lamps: { i: 0.15, glass: 6, mirror: 5, air: 0.0025 },
    lit: 0.22,
    paperGlow: 0.3,
  },
  L3: {
    key: { to: [-0.12, 0.75, -0.65], color: 0xc6d2ec, i: 1.1, radius: 8 },
    hemi: [0x7f8fb0, 0x18191c, 0.18],
    env: 0.17,
    waterEnv: 0.25,
    ao: 2.3,
    foot: [0.3, 0.34],
    haze: { even: 0.02, ground: 0.03, fall: 1.0, col: [0.06, 0.075, 0.11], sun: [0.13, 0.13, 0.15], low: 0.45 },
    sky: { zen: 0x2a3956, hor: 0x56657f, glow: 0x262422 },
    skyK: 0.35,
    grade: { gain: [1.2, 1.2, 1.2], pivot: 0.08, contrast: 1.2, sat: 0.9, warmCut: 0.3, cool: [0.88, 0.96, 1.12] },
    rain: { n: 1100, alpha: 0.5, len: 0.07, speed: 3.2, lift: 2.2 },
    lamps: { i: 0.13, glass: 5, mirror: 4, air: 0.002 },
    lit: 0.14,
    paperGlow: 0.5,
  },
};
// The kit proof: L1 exactly, but for the rain. In L1 the drops read as hard white hairlines against the dark walls: a real drop in a
// 1/50 s exposure is a faint grey blur a few pixels wide, so here each streak is at least 2.4 px wide (its alpha falls in step), fainter
// and less lifted over the haze.
// One motivated light. The key is the dawn sky's bright side, low behind the camera and to its right (the
// lane's open end): cool, soft, and weaker than L1's (an overcast key is about one and a half times its sky's fill, not four), so it
// rakes the end wall and the left front and leaves the right front in its own shadow. The wall lantern is lit (the bake's lantern
// layer, kitlane.ts), so the frame has a warm practical against the cool sky; the grade keeps warm hues (L1 pulled them to grey).
const KIT: LookParams = {
  ...TESTED.L1,
  key: { to: [0.62, 0.42, 0.66], color: 0xd2ddf0, i: 2.4, radius: 9 },
  sky: { zen: 0x76849a, hor: 0x9aa2a8, glow: 0x3a2e22 },
  haze: { ...TESTED.L1.haze, sun: [0.46, 0.42, 0.37] },
  grade: { ...TESTED.L1.grade, gain: [1.45, 1.42, 1.4], sat: 1.0, warmCut: 0.12 },
  rain: { n: 1400, alpha: 0.26, len: 0.06, speed: 3.2, lift: 1.0, soft: 2.4 },
  lamps: { i: 0, glass: 0, mirror: 2.5, air: 0.0016 },
  paperGlow: 0,
  kit: true,
};

// The lights. The room reads as real because one motivated light shapes it; each look here gives the lane's end one such light. Light only: the key, the fill, the haze,
// the grade, the lanterns and the windows. Each runs on the code's lane (its name) and on the kit's (kit-<name>).
// sun: a break in the cloud behind the camera, low down the lane's axis and a little to its right. It lights the end wall and the left
//   corner warm, and the right-hand row throws a slanting shadow over the floor and the wall's right side; the shade is the sky's, cool.
// dusk: the room's own recipe out of doors. A dim blue sky, the wall lantern the key, windows lit.
// soft: a bright overcast morning. A broad soft key from over the left-hand roofs, a strong fill, the wet ground mirroring a bright sky.
type Light = Pick<LookParams, "key" | "hemi" | "env" | "waterEnv" | "haze" | "sky" | "skyK" | "grade" | "lamps" | "lit" | "smear" | "coast" | "culvert"> & { kitLight: NonNullable<LookParams["kitLight"]> };
const LIGHTS: Record<LightName, Light> = {
  sun: {
    key: { to: [0.1, 0.62, 0.78], color: 0xffcf9a, i: 6, radius: 3 },
    hemi: [0xb9c6dc, 0x2b2a27, 0.3],
    env: 0.3,
    waterEnv: 0.5,
    haze: { even: 0.02, ground: 0.025, fall: 1.0, col: [0.24, 0.28, 0.34], sun: [0.62, 0.5, 0.36], low: 0.35 },
    sky: { zen: 0x6f7f98, hor: 0xa3a6a6, glow: 0x5a4028 },
    skyK: 0.7,
    grade: { gain: [1.55, 1.55, 1.55], pivot: 0.16, contrast: 1.2, sat: 1.05, warmCut: 0.0, cool: [0.9, 0.97, 1.1] },
    lamps: { i: 0, glass: 0, mirror: 0, air: 0 },
    lit: 0,
    smear: 0.05,
    // The same morning out of the culvert: a low warm sun from the side (from behind, the culvert's bank shaded the boat as it came
    // out, and paper in shade reads as a ghost on the water), under a clearing sky. The rain ends in the culvert.
    coast: { sun: [0.7, 0.74, 0.4], sunCol: 0xffd2a0, sunI: 3.6, zen: 0x4a7abf, hor: 0xc6d4e2, glow: 0x6a4a28, sky: 0xbcd0ee, hemiI: 0.85, fog: 0xc2d0de },
    culvert: [0.42, 0.5, 0.62],
    kitLight: { sky: 0.28, skyColor: [0.86, 0.97, 1.15], lantern: 0, glass: 0, window: 0 },
  },
  dusk: {
    key: { to: [-0.12, 0.75, -0.65], color: 0xa9bde6, i: 0.25, radius: 9 },
    hemi: [0x6a7ba3, 0x15161a, 0.26],
    env: 0.2,
    waterEnv: 0.25,
    haze: { even: 0.02, ground: 0.03, fall: 1.0, col: [0.04, 0.056, 0.095], sun: [0.07, 0.08, 0.11], low: 0.5 },
    sky: { zen: 0x1a2744, hor: 0x3c4b6c, glow: 0x161a26 },
    skyK: 0.28,
    grade: { gain: [2.0, 2.0, 2.0], pivot: 0.06, contrast: 1.15, sat: 1.0, warmCut: 0.0, cool: [0.88, 0.96, 1.12] },
    lamps: { i: 0.35, glass: 6, mirror: 6, air: 0.0025 },
    lit: 0.3,
    smear: 0.05,
    kitLight: { sky: 0.07, skyColor: [0.6, 0.78, 1.25], lantern: 40, glass: 8, window: 0.9 },
  },
  soft: {
    key: { to: [-0.5, 0.8, 0.35], color: 0xf4f0e8, i: 2.6, radius: 12 },
    hemi: [0xd3d9e2, 0x34322e, 0.4],
    env: 0.4,
    waterEnv: 0.7,
    haze: { even: 0.02, ground: 0.025, fall: 1.0, col: [0.36, 0.39, 0.43], sun: [0.5, 0.49, 0.46], low: 0.4 },
    sky: { zen: 0x97a1ad, hor: 0xb4bcc4, glow: 0x2a2620 },
    skyK: 1.0,
    grade: { gain: [2.7, 2.7, 2.7], pivot: 0.2, contrast: 1.15, sat: 1.0, warmCut: 0.1, cool: [0.94, 0.98, 1.06] },
    lamps: { i: 0, glass: 0, mirror: 0, air: 0 },
    lit: 0,
    smear: 0.05,
    kitLight: { sky: 0.45, skyColor: [0.95, 1.0, 1.05], lantern: 0, glass: 0, window: 0 },
  },
};
const onCode = (l: Light): LookParams => {
  const { kitLight: _k, ...light } = l;
  // The letter's own glow is set for the flat dawn: under a real key it burns out, so it keeps little of it.
  return { ...TESTED.L1, rain: KIT.rain, paperGlow: 0.15, ...light };
};
const onKit = (l: Light): LookParams => ({ ...KIT, ...l });

const NAMED: Record<Exclude<LookName, "real">, LookParams> = {
  ...TESTED,
  kit: KIT,
  sun: onCode(LIGHTS.sun),
  dusk: onCode(LIGHTS.dusk),
  soft: onCode(LIGHTS.soft),
  // The kit coast stands in for the code's under the sun break only.
  // Its grade (by eye, against the kit lane at 20 s): the coast's morning came out at over twice the lane's mean light and blue-grey,
  // so it is darkened, warmed and given the lane's contrast and cool shade, then faded out from 28 to 30 s, before the sunset.
  // The coast's morning had no direction, its sun high behind the camera's right shoulder, so nothing threw a
  // shadow the camera could see. Its sun is now low on the camera's left and a little behind (about 27 degrees up): the trees and the
  // cottage throw their shade forward across the banks, the west bank's face falls into shade, the cottage's gable and back are lit (a
  // sun ahead was tried: it left the cottage black; one further behind put the boat in the head wall's shade at 25 s, a grey ghost). The sky's fill is cut so the shade reads; the kit surfaces see
  // less of the sky where they meet the ground (kitcoast.ts kcSky).
  "kit-sun": {
    ...onKit(LIGHTS.sun),
    coast: { ...LIGHTS.sun.coast!, sun: [-0.78, 0.45, 0.36], sunCol: 0xffd6a6, sunI: 4.6, hemiI: 0.45 },
    kitCoast: true,
    coastGrade: { gain: [0.8, 0.74, 0.66], pivot: 0.1, contrast: 1.2, sat: 1.05, cool: [0.9, 0.97, 1.1], fade: [28, 30] },
  },
  "kit-dusk": onKit(LIGHTS.dusk),
  "kit-soft": onKit(LIGHTS.soft),
};
// kit-sun without its grade for the coast: `real`'s coast has colours of its own (realcoast.ts, coastlook.ts).
const { coastGrade: _sunOnly, ...SUN_BREAK } = NAMED["kit-sun"];
// `real` starts from kit-sun: the kit lane and the kit coast under the sun break. Its town's light is its own.
// Dawn: the sun is low (about 25 degrees up), to the camera's left and a hair behind it, under broken cloud. The walls and roof slopes that face
// it are lit; it rakes the gables toward us, so their stones stand out; the left-hand fronts are in the sky's cool shade.
// While the letter falls into the lane a cloud crosses the sun; when it clears (REAL_SUN) the light comes down the lane from behind us, as
// under kit-sun: from the left it would never reach the lane's floor.
const REAL_DAWN: LookParams = {
  ...SUN_BREAK,
  key: { to: [-0.88, 0.42, 0.2], color: 0xffb678, i: 11, radius: 3 },
  hemi: [0x7ea2e4, 0x2a2826, 0.34],
  env: 0.16,
  haze: { even: 0.008, ground: 0.03, fall: 1.7, col: [0.15, 0.19, 0.27], sun: [0.75, 0.5, 0.3], low: 0.3 },
  grade: { gain: [1.4, 1.36, 1.32], pivot: 0.17, contrast: 1.3, sat: 1.0, warmCut: 0.0, cool: [0.84, 0.95, 1.18] },
  skyK: 0.24,
  rain: { ...KIT.rain, n: 500, alpha: 0.1, soft: 2.6 },
  real: {
    sky: {
      zen: [0.07, 0.15, 0.34],
      hor: [0.3, 0.38, 0.49],
      warm: [0.95, 0.62, 0.36],
      to: [-0.86, 0.24, -0.4],
      glow: [0.6, 0.34, 0.14],
      clear: 0.5,
      scale: 1.5,
      lit: [1.2, 0.92, 0.7],
      shade: [0.12, 0.155, 0.235],
      rim: [1.8, 1.1, 0.55],
      moon: [0, 0, 0],
      moonR: 0,
      stars: 0,
    },
    mute: [0.6, 0.8],
    bounce: [0.2, 0.115, 0.055],
    size: 0.016,
    wet: 1,
    street: null,
    paper: [1.5, 0.5],
    glint: [1.2, 0.05],
    air: { col: [0.15, 0.092, 0.048], fall: 2.6, far: 14, g: 0.2 },
  },
};
/** The dawn town as it is seen from the air and the roof (to 15.8 s; REAL_DAWN is the lane's own light and takes over in the fall): a clear warm
 * side, a cool shade lit by the sky, mist lying in the streets, and air that cools and pales with distance. */
export const REAL_TOWN = {
  mute: [0.9, 0.86] as [number, number],
  bounce: [0.07, 0.052, 0.036] as V,
  hemi: 0.4,
  key: 14,
  sun: 0xffc78e,
  haze: { even: 0.009, ground: 0.06, fall: 0.6, col: [0.23, 0.31, 0.42] as V, sun: [0.5, 0.43, 0.36] as V },
  grade: { pivot: 0.24, contrast: 1.6, sat: 1.12 },
  air: [0.022, 0.017, 0.011] as V,
  /** Back to the lane's light between these times. */
  until: [15.7, 17.4],
} as const;
/** The two desks by lamplight: the colour the stage's own finishing pass gives them (`s.grade`), so it can be switched off there. By eye. It is all
 * there while the letter lies on a desk and gone by the times the letter has left the first room and before it is up in the second. */
export const REAL_DESK = {
  grade: { contrast: 1.1, saturation: 1.16, lift: 0.04, gain: 1.05 },
  out: [3.2, 5] as [number, number],
  back: [40.2, 42.6] as [number, number],
} as const;
/** The fall into the lane (15.8 to 17.7 s), while the sun is off the lane's floor. The sun is still on the walls' tops: its colour, and the height
 * (world y) its edge has reached at the two ends of the fall. The shops' lamps, [x, y, z], and their strength; the letter's share of the sky. */
export const REAL_FALL = {
  tops: [2.6, 1.5, 0.75] as V,
  edge: [-7.2, -5.6] as [number, number],
  lamps: [[-4.16, -8.42, -29.45], [-4.2, -8.1, -31.9], [-1.96, -8.05, -29.58]] as V[],
  lampK: 1.05,
  /** The shade's tint there (the grade's own is set for the sunlit lane, and turned the whole street blue). */
  cool: [0.97, 0.99, 1.04] as V,
  paper: 2.1,
} as const;
// Night: the moon ahead and to the right, over broken cloud. The walls that face it are lit cool and throw real shadows; the rest is near
// black but for the windows and the lamps down in the streets, whose light rises into the mist.
// The drawn moon stands a little nearer the frame's middle than its light comes from, so it is in the picture and still lights a side we see.
export const REAL_NIGHT: LookParams = {
  ...NAMED["kit-sun"],
  key: { to: [0.8, 0.5, -0.24], color: 0xa9bfe6, i: 3.6, radius: 3 },
  hemi: [0x6076a4, 0x262830, 0.36],
  env: 0.1,
  haze: { even: 0.01, ground: 0.04, fall: 1.9, col: [0.0105, 0.0145, 0.024], sun: [0.03, 0.036, 0.048], low: 0.6 },
  grade: { gain: [1.35, 1.35, 1.35], pivot: 0.05, contrast: 1.16, sat: 1.0, warmCut: 0.0, cool: [0.92, 0.98, 1.1] },
  lamps: { i: 0, glass: 0, mirror: 0, air: 0 },
  lit: 0.2,
  paperGlow: 0,
  culvert: [0, 0, 0],
  real: {
    sky: {
      zen: [0.0028, 0.0045, 0.0095],
      hor: [0.0115, 0.0155, 0.025],
      warm: [0.02, 0.0245, 0.034],
      to: [0.21, 0.215, -0.95],
      glow: [0.03, 0.036, 0.048],
      clear: 0.48,
      scale: 1.6,
      lit: [0.034, 0.041, 0.055],
      shade: [0.0045, 0.006, 0.0105],
      rim: [0.42, 0.46, 0.52],
      moon: [7, 7, 6.6],
      moonR: 0.0105,
      stars: 0.5,
    },
    mute: [0.42, 0.72],
    bounce: [0.03, 0.036, 0.048],
    size: 0.012,
    wet: 0.4,
    paper: [3.2, 2.4],
    street: { on: [0.62, 0.3, 0.105], air: [0.075, 0.036, 0.0125] },
    glint: [0.13, 0.05],
    air: { col: [0.011, 0.0135, 0.019], fall: 2.4, far: 18, g: 0.4 },
  },
};
/** The dawn sun of `real` over the take: its strength (a cloud crosses it as the letter falls into the lane) and which way it comes from. */
export const REAL_SUN = { out: [15.8, 16.4], back: [16.65, 17.7], lane: [0.1, 0.62, 0.78] as V } as const;
export const LOOKS: Record<LookName, LookParams> = { ...NAMED, real: REAL_DAWN };

/** The uniforms every patched surface shares. */
export type LookUniforms = ReturnType<typeof lookUniforms>;
export function lookUniforms(THREE: typeof T, p: LookParams, ground: number, lamps: readonly V[]) {
  const v3 = (a: V): T.Vector3 => new THREE.Vector3(...a);
  const g = p.grade;
  const to = new THREE.Vector3(...p.key.to).normalize();
  const L = Array.from({ length: 3 }, (_, i) => (lamps[i] ? new THREE.Vector4(...lamps[i], 2.2) : new THREE.Vector4(1e4, 1e4, 1e4, 0.001)));
  return {
    uLkOn: { value: 0 },
    uLkAO: { value: new THREE.Vector4(p.ao, p.foot[0], p.foot[1], ground) },
    uLkHaze: { value: new THREE.Vector4(p.haze.even, p.haze.ground, p.haze.fall, ground) },
    uLkHazeC: { value: v3(p.haze.col) },
    uLkHazeS: { value: v3(p.haze.sun) },
    uLkSun: { value: to },
    uLkGrade: { value: new THREE.Vector4(g.pivot, g.contrast, g.sat, g.warmCut) },
    uLkGain: { value: v3(g.gain) },
    uLkCool: { value: v3(g.cool) },
    uLkLamp: { value: L },
    uLkLampC: { value: v3(LAMP_COL) },
    uLkLampK: { value: new THREE.Vector4(p.lamps.i, p.lamps.glass, p.lamps.mirror, p.lamps.air) },
    uLkSkyK: { value: p.skyK },
    uLkLit: { value: p.lit },
    uLkHazeLow: { value: p.haze.low },
    uLkEmK: { value: p.paperGlow },
    /** The kit look's water at the boat: its level (world y) and whether the boat is on it (w); the letter's paper wets below it. */
    uLkWater: { value: new THREE.Vector4(0, 0, 0, 0) },
    /** 1 while a mirror pass draws (take.ts kitMirror): the look's haze, not its grade (the water that shows the picture grades it). */
    uLkRaw: { value: 0 },
    /** The daylight from the culvert's far opening, on what is inside it (its colour; 0 with no such light). */
    uLkPipe: { value: new THREE.Vector3(...(p.culvert ?? [0, 0, 0])) },
    /** The kit look's mirror of the lane in its water: the picture, the matrix from world to it, and [ripple shift, smear, -, on]. */
    uLkRefl: { value: null as T.Texture | null },
    uLkReflM: { value: new THREE.Matrix4() },
    uLkReflK: { value: new THREE.Vector4(0.015, p.smear ?? 0.014, 0, 0) },
    /** `real`: [colour kept, lightness, wet sheen, the light's strength now]; the bounced light; the light's own colour. */
    uLkReal: { value: new THREE.Vector4(p.real?.mute[0] ?? 1, p.real?.mute[1] ?? 1, p.real?.wet ?? 0, 1) },
    uLkPaperK: { value: new THREE.Vector2(...(p.real?.paper ?? [1, 1])) },
    uLkBounce: { value: v3(p.real?.bounce ?? [0, 0, 0]) },
    /** Its shadows: the penumbra's growth per unit of the map's depth, and the largest and least width (all in the map's uv), and the map's depth per unit of uv on a
     * slope of one half turn (a wide sample asks for that much more depth, so a tilted face does not shade itself). */
    uLkShade: { value: new THREE.Vector4(0, 0.01, 0.0005, 0) },
    /** Its glint's ceiling and fall with distance; the lit side of the lane on its dark side; the letter's share of the sky, times this. */
    uLkCap: { value: new THREE.Vector4(p.real?.glint[0] ?? 1, p.real?.glint[1] ?? 0, 0, 1) },
    /** The sun still on the walls' tops while the lane is in shade: its colour, and its edge's height (w). */
    uLkTops: { value: new THREE.Vector4(0, 0, 0, 0) },
    /** Its street lamps (night.ts lampMap): the map, where it lies, and their colour and height. */
    uLkLm: { value: null as T.Texture | null },
    uLkLmR: { value: new THREE.Vector4(0, 0, 0, 0) },
    uLkLmC: { value: new THREE.Vector4(0, 0, 0, 0) },
  };
}

const DECL = /* glsl */ `
const float LK_END=${END_Z.toFixed(4)},LK_COPE=${COPE_Y.toFixed(4)},LK_LANE=${LANE_X.toFixed(4)};
uniform float uLkOn;uniform vec4 uLkAO;uniform vec4 uLkHaze;uniform vec3 uLkHazeC;uniform vec3 uLkHazeS;uniform vec3 uLkSun;
uniform vec4 uLkGrade;uniform vec3 uLkGain;uniform vec3 uLkCool;uniform vec4 uLkLamp[3];uniform vec3 uLkLampC;uniform vec4 uLkLampK;
uniform float uLkSkyK;uniform float uLkLit;uniform float uLkHazeLow;uniform float uLkEmK;uniform vec4 uLkWater;uniform float uLkRaw;uniform vec3 uLkPipe;
// The lanterns' light scattered toward the eye along the ray from o, direction v, length L (the point light's airlight in an even
// medium: the integral of 1 / r^2 along the ray, closed form).
vec3 lkAir(vec3 o,vec3 v,float L){vec3 s=vec3(0.);if(uLkLampK.w<=0.)return s;
  for(int i=0;i<3;i++){vec3 q=uLkLamp[i].xyz-o;float b=dot(q,v);float h=max(length(q-b*v),.02);
    s+=(atan((L-b)/h)+atan(b/h))/h;}
  return s*uLkLampC*uLkLampK.w;}
// Haze over a point wp seen from the eye: an even part and a ground part falling off with height (exact along the ray), its colour
// warmer toward the key; then the lanterns' glow in it.
vec3 lkHaze(vec3 c,vec3 wp){vec3 d=wp-cameraPosition;float L=length(d);vec3 v=d/max(L,1e-4);
  // Inside the culvert the air is dark: the haze stops at the end wall's face (the pipe's inside read as a glowing disc).
  if(wp.z<LK_END&&wp.y<LK_COPE&&abs(wp.x-LK_LANE)<1.5&&cameraPosition.z>LK_END)L*=(cameraPosition.z-LK_END)/max(cameraPosition.z-wp.z,1e-4);
  float a=(cameraPosition.y-uLkHaze.w)/uLkHaze.z,b=(wp.y-uLkHaze.w)/uLkHaze.z,dy=b-a;
  float g=abs(dy)>1e-3?(exp(-a)-exp(-b))/dy:exp(-a);
  float od=uLkHaze.x*L+uLkHaze.y*L*g;float tr=exp(-od);
  vec3 hc=mix(uLkHazeC,uLkHazeS,pow(max(dot(v,uLkSun),0.),3.));
  // Down in a lane the air sees less of the sky, so it is lit less: its haze is darker there.
  hc*=mix(uLkHazeLow,1.,smoothstep(0.,6.,.5*(cameraPosition.y+wp.y)-uLkHaze.w));
  return mix(hc,c,tr)+lkAir(cameraPosition,v,L);}
// The grade, on linear light: gain, warm hues pulled toward grey, a contrast curve round the pivot, shadows cooled.
vec3 lkGrade(vec3 c){c*=uLkGain;float l=dot(c,vec3(.2126,.7152,.0722));
  float warm=clamp((c.r-c.b)/max(c.r,1e-4),0.,1.);c=mix(vec3(l),c,uLkGrade.z*(1.-uLkGrade.w*warm*smoothstep(.0,.3,warm)));
  float l2=max(dot(c,vec3(.2126,.7152,.0722)),1e-6);float ln=uLkGrade.x*pow(l2/uLkGrade.x,uLkGrade.y);c*=ln/l2;
  return c*mix(vec3(1.),uLkCool,1.-smoothstep(0.,1.5*uLkGrade.x,ln));}
`;

/**
 * The kit look's fixes to the page-side tells of the 20 s frame, on the two surfaces that carry them.
 * - The channel's water: rain rings were perfect outlined circles, every one the same size, width and life. Here each drop's ring has
 *   its own size, growth and crest width, its crest breaks into arcs along its round, and it is a little weaker.
 * - The boat had no contact with the water: the water darkens close round the hull (what the hull hides of the sky), and its
 *   meniscus is a narrower, brighter line. The letter's paper wets and darkens just over the water's level (uLkWater).
 */
function kitTells(f: string, paper: boolean): string {
  if (f.includes("vec2 aqRings(") && f.includes("aqRings(q,.11,1.1,.6,0.)")) {
    f = f.replace(
      "vec2 aqRings(",
      `vec2 aqRingsK(vec2 q,float cell,float rate,float dens,float seed){vec2 g=q/cell,c0=floor(g);vec2 G=vec2(0.);
  for(int a=-1;a<2;a++)for(int b=-1;b<2;b++){vec2 c=c0+vec2(float(a),float(b));if(h1(vec3(c,seed+5.))>dens)continue;
    float sz=.45+.75*h1(vec3(c,seed+9.)),rt=rate*(.7+.6*h1(vec3(c,seed+11.)));
    float tt=fract(uTime*rt+h1(vec3(c,seed+7.)));vec2 v=g-c-vec2(h1(vec3(c,seed+1.)),h1(vec3(c,seed+2.)));float r=max(length(v),1e-4);
    float w=.002+.004*h1(vec3(c,seed+13.))+.005*tt,d=r-tt*.8*sz;
    float br=smoothstep(.25,.7,ns(vec3(v/r*2.2+c*1.7,seed+3.*tt)));
    G+=exp(-d*d/w)*(1.-tt)*(1.-tt)*(-2.*d/w)*v/r*br*sz*.7;}
  return G/cell;}
vec2 aqRings(`,
    );
    // Under steady rain the drops are many and small, and each ring lives a fraction of a second. A finer, faster layer of
    // impacts sits over the larger rings, and a fine, quick roughness breaks every reflection a little everywhere, not only round
    // the boat.
    f = f.replace(
      "aqRings(q,.11,1.1,.6,0.)",
      "(aqRingsK(q,.11,1.1,.6,0.)+.55*aqRingsK(q,.05,2.6,.8,3.)+.35*aqRingsK(q,.028,4.1,.85,6.))",
    );
    f = f.replace("G+=Gr;", "G+=Gr;if(uLkReflK.w>.5){vec3 fa=aqN(q*38.+vec2(0.,uTime*1.7)),fb=aqN(q*61.-vec2(uTime*1.3,0.));G+=(.00045*fa.yz*38.+.00025*fb.yz*61.)*rain;}");
    // The water's body: rain-stirred silt, a murky brown-grey that the sky lights, not black.
    f = f.replace("body=mix(body*.4,", "body=mix(uLkReflK.w>.5?vec3(.026,.025,.021)*(.8+.4*fbm(vec3(q*3.,7.))):body*.4,");
    // What it reflects: the lane itself, from the mirror pass (take.ts kitMirror), its picture shifted by the ripples' tilt and
    // smeared up and down (a rippled surface stretches a reflection toward the eye), blurrier the more the surface is broken. The
    // boat's reflection comes from the same picture, so the drawn copy of it is not used.
    f = f.replace("vec3 env=aqEnv(p,rd,inP);", "vec3 env=aqEnv(p,rd,inP);if(uLkReflK.w>.5)env=lkMirror(p,n,env);");
    f = f.replace("if(uBoat.w>0.){vec3 bp=vec3(uBoat.x,uBoat.y,uBoat.z);", "if(uBoat.w>0.&&uLkReflK.w<.5){vec3 bp=vec3(uBoat.x,uBoat.y,uBoat.z);");
    f = f.replace(
      "vec3 aqShade(",
      `uniform sampler2D uLkRefl;uniform mat4 uLkReflM;uniform vec4 uLkReflK;
vec3 lkMirror(vec3 p,vec3 n,vec3 fb){vec4 c=uLkReflM*vec4(p,1.);vec2 uv=c.xy/c.w+n.xz*vec2(1.,-1.)*uLkReflK.x;
  float br=clamp(length(n.xz)*12.,0.,1.);float s=uLkReflK.y*(.35+.65*br);vec3 a=vec3(0.);float ws=0.;
  for(int i=-5;i<=5;i++){float k=float(i)/5.;float w=exp(-2.5*k*k);a+=texture2D(uLkRefl,uv+vec2(.12*k*s,k*s)).rgb*w;ws+=w;}
  float e=smoothstep(0.,.02,uv.x)*smoothstep(1.,.98,uv.x)*smoothstep(0.,.02,uv.y)*smoothstep(1.,.98,uv.y);
  return mix(fb,a/ws,e);}
vec3 aqShade(`,
    );
  }
  const men = "*.05*exp(-pow((m-1.02)/.06,2.))*uBoat.w*uBoatR.z;}";
  if (f.includes(men))
    f = f.replace(men, "*.05*exp(-pow((m-1.01)/.035,2.))*uBoat.w*uBoatR.z;col*=1.-.5*(1.-smoothstep(.6,1.5,m))*uBoat.w*uBoatR.z;}");
  // The letter is paper, lit only by the scene (no glow of its own, paperGlow 0). Rain has damped it all over, so it
  // reflects about three fifths of the light (dry paper four fifths); it cockles as it soaks (a soft, slow wave over the sheet, fixed to the paper); it lets some light through, so a face
  // turned from the key still glows a little with it; and from the water up it wicks wet, darker, glossier and more translucent, its
  // wet edge ragged.
  if (paper)
    f = f.replace(
      "#include <emissivemap_fragment>",
      `#include <emissivemap_fragment>
if(uLkOn>.5){vec2 pu=vec2(0.);
#ifdef USE_MAP
  pu=vMapUv;
#endif
  diffuseColor.rgb*=.62;
  vec3 ck=vec3(sin(pu.x*21.+pu.y*9.)+.6*sin(pu.y*29.-pu.x*13.+1.3),sin(pu.y*17.+pu.x*5.+.7)+.5*sin(pu.x*33.+pu.y*19.),0.);
  float wet=0.;if(uLkWater.w>.5){float rag=.5+.5*sin(pu.x*61.+pu.y*23.)*sin(pu.y*47.-pu.x*11.);
    float dy=vLkW.y-uLkWater.x;wet=1.-smoothstep(0.,.012+.03*rag,dy);}
  normal=normalize(normal+.05*(1.+wet)*(ck.x*normalize(cross(normal,vec3(0.,1.,0.))+1e-4)+ck.y*vec3(0.,1.,0.)));
  diffuseColor.rgb*=mix(1.,.58,wet);roughnessFactor=mix(roughnessFactor,.3,wet);
#if NUM_DIR_LIGHTS > 0
  totalEmissiveRadiance+=diffuseColor.rgb*directionalLights[0].color*max(dot(-normal,directionalLights[0].direction),0.)*mix(.16,.38,wet)/3.14159;
#endif
  if(vLkW.z<LK_END){vec3 wn=normalize((vec4(normal,0.)*viewMatrix).xyz);totalEmissiveRadiance+=diffuseColor.rgb*uLkPipe*(.9+.6*max(-wn.z,0.));}
}`,
    );
  return f;
}

/** Patches one material of the dawn town to read the look. `kind`: what it is, for the few that get more (the lanterns' glass). */
function patch(m: T.Material, u: LookUniforms, extra: { lantern: boolean; paper: boolean; soft: boolean; baked?: boolean; kit?: boolean; real?: boolean }): void {
  const base = m.onBeforeCompile;
  const key =
    m.customProgramCacheKey() + "|look" + (extra.lantern ? "-lantern" : "") + (extra.paper ? "-paper" : "") + (extra.soft ? "" : "-hard") + (extra.baked ? "-baked" : "") + (extra.kit ? "-kit" : "") + (extra.real ? "-real" : "");
  const std = (m as T.MeshStandardMaterial).isMeshStandardMaterial === true;
  m.onBeforeCompile = (s, r) => {
    base.call(m, s, r);
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vLkW;")
      .replace(
        "#include <fog_vertex>",
        "#ifdef USE_INSTANCING\nvLkW=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;\n#else\nvLkW=(modelMatrix*vec4(transformed,1.)).xyz;\n#endif\n#include <fog_vertex>",
      );
    let f = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vLkW;\n" + DECL);
    const hasSAO = f.includes("float sAO");
    const lit = f.includes("#include <normal_fragment_begin>") || f.includes("vec3 normal=");
    // A kit surface with the bake's light (kitlane.ts) already holds its sky occlusion: the look's own would darken it twice.
    if (lit && !extra.baked && f.includes("#include <aomap_fragment>"))
      f = f.replace(
        "#include <aomap_fragment>",
        `#include <aomap_fragment>
if(uLkOn>.5){vec3 lkN=normalize((vec4(normal,0.)*viewMatrix).xyz);float lkO=1.;${hasSAO ? "lkO*=pow(max(sAO,.001),uLkAO.x-1.);" : ""}
lkO*=mix(mix(uLkAO.y,1.,smoothstep(0.,uLkAO.z,vLkW.y-uLkAO.w)),1.,abs(lkN.y));
reflectedLight.indirectDiffuse*=lkO;reflectedLight.indirectSpecular*=mix(1.,lkO,.75);${extra.soft || (extra.real && m.name === "Pipe") ? "" : "reflectedLight.directDiffuse*=.12;"}}`,
      );
    // The key is a soft light (an overcast sky's bright side, not a sun): its highlights are as broad as a light of some size makes
    // them, not pin points. Its direct light only: reflections keep their own roughness. The water keeps its own (broadened, the
    // gutter read as grey plastic; a rippled surface under a bright patch of sky does glitter). Water scatters little of a key back
    // (its own diffuse was set for the old, weak key): under the look's stronger key it keeps an eighth of it.
    if (std && extra.soft && f.includes("#include <lights_fragment_begin>"))
      f = f.replace("#include <lights_fragment_begin>", "float lkR0=material.roughness;if(uLkOn>.5)material.roughness=max(material.roughness,.3);\n#include <lights_fragment_begin>\nmaterial.roughness=lkR0;");
    if (std && extra.real) f = realSurface(f, extra.paper, m.name === "Pipe");
    // The water already mirrors the sky the key stands for (its environment): the key's own highlight on it counted that sky twice.
    if (std && !extra.soft && f.includes("#include <lights_fragment_begin>"))
      f = f.replace("#include <lights_fragment_begin>", "#include <lights_fragment_begin>\nif(uLkOn>.5)reflectedLight.directSpecular*=.1;");
    if (std && f.includes("#include <lights_fragment_end>"))
      f = f.replace(
        "#include <lights_fragment_end>",
        `if(uLkOn>.5&&uLkLampK.x>0.){for(int i=0;i<3;i++){vec4 Lp=uLkLamp[i];vec3 lv=(viewMatrix*vec4(Lp.xyz,1.)).xyz-geometryPosition;float d=length(lv);
float w=clamp(1.-pow(d/Lp.w,4.),0.,1.);IncidentLight il;il.direction=lv/max(d,1e-4);il.color=uLkLampC*uLkLampK.x*w*w/(d*d+.03);il.visible=true;
RE_Direct(il,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);}}
#include <lights_fragment_end>`,
      );
    // The wet ground's film: its sky scaled with the look, and the lanterns mirrored in it, stretched along the view (a rippled film
    // smears a light into a column toward the eye: narrow across, long along).
    if (f.includes("rainEnv(vWP,reflect(V,wn));")) {
      f = f.replace("rainEnv(vWP,reflect(V,wn));", "lkEnv(vWP,reflect(V,wn));");
      f = f.replace(
        "void main() {",
        `vec3 lkEnv(vec3 P,vec3 R){vec3 e=rainEnv(P,R);if(uLkOn<.5)return e;e*=uLkSkyK;
  if(uLkLampK.z>0.){vec2 rh=normalize(R.xz+1e-5);for(int i=0;i<3;i++){vec3 d=uLkLamp[i].xyz-P;float L=length(d);d/=L;
    float ca=dot(rh,normalize(d.xz+1e-5)),el=R.y-d.y;e+=uLkLampC*uLkLampK.z*exp(-(1.-ca)/.003-el*el/.08)/(1.+.6*L*L);}}
  return e;}
void main() {`,
      );
    }
    // The town's lit windows (L2, L3): the wall's drawn storeys, the panes and the sills read the look's share.
    f = f.split("step(1.-uLit,key)").join("step(1.-(uLkOn>.5?uLkLit:uLit),key)").split("if(uLit>0.&&ws>.5").join("if((uLkOn>.5?uLkLit:uLit)>0.&&ws>.5");
    f = f.replace(/step\(1\.-(\d*\.?\d+),key\)/g, "step(1.-(uLkOn>.5?uLkLit:$1),key)");
    // The letter's paper glows a little of itself (paper.ts): in a darker town, less.
    // The kit's paper block goes in first, so the glow's share lands before it: after it, the share (0 under the kit looks) wiped out
    // the light the block adds (the key through the sheet, the culvert's daylight), and the boat was black inside the culvert.
    if (extra.kit) f = kitTells(f, extra.paper);
    // The lane's mirror picture (take.ts kitMirror) is true at the lane's water level, seen from above it. Down the culvert's bend the water drops
    // away and the lens skims that level, and for a frame at 22.35 s the picture filled the whole crest, a white flash: there the water's own
    // reflection takes over.
    if (extra.real)
      f = f.replace("env=lkMirror(p,n,env);", "env=mix(env,lkMirror(p,n,env),smoothstep(-.12,-.03,p.y-aqLevel(LK_END+1.))*smoothstep(-.9,-.1,cameraPosition.z-LK_END));");
    // In the culvert the water mirrors the brick as it is lit now, and carries one broken reflection of the day, not glints strewn round the bow.
    if (extra.real)
      f = f
        .replace("+.015,0.,1.)+.1)*mix(.45,1.,smoothstep(.02,.1,hab));", "+.015,0.,1.)+.1)*mix(.45,1.,smoothstep(.02,.1,hab))*(uLkOn>.5?vec3(2.6,2.1,1.7):vec3(1.));")
        .replace("*exp(-length(p-uB)*.5))*1.2*inP;", "*exp(-length(p-uB)*.5))*(uLkOn>.5?.22:1.2)*inP;");
    if (extra.paper) f = f.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\nif(uLkOn>.5)totalEmissiveRadiance*=uLkEmK;");
    // The pipe's inside takes the far opening's daylight too.
    if (extra.kit && m.name === "Pipe" && f.includes("#include <emissivemap_fragment>"))
      f = f.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\nif(uLkOn>.5)totalEmissiveRadiance+=diffuseColor.rgb*uLkPipe*.5*" + PIPE_FALL + ";");
    // Under a look with the culvert's daylight (a kit coast): the pipe's sheen of the sky and its own light fall off from the
    // far opening toward the camera, so the opening is the brightest thing in the culvert and the pipe darkens behind it (it read evenly
    // lit to the camera). With no such light (uLkPipe 0) nothing changes.
    if (extra.kit && m.name === "Pipe" && f.includes("#include <lights_fragment_end>"))
      f = f.replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\nif(uLkOn>.5&&dot(uLkPipe,vec3(1.))>0.){float kf=" + PIPE_FALL + ";reflectedLight.indirectSpecular*=kf;reflectedLight.indirectDiffuse*=kf;}");
    if (extra.lantern) f = f.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\nif(uLkOn>.5&&vRM.x<.1)totalEmissiveRadiance+=uLkLampC*uLkLampK.y;");
    f = f.replace("#include <fog_fragment>", "if(uLkOn>.5){gl_FragColor.rgb=lkHaze(gl_FragColor.rgb,vLkW);if(uLkRaw<.5)gl_FragColor.rgb=lkGrade(gl_FragColor.rgb);}else{\n#include <fog_fragment>\n}");
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => key;
  m.needsUpdate = true;
}

/** `real`: the culvert's inside is a brick barrel. Courses run along it, half a brick out from each other; the joints are cut back. The day at
 * its far opening (the outlet) grazes the wall, so each brick's edge and wet face that leans to it catches a glint, fewer and duller the
 * farther the wall is from the opening. */
const BRICK_LIGHT = `vec3 lkO=vec3(${OUTLET.map((v) => v.toFixed(3)).join(",")})-vLkW;float lkD=length(lkO);lkO/=lkD;vec3 lkV=normalize(cameraPosition-vLkW);
  float lkBd=1.-.8*smoothstep(-36.9,-35.4,vLkW.z);float lkE=lkBd/(1.+lkD*lkD/.5);float lkM=1./(1.+pow(max(LK_END-vLkW.z,0.)/.75,2.));
  float lkS=pow(max(dot(rN,normalize(lkO+lkV)),0.),mix(40.,14.,lkB.z))*(.04+.96*pow(1.-max(dot(rN,lkV),0.),4.));
  reflectedLight.directDiffuse=material.diffuseColor*(vec3(1.,.98,.92)*2.6*lkE*(.3+1.4*max(dot(rN,lkO),0.))+vec3(.95,.86,.74)*1.5*lkM*(.45+.8*max(rN.z,0.))+vec3(.05,.054,.06));
  reflectedLight.directSpecular=vec3(1.05,1.,.9)*.9*lkS*lkE*lkB.y*smoothstep(.45,.95,lkB.w);
  reflectedLight.indirectDiffuse=vec3(0.);reflectedLight.indirectSpecular*=.08*lkM;`;
const BRICK_PIPE = /* glsl */ `
vec3 lkBn;vec3 lkCol;
float lkH(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float lkN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(lkH(i),lkH(i+vec2(1.,0.)),f.x),mix(lkH(i+vec2(0.,1.)),lkH(i+vec2(1.,1.)),f.x),f.y);}
float lkMidY(float z){${PIPE.slice(1)
  .map((b, i) => `if(z>=${b[2].toFixed(3)})return mix(${b[1].toFixed(3)},${PIPE[i]![1].toFixed(3)},clamp((z-(${b[2].toFixed(3)}))/${(PIPE[i]![2] - b[2]).toFixed(3)},0.,1.));`)
  .join("")}return ${PIPE[PIPE.length - 1]![1].toFixed(3)};}
// lkCol: its colour. x: 1, y: 1 on its face and 0 in the joint, z: how dry it is, w: how much water it holds. lkBn: the wall's normal there.
vec4 lkBrick(vec3 p,vec3 vn){vec2 o=vec2(p.x-(${LANE_X.toFixed(3)}),p.y-lkMidY(p.z));float a=atan(o.x,o.y);vec3 n=normalize(vec3(-o,0.));
  vec2 b=vec2(-p.z/.05,a*.55/.0172);float row=floor(b.y);b.x+=.5*mod(row,2.)+.12*lkH(vec2(row,3.));vec2 c=vec2(floor(b.x),row),f=b-c;
  float px=max(fwidth(b.y),fwidth(p.z)/.05);float see=1.-smoothstep(.35,1.1,px);
  vec2 e=min(f,1.-f)*vec2(.05,.0172);float j=smoothstep(.0008,.0022,min(e.x,e.y));
  float t=lkH(c),t2=lkH(c+17.3);vec3 tx=normalize(cross(n,vec3(0.,0.,1.)));
  float wear=lkH(floor(b*vec2(5.,2.))+3.);
  vec2 edge=vec2(f.x<.5?-1.:1.,f.y<.5?-1.:1.)*(1.-smoothstep(.0008,.0032,e));
  lkBn=normalize(n+see*(vec3(0.,0.,-1.)*(edge.x*.7+(t-.5)*.2+(wear-.5)*.14)+tx*(edge.y*.5+(t2-.5)*.16)));
  // Brown, red and soot; a few pale new ones; lime run down from the joints; near the water green-black and wet. A header ring stands every metre or so.
  float hab=p.y-lkMidY(p.z)+.5;float t3=lkH(c+31.7);
  lkCol=mix(vec3(.085,.05,.033),vec3(.17,.075,.045),smoothstep(.35,.9,t));lkCol=mix(lkCol,vec3(.03,.027,.025),step(.72,t3)*.55);lkCol=mix(lkCol,vec3(.24,.19,.14),step(.965,t2)*.7);
  lkCol*=.75+.5*wear;float ringK=smoothstep(.0,.012,.1-abs(fract(-p.z/.62)-.5)*.62);lkCol=mix(lkCol,vec3(.19,.15,.115)*(.7+.6*t),ringK*.75);
  float run=lkN(vec2(a*1.6,p.z*8.))*lkN(vec2(a*7.+4.,p.z*34.));lkCol=mix(lkCol,vec3(.3,.28,.24),smoothstep(.34,.62,run)*.4);
  lkCol=mix(lkCol,vec3(.022,.026,.018),(1.-smoothstep(.02,.24,hab-.12*run))*.75);
  lkCol=mix(mix(lkCol,vec3(.105,.068,.048),1.-see)*mix(1.,.8,1.-see),vec3(.16,.145,.125),(1.-j)*.55*see);
  return vec4(1.,j,t2,(.5*lkH(c+5.1)+.5*wear)*see);}
`;
/** `real`: what a surface does with the light. Muted colour, soft contact-hardened shadows, light bounced off the lit side of the street,
 * and the street lamps' light from the lamp map. No light is added to three.js. */
function realSurface(f: string, paper: boolean, pipe: boolean): string {
  f = f.replace("#include <common>", "#include <common>\nuniform vec4 uLkReal;uniform vec4 uLkCap;uniform vec4 uLkTops;uniform vec2 uLkPaperK;uniform vec3 uLkBounce;uniform vec4 uLkShade;uniform sampler2D uLkLm;uniform vec4 uLkLmR;uniform vec4 uLkLmC;\n" + LAMP_GLSL);
  // (The letter's sheet is thin and its two faces share a place in the map, so what is within its own width does not shade it.)
  // The shadow: how far off the thing that shades this point is sets how wide the edge is (the light's own size), from a few samples of
  // the map; then the edge is read over that width. The samples turn with the pixel, a still pattern under the film's grain.
  f = f.replace(
    "#include <shadowmap_pars_fragment>",
    `#include <shadowmap_pars_fragment>
#ifdef USE_SHADOWMAP
float lkSoftShadow(sampler2D sm,vec2 sz,float it,float bias,float rad,vec4 co){
  if(uLkOn<.5)return getShadow(sm,sz,it,bias,rad,co);
  vec3 c=co.xyz/co.w;c.z+=bias${paper ? "-.0008" : ""};if(c.x<0.||c.x>1.||c.y<0.||c.y>1.||c.z>1.)return 1.;
  float a0=6.2832*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));float dc=unpackRGBAToDepth(texture2D(sm,c.xy));float zb=0.,nb=0.;if(dc<c.z){zb=dc;nb=1.;}
  for(int i=0;i<7;i++){float r=sqrt((float(i)+.5)/7.),a=a0+float(i)*2.39996;float d=unpackRGBAToDepth(texture2D(sm,c.xy+r*uLkShade.y*vec2(cos(a),sin(a))));if(d<c.z-r*uLkShade.y*uLkShade.w){zb+=d;nb+=1.;}}
  if(nb<.5)return 1.;
  float w=clamp((c.z-zb/nb)*uLkShade.x,uLkShade.z,uLkShade.y);float s=0.;
  for(int i=0;i<20;i++){float r=sqrt((float(i)+.5)/20.),a=a0+float(i)*2.39996;s+=step(c.z-r*w*uLkShade.w,unpackRGBAToDepth(texture2D(sm,c.xy+r*w*vec2(cos(a),sin(a)))));}
  return s/20.;}
#define getShadow lkSoftShadow
#endif`,
  );
  if (pipe) f = f.replace("#include <common>", "#include <common>\n" + BRICK_PIPE).replace("#include <lights_fragment_begin>", "vec4 lkB=vec4(1.);if(uLkOn>.5){lkB=lkBrick(vLkW,normal);material.diffuseColor=lkCol;normal=normalize((viewMatrix*vec4(lkBn,0.)).xyz);material.roughness=mix(.3,.75,lkB.z);}\n#include <lights_fragment_begin>");
  // The paper's fibres are finer than a pixel at this distance: lit from the side, their full relief drew dark lines over the sheet.
  f = f.replace(
    "#include <lights_fragment_begin>",
    `${paper ? "if(uLkOn>.5)normal=normalize(mix(nonPerturbedNormal,normal,.25));" : "if(uLkOn>.5){float lkL=dot(material.diffuseColor,vec3(.2126,.7152,.0722));material.diffuseColor=mix(vec3(lkL),material.diffuseColor,uLkReal.x)*uLkReal.y;}"}
#include <lights_fragment_begin>`,
  );
  f = f.replace(
    "#include <lights_fragment_end>",
    `#include <lights_fragment_end>
if(uLkOn>.5){vec3 rN=normalize((vec4(normal,0.)*viewMatrix).xyz);
  // The bounce: a wall turned from the light faces walls that are lit; what faces down sees lit ground. High up there is more of it to see.
  vec2 sh2=normalize(uLkSun.xz+1e-5);float back=max(-dot(rN.xz,sh2),0.);float up=smoothstep(-9.,-3.,vLkW.y);
  ${paper ? "reflectedLight.indirectDiffuse*=uLkPaperK.x*uLkCap.w;reflectedLight.directDiffuse*=uLkPaperK.y;reflectedLight.directSpecular*=.3;" : ""}
  ${pipe ? BRICK_LIGHT : ""}
  ${pipe ? "" : "reflectedLight.indirectDiffuse+=material.diffuseColor*uLkBounce*uLkReal.w*(back*(.25+.75*up)+.6*max(-rN.y,0.)+.12);"}
  ${paper || pipe ? "" : `{float sd=length(vLkW-cameraPosition),sc=uLkCap.x*exp(-sd*uLkCap.y);reflectedLight.directSpecular*=sc/(sc+max(reflectedLight.directSpecular.r,reflectedLight.directSpecular.b));}
  // The lane's dark side faces its lit one: that wall's warm light, and more of the sky the lane opens to.
  if(uLkCap.z>0.&&vLkW.y<-5.)reflectedLight.indirectDiffuse+=material.diffuseColor*uLkCap.z*(vec3(.34,.22,.125)*max(-rN.x,0.)+vec3(.1,.13,.18)*(.6+.4*rN.y));`}
  if(uLkTops.r>0.)reflectedLight.directDiffuse+=${paper ? "diffuseColor.rgb*.15" : "material.diffuseColor*max(dot(rN,normalize(vec3(-.88,.42,.2))),0.)*.6"}*uLkTops.rgb*smoothstep(-.35,.55,vLkW.y-uLkTops.w);
  // Wet, level surfaces (slates, setts, copings) shine back the low sky at a glance, more the flatter they are seen.
  float gl=1.-max(dot(rN,normalize(cameraPosition-vLkW)),0.);
  ${paper || pipe ? "" : "reflectedLight.indirectSpecular+=(uLkHazeC*1.6+uLkHazeS*.25*uLkReal.w)*uLkReal.z*gl*gl*gl*.5*smoothstep(.35,.85,rN.y)*mix(.3,1.,smoothstep(-8.5,-5.,vLkW.y));"}
  // In the culvert: daylight from the lane behind us, and from the outlet; the sheet lets some of what is behind it through.
  ${pipe ? "" : paper
    ? `if(vLkW.z<LK_END+1.2&&vLkW.y<LK_COPE){float oD=length(vLkW-vec3(${OUTLET.map((v) => v.toFixed(3)).join(",")}));float cv=smoothstep(.25,-.45,vLkW.z-LK_END);reflectedLight.indirectDiffuse*=1.-.93*cv;reflectedLight.directDiffuse*=1.-cv;reflectedLight.directSpecular*=1.-cv;totalEmissiveRadiance*=1.-.9*cv;reflectedLight.indirectDiffuse+=cv*diffuseColor.rgb*(vec3(1.,.96,.88)*(.04+.12/(1.+oD*oD/1.2)+1.9*exp(-3.5*oD*oD))+vec3(.95,.86,.74)*.16/(1.+pow(max(LK_END-vLkW.z,0.)/.8,2.)))+(vLkW.z<LK_END?vec3(0.):diffuseColor.rgb*uLkPipe*.9*smoothstep(1.2,0.,vLkW.z-LK_END));}`
    : "if(vLkW.z<LK_END&&vLkW.y<LK_COPE)reflectedLight.indirectDiffuse+=material.diffuseColor*uLkPipe*.35*smoothstep(0.,.5,LK_END-vLkW.z);"}
  if(uLkLmC.x>0.){vec2 lu=(vLkW.xz+rN.xz*.07-uLkLmR.xy)*uLkLmR.zw;vec4 lm=texture2D(uLkLm,lu);float lmH=uLkLmC.w+lmY(vLkW.xz+lm.xy);
    vec3 to=vec3(lm.x,lmH-vLkW.y,lm.y);float d2=dot(to,to);float nl=max(dot(rN,to/sqrt(d2+1e-5))*.85+.15,0.);
    // Its own light, then the glow of the street round it, which reaches farther up the walls.
    reflectedLight.directDiffuse+=material.diffuseColor*uLkLmC.rgb*(lm.z*nl/(d2+.05)+.55*lm.w*exp(-max(vLkW.y-lmH,0.)/1.3)*(1.-.5*abs(rN.y)));}
}`,
  );
  return f;
}

/** The visible sky's dome, graded as the town is. */
function patchSky(m: T.ShaderMaterial, u: LookUniforms): void {
  Object.assign(m.uniforms, u);
  m.fragmentShader = m.fragmentShader.replace("void main(){", DECL + "void main(){").replace("gl_FragColor = vec4(c, 1.0);", "gl_FragColor = vec4(uLkOn>.5&&uLkRaw<.5?lkGrade(c):c, 1.0);");
  m.needsUpdate = true;
}

/** The culvert's light by the distance from its far opening (the outlet, OUTLET): all of it at the opening, CULVERT_FALL.floor of it far
 * back, falling over CULVERT_FALL.reach units. GLSL, read where the look's world position vLkW is known. */
export const CULVERT_FALL = { floor: 0.18, reach: 1.1 } as const;
const PIPE_FALL = `(${CULVERT_FALL.floor.toFixed(3)}+${(1 - CULVERT_FALL.floor).toFixed(3)}*exp(-length(vLkW-vec3(${OUTLET.map((v) => v.toFixed(3)).join(",")}))/${CULVERT_FALL.reach.toFixed(3)}))`;

/** Puts the look on the dawn town's scene: every surface patched, the uniforms switched on only while it draws.
 * `into` (`real`): the uniforms the surfaces read, shared by the night and the dawn; each town's own (`u`) are written into them as it draws,
 * so a material both towns use is patched once and lit as each. */
export function applyLook(THREE: typeof T, scene: T.Scene, sky: T.Mesh, u: LookUniforms, skip: readonly T.Object3D[], kit = false, letter?: T.Object3D, into?: LookUniforms): void {
  const seen = new Set<T.Material>();
  // The kit look knows the letter by its group (its pictured paper has no glow to know it by).
  const letterM = new Set<T.Material>();
  letter?.traverse((n) => ((n as T.Mesh).isMesh ? [(n as T.Mesh).material].flat().forEach((m) => letterM.add(m as T.Material)) : undefined));
  const skipM = new Set<T.Material>();
  for (const o of skip) o.traverse((n) => (Array.isArray((n as T.Mesh).material) ? (n as T.Mesh).material as T.Material[] : [(n as T.Mesh).material as T.Material]).forEach((m) => m && skipM.add(m)));
  const own = u;
  u = into ?? u;
  seen.add(sky.material as T.Material);
  patchSky(sky.material as T.ShaderMaterial, u);
  scene.traverse((n) => {
    const mats = (n as T.Mesh).material;
    if (!mats) return;
    for (const m of Array.isArray(mats) ? mats : [mats]) {
      if (seen.has(m) || skipM.has(m)) continue;
      seen.add(m);
      if (into) {
        if (m.userData["lkReal"]) continue;
        m.userData["lkReal"] = true;
      }
      // The pipe's far end writes only alpha 0 (an opening): left alone.
      if (m.blending === THREE.NoBlending) continue;
      if ((m as T.ShaderMaterial).isShaderMaterial) continue;
      const e = (m as T.MeshStandardMaterial).emissive;
      // The kit lane's own glowing parts (its lantern's glass, its lit window) are not paper: they keep their glow.
      const kitPart = m.userData["kitBaked"] !== undefined;
      const paper = (!kitPart && !!e && (m as T.MeshStandardMaterial).emissiveIntensity > 0 && e.getHex() !== 0) || (kit && letterM.has(m));
      const soft = !["GutterWater", "Pipe"].includes(m.name);
      if (kit) patch(m, u, { lantern: n.name === "Lantern", paper, soft, baked: m.userData["kitBaked"] === true, kit: true, ...(into ? { real: true } : {}) });
      else patch(m, u, { lantern: n.name === "Lantern", paper, soft });
    }
  });
  const [from, to] = [own as Record<string, { value: unknown }>, u as Record<string, { value: unknown }>];
  scene.onBeforeRender = () => {
    if (into) for (const k of Object.keys(from)) to[k]!.value = from[k]!.value;
    u.uLkOn.value = 1;
  };
  scene.onAfterRender = () => {
    u.uLkOn.value = 0;
  };
}

/**
 * Soft rain: lit streaks, not white lines. Each drop is a quad turned to the camera in the vertex shader, its place a pure function of
 * the take's clock (uT) and the camera, as the old lines were (a box of drops round the camera, each keeping its place in the air). A
 * streak is as long as a drop falls in a 1/50 s shutter, at least a pixel wide, its alpha the share of that width its real width
 * fills; near the lens it spreads (out of focus) and fades in step. Its light is the haze's, brighter toward the key and near a lantern.
 * It leaves the target's alpha alone (the town's alpha marks its openings).
 */
export function softRain(THREE: typeof T, p: LookParams, u: LookUniforms): { mesh: T.Mesh; uT: { value: number } } {
  const n = p.rain.n;
  const seed = new Float32Array(n * 4 * 3);
  const corner = new Float32Array(n * 4 * 2);
  const idx = new Uint32Array(n * 6);
  const h = (i: number, k: number): number => {
    const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
    return x - Math.floor(x);
  };
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 4; c++) {
      seed.set([h(i, 1), h(i, 2), h(i, 3)], (i * 4 + c) * 3);
      corner.set([c & 1 ? 1 : -1, c & 2 ? 1 : 0], (i * 4 + c) * 2);
    }
    idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 4 * 3), 3));
  g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 3));
  g.setAttribute("aCorner", new THREE.BufferAttribute(corner, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  const uT = { value: 0 };
  const uRes = { value: new THREE.Vector2(1280, 800) };
  // The kit look's softer streak: its least width (a replace, so the tested looks keep their program exactly).
  // A drop within about five metres of the lens is far out of focus: it fades out, not drawn as a long bright line.
  const soft = (src: string): string =>
    p.rain.soft
      ? src.replace("float wd=max(wpx,1.)+coc;", `float wd=max(wpx,${p.rain.soft.toFixed(2)})+coc;`).replace("vA=uRain.x*min(1.,wpx/wd)*exp(-.22*z);", "vA=uRain.x*min(1.,wpx/wd)*exp(-.22*z)*smoothstep(.3,1.2,z);")
      : src;
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    side: THREE.DoubleSide,
    uniforms: { ...u, uT, uRes, uRain: { value: new THREE.Vector4(p.rain.alpha, p.rain.len, p.rain.speed, p.rain.lift) } },
    vertexShader: soft(
      DECL +
      /* glsl */ `
uniform float uT;uniform vec2 uRes;uniform vec4 uRain;attribute vec3 aSeed;attribute vec2 aCorner;varying vec2 vC;varying float vA;varying vec3 vCol;
float wr(float v,float mid,float size){return mid+mod(v-mid+.5*size,size)-.5*size;}
void main(){
  vec3 c=cameraPosition;
  vec3 p=vec3(wr(aSeed.x*8.,c.x,8.),wr(aSeed.y*6.-uT*uRain.z*(.85+.3*aSeed.z),c.y,6.),wr(aSeed.z*9.,c.z-2.,9.));
  vec3 dir=normalize(vec3(.06,-1.,.03));float len=uRain.y*(.8+.4*aSeed.x);
  vec4 va=viewMatrix*vec4(p,1.),vb=viewMatrix*vec4(p+dir*len,1.);
  if(va.z>-.06||vb.z>-.06){gl_Position=vec4(2.,2.,2.,1.);vA=0.;return;}
  vec4 ca=projectionMatrix*va,cb=projectionMatrix*vb;vec2 sa=ca.xy/ca.w*uRes*.5,sb=cb.xy/cb.w*uRes*.5;
  vec2 ax=sb-sa;float al=length(ax);vec2 t=al>1e-4?ax/al:vec2(0.,1.);vec2 nr=vec2(-t.y,t.x);
  float z=-mix(va.z,vb.z,aCorner.y);float f=projectionMatrix[1][1]*uRes.y*.5;
  float wpx=.0009*f/z;float coc=min(14.,2.5*max(0.,.7/z-1.));float wd=max(wpx,1.)+coc;
  vec4 cc=aCorner.y>.5?cb:ca;vec2 ss=(aCorner.y>.5?sb:sa)+nr*aCorner.x*(.5*wd+.5)+t*(aCorner.y>.5?1.:-1.)*.5*wd;
  gl_Position=vec4(ss/(uRes*.5)*cc.w,cc.z,cc.w);
  vC=vec2(aCorner.x*(.5*wd+.5)/(.5*wd),aCorner.y);
  vA=uRain.x*min(1.,wpx/wd)*exp(-.22*z);
  vec3 vw=normalize(p-c);vec3 hc=mix(uLkHazeC,uLkHazeS,pow(max(dot(vw,uLkSun),0.),3.));
  vec3 lamp=vec3(0.);for(int i=0;i<3;i++){vec3 q=uLkLamp[i].xyz-p;lamp+=uLkLampC*uLkLampK.x*12./(dot(q,q)+.02);}
  vCol=hc*uRain.w*(1.+1.2*pow(max(dot(vw,uLkSun),0.),2.))+lamp;
}`,
    ),
    fragmentShader:
      DECL +
      /* glsl */ `
varying vec2 vC;varying float vA;varying vec3 vCol;
void main(){float a=vA*max(0.,1.-vC.x*vC.x)*pow(sin(3.14159*clamp(vC.y,0.,1.)),.6);if(a<.002)discard;gl_FragColor=vec4(lkGrade(vCol),a);}`,
  });
  m.blending = THREE.CustomBlending;
  m.blendEquation = m.blendEquationAlpha = THREE.AddEquation;
  m.blendSrc = THREE.SrcAlphaFactor;
  m.blendDst = THREE.OneMinusSrcAlphaFactor;
  m.blendSrcAlpha = THREE.ZeroFactor;
  m.blendDstAlpha = THREE.OneFactor;
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.onBeforeRender = (r) => {
    const t = r.getRenderTarget();
    if (t) uRes.value.set(t.width, t.height);
    else r.getDrawingBufferSize(uRes.value);
  };
  return { mesh, uT };
}
