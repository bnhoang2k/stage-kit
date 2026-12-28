// Fixture for the lens tests. One view, "lens" (600 x 400 CSS px at 100, 100; ?size=300x200 for another size). A camera at the origin looks down -z at three boards of
// black and white checks: "near" at z = -2 in the left third, the subject at z = -4 in the middle, "far" at z = -12 in the right third.
// Every check is about 27 px at 600 x 400, more than any blur the lens draws.
// Query flags: ?noat (the lens gets no `at`), ?own=<n> (`ownBlur`), ?group (the subject is a group, and its board stands in it moved and scaled: the same
// picture), ?standin (the shot's subject is a plain box of the board's size that is not in the scene), ?fill (the subject's board fills the frame, alone), ?room (another place, `makeRoom`, for the air and the contact darkening;
// with it ?nomap: no shadow map is ever drawn, ?vsm: a map of another type, ?loose: the light's target is not in the scene, and ?glow=ball or ?glow=broken: an `airGlow`).
// ?lines: two white lines on black, one at the centre and one near the top right corner. ?bright=<n>: the light of the room's lamp, grey.
// ?gaps=bright: six white bars in focus on black, 14 px wide and 120 px high at 600 x 400, with gaps of 3, 4, 5, 6 and 7 px between them. ?gaps=dark:
// black bars, and a white wall far behind. &off=<px>: how far to the right they stand. &turn=<degrees>: how far they are turned.
// ?band: the subject is a grey bar over the frame's lower half, from side to side, and behind it the far place is black up to 2 px above the bar's
// top edge and white from there up: each row is one colour.
// ?resample: a scene that declares `resample`; it draws the lens into a side target and copies that into its view. ?resample=direct: straight into the view.
// ?cut: the picture cuts at 1 s from a camera 1.5 to the left; `at` poses the shot of the picture's own time. ?cut=t: the shot of the time it is asked for.
// ?warm: the lens is warmed when it is made. ?life: it is warmed and disposed of, and then used. ?nofloat: no float targets.
// `__lens.set` holds what a test sets before it seeks. The camera and the subject pass through their places at 1 s, at `cameraV` and `subjectV`
// world units a second along x, so the picture at 1 s holds the still scene with everything in motion.
import "./no-float.js";
import * as THREE from "three";
import { createLens, createStage } from "../../../src/index.js";
import type { LensAir, LensOptions, SceneDef, Shot, Target } from "../../../src/index.js";
import { FULL_VERT, createQuad } from "../../../src/stage/composite.js";
import { readTarget } from "../../../src/stage/readback.js";
import { hashOf } from "./pixels.js";

const q = new URLSearchParams(location.search);

/** ?group: how far to the right of its group the subject's board stands. */
const GROUP_X = 1;

const set = {
  /** The shot's own values. Halation and edges are off here: their tests turn them on. */
  shot: { halation: 0, edges: 0 } as Partial<Shot>,
  subjectZ: -4,
  subjectVisible: true,
  subjectV: 0,
  cameraV: 0,
  /** Draws the far board into a layer of its own, "b", and the rest into "a". */
  join: false,
  ortho: false,
  zoom: 1,
  /** The camera's turn about its line of sight, in degrees: ?room's floor then runs along another border of the picture. */
  roll: 0,
  /** A mistake with a layer: a join that asks for one never drawn, or a "main" of half the size. */
  mistake: null as "missing" | "small" | null,
  /** The light of the subject's white checks, grey; null leaves them at 1. */
  bright: null as number | null,
  /** ?room: the shot has air. */
  air: false,
  /** ?glow=ball: the red light in the ball, per unit of length. */
  glow: 0,
  /** Leaves out the near board and the far one. */
  alone: false,
  /** Behind the subject alone: a black board at z = -12 for its right half, and nothing for its left, so the depth behind it steps at the middle. */
  step: false,
  /** Draws the place straight into the view, with no lens. */
  bare: false,
};

