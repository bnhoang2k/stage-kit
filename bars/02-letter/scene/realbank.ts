// The brook's banks and the cottage's step and door under `?look=real` (kitcoast.ts makeKitCoast): the packs' shapes stay, their earth,
// stone and paint are drawn finer, and stones, shrubs and thinner grass are set along the water. Fixed seeds; nothing here moves. By eye.
import type * as T from "three";
import { DOOR, HOUSE, LANE_X, OUTLET, SEA_Y, SILL } from "./route.js";
import { madeOf } from "./roomkit.js";

const UPM = 2.3; // kitcoast.ts COAST_UPM

/** The surface that stands in for a pack's own at `key` ("piece|slot"), or null to keep it. */
export function realCoastSurface(THREE: typeof T, seen: Map<string, T.MeshStandardMaterial>, key: string): [string, T.MeshStandardMaterial] | null {
  const [piece, slot] = key.split("|") as [string, string];
  const once = (id: string, f: () => T.MeshStandardMaterial): [string, T.MeshStandardMaterial] => {
    if (!seen.has(id)) seen.set(id, f());
    return [id, seen.get(id)!];
  };
  const o = { upm: UPM, at: [DOOR.x, SILL, DOOR.z] as [number, number, number] };
  const wet = ((SEA_Y - SILL) / UPM).toFixed(4);
  // Old sandstone: soft clouds of colour, pits, lichen, a hollow where feet have come and gone, dark where the sea reaches it.
  const stone = `vec3 aw=pow(abs(n),vec3(6.));aw/=aw.x+aw.y+aw.z;vec2 q=aw.y>.5?p.xz:aw.x>.5?p.zy:p.xy;
float big=rkF(q*2.1),mid=rkF(q*9.+3.),fine=rkF(q*58.);float gr=rkF(q*260.)*.6+rkF(q*900.)*.4;float pit=smoothstep(.62,.9,rkF(q*95.+8.))*(1.-smoothstep(.0015,.006,px));
col=mix(vec3(.15,.132,.108),vec3(.3,.265,.21),clamp(big*.7+mid*.5-.05,0.,1.));col*=.8+.3*fine;col*=.84+.32*gr;col*=1.-.25*pit;
float li=smoothstep(.62,.7,rkF(q*7.+11.))*smoothstep(.45,.6,big);col=mix(col,vec3(.3,.3,.24)*(.8+.4*fine),.5*li);
rg=.88-.12*mid;ht=.003*big+.0016*mid+.0005*fine+.00022*gr;`;
  const wetGlsl = `{float wy=p.y-(${wet});float w=1.-smoothstep(.03,.13,wy+.05*(rkF(vec2(p.x+p.z,p.y)*8.)-.5));col*=mix(1.,.36,w);col=mix(col,vec3(.02,.026,.012),.6*(1.-smoothstep(.0,.05,wy+.03*(rkN(vec2(p.x*9.,p.z*9.))-.5))));rg=mix(rg,.26,w);}`;
  if (slot === "Stone" && piece !== "Cottage" && piece !== "Outlet")
    return once("RealStone", () => madeOf(THREE, "coast-stone", stone + `float path=exp(-dot(p.xz-vec2(0.,-.12),p.xz-vec2(0.,-.12))/.09)*step(.7,n.y);col*=1.-.24*path;rg-=.06*path;ht-=.004*path;` + wetGlsl, o));
  if (slot === "Flags")
    return once("RealFlags", () =>
      madeOf(
        THREE,
        "coast-flags",
        stone +
          `float zz=p.z/1.5+.5+.012*(rkF(p.xx*3.)-.5);float row=floor(zz);float off=.62+rkH(vec2(row,3.))*.1;float fx=(p.x+off)/1.24;vec2 fl=vec2(fract(fx),fract(zz));float id=rkH(vec2(floor(fx),row));
float jx=min(fl.x,1.-fl.x)*1.24,jz=min(fl.y,1.-fl.y)*1.5;float j=min(jx,jz)+.004*(rkF(q*24.)-.5);float jt=1.-smoothstep(.003,.009+px,j);
col*=.82+.36*id;col=mix(col,vec3(.05,.045,.032)*(.7+.6*fine),jt);col=mix(col,vec3(.05,.065,.022),.6*jt*smoothstep(.45,.6,rkF(q*6.)));ht-=.006*jt;ht+=.003*id;
float path=exp(-dot(p.xz-vec2(0.,-.2),p.xz-vec2(0.,-.2))/.12);col*=1.-.2*path;rg-=.06*path;` +
          wetGlsl,
        o,
      ));
  if (piece === "Door" && slot === "PaintedWood")
    return once("RealDoor", () =>
      madeOf(
        THREE,
        "coast-door",
        `float B=.913/6.;float bv=(p.x+.4565)/B;float bd=floor(bv);float s=rkH(vec2(bd,2.));vec2 q=vec2(p.x*60.+s*9.,p.y*3.+s*4.);float st=rkF(q),st2=rkN(vec2(p.x*420.,p.y*9.+s*7.));
vec3 pa=vec3(.05,.078,.07)*(.8+.3*s)*(.86+.28*rkF(p.xy*vec2(3.,2.)+s*5.));pa*=.92+.16*st;vec3 bare=mix(vec3(.05,.05,.043),vec3(.1,.102,.086),st)*(.8+.4*st2);
float low=exp(-max(p.y,0.)*7.);float edge=exp(-min(fract(bv),1.-fract(bv))*B*180.);
float fl=smoothstep(.64,.7,rkF(p.xy*vec2(38.,9.)+s*3.)*.75+.3*low+.1*edge+.1*st2);col=mix(pa,bare,fl);
float knot=length((vec2(p.x-(bd+.35+.3*s)*B+.4565,p.y-.25-.5*s-.5*mod(bd,2.)))*vec2(1.,.6));col*=1.-.35*(1.-smoothstep(.004,.016,knot));
col*=1.-.5*low*low;col*=1.-.4*edge*edge;rg=mix(.5,.88,fl)+.1*st;ht=.0004*st+.00022*st2*fl-.0005*fl;`,
        o,
      ));
  if (slot === "Iron") return once("RealIron", () => madeOf(THREE, "coast-iron", "float r=rkF((p.xy+p.zy)*30.);col=mix(vec3(.022,.021,.021),vec3(.075,.035,.017),smoothstep(.5,.72,r));rg=.62+.25*r;ht=.0006*rkF((p.xy+p.zy)*120.);", o));
  if (slot === "Soil")
    return once("RealSoil", () =>
      madeOf(
        THREE,
        "coast-soil",
        `float hy=p.y-(${wet});vec2 q=n.y>.55?p.xz*vec2(1.3,1.):vec2(p.z,p.y*1.2+p.x*.5);float a=rkF(q*3.),b=rkF(q*14.+5.),c=rkF(q*61.);
// Clods and small stones, some washed out of the earth; roots; beds of finer silt.
vec2 g=q*17.;vec2 gi=floor(g);float md=9.,mid=0.;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 o=vec2(float(i),float(j));vec2 k=gi+o;float h=rkH(k);if(h<.45)continue;vec2 d=o+vec2(rkH(k+7.),rkH(k+13.))-fract(g);float r=length(d*vec2(1.,1.25))/(.16+.3*h*h);if(r<md){md=r;mid=h;}}
float peb=1.-smoothstep(.8,1.05,md);float pk=1.-smoothstep(.006,.02,px);
col=mix(vec3(.036,.025,.016),vec3(.125,.09,.056),clamp(.55*a+.7*b-.12,0.,1.))*(.65+.7*c);col*=.8+.4*rkF(q*vec2(1.4,2.2)+9.);
col=mix(col,mix(vec3(.13,.12,.105),vec3(.24,.215,.18),fract(mid*37.))*(.8+.3*c),peb*pk);
float rt=abs(rkF(q*vec2(6.,2.4)+4.)-.5)+.02*smoothstep(.4,.6,rkN(q*1.7));col=mix(col,vec3(.1,.07,.045),(1.-smoothstep(.0,.012,rt))*smoothstep(.12,.3,hy)*.7);
float w=1.-smoothstep(.03,.15+.2*b,hy);col*=mix(1.,.32,w);col=mix(col,vec3(.018,.024,.01),.5*(1.-smoothstep(.0,.03,hy))*smoothstep(.4,.6,b));
rg=mix(.95,.32,w*(.6+.4*c));ht=.016*b+.006*c+.009*peb*sqrt(max(1.-min(md*md,1.),0.))*pk+.02*a;`,
        o,
      ));
  if (slot === "BrookStone") return once("RealBrookStone", () => brookStone(THREE));
  return null;
}
/** Water-worn stones of mixed kinds, dark and shining at the water. */
function brookStone(THREE: typeof T): T.MeshStandardMaterial {
  const wet = (SEA_Y / UPM).toFixed(4);
  return madeOf(
    THREE,
    "brook-stone",
    `vec3 aw=abs(n);vec2 q=aw.y>.55?p.xz:aw.x>.7?p.zy:p.xy;float id=rkH(floor(p.xz*1.7)+3.);float a=rkF(q*6.+id*9.),c=rkF(q*48.);
col=mix(mix(vec3(.1,.1,.1),vec3(.2,.165,.125),id),vec3(.27,.255,.225),a*a)*(.75+.5*c);float ve=abs(rkF(q*4.+2.)-.5);col=mix(col,vec3(.34,.33,.3),(1.-smoothstep(.0,.008,ve))*.5*step(.5,id));
float hy=p.y-(${wet});float ms=smoothstep(.5,.66,rkF(q*11.+7.))*smoothstep(.2,.8,n.y)*smoothstep(.03,.08,hy);col=mix(col,vec3(.05,.066,.02)*(.7+.7*c),.75*ms);
float w=1.-smoothstep(.008,.045+.03*a,hy);col*=mix(1.,.36,w);rg=mix(.82,.16,w);ht=.004*a+.0014*c+.003*ms*c;`,
    { upm: UPM },
  );
}

