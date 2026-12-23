// `?look=real` only: the signs that people live in the town. Shopfronts, street furniture, what is left against a wall, the dirt in the
// corners, cables and signs. lifeplan.ts says where each thing stands, lifekit.ts makes its shape, lifesigns.ts paints its picture; here
// they become a few draws: one solid mesh for each stretch of the lane, the town's lamps and trees as instances, the dark under things and
// the light that windows throw. The night's lamplight itself is night.ts's map, made from the lamps this plan sets. No three.js light is added.
// Placed from the town's own layout by a seeded hash (never Math.random). Every number is by eye.
import type * as T from "three";
import { Kit, draw } from "./lifekit.js";
import { signPicture } from "./lifesigns.js";
import { GROUND, UPM, lifePlan, type LifeAt, type LifePlan } from "./lifeplan.js";
import type { HouseAt } from "./houses.js";
import { KIT_NEAR_Z } from "./kitlane.js";
import type { Pictures } from "./surfaces.js";
export { lampField } from "./night.js";

export type Life = { group: T.Group; plan: LifePlan; update(time: number, camera: T.Camera): void };
type V = [number, number, number];

/** Puts pieces of the plan into one geometry, in the town's units. */
export function buildLife(THREE: typeof T, items: readonly LifeAt[]): T.BufferGeometry {
  const k = new Kit(THREE);
  for (const i of items) k.in(i.at, [i.tilt, i.turn, 0], () => draw(k, i.kind, i.args), UPM * i.s);
  return k.geometry();
}

const NOISE = /* glsl */ `
float lfH(vec3 p){uvec3 q=uvec3(ivec3(p))*uvec3(1597334673u,3812015801u,2798796415u);uint n=(q.x^q.y^q.z)*1597334673u;n^=n>>15;n*=2798796415u;n^=n>>13;return float(n>>8)/16777216.;}
float lfN(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(mix(lfH(i),lfH(i+vec3(1,0,0)),f.x),mix(lfH(i+vec3(0,1,0)),lfH(i+vec3(1,1,0)),f.x),f.y),
  mix(mix(lfH(i+vec3(0,0,1)),lfH(i+vec3(1,0,1)),f.x),mix(lfH(i+vec3(0,1,1)),lfH(i+vec3(1,1,1)),f.x),f.y),f.z);}
`;

/** The one surface of the street's life: each piece's own colour, worn by what it is made of (lifekit.ts KIND), dirtier near the ground.
 * It fades its fine grain with distance, so nothing shimmers. */
