"""Build the `window` pack in Blender: a wall section with a double-hung wooden window in it.

    blender --background --python window_build.py -- <out folder> <scene folder> <style.json>

Frame: glTF metres, y 0 is the floor, x 0 the middle of the window, z 0 the room face of the wall and
+z the room. The lower sash is drawn shut; the page slides its parts up. No bar of model-kit covers a
window; it is built from the assembly rules. Sizes are a modelling choice (CHOICE) unless a source is
named. No light is baked.
"""

import sys
from pathlib import Path

# As study_build.py: Blender's own numpy must be found first.
sys.path.sort(key=lambda p: p.rstrip("/").endswith("site-packages") and "Blender" not in p)
sys.path.insert(0, str(Path(__file__).resolve().parent))

import geo  # noqa: E402
from geo import V  # noqa: E402

from model_kit.blender import build, runner  # noqa: E402
from model_kit.blender.export import export_pieces  # noqa: E402
from model_kit.core.manifest import Layout, LayoutPlacement, Listed, Recipe, View  # noqa: E402
from model_kit.core.units import load_style  # noqa: E402
from model_kit.core.writer import write_layout  # noqa: E402

PACK = LAYOUT = "window"
INCH, MM = 0.0254, 0.001

ROLES = {  # linear base colour, roughness; the page's surfaces file fills the names
    "Plaster": ((0.42, 0.40, 0.36), 0.92),
    "TrimPaint": ((0.60, 0.58, 0.53), 0.5),
    "Glass": ((0.02, 0.03, 0.05), 0.1),
    "Brass": ((0.60, 0.39, 0.12), 0.3),
}

# The window is off the wall's middle, so the wall's centre is solid (the crossings self-test plants there).
WALL_X0, WALL_W, WALL_H, WALL_T = -1.4, 4.0, 2.6, (4 + 9 / 16) * INCH  # CHOICE; the thickness is the hall wall's
A, Y0, Y1 = 0.40, 0.815, 2.015  # CHOICE: the clear opening, 0.8 x 1.2 m, 65 mm over the desk's 0.75 m top
JAMB = 18 * MM  # CHOICE
SASH_T, STILE, RAIL, MEET, BAR = 35 * MM, 45 * MM, 70 * MM, 32 * MM, 20 * MM  # CHOICE
GAP = 2 * MM  # CHOICE: the running gap each side of a sash
LAP, PANE_T = 8 * MM, 3 * MM  # CHOICE: the panes lie on the frame's outer face, lapping it
Z_LOW, Z_UP = -20 * MM, -60 * MM  # CHOICE: the room face of each sash
STOP_T, STOP_W = 12 * MM, 18 * MM  # CHOICE: the inner stop that keeps the lower sash in
CASING_W, CASING_T, REVEAL = 2.25 * INCH, 11 / 16 * INCH, 3 / 16 * INCH  # the hall's casing
STOOL_T, STOOL_OUT, STOOL_OVER = 25 * MM, 60 * MM, 25 * MM  # CHOICE: the inner sill board
SHIM = 1 * MM  # CHOICE: the fitting gap round the frame
APRON_H, APRON_T = 70 * MM, 14 * MM  # CHOICE
MITRE = 0.0

VIEW = View(0.15, "bars/02-letter/scene/take.ts: the camera flies out through the open lower half, "
            "and passes the frame about 0.15 m away.",
            hidden=("back",), hidden_why="the wall's outside face: the camera looks away from it once out",
            farthest_m=2.4, farthest_why="the desk camera of take.ts, about 5.5 units at 2.316 units a metre")


