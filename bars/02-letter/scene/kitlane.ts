// The kit proof (?look=kit only): the lane's end at 19 to 21 s, built through the kits as the first room was. Its shapes are
// model-kit's two packs (models/lane: lane_ground and lane_fronts), its light model-kit's bake of them (one sky layer, one lantern
// layer), its materials paint-kit's picture sets (surfaces.ts KIT_SURFACES). The page adds the wet: each set made wet from its dry
// self, darker and less rough, and water standing where its height picture is low (the joints first, then the hollows), with the code
// lane's own rain rings and splashes in it (coded.ts KIT_RAIN_GLSL). Only a kit look and `real` (the page with no ?look=) load it.
import type * as T from "three";
import { KIT_RAIN_GLSL } from "./coded.js";
import { KIT_SURFACES, kitPictureNames, kitSlot, type KitSurface } from "./surfaces.js";
import { COPE_Y, END_Z, LANE_X, WATER_Y } from "./route.js";

/**
 * Where the bake lives, under bars/02-letter: the four files the page loads, copied from what `model-kit bake` writes (models/lane/stage.json, its
 * out/ folder, which git ignores). In the repo, since the page with no ?look= draws them.
 */
export const KIT_BAKE_DIR = "models/lane/bake/";
/** The kit scene's scale: town units per metre (models/lane/SIZES.md, the door on house 125 set to 2.0 m). */
export const KIT_UPM = 0.2364687;
/** The pavement's level (houses.ts STREET_LEVEL), the kit scene's y 0. */
export const KIT_GROUND_Y = -8.82;
/** The kit ground's near end (town z): the code lane's floor runs from here toward the camera. */
export const KIT_NEAR_Z = -28.325;
/** The kit barrel's back (town z): the code pipe takes over from here. */
export const KIT_BARREL_BACK = END_Z - 0.6;
/** The lane houses the kit fronts stand for (houses.ts index): 125 (brick, right) and 135 (ashlar corner, left). */
export const KIT_HOUSES: readonly number[] = [125, 135];
/**
 * The sky layer's value (bake-mixer.js setLights): Blender world strength and colour (linear). 0.2 matches the code lane's fill on an
 * open, up-facing stone under the overcast look (by eye at 20 s); the colour is the lighting dome's zenith (coded.ts DAWN_ZENITH) over
 * its mean. The lantern is unlit at dawn: its layer is left out (strength 0).
 */
export const KIT_SKY = { strength: 0.2, color: [0.93, 1.0, 1.07] as const };
/**
 * The wall lantern is lit (its bake layer, models/lane/stage.json piece_lights): a warm practical in the cool dawn, by eye
 * against the sky at 0.2. Its glass glows (emissive, linear) and its light is mirrored in the wet ground (look.ts lamps).
 */
export const KIT_LANTERN = { strength: 14, color: [1.0, 0.72, 0.42] as const, glass: 3.2 };
/** One window lit behind a net curtain (house 125's sash): its glow, linear, warm. */
export const KIT_WINDOW = { color: [1.0, 0.66, 0.36] as const, glow: 0.22 };
/** The bake's light as one look sets it (look.ts kitLight): the sky layer's strength and colour, the lantern layer's strength, the
 * lantern glass's and the lit window's glow. KIT_LIGHT is the kit look's own. */
export type KitLight = { sky: number; skyColor: readonly [number, number, number]; lantern: number; glass: number; window: number };
export const KIT_LIGHT: KitLight = { sky: KIT_SKY.strength, skyColor: KIT_SKY.color, lantern: KIT_LANTERN.strength, glass: KIT_LANTERN.glass, window: KIT_WINDOW.glow };
/** bake-mixer.js UNITS: a baked texel is irradiance over pi; three.js wants irradiance. */
export const BAKE_UNITS = Math.PI;
/**
 * The water on each ground set (metres, on its own height picture): the level it stands to everywhere, and how much higher it stands in
 * a hollow. Setts: joints are 11 to 21 mm under the crowns (paint-kit swatch notes), so a level of -12 mm fills them; in a hollow 11 mm
 * more covers the lower setts (22 mm drowned whole patches, read as blocky shapes). Flags: joints 6 to 14 mm low; -8 mm
 * fills them; 6 mm more covers the lowest.
 */
