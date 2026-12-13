"""Build the `lane_fronts` pack in Blender: what the take's camera sees of the two houses at the lane's end.

    blender --background --python lane_fronts_build.py -- <out folder> <scene folder> <style.json> <ground pack.json>

Three pieces, each placed in the layout `lane` beside the `lane_ground` pack's piece and resting on it:

- `FrontRight`: the brick front of lane house 125 (the right of the 20 s frame). A brick wall with real depth, a
  stone plinth, a string course, a close door in a stone surround (jambs, lintel, a step) set back in its reveal,
  a sash and case window in a reveal with a stone sill and lintel (the sashes are the first room's, window_build.py,
  at a tenement's size), a cast-iron downpipe on eared sockets with a shoe, and a blank street name plate (the page
  draws its lettering).
- `CornerLeft`: the near corner of lane house 135 (the left of the frame), in ashlar: its lane face (to the end
  wall) and its end face toward the camera, quoins at the corner, a plinth and a string course round both faces,
  a door in a stone surround, a wall lantern on an iron bracket (its light is declared on the piece), and a
  downpipe on the end face.
- `Bin`: a 240 litre wheelie bin by the lane face of 135, on the road's setts.

Units and frame as lane_ground_build.py: every length is in metres (lane/SIZES.md says where each comes from) and
is turned into town units once, by the style's units_per_metre (0.2364687). The two house pieces share the ground
piece's origin (town (-2.6, -8.82, -34)): x 0 the channel's middle, y 0 the pavement's level, z 0 the end wall's
face, +z toward the camera. The bin's piece stands at its own place on the road.

Only the faces and heights the camera sees at 19 to 21 s are built, with a margin: house 125's front to 5.2 m
(the frame's top meets it at 4.56 m at most), house 135 to 6.4 m (5.79 m at most). Every stone a mason lays one
by one is its own part with rounded arrises; sizes vary by millimetres from one fixed seed.
"""

import json
import math
import random
import sys
from pathlib import Path

# As the first room's builds: Blender's own numpy must be found first.
sys.path.sort(key=lambda p: p.rstrip("/").endswith("site-packages") and "Blender" not in p)
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

import bmesh  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
from mathutils.geometry import closest_point_on_tri  # noqa: E402

import geo  # noqa: E402

from model_kit.blender import build, runner  # noqa: E402
from model_kit.blender.export import export_pieces  # noqa: E402
from model_kit.core.manifest import Layout, LayoutPlacement, Listed, Recipe, View  # noqa: E402
from model_kit.core.units import load_style  # noqa: E402
from model_kit.core.writer import write_layout  # noqa: E402

PACK, LAYOUT = "lane_fronts", "lane"
U = 0.2364687  # town units per metre (lane/SIZES.md); main() checks it against the style
TOWN = (-2.6, -8.82, -34.0)  # the house pieces' origin in the town, the ground piece's own
SEED = 2027

ROLES = {  # linear base colour, roughness. The page maps each slot to a paint-kit picture set or a plain colour.
    "Brick": ((0.30, 0.11, 0.07), 0.85),       # house 125's front: the paint-kit brick picture
    "Ashlar": ((0.33, 0.27, 0.20), 0.85),      # house 135's faces: the paint-kit ashlar picture
    "Dressed": ((0.36, 0.30, 0.22), 0.8),      # one cut sandstone block (plinth, course, jamb, lintel, sill, quoin, step)
    "PaintedWood": ((0.03, 0.07, 0.05), 0.5),  # the close doors: dark green gloss
    "TrimPaint": ((0.60, 0.58, 0.53), 0.5),    # the sash and case: off-white paint, as the first room's window
    "Glass": ((0.02, 0.03, 0.05), 0.1),
    "Iron": ((0.03, 0.03, 0.03), 0.5),         # cast iron, painted black: downpipes, the lantern and its bracket
    "Brass": ((0.60, 0.39, 0.12), 0.3),        # door knobs
    "Plate": ((0.70, 0.70, 0.68), 0.5),        # the name plate: white enamel; the page draws its letters
    "Plastic": ((0.03, 0.12, 0.05), 0.55),     # the bin: green
    "Rubber": ((0.02, 0.02, 0.02), 0.8),       # the bin's wheels
}

EYES = {  # the take's camera, local metres (lane/SIZES.md)
    19: (0.138, 1.286, 25.642),
    20: (-0.016, 1.064, 19.663),
    21: (0.000, 0.840, 12.556),
}
SEG_SHARE = 2.0  # as lane_ground: the gate's detail check reads the first count as finer than the eye

# --- house 125 (right), measured from the code (houses.ts laneFaces, lane/SIZES.md) ----------------
R_FACE = 3.060            # its street face, local x
R_Z = (6.906, 14.458)     # its ends along the lane
R_TOP = 5.2
R_DOOR = 9.020            # the door bay's middle (z)
R_WIN = 12.343            # the window bay's middle (z)
R_PIPE = 10.681           # the downpipe between them (z)
R_PLATE = (13.951, 2.0)   # the name plate's middle: z, height over the pavement (props.ts plan.plate)
R_COURSE = 3.26           # the string course's top over the pavement (laneFaces course)

# --- house 135 (left) ------------------------------------------------------------------------------
L_FACE = -7.294           # its lane face, local x
L_END = 2.472             # its near end (the face toward the camera), local z
L_BACK = -14.1            # its far side: the house is 6.8 m deep (w 1.61 units)
L_TOP = 6.4
L_DOOR = 0.85             # the door's middle (z): the code's 0.567, moved 0.28 m off the end wall for a pier
L_COURSE = 2.89           # the string course's top (laneFaces course, 2.888)
L_PIPE = -8.10            # the downpipe on the end face (x), past the quoins, its ears on the end wall

WALL_T = 0.60             # a tenement's outer wall
JOINT = 0.008             # a mortar joint between dressed stones
PAVE_FALL = 1 / 80        # the pavement rises 1 in 80 from the kerb's back (lane_ground)
PAVE_X0 = 1.480 + 0.25 + 0.005

# the road's top on the ground piece's own facets (lane_ground_build.py: road_top), for the left house and the bin
ROAD_X0, ROAD_X1, ROAD_Y, CAMBER = -7.823, -1.880, -0.169, 0.05
_G_LIMIT = 1.7 * math.tan(math.radians(1 / 60))
_XM, _HW = (ROAD_X0 + ROAD_X1) / 2, (ROAD_X1 - ROAD_X0) / 2
_K = 2 * CAMBER / _HW ** 2
_N = max(2, math.ceil((ROAD_X1 - ROAD_X0) / math.sqrt(8 * _G_LIMIT / _K)))
_XS = [ROAD_X0 + (ROAD_X1 - ROAD_X0) * i / _N for i in range(_N + 1)]


def road_y(x):
    return ROAD_Y + CAMBER * (1 - ((x - _XM) / _HW) ** 2)