const hash3 = (x: number, y: number, z: number): number => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
function noise3(x: number, y: number, z: number): number {
  const i = [Math.floor(x), Math.floor(y), Math.floor(z)] as const;
  const f = [x - i[0], y - i[1], z - i[2]].map((t) => t * t * (3 - 2 * t)) as [number, number, number];
  let r = 0;
  for (let k = 0; k < 8; k++) {
    const [a, b, c] = [k & 1, (k >> 1) & 1, k >> 2] as const;
    r += hash3(i[0] + a, i[1] + b, i[2] + c) * (a ? f[0] : 1 - f[0]) * (b ? f[1] : 1 - f[1]) * (c ? f[2] : 1 - f[2]);
  }
  return r;
}
/** How far a flood has cut the bare bank back from the water at a point: slumps, ledges and lumps, none at the water or at the turf. */
function bankCut(x: number, y: number, z: number): number {
  const rise = y - SEA_Y;
  const on = Math.min(Math.max(rise / 0.25, 0), 1) * Math.min(Math.max((1.5 - rise) / 0.35, 0), 1);
  if (on <= 0 || Math.abs(x - LANE_X) > 6) return 0;
  const slump = Math.max(noise3(x * 0.3, 0, z * 0.75) - 0.38, 0) * 0.75;
  const ledge = Math.abs(noise3(x * 0.6, y * 3.2, z * 0.9 + 7) - 0.5) * 0.36;
  const lump = noise3(x * 3.4, y * 4.4, z * 3.4) * 0.13 + noise3(x * 9, y * 11, z * 9) * 0.05;
  return on * (slump + ledge + lump - 0.09);
}
/** How far the plain ground drops under the pack's bank, so the cut earth stands clear of it. */
export function underBank(x: number, z: number): number {
  const w = (v: number, a: number, b: number): number => Math.min(Math.max((v - a) / (b - a), 0), 1);
  const o = Math.abs(x - LANE_X);
  return 0.55 * w(o, 1.9, 2.4) * w(o, 4.6, 3.9) * w(z, OUTLET[2] - 35, OUTLET[2] - 31) * w(z, OUTLET[2] - 1, OUTLET[2] - 2);
}
/** The pack's bank, cut: the earth moves point by point, a stone moves whole with the earth it sits in, a little deeper, its egg broken. */
export function cutBank(g: T.BufferGeometry, stone: boolean): void {
  const p = g.getAttribute("position");
  g.computeBoundingBox();
  const b = g.boundingBox!;
  const c = [(b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2] as const;
  if (c[2] < OUTLET[2] - 31 || c[2] > OUTLET[2]) if (stone) return;
  const d0 = stone ? bankCut(...c) + 0.22 * (b.max.y - b.min.y) : 0;
  const r = Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2;
  for (let i = 0; i < p.count; i++) {
    let [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const side = Math.sign((stone ? c[0] : x) - LANE_X);
    if (stone) {
      const k = 0.78 + 0.5 * noise3((x * 1.7) / r, (y * 1.7) / r, (z * 1.7) / r);
      [x, y, z] = [c[0] + (x - c[0]) * k + side * d0, c[1] + (y - c[1]) * k * 0.85 - d0 * 0.35, c[2] + (z - c[2]) * k];
    } else x += side * bankCut(x, y, z);
    p.setXYZ(i, x, y, z);
  }
  p.needsUpdate = true;
  g.computeVertexNormals();
}

const seeded = (seed: number) => (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
/** Stones set in the banks' feet and the brook's edge, most half buried, a few big and many small. `floor`: the bed's or bank's height. */
export function bankStones(THREE: typeof T, seen: Map<string, T.MeshStandardMaterial>, floor: (x: number, z: number) => number): { meshes: T.InstancedMesh[]; triangles: number } {
  if (!seen.has("RealBrookStone")) seen.set("RealBrookStone", brookStone(THREE));
  const mat = seen.get("RealBrookStone")!;
  const rnd = seeded(97);
  const meshes: T.InstancedMesh[] = [];
  let triangles = 0;
  const m = new THREE.Matrix4();
  const e = new THREE.Euler();
  const q = new THREE.Quaternion();
  for (const [kind, detail, n, r0, r1] of [[0, 4, 30, 0.14, 0.4], [1, 3, 150, 0.06, 0.16], [2, 1, 1700, 0.012, 0.07]] as const) {
    const g = new THREE.IcosahedronGeometry(1, detail);
    const p = g.getAttribute("position");
    const v = new THREE.Vector3();
    const flats = Array.from({ length: 11 }, (_, i) => {
      const u = 1 - (2 * (i + 0.5)) / 11;
      const a = i * 2.4 + hash3(i, kind, 1) * 0.9;
      const s = Math.sqrt(1 - u * u);
      return [Math.cos(a) * s, u, Math.sin(a) * s, 0.7 + 0.24 * hash3(i, kind, 2)] as const;
    });
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      // Split and worn: flats cut off a round stone, their edges rubbed.
      let k = 1.02 + 0.05 * Math.sin(v.y * 4.1 + v.x * 3 + kind);
      for (const f of flats) k = Math.min(k, f[3] / Math.max(v.x * f[0] + v.y * f[1] + v.z * f[2], 1e-3));
      k += 0.035 * (noise3(v.x * 4 + 9, v.y * 4 + kind, v.z * 4) - 0.5);
      p.setXYZ(i, v.x * k, v.y * k, v.z * k);
    }
    g.computeVertexNormals();
    // An icosahedron's corners are not shared: a round stone takes its normals from its own shape, blended with the facets.
    const nn = g.getAttribute("normal");
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).normalize().multiplyScalar(0.7);
      v.x += nn.getX(i);
      v.y += nn.getY(i);
      v.z += nn.getZ(i);
      v.normalize();
      nn.setXYZ(i, v.x, v.y, v.z);
    }
    const o = new THREE.InstancedMesh(g, mat, n);
    let made = 0;
    for (let tries = 0; made < n && tries < n * 30; tries++) {
      const side = rnd() < 0.5 ? -1 : 1;
      const z = OUTLET[2] - 0.8 - 31 * rnd();
      const r = r0 + (r1 - r0) * Math.pow(rnd(), 2.4);
      const spread = z < -68 ? 2.6 : 1;
      const off = 1.72 + r * 0.6 + spread * 1.5 * Math.pow(rnd(), 1.8) + 0.22 * Math.sin(z * 1.3 + side);
      let x = LANE_X + side * off;
      // Half the small ones lie where the water leaves them, along its edge.
      if (kind === 2 && made % 2) for (let o = 1.5; o < 4.5; o += 0.06) if (floor(LANE_X + side * o, z) > SEA_Y - 0.03) {
        x = LANE_X + side * (o + 0.16 * (rnd() - 0.4));
        break;
      }
      // Stones lie in drifts, with bare water between them.
      if (rnd() > 0.25 + 0.75 * Math.max(0, Math.sin(z * 0.9 + side * 2) * Math.sin(z * 0.37 + side))) continue;
      const y = Math.max(floor(x, z), SEA_Y - r * 0.75);
      const sy = 0.55 + 0.25 * rnd();
      q.setFromEuler(e.set((rnd() - 0.5) * 0.9, rnd() * 6.28, (rnd() - 0.5) * 0.9));
      m.compose(new THREE.Vector3(x, y - r * sy * (kind === 2 ? 0.25 * rnd() - 0.1 : 0.15 + 0.4 * rnd()), z), q, new THREE.Vector3(r * (0.85 + 0.75 * rnd()), r * sy, r * (0.8 + 0.4 * rnd())));
      o.setMatrixAt(made++, m);
    }
    o.count = made;
    o.castShadow = kind < 2;
    o.receiveShadow = true;
    o.name = "realbank:stones:" + kind;
    o.computeBoundingSphere();
    triangles += (p.count / 3) * made;
    meshes.push(o);
  }
  return { meshes, triangles };
}

