"""Build the `study` pack in Blender: a writing desk and the desk lamp of model-kit's bar 05-lamp.

    blender --background --python study_build.py -- <out folder> <scene folder> <style.json>

Frame: glTF metres, y 0 is the floor under the desk, the desk is centred on x 0, z 0, and +z is the
side the person sits on. The lamp's base, arms, shade and cable section are bar 05's (the Anglepoise
Type 75 Mini's published sizes). Changed here: the pose (the shade comes down over the letter), a
joint block between the arm and the shade, a socket and a bulb, the shade's inside as its own
material, and the cable, which runs off the back of the desk to the floor (no plug, no strip).
Sizes are published (source in the row) or a modelling choice (CHOICE). No light is baked.
"""

import math
import sys
from pathlib import Path

# A kit runner can put a whole site-packages folder (Python 3.12) first on Blender's path, and
# that shadows Blender's own numpy. Put those folders last, so Blender's numpy is found first.
sys.path.sort(key=lambda p: p.rstrip("/").endswith("site-packages") and "Blender" not in p)
sys.path.insert(0, str(Path(__file__).resolve().parent))

import bmesh  # noqa: E402
import geo  # noqa: E402
from geo import V  # noqa: E402
from mathutils import Vector  # noqa: E402

from model_kit.blender import build, runner  # noqa: E402
from model_kit.blender.export import export_pieces  # noqa: E402
from model_kit.core.manifest import Layout, LayoutPlacement, Listed, Recipe, View  # noqa: E402
from model_kit.core.units import load_style  # noqa: E402
from model_kit.core.writer import write_layout  # noqa: E402

PACK, LAYOUT = "study", "study"
INCH, MM = 0.0254, 0.001

ROLES = {  # linear base colour, roughness
    "DeskTop": ((0.20, 0.092, 0.038), 0.6),  # satin: a glossier top mirrors the bulb as a second light
    "DeskFrame": ((0.16, 0.072, 0.030), 0.5),
    "Brass": ((0.60, 0.39, 0.12), 0.3),
    "LampPaint": ((0.045, 0.045, 0.05), 0.6),
    "LampIron": ((0.05, 0.05, 0.055), 0.7),
    "ShadeInside": ((0.72, 0.70, 0.64), 0.6),
    "BulbGlass": ((0.9, 0.88, 0.8), 0.3),
    "SocketBlack": ((0.03, 0.03, 0.03), 0.5),
    "Cord": ((0.02, 0.02, 0.02), 0.6),
}

# --- desk ----------------------------------------------------------------------------------------
TOP_W, TOP_D, TOP_T, DESK_H = 1.2, 0.6, 25 * MM, 0.75  # requirement; CHOICE: 25 mm top
EASE = 2 * MM  # CHOICE: eased rims of the top
LEG, LEG_IN = 45 * MM, 30 * MM  # CHOICE
APRON_H, APRON_T = 100 * MM, 20 * MM  # CHOICE
DRAWER_W, DRAWER_H, DRAWER_D, REVEAL = 400 * MM, 70 * MM, 350 * MM, 2 * MM  # CHOICE: the opening, gap
DRAWER_WALL, DRAWER_FLOOR = 12 * MM, 8 * MM  # CHOICE

