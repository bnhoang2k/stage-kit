import type * as T from "three";
import { type Foot, type LaneFoot } from "./houses.js";
export declare const WIN_LIGHTS = "\nvec3 wSky(vec3 d){\n#ifdef ENVMAP_TYPE_CUBE_UV\nreturn textureCubeUV(envMap,envMapRotation*d,0.).rgb*envMapIntensity;\n#else\nreturn vec3(0.);\n#endif\n}\nvec3 wIrr(vec3 n){vec3 e=vec3(0.);\n#ifdef ENVMAP_TYPE_CUBE_UV\ne+=textureCubeUV(envMap,envMapRotation*n,1.).rgb*envMapIntensity;\n#endif\n#if NUM_HEMI_LIGHTS>0\ne+=mix(hemisphereLights[0].groundColor,hemisphereLights[0].skyColor,.5*n.y+.5)*RECIPROCAL_PI;\n#endif\nreturn e;}\nfloat wFog(){\n#ifdef USE_FOG\n#ifdef FOG_EXP2\nreturn 1.-exp(-fogDensity*fogDensity*vFogDepth*vFogDepth);\n#else\nreturn smoothstep(fogNear,fogFar,vFogDepth);\n#endif\n#else\nreturn 0.;\n#endif\n}\n";
declare const KINDS: Record<string, string>;
/** The lane floor's props: up to PROP_FEET_N footprints, a manhole, a gully grate and PROP_COVERS_N covers (props.ts PropPlan). */
export declare const PROP_FEET_N = 8;
export declare const PROP_COVERS_N = 2;
/** The dawn's lighting dome's zenith radiance, linear (take.ts DAWN reads it): the sky the rain's reflections show. */
export declare const DAWN_ZENITH: readonly [0.672, 0.727, 0.786];
/** The sea's swells, [amplitude, wavelength, direction x, direction z, phase]: the vertex shader and seaHeight() share them. Units, by eye. */
export declare const WAVES: [number, number, number, number, number][];
/** The sea's height above its rest level at (x, z) and time t. */
export declare function seaHeight(x: number, z: number, t: number): number;
/** The water's uniforms, beyond every code surface's: the letter on it (aqHump), its place's sky and light. */
export type WaterUniforms = {
    uBoat: {
        value: T.Vector4;
    };
    uBoatR: {
        value: T.Vector4;
    };
    /** The letter's half width and half length on the water: [flat x, flat z, boat x, boat z], units (water.ts BOAT_FOOT). */
    uBoatF: {
        value: T.Vector4;
    };
    /** The letter's size against the take's, unused, and the strength of the small rings it sends out. Read only where BOAT_REAL is defined
     * (`?look=real`, take.ts makeTown): every other look compiles the shader it always had. */
    uBoatS: {
        value: T.Vector3;
    };
    uSkyZ: {
        value: T.Color;
    };
    uSkyH: {
        value: T.Color;
    };
    uSkyG: {
        value: T.Color;
    };
    uSunD: {
        value: T.Vector3;
    };
    uSunC: {
        value: T.Color;
    };
    uAmb: {
        value: T.Color;
    };
    uEnvI: {
        value: number;
    };
    uLightB: {
        value: T.Color;
    };
    uOutZ: {
        value: T.Color;
    };
    uOutH: {
        value: T.Color;
    };
};
/** The scans a wall can read (surfaces.ts SCANS), in the order of the shader's uScanL and uScanT. */
/** The noise and the scans' reading (NOISE), for the old town's surfaces (oldtown-look.ts). */
export declare const CODE_NOISE = "\nfloat h1(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}\nfloat ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);\nreturn mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z);}\nfloat fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*ns(p);p=p*2.03+7.1;a*=.5;}return s;}\n// A line of width w (in cells) at each whole number, softened by the pixel's size aa (in cells): 1 on the line.\nfloat joint(float f,float w,float aa){float d=min(f,1.-f);return 1.-smoothstep(w-aa,w+aa,d);}\n// A scan's texture coordinate on a wall (surfaces.ts SCANS): w the face's own coordinates, tile the scan's size, off the house's own\n// place on it. Each tile row slides along the wall by its own amount, so rows never stack alike; each tile's top and bottom lie in a bed\n// joint, so no seam shows. Along a row about half the tiles are mirrored, so the row does not repeat at the tile's width either: a\n// mirrored tile meets its neighbours edge to the same edge, so that seam is unbroken too. gx, gy: the coordinates' screen derivatives,\n// turned to match (for textureGrad).\nvec2 scanUV(vec2 w,float tile,vec2 off,inout vec2 gx,inout vec2 gy){\n  vec2 q=w/tile+off;float r=floor(q.y);q.x+=h1(vec3(r,off*31.))*5.3;float c=floor(q.x);\n  float m=h1(vec3(c*.37,r+.5,off.x*17.+3.))>.5?-1.:1.;q.x=m*(q.x-c);gx=vec2(m,1.)*gx/tile;gy=vec2(m,1.)*gy/tile;return q;}\n// scanUV, also giving the tile's column c (the ashlar hashes its stones per tile).\nvec2 scanUVc(vec2 w,float tile,vec2 off,inout vec2 gx,inout vec2 gy,out float c){\n  vec2 q=w/tile+off;float r=floor(q.y);q.x+=h1(vec3(r,off*31.))*5.3;c=floor(q.x);\n  float m=h1(vec3(c*.37,r+.5,off.x*17.+3.))>.5?-1.:1.;q.x=m*(q.x-c);gx=vec2(m,1.)*gx/tile;gy=vec2(m,1.)*gy/tile;return q;}\n// How edge-on a wall is seen (0 to 1), from a pixel's footprint on the scan: its long axis over its short. The filter follows the\n// footprint up to 2 to 1 (surfaces.ts SCAN_ANISO; 4 would cost more, for the same picture) and blurs a little past it; past 4 to 1, a wall seen almost edge-on packs its courses into lines a pixel apart,\n// each its own tone, and the stone reads as wood grain. So from 4 to 1 on the scan fades to its mean (its tone, cavities and height),\n// and by 10 to 1 the wall is its own colour and weathering only, as a wall far down a lane is to the eye. The means it fades to (each\n// detail map's G and B, the brick's linear colour) are measured on the shipped files; the tone's is uScanL.\n// Where it is 1 the scan is not read at all: each family branches round its fetch (the same picture, a fetch saved).\nfloat scanGraze(vec2 gx,vec2 gy){float l=max(dot(gx,gx),dot(gy,gy));return smoothstep(4.,10.,l/max(abs(gx.x*gy.y-gx.y*gy.x),1e-12));}\n// A town window's key: its house (ip, the house's origin) and its number in the house (s). A window and the sill under it share it.\nfloat winKey(float s,vec3 ip){return h1(vec3(s*1.618,s*.37+2.1,5.3)+floor(ip*8.)*.731);}\n// A lit room's light: 2400 K (6 in 10), 2900 K (3 in 10) or 4000 K, each at its own brightness.\nvec3 winWarm(float k){float a=h1(vec3(k*91.7,3.1,7.7));vec3 c=a<.6?vec3(1.,.5,.2):(a<.9?vec3(1.,.64,.36):vec3(1.,.82,.66));return c*mix(.5,1.6,h1(vec3(k*53.1,9.2,1.3)));}\n";
export declare const WALL_SCANS: readonly ["brick", "ashlar", "rubble", "harl"];
export type WallScan = (typeof WALL_SCANS)[number];
/** The loaded scans: each set's textures (in its files' order), the mean of its tone, one tile's size in the scene's units and, for a
 * coursed scan, where its bed joints fall up the tile (surfaces.ts SCANS). */
