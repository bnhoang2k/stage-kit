import * as THREE from "three";
/**
 * The renderer settings a scene may not leave changed.
 * src: the rules for a shared renderer: the settings listed below, plus `setClearColor`, `setRenderTarget`,
 * `setScissor` and `setScissorTest`, which a ported website tour also set.
 */
export declare const RENDERER_KEYS: readonly ["shadowMap.type", "shadowMap.enabled", "shadowMap.autoUpdate", "shadowMap.needsUpdate", "autoClear", "localClippingEnabled", "clippingPlanes", "toneMapping", "outputColorSpace", "clearColor", "clearAlpha", "renderTarget", "viewport", "scissor", "scissorTest"];
export type RendererKey = (typeof RENDERER_KEYS)[number];
/** A scene called a method the stage owns. */
export declare class StageRuleError extends Error {
    readonly method: string;
    constructor(method: string);
}
export type RendererSnapshot = {
    shadowType: THREE.ShadowMapType;
    shadowEnabled: boolean;
    shadowAuto: boolean;
    shadowNeeds: boolean;
    autoClear: boolean;
    localClipping: boolean;
    /** The array the renderer held, and the planes in it, so identity and contents are both checked. */
    planesRef: THREE.Plane[];
    planes: THREE.Plane[];
    planeValues: THREE.Plane[];
    toneMapping: THREE.ToneMapping;
    outputColorSpace: string;
    clearColor: THREE.Color;
    clearAlpha: number;
    renderTarget: THREE.WebGLRenderTarget | null;
    viewport: THREE.Vector4;
    scissor: THREE.Vector4;
    scissorTest: boolean;
    methods: Record<string, unknown>;
};
export declare function snapshotRenderer(r: THREE.WebGLRenderer): RendererSnapshot;
/**
 * The names that differ between two snapshots: `RENDERER_KEYS` first, then replaced methods.
 * Colours and vectors compare by value, `clippingPlanes` by array identity and contents.
 * `shadowMap.needsUpdate` differs only when it went from false to true. Three itself sets it back
 * to false while rendering, so true to false is three's own reset and not a scene's doing.
 */
export declare function diffRenderer(a: RendererSnapshot, b: RendererSnapshot): string[];
/** Puts every setting and method back as the snapshot had it. */
export declare function restoreRenderer(r: THREE.WebGLRenderer, s: RendererSnapshot): void;
/** The banned renderer calls, held for as long as the stage lives. */
export type Bans = {
    /** The renderer's own methods, bound. Only the stage calls these. */
    readonly own: {
        dispose(): void;
        forceContextLoss(): void;
        setPixelRatio(v: number): void;
        setSize(w: number, h: number, updateStyle?: boolean): void;
    };
    /** The banned calls made since the last drain, each name once. Clears the list. */
    drain(): string[];
    /** Puts the renderer's own methods back. */
    uninstall(): void;
    /** True once, when the context goes from alive to lost since the last call. A context that stays lost reports false. */
    noteLost(): boolean;
    /** Forgets that the context was lost, for after a restore. */
    resetLost(): void;
};
/**
 * Replaces the banned methods with stubs that throw `StageRuleError` and note the call.
 * The stub holds against any caller (a scene, an async continuation, a loader callback) until `uninstall`.
 */
export declare function banRenderer(r: THREE.WebGLRenderer): Bans;
/**
 * Names whatever left the baseline outside a guarded span (banned calls since the last drain, changed
 * settings, a lost context), then puts the settings back. For code that ran between spans.
 */
export declare function driftRenderer(r: THREE.WebGLRenderer, base: RendererSnapshot, bans: Bans): string[];
/**
 * Holds the rules around one scene call. Call `release` when the call returns or throws: it puts every
 * setting back and returns the names that broke a rule, banned calls first, `contextLost` last.
 * `opts.base` is what to compare against and restore (default: the renderer as it is now).
 * `opts.bans` are the stage's own bans; without them the guard installs its own for the call.
 */
export declare function guardRenderer(r: THREE.WebGLRenderer, opts?: {
    base?: RendererSnapshot;
    bans?: Bans;
}): {
    release(): string[];
};