export const KIT_WATER: Record<string, readonly [number, number]> = { Setts: [-0.012, 0.011], Flags: [-0.008, 0.006] };
/** How soaked each kind of surface is: the ground, the walls (more at their foot). */
export const KIT_SOAK = { ground: 0.9, wall: 0.6 } as const;

export type BakeInfo = {
  size: number;
  mode: string;
  uv_channel: Record<string, number>;
  unseen?: string[];
  layers: Record<string, { picture: string }>;
  lights?: { id: string; position: [number, number, number]; layer: string }[];
};
export type HdrPicture = { width: number; height: number; data: Float32Array };
export type KitAssets = { scene: T.Object3D; info: BakeInfo; sky: HdrPicture; lantern?: HdrPicture; sets: Map<string, T.Texture> };
/** The lantern's place in the town (the bake's piece light), for its glow in the haze and its mirror on the wet ground. */
export const kitLanternAt = (info: BakeInfo): [number, number, number] | null => info.lights?.find((l) => l.layer === "lantern")?.position ?? null;

const at = (f: string): string => new URL("../../../../bars/02-letter/" + f, import.meta.url).href;

/**
 * bake-mixer.js decodeHdrPng, ported: a PNG `model-kit bake` wrote beside a layer's .exr (8-bit RGBA, every row's filter 0, colour
 * times 2^(alpha - 136)), read from its bytes (an <img> or a canvas would multiply colour by alpha). RGBA float32, top row first.
 */
export async function decodeHdrPng(buffer: ArrayBuffer): Promise<HdrPicture> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = [137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length < 8 || magic.some((b, i) => bytes[i] !== b)) throw new Error("bar 02: the bake's light picture is not a PNG");
  let width = 0;
  let height = 0;
  let head = "";
  const parts: Uint8Array[] = [];
  for (let p = 8; p + 8 <= bytes.length; ) {
    const length = view.getUint32(p);
    const kind = String.fromCharCode(...bytes.subarray(p + 4, p + 8));
    if (kind === "IHDR") {
      width = view.getUint32(p + 8);
      height = view.getUint32(p + 12);
      head = [...bytes.subarray(p + 16, p + 21)].join(",");
    } else if (kind === "IDAT") parts.push(bytes.subarray(p + 8, p + 8 + length));
    p += 12 + length;
  }
  if (head !== "8,6,0,0,0") throw new Error("bar 02: the bake's light picture is not 8-bit RGBA without interlace");
  const stream = new Blob(parts as BlobPart[]).stream().pipeThrough(new DecompressionStream("deflate"));
  const raw = new Uint8Array(await new Response(stream).arrayBuffer());
  const row = 1 + width * 4;
  if (raw.length !== height * row) throw new Error(`bar 02: the bake's light picture holds ${raw.length} bytes, not ${height * row}`);
  const data = new Float32Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    if (raw[y * row] !== 0) throw new Error("bar 02: a row of the bake's light picture is filtered; only filter 0 is read");
    for (let x = 0; x < width; x++) {
      const i = y * row + 1 + x * 4;
      const o = (y * width + x) * 4;
      const e = raw[i + 3]!;
      const s = e ? 2 ** (e - 136) : 0;
      data[o] = raw[i]! * s;
      data[o + 1] = raw[i + 1]! * s;
      data[o + 2] = raw[i + 2]! * s;
      data[o + 3] = 1;
    }
  }
  return { width, height, data };
}

/** The light map one layer gives at a value (bake-mixer.js setLights, its sum pass done once here on the CPU): texel x colour x
 * strength x UNITS, as half floats (RGBA, top row first). */
