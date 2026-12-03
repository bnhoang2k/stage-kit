"""Build the `things` pack in Blender: two books and a pencil for the desk.

    blender --background --python things_build.py -- <out folder> <scene folder> <style.json>

Frame: glTF metres; each piece lies on y 0. No model-kit bar covers them; built from the assembly
rules. Sizes are a modelling choice (CHOICE) unless a source is named. No light is baked.
"""

import sys
from pathlib import Path

sys.path.sort(key=lambda p: p.rstrip("/").endswith("site-packages") and "Blender" not in p)
sys.path.insert(0, str(Path(__file__).resolve().parent))

import geo  # noqa: E402
from geo import V  # noqa: E402

from model_kit.blender import build, runner  # noqa: E402
from model_kit.blender.export import export_pieces  # noqa: E402
from model_kit.core.manifest import Layout, LayoutPlacement, Listed, Recipe, View  # noqa: E402
from model_kit.core.units import load_style  # noqa: E402
from model_kit.core.writer import write_layout  # noqa: E402

PACK = LAYOUT = "things"
MM = 0.001
ROLES = {
    "ClothRed": ((0.22, 0.035, 0.03), 0.85),
    "ClothGreen": ((0.03, 0.09, 0.07), 0.85),
    "Pages": ((0.62, 0.55, 0.42), 0.9),
    "PencilPaint": ((0.50, 0.28, 0.03), 0.35),
    "PencilWood": ((0.52, 0.34, 0.19), 0.8),
    "Lead": ((0.03, 0.03, 0.035), 0.4),
}
SLACK = 0.6 * MM  # CHOICE: the pages lie on the back board and stop just short of the front one
BOARD, OVER = 2.5 * MM, 3 * MM  # CHOICE: the boards' thickness, and how far they stand past the pages
VIEW = View(0.6, "As the desk: a seated person looks at the desk top from 0.6 to 1.0 m (study_build.py).",
            hidden=("bottom",), hidden_why="it lies on the desk", farthest_m=1.8,
            farthest_why="As the desk (study_build.py): the desk's far corner from the study camera.")


def book(m, name, pre, w, h, t, cloth):
    """A closed book lying flat: spine on -x, `h` along z, `t` up."""
    root = build.piece(name)
    P = geo.props
    def add(part, bm, mat, pr):
        build.mesh_obj(f"{pre}_{part}", geo.unwrap(bm, pre + part), m[mat], root, props=pr)

    x0, x1, z0, z1 = -w / 2, w / 2, -h / 2, h / 2
    # boards and spine are one folded case, as cloth covers them
    c = [(x0, 0), (x1, 0), (x1, BOARD), (x0 + BOARD, BOARD), (x0 + BOARD, t - BOARD), (x1, t - BOARD), (x1, t), (x0, t)]
    add("case", geo.prism(c, lambda x, y, s: (x, y, s), lambda _: z0, lambda _: z1), cloth, P("b01", "extrude"))
    add("pages", geo.box(x0 + BOARD + 1 * MM, x1 - OVER, BOARD, t - BOARD - SLACK, z0 + OVER, z1 - OVER), "Pages",
        P("b02", "box", f"{pre}_case"))
    return root


def book_rows():
    c = "A modelling choice: 2.5 mm board in cloth."
    return [Listed("b01", "Case: two boards and a spine, one fold", f"{c} min_thickness is the board.", BOARD, None),
            Listed("b02", "Block of pages, on the back board", "A modelling choice: 3 mm inside the boards' edges. "
                   "Glued, so bonded. min_thickness is the block's.", 15 * MM, None, held="bonded")]


def pencil(m):
    root = build.piece("Pencil")
    P, r, n = geo.props, 3.6 * MM, 16  # CHOICE: a round 7.2 mm pencil, 172 mm long
    ax, o = V(1, 0, 0), V(-86 * MM, r, 0)
    build.mesh_obj("pencil_body", geo.unwrap(geo.lathe_axis([(0, 0), (r, 0), (r, 150 * MM), (0, 150 * MM)], o, ax, n),
                                             "pencil"), m["PencilPaint"], root, props=P("p01", "lathe"))
    build.mesh_obj("pencil_tip", geo.unwrap(geo.lathe_axis([(0, 150 * MM), (r, 150 * MM), (1 * MM, 167 * MM),
                                                           (0, 167 * MM)], o, ax, n), "tip"), m["PencilWood"], root,
                   props=P("p02", "lathe", "pencil_body"))
    build.mesh_obj("pencil_lead", geo.unwrap(geo.lathe_axis([(0, 167 * MM), (1 * MM, 167 * MM), (0.3 * MM, 172 * MM),
                                                            (0, 172 * MM)], o, ax, n), "lead"), m["Lead"], root,
                   props=P("p03", "lathe", "pencil_tip"))
    return root


def pencil_rows():
    c = "A modelling choice. Glued, so bonded."
    return [Listed("p01", "Round painted body", "A modelling choice: 7.2 mm across, 150 mm. min_thickness is the "
                   "diameter.", 7.2 * MM, None),
            Listed("p02", "Cut wood", f"{c} min_thickness is the small end.", 2 * MM, None, held="bonded"),
            Listed("p03", "Lead", f"{c} min_thickness is the point.", 0.6 * MM, None, held="bonded")]


def main() -> None:
    out, scene, style_path = (Path(a) for a in runner.script_args())
    style = load_style(style_path)
    build.reset()
    m = geo.materials(ROLES)
    build.selftest_axes()
    builder = build.PackBuilder(PACK, style.units_per_metre, out, None, crease_deg=style.crease_deg)
    src = "bars/02-letter/models/things_build.py: no model-kit bar covers it; built from the assembly rules"
    a = book(m, "BookRed", "red", 150 * MM, 220 * MM, 30 * MM, "ClothRed")
    b = book(m, "BookGreen", "green", 125 * MM, 190 * MM, 22 * MM, "ClothGreen")
    for root, what in ((a, "red"), (b, "green")):
        builder.register(root, origin="under the middle of the book, on what it lies on", recipe=Recipe("assembly", src),
                         listed=book_rows(), done=f"A closed {what} cloth book lying flat.", size_class="prop",
                         kind="book", view=VIEW)
    pen = pencil(m)
    b.location, pen.location = build.B(0.3, 0, 0), build.B(0, 0, 0.3)
    builder.register(pen, origin="under the middle of the pencil, on what it lies on",
                     recipe=Recipe("assembly", src), listed=pencil_rows(), done="A sharpened round pencil lying down.",
                     size_class="prop", kind="pencil", view=VIEW)
    names = ["BookRed", "BookGreen", "Pencil"]
    pack = builder.finish(names)
    export_pieces(pack, scene, pieces=names)
    still = (0.0, 0.0, 0.0, 1.0)
    layout = Layout(name=LAYOUT, frame="gltf", stands={}, placements={
        "red": LayoutPlacement("red", PACK, "BookRed", (0.0, 0.0, 0.0), still),
        "green": LayoutPlacement("green", PACK, "BookGreen", (0.3, 0.0, 0.0), still),
        "pencil": LayoutPlacement("pencil", PACK, "Pencil", (0.0, 0.0, 0.3), still)})
    (scene / "layouts").mkdir(parents=True, exist_ok=True)
    write_layout(layout, scene / "layouts" / f"{LAYOUT}.json")
    runner.done()


main()
