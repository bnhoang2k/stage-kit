"""Geometry helpers shared by the build scripts of this folder, lane/ and coast/ (they run inside Blender).

The lathe, mitred tube and cable are copied from model-kit's bar 05-lamp (lamp_build.py). The rest
is new here: a box with eased rims, a prism with a cut at each end, and a plate with openings.
All positions are glTF metres (X right, Y up, Z toward the viewer).
"""

import math
from itertools import pairwise

import bmesh
from mathutils import Vector

from model_kit.blender import build


def V(*p) -> Vector:
    return Vector(p)


def vert(bm, p):
    return bm.verts.new(build.B(*p))


def finished(bm):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-7)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def props(row: str, shape: str, on: str | None = None, **more) -> dict:
    """The part properties; `group` (the take-apart group) is the row unless given."""
    return {"listed": row, "group": more.pop("group", row), "shape": shape, "on": on, **more}


# --- solids --------------------------------------------------------------------------------------


def box(x0, x1, y0, y1, z0, z1, top=0.0, bottom=0.0):
    """A box. `top` and `bottom` cut a 45 degree chamfer round that rim (an eased edge)."""
    rings = []
    if bottom:
        rings.append((bottom, y0))
    rings.append((0.0, y0 + bottom))
    rings.append((0.0, y1 - top))
    if top:
        rings.append((top, y1))
    bm = bmesh.new()
    loops = [[vert(bm, p) for p in ((x0 + i, y, z0 + i), (x1 - i, y, z0 + i),
                                    (x1 - i, y, z1 - i), (x0 + i, y, z1 - i))] for i, y in rings]
    for lo, hi in pairwise(loops):
        for k in range(4):
            bm.faces.new((lo[k], lo[(k + 1) % 4], hi[(k + 1) % 4], hi[k]))
    bm.faces.new(loops[0])
    bm.faces.new(loops[-1])
    return finished(bm)


def tray(x0, x1, y0, y1, z0, z1, wall, floor):
    """An open-topped box (a drawer): one closed solid."""
    def ring(i, y):
        return [(x0 + i, y, z0 + i), (x1 - i, y, z0 + i), (x1 - i, y, z1 - i), (x0 + i, y, z1 - i)]
    bm = bmesh.new()
    loops = [[vert(bm, p) for p in r] for r in (ring(0, y0), ring(0, y1), ring(wall, y1),
                                                ring(wall, y0 + floor))]
    for lo, hi in pairwise(loops):
        for k in range(4):
            bm.faces.new((lo[k], lo[(k + 1) % 4], hi[(k + 1) % 4], hi[k]))
    bm.faces.new(loops[0])
    bm.faces.new(loops[-1])
    return finished(bm)


def prism(profile, point, lo, hi):
    """`profile` [(u, t)] swept from `lo(u)` to `hi(u)` along a run. `point(u, t, s)` gives the glTF
    point at run position s. An end that depends on u is a mitre."""
    bm = bmesh.new()
    a = [vert(bm, point(u, t, lo(u))) for u, t in profile]
    b = [vert(bm, point(u, t, hi(u))) for u, t in profile]
    n = len(profile)
    for k in range(n):
        bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
    bm.faces.new(a)
    bm.faces.new(b)
    return finished(bm)


def plate(xs, ys, z0, z1, hole, dent=None):
    """A plate over the grid `xs` x `ys`, from z0 (back) to z1 (front). `hole(i, j)` leaves a cell
    open all the way through. `dent(i, j)` gives `[(inset, depth)]`, rings of a sunk panel cut into
    both faces of that cell."""
    nx, ny = len(xs) - 1, len(ys) - 1
    bm = bmesh.new()
    cache = {}

    def at(i, j, side):
        key = (i, j, side)
        if key not in cache:
            cache[key] = vert(bm, (xs[i], ys[j], (z0, z1)[side]))
        return cache[key]

    def solid(i, j):
        return 0 <= i < nx and 0 <= j < ny and not hole(i, j)

    for i in range(nx):
        for j in range(ny):
            if not solid(i, j):
                continue
            for side in (0, 1):
                loop = [at(i, j, side), at(i + 1, j, side), at(i + 1, j + 1, side),
                        at(i, j + 1, side)]
                for inset, depth in (dent(i, j) if dent else ()):
                    z = z1 - depth if side else z0 + depth
                    nxt = [vert(bm, (x, y, z)) for x, y in (
                        (xs[i] + inset, ys[j] + inset), (xs[i + 1] - inset, ys[j] + inset),
                        (xs[i + 1] - inset, ys[j + 1] - inset), (xs[i] + inset, ys[j + 1] - inset))]
                    for k in range(4):
                        bm.faces.new((loop[k], loop[(k + 1) % 4], nxt[(k + 1) % 4], nxt[k]))
                    loop = nxt
                bm.faces.new(loop)
            for (di, dj), (p, q) in {(-1, 0): ((0, 0), (0, 1)), (1, 0): ((1, 0), (1, 1)),
                                     (0, -1): ((0, 0), (1, 0)), (0, 1): ((0, 1), (1, 1))}.items():
                if not solid(i + di, j + dj):
                    bm.faces.new((at(i + p[0], j + p[1], 0), at(i + q[0], j + q[1], 0),
                                  at(i + q[0], j + q[1], 1), at(i + p[0], j + p[1], 1)))
    return finished(bm)


