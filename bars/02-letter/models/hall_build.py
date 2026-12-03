"""Build the `hall` pack in Blender: a closed panel door in its casing and wall, and the floorboards.

    blender --background --python hall_build.py -- <out folder> <scene folder> <style.json>

Frame: glTF metres. y 0 is the top of the floorboards, z 0 is the hall face of the door and the
wall, +z is the hall (toward the camera), x 0 is the middle of the door. No model-kit bar covers a
door or a floor: this is built from the assembly kind's rules. Sizes are published (the source is
in the row) or a modelling choice (marked CHOICE). No light is baked.
"""

import math
import random
import sys
from pathlib import Path

# A kit runner can put a whole site-packages folder (Python 3.12) first on Blender's path, and
# that shadows Blender's own numpy. Put those folders last, so Blender's numpy is found first.
sys.path.sort(key=lambda p: p.rstrip("/").endswith("site-packages") and "Blender" not in p)
sys.path.insert(0, str(Path(__file__).resolve().parent))

import geo  # noqa: E402
from geo import V  # noqa: E402

from model_kit.blender import build, runner  # noqa: E402
from model_kit.blender.export import export_pieces  # noqa: E402
from model_kit.core.manifest import Layout, LayoutPlacement, Listed, Recipe, View  # noqa: E402
from model_kit.core.units import load_style  # noqa: E402
from model_kit.core.writer import write_layout  # noqa: E402

PACK, LAYOUT = "hall", "hall"
INCH, MM = 0.0254, 0.001

ROLES = {  # linear base colour, roughness
    "WallPaint": ((0.42, 0.40, 0.36), 0.92),
    "DoorPaint": ((0.55, 0.53, 0.48), 0.5),
    "TrimPaint": ((0.60, 0.58, 0.53), 0.5),
    "Brass": ((0.60, 0.39, 0.12), 0.3),
    "OakA": ((0.30, 0.165, 0.072), 0.45),
    "OakB": ((0.26, 0.138, 0.058), 0.45),
    "OakC": ((0.34, 0.195, 0.088), 0.45),
    "Plywood": ((0.22, 0.15, 0.09), 0.9),
}

# --- sizes ---------------------------------------------------------------------------------------
DOOR_W, DOOR_H, DOOR_T = 32 * INCH, 80 * INCH, 1.375 * INCH  # requirement; 32 x 80 x 1-3/8 in
UNDERCUT = 22 * MM  # requirement: the gap under the door
EDGE_GAP = 1 / 8 * INCH  # CHOICE: the gap at the sides and the top of the door
JAMB_T, JAMB_D = 11 / 16 * INCH, (4 + 9 / 16) * INCH  # retail flat jamb, 11/16 x 4-9/16 in
STOP_T, STOP_W, STOP_BACK = 9.5 * MM, 32 * MM, 1.5 * MM  # CHOICE: a 3/8 in stop, 1.5 mm off the door
CASING_W, CASING_T, REVEAL = 2.25 * INCH, 11 / 16 * INCH, 3 / 16 * INCH
BASE_H, BASE_T = 3.25 * INCH, 0.5 * INCH  # CHOICE
WALL_W, WALL_H = 1.8, 2.44  # requirement: about 1.8 m wide; CHOICE: an 8 ft ceiling height
STILE, MULLION = 114 * MM, 102 * MM  # CHOICE: six-panel layout
ROWS = [235 * MM, 600 * MM, 190 * MM, 575 * MM, 100 * MM, 218 * MM]  # CHOICE, the rest is the top rail
# the rings of one sunk panel: the sticking, the raised bevel and the shoulder of its field
PANEL = [(8 * MM, 11 * MM), (23 * MM, 3 * MM), (23.5 * MM, 1 * MM)]  # CHOICE (inset, depth)
KNOB_UP = 36 * INCH  # 80 in door, bore centre 44 in below the top
BACKSET = 2.375 * INCH  # CHOICE
HINGE_H, HINGE_R = 3.5 * INCH, 7 / 32 * INCH  # 3-1/2 in hinge; CHOICE: a 7/16 in barrel
HINGE_TOP, HINGE_BOTTOM = 7 * INCH, 11 * INCH
LEAF = 30 * MM  # CHOICE: how far the leaves run into the gap
STRIP_W, STRIP_T = 2.25 * INCH, 0.75 * INCH  # strip oak flooring
STRIPS = 32  # 32 x 57.15 mm = 1.83 m, the nearest whole strips over the 1.8 m wall
FLOOR_Z = (-0.25, 1.25)  # requirement: 1.5 m long; CHOICE: 0.25 m of it behind the door's hall face
SEAM = 1 / 1024  # CHOICE, 0.98 mm: an eased top edge on each board, so a seam reads as a V
MIN_BOARD = 8.5 * INCH  # shortest board sold
MIN_STAGGER = 6 * INCH  # CHOICE
SUBFLOOR_T = 0.75 * INCH  # CHOICE
SHIM = 6 * MM  # CHOICE: the rough opening stands this far over the head jamb (shim space)
MITRE = 0.1 * MM  # CHOICE: the open hairline of a mitre, on each side of the joint

