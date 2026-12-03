import * as THREE from "three";

/**
 * The renderer settings a scene may not leave changed.
 * src: the rules for a shared renderer: the settings listed below, plus `setClearColor`, `setRenderTarget`,
 * `setScissor` and `setScissorTest`, which a ported website tour also set.
 */
export const RENDERER_KEYS = [
  "shadowMap.type",
  "shadowMap.enabled",
  "shadowMap.autoUpdate",
  "shadowMap.needsUpdate",
  "autoClear",
  "localClippingEnabled",
  "clippingPlanes",
  "toneMapping",
  "outputColorSpace",
  "clearColor",
  "clearAlpha",
  "renderTarget",
  "viewport",
  "scissor",
  "scissorTest",
] as const;

export type RendererKey = (typeof RENDERER_KEYS)[number];

/** Calls that throw while a scene runs: the stage owns the context, the pixel ratio and the size. */
const BANNED = ["dispose", "forceContextLoss", "setPixelRatio", "setSize"] as const;

/** Methods a scene may not replace. A replaced one shows up by name in the list `release` returns. */
const METHODS = ["render", "setRenderTarget", "setClearColor", "setClearAlpha", "setViewport", "setScissor", "setScissorTest", "clear", "compile", "resetState"] as const;

/** A scene called a method the stage owns. */
export class StageRuleError extends Error {
  readonly method: string;
  constructor(method: string) {
    super(`stage-kit: a scene called renderer.${method}(), which the stage owns`);
    this.name = "StageRuleError";
    this.method = method;
  }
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

type Loose = Record<string, unknown>;

export function snapshotRenderer(r: THREE.WebGLRenderer): RendererSnapshot {
  const planesRef = r.clippingPlanes as THREE.Plane[];
  const methods: Record<string, unknown> = {};
  for (const m of METHODS) methods[m] = (r as unknown as Loose)[m];
  return {
    shadowType: r.shadowMap.type,
    shadowEnabled: r.shadowMap.enabled,
    shadowAuto: r.shadowMap.autoUpdate,
    shadowNeeds: r.shadowMap.needsUpdate,
    autoClear: r.autoClear,
    localClipping: r.localClippingEnabled,
    planesRef,
    planes: [...planesRef],
    planeValues: planesRef.map((p) => p.clone()),
    toneMapping: r.toneMapping,
    outputColorSpace: r.outputColorSpace,
    clearColor: r.getClearColor(new THREE.Color()),
    clearAlpha: r.getClearAlpha(),
    renderTarget: r.getRenderTarget(),
    viewport: r.getViewport(new THREE.Vector4()),
    scissor: r.getScissor(new THREE.Vector4()),
    scissorTest: r.getScissorTest(),
    methods,
  };
}

const samePlane = (a: THREE.Plane, b: THREE.Plane): boolean => a.constant === b.constant && a.normal.equals(b.normal);

function samePlanes(a: RendererSnapshot, b: RendererSnapshot): boolean {
  if (a.planesRef !== b.planesRef || a.planes.length !== b.planes.length) return false;
  return a.planes.every((p, i) => p === b.planes[i]) && a.planeValues.every((v, i) => b.planeValues[i] !== undefined && samePlane(v, b.planeValues[i] as THREE.Plane));
}

/**
 * The names that differ between two snapshots: `RENDERER_KEYS` first, then replaced methods.
 * Colours and vectors compare by value, `clippingPlanes` by array identity and contents.
 * `shadowMap.needsUpdate` differs only when it went from false to true. Three itself sets it back
 * to false while rendering, so true to false is three's own reset and not a scene's doing.
 */
export function diffRenderer(a: RendererSnapshot, b: RendererSnapshot): string[] {
  const out: string[] = [];
  const check: Record<RendererKey, boolean> = {
    "shadowMap.type": a.shadowType !== b.shadowType,
    "shadowMap.enabled": a.shadowEnabled !== b.shadowEnabled,
    "shadowMap.autoUpdate": a.shadowAuto !== b.shadowAuto,
    "shadowMap.needsUpdate": !a.shadowNeeds && b.shadowNeeds,
    autoClear: a.autoClear !== b.autoClear,
    localClippingEnabled: a.localClipping !== b.localClipping,
    clippingPlanes: !samePlanes(a, b),
    toneMapping: a.toneMapping !== b.toneMapping,
    outputColorSpace: a.outputColorSpace !== b.outputColorSpace,
    clearColor: !a.clearColor.equals(b.clearColor),
    clearAlpha: a.clearAlpha !== b.clearAlpha,
    renderTarget: a.renderTarget !== b.renderTarget,
    viewport: !a.viewport.equals(b.viewport),
    scissor: !a.scissor.equals(b.scissor),
    scissorTest: a.scissorTest !== b.scissorTest,
  };
  for (const k of RENDERER_KEYS) if (check[k]) out.push(k);
  for (const m of METHODS) if (a.methods[m] !== b.methods[m]) out.push(m);
  return out;
}

/** Puts every setting and method back as the snapshot had it. */
export function restoreRenderer(r: THREE.WebGLRenderer, s: RendererSnapshot): void {
  const loose = r as unknown as Loose;
  for (const m of METHODS) if (loose[m] !== s.methods[m]) loose[m] = s.methods[m];
  r.shadowMap.type = s.shadowType;
  r.shadowMap.enabled = s.shadowEnabled;
  r.shadowMap.autoUpdate = s.shadowAuto;
  // Only clear a stale true. A true that three cleared while rendering stays cleared.
  if (!s.shadowNeeds) r.shadowMap.needsUpdate = false;
  r.autoClear = s.autoClear;
  r.localClippingEnabled = s.localClipping;
  r.toneMapping = s.toneMapping;
  r.outputColorSpace = s.outputColorSpace as typeof r.outputColorSpace;

  // Put the same array back, with the same planes in it, each with its old value.
  s.planesRef.length = 0;
  s.planesRef.push(...s.planes);
  s.planes.forEach((p, i) => {
    const v = s.planeValues[i];
    if (v) p.copy(v);
  });
  r.clippingPlanes = s.planesRef;

  const now = snapshotRenderer(r);
  if (!now.clearColor.equals(s.clearColor) || now.clearAlpha !== s.clearAlpha) r.setClearColor(s.clearColor, s.clearAlpha);
  let moved = false;
  if (!now.viewport.equals(s.viewport)) {
    r.setViewport(s.viewport);
    moved = true;
  }
  if (!now.scissor.equals(s.scissor)) {
    r.setScissor(s.scissor);
    moved = true;
  }
  if (now.scissorTest !== s.scissorTest) r.setScissorTest(s.scissorTest);
  // `setViewport` and `setScissor` write the GL state at once, so bind the target again to make it use its own.
  if (moved || now.renderTarget !== s.renderTarget) r.setRenderTarget(s.renderTarget);
}

type Banned = (typeof BANNED)[number];

/** The banned renderer calls, held for as long as the stage lives. */
export type Bans = {
  /** The renderer's own methods, bound. Only the stage calls these. */
  readonly own: { dispose(): void; forceContextLoss(): void; setPixelRatio(v: number): void; setSize(w: number, h: number, updateStyle?: boolean): void };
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
export function banRenderer(r: THREE.WebGLRenderer): Bans {
  const loose = r as unknown as Loose;
  const hits = new Set<string>();
  let stageCalls = 0;
  let lostSeen = false;
  const originals = new Map<Banned, unknown>();
  const stubs = new Map<Banned, unknown>();
  const bound: Record<string, (...a: unknown[]) => unknown> = {};
  for (const name of BANNED) {
    const orig = loose[name] as (...a: unknown[]) => unknown;
    originals.set(name, orig);
    // While the stage calls its own method, three's inner calls pass: `setPixelRatio` calls `this.setSize`.
    bound[name] = (...a: unknown[]) => {
      stageCalls++;
      try {
        return orig.apply(r, a);
      } finally {
        stageCalls--;
      }
    };
    const stub = (...a: unknown[]): unknown => {
      if (stageCalls > 0) return orig.apply(r, a);
      hits.add(name);
      throw new StageRuleError(name);
    };
    stubs.set(name, stub);
    loose[name] = stub;
  }
  return {
    own: bound as unknown as Bans["own"],
    drain() {
      const out = [...hits];
      hits.clear();
      return out;
    },
    uninstall() {
      for (const name of BANNED) if (loose[name] === stubs.get(name)) loose[name] = originals.get(name);
    },
    noteLost() {
      const now = contextLost(r);
      const changed = now && !lostSeen;
      lostSeen = now;
      return changed;
    },
    resetLost() {
      lostSeen = false;
    },
  };
}

/** True when the GL context is lost. A renderer with no context to ask (a test double) counts as alive. */
function contextLost(r: THREE.WebGLRenderer): boolean {
  const get = (r as unknown as { getContext?: () => { isContextLost(): boolean } }).getContext;
  return typeof get === "function" && get.call(r).isContextLost();
}

/**
 * Names whatever left the baseline outside a guarded span (banned calls since the last drain, changed
 * settings, a lost context), then puts the settings back. For code that ran between spans.
 */
export function driftRenderer(r: THREE.WebGLRenderer, base: RendererSnapshot, bans: Bans): string[] {
  const keys = [...bans.drain(), ...diffRenderer(base, snapshotRenderer(r))];
  if (bans.noteLost()) keys.push("contextLost");
  if (keys.length > 0) restoreRenderer(r, base);
  return keys;
}

/**
 * Holds the rules around one scene call. Call `release` when the call returns or throws: it puts every
 * setting back and returns the names that broke a rule, banned calls first, `contextLost` last.
 * `opts.base` is what to compare against and restore (default: the renderer as it is now).
 * `opts.bans` are the stage's own bans; without them the guard installs its own for the call.
 */
export function guardRenderer(r: THREE.WebGLRenderer, opts: { base?: RendererSnapshot; bans?: Bans } = {}): { release(): string[] } {
  const before = opts.base ?? snapshotRenderer(r);
  const own = opts.bans ? null : banRenderer(r);
  const bans = opts.bans ?? (own as Bans);
  bans.drain();
  let released = false;
  return {
    release() {
      if (released) return [];
      released = true;
      if (own) own.uninstall();
      const keys = [...bans.drain(), ...diffRenderer(before, snapshotRenderer(r))];
      if (bans.noteLost()) keys.push("contextLost");
      restoreRenderer(r, before);
      return keys;
    },
  };
}