export type ScanInput = Partial<Record<WallScan, {
    tex: T.Texture[];
    meanL: number;
    tile: number;
    courses?: readonly number[];
}>>;
/** `window` is the town's window pane (windowMaterial); every other kind is a surface in KINDS. */
export type CodeKind = (keyof typeof KINDS & string) | "window";
/** `canyon`: the town's walls darken in the gaps between houses (sky occlusion, indirect light only). `lit`: the share of the town's windows lit.
 * `scans`: the scanned walls (SCANS) the surface reads; each compiles in its own branch (SCAN_<SET>). */
/** A wall's tint of each family (brick, ashlar, rubble, harl, linear channel gains) and the spread of its houses' tone (0.12: from
 * 0.88 to 1.12 of the mean), both uniforms, so the night's walls and the dawn's share one program. */
export type FamilyTint = {
    fam: readonly (readonly [number, number, number])[];
    spread: number;
};
/** `lane`: the lane's floor and end wall (StoneWet, CobbleWet): per-unit paving, the lane's sky and contact darkening (LANE_KINDS), the
 * fronts' feet set at load (setLaneFeet). `yard` (with `lane`, on the cobble): the closes' ground, darkening toward every house's foot
 * (setYardFeet). */
export type Coded = {
    kind: CodeKind;
    wet?: number;
    town?: boolean;
    brick?: boolean;
    tint?: number;
    grain?: "y" | "z";
    scale?: number;
    canyon?: boolean;
    lit?: number;
    scans?: readonly WallScan[];
    family?: FamilyTint;
    lane?: boolean;
    yard?: boolean;
    rain?: boolean;
};
/** No tint: every family as the code draws it. */
export declare const FAMILY_PLAIN: FamilyTint;
/** Every code material carries these: the scene's clock, which way its water runs, how hard it rains, two points (the pipe's ends). */
export type CodeUniforms = {
    uTime: {
        value: number;
    };
    uFlow: {
        value: T.Vector2;
    };
    uRain: {
        value: number;
    };
    uA: {
        value: T.Vector3;
    };
    uB: {
        value: T.Vector3;
    };
    uWet: {
        value: number;
    };
    uS: {
        value: number;
    };
    uLit: {
        value: number;
    };
};
/** The defines a code surface compiles with, all in one object (grain once replaced brick). The program's key names every one. */
export declare function codeDefines(c: Coded): Record<string, string>;
/** The program key of a code surface: its kind and every define. Wetness, tint and scale are uniforms, so they share it. */
export declare function codeKey(c: Coded): string;
/** A lit material whose colour, bumps and roughness come from `kind`. `wet` (0 to 1) darkens it and makes it shine. */
export declare function codeMaterial(THREE: typeof T, c: Coded, scan?: ScanInput): T.MeshStandardMaterial;
/** The lane's fronts (houses.ts laneFeet) into a lane surface's uniforms: each side's feet, and each side's mean face and eaves for the
 * lane's sky. Once, at load. */