# --- lamp: published (Anglepoise Type 75 Mini, as bar 05) -------------------------------------------
SHADE_DIAMETER, SHADE_HEIGHT = 5.1 * INCH, 5.9 * INCH
BASE_DIAMETER, CABLE_LENGTH = 6.7 * INCH, 70.9 * INCH
MAX_REACH_H, MAX_REACH_V = 21.6 * INCH, 28.4 * INCH
# --- lamp: bar 05's modelling choices, unchanged -------------------------------------------------
BASE_HEIGHT, BASE_RIM, BASE_TOP_RADIUS, BASE_EDGE_RADIUS, EDGE_STEPS = 0.030, 0.006, 0.032, 0.040, 6
ARM_RADIUS, ARM_LOWER, ARM_UPPER = 8 * MM, 240 * MM, 240 * MM
SHADE_WALL, NECK_RADIUS, NECK_LENGTH, CEILING = 1 * MM, 7 * MM, 20 * MM, 35 * MM
CABLE_RADIUS = 2.5 * MM
# --- lamp: new choices ---------------------------------------------------------------------------
LAMP_AT = (-0.20, DESK_H, -0.14)  # CHOICE: the back left of the desk
TURN_DEG = 40.0  # CHOICE: the arms reach toward the viewer and 40 degrees to the right
LOWER_LEAN_DEG = -20.8  # the lower arm leans back, so the bulb stands over a point 0.24 m out
UPPER_RISE_DEG = 10.0  # bar 05's
SHADE_TILT_DEG = 60.0  # the shade points down at the desk; from EYE its rim is seen edge on
JOINT = 10 * MM  # CHOICE: how far the joint block carries the shade on past the upper arm's end
BLOCK_SIDE, BLOCK_ARM, BLOCK_SHADE = 7.05 * MM, 3.4 * MM, 7.05 * MM  # CHOICE: half sides of the
# block: across the arm's plane, and the heights of its face on the arm's end (inside the 8 mm tube's
# end) and of its face under the shade's 7 mm neck
BLOCK_OVER = 13 * MM  # CHOICE: how far the block's top runs on past the arm's end
PROUD = 3 * MM  # CHOICE: the drawer front stands this far out of the apron
BULB_DIAMETER, BULB_LENGTH = 1.97 * INCH, 3.11 * INCH  # a G16.5 medium base globe lamp
BULB_NECK = 12.5 * MM  # CHOICE: the glass at the socket mouth
SCREW_IN = 24 * MM  # CHOICE: how far the screw base is out of sight in the socket
SOCKET_R, SOCKET_H, STEM_R = 16 * MM, 49 * MM, 8 * MM  # CHOICE
BEND = 12.5 * MM  # CHOICE: the cable's bend over the desk edge
CABLE_ASIDE = -60 * MM  # CHOICE: the cable bends aside on the desk, so the camera reads a cord
EYE = (-0.12, 1.2, 0.78)  # the study camera of an earlier two-view page

FAR = ("The study camera (the earlier two-view page, 0.45 m over the top and 0.48 m in front of it) to the farthest "
       "corner of the desk, the foot of the far leg on the floor: sqrt(0.72^2 + 1.2^2 + 1.08^2) = "
       "1.77 m. The requirement's 0.6 to 1.0 m is for the desk top.")
VIEW_DESK = View(0.6, "The requirement: a seated person looks at the desk top from 0.6 to 1.0 m.",
                 hidden=("bottom",), hidden_why="a seated person never sees the underside",
                 farthest_m=1.8, farthest_why=FAR)
VIEW_LAMP = View(0.6, "The requirement: a seated person looks at the lamp from 0.6 to 1.0 m.",
                 hidden=("bottom",), hidden_why="the base stands on the desk",
                 farthest_m=1.8, farthest_why="the cable's end on the floor behind the desk; " + FAR)

LAMP_URL = ("https://cdn11.bigcommerce.com/s-kvxianwgwu/content/product-files/"
            "type-75-mini-desk-lamp.pdf")
BULB_URL = "https://www.destinationlighting.com/item/P2830730"
DESK_URL = "https://www.officefurniture2go.com/guides/writing-desks.html"


# --- the desk ------------------------------------------------------------------------------------


