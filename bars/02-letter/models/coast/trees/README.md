# The coast's trees

Five trees grown with model-kit's tree grower, used as it is, and delivered as their card copies.
A card copy is the kit's game-weight version of a grown tree: the same wood, with the leaves
replaced by small square cards that carry a painted leaf picture.

## What is here

- `coast_trees.glb`: the file the page loads. It holds the five card copies and nothing else
  (Draco-compressed, 1.04 MB). Each piece's base sits at the origin, in metres, +y up.
- `build.py`: grows the trees and builds one kit pack per species.
  `MODEL_KIT_BLENDER=<blender> uv run --project <model-kit> python -B build.py redbud` (then `sweetgum`).
- `deliver.py`: copies the card copies out of the two packs into `coast_trees.glb` and prints the
  counts below. Only the glTF JSON is rewritten; the mesh and picture bytes are copied unchanged.
- `redbud/`, `sweetgum/`: each pack's `.pack.json`, `.glb` (full trees and card copies) and
  `scene/` (what the kit's gate reads).
- `style.json`: one unit is one metre; the coast camera's near and far planes in metres; the tree
  bars' leaf and card dials, unchanged.
- `sheets/`: the kit's sheet for each card copy, beside the kit's redbud bar.
- `renders/`: each card copy in three.js under a low warm sun, drawn the way the page must draw it
  (`renders/page.html`, the test page).

## Species, and why

The kit has two species files: the eastern redbud (bar 02) and the sweetgum (bar 04). Both are
used, with their files unchanged. Neither is a British brook tree. An alder rules file is not
written (see "Open").

The grower refuses a height outside the heights a species file cites. So the redbud tops out at
5.0 m (10 years) and the sweetgum at 3.87 m (6 years). The code coast's trees are about 5.5 to
9.7 m tall (14 units times a scale of 0.9 to 1.6, at 2.3 units a metre). The kit trees are shorter.

## The trees

Seeds are 6 or more: each species file fitted its one free number on seeds 1 to 4. Heights and
crown widths are measured from the .glb (the leaf cards' extent across x and z).

| Piece | Species, seed | Height | Crown width (x by z) | Triangles | Leaf cards |
| --- | --- | --- | --- | --- | --- |
| `Redbud_A_Cards` | redbud, 6 | 5.00 m | 6.9 by 5.9 m | 108,076 | 1,061 |
| `Redbud_B_Cards` | redbud, 9 | 5.00 m | 5.7 by 6.6 m | 95,742 | 848 |
| `Redbud_C_Cards` | redbud, 7 | 4.20 m | 4.8 by 4.5 m | 53,228 | 540 |
| `Sweetgum_A_Cards` | sweetgum, 7 | 3.87 m | 3.2 by 3.0 m | 22,172 | 116 |
| `Sweetgum_B_Cards` | sweetgum, 6 | 3.87 m | 3.4 by 2.7 m | 27,700 | 181 |

Triangles by part (`deliver.py` prints them): the wood is almost all of it. For example
`Redbud_A_Cards`: shoots 35,282, twigs 26,250, branches 23,698, leaders 11,054, trunk and roots
9,670, leaf cards 2,122. The tubes take their sides from the piece's nearest view, 4 m here
(the boat passes the nearest code tree at about 4 m). The kit's own `Redbud_Cards`, set to be seen
from 10 m, has 40,008 triangles from the same kind of tree.

## Names in the .glb

Each piece is one node (`Redbud_A_Cards`, ...) with one child mesh per part:
`<piece>/Trunk_Roots`, `Leaders`, `Branches`, `Twigs`, `Shoots` and `Cards_Leaf`.

Materials:

- `Bark`: the trunk, leaders and branches. Opaque.
- `Twig`: the twigs and shoots. Opaque.
- `<piece>_Leaf_Cards` (for example `Redbud_A_Cards_Leaf_Cards`): the leaf cards. Alpha mode
  `MASK` (cut, not blended), double-sided, with its own picture `<piece>_Leaf_Cards_image` packed
  in the file. Each piece has its own card picture (painted from its seed).

`Bark` and `Twig` are marked double-sided by the kit's export too.

## How the page must draw the cards

These rules come from model-kit's `REFERENCE.md` ("The card copy") and its page
`tools/tree_cards_page/index.html`. `renders/page.html` does all of them.

1. **Do not flip a card's back-face normal.** Both faces of a card must use the normal stored in
   the file (the normal of the leaf ball it belongs to). glTF `doubleSided` makes three.js flip the
   normal on the back face, which darkens half the cards. On each card material (the one with a
   `map`), replace the start of the normal code:

   ```js
   mat.side = THREE.DoubleSide
   mat.onBeforeCompile = (s) => {
     s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>',
       'float faceDirection = 1.0; vec3 normal = normalize( vNormal ); vec3 nonPerturbedNormal = normal;')
   }
   ```

   If the page sets its own `onBeforeCompile` on these materials (as the kit lane's materials do),
   it must do this replacement as well, in the same callback.
2. **Sample the leaf picture with anisotropic filtering:**
   `mat.map.anisotropy = renderer.capabilities.getMaxAnisotropy(); mat.map.needsUpdate = true`.
   glTF has no field for it. Without it a slanted card picks a blurred mip level where no texel
   passes the alpha cut, and cards vanish at a distance.
3. **Keep the alpha cut.** Three.js's glTF loader turns `MASK` into `alphaTest` (0.5). Do not
   switch the cards to blending; the kit's picture bleeds leaf colour under the clear texels for
   the cut.
4. **Shadows:** set `castShadow` and `receiveShadow` on every mesh. Three.js's shadow pass reads
   the card material's `map` and `alphaTest`, so the cards cast leaf-shaped shadows with no extra
   depth material (seen in `renders/`).
5. **Scale:** the file is in metres; the coast is 2.3 units a metre. Scale each copy by 2.3 (times
   any per-copy variation).
6. **Many copies:** instance each part (one `InstancedMesh` per part and piece, many transforms),
   as the kit's README says ("Instancing"). The wood levels and the cards are separate meshes, so
   a far copy could skip `Shoots` and `Twigs`; that choice is the page's.

## What the low-sun pictures show

`renders/`: each tree at 10 to 12 m and all five at 28 m, eye 0.6 m over the ground, sun 12 degrees
up, warm, with a cool sky light (three.js, the page rules above).

- At 10 to 12 m the trees read as real branching structure: a trunk that forks low, limbs that
  taper, leaf shadows on the ground. But the crowns are thin and see-through. The cards read as
  separate flat leaf clumps, not as a mass of foliage, and the sky shows through most of the
  crown. A stranger would take them for trees in early spring leaf, or for game trees.
- The sweetgums are sparse: 116 and 181 cards. They read as young saplings with a few leaves.
- At 28 m the five read as small, open, shrubby trees. Their shapes are believable; their
  density is not that of a summer tree beside water.
- All five are smaller than the code trees and smaller than a brook-side alder or willow.

## Checks

`model-kit gate sweetgum/scene` prints `passed`. `model-kit gate redbud/scene` prints `passed` (with Redbud_B at seed 9).

Redbud seed 8 was tried first for `Redbud_B` and failed `detail` on the full tree and its card copy:
a 31 degree bend on a leader left a 1.6 mm gap between its facets and the curve, over the 1.16 mm the
eye resolves at 4 m. The kit's bar passes seed 8 because it is seen from 5 m. The view was not
moved to pass; seed 9 replaced it.

## Open

- **A brook species.** Common alder (*Alnus glutinosa*) is the tree a northern brook would have. It
  needs a species file written from sources (height at age, leaf arrangement and size, terminal
  bud, leaf angle, a spread range) and one free number fitted on four seeds. With these grow times
  (a 5 m redbud can take about 190 s) that is its own job.
- **Crown density.** The card copy keeps one card per leaf ball of 0.5 m and drops buried, dark
  cards. That leaves the crowns open. Whether a smaller or larger `ball_m` fills them is a kit
  question; the dials here are the kit bar's, untouched.
- **Cost.** About 22,000 to 108,000 triangles a tree, almost all wood. Forty copies of the mix
  would be about 2.5 million triangles. A view of 10 m (as the kit's own card copy uses) or a
  far copy with no shoots would cut this; the kit has no lighter wood level for cards.
