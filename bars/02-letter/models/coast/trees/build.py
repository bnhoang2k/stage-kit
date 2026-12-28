"""Grow the coast's trees with model-kit's tree grower and make their card copies.

    MODEL_KIT_BLENDER=/Applications/Blender.app/Contents/MacOS/Blender \
      uv run --project <model-kit checkout> python -B build.py redbud
    (and again with `sweetgum`)

One pack per species, because a pack is grown from one species rules file. The build writes
out/<species>/ (the scene folder the gate reads, the pack and the kit's .glb; not in git), and
copies the `.pack.json` and `.glb` into the species' own folder (`redbud/`, `sweetgum/`).

The grower is used as it is: the species files are the kit's own (bars 02-redbud and 04-sweetgum),
read from the installed model-kit, not copied or changed. Each tree is grown full (the source the
gate reads) and gets a card copy (`cards_of`), the game-weight piece the page draws. The full trees
are build inputs only; `deliver.py` writes the card copies alone into `coast_trees.glb`.

Seeds: each species file fitted `apical.control` on seeds 1 to 4, so every tree here uses a seed of
5 or more (held out). Heights stay inside the heights each species file cites (`age.height_points`):
the grower refuses any other.
"""

import json
import shutil
import sys
import tempfile
import time
from pathlib import Path

import model_kit
from model_kit.bars_build import BuildFailed, install_bar
from model_kit.core.grow import KIT_RULES, grow_buds, load_rules
from model_kit.core.grow.skeleton import save_skeleton
from model_kit.core.scene import RULES_DIR, SKELETON_SUFFIX

HERE = Path(__file__).resolve().parent
KIT = Path(model_kit.__file__).resolve().parents[2]  # the model-kit checkout (bars/ lives there)
STYLE = HERE / "style.json"
GROW_BUILD = Path(model_kit.__file__).resolve().parent / "blender" / "grow_build.py"
TIMEOUT = 1500
SPACING = 12.0  # metres between pieces in a pack: each crown is under 8 m wide

ORIGIN = "centre of the base"
OUTLINED_WHY = ("the coast draws its trees without lines: an outline on every leaf card turns the "
                "crown solid ink (a taste read)")

# How the coast sees a tree (coast.ts makeCoast; route.ts lateCamera). The code's trees stand 8.5 to
# 24.5 coast units (3.7 to 10.7 m) to each side of the brook's middle, and the camera rides the boat
# down the brook's middle, so a tree is passed at about 4 m. The coast's camera far plane is 140
# units (60.9 m), the farthest anything on the coast is drawn.
VIEW_SOURCE = {"nearest_m": 4.0,
               "why": "the full tree is the card copy's source, seen as the copy is: from the boat "
                      "on the brook, which passes the nearest code tree at about 4 m (coast.ts: "
                      "trees 8.5 to 24.5 units, 3.7 to 10.7 m, either side of the brook's middle)",
               "farthest_m": 60.87,
               "farthest_why": "the coast camera's far plane, 140 coast units at 2.3 units a metre (60.87 m)"}
VIEW_CARDS = {"nearest_m": 4.0,
              "why": "the boat on the brook passes the nearest tree at about 4 m (coast.ts: trees "
                     "8.5 to 24.5 coast units, 3.7 to 10.7 m, either side of the brook's middle)",
              "farthest_m": 60.87,
              "farthest_why": "the coast camera's far plane, 140 coast units at 2.3 units a metre (60.87 m)"}

