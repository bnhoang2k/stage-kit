"""Build the lane's packs (the kit proof of bar 02). Run with a Python that has model_kit; it starts Blender.

    MODEL_KIT_BLENDER=/path/to/blender python build.py [lane_ground] [lane_fronts]

As ../build.py, with the lane's own style (lane/style.json, 0.2364687 town units a metre) and its own
scene folders (lane/out/<pack>/scene, which the gate and `model-kit bake` read). The page loads the
bake's one file (lane/bake/lane.glb: lane/stage.json), not a pack, so no pack is delivered here. The
piece's root stands at its town place (the layout's placement), so the page adds that file as it is.

`lane_fronts` is built after `lane_ground` and its scene is the whole lane: the build writes the
layout `lane` with both packs' placements, and the ground pack's manifest, geometry and node table
are copied in from out/lane_ground/scene. So `model-kit gate out/lane_fronts/scene` gates the
whole lane scene.
"""

import shutil
import sys
import tempfile
from pathlib import Path

from model_kit.bars_build import BuildFailed, install_bar

HERE = Path(__file__).resolve().parent
TIMEOUT = 900
GROUND = HERE / "out" / "lane_ground" / "scene"


def add_ground(scene: Path) -> None:
    """Copy the lane_ground pack into a lane_fronts scene, so the scene holds the whole lane."""
    shutil.copyfile(GROUND / "packs" / "lane_ground.pack.json", scene / "packs" / "lane_ground.pack.json")
    shutil.copytree(GROUND / "pieces" / "lane_ground", scene / "pieces" / "lane_ground")
    (scene / "nodes").mkdir(exist_ok=True)
    shutil.copyfile(GROUND / "nodes" / "lane_ground.json", scene / "nodes" / "lane_ground.json")


def build(pack: str) -> None:
    bar = HERE / "out" / pack
    bar.mkdir(parents=True, exist_ok=True)
    script = HERE / f"{pack}_build.py"
    style = HERE / "style.json"
    fronts = pack == "lane_fronts"
    extra = [str(GROUND / "packs" / "lane_ground.pack.json")] if fronts else []
    sources = [HERE / "build.py", script, HERE.parent / "geo.py"]
    if fronts:
        sources.append(HERE / "lane_ground_build.py")
    with tempfile.TemporaryDirectory(prefix=f"{pack}-") as tmp:
        install_bar(bar, pack, tmp=Path(tmp), script=script, style=style,
                    args=lambda out, scene: [str(out), str(scene), str(style), *extra],
                    sources=sources, timeout=TIMEOUT, add_to_scene=add_ground if fronts else None)
    shutil.copyfile(bar / f"{pack}.pack.json", HERE / f"{pack}.pack.json")


if __name__ == "__main__":
    try:
        for name in sys.argv[1:] or ("lane_ground",):
            build(name)
    except BuildFailed as exc:
        sys.exit(str(exc))
