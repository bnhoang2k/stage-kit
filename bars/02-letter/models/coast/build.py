"""Build the coast's packs (the kit coast of bar 02). Run with a Python that has model_kit; it starts Blender.

    MODEL_KIT_BLENDER=/path/to/blender python build.py [coast_cottage]

As the lane's build.py, with the coast's own style (coast/style.json, 2.3 coast units a metre) and its own
scene folders (coast/out/<pack>/scene, which the gate reads). deliver.py writes coast/<pack>.glb for the page:
readable node names. Every piece's root stands at its coast place (the layout's placement), so the page adds
the file as it is.

The layout is `coast`. `coast_cottage` writes it with its four placements (the quay, the step, the cottage, the
door). `coast_bank` is built after it: its build writes the layout with all seven placements, and this script copies
the cottage pack's manifest, geometry and node table in from out/coast_cottage/scene (as the lane's `lane_fronts`
copies `lane_ground`). So `model-kit gate out/coast_bank/scene` gates the whole coast.
"""

import shutil
import sys
import tempfile
from pathlib import Path

from model_kit.bars_build import BuildFailed, install_bar

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import deliver as delivery  # noqa: E402

TIMEOUT = 1800
GROUPS = {"coast_cottage": {"Copings": "coping_", "QuayFace": "face_", "Footing": "footing_", "Quoins": "quoin_",
                            "Margins": "margin_", "Sills": "sill_", "Lintels": "lintel_", "Cases": "case_",
                            "Sashes": "sash_", "Panes": "pane_", "EavesSlates": "slate_", "Ridge": "ridge_",
                            "Skews": "skew_", "Gutters": "gutter_", "Hoops": "hoop_", "Downpipes": "pipe_",
                            "Ears": "ear_", "Pots": "pot_", "Ledges": "ledge_"},
          "coast_bank": {"Voussoirs": "vous_", "Copings": "cope_", "StonesWest": "stone_w_", "StonesEast": "stone_e_",
                         "RootsWest": "root_w_", "RootsEast": "root_e_", "MudWest": "mud_w_", "MudEast": "mud_e_"}}
NAMES = {}
COTTAGE = HERE / "out" / "coast_cottage" / "scene"


def add_cottage(scene: Path) -> None:
    """Copy the coast_cottage pack into a coast_bank scene, so the scene holds the whole coast."""
    shutil.copyfile(COTTAGE / "packs" / "coast_cottage.pack.json", scene / "packs" / "coast_cottage.pack.json")
    shutil.copytree(COTTAGE / "pieces" / "coast_cottage", scene / "pieces" / "coast_cottage")
    (scene / "nodes").mkdir(exist_ok=True)
    shutil.copyfile(COTTAGE / "nodes" / "coast_cottage.json", scene / "nodes" / "coast_cottage.json")


def build(pack: str) -> None:
    bar = HERE / "out" / pack
    bar.mkdir(parents=True, exist_ok=True)
    script = HERE / f"{pack}_build.py"
    style = HERE / "style.json"
    sources = [HERE / "build.py", script, HERE.parent / "geo.py", HERE.parent / "deliver.py"]
    bank = pack == "coast_bank"
    if bank:
        sources.append(HERE / "coast_cottage_build.py")
    with tempfile.TemporaryDirectory(prefix=f"{pack}-") as tmp:
        install_bar(bar, pack, tmp=Path(tmp), script=script, style=style,
                    args=lambda out, scene: [str(out), str(scene), str(style)],
                    sources=sources, timeout=TIMEOUT, add_to_scene=add_cottage if bank else None)
    shutil.copyfile(bar / f"{pack}.pack.json", HERE / f"{pack}.pack.json")
    delivery.GROUPS.update(GROUPS)
    delivery.NAMES.update(NAMES)
    lines = delivery.deliver(pack, bar / f"{pack}.glb", bar / f"{pack}.pack.json", HERE / f"{pack}.glb")
    (bar / "nodes.txt").write_text("\n".join(lines) + "\n")
    print("\n".join(lines[:40]), f"\n... {len(lines)} nodes")


if __name__ == "__main__":
    try:
        for name in sys.argv[1:] or ("coast_cottage",):
            build(name)
    except BuildFailed as exc:
        sys.exit(str(exc))