export function lightMapData(THREE: typeof T, pic: HdrPicture, strength: number, color: readonly [number, number, number]): Uint16Array<ArrayBuffer> {
  return lightMapSum(THREE, [{ pic, strength, color }]);
}
/** Several layers' light maps summed (bake-mixer.js setLights with more than one layer lit). The pictures share one size. */
export function lightMapSum(THREE: typeof T, layers: readonly { pic: HdrPicture; strength: number; color: readonly [number, number, number] }[]): Uint16Array<ArrayBuffer> {
  const n = layers[0]!.pic.data.length;
  for (const l of layers) if (l.pic.data.length !== n) throw new Error("bar 02: the bake's light pictures differ in size");
  const ks = layers.map((l) => l.color.map((c) => c * l.strength * BAKE_UNITS));
  const out = new Uint16Array(n);
  const half = THREE.DataUtils.toHalfFloat;
  for (let i = 0; i < n; i += 4) {
    for (let c = 0; c < 3; c++) {
      let v = 0;
      for (let j = 0; j < layers.length; j++) v += layers[j]!.pic.data[i + c]! * ks[j]![c]!;
      out[i + c] = half(v);
    }
    out[i + 3] = half(1);
  }
  return out;
}

/** Loads the bake (its scene and its sky picture) and every picture the kit slots read. */
export async function loadKitLane(THREE: typeof T, gltf: { loadAsync(url: string): Promise<{ scene: T.Object3D }> }): Promise<KitAssets> {
  const fail = (what: string) => (): never => {
    throw new Error("bar 02: the kit lane's " + what + " did not load (models/lane/bake, made by model-kit bake: models/lane/stage.json)");
  };
  const info = (await fetch(at(KIT_BAKE_DIR + "bake.json"))
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .catch(fail("bake.json"))) as BakeInfo;
  const loader = new THREE.TextureLoader();
  const files = [...new Set(Object.values(KIT_SURFACES).flatMap(kitPictureNames))];
  const layer = (f: string): Promise<HdrPicture> =>
    fetch(at(KIT_BAKE_DIR + f))
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .catch(fail(f))
      .then(decodeHdrPng);
  const [glb, sky, lantern, ...tex] = await Promise.all([
    gltf.loadAsync(at(KIT_BAKE_DIR + "lane.glb")).catch(fail("lane.glb")),
    layer("sky.png"),
    layer("lantern.png"),
    ...files.map((f) =>
      loader.loadAsync(at("surfaces/" + f)).catch(() => {
        throw new Error("bar 02: the picture did not load: " + f);
      }),
    ),
  ]);
  const sets = new Map<string, T.Texture>();
  files.forEach((f, i) => {
    const t = tex[i]!;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (f.endsWith("_color.jpg")) t.colorSpace = THREE.SRGBColorSpace;
    sets.set(f, t);
  });
  return { scene: glb.scene, info, sky, lantern, sets };
}

/** The bake's name for a mesh: its glTF node name (GLTFLoader keeps it in userData.name; `name` loses the `/`). */
export const bakeNameOf = (o: T.Object3D): string => String((o.userData["name"] as string | undefined) ?? o.name);

/** The uniforms every kit material shares: the take's clock (the rain), the ground, the look's sky in the water. */
export type KitShared = { uTime: { value: number }; uKGeo: { value: T.Vector4 }; uKEnvK: { value: number } };

