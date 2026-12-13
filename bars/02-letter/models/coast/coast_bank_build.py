"""Build the `coast_bank` pack in Blender: the brook's two banks, the stone head the culvert comes out of, and the rubble
toe at the quay's foot.

    blender --background --python coast_bank_build.py -- <out folder> <scene folder> <style.json>

Four pieces, placed in the layout `coast` beside the `coast_cottage` pack's four (coast/SIZES.md section 6):

- `Outlet`: the head wall across the brook's top end, with its back exactly on the plane z -41 (OUTLET), so nothing of
  the coast stands behind it and the town's view through the pipe meets nothing. A random rubble body (the paint-kit
  Rubble picture) with a round bore clear to PIPE_R plus 0.05 units, an arch ring of 13 cut voussoirs round the bore,
  lime mortar filling every joint between them (so no light passes through the ring), and four coping stones with a
  drip under their overhang.
- `BankWest`, `BankEast`: eroded earth banks from the head wall to the brook's mouth. Each is two skins over the
  height field: the turf, which rolls over a soft, uneven brow (cut and overhanging in some stretches, draped down the
  slope in others), and the soil under it, which shows in the cut face and spills down to the water and under it. The
  waterline wanders. Roots hang from the overhangs, clods of soil lie where the face has slumped, and stones of many
  sizes lie at the toe and in the water, some only just showing. At the mouth each bank lowers into a shingle spit
  that slopes under the brook and the sea, strewn with pebbles.
- `QuayToe`: large rough stones bedded on the sea bed along the quay's sea face and its two ends, their tops 8
  to 18 cm over the still water, clear of the letter's way up the quay.

Every piece follows the land: the page draws the height field (scene/coast.ts ground(x, z), and under the look
kitcoast.ts shoreGround(x, z), which adds a wander at the beach) as a 0.5-unit grid of flat triangles. The build reads
both the function and that grid; a part that must show stands over the higher of the two, and a buried end lies under
the lower.

Units and frame: every length is in metres and turned into coast units once, by 2.3 a metre (coast/SIZES.md). The
piece frame's origin is coast (LANE_X, 0, OUTLET z) = (-2.6, 0, -41): the brook's middle line at the head wall's
back plane, at coast height 0 (so a piece's root sits on the sheet's floor). Local metres = (coast - origin) / 2.3.
Axes are the coast's own (glTF): +x east, +y up, +z inland (toward the town). Every size and wander comes from one
fixed seed.
"""

import math
import os
import random
import sys
import time
import zlib
from pathlib import Path

# As the first room's builds: Blender's own numpy must be found first.
sys.path.sort(key=lambda p: p.rstrip("/").endswith("site-packages") and "Blender" not in p)
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

import bmesh  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import geo  # noqa: E402

from model_kit.blender import build, runner  # noqa: E402
from model_kit.blender.export import export_pieces  # noqa: E402
from model_kit.core import edges as kedges  # noqa: E402
from model_kit.core.manifest import Layout, LayoutPlacement, Listed, Recipe, View  # noqa: E402
from model_kit.core.units import load_style  # noqa: E402
from model_kit.core.writer import write_layout  # noqa: E402

PACK, LAYOUT = "coast_bank", "coast"
U = 2.3                       # coast units a metre (coast/SIZES.md)
LANE_X, SEA_Y, PIPE_R = -2.6, -10.6, 0.55
OUTLET = (-2.6, -10.15, -41.0)
ORIGIN = (LANE_X, 0.0, OUTLET[2])
TOWN = (5.0, -10.25, -80.5)   # the coast_cottage pack's origin
SEED = 2029
CREASE = 35.0                 # style.json crease_deg
EASE = 0.0005                 # metres: a free side stands this far off its neighbour (crossings reads flush faces)

ROLES = {  # linear base colour, roughness. The page maps a slot to a paint-kit picture set or a plain colour.
    "Rubble": ((0.30, 0.27, 0.23), 0.9),       # the head wall's random rubble with lime joints
    "Stone": ((0.38, 0.33, 0.26), 0.85),       # dressed sandstone: voussoirs and copings
    "BrookStone": ((0.17, 0.16, 0.14), 0.55),  # water-worn cobbles and boulders, wet at the waterline (plain)
    "Soil": ((0.06, 0.045, 0.03), 0.95),       # the bank's soil: cut face, spill, spit, clods (plain)
    "Turf": ((0.10, 0.16, 0.05), 0.9),         # the turf over the brow (the page gives it the grass)
    "Root": ((0.22, 0.17, 0.11), 0.8),         # fine roots hanging from the overhangs (plain)
}

# --- the take's eyes: coast_cottage_build.py EYES (24.5 s to 38.83 s every quarter second), in that pack's frame;
# moved into this one
_COTTAGE_EYES = [
    (-3.3043, 0.0652, 17.5217), (-3.3043, 0.0485, 17.2615), (-3.3043, 0.0435, 17.0000), (-3.3052, 0.0507, 16.6856),
    (-3.3065, 0.0627, 16.3645), (-3.3068, 0.0760, 16.0133), (-3.3043, 0.0870, 15.6087), (-3.2991, 0.0957, 15.1630),
    (-3.2924, 0.1043, 14.7014), (-3.2848, 0.1125, 14.2196), (-3.2767, 0.1198, 13.7130), (-3.2685, 0.1259, 13.1775),
    (-3.2609, 0.1304, 12.6087), (-3.2521, 0.1330, 12.0028), (-3.2414, 0.1337, 11.3625), (-3.2307, 0.1332, 10.6932),
    (-3.2219, 0.1320, 10.0004), (-3.2168, 0.1309, 9.2892), (-3.2174, 0.1304, 8.5652), (-3.2264, 0.1296, 7.8058),
    (-3.2432, 0.1280, 7.0024), (-3.2646, 0.1270, 6.1808), (-3.2874, 0.1277, 5.3670), (-3.3089, 0.1314, 4.5854),
    (-3.3443, 0.1374, 3.8097), (-3.3837, 0.1460, 3.0479), (-3.4041, 0.1591, 2.3359), (-3.3818, 0.1783, 1.7094),
    (-3.2877, 0.2025, 1.1851), (-3.1506, 0.2303, 0.7254), (-3.0181, 0.2608, 0.2829), (-2.9376, 0.2930, -0.1896),
    (-2.9565, 0.3261, -0.7391), (-3.6190, 0.3643, -1.5559), (-4.0000, 0.4130, -2.5217), (-2.5435, 0.4973, -3.6114),
    (-1.0435, 0.5435, -4.3478), (-0.6780, 0.4976, -4.3967), (-0.5978, 0.4212, -4.2283), (-0.6318, 0.3407, -3.9565),
    (-0.6087, 0.2826, -3.6957), (-0.4929, 0.2559, -3.4545), (-0.3723, 0.2459, -3.1793), (-0.2612, 0.2434, -2.8906),
    (-0.1739, 0.2391, -2.6087), (-0.1179, 0.2337, -2.3257), (-0.0842, 0.2310, -2.0353), (-0.0628, 0.2269, -1.7599),
    (-0.0435, 0.2174, -1.5217), (-0.0256, 0.2004, -1.3368), (-0.0139, 0.1783, -1.1899), (-0.0061, 0.1540, -1.0567),
    (0.0000, 0.1304, -0.9130), (0.0029, 0.1070, -0.7538), (0.0017, 0.0830, -0.5906), (0.0001, 0.0606, -0.4247),
    (0.0000, 0.0417, -0.2578), (0.0000, 0.0279, -0.0815), (-0.0001, 0.0248, -0.0191),
]
_SHIFT = tuple((t - o) / U for t, o in zip(TOWN, ORIGIN))
EYES = [tuple(e + s for e, s in zip(eye, _SHIFT)) for eye in _COTTAGE_EYES]


# --- the land (scene/coast.ts ground(), and the grid the page draws it on) -----------------------------------------


def ground(x, z):
    """coast.ts ground(x, z), coast units."""
    off = abs(x - LANE_X)
    bank = min(max((off - 2.0) / 2.0, 0.0), 1.0)
    b = bank * bank * (3 - 2 * bank)
    h = -10.85 + b * (1.25 + 0.5 * math.sin(x * 0.21 + 1) * math.sin(z * 0.17) * min(off / 10, 1))
    shore = min(max((-70 - z) / 9, 0.0), 1.0)
    s = shore * shore * (3 - 2 * shore)
    return h + (-10.5 - 0.12 * max(-74 - z, 0) - h) * s


def land(x, z):
    """What the page draws under the look: kitcoast.ts shoreGround(x, z), ground() with the beach's wander (the same
    as ground() inland of z -70)."""
    shore = min(max((-70 - z) / 9, 0.0), 1.0)
    s = shore * shore * (3 - 2 * shore)
    return ground(x, z) + s * (0.11 * math.sin(x * 0.53 + 1.3) + 0.07 * math.sin(x * 1.37 + z * 0.4 + 0.2)
                               + 0.04 * math.sin(x * 3.1 - z * 1.1))


GX0, GZ0, GSTEP = LANE_X + 5 - 45, -76 - 35, 0.5  # coast.ts: PlaneGeometry(90, 70, 180, 140), rotated, translated


def drawn(x, z):
    """The height of the page's ground mesh at (x, z): land() at the grid's corners, flat in each triangle (three.js
    PlaneGeometry splits each cell along the corner (i, j+1) to (i+1, j))."""
    fx, fz = (x - GX0) / GSTEP, (z - GZ0) / GSTEP
    i, j = math.floor(fx), math.floor(fz)
    u, v = fx - i, fz - j

    def h(a, b):
        return land(GX0 + a * GSTEP, GZ0 + b * GSTEP)
    if u + v <= 1:
        return h(i, j) + u * (h(i + 1, j) - h(i, j)) + v * (h(i, j + 1) - h(i, j))
    return h(i + 1, j + 1) + (1 - u) * (h(i, j + 1) - h(i + 1, j + 1)) + (1 - v) * (h(i + 1, j) - h(i + 1, j + 1))


def g_lo(x, z):
    return min(land(x, z), drawn(x, z))


def g_hi(x, z):
    return max(land(x, z), drawn(x, z))


def M(x, y, z):
    """Coast units to the piece's local metres."""
    return ((x - ORIGIN[0]) / U, (y - ORIGIN[1]) / U, (z - ORIGIN[2]) / U)


# --- mesh helpers (as coast_cottage_build.py) ----------------------------------------------------------------------


def vert(bm, p):
    return bm.verts.new(build.B(*p))


def g_of(v):
    return Vector((v.x, v.z, -v.y))


def sweep(sections, cap=True):
    """A closed solid through `sections`, each a closed loop of glTF points with the same count."""
    bm = bmesh.new()
    rings = [[vert(bm, p) for p in s] for s in sections]
    n = len(sections[0])
    for lo, hi in zip(rings, rings[1:]):
        for k in range(n):
            bm.faces.new((lo[k], lo[(k + 1) % n], hi[(k + 1) % n], hi[k]))
    if cap:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-8)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def prism_y(loop_xz, y0, y1):
    return sweep([[(x, y0, z) for x, z in loop_xz], [(x, y1, z) for x, z in loop_xz]])


def segs(radius, limit, angle_deg=90.0, share=1.2):
    """The fewest facets for a round of `radius` turning `angle_deg` whose gap to its curve is under `limit`
    (coast_cottage_build.segs)."""
    phi = math.degrees(math.acos(max(-1.0, 1 - limit / radius)))
    return max(1, math.ceil(angle_deg / phi / share))