/** A board of square checks, `cols` by `rows`, each `cell` world units. Hard edges: the texture is not filtered. */
function board(cols: number, rows: number, cell: number, x: number, z: number): THREE.Mesh {
  const data = new Uint8Array(cols * rows * 4);
  for (let i = 0; i < cols * rows; i++) {
    const v = ((i % cols) + Math.floor(i / cols)) % 2 === 1 ? 255 : 0;
    data.set([v, v, v, 255], i * 4);
  }
  const map = new THREE.DataTexture(data, cols, rows);
  map.needsUpdate = true;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(cols * cell, rows * cell), new THREE.MeshBasicMaterial({ map }));
  mesh.position.set(x, 0, z);
  return mesh;
}

/**
 * ?room, in metres. A floor at y = -0.35 with a 20 cm box on it, 1.2 m off, and 2 cm to the box's left a lamp, a disc of light (8, 6, 3). Out of the
 * frame on the right stands a wall with one slot, and a light far behind the wall: no air in the frame is lit but the slab the slot lets in, at y 0.1
 * to 0.3 and z -1.5 to -2.5. Nothing else throws a shadow, and no surface takes light, so the shafts and the contact darkening are all that changes.
 */
function makeRoom() {
  const flat = (c: THREE.Color) => new THREE.MeshBasicMaterial({ color: c });
  const grey = (v: number) => new THREE.Color().setRGB(v, v, v);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), flat(grey(0.5)));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, -0.35, -3);
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), flat(grey(0.3)));
  box.position.set(-0.25, -0.25, -1.2);
  const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.05, 48), flat(q.has("bright") ? grey(Number(q.get("bright"))) : new THREE.Color().setRGB(8, 6, 3)));
  lamp.position.set(-0.42, -0.29, -1.12);
  // Drawn in the plane of x (which becomes -z) and y, then turned to face the light.
  const shape = new THREE.Shape([[-1, -2], [3.5, -2], [3.5, 2], [-1, 2]].map(([x, y]) => new THREE.Vector2(x, y)));
  shape.holes.push(new THREE.Path([[1.5, 0.1], [1.5, 0.3], [2.5, 0.3], [2.5, 0.1]].map(([x, y]) => new THREE.Vector2(x, y))));
  const wall = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  wall.rotation.y = Math.PI / 2;
  wall.position.x = 2;
  wall.castShadow = true;
  const light = new THREE.DirectionalLight();
  light.position.set(5, 0, -1.5);
  light.target.position.set(0, 0, -1.5);
  light.castShadow = true;
  light.shadow.mapSize.set(1024, 1024);
  Object.assign(light.shadow.camera, { left: -3, right: 3, top: 2, bottom: -2, near: 0.5, far: 8 });
  // One px of a surface whose shader divides by 0: no number (?bad=nan) or one without end (?bad=inf). It stands on the ray to the middle of "open".
  const speck = new THREE.Mesh(new THREE.PlaneGeometry(0.0021, 0.0021), new THREE.ShaderMaterial({
    uniforms: { uZero: { value: 0 }, uTop: { value: q.get("bad") === "inf" ? 1 : 0 } },
    vertexShader: "void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: "uniform float uZero;uniform float uTop;void main(){gl_FragColor=vec4(vec3(uTop/uZero),1.);}",
  }));
  speck.position.set(0.2396, -0.3338, -1.15);
  speck.visible = q.has("bad");
  const meshes = [floor, box, lamp, wall, speck];
  const rest = new THREE.Group().add(floor, lamp, wall, light, speck);
  if (!q.has("loose")) rest.add(light.target);
  const air: LensAir = { light, col: [0.6, 0.6, 0.6], ground: -0.35, fall: 2, far: 3, g: 0.3 };
  const dispose = (): void => {
    for (const m of meshes) {
      m.geometry.dispose();
      m.material.dispose();
    }
    light.dispose();
  };
  return { box, rest, air, dispose };
}

/** ?lines: upright white lines at z = -4, 4 px wide and 40 px high at 600 x 400. One px there is 0.00728 units. */
function makeLines(): THREE.Mesh {
  const px = 0.00728;
  const line = (x: number, y: number) => new THREE.Shape([[-2, -20], [2, -20], [2, 20], [-2, 20]].map(([a, b]) => new THREE.Vector2(x + (a as number), y + (b as number)).multiplyScalar(px)));
  const lines = new THREE.Mesh(new THREE.ShapeGeometry([line(0, 0), line(265, 170)]), new THREE.MeshBasicMaterial());
  lines.position.z = -4;
  return lines;
}

