"""Make the temporary pictures of bar 02's surfaces: colour, bumps (a normal picture) and roughness.

    python3 make_temporary.py

They stand in for paint-kit's, which makes none of these surfaces yet (notes.md). The rule: the page
does not count as a finished bar while any of them is in it. surfaces.ts names them.
Each picture repeats without a seam. Every number is by eye. Needs numpy and Pillow.
"""
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
N = 1024


def noise(fx, fy, seed, n=N):
    """Smooth repeating noise, about -1 to 1, with fx by fy cells in the picture."""
    rng = np.random.default_rng(seed)
    g = rng.random((fy, fx)) * 2 - 1

    def axis(f):
        p = np.arange(n) * f / n
        i = np.floor(p).astype(int)
        t = p - i
        return i % f, (i + 1) % f, t * t * t * (t * (t * 6 - 15) + 10)

    x0, x1, tx = axis(fx)
    y0, y1, ty = axis(fy)
    a = g[np.ix_(y0, x0)] * (1 - tx) + g[np.ix_(y0, x1)] * tx
    b = g[np.ix_(y1, x0)] * (1 - tx) + g[np.ix_(y1, x1)] * tx
    return a * (1 - ty[:, None]) + b * ty[:, None]


def fbm(fx, fy, seed, octaves=5, gain=0.5):
    out, amp, total = 0, 1.0, 0.0
    for o in range(octaves):
        if fx * 2**o > N or fy * 2**o > N:
            break
        out = out + amp * noise(fx * 2**o, fy * 2**o, seed + o)
        total += amp
        amp *= gain
    return out / total


def save(name, rgb, height, rough, strength):
    """`height` in picture widths; `strength` scales the bumps."""
    u8 = lambda a: np.clip(a * 255 + 0.5, 0, 255).astype(np.uint8)
    Image.fromarray(u8(rgb)).save(HERE / f"{name}_color.jpg", quality=88)
    gx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * N / 2 * strength
    gy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * N / 2 * strength
    nrm = np.stack([-gx, gy, np.ones_like(gx)], -1)  # three.js: green is up, rows run down
    nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
    Image.fromarray(u8(nrm * 0.5 + 0.5)).save(HERE / f"{name}_normal.jpg", quality=92)
    Image.fromarray(u8(rough)).save(HERE / f"{name}_rough.jpg", quality=85)


def ramp(t, stops):
    t = np.clip(t, 0, 1)
    xs = [s[0] for s in stops]
    return np.stack([np.interp(t, xs, [s[1][c] for s in stops]) for c in range(3)], -1)


def wood():
    """Walnut boards: the picture is 0.6 m square, four boards across, grain along x."""
    v = np.arange(N)[:, None] / N * np.ones((1, N))
    u = np.arange(N)[None, :] / N * np.ones((N, 1))
    boards = 4
    b = np.floor(v * boards).astype(int)
    f = v * boards - b
    col = np.zeros((N, N, 3))
    height = np.zeros((N, N))
    rough = np.zeros((N, N))
    for k in range(boards):
        m = b == k
        s = 40 * k + 11
        warp = 0.55 * noise(2, 5, s) + 0.20 * fbm(4, 22, s + 3, 4)
        centre = [0.2, 1.5, -0.6, 0.75][k]
        dist = np.sqrt((f - centre) ** 2 + (0.35 + 0.28 * np.sin(2 * np.pi * (u + k * 0.31))) ** 2 * 0.35)
        rings = dist * [13, 10, 12, 15][k] + warp * 1.3
        saw = rings - np.floor(rings)
        late = np.clip((saw - 0.45) / 0.5, 0, 1) ** 1.6 * (1 - np.clip((saw - 0.95) / 0.05, 0, 1))
        fibre = fbm(6, 256, s + 9, 2) * 0.5 + fbm(12, 512, s + 12, 1) * 0.5
        pores = np.clip(fbm(24, 512, s + 15, 1) * 1.6 - 0.62, 0, 1) * (0.35 + 0.65 * late)
        blotch = fbm(3, 8, s + 18, 3)
        t = 0.52 - 0.22 * late + 0.14 * fibre + 0.16 * blotch + [0.05, -0.06, 0.0, 0.08][k] - 0.5 * pores
        c = ramp(t, [(0.0, (0.15, 0.08, 0.045)), (0.35, (0.27, 0.145, 0.078)), (0.65, (0.41, 0.245, 0.135)),
                     (1.0, (0.54, 0.35, 0.205))])
        col[m] = c[m]
        height[m] = (0.10 * fibre - 0.55 * pores - 0.12 * late)[m]
        rough[m] = (0.50 + 0.10 * fibre + 0.22 * pores - 0.05 * late + 0.06 * blotch)[m]
    seam = np.clip(1 - np.minimum(f, 1 - f) / 0.006, 0, 1)
    col *= (1 - 0.55 * seam)[..., None]
    height -= 0.5 * seam
    wear = fbm(5, 5, 900, 4)
    save("wood", col, height * 0.0016, rough + 0.07 * wear, 1.0)