A = DOOR_W / 2 + EDGE_GAP  # half the opening between the jambs
TOP = UNDERCUT + DOOR_H + EDGE_GAP  # underside of the head jamb
Y0 = UNDERCUT  # the door's bottom edge

VIEW_DOOR = View(
    1.0, "The requirement: the camera stands 1.0 to 1.5 m from the door, 0.25 m above the floor.",
    hidden=("back", "bottom"),
    hidden_why="the camera stays in the hall, so the study side is never seen; the underside meets "
               "the floor",
    farthest_m=2.8,
    farthest_why="from 1.5 m away and 0.25 m up to the wall's far top corner (0.9 m aside, 2.44 m "
                 "up): sqrt(1.5^2 + 0.9^2 + 2.19^2) = 2.80 m")
VIEW_FLOOR = View(
    0.25, "The requirement: the camera is about 0.25 m above the floor, so no point of the floor "
          "is nearer than that.",
    hidden=("bottom",), hidden_why="the boards lie on the subfloor",
    farthest_m=2.0,
    farthest_why="from 1.5 m in front of the door and 0.25 m up to the far corner of the boards "
                 "(0.91 m aside, 0.25 m behind the door): sqrt(1.75^2 + 0.91^2 + 0.25^2) = 1.99 m")

RETAIL_DOOR = "https://www.fergusonhome.com/stile-doors-slb-sd-6l-32-80-138/s1812553"
RETAIL_JAMB = "https://www.lowes.com/pd/EverTrue-4-56-in-x-6-8-ft-Pine-Primed-Finger-Joint-Interior-Door-Jamb/1000444453"
CASING_URL = "https://doordesignlab.com/blog/standard-door-casing-sizes/"
HINGE_URL = "https://angi.com/articles/what-size-door-hinge-do-i-need.htm"
HINGE_AT = "https://finehomebuilding.com/forum/hinge-spacing"
OAK_URL = "https://www.lowes.com/pd/Bruce-Manchester-2-25-in-Natural-Oak-Solid-Hardwood-Flooring-20-sq-ft/1000164683"
GAP_1IN = ("https://greenbuildingadvisor.com/question/only-an-inch-gap-below-interior-door-is-that-"
           "enough-to-promote-air-return-in-a-bedroom-with-a-closed-door")
GAP_PNNL = "https://basc.pnnl.gov/resource-guides/undercut-doors"


# --- the doorway ---------------------------------------------------------------------------------


def panel_of(i, j):
    return i in (1, 3) and j in (1, 3, 5)