const SHADER = /* glsl */ `
varying vec3 vKW;
uniform float uTime;uniform vec4 uKGeo;uniform float uKEnvK;uniform vec4 uKWet;uniform vec2 uKHR;
#ifdef KIT_H
uniform sampler2D uKH;
#endif
${KIT_RAIN_GLSL}
float kWc=0.;
// What a reflected ray from P meets in the lane's end: the overcast sky (with soft cloud), the end wall up to its coping and the two
// fronts up to about the eaves, each a wet facade (coded.ts rainFacade), soft over the blur b; the nearest hit wins.
vec3 kEnv(vec3 P,vec3 R){R.y=max(R.y,1e-3);
  vec3 c=RZ*(1.+2.*R.y)/3.*(1.+.6*(fbm(vec3(R.xz/(R.y+.15)*4.,3.))-.5));
  float tE=R.z<-1e-4?(${END_Z.toFixed(4)}-P.z)/R.z:1e9;
  float xf=R.x<0.?-4.33:-1.88;float tS=abs(R.x)>1e-4?(xf-P.x)/R.x:1e9;if(tS<0.)tS=1e9;
  if(tE<tS&&tE<1e8){vec3 H=P+tE*R;float b=.02+.03*tE;c=mix(c,rainFacade(H.x,H.y,3.,b),smoothstep(-b,b,${(COPE_Y + 0.09).toFixed(4)}-H.y));}
  else if(tS<1e8){vec3 H=P+tS*R;float b=.02+.03*tS;c=mix(c,rainFacade(H.z,H.y,R.x<0.?1.:2.,b),smoothstep(-b,b,-4.5-H.y));}
  // The lit lantern in the wet ground: a warm column toward the eye, narrow across and long along (look.ts lkEnv's rule).
  if(uLkLampK.z>0.){vec2 rh=normalize(R.xz+1e-5);for(int i=0;i<3;i++){vec3 d=uLkLamp[i].xyz-P;float L=length(d);d/=L;
    float ca=dot(rh,normalize(d.xz+1e-5)),el=R.y-d.y;c+=uLkLampC*uLkLampK.z*exp(-(1.-ca)/.003-el*el/.08)/(1.+.6*L*L);}}
  return c;}
`;

const WET = /* glsl */ `
{vec3 gW=normalize((vec4(normalize(vNormal),0.)*viewMatrix).xyz);
  float up=smoothstep(.75,.95,gW.y);
  float hy=(vKW.y-uKGeo.x)/uKGeo.y;vec2 pm=vKW.xz/uKGeo.y;float pw=length(fwidth(vKW));
  // A wall is soaked less than the ground, most at its foot (the splash), and unevenly down its face (the rain's runs).
  float soak=mix(uKWet.y*mix(.75+.5*ns(vec3(pm.x*5.+pm.y*5.,hy*.35,1.)),1.4,1.-smoothstep(.05,.5,hy)),uKWet.x,up);soak=clamp(soak,0.,1.);
  float h=0.,dh=.0006;
#ifdef KIT_H
  h=mix(uKHR.x,uKHR.y,texture2D(uKH,vMapUv).r);dh=max(dh,fwidth(h));
#endif
  // The water's level: the set's own everywhere (the joints), higher in the lane's hollows (a slow field over the ground), so there
  // whole stones go under. Water stands only on what faces up, and only on the sets that carry a height picture.
  float hol=smoothstep(.44,.62,fbm(vec3(pm*.5,2.)));float L=uKWet.z+uKWet.w*hol;
  kWc=up*smoothstep(-dh,dh,L-h);
#ifndef KIT_H
  kWc=0.;
#endif
  float dp=smoothstep(.0004,.002,L-h);
  diffuseColor.rgb*=mix(1.,.45,soak);
  // The channel's tide line: on the stones over the water, a band the water and its splash keep wet, darkest at the water, with
  // green-black algae in it, and its top edge ragged (the stone met the water in one clean line).
  if(abs(vKW.x-(${LANE_X.toFixed(4)}))<${(1.95 * 0.2364687).toFixed(4)}&&up<.5){float hw=(vKW.y-(${WATER_Y.toFixed(4)}))/uKGeo.y;
    float rag=fbm(vec3(vKW.z/uKGeo.y*3.,hw*2.,5.));float tl=1.-smoothstep(.0,.05+.09*rag,hw);
    float alg=smoothstep(.45,.65,fbm(vec3(vKW.z/uKGeo.y*6.,hw*14.,9.)))*(1.-smoothstep(.0,.035+.04*rag,hw));
    diffuseColor.rgb*=mix(1.,.4,tl);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.028,.036,.022),.85*alg);
    roughnessFactor=mix(roughnessFactor,.55,tl);}
  roughnessFactor=mix(roughnessFactor,roughnessFactor*.45+.1,soak);
  normal=normalize(mix(normal,normalize(vNormal)*faceDirection,kWc));
  if(kWc>.002){vec3 V=normalize(vKW-cameraPosition);float rg=rainRings(vKW.xz,pw)*dp*kWc;
    vec3 wn=normalize(vec3(.018*dp*(ns(vec3(vKW.x*20.,1.,vKW.z*20.))-.5),1.,.018*dp*(ns(vec3(vKW.x*20.,4.,vKW.z*20.))-.5)));
    vec3 env=kEnv(vKW,reflect(V,wn));env=mix(env,RZ*.6,.4*clamp(rg,0.,1.))*(1.-.4*clamp(-rg,0.,1.));
    float c=clamp(-dot(V,wn),0.,1.),F0=mix(.03,.2,dp),fr=kWc*(F0+(1.-F0)*pow(1.-c,5.));
    diffuseColor.rgb*=1.-fr;totalEmissiveRadiance+=fr*env*uKEnvK+vec3(.5)*rainSplash(vKW.xz,pw)*kWc*dp*uKEnvK;}}
`;

