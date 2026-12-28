/** The hex SHA-256 over the three.js version and every file's path and bytes, in path order. The same files give the same code in any order. */
export declare function filmCode(files: {
    path: string;
    bytes: Uint8Array;
}[], threeVersion: string): string;
/** Local leftovers that are not take code and differ from machine to machine: dot-files and dot-folders (`.DS_Store`), Python caches, Blender backups (`a.blend1`) and editor temp files. Skipped by name, so the code needs no git. */
export declare function isLocalJunk(name: string): boolean;
/** A folder named `out` holds generated build output (the model-kit bakes in each model folder's `out` folder), not source. It is gitignored and differs with each machine's bake state, so it is skipped at any depth. What a page loads is copied out of it, and that copy is covered. A file named `out` is not skipped. */
export declare function isGeneratedDir(name: string): boolean;
/** A file no page loads, so an edit to it cannot change the picture: a note, a Python script that makes a model or a picture (what it makes is covered), a test, the bar's own card (`bar.json`). */
export declare function isNoPicture(name: string): boolean;
/** A folder no page loads: pictures of a model for a person to look at, beside the model (`models/lane/sheets`). `rel`: the folder's path. Elsewhere a folder of these names may hold what a scene draws with. */
export declare function isNoPictureDir(rel: string): boolean;
/**
 * The files that decide how a bar's take looks, as sorted paths relative to `root`: everything in the bar's folder a page can load, whatever a bar
 * calls it (its page and HTML, cue sheets, scene code, models, pictures), and `KIT`. Its `film/` folder and what no page loads are left out
 * (`isNoPicture`, `isNoPictureDir`).
 * Not covered: the model-kit bakes under each model's `out/` folder (`isGeneratedDir`). A bake from a newer model-kit changes the picture without
 * changing this code, so re-record the film after a re-bake.
 */
export declare function filmFiles(root: string, bar: string): string[];
/** The checksum of one bar's take code in the checkout at `root`. */
export declare function filmCodeOf(root: string, bar: string): string;
