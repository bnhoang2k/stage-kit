// The room behind the cottage door, for change G. The second desk, under a lamp at night, framed like the first.
// The desk and lamp are lifted from a throwaway three.js code desk, built in metres and scaled to the letter.
// Its walls face inward only, so from outside, through the gap under the door, the camera sees the floor and the lamp's light on it.
import type * as T from "three";
import type { Pictures } from "./surfaces.js";
import { Set3 } from "./set.js";
import { chair, cloth, curtainGeometry, madeOf, rugMaterial, thingMats, things, wall, wood } from "./roomkit.js";
import { DESK, DOOR, HOUSE, SILL } from "./route.js";

const K = 2.316; // units a metre
type V = [number, number, number];
export type Kit = { Rounded?: new (w: number, h: number, d: number, segments: number, radius: number) => T.BufferGeometry };

/** The code desk and its lamp, in metres; the desk's top at y 0.75. */
function codeDesk(THREE: typeof T, pics: Pictures, kit: Kit): { g: T.Group; bulb: T.Object3D; lining: T.MeshBasicMaterial; bulbMat: T.MeshBasicMaterial } {
  const g = new THREE.Group();
  const top = pics.of("DeskOak");
  const leg = pics.of("DeskOakLeg");
  const side = pics.of("DeskOakSide");
  const box = (a: V, b: V, m: T.Material, r: number): void => {
    const s = b.map((v, i) => v - a[i]!) as V;
    const geo = kit.Rounded ? new kit.Rounded(s[0], s[1], s[2], 4, r) : new THREE.BoxGeometry(...s);
    const o = new THREE.Mesh(geo, m);
    o.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    o.castShadow = o.receiveShadow = true;
    g.add(o);
  };
  box([-0.6, 0.725, -0.3], [0.6, 0.75, 0.3], top, 0.006);
  box([-0.525, 0.625, 0.2375], [-0.2005, 0.725, 0.2575], top, 0.0015);
  box([0.2005, 0.625, 0.2375], [0.525, 0.725, 0.2575], top, 0.0015);
  box([-0.2005, 0.709, 0.2375], [0.2005, 0.725, 0.2575], top, 0.001);
  box([-0.2005, 0.625, 0.2375], [0.2005, 0.639, 0.2575], top, 0.001);
  box([-0.198, 0.6405, -0.09], [0.198, 0.7075, 0.2605], top, 0.0035);
  box([-0.525, 0.625, -0.2575], [0.525, 0.725, -0.2375], top, 0.0015);
  for (const x of [-0.5475, 0.5475]) {
    box([x - 0.01, 0.625, -0.225], [x + 0.01, 0.725, 0.225], side, 0.0015);
    for (const z of [-0.2475, 0.2475]) box([x - 0.0225, 0, z - 0.0225], [x + 0.0225, 0.725, z + 0.0225], leg, 0.003);
  }
  const V3 = (x: number, y: number, z: number): T.Vector3 => new THREE.Vector3(x, y, z);
  const brass = pics.of("Brass");
  const lathe = (pts: number[][], m: T.Material, seg = 48): T.Mesh => new THREE.Mesh(new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg), m);
  const knob = lathe([[0, 0], [0.008, 0], [0.006, 0.006], [0.005, 0.014], [0.009, 0.02], [0.0135, 0.026], [0.0125, 0.031], [0.007, 0.0335], [0, 0.034]], brass);
  knob.rotation.x = Math.PI / 2;
  knob.position.set(0, 0.674, 0.2605);
  g.add(knob);
  const paint = pics.of("LampPaint");
  const iron = pics.of("LampIron");
  const L = new THREE.Group();
  L.position.set(-0.2, 0.75, -0.14);
  g.add(L);
  const foot = lathe([[0, 0], [0.083, 0], [0.085, 0.002], [0.085, 0.009], [0.082, 0.014], [0.06, 0.02], [0.024, 0.024], [0.016, 0.028], [0.014, 0.034], [0, 0.035]], iron, 96);
  foot.castShadow = true;
  L.add(foot);
  const rod = (a: T.Vector3, b: T.Vector3, r: number, m: T.Material): void => {
    const d = b.clone().sub(a);
    const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 24), m);
    o.position.copy(a).add(b).multiplyScalar(0.5);
    o.quaternion.setFromUnitVectors(V3(0, 1, 0), d.normalize());
    o.castShadow = true;
    L.add(o);
  };
  const p0 = V3(0, 0.03, 0);
  const p1 = V3(-0.058, 0.257, -0.069);
  const p2 = V3(0.103, 0.293, 0.124);
  const n = V3(0.767, 0, -0.643);
  for (const k of [-0.009, 0.009]) {
    const o = n.clone().multiplyScalar(k);
    rod(p0.clone().add(o), p1.clone().add(o), 0.004, paint);
    rod(p1.clone().add(o), p2.clone().add(o), 0.004, paint);
  }
  for (const p of [p0, p1, p2]) {
    rod(p.clone().addScaledVector(n, -0.017), p.clone().addScaledVector(n, 0.017), 0.0085, iron);
    rod(p.clone().addScaledVector(n, 0.016), p.clone().addScaledVector(n, 0.021), 0.006, brass);
  }
  const d = V3(0.321, -0.866, 0.383).normalize();
  const pts = [[0.012, -0.018], [0.02, -0.016], [0.024, 0.012], [0.026, 0.03], [0.032, 0.05], [0.046, 0.085], [0.06, 0.13], [0.0645, 0.15], [0.066, 0.152], [0.064, 0.1525], [0.059, 0.131], [0.044, 0.085], [0.03, 0.05], [0.023, 0.03]];
  const shadeMat = paint.clone();
  shadeMat.side = THREE.DoubleSide;
  const lining = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 0.9, 0.45), side: THREE.DoubleSide });
  for (const o of [lathe(pts.slice(0, 10), shadeMat, 96), lathe(pts.slice(9), lining, 96)]) {
    o.position.copy(p2);
    o.quaternion.setFromUnitVectors(V3(0, 1, 0), d);
    o.castShadow = o.material === shadeMat;
    L.add(o);
  }
  const bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 6.6, 3.2) });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.025, 32, 24), bulbMat);
  bulb.position.set(0.1547, 0.1598, 0.1843);
  L.add(bulb);
  return { g, bulb, lining, bulbMat };
}