/** ?gaps, in px of the 600 x 400 picture from its middle: each gap's width, and where it starts. */
const PX = (8 * Math.tan(Math.PI / 9)) / 400;
const BAR = 14;
const GAPS = [3, 4, 5, 6, 7].map((width, i, all) => ({ width, from: all.slice(0, i).reduce((x, g) => x + BAR + g, -100) + BAR + Number(q.get("off") ?? 0) }));
const TURN = (Number(q.get("turn") ?? 0) * Math.PI) / 180;

function makeGaps(): THREE.Mesh {
  const last = GAPS.at(-1)!;
  const bars = [...GAPS.map((g) => g.from - BAR), last.from + last.width];
  const shapes = bars.map((x) => new THREE.Shape([[x, -60], [x + BAR, -60], [x + BAR, 60], [x, 60]].map(([a, b]) => new THREE.Vector2((a as number) * PX, (b as number) * PX))));
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shapes), new THREE.MeshBasicMaterial({ color: q.get("gaps") === "dark" ? 0x000000 : 0xffffff }));
  mesh.rotation.z = TURN;
  return mesh;
}

/** ?band. One px is 0.00728 units at z = -4, and three times that at z = -12. */
function makeBand(): { bar: THREE.Mesh; back: THREE.Mesh } {
  const px = 0.00728;
  const bar = new THREE.Mesh(new THREE.PlaneGeometry(6, 2).translate(0, -1, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.5, 0.5, 0.5) }));
  bar.position.z = -4;
  const back = new THREE.Mesh(new THREE.PlaneGeometry(18, 6).translate(0, 3 + 2 * 3 * px, 0), new THREE.MeshBasicMaterial());
  back.position.z = -12;
  return { bar, back };
}

/** ?resample: the side target's picture, as it is. */
const SIDE = /* glsl */ `
uniform sampler2D uS;
void main(){gl_FragColor=texelFetch(uS,ivec2(gl_FragCoord.xy),0);
#include <colorspace_fragment>
}`;

/** ?glow: red light in a ball of radius 0.3 m, up on the left; or a hook with a mistake that stands far from the function's name. */
const glowStrength = { value: 0 };
const GLOW: Record<string, NonNullable<LensOptions["airGlow"]>> = {
  ball: {
    glsl: "uniform float uBall;vec3 airGlow(vec3 p){return distance(p,vec3(-.6,.4,-2.))<.3?vec3(uBall,0.,0.):vec3(0.);}",
    // The lens has a uS and a uPx of its own, and must keep them.
    uniforms: { uBall: glowStrength, uS: { value: 0 }, uPx: { value: 0 } },
  },
  broken: { glsl: `float ball(){return missing;}${"\n".repeat(12)}vec3 airGlow(vec3 p){return vec3(ball());}`, uniforms: {} },
};

// Layer "a" where it drew, layer "b" where it did not, each with its own distance.
const JOIN = /* glsl */ `
uniform sampler2D uA;uniform sampler2D uB;uniform highp sampler2D uDA;uniform highp sampler2D uDB;uniform vec2 uNF;
float lin(float d){return uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x));}
void main(){ivec2 p=ivec2(gl_FragCoord.xy);vec4 a=texelFetch(uA,p,0);
  gl_FragColor=a.a>.5?vec4(a.rgb,lin(texelFetch(uDA,p,0).r)):vec4(texelFetch(uB,p,0).rgb,lin(texelFetch(uDB,p,0).r));}`;

let main: Target | null = null;
/** How many passes the last `lens.draw` ran, and how many programs every one so far has built. */
let passes = 0;
let built = 0;
/** How many of the subject's points the last `lens.draw` read. */
let pointsRead = 0;
/** What the lens said of the view's own target. */
let supported: boolean | null = null;
/** ?life: how many programs there were before the lens was made, once it was warm, and once it was disposed of. */
const life: number[] = [];

