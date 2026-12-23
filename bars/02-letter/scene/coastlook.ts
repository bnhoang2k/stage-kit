// The kit coast's sky and brook (?look=kit-sun only; kit coast). With no such look nothing here runs.
//
// The sky. The code's dome (coast.ts sky) is a sphere of radius 118 round the world's origin, and its shader reads the direction of
// each point from that centre, not from the eye. The coast's cameras stand about 10 units under the centre and 50 units off it, so the
// dome's own horizon showed some 8 degrees over the true one, and all the sky in frame was "under the horizon": one flat colour (a
// red test of the dome showed the dome is what is drawn; the camera's far plane does not cut it in the coast's frames).
// Under the look the dome follows the camera and reads the direction from the eye: the horizon's haze, a gradient up to the zenith,
// the light scattered round the sun, and a sun with a soft rim, a darker limb and a halo the finishing pass's bloom spreads.
//
// The brook. Under the look its water is a shallow lowland brook, not a still mirror: it takes the sun's shadow (the cottage's, the
// trees' and the banks' shade), shows its bed of silt and stones where it is shallow by the banks (the bed's height is the coast's
// height map, so it follows the banks the bank pack has), carries flow lines and small ripples that run toward the mouth and quicken
// there, on the take's clock, and mirrors the real banks, trees and cottage (a mirror pass, as the kit lane's), broken by its
// ripples. Its place, level and swell, and the boat's path, are the code's.
import type * as T from "three";
import type { Set3 } from "./set.js";
import { LANE_X, SEA_Y } from "./route.js";

// ---- the sky ----

/**
 * The sky under the look. `zenith`: how fast the gradient climbs from the horizon's colour to the zenith's (per unit of the view's
 * sine of elevation). `haze`: how much of the haze's colour the sky takes at the horizon (`hazeK`) and how fast that thins upward.
 * `below`: the band under the horizon that blends into the haze (the far sea and land, fogged). `mie`: the light scattered round the
 * sun (two lobes, share and sharpness), most of it low down in the haze. `sun`: the disc's angular radius (radians), its rim's
 * softness and limb darkening (as shares of the radius), and its halo: two lobes, share and width in radii.
 */
export const KIT_SKY = {
  zenith: 5,
  haze: 14,
  hazeK: 0.55,
  below: 0.04,
  mie: [0.012, 8, 0.03, 64],
  sun: { r: 0.0145, soft: 0.14, limb: 0.4, halo: [0.22, 0.7, 0.035, 5] },
} as const;
/** How far up the sky's gradient a view at elevation sine e is: 0 at (and under) the horizon, toward 1 at the zenith. The shader's rule. */
export const skyShare = (e: number): number => 1 - Math.exp(-Math.max(e, 0) * KIT_SKY.zenith);
/** How much of the haze's colour the sky takes at elevation sine e: hazeK at the horizon, thinning upward. The shader's rule. */
export const hazeShare = (e: number): number => KIT_SKY.hazeK * Math.exp(-Math.max(e, 0) * KIT_SKY.haze);

const f = (v: number): string => (Number.isInteger(v) ? v.toFixed(1) : String(v));
const S = KIT_SKY;
const SKY_VERT = "varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }";
// Ends in the code dome's own last line, so the coast's grade (kitcoast.ts gradeCoast) grades this sky as it graded that one.
const SKY_FRAG = /* glsl */ `uniform vec3 uZ;uniform vec3 uH;uniform vec3 uG;uniform vec3 uD;uniform vec3 uHz;uniform vec3 uSC;uniform float uSunK;varying vec3 vW;
void main(){ vec3 d=normalize(vW-cameraPosition);float e=d.y,up=max(e,0.);
  vec3 c=mix(uH,uZ,1.-exp(-up*${f(S.zenith)}));
  float hz=exp(-up*${f(S.haze)});c=mix(c,uHz,${f(S.hazeK)}*hz);
  float s=max(dot(d,uD),0.);
  c+=uG*(pow(s,6.)*.5+pow(s,40.))*smoothstep(-.2,.05,e+.1);
  c+=uSC*uSunK*(${f(S.mie[0])}*pow(s,${f(S.mie[1])})+${f(S.mie[2])}*pow(s,${f(S.mie[3])}))*(.35+.65*hz);
  c=mix(c,uHz,1.-smoothstep(-${f(S.below)},0.,e));
  float th=acos(clamp(dot(d,uD),-1.,1.))/${f(S.sun.r)};
  float disc=1.-smoothstep(${f(1 - S.sun.soft)},${f(1 + S.sun.soft)},th);
  float limb=1.-${f(S.sun.limb)}*(1.-sqrt(max(1.-min(th*th,1.),0.)));
  float o=max(th-1.,0.);float halo=${f(S.sun.halo[0])}*exp(-o/${f(S.sun.halo[1])})+${f(S.sun.halo[2])}*exp(-o/${f(S.sun.halo[3])});
  c+=uSC*uSunK*(disc*limb+halo*(1.-disc))*smoothstep(-.012,.004,e);
  gl_FragColor = vec4(c, 1.0); }`;