def build_desk(m):
    root = build.piece("Desk")
    P, hw, hd = geo.props, TOP_W / 2, TOP_D / 2
    y1, ya = DESK_H - TOP_T, DESK_H - TOP_T - APRON_H

    def add(name, bm, mat, p):
        build.mesh_obj(name, geo.unwrap(bm, name), m[mat], root, props=p)

    xo, zo = hw - LEG_IN, hd - LEG_IN  # the legs' outer faces
    legs = {}
    for lr, sx in (("left", -1), ("right", 1)):
        for fb, sz in (("front", 1), ("back", -1)):
            xs, zs = sorted((sx * xo, sx * (xo - LEG))), sorted((sz * zo, sz * (zo - LEG)))
            legs[fb, lr] = f"leg_{fb}_{lr}"
            add(legs[fb, lr], geo.box(*xs, 0, y1, *zs), "DeskFrame", P("d01", "box", group=f"leg_{fb}_{lr}"))
    xi, zi = xo - LEG, zo - LEG
    # Each apron is tenoned into a leg at both ends and each runner is glued at both ends, but a pack
    # names one host for a part that is held sideways (`rests_on` is for weight on supports, and its
    # self-test tilts a part off one). So `on` names one end; the other end meets its board too.
    c = zo - LEG / 2  # the aprons run down the middle of the legs
    z0, z1 = c - APRON_T / 2, c + APRON_T / 2
    cx = xo - LEG / 2
    add("apron_back", geo.box(-xi, xi, ya, y1, -z1, -z0), "DeskFrame",
        P("d02", "box", legs["back", "left"]))
    for lr, sx in (("left", -1), ("right", 1)):
        xs = sorted((sx * (cx - APRON_T / 2), sx * (cx + APRON_T / 2)))
        add(f"apron_{lr}", geo.box(*xs, ya, y1, -zi, zi), "DeskFrame",
            P("d02", "box", legs["back", lr]))
    w2, yd = DRAWER_W / 2, ya + (APRON_H - DRAWER_H) / 2
    add("apron_front", geo.plate([-xi, -w2, w2, xi], [ya, yd, yd + DRAWER_H, y1], z0, z1,
                                 lambda i, j: (i, j) == (1, 1)), "DeskFrame",
        P("d02", "box", legs["front", "left"]))
    for lr, sx in (("left", -1), ("right", 1)):
        x = sx * (w2 - 30 * MM)
        add(f"runner_{lr}", geo.box(x - 10 * MM, x + 10 * MM, ya, yd, -z0, z0), "DeskFrame",
            P("d03", "box", "apron_front"))
    add("drawer", geo.tray(-w2 + REVEAL, w2 - REVEAL, yd, yd + DRAWER_H - REVEAL, z1 - DRAWER_D, z1 + PROUD,
                           DRAWER_WALL, DRAWER_FLOOR), "DeskTop",
        P("d04", "box", rests_on=["runner_left", "runner_right"]))
    kr, kc = 14 * MM, 20 * MM
    a0 = math.degrees(math.asin(6 / 14))
    ball = [(kr * math.sin(math.radians(a)), kc - kr * math.cos(math.radians(a)))
            for a in [a0 + (180 - a0) * k / 10 for k in range(11)]]
    ball[-1] = (0.0, kc + kr)
    add("drawer_knob", geo.lathe_axis([(0, 0), (6 * MM, 0), *ball],
                                      V(0, yd + (DRAWER_H - REVEAL) / 2, z1 + PROUD),
                                      V(0, 0, 1), 24),
        "Brass", P("d05", "lathe", "drawer"))
    add("top", geo.box(-hw, hw, y1, DESK_H, -hd, hd, top=EASE, bottom=EASE), "DeskTop",
        P("d06", "box", rests_on=list(legs.values())))
    return root


def desk_rows():
    return [
        Listed("d01", "Four square legs", "A modelling choice: 45 mm square, 30 mm in from the "
               "edges. min_thickness is the side.", LEG, None),
        Listed("d02", "Apron, four boards between the legs, the front one cut for the drawer",
               "A modelling choice: 100 x 20 mm. Tenoned into the legs, so bonded. min_thickness "
               "is the rail over and under the drawer.", (APRON_H - DRAWER_H) / 2, None,
               held="bonded"),
        Listed("d03", "Two drawer runners between the front and the back apron", "A modelling "
               "choice: 20 x 15 mm. Glued, so bonded. min_thickness is the smaller side.", 15 * MM,
               None, held="bonded"),
        Listed("d04", "One drawer, resting on its runners", "Requirement: one drawer. The 400 x 70 "
               "mm opening, the 350 mm depth the 2 mm gap and the 3 mm it "
               "stands proud are modelling choices. min_thickness "
               "is the bottom's.", DRAWER_FLOOR, None),
        Listed("d05", "Drawer knob", "Requirement: a knob. The 28 mm ball is a modelling choice. "
               "Screwed on, so bonded. min_thickness is the neck's.", 12 * MM, None, held="bonded"),
        Listed("d06", "Desk top, 1.2 x 0.6 m at 0.75 m", "Requirement: about 1.2 x 0.6 m at 0.75 "
               f"m. Writing desks are 29 to 30 in (0.737 to 0.762 m) high and 20 to 24 in deep, "
               f"{DESK_URL}. The 25 mm thickness and the 2 mm eased rims are modelling choices. "
               "min_thickness is the thickness.", TOP_T, None),
    ]


# --- the lamp (in its own frame: the base's underside centre, y up) -----------------------------