/** real: `?look=real`: the same desk and lamp in a room someone lives in (dress). */
export function makeRoom2(THREE: typeof T, pics: Pictures, kit: Kit, real = false): { s: Set3; at(t: number): void } {
  const s = new Set3(THREE, 0x05070b, real ? [0x44567e, 0x4a2c18, 0.24] : [0x2a3350, 0x120a06, 0.3], pics.paper, real);
  const x0 = HOUSE.x0 + 0.4;
  const x1 = HOUSE.x1 - 0.4;
  const zf = HOUSE.z0 + 0.4; // the front wall's inner face
  const zb = HOUSE.z1 - 0.4;
  const H = HOUSE.eaves;
  const plane = (w: number, h: number, mat: T.Material, at: V, turn: V): T.Mesh => {
    const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    o.position.set(...at);
    o.rotation.set(...turn);
    o.receiveShadow = true;
    s.scene.add(o);
    return o;
  };
  // The floor runs out under the door to the wall's outer face, so it shows through the gap.
  plane(x1 - x0, zb - DOOR.z, pics.of("Boards"), [(x0 + x1) / 2, SILL, (DOOR.z + zb) / 2], [-Math.PI / 2, 0, 0]);
  const lime = pics.of("Limewash");
  plane(x1 - x0, H, lime, [(x0 + x1) / 2, SILL + H / 2, zb], [0, Math.PI, 0]);
  plane(zb - zf, H, lime, [x0, SILL + H / 2, (zf + zb) / 2], [0, Math.PI / 2, 0]);
  plane(zb - zf, H, lime, [x1, SILL + H / 2, (zf + zb) / 2], [0, -Math.PI / 2, 0]);
  plane(x1 - x0, zb - zf, lime, [(x0 + x1) / 2, SILL + H, (zf + zb) / 2], [Math.PI / 2, 0, 0]);
  // The front wall from inside (it faces +z, so from outside it is not drawn), with the door's opening.
  const front = new THREE.Shape();
  front.moveTo(x0, 0).lineTo(x1, 0).lineTo(x1, H).lineTo(x0, H).closePath();
  const hole = new THREE.Path();
  hole.moveTo(DOOR.x - DOOR.w / 2, 0).lineTo(DOOR.x - DOOR.w / 2, DOOR.h).lineTo(DOOR.x + DOOR.w / 2, DOOR.h).lineTo(DOOR.x + DOOR.w / 2, 0).closePath();
  front.holes.push(hole);
  const fw = new THREE.Mesh(new THREE.ShapeGeometry(front), lime);
  fw.position.set(0, SILL, zf);
  s.scene.add(fw);
  // The door as the coast has it, and its reveal: seen from outside only through the gap, it must match.
  const paint = pics.of("DoorPaint");
  // Its underside faces the floor, where no lamp reaches it, and the room has no fill: it drew pure black, a dark band
  // across the picture as the camera passes under. Real light comes back off the lit boards, so it gets that dim warm glow.
  const under = real ? doorEdge(THREE) : new THREE.MeshBasicMaterial({ color: 0x4a3020 });
  const door = new THREE.Mesh(new THREE.BoxGeometry(DOOR.w, DOOR.h - DOOR.gap, 0.12), [paint, paint, paint, under, paint, paint]);
  door.position.set(DOOR.x, SILL + DOOR.gap + (DOOR.h - DOOR.gap) / 2, DOOR.z + 0.06);
  door.castShadow = door.receiveShadow = true;
  s.scene.add(door);
  for (const dx of [-1, 1]) plane(zf - DOOR.z, DOOR.h, lime, [DOOR.x + (dx * DOOR.w) / 2, SILL + DOOR.h / 2, (zf + DOOR.z) / 2], [0, (-dx * Math.PI) / 2, 0]);
  // A window behind the desk, night outside.
  const night = new THREE.MeshBasicMaterial({ color: 0x0a1226 });
  // `?look=real`: its sill stands lower, so the night still shows over the desk when the letter is down.
  const [wh, wy] = real ? [2.9, 3.35] : [2.4, 3.6];
  plane(1.8, wh, night, [DESK.x + 0.4, SILL + wy, zb - 0.01], [0, Math.PI, 0]);
  const frame = pics.of("DoorPaint");
  for (const [w, h, dx, dy] of [[1.95, 0.1, 0, wh / 2], [1.95, 0.1, 0, -wh / 2], [1.95, 0.08, 0, 0], [0.1, wh + 0.1, 0.92, 0], [0.1, wh + 0.1, -0.92, 0], [0.07, wh, 0, 0]] as const) {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.08), frame);
    o.position.set(DESK.x + 0.4 + dx, SILL + wy + dy, zb - 0.05);
    s.scene.add(o);
  }

  // The desk, its back to the window, and the lamp: one light that casts and one that does not.
  const desk = codeDesk(THREE, pics, kit);
  desk.g.scale.setScalar(K);
  desk.g.position.set(DESK.x, SILL, DESK.z);
  desk.g.rotation.y = Math.PI;
  s.scene.add(desk.g);
  desk.g.updateMatrixWorld(true);
  const bulb = desk.bulb.getWorldPosition(new THREE.Vector3());
  const spot = new THREE.SpotLight(0xffc283, 2.3 * 12, 0, 1.1, 0.85, 1.7);
  spot.position.copy(bulb);
  spot.target.position.set(DESK.x + 0.2, DESK.top, DESK.z - 0.6);
  spot.castShadow = true;
  spot.shadow.mapSize.set(2048, 2048);
  spot.shadow.camera.near = 0.05;
  spot.shadow.camera.far = 14;
  spot.shadow.bias = -0.0006;
  spot.shadow.normalBias = 0.01;
  spot.shadow.radius = 4;
  const glow = new THREE.PointLight(0xffb066, 3, 0, 2);
  glow.position.copy(bulb).add(new THREE.Vector3(0, 0.1, -0.2));
  // The lamp's light, thrown back off the desk and the floor, reaches the door: the gold line seen from outside.
  const spill = new THREE.PointLight(0xffa860, 2.2, 0, 2);
  spill.position.set(DESK.x - 0.3, SILL + 0.8, DESK.z - 2.4);
  s.scene.add(spot, spot.target, glow, spill);
  if (real) dress(THREE, s, desk, { spot, glow, spill, night, bulb });
  return {
    s,
    at() {},
  };
}