def round_arrises(bm, radius, limit, hidden=lambda n, c: False):
    """Round every sharp edge (over 40 degrees) by `radius`, but not the edges of a face `hidden(normal, centre)`
    calls hidden (glTF) (coast_cottage_build.round_arrises)."""
    bm.normal_update()
    hid = {f: hidden(g_of(f.normal), g_of(f.calc_center_median())) for f in bm.faces}
    edges, angle = [], 0.0
    for e in bm.edges:
        if len(e.link_faces) != 2:
            continue
        a, b = e.link_faces
        turn = math.degrees(a.normal.angle(b.normal))
        if turn > 40 and not hid[a] and not hid[b]:
            edges.append(e)
            angle = max(angle, turn)
    if edges:
        bmesh.ops.bevel(bm, geom=edges, offset=radius, offset_type="OFFSET", segments=segs(radius, limit, angle),
                        profile=0.5, affect="EDGES", clamp_overlap=True)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def clean(bm, sliver=3e-5):
    """Triangulate `bm` and take out its degenerate faces: merge coincident corners, then collapse the shortest
    edge of every face whose area is under `sliver` times its longest edge squared (fallen to a line; a rounded
    arris's strips are thin by design, so only a lumpy body takes a larger `sliver`)."""
    # the gate welds corners nearer than 1e-5 / 1.2458 of the piece's size (about 2.2e-4 coast units for a bank):
    # merge at 3e-4 coast units first, so no face of ours falls to a line in its weld
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=3e-4 / U)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=1e-7)
    for _ in range(8):
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3],
                              quad_method="BEAUTY", ngon_method="BEAUTY")
        bad = [f for f in bm.faces if f.calc_area() < sliver * max(e.calc_length() for e in f.edges) ** 2]
        if not bad:
            return
        edges = {min(f.edges, key=lambda e: e.calc_length()) for f in bad}
        bmesh.ops.collapse(bm, edges=list(edges), uvs=False)
        bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=1e-7)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_area() == 0.0], context="FACES_ONLY")
    print("CLEAN left", sum(1 for f in bm.faces if f.calc_area() < sliver * max(e.calc_length() for e in f.edges) ** 2),
          "slivers", flush=True)


def creases_clear(bm):
    """True when every edge of a stone turns well clear of the style's crease angle (35 deg): under 30 deg on its
    rounded body, over 42 deg round its cut rim, so no drawn line stops or flickers on it."""
    for e in bm.edges:
        if len(e.link_faces) != 2:
            return False
        t = math.degrees(e.calc_face_angle(-1.0))
        if t < 0:  # a face with no area
            return False
        rim = any(g_of(f.normal).y < -0.999 for f in e.link_faces)
        if (rim and t < 42) or (not rim and 30 <= t <= 42) or (not rim and t > 42):
            return False
    return True


def tris_of(bm):
    return np.array([[tuple(g_of(lp.vert.co)) for lp in t] for t in bm.calc_loop_triangles()], dtype=np.float64)


def detail_read(bm, limit):
    """The detail check's two numbers for one part, read with the kit's own edge functions (model_kit.core.edges):
    the worst smooth edge's gap over `limit`, the largest merged gap over `limit`, and whether halving would add a
    drawn line (its largest smooth turn doubled reaches the crease). Rule 1 wants the first under 1; rule 2 wants the
    second over 1 unless the third holds."""
    tris = tris_of(bm)
    e = kedges.interior_edges(tris, 1e-7)
    if not len(e):
        return 0.0, 0.0, True
    keep = kedges.smooth_edges(e, CREASE)
    if not keep.any():
        return 0.0, 0.0, True
    s = kedges.sagittas(tris, e)[keep]
    m = kedges.merged_gaps(tris, e)[keep]
    i = int(s.argmax())
    ends = e.points[e.v[keep][i]]
    mid = (ends[0] + ends[1]) / 2
    WORST[id(bm)] = (tuple(round(float(c), 3) for c in (mid[0] * U + ORIGIN[0], mid[1] * U, mid[2] * U + ORIGIN[2])),
                     round(float(e.turn_deg[keep][i]), 2), tuple(round(float(c), 3) for c in (ends[1] - ends[0])))
    return float(s.max() / limit), float(m.max() / limit), bool(2 * e.turn_deg[keep].max() >= CREASE)


WORST = {}
SHOWS = []  # buried surfaces found less than 0.01 units under the land


def detail_ok(read):
    s, m, doubled = read
    return s <= 0.95 and (m > 1.05 or doubled or s == 0.0)


def tri_distances(eye, tris):
    """The nearest and farthest distance from `eye` to the triangles `tris` (n x 3 x 3), exact
    (coast_cottage_build.tri_distances)."""
    p = np.asarray(eye, dtype=np.float64)
    a, b, c = tris[:, 0], tris[:, 1], tris[:, 2]
    ab, ac, ap = b - a, c - a, p - a

    def seg(q0, q1):
        d = q1 - q0
        dd = np.einsum("ij,ij->i", d, d)
        t = np.clip(np.einsum("ij,ij->i", p - q0, d) / np.where(dd > 0, dd, 1), 0, 1)
        return np.linalg.norm(p - (q0 + d * t[:, None]), axis=1)

    d00 = np.einsum("ij,ij->i", ab, ab)
    d01 = np.einsum("ij,ij->i", ab, ac)
    d11 = np.einsum("ij,ij->i", ac, ac)
    d20 = np.einsum("ij,ij->i", ap, ab)
    d21 = np.einsum("ij,ij->i", ap, ac)
    den = d00 * d11 - d01 * d01
    ok = den > 1e-18
    den = np.where(ok, den, 1)
    v = (d11 * d20 - d01 * d21) / den
    w = (d00 * d21 - d01 * d20) / den
    inside = ok & (v >= 0) & (w >= 0) & (v + w <= 1)
    n = np.cross(ab, ac)
    nn = np.linalg.norm(n, axis=1)
    plane = np.abs(np.einsum("ij,ij->i", ap, n)) / np.where(nn > 0, nn, 1)
    edge = np.minimum(np.minimum(seg(a, b), seg(b, c)), seg(c, a))
    d = np.where(inside, plane, edge)
    far = np.linalg.norm(tris - p, axis=2).max()
    return d.min(), far, int(d.argmin())