def build_doorway(m):
    root = build.piece("Doorway")
    P = geo.props

    def add(name, bm, mat, p):
        build.mesh_obj(name, bm, m[mat], root, props=p)

    half = WALL_W / 2
    ow, oh = A + JAMB_T, TOP + JAMB_T + SHIM
    # named so it sorts first: the coplanar check plants its self-test fault on the first two
    # parts by name, and it is blind when both are trim whose largest face is hidden on the wall
    # (model-kit bar 06 renames its root part for the same reason). deliver.py calls it Wall.
    add("base_wall", geo.plate([-half, -ow, ow, half], [0, oh, WALL_H], -JAMB_D, 0.0,
                          lambda i, j: (i, j) == (1, 0)), "WallPaint", P("h01", "box"))
    add("jamb_left", geo.box(-ow, -A, 0, TOP, -JAMB_D, 0), "TrimPaint", P("h02", "box", "base_wall"))
    add("jamb_right", geo.box(A, ow, 0, TOP, -JAMB_D, 0), "TrimPaint", P("h02", "box", "base_wall"))
    add("jamb_head", geo.box(-ow + MM, ow - MM, TOP, TOP + JAMB_T, -JAMB_D, 0), "TrimPaint",
        P("h02", "box", rests_on=["jamb_left", "jamb_right"]))
    s1 = -DOOR_T - STOP_BACK
    s0 = s1 - STOP_W
    add("stop_left", geo.box(-A, -A + STOP_T, 0, TOP, s0, s1), "TrimPaint",
        P("h03", "box", "jamb_left"))
    add("stop_right", geo.box(A - STOP_T, A, 0, TOP, s0, s1), "TrimPaint",
        P("h03", "box", "jamb_right"))
    add("stop_head", geo.box(-A + STOP_T, A - STOP_T, TOP - STOP_T, TOP, s0, s1), "TrimPaint",
        P("h03", "box", "jamb_head"))

    # the casing: one profile (u across from the inner edge, t off the wall), mitred at the head
    w, t = CASING_W, CASING_T
    prof = [(0, 0), *geo.arc(5 * MM, 4 * MM, 5 * MM, 180, 90, 3), (38 * MM, 11 * MM),
            (38 * MM, t - 2.5 * MM), (40.5 * MM, t), (w - 2 * MM, t), (w, t - 2 * MM), (w, 0)]
    xi, yi = A + REVEAL, TOP + REVEAL
    for name, sign, jamb in (("casing_left", -1, "jamb_left"), ("casing_right", 1, "jamb_right")):
        add(name, geo.prism(prof, lambda u, d, s, k=sign: (k * (xi + u), s, d), lambda u: 0.0,
                            lambda u: yi + u - MITRE), "TrimPaint",
            P("h04", "extrude", rests_on=["base_wall", jamb]))
    add("casing_head", geo.prism(prof, lambda u, d, s: (s, yi + u, d), lambda u: -(xi + u - MITRE),
                                 lambda u: xi + u - MITRE), "TrimPaint",
        P("h04", "extrude", rests_on=["base_wall", "jamb_head"]))

    base = [(0, 0), (BASE_T, 0), *geo.arc(BASE_T - 6 * MM, 65 * MM, 6 * MM, 0, 90, 3),
            (4.5 * MM, 71 * MM), (4.5 * MM, BASE_H - 2 * MM), (2.5 * MM, BASE_H), (0, BASE_H)]
    for name, x0, x1 in (("baseboard_left", -half, -(xi + w)), ("baseboard_right", xi + w, half)):
        add(name, geo.prism(base, lambda d, y, s: (s, y, d), lambda d, a=x0: a, lambda d, b=x1: b),
            "TrimPaint", P("h05", "extrude", "base_wall"))

    # the door: one six-panel slab, panels sunk in both faces
    hw = DOOR_W / 2
    xs = [-hw, -hw + STILE, -MULLION / 2, MULLION / 2, hw - STILE, hw]
    ys = [Y0]
    for r in ROWS:
        ys.append(ys[-1] + r)
    ys.append(Y0 + DOOR_H)
    add("door", geo.plate(xs, ys, -DOOR_T, 0.0, lambda i, j: False,
                          lambda i, j: PANEL if panel_of(i, j) else ()), "DoorPaint",
        P("h06", "box", rests_on=["hinge_upper", "hinge_lower"]))

    # hinges: two leaves as one plate in the edge gap, and the barrel standing proud in the hall
    r, hg = HINGE_R, EDGE_GAP / 2
    hx = -(A - hg)
    t0 = math.degrees(math.asin(hg / r))
    hz = r * math.cos(math.radians(t0))  # the barrel meets the leaves on the jamb's edge, z 0
    ring = geo.arc(0, hz, r, -90 + t0, 270 - t0, 12)
    ring[0], ring[-1] = (hg, 0.0), (-hg, 0.0)
    prof_h = [(-hg, -LEAF), (hg, -LEAF), *ring]
    for name, y0 in (("hinge_upper", Y0 + DOOR_H - HINGE_TOP - HINGE_H),
                     ("hinge_lower", Y0 + HINGE_BOTTOM)):
        add(name, geo.prism(prof_h, lambda x, z, s: (hx + x, s, z), lambda x, a=y0: a,
                            lambda x, a=y0: a + HINGE_H), "Brass", P("h07", "extrude", "jamb_left"))
        tip = [(0, 0), (4.5 * MM, 0), (4.5 * MM, 1.5 * MM), (2.5 * MM, 3.5 * MM), (0, 3.5 * MM)]
        for end, y, up in (("top", y0 + HINGE_H, 1), ("foot", y0, -1)):
            add(f"{name}_{end}", geo.lathe_axis(tip, V(hx, y, hz), V(0, up, 0), 12), "Brass",
                P("h08", "lathe", name))

    kc, kr = 46 * MM, 26 * MM
    start = math.degrees(math.asin(11 / 26))
    ball = [(kr * math.sin(math.radians(a)), kc - kr * math.cos(math.radians(a)))
            for a in [start + (180 - start) * k / 10 for k in range(11)]]
    ball[-1] = (0.0, kc + kr)
    knob = [(0, 0), (31.75 * MM, 0), (31.75 * MM, 4 * MM), (29.75 * MM, 6 * MM), (11 * MM, 6 * MM),
            *ball]
    add("knob", geo.lathe_axis(knob, V(hw - BACKSET, Y0 + KNOB_UP, 0), V(0, 0, 1), 24), "Brass",
        P("h09", "lathe", "door"))
    return root


