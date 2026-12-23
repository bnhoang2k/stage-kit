import type * as T from "three";
import type { LifePlan } from "./lifeplan.js";
/** The map's place on the ground and its size, and how far a lamp's light goes. */
export declare const FIELD: {
    readonly x0: -14;
    readonly x1: 14;
    readonly z0: -62;
    readonly z1: -4;
    readonly w: 256;
    readonly h: 512;
    readonly reach: 2.6;
};
/** A lamp's height over the town's origin where the ground is flat; it stands as much higher as the hill does (LAMP_GLSL). */
export declare const LAMP_Y: number;
/** `lmY(p)`: the hill over the flat at a place (oldtown.ts hillAt, the same sum), so what a lamp lights is measured from its own height. */
export declare const LAMP_GLSL = "float lmY(vec2 p){float n=1.-smoothstep(-36.,-24.,p.y);float s=3.2*smoothstep(-.3,8.8,p.x)*(1.-n)+3.2*smoothstep(3.,12.,p.x)*n+3.2*smoothstep(6.4,13.5,-p.x)+1.6*smoothstep(14.,28.,abs(p.x));\n  return min(s+(2.7*smoothstep(-19.,-9.,p.y)+2.8*smoothstep(42.,64.,-p.y))*max(1.-s/5.5,0.),5.4);}";
/** How much lamplight reaches each place in the streets, at the lamps' height: the sum over the lamps in sight (no house between). */
export declare const lampField: (plan: Pick<LifePlan, "lamps" | "feet">) => Float32Array<ArrayBuffer>;
export type LampLight = {
    map: T.DataTexture;
    rect: T.Vector4;
};
/** The map: red and green the way to the lamp (units, x and z), blue the share of it that reaches here, alpha the light of all. */
export declare function lampMap(THREE: typeof T, plan: Pick<LifePlan, "lamps" | "feet">): LampLight;
