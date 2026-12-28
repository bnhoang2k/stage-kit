// What bar 02 gives stage-kit's lens (createLens) for `?look=real`: what the lens does at each moment of the take, how the places join into one
// picture, and the street lamps' light in the air. Beside them the colour it gives the stage's grade, which the same places need.
//
// Everything is a function of the take's clock, so a frame is the same picture forward, backward or sought. Every number is by eye.
import type * as T from "three";
import { createLens } from "../../../src/index.js";
import type { GradeInput, LensAir, LensOptions, Shot, StageContext, Target } from "../../../src/index.js";
import { REAL_DESK } from "./look.js";
import { LAMP_GLSL } from "./night.js";
import { ease } from "./paper.js";
import { curve } from "./route.js";

/**
 * The lens over the take: [t, aperture, focus, shutter, contact].
 * `aperture`: the blur disc's radius for a point infinitely far, as a share of the frame's height (0: everything sharp).
 * `focus`: the focus distance as a share of the distance to the letter (1: on the letter; more: behind it).
 * `shutter`: how long it is open, seconds. A quarter turn of film's or less (1/96): at a half turn the culvert's bricks and the brook's banks
 * were streaks.
 * `contact`: the contact darkening's reach, in units (a metre is 0.21 in the town, 2.3 in the rooms and on the coast).
 */
export const LENS: number[][] = [
  [0, 0.009, 1, 1 / 100, 0.16],
  [2.4, 0.009, 1, 1 / 100, 0.16],
  [4.2, 0.0075, 1.05, 1 / 100, 0.16],
  [5.4, 0.0027, 1.15, 1 / 120, 0.14],
  [7.4, 0.0027, 1.1, 1 / 120, 0.12],
  [8.6, 0.0045, 1, 1 / 150, 0.12],
  [9.8, 0.0027, 1.05, 1 / 120, 0.12],
  [12.6, 0.003, 1, 1 / 150, 0.1],
  [13.8, 0.0065, 1, 1 / 180, 0.06],
  [15.6, 0.0055, 1, 1 / 150, 0.06],
  [16.6, 0.0035, 1, 1 / 150, 0.08],
  [17.8, 0.0045, 1, 1 / 150, 0.06],
  [20, 0.0042, 1.02, 1 / 120, 0.06],
  [22.4, 0.006, 1, 1 / 100, 0.06],
  [24.6, 0.0055, 1.05, 1 / 100, 0.08],
  [26, 0.0055, 1.05, 1 / 100, 0.2],
  [30, 0.0045, 1.1, 1 / 120, 0.3],
  [31.8, 0.004, 1.1, 1 / 200, 0.3],
  [34, 0.005, 1.05, 1 / 180, 0.3],
  [36.6, 0.0075, 1, 1 / 100, 0.2],
  [39.5, 0.0085, 1, 1 / 100, 0.16],
  [43, 0.009, 1, 1 / 100, 0.16],
  [46, 0.009, 1, 1 / 100, 0.16],
];
/**
 * The colour of the light, for the places whose surfaces carry none (the coast, the doorstep): [t, exposure, contrast, saturation, split]. It goes to
 * the stage's grade (lookGrade).
 * `split`: how far the shade goes to blue and the light to amber. The rooms and the towns stand at no change: 1, 1, 1, 0.
 */