export declare function setLaneFeet(m: T.MeshStandardMaterial, feet: {
    setts: readonly LaneFoot[];
    pavement: readonly LaneFoot[];
}): void;
/** The town's feet (houses.ts groundFeet, GROUND_GRID) and the landing house's into the closes' ground. Once, at load. */
export declare function setYardFeet(THREE: typeof T, m: T.MeshStandardMaterial, grid: Float32Array<ArrayBuffer>, landing: Foot): void;
/** A place's light for its water (coded.ts aqSky, aqLight): its sky dome's zenith, horizon and glow, the sun's direction and its colour
 * times its intensity, the sky's light (the hemisphere's sky colour times its intensity, plus the environment's), and how strongly the
 * environment reflects (the scene's environmentIntensity, which the sea's own reflection takes). */
export type WaterLight = {
    skyZ: T.Color;
    skyH: T.Color;
    skyG: T.Color;
    sun: T.Vector3;
    sunC: T.Color;
    amb: T.Color;
    envI: number;
};
/** Set a water surface's light. `outlet`: the light beyond the pipe's far end (the town's water only: the coast's midday). */
export declare function setWaterLight(m: T.MeshStandardMaterial, l: WaterLight, outlet?: WaterLight): void;
/**
 * A town window seen from outside: its pane, with its reveal, sashes and glass drawn by WIN_GLSL (winLook), as the wall's shader draws
 * the storeys below. The window's number in its house rides in its texture coordinate (houses.ts), so the sill under it agrees on
 * whether it is lit (winKey). Its reveal and sash see less of the sky (winLook's occ), and less again down a wall (canyonAt), as the
 * wall round it does. An unlit pane's glass takes its light from winGlass (the facade opposite, the street or the sky, and a room),
 * not from the environment, so its environment specular is off there (wGl).
 */