export type KitSky = {
  /** Each frame, after the code coast's: the dome to the camera, the sun's colour and strength from the code's disc (its material's
   * colour, 0 when it hides it under the horizon), and the code's disc hidden. */
  update(camera: T.Object3D, disc: T.Mesh): void;
  /** The sun's disc and halo off (the brook's mirror pass: the water's own glint draws the sun on it). */
  sun(on: boolean): void;
  material: T.ShaderMaterial;
};
/** Puts the look's sky on the code's dome, sharing its colours (the day's, set by coast.ts at()). `haze`: the coast's fog colour. */
export function kitSky(THREE: typeof T, dome: T.Mesh, haze: T.Color): KitSky {
  const old = dome.material as T.ShaderMaterial;
  const u = { uZ: old.uniforms["uZ"]!, uH: old.uniforms["uH"]!, uG: old.uniforms["uG"]!, uD: old.uniforms["uD"]!, uHz: { value: haze }, uSC: { value: new THREE.Color() }, uSunK: { value: 0 } };
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: u, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG });
  m.name = "KitCoastSky";
  dome.material = m;
  let k = 0;
  return {
    material: m,
    update(camera, disc) {
      dome.position.copy(camera.position);
      u.uSC.value.copy((disc.material as T.MeshBasicMaterial).color);
      // The code shows its disc while the sun is over -0.06; the halo goes with it smoothly, not at once.
      const y = (u.uD.value as T.Vector3).y;
      k = disc.visible ? Math.min(Math.max((y + 0.06) / 0.05, 0), 1) : 0;
      u.uSunK.value = k;
      disc.visible = false;
    },
    sun(on) {
      u.uSunK.value = on ? k : 0;
    },
  };
}

// ---- the brook ----

/**
 * The brook under the look. `mirror`: the mirror picture's size (a share of the frame), how far the ripples' tilt shifts it (a share
 * of the picture per unit of tilt) and how far it smears up and down where the water is broken. `clear`: how fast the water dims its
 * bed, per unit of the path through it (red, green, blue): clearer where the silt has settled, murkier by the outlet. `body`: the
 * water's own colour where it is deep (a peaty brown-green). `flow`: the flow's speed (units a second) by the outlet, along the
 * brook, and at the mouth, quickening over `quicken` (z, from slow to fast). `deep`: where the brook's reflection dims to the sea's
 * (z, from all of it to the code's own, toward the mouth). `ripple`: the finer ripples' scale (per unit) and height.
 */
export const KIT_BROOK = {
  mirror: { size: 0.75, shift: 0.35, smear: 0.01, alias: 40 },
  clear: { settled: [0.5, 0.7, 1.1], murk: [1.4, 1.7, 2.2] },
  body: [0.016, 0.02, 0.014],
  flow: { outlet: 2.4, along: 0.7, mouth: 2.0, quicken: [-60, -71] },
  deep: [-64, -74],
  ripple: { scale: 14, height: 0.002 },
} as const;
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};
/** The flow's speed at z (units a second): fast out of the outlet (dz from it), slow along the brook, quick again toward the mouth. The shader's rule. */
export function brookSpeed(z: number, outletZ: number): number {
  const F = KIT_BROOK.flow;
  const dz = Math.max(outletZ - z, 0);
  const q = 1 - smooth(F.quicken[1], F.quicken[0], z);
  const s = F.outlet + (F.along - F.outlet) * smooth(0, 10, dz);
  return s + (F.mouth - s) * q;
}