export const GRADE: number[][] = [
  [23.6, 1, 1, 1, 0],
  [25.4, 1.05, 1.13, 1.1, 0.6],
  [27.5, 1.12, 1.16, 1.12, 0.7],
  [29.5, 1.08, 1.22, 1.1, 1],
  [32, 1.0, 1.25, 1.1, 1],
  [34.6, 1.3, 1.15, 1.08, 0.9],
  [36.2, 2.1, 1.1, 1.05, 0.7],
  [37.8, 2.3, 1.1, 1.05, 0.6],
  [39.8, 1, 1, 1, 0],
];
/** The grade at t: straight from key to key, eased, so it never overshoots and is exactly nothing outside its keys. */
export function gradeAt(t: number): [number, number, number, number] {
  const n = GRADE.length;
  if (t <= GRADE[0]![0]! || t >= GRADE[n - 1]![0]!) return [1, 1, 1, 0];
  let i = 0;
  while (t > GRADE[i + 1]![0]!) i++;
  const [a, b] = [GRADE[i]!, GRADE[i + 1]!];
  const x = (t - a[0]!) / (b[0]! - a[0]!);
  const k = x * x * (3 - 2 * x);
  return [1, 2, 3, 4].map((j) => a[j]! + (b[j]! - a[j]!) * k) as [number, number, number, number];
}
export type LensAt = { aperture: number; focus: number; shutter: number; contact: number };
/** A shot's own lens, over LENS (take.ts gives it, from the crew's list). */
export const shotLens = { of: null as ((t: number) => { aperture?: number; shutter?: number }) | null };
export function lensAt(t: number): LensAt {
  const c = curve(LENS, t);
  const own = shotLens.of?.(t);
  if (own?.aperture !== undefined) c[0] = own.aperture;
  if (own?.shutter !== undefined) c[2] = own.shutter;
  return { aperture: Math.max(c[0]!, 0), focus: Math.max(c[1]!, 0.05), shutter: Math.max(c[2]!, 0), contact: Math.max(c[3]!, 0.001) };
}

const mix = (a: number, b: number, k: number): number => a + (b - a) * k;

/** The stage's display grade over the two desks (look.ts REAL_DESK). */
function deskGrade(t: number): { contrast: number; saturation: number; lift: number; gain: number } {
  const d = REAL_DESK;
  const k = 1 - ease(t, d.out[0], d.out[1]) + ease(t, d.back[0], d.back[1]);
  return { contrast: mix(1, d.grade.contrast, k), saturation: mix(1, d.grade.saturation, k), lift: mix(0, d.grade.lift, k), gain: mix(1, d.grade.gain, k) };
}

/**
 * The light level that `exposure` and the light's `contrast` together bring to 1. The stage takes its bloom before both, so this as its threshold
 * lets the same light bloom as if it were taken after them. That holds for grey light only: warm light glows a little less.
 * The contrast brightens by 1.5 at most (finish/light.ts).
 */
export function bloomThreshold(exposure: number, contrast: number): number {
  return Math.max(0.16 ** ((contrast - 1) / contrast), 1 / 1.5) / exposure;
}

/** The stage's grade at the take's time t: the desks' display values, and GRADE's light. Both sides of the take's one hand-off set it, so it is the
 * same whichever of them holds the view. It names every value each time, since a grade keeps what it was last given. */
export function lookGrade(t: number): GradeInput {
  const [exposure, contrast, saturation, split] = gradeAt(t);
  return { ...deskGrade(t), exposure, light: { contrast, saturation, split }, bloom: { threshold: bloomThreshold(exposure, contrast) } };
}

/** The share of its own blur the letter keeps, an eighth: more doubled its writing. */
const OWN_BLUR = 0.12;

/** A fixed level for the lens, for tests and timing: every effect at full or at fewer samples whatever the frame rate, or all of them off. */
export type LensLevel = "full" | "light" | "off";
/** The page's `?lens=` switch. Only under `?stage-test`; without it the lens follows the stage (`s.slow`). */
export function lensLevel(q: URLSearchParams): LensLevel | undefined {
  const v = q.get("lens");
  return q.has("stage-test") && (v === "full" || v === "light" || v === "off") ? v : undefined;
}

/** What the lens does at t (LENS), as `createLens` takes it. */
export function lensShot(t: number, slow: boolean, level?: LensLevel): Pick<Shot, "aperture" | "offset" | "shutter" | "contact" | "halation" | "edges" | "light"> {
  if (level === "off") return { aperture: 0, shutter: 0, halation: 0, edges: 0 };
  const l = lensAt(t);
  return { aperture: l.aperture, offset: l.focus, shutter: l.shutter, contact: { reach: l.contact }, light: level ? level === "light" : slow };
}