SPECIES = {
    "redbud": {
        "rules": KIT / "bars" / "02-redbud" / "redbud.rules.json",
        # The bar 02-redbud colours (from its rules rows bark.colour and leaves.colour).
        "colours": {"Bark": [0.11, 0.075, 0.06], "Twig": [0.06, 0.045, 0.04],
                    "Leaf": [0.17, 0.35, 0.10], "LeafB": [0.23, 0.43, 0.13],
                    "LeafC": [0.12, 0.28, 0.09]},
        # name, height m, seed. 5.0 m is the top of the cited heights (10 years); 4.2 m a younger
        # tree. The bar's README: seed 5 dips a limb into the soil, seeds 6 to 8 pass full (seen
        # from 5 m). Seen from 4 m, seed 8 failed `detail`: a leader bend of 31 deg left a 1.6 mm
        # facet gap, over the 1.16 mm the eye resolves at 4 m. So Redbud_B is seed 9.
        "trees": [("Redbud_A", 5.0, 6), ("Redbud_B", 5.0, 9), ("Redbud_C", 4.2, 7)],
        "done": ("At the coast camera a loose, irregular dome of leaf clusters, a little wider than "
                 "tall, on a short trunk that forks low and flares into the soil. Every limb sits "
                 "on its parent and every leaf on its shoot."),
    },
    "sweetgum": {
        "rules": KIT / "bars" / "04-sweetgum" / "sweetgum.rules.json",
        # The sweetgum colours (a taste choice, no colour source).
        "colours": {"Bark": [0.16, 0.12, 0.09], "Twig": [0.20, 0.16, 0.08],
                    "Leaf": [0.10, 0.30, 0.08], "LeafB": [0.14, 0.36, 0.10],
                    "LeafC": [0.07, 0.24, 0.06]},
        # 3.87 m is the top of the cited heights (6 years). The bar's README: seeds 6 and 7 pass
        # every check; 5 and 8 sink a trunk ring under the soil.
        "trees": [("Sweetgum_A", 3.87, 7), ("Sweetgum_B", 3.87, 6)],
        "done": ("At the coast camera an open young tree, taller than wide, with star leaves on "
                 "upright limbs over a short flare into the soil. Every limb sits on its parent and "
                 "every leaf on its shoot."),
    },
}


def build(species: str) -> None:
    sp = SPECIES[species]
    bar = HERE / "out" / species
    bar.mkdir(parents=True, exist_ok=True)
    folder = HERE / species
    folder.mkdir(exist_ok=True)
    pack = f"coast_{species}"
    rules_path = sp["rules"]
    style = json.loads(STYLE.read_text())
    upm = style["units_per_metre"]
    rules = load_rules(rules_path, kit=KIT_RULES)
    with tempfile.TemporaryDirectory(prefix=f"coast-{species}-") as tmp:
        tmp = Path(tmp)
        skeletons = {}
        for name, height_m, seed in sp["trees"]:
            skeletons[name] = tmp / f"{name}{SKELETON_SUFFIX}"
            start = time.perf_counter()
            sk = grow_buds(rules, piece=name, height_m=height_m, seed=seed, lite=False,
                           units_per_metre=upm)
            print(f"grew {name} ({height_m} m, seed {seed}) in "
                  f"{time.perf_counter() - start:.1f} s", flush=True)
            save_skeleton(sk, skeletons[name])

        def args(out: Path, scene: Path) -> list[str]:
            pieces = []
            for name, _, _ in sp["trees"]:
                pieces.append({"skeleton": str(skeletons[name]), "size_class": "piece",
                               "done": sp["done"], "origin": ORIGIN, "view": VIEW_SOURCE})
            for name, _, _ in sp["trees"]:
                pieces.append({"cards_of": name, "name": f"{name}_Cards", "size_class": "piece",
                               "done": sp["done"].replace("every leaf on its shoot",
                                                          "every card on a leaf ball"),
                               "origin": ORIGIN, "view": VIEW_CARDS,
                               "outlined_why": OUTLINED_WHY})
            spec = {"pack": pack, "units_per_metre": upm, "spacing": SPACING,
                    "rules": str(rules_path), "kit": str(KIT_RULES), "style": str(STYLE),
                    "out": str(out), "scene": str(scene), "colours": sp["colours"],
                    "pieces": pieces}
            (tmp / "spec.json").write_text(json.dumps(spec))
            return [str(tmp / "spec.json")]

        def add_to_scene(scene: Path) -> None:
            for name, path in skeletons.items():
                shutil.copyfile(path, scene / "pieces" / pack / f"{name}{SKELETON_SUFFIX}")
            (scene / RULES_DIR).mkdir()
            shutil.copyfile(rules_path, scene / RULES_DIR / rules_path.name)

        install_bar(bar, pack, tmp=tmp, script=GROW_BUILD, style=STYLE, args=args,
                    sources=[Path(__file__).resolve()], timeout=TIMEOUT,
                    add_to_scene=add_to_scene)
    for name in (f"{pack}.pack.json", f"{pack}.glb"):
        shutil.copyfile(bar / name, folder / name)


if __name__ == "__main__":
    if len(sys.argv) != 2 or sys.argv[1] not in SPECIES:
        sys.exit(f"usage: build.py {{{','.join(SPECIES)}}}")
    try:
        build(sys.argv[1])
    except BuildFailed as exc:
        sys.exit(str(exc))