const B = KIT_BROOK;
const v3 = (v: readonly number[]): string => "vec3(" + v.map(f).join(",") + ")";
const BROOK_DECL = /* glsl */ `
uniform sampler2D uKbH;uniform vec4 uKbHR;uniform sampler2D uKbRefl;uniform mat4 uKbReflM;uniform vec4 uKbReflK;
float aqShK=1.;
// The bed's height at q from the coast's height map (the banks as the bank pack has them), or fb outside it.
float kbBedH(vec2 q,float fb){vec2 uv=(q-uKbHR.xy)*uKbHR.zw;if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.)return fb;return texture2D(uKbH,uv).r;}
// Flow lines: noise drawn out along the flow and carried with it at sp (two phases, each restarting while the other is at full weight).
float kbStreak(vec2 q,vec2 fd,float sp){vec2 rt=vec2(fd.y,-fd.x);float a=0.;
  for(int i=0;i<2;i++){float ph=fract(uTime*.25+float(i)*.5);float wt=1.-abs(2.*ph-1.);vec2 o=q-fd*sp*ph*4.;
    a+=wt*fbm(vec3(dot(o,rt)*4.5+float(i)*7.1,dot(o,fd)*.3+float(i)*3.3,float(i)*5.));}
  return a;}
// The mirror pass's picture at p, shifted by the ripples' tilt and softened where the water is broken. The mirrored camera
// sees every reflected point the camera sees, so only the ripples' shift can leave the picture: it is held at the edge (the code's drawn
// sky showed there as bright slivers). dk (0 to 1): how far the ripples move it; at the waterline they die out, and the picture past the
// waterline (what the cut at the water's level took out: the sky) is not reached. Where the ripples' tilt changes faster than a
// pixel (fwidth), the shift is held back by that much (there it picked bank and sky by turns from pixel to pixel, a
// stippled speckle), and the picture is read softly across as well as up and down.
vec3 kbMirror(vec3 p,vec3 n,float dk){vec4 c=uKbReflM*vec4(p,1.);dk/=1.+${f(B.mirror.alias)}*length(fwidth(n.xz));
  vec2 uv=clamp(c.xy/c.w+n.xz*vec2(1.,-1.)*uKbReflK.x*dk,.002,.998);
  float br=clamp(length(n.xz)*25.,0.,1.);float s=uKbReflK.y*(.3+.7*br)*dk+.0015;vec3 a=vec3(0.);float ws=0.;
  for(int i=-4;i<=4;i++){float k=float(i)/4.;float w=exp(-2.5*k*k);a+=texture2D(uKbRefl,uv+vec2(.45*s*sin(float(i)*2.1),k*s)).rgb*w;ws+=w;}
  return a/ws;}
`;
/**
 * The brook's changes as [the code's text, what takes its place] (coded.ts AQ_GLSL and codeMaterial; each must be there, or the
 * brook fails loudly: a change in the code's water would otherwise leave the look's silently off).
 */
