"""Build the `lane_ground` pack in Blender: the ground and walls the take's camera sees at 19 to 21 s.

    blender --background --python lane_ground_build.py -- <out folder> <scene folder> <style.json>

One piece, `LaneGround`: the end wall across the lane (its ashlar plane, a plinth course, a coping of
separate stones), the culvert's mouth (an arch ring of 33 cut voussoirs with a keystone standing proud)
and the first stretch of its barrel (three rings of stones, joints staggered), the benching inside the
barrel, the stone channel (a bed, one course of large stones each side and a lip stone on it), the kerbs
on both sides, the road slab (setts, with a camber), one row of real setts along the road-side kerb, and
the pavement slab (flags).

Units. Every length below is in metres (lane/SIZES.md says where each comes from). The build turns a
point into town units once, by the style's units_per_metre (0.2364687, the 2.0 m door): `finish_bm`
scales each part after its texture coordinates are made in metres. Frame: glTF axes; x 0 the channel's
middle (town x -2.6), y 0 the pavement's level (town y -8.82), z 0 the end wall's face (town z -34), +z
toward the camera. The layout places the piece at that town point, so it sits where the code lane is.

Every stone that a mason lays one by one is its own part, with rounded arrises (a bevel whose facets are
counted for the nearest eye, 1.7 m) and real joints. Sizes vary by millimetres from one fixed seed.
"""

import math
import random
import sys
from pathlib import Path

# As the first room's builds: Blender's own numpy must be found first.
sys.path.sort(key=lambda p: p.rstrip("/").endswith("site-packages") and "Blender" not in p)
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

import bmesh  # noqa: E402
from mathutils import Vector  # noqa: E402

import geo  # noqa: E402

from model_kit.blender import build, runner  # noqa: E402
from model_kit.blender.export import export_pieces  # noqa: E402
from model_kit.core.manifest import Layout, LayoutPlacement, Listed, Recipe, View  # noqa: E402
from model_kit.core.units import load_style  # noqa: E402
from model_kit.core.writer import write_layout  # noqa: E402

PACK, LAYOUT, PIECE = "lane_ground", "lane", "LaneGround"
U = 0.2364687  # town units per metre (lane/SIZES.md); main() checks it against the style
TOWN = (-2.6, -8.82, -34.0)  # the piece's origin in the town: (LANE_X, STREET_LEVEL, END_Z)
SEED = 2026

ROLES = {  # linear base colour, roughness. The page maps each slot to a paint-kit picture set.
    "Ashlar": ((0.33, 0.27, 0.20), 0.85),   # the end wall's plane: coursed sandstone
    "Dressed": ((0.36, 0.30, 0.22), 0.8),   # one cut sandstone block (plinth, coping, arch, barrel, channel)
    "Granite": ((0.20, 0.20, 0.21), 0.7),   # one whinstone or granite kerb or sett
    "Setts": ((0.17, 0.17, 0.18), 0.75),    # the road slab: a field of setts
    "Flags": ((0.30, 0.27, 0.23), 0.8),     # the pavement slab and the channel bed: sandstone flags
}

# --- the eye, and how fine a curve must be ------------------------------------------------------
NEAREST = 1.7  # m: the 21 s eye, 0.84 m over the pavement's level, 1.48 m beside the right kerb's edge
FARTHEST = 31.5  # m: the 19 s eye to the coping's far left corner, 31.2 m
LIMIT = NEAREST * math.tan(math.radians(1 / 60))  # the gap the eye resolves there, 0.49 mm

# --- the lane's plan (lane/SIZES.md, measured from the code) ------------------------------------
CH = 1.480            # half the channel: its walls' faces
WATER = -0.338        # the water's level (the page draws it)
BED = -0.634          # the channel bed's top
FOUND = -0.76         # the channel's foundation level: under the bed and the channel walls
ROAD_Y = -0.169       # the setts' level at the road's edges
ROAD_X0 = -7.823      # the road's far edge (LANE_PLAN.road)
PAVE_X1 = 4.652       # the pavement's far edge (LANE_PLAN.houseBack)
LENGTH = 24.0         # m from the wall toward the camera: the 19 s frame's foot is at 22.9 m

WALL_X = (-9.515, 5.497)
WALL_Y = (-1.607, 5.709)
WALL_DEEP = 2.537
COPE = dict(x=WALL_X, y=(5.709, 6.090), z=(-0.65, 0.254))

