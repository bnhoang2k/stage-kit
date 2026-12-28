import type * as T from "three";
/** The surface that stands in for a pack's own at `key` ("piece|slot"), or null to keep it. */
export declare function realCoastSurface(THREE: typeof T, seen: Map<string, T.MeshStandardMaterial>, key: string): [string, T.MeshStandardMaterial] | null;
/** How far the plain ground drops under the pack's bank, so the cut earth stands clear of it. */
export declare function underBank(x: number, z: number): number;
/** The pack's bank, cut: the earth moves point by point, a stone moves whole with the earth it sits in, a little deeper, its egg broken. */
export declare function cutBank(g: T.BufferGeometry, stone: boolean): void;
/** Stones set in the banks' feet and the brook's edge, most half buried, a few big and many small. `floor`: the bed's or bank's height. */
export declare function bankStones(THREE: typeof T, seen: Map<string, T.MeshStandardMaterial>, floor: (x: number, z: number) => number): {
    meshes: T.InstancedMesh[];
    triangles: number;
};
/** Shrubs along the tops of the banks, clear of the cottage and of the boat's way. */
export declare function bankShrubs(THREE: typeof T, mat: T.Material, floor: (x: number, z: number) => number): {
    meshes: T.InstancedMesh[];
    triangles: number;
};
/** Dry tufts rooted in the banks' bare earth, thick under the turf's lip and thinner toward the water. */
export declare function bankTufts(THREE: typeof T, tuft: T.BufferGeometry, mat: T.Material, floor: (x: number, z: number) => number): {
    mesh: T.InstancedMesh;
    triangles: number;
};
/** The leaves a tree's twigs carry: small blades set at points of its thin branches (`from`: their vertices, tree space), one mesh per tree. */
export declare function twigLeaves(THREE: typeof T, from: Float32Array, n: number, seed: number, size: number): T.BufferGeometry;