/** One low shrub: small leaves on a broken dome, dark inside, unit size. */
function shrub(THREE: typeof T, seed: number, leaves: number): T.BufferGeometry {
  const rnd = seeded(seed);
  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  const lobes = Array.from({ length: 6 }, () => [(rnd() - 0.5) * 1.1, 0.25 + 0.4 * rnd(), (rnd() - 0.5) * 1.1, 0.3 + 0.25 * rnd()] as const);
  for (let i = 0; i < leaves; i++) {
    const l = lobes[i % lobes.length]!;
    const a = rnd() * 6.283;
    const u = rnd() * 1.6 - 0.6;
    const s = Math.sqrt(Math.max(1 - u * u, 0));
    const r = l[3] * (0.55 + 0.5 * Math.sqrt(rnd()));
    const n = [Math.cos(a) * s, u, Math.sin(a) * s] as const;
    const c = [l[0] + n[0] * r, Math.max(l[1] + n[1] * r, 0.01), l[2] + n[2] * r] as const;
    const t = 0.036 + 0.034 * rnd();
    const A = new THREE.Vector3(rnd() - 0.5, rnd() - 0.6, rnd() - 0.5).normalize();
    const B = new THREE.Vector3(n[0], n[1] + 0.4, n[2]).cross(A).normalize();
    const deep = 0.3 + 0.7 * Math.min(r / l[3], 1) * (0.5 + 0.5 * Math.min(c[1] / 0.7, 1));
    const tint = (0.75 + 0.5 * rnd()) * deep;
    const cc = [0.075 * tint, (0.082 + 0.012 * rnd()) * tint, 0.03 * tint];
    const P = (x: number, y: number): number[] => [c[0] + (A.x * x + B.x * y) * t, c[1] + (A.y * x + B.y * y) * t, c[2] + (A.z * x + B.z * y) * t];
    for (const q of [P(-1.2, 0), P(0, -0.45), P(1.2, 0), P(-1.2, 0), P(1.2, 0), P(0, 0.45)]) {
      pos.push(...q);
      const L = Math.hypot(n[0], n[1] + 0.6, n[2]);
      nrm.push(n[0] / L, (n[1] + 0.6) / L, n[2] / L);
      col.push(...cc);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return g;
}
/** Shrubs along the tops of the banks, clear of the cottage and of the boat's way. */
export function bankShrubs(THREE: typeof T, mat: T.Material, floor: (x: number, z: number) => number): { meshes: T.InstancedMesh[]; triangles: number } {
  const rnd = seeded(41);
  const spots: T.Matrix4[][] = [[], []];
  const q = new THREE.Quaternion();
  for (let i = 0; i < 400 && spots[0]!.length + spots[1]!.length < 74; i++) {
    const side = rnd() < 0.5 ? -1 : 1;
    const z = -43 - 26 * rnd();
    const k = 0.45 + 1.0 * rnd() * rnd();
    const x = LANE_X + side * (3.7 + k * 0.7 + 6.5 * Math.pow(rnd(), 1.6));
    if (x > HOUSE.x0 - 1.4 - k && z < HOUSE.z1 + 1.2 + k) continue;
    if (rnd() > 0.3 + 0.7 * Math.max(0, Math.sin(z * 0.55 + side * 1.4))) continue;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28);
    spots[i % 2]!.push(new THREE.Matrix4().compose(new THREE.Vector3(x, floor(x, z) - 0.06, z), q, new THREE.Vector3(k * 1.2, k * (0.8 + 0.5 * rnd()), k * 1.2)));
  }
  let triangles = 0;
  const meshes = spots.map((s, i) => {
    const n = 620;
    const o = new THREE.InstancedMesh(shrub(THREE, 5 + i * 8, n), mat, s.length);
    s.forEach((m, k) => o.setMatrixAt(k, m));
    o.castShadow = o.receiveShadow = true;
    o.name = "realbank:shrubs:" + i;
    o.computeBoundingSphere();
    triangles += n * 2 * s.length;
    return o;
  });
  return { meshes, triangles };
}

/** Dry tufts rooted in the banks' bare earth, thick under the turf's lip and thinner toward the water. */
export function bankTufts(THREE: typeof T, tuft: T.BufferGeometry, mat: T.Material, floor: (x: number, z: number) => number): { mesh: T.InstancedMesh; triangles: number } {
  const rnd = seeded(173);
  const n = 2300;
  const o = new THREE.InstancedMesh(tuft, mat, n);
  const q = new THREE.Quaternion();
  const turn = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  let made = 0;
  for (let i = 0; i < n * 20 && made < n; i++) {
    const side = rnd() < 0.5 ? -1 : 1;
    const z = OUTLET[2] - 1 - 30 * rnd();
    const x = LANE_X + side * (1.95 + 2.6 * rnd());
    const y = floor(x, z);
    const rise = y - SEA_Y;
    if (rise < 0.05 || rnd() > 0.12 + (rise > 0.62 ? 0.4 : 0) + 0.7 * Math.min(rise / 0.9, 1) * (0.35 + 0.65 * Math.max(0, Math.sin(z * 1.7 + side) * Math.sin(z * 0.61 + side * 2)))) continue;
    if (x > HOUSE.x0 - 1 && z < HOUSE.z1 + 0.6) continue;
    // Under the lip it hangs long; lower down it stands in the earth.
    const hang = Math.min(Math.max((rise - 0.5) / 0.4, 0), 1);
    const h = 0.09 + 0.2 * rnd() + 0.16 * hang * rnd();
    // It hangs out over the slope, toward the water.
    q.setFromUnitVectors(up, new THREE.Vector3(-side * (0.35 + 0.5 * rnd() + 1.6 * hang * rnd()), 1 - 1.1 * hang * rnd(), (rnd() - 0.5) * 0.4).normalize()).multiply(turn.setFromAxisAngle(up, rnd() * 6.28));
    o.setMatrixAt(made, m.compose(new THREE.Vector3(x, y - 0.015, z), q, new THREE.Vector3(h * 1.2, h, h * 1.2)));
    o.setColorAt(made++, c.setRGB(0.7 + 0.6 * rnd(), 0.65 + 0.45 * rnd(), 0.6 + 0.4 * rnd()));
  }
  o.count = made;
  o.receiveShadow = true;
  o.name = "realbank:tufts";
  o.computeBoundingSphere();
  return { mesh: o, triangles: ((tuft.index ? tuft.index.count : tuft.getAttribute("position").count) / 3) * made };
}

/** The leaves a tree's twigs carry: small blades set at points of its thin branches (`from`: their vertices, tree space), one mesh per tree. */
export function twigLeaves(THREE: typeof T, from: Float32Array, n: number, seed: number, size: number): T.BufferGeometry {
  const rnd = seeded(seed);
  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  const A = new THREE.Vector3();
  const B = new THREE.Vector3();
  const N = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const k = Math.floor(rnd() * (from.length / 3)) * 3;
    const c = [0, 1, 2].map((j) => from[k + j]! + (rnd() - 0.5) * size * 4) as [number, number, number];
    A.set(rnd() - 0.5, rnd() - 0.8, rnd() - 0.5).normalize();
    N.set(rnd() - 0.5, rnd() * 0.8, rnd() - 0.5).normalize();
    B.crossVectors(N, A).normalize();
    const s = size * (0.7 + 0.7 * rnd());
    const P = (x: number, y: number): number[] => [c[0] + (A.x * x + B.x * y) * s, c[1] + (A.y * x + B.y * y) * s, c[2] + (A.z * x + B.z * y) * s];
    const old = rnd();
    const t = 0.55 + 0.6 * rnd();
    const cc = old > 0.82 ? [0.2 * t, 0.1 * t, 0.025 * t] : [0.07 * t, 0.085 * t, 0.026 * t];
    for (const q of [P(-1, 0), P(0, -0.5), P(1, 0), P(-1, 0), P(1, 0), P(0, 0.5)]) {
      pos.push(...q);
      nrm.push(N.x * 0.6, 0.6 + N.y * 0.4, N.z * 0.6);
      col.push(...cc);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return g;
}