def road_top(x):
    i = min(max(0, math.floor((x - ROAD_X0) / (ROAD_X1 - ROAD_X0) * _N)), _N - 1)
    a, b = _XS[i], _XS[i + 1]
    return road_y(a) + (road_y(b) - road_y(a)) * (x - a) / (b - a)


def pave_top(x):
    return (x - PAVE_X0) * PAVE_FALL


# --- geometry in a wall's own frame ----------------------------------------------------------------
# A wall frame is (s, y, t): s along the face, y up, t out of the face toward the lane (t 0 is the face). Parts are
# built in it as glTF points (x = s, z = t), then turned and moved into the piece frame by `Frame.place`.


class Frame:
    def __init__(self, yaw_deg, origin):
        self.m = Matrix.Rotation(math.radians(yaw_deg), 3, "Y")
        self.o = Vector(origin)

    def point(self, s, y, t):
        return self.m @ Vector((s, y, t)) + self.o

    def place(self, bm):
        for v in bm.verts:
            g = self.m @ Vector((v.co.x, v.co.z, -v.co.y)) + self.o
            v.co = build.B(*g)
        bm.normal_update()
        return bm


IDENT = Frame(0, (0, 0, 0))
RIGHT = Frame(-90, (R_FACE, 0, 0))     # s = z, t = -x: house 125's front, facing the lane (-x)
LEFT = Frame(90, (L_FACE, 0, 0))       # s = -z, t = x: house 135's lane face, facing +x
END = Frame(0, (0, 0, L_END))          # s = x, t = z - L_END: house 135's end face, facing the camera (+z)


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


def prism_y(loop_st, y0, y1):
    """A loop [(s, t)] swept up from y0 to y1."""
    return sweep([[(s, y0, t) for s, t in loop_st], [(s, y1, t) for s, t in loop_st]])


def prism_s(loop_yt, s0, s1):
    """A loop [(y, t)] swept along the face from s0 to s1."""
    return sweep([[(s0, y, t) for y, t in loop_yt], [(s1, y, t) for y, t in loop_yt]])


def rect_st(s0, s1, t0, t1):
    """A rectangle in plan, with a corner on t 0 on each side where it crosses the face (the side face then splits
    into the part in the wall and the part standing proud)."""
    left = [(s0, t1)] + ([(s0, 0.0)] if t0 < 0 < t1 else []) + [(s0, t0)]
    right = [(s1, t0)] + ([(s1, 0.0)] if t0 < 0 < t1 else []) + [(s1, t1)]
    return left + right


def g_of(v):
    """A Blender vector as glTF (x, y, z)."""
    return Vector((v.x, v.z, -v.y))


def round_arrises(bm, radius, limit, hidden=lambda n, c: False):
    """Round every sharp edge (over 40 degrees) by `radius`, but not the edges of a face `hidden(normal, centre)`
    calls hidden (glTF, the part's own frame): a face that lies on another stone, in the wall or in the ground."""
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


def segs(radius, limit, angle_deg=90.0, mult=1):
    """The fewest facets for a round of `radius` turning `angle_deg`, so a facet's gap to its curve is under the
    eye's `limit` (as lane_ground_build.segs), rounded up to a multiple of `mult`."""
    phi = math.degrees(math.acos(max(-1.0, 1 - limit / radius)))
    n = max(1, math.ceil(angle_deg / phi / SEG_SHARE))
    return max(mult, math.ceil(n / mult) * mult)


def back(n, c):
    """In a wall frame: the face against the wall (its normal into the wall), or a side face inside the wall."""
    return n.z < -0.9 or (abs(n.x) > 0.9 and c.z < -1e-6)


def back_bottom(n, c):
    return back(n, c) or n.y < -0.9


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


def jitter(rng, mm):
    return rng.uniform(-mm, mm) / 1000


def unwrap_wall(bm, seed):
    """Texture coordinates in metres for a wall body: u runs level along each face, v up it (so the brick and
    ashlar courses lie level whichever way the wall faces), u and v along the plan on level faces."""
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


# --- one piece at a time -------------------------------------------------------------------------


class Piece:
    def __init__(self, name, m, root_town, local0=(0.0, 0.0, 0.0), nearest=None):
        self.root = build.piece(name)
        self.root.location = build.B(*root_town)
        self.m = m
        self.local0 = Vector(local0)  # this root's origin in the lane's local metres (for the eyes)
        self.names = {}
        self.tris = []  # every triangle, lane-local metres, for the view distances
        self.limit = None if nearest is None else nearest * math.tan(math.radians(1 / 60))

    def add(self, name, bm, mat, p, frame=IDENT, wall_seed=None):
        frame.place(bm)
        big = [f for f in bm.faces if len(f.verts) > 4]
        if big:
            bmesh.ops.triangulate(bm, faces=big, quad_method="BEAUTY", ngon_method="BEAUTY")
        if wall_seed:
            unwrap_wall(bm, wall_seed)
        else:
            geo.unwrap(bm, name)
        tri = bm.calc_loop_triangles()
        self.tris += [tuple(g_of(lp.vert.co) + self.local0 for lp in t) for t in tri]
        bmesh.ops.scale(bm, vec=(U, U, U), verts=bm.verts)
        build.mesh_obj(name, bm, self.m[mat], self.root, props=p)
        self.names.setdefault(p["listed"], []).append(name)

    def distances(self):
        near, far = 1e9, 0.0
        for e in EYES.values():
            eye = Vector(e)
            for a, b, c in self.tris:
                q = closest_point_on_tri(eye, a, b, c)
                near = min(near, (q - eye).length)
                far = max(far, (a - eye).length, (b - eye).length, (c - eye).length)
        return near, far


P = geo.props


def stone(s0, s1, y0, y1, t0, t1):
    return prism_y(rect_st(s0, s1, t0, t1), y0, y1)


# --- the parts both houses have -------------------------------------------------------------------