/** A fragment shader over a whole target, with the pictures `uA` and `uB`. */
export type Screen = { draw(out: Target): void; u: Record<string, { value: unknown }>; dispose(): void };
export function screen(ctx: StageContext, frag: string, uniforms: Record<string, { value: unknown }>): Screen {
  const THREE = ctx.THREE as typeof T;
  const mat = new THREE.ShaderMaterial({
    vertexShader: "varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: "varying vec2 vUv; uniform sampler2D uA; uniform sampler2D uB; " + frag,
    uniforms: { uA: { value: null }, uB: { value: null }, ...uniforms },
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(mesh);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  return {
    u: mat.uniforms as Record<string, { value: unknown }>,
    draw(out) {
      const r = ctx.renderer;
      r.setRenderTarget(out);
      const auto = r.autoClear;
      r.autoClear = false;
      r.render(scene, cam);
      r.autoClear = auto;
    },
    dispose() {
      mat.dispose();
      mesh.geometry.dispose();
    },
  };
}

// Joins the places: colour, and the distance along the camera's axis in alpha.
const JOIN = /* glsl */ `
uniform highp sampler2D uDA;uniform highp sampler2D uDB;
uniform vec4 uNF;uniform int uMode;uniform float uOpen;
float lin(float d,vec2 nf){return nf.x*nf.y/(nf.y-d*(nf.y-nf.x));}
void main(){ivec2 p=ivec2(gl_FragCoord.xy);vec4 a=texelFetch(uA,p,0);float za=lin(texelFetch(uDA,p,0).r,uNF.xy);
  if(uMode==0){gl_FragColor=vec4(a.rgb*uOpen,za);return;}
  vec4 b=texelFetch(uB,p,0);float zb=lin(texelFetch(uDB,p,0).r,uNF.zw);b.rgb*=uOpen;
  float k=uMode==1?a.a:1.;gl_FragColor=vec4(a.rgb*k+b.rgb*(1.-a.a),a.a>.5?za:zb);}`;

/** How the front place and the one behind it join into one picture. */
export type Join = {
  /** The front place alone; the other through its openings (`over`: the front is premultiplied, as the room is). */
  mode: "one" | "through" | "over";
  /** The camera the front was drawn with, and the one for the other place when its near and far differ. */
  camera: T.PerspectiveCamera;
  behind?: T.PerspectiveCamera;
  /** How bright the place seen through an opening is (an eye used to the dark sees daylight as white); with `one`, the front itself. */
  open?: number;
};
export type Joins = {
  /** The lens's join hook for this moment. It reads the layers "front" and, but for `one`, "behind". */
  hook(j: Join): NonNullable<Shot["join"]>;
  warm(out: Target): void;
  dispose(): void;
};
export function makeJoins(ctx: StageContext): Joins {
  const THREE = ctx.THREE as typeof T;
  const nf = new THREE.Vector4();
  const q = screen(ctx, JOIN, { uDA: { value: null }, uDB: { value: null }, uNF: { value: nf }, uMode: { value: 0 }, uOpen: { value: 1 } });
  const set = (k: string, v: unknown): void => void (q.u[k]!.value = v);
  return {
    hook: (j) => (plate, layer) => {
      const a = layer("front");
      const b = j.mode === "one" ? null : layer("behind");
      set("uA", a.texture);
      set("uDA", a.depthTexture);
      set("uB", b?.texture ?? null);
      set("uDB", b?.depthTexture ?? null);
      set("uMode", { one: 0, through: 1, over: 2 }[j.mode]);
      set("uOpen", j.open ?? 1);
      const c = j.behind ?? j.camera;
      nf.set(j.camera.near, j.camera.far, c.near, c.far);
      q.draw(plate);
    },
    warm: (out) => q.draw(out),
    dispose: () => q.dispose(),
  };
}

/** The street lamps' light in the air (night.ts lampMap), at the height of the lamps on flat ground. */
export type Lamps = { map: T.Texture; rect: T.Vector4; y: number; col: readonly [number, number, number] };
/** A place's air: what the kit's lens takes, and the place's street lamps, when it has them. */
export type Air = LensAir & { lamps?: Lamps };

/** The lamps' glow in the mist, as the lens's `airGlow` hook. `set` says which lamps light this draw. */
export function lampGlow(THREE: typeof T): NonNullable<LensOptions["airGlow"]> & { set(lamps: Lamps | undefined): void } {
  const map = { value: null as T.Texture | null };
  const rect = { value: new THREE.Vector4() };
  // The colour, and the lamps' height (w).
  const col = { value: new THREE.Vector4() };
  const on = { value: 0 };
  return {
    glsl: `uniform sampler2D uTownLm;uniform vec4 uTownLmR;uniform vec4 uTownLmC;uniform float uTownLmOn;
${LAMP_GLSL}
vec3 airGlow(vec3 p){if(uTownLmOn<.5)return vec3(0.);vec2 u=(p.xz-uTownLmR.xy)*uTownLmR.zw;if(u.x<=0.||u.x>=1.||u.y<=0.||u.y>=1.)return vec3(0.);
  float dy=p.y-uTownLmC.w-lmY(p.xz);return uTownLmC.rgb*(texture2D(uTownLm,u).a*exp(-abs(dy)/(dy>0.?.9:.5)));}`,
    uniforms: { uTownLm: map, uTownLmR: rect, uTownLmC: col, uTownLmOn: on },
    set(l) {
      on.value = l ? 1 : 0;
      map.value = l?.map ?? null;
      if (!l) return;
      rect.value.copy(l.rect);
      col.value.set(...l.col, l.y);
    },
  };
}

/** What one draw of the take's lens needs. */
export type TakeShot = Omit<Join, "mode"> & {
  t: number;
  letter: T.Group;
  join: Join["mode"];
  air?: Air;
  /** The stage's `s.slow`. */
  slow: boolean;
};
/** The take's one lens: draw the places into `layer`, then `draw`. */
export type TakeLens = {
  /** Where a side draws its place ("front"), and the place behind its opening ("behind"). */
  layer(name: "front" | "behind", w: number, h: number): Target;
  /** False where the stage's targets hold no light above 1: the side then draws as `kit-sun` does, with no lens. */
  supported(target: Target): boolean;
  draw(out: Target, shot: TakeShot): void;
  /** Every program once, into a small target (before the take shows). */
  warm(): void;
  dispose(): void;
};
/** `at`: the camera and the letter at any time of the take (take.ts pose), for the shutter. */
export function makeTakeLens(ctx: StageContext, at: NonNullable<LensOptions["at"]>, end: number, level?: LensLevel): TakeLens {
  const joins = makeJoins(ctx);
  const glow = lampGlow(ctx.THREE as typeof T);
  const lens = createLens(ctx, { at, end, ownBlur: OWN_BLUR, airGlow: glow });
  return {
    layer: lens.layer,
    supported: lens.supported,
    draw(out, { t, letter, air, slow, join, ...j }) {
      const lit = level === "off" ? undefined : air;
      glow.set(lit?.lamps);
      // The lens puts back the target it finds: the side's own, which the stage wants bound after a render, not the layer drawn last.
      ctx.renderer.setRenderTarget(out);
      lens.draw(out, { t, camera: j.camera, subject: letter, ...lensShot(t, slow, level), ...(lit ? { air: lit } : {}), join: joins.hook({ mode: join, ...j }) });
    },
    warm() {
      const was = ctx.renderer.getRenderTarget();
      joins.warm(ctx.target(2, 2, { depth: false, samples: 0 }));
      ctx.renderer.setRenderTarget(was);
      lens.warm();
    },
    dispose() {
      joins.dispose();
      lens.dispose();
    },
  };
}