export const BROOK_PATCH: readonly (readonly [string, string])[] = [
  ["vec3 aqLight(vec3 p,float inP){", BROOK_DECL + "vec3 aqLight(vec3 p,float inP){"],
  // The bed: silt, with stones, more of them toward the banks, and a little weed; its height from the height map.
  [
    "col=mix(vec3(.2,.16,.1),vec3(.3,.27,.22),pb)*(.7+.6*s);col=mix(col,vec3(.11,.14,.07),.5*smoothstep(.5,.7,fbm(vec3(p.xz*1.3,6.))));",
    "float kst=smoothstep(.52,.64,ns(vec3(p.xz*4.5,4.)))*(.35+.65*smoothstep(1.,2.3,off));float kpb=smoothstep(.56,.7,ns(vec3(p.xz*13.,9.)));" +
      "col=mix(vec3(.22,.18,.12)*(.75+.5*s),vec3(.1,.09,.075)*(.75+.5*ns(vec3(p.xz*29.,2.))),max(kst,.6*kpb));" +
      "col=mix(col,vec3(.06,.08,.035),.4*smoothstep(.55,.72,fbm(vec3(p.xz*1.3,6.))));",
  ],
  ["return g+(-10.5-.12*max(-74.-p.z,0.)-g)*sh;", "return kbBedH(p.xz,g+(-10.5-.12*max(-74.-p.z,0.)-g)*sh);"],
  // The flow: slow along the brook, quickening toward the mouth; flow lines that calm or roughen the ripples in bands; finer ripples.
  [
    "float sp=mix(2.4,.6,smoothstep(0.,14.,dz));",
    `float kbQ=1.-smoothstep(${f(B.flow.quicken[1])},${f(B.flow.quicken[0])},q.y);float sp=mix(mix(${f(B.flow.outlet)},${f(B.flow.along)},smoothstep(0.,10.,dz)),${f(B.flow.mouth)},kbQ);`,
  ],
  [
    "vec2 G=aqRip(q,fd,sp,mix(6.,2.6,sea),mix(.0018+.009*foot,.004,sea),mix(.5,.85,smoothstep(0.,4.,dz)));",
    "vec2 G=aqRip(q,fd,sp,mix(6.,2.6,sea),mix(.0018+.009*foot,.004,sea),mix(.5,.85,smoothstep(0.,4.,dz)));" +
      `float kbSt=smoothstep(.3,.7,kbStreak(q,fd,sp));G*=mix(.35,1.4,kbSt)*(1.+1.3*kbQ);G+=aqRip(q+vec2(5.3,1.7),fd,sp*1.3,${f(B.ripple.scale)},${f(B.ripple.height)}*(1.+kbQ)*mix(.4,1.4,kbSt),.6);`,
  ],
  ["float deep=1.-smoothstep(-74.,-50.,q.y);", `float deep=1.-smoothstep(${f(B.deep[1])},${f(B.deep[0])},q.y);`],
  // Its sunlight stops in the shadow map's shade: on what it shows of its bed and body, and its glint.
  ["return uAmb+uSunC*max(uSunD.y,0.)/3.14159;", "return uAmb+uSunC*max(uSunD.y,0.)/3.14159*aqShK;"],
  ["col+=uSunC*(a2/(3.14159*dg*dg))", "col+=aqShK*uSunC*(a2/(3.14159*dg*dg))"],
  // Clearer water, a peaty body, the flow lines faintly in it. Toward the mouth its bed fades out into the dark body (deep), as the
  // code's water deepened into the sea's look there, so the sunset frames keep their dark water over the beach's shallows.
  [
    "vec3 tr=exp(-mix(vec3(7.,4.2,3.6),vec3(11.,10.5,10.),murk)*path);",
    `vec3 tr=exp(-mix(${v3(B.clear.settled)},${v3(B.clear.murk)},murk)*path);`,
  ],
  [
    "vec3 body=bed*tr+mix(vec3(.02,.05,.06),vec3(.014,.016,.015),murk)*(1.-tr);",
    `vec3 body=bed*tr+${v3(B.body)}*(1.-tr);body*=1.+.35*(kbSt-.5);body=mix(body,${v3(B.body)},deep);`,
  ],
  // The mirror pass's picture in place of the code's drawn banks and trees; the boat is in that picture, so its drawn copy goes.
  ["vec3 env=aqEnv(p,rd,inP);", "vec3 env=aqEnv(p,rd,inP);if(uKbReflK.w>.5)env=kbMirror(p,n,smoothstep(0.,.12,depth));"],
  ["if(uBoat.w>0.){vec3 bp=vec3(uBoat.x,uBoat.y,uBoat.z);", "if(uBoat.w>0.&&uKbReflK.w<.5){vec3 bp=vec3(uBoat.x,uBoat.y,uBoat.z);"],
  // The bright ring round the letter where the water rises to it (the meniscus) is broken and uneven, as a real one is in moving water
  // (a perfect ring read as drawn).
  [
    "col+=aqEnv(p,normalize(rd+vec3(0.,.25,0.)),inP)*.05*exp(-pow((m-1.02)/.06,2.))*uBoat.w*uBoatR.z;",
    "col+=aqEnv(p,normalize(rd+vec3(0.,.25,0.)),inP)*.035*exp(-pow((m-1.02-.05*(fbm(vec3(q*5.,uTime*.4))-.5))/.045,2.))*smoothstep(.3,.7,fbm(vec3(q*9.,uTime*.7)))*uBoat.w*uBoatR.z;",
  ],
  ["{float aqA;outgoingLight=aqShade(vWP,aqA);", "{if(uKbReflK.z>.5)discard;aqShK=kbShadow();float aqA;outgoingLight=aqShade(vWP,aqA);"],
];
/** The shadow at the water from the sun (the coast's one shadowed light), read as three's lights read it. */
export const BROOK_SHADOW = [
  "#include <shadowmap_pars_fragment>",
  `#include <shadowmap_pars_fragment>
float kbShadow(){
#if defined(USE_SHADOWMAP)&&NUM_DIR_LIGHT_SHADOWS>0
DirectionalLightShadow ks=directionalLightShadows[0];return getShadow(directionalShadowMap[0],ks.shadowMapSize,ks.shadowIntensity,ks.shadowBias,ks.shadowRadius,vDirectionalShadowCoord[0]);
#else
return 1.;
#endif
}`,
] as const;