CY = 1.480            # the culvert's centre over the pavement
R_IN = 2.326          # PIPE_R: the bore of the arch and the barrel, so the code pipe carries on from it
RING = 0.55           # the arch ring's and the barrel's depth (span 4.65 / 0.55 = 8.5)
R_OUT = R_IN + RING
N_STONES = 33         # voussoirs round the ring, and stones in each barrel ring
STEPS = 6             # facets of one stone's arc: 198 round, 1.82 degrees: a facet's gap to the circle at the
#                       extrados is 0.36 mm, under the eye's 0.49 at 1.7 m; at 11 a stone the gate read it as finer
#                       than the eye (merging two facets left 0.43 mm)
GRID = N_STONES * STEPS
ARCH_DEEP = 0.6       # the voussoirs' depth into the wall
KEY_PROUD = 0.06
BARREL_RINGS = 3

JOINT = 0.008         # a mortar joint in the wall
GAP = 0.005           # a laid joint between paving stones
LIP_Y = (-0.45, -0.30)
LIP_OVER = 0.025      # the lip stands over the channel this much
CH_OUT = 1.880        # the outer face of the channel walls and lips
KERB_W = 0.20
KERB_IN = CH - LIP_OVER       # the kerb's face over the channel: flush with the lip's face
KERB_TOP_L = ROAD_Y + 0.025   # the road-side kerb stands 25 mm over the setts
SETT_W = 0.14
CAMBER = 0.05
PAVE_FALL = 1 / 80
PAVE_T = 0.15
ROAD_BOTTOM = -0.40
PLINTH_H, PLINTH_PROUD = 0.45, 0.06
PLINTH_L = (-7.25, -2.72)     # from house 135's corner to just short of the arch ring
PLINTH_R = (2.72, 4.258)      # from the arch ring to house 137's face

SEG_SHARE = 2.0  # the gate's detail check read the first count as finer than the eye ("halve the segments")
DOWN, UP, BACK, OUT_L, OUT_R = (0, -1, 0), (0, 1, 0), (0, 0, -1), (-1, 0, 0), (1, 0, 0)
DRIP = 0.012          # a stone's underside steps up this much where it stands over air (a coping's or a lip's)
CLEAR = 0.03          # an upper stone's joint keeps this far from a joint of the course under it


# --- building blocks -----------------------------------------------------------------------------


def vert(bm, p):
    return bm.verts.new(build.B(*p))


def segs(radius, angle_deg=90.0):
    """The fewest facets for a round of `radius` turning `angle_deg`, so the gap between two facets and
    their curve (r (1 - cos phi), the kit's merged-chord gap for equal facets) is under the eye's LIMIT."""
    phi = math.degrees(math.acos(1 - LIMIT / radius))
    return max(1, math.ceil(angle_deg / phi / SEG_SHARE))