export declare function windowMaterial(THREE: typeof T, lit: number): T.MeshStandardMaterial;
/** The moon: a disc far above white, with darker seas and a dimmer rim. */
export declare function moonMaterial(THREE: typeof T): T.MeshBasicMaterial;
/** The props on the lane's floor (props.ts propPlan) into a lane surface's uniforms: their footprints, the manhole, the gully grate and
 * the covers. Once, at load. */
export declare function setPropFloor(m: T.MeshStandardMaterial, feet: readonly (readonly [number, number, number, number])[], decals: {
    manhole: readonly [number, number, number];
    gully: readonly [number, number, number, number];
    covers: readonly (readonly [number, number, number, number])[];
}): void;
/** How a prop surface is drawn. solid: hand-built pieces, their colour, roughness and metalness per vertex (the bins' plastic, the
 * lanterns' iron and glass). bag: the trashbag's own pictures. plate: the plate picture (name plate, numbers, a white patch for plain
 * iron) tinted per vertex, cut out by its alpha. cards: the weeds' atlas on crossed and lying cards, cut out by its alpha. */
export type PropKind = "solid" | "bag" | "plate" | "cards" | "shell" | "wire";
/**
 * A prop's material. Cut-out surfaces (plate, cards) use alpha to coverage (the view's targets are multisampled), with three.js's own
 * sharpening of the alpha over a pixel (alphaTest with alphaToCoverage), so a card's edge is antialiased and does not fizz as it moves.
 * A card's alpha is scaled up with its mip level (Castano's coverage-preserving fix, done here in the shader), so a tuft keeps its body
 * far off instead of thinning to nothing. Their colour is written without touching the target's alpha (the town's alpha marks its
 * openings, take.ts): a coverage-weighted alpha under 1 would let the next place show through a leaf's edge. Cards are lit as foliage:
 * one normal, leaning up, on both faces.
 */
export declare function propMaterial(THREE: typeof T, kind: PropKind): T.MeshStandardMaterial;
/** The least width a ribbon is drawn on screen, in pixels (wireMaterial). */
export declare const WIRE_MIN_PX = 1.2;
/**
 * A ribbon's material (props.ts rodGeometry): wires, aerials' rods, lashings and washing lines. Each strip is turned in the
 * vertex shader to face the camera across its own line and drawn at least WIRE_MIN_PX wide (plus half a pixel each side for its edge);
 * its alpha is the share of that width its real width fills, so a wire far off is as dark on average as it is in life and never breaks
 * into dashes as it moves. Its normal is the one of a round rod that faces the camera, so it is lit as a rod. It writes no depth and
 * leaves the target's alpha alone (the town's alpha marks its openings, take.ts). uRes is the size of the target it is drawn into (set
 * by the mesh before each draw).
 */
export declare function wireMaterial(THREE: typeof T): T.MeshStandardMaterial;
/** The rain's drops and the wet ground's facades, for the kit proof's lane end (?look=kit, kitlane.ts): the noise, rainRings and
 * rainSplash (on the shader's uTime) and rainFacade, the same code the code lane's floor reads. Declares no uniform; the user declares
 * `uniform float uTime`. */
export declare const KIT_RAIN_GLSL: string;
export {};
