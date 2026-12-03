import type * as T from "three";
declare const KINDS: Record<string, string>;
/** The sea's swells, [amplitude, wavelength, direction x, direction z, phase]: the vertex shader and seaHeight() share them. Units, by eye. */
export declare const WAVES: [number, number, number, number, number][];
/** The sea's height above its rest level at (x, z) and time t. */
export declare function seaHeight(x: number, z: number, t: number): number;
export type Coded = {
    kind: keyof typeof KINDS & string;
    wet?: number;
    brick?: boolean;
    tint?: number;
    grain?: "y" | "z";
    scale?: number;
};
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
};
/** A lit material whose colour, bumps and roughness come from `kind`. `wet` (0 to 1) darkens it and makes it shine. */
export declare function codeMaterial(THREE: typeof T, c: Coded): T.MeshStandardMaterial;
/** A window pane seen from outside: frame, glazing bars and glass. Lit ones glow behind a curtain; dark ones show the sky. */
export declare function windowMaterial(THREE: typeof T, lit: number): T.MeshStandardMaterial;
/** The moon: a disc far above white, with darker seas and a dimmer rim. */
export declare function moonMaterial(THREE: typeof T): T.MeshBasicMaterial;
export {};