def unwrap_wall(bm, seed):
    """Texture coordinates in metres for a wall body: u level along each face, v up it (coast_cottage_build)."""
    layer = bm.loops.layers.uv.new("UVMap")
    n = zlib.crc32(seed.encode())
    du, dv = (n % 997) / 997 * 3, (n // 997 % 991) / 991 * 3
    for f in bm.faces:
        f.normal_update()
        g = g_of(f.normal)
        for loop in f.loops:
            p = g_of(loop.vert.co)
            if abs(g.y) > max(abs(g.x), abs(g.z)):
                uv = (p.x, p.z)
            elif abs(g.x) > abs(g.z):
                uv = (-p.z if g.x > 0 else p.z, p.y)
            else:
                uv = (p.x if g.z > 0 else -p.x, p.y)
            loop[layer].uv = (uv[0] + du, uv[1] + dv)
    return bm


def unwrap_round(bm, seed, centre):
    """Texture coordinates in metres for a stone: a projection from its centre onto the box round it, so the
    picture's grain runs over the dome without the seams a flat projection leaves on its sides."""
    layer = bm.loops.layers.uv.new("UVMap")
    n = zlib.crc32(seed.encode())
    du, dv = (n % 997) / 997 * 3, (n // 997 % 991) / 991 * 3
    c = Vector(centre)
    for f in bm.faces:
        f.normal_update()
        g = g_of(f.normal)
        axis = max(range(3), key=lambda i: abs(g[i]))
        a, b = [i for i in range(3) if i != axis]
        for loop in f.loops:
            p = g_of(loop.vert.co) - c
            loop[layer].uv = (p[a] + du, p[b] + dv)
    return bm


class Piece:
    def __init__(self, name, m, nearest):
        self.root = build.piece(name)
        self.root.location = build.B(*ORIGIN)
        self.m = m
        self.names = {}
        self.tris = []
        self.owner = []
        self.nearest = nearest
        self.limit = nearest * math.tan(math.radians(1 / 60))  # metres: the gap the eye resolves at the nearest eye
        self.reads = {}
        self.worst = {}

    def add(self, name, bm, mat, p, uv="part", centre=None):
        clean(bm)
        if uv == "wall":
            unwrap_wall(bm, name)
        elif uv == "round":
            unwrap_round(bm, name, centre)
        else:
            geo.unwrap(bm, name)
        self.reads[name] = detail_read(bm, self.limit)
        self.worst[name] = WORST.get(id(bm))
        for t in bm.calc_loop_triangles():
            self.tris.append([tuple(g_of(lp.vert.co)) for lp in t])
            self.owner.append(name)
        bmesh.ops.scale(bm, vec=(U, U, U), verts=bm.verts)
        build.mesh_obj(name, bm, self.m[mat], self.root, props=p)
        self.names.setdefault(p["listed"], []).append(name)

    def distances(self):
        tris = np.array(self.tris, dtype=np.float64)
        near, far, part = 1e9, 0.0, ""
        for e in EYES:
            n, f, i = tri_distances(e, tris)
            if n < near:
                near, part = n, self.owner[i]
            far = max(far, f)
        return near, far, part

    def report(self):
        bad = {k: v for k, v in self.reads.items() if not detail_ok(v)}
        worst = max(self.reads.values(), key=lambda r: r[0])
        print(f"DETAIL {self.root.name}: {len(self.reads)} parts, worst gap {worst[0]:.2f} of the eye's limit; "
              f"{len(bad)} out of band", flush=True)
        for k, v in sorted(bad.items())[:30]:
            print(f"  DETAIL {k}: gap {v[0]:.2f}, merged {v[1]:.2f}, doubled crease {v[2]}; worst edge at coast "
                  f"{self.worst.get(k)}", flush=True)


P = geo.props


# --- the outlet's head wall ------------------------------------------------------------------------------------------

NEAR_OUTLET = 0.2567   # metres: measured by main() (the VIEW line); the bore under the 25.0 s eye
NEAR_BANK = {"BankWest": 0.91, "BankEast": 0.91}  # metres: measured by main()

# coast units, from coast/SIZES.md section 6
OX, OY, ZB = OUTLET[0], OUTLET[1], OUTLET[2]   # the bore's axis; ZB the back plane
WALL_T = 0.45 * U                              # the wall's thickness
ZF = ZB - WALL_T                               # the wall's face
RB = PIPE_R + 0.05                             # the bore: clear of the town's pipe by 0.05 units (22 mm)
RING = 0.15 * U                                # the voussoirs' depth on the face (radial)
RE = RB + RING                                 # the ring's extrados
RING_IN = 0.25 * U                             # how far the voussoirs run into the wall
ZS = ZF + RING_IN                              # the step behind the voussoirs
WX0, WX1 = LANE_X - 3.6, LANE_X + 3.6          # the wall's ends
WY0 = -11.35                                   # the wall's foot, under the brook's bed (-10.85)
WY1 = OY + RE + 0.12 * U                       # the wall's top: 0.12 m of rubble over the ring
COPE_T, COPE_OVER = 0.12 * U, 0.04 * U         # the coping: thickness, and its overhang past the face and ends
JOINT = 0.008 * U                              # a joint between voussoirs (mortar fills it)
N_VOUSS = 13


def circle_angles(n):
    """n even steps round the bore, with the four angles that point at the wall's outer corners added."""
    out = [2 * math.pi * k / n for k in range(n)]
    for x, y in ((WX1, WY1), (WX0, WY1), (WX0, WY0), (WX1, WY0)):
        a = math.atan2(y - OY, x - OX) % (2 * math.pi)
        out.append(a)
    out = sorted(set(round(a, 12) for a in out))
    return out


def rect_point(a):
    """Where a ray from the bore's axis at angle `a` meets the wall's outline (its face, in x and y)."""
    dx, dy = math.cos(a), math.sin(a)
    ts = []
    if dx > 1e-12:
        ts.append((WX1 - OX) / dx)
    if dx < -1e-12:
        ts.append((WX0 - OX) / dx)
    if dy > 1e-12:
        ts.append((WY1 - OY) / dy)
    if dy < -1e-12:
        ts.append((WY0 - OY) / dy)
    t = min(ts)
    return OX + dx * t, OY + dy * t


def build_wall(pc):
    """The rubble body: a slab from the face (ZF) to the back plane (ZB), with a round hole for the ring (RE) to ZS
    and the bore (RB) from there to the back."""
    lim = pc.limit * U  # coast units
    n = max(64, math.ceil(360 / (2 * math.degrees(math.acos(1 - 0.6 * lim / RE)))))
    angles = circle_angles(n)
    bm = bmesh.new()

    def ring(r, z):
        return [vert(bm, M(OX + r * math.cos(a), OY + r * math.sin(a), z)) for a in angles]

    def outline(z):
        return [vert(bm, M(*rect_point(a), z)) for a in angles]
    of, ob = outline(ZF), outline(ZB)
    cf, cs, cs2, cb = ring(RE, ZF), ring(RE, ZS), ring(RB, ZS), ring(RB, ZB)
    k = len(angles)
    for i in range(k):
        j = (i + 1) % k
        bm.faces.new((of[i], of[j], cf[j], cf[i]))      # the face, round the ring's hole
        bm.faces.new((cf[i], cf[j], cs[j], cs[i]))      # the hole the voussoirs sit in
        bm.faces.new((cs[i], cs[j], cs2[j], cs2[i]))    # the step they bear on
        bm.faces.new((cs2[i], cs2[j], cb[j], cb[i]))    # the bore
        bm.faces.new((cb[i], cb[j], ob[j], ob[i]))      # the back
        bm.faces.new((ob[i], ob[j], of[j], of[i]))      # the outside
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-9)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    pc.add("wall", bm, "Rubble", P("o01", "box"), uv="wall")
    return angles


def joint_line(phi, side, r):
    """The point at radius `r` on the line a half joint off the radial joint at angle `phi`, toward `side` (+1 the
    stone at larger angles)."""
    nx, ny = -math.sin(phi), math.cos(phi)
    h = side * JOINT / 2
    # p = h * n + t * (cos phi, sin phi), |p| = r
    t = math.sqrt(max(r * r - h * h, 0.0))
    return OX + h * nx + t * math.cos(phi), OY + h * ny + t * math.sin(phi)


def build_ring(pc, angles):
    """Thirteen voussoirs round the bore, the key at the top, with joints a mortar's width (build_mortar fills them);
    each from the face to ZS, its back bearing on the wall's step, its extrados EASE off the wall's hole."""
    lim_m = pc.limit
    step = 2 * math.pi / N_VOUSS
    re_free = RE - EASE * U
    for k in range(N_VOUSS):
        phi0 = math.pi / 2 - step / 2 + k * step  # the key (k 0) is centred on the top
        phi1 = phi0 + step
        a0 = math.atan2(*reversed([c - o for c, o in zip(joint_line(phi0, 1, RB), (OX, OY))]))
        a1 = math.atan2(*reversed([c - o for c, o in zip(joint_line(phi1, -1, RB), (OX, OY))]))
        b0 = math.atan2(*reversed([c - o for c, o in zip(joint_line(phi0, 1, re_free), (OX, OY))]))
        b1 = math.atan2(*reversed([c - o for c, o in zip(joint_line(phi1, -1, re_free), (OX, OY))]))

        def arc(r, s, e):
            s, e = s % (2 * math.pi), e % (2 * math.pi)
            if e < s:
                e += 2 * math.pi
            inner = [a for a in angles if s < a < e] + [a + 2 * math.pi for a in angles if s < a + 2 * math.pi < e]
            return [(OX + r * math.cos(a), OY + r * math.sin(a)) for a in [s, *sorted(inner), e]]
        intr = arc(RB, a0, a1)
        extr = arc(re_free, b0, b1)
        loop = intr + list(reversed(extr))  # counter-clockwise seen from the front? fixed by recalc
        bm = sweep([[M(x, y, ZF) for x, y in loop], [M(x, y, ZS) for x, y in loop]])
        # round the lip (the bore's front edge) only: not the back, the extrados (in the wall) or the joints (mortared)
        re_m = re_free / U

        def hidden(nrm, c):
            dx, dy = c.x - (OX - ORIGIN[0]) / U, c.y - OY / U
            r = math.hypot(dx, dy)
            radial = abs(nrm.x * dx + nrm.y * dy) / max(r, 1e-9)
            joint = abs(nrm.z) < 0.5 and radial < 0.5   # a joint face: the mortar fills it, its edges stay sharp
            return nrm.z > 0.9 or (r > re_m - 1e-4 and abs(nrm.z) < 0.5) or joint
        bm = round_arrises(bm, LIP_R, lim_m, hidden)
        pc.add(f"vous_{k + 1:02d}", bm, "Stone", P("o02", "box", "wall"))


DRIP = 0.010  # metres: a coping's underside steps up this far where it overhangs the wall (a drip)


def build_coping(pc, rng):
    """Four stones on the wall's top, overhanging its face and ends by 40 mm, flush with the back plane; their bed
    steps up 10 mm under the overhang (a drip) so it bears on the wall's top only."""
    lim_m = pc.limit
    x0, x1 = WX0 - COPE_OVER, WX1 + COPE_OVER
    # four stones, joints off the ring's key
    cuts = [x0]
    length = x1 - x0
    for f in (0.24, 0.49, 0.755):
        cuts.append(x0 + length * (f + rng.uniform(-0.02, 0.02)))
    cuts.append(x1)
    bed_m = WY1 / U
    rise = DRIP
    for i in range(4):
        a = cuts[i] + (JOINT / 2 if i else 0)
        b = cuts[i + 1] - (JOINT / 2 if i < 3 else 0)
        za, zb = ZF - COPE_OVER, ZB
        top_f = WY1 + COPE_T - 0.012 * U  # the top falls 12 mm to the front: weathered
        top_b = WY1 + COPE_T
        # section in (z, y) along x: the bed steps up under the overhang
        zf_in = ZF + 0.0005 * U  # the bed's front edge, just inside the face
        sec = [(zb, WY1), (zf_in, WY1), (zf_in, WY1 + rise * U), (za, WY1 + rise * U), (za, top_f), (zb, top_b)]
        xs = [a, b]
        # the ends overhang too: step the bed at the wall's ends as well
        rings = []
        for x in xs:
            rings.append([M(x, y, z) for z, y in sec])
        bm = sweep(rings)
        # the end stones: step the bed up where they overhang the wall's ends
        if i in (0, 3):
            xe = WX0 if i == 0 else WX1
            out = -1 if i == 0 else 1
            for v_ in (xe - out * 0.0005 * U, xe):  # the step stands just inside the wall's end
                geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
                bmesh.ops.bisect_plane(bm, geom=geom, plane_co=build.B(*M(v_, 0, ZB)), plane_no=(1, 0, 0))
            for v in bm.verts:
                g = g_of(v.co)
                xc = g.x * U + ORIGIN[0]
                if (xc - xe) * out > -0.0004 * U and abs(g.y - bed_m) < 1e-5:  # float32 corners
                    v.co = build.B(g.x, g.y + rise, g.z)
            # lifted, the bed's front step meets the drip's corner: merge what now coincides
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
            bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=1e-6)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm = round_arrises(bm, 0.02, lim_m, lambda n, c: n.y < -0.5 or c.y < bed_m + rise + 1e-6 or n.z > 0.9)
        pc.add(f"cope_{i + 1}", bm, "Stone", P("o03", "box", "wall"))



MORTAR_REC = 0.003   # metres: the mortar's face stands this far back from the voussoirs' faces (struck pointing)
LIP_R = 0.012        # metres: the round on the voussoirs' lip (the bore's front edge); the mortar's lip follows it


def build_mortar(pc):
    """Lime mortar in each of the 13 joints of the ring: a slab filling the joint from the bore to the extrados and from
    3 mm behind the face to the wall's step, a free side EASE off each voussoir. Its lip follows the voussoirs' round, so
    the bore's edge runs on unbroken across the joint, and no straight line passes from the face to the bore through
    the ring (an open joint shows as a bright slit from inside the pipe)."""
    step = 2 * math.pi / N_VOUSS
    hm = JOINT / 2 - EASE * U          # the slab's half thickness, coast units
    re_free = RE - EASE * U
    r_l, rec = LIP_R * U, MORTAR_REC * U
    a_end = math.pi + math.asin((r_l - rec) / r_l)
    n = segs(LIP_R, pc.limit, 90.0)    # as round_arrises cuts the voussoirs' lip
    k_arc = max(2, math.ceil(n * (a_end - math.pi) / (math.pi / 2)))
    prof = [(re_free, ZS), (RB, ZS), (RB, ZF + r_l)]
    for i in range(1, k_arc + 1):
        a = math.pi + (a_end - math.pi) * i / k_arc
        prof.append((RB + r_l + r_l * math.cos(a), ZF + r_l + r_l * math.sin(a)))
    prof.append((re_free, ZF + rec))
    for k in range(N_VOUSS):
        phi = math.pi / 2 - step / 2 + k * step   # the joint on the low-angle side of voussoir k + 1
        nx, ny = -math.sin(phi), math.cos(phi)
        loops = []
        for h in (-hm, hm):
            loop = []
            for r, z in prof:
                t = math.sqrt(max(r * r - h * h, 0.0))
                loop.append(M(OX + h * nx + t * math.cos(phi), OY + h * ny + t * math.sin(phi), z))
            loops.append(loop)
        pc.add(f"mortar_{k + 1:02d}", sweep(loops), "Stone", P("o04", "box", "wall"))


# --- the banks ----------------------------------------------------------------------------------------------------------

Z0 = ZF - 0.10                       # the banks start 46 mm in front of the head wall's face
SPIT = {-1: (-66.0, -72.5), 1: (-64.5, -70.5)}   # coast z: where each bank lowers into its spit (blend 0 to 1)
Z_END = {-1: -78.6, 1: -78.2}        # the spits' tips, under the sea
EAST_MAX = 2.88                      # off the middle: the east spit keeps 0.12 units clear of the quay's west face (x 0.4)
QUAY_BACK = -73.1                    # the quay's back face (coast z): east of x 0.4 the land is the quay from here seaward
BOAT_OFF = 2.06                      # nothing stands nearer the brook's middle (the boat's water, within 2.0)
SEAM = 0.25                         # coast units: how far the turf's buried seam runs into the bank
SEAM_DIR = (math.cos(math.radians(-35)), math.sin(math.radians(-35)))   # (u, y): inland and down, clear of the face
STEP_SHARE = 0.9                    # the section step, as a share of what the bend alone would allow
EDGE_EPS = 0.001                    # coast units: how close the points beside a buried corner sit


T0 = time.time()


def note(*a):
    """Print a progress line; also append it to the file BANK_LOG names, when set (the kit's runner shows Blender's
    output only when it ends)."""
    line = f"[{time.time() - T0:6.0f} s] " + " ".join(str(x) for x in a)
    print(line, flush=True)
    path = os.environ.get("BANK_LOG")
    if path:
        with open(path, "a") as fh:
            fh.write(line + "\n")


def smooth01(t):
    t = min(max(t, 0.0), 1.0)
    return t * t * (3 - 2 * t)