function lifeMaterial(THREE: typeof T, map: T.Texture, dawn: boolean): T.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, map, vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide });
  m.name = dawn ? "Life" : "LifeNight";
  m.onBeforeCompile = (s) => {
    s.uniforms["uLfGlow"] = { value: dawn ? 0.62 : 1.5 };
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 sk;attribute vec3 lp;varying vec4 vSk;varying vec3 vLp;varying float vLfY;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSk=sk;vLp=lp;")
      .replace("#include <project_vertex>", "#include <project_vertex>\n#ifdef USE_INSTANCING\nvLfY=(modelMatrix*instanceMatrix*vec4(transformed,1.)).y;\n#else\nvLfY=(modelMatrix*vec4(transformed,1.)).y;\n#endif");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec4 vSk;varying vec3 vLp;varying float vLfY;uniform float uLfGlow;\n" + NOISE)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
float lfK=floor(vSk.w+.5),lfRo=vSk.x,lfMe=vSk.y;vec3 lfGlow=diffuseColor.rgb*vSk.z*uLfGlow;
{float px=length(fwidth(vLp));float fine=1.-smoothstep(.004,.02,px),mid=1.-smoothstep(.03,.14,px);
 float big=lfN(vLp*3.1),grit=lfN(vLp*60.);vec3 c=diffuseColor.rgb;
 if(lfK==1.){float g=lfN(vec3(vLp.x*3.,vLp.yz*70.)),g2=lfN(vec3(vLp.x*1.3,vLp.yz*17.));c*=mix(1.,.62+.7*g,fine*.8)*mix(1.,.7+.55*g2,mid);c=mix(c,vec3(dot(c,vec3(.33)))*1.15,.35*big);}
 else if(lfK==0.){float chip=smoothstep(.76,.82,lfN(vLp*34.)*.62+big*.45);c*=.82+.34*big;c=mix(c,vec3(.2,.17,.135),chip*.5*mid);lfRo=min(1.,lfRo+.3*chip+.18*big);}
 else if(lfK==2.){float ru=smoothstep(.45,.75,lfN(vLp*13.)*.55+big*.55);c=mix(c,vec3(.13,.062,.03)*(.7+.7*grit),ru*.7);lfRo=mix(lfRo,.95,ru);lfMe*=1.-ru;}
 else if(lfK==3.){float wv=sin(vLp.x*520.)*sin(vLp.y*520.);c*=.8+.32*big+.1*wv*fine;}
 else if(lfK==5.){c*=.66+.6*big;c*=mix(1.,.8+.4*grit,fine);}
 float lo=smoothstep(${GROUND.setts.toFixed(3)}-.01,${GROUND.setts.toFixed(3)}+.085,vLfY+.02*big);
 if(lfK!=4.&&lfK!=6.)c=mix(c*vec3(.5,.46,.4),c,max(lo,.15));
 diffuseColor.rgb=c;}`,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=clamp(lfRo,.05,1.);")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor=lfMe;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=lfGlow;");
  };
  m.customProgramCacheKey = () => "life" + (dawn ? "" : "-night");
  return m;
}

/** Soft patches on the ground: full in the middle, nothing at the rim. Colour is the patch's strength, faded at its rim. */
function patches(THREE: typeof T, list: readonly { at: V; hx: number; hz: number; turn: number; k: number; wall?: number }[]): T.BufferGeometry {
  const pos: number[] = [];
  const a: number[] = [];
  const N = 16;
  const rings = [0, 0.45, 0.7, 0.87, 1];
  const fall = [1, 0.8, 0.42, 0.12, 0];
  for (const p of list) {
    const [c, s] = [Math.cos(p.turn), Math.sin(p.turn)];
    // A rounded square: the shape of a thing's foot, softened.
    const at = (r: number, i: number): V => {
      const t = (i / N) * Math.PI * 2;
      const q = Math.pow(Math.abs(Math.cos(t)) ** 4 + Math.abs(Math.sin(t)) ** 4, -0.25);
      const [x, z] = [Math.cos(t) * q * r * p.hx, Math.sin(t) * q * r * p.hz];
      if (p.wall !== undefined) return [p.at[0] + x * Math.cos(p.wall), p.at[1] + z, p.at[2] - x * Math.sin(p.wall)];
      return [p.at[0] + x * c + z * s, p.at[1], p.at[2] - x * s + z * c];
    };
    for (let r = 0; r + 1 < rings.length; r++)
      for (let i = 0; i < N; i++) {
        const q: [V, number][] = [[at(rings[r]!, i), fall[r]!], [at(rings[r + 1]!, i), fall[r + 1]!], [at(rings[r + 1]!, i + 1), fall[r + 1]!], [at(rings[r]!, i + 1), fall[r]!]];
        for (const j of [0, 2, 1, 0, 3, 2]) {
          pos.push(...q[j]![0]);
          a.push(q[j]![1] * p.k);
        }
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("aK", new THREE.Float32BufferAttribute(a, 1));
  g.computeBoundingSphere();
  return g;
}

/** A material that only scales what is already drawn: `light` 0 darkens it (the dark under a thing), or adds that colour's share of it
 * (light falling on it). It leaves the picture's alpha alone (the culvert's opening is drawn with it). */
function patchMaterial(THREE: typeof T, light: readonly [number, number, number] | null): T.ShaderMaterial {
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -8,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: light ? THREE.DstColorFactor : THREE.ZeroFactor,
    blendDst: light ? THREE.OneFactor : THREE.SrcColorFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    uniforms: { uC: { value: new THREE.Vector3(...(light ?? [0, 0, 0])) } },
    vertexShader: "attribute float aK;varying float vK;void main(){vK=aK;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: light ? "uniform vec3 uC;varying float vK;void main(){gl_FragColor=vec4(uC*vK,1.);}" : "varying float vK;void main(){gl_FragColor=vec4(vec3(1.-vK),1.);}",
  });
  m.name = light ? "LifeSpill" : "LifeContact";
  return m;
}

// ---- the chimneys' smoke ----

/** Thin smoke from the chimneys where a fire is lit: a ribbon each that faces the eye, leans with the wind and frays as it climbs. Its
 * shape is a function of the take's clock alone. */
function smoke(THREE: typeof T, from: readonly V[], dawn: boolean): { mesh: T.InstancedMesh; at(time: number): void } {
  const uT = { value: 0 };
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    uniforms: { uT, uC: { value: dawn ? new THREE.Vector3(0.62, 0.58, 0.56) : new THREE.Vector3(0.016, 0.019, 0.026) }, uA: { value: dawn ? 0.8 : 0.45 } },
    vertexShader: `uniform float uT;varying vec2 vU;varying float vS;
void main(){vec3 o=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz;float s=fract(o.x*7.13+o.z*3.71);vS=s;float h=position.y;vU=vec2(position.x,h);
  float len=1.5+1.3*s;vec3 p=o+vec3(.55*h*h*len+.07*h*sin(h*7.-uT*.9+s*20.),h*len,.12*h*h*len+.05*h*sin(h*5.-uT*.7+s*31.));
  vec3 v=normalize(cameraPosition-p);vec3 e=normalize(cross(vec3(-.6*h,1.,0.),v));p+=e*position.x*(.035+.3*h);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: `uniform float uT;uniform vec3 uC;uniform float uA;varying vec2 vU;varying float vS;
${NOISE}
void main(){vec2 q=vec2(vU.x*(.6+1.2*vU.y),vU.y*5.-uT*.55);float n=lfN(vec3(q*1.6+40.,vS*30.))*.6+lfN(vec3(q*3.7+80.,vS*50.))*.4;
  float e=1.-abs(vU.x*2.);float a=smoothstep(0.,.6,e*(1.-.35*vU.y))*smoothstep(.12+.3*vU.y,.65,n)*(1.-vU.y)*(1.-vU.y)*smoothstep(0.,.03,vU.y);gl_FragColor=vec4(uC,a*uA);}`,
  });
  m.name = "LifeSmoke";
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1, 1, 14).translate(0, 0.5, 0), m, from.length);
  const at = new THREE.Matrix4();
  from.forEach((p, i) => mesh.setMatrixAt(i, at.makeTranslation(...p)));
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.name = "life:smoke";
  return { mesh, at: (time) => void (uT.value = time) };
}