const def: SceneDef = {
  id: "lens",
  cost: "light",
  ...(q.has("resample") && { resample: true as const }),
  sheet: { scene: "lens", beats: [{ id: "only", drive: "time", cues: [] }] },
  create(ctx) {
    const r = ctx.renderer;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1.5, 0.1, 40);
    const near = board(9, 16, 0.1, -0.814, -2);
    const band = q.has("band") ? makeBand() : null;
    const middle = band ? band.bar : q.has("fill") ? board(24, 16, 0.2, 0, -4) : q.has("gaps") ? makeGaps() : q.has("lines") ? makeLines() : board(7, 13, 0.2, 0, -4);
    const own = (middle.material as THREE.MeshBasicMaterial).color.clone();
    // Read with no transform, the board's points would be half as wide and GROUP_X to the left, off most of what it shows.
    const room = q.has("room") ? makeRoom() : null;
    const subject = room?.box ?? (q.has("group") ? new THREE.Group() : middle);
    if (q.has("group")) {
      middle.position.set(GROUP_X, 0, 0);
      middle.scale.setScalar(2);
      middle.geometry.scale(0.5, 0.5, 1);
      subject.add(middle);
    }
    // The box the shutter's blur needs is read from these points on the processor, one at a time.
    const points = middle.geometry.getAttribute("position") as THREE.BufferAttribute;
    points.getX = (i) => (pointsRead++, points.array[i * 3] as number);
    const standin = q.has("standin") ? new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.6, 0)) : null;
    const wall = q.get("gaps") === "dark" ? new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshBasicMaterial()) : null;
    wall?.position.setZ(-12);
    const far = band ? band.back : wall ?? board(8, 15, 0.6, 4.6, -12);
    scene.add(near, subject, far);
    if (room) scene.add(room.rest);
    const pose = (t: number, c: THREE.Camera, s: THREE.Object3D): void => {
      c.position.x = set.cameraV * (t - 1);
      c.rotation.z = THREE.MathUtils.degToRad(set.roll);
      if (!room) s.position.set(set.subjectV * (t - 1) - (q.has("group") ? GROUP_X : 0), 0, set.subjectZ);
    };
    // The shutter's own camera and subject, so posing them leaves the picture's alone.
    const twin = { camera: new THREE.PerspectiveCamera(), subject: new THREE.Object3D() };
    const before = (t: number): number => (q.has("cut") && t < 1 ? -1.5 : 0);
    const programs = (): number => r.info.programs?.length ?? 0;
    life.push(programs());
    const lens = createLens(ctx, {
      ...(!q.has("noat") && { at: (t: number, now: number) => (pose(t, twin.camera, twin.subject), (twin.camera.position.x += before(q.get("cut") === "t" ? t : now)), twin) }),
      ...(q.has("own") && { ownBlur: Number(q.get("own")) }),
      ...(q.has("glow") && { airGlow: GLOW[q.get("glow") as string] as NonNullable<LensOptions["airGlow"]> }),
    });
    if (q.has("warm") || q.has("life")) lens.warm();
    life.push(programs());
    if (q.has("life")) lens.dispose();
    life.push(programs());
    const quad = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        vertexShader: "void main(){gl_Position=vec4(position.xy,0.,1.);}",
        fragmentShader: JOIN,
        uniforms: { uA: { value: null }, uB: { value: null }, uDA: { value: null }, uDB: { value: null }, uNF: { value: new THREE.Vector2(camera.near, camera.far) } },
        depthTest: false,
        depthWrite: false,
        blending: THREE.NoBlending,
      }),
    );
    quad.frustumCulled = false;
    const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const side = q.has("resample") && q.get("resample") !== "direct" ? ctx.target(2, 2) : null;
    const copy = { quad: createQuad(), material: new THREE.ShaderMaterial({ vertexShader: FULL_VERT, fragmentShader: SIDE, uniforms: { uS: { value: side?.texture ?? null } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending }) };
    const join: NonNullable<Shot["join"]> = (plate, layer) => {
      const u = quad.material.uniforms as Record<string, THREE.IUniform>;
      const [a, b] = [layer("a"), layer("b")];
      Object.assign(u["uA"]!, { value: a.texture });
      Object.assign(u["uB"]!, { value: b.texture });
      Object.assign(u["uDA"]!, { value: a.depthTexture });
      Object.assign(u["uDB"]!, { value: b.depthTexture });
      r.setRenderTarget(plate);
      r.render(quad, flat);
    };
    const farX = far.position.x;
    const place = (to: Target, boards: THREE.Object3D[]): void => {
      const { color } = middle.material as THREE.MeshBasicMaterial;
      if (set.bright === null) color.copy(own);
      else color.setScalar(set.bright);
      for (const b of [near, subject, far]) b.visible = boards.includes(b) && (b !== subject || set.subjectVisible);
      if (!band && !wall) {
        far.position.x = set.step ? 2.4 : farX;
        (far.material as THREE.MeshBasicMaterial).color.setScalar(set.step ? 0 : 1);
      }
      const was = { target: r.getRenderTarget(), shadows: r.shadowMap.enabled, type: r.shadowMap.type };
      if (room) r.shadowMap.enabled = !q.has("nomap");
      if (q.has("vsm")) r.shadowMap.type = THREE.VSMShadowMap;
      r.setRenderTarget(to);
      r.clear(true, true, true);
      r.render(scene, camera);
      r.shadowMap.enabled = was.shadows;
      r.shadowMap.type = was.type;
      r.setRenderTarget(was.target);
      subject.visible = set.subjectVisible;
    };
    let t = 0;
    return {
      camera,
      update(s) {
        t = s.t;
        pose(t, camera, subject);
        if (standin) pose(t, camera, standin);
        camera.zoom = set.zoom;
        camera.updateProjectionMatrix();
      },
      render(target) {
        const [w, h] = [target.width, target.height];
        const all = q.has("fill") || q.has("lines") || q.get("gaps") === "bright" || room || (set.alone && !set.step) ? [subject] : band || wall || set.step ? [subject, far] : [near, subject, far];
        const out = side ?? target;
        if (side && (side.width !== w || side.height !== h)) side.setSize(w, h);
        if (set.bare) return place(target, all);
        if (set.join) {
          place(lens.layer("a", w, h), all.filter((b) => b !== far));
          place(lens.layer("b", w, h), all.filter((b) => b === far));
        } else {
          const k = set.mistake === "small" ? 0.5 : 1;
          place((main = lens.layer("main", w * k, h * k)), all);
        }
        const seen = set.ortho ? (new THREE.OrthographicCamera() as unknown as THREE.PerspectiveCamera) : camera;
        glowStrength.value = set.glow;
        supported = lens.supported(out);
        const before = { frame: r.info.render.frame, programs: programs() };
        pointsRead = 0;
        lens.draw(out, { ...set.shot, ...(room && set.air && { air: room.air }), t, camera: seen, subject: standin ?? subject, ...(set.join && { join }), ...(set.mistake === "missing" && { join: (_, layer) => void layer("nowhere") }) });
        passes = r.info.render.frame - before.frame;
        built += programs() - before.programs;
        if (side) copy.quad.draw(r, copy.material, target);
      },
      dispose() {
        lens.dispose();
        room?.dispose();
        standin?.geometry.dispose();
        for (const b of [near, middle, far]) {
          b.geometry.dispose();
          const m = b.material as THREE.MeshBasicMaterial;
          m.map?.dispose();
          m.dispose();
        }
        quad.geometry.dispose();
        quad.material.dispose();
        copy.quad.dispose();
        copy.material.dispose();
      },
    };
  },
};