def pose():
    turn = math.radians(TURN_DEG)
    out = V(math.sin(turn), 0, math.cos(turn))

    def way(rise_deg):
        a = math.radians(rise_deg)
        return out * math.cos(a) + V(0, math.sin(a), 0)

    a1 = way(90 - LOWER_LEAN_DEG)
    a2, a3 = way(UPPER_RISE_DEG), way(-SHADE_TILT_DEG)
    p0 = V(0, BASE_HEIGHT, 0)
    p1 = p0 + a1 * ARM_LOWER
    p2 = p1 + a2 * ARM_UPPER
    seat = p2 + a2 * JOINT + a3 * JOINT  # where the shade's neck starts
    # The bulb's centre: where the eye's line past the shade's rim meets the axis, so the rim hides
    # the upper half of the globe from the study camera and the lower half shows.
    eye = V(*EYE) - V(*LAMP_AT) - seat
    tc = eye.dot(a3)
    rho = (eye - a3 * tc).length
    rim = SHADE_DIAMETER / 2
    bulb_t = (SHADE_HEIGHT * rho - rim * tc) / (rho - rim)
    bulb = seat + a3 * bulb_t
    print(f"POSE seat {tuple(round(v, 4) for v in seat)} bulb_t {bulb_t:.4f} (rim {SHADE_HEIGHT:.4f})"
          f" bulb {tuple(round(v, 4) for v in bulb)} out {bulb.dot(out):.4f}")
    if max(bulb.dot(out), seat.dot(out)) + rim > MAX_REACH_H or max(p1.y, p2.y) > MAX_REACH_V:
        raise ValueError("the pose leaves the maker's published reach")
    return dict(p0=p0, p1=p1, p2=p2, a1=a1, a2=a2, a3=a3, seat=seat, bulb=bulb, bulb_t=bulb_t)


def base_profile():
    base_r = BASE_DIAMETER / 2
    run, rise = base_r - BASE_TOP_RADIUS, BASE_HEIGHT - BASE_RIM
    slope = math.atan2(rise, run)
    tangent = BASE_EDGE_RADIUS * math.tan(slope / 2)
    cx, cy = BASE_TOP_RADIUS - tangent, BASE_HEIGHT - BASE_EDGE_RADIUS
    top = [(cx + BASE_EDGE_RADIUS * math.sin(slope * (1 - i / EDGE_STEPS)),
            cy + BASE_EDGE_RADIUS * math.cos(slope * (1 - i / EDGE_STEPS)))
           for i in range(EDGE_STEPS + 1)]
    return [(0.0, 0.0), (base_r, 0.0), (base_r, BASE_RIM), *top, (0.0, BASE_HEIGHT)]


def shade_profile():
    """Bar 05's bell. Returns the profile and the steps whose faces are the inside."""
    r_rim = SHADE_DIAMETER / 2

    def outer(s):
        t = NECK_LENGTH + (SHADE_HEIGHT - NECK_LENGTH) * s
        return NECK_RADIUS + (r_rim - NECK_RADIUS) * (1 - (1 - s) ** 2), t

    steps = 16
    out = [(0.0, 0.0), (NECK_RADIUS, 0.0), (NECK_RADIUS, NECK_LENGTH)]
    out += [outer(i / steps) for i in range(1, steps + 1)]
    inner = []
    for i in range(steps, -1, -1):
        s = i / steps
        r, t = outer(s)
        slope = (r_rim - NECK_RADIUS) * 2 * (1 - s) / (SHADE_HEIGHT - NECK_LENGTH)
        inner.append((r - SHADE_WALL * math.sqrt(1 + slope * slope), t))
    inner = [(r, t) for r, t in inner if t >= CEILING]
    first = len(out)  # the step from out[-1] to inner[0] is the rim; the inside starts after it
    prof = out + inner + [(0.0, CEILING)]
    return prof, range(first, len(prof) - 1)


def block_bm(p):
    """The joint block: the hull of a small square on the arm's end and one under the neck."""
    side = p["a2"].cross(p["a3"]).normalized()
    bm = bmesh.new()
    for origin, axis, half in ((p["p2"], p["a2"], BLOCK_ARM), (p["seat"], p["a3"], BLOCK_SHADE)):
        across = axis.cross(side).normalized()
        for i in (-1, 1):
            for j in (-1, 1):
                geo.vert(bm, origin + side * BLOCK_SIDE * i + across * half * j)
    rise = side.cross(p["a2"]).normalized()  # square to the upper arm, in its plane
    rise = rise if rise.y > 0 else -rise
    for j in (-1, 1):  # the arm's top line carried on, so the block's outer corner is blunt
        geo.vert(bm, p["p2"] + p["a2"] * BLOCK_OVER + rise * BLOCK_ARM + side * BLOCK_SIDE * j)
    bmesh.ops.convex_hull(bm, input=bm.verts)
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(0.5), verts=bm.verts, edges=bm.edges)
    return geo.finished(bm)