/** One kit material: a slot's set (or the model's own colour), the baked sky on UV 1, the wet. */
function kitMaterial(THREE: typeof T, slot: string, s: KitSurface, own: T.MeshStandardMaterial, sets: Map<string, T.Texture>, light: T.Texture | null, shared: KitShared, glow = ""): T.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: own.color.clone(), roughness: own.roughness, metalness: own.metalness });
  m.name = "Kit" + slot;
  const water = KIT_WATER[slot];
  const ground = s.maker === "paint-kit" && s.ground === true;
  const uKWet = { value: new THREE.Vector4(KIT_SOAK.ground, KIT_SOAK.wall, water?.[0] ?? 0, water?.[1] ?? 0) };
  const uKHR = { value: new THREE.Vector2(0, 0) };
  let uKH: { value: T.Texture } | null = null;
  if (s.maker !== "plain") {
    const pick = (suffix: string): T.Texture => {
      const t = sets.get(s.file + suffix);
      if (!t) throw new Error("bar 02: no picture " + s.file + suffix);
      const k = t.clone();
      k.repeat.setScalar(1 / s.metres);
      return k;
    };
    m.map = pick("_color.jpg");
    m.normalMap = pick("_normal.png");
    m.roughnessMap = pick("_rough.png");
    m.roughness = 1;
    if (s.maker === "grain") m.color.setRGB(own.color.r / s.mean[0], own.color.g / s.mean[1], own.color.b / s.mean[2]);
    else m.color.setRGB(1, 1, 1);
    if (s.maker === "paint-kit" && s.height && ground) {
      uKH = { value: pick("_height.png") };
      uKHR.value.set(s.height.min, s.height.max);
    }
  }
  if (light) {
    m.lightMap = light;
    m.lightMapIntensity = 1;
  }
  m.userData["kitBaked"] = !!light;
  if (glow === "|lamp") m.emissive.setRGB(...KIT_LANTERN.color).multiplyScalar(KIT_LANTERN.glass);
  if (glow === "|window") m.emissive.setRGB(...KIT_WINDOW.color).multiplyScalar(KIT_WINDOW.glow);
  m.defines = { ...(uKH ? { KIT_H: "" } : {}), ...(light ? { KIT_BAKED: "" } : {}), ...(glow === "|window" ? { KIT_CURTAIN: "" } : {}) };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, shared, { uKWet, uKHR }, uKH ? { uKH } : {});
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vKW;")
      .replace("#include <fog_vertex>", "vKW=(modelMatrix*vec4(transformed,1.)).xyz;\n#include <fog_vertex>");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\n" + SHADER)
      .replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\n" +
          // A net curtain behind the panes: folds about 8 cm apart (a little uneven), the room's lamp low in it, so the glow is
          // stronger low and fades up the pane.
          "#ifdef KIT_CURTAIN\n{float zf=vKW.z/uKGeo.y;float fold=.55+.45*sin(zf*72.+1.7*sin(zf*9.));float hy=(vKW.y-uKGeo.x)/uKGeo.y;totalEmissiveRadiance*=fold*(1.15-.35*smoothstep(1.,2.6,hy));}\n#endif\n" +
          WET,
      )
      // The bake holds the sky's whole light, its occlusion with it (an indirect bake with the sky as a full layer): the live
      // hemisphere, ambient and the environment's diffuse would add light that passes through stone. The environment's reflections
      // stay, dimmed where the bake says the sky is hidden, and give way to the standing water's own mirror.
      .replace(
        "#include <lights_fragment_maps>",
        `#ifdef KIT_BAKED
irradiance=vec3(0.);
#endif
#include <lights_fragment_maps>
#ifdef KIT_BAKED
iblIrradiance=vec3(0.);
{vec3 kL=texture2D(lightMap,vLightMapUv).rgb*lightMapIntensity;radiance*=clamp(dot(kL,vec3(.2126,.7152,.0722))/uKGeo.z,0.,1.);}
#endif
radiance*=1.-kWc;`,
      );
  };
  m.customProgramCacheKey = () => "kit|" + slot + (light ? "|baked" : "") + (uKH ? "|h" : "") + glow;
  return m;
}