def sweep(sections):
    """A closed solid through `sections`, each a closed loop of glTF points with the same count."""
    bm = bmesh.new()
    rings = [[vert(bm, p) for p in s] for s in sections]
    n = len(sections[0])
    for lo, hi in zip(rings, rings[1:]):
        for k in range(n):
            bm.faces.new((lo[k], lo[(k + 1) % n], hi[(k + 1) % n], hi[k]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-7)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def prism_z(loop, z0, z1):
    """`loop` [(x, y)] swept along z from z0 to z1."""
    return sweep([[(x, y, z0) for x, y in loop], [(x, y, z1) for x, y in loop]])


def prism_x(loop, x0, x1):
    """`loop` [(y, z)] swept along x."""
    return sweep([[(x0, y, z) for y, z in loop], [(x1, y, z) for y, z in loop]])


def blk(x0, x1, y0, y1, z0, z1):
    return prism_z([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], z0, z1)


def round_arrises(bm, radius, skip=(), ends=()):
    """Round every sharp edge (over 40 degrees) by `radius`, but not the edges of faces turned toward a
    direction in `skip` (glTF), the faces that lie on another stone or in the ground."""
    bm.normal_update()
    skip_b = [Vector(build.B(*d)) for d in skip]

    def hidden(f):
        if any(f.normal.dot(d) > 0.9 for d in skip_b):
            return True
        c = f.calc_center_median()  # an end face of a course at a z in `ends` (against the wall, or cut off)
        return abs(f.normal.y) > 0.9 and any(abs(-c.y - z) < 1e-6 for z in ends)

    edges, angle = [], 0.0
    for e in bm.edges:
        if len(e.link_faces) != 2:
            continue
        a, b = e.link_faces
        turn = math.degrees(a.normal.angle(b.normal))
        if turn > 40 and not hidden(a) and not hidden(b):
            edges.append(e)
            angle = max(angle, turn)
    if edges:
        bmesh.ops.bevel(bm, geom=edges, offset=radius, offset_type="OFFSET", segments=segs(radius, angle),
                        profile=0.5, affect="EDGES", clamp_overlap=True)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def finish_bm(bm, name):
    """Texture coordinates in metres (geo.unwrap), then the part into town units."""
    big = [f for f in bm.faces if len(f.verts) > 4]  # end caps: split them without slivers
    if big:
        bmesh.ops.triangulate(bm, faces=big, quad_method="BEAUTY", ngon_method="BEAUTY")
    geo.unwrap(bm, name)
    bmesh.ops.scale(bm, vec=(U, U, U), verts=bm.verts)
    return bm


def runs(rng, a, b, lo, hi, gap):
    """Stones laid from a to b, each lo to hi long, with `gap` joints; the last one takes what is left."""
    out, s = [], a
    while b - s > hi + lo:
        n = round(rng.uniform(lo, hi), 3)
        out.append((s, s + n))
        s += n + gap
    if b - s > hi:  # split the rest in two
        m = round((s + b - gap) / 2, 3)
        out += [(s, m), (m + gap, b)]
    else:
        out.append((s, b))
    return out


def jitter(rng, mm):
    return rng.uniform(-mm, mm) / 1000


# --- the culvert's ring: one grid of angles that every arc shares, so the facets meet ------------


def grid_angle(i):
    return math.radians(90 + 360 * i / GRID - 180 / N_STONES)  # stone 0 is centred on the crown


def on_chord(r, t):
    """The point on the ring's facet polygon of radius r at grid parameter t (a float)."""
    i = math.floor(t)
    f = t - i
    a, b = grid_angle(i), grid_angle(i + 1)
    pa = (r * math.cos(a), CY + r * math.sin(a))
    pb = (r * math.cos(b), CY + r * math.sin(b))
    return (pa[0] + (pb[0] - pa[0]) * f, pa[1] + (pb[1] - pa[1]) * f)


def sector(i0, r0, r1, gap):
    """The section of one stone of the ring: grid steps i0 to i0 + STEPS, a joint `gap` wide each side."""
    def arc(r):
        d = gap / 2 / (r * math.radians(360 / GRID))  # the half joint in grid steps at this radius
        ts = [i0 + d] + list(range(i0 + 1, i0 + STEPS)) + [i0 + STEPS - d]
        return [on_chord(r, t) for t in ts]
    return arc(r0) + list(reversed(arc(r1)))


# --- the parts -----------------------------------------------------------------------------------


def build_ground(m):
    root = build.piece(PIECE)
    root.location = build.B(*TOWN)  # the piece stands where the layout places it (export-hygiene, root-offset)
    P = geo.props
    rng = random.Random(SEED)
    names = {}

    def add(name, bm, mat, p):
        build.mesh_obj(name, finish_bm(bm, name), m[mat], root, props=p)
        names.setdefault(p["listed"], []).append(name)

    # the end wall's body: its plane, with the ring's round hole through it (r R_OUT). Front and back are
    # quads from the hole out to the rectangle, along rays from the culvert's centre.
    x0, x1 = WALL_X
    y0, y1 = WALL_Y
    corners = [(x1, y1), (x0, y1), (x0, y0), (x1, y0)]
    ang = sorted({*(grid_angle(i) % (2 * math.pi) for i in range(GRID)),
                  *(math.atan2(y - CY, x) % (2 * math.pi) for x, y in corners)})

    def to_rect(a):
        c, s = math.cos(a), math.sin(a)
        k = min((x1 if c > 0 else x0) / c if abs(c) > 1e-12 else 1e9,
                ((y1 if s > 0 else y0) - CY) / s if abs(s) > 1e-12 else 1e9)
        return (k * c, CY + k * s)

    grid_set = {round(grid_angle(i) % (2 * math.pi), 9) for i in range(GRID)}

    def to_hole(a):  # on the facet polygon of radius R_OUT (corner rays fall between grid angles)
        t = ((a - grid_angle(0)) % (2 * math.pi)) / math.radians(360 / GRID)
        if round(a, 9) in grid_set:
            t = round(t)
        return on_chord(R_OUT, t)

    bm = bmesh.new()
    rect = {z: [vert(bm, (*to_rect(a), z)) for a in ang] for z in (0.0, -WALL_DEEP)}
    hole = {z: [vert(bm, (*to_hole(a), z)) for a in ang] for z in (0.0, -WALL_DEEP)}
    n = len(ang)
    for k in range(n):
        j = (k + 1) % n
        bm.faces.new((hole[0.0][k], rect[0.0][k], rect[0.0][j], hole[0.0][j]))
        bm.faces.new((hole[-WALL_DEEP][j], rect[-WALL_DEEP][j], rect[-WALL_DEEP][k], hole[-WALL_DEEP][k]))
        bm.faces.new((rect[0.0][k], rect[-WALL_DEEP][k], rect[-WALL_DEEP][j], rect[0.0][j]))
        bm.faces.new((hole[0.0][j], hole[-WALL_DEEP][j], hole[-WALL_DEEP][k], hole[0.0][k]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-7)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    add("base_wall", bm, "Ashlar", P("g01", "extrude"))

    # the coping: separate stones on the wall's top, standing proud of its face
    # Its bed lies on the wall to the wall's face; the overhang's soffit steps up DRIP and has a drip groove
    # (a throat) near its front, so rain drops off it and does not run down the wall.
    y0c = COPE["y"][0]
    zb, zf = COPE["z"]
    for k, (a, b) in enumerate(runs(rng, *COPE["x"], 0.8, 1.2, JOINT)):
        top = COPE["y"][1] + jitter(rng, 3)
        loop = [(y0c, zb), (y0c, 0.0), (y0c + DRIP, 0.0), (y0c + DRIP, zf - 0.06), (y0c + 2 * DRIP, zf - 0.06),
                (y0c + 2 * DRIP, zf - 0.045), (y0c + DRIP, zf - 0.045), (y0c + DRIP, zf), (top, zf), (top, zb)]
        add(f"coping_{k + 1:02d}", round_arrises(prism_x(loop, a, b), 0.025, skip=(BACK, DOWN)),
            "Dressed", P("g02", "extrude", "base_wall"))

    # the arch ring: 33 voussoirs, the keystone (stone 0, at the crown) standing proud
    for k in range(N_STONES):
        loop = sector(k * STEPS, R_IN, R_OUT, JOINT)
        front = KEY_PROUD if k == 0 else 0.0
        bm = round_arrises(prism_z(loop, -ARCH_DEEP, front), 0.012, skip=(BACK,))
        add("keystone" if k == 0 else f"voussoir_{k:02d}", bm, "Dressed", P("g03", "extrude", "base_wall"))

    # the barrel behind the ring: rings of stones, every other ring turned half a stone
    zs = [-ARCH_DEEP - JOINT]
    ring_l = (WALL_DEEP - ARCH_DEEP - JOINT * BARREL_RINGS) / BARREL_RINGS
    barrel = []
    for r in range(BARREL_RINGS):
        za, zb = zs[-1], zs[-1] - ring_l
        zb = -WALL_DEEP if r == BARREL_RINGS - 1 else zb
        shift = STEPS // 2 if r % 2 == 0 else 0
        for k in range(N_STONES):
            name = f"barrel_{r + 1}_{k + 1:02d}"
            bm = round_arrises(prism_z(sector(k * STEPS + shift, R_IN, R_OUT, JOINT), zb, za), 0.01,
                               skip=(BACK, (0, 0, 1)))
            add(name, bm, "Dressed", P("g04", "extrude", "base_wall"))
            barrel.append((name, k * STEPS + shift))
        zs.append(zb - JOINT)

    # the benching: the channel's two sides carried into the barrel, from the channel's wall face to the
    # bore, level with the kerbs' tops
    def bench(side, top):
        xc = math.sqrt(R_IN ** 2 - (top - CY) ** 2)
        yc = CY - math.sqrt(R_IN ** 2 - CH ** 2)
        a_top, a_low = math.atan2(top - CY, xc), math.atan2(yc - CY, CH)
        half = math.radians(180 / GRID)  # no facet under half a step at either end (a short facet reads as too fine)
        inner = [i for i in range(GRID) if a_low + half < (grid_angle(i) + math.pi) % (2 * math.pi) - math.pi < a_top - half]
        arc = [on_chord(R_IN, i) for i in sorted(inner, key=lambda i: -((grid_angle(i) + math.pi) % (2 * math.pi)))]
        loop = [(CH, top), (xc, top), *arc, (CH, yc)]
        if side < 0:
            loop = [(-x, y) for x, y in reversed(loop)]
        return loop, a_low, a_top

    for side, top in ((-1, KERB_TOP_L), (1, 0.0)):
        loop, a_low, a_top = bench(side, top)
        # the stones whose soffit the benching's arc lies on: angles on a turn from 0 to 2 pi
        tau = 2 * math.pi
        arc_lo, arc_hi = sorted(((a if side > 0 else math.pi - a) % tau) for a in (a_low, a_top))
        step = math.radians(360 / GRID)
        stones = [(n, i0) for n, i0 in barrel] + [("keystone" if k == 0 else f"voussoir_{k:02d}", k * STEPS)
                                                  for k in range(N_STONES)]
        touch = []
        for name, i0 in stones:
            lo = grid_angle(i0) % tau
            hi = lo + STEPS * step
            for off in (-tau, 0.0, tau):
                if min(hi + off, arc_hi) - max(lo + off, arc_lo) > 0.2 * step:
                    touch.append(name)
                    break
        hold = {"rests_on": touch} if len(touch) > 1 else {}
        add(f"bench_{'left' if side < 0 else 'right'}", prism_z(loop, -WALL_DEEP + 0.01, 0.0), "Dressed",
            P("g05", "extrude", touch[0] if len(touch) == 1 else None, **hold))

    # the channel: its bed, one course of large stones each side, and a lip stone on them
    add("channel_bed", blk(-CH, CH, FOUND, BED, 0.0, LENGTH), "Flags", P("c01", "box"))
    walls = {}
    for side in (-1, 1):
        xa, xb = sorted((side * CH, side * CH_OUT))
        out = OUT_R if side > 0 else OUT_L
        tag = "left" if side < 0 else "right"
        walls[side] = []
        for k, (a, b) in enumerate(runs(rng, 0.0, LENGTH, 0.9, 1.4, JOINT)):
            name = f"chwall_{tag}_{k + 1:02d}"
            add(name, round_arrises(blk(xa, xb, FOUND, LIP_Y[0], a, b), 0.015, skip=(DOWN, UP, out),
                                    ends=(0.0, LENGTH)), "Dressed", P("c02", "box"))
            walls[side].append((name, a, b))

    def clear_of(stones, lower):
        """Move an upper course's joints at least CLEAR off the joints of the course under it."""
        joints = [(e + s) / 2 for (_, _, e), (_, s, _) in zip(lower, lower[1:])]
        out = [list(st) for st in stones]
        for i in range(len(out) - 1):
            mid = (out[i][1] + out[i + 1][0]) / 2
            near = [j for j in joints if abs(mid - j) < CLEAR]
            if near:
                j = near[0]
                to = j + CLEAR if mid >= j else j - CLEAR
                out[i][1] += to - mid
                out[i + 1][0] += to - mid
        return [tuple(round(v, 4) for v in st) for st in out]

    def under(stones, a, b):
        """The stones of a course under a stone laid from a to b."""
        return [n for n, s, e in stones if min(b, e) - max(a, s) > 0.01]

    def held(row, shape, stones, a, b):
        hosts = under(stones, a, b)
        return P(row, shape, hosts[0]) if len(hosts) == 1 else P(row, shape, rests_on=hosts)

    lips = {}
    for side in (-1, 1):
        xa, xb = sorted((side * (CH - LIP_OVER), side * CH_OUT))
        out = OUT_R if side > 0 else OUT_L
        tag = "left" if side < 0 else "right"
        lips[side] = []
        y0l, y1l = LIP_Y
        loop = [(CH_OUT, y0l), (CH, y0l), (CH, y0l + DRIP), (CH - LIP_OVER, y0l + DRIP), (CH - LIP_OVER, y1l),
                (CH_OUT, y1l)]
        if side < 0:
            loop = [(-x, y) for x, y in reversed(loop)]
        for k, (a, b) in enumerate(clear_of(runs(rng, 0.0, LENGTH, 0.9, 1.3, JOINT), walls[side])):
            name = f"lip_{tag}_{k + 1:02d}"
            # its top's arrises stay square: the kerb stands flush on its face, so the joint is one line, not a round ledge
            add(name, round_arrises(prism_z(loop, a, b), 0.015, skip=(DOWN, out, UP), ends=(0.0, LENGTH)), "Dressed",
                held("c03", "extrude", walls[side], a, b))
            lips[side].append((name, a, b))

    # the kerbs: on edge on the pavement's side, laid flat on the road's side. Old kerbs are not a run of
    # one part: each is its own length (a cut stone, a replacement, a long original), has settled on its
    # own (its top falls a few mm from one end to the other), stands a few mm in or out of line, is worn
    # round by its own amount, and some have lost a corner of the arris over the water. The face over the
    # channel stands flush with the lip's face (KERB_IN), so no ledge of lip catches the sky in a line.
    for side in (-1, 1):
        xa, xb = sorted((side * KERB_IN, side * (KERB_IN + KERB_W)))
        out = OUT_R if side > 0 else OUT_L
        tag = "left" if side < 0 else "right"
        top0 = 0.0 if side > 0 else KERB_TOP_L
        for k, (a, b) in enumerate(clear_of(runs(rng, 0.0, LENGTH, 0.45, 1.05, GAP), lips[side])):
            dx = side * rng.uniform(0.0, 0.0004)  # flush with the lip's face (the gate allows no overhang over 0.49 mm)
            ta, tb = top0 + jitter(rng, 5), top0 + jitter(rng, 5)  # settled: each end on its own
            bm = blk(xa + dx, xb + dx, LIP_Y[1], top0, a, b)
            for v in bm.verts:  # glTF z is -Blender y (build.B)
                if abs(v.co.z - top0) < 1e-6:
                    t = (-v.co.y - a) / (b - a)
                    v.co.z = ta + (tb - ta) * t
            if rng.random() < 0.45:  # a lost corner on the arris over the water, at one end or the other
                inner = side * KERB_IN + dx
                z_end = a if rng.random() < 0.5 else b
                corner = [v for v in bm.verts if abs(v.co.x - inner) < 1e-6 and abs(-v.co.y - z_end) < 1e-6
                          and v.co.z > LIP_Y[1] + 0.01]
                bmesh.ops.bevel(bm, geom=corner, offset=rng.uniform(0.025, 0.05), offset_type="OFFSET",
                                segments=1, affect="VERTICES", clamp_overlap=True)
                bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            bm = round_arrises(bm, rng.uniform(0.012, 0.03), skip=(DOWN, out))
            bmesh.ops.dissolve_degenerate(bm, dist=2e-4, edges=bm.edges)  # the chip's bevel meets the arris's in slivers
            add(f"kerb_{tag}_{k + 1:02d}", bm, "Granite", held("k01", "box", lips[side], a, b))

    # the road: one slab of setts with a parabolic camber, from its far edge to the outer face of the
    # channel's lip; then one row of real setts along the kerb, laid on the lip
    xr1 = -CH_OUT
    xm, hw = (ROAD_X0 + xr1) / 2, (xr1 - ROAD_X0) / 2
    k_road = 2 * CAMBER / hw ** 2  # curvature of the crown
    n_road = max(2, math.ceil((xr1 - ROAD_X0) / math.sqrt(8 * LIMIT / k_road)))  # facets under the eye's gap
    xs_road = [ROAD_X0 + (xr1 - ROAD_X0) * i / n_road for i in range(n_road + 1)]

    def road_y(x):
        return ROAD_Y + CAMBER * (1 - ((x - xm) / hw) ** 2)

    def road_top(x):  # on the slab's facets, not on the parabola
        i = min(max(0, math.floor((x - ROAD_X0) / (xr1 - ROAD_X0) * n_road)), n_road - 1)
        a, b = xs_road[i], xs_road[i + 1]
        return road_y(a) + (road_y(b) - road_y(a)) * (x - a) / (b - a)

    loop = [(ROAD_X0, ROAD_BOTTOM), (xr1, ROAD_BOTTOM)] + [(x, road_y(x)) for x in reversed(xs_road)]
    add("road_slab", prism_z(loop, 0.0, LENGTH), "Setts", P("r01", "extrude"))

    sx0, sx1 = xr1 + GAP, -(KERB_IN + KERB_W) - GAP
    for k, (a, b) in enumerate(clear_of(runs(rng, 0.0, LENGTH, 0.20, 0.25, GAP), lips[-1])):
        top = ROAD_Y + jitter(rng, 3)
        bm = round_arrises(blk(sx0, sx1, LIP_Y[1], top, a, b), 0.02, skip=(DOWN,))
        add(f"sett_{k + 1:03d}", bm, "Granite", held("r02", "box", lips[-1], a, b))

    # the pavement: one slab of flags from the kerb's back to the houses, rising 1 in 80
    px0 = KERB_IN + KERB_W + GAP
    add("pavement", prism_z([(px0, -PAVE_T), (PAVE_X1, -PAVE_T), (PAVE_X1, (PAVE_X1 - px0) * PAVE_FALL), (px0, 0.0)],
                            0.0, LENGTH), "Flags", P("p01", "extrude"))

    # the plinth course: stones set against the wall's foot, standing proud of its face. Their feet follow the
    # road's camber (on the slab's own facets) and the pavement's fall, a hairline (1 mm, a mortar bed) above.
    for side, (xa, xb), ground0 in ((-1, PLINTH_L, road_top), (1, PLINTH_R, lambda x: (x - px0) * PAVE_FALL)):
        def ground(x, g=ground0):
            return g(x) + 0.001
        top = max(ground(xa), ground(xb), *(ground(x) for x in xs_road if xa < x < xb)) + PLINTH_H
        for k, (a, b) in enumerate(runs(rng, xa, xb, 0.8, 1.3, JOINT)):
            feet = [a] + ([x for x in xs_road if a + 0.03 < x < b - 0.03] if side < 0 else []) + [b]
            loop = [(x, ground(x)) for x in feet] + [(b, top + jitter(rng, 3)), (a, top + jitter(rng, 3))]
            bm = round_arrises(prism_z(loop, 0.0, PLINTH_PROUD), 0.02, skip=(DOWN, BACK))
            add(f"plinth_{'left' if side < 0 else 'right'}_{k + 1:02d}", bm, "Dressed", P("g06", "extrude", "base_wall"))

    return root, names


def rows():
    c = "A modelling choice (lane/SIZES.md)."
    return [
        Listed("g01", "The end wall across the lane: a plane of coursed ashlar, with the culvert's round hole",
               "The code's wall (street.ts): 15.0 m wide, 5.7 m over the pavement, 2.54 m deep, at 0.2364687 units a "
               "metre. Its courses are the paint-kit ashlar picture. min_thickness is its depth.", WALL_DEEP, None),
        Listed("g02", "Coping: separate stones on the wall's top, standing 0.254 m proud",
               "The code's coping (0.381 m thick, 0.254 m proud); the 0.9 m depth and the 0.8 to 1.2 m lengths are a "
               "choice. Mortared, so bonded. min_thickness is its thickness.", 0.381, None, held="bonded"),
        Listed("g03", "The culvert's arch ring: 33 cut voussoirs and a keystone standing 60 mm proud",
               "Ring 0.55 m deep for a 4.65 m span (span over ring 8.5, under the APTI screening limit of about 20 for a "
               "semicircle); ring stones 0.44 m at the soffit, 0.6 m into the wall (Building Construction: 1 to 2 ft "
               "wide, 1 to 3 ft deep). Mortared into the wall, so bonded. min_thickness is the ring's depth.",
               RING, None, held="bonded"),
        Listed("g04", "The culvert's barrel: three rings of 33 stones behind the arch, joints staggered",
               f"{c} The bore is the code pipe's (PIPE_R, 2.326 m), so the code pipe carries on from it. Built into the "
               "wall's mass, so bonded. min_thickness is the ring's depth.", RING, None, held="bonded"),
        Listed("g05", "Benching: the channel's two sides carried into the barrel at the kerbs' level",
               f"{c} Laid on the barrel's stones and mortared, so bonded. min_thickness is the thin edge by the bore.",
               0.02, None, held="bonded"),
        Listed("g06", "Plinth course at the wall's foot, 0.45 m over the street, 60 mm proud",
               f"{c} Set against the wall's face in mortar, so bonded; their feet sit on a 1 mm bed over the road "
               "and the pavement, which are laid up to them. min_thickness is its projection.",
               PLINTH_PROUD, None, held="bonded"),
        Listed("c01", "The channel's bed under the water", f"{c} 0.126 m slab, under the water, never seen clearly. "
               "min_thickness is its thickness.", BED - FOUND, None),
        Listed("c02", "The channel's walls: one course of large stones each side",
               f"{c} 0.31 m high, 0.4 m deep, 0.9 to 1.4 m long. min_thickness is the course height.", 0.31, None),
        Listed("c03", "The channel's lip: a 150 mm stone on each wall, standing 25 mm over the water's edge",
               f"{c} min_thickness is its height.", 0.15, None),
        Listed("k01", "Kerbs: on edge (250 x 300 mm) on the pavement's side, laid flat (250 x 156 mm) on the road's",
               "Edinburgh detail 11002, natural stone road kerb 150 x 300 mm; stone kerbs are sold 300 x 150 x 600 to "
               "1200 mm (CED). 200 mm wide, its face flush with the lip's. Lengths 0.45 to 1.05 m; each settled on its own (top +-5 mm at each end), worn round 12 to 30 mm, and some with a lost corner over the water. Bedded on "
               "the lip in mortar, so bonded. min_thickness is the flat kerb's height.", 0.156, None, held="bonded"),
        Listed("r01", "The road: one slab whose setts are the paint-kit picture, with a 50 mm parabolic crown",
               f"{c} min_thickness is its thickness at the edge.", ROAD_Y - ROAD_BOTTOM, None),
        Listed("r02", "One row of real setts along the road-side kerb",
               "Granite setts are sold 100 to 200 mm on plan and 100 mm deep (CED, London Stone); 140 x 200 to 250 x "
               "131 mm here, the larger old size. Bedded on the lip, so bonded. min_thickness is the depth.",
               0.13, None, held="bonded"),
        Listed("p01", "The pavement: one slab whose flags are the paint-kit picture, rising 1 in 80 to the houses",
               f"{c} Flags are sold 600 to 900 mm, 63 mm thick (Aggregate Industries); the slab is 0.15 m with its bed. "
               "min_thickness is its thickness.", PAVE_T, None),
    ]


VIEW = View(NEAREST, "The take's camera at 19 to 21 s (bar 02 route.ts lateCamera): at 21 s the eye is 0.84 m over the "
            "pavement's level above the channel's middle, 1.48 m beside the right kerb's edge, so about 1.7 m from it.",
            hidden=("back", "bottom"),
            hidden_why="the camera stays in the lane in front of the wall and above the ground: the wall's back and "
                       "every underside are never seen",
            farthest_m=FARTHEST,
            farthest_why="from the 19 s eye to the coping's far left corner, 31.2 m (lane/SIZES.md)")


def main() -> None:
    out, scene, style_path = (Path(a) for a in runner.script_args())
    style = load_style(style_path)
    if abs(style.units_per_metre - U) > 1e-9:
        raise ValueError(f"this build turns metres into units at {U}: the style must say so")
    build.reset()
    m = geo.materials(ROLES)
    build.selftest_axes()
    builder = build.PackBuilder(PACK, U, out, None, crease_deg=style.crease_deg)
    root, names = build_ground(m)
    hosts = ["base_wall", "channel_bed", "road_slab", "pavement", *names["c02"]]
    builder.register(root, origin="the channel's middle (town x -2.6) at the pavement's level (town y -8.82) on the "
                     "end wall's face (town z -34); +z toward the camera",
                     recipe=Recipe("assembly", "bars/02-letter/models/lane/lane_ground_build.py: no model-kit bar "
                                   "covers a street; built from the assembly rules"),
                     listed=rows(), done="The lane's end in stone: a retaining wall with a plinth and a coping, a round "
                     "culvert with a voussoir arch and a barrel of stone rings, a stone channel with a lip, kerbs on both "
                     "sides, a cambered road of setts with one row of real setts, and a flagged pavement.",
                     size_class="piece", kind="street", view=VIEW, hosts=hosts)
    pack = builder.finish([PIECE])
    export_pieces(pack, scene, pieces=[PIECE])
    town = tuple(round(v, 6) for v in TOWN)
    layout = Layout(name=LAYOUT, frame="gltf", stands={}, placements={
        "ground": LayoutPlacement("ground", PACK, PIECE, town, (0.0, 0.0, 0.0, 1.0))})
    (scene / "layouts").mkdir(parents=True, exist_ok=True)
    write_layout(layout, scene / "layouts" / f"{LAYOUT}.json")
    runner.done()


main()
