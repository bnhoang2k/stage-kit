import { type Out } from "./oldtown.js";
import type { Landmark, Tree } from "./townplan.js";
/** One great building into the meshes, turned to its place. */
export declare function landmarks(o: Out, l: Landmark): void;
/** A grown tree: a trunk that forks, and a crown of a few masses, each a shell of leaf sprays that catch the light by where they stand in
 * the whole crown, over a dark heart. */
export declare function treeAt(m: Out["fabric"], t: Tree): void;