/** The nameplate's front face (the one facing the lane, -x) shows the plate picture's name (props.ts PLATE_UV.name: u 0 to 1, v 0.5
 * to 1, the picture loaded flipped); its edges and back sample the picture's white patch. +z runs to the reader's right. */
export function plateUVs(pos: ArrayLike<number>, nrm: ArrayLike<number>, count: number): Float32Array {
  let [z0, z1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < count; i++) {
    z0 = Math.min(z0, pos[i * 3 + 2]!);
    z1 = Math.max(z1, pos[i * 3 + 2]!);
    y0 = Math.min(y0, pos[i * 3 + 1]!);
    y1 = Math.max(y1, pos[i * 3 + 1]!);
  }
  const uv = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    if (nrm[i * 3]! < -0.5) {
      uv[i * 2] = (pos[i * 3 + 2]! - z0) / Math.max(z1 - z0, 1e-6);
      uv[i * 2 + 1] = 0.5 + (0.5 * (pos[i * 3 + 1]! - y0)) / Math.max(y1 - y0, 1e-6);
    } else uv.set([0.0625, 0.25], i * 2);
  }
  return uv;
}

/** Joins geometries already in the world's frame into one: position, normal, uv and (baked) uv1, indexed. */
export function mergeWorld(THREE: typeof T, geos: T.BufferGeometry[], uv1: boolean): T.BufferGeometry {
  const names = ["position", "normal", "uv", ...(uv1 ? ["uv1"] : [])];
  const size: Record<string, number> = { position: 3, normal: 3, uv: 2, uv1: 2 };
  let n = 0;
  let ni = 0;
  for (const g of geos) {
    n += g.getAttribute("position").count;
    ni += g.index ? g.index.count : g.getAttribute("position").count;
  }
  const out = new THREE.BufferGeometry();
  const arrays = Object.fromEntries(names.map((k) => [k, new Float32Array(n * size[k]!)]));
  const index = new Uint32Array(ni);
  let v = 0;
  let w = 0;
  for (const g of geos) {
    const c = g.getAttribute("position").count;
    for (const k of names) {
      const a = g.getAttribute(k) as T.BufferAttribute | undefined;
      if (!a) throw new Error("bar 02: a kit part has no " + k);
      for (let i = 0; i < c; i++) for (let j = 0; j < size[k]!; j++) arrays[k]![(v + i) * size[k]! + j] = a.getComponent(i, j);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) index[w++] = g.index.getX(i) + v;
    else for (let i = 0; i < c; i++) index[w++] = v + i;
    v += c;
  }
  for (const k of names) out.setAttribute(k, new THREE.BufferAttribute(arrays[k]!, size[k]!));
  out.setIndex(new THREE.BufferAttribute(index, 1));
  out.computeBoundingSphere();
  return out;
}