def cable_path():
    """From the base's back, along the desk, over its back edge, down to the floor (lamp frame)."""
    r, edge, floor = CABLE_RADIUS, -TOP_D / 2 - LAMP_AT[2], -DESK_H
    pts = [V(0, r, -BASE_DIAMETER / 2)]
    z0, n = pts[0].z, math.ceil((pts[0].z - edge) / (4 * MM))
    pts = [V(CABLE_ASIDE * (3 * u * u - 2 * u ** 3), r, z0 + (edge - z0) * u)
           for u in (i / n for i in range(n + 1))]
    pts += [V(CABLE_ASIDE, r - BEND + BEND * math.cos(a), edge - BEND * math.sin(a))
            for a in [math.pi / 2 * k / 8 for k in range(1, 9)]]
    last = pts[-1]
    n = math.ceil((last.y - floor) / (40 * MM))
    pts += [V(CABLE_ASIDE, last.y + (floor - last.y) * i / n, last.z) for i in range(1, n + 1)]
    return pts


def build_lamp(m):
    root = build.piece("Lamp")
    P, p = geo.props, pose()

    def add(name, bm, mat, pr):
        return build.mesh_obj(name, geo.unwrap(bm, name), m[mat], root, props=pr)

    add("base", geo.lathe_axis(base_profile(), V(0, 0, 0), V(0, 1, 0), 72), "LampIron",
        P("l01", "lathe"))
    up, bis = V(0, 1, 0), (p["a1"] + p["a2"]).normalized()
    add("arm_lower", geo.mitred_tube(p["p0"], p["p1"], ARM_RADIUS, (p["p0"], up), (p["p1"], bis), 18),
        "LampPaint", P("l02", "extrude", "base"))
    add("arm_upper", geo.mitred_tube(p["p1"], p["p2"], ARM_RADIUS, (p["p1"], bis),
                                     (p["p2"], p["a2"]), 18), "LampPaint",
        P("l03", "extrude", "arm_lower"))
    add("joint", block_bm(p), "LampPaint", P("l04", "extrude", "arm_upper"))
    prof, inside = shade_profile()
    shade = add("shade", geo.lathe_axis(prof, p["seat"], p["a3"], 72, inside), "LampPaint",
                P("l05", "lathe", "joint"))
    shade.data.materials.append(m["ShadeInside"])

    # the socket: a stem from the shade's ceiling, then the socket shell
    br = BULB_DIAMETER / 2
    tip = p["bulb_t"] + br
    mouth = tip - BULB_LENGTH + SCREW_IN
    socket = [(0, CEILING), (STEM_R, CEILING), (STEM_R, mouth - SOCKET_H), (SOCKET_R, mouth - SOCKET_H),
              (SOCKET_R, mouth), (0, mouth)]
    if mouth - SOCKET_H <= CEILING:
        raise ValueError(f"the socket does not fit under the ceiling: {mouth - SOCKET_H:.4f}")
    add("socket", geo.lathe_axis(socket, p["seat"], p["a3"], 32), "SocketBlack",
        P("l06", "lathe", "shade"))

    # the bulb: its object's origin is the globe's centre, where the page puts its light
    a0 = math.degrees(math.asin(BULB_NECK / br))
    n = 14
    globe = [(br * math.sin(math.radians(a)), -br * math.cos(math.radians(a)))
             for a in [a0 + (180 - a0) * k / n for k in range(n + 1)]]
    globe[-1] = (0.0, br)
    foot = mouth - p["bulb_t"]
    if foot >= globe[0][1]:
        raise ValueError("the socket mouth is inside the globe")
    bulb = add("bulb", geo.lathe_axis([(0, foot), (BULB_NECK, foot), *globe], V(0, 0, 0), p["a3"], 32),
               "BulbGlass", P("l07", "lathe", "socket"))
    bulb.location = build.B(*p["bulb"])

    add("cable", geo.cable_bm(cable_path(), CABLE_RADIUS, 12), "Cord", P("l08", "cable", "base"))
    return root, p