/** The night outside the second window: a hill, a few stars behind thin cloud, and one other lit window a long way off. */
function outside(THREE: typeof T): T.ShaderMaterial {
  return new THREE.ShaderMaterial({
    fog: false,
    vertexShader: "varying vec2 vQ;void main(){vQ=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `varying vec2 vQ;float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),f.x),f.y);}
float fb(vec2 p){return .5*n(p)+.25*n(p*2.1+3.)+.125*n(p*4.3+7.)+.125*n(p*8.7);}
void main(){vec2 q=vQ*vec2(1.8,2.9)-vec2(0.,.5);vec3 c=mix(vec3(.026,.042,.085),vec3(.007,.013,.034),smoothstep(.3,2.2,q.y));
float cl=smoothstep(.42,.7,fb(q*vec2(1.1,2.6)+4.));c+=cl*vec3(.02,.027,.042)*(1.2-q.y*.35);vec2 g=q*17.;vec2 s=floor(g);float st=step(.93,h(s))*(1.-smoothstep(.03,.09,length(fract(g)-.25-.5*vec2(h(s+3.),h(s+5.)))));c+=st*vec3(.5,.55,.65)*(1.-cl)*h(s+9.)*.6;
float hill=.72+.18*sin(q.x*1.6+.6)+.05*fb(q*9.);float tr=hill+.16*pow(n(vec2(q.x*11.,1.)),2.)*step(.3,n(vec2(q.x*2.3,5.)));c=mix(c,vec3(.0055,.008,.013),1.-smoothstep(-.006,.006,q.y-tr));
float h2=.44+.1*sin(q.x*2.7+2.)+.03*fb(q*13.);c=mix(c,mix(vec3(.0042,.006,.0095),vec3(.0022,.003,.0048),smoothstep(-.5,.45,q.y)),1.-smoothstep(-.006,.006,q.y-h2));
vec2 w=q-vec2(1.27,.6);vec2 a=abs(w)-vec2(.02,.026);float d=max(a.x,a.y);c+=vec3(1.5,.7,.2)*(1.-smoothstep(-.002,.004,d))*step(.003,abs(w.x));c+=vec3(.2,.085,.022)*exp(-length(w)*16.);
// A village on the water's far side: a few small windows and their light on the mist.
for(int i=0;i<7;i++){float f=float(i);vec2 v=q-vec2(.12+.25*f+.09*sin(f*5.1),-.2+.13*sin(f*2.7)+.1*h(vec2(f,3.)));vec2 b=abs(v)-vec2(.0045,.0065);c+=vec3(.8,.36,.1)*(.35+.65*h(vec2(f,8.)))*((1.-smoothstep(-.003,.004,max(b.x,b.y)))+.05*exp(-length(v)*22.));}
gl_FragColor=vec4(c,1.);}`,
  });
}

/** The door's under edge, seen as the camera goes beneath it: end-worn boards, lit only from the room side by the floor's own warm light. */
function doorEdge(THREE: typeof T): T.ShaderMaterial {
  return new THREE.ShaderMaterial({
    fog: false,
    vertexShader: "varying vec2 vQ;varying vec3 vP;void main(){vQ=uv;vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `varying vec3 vP;float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),f.x),f.y);}