def doorway_rows():
    return [
        Listed("h01", "A wall section with the door opening cut through it",
               "Requirement: about 1.8 m wide. The thickness is the jamb's 4-9/16 in (a 2x4 wall "
               f"with 1/2 in drywall each side, {RETAIL_JAMB}); the 2.44 m height is a modelling "
               "choice (8 ft). min_thickness is the thickness.", JAMB_D, None),
        Listed("h02", "Door jambs and head jamb, flat boards lining the opening",
               f"11/16 x 4-9/16 in flat jamb, {RETAIL_JAMB}. The gap of 1/8 in to the door, and the head lying "
               "on the side jambs, are "
               "modelling choices. Nailed to the wall, so bonded. min_thickness is the board's.",
               JAMB_T, None, held="bonded"),
        Listed("h03", "Door stops", "A modelling choice: 9.5 x 32 mm, 1.5 mm behind the closed "
               "door. Nailed to the jambs, so bonded. min_thickness is the strip's.", STOP_T, None,
               held="bonded"),
        Listed("h04", "Casing (trim), two legs and a head, mitred",
               f"2-1/4 in wide and a reveal of 3/16 in, {CASING_URL} (2-1/4 in is the most common "
               "width; reveals of 1/8 to 3/16 in). The 11/16 in thickness and the profile are "
               "modelling choices. Nailed to the wall and the jamb, so bonded. min_thickness is "
               "the thin inner edge.", 9 * MM, None, held="bonded"),
        Listed("h05", "Baseboard, left and right of the casing",
               "A modelling choice: 3-1/4 x 1/2 in, no source read. Nailed, so bonded. "
               "min_thickness is the top edge's.", 2.5 * MM, None, held="bonded"),
        Listed("h06", "Interior panel door, 32 x 80 x 1-3/8 in, hung 22 mm off the floor",
               "Requirement: 0.81 x 2.03 x 0.035 m, the standard US interior slab; the bottom "
               "edge 22 mm above the floor, the usual 3/4 to 1 in undercut for return air. Sources "
               f"read on the undercut: a 1 in gap under a door passes 47 cfm at 2.5 Pa ({GAP_1IN}); "
               f"the PNNL guide says most applications need 1.5 in or more ({GAP_PNNL}). Neither states 3/4 "
               "to 1 in as a standard, so the 22 mm rests on the requirement. The slab size is also sold "
               f"({RETAIL_DOOR}). The six-panel layout and the panel profile are modelling choices. "
               "The hinges hold it, so bonded. min_thickness is the slab less the panel grooves.",
               DOOR_T - 22 * MM, None, held="bonded"),
        Listed("h07", "Two 3-1/2 in butt hinges on the door's left edge",
               f"3-1/2 in on standard interior doors, {HINGE_URL}; 7 in from the top and 11 in from "
               f"the bottom, {HINGE_AT} (a forum reply). Two hinges are a requirement (many "
               "doors have three). The barrel and leaf sizes are modelling choices. Screwed, so "
               "bonded. min_thickness is the leaf gap.", EDGE_GAP, None, held="bonded"),
        Listed("h08", "Hinge pin tips", "A modelling choice: 9 mm across, 3.5 mm long. The pin "
               "holds them, so bonded.", 3.5 * MM, None, held="bonded"),
        Listed("h09", "Round door knob on its rosette, hall side only",
               f"Centre 36 in above the door's bottom (44 in below the top of an 80 in door, "
               f"{RETAIL_DOOR}). The 2-3/8 in backset, the 63.5 mm rosette and the 52 mm ball are "
               "modelling choices. Screwed through, so bonded. min_thickness is the rosette's.",
               6 * MM, None, held="bonded"),
    ]