def door_surround(pc, frame, tag, c, w, step_top, step_bot, reveal, rng, host="base_wall", ease=0.0):
    """A close door in a stone surround, in a wall of WALL_T: a step the full depth of the wall standing 0.30 m out,
    two jambs of two stones each on it (160 mm wide, 40 mm proud, the full depth), a lintel across them, the door
    leaf between the jambs set back `reveal` from the face, and a brass knob. Returns the hole the wall needs:
    [(s0, s1, y0, y1)]. `ease` stands the step's ends and the lintel's ends and top that far off the wall's hole
    (a hairline): the gate's crossings check reads those flush faces as shared depth on house 135 (REPORT)."""
    m, proud, head = 0.16, 0.04, step_top + 2.0
    lint = 0.258
    sA, sB = c - (w / 2 + m + 0.05), c + (w / 2 + m + 0.05)
    jA, jB = c - (w / 2 + m), c + (w / 2 + m)
    lim = pc.limit
    # its underside steps up 12 mm out of the wall (a drip, as lane_ground's copings), so it seats on the wall only
    step = [(step_bot, -WALL_T), (step_bot, 0.0), (step_bot + 0.012, 0.0), (step_bot + 0.012, 0.30), (step_top, 0.30),
            (step_top, 0.0), (step_top, -WALL_T)]
    pc.add(f"step_{tag}", round_arrises(prism_s(step, sA + ease, sB - ease), 0.02, lim,
                                        lambda n, cc: n.z < -0.9 or n.y < -0.9 or (abs(n.x) > 0.9 and cc.z < -1e-6)),
           "Dressed", P("d01", "extrude", host), frame)
    mid = step_top + 1.0 + jitter(rng, 40)
    for side, (a, b) in (("l", (jA, jA + m)), ("r", (jB - m, jB))):
        out_dir = -1 if side == "l" else 1

        def hid(n, cc, out_dir=out_dir):
            return n.z < -0.9 or (n.x * out_dir > 0.9 and cc.z < -1e-6)
        pc.add(f"jamb_{tag}_{side}1", round_arrises(stone(a, b, step_top, mid, -WALL_T, proud), 0.015, lim, hid),
               "Dressed", P("d02", "box", f"step_{tag}"), frame)
        pc.add(f"jamb_{tag}_{side}2", round_arrises(stone(a, b, mid, head, -WALL_T, proud), 0.015, lim, hid),
               "Dressed", P("d02", "box", f"jamb_{tag}_{side}1"), frame)
    pc.add(f"lintel_{tag}", round_arrises(stone(jA + ease, jB - ease, head, head + lint - ease, -WALL_T, proud), 0.015, lim,
                                          lambda n, cc: n.z < -0.9 or n.y > 0.9 or (abs(n.x) > 0.9 and cc.z < -1e-6)),
           "Dressed", P("d03", "box", rests_on=[f"jamb_{tag}_l2", f"jamb_{tag}_r2"]), frame)
    # the leaf: four sunk panels each face, stiles 110 mm, a bottom rail 220 mm, a lock rail 180 mm at 1 m
    s0, s1 = jA + m, jB - m
    st, mu = 0.11, 0.10
    sm = (s0 + s1) / 2
    xs = [s0, s0 + st, sm - mu / 2, sm + mu / 2, s1 - st, s1]
    ys = [step_top, step_top + 0.22, step_top + 0.92, step_top + 1.10, head - 0.11, head]
    t1 = -reveal
    t0 = t1 - 0.05
    leaf = geo.plate(xs, ys, t0, t1, lambda i, j: False,
                     lambda i, j: [(0.008, 0.010)] if i in (1, 3) and j in (1, 3) else [])
    pc.add(f"door_{tag}", leaf, "PaintedWood", P("d04", "box", f"step_{tag}"), frame)
    k = segs(0.028, lim, 360, 4)
    knob = geo.lathe_axis([(0, 0), (0.030, 0), (0.030, 0.004), (0.008, 0.010), (0.008, 0.030), (0.026, 0.045),
                           (0.028, 0.058), (0.020, 0.070), (0, 0.072)],
                          Vector((s1 - 0.075, step_top + 1.0, t1)), Vector((0, 0, 1)), k)
    pc.add(f"knob_{tag}", knob, "Brass", P("d05", "lathe", f"door_{tag}"), frame)
    return [(sA, sB, step_bot, step_top), (jA, jB, step_top, head + lint)], (sA, sB), head + lint


def bands(pc, frame, tag, row, spans, y0, y1, proud, slope, rng, hosts, lo=0.8, hi=1.3, mitre=None):
    """A course of separate stones along a face (a plinth or a string course): their back on the wall, standing
    `proud` with a weathered top falling `slope` outward, laid in `spans` [(s0, s1)] with joints. `mitre` (s, k)
    cuts the stone ending at s on the 45 degree plane through the outer corner: k -1 at a span's start, +1 at its
    end. `hosts(a, b)` names the wall part (or parts) behind a stone from a to b."""
    for a0, b0 in spans:
        for k, (a, b) in enumerate(runs(rng, a0, b0, lo, hi, JOINT)):
            top = y1 + jitter(rng, 2)
            loop = [(y0, 0.0), (y0, proud), (top - slope, proud), (top, 0.0)]

            def at(s_, y, t):
                if mitre and abs(s_ - mitre[0]) < 1e-9:
                    s_ = s_ + mitre[1] * (t - 0.004)
                return (s_, y, t)
            bm = sweep([[at(a, y, t) for y, t in loop], [at(b, y, t) for y, t in loop]])
            bm = round_arrises(bm, 0.015, pc.limit, lambda n, c: n.z < -0.9 or (n.y < -0.9 and y0 < -0.1))
            h = hosts(a, b) if callable(hosts) else hosts
            p = P(row, "extrude", h) if isinstance(h, str) else P(row, "extrude", rests_on=h)
            pc.add(f"{tag}_{len(pc.names.get(row, [])) + 1:02d}", bm, "Dressed", p, frame)


def downpipe(pc, frame, tag, s, y_shoe, y_top, rng, wall="base_wall"):
    """A 100 mm cast-iron downpipe (Camden's guide: 63, 75 or 100 mm; lengths 1.83 m, fixed through eared
    sockets): a shoe at its foot that throws the water clear of the wall, lengths each with its socket at the top,
    two ears at each socket fixed to the wall. The pipe's back stands 65 mm off the wall, clear of a 60 mm course."""
    r, rs, sock = 0.05, 0.058, 0.075
    tc = 0.065 + r
    lim = pc.limit
    k = segs(rs, lim, 360, 4)
    # the shoe: socket-sized, straight down 0.15 m, then turning 45 degrees out over 0.2 m of bend
    bend = 0.18
    pts = [Vector((s, y_shoe + 0.28, tc)), Vector((s, y_shoe + 0.18, tc))]
    nb = segs(bend + rs, lim, 45)
    for i in range(1, nb + 1):
        a = math.radians(45) * i / nb
        pts.append(Vector((s, y_shoe + 0.18 - bend * math.sin(a), tc + bend * (1 - math.cos(a)))))
    pts.append(pts[-1] + Vector((0, -math.sin(math.radians(45)), math.cos(math.radians(45)))) * 0.04)
    pc.add(f"shoe_{tag}", geo.cable_bm(pts, r, k), "Iron", P("p01", "tube", f"pipe_{tag}_1"), frame)
    y = y_shoe + 0.28
    n = 1
    while y < y_top - 1e-6:
        top = min(y + 1.83, y_top)
        L = top - y
        if top < y_top:  # a whole length, its socket at the top, two ears there
            prof = [(0, 0), (r, 0), (r, L - sock), (rs, L - sock), (rs, L), (0, L)]
        else:
            prof = [(0, 0), (r, 0), (r, L), (0, L)]
        name = f"pipe_{tag}_{n}"
        host = (P("p02", "lathe", f"ear_{tag}_{n}_l") if top < y_top else P("p02", "lathe", f"pipe_{tag}_{n - 1}"))
        pc.add(name, geo.lathe_axis(prof, Vector((s, y, tc)), Vector((0, 1, 0)), k), "Iron", host, frame)
        if top < y_top:
            for side, sg in (("l", -1), ("r", 1)):
                a, b = sorted((s + sg * rs, s + sg * (rs + 0.04)))
                ear = round_arrises(stone(a, b, top - sock, top, 0.0, tc + 0.008), 0.003, lim,
                                    lambda nn, c: nn.z < -0.9)
                pc.add(f"ear_{tag}_{n}_{side}", ear, "Iron", P("p03", "box", wall), frame)
        y = top
        n += 1