/** The mirror pass's uniforms the brook reads: its picture, world to picture, and [tilt shift, smear, in the pass, on]. While the pass
 * draws, the brook draws nothing (it stays shown: hiding it there left one pixel of the next frame changed, after a seek through 30 s). */
export type BrookMirrorU = { uKbRefl: { value: T.Texture | null }; uKbReflM: { value: T.Matrix4 }; uKbReflK: { value: T.Vector4 } };
export function brookMirrorUniforms(THREE: typeof T): BrookMirrorU {
  return { uKbRefl: { value: null }, uKbReflM: { value: new THREE.Matrix4() }, uKbReflK: { value: new THREE.Vector4(B.mirror.shift, B.mirror.smear, 0, 0) } };
}

/** Puts the look's brook on the code's water material (chained onto its own shader changes). `height`: the coast's height map. */
export function brookUnderLook(m: T.MeshStandardMaterial, height: { tex: T.Texture; rect: T.Vector4 }, mirror: BrookMirrorU): void {
  const base = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  m.onBeforeCompile = (sh, r) => {
    base.call(m, sh, r);
    let fs = sh.fragmentShader;
    for (const [from, to] of [...BROOK_PATCH, BROOK_SHADOW]) {
      if (!fs.includes(from)) throw new Error("bar 02: the code brook's shader changed (coastlook.ts BROOK_PATCH): " + from.slice(0, 60));
      fs = fs.replace(from, to);
    }
    sh.fragmentShader = fs;
    Object.assign(sh.uniforms, mirror, { uKbH: { value: height.tex }, uKbHR: { value: height.rect } });
  };
  m.customProgramCacheKey = () => key + "|kbbrook";
  m.needsUpdate = true;
}

/** Gives a mirror's target the buffers of the target the frame draws into: its sample count, and a stencil beside the depth or none. */
export function matchFormat(rt: T.WebGLRenderTarget, frame: T.WebGLRenderTarget | null): void {
  const samples = frame?.samples ?? 0;
  const stencil = frame?.stencilBuffer ?? false;
  if (rt.samples === samples && rt.stencilBuffer === stencil) return;
  rt.dispose(); // three.js sets a target's buffers up once: the next draw makes them anew
  rt.samples = samples;
  rt.stencilBuffer = stencil;
}

