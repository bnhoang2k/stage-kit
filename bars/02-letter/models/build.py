"""Build the props of bar 02. Run with a Python that has model_kit; it starts Blender itself.

    MODEL_KIT_BLENDER=/path/to/blender python build.py [hall|study|window|things]

For each pack: the Blender script makes the pack, `model_kit.bars_build.install_bar` writes
out/<pack>/ (the scene folder the gate reads, the pack and the kit's .glb), and deliver.py writes
<pack>.glb, the file the page loads. The page lights it live, so nothing is baked.
"""

import shutil
import sys
import tempfile
from pathlib import Path

from model_kit.bars_build import BuildFailed, install_bar

sys.path.insert(0, str(Path(__file__).resolve().parent))
from deliver import deliver  # noqa: E402

HERE = Path(__file__).resolve().parent
TIMEOUT = 600


def build(pack: str) -> None:
    bar = HERE / "out" / pack
    bar.mkdir(parents=True, exist_ok=True)
    script = HERE / f"{pack}_build.py"
    style = HERE / "style.json"
    with tempfile.TemporaryDirectory(prefix=f"{pack}-props-") as tmp:
        install_bar(bar, pack, tmp=Path(tmp), script=script, style=style,
                    args=lambda out, scene: [str(out), str(scene), str(style)],
                    sources=[HERE / "build.py", script, HERE / "geo.py", HERE / "deliver.py"],
                    timeout=TIMEOUT)
    shutil.copyfile(bar / f"{pack}.pack.json", HERE / f"{pack}.pack.json")
    lines = deliver(pack, bar / f"{pack}.glb", bar / f"{pack}.pack.json", HERE / f"{pack}.glb")
    (bar / "nodes.txt").write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    try:
        for name in sys.argv[1:] or ("hall", "study", "window", "things"):
            build(name)
    except BuildFailed as exc:
        sys.exit(str(exc))