/** The kit's ground for the rest of the lane (street.ts): its setts, flags and kerb stone without the bake's light, lit live. */
export type KitGround = { setts: T.Material; flags: T.Material; kerb: T.Material };
export type KitLane = { group: T.Group; shared: KitShared; ground: KitGround; fronts: ReadonlyMap<string, T.Box3>; brick: T.Material; update(time: number): void };
/**
 * The lane houses whose kit piece is a front only, a wall about 0.15 thick (house index to its piece). Down at the lane's end the code
 * house it stands for draws only its shadow (take.ts ghosts), so the house behind the front, and its end wall toward the camera, are
 * gone: past the front's near end the eye sees through to the shore. Each gets a body (kitBodyGeometry) behind its front.
 */
export const KIT_BODIES: ReadonlyMap<number, string> = new Map([[125, "front_right"]]);
/**
 * A front's house body: a box from just inside the front's back to the house's back, the front's length and height, the kit
 * brick on it in metre UVs (an upright face reads across and up, the top reads x and z), so its bricks are the front's size.
 */
export function kitBodyGeometry(THREE: typeof T, min: readonly [number, number, number], max: readonly [number, number, number]): T.BufferGeometry {
  const g = new THREE.BoxGeometry(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  g.translate((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
  const p = g.getAttribute("position");
  const n = g.getAttribute("normal");
  const uv = g.getAttribute("uv");
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const up = Math.abs(n.getY(i)) > 0.5;
    const across = up || Math.abs(n.getZ(i)) > 0.5 ? x : z;
    uv.setXY(i, across / KIT_UPM, (up ? z : y) / KIT_UPM);
  }
  uv.needsUpdate = true;
  return g;
}
/** The kit setts' metre UVs from world x and z (measured on the bake's setts, exact): the code lane's ground continues the pattern. */
export const KIT_GROUND_UV = { k: -1 / KIT_UPM, u0: -141.9377, v0: -10.5067 } as const;
/** Sets a geometry's UVs (its positions in the world, moved by `at`) to the kit ground's metre UVs. */
export function kitGroundUVs(g: T.BufferGeometry, at: readonly [number, number, number]): void {
  const p = g.getAttribute("position");
  const n = g.getAttribute("normal");
  const uv = g.getAttribute("uv");
  // A face that looks up or down reads x and z; an upright face reads its height in place of x, so its picture is not smeared.
  for (let i = 0; i < p.count; i++) {
    const across = Math.abs(n.getY(i)) > 0.5 ? p.getX(i) + at[0] : p.getY(i) + at[1];
    uv.setXY(i, KIT_GROUND_UV.k * (p.getZ(i) + at[2]) + KIT_GROUND_UV.u0, KIT_GROUND_UV.k * across + KIT_GROUND_UV.v0);
  }
  uv.needsUpdate = true;
}

/**
 * The kit scene, ready to add: the bake's parts merged into one mesh per slot (baked or not), each with its kit material, the sky's
 * light map on UV 1, the nameplate lettered. `plate`: the plate picture (surfaces.ts PROPS.plate). `envK`: what the water shows of the
 * sky (the look's skyK).
 */
export function makeKitLane(THREE: typeof T, a: KitAssets, plate: T.Texture | null, envK: number, lit: KitLight = KIT_LIGHT): KitLane {
  const data = lightMapSum(THREE, [
    { pic: a.sky, strength: lit.sky, color: lit.skyColor },
    ...(a.lantern && lit.lantern > 0 ? [{ pic: a.lantern, strength: lit.lantern, color: KIT_LANTERN.color }] : []),
  ]);
  const light = new THREE.DataTexture(data, a.sky.width, a.sky.height, THREE.RGBAFormat, THREE.HalfFloatType);
  light.flipY = false;
  light.minFilter = light.magFilter = THREE.LinearFilter;
  light.generateMipmaps = false;
  light.channel = 1;
  light.needsUpdate = true;
  // The bake's light on an open, up-facing surface: the specular's sky share is the light map over this.
  const open = BAKE_UNITS * lit.sky * (0.2126 * lit.skyColor[0] + 0.7152 * lit.skyColor[1] + 0.0722 * lit.skyColor[2]);
  const shared: KitShared = { uTime: { value: 0 }, uKGeo: { value: new THREE.Vector4(KIT_GROUND_Y, KIT_UPM, open, 0) }, uKEnvK: { value: envK } };
  const channels = a.info.uv_channel;
  for (const c of Object.values(channels)) if (c !== 1) throw new Error("bar 02: the kit bake uses UV channel " + c + "; the page reads 1");
  a.scene.updateMatrixWorld(true);
  const groups = new Map<string, { slot: string; baked: boolean; own: T.MeshStandardMaterial; geos: T.BufferGeometry[]; plate: boolean; glow: string }>();
  const fronts = new Map<string, T.Box3>();
  a.scene.traverse((o) => {
    const mesh = o as T.Mesh;
    if (!mesh.isMesh) return;
    const name = bakeNameOf(mesh);
    const piece = name.split("/")[0]!;
    if (!fronts.has(piece)) fronts.set(piece, new THREE.Box3());
    fronts.get(piece)!.expandByObject(mesh);
    const own = mesh.material as T.MeshStandardMaterial;
    const slot = kitSlot(own.name);
    if (!KIT_SURFACES[slot]) throw new Error("bar 02: the kit scene's slot " + own.name + " has no surface (surfaces.ts KIT_SURFACES)");
    const baked = name in channels && !!mesh.geometry.getAttribute("uv1");
    const g = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    if (!baked) g.deleteAttribute("uv1");
    const isPlate = name === "front_right/nameplate";
    // The lantern's glass glows; one window's panes glow behind a net curtain.
    const glow = name === "corner_left/lantern_glass" ? "|lamp" : name.startsWith("front_right/pane_r_") ? "|window" : "";
    if (isPlate) {
      const p = g.getAttribute("position");
      g.setAttribute("uv", new THREE.BufferAttribute(plateUVs(p.array, g.getAttribute("normal").array, p.count), 2));
    }
    const key = slot + (baked ? "|b" : "|u") + (isPlate ? "|plate" : "") + glow;
    if (!groups.has(key)) groups.set(key, { slot, baked, own, geos: [], plate: isPlate, glow });
    groups.get(key)!.geos.push(g);
  });
  const group = new THREE.Group();
  group.name = "kitLane";
  for (const [key, e] of groups) {
    const s = KIT_SURFACES[e.slot]!;
    const m = kitMaterial(THREE, e.slot, s, e.own, a.sets, e.baked ? light : null, shared, e.glow);
    if (e.glow === "|lamp") m.emissive.setRGB(...KIT_LANTERN.color).multiplyScalar(lit.glass);
    if (e.glow === "|window") m.emissive.setRGB(...KIT_WINDOW.color).multiplyScalar(lit.window);
    if (e.plate && plate) {
      m.map = plate;
      m.color.setRGB(1, 1, 1);
      m.roughness = 0.35;
      m.name = "KitNamePlate";
      m.customProgramCacheKey = () => "kit|plate" + (e.baked ? "|baked" : "");
    }
    const o = new THREE.Mesh(mergeWorld(THREE, e.geos, e.baked), m);
    o.name = "kit:" + key;
    o.castShadow = e.slot !== "Glass";
    o.receiveShadow = true;
    group.add(o);
  }
  const live = (slot: string): T.Material => {
    const e = [...groups.values()].find((x) => x.slot === slot);
    if (!e) throw new Error("bar 02: the kit scene has no " + slot + " part");
    return kitMaterial(THREE, slot, KIT_SURFACES[slot]!, e.own, a.sets, null, shared);
  };
  return {
    group,
    shared,
    ground: { setts: live("Setts"), flags: live("Flags"), kerb: live("Granite") },
    fronts,
    brick: live("Brick"),
    update(time) {
      shared.uTime.value = time;
    },
  };
}