/** A soft ball of lit air round each lamp, drawn facing the eye. */
function halos(THREE: typeof T, plan: Pick<LifePlan, "lamps">, size: number, k: number): T.InstancedMesh {
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    uniforms: { uK: { value: k } },
    vertexShader:
      "varying vec2 vP;varying float vD;void main(){vP=position.xy*2.;vec4 c=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);float s=length(instanceMatrix[0].xyz);c.xy+=position.xy*s;c.z+=.12;vD=-c.z;gl_Position=projectionMatrix*c;}",
    fragmentShader:
      "varying vec2 vP;varying float vD;uniform float uK;void main(){float r=length(vP);float a=max(0.,1.-r);a=a*a*.35+pow(a,7.)*1.3;gl_FragColor=vec4(vec3(1.,.55,.2)*a*uK*exp(-vD*.035),1.);}",
  });
  m.name = "LifeHalo";
  const o = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), m, plan.lamps.length);
  const at = new THREE.Matrix4();
  plan.lamps.forEach((l, i) => o.setMatrixAt(i, at.makeScale(size * l.k, size * l.k, size * l.k).setPosition(l.at[0], l.at[1] + 0.03, l.at[2])));
  o.computeBoundingSphere();
  o.renderOrder = 5;
  return o;
}

export function makeLife(THREE: typeof T, houses: readonly HouseAt[], pics: Pictures, dawn: boolean): Life {
  const plan = lifePlan(THREE, houses);
  const group = new THREE.Group();
  group.name = "life";
  const mat = lifeMaterial(THREE, signPicture(THREE), dawn);
  const add = (g: T.BufferGeometry, name: string, cast: boolean): T.Mesh => {
    const o = new THREE.Mesh(g, mat);
    o.name = "life:" + name;
    o.castShadow = cast;
    o.receiveShadow = true;
    group.add(o);
    return o;
  };
  // The lane in stretches, each its own draw, so what the camera is past is not drawn.
  const lane = plan.items.filter((i) => i.side !== "town");
  const cuts = [Infinity, -20, -25.4, -29.95, -32.4, -Infinity];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const these = lane.filter((p) => p.at[2] <= cuts[i]! && p.at[2] > cuts[i + 1]!);
    if (these.length) add(buildLife(THREE, these), "lane" + i, true);
  }
  // The town's lamps, and three trees, each drawn many times.
  const town = plan.items.filter((i) => i.side === "town");
  const far: T.Object3D[] = [];
  const kinds = new Map<string, LifeAt[]>();
  for (const i of town) {
    const k = i.kind + (i.kind === "tree" ? (i.args.n ?? 0) : "");
    kinds.set(k, [...(kinds.get(k) ?? []), i]);
  }
  for (const [name, list] of kinds) {
    const first = list[0]!;
    const one = buildLife(THREE, [{ ...first, at: [0, 0, 0], turn: 0, args: first.kind === "tree" ? { ...first.args, h: 9 } : first.args }]);
    const o = new THREE.InstancedMesh(one, mat, list.length);
    o.name = "life:" + name;
    const e = new THREE.Euler();
    const q = new THREE.Quaternion();
    list.forEach((i, n) => {
      const s = i.kind === "tree" ? (i.args.h ?? 9) / 9 : 1;
      o.setMatrixAt(n, new THREE.Matrix4().compose(new THREE.Vector3(...i.at), q.setFromEuler(e.set(0, i.turn, 0)), new THREE.Vector3(s, s, s)));
    });
    o.computeBoundingSphere();
    o.receiveShadow = true;
    group.add(o);
    far.push(o);
  }
  // The dark under each thing: a tight one where it touches and a wide faint one round it.
  const lift = (i: LifeAt): number => (i.side === "setts" && i.at[2] < KIT_NEAR_Z ? 0.0095 : 0.004);
  const under = plan.items
    .filter((i) => i.foot && i.side !== "town" && i.at[1] < -8.7)
    .flatMap((i) => {
      const at: V = [i.at[0], i.at[1] + lift(i), i.at[2]];
      const [hx, hz] = [i.foot![0] * UPM * i.s, i.foot![1] * UPM * i.s];
      return [
        { at, hx: hx * 1.1 + 0.012, hz: hz * 1.1 + 0.012, turn: i.turn, k: 0.55 },
        { at, hx: hx * 1.3 + 0.05, hz: hz * 1.3 + 0.05, turn: i.turn, k: 0.3 },
      ];
    });
  const dark = new THREE.Mesh(patches(THREE, under), patchMaterial(THREE, null));
  dark.name = "life:contact";
  dark.renderOrder = 1;
  const spill = new THREE.Mesh(patches(THREE, plan.spills.map((s) => ({ at: [s.at[0], s.at[1] + (s.wall === undefined ? 0.011 : 0), s.at[2]] as V, hx: s.hx, hz: s.hz, turn: 0, k: s.k, ...(s.wall === undefined ? {} : { wall: s.wall }) }))), patchMaterial(THREE, dawn ? [1.5, 0.75, 0.25] : [5, 2.6, 0.9]));
  spill.name = "life:spill";
  spill.renderOrder = 2;
  group.add(dark, spill);
  group.add(halos(THREE, plan, dawn ? 0.42 : 1.1, dawn ? 0.12 : 0.5));
  const reek = smoke(THREE, plan.fires, dawn);
  group.add(reek.mesh);
  far.push(reek.mesh);
  return {
    group,
    plan,
    update(time, camera) {
      reek.at(time);
      // Down in the lane the houses hide the other streets, so their lamps and trees are not drawn.
      for (const o of far) o.visible = camera.position.y > GROUND.setts + 0.9;
    },
  };
}