# --- the floor -----------------------------------------------------------------------------------


def joints(rng):
    """Where each strip is cut: no board under MIN_BOARD, neighbours' joints MIN_STAGGER apart. A
    third of the strips run the whole length (boards are sold up to 84 in)."""
    z0, z1 = FLOOR_Z
    out, last = [], None
    for k in range(STRIPS):
        z = None
        if k % 3 != 1:
            while z is None or (last is not None and abs(z - last) < MIN_STAGGER):
                z = round(rng.uniform(z0 + MIN_BOARD, z1 - MIN_BOARD), 3)
        out.append(z)
        last = z if z is not None else last
    return out


def build_floor(m):
    root = build.piece("Floor")
    z0, z1 = FLOOR_Z

    def q(v):  # onto a 1/16384 m grid, which float32 holds exactly, so every face is truly flat
        return round(v * 16384) / 16384

    half = q(STRIPS * STRIP_W / 2)
    build.mesh_obj("subfloor", geo.box(-half, half, -STRIP_T - SUBFLOOR_T, -STRIP_T, z0, z1),
                   m["Plywood"], root, props=geo.props("f01", "box"))
    rng = random.Random(2)
    names, beside = [], []
    for k, cut in enumerate(joints(rng)):
        x0, x1 = (q((k + n - STRIPS / 2) * STRIP_W) for n in (0, 1))
        ends = [z0, z1] if cut is None else [z0, q(cut), z1]
        tones = []
        for j, (a, b) in enumerate(zip(ends, ends[1:])):
            # a tone that differs from the strip beside it at that end, and along this strip
            taken = {*tones, *beside[-1 if j else 0:][:1]}
            tones.append(rng.choice([t for t in ("OakA", "OakB", "OakC") if t not in taken]))
            name = f"board_{len(names) + 1:02d}"
            names.append(name)
            build.mesh_obj(name, geo.box(x0, x1, -STRIP_T, 0, a, b, top=SEAM),
                           m[tones[-1]], root,
                           props=geo.props("f02", "box", "subfloor"))
        beside = tones
    return root


def floor_rows():
    return [
        Listed("f01", "Subfloor", "A modelling choice: 3/4 in plywood, never seen. min_thickness "
               "is its thickness.", SUBFLOOR_T, None),
        Listed("f02", "Strip oak boards, 2-1/4 in wide, running toward the door",
               f"3/4 x 2-1/4 in strip, {OAK_URL}; lengths 8-1/2 to 84 in. 32 strips make 1.83 m "
               "(the requirement says about 1.8 x 1.5 m). The 1 mm eased edge, the 6 in stagger and the "
               "three tones are modelling choices; tongues and nails are not modelled. Nailed, so "
               "bonded. min_thickness is the board's.", STRIP_T, None, held="bonded"),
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
    door, floor = build_doorway(m), build_floor(m)
    src = "bars/02-letter/models/hall_build.py: no model-kit bar covers it; built from the assembly rules"
    builder.register(door, origin="on the floor (y 0) under the middle of the door, z 0 at the hall "
                     "face of the wall and the door", recipe=Recipe("assembly", src),
                     listed=doorway_rows(),
                     done="A closed six-panel door in its casing and wall, with a knob, two hinges "
                          "and an open 22 mm gap under it.", size_class="piece", kind="doorway",
                     view=VIEW_DOOR)
    builder.register(floor, origin="the top of the boards (y 0), under the middle of the door",
                     recipe=Recipe("assembly", src), listed=floor_rows(),
                     done="Strip oak floorboards with seams that show, running under the door.",
                     size_class="piece", kind="floor", view=VIEW_FLOOR)
    names = ["Doorway", "Floor"]
    pack = builder.finish(names)
    export_pieces(pack, scene, pieces=names)
    still = (0.0, 0.0, 0.0, 1.0)
    layout = Layout(name=LAYOUT, frame="gltf", stands={}, placements={
        "floor": LayoutPlacement("floor", PACK, "Floor", (0.0, 0.0, 0.0), still),
        "doorway": LayoutPlacement("doorway", PACK, "Doorway", (0.0, 0.0, 0.0), still,
                                   rests_on="floor")})
    (scene / "layouts").mkdir(parents=True, exist_ok=True)
    write_layout(layout, scene / "layouts" / f"{LAYOUT}.json")
    runner.done()


main()