/**
 * The brook's mirror pass (as take.ts kitMirror for the lane): the coast drawn from the camera turned over in the water's rest level
 * (SEA_Y), cut at that level (an oblique near plane), at `size` of the frame, into a half-float picture the water reads. `hide`: what
 * the picture leaves out (the sea, the gap under the door; the brook itself draws nothing in it). `during(on)`: called with true before the pass and false
 * after (the grade and the sun's disc off in it: the water grades what it shows, and draws the sun's glint itself). Every value it sets
 * is put back. `level`: the height it mirrors at (`?look=real`: the water at the boat); left out, SEA_Y. Returns whether it drew.
 */
export function brookMirror(THREE: typeof T, s: Set3, u: BrookMirrorU, hide: readonly T.Object3D[], during: (on: boolean, r: T.WebGLRenderer) => void, level?: () => number): (r: T.WebGLRenderer, w: number, h: number, on: boolean) => boolean {
  const cam = new THREE.PerspectiveCamera();
  const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: true });
  rt.texture.minFilter = rt.texture.magFilter = THREE.LinearFilter;
  rt.texture.generateMipmaps = false;
  const n = new THREE.Vector3(0, 1, 0);
  const P = new THREE.Vector3(LANE_X, SEA_Y, -55);
  const C = new THREE.Vector3();
  const view = new THREE.Vector3();
  const look = new THREE.Vector3();
  const tgt = new THREE.Vector3();
  const rot = new THREE.Matrix4();
  const plane = new THREE.Plane();
  const clip = new THREE.Vector4();
  const q = new THREE.Vector4();
  const vis: boolean[] = hide.map(() => true);
  u.uKbRefl.value = rt.texture;
  return (r, w, h, on) => {
    u.uKbReflK.value.w = on ? 1 : 0;
    if (!on) return false;
    const c = s.camera;
    if (level) P.y = level();
    C.setFromMatrixPosition(c.matrixWorld);
    const rw = Math.max(2, Math.round(w * B.mirror.size));
    const rh = Math.max(2, Math.round(h * B.mirror.size));
    if (rt.width !== rw || rt.height !== rh) rt.setSize(rw, rh);
    if (s.real) matchFormat(rt, r.getRenderTarget()); // as take.ts kitMirror
    view.subVectors(P, C).reflect(n).negate().add(P);
    rot.extractRotation(c.matrixWorld);
    look.set(0, 0, -1).applyMatrix4(rot).add(C);
    tgt.subVectors(P, look).reflect(n).negate().add(P);
    cam.position.copy(view);
    cam.up.set(0, 1, 0).applyMatrix4(rot).reflect(n);
    cam.lookAt(tgt);
    cam.near = c.near;
    cam.far = c.far;
    cam.updateMatrixWorld();
    cam.projectionMatrix.copy(c.projectionMatrix);
    u.uKbReflM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    plane.setFromNormalAndCoplanarPoint(n, P).applyMatrix4(cam.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const e = cam.projectionMatrix.elements;
    q.set((Math.sign(clip.x) + e[8]!) / e[0]!, (Math.sign(clip.y) + e[9]!) / e[5]!, -1, (1 + e[10]!) / e[14]!);
    clip.multiplyScalar(2 / clip.dot(q));
    e[2] = clip.x;
    e[6] = clip.y;
    e[10] = clip.z + 1;
    e[14] = clip.w;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    const was = r.getRenderTarget();
    for (let i = 0; i < hide.length; i++) {
      vis[i] = hide[i]!.visible;
      hide[i]!.visible = false;
    }
    during(true, r);
    u.uKbReflK.value.z = 1;
    // The brook is still drawn here (it discards every pixel), so its own picture is unbound while it is drawn into: a target read and
    // written at once is an error the graphics driver warns of (at 22 to 31 s). Under `real` only, so
    // that the other looks run exactly the code they had.
    if (s.real) u.uKbRefl.value = null;
    r.setRenderTarget(rt);
    r.clear(true, true, true);
    r.render(s.scene, cam);
    u.uKbReflK.value.z = 0;
    u.uKbRefl.value = rt.texture;
    during(false, r);
    for (let i = 0; i < hide.length; i++) hide[i]!.visible = vis[i]!;
    r.setRenderTarget(was);
    return true;
  };
}