def build_window(m):
    root = build.piece("Window")
    P = geo.props

    def add(name, bm, mat, p):
        build.mesh_obj(name, geo.unwrap(bm, name), m[mat], root, props=p)

    oy0, oy1 = Y0 - STOOL_T, Y1 + JAMB
    ow = A + JAMB
    h = ow + SHIM
    add("base_wall", geo.plate([WALL_X0, -h, h, WALL_X0 + WALL_W], [0, oy0, oy1 + SHIM, WALL_H], -WALL_T, 0.0,
                               lambda i, j: (i, j) == (1, 1)), "Plaster", P("w01", "box"))
    # the frame that lines the hole: sill board, two jambs on it, the head on them. Each stands a hair inside the
    # wall's two faces, so no face of it lies in the wall's.
    z0, z1 = -WALL_T + 2 * MM, -1 * MM
    add("stool", geo.box(-ow - SHIM / 2, ow + SHIM / 2, oy0, Y0, z0 - MM / 2, z1 + MM / 2), "TrimPaint",
        P("w02", "box", "base_wall"))
    add("jamb_left", geo.box(-ow, -A, Y0, Y1, z0, z1), "TrimPaint", P("w03", "box", "stool"))
    add("jamb_right", geo.box(A, ow, Y0, Y1, z0, z1), "TrimPaint", P("w03", "box", "stool"))
    add("jamb_head", geo.box(-ow, ow, Y1, oy1, z0, z1), "TrimPaint",
        P("w03", "box", rests_on=["jamb_left", "jamb_right"]))
    for side, sx in (("left", -1), ("right", 1)):
        xs = sorted((sx * A, sx * (A - STOP_T)))
        add(f"stop_{side}", geo.box(*xs, Y0, Y1, -STOP_W, z1), "TrimPaint", P("w04", "box", f"jamb_{side}"))

    # casing: the hall's profile, butted under a plain head, and the nosing of the sill under it
    w, t = CASING_W, CASING_T
    prof = [(0, 0), *geo.arc(5 * MM, 4 * MM, 5 * MM, 180, 90, 8), (38 * MM, 9 * MM), (38 * MM, t),
            *geo.arc(w - 6 * MM, t - 6 * MM, 6 * MM, 90, 0, 8), (w, 0)]
    xi = A + REVEAL
    nose = xi + w + STOOL_OVER
    c = 3 * MM
    board = [(0, oy0), (STOOL_OUT - c, oy0), (STOOL_OUT, oy0 + c), (STOOL_OUT, Y0 - c), (STOOL_OUT - c, Y0), (0, Y0)]
    add("nosing", geo.prism(board, lambda z, y, s: (s, y, z), lambda z: -nose, lambda z: nose), "TrimPaint",
        P("w02", "extrude", "base_wall"))
    for side, k in (("left", -1), ("right", 1)):
        add(f"casing_{side}", geo.prism(prof, lambda u, d, s, k=k: (k * (xi + u), s, d), lambda u: Y0,
                                        lambda u: Y1 + REVEAL), "TrimPaint",
            P("w05", "extrude", "nosing"))
    add("casing_head", geo.box(-(xi + w + 12 * MM), xi + w + 12 * MM, Y1 + REVEAL, Y1 + REVEAL + 80 * MM, 0,
                               t + 6 * MM, top=3 * MM), "TrimPaint",
        P("w05", "box", rests_on=["casing_left", "casing_right"]))
    add("apron", geo.box(-(xi + w), xi + w, oy0 - APRON_H, oy0, 0, APRON_T, bottom=3 * MM), "TrimPaint",
        P("w06", "box", "base_wall"))

    # the sashes: one frame each with two panes between a bar
    x1 = A - GAP
    mid = (Y0 + Y1) / 2
    for name, y0, y1, r0, r1, z in (("lower", Y0, mid + MEET / 2, RAIL, MEET, Z_LOW),
                                    ("upper", mid - MEET / 2, Y1, MEET, STILE, Z_UP)):
        xs = [-x1, -x1 + STILE, -BAR / 2, BAR / 2, x1 - STILE, x1]
        add(f"{name}_frame", geo.plate(xs, [y0, y0 + r0, y1 - r1, y1], z - SASH_T, z,
                                       lambda i, j: j == 1 and i in (1, 3)), "TrimPaint",
            P("w07", "box", "stool") if name == "lower"
            else P("w07", "box", "jamb_head"))
        for side, (a, b) in (("left", (1, 2)), ("right", (3, 4))):
            add(f"{name}_pane_{side}", geo.box(xs[a] - LAP, xs[b] + LAP, y0 + r0 - LAP, y1 - r1 + LAP,
                                               z - SASH_T - PANE_T, z - SASH_T), "Glass",
                P("w08", "box", f"{name}_frame"))
    # two brass lifts on the lower rail
    for side, sx in (("left", -1), ("right", 1)):
        add(f"lower_lift_{side}", geo.lathe_axis([(0, 0), (11 * MM, 0), (11 * MM, 2 * MM), (5 * MM, 4 * MM),
                                                  (5 * MM, 10 * MM), (9 * MM, 14 * MM), (9 * MM, 18 * MM),
                                                  (6 * MM, 21 * MM), (0, 22 * MM)],
                                                 V(sx * 0.18, Y0 + RAIL / 2, Z_LOW), V(0, 0, 1), 40), "Brass",
            P("w09", "lathe", "lower_frame"))
    return root