def smax(a, b, k=0.02):
    """A smooth maximum (no kink along the bank when one term takes over)."""
    return 0.5 * (a + b + math.sqrt((a - b) ** 2 + k * k))


def smin(a, b, k=0.02):
    return -smax(-a, -b, k)


def phase(tag, name, i):
    return (zlib.crc32(f"{SEED}{tag}{name}{i}".encode()) % 100000) / 100000 * 2 * math.pi


def wave(tag, name, z, terms):
    """A slow wander along the bank: a sum of sines of the given (amplitude, wavelength in coast units), each with a
    phase fixed by the seed."""
    return sum(a * math.sin(2 * math.pi * z / lam + phase(tag, name, i)) for i, (a, lam) in enumerate(terms))


def x_at(side, off):
    return LANE_X + side * off


def margin(u):
    """How far the page's drawn grid can stand over ground() at `u` off the middle (measured by MARGIN_TABLE)."""
    i = min(max((u - 1.5) / 0.05, 0.0), len(MARGIN_TABLE) - 1.001)
    j = int(i)
    return MARGIN_TABLE[j] + (MARGIN_TABLE[j + 1] - MARGIN_TABLE[j]) * (i - j) + 0.008


def margin_table():
    """drawn - land, the most it reaches over z -42 to -80 at each offset 1.5 to 6.0 (both sides), smoothed so the
    banks' surfaces built on it stay smooth."""
    raw = []
    for i in range(91):
        u = 1.5 + 0.05 * i
        worst = 0.0
        for side in (-1, 1):
            for k in range(0, 381, 3):
                z = -42.0 - 0.1 * k
                worst = max(worst, drawn(x_at(side, u), z) - land(x_at(side, u), z))
        raw.append(worst)
    out = []
    for i in range(len(raw)):  # the largest within 0.15, then a light blur
        out.append(max(raw[max(0, i - 3):i + 4]))
    return [sum(out[max(0, min(len(out) - 1, i + d))] * w for d, w in ((-2, 0.1), (-1, 0.2), (0, 0.4), (1, 0.2), (2, 0.1)))
            for i in range(len(out))]


MARGIN_TABLE = []


def controls(side, z):
    """The bank's section at z: eleven control points (off the middle, height), coast units, P0 (buried inland) to
    P10 (buried under the brook's bed), and the blend m into the spit. P5 is where the turf ends and the soil begins."""
    tag = "w" if side < 0 else "e"

    def G(u):
        return land(x_at(side, u), z)

    def lift(u, d):
        return G(u) + margin(u) + d

    # the bank: a brow that wanders, cut and overhanging (f 1) or draped (f 0), a face, a spill down to the water
    ub = 3.60 + wave(tag, "ub", z, [(0.13, 7.3), (0.07, 3.6)])
    f = smooth01(0.5 + wave(tag, "f", z, [(0.42, 10.5), (0.10, 6.5)]))
    uc = f * f * (0.035 + 0.015 * (1 + wave(tag, "uc", z, [(1.0, 6.6)])))
    hn = 0.075 + 0.045 * f + wave(tag, "hn", z, [(0.015, 5.0)])
    gb = G(ub)
    db = 0.07 + 0.26 * f + wave(tag, "db", z, [(0.025, 6.0)])
    db = smax(db, hn + G(ub + uc) - gb + margin(ub + uc) + 0.03)
    fw = -0.3 * uc + 0.28 * (1 - f) + wave(tag, "fw", z, [(0.01, 5.6)])   # cut: the face drops under the nose
    df = 0.03 + 0.015 * (1 + wave(tag, "df", z, [(1.0, 6.2)]))
    uw = smin(2.52, 2.37 + wave(tag, "uw", z, [(0.12, 7.4)]))

    def rise(u):  # the turf's top from the field up to the brow
        return lift(u, 0.012 + (db - 0.012) * smooth01((ub + 0.5 - u) / 0.45))
    b = [(ub + 0.80, G(ub + 0.80) - 0.16), (ub + 0.50, rise(ub + 0.50)), (ub + 0.25, rise(ub + 0.25)),
         (ub + 0.06, gb + db)]
    p4c, p5c = (ub - 0.035, gb + db - 0.05), (ub + uc, gb + db - hn)
    p4d, p5d = (ub - 0.10, lift(ub - 0.10, 0.02 + 0.5 * db)), (ub - 0.25, lift(ub - 0.25, 0.03))
    p5 = tuple(d + (c - d) * f for c, d in zip(p5c, p5d))
    b.append(tuple(d + (c - d) * f for c, d in zip(p4c, p4d)))
    b.append(p5)
    u6 = smin(ub - fw, p5[0] - 0.015)
    u8 = uw + 0.12
    u7 = 0.5 * (u6 + u8)
    u10 = smax(BOAT_OFF + 0.01, uw - 0.30, 0.06)   # the foot under the water keeps a smooth path along the bank
    b += [(u6, lift(u6, df)), (u7, lift(u7, 0.5 * (df + 0.03))),
          (u8, smax(SEA_Y + 0.035, lift(u8, 0.02))), (uw - 0.09, smax(SEA_Y - 0.05, lift(uw - 0.09, 0.015))),
          (u10, G(u10) - 0.07)]
    m = smooth01((SPIT[side][0] - z) / (SPIT[side][0] - SPIT[side][1]))
    if m <= 0.0:
        return b, m
    # the spit: a low shingle tongue whose crest falls under the water at its tip
    sc = (2.95 if side < 0 else 2.62) + wave(tag, "sc", z, [(0.06, 3.7)])
    zt = Z_END[side]
    cz = 0.13 - 0.06 * smooth01((-68.0 - z) / 6.5) - 0.17 * smooth01((-74.5 - z) / (-74.5 - zt))
    yc = smax(SEA_Y + cz, lift(sc, 0.02))
    pad = (0.40, 0.30, 0.20, 0.12, 0.06, 0.0) if side < 0 else (0.14, 0.11, 0.08, 0.05, 0.025, 0.0)
    inland = 1.6 if side < 0 else 0.12

    def dome(u):
        return smax(yc - 0.08 * (u - sc), lift(u, 0.02))
    s = [(sc + inland + p, G(sc + inland + p) - 0.16 + 0.09 * i / 5) for i, p in enumerate(pad)]
    s += [(sc + inland * 0.75, dome(sc + inland * 0.75)), (sc + inland * 0.35, dome(sc + inland * 0.35)), (sc, yc),
          (sc - 0.40, smax(yc - 0.11, lift(sc - 0.40, 0.015))),
          (max(BOAT_OFF, sc - 0.85), G(max(BOAT_OFF, sc - 0.85)) - 0.07)]
    return [(pb[0] + (ps[0] - pb[0]) * m, pb[1] + (ps[1] - pb[1]) * m) for pb, ps in zip(b, s)], m


def catmull(p0, p1, p2, p3, t):
    """A centripetal Catmull-Rom point between p1 and p2 (2D)."""
    def tj(ti, a, b):
        return ti + max(math.hypot(b[0] - a[0], b[1] - a[1]), 1e-9) ** 0.5
    t0 = 0.0
    t1 = tj(t0, p0, p1)
    t2 = tj(t1, p1, p2)
    t3 = tj(t2, p2, p3)
    tt = t1 + (t2 - t1) * t

    def lerp(a, b, ta, tb):
        w = (tt - ta) / (tb - ta)
        return (a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w)
    a1, a2, a3 = lerp(p0, p1, t0, t1), lerp(p1, p2, t1, t2), lerp(p2, p3, t2, t3)
    b1, b2 = lerp(a1, a2, t0, t2), lerp(a2, a3, t1, t3)
    return lerp(b1, b2, t1, t2)


DENSE = 40


def dense_segment(pts, i):
    """Segment i of the spline through `pts` at DENSE + 1 parameters: the points, and for each step its length and
    the square root of the curvature there (the weight that spaces the facets evenly by gap)."""
    n = len(pts)
    p0 = pts[i - 1] if i > 0 else (2 * pts[0][0] - pts[1][0], 2 * pts[0][1] - pts[1][1])
    p3 = pts[i + 2] if i + 2 < n else (2 * pts[-1][0] - pts[-2][0], 2 * pts[-1][1] - pts[-2][1])
    q = [catmull(p0, pts[i], pts[i + 1], p3, k / DENSE) for k in range(DENSE + 1)]
    w = []
    for k in range(DENSE):
        a = q[max(k - 1, 0)]
        b, c = q[k], q[k + 1]
        d = q[min(k + 2, DENSE)]
        ln = math.hypot(c[0] - b[0], c[1] - b[1])
        h1 = math.atan2(c[1] - b[1], c[0] - b[0])
        h0 = math.atan2(b[1] - a[1], b[0] - a[0]) if k > 0 else h1
        h2 = math.atan2(d[1] - c[1], d[0] - c[0]) if k + 1 < DENSE else h1
        turn = 0.5 * (abs((h1 - h0 + math.pi) % (2 * math.pi) - math.pi) + abs((h2 - h1 + math.pi) % (2 * math.pi) - math.pi))
        kappa = turn / max(ln, 1e-9)
        # a bend tighter than R_SHARP is a crease, not a curve: no facets crowd into it
        w.append((ln, math.sqrt(min(kappa, 1.0 / R_SHARP) + 1.0 / R_FLAT)))
    return q, w


SAG = 0.75     # the share of the eye's limit the bank's steps along the brook aim at (the detail check wants under 1)
SAG_LINE = 0.95 # ... and the facets across each section
R_FLAT = 40.0  # coast units: a straight stretch is spaced as a curve this wide would be
R_SHARP = 0.01  # coast units: a tighter bend is spaced as one of this radius
EVEN_SHARE = 0.0  # how much of each segment's facets are spaced by length rather than by gap


def need(pts, s):
    """How many facets each segment needs for a gap of `s` (coast units) between facet and curve, when they are
    spaced evenly by gap (`sample`)."""
    out = []
    for i in range(len(pts) - 1):
        _, w = dense_segment(pts, i)
        out.append(sum(ln * k for ln, k in w) / math.sqrt(8 * s))
    return out


def sample(pts, counts):
    """The section's top line: `counts[i]` points on segment i, spaced evenly by gap (closer where it bends); the last
    point is P10. Returns the points and the index of each control point in them."""
    out, at = [], []
    for i, n in enumerate(counts):
        q, w = dense_segment(pts, i)
        length = sum(ln for ln, _ in w) or 1e-9
        mean = sum(ln * k for ln, k in w) / length
        cum = [0.0]
        for ln, k in w:   # by gap, with a share by length so no two points crowd together (the kit welds them)
            cum.append(cum[-1] + ln * (k + EVEN_SHARE * mean))
        at.append(len(out))
        k = 0
        for j in range(n):
            target = cum[-1] * j / n
            while k < DENSE - 1 and cum[k + 1] < target:
                k += 1
            f = (target - cum[k]) / max(cum[k + 1] - cum[k], 1e-12)
            out.append((q[k][0] + (q[k + 1][0] - q[k][0]) * f, q[k][1] + (q[k + 1][1] - q[k][1]) * f))
    at.append(len(out))
    out.append(pts[-1])
    return out, at


def unit(b, a):
    """The unit direction from a to b (2D)."""
    du, dy = b[0] - a[0], b[1] - a[1]
    ln = math.hypot(du, dy) or 1.0
    return du / ln, dy / ln


def rot(d, a):
    """d turned a radians to the left (2D)."""
    c, s_ = math.cos(a), math.sin(a)
    return d[0] * c - d[1] * s_, d[0] * s_ + d[1] * c


def signed(a, b):
    """The signed turn from direction a to direction b, left positive (radians)."""
    return math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1])