def lamp_rows():
    sheet = f"Anglepoise Type 75 Mini technical sheet (US - V2), {LAMP_URL}, through model-kit bar 05-lamp"
    return [
        Listed("l01", "Cone-shaped cast iron base, 170.2 mm across", f"{sheet}: base diameter 6.7 in. "
               "The height, rim and top flat are bar 05's choices. min_thickness is the height.",
               BASE_HEIGHT, None),
        Listed("l02", "Lower arm, leaning back", f"{sheet}: aluminum arms. Diameter and length are "
               "bar 05's choices; the lean is this pose's. A pivot holds it, so bonded. "
               "min_thickness is the diameter.", 2 * ARM_RADIUS, None, held="bonded"),
        Listed("l03", "Upper arm, reaching toward the viewer", f"{sheet}: aluminum arms. As the "
               "lower arm. min_thickness is the diameter.", 2 * ARM_RADIUS, None, held="bonded"),
        Listed("l04", "Joint block between the upper arm and the shade", "A modelling choice: the "
               "sheet gives no joint. A friction pivot holds it, so bonded. min_thickness is its "
               "smaller face.", 2 * BLOCK_ARM, None, held="bonded"),
        Listed("l05", "Bell shade with a neck, black outside and off-white inside", f"{sheet}: shade "
               "5.1 in across, 5.9 in tall. The profile, neck and 1 mm wall are bar 05's choices; "
               "the inside colour is a choice. The joint holds it, so bonded. min_thickness is the "
               "wall.", SHADE_WALL, None, held="bonded"),
        Listed("l06", "Lamp socket on a stem from the shade's ceiling", "A modelling choice: 32 mm "
               "across, 49 mm long, on a 16 mm stem. Screwed to the shade, so bonded. min_thickness "
               "is the stem.", 2 * STEM_R, None, held="bonded"),
        Listed("l07", "Globe bulb, G16.5 medium base, 50 mm across", "Satco 5.5 W G16.5 E26, 1.97 in "
               f"wide and 3.11 in long, {BULB_URL}. The neck and the 24 mm of screw base out of sight "
               "in the socket are modelling choices; the screw base is not modelled. Its place on "
               "the shade's axis is solved so the rim hides its upper half from the study camera. "
               "Screwed in, so bonded. min_thickness is the neck.", 2 * BULB_NECK, None,
               held="bonded"),
        Listed("l08", "Cable, off the back edge of the desk to the floor", f"{sheet}: cable length "
               "70.9 in; the 5 mm diameter is bar 05's choice. The plug is not modelled: the cable "
               "ends on the floor behind the desk. Moulded into the base, so bonded. min_thickness "
               "is the diameter.", 2 * CABLE_RADIUS, None, held="bonded"),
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
    desk = build_desk(m)
    lamp, p = build_lamp(m)
    lamp.location = build.B(*LAMP_AT)
    builder.register(desk, origin="on the floor (y 0), under the middle of the desk",
                     recipe=Recipe("assembly", "bars/02-letter/models/study_build.py: no model-kit "
                                   "bar covers a desk; built from the assembly rules"),
                     listed=desk_rows(), done="A wooden writing desk with four legs, an apron and one "
                     "drawer with a brass knob.", size_class="piece", kind="desk", view=VIEW_DESK)
    builder.register(lamp, origin="centre of the base underside, on the desk",
                     recipe=Recipe("assembly", "bars/02-letter/models/study_build.py, adapted from "
                                   f"model-kit bar 05-lamp ({LAMP_URL})"),
                     listed=lamp_rows(), done="An Anglepoise Type 75 Mini desk lamp, its shade tilted "
                     "down over the desk, the lower half of a globe bulb showing below the rim.",
                     size_class="prop", kind="lamp", hosts=["base"], view=VIEW_LAMP)
    # the letter lands straight below the bulb: that point of the desk is nearest the bulb and faces
    # it squarely, so a bulb lights it brightest
    land = Vector(LAMP_AT) + p["bulb"]
    builder.mount(desk, "letter_land", kind="rest", point=(land.x, DESK_H, land.z), axis=(0, 1, 0),
                  takes="paper", part="top")
    names = ["Desk", "Lamp"]
    pack = builder.finish(names)
    export_pieces(pack, scene, pieces=names)
    still = (0.0, 0.0, 0.0, 1.0)
    layout = Layout(name=LAYOUT, frame="gltf", stands={}, placements={
        "desk": LayoutPlacement("desk", PACK, "Desk", (0.0, 0.0, 0.0), still),
        "lamp": LayoutPlacement("lamp", PACK, "Lamp", LAMP_AT, still, rests_on="desk")})
    (scene / "layouts").mkdir(parents=True, exist_ok=True)
    write_layout(layout, scene / "layouts" / f"{LAYOUT}.json")
    runner.done()


main()