def rows():
    c = "A modelling choice."
    return [
        Listed("w01", "A plastered wall section with the window opening cut through it",
               f"{c} The thickness is the hall wall's 4-9/16 in. min_thickness is the thickness.", WALL_T, None),
        Listed("w02", "Inner sill: a board lining the bottom of the hole and its nosing in the room",
               f"{c} 25 mm. Glued, so bonded. min_thickness is the board's.", STOOL_T, None, held="bonded"),
        Listed("w03", "Frame: two jambs and a head, flat boards lining the hole",
               f"{c} 18 mm boards, nailed, so bonded. min_thickness is the board's.", JAMB, None, held="bonded"),
        Listed("w04", "Inner stops that keep the lower sash in", f"{c} 12 x 18 mm, nailed, so bonded.",
               STOP_T, None, held="bonded"),
        Listed("w05", "Casing: two legs in the hall's profile and a flat head",
               "2-1/4 in wide with a 3/16 in reveal, as the hall's (see hall_build.py). The head is a modelling "
               "choice. Nailed, so bonded. min_thickness is the thin inner edge.", 9 * MM, None, held="bonded"),
        Listed("w06", "Apron board under the sill", f"{c} 70 x 14 mm, nailed, so bonded.", APRON_T, None,
               held="bonded"),
        Listed("w07", "Two sashes, the lower one inside the upper one, each with one upright bar",
               f"{c} 35 mm thick. The sash cords are not modelled, so the upper sash is bonded to the head. "
               "min_thickness is the bar.", BAR, None, held="bonded"),
        Listed("w08", "Four panes", f"{c} 3 mm glass bedded on the frame's outer face, so bonded.", PANE_T, None, held="bonded"),
        Listed("w09", "Two brass lifts", f"{c} Screwed, so bonded. min_thickness is the plate.", 2 * MM, None,
               held="bonded"),
    ]


def main() -> None:
    out, scene, style_path = (Path(a) for a in runner.script_args())
    style = load_style(style_path)
    if style.units_per_metre != 1.0:
        raise ValueError("this build is written in metres")
    build.reset()
    m = geo.materials(ROLES)
    build.selftest_axes()
    builder = build.PackBuilder(PACK, style.units_per_metre, out, None, crease_deg=style.crease_deg)
    root = build_window(m)
    builder.register(root, origin="on the floor (y 0) under the middle of the window, z 0 at the room face of the wall",
                     recipe=Recipe("assembly", "bars/02-letter/models/window_build.py: no model-kit bar covers a "
                                   "window; built from the assembly rules"),
                     listed=rows(), done="A double-hung wooden window in a plastered wall, shut, with a sill, a "
                     "casing and two brass lifts.", size_class="piece", kind="window", view=VIEW)
    names = ["Window"]
    pack = builder.finish(names)
    export_pieces(pack, scene, pieces=names)
    layout = Layout(name=LAYOUT, frame="gltf", stands={}, placements={
        "window": LayoutPlacement("window", PACK, "Window", (0.0, 0.0, 0.0), (0.0, 0.0, 0.0, 1.0))})
    (scene / "layouts").mkdir(parents=True, exist_ok=True)
    write_layout(layout, scene / "layouts" / f"{LAYOUT}.json")
    runner.done()


main()