def paint():
    """Old gloss paint on wood, brushed along x: the picture is 0.5 m."""
    brush = fbm(3, 170, 31, 3) * 0.7 + fbm(8, 400, 41, 1) * 0.3
    lump = fbm(9, 9, 51, 4)
    chip = np.clip(fbm(14, 30, 61, 4) * 2.4 - 1.15, 0, 1)
    dirt = np.clip(fbm(4, 4, 71, 5) * 0.5 + 0.35, 0, 1)
    base = np.array([0.79, 0.745, 0.655])
    col = base * (1 + 0.035 * brush + 0.04 * lump)[..., None] - (dirt * 0.07)[..., None] * np.array([0.8, 1.0, 1.4])
    col = col * (1 - chip[..., None] * 0.35) + chip[..., None] * 0.35 * np.array([0.45, 0.33, 0.22])
    save("paint", col, (0.6 * brush + 0.8 * lump - 1.5 * chip) * 0.0006, 0.42 + 0.06 * brush + 0.10 * dirt + 0.2 * chip, 1.0)


def plaster():
    """Trowelled lime plaster, warm grey: the picture is 1.5 m."""
    big = fbm(3, 3, 81, 5, 0.55)
    sweep = fbm(7, 18, 91, 4)
    grit = fbm(128, 128, 95, 3, 0.8)
    pits = np.clip(fbm(60, 60, 99, 2) * 2.2 - 1.35, 0, 1)
    ridge = np.abs(fbm(5, 7, 103, 4))
    hair = np.clip(1 - ridge / 0.006, 0, 1) * np.clip(noise(4, 4, 111) * 2 - 0.9, 0, 1)
    base = np.array([0.56, 0.52, 0.455])
    col = base * (1 + 0.10 * big + 0.06 * sweep + 0.035 * grit)[..., None] * (1 - 0.05 * pits - 0.5 * hair)[..., None]
    col += (big * 0.02)[..., None] * np.array([1.0, 0.4, -0.5])
    save("plaster", col, (2.2 * sweep + 1.8 * big + 0.28 * grit - 0.9 * pits - 1.2 * hair) * 0.0011, 0.86 + 0.06 * grit + 0.05 * big, 1.0)


def cloth():
    """Book cloth, pale so the surface's tint colours it: the picture is 40 mm, 48 threads."""
    p = np.arange(N) / N * 48
    x = np.abs(np.sin(np.pi * p))[None, :] * np.ones((N, 1))
    y = np.abs(np.sin(np.pi * p))[:, None] * np.ones((1, N))
    over = ((np.floor(p)[None, :] + np.floor(p)[:, None]) % 2) == 0
    h = np.where(over, y * (0.6 + 0.4 * x), x * (0.6 + 0.4 * y))
    slub = fbm(8, 8, 121, 4)
    t = 0.62 + 0.28 * h + 0.14 * slub
    save("cloth", np.repeat(t[..., None], 3, -1), h * 0.0045, 0.86 - 0.08 * h, 1.0)


def pages():
    """The cut edge of a block of pages, leaves stacked up v: the picture is 60 mm, 160 leaves."""
    leaf = np.random.default_rng(5).random(N // 4).repeat(4)[:, None] * np.ones((1, N))
    along = fbm(6, 256, 131, 2)
    t = 0.80 + 0.13 * (leaf - 0.5) + 0.06 * along
    save("pages", t[..., None] * np.array([1.0, 0.92, 0.76]), (leaf - 0.5) * 0.0010, 0.9 + 0.05 * along, 1.0)


if __name__ == "__main__":
    for make in (wood, paint, plaster, cloth, pages):
        make()
        print(make.__name__)