def arc(cx, cy, r, a0, a1, steps):
    """Points on an arc, degrees, both ends included."""
    return [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * k / steps)),
             cy + r * math.sin(math.radians(a0 + (a1 - a0) * k / steps))) for k in range(steps + 1)]


# --- copied from bar 05-lamp ---------------------------------------------------------------------


def basis(axis: Vector) -> tuple[Vector, Vector]:
    a = axis.normalized()
    h = Vector((0, 1, 0)) if abs(a.y) < 0.95 else Vector((1, 0, 0))
    u = a.cross(h).normalized()
    return u, a.cross(u).normalized()


def lathe_axis(profile, origin: Vector, axis: Vector, segs: int, inside: range | None = None):
    """[(radius, t)] spun about `axis` through `origin`. The profile starts and ends on radius 0.
    `inside` is the range of profile steps whose faces take the second material."""
    u, v = basis(axis)
    a = axis.normalized()
    bm = bmesh.new()
    rings = [[vert(bm, origin + a * t + (u * math.cos(2 * math.pi * k / segs)
                                         + v * math.sin(2 * math.pi * k / segs)) * r)
              for k in range(segs)] for r, t in profile]
    for i, (lo, hi) in enumerate(pairwise(rings)):
        for k in range(segs):
            f = bm.faces.new((lo[k], lo[(k + 1) % segs], hi[(k + 1) % segs], hi[k]))
            f.material_index = 1 if inside is not None and i in inside else 0
    return finished(bm)


def mitred_tube(p0: Vector, p1: Vector, radius: float, plane0, plane1, segs: int):
    """A round tube from p0 to p1 whose two ends are cut flat in the planes `(point, normal)`."""
    a = (p1 - p0).normalized()
    u, v = basis(a)
    bm = bmesh.new()
    rings = []
    for p, (pp, n) in ((p0, plane0), (p1, plane1)):
        ring = []
        for k in range(segs):
            turn = 2 * math.pi * k / segs
            q = p + (u * math.cos(turn) + v * math.sin(turn)) * radius
            ring.append(vert(bm, q - a * (n.dot(q - pp) / n.dot(a))))
        rings.append(ring)
    lo, hi = rings
    for k in range(segs):
        bm.faces.new((lo[k], lo[(k + 1) % segs], hi[(k + 1) % segs], hi[k]))
    bm.faces.new(lo)
    bm.faces.new(hi)
    return finished(bm)


def cable_bm(points: list[Vector], radius: float, segs: int):
    """A closed round tube along `points`, its ring turned by parallel transport."""
    bm = bmesh.new()
    tans = [(points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
            for i in range(len(points))]
    normal = Vector((1, 0, 0)) - tans[0] * tans[0].x
    normal.normalize()
    rings = []
    for p, t in zip(points, tans):
        normal = (normal - t * normal.dot(t)).normalized()
        bino = t.cross(normal)
        rings.append([vert(bm, p + (normal * math.cos(2 * math.pi * k / segs)
                                    + bino * math.sin(2 * math.pi * k / segs)) * radius)
                      for k in range(segs)])
    for lo, hi in pairwise(rings):
        for k in range(segs):
            bm.faces.new((lo[k], lo[(k + 1) % segs], hi[(k + 1) % segs], hi[k]))
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


# --- how a flat picture wraps onto a part -------------------------------------------------------


def unwrap(bm, seed: str):
    """Texture coordinates in metres, by box projection: u runs along the part's longest side (the
    way wood grain runs), v across it. `seed` (the part's name) shifts the picture, so two boards do
    not show the same stretch of it. It adds a UV layer and moves no vertex."""
    import zlib
    layer = bm.loops.layers.uv.new("UVMap")
    lo = [min(v.co[i] for v in bm.verts) for i in range(3)]
    hi = [max(v.co[i] for v in bm.verts) for i in range(3)]
    order = sorted(range(3), key=lambda i: lo[i] - hi[i])
    n = zlib.crc32(seed.encode())
    du, dv = (n % 997) / 997 * 3, (n // 997 % 991) / 991 * 3
    for f in bm.faces:
        f.normal_update()
        flat = max(range(3), key=lambda i: abs(f.normal[i]))
        a, b = [i for i in order if i != flat]
        for loop in f.loops:
            loop[layer].uv = (loop.vert.co[a] + du, loop.vert.co[b] + dv)
    return bm


# --- materials -----------------------------------------------------------------------------------


def materials(roles: dict) -> dict:
    """`{name: ((r, g, b) linear, roughness)}` to plain Principled materials (metallic 0)."""
    mats = build.slots({k: c for k, (c, _) in roles.items()})
    for k, (_, rough) in roles.items():
        mats[k].node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = rough
    return mats