const el = document.getElementById("v") as HTMLElement;
/** Gives the view another box. The camera keeps its 3 to 2 frame, so ask for boxes of that shape. */
function resize(w: number, h: number): void {
  el.style.width = `${w}px`;
  el.style.height = `${h}px`;
}
const asked = q.get("size")?.split("x").map(Number);
if (asked) resize(asked[0] as number, asked[1] as number);

const stage = createStage();
stage.view(el, def);

type Picture = { w: number; h: number; data: Float32Array };
type Region = "near" | "subject" | "side" | "far" | "all" | "beam" | "under" | "over" | "gap" | "open" | "lamp" | "ball" | "right" | "low" | "beside" | "above" | "middle" | "corner" | "outline" | "outside" | "skirt" | "border" | "inward" | "footRight" | "footTop";

/** Regions in px of the 600 x 400 picture, symmetrical up and down. Each stays inside its board, clear of what blurs over its edge; "subject" also fits the subject at z = -8. "side" is the subject's right side at zoom 2.
 * ?room: "beam" looks along the lit slab, "under" and "over" miss it. "gap" is the floor 1 cm in front of the box, "open" the floor two box-widths off,
 * "lamp" the middle of the disc, "beside" the floor 2 to 6 px to its left, "above" the black just over the floor's far edge.
 * "ball" looks through the middle of ?glow=ball; "right" and "low" are the frame it is not in, less what the smoothing reaches.
 * "outline" holds the subject's left outline (at x = 204), "outside" is what lies 1 to 3 px beside it, and "skirt" the farther of those.
 * ?band: "border" is the frame's first pixel in the black row next to the white, "inward" the pixels after it.
 * ?lines: "middle" and "corner" hold one line each.
 * ?room, the camera turned: "footRight" and "footTop" are the middle of that border, 4 px deep, where a test brings the foot of the box.
 */