# --- house 125: the brick front ---------------------------------------------------------------------


def build_right(m, rng):
    pc = Piece("FrontRight", m, TOWN, nearest=NEAREST_R)
    lim = pc.limit
    z0, z1 = R_Z
    ground = pave_top(R_FACE - 0.30)
    step_top = 0.185
    holes, (sA, sB), _ = door_surround(pc, RIGHT, "r", R_DOOR, 0.906, step_top, ground - 0.06, 0.25, rng, ease=0.0005)
    # the window: a 1.04 x 1.48 m opening (the code's ground-floor window at 2.0 m a door), its sill 0.96 m up
    A, Y0, Y1 = 0.52, 0.963, 2.443
    c = R_WIN
    horn, bear = 0.10, 0.15
    holes += [(c - A - horn, c + A + horn, Y0 - 0.15, Y0), (c - A, c + A, Y0, Y1),
              (c - A - bear, c + A + bear, Y1, Y1 + 0.25)]
    # the wall: one body of brick (its bricks are the paint-kit picture), with the holes through it
    xs = sorted({z0, z1, *(h[0] for h in holes), *(h[1] for h in holes)})
    ys = sorted({-0.40, R_TOP, *(h[2] for h in holes), *(h[3] for h in holes)})

    def hole(i, j):
        sm, ym = (xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2
        return any(a < sm < b and y0 < ym < y1 for a, b, y0, y1 in holes)
    pc.add("base_wall", geo.plate(xs, ys, -WALL_T, 0.0, hole), "Brick", P("f01", "box"), RIGHT, wall_seed="house125")

    # the window's stone sill (60 mm proud, its nose weathered 15 mm) and lintel (30 mm proud)
    # the horns' tops and ends stand 0.5 mm off the wall's hole (the gate reads flush faces as shared depth, REPORT)
    def sill(top):
        return [(Y0 - 0.15, -WALL_T), (Y0 - 0.15, 0.0), (Y0 - 0.138, 0.0), (Y0 - 0.138, 0.06), (Y0 - 0.03, 0.06),
                (top, 0.02), (top, 0.0), (top, -WALL_T)]
    e = 0.0005
    spans = [(c - A - horn + e, Y0 - e), (c - A - 0.002, Y0 - e), (c - A, Y0), (c + A, Y0), (c + A + 0.002, Y0 - e),
             (c + A + horn - e, Y0 - e)]
    sill_bm = sweep([[(sv, y, t) for y, t in sill(top)] for sv, top in spans])
    pc.add("sill_r", round_arrises(sill_bm, 0.012, lim, back_bottom), "Dressed",
           P("w01", "extrude", "base_wall"), RIGHT)
    lint = [(Y1, -WALL_T), (Y1, 0.0), (Y1, 0.03), (Y1 + 0.25, 0.03), (Y1 + 0.25, 0.0), (Y1 + 0.25, -WALL_T)]
    pc.add("lintel_win_r", round_arrises(sweep([[(sv, y, t) for y, t in lint] for sv in
                                                (c - A - bear, c - A, c + A, c + A + bear)]), 0.015, lim,
                                         lambda n, cc: n.z < -0.9 or n.y > 0.9 or (abs(n.x) > 0.9 and cc.z < -1e-6)),
           "Dressed", P("w02", "extrude", rests_on=["base_wall", "case_r_head"]), RIGHT)
    window(pc, RIGHT, "r", c, A, Y0, Y1)

    # the plinth (0.45 m over the pavement, 50 mm proud) broken at the step, and the string course
    bands(pc, RIGHT, "plinth_r", "f02", [(z0, sA - JOINT), (sB + JOINT, z1)], -0.12, 0.45, 0.05, 0.02, rng, "base_wall")
    bands(pc, RIGHT, "course_r", "f03", [(z0, z1)], R_COURSE - 0.20, R_COURSE, 0.06, 0.03, rng, "base_wall",
          0.9, 1.3)
    downpipe(pc, RIGHT, "r", R_PIPE, 0.10, R_TOP, rng)

    # the name plate: a cast plate 750 x 200 mm with a 12.5 mm raised border; the page draws the name
    pz, py = R_PLATE
    pc.add("nameplate", round_arrises(stone(pz - 0.375, pz + 0.375, py - 0.10, py + 0.10, 0.0, 0.010), 0.003, lim,
                                      lambda n, cc: n.z < -0.9), "Plate", P("n01", "box", "base_wall"), RIGHT)
    b, e = 0.0125, 0.004  # the border, inset off the plate's rounded edge
    rim = geo.plate([pz - 0.375 + e, pz - 0.375 + e + b, pz + 0.375 - e - b, pz + 0.375 - e],
                    [py - 0.10 + e, py - 0.10 + e + b, py + 0.10 - e - b, py + 0.10 - e], 0.010, 0.014,
                    lambda i, j: (i, j) == (1, 1))
    pc.add("nameplate_rim", rim, "Plate", P("n02", "box", "nameplate"), RIGHT)
    return pc


def window(pc, frame, tag, c, A, Y0, Y1):
    """The sash and case window in its reveal: the case (two jambs, a head, a sill board) set 100 mm back from the
    face, and two sashes, the upper one outside the lower, each with one upright bar and two panes (2 over 2). The
    sashes are window_build.py's (the first room's), at a tenement's size."""
    cw, r0 = 0.075, -0.10
    tb = -0.26
    pc.add(f"case_{tag}_left", geo.box(c - A, c - A + cw, Y0, Y1 - cw, tb, r0), "TrimPaint",
           P("w03", "box", f"sill_{tag}"), frame)
    pc.add(f"case_{tag}_right", geo.box(c + A - cw, c + A, Y0, Y1 - cw, tb, r0), "TrimPaint",
           P("w03", "box", f"sill_{tag}"), frame)
    pc.add(f"case_{tag}_head", geo.box(c - A, c + A, Y1 - cw, Y1, tb, r0), "TrimPaint",
           P("w03", "box", rests_on=[f"case_{tag}_left", f"case_{tag}_right"]), frame)
    pc.add(f"case_{tag}_sill", geo.box(c - A + cw, c + A - cw, Y0, Y0 + 0.04, tb, r0), "TrimPaint",
           P("w03", "box", f"sill_{tag}"), frame)
    stile, rail, meet, top_rail, bar, gap, lap, pane = 0.05, 0.075, 0.035, 0.05, 0.022, 0.002, 0.008, 0.003
    x1 = A - cw - gap
    yb, yt = Y0 + 0.04, Y1 - cw
    mid = (yb + yt) / 2
    for name, y0, y1, ra, rb, t1, host in (("lower", yb, mid + meet / 2, rail, meet, -0.160, f"case_{tag}_sill"),
                                           ("upper", mid - meet / 2, yt, meet, top_rail, -0.115, f"case_{tag}_head")):
        xs = [c + v for v in (-x1, -x1 + stile, -bar / 2, bar / 2, x1 - stile, x1)]
        pc.add(f"sash_{tag}_{name}", geo.plate(xs, [y0, y0 + ra, y1 - rb, y1], t1 - 0.035, t1,
                                               lambda i, j: j == 1 and i in (1, 3)), "TrimPaint",
               P("w04", "box", host), frame)
        for side, (a, b) in (("left", (1, 2)), ("right", (3, 4))):
            pc.add(f"pane_{tag}_{name}_{side}", geo.box(xs[a] - lap, xs[b] + lap, y0 + ra - lap, y1 - rb + lap,
                                                        t1, t1 + pane), "Glass", P("w05", "box", f"sash_{tag}_{name}"),
                   frame)


# --- house 135: the stone corner ---------------------------------------------------------------------


def build_left(m, rng):
    pc = Piece("CornerLeft", m, TOWN, nearest=NEAREST_L)
    lim = pc.limit
    ground = road_top(L_FACE + 0.15)
    step_top = round(ground + 0.17, 4)
    holes, (sA, sB), _ = door_surround(pc, LEFT, "l", -L_DOOR, 0.85, step_top, ground - 0.06, 0.25, rng, ease=0.0005)
    # the lane wall (s from the near end to the end wall) and the end wall of the house toward the camera
    xs = sorted({-L_END, 0.0, *(h[0] for h in holes), *(h[1] for h in holes)})
    ys = sorted({-0.60, L_TOP, *(h[2] for h in holes), *(h[3] for h in holes)})

    def hole(i, j):
        sm, ym = (xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2
        return any(a < sm < b and y0 < ym < y1 for a, b, y0, y1 in holes)
    pc.add("base_wall", geo.plate(xs, ys, -WALL_T, 0.0, hole), "Ashlar", P("s01", "box"), LEFT, wall_seed="house135")
    pc.add("end_wall", geo.box(L_BACK, L_FACE - WALL_T, -0.60, L_TOP, -WALL_T, 0.0), "Ashlar", P("s01", "box"), END,
           wall_seed="house135")

    # quoins: L-shaped stones round the corner, 25 mm proud of both faces, courses 0.30 m, long and short legs
    # turn about (450 and 250 mm), the string course passing between them
    P_Q, Q_LONG, Q_SHORT = 0.025, 0.45, 0.25
    k = 0
    for a, b in ((0.45, L_COURSE - 0.20), (L_COURSE, L_TOP)):
        n = max(1, round((b - a) / 0.30))
        hs = [a + (b - a) * i / n for i in range(n + 1)]
        for y0, y1 in zip(hs, hs[1:]):
            lx, lz = (Q_LONG, Q_SHORT) if k % 2 == 0 else (Q_SHORT, Q_LONG)
            lx += jitter(rng, 8)
            lz += jitter(rng, 8)
            x0, z0 = L_FACE, L_END
            loop = [(x0 + P_Q, z0 - lz), (x0 + P_Q, z0 + P_Q), (x0 - lx, z0 + P_Q), (x0 - lx, z0), (x0, z0),
                    (x0, z0 - lz)]
            bm = round_arrises(prism_y(loop, y0, y1), 0.015, lim,
                               lambda n_, c: (n_.x < -0.9 and c.z < L_END) or (n_.z < -0.9 and c.x < L_FACE))
            k += 1
            pc.add(f"quoin_{k:02d}", bm, "Dressed", P("s02", "extrude", "base_wall"))

    # the plinth and the string course on the lane face (running past the corner by their projection) and on the
    # end face (stopping a joint short of the lane face's plane)
    split = L_FACE - WALL_T  # where the end wall meets the lane wall's end along the end face

    def end_hosts(a, b):
        return "end_wall" if b <= split + 1e-9 else "base_wall" if a >= split - 1e-9 else ["end_wall", "base_wall"]
    bands(pc, LEFT, "plinth_l", "s03", [(-L_END, sA - JOINT)], -0.60, 0.45, 0.05, 0.0, rng, "base_wall",
          mitre=(-L_END, -1))
    bands(pc, END, "plinth_e", "s03", [(L_BACK, L_FACE)], -0.60, 0.45, 0.05, 0.0, rng, end_hosts, mitre=(L_FACE, 1))
    bands(pc, LEFT, "course_l", "s04", [(-L_END, 0.0)], L_COURSE - 0.20, L_COURSE, 0.06, 0.03, rng,
          "base_wall", 0.9, 1.3, mitre=(-L_END, -1))
    bands(pc, END, "course_e", "s04", [(L_BACK, L_FACE)], L_COURSE - 0.20, L_COURSE, 0.06, 0.03, rng,
          end_hosts, 0.9, 1.3, mitre=(L_FACE, 1))
    pc.lamp = lantern(pc, LEFT, -L_DOOR, L_COURSE + 0.06)
    downpipe(pc, END, "l", L_PIPE, -0.10, L_TOP, rng, wall="end_wall")
    return pc


def lantern(pc, frame, s, y0):
    """A wall lantern on an iron bracket over the door: a wall plate 216 x 90 mm, a square arm reaching 0.33 m
    with a strut under it, a seat, a four-sided glass box wider at the top (0.23 m tall), its rim, a cap and a
    finial. Sizes from small Victorian wall lanterns (english lampposts, black country metal works)."""
    lim = pc.limit
    tw = 0.012
    pc.add("lantern_plate", round_arrises(stone(s - 0.045, s + 0.045, y0, y0 + 0.216, 0.0, tw), 0.003, lim,
                                          lambda n, c: n.z < -0.9), "Iron", P("l01", "box", "base_wall"), frame)
    ya = y0 + 0.16
    pc.add("lantern_arm", stone(s - 0.008, s + 0.008, ya, ya + 0.016, tw, 0.33), "Iron",
           P("l02", "box", "lantern_plate"), frame)
    p0, p1 = Vector((s, y0 + 0.03, tw)), Vector((s, ya, 0.22))
    strut = geo.mitred_tube(p0, p1, 0.006, (p0, Vector((0, 0, 1))), (p1, Vector((0, 1, 0))), segs(0.006, lim, 360, 4))
    pc.add("lantern_strut", strut, "Iron", P("l02", "tube", "lantern_plate"), frame)
    tc, yb = 0.30, ya + 0.016
    k = segs(0.02, lim, 360, 4)
    k = segs(0.10, lim, 360, 4)
    pc.add("lantern_seat", geo.lathe_axis([(0, 0), (0.008, 0), (0.02, 0.02), (0.10, 0.04), (0, 0.04)],
                                          Vector((s, yb, tc)), Vector((0, 1, 0)), k), "Iron",
           P("l03", "lathe", "lantern_arm"), frame)
    yf = yb + 0.04
    pc.add("lantern_floor", geo.box(s - 0.065, s + 0.065, yf, yf + 0.012, tc - 0.065, tc + 0.065), "Iron",
           P("l03", "box", "lantern_seat"), frame)
    yg0, yg1 = yf + 0.012, yf + 0.012 + 0.23

    def sq(h, y):
        return [(s - h, y, tc - h), (s + h, y, tc - h), (s + h, y, tc + h), (s - h, y, tc + h)]
    pc.add("lantern_glass", sweep([sq(0.055, yg0), sq(0.08, yg1)]), "Glass", P("l04", "box", "lantern_floor"), frame)
    pc.add("lantern_rim", geo.box(s - 0.08, s + 0.08, yg1, yg1 + 0.014, tc - 0.08, tc + 0.08), "Iron",
           P("l03", "box", "lantern_glass"), frame)
    yc = yg1 + 0.014
    pc.add("lantern_cap", sweep([sq(0.08, yc), sq(0.105, yc + 0.012), sq(0.014, yc + 0.09)]), "Iron",
           P("l03", "box", "lantern_rim"), frame)
    pc.add("lantern_finial", sweep([sq(0.012, yc + 0.09), sq(0.002, yc + 0.135)]), "Iron",
           P("l03", "box", "lantern_cap"), frame)
    return frame.point(s, (yg0 + yg1) / 2, tc)


# --- the bin ---------------------------------------------------------------------------------------


BIN_Z = 1.85            # its middle along the lane face of 135, clear of the door's step
BIN_BACK = L_FACE + 0.05 + 0.03   # its back-most point (a wheel) 30 mm off the plinth's face (a finger is 25 mm)


def bin_parts(limit):
    """A 240 litre wheelie bin (580 wide, 740 deep, 1070 high: Test Valley, Runnymede, Croydon), its own frame:
    front +z, the foot at y 0, the wheels and the handle at its back. Returns [(name, bm, slot, props)]."""
    out = []

    def rr(hx, z0, z1, y, r=0.04):
        """A rounded rectangle at height y, corners `r`, half width hx, from z0 (back) to z1 (front)."""
        n = segs(r, limit, 90)
        pts = []
        for cx, cz, a0 in ((hx - r, z1 - r, 0), (-hx + r, z1 - r, 90), (-hx + r, z0 + r, 180), (hx - r, z0 + r, 270)):
            for i in range(n + 1):
                a = math.radians(a0 + 90 * i / n)
                pts.append((cx + r * math.cos(a), y, cz + r * math.sin(a)))
        return pts
    body = sweep([rr(0.25, -0.30, 0.28, 0.05), rr(0.285, -0.30, 0.355, 1.02)])
    out.append(("bin_body", body, "Plastic", P("b01", "extrude", rests_on=["bin_foot", "bin_axle"])))
    lid = sweep([rr(0.285, -0.30, 0.355, 1.02), rr(0.285, -0.30, 0.355, 1.028), rr(0.295, -0.33, 0.38, 1.028),
                 rr(0.295, -0.33, 0.38, 1.055)])
    out.append(("bin_lid", lid, "Plastic", P("b02", "extrude", "bin_body")))
    out.append(("bin_foot", geo.box(-0.15, 0.15, 0.0, 0.05, 0.18, 0.26), "Plastic", P("b03", "box")))
    out.append(("bin_handle", round_arrises(geo.box(-0.22, 0.22, 0.94, 0.97, -0.33, -0.30), 0.006, limit,
                                            lambda n, c: n.z > 0.9), "Plastic", P("b04", "box", "bin_body")))
    out.append(("bin_axle", geo.box(-0.26, 0.26, 0.088, 0.112, -0.324, -0.30), "Iron",
                P("b05", "box", rests_on=["bin_wheel_left", "bin_wheel_right"])))
    k = segs(0.10, limit, 360, 4)
    tyre = [(0, 0), (0.08, 0), (0.095, 0.005), (0.10, 0.015), (0.10, 0.035), (0.095, 0.045), (0.08, 0.05), (0, 0.05)]
    for side, sx in (("left", -1), ("right", 1)):
        out.append((f"bin_wheel_{side}", geo.lathe_axis(tyre, Vector((sx * 0.26, 0.10, -0.312)), Vector((sx, 0, 0)), k),
                    "Rubber", P("b06", "lathe")))
    return out


def build_bin(m, rng):
    turn = 90 + rng.uniform(-3, 3)  # its front to the lane, a little off square
    yaw = Matrix.Rotation(math.radians(turn), 3, "Y")
    # the road's fall across the bin's depth, so its wheels and its foot both stand on the setts
    x0 = BIN_BACK + 0.45  # the frame's origin: the wheels reach 0.43 m behind it once turned
    xw, xf = x0 - 0.312, x0 + 0.22
    tilt = math.atan2(road_top(xf) - road_top(xw), xf - xw)
    rot = Matrix.Rotation(tilt, 3, "Z") @ yaw
    parts = bin_parts(NEAREST_B * math.tan(math.radians(1 / 60)))
    low = 1e9
    for _, bm, _, _ in parts:
        for v in bm.verts:
            g = rot @ g_of(v.co)
            low = min(low, g.y - road_top(x0 + g.x))
    local0 = Vector((x0, -low, BIN_Z))
    town = tuple(round(TOWN[i] + local0[i] * U, 6) for i in range(3))
    local0 = Vector(((town[i] - TOWN[i]) / U for i in range(3)))
    frame = Frame(0, (0, 0, 0))
    frame.m = rot
    pc = Piece("Bin", m, town, local0=local0, nearest=NEAREST_B)
    for name, bm, slot, p in parts:
        pc.add(name, bm, slot, p, frame)
    return pc, town


# --- view distances (measured on the built parts; main() checks them) -------------------------------
# The nearest eye to each piece, from the take's camera at 19, 20 and 21 s (lane/SIZES.md), measured on the
# geometry by a first build. The facet counts are set from them, so they are fixed here and checked after.
NEAREST_R = 3.0
NEAREST_L = 12.39
NEAREST_B = 12.25


def rows_right():
    c = "A modelling choice (lane/SIZES.md)."
    return [
        Listed("f01", "House 125's front: a brick wall 0.6 m thick with the door's and the window's openings through it",
               "Its face, ends and bays are the code's (houses.ts laneFaces, lane/SIZES.md). 0.6 m is a tenement's "
               "outer wall (a choice). Its bricks (215 x 65 mm, 10 mm joints) are the paint-kit picture. "
               "min_thickness is the wall's.", WALL_T, None),
        Listed("f02", "Plinth: stones 0.45 m over the pavement, 50 mm proud, a weathered top",
               f"{c} Mortared to the wall, so bonded. min_thickness is the projection.", 0.05, None, held="bonded"),
        Listed("f03", "String course over the ground floor: stones 0.2 m tall, 60 mm proud, a weathered top",
               f"The code's course top (3.26 m over the pavement). {c} Bonded. min_thickness is the projection.",
               0.06, None, held="bonded"),
        *door_rows(),
        *window_rows(),
        *pipe_rows(),
        Listed("n01", "The street name plate: 750 x 200 mm, 10 mm thick, blank (the page draws its name)",
               "Street nameplates are 150 to 250 mm tall for one or two lines, with a 12.5 mm border (External "
               "Works Index, die-pressed plates); its place is the code's (props.ts plan.plate). Screwed, bonded.",
               0.010, None, held="bonded"),
        Listed("n02", "The plate's raised border, 12.5 mm wide, 4 mm proud", "As n01. Cast with it, bonded.", 0.004,
               None, held="bonded"),
    ]


def door_rows():
    c = "A modelling choice (lane/SIZES.md)."
    return [
        Listed("d01", "A door's step: one stone the wall's depth, standing 0.3 m out and about 0.17 m high",
               f"{c} Bedded under the jambs, so bonded. min_thickness is its riser.", 0.17, None, held="bonded"),
        Listed("d02", "A door's jambs: two stones each side, 160 mm wide, 40 mm proud, the wall's depth",
               "The code's dressed margin (0.022 local, 0.16 m at this scale). Mortared, bonded. min_thickness is "
               "the width.", 0.16, None, held="bonded"),
        Listed("d03", "A door's lintel across its jambs", f"{c} 0.26 m. Bonded.", 0.258, None, held="bonded"),
        Listed("d04", "A close door: a timber leaf 50 mm thick with four sunk panels, set 0.25 m back in its reveal",
               "The opening is the code's: 2.0 m (the scale's door) by 0.91 m (house 125) or 0.85 m (house 135). The "
               "panels and the reveal are a choice. It stands on the step, hung on the jamb, so bonded. min_thickness is the panel's.",
               0.03, None, held="bonded"),
        Listed("d05", "A brass door knob", "A choice: a 60 mm rose and a 56 mm knob. Screwed, bonded.", 0.004, None,
               held="bonded"),
    ]


def window_rows():
    return [
        Listed("w01", "The window's stone sill: 150 mm, 60 mm proud with a weathered nose, horns 100 mm into the wall",
               "A choice; traditional sash and case windows sit in stone openings (Historic Scotland, Engine Shed). "
               "Bonded. min_thickness is its nose.", 0.135, None, held="bonded"),
        Listed("w02", "The window's stone lintel: 250 mm, 30 mm proud, bearing 150 mm each side",
               "A choice. Bonded.", 0.25, None, held="bonded"),
        Listed("w03", "The sash case: two jambs, a head and a sill board, 75 mm, set 100 mm back in the reveal",
               "A choice. Nailed, bonded. min_thickness is the board.", 0.04, None, held="bonded"),
        Listed("w04", "Two sashes, the upper one outside the lower, each with one upright bar (2 over 2)",
               "As the first room's window (window_build.py): 35 mm sashes, 45 to 75 mm rails, a 22 mm bar. "
               "Edinburgh's guidance names two-over-two for a Victorian tenement. Hung on cords not modelled, so "
               "bonded. min_thickness is the bar.", 0.022, None, held="bonded"),
        Listed("w05", "Four panes", "3 mm glass on the sash's outer face, as window_build.py. Bonded.", 0.003, None,
               held="bonded"),
    ]


def pipe_rows():
    return [
        Listed("p01", "A downpipe's shoe: a bend of the pipe's size throwing the water 45 degrees clear of the wall",
               "A choice of form. The lowest length stands in it, caulked, so bonded. min_thickness is its "
               "diameter.", 0.10, None, held="bonded"),
        Listed("p02", "A 100 mm cast-iron downpipe in 1.83 m lengths, each with its socket at the top",
               "Camden's guide: 63, 75 or 100 mm round pipes fixed at 1.83 m centres through eared sockets; NBS: "
               "eared pipes 1.83 m long. The back stands 65 mm off the wall (a choice, clear of the 60 mm course). "
               "Hung on its ears, bonded. min_thickness is the diameter.", 0.10, None, held="bonded"),
        Listed("p03", "A socket's two ears, 40 mm lugs fixed to the wall", "Camden's guide (eared sockets). Nailed, "
               "bonded. min_thickness is the lug's width.", 0.04, None, held="bonded"),
    ]


def rows_left():
    c = "A modelling choice (lane/SIZES.md)."
    return [
        Listed("s01", "House 135's walls in ashlar: its lane face to the end wall and its end face toward the camera",
               "The lane face, the near end and the depth are the code's (laneFaces, lane/SIZES.md); 0.6 m thick, a "
               "choice. The ashlar courses are the paint-kit picture. min_thickness is the wall's.", WALL_T, None),
        Listed("s02", "Quoins: L-shaped stones round the corner, 25 mm proud, courses of 0.3 m, legs of 450 and 250 mm "
               "turn about", f"{c} Mortared, bonded. min_thickness is the projection.", 0.025, None, held="bonded"),
        Listed("s03", "Plinth round both faces: stones 50 mm proud, a weathered top",
               f"{c} Its foot runs down to the closes' lower ground. Bonded.", 0.05, None, held="bonded"),
        Listed("s04", "String course round both faces, 0.2 m tall, 60 mm proud",
               "The code's course top (2.89 m). Bonded.", 0.06, None, held="bonded"),
        *door_rows(),
        Listed("l01", "The lantern's wall plate, 216 x 90 mm", "A mounting bracket of 216 x 89 mm (English Lampposts, "
               "a top-fix Victorian wall lantern). Screwed, bonded.", 0.012, None, held="bonded"),
        Listed("l02", "The lantern's arm (16 mm square, 0.33 m out) and its strut",
               "Small Victorian wall lanterns project 240 to 330 mm (English Lampposts). Welded, bonded. "
               "min_thickness is the strut's.", 0.012, None, held="bonded"),
        Listed("l03", "The lantern's iron: a seat, a floor, a rim, a cap and a finial",
               "A choice after the code's lantern (props.ts, street_lamp_02's form). Bonded.", 0.012, None,
               held="bonded"),
        Listed("l04", "The lantern's glass: a four-sided box 0.23 m tall, 110 mm across at the foot, 160 at the top",
               "Small lanterns are 255 to 391 mm tall and 215 to 230 mm wide overall (English Lampposts). Bonded.",
               0.11, None, held="bonded"),
        *pipe_rows(),
    ]


def rows_bin():
    s = ("A 240 litre wheelie bin: 580 wide, 740 deep, 1070 high (Test Valley's specification: 580 +-5 wide, 740 "
         "deep at most, 1100 high at most; Runnymede 1079 x 583 x 737; Croydon 107 x 58 x 74 cm).")
    return [
        Listed("b01", "The bin's body, wider at the top, its back upright over the wheels", f"{s} Moulded with its foot "
               "and clipped on its axle, so bonded. min_thickness is its wall's (not modelled hollow).", 0.05, None,
               held="bonded"),
        Listed("b02", "The bin's lid, overhanging the front", f"{s} Hinged at the back, bonded.", 0.035, None,
               held="bonded"),
        Listed("b03", "The bin's front foot", f"{s} Moulded, it stands on the road.", 0.05, None),
        Listed("b04", "The bin's handle bar", f"{s} Moulded, bonded.", 0.03, None, held="bonded"),
        Listed("b05", "The wheels' axle", "A choice, 24 mm. Held in the wheels, bonded.", 0.024, None, held="bonded"),
        Listed("b06", "Two 200 mm wheels", "A choice, 200 x 50 mm. They stand on the road.", 0.05, None),
    ]


def view(near, far, what, hidden, hidden_why):
    return View(near, f"The take's camera at 19 to 21 s (bar 02 route.ts lateCamera, lane/SIZES.md): the nearest eye "
                f"comes {near} m from {what}, measured on the built parts.", hidden=hidden, hidden_why=hidden_why,
                farthest_m=far, farthest_why="the farthest corner of the piece from the 19, 20 or 21 s eye, measured "
                "on the built parts")


def main() -> None:
    out, scene, style_path, ground_pack = (Path(a) for a in runner.script_args())
    style = load_style(style_path)
    if abs(style.units_per_metre - U) > 1e-9:
        raise ValueError(f"this build turns metres into units at {U}: the style must say so")
    build.reset()
    m = geo.materials(ROLES)
    build.selftest_axes()
    builder = build.PackBuilder(PACK, U, out, None, crease_deg=style.crease_deg)
    rng = random.Random(SEED)
    right = build_right(m, rng)
    left = build_left(m, rng)
    bin_, bin_town = build_bin(m, rng)
    glass_mid = left.lamp  # the lantern's light, at its glass's middle (lane-local metres = the piece's frame)
    print("VIEWS", flush=True)
    for pc, near0 in ((right, NEAREST_R), (left, NEAREST_L), (bin_, NEAREST_B)):
        near, far = pc.distances()
        print(f"VIEW {pc.root.name} nearest {near:.3f} farthest {far:.3f}", flush=True)
        if abs(near - near0) > 0.06:
            raise ValueError(f"{pc.root.name}: nearest {near:.3f} m, the build's facets use {near0}: set it")
        pc.far = math.ceil(far * 10) / 10
    builder.register(right.root, origin="the channel's middle (town x -2.6) at the pavement's level (town y -8.82) on "
                     "the end wall's face (town z -34); +z toward the camera (as lane_ground's LaneGround)",
                     recipe=Recipe("assembly", "bars/02-letter/models/lane/lane_fronts_build.py: no model-kit bar covers "
                                   "a house front; built from the assembly rules"),
                     listed=rows_right(), done="House 125's brick front as the camera sees it: a plinth, a string "
                     "course, a close door in a stone surround with a step, a sash and case window in its reveal with a "
                     "stone sill and lintel, a cast-iron downpipe on eared sockets with a shoe, and a blank name plate.",
                     size_class="piece", kind="facade", hosts=["base_wall"],
                     view=view(NEAREST_R, right.far, "the window's sill and the plinth (the 21 s eye)",
                               ("right", "bottom"), "the wall's back (+x, inside the house) and every underside"))
    builder.register(left.root, origin="as FrontRight: the ground piece's origin", recipe=Recipe(
                     "assembly", "bars/02-letter/models/lane/lane_fronts_build.py: no model-kit bar covers a house "
                     "corner; built from the assembly rules"),
                     listed=rows_left(), done="House 135's ashlar corner as the camera sees it: quoins, a plinth and a "
                     "string course round both faces, a close door in a stone surround, a wall lantern on an iron "
                     "bracket and a downpipe.",
                     size_class="piece", kind="facade", hosts=["base_wall", "end_wall"],
                     view=view(NEAREST_L, left.far, "the corner (the 21 s eye)", ("left", "back", "bottom"),
                               "the walls' backs (inside the house) and every underside"))
    builder.light(left.root, "lantern", kind="point", point=tuple(v * U for v in glass_mid), part="lantern_glass",
                  glow=("lantern_glass",), radius=0.02 * U,
                  why="The wall lantern over house 135's door; its lamp at the glass box's middle (a 20 mm bulb). Unlit "
                      "at dawn in the take; the bake gives it a layer so the page can turn it on.")
    builder.register(bin_.root, origin="the bin's foot on the road under its middle, front toward the lane (+x)",
                     recipe=Recipe("assembly", "bars/02-letter/models/lane/lane_fronts_build.py: no model-kit bar "
                                   "covers a bin; built from the assembly rules"),
                     listed=rows_bin(), done="A green 240 litre wheelie bin with its lid, handle, axle and two wheels.",
                     size_class="piece", kind="bin", hosts=["bin_foot", "bin_wheel_left", "bin_wheel_right"],
                     view=view(NEAREST_B, bin_.far, "the bin (the 21 s eye)", ("bottom",), "it stands on the road"))
    pieces = ["FrontRight", "CornerLeft", "Bin"]
    pack = builder.finish(pieces)
    export_pieces(pack, scene, pieces=pieces)
    town = tuple(round(v, 6) for v in TOWN)
    q = (0.0, 0.0, 0.0, 1.0)
    ground = json.loads(Path(ground_pack).read_text())
    if "LaneGround" not in ground.get("pieces", {}):
        raise ValueError("the ground pack has no LaneGround piece")
    layout = Layout(name=LAYOUT, frame="gltf", stands={}, placements={
        "ground": LayoutPlacement("ground", "lane_ground", "LaneGround", town, q),
        "front_right": LayoutPlacement("front_right", PACK, "FrontRight", town, q, rests_on="ground"),
        "corner_left": LayoutPlacement("corner_left", PACK, "CornerLeft", town, q, rests_on="ground"),
        "bin": LayoutPlacement("bin", PACK, "Bin", bin_town, q, rests_on="ground"),
    })
    (scene / "layouts").mkdir(parents=True, exist_ok=True)
    write_layout(layout, scene / "layouts" / f"{LAYOUT}.json")
    runner.done()


main()