def turning(pts):
    """The signed turn along a polyline, summed over its inner points (radians)."""
    return sum(signed(unit(pts[i], pts[i - 1]), unit(pts[i + 1], pts[i])) for i in range(1, len(pts) - 1))


def meet(a, da, b, db):
    """Where the line from a along da meets the line through b along db (2D); a plain fallback when they run
    parallel."""
    den = da[0] * db[1] - da[1] * db[0]
    if abs(den) < 1e-9:
        return a[0] + da[0] * 0.3, a[1] + da[1] * 0.3
    t = ((b[0] - a[0]) * db[1] - (b[1] - a[1]) * db[0]) / den
    return a[0] + da[0] * t, a[1] + da[1] * t


def toward(p, a, d):
    """The point d along from p toward a (2D), at most a third of the way."""
    du, dy = a[0] - p[0], a[1] - p[1]
    ln = math.hypot(du, dy) or 1.0
    d = min(d, 0.33 * ln)
    return p[0] + du / ln * d, p[1] + dy / ln * d


def crisp_at(loop, corners):
    """The closed loop with two more points EDGE_EPS either side of each corner index in `corners`."""
    out = []
    n = len(loop)
    for i, p in enumerate(loop):
        if i in corners:
            out += [toward(p, loop[i - 1], EDGE_EPS), p, toward(p, loop[(i + 1) % n], EDGE_EPS)]
        else:
            out.append(p)
    return out


def outward(a, b):
    """The outward normal of the top line's step a -> b (the bank lies below and inland of it)."""
    du, dy = b[0] - a[0], b[1] - a[1]
    ln = math.hypot(du, dy)
    return (dy / ln, -du / ln)


def angle(d0, d1):
    return math.degrees(math.acos(max(-1.0, min(1.0, (d0[0] * d1[0] + d0[1] * d1[1]) /
                                                 (math.hypot(*d0) * math.hypot(*d1))))))


class Bank:
    """One bank's sections, built on a sagitta `s` (coast units) for its nearest eye."""

    def __init__(self, side, s):
        self.side, self.s = side, s
        self.tag = "w" if side < 0 else "e"
        self.z_end = Z_END[side]
        self.z_turf = SPIT[side][1] + 0.6   # the turf ends where the spit has buried it
        # the soil's buried floor: level, under the lowest land the bank covers
        self.floor = min(land(x_at(side, u), zz) for u in (2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0)
                         for zz in [Z0 - 0.25 * i for i in range(160)]) - 0.40
        zs = [Z0 - k * 0.25 for k in range(int((Z0 - self.z_end) / 0.25) + 1)] + [self.z_end]
        counts = [0.0] * 10
        for z in zs:
            for i, c in enumerate(need(controls(side, z)[0], s * SAG_LINE / SAG)):
                counts[i] = max(counts[i], c)
        self.counts = [max(2, math.ceil(c * 1.1)) for c in counts]
        self.cache = {}

    def top(self, z):
        key = round(z, 6)
        if key not in self.cache:
            pts, m = controls(self.side, z)
            self.cache[key] = (*sample(pts, self.counts), m)
        return self.cache[key]

    def sections(self):
        """The z of every section: spaced so the step along the bank keeps its gap under `s` (from the bend of every
        point of the top line along z)."""
        fine = []
        z = Z0
        while z > self.z_end:
            fine.append(z)
            z -= 0.02
        fine.append(self.z_end)
        rows = [self.lines(zz) for zz in fine]
        bend = []
        for i in range(len(fine)):
            a, b, c = rows[max(i - 1, 0)], rows[i], rows[min(i + 1, len(fine) - 1)]
            worst = 0.0
            for la, lb, lc in zip(a, b, c):
                for k, (pa, pb, pc_) in enumerate(zip(la, lb, lc)):
                    du, dy = pa[0] - 2 * pb[0] + pc_[0], pa[1] - 2 * pb[1] + pc_[1]
                    # only the bend across each face beside the point counts: sliding along a line bends nothing
                    for j in (k - 1, k + 1):
                        if 0 <= j < len(lb):
                            tu, ty = lb[j][0] - pb[0], lb[j][1] - pb[1]
                            ln = math.hypot(tu, ty) or 1.0
                            across = du * ty / ln - dy * tu / ln
                            worst = max(worst, abs(across) / 0.02 ** 2)
            bend.append(worst)
        # the twist: a short stretch of the top line that turns from one section to the next skews its strip
        # (a strip whose ends turn by dth over a step dz, chord c, stands c * dth / 4 off flat)
        twist = []
        for i in range(len(fine)):
            a, c = rows[max(i - 1, 0)][0], rows[min(i + 1, len(fine) - 1)][0]
            worst = 0.0
            for k in range(len(a) - 1):
                d0, d1 = unit(a[k + 1], a[k]), unit(c[k + 1], c[k])
                chord = math.hypot(a[k + 1][0] - a[k][0], a[k + 1][1] - a[k][1])
                worst = max(worst, chord * abs(signed(d0, d1)) / 0.04)
            twist.append(worst)
        out = [Z0]
        z = Z0
        while True:
            i = min(int((Z0 - z) / 0.02), len(fine) - 1)
            step = 0.45
            for _ in range(4):   # the largest bend over the whole step it will take (and a little past either end)
                j = i + int(step / 0.02) + 2
                k = max(bend[max(i - 2, 0):min(j, len(bend))])
                tw = max(twist[max(i - 2, 0):min(j, len(twist))])
                step = min(step, STEP_SHARE * math.sqrt(8 * self.s / max(k, 1e-6)),
                           STEP_SHARE * 4 * self.s / max(tw, 1e-6))
            z -= max(step, 0.015)
            if z <= self.z_end + 0.01:
                break
            out.append(z)
        out.append(self.z_end)
        return out

    def hidden(self, z):
        """The buried corners of the section at z (u, y). Every buried side runs straight down, level, or along the
        one fixed seam direction, so each buried strip between two sections is flat however the top line wanders
        (a buried side that turned from section to section would twist its strip, and the detail check reads a
        twisted strip as a coarse curve). The turf closes P5, q (along the seam), r1 (straight down), r2 (level, under
        the field's edge), P0; the soil closes P10, v (straight down to the floor), w (level), q."""
        top, at, m = self.top(z)
        p0, p5, p10 = top[0], top[at[5]], top[-1]
        ln = smin(SEAM, 0.6 * (p0[0] - p5[0]) / SEAM_DIR[0], 0.02)   # q stays seaward of the field's edge
        q = (p5[0] + SEAM_DIR[0] * ln, p5[1] + SEAM_DIR[1] * ln)
        y = smin(q[1], p0[1], 0.05) - 0.05
        r = ((q[0], y), (p0[0], y))
        v = (p10[0], self.floor)
        w = (q[0], self.floor)
        return top, at, q, r, v, w

    def lines(self, z):
        """Every line of the section at z, for the spacing of the sections: the top line and the buried ones."""
        top, at, q, (r1, r2), v, w = self.hidden(z)
        return [top, [top[at[5]], q, r1, r2, top[0]], [top[-1], v, w, q]]

    def loops(self, z):
        """The turf's and the soil's closed sections at z (local metres), and the turns at their buried corners.
        The corners whose turn can come near nothing (where the seam leaves the top line at P5, the soil's foot
        at P10, and q) get two more points EDGE_EPS either side: the edge at the corner then has no width for a
        gap, so the detail check reads it as a crisp corner, not a coarse curve."""
        top, at, q, (r1, r2), v, w = self.hidden(z)
        k5 = at[5]
        p5 = top[k5]

        def turn(a, b, c):
            return angle((b[0] - a[0], b[1] - a[1]), (c[0] - b[0], c[1] - b[1]))
        turns = (turn(top[k5 - 1], p5, q), turn(q, p5, top[k5 + 1]), turn(p5, q, r1), turn(r2, top[0], top[1]),
                 turn(top[-2], top[-1], v), turn(w, q, p5))

        def L(pts):
            return [M(x_at(self.side, u), y, z) for u, y in pts]
        turf = crisp_at(top[:k5 + 1] + [q, r1, r2], (0, k5))
        n5 = len(top) - k5
        soil = crisp_at(top[k5:] + [v, w, q], (0, n5 - 1, n5 + 2))
        return L(turf), L(soil), turns, (q, v)

    def skin_top(self, u, z):
        """The visible top of the bank at (u, z) on its run from P5 to the water, or None where it has none."""
        top, at, _ = self.top(z)
        best = None
        for a, b in zip(top[at[5]:], top[at[5] + 1:]):
            lo, hi = min(a[0], b[0]), max(a[0], b[0])
            if lo <= u <= hi and hi > lo:
                y = a[1] + (b[1] - a[1]) * (u - a[0]) / (b[0] - a[0])
                best = y if best is None else max(best, y)
        return best


def bank_surface(bank, x, z):
    """What a stone beds into at (x, z) coast: the bank's top where it covers the land, else the land."""
    u = abs(x - LANE_X)
    t = bank.skin_top(u, z) if bank.z_end <= z <= Z0 else None
    lo = g_lo(x, z)
    return (t if t is not None and t > lo else lo), t


def stone_kind(rng, mix):
    r = rng.random()
    acc = 0.0
    for kind, p, lo, hi in mix:
        acc += p
        if r < acc:
            return kind, rng.uniform(lo, hi)
    return mix[-1][0], rng.uniform(mix[-1][2], mix[-1][3])


TOE_MIX = (("pebble", 0.44, 0.025, 0.06), ("cobble", 0.40, 0.06, 0.16), ("large", 0.13, 0.16, 0.28),
           ("boulder", 0.03, 0.28, 0.42))
SHINGLE_MIX = (("pebble", 0.72, 0.02, 0.055), ("cobble", 0.26, 0.055, 0.13), ("large", 0.02, 0.13, 0.22))
FOOT_MIX = (("large", 0.6, 0.18, 0.30), ("boulder", 0.4, 0.30, 0.42))


def stone_mesh(n, axes, noise, cut):
    """A water-worn stone: a cube-sphere of n x n per face, stretched to the semi-axes `axes` (x, y up, z) with a
    smooth low wobble `noise` [(direction, frequency, phase, amplitude)], cut flat at local y `cut` (its widest level
    or above) and closed there. Local metres about its centre."""
    bm = bmesh.new()
    cache = {}

    def at(p):
        key = tuple(round(c, 9) for c in p)
        if key not in cache:
            d = Vector(p).normalized()
            r = 1.0 + sum(amp * math.sin(f * d.dot(dv) + ph) for dv, f, ph, amp in noise)
            cache[key] = bm.verts.new(build.B(d.x * axes[0] * r, d.y * axes[1] * r, d.z * axes[2] * r))
        return cache[key]

    for axis in range(3):
        for s in (-1, 1):
            for i in range(n):
                for j in range(n):
                    quad = []
                    for di, dj in ((0, 0), (1, 0), (1, 1), (0, 1)):
                        a = -1 + 2 * (i + di) / n
                        b = -1 + 2 * (j + dj) / n
                        p = [0.0, 0.0, 0.0]
                        p[axis] = s
                        p[(axis + 1) % 3] = a
                        p[(axis + 2) % 3] = b
                        quad.append(at(tuple(p)))
                    bm.faces.new(quad if s > 0 else list(reversed(quad)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=build.B(0, cut, 0), plane_no=(0, 0, 1), clear_inner=True)
    rim = [e for e in bm.edges if len(e.link_faces) == 1]
    bmesh.ops.holes_fill(bm, edges=rim, sides=0)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-8)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def place(bm, yaw, tilt_axis, tilt, at):
    """Turn a part about its local origin (yaw about y, then `tilt` about the level axis `tilt_axis`) and move it to
    `at` (local metres)."""
    rot = Matrix.Rotation(tilt, 4, build.B(*tilt_axis)) @ Matrix.Rotation(yaw, 4, build.B(0, 1, 0))
    bmesh.ops.transform(bm, matrix=Matrix.Translation(build.B(*at)) @ rot, verts=bm.verts)
    return bm