const REGIONS: Record<Region, [x0: number, x1: number, y0: number, y1: number]> = {
  near: [40, 160, 140, 260],
  subject: [260, 340, 160, 240],
  side: [410, 480, 160, 240],
  far: [440, 560, 140, 260],
  all: [0, 600, 0, 400],
  beam: [350, 560, 245, 265],
  under: [0, 600, 0, 190],
  over: [0, 600, 320, 400],
  gap: [165, 195, 23, 24],
  open: [405, 424, 30, 50],
  lamp: [82, 106, 46, 70],
  ball: [105, 165, 280, 340],
  right: [240, 600, 0, 400],
  low: [0, 600, 0, 210],
  beside: [63, 67, 54, 62],
  above: [300, 400, 175, 179],
  middle: [280, 320, 170, 230],
  corner: [545, 585, 345, 395],
  outline: [190, 220, 160, 240],
  outside: [201, 203, 140, 260],
  skirt: [201, 202, 140, 260],
  border: [0, 1, 201, 202],
  inward: [2, 22, 201, 202],
  footRight: [596, 600, 185, 215],
  footTop: [285, 315, 396, 400],
};

/** The view's picture before the finishing pass. */
function picture(): Picture {
  const p = (window as unknown as { __stage: { target(id: string): Picture | null } }).__stage.target("lens");
  if (!p) throw new Error("the view has no target");
  return p;
}

/** Calls `f` with the data index of every pixel of a region. */
function each(p: Picture, region: Region, f: (i: number, x: number, y: number) => void): void {
  const [x0, x1, y0, y1] = REGIONS[region].map((v) => Math.round((v * p.w) / 600)) as [number, number, number, number];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) f((y * p.w + x) * 4, x, y);
}

/** The largest step between neighbouring pixels in a region: across, up and down, or either. In red unless told (0 red, 1 green, 2 blue). */
function sharp(region: Region, way: "x" | "y" | "both" = "both", colour = 0): number {
  const p = picture();
  const [, x1, , y1] = REGIONS[region].map((v) => Math.round((v * p.w) / 600)) as [number, number, number, number];
  let most = 0;
  each(p, region, (i, x, y) => {
    const at = i + colour;
    const v = p.data[at] as number;
    if (way !== "y" && x + 1 < x1) most = Math.max(most, Math.abs((p.data[at + 4] as number) - v));
    if (way !== "x" && y + 1 < y1) most = Math.max(most, Math.abs((p.data[at + p.w * 4] as number) - v));
  });
  return most;
}

/** The largest difference in colour between two pictures of one size, in a region. */
function differ(a: Picture, b: Picture, region: Region): number {
  if (a.w !== b.w || a.h !== b.h) throw new Error(`pictures of ${a.w} x ${a.h} and ${b.w} x ${b.h}`);
  let most = 0;
  each(a, region, (i) => {
    // NaN fails every comparison, so it counts as the largest difference there is.
    for (let c = 0; c < 3; c++) {
      const d = Math.abs((a.data[i + c] as number) - (b.data[i + c] as number));
      most = Number.isNaN(d) ? Infinity : Math.max(most, d);
    }
  });
  return most;
}