void main(){float bv=(vP.x+1.05)/.35;float s=h(vec2(floor(bv),2.));float g=.6*n(vec2(vP.x*70.+s*9.,vP.z*24.))+.4*n(vec2(vP.x*210.,vP.z*60.));float j=min(fract(bv),1.-fract(bv))*.35;
float in1=clamp(vP.z/.12+.5,0.,1.);float l=.1+.9*in1*in1;l*=.45+.55*exp(-vP.x*vP.x*1.4);gl_FragColor=vec4(vec3(.05,.021,.0075)*(.45+.9*g)*(.8+.4*s)*l*smoothstep(.0,.007,j),1.);}`,
  });
}

/** Everything `?look=real` changes in the second room. The desk faces the door: on screen, right is -x. */
function dress(THREE: typeof T, s: Set3, desk: ReturnType<typeof codeDesk>, l: { spot: T.SpotLight; glow: T.PointLight; spill: T.PointLight; night: T.Material; bulb: T.Vector3 }): void {
  const x0 = HOUSE.x0 + 0.4;
  const x1 = HOUSE.x1 - 0.4;
  const zb = HOUSE.z1 - 0.4;
  const at: V = [DESK.x, SILL, DESK.z];
  const dark: V = [0.05, 0.028, 0.015];
  const light: V = [0.21, 0.13, 0.068];
  const top = wood(THREE, "desk2", { grain: "x", board: 0.15, dark, light, wear: 0.8, edge: { n: [0, 0, -1], d: 0.3, w: 0.012 }, gloss: 0.42 }, at, [[-0.3, -0.12, 0.031, 0.35], [0.12, -0.2, 0.0035, 0.6]]);
  const rail = wood(THREE, "desk2x", { grain: "x", board: 0, dark, light: [0.17, 0.103, 0.054], wear: 0.6, gloss: 0.5 }, at);
  const leg = wood(THREE, "desk2y", { grain: "y", board: 0, dark, light: [0.17, 0.103, 0.054], wear: 0.7, gloss: 0.5 }, at);
  const floor = wood(THREE, "floor2", { grain: "z", board: 0.135, length: 2.1, dark: [0.05, 0.028, 0.015], light: [0.185, 0.112, 0.06], wear: 1, gloss: 0.54 }, [DOOR.x, SILL, DOOR.z]);
  const lime = wall(THREE, "room2", [0.4, 0.33, 0.24], { min: [x0, SILL, DOOR.z], max: [x1, SILL + 7, zb] }, 0.62);
  // The crew sees the door from inside: tarred planks, not one pale sheet.
  const planks = wood(THREE, "door2", { grain: "y", board: 0.17, dark: [0.035, 0.022, 0.013], light: [0.13, 0.082, 0.046], wear: 0.8, gloss: 0.5 }, [DOOR.x, SILL, DOOR.z]);
  s.scene.traverse((o) => {
    const m = o as T.Mesh;
    if (m.isMesh && Array.isArray(m.material) && m.material[4]?.name === "DoorPaint") m.material = m.material.map((q, i) => (i === 4 ? planks : q));
    if (!m.isMesh || Array.isArray(m.material)) return;
    const name = m.material.name;
    if (m.material === l.night) m.material = outside(THREE);
    else if (name === "DoorPaint" && m.position.z > DESK.z) m.material = rail; // the window's bars
    else if (name === "Boards") m.material = floor;
    else if (name === "Limewash") m.material = lime;
    else if (name === "DeskOak") m.material = m.position.y > 0.73 ? top : rail;
    else if (name === "DeskOakLeg") m.material = leg;
    else if (name === "DeskOakSide") m.material = rail;
  });
  // The shade is thin tin close over a small bulb: the light below stands higher than the bulb, and the shade must not stop it.
  desk.g.traverse((o) => {
    const m = o as T.Mesh;
    if (m.isMesh && m.geometry.type === "LatheGeometry" && m.position.y > 0.2) m.castShadow = false;
  });
  const d = things(THREE);
  d.group.position.set(...at);
  s.scene.add(d.group);
  const H = 0.75;
  // On the desk: books someone is reading, a mug, a pot of pens, an ink bottle, a photograph.
  d.book([0.15, 0.03, 0.215], [0.095, 0.03, 0.024], [0.44, H, 0.03], 0.12);
  d.book([0.14, 0.022, 0.2], [0.03, 0.055, 0.06], [0.437, H + 0.03, 0.034], -0.2);
  d.book([0.12, 0.018, 0.178], [0.2, 0.15, 0.07], [0.445, H + 0.052, 0.02], 0.35);
  d.mug([-0.3, H, -0.12], 2.6, [0.24, 0.27, 0.27]);
  d.pot([-0.42, H, 0.1], [0.12, 0.1, 0.085]);
  d.frame([0.27, H, 0.19], Math.PI - 0.35);
  d.bottle([-0.17, H, 0.12]);
  // On the back wall, a shelf of books; a picture on the other side of the window.
  const back = (zb - DESK.z) / 2.316;
  const plank = wood(THREE, "shelf", { grain: "x", board: 0, dark, light: [0.2, 0.1, 0.045], wear: 0.6 }, at);
  const box = (x: number, y: number, z: number): T.BufferGeometry => new THREE.BoxGeometry(x, y, z);
  d.add(box(0.95, 0.024, 0.19), plank, [1.16, 1.5, back - 0.097]);
  for (const x of [0.8, 1.5]) d.add(box(0.02, 0.13, 0.13), plank, [x, 1.425, back - 0.067]);
  const M = thingMats(THREE);
  const cols: V[] = [[0.12, 0.03, 0.025], [0.03, 0.05, 0.075], [0.09, 0.075, 0.03], [0.04, 0.06, 0.035], [0.16, 0.11, 0.06], [0.05, 0.03, 0.04]];
  const h = (i: number): number => {
    const v = Math.sin(i * 12.9898 + 4.1) * 43758.5453;
    return v - Math.floor(v);
  };
  let x = 0.74;
  for (let i = 0; x < 1.52; i++) {
    const w = 0.018 + 0.026 * h(i);
    const tall = 0.17 + 0.07 * h(i + 40);
    if (h(i + 9) < 0.14) x += 0.045;
    const o = d.add(box(w, tall, 0.13), M.book(cols[Math.floor(h(i + 70) * cols.length)]!), [x + w / 2, 1.512 + tall / 2, back - 0.085 - 0.02 * h(i + 5)]);
    if (h(i + 23) > 0.86) o.rotation.z = 0.12;
    x += w + 0.0015;
  }
  d.add(box(0.36, 0.46, 0.022), plank, [-0.78, 1.55, back - 0.012]);
  const print = wall(THREE, "print", [0.3, 0.25, 0.16], { min: [-99, -99, -99], max: [99, 99, 99] }, 0);
  d.add(box(0.31, 0.41, 0.024), print, [-0.78, 1.55, back - 0.013]);
  d.add(box(0.19, 0.26, 0.0245), M.book([0.045, 0.06, 0.06]), [-0.78, 1.565, back - 0.0135]);
  // Pinned up by the window over the years: a postcard, a list, a dried sprig's label.
  for (const [px, py, w, tall, turn, c] of [[-0.62, 1.12, 0.105, 0.148, 0.05, null], [-0.735, 1.075, 0.14, 0.09, -0.07, [0.07, 0.1, 0.11]], [0.93, 1.1, 0.148, 0.105, 0.04, [0.13, 0.09, 0.05]], [0.79, 1.17, 0.09, 0.12, -0.05, null]] as const) {
    const card = d.add(box(w, tall, 0.0012), M.paper, [px, py, back - 0.0045]);
    card.rotation.set(0.03, 0, turn);
    if (c) d.add(box(w - 0.016, tall - 0.016, 0.0014), M.book([...c]), [px, py, back - 0.0048]).rotation.set(0.03, 0, turn);
    d.add(new THREE.SphereGeometry(0.0035, 10, 8), M.brass, [px, py + tall / 2 - 0.01, back - 0.0075]);
  }
  // A skirting board, and a rail to hang the curtains on.
  const skirt = wood(THREE, "skirt", { grain: "x", board: 0, dark: [0.06, 0.04, 0.026], light: [0.14, 0.095, 0.06], wear: 0.7 }, at);
  d.add(box((x1 - x0) / 2.316, 0.15, 0.018), skirt, [((x0 + x1) / 2 - DESK.x) / 2.316, 0.075, back - 0.009]);
  const linen = cloth(THREE, "curtain2", [0.13, 0.1, 0.07], { ribs: 0.0018 });
  for (const [cx, w, seed] of [[-0.41, 0.24, 4], [0.52, 0.24, 9]] as const) d.add(curtainGeometry(THREE, w, 1.3, 4, seed, 0.022), linen, [cx, 2.14, back - 0.06]);
  d.add(new THREE.CylinderGeometry(0.008, 0.008, 1.5, 12).rotateZ(Math.PI / 2), M.dark, [0.17, 2.15, back - 0.06]);
  // On the floor: a rug, a chair pushed back, a basket and the drafts that missed it, boots by the wall.
  const rug = new THREE.PlaneGeometry(1.72, 1.02, 60, 36).rotateX(-Math.PI / 2);
  const rp = rug.getAttribute("position");
  for (let i = 0; i < rp.count; i++) {
    const [rx, rz] = [rp.getX(i), rp.getZ(i)];
    rp.setY(i, 0.006 + 0.004 * Math.sin(rx * 5 + rz * 3) * Math.sin(rz * 6.1) + 0.012 * Math.exp(-Math.pow((rx + rz * 0.5 - 0.52) / 0.05, 2)));
  }
  rug.computeVertexNormals();
  const rugAt: V = [-0.03, 0, -0.62];
  d.add(rug, rugMaterial(THREE, [1.72, 1.02], [DESK.x + rugAt[0] * 2.316, SILL, DESK.z + rugAt[2] * 2.316]), rugAt);
  const c = chair(THREE, { x: rail, y: leg, z: wood(THREE, "chairz", { grain: "z", board: 0, dark, light, wear: 0.6 }, at) });
  c.position.set(0.72, 0, -0.5);
  c.rotation.y = -0.6;
  d.group.add(c);
  // A folded blanket over its back.
  const throwOver = new THREE.PlaneGeometry(0.3, 0.62, 16, 40);
  const tp = throwOver.getAttribute("position");
  for (let i = 0; i < tp.count; i++) {
    const v = 0.5 - tp.getY(i) / 0.62;
    const a = Math.min(Math.max((v - 0.44) / 0.12, 0), 1) * Math.PI;
    const down = v < 0.44 ? 0.44 - v : v > 0.56 ? v - 0.56 : 0;
    const r = 0.017 + 0.004 * Math.sin(tp.getX(i) * 40);
    tp.setXYZ(i, tp.getX(i) + 0.008 * Math.sin(v * 9), 0.9 - down * 0.62 + r * Math.sin(a), -0.262 + r * Math.cos(a) + (v < 0.5 ? 1 : -1) * down * 0.06);
  }
  throwOver.computeVertexNormals();
  const blanket = new THREE.Mesh(throwOver, cloth(THREE, "blanket", [0.16, 0.13, 0.085], { ribs: 0.003, stripe: [0.12, 0.03, 0.022] }));
  blanket.castShadow = blanket.receiveShadow = true;
  c.add(blanket);
  const wicker = madeOf(THREE, "wicker", "float a=atan(p.z+.26,p.x+.83)*22.;float r=p.y*130.;float w=sin(a)*sign(sin(r));col=mix(vec3(.05,.03,.014),vec3(.17,.105,.05),.5+.5*w)*(.7+.5*rkF(vec2(a,r)));col*=.7+.3*abs(sin(r));rg=.8;ht=.002*w;", { at, side: THREE.DoubleSide });
  d.add(new THREE.LatheGeometry([[0, 0.004], [0.1, 0], [0.115, 0.1], [0.135, 0.26], [0.142, 0.268], [0.132, 0.27]].map((q) => new THREE.Vector2(q[0], q[1])), 40), wicker, [-0.83, 0, -0.26]);
  for (const [bx, by, bz, r] of [[-0.8, 0.255, -0.25, 0.045], [-0.88, 0.25, -0.29, 0.04], [-0.62, 0.032, -0.5, 0.034], [-1.02, 0.036, -0.52, 0.038]] as const) {
    const g = new THREE.IcosahedronGeometry(r, 4);
    const p = g.getAttribute("position");
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).divideScalar(r);
      const k = 0.86 + 0.16 * Math.abs(Math.sin(v.x * 5 + v.y * 3 + bx * 9)) - 0.16 * Math.abs(Math.sin(v.y * 6.3 + v.z * 4.1)) + 0.12 * Math.abs(Math.sin(v.z * 7 - v.x * 5.5 + bz * 20));
      p.setXYZ(i, v.x * r * k, v.y * r * k, v.z * r * k);
    }
    g.computeVertexNormals();
    d.add(g, M.paper, [bx, by, bz]);
  }
  // The light: one lamp. Its pool lies on the desk and dies before the corners; what comes back up off the desk and the page warms the wall
  // behind; almost nothing reaches the floor. The page is kept just under white.
  l.spot.position.copy(l.bulb).add(new THREE.Vector3(0.02, 0.42, 0.1));
  l.spot.target.position.set(DESK.x - 0.02, DESK.top, DESK.z - 0.42);
  l.spot.color.set(0xffc892);
  l.spot.intensity = 2.9;
  l.spot.angle = 0.98;
  l.spot.penumbra = 0.8;
  l.spot.decay = 2;
  l.spot.shadow.radius = 7;
  l.spot.shadow.normalBias = 0.012;
  l.glow.color.set(0xffb27a);
  l.glow.intensity = 1.05;
  l.glow.position.set(DESK.x + 0.1, DESK.top + 1.35, DESK.z + 0.15);
  // Off the floor and the rug, low in front of the desk: the gold under the door, and enough to see the boards by.
  l.spill.color.set(0xffaa6c);
  l.spill.intensity = 3;
  l.spill.position.set(DESK.x - 0.2, SILL + 1.1, DESK.z - 2.7);
  desk.bulbMat.color.setRGB(9, 5.8, 2.5);
  desk.lining.color.setRGB(1.5, 0.92, 0.4);
}