def make_stone(pc, bank, off, z, length, kind, rng, flat=None):
    """One water-worn stone at (off, z) coast, `length` metres long: shape and facets tuned to the eye, then bedded in
    what lies there (the bank's top or the land). A stone cut high over its widest level shows as a low dome, only
    just out of the ground. Returns the mesh, its plan box (off_min, off_max, z_min, z_max), its centre, the part it
    lies on (None for the land) and how deep it sinks into the soil, or None when it cannot bed."""
    side = bank.side
    a = length / 2
    b = a * rng.uniform(0.6, 0.9)
    c = a * (flat if flat is not None else (rng.uniform(0.45, 0.7) if kind != "boulder" else rng.uniform(0.55, 0.8)))
    noise = []
    for _ in range(4):
        d = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))).normalized()
        noise.append((d, rng.uniform(1.5, 3.2), rng.uniform(0, 6.283), rng.uniform(0.02, 0.06)))
    cut = c * rng.uniform(-0.45, 0.35)  # under its widest level most often; over it, a stone half buried
    yaw = rng.uniform(0, math.pi)
    e = 0.05
    slope = math.atan2(land(x_at(side, off + e), z) - land(x_at(side, off - e), z), 2 * e)
    tilt = side * slope * rng.uniform(0.5, 0.9) + rng.uniform(-0.10, 0.10)
    lim = pc.limit
    n = max(3, math.ceil(math.pi / 2 / math.sqrt(8 * 0.55 * lim / max(a, b, c))))
    best = None
    for _ in range(14):
        bm = stone_mesh(n, (a, c, b), noise, cut)
        clean(bm)
        read = detail_read(bm, lim)
        if detail_ok(read) and not creases_clear(bm):
            bm.free()
            cut = cut * 0.8 - 0.05 * c  # lower: steeper sides at the rim
            continue
        if detail_ok(read):
            best = bm
            break
        bm.free()
        if read[0] > 0.95:
            n = max(n + 1, math.ceil(n * math.sqrt(read[0] / 0.6)))
        else:
            n = max(3, min(n - 1, math.floor(n * math.sqrt(read[0] / 0.6))))
    if best is None:
        best = stone_mesh(n, (a, c, b), noise, cut)
        clean(best)
    bm = best
    for v in bm.verts:
        v.tag = abs(g_of(v.co).y - cut) < 1e-7
    cx, _, cz = M(x_at(side, off), 0.0, z)
    place(bm, yaw, (0.0, 0.0, 1.0), tilt, (cx, 0.0, cz))
    height = (c - cut) * U   # coast units, the rim to the top
    bed = min(0.018, 0.22 * height)
    rim = [g_of(v.co) for v in bm.verts if v.tag]
    rim = rim[::max(1, len(rim) // 28)]
    worst, on_soil, skins = -1e9, 0, []
    for p in rim:
        x, zz = p.x * U + ORIGIN[0], p.z * U + ORIGIN[2]
        vis, skin = bank_surface(bank, x, zz)
        worst = max(worst, p.y * U - (vis - bed))
        skins.append((p.y * U, skin))
        if skin is not None:
            on_soil += skin > g_lo(x, zz) + 0.004
    bmesh.ops.translate(bm, vec=build.B(0, -worst / U, 0), verts=bm.verts)
    # how deep the rim lies under the soil's top, at the deepest rim point (the crossings check allows under half)
    sink = max([skin - (y - worst) for y, skin in skins if skin is not None] or [0.0])
    if sink > 0.42 * height:
        bm.free()
        return None
    if 0 < on_soil < len(rim):   # half on the soil, half on the land: it would hang past the soil's edge
        bm.free()
        return None
    host = f"soil_{bank.tag}" if on_soil else None
    pts = [g_of(v.co) for v in bm.verts]
    offs = [abs(p.x * U + ORIGIN[0] - LANE_X) for p in pts]
    zs = [p.z * U + ORIGIN[2] for p in pts]
    centre = sum(pts, Vector()) / len(pts)
    return bm, (min(offs), max(offs), min(zs), max(zs)), centre, host, sink


def overlaps(box, boxes, gap):
    o0, o1, z0, z1 = box
    return any(o0 < b1 + gap and b0 < o1 + gap and z0 < d1 + gap and c0 < z1 + gap for b0, b1, c0, d1 in boxes)


ROOT_LEAVE = 0.8   # a root leaves the turf's underside within about 37 degrees of square to it


def on_line(pts, f):
    """The point a share f along the polyline `pts` by length, and the outward normal of its step."""
    lens = [math.dist(a, b) for a, b in zip(pts, pts[1:])]
    t = f * sum(lens)
    for (a, b), ln in zip(zip(pts, pts[1:]), lens):
        if t <= ln or b is pts[-1]:
            g = min(1.0, t / max(ln, 1e-12))
            return a[0] + (b[0] - a[0]) * g, a[1] + (b[1] - a[1]) * g, outward(a, b)
        t -= ln


def hangs_clear(line, a, b, ru, gap=0.003):
    """True when the tube from a to b (2D, radius ru) keeps `gap` off the polyline `line`, past its first 3 radii."""
    ln = math.dist(a, b)
    for i in range(1, 25):
        t = i / 24
        if t * ln < 3 * ru:
            continue
        p = (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
        for c, d in zip(line, line[1:]):
            du, dy = d[0] - c[0], d[1] - c[1]
            g = max(0.0, min(1.0, ((p[0] - c[0]) * du + (p[1] - c[1]) * dy) / max(du * du + dy * dy, 1e-12)))
            if math.hypot(p[0] - c[0] - du * g, p[1] - c[1] - dy * g) < ru + gap:
                return False
    return True


def root_tube(top, tip, r0, r1, cap=None):
    """A fine root: a five-sided tube from `top` to `tip` (local metres), tapering from r0 to r1. Both ends lie in the
    plane of `cap` (the surface's normal and a direction along it; level when `cap` is None), so the top bites into
    that surface by one even depth and every side is one flat face."""
    bm = bmesh.new()
    n = 5
    a, b = (Vector((1, 0, 0)), Vector((0, 0, 1))) if cap is None else (cap[1], cap[0].cross(cap[1]).normalized())
    ring = [(a * math.cos(2 * math.pi * k / n) + b * math.sin(2 * math.pi * k / n)) for k in range(n)]
    rings = [[vert(bm, p + d * r) for d in ring] for p, r in ((top, r0), (tip, r1))]
    lo, hi = rings
    for k in range(n):
        bm.faces.new((lo[k], lo[(k + 1) % n], hi[(k + 1) % n], hi[k]))
    bm.faces.new(lo)
    bm.faces.new(hi)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def letter_path():
    """route.ts lateLetter's place from 29.4 s to 36.4 s (its LETTER keys and curve(), without the bob), coast x, z."""
    keys = [[28.0, -2.7, -10.6, -57], [29.4, -2.55, -10.6, -66.5], [30.4, -2.6, -10.6, -74.5],
            [31.4, -2.2, -10.6, -81], [32.5, -0.6, -10.6, -85.2], [33.6, 1.6, -10.6, -86.0],
            [34.7, 3.6, -10.6, -84.6], [35.5, 4.7, -10.5, -83.2], [35.95, 4.95, -10.2, -82.45],
            [36.4, 5.0, -10.24, -81.9], [37.2, 5.0, -10.245, -81.2]]

    def slope(k, c):
        if k <= 0 or k >= len(keys) - 1:
            return 0.0
        return (keys[k + 1][c] - keys[k - 1][c]) / (keys[k + 1][0] - keys[k - 1][0])
    out = []
    t = 29.4
    while t <= 36.4:
        i = 0
        while i < len(keys) - 2 and t > keys[i + 1][0]:
            i += 1
        a, b = keys[i], keys[i + 1]
        h = b[0] - a[0]
        u = (t - a[0]) / h
        u2, u3 = u * u, u * u * u
        p = [(2 * u3 - 3 * u2 + 1) * a[c] + (u3 - 2 * u2 + u) * h * slope(i, c) + (-2 * u3 + 3 * u2) * b[c]
             + (u3 - u2) * h * slope(i + 1, c) for c in (1, 3)]
        out.append(tuple(p))
        t += 0.02
    return out


LETTER_PATH = letter_path()
LETTER_CLEAR = 0.75   # coast units: no stone comes nearer the letter's path in plan (the boat is about 0.4 across)


def letter_gap(pts_xz):
    return min(math.hypot(x - lx, z - lz) for x, z in pts_xz for lx, lz in LETTER_PATH)


def build_bank(m, rng, side):
    name = "BankWest" if side < 0 else "BankEast"
    tag = "w" if side < 0 else "e"
    pc = Piece(name, m, NEAR_BANK[name])
    bank = Bank(side, SAG * pc.limit * U)
    zs = bank.sections()
    note(f"BANK {name}: {len(zs)} sections, top line {sum(bank.counts) + 1} points {bank.counts}")
    turf, soil, worst_turn = [], [], 180.0
    for z in zs:
        t_loop, s_loop, turns, _ = bank.loops(z)
        soil.append(s_loop)
        worst_turn = min(worst_turn, *turns)
        if z > bank.z_turf + 0.01:   # (a section closer to the last would weld into it)
            turf.append(t_loop)
    t_loop, _, _, _ = bank.loops(bank.z_turf)
    turf.append(t_loop)
    note(f"BANK {name}: the seam's corners turn at least {worst_turn:.1f} deg")
    # where an exposed stretch of the top line stands under the page's drawn grid
    low = []
    for z in zs[::4]:
        top, at, _ = bank.top(z)
        for k in range(at[1], at[9] + 1):
            u, y = top[k]
            x = x_at(side, u)
            if y > g_lo(x, z) + 0.005 and y < g_hi(x, z) + 0.004 and (k < at[5] or True):
                low.append((round(z, 2), k, round(y - g_hi(x, z), 3)))
    SHOWS.extend(("bank top near the drawn grid", side) + w for w in low[:20])
    note(f"BANK {name}: {len(low)} sampled points within 4 mm of (or under) the drawn grid")
    pc.add(f"turf_{tag}", sweep(turf), "Turf", P("b04", "box"))
    pc.add(f"soil_{tag}", sweep(soil), "Soil", P("b03", "box"))
    note(f"BANK {name}: skins added; turf {pc.reads[f'turf_{tag}']}, soil {pc.reads[f'soil_{tag}']}")
    hosts = [f"turf_{tag}", f"soil_{tag}"]

    # --- roots hanging from the turf's underside under each overhang (P4, the nose, down and inland to P5)
    k = 0
    z = Z0 - 0.3
    while z > SPIT[side][0]:
        z -= rng.uniform(0.15, 0.6)
        zr = min(zs, key=lambda c: abs(c - z))   # on a section, where the drawn underside is exactly the top line
        top, at, mm = bank.top(zr)
        under = top[at[4]:at[5] + 1]
        if mm > 0.05 or top[at[5]][0] < top[at[4]][0] + 0.02:   # no overhang here: the brow is draped
            continue
        r0 = rng.uniform(0.0012, 0.0022)
        ru = r0 * U
        u, y, n = on_line(under, rng.uniform(0.15, 0.85))
        u0 = u
        lean_u = rng.uniform(0.05, 0.3)
        if (n[0] * -lean_u - n[1]) / math.hypot(lean_u, 1.0) < ROOT_LEAVE:   # it would run along the underside
            continue
        lean_z = rng.uniform(-0.12, 0.12)
        length = rng.uniform(0.06, 0.34)
        while length >= 0.04 and not hangs_clear(top[at[4]:], (u0, y), (u0 - lean_u * length, y - length), ru):
            length *= 0.8
        if length < 0.04:
            continue
        face = Vector(M(x_at(side, u0), y, zr))
        nrm = (Vector(M(x_at(side, u0 + n[0] * 0.01), y + n[1] * 0.01, zr)) - face).normalized()
        along = (Vector(M(x_at(side, u0), y, zr + 0.01)) - face).normalized()
        top_p = face - nrm * (0.25 * r0)   # the top end sits a quarter of its radius into the turf, evenly
        tip_p = Vector(M(x_at(side, u0 - lean_u * length), y - length, zr + lean_z * length))
        k += 1
        pc.add(f"root_{tag}_{k:03d}", root_tube(top_p, tip_p, r0, 0.0006, (nrm, along)), "Root",
               P("b05", "box", f"turf_{tag}"))

    # --- stones: at the toe and in the water, on the spill, on the spit, and along the quay's foot (east)
    boxes = []
    count = {"pebble": 0, "cobble": 0, "large": 0, "boulder": 0}
    k = 0

    def put(off, z, mix, gap, flat=None):
        nonlocal k
        kind, length = stone_kind(rng, mix)
        r_u = length / 2 * U
        if off - r_u < BOAT_OFF + 0.01:
            off = BOAT_OFF + 0.01 + r_u
        # a cheap look first: the stone's plan, a little shrunk, must already fit
        guess = (off - 0.8 * r_u, off + 0.8 * r_u, z - 0.8 * r_u, z + 0.8 * r_u)
        if (overlaps(guess, boxes, gap) or guess[3] > Z0 - 0.02 or guess[2] < bank.z_end + 0.05
                or letter_gap([(x_at(side, guess[0]), guess[2]), (x_at(side, guess[1]), guess[3])]) < LETTER_CLEAR):
            rng.random()
            return False
        got = make_stone(pc, bank, off, z, length, kind, rng, flat)
        if got is None:
            return False
        bm, box, centre, host, sink = got
        bad = (box[0] < BOAT_OFF or box[3] > Z0 - 0.02 or box[2] < bank.z_end + 0.05 or overlaps(box, boxes, gap)
               or (side > 0 and box[3] < QUAY_BACK + 0.15 and box[1] > EAST_MAX - 0.02)
               or letter_gap([(x_at(side, box[0]), box[2]), (x_at(side, box[1]), box[3])]) < LETTER_CLEAR)
        if bad:
            bm.free()
            return False
        boxes.append(box)
        k += 1
        count[kind] += 1
        nm = f"stone_{tag}_{k:03d}"
        pc.add(nm, bm, "BrookStone", P("b01", "box", host), uv="round", centre=centre)
        if host is None:
            hosts.append(nm)
        return True

    note(f"BANK {name}: roots done, stones next")
    # the toe: thick in clusters, thin between, many sizes
    z = Z0 - 0.06
    while z > bank.z_end + 0.3:
        top, at, mm = bank.top(z)
        uw = top[at[8]][0] - 0.12
        cluster = 0.5 + 0.5 * math.sin(2 * math.pi * z / 2.6 + phase(tag, "cl", 0))
        off = uw + rng.gauss(0.0, 0.13)
        if mm < 0.6:
            put(off, z, TOE_MIX, 0.006)
        z -= rng.uniform(0.09, 0.26) + 0.50 * (1 - cluster) ** 2
    # the spill: a few cobbles come to rest on the slope
    z = Z0 - 0.4
    while z > SPIT[side][0]:
        top, at, mm = bank.top(z)
        off = rng.uniform(top[at[8]][0] + 0.05, top[at[6]][0] - 0.02)
        put(off, z, (("cobble", 0.7, 0.05, 0.13), ("pebble", 0.3, 0.03, 0.05)), 0.01)
        z -= rng.uniform(0.6, 1.6)
    # the spit: shingle near its crest and its water edge
    z = SPIT[side][0] - 1.0
    while z > bank.z_end + 0.25:
        top, at, mm = bank.top(z)
        lo, hi = top[at[9]][0], top[at[6]][0]
        if side > 0:
            hi = min(hi, EAST_MAX - 0.05)
        put(rng.uniform(lo, hi), z + rng.uniform(-0.04, 0.04), SHINGLE_MIX, 0.004)
        z -= rng.uniform(0.10, 0.30)
    # east: the quay's own fallen and set stones along its west foot, where the brook meets it
    if side > 0:
        z = QUAY_BACK - 0.35
        while z > bank.z_end + 0.5:
            put(EAST_MAX - 0.30 + rng.uniform(-0.08, 0.05), z, FOOT_MIX, 0.02, flat=rng.uniform(0.5, 0.7))
            z -= rng.uniform(0.35, 0.8)

    # --- clods of soil fallen from the cut face onto the spill
    j = 0
    z = Z0 - 0.5
    while z > SPIT[side][0]:
        z -= rng.uniform(0.3, 1.1)
        top, at, mm = bank.top(z)
        p5, p6 = top[at[5]], top[at[6]]
        if p5[1] - p6[1] < 0.05 or mm > 0.05:
            continue
        off = top[at[6]][0] - rng.uniform(0.04, 0.25)
        kind, length = "clod", rng.uniform(0.03, 0.08)
        got = make_stone(pc, bank, off, z, length, kind, rng, flat=rng.uniform(0.4, 0.6))
        if got is None:
            continue
        bm, box, centre, host, sink = got
        if overlaps(box, boxes, 0.008) or host is None:
            bm.free()
            continue
        boxes.append(box)
        j += 1
        pc.add(f"clod_{tag}_{j:02d}", bm, "Soil", P("b08", "box", host), uv="round", centre=centre)
    note(f"BANK {name}: stones {count}, {j} clods, {k} placed")
    pc.bank = bank
    return pc, hosts


# --- the quay's toe --------------------------------------------------------------------------------------------------

QUAY = (0.4, 15.6, -82.6, -73.1)   # coast: the quay's outline (x0, x1, z0, z1), coast_cottage QX0..QZ1
QUAY_GAP = 0.10                    # coast units: every toe stone keeps this clear of the quay (the clearance's 25 mm is 0.0575)
NEAR_TOE = 0.43                    # metres: measured by main()


def hull_stone(lim, a, h, b, rng):
    """A rough quarried block, cut from a large cube by flat planes (local metres, about its centre): six sides, each
    tilted up to 12 degrees off square, and some corners knocked off square to their corner's diagonal. Every face is
    exactly flat and every arris turns over 37 degrees: armour stone is angular, and a crisp arris is not a curve to
    the detail check."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=4.0 * max(a, b, h))
    half = (a, h / 2, b)

    def cut(no, d):
        n = Vector(no).normalized()
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        res = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=n * d, plane_no=n, clear_outer=True)
        edges = [e for e in res["geom_cut"] if isinstance(e, bmesh.types.BMEdge)]
        if edges:
            bmesh.ops.contextual_create(bm, geom=edges)

    for axis in range(3):
        for sgn in (-1, 1):
            no = [rng.uniform(-0.21, 0.21) for _ in range(3)]   # tilts up to about 12 degrees
            no[axis] = sgn
            cut(build.B(*no), half[axis] * rng.uniform(0.85, 1.0))
    # With a few corners off, the blocks read as slabs and pyramids in the water.
    # Weathered armour stone has its arrises worn back: each of the twelve edges is bevelled at 45 degrees by a width
    # of its own, and most corners are knocked off square to the cube's diagonal, so a block reads as a rough rounded
    # stone and every face stays flat. The top's edges and corners are worn less, so the part over the water keeps
    # a broad top (cut along the block's own diagonals, a tall block's top came to a point).
    for i, j in ((0, 1), (0, 2), (1, 2)):
        for si in (-1, 1):
            for sj in (-1, 1):
                if rng.random() < 0.85:
                    no = [0.0, 0.0, 0.0]
                    no[i], no[j] = si, sj
                    top_edge = (i == 1 and si > 0) or (j == 1 and sj > 0)
                    w = min(half[i], half[j]) * (rng.uniform(0.12, 0.25) if top_edge else rng.uniform(0.25, 0.45))
                    cut(build.B(*no), (half[i] + half[j] - w) / math.sqrt(2))   # a 45 degree bevel of width w
    for sx in (-1, 1):
        for sy in (-1, 1):
            for sz in (-1, 1):
                if rng.random() < 0.8:
                    m3 = min(a, h / 2, b)
                    w = m3 * (rng.uniform(0.3, 0.5) if sy > 0 else rng.uniform(0.5, 0.8))
                    cut(build.B(sx, sy, sz), (a + h / 2 + b - w) / math.sqrt(3))   # a corner off, square to the diagonal
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-6)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def build_toe(m, rng):
    """Large rough stones on the sea bed along the quay's sea face and its two ends, their tops 8 to 18 cm over the still water."""
    pc = Piece("QuayToe", m, NEAR_TOE)
    lim = pc.limit
    x0, x1, z0, z1 = QUAY
    spots = []
    x = x0 - 0.4
    while x < x1 + 0.5:   # the sea face
        spots.append(("front", x))
        x += rng.uniform(0.7, 1.1)   # closer, since none may now stand on the letter's way (x 3.1 to 5.6)
    z = -79.3
    while z > z0:          # the west end, from where the east spit stops
        spots.append(("west", z))
        z -= rng.uniform(0.9, 1.3)
    z = z0 + 0.2
    while z < -79.5:       # the east end
        spots.append(("east", z))
        z += rng.uniform(0.9, 1.4)
    boxes, hosts, k = [], [], 0
    for face, s in spots:
        a = rng.uniform(0.28, 0.48)       # metres, half its length along the face
        b = rng.uniform(0.22, 0.36)       # half its depth
        # Tops 8 to 18 cm over the still water (any lower and only a wet flat top or
        # a corner shows over the swell); near the door's line no higher than 13 cm, under the doorstep (SILL, 15 cm).
        top = SEA_Y + rng.uniform(0.18, 0.42)
        if face == "front" and abs(s - 5.0) < 4.0:
            top = min(top, SEA_Y + 0.30)
        for _ in range(6):
            if face == "front":
                cx, cz, yaw = s + rng.uniform(-0.2, 0.2), z0 - QUAY_GAP - b * U - rng.uniform(0.0, 0.25), rng.uniform(-0.25, 0.25)
            elif face == "west":
                cx, cz, yaw = x0 - QUAY_GAP - b * U - rng.uniform(0.0, 0.2), s, math.pi / 2 + rng.uniform(-0.25, 0.25)
            else:
                cx, cz, yaw = x1 + QUAY_GAP + b * U + rng.uniform(0.0, 0.2), s, math.pi / 2 + rng.uniform(-0.25, 0.25)
            ring = [(cx + a * U * math.cos(t), cz + a * U * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 12)]
            bed = min(g_lo(px, pz) for px, pz in ring)
            h_u = (top - bed) / 0.78          # a fifth of it under the bed
            bm = hull_stone(lim, a, h_u / U, b, rng)
            read = detail_read(bm, lim)
            place(bm, yaw, (1.0, 0.0, 0.0), rng.uniform(-0.12, 0.12), M(cx, 0.0, cz))
            ys = [g_of(v.co).y * U for v in bm.verts]
            bmesh.ops.translate(bm, vec=build.B(0, (top - max(ys)) / U, 0), verts=bm.verts)
            pts = [(g_of(v.co).x * U + ORIGIN[0], g_of(v.co).z * U + ORIGIN[2]) for v in bm.verts]
            bx = (min(p[0] for p in pts), max(p[0] for p in pts), min(p[1] for p in pts), max(p[1] for p in pts))
            clear = ((bx[3] <= z0 - QUAY_GAP or bx[1] <= x0 - QUAY_GAP or bx[0] >= x1 + QUAY_GAP)
                     and not (bx[0] < x1 + QUAY_GAP and bx[1] > x0 - QUAY_GAP and bx[3] > z0 - QUAY_GAP))
            lowest = min(ys) + (top - max(ys))
            buried = all(lowest < g_lo(px, pz) - 0.05 for px, pz in pts[::3]) or lowest < bed - 0.15
            # nothing on the sea face where the letter climbs out (coast x 3.3 to 5, route.ts lateLetter 34.5 to 36 s)
            off_way = face != "front" or bx[1] < 3.1 or bx[0] > 5.6
            if (clear and buried and off_way and not overlaps(bx, boxes, 0.03) and bx[3] < -78.9
                    and letter_gap(pts[::2]) >= LETTER_CLEAR + 0.2):
                break
            bm.free()
            bm = None
            a, b = a * 0.9, b * 0.9
            s += rng.uniform(-0.3, 0.3)
        if bm is None:
            continue
        clean(bm, 1e-4)
        boxes.append(bx)
        k += 1
        centre = sum((g_of(v.co) for v in bm.verts), Vector()) / len(bm.verts)
        pc.add(f"toe_{k:02d}", bm, "BrookStone", P("t01", "box"), uv="round", centre=centre)
        hosts.append(f"toe_{k:02d}")
    note(f"TOE: {k} stones from {len(spots)} spots")
    return pc, hosts


# --- rows ------------------------------------------------------------------------------------------------------------


def rows_outlet():
    return [
        Listed("o01", "The head wall: random rubble 0.45 m thick across the brook's top end, its back on the culvert's "
               "plane, a round bore clear of the pipe", "A small masonry headwall at a culvert outlet (coast/SIZES.md "
               "section 6). The bore is PIPE_R plus 22 mm; the back is the plane z -41 (OUTLET), so nothing stands "
               "behind it. min_thickness is the rubble over the ring.", 0.12, None),
        Listed("o02", "The arch ring: 13 cut voussoirs round the bore, 0.15 m deep on the face and 0.25 m into the wall",
               "A ring of cut stones round a culvert's mouth; a semicircular ring needs a span-to-thickness under 20 "
               "(APTI Practice Point 22), so 0.15 m over a 0.52 m bore is ample. Bedded, bonded. min_thickness is the "
               "ring's depth.", 0.15, None, held="bonded"),
        Listed("o03", "Coping stones on the wall: 0.12 m thick, overhanging the face and ends 40 mm with a drip, their "
               "tops weathered to the front", "A choice, as the quay's copings (coast/SIZES.md section 4). Bedded, "
               "bonded. min_thickness is the coping's thickness.", 0.12, None, held="bonded"),
        Listed("o04", "Lime mortar filling each joint of the ring, its face struck 3 mm back from the stones' faces",
               "An arch's joints are mortared; an open joint would let light through the ring. "
               "Bonded to the wall. min_thickness is the joint's width less two free sides.", 0.007, None, held="bonded"),
    ]


def rows_bank():
    return [
        Listed("b01", "Water-worn stones from pebbles (25 mm) to boulders (0.42 m) at the toe, in the water, on the "
               "spill and on the spit; some cut high over their widest level, so they show only a low dome",
               "The Udden-Wentworth grain sizes (coast/SIZES.md section 6). Each is bedded in the bank's soil, part "
               "buried by design, so the soil holds it, not its resting face: bonded. In the water each lies in the "
               "land the page's height field draws. min_thickness is the smallest stone's height.",
               0.006, None, held="bonded"),
        Listed("b03", "The bank's soil: the cut face under the brow, the spill down to the water and under it, and the "
               "low shingle spit the bank lowers into at the brook's mouth", "An undercut bank whose overhang is held by "
               "the turf's roots; the failed overhang spills to the toe and shields it (Bank erosion, River bank "
               "failure, coast/SIZES.md section 6). Lies on the land. min_thickness is its thinnest at the waterline.",
               0.03, None),
        Listed("b04", "The turf: the field's sod rising over the bank's brow and rolling over its edge, cut and "
               "overhanging in some stretches, draped down the slope in others", "Turf roots lie in the top 5 to 15 cm "
               "(CSIRO pasture roots; NC State Extension), so the sod holds a lip over the eroded soil. Lies on the "
               "land and on the soil. min_thickness is its depth over the seam.", 0.05, None),
        Listed("b05", "Fine roots hanging from the turf's underside under each overhang, 2 to 4 mm thick, up to "
               "0.15 m long", "Grass and herb roots exposed by an undercut bank. Grown into the turf: bonded. min_thickness is the "
               "tip's diameter.", 0.0012, None, held="bonded"),
        Listed("b08", "Clods of soil fallen from the cut face onto the spill, 30 to 80 mm", "A slumping face drops soil "
               "in clods at its foot (Bank erosion). Each has settled into the wet spill, so the soil holds it: bonded. "
               "min_thickness is the smallest clod's height.", 0.006, None, held="bonded"),
    ]


def rows_toe():
    return [
        Listed("t01", "Large rough stones, 0.4 to 1 m, bedded on the sea bed along the quay's sea face and its ends, "
               "their tops 8 to 18 cm over the still water", "A toe of rock at the foot of a harbour wall "
               "shields it from scour (CIRIA Rock Manual, chapter 6; coast/SIZES.md section 6). Lies on the sea bed. "
               "min_thickness is the smallest stone's height.", 0.3, None),
    ]


def view(near, far, what, hidden=(), hidden_why=""):
    return View(near, f"The take's camera from 24.5 s to 38.83 s, every quarter second (route.ts lateCamera, "
                f"coast/SIZES.md): the nearest eye comes {near} m from {what}, measured on the built parts.",
                hidden=hidden, hidden_why=hidden_why, farthest_m=far,
                farthest_why="the farthest point of the piece from any of those eyes, measured on the built parts")


NO_OUTLINE = ("the kit coast's page (scene/kitcoast.ts) draws its packs as lit materials with no outline pass, so no "
              "drawn line can dash or flip on this piece")


def main() -> None:
    out, scene, style_path = (Path(a) for a in runner.script_args())
    style = load_style(style_path)
    if abs(style.units_per_metre - U) > 1e-9:
        raise ValueError(f"this build turns metres into units at {U}: the style must say so")
    build.reset()
    m = geo.materials(ROLES)
    build.selftest_axes()
    builder = build.PackBuilder(PACK, U, out, None, crease_deg=style.crease_deg)
    rng = random.Random(SEED)
    MARGIN_TABLE[:] = margin_table()
    note(f"MARGIN: the drawn grid stands up to {max(MARGIN_TABLE):.3f} units over the land")

    outlet = Piece("Outlet", m, NEAR_OUTLET)
    angles = build_wall(outlet)
    build_ring(outlet, angles)
    build_mortar(outlet)
    build_coping(outlet, rng)
    west, west_hosts = build_bank(m, random.Random(SEED + 1), -1)
    east, east_hosts = build_bank(m, random.Random(SEED + 2), 1)
    toe, toe_hosts = build_toe(m, random.Random(SEED + 3))

    note(f"SHOWS {len(SHOWS)}: {SHOWS[:12]}")
    print("VIEWS", flush=True)
    bad = []
    for pc in (outlet, west, east, toe):
        near, far, part = pc.distances()
        note(f"VIEW {pc.root.name} nearest {near:.4f} at {part} farthest {far:.3f} (facets use {pc.nearest}); "
              f"{len(pc.tris)} triangles")
        if abs(near - pc.nearest) > 0.05 * pc.nearest:
            bad.append(f"{pc.root.name}: nearest {near:.4f} m, the build's facets use {pc.nearest}: set it")
        pc.far = math.ceil(far * 10) / 10
        pc.report()
    if bad:
        raise ValueError("; ".join(bad))

    origin = ("the brook's middle line (coast x -2.6) at the head wall's back plane (coast z -41, OUTLET), at coast "
              "height 0; +z inland, toward the town")
    builder.register(outlet.root, origin=origin, recipe=Recipe(
                     "assembly", "bars/02-letter/models/coast/coast_bank_build.py: no model-kit bar covers a culvert's "
                     "head wall; built from the assembly rules"),
                     listed=rows_outlet(), done="A small rubble head wall across the brook's top end with a ring of "
                     "13 cut voussoirs round the culvert's bore, mortar in every joint, and four coping stones, its "
                     "back on the culvert's plane.",
                     size_class="piece", kind="headwall", hosts=["wall"],
                     view=view(NEAR_OUTLET, outlet.far, "the bore (the 25.0 s eye, coming out of the pipe)", ("front",),
                               "its +z side is the culvert's plane: the town's pipe meets it there, and nothing of the "
                               "coast stands behind it"))
    for pc, hosts, word in ((west, west_hosts, "west"), (east, east_hosts, "east")):
        builder.register(pc.root, origin=origin, recipe=Recipe(
                         "assembly", f"bars/02-letter/models/coast/coast_bank_build.py: the brook's {word} bank; no "
                         "model-kit bar covers a bank; built from the assembly rules"),
                         listed=rows_bank(), done=f"The brook's {word} bank from the head wall to the mouth: turf "
                         "rolling over an uneven brow, a cut soil face with roots, soil spilling to the water, stones "
                         "of many sizes at the toe and in the water, and a shingle spit sloping under the sea.",
                         size_class="piece", kind="bank", hosts=hosts,
                         view=view(NEAR_BANK[pc.root.name], pc.far, f"the {word} bank's toe"),
                         outlined=False, outlined_why=NO_OUTLINE)
    builder.register(toe.root, origin=origin, recipe=Recipe(
                     "assembly", "bars/02-letter/models/coast/coast_bank_build.py: the quay's rubble toe; no model-kit "
                     "bar covers rock armour; built from the assembly rules"),
                     listed=rows_toe(), done="Large rough stones bedded along the foot of the quay's sea face and its "
                     "two ends, clear of the letter's way up the quay.",
                     size_class="piece", kind="toe", hosts=toe_hosts,
                     view=view(NEAR_TOE, toe.far, "a stone of the toe"), outlined=False, outlined_why=NO_OUTLINE)
    pieces = ["Outlet", "BankWest", "BankEast", "QuayToe"]
    pack = builder.finish(pieces)
    export_pieces(pack, scene, pieces=pieces)

    town = tuple(round(v, 6) for v in TOWN)
    here = tuple(round(v, 6) for v in ORIGIN)
    q = (0.0, 0.0, 0.0, 1.0)
    layout = Layout(name=LAYOUT, frame="gltf", stands={}, placements={
        "quay": LayoutPlacement("quay", "coast_cottage", "Quay", town, q),
        "step": LayoutPlacement("step", "coast_cottage", "Step", town, q, rests_on="quay"),
        "cottage": LayoutPlacement("cottage", "coast_cottage", "Cottage", town, q, rests_on="step"),
        "door": LayoutPlacement("door", "coast_cottage", "Door", town, q, rests_on="cottage"),
        "outlet": LayoutPlacement("outlet", PACK, "Outlet", here, q),
        "bank_west": LayoutPlacement("bank_west", PACK, "BankWest", here, q),
        "bank_east": LayoutPlacement("bank_east", PACK, "BankEast", here, q),
        "quay_toe": LayoutPlacement("quay_toe", PACK, "QuayToe", here, q),
    })
    (scene / "layouts").mkdir(parents=True, exist_ok=True)
    write_layout(layout, scene / "layouts" / f"{LAYOUT}.json")
    runner.done()


main()