let kept: Picture | null = null;

/** Over a region, for red, green and blue: the least and the most of the picture now, less the kept one, or as a share of it. */
function against(region: Region, how: "less" | "share"): { least: number[]; most: number[] } {
  const now = picture();
  const [least, most] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  each(now, region, (i) => {
    for (let c = 0; c < 3; c++) {
      const [a, b] = [now.data[i + c] as number, (kept as Picture).data[i + c] as number];
      const d = how === "less" ? a - b : a / b;
      least[c] = Math.min(least[c] as number, d);
      most[c] = Math.max(most[c] as number, d);
    }
  });
  return { least, most };
}

(window as unknown as Record<string, unknown>)["__lens"] = {
  set,
  resize,
  sharp,
  /** Keeps the picture now, for `fromKept`. */
  keep: () => void (kept = picture()),
  fromKept: (region: Region) => differ(kept as Picture, picture(), region),
  against,
  /** ?room, the box out of the frame: the least share of the kept picture's light left, over every pixel that shows the floor (Infinity: none does). All else is black. */
  onFloor(): number {
    const now = picture();
    const was = kept as Picture;
    let least = Infinity;
    each(now, "all", (i) => {
      if ((was.data[i] as number) > 0.1) least = Math.min(least, (now.data[i] as number) / (was.data[i] as number));
    });
    return least;
  },
  /** The most light on the black round the subject at z = -4, in every pixel its board does not touch. */
  around() {
    const p = picture();
    const t = 4 * Math.tan((20 * Math.PI) / 180);
    const [x, y] = [0.7 / (t * 1.5), 1.3 / t];
    const out = (i: number, n: number, half: number): boolean => i + 1 <= (n * (1 - half)) / 2 || i >= (n * (1 + half)) / 2;
    let most = 0;
    each(p, "all", (i, px, py) => {
      if (out(px, p.w, x) || out(py, p.h, y)) most = Math.max(most, p.data[i] as number, p.data[i + 1] as number, p.data[i + 2] as number);
    });
    return most;
  },
  /** ?gaps: for each gap, narrowest first, the most light that differs from the kept picture's, over the pixels that show only what is behind it there. */
  inGaps() {
    const [now, was] = [picture(), kept as Picture];
    const behind = q.get("gaps") === "dark" ? 1 : 0;
    const most = GAPS.map(() => 0);
    each(now, "all", (i, x, y) => {
      if (Math.abs((was.data[i] as number) - behind) > 0.001) return;
      const [a, b] = [x + 0.5 - now.w / 2, y + 0.5 - now.h / 2];
      const [u, v] = [a * Math.cos(TURN) + b * Math.sin(TURN), b * Math.cos(TURN) - a * Math.sin(TURN)];
      const k = GAPS.findIndex((g) => u > g.from && u < g.from + g.width);
      if (k >= 0 && Math.abs(v) < 50) most[k] = Math.max(most[k] as number, Math.abs((now.data[i] as number) - behind));
    });
    return most;
  },
  passes: () => passes,
  built: () => built,
  pointsRead: () => pointsRead,
  supported: () => supported,
  life: () => life,
  /** Over a region, for red, green and blue: the mean. */
  mean(region: Region) {
    const p = picture();
    const sum = [0, 0, 0];
    let n = 0;
    each(p, region, (i) => {
      n++;
      for (let c = 0; c < 3; c++) sum[c] = (sum[c] as number) + (p.data[i + c] as number);
    });
    return sum.map((v) => v / n);
  },
  /** The largest difference between red and blue in a region. */
  fringe(region: Region) {
    const p = picture();
    let most = 0;
    each(p, region, (i) => void (most = Math.max(most, Math.abs((p.data[i] as number) - (p.data[i + 2] as number)))));
    return most;
  },
  fromLayer: () => differ(readTarget(stage.renderer, main as Target, (main as Target).texture.type === THREE.HalfFloatType), picture(), "all"),
  finite: () => picture().data.every(Number.isFinite),
  hash: () => hashOf(picture().data),
};
