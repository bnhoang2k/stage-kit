/** The hex SHA-256 over the three.js version and every file's path and bytes, in path order. The same files give the same code in any order. */
export declare function filmCode(files: {
    path: string;
    bytes: Uint8Array;
}[], threeVersion: string): string;
/** Local leftovers that are not take code and differ from machine to machine: dot-files and dot-folders (`.DS_Store`), Python caches, Blender backups (`a.blend1`) and editor temp files. Skipped by name, so the code needs no git. */
export declare function isLocalJunk(name: string): boolean;
/** A folder named `out` holds generated build output (the model-kit bakes in each model folder's `out` folder), not source. It is gitignored and differs with each machine's bake state, so it is skipped at any depth. The bake scripts, `.blend` files and models that produce it stay covered. A file named `out` is not skipped. */
export declare function isGeneratedDir(name: string): boolean;
/**
 * The files that decide how a bar's take looks, as sorted paths relative to `root`: the bar's scene, models, props, surfaces, cue sheet, page and its
 * HTML (`index.html`: the view's box and its CSS), plus stage-kit's finishing pass and hand-off. The bar's `film/` folder is left out.
 * Not covered: the model-kit bakes under each model's `out/` folder (`isGeneratedDir`). A bake from a newer model-kit changes the picture without
 * changing this code, so re-record the film after a re-bake.
 */
export declare function filmFiles(root: string, bar: string): string[];
/** The checksum of one bar's take code in the checkout at `root`. */
export declare function filmCodeOf(root: string, bar: string): string;
