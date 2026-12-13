"""Build the `coast_cottage` pack in Blender: the shore cottage at the end of bar 02's coast and the quay it stands on.

    blender --background --python coast_cottage_build.py -- <out folder> <scene folder> <style.json>

Four pieces, placed in the layout `coast` at one point (the door's middle, on its outer face, at the doorstep's
level: coast (5, -10.25, -80.5)), split by how close the take's eye comes to them (coast/SIZES.md section 5):

- `Quay`: a rubble core, a face of large blocks in two courses on the sea and brook sides, and separate coping
  stones on it.
- `Step` (rests on the quay): the quay's top inside the copings: a bed course, the paving round the cottage and the
  threshold stone. The eye skims the threshold at 25 mm at 38.8 s and comes no nearer than 63 mm to the quay's
  other stones, so they keep sane facet counts. The cottage stands on it, which keeps the cottage and the quay
  (joined only through it) apart.
- `Cottage` (rests on the step): four random rubble walls 0.6 m thick with a rough footing course, dressed quoins
  at the four corners, dressed margins, piers, sills and lintels round three front windows, a small back window
  and the door; sash and case windows (the lane's, after the first room's window_build.py); a 40 degree roof on a
  timber deck with its field in one surface (the paint-kit slate picture) and three courses of real slates at
  each eaves, a stone ridge, skews with putts on both gables, a stack on each gable with a cope and clay pots,
  cast-iron half-round gutters on hoops, and two downpipes with shoes.
- `Door` (rests on the cottage): a ledged plank door in its frame, with strap hinges on knuckles and a thumb
  latch. The gap under it (52 mm) is left open: the page draws the room through it.

Units and frame: every length is in metres (coast/SIZES.md says where each comes from) and is turned into coast
units once, by 2.3 a metre, after its texture coordinates are made in metres. glTF axes: x 0 the door's middle
(+x east, away from the brook), y 0 the doorstep's level (SILL), z 0 the door's outer face (+z inland; the
cottage's front faces -z, the sea). Every stone a mason lays one by one is its own part with rounded arrises; sizes
vary by millimetres from one fixed seed.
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
import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402

import geo  # noqa: E402

from model_kit.blender import build, runner  # noqa: E402
from model_kit.blender.export import export_pieces  # noqa: E402
from model_kit.core.manifest import Layout, LayoutPlacement, Listed, Recipe, View  # noqa: E402
from model_kit.core.units import load_style  # noqa: E402
from model_kit.core.writer import write_layout  # noqa: E402

PACK, LAYOUT = "coast_cottage", "coast"
U = 2.3  # coast units a metre (coast/SIZES.md: the 2.0 m door is 4.6 units); main() checks it against the style
TOWN = (5.0, -10.25, -80.5)  # (DOOR.x, SILL, DOOR.z): every piece's origin in the coast
SEED = 2028

ROLES = {  # linear base colour, roughness. The page maps each slot to a paint-kit picture set or a plain colour.
    "Rubble": ((0.30, 0.27, 0.23), 0.9),       # random rubble walls with lime joints
    "Stone": ((0.38, 0.33, 0.26), 0.85),       # one dressed sandstone (quoins, margins, sills, copings, skews)
    "Slate": ((0.09, 0.10, 0.11), 0.6),        # the roof's field and its eaves slates
    "Flags": ((0.30, 0.27, 0.23), 0.8),        # the quay's paving
    "PaintedWood": ((0.03, 0.07, 0.05), 0.5),  # the door, its frame, the window cases and sashes, the eaves board
    "Glass": ((0.02, 0.03, 0.05), 0.1),
    "Iron": ((0.02, 0.02, 0.02), 0.45),        # gutters, downpipes, hinges, latch: black-painted cast iron
    "Clay": ((0.32, 0.12, 0.06), 0.8),         # chimney pots
}

# --- the take's eyes (route.ts lateCamera, local metres; coast/SIZES.md). The coast is drawn from about 24 s to
# 38.83 s; these are its eyes every quarter second, and the last frame before the room takes over.
EYES = [  # read with Node from dist/ (coast/SIZES.md); t = 24.5 s, 24.75 s, ... 38.75 s, 38.83 s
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

# --- the plan (coast/SIZES.md) ----------------------------------------------------------------------------
H = 7 / 2.3                   # the eaves: the walls' top over the doorstep (HOUSE.eaves)
XW, XE = -4 / 2.3, 10 / 2.3   # the gables' outer faces (HOUSE.x0, x1)
ZF, ZB = -0.15, 7 / 2.3       # the front's face (0.15 m in front of the code's, for the door's reveal) and the back's
WT = 0.60                     # the walls' thickness
XWI, XEI = XW + WT, XE - WT
ZFI, ZBI = ZF + WT, ZB - WT
FOOT = -0.25                  # the walls' foot: on the quay's core, under the paving
PITCH = math.radians(40)
SINP, COSP, TANP = math.sin(PITCH), math.cos(PITCH), math.tan(PITCH)
ZR = (ZF + ZB) / 2            # the ridge's line
HR = ZR - ZF                  # from either face to the ridge, in plan
DECK = 0.10                   # rafters and sarking, square to the slope
EAVES = 0.065                 # the deck's projection past the wall's face (sprockets and eaves board), in plan
SL = 0.008                    # one slate
FIELD = 4 * SL                # the slate field's surface over the deck
RAKE_UP = 0.08                # the skews stand this far over the slates

DW = 2.1 / 2.3 / 2            # half the door (DOOR.w)
DH = 2.0                      # the door's head (DOOR.h)
GAP = 0.12 / 2.3              # the gap under the door (DOOR.gap)
POST = 0.07                   # the door frame's posts
FX = DW + POST                # the frame's outer edge: the reveal's face
HEAD = 4.8 / 2.3              # the frame head's top: the lintel's bed, level with the windows' heads (Y1)
THR = 0.425                   # half the threshold stone; the posts stand 31.5 mm clear of it on the wall

Y0, Y1 = 2.2 / 2.3, 4.8 / 2.3  # the front windows' opening (WIN y 2.2 to 4.8 over SILL)
W1 = ((1.6 - 5) / 2.3, (3.4 - 5) / 2.3)
W2 = ((9.6 - 5) / 2.3, (11.4 - 5) / 2.3)
W3 = ((12.4 - 5) / 2.3, (14.2 - 5) / 2.3)
SILL_H, SILL_PROUD = 0.12, 0.06
LINT_H, LINT_PROUD = 0.28, 0.03
BACKWIN = (0.50, 1.05, 1.10, 1.85)  # the small back window (a choice)

QX0, QX1 = -2.0, 10.6 / 2.3          # the quay (the code's block)
QZ0, QZ1 = -2.1 / 2.3, 7.4 / 2.3
QY0 = -2.25 / 2.3
QTOP = -0.30                  # the quay's core and face under the bed course
COPE_FRONT, COPE_SIDE, COPE_OVER = 0.50, 0.17, 0.04
FOOT_PROUD, FOOT_TOP = 0.06, 0.25
JOINT, LAID = 0.008, 0.005
EASE = 0.0005                 # a stone's free side stands this far off its hole (crossings reads flush faces, REPORT)

SEG_SHARE = 1.2  # the lane's 2.0 left the coast's rounds 10 to 20 per cent over the detail check's gap; the check
# calls a round too fine only under a quarter of it, and 1.2 lands every round between 0.3 and 0.6 of it


# --- solids --------------------------------------------------------------------------------------------------


def vert(bm, p):
    return bm.verts.new(build.B(*p))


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


def prism_x(loop_yz, x0, x1):
    return sweep([[(x0, y, z) for y, z in loop_yz], [(x1, y, z) for y, z in loop_yz]])


def prism_y(loop_xz, y0, y1):
    return sweep([[(x, y0, z) for x, z in loop_xz], [(x, y1, z) for x, z in loop_xz]])


def prism_z(loop_xy, z0, z1):
    return sweep([[(x, y, z0) for x, y in loop_xy], [(x, y, z1) for x, y in loop_xy]])


def g_of(v):
    return Vector((v.x, v.z, -v.y))


def segs(radius, limit, angle_deg=90.0, mult=1):
    """The fewest facets for a round of `radius` turning `angle_deg`, so a facet's gap to its curve is under the
    eye's `limit` (as the lane's builds), rounded up to a multiple of `mult`."""
    phi = math.degrees(math.acos(max(-1.0, 1 - limit / radius)))
    n = max(1, math.ceil(angle_deg / phi / SEG_SHARE))
    return max(mult, math.ceil(n / mult) * mult)


def round_arrises(bm, radius, limit, hidden=lambda n, c: False):
    """Round every sharp edge (over 40 degrees) by `radius`, but not the edges of a face `hidden(normal, centre)`
    calls hidden (glTF): a face that lies on another stone, in the wall or in the ground."""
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


DRIP = 0.010  # an overhang's underside steps up this far where the stone's bed ends with its host


def step_bed(bm, bed_y, inside, cuts, rise=DRIP):
    """Lift a stone's bed where it overhangs its host, as a mason cuts a drip: split the stone along each cut
    (axis "x" or "z", the plane, +1 or -1 the side the overhang lies) and again 0.5 mm further out, then raise every
    vertex of the bed (`bed_y(g)` gives the bed's height under a glTF point) that lies outside `inside(g)` by `rise`.
    The gate's bearing check reads any bed reaching past its host's outline as an overhang."""
    for axis, value, out in cuts:
        for v in (value, value + out * 0.0005):
            co, no = (build.B(v, 0, 0), (1, 0, 0)) if axis == "x" else (build.B(0, 0, v), (0, 1, 0))
            geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
            bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=no)
    for v in bm.verts:
        g = g_of(v.co)
        if abs(g.y - bed_y(g)) < 1e-6 and not inside(g):
            v.co = build.B(g.x, g.y + rise, g.z)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def under_bed(bed_y, rise=DRIP):
    """Hidden faces of a stone with a stepped bed: its bed, its soffits and the risers between them."""
    return lambda n, c: n.y < -0.5 or c.y < bed_y(c) + rise + 1e-6


def runs(rng, a, b, lo, hi, gap):
    """Stones laid from a to b, each lo to hi long, with `gap` joints; the last one takes what is left."""
    out, s = [], a
    while b - s > hi + lo:
        n = round(rng.uniform(lo, hi), 3)
        out.append((s, s + n))
        s += n + gap
    if b - s > hi:
        m = round((s + b - gap) / 2, 3)
        out += [(s, m), (m + gap, b)]
    else:
        out.append((s, b))
    return out


def clear_of(stones, lower, clear=0.05):
    """Move a course's joints at least `clear` off the joints of the course under it."""
    joints = [(e + s) / 2 for (_, e), (s, _) in zip(lower, lower[1:])]
    out = [list(st) for st in stones]
    for i in range(len(out) - 1):
        mid = (out[i][1] + out[i + 1][0]) / 2
        near = [j for j in joints if abs(mid - j) < clear]
        if near:
            to = near[0] + clear if mid >= near[0] else near[0] - clear
            out[i][1] += to - mid
            out[i + 1][0] += to - mid
    return [tuple(round(v, 4) for v in st) for st in out]


def jitter(rng, mm):
    return rng.uniform(-mm, mm) / 1000


def unwrap_wall(bm, seed):
    """Texture coordinates in metres for a wall body: u runs level along each face, v up it, so the rubble's beds
    lie level whichever way the wall faces; u and v along the plan on level faces."""
    import zlib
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


def unwrap_slope(bm, seed, sgn):
    """Texture coordinates in metres for a roof surface: u along the eaves (x), v up the slope, so the slate
    picture's courses run level along the roof."""
    import zlib
    layer = bm.loops.layers.uv.new("UVMap")
    n = zlib.crc32(seed.encode())
    du = (n % 997) / 997 * 3
    for f in bm.faces:
        for loop in f.loops:
            p = g_of(loop.vert.co)
            h = sgn * (p.z - (ZF if sgn > 0 else ZB))
            loop[layer].uv = (p.x + du, h / COSP + (p.y - H - h * TANP) * SINP)
    return bm


def tri_distances(eye, tris):
    """The nearest and farthest distance from `eye` to the triangles `tris` (n x 3 x 3), exact (Ericson's
    closest point on a triangle, vectorised), and the nearest triangle's index."""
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


# --- one piece at a time --------------------------------------------------------------------------------------


class Piece:
    def __init__(self, name, m, nearest):
        self.root = build.piece(name)
        self.root.location = build.B(*TOWN)  # the piece stands where the layout places it
        self.m = m
        self.names = {}
        self.tris = []
        self.owner = []  # the part each triangle belongs to
        self.nearest = nearest
        self.limit = nearest * math.tan(math.radians(1 / 60))  # the gap the eye resolves at the nearest eye

    def add(self, name, bm, mat, p, uv="part"):
        big = [f for f in bm.faces if len(f.verts) > 4]
        if big:
            bmesh.ops.triangulate(bm, faces=big, quad_method="BEAUTY", ngon_method="BEAUTY")
        if uv == "wall":
            unwrap_wall(bm, "cottage")
        elif uv in ("front", "back"):
            unwrap_slope(bm, name, 1 if uv == "front" else -1)
        else:
            geo.unwrap(bm, name)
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


P = geo.props


def facade(face, out):
    """Hidden faces of a stone set in a wall whose face is at z `face`, its outside toward `out` (-1 the front, +1
    the back): the face against the wall, and the side faces' parts inside the wall."""
    return lambda n, c: n.z * out < -0.9 or (abs(n.x) > 0.9 and (c.z - face) * out < -1e-6)


def facade_bottom(face, out):
    h = facade(face, out)
    return lambda n, c: h(n, c) or n.y < -0.9


def plan_box(x0, x1, z0, z1, face, out):
    """A rectangle in plan with a corner where it crosses the wall's face, so its side faces split into the part in
    the wall (hidden) and the part standing proud."""
    zs = sorted((z0, z1))
    cut = zs[0] < face < zs[1]
    left = [(x0, zs[1])] + ([(x0, face)] if cut else []) + [(x0, zs[0])]
    right = [(x1, zs[0])] + ([(x1, face)] if cut else []) + [(x1, zs[1])]
    return left + right


def wall_stone(x0, x1, y0, y1, face, out, proud):
    """A dressed stone through the wall's depth, standing `proud` of its face."""
    zi = face - out * WT
    zo = face + out * proud
    return prism_y(plan_box(x0, x1, min(zi, zo), max(zi, zo), face, out), y0, y1)


# --- the quay ---------------------------------------------------------------------------------------------------

NEAR_QUAY = 0.0634  # the 38.25 s eye over coping_front_02 (the build's VIEW line)
NEAR_STEP = 0.0248
NEAR_COTTAGE = 0.43
NEAR_DOOR = 0.0334


def build_quay(m, rng):
    pc = Piece("Quay", m, NEAR_QUAY)
    lim = pc.limit
    # the core: rubble behind the face, under the bed course
    core_x0, core_x1 = QX0 + 0.196, QX1 - 0.196
    pc.add("quay_core", geo.box(core_x0, core_x1, QY0, QTOP, QZ0 + COPE_FRONT, QZ1), "Rubble", P("q01", "box"))
    # the face: two courses of large blocks, set back COPE_OVER under the coping, on the sea (front) and on both
    # sides, joints broken course on course
    y_c = [(QY0, QY0 + 0.36), (QY0 + 0.36, QTOP)]  # bedded on each other (the joint is mortar)
    front_lower = None
    for k, (ya, yb) in enumerate(y_c):
        row = runs(rng, QX0 + COPE_OVER, QX1 - COPE_OVER, 0.9, 1.5, JOINT)
        if front_lower is not None:
            row = clear_of(row, front_lower, 0.15)
        for i, (a, b) in enumerate(row):
            bm = round_arrises(prism_y([(a, QZ0 + COPE_FRONT), (b, QZ0 + COPE_FRONT), (b, QZ0 + COPE_OVER),
                                        (a, QZ0 + COPE_OVER)], ya, yb), 0.015, lim,
                               lambda n, c: n.z > 0.9 or abs(n.y) > 0.9)
            if k == 0:
                p = P("q02", "box", "quay_core")
            else:
                under = [f"face_front_1_{j + 1:02d}" for j, (c0, c1) in enumerate(front_lower)
                         if min(b, c1) - max(a, c0) > 0.01]
                p = P("q02", "box", under[0]) if len(under) == 1 else P("q02", "box", rests_on=under)
            p["group"] = "q02_front"
            pc.add(f"face_front_{k + 1}_{i + 1:02d}", bm, "Stone", p)
        front_lower = row
    side_top = {}
    for side, (xo, xi) in (("west", (QX0 + COPE_OVER, core_x0)), ("east", (QX1 - COPE_OVER, core_x1))):
        lower = None
        for k, (ya, yb) in enumerate(y_c):
            row = runs(rng, QZ0 + COPE_FRONT + JOINT, QZ1, 0.9, 1.5, JOINT)
            if lower is not None:
                row = clear_of(row, lower, 0.15)
            for i, (a, b) in enumerate(row):
                x0, x1 = sorted((xo, xi))
                out = -1 if side == "west" else 1
                bm = round_arrises(prism_y([(x0, a), (x1, a), (x1, b), (x0, b)], ya, yb), 0.015, lim,
                                   lambda n, c, out=out: (n.x * out < -0.9 or abs(n.y) > 0.9 or (n.z > 0.9 and c.z > QZ1 - 1e-4)
                                                         or (n.z < -0.9 and c.z < QZ0 + COPE_FRONT + 0.05)))
                if k == 0:
                    p = P("q02", "box", "quay_core")
                else:
                    under = [f"face_{side}_1_{j + 1:02d}" for j, (c0, c1) in enumerate(lower) if min(b, c1) - max(a, c0) > 0.01]
                    p = P("q02", "box", under[0]) if len(under) == 1 else P("q02", "box", rests_on=under)
                p["group"] = f"q02_{side}"
                pc.add(f"face_{side}_{k + 1}_{i + 1:02d}", bm, "Stone", p)
            lower = row
        side_top[side] = row

    # the copings: separate stones on the face, 0.30 m thick, overhanging it by 40 mm, their tops at the quay's level
    # or a few mm under it (worn), the outer arris worn round. The side copings are 0.17 m wide, so they stand 31 mm
    # off the cottage's footing (the gap is the bed's and the paving's, below and beside)
    fx_lo, fx_hi, fz_lo = QX0 + COPE_OVER, QX1 - COPE_OVER, QZ0 + COPE_OVER  # the face blocks' outer faces
    RQ = 0.0155  # the blocks' vertical arrises are rounded 15 mm: their tops' corners are not square
    cuts = [("x", fx_lo, -1), ("x", fx_hi, 1), ("z", fz_lo, -1), ("x", fx_lo + RQ, -1), ("x", fx_hi - RQ, 1),
            ("z", fz_lo + RQ, -1)]

    def on_face(g):
        if not (fx_lo - 1e-6 <= g.x <= fx_hi + 1e-6 and g.z >= fz_lo - 1e-6):
            return False
        return not (g.z < fz_lo + RQ - 1e-6 and (g.x < fx_lo + RQ - 1e-6 or g.x > fx_hi - RQ + 1e-6))
    bed = lambda g: QTOP  # noqa: E731

    def cope(name, x0, x1, z0, z1, hosts):
        top = -rng.uniform(0.0, 0.003)
        bm = prism_y([(x0, z0), (x1, z0), (x1, z1), (x0, z1)], QTOP, top)
        bm = step_bed(bm, bed, on_face, [c for c in cuts if c[0] == "x" and x0 < c[1] < x1]
                      + [c for c in cuts if c[0] == "z" and z0 < c[1] < z1])
        bm = round_arrises(bm, 0.03, lim, under_bed(bed))
        p = P("q03", "box", hosts[0]) if len(hosts) == 1 else P("q03", "box", rests_on=hosts)
        pc.add(name, bm, "Stone", p)

    for i, (a, b) in enumerate(clear_of(runs(rng, QX0, QX1, 0.9, 1.3, 0.006), front_lower, 0.1)):
        under = [f"face_front_2_{j + 1:02d}" for j, (c0, c1) in enumerate(front_lower) if min(b, c1) - max(a, c0) > 0.01]
        cope(f"coping_front_{i + 1:02d}", a, b, QZ0, QZ0 + COPE_FRONT, under)
    for side, (x0, x1) in (("west", (QX0, QX0 + COPE_SIDE)), ("east", (QX1 - COPE_SIDE, QX1))):
        for i, (a, b) in enumerate(runs(rng, QZ0 + COPE_FRONT + JOINT, QZ1, 0.9, 1.3, 0.006)):
            under = [f"face_{side}_2_{j + 1:02d}" for j, (c0, c1) in enumerate(side_top[side])
                     if min(b, c1) - max(a, c0) > 0.01]
            cope(f"coping_{side}_{i + 1:02d}", x0, x1, a, b, under)

    # Step: the quay's top inside the copings, its own piece. The eye skims the threshold at 25 mm and comes no
    # nearer than NEAR_QUAY to the quay's other stones; and the cottage stands on it, so the cottage and the quay
    # (which must keep 25 mm apart, being joined only through it) never touch.
    st = Piece("Step", m, NEAR_STEP)
    px0, px1 = QX0 + COPE_SIDE + 0.006, QX1 - COPE_SIDE - 0.006
    pz0 = QZ0 + COPE_FRONT + 0.006
    # the bed: a 50 mm course of lime and levelling stones on the core and the face's top, under all the rest
    # (the threshold goes through it to the core: a thick stone set on the quay itself)
    bxs, bzs = [px0, -THR - LAID, THR + LAID, px1], [pz0, -0.35 - LAID, 0.10 + LAID, QZ1]
    st.add("bed", plan_plate(bxs, bzs, QTOP, FOOT, lambda i, j: not (i == 1 and j == 1)), "Rubble", P("q06", "box"))
    # the paving: one slab of flags (the paint-kit picture) round the cottage's footing with 5 mm joints, carried to
    # the wall's face where the footing breaks at the door, with the threshold's place cut out
    fx0, fx1 = XW - FOOT_PROUD - LAID, XE + FOOT_PROUD + LAID
    # the notch at the door runs between the front footing's two ends (W1's right side and the door's right
    # margin, a joint out), 5 mm off each
    xs = [px0, fx0, W1[1] - JOINT + LAID, -(THR + LAID), THR + LAID, FX + 0.24 + JOINT - LAID, fx1, px1]
    zs = [pz0, -0.355, ZF - FOOT_PROUD - LAID, ZF - EASE, ZB + FOOT_PROUD + LAID, QZ1]

    def solid(i, j):
        if j in (0, 4):
            return True
        if j == 1:
            return i != 3
        if j == 2:
            return i in (0, 2, 4, 6)
        return i in (0, 6)
    st.add("paving", plan_plate(xs, zs, FOOT, 0.0, solid), "Flags", P("q04", "box", "bed"))
    # the threshold: one stone under the door, from 0.2 m in front of the wall's face to 0.1 m behind the door; its
    # top at the doorstep's level, its front arris worn round (a 3 mm fall across the top read to the detail check
    # as a coarse curve)
    loop = [(QTOP, -0.35), (QTOP, 0.10), (0.0, 0.10), (0.0, -0.35)]
    bm = round_arrises(prism_x(loop, -THR, THR), 0.025, st.limit, lambda n, c: n.y < -0.9 or n.z > 0.9)
    st.add("threshold", bm, "Stone", P("q05", "box"))  # 0.30 m thick, through the bed, on the quay's core
    return pc, st


def plan_plate(xs, zs, y0, y1, solid):
    """A slab over the plan grid `xs` x `zs` from y0 to y1; `solid(i, j)` keeps a cell."""
    bm = geo.plate(xs, zs, y0, y1, lambda i, j: not solid(i, j))
    for v in bm.verts:  # geo.plate builds in glTF (x, y=z, z=y): swap y and z, which mirrors it, so turn it out
        g = g_of(v.co)
        v.co = build.B(g.x, g.z, g.y)
    bmesh.ops.reverse_faces(bm, faces=bm.faces)
    return bm


# --- the cottage ------------------------------------------------------------------------------------------------


def build_cottage(m, rng):
    pc = Piece("Cottage", m, NEAR_COTTAGE)
    lim = pc.limit
    fh = facade(ZF, -1)
    bh = facade(ZB, 1)

    # --- the stones round the front openings (x0, x1, y0, y1), worked out first: the wall's holes follow them
    wide = (0.16, 0.24)          # the margins' long and short stones, turn about
    sill_y0 = Y0 - SILL_H
    lint_y1 = Y1 + LINT_H
    pier1 = (W1[1], -FX)         # between window 1 and the door: one column of dressed stones
    pier23 = (W2[1], W3[0])      # between windows 2 and 3
    front_stones = []            # (name, x0, x1, y0, y1, kind)

    def column(tag, x0, x1, y0, y1, n, widths=None, side=1):
        """A column of n stones from y0 to y1. `widths` (turn about) narrows the stones from the x1 side (side +1)
        or the x0 side (side -1); the hole takes the widest."""
        hs = [y0 + (y1 - y0) * i / n for i in range(n + 1)]
        for k, (a, b) in enumerate(zip(hs, hs[1:])):
            if widths:
                w = widths[k % 2]
                xa, xb = (x1 - w, x1) if side > 0 else (x0, x0 + w)
            else:
                xa, xb = x0, x1
            front_stones.append((f"margin_{tag}_{k + 1}", xa, xb, a, b))

    column("pier1", *pier1, 0.0, HEAD, 4)
    column("door_r", FX, FX + 0.24, 0.0, HEAD, 4, wide, side=-1)
    column("w2_l", W2[0] - 0.24, W2[0], Y0, Y1, 2, wide, side=1)
    column("pier23", *pier23, sill_y0, Y1, 3)
    # two long lintels: one over window 1, its pier and the door; one over windows 2 and 3 and their pier
    lintA = (W1[0], FX + 0.24)
    lintB = (W2[0] - 0.24, W3[1])

    holes = [(W1[0], W1[1], sill_y0, Y1), (*lintA, Y1, lint_y1), (-FX, FX, 0.0, HEAD),
             (-(THR + LAID), THR + LAID, FOOT, 0.0), (W2[0] - 0.10, W2[1], sill_y0, Y0), (W2[0], W2[1], Y0, Y1),
             (*lintB, Y1, lint_y1), (W3[0], W3[1], sill_y0, Y1)]
    holes += [(s[1], s[2], s[3], s[4]) for s in front_stones]
    xs = sorted({XW, XE, *(h[0] for h in holes), *(h[1] for h in holes)})
    ys = sorted({FOOT, H, *(h[2] for h in holes), *(h[3] for h in holes)})

    def hole_of(holes, xs, ys):
        def hole(i, j):
            xm, ym = (xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2
            return any(a < xm < b and y0 < ym < y1 for a, b, y0, y1 in holes)
        return hole
    pc.add("wall_front", geo.plate(xs, ys, ZF, ZFI, hole_of(holes, xs, ys)), "Rubble", P("c01", "box"), uv="wall")

    # the back wall and its small window: margins each side (long and short), a sill and a lintel
    bx0, bx1, by0, by1 = BACKWIN
    back_stones = []
    for k in range(2):
        hs = [by0, (by0 + by1) / 2, by1]
        w = wide[k % 2]  # short over the sill, long under the lintel, both sides
        back_stones.append((f"margin_back_l_{k + 1}", bx0 - w, bx0, hs[k], hs[k + 1]))
        back_stones.append((f"margin_back_r_{k + 1}", bx1, bx1 + w, hs[k], hs[k + 1]))
    # the sill's horns and the lintel's bearings end with the margins on them: a stone face left lying flush on the
    # wall's hole reads to the crossings check as a crossing
    bsill = (bx0 - wide[0], bx1 + wide[0])
    blint = (bx0 - wide[1], bx1 + wide[1])
    bholes = [(bsill[0], bsill[1], by0 - SILL_H, by0), (bx0, bx1, by0, by1), (blint[0], blint[1], by1, by1 + LINT_H)]
    bholes += [(s[1], s[2], s[3], s[4]) for s in back_stones]
    xs = sorted({XW, XE, *(h[0] for h in bholes), *(h[1] for h in bholes)})
    ys = sorted({FOOT, H, *(h[2] for h in bholes), *(h[3] for h in bholes)})
    pc.add("wall_back", geo.plate(xs, ys, ZBI, ZB, hole_of(bholes, xs, ys)), "Rubble", P("c01", "box"), uv="wall")
    # the gables' lower walls between the front and the back
    pc.add("wall_west", geo.box(XW, XWI, FOOT, H, ZFI, ZBI), "Rubble", P("c01", "box"), uv="wall")
    pc.add("wall_east", geo.box(XEI, XE, FOOT, H, ZFI, ZBI), "Rubble", P("c01", "box"), uv="wall")

    # the wall-heads: the front and back walls built up under the roof's deck, between the gables
    for tag, zf, sgn in (("front", ZF, 1), ("back", ZB, -1)):
        loop = [(H, zf), (H, zf + sgn * WT), (H + WT * TANP, zf + sgn * WT)]
        pc.add(f"wallhead_{tag}", prism_x(loop, XWI, XEI), "Rubble",
               P("c01", "extrude", f"wall_{tag}"), uv="wall")

    # the gables' heads: from the eaves to the stack, their raking top RAKE_UP over the slates, with a level seat
    # at each foot for the putt and one at the ridge for the stack
    ytop = lambda h: H + (DECK + FIELD) / COSP + h * TANP  # noqa: E731 - the slate field's top, h in from a face
    rake = lambda h: ytop(h) + RAKE_UP  # noqa: E731
    PUTT_L, STACK_H = 0.35, 0.40
    seat_p = H + 0.10
    seat_s = rake(HR - STACK_H)

    def gable_loop():
        pts = [(H, ZF), (H, ZB), (seat_p, ZB), (seat_p, ZB - PUTT_L)]
        pts += [(rake(PUTT_L), ZB - PUTT_L), (seat_s, ZR + STACK_H), (seat_s, ZR - STACK_H),
                (rake(PUTT_L), ZF + PUTT_L), (seat_p, ZF + PUTT_L), (seat_p, ZF)]
        return pts
    for tag, (x0, x1) in (("west", (XW, XWI)), ("east", (XEI, XE))):
        pc.add(f"gablehead_{tag}", prism_x(gable_loop(), x0, x1), "Rubble",
               P("c01", "extrude", rests_on=["wall_front", f"wall_{tag}", "wall_back"]), uv="wall")

    hosts = ["wall_front", "wall_back", "wall_west", "wall_east"]

    # --- the footing: rough stones along every face, 0.25 m over the quay, 60 mm proud, broken at the door
    def footing(tag, along, a, b, face, out, wall):
        for k, (s0, s1) in enumerate(runs(rng, a, b, 0.45, 0.85, JOINT)):
            top = FOOT_TOP - rng.uniform(0.0, 0.012)
            pr = FOOT_PROUD - rng.uniform(0.0, 0.008)
            sec = [(FOOT, 0.0), (FOOT, pr), (top - 0.02, pr), (top, 0.0)]  # (y, t): a weathered top
            if along == "x":
                bm = prism_x([(y, face + out * t) for y, t in sec], s0, s1)
                hid = lambda n, c, out=out: n.z * out < -0.9 or n.y < -0.9  # noqa: E731
            else:
                bm = prism_z([(face + out * t, y) for y, t in sec], s0, s1)
                hid = lambda n, c, out=out: n.x * out < -0.9 or n.y < -0.9  # noqa: E731
            bm = round_arrises(bm, 0.025, lim, hid)
            p = P("c02", "extrude")  # on the step's bed, beside `wall`
            p["group"] = f"c02_{tag}"
            pc.add(f"footing_{tag}_{k + 1:02d}", bm, "Stone", p)
    footing("front_w", "x", XW - FOOT_PROUD, pier1[0] - JOINT, ZF, -1, "wall_front")
    footing("front_e", "x", FX + 0.24 + JOINT, XE + FOOT_PROUD, ZF, -1, "wall_front")
    footing("back", "x", XW - FOOT_PROUD, XE + FOOT_PROUD, ZB, 1, "wall_back")
    footing("west", "z", ZF + JOINT, ZB - JOINT, XW, -1, "wall_west")
    footing("east", "z", ZF + JOINT, ZB - JOINT, XE, 1, "wall_east")

    # --- the quoins: L-shaped stones round each corner, 25 mm proud of both faces, courses from the footing to the
    # eaves, long and short legs (0.40 and 0.22 m) turn about. Beside a window the front leg runs to the opening.
    PQ, QL, QS = 0.025, 0.40, 0.22
    nq = round((H - FOOT_TOP) / 0.30)
    hq = [FOOT_TOP + (H - FOOT_TOP) * i / nq for i in range(nq + 1)]
    corners = (("fw", XW, ZF, 1, -1, W1[0]), ("fe", XE, ZF, -1, -1, W3[1]), ("bw", XW, ZB, 1, 1, None),
               ("be", XE, ZB, -1, 1, None))
    for tag, cx, cz, ex, nz, win in corners:
        nx, ez = -ex, -nz
        for k, (y0, y1) in enumerate(zip(hq, hq[1:])):
            lx, lz = (QL, QS) if k % 2 == 0 else (QS, QL)
            lx += jitter(rng, 8)
            lz += jitter(rng, 8)
            if win is not None and y1 > sill_y0 and y0 < lint_y1:
                lx = abs(win - cx) - EASE
            loop = [(cx + ex * lx, cz), (cx + ex * lx, cz + nz * PQ), (cx + nx * PQ, cz + nz * PQ),
                    (cx + nx * PQ, cz + ez * lz), (cx, cz + ez * lz), (cx, cz)]
            bm = round_arrises(prism_y(loop, y0, y1), 0.015, lim,
                               lambda n, c, nx=nx, nz=nz: n.z * nz < -0.9 or n.x * nx < -0.9)
            wall = "wall_front" if nz < 0 else "wall_back"
            p = P("c03", "extrude", wall)
            p["group"] = f"c03_{tag}"
            pc.add(f"quoin_{tag}_{k + 1:02d}", bm, "Stone", p)

    # --- the front's dressings: margins and piers (flush), sills (60 mm proud, weathered), lintels (30 mm proud)
    def sill(name, x0, x1, face, out, host):
        y_top = Y0 if face == ZF else BACKWIN[2]
        y_bot = y_top - SILL_H
        sec = [(y_bot, -WT), (y_bot, 0.0), (y_bot + 0.012, 0.0), (y_bot + 0.012, SILL_PROUD),
               (y_top - 0.03, SILL_PROUD), (y_top, 0.02), (y_top, -WT)]
        bm = prism_x([(y, face + out * t) for y, t in sec], x0, x1)
        bm = round_arrises(bm, 0.012, lim, facade_bottom(face, out))
        p = P("c05", "extrude", host)
        p["group"] = f"c05_{'front' if out < 0 else 'back'}"
        pc.add(name, bm, "Stone", p)

    def stone(name, x0, x1, y0, y1, face, out, proud, row, p):
        bm = round_arrises(wall_stone(x0, x1, y0, y1, face, out, proud), 0.015, lim, facade(face, out))
        p["group"] = f"{row}_{'front' if out < 0 else 'back'}"
        pc.add(name, bm, "Stone", p)

    sill("sill_w1", W1[0] + EASE, W1[1] - EASE, ZF, -1, "wall_front")
    sill("sill_w2", W2[0] - 0.10 + EASE, W2[1] - EASE, ZF, -1, "wall_front")
    sill("sill_w3", W3[0] + EASE, W3[1] - EASE, ZF, -1, "wall_front")
    below, below_w = {}, {}
    for name, x0, x1, y0, y1 in front_stones:
        tag = name.rsplit("_", 1)[0]
        on = below.get(tag)
        if on is None:
            p = P("c04", "box", rests_on=["sill_w2", "wall_front"]) if tag == "margin_w2_l" else P("c04", "box", "wall_front")
        elif x1 - x0 > below_w[tag] + 1e-6:  # wider than the stone under it: its outer end lies on the rubble
            p = P("c04", "box", rests_on=[on, "wall_front"])
        else:
            p = P("c04", "box", on)
        stone(name, x0 + EASE, x1 - EASE, y0, y1, ZF, -1, 0.0, "c04", p)
        below[tag], below_w[tag] = name, x1 - x0
    stone("lintel_front_a", lintA[0] + EASE, lintA[1] - EASE, Y1, lint_y1 - EASE, ZF, -1, LINT_PROUD, "c06",
          P("c06", "box", rests_on=[below["margin_pier1"], below["margin_door_r"]]))
    stone("lintel_front_b", lintB[0] + EASE, lintB[1] - EASE, Y1, lint_y1 - EASE, ZF, -1, LINT_PROUD, "c06",
          P("c06", "box", rests_on=[below["margin_w2_l"], below["margin_pier23"]]))
    # the back window
    sill("sill_back", bsill[0] + EASE, bsill[1] - EASE, ZB, 1, "wall_back")
    for name, x0, x1, y0, y1 in back_stones:
        p = P("c04", "box", "sill_back") if name.endswith("_1") else P("c04", "box", rests_on=[name[:-1] + "1", "wall_back"])
        stone(name, x0 + EASE, x1 - EASE, y0, y1, ZB, 1, 0.0, "c04", p)
    stone("lintel_back", blint[0] + EASE, blint[1] - EASE, by1, by1 + LINT_H - EASE, ZB, 1, LINT_PROUD, "c06",
          P("c06", "box", rests_on=["margin_back_l_2", "margin_back_r_2"]))

    # --- the windows: sash and case in each opening, set 100 mm back
    window(pc, "w1", W1[0], W1[1], Y0, Y1, ZF, -1, "sill_w1")
    window(pc, "w2", W2[0], W2[1], Y0, Y1, ZF, -1, "sill_w2")
    window(pc, "w3", W3[0], W3[1], Y0, Y1, ZF, -1, "sill_w3")
    window(pc, "back", bx0, bx1, by0, by1, ZB, 1, "sill_back")

    # --- the roof, per slope: the deck on the wall-head, three courses of real slates at the eaves, the field
    for tag, zf, sgn in (("front", ZF, 1), ("back", ZB, -1)):
        def zy(h, y, zf=zf, sgn=sgn):
            return (y, zf + sgn * h)

        he = -EAVES
        deck = [zy(he, H + he * TANP), zy(he, H + DECK / COSP + he * TANP), zy(HR, H + DECK / COSP + HR * TANP),
                zy(HR, H + HR * TANP)]
        bed = lambda g, zf=zf, sgn=sgn: H + sgn * (g.z - zf) * TANP  # noqa: E731
        on_head = lambda g, zf=zf, sgn=sgn: -1e-6 <= sgn * (g.z - zf) <= WT + 1e-6  # noqa: E731
        bm = step_bed(prism_x(deck, XWI, XEI), bed, on_head, [("z", zf, -sgn), ("z", zf + sgn * WT, sgn)])
        p = P("r01", "extrude", f"wallhead_{tag}")
        p["group"] = f"r01_{tag}"
        pc.add(f"deck_{tag}", bm, "PaintedWood", p)
        y_d = H + DECK / COSP

        def uw(u, w, zf=zf, sgn=sgn, y_d=y_d):
            return (y_d + u * SINP + w * COSP, zf + sgn * (u * COSP - w * SINP))

        u_e = -0.06 / COSP
        gauge = (0.44 - 0.065) / 2
        # the first full course sits 10 mm back from the under-eaves course's tail (level tails draw in one depth, and
        # a slate may not reach past the one under it)
        # (each course ends 4 mm short of the one under it, so no slate reaches past the slate it lies on)
        courses = (("d", u_e, 0.44, 0), ("e", u_e + 0.010, 0.426, 1), ("f", u_e + gauge, 0.432 - gauge, 2))
        lower = None
        lower_names = None
        for c, u0, length, lvl in courses:
            row = runs(rng, XWI + 0.002, XEI - 0.002, 0.20, 0.32, 0.003)
            if lower is not None:
                row = clear_of(row, lower, 0.06)
            names = []
            for i, (a, b) in enumerate(row):
                tail = u0 + rng.uniform(0.0, 0.004)
                sec = [uw(tail, lvl * SL), uw(u0 + length, lvl * SL), uw(u0 + length, (lvl + 1) * SL),
                       uw(tail, (lvl + 1) * SL)]
                name = f"slate_{tag}_{c}_{i + 1:02d}"
                if lower_names is None:
                    p = P("r03", "extrude", f"deck_{tag}")
                else:
                    under = [n for n, (c0, c1) in zip(lower_names, lower) if min(b, c1) - max(a, c0) > 1e-4]
                    p = P("r03", "extrude", under[0]) if len(under) == 1 else P("r03", "extrude", rests_on=under)
                p["group"] = f"r03_{tag}_{c}"
                pc.add(name, prism_x(sec, a, b), "Slate", p)
                names.append(name)
            lower, lower_names = row, names
        u_f = u_e + 0.44 + 0.002
        u_r0 = HR / COSP  # the field's end is cut square to the slope at the ridge (a plumb end lies in the deck's
        # end's plane and flickers); the ridge stones cover the notch
        field = [uw(u_f, 0.0), uw(u_f, FIELD), uw(u_r0, FIELD), uw(u_r0, 0.0)]
        p = P("r02", "extrude", f"deck_{tag}")
        p["group"] = f"r02_{tag}"
        pc.add(f"field_{tag}", prism_x(field, XWI, XEI), "Slate", p, uv=tag)

    # the ridge: stone saddles on both fields, between the stacks
    ya = ytop(HR)
    yl = ytop(HR - 0.16)
    sec = [(yl, ZR - 0.16), (ya, ZR), (yl, ZR + 0.16), (yl + 0.045, ZR + 0.16), (ya + 0.06, ZR + 0.02),
           (ya + 0.06, ZR - 0.02), (yl + 0.045, ZR - 0.16)]
    for i, (a, b) in enumerate(runs(rng, XWI + 0.004, XEI - 0.004, 0.6, 0.8, 0.006)):
        bm = round_arrises(prism_x(sec, a, b), 0.01, lim, lambda n, c: n.y < -0.5)
        pc.add(f"ridge_{i + 1:02d}", bm, "Stone", P("r04", "extrude", rests_on=["field_front", "field_back"]))

    # the skews: cope stones on each gable's rake, 0.15 m thick, 40 mm drips each side, plumb joints, from the
    # putt to the stack; a putt (a level block) at each foot
    CT = 0.15 / COSP
    for gtag, (x0, x1) in (("west", (XW, XWI)), ("east", (XEI, XE))):
        for ftag, zf, sgn in (("front", ZF, 1), ("back", ZB, -1)):
            yp_top = rake(PUTT_L) + CT + 0.05
            za, zb_ = sorted((zf - sgn * 0.04, zf + sgn * PUTT_L))
            bm = round_arrises(prism_x([(seat_p, za), (seat_p, zb_), (yp_top, zb_), (yp_top, za)],
                                       x0 - (0.04 if gtag == "west" else 0), x1 + (0.04 if gtag == "east" else 0)),
                               0.015, lim, lambda n, c: n.y < -0.9)
            p = P("r06", "box", f"gablehead_{gtag}")
            p["group"] = f"r06_{gtag}"
            pc.add(f"putt_{gtag}_{ftag}", bm, "Stone", p)
            h0, h1 = PUTT_L, HR - STACK_H
            cuts = [h0, (h0 + h1) / 2 + jitter(rng, 40), h1]
            for k, (ha, hb) in enumerate(zip(cuts, cuts[1:])):
                ha2 = ha + (0.003 if k else 0.0)
                pts = [(rake(ha2), zf + sgn * ha2), (rake(hb), zf + sgn * hb), (rake(hb) + CT, zf + sgn * hb),
                       (rake(ha2) + CT, zf + sgn * ha2)]
                bed = lambda g, zf=zf, sgn=sgn: rake(sgn * (g.z - zf))  # noqa: E731
                on_gable = lambda g, x0=x0, x1=x1: x0 - 1e-6 <= g.x <= x1 + 1e-6  # noqa: E731
                bm = step_bed(prism_x(pts, x0 - 0.04, x1 + 0.04), bed, on_gable, [("x", x0, -1), ("x", x1, 1)])
                bm = round_arrises(bm, 0.012, lim, under_bed(bed))
                p = P("r05", "extrude", f"gablehead_{gtag}")
                p["group"] = f"r05_{gtag}"
                pc.add(f"skew_{gtag}_{ftag}_{k + 1}", bm, "Stone", p)

    # the stacks: rubble on each gable's ridge seat, a cope stone with drips, clay pots
    ridge_top = ya + 0.06
    stack_top = ridge_top + 0.95
    for gtag, (x0, x1), pots in (("west", (XW, XWI), (0.0,)), ("east", (XEI, XE), (-0.2, 0.2))):
        pc.add(f"stack_{gtag}", geo.box(x0, x1, seat_s, stack_top, ZR - STACK_H, ZR + STACK_H), "Rubble",
               P("k01", "box", f"gablehead_{gtag}"), uv="wall")
        bed = lambda g, st=stack_top: st  # noqa: E731
        on_stack = lambda g, x0=x0, x1=x1: (x0 - 1e-6 <= g.x <= x1 + 1e-6  # noqa: E731
                                            and abs(g.z - ZR) <= STACK_H + 1e-6)
        bm = step_bed(geo.box(x0 - 0.05, x1 + 0.05, stack_top, stack_top + 0.10, ZR - STACK_H - 0.05,
                              ZR + STACK_H + 0.05), bed, on_stack,
                      [("x", x0, -1), ("x", x1, 1), ("z", ZR - STACK_H, -1), ("z", ZR + STACK_H, 1)])
        bm = round_arrises(bm, 0.012, lim, under_bed(bed))
        pc.add(f"stackcope_{gtag}", bm, "Stone", P("k02", "box", f"stack_{gtag}"))
        xm = (x0 + x1) / 2
        for j, dz in enumerate(pots):
            # a roll-top pot: a foot band, the taper, a round roll (radius 20 mm) and a flat top with a lip inside
            rr, rc = 0.020, (0.130, 0.425)
            nr = segs(rr, lim, 180)
            roll = [(rc[0] + rr * math.cos(math.radians(-90 + 180 * i / nr)),
                     rc[1] + rr * math.sin(math.radians(-90 + 180 * i / nr))) for i in range(nr + 1)]
            prof = [(0, 0), (0.150, 0), *roll, (0.100, 0.445), (0.100, 0.43), (0, 0.43)]  # (a foot band read as a coarse curve)
            k = segs(0.15, lim, 360, 4)
            pc.add(f"pot_{gtag}_{j + 1}", geo.lathe_axis(prof, Vector((xm, stack_top + 0.10, ZR + dz)),
                                                          Vector((0, 1, 0)), k), "Clay",
                   P("k03", "lathe", f"stackcope_{gtag}"))

    # --- rainwater: a 115 mm half-round cast-iron gutter at each eaves on hoops with tangs on the deck's end, an
    # outlet and a 75 mm downpipe in 1.83 m lengths on eared sockets, with a shoe
    RG, RGT = 0.0575, 0.003
    for tag, zf, sgn, xp in (("front", ZF, 1, 1.25), ("back", ZB, -1, -1.0)):
        zd = zf - sgn * EAVES               # the eaves board's face
        zc = zd - sgn * (0.0075 + RG)       # the gutter's centre
        zp = zf - sgn * (0.0075 + RG)       # the downpipe's centre, 27.5 mm off the wall
        yc = H + 0.06
        k = segs(RG, lim, 180)
        outer = [(yc - RG * math.sin(math.pi * i / k), zc - sgn * RG * math.cos(math.pi * i / k)) for i in range(k + 1)]
        inner = [(yc - (RG - RGT) * math.sin(math.pi * i / k), zc - sgn * (RG - RGT) * math.cos(math.pi * i / k))
                 for i in range(k + 1)]
        loop = outer + list(reversed(inner))
        hoops = []
        for i, hx in enumerate((-0.95, -0.05, 0.85, 1.75, 2.65, 3.55)):
            ring_o = [(yc - (RG + 0.0025) * math.sin(math.pi * j / k), zc - sgn * (RG + 0.0025) * math.cos(math.pi * j / k))
                      for j in range(k + 1)]
            ring_i = [(yc - RG * math.sin(math.pi * j / k), zc - sgn * RG * math.cos(math.pi * j / k)) for j in range(k + 1)]
            tang_z = sorted((zc + sgn * RG, zd))
            tname = f"tang_{tag}_{i + 1}"
            p = P("g03", "box", f"deck_{tag}")
            p["group"] = f"g01_{tag}"
            pc.add(tname, geo.box(hx - 0.0125, hx + 0.0125, yc, yc + 0.006, *tang_z), "Iron", p)
            p = P("g02", "extrude", tname)
            p["group"] = f"g01_{tag}"
            pc.add(f"hoop_{tag}_{i + 1}", prism_x(ring_o + list(reversed(ring_i)), hx - 0.0125, hx + 0.0125), "Iron", p)
            hoops.append(f"hoop_{tag}_{i + 1}")
        p = P("g01", "extrude", rests_on=hoops)
        p["group"] = f"g01_{tag}"
        pc.add(f"gutter_{tag}", prism_x(loop, XWI + 0.04, XEI - 0.04), "Iron", p)
        # the outlet under the gutter, a swan neck back to the wall, and the pipe (radius 37.5 mm, sockets 45 mm)
        rp, rs, sock = 0.0375, 0.045, 0.07
        kp = segs(rs, lim, 360, 4)
        y_out = yc - RG
        y_neck = y_out - 0.06
        # the neck: down 20 mm, a 45 degree bend (radius 60 mm on its axis) toward the wall, straight, a bend back
        # to plumb, down 20 mm
        off, rb = abs(zc - zp), 0.06
        nb = segs(rb + rp, lim, 45)
        diag = (off - 2 * rb * (1 - math.cos(math.radians(45)))) / math.sin(math.radians(45))
        neck = [Vector((xp, y_neck, zc)), Vector((xp, y_neck - 0.02, zc))]
        for i in range(1, nb + 1):
            a = math.radians(45) * i / nb
            neck.append(Vector((xp, y_neck - 0.02 - rb * math.sin(a), zc + sgn * rb * (1 - math.cos(a)))))
        d = Vector((0, -math.sin(math.radians(45)), sgn * math.cos(math.radians(45))))
        p0 = neck[-1] + d * diag
        neck.append(p0)
        for i in range(1, nb + 1):
            a = math.radians(45) * (1 - i / nb)
            neck.append(Vector((xp, p0.y - rb * (math.sin(math.radians(45)) - math.sin(a)),
                                p0.z + sgn * rb * (math.cos(a) - math.cos(math.radians(45))))))
        neck.append(neck[-1] + Vector((0, -0.02, 0)))
        assert abs(neck[-1].z - zp) < 1e-6, (neck[-1].z, zp)
        y_top = neck[-1].y
        y_shoe = 0.30
        # the shoe: straight 0.1 m, then 45 degrees out over 0.18 m of bend, then 40 mm straight
        bend = 0.18
        pts = [Vector((xp, y_shoe + 0.28, zp)), Vector((xp, y_shoe + 0.18, zp))]
        nb = segs(bend + rp, lim, 45)
        for i in range(1, nb + 1):
            a = math.radians(45) * i / nb
            pts.append(Vector((xp, y_shoe + 0.18 - bend * math.sin(a), zp - sgn * bend * (1 - math.cos(a)))))
        pts.append(pts[-1] + Vector((0, -math.sin(math.radians(45)), -sgn * math.cos(math.radians(45)))) * 0.04)
        y = y_shoe + 0.28
        n = 1
        lengths = []
        while y < y_top - 1e-6:
            top = min(y + 1.83, y_top)
            lengths.append((y, top))
            y = top
        for n, (ya_, yb_) in enumerate(lengths, start=1):
            L = yb_ - ya_
            if n < len(lengths):
                prof = [(0, 0), (rp, 0), (rp, L - sock), (rs, L - sock), (rs, L), (0, L)]
            else:
                prof = [(0, 0), (rp, 0), (rp, L), (0, L)]
            name = f"pipe_{tag}_{n}"
            assert len(lengths) > 1, "the top length stands in the socket of the one under it"
            if n < len(lengths):  # held between the two ears of its socket
                p = P("p02", "lathe", rests_on=[f"ear_{tag}_{n}_l", f"ear_{tag}_{n}_r"])
            else:
                p = P("p02", "lathe", f"pipe_{tag}_{n - 1}")
            p["group"] = f"p01_{tag}"
            pc.add(name, geo.lathe_axis(prof, Vector((xp, ya_, zp)), Vector((0, 1, 0)), kp), "Iron", p)
            if n < len(lengths):
                for side, sg in (("l", -1), ("r", 1)):
                    xa, xb = sorted((xp + sg * rs, xp + sg * (rs + 0.04)))
                    za, zb_ = sorted((zf, zp - sgn * 0.008))
                    ear = round_arrises(geo.box(xa, xb, yb_ - sock, yb_, za, zb_), 0.003, lim,
                                        lambda nn, c, sgn=sgn: nn.z * sgn > 0.9)
                    p = P("p03", "box", f"wall_{tag}")
                    p["group"] = f"p01_{tag}"
                    pc.add(f"ear_{tag}_{n}_{side}", ear, "Iron", p)
        p = P("p04", "tube", "pipe_" + tag + "_1")
        p["group"] = f"p01_{tag}"
        pc.add(f"shoe_{tag}", geo.cable_bm(pts, rp, kp), "Iron", p)
        p = P("p05", "tube", f"pipe_{tag}_{len(lengths)}")
        p["group"] = f"p01_{tag}"
        pc.add(f"neck_{tag}", geo.cable_bm(neck, rp, kp), "Iron", p)
        p = P("g04", "lathe", f"neck_{tag}")
        p["group"] = f"p01_{tag}"
        pc.add(f"outlet_{tag}", geo.lathe_axis([(0, 0), (rp, 0), (rp, 0.06), (0, 0.06)], Vector((xp, y_neck, zc)),
                                               Vector((0, 1, 0)), kp), "Iron", p)
    return pc, hosts


def window(pc, tag, a, b, y0, y1, face, out, sill):
    """The sash and case window in its reveal, as the lane's (window_build.py's sashes at a cottage's size): the
    case (two jambs, a head and a sill board) set 100 mm back from the face, and two sashes, the upper one outside
    the lower, each with one upright bar and two panes (2 over 2)."""
    side = "front" if out < 0 else "back"

    def z(t0, t1):
        return tuple(sorted((face + out * t0, face + out * t1)))

    def add(name, bm, mat, p, row):
        p["group"] = f"{row}_{side}"
        pc.add(name, bm, mat, p)

    cw, r0, tb = 0.075, -0.10, -0.26
    e = EASE
    add(f"case_{tag}_left", geo.box(a + e, a + cw, y0, y1 - cw, *z(tb, r0)), "PaintedWood", P("w03", "box", sill), "w03")
    add(f"case_{tag}_right", geo.box(b - cw, b - e, y0, y1 - cw, *z(tb, r0)), "PaintedWood", P("w03", "box", sill), "w03")
    add(f"case_{tag}_head", geo.box(a + e, b - e, y1 - cw, y1 - e, *z(tb, r0)), "PaintedWood",
        P("w03", "box", rests_on=[f"case_{tag}_left", f"case_{tag}_right"]), "w03")
    add(f"case_{tag}_sill", geo.box(a + cw, b - cw, y0, y0 + 0.04, *z(tb, r0)), "PaintedWood", P("w03", "box", sill), "w03")
    stile, rail, meet, top_rail, bar, gap, lap, pane = 0.05, 0.075, 0.035, 0.05, 0.022, 0.002, 0.008, 0.003
    c = (a + b) / 2
    x1 = (b - a) / 2 - cw - gap
    yb, yt = y0 + 0.04, y1 - cw
    mid = (yb + yt) / 2
    for name, ya, yz, ra, rb, t1, host in (("lower", yb, mid + meet / 2, rail, meet, -0.160, f"case_{tag}_sill"),
                                           ("upper", mid - meet / 2, yt, meet, top_rail, -0.115, f"case_{tag}_head")):
        xs = [c + v for v in (-x1, -x1 + stile, -bar / 2, bar / 2, x1 - stile, x1)]
        zz = z(t1 - 0.035, t1)
        add(f"sash_{tag}_{name}", geo.plate(xs, [ya, ya + ra, yz - rb, yz], *zz, lambda i, j: j == 1 and i in (1, 3)),
            "PaintedWood", P("w04", "box", host), "w04")
        for sd, (i0, i1) in (("left", (1, 2)), ("right", (3, 4))):
            add(f"pane_{tag}_{name}_{sd}", geo.box(xs[i0] - lap, xs[i1] + lap, ya + ra - lap, yz - rb + lap, *z(t1, t1 + pane)),
                "Glass", P("w05", "box", f"sash_{tag}_{name}"), "w05")


# --- the door ---------------------------------------------------------------------------------------------------


def build_door(m, rng):
    pc = Piece("Door", m, NEAR_DOOR)
    lim = pc.limit
    fz0, fz1 = -0.015, 0.085
    pc.add("post_left", geo.box(-FX, -DW, 0.0, DH, fz0, fz1), "PaintedWood", P("d01", "box"))
    pc.add("post_right", geo.box(DW, FX, 0.0, DH, fz0, fz1), "PaintedWood", P("d01", "box"))
    pc.add("frame_head", geo.box(-FX, FX, DH, HEAD, fz0, fz1), "PaintedWood",
           P("d01", "box", rests_on=["post_left", "post_right"]))
    # the strap hinges: a knuckle on the hinge post's side, a strap along the leaf's outer face
    leaf_x0, leaf_x1 = -DW + 0.003, DW - 0.003
    rk = 0.009
    kk = segs(rk, lim, 360, 4)
    straps = []
    for i, yh in enumerate((0.30, 1.70)):
        knuckle = geo.lathe_axis([(0, 0), (rk, 0), (rk, 0.09), (0, 0.09)], Vector((-DW + rk, yh - 0.045, -rk)),
                                 Vector((0, 1, 0)), kk)
        pc.add(f"knuckle_{i + 1}", knuckle, "Iron", P("d04", "lathe", "post_left"))
        tip = leaf_x0 + 0.62
        x_on = -DW + rk + math.sqrt(rk ** 2 - (rk - 0.0025) ** 2)  # where the strap's middle meets the knuckle
        sec = [(x_on, yh - 0.02), (tip, yh - 0.012), (tip, yh + 0.012), (x_on, yh + 0.02)]
        bm = prism_z(sec, -0.005, 0.0)
        pc.add(f"strap_{i + 1}", bm, "Iron", P("d05", "box", f"knuckle_{i + 1}"))
        straps.append(f"strap_{i + 1}")
    # the leaf: boards 25 mm with V joints on the outside, from the gap to the head
    bx = [leaf_x0]
    while leaf_x1 - bx[-1] > 0.2:
        bx.append(round(bx[-1] + rng.uniform(0.12, 0.17), 4))
    if leaf_x1 - bx[-1] < 0.08:
        bx.pop()
    bx.append(leaf_x1)
    vee = 0.004
    loop = [(leaf_x0, 0.025), (leaf_x0, 0.0)]
    for x in bx[1:-1]:
        loop += [(x - vee, 0.0), (x, vee), (x + vee, 0.0)]
    loop += [(leaf_x1, 0.0), (leaf_x1, 0.025)]
    bm = sweep([[(x, GAP, zz) for x, zz in loop], [(x, DH - 0.003, zz) for x, zz in loop]])
    pc.add("leaf", bm, "PaintedWood", P("d02", "extrude", rests_on=straps))
    for i, (ya, yb) in enumerate(((0.15, 0.30), (0.95, 1.10), (1.65, 1.80))):
        pc.add(f"ledge_{i + 1}", geo.box(leaf_x0 + 0.03, leaf_x1 - 0.03, ya, yb, 0.025, 0.050), "PaintedWood",
               P("d03", "box", "leaf"))
    # the thumb latch: two cusp plates on the leaf, a grip bar standing off them, a thumb press over the top
    lx = leaf_x1 - 0.09
    # the backplate, and the handle on it in one piece: two feet and the grip, a staple in section (as separate
    # feet, the gate's planted slide of the lower one went unseen)
    pc.add("latch_plate", geo.box(lx - 0.015, lx + 0.015, 0.86, 1.19, -0.004, 0.0), "Iron", P("d06", "box", "leaf"))
    staple = [(0.90, -0.004), (0.90, -0.045), (1.15, -0.045), (1.15, -0.004), (1.12, -0.004), (1.12, -0.033),
              (0.93, -0.033), (0.93, -0.004)]
    pc.add("latch_handle", prism_x(staple, lx - 0.006, lx + 0.006), "Iron", P("d06", "box", "latch_plate"))
    return pc


# --- rows --------------------------------------------------------------------------------------------------------


def rows_quay():
    return [
        Listed("q01", "The quay's core: rubble behind the face and under the paving and the cottage",
               "Pier walls were built as faced skins round a rubble core (Jersey, coast/SIZES.md). The code's block "
               "(x -2.0 to 4.609, z -0.913 to 3.217, down to y -0.978), to 0.30 m under SILL. min_thickness is its height.", 0.678, None),
        Listed("q02", "The quay's face: large blocks in two courses of 0.36 m on the sea and brook sides",
               "One Scottish harbour's ashlar blocks are 1.5 x 0.9 x 0.6 m (HR Wallingford, coast/SIZES.md); 0.9 to 1.5 m "
               "long here, joints broken course on course. Mortared, bonded. min_thickness is the side blocks' depth.",
               0.156, None, held="bonded"),
        Listed("q03", "Coping stones on the face, 0.25 m thick, overhanging it 40 mm, their tops at the quay's level",
               "Quays capped with dressed granite coping (Buildings of Ireland, City Quay). 0.30 m thick, 0.5 m deep at "
               "the front and 0.17 m on the sides (the code's block leaves no more beside the cottage), 0.9 to 1.3 m "
               "long; tops up to 3 mm under SILL (wear), never over it: the letter slides on them. Bedded, bonded. "
               "min_thickness is the side copings' width.", 0.17, None, held="bonded"),
        Listed("q04", "The paving: flags (the paint-kit picture) from the copings to the cottage's footing, all round",
               "A choice. One slab with the threshold's place cut out; on the bed, bonded. min_thickness is its "
               "narrowest strip, beside the gables.", 0.019, None, held="bonded"),
        Listed("q05", "The threshold: one stone under the door, worn round at its front",
               "SILL is the doorstep's level (route.ts); the stone stops 31.5 mm short of the door's posts, which stand "
               "on the wall. A choice in its sizes: 0.30 m thick, through the bed onto the quay's core. Bedded, bonded. "
               "min_thickness is its thickness.", 0.30, None,
               held="bonded"),
        Listed("q06", "The bed: a 50 mm course of lime and levelling stones over the quay's core and face, under the "
               "paving, the threshold and the cottage", "A choice: a mason levels the top before the paving. "
               "min_thickness is its thickness.", 0.05, None),
    ]


def rows_cottage():
    c = "A modelling choice (coast/SIZES.md)."
    return [
        Listed("c01", "The walls: random rubble 0.6 m thick, the wall-heads under the roof and the gables' heads",
               "Scottish and Manx rubble walls are 0.45 to 1 m thick (coast/SIZES.md); the footprint is the code's "
               "(HOUSE), the front's face 0.15 m forward for the door's reveal. The rubble is the paint-kit picture. "
               "min_thickness is the wall's.", WT, None),
        Listed("c02", "The footing: rough stones 0.25 m over the quay, 60 mm proud, broken at the door",
               f"{c} Mortared to the wall, bonded. min_thickness is the projection.", 0.05, None, held="bonded"),
        Listed("c03", "Quoins: L-shaped stones round the four corners, 25 mm proud, long and short legs",
               "Long and short dressings (HES listing LB193); legs 0.40 and 0.22 m turn about, courses about 0.31 m, a "
               "choice. Beside a window the leg runs to the opening. Mortared, bonded. min_thickness is the projection.",
               0.025, None, held="bonded"),
        Listed("c04", "Margins and piers: dressed stones round the openings, flush with the face, through the wall",
               f"{c} Long and short stones of 0.16 and 0.24 m; a single column between two openings closer than 0.5 m. "
               "Bonded. min_thickness is the narrowest stone.", 0.16, None, held="bonded"),
        Listed("c05", "Window sills: 0.12 m stones, 60 mm proud with a weathered top and a drip, through the wall",
               f"{c} Bonded. min_thickness is the drip's step.", 0.012, None, held="bonded"),
        Listed("c06", "Lintels, 0.28 m, 30 mm proud: two long ones over the front's openings and their piers, one "
               "over the back window", f"{c} Bonded.", 0.28, None, held="bonded"),
        Listed("w03", "The sash case: two jambs, a head and a sill board, 75 mm, set 100 mm back in the reveal",
               "As the lane's windows (lane/SIZES.md). Nailed, bonded. min_thickness is the board.", 0.04, None,
               held="bonded"),
        Listed("w04", "Two sashes, the upper one outside the lower, each with one upright bar (2 over 2)",
               "As the lane's and the first room's windows (window_build.py). Hung on cords not modelled, so bonded. "
               "min_thickness is the bar.", 0.022, None, held="bonded"),
        Listed("w05", "Four panes a window", "3 mm glass on the sash's outer face, as window_build.py. Bonded.", 0.003,
               None, held="bonded"),
        Listed("r01", "The roof's deck: rafters and sarking, 0.10 m, on the wall-heads (a birdsmouth), running 65 mm past "
               "the wall as the eaves; its end shows as the eaves board",
               "Scottish slates are laid on sarking boards (Building Conservation, coast/SIZES.md). 40 degrees, as "
               "Scottish slate roofs (Designing Buildings). Nailed, bonded. min_thickness is its depth.", DECK, None,
               held="bonded"),
        Listed("r02", "The slate field: one surface (the paint-kit slate picture) over the deck to the ridge",
               "The spec: the field is one surface, its edges real slates. 32 mm (four slates lapped). Nailed, bonded. "
               "min_thickness is its depth.", FIELD, None, held="bonded"),
        Listed("r03", "Real slates at the eaves: an under-eaves course and two full courses, 60 mm past the wall's face",
               "Random widths in diminishing courses, largest at the eaves, double lapped, headlap 50 to 75 mm (Building "
               "Conservation); 0.20 to 0.32 m wide, 0.44 m long, 8 mm, 65 mm headlap here. Nailed, bonded. min_thickness "
               "is a slate's.", SL, None, held="bonded"),
        Listed("r04", "The ridge: stone saddles 0.6 to 0.8 m long on both fields",
               "Ridges of lead, zinc, terracotta or stone (Building Conservation). Bedded, bonded. min_thickness is its "
               "leg.", 0.045, None, held="bonded"),
        Listed("r05", "The skews: cope stones on each gable's rake, 0.15 m thick, drips of 40 mm each side, 80 mm over "
               "the slates", "Skew copes with a margin over the wall and a drip (Designing Buildings). Bedded, bonded. "
               "min_thickness is the cope's.", 0.15, None, held="bonded"),
        Listed("r06", "The skew putts: a level block at the foot of each skew", "Skew putts (Designing Buildings); "
               f"{c} in size. Bedded, bonded. min_thickness is its length.", 0.35, None, held="bonded"),
        Listed("k01", "The chimney stacks: rubble on each gable's ridge seat, 0.6 x 0.8 m, 0.95 m over the ridge",
               f"{c} Built with the gable, bonded. min_thickness is its width.", 0.6, None, held="bonded"),
        Listed("k02", "The stacks' cope stones, 0.10 m with 50 mm drips", "A slate or flag drip course finishes a stack "
               "(Designing Buildings). Bedded, bonded.", 0.10, None, held="bonded"),
        Listed("k03", "Clay chimney pots, roll top, 450 mm tall, 300 mm across the foot",
               "Roll-top pots 450 mm tall, 280 mm across (MKM, Forterra). Set in mortar, bonded. min_thickness is the "
               "lip.", 0.02, None, held="bonded"),
        Listed("g01", "Half-round cast-iron gutters, 115 mm, 3 mm thick", "115 mm half round, the common size (Rainclear). "
               "On its hoops, bonded. min_thickness is its wall.", RGT_ROW, None, held="bonded"),
        Listed("g02", "Gutter hoops, 25 mm straps under the gutter", f"{c} Bolted, bonded. min_thickness is the strap.",
               0.0025, None, held="bonded"),
        Listed("g03", "Gutter tangs: the hoops' flat ends on the eaves board", f"{c} Screwed, bonded.", 0.006, None,
               held="bonded"),
        Listed("g04", "Gutter outlets, 75 mm, under the gutter on the swan neck", "To a 65 or 75 mm downpipe (Rainclear). "
               "Bonded.", 0.06, None,
               held="bonded"),
        Listed("p02", "75 mm cast-iron downpipes in 1.83 m lengths, sockets at the top", "Camden's guide: lengths of "
               "1.83 m on eared sockets; 75 mm to a 115 mm gutter (Rainclear). Hung on its ears, bonded. min_thickness is "
               "the diameter.", 0.075, None, held="bonded"),
        Listed("p03", "The sockets' ears: 40 mm lugs fixed to the wall", "Camden's guide (eared sockets). Bonded.", 0.04,
               None, held="bonded"),
        Listed("p05", "Swan necks: the 65 mm offset from the gutter's outlet back to the pipe by the wall",
               "A choice: the gutter stands out with the eaves, the pipe keeps to the wall. On the top length, bonded. "
               "min_thickness is the diameter.", 0.075, None,
               held="bonded"),
        Listed("p04", "The downpipes' shoes: a 45 degree bend throwing the water clear of the footing",
               f"{c} The lowest length stands in it, bonded. min_thickness is the diameter.", 0.075, None,
               held="bonded"),
    ]


RGT_ROW = 0.003


def rows_door():
    return [
        Listed("d01", "The door's frame: two posts 70 x 100 mm and an 87 mm head, standing 15 mm proud of the leaf",
               "A choice. The posts stand on the wall beside the threshold. Fixed to the margins, bonded. min_thickness "
               "is the post.", POST, None, held="bonded"),
        Listed("d02", "A plank door: boards 25 mm with V joints on the outside, 0.913 x 1.95 m, 52 mm over the step",
               "Ledged and braced doors are 25 to 32 mm thick (Building Conservation, early timber doors); the opening "
               "and the gap are the code's (DOOR). Hung on its straps, bonded. min_thickness is a board.", 0.021, None,
               held="bonded"),
        Listed("d03", "Three ledges on the inside, 150 x 25 mm", "Building Conservation, early timber doors. Nailed, "
               "bonded.", 0.025, None, held="bonded"),
        Listed("d04", "Hinge knuckles on pins in the hinge post, 18 mm", "A choice. Bonded.", 0.018, None, held="bonded"),
        Listed("d05", "Strap hinges along the outer face, 40 to 24 mm, 5 mm thick", "A choice. Bolted, bonded.", 0.005,
               None, held="bonded"),
        Listed("d06", "A latch handle cast in one: a backplate and a grip on two feet standing off it", "A choice. "
               "Screwed, bonded.", 0.004,
               None, held="bonded"),
    ]


def view(near, far, what, hidden, hidden_why):
    return View(near, f"The take's camera from 24.5 s to 38.83 s, every quarter second (route.ts lateCamera, "
                f"coast/SIZES.md): the nearest eye comes {near} m from {what}, measured on the built parts.",
                hidden=hidden, hidden_why=hidden_why, farthest_m=far,
                farthest_why="the farthest point of the piece from any of those eyes, measured on the built parts")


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
    quay, step = build_quay(m, rng)
    cottage, cottage_hosts = build_cottage(m, rng)
    door = build_door(m, rng)
    print("VIEWS", flush=True)
    bad = []
    for pc in (quay, step, cottage, door):
        near, far, part = pc.distances()
        print(f"VIEW {pc.root.name} nearest {near:.4f} at {part} farthest {far:.3f} (facets use {pc.nearest})",
              flush=True)
        if abs(near - pc.nearest) > 0.05 * pc.nearest:
            bad.append(f"{pc.root.name}: nearest {near:.4f} m, the build's facets use {pc.nearest}: set it")
        pc.far = math.ceil(far * 10) / 10
    if bad:
        raise ValueError("; ".join(bad))
    builder.register(quay.root, origin="the door's middle on its outer face at the doorstep's level (coast (5, -10.25, "
                     "-80.5)); +z inland", recipe=Recipe("assembly", "bars/02-letter/models/coast/coast_cottage_build.py: "
                                                         "no model-kit bar covers a quay; built from the assembly rules"),
                     listed=rows_quay()[:3], done="A small stone quay: a rubble core with a face of large blocks on three "
                     "sides and coping stones on it.",
                     size_class="piece", kind="quay", hosts=["quay_core", *[n for n in quay.names["q02"] if "_1_" in n]],
                     view=view(NEAR_QUAY, quay.far, "a front coping (the 38.25 s eye)", ("bottom",),
                               "every underside lies on the sea bed or on another stone"))
    builder.register(step.root, origin="as Quay's", recipe=Recipe(
                     "assembly", "bars/02-letter/models/coast/coast_cottage_build.py: the quay's threshold stone, apart "
                     "because the eye comes 25 mm from it"), listed=rows_quay()[3:],
                     done="The quay's top: a bed course, the flags round the cottage and the worn threshold stone under its "
                     "door.", size_class="piece", kind="step", hosts=["bed"],
                     view=view(NEAR_STEP, step.far, "the threshold (the 38.83 s eye, 25 mm over it)", ("bottom",),
                               "it lies on the quay's core and face"))
    builder.register(cottage.root, origin="as Quay's", recipe=Recipe(
                     "assembly", "bars/02-letter/models/coast/coast_cottage_build.py: no model-kit bar covers a house; "
                     "built from the assembly rules"),
                     listed=rows_cottage(), done="A small shore cottage in random rubble: dressed quoins, margins, sills "
                     "and lintels, three sash windows to the sea and a small one at the back, a slate roof with real slates "
                     "at the eaves, a stone ridge, skews and putts, a stack with clay pots on each gable, cast-iron gutters "
                     "and downpipes.", size_class="piece", kind="house", hosts=cottage_hosts,
                     view=view(NEAR_COTTAGE, cottage.far, "the wall beside the threshold (the 38.83 s eye)", ("bottom",),
                               "it stands on the quay"))
    builder.register(door.root, origin="as Quay's", recipe=Recipe(
                     "assembly", "bars/02-letter/models/coast/coast_cottage_build.py: no model-kit bar covers a door; "
                     "built from the assembly rules"),
                     listed=rows_door(), done="A ledged plank door in its frame with two strap hinges and a thumb latch, "
                     "52 mm clear of the threshold.", size_class="piece", kind="door", hosts=["post_left", "post_right"],
                     view=view(NEAR_DOOR, door.far, "the leaf's foot (the 38.83 s eye)", ("back",),
                               "its inside faces the room, which the page draws from its own scene"))
    pieces = ["Quay", "Step", "Cottage", "Door"]
    pack = builder.finish(pieces)
    export_pieces(pack, scene, pieces=pieces)
    town = tuple(round(v, 6) for v in TOWN)
    q = (0.0, 0.0, 0.0, 1.0)
    layout = Layout(name=LAYOUT, frame="gltf", stands={}, placements={
        "quay": LayoutPlacement("quay", PACK, "Quay", town, q),
        "step": LayoutPlacement("step", PACK, "Step", town, q, rests_on="quay"),
        "cottage": LayoutPlacement("cottage", PACK, "Cottage", town, q, rests_on="step"),
        "door": LayoutPlacement("door", PACK, "Door", town, q, rests_on="cottage"),
    })
    (scene / "layouts").mkdir(parents=True, exist_ok=True)
    write_layout(layout, scene / "layouts" / f"{LAYOUT}.json")
    runner.done()


main()
