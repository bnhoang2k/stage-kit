# Builds bars/02-letter/props/weeds_atlas.webp: 512 x 512 RGBA. Weed tufts composed from leaves cut out of three CC0 Poly Haven plant
# diffuse maps (weed_plant_02, nettle_plant, dandelion_01; moss_01 for the moss), each leaf keyed by its UV island and its black ground;
# fallen leaves (tinted brown) and a little litter drawn here. Colour is bled into the clear texels so filtering never pulls in black.
# Usage: python3 -I atlas.py <keyed dir (key_<plant>.png, comps.json)> <out.webp> [sheet.jpg]
import sys, json, math, random, numpy as np
from PIL import Image, ImageDraw, ImageFilter
src, out = sys.argv[1], sys.argv[2]
C = json.load(open(src + '/comps.json'))
K = {p: Image.open(f'{src}/key_{p}.png').convert('RGBA') for p in C}
rng = random.Random(7)
def leaf(p, k):
    b = C[p][k]; return K[p].crop(tuple(b[:4]))
def place(canvas, im, base, root, tip, ang, scale):
    """Paste `im` (a leaf) so its base point (fractions of im) sits at `root` (px on canvas) and its tip direction `tip` (deg) turns to `ang`."""
    w, h = im.size; im = im.resize((max(1, int(w * scale)), max(1, int(h * scale))), Image.LANCZOS); w, h = im.size
    bx, by = base[0] * w, base[1] * h
    # Pad so the base is the centre, then rotate about it.
    R = int(math.hypot(max(bx, w - bx), max(by, h - by))) + 2
    pad = Image.new('RGBA', (2 * R, 2 * R), (0, 0, 0, 0)); pad.paste(im, (int(R - bx), int(R - by)))
    pad = pad.rotate(-(ang - tip), resample=Image.BICUBIC)  # PIL rotates counter-clockwise; image y is down
    canvas.alpha_composite(pad, (int(root[0] - R), int(root[1] - R)))
S = 4  # compose at 4x, then reduce premultiplied
def cell(w, h): return Image.new('RGBA', (w * S, h * S), (0, 0, 0, 0))
def reduce(c, w, h):
    a = np.asarray(c).astype(float) / 255; pm = a.copy(); pm[..., :3] *= a[..., 3:4]
    r = np.stack([np.asarray(Image.fromarray((pm[..., i] * 255).astype(np.uint8)).resize((w, h), Image.BOX)).astype(float) / 255 for i in range(4)], -1)
    # A cell's sides fade over 8 px, so no leaf ends in a straight cut where it ran past its cell.
    wx = np.clip(np.minimum(np.arange(w) + .5, w - .5 - np.arange(w)) / 8, 0, 1); wy = np.clip((np.arange(h) + .5) / 8, 0, 1)
    return r * (wx[None, :, None] * wy[:, None, None])  # premultiplied
cells = []
# T0: dandelion rosette, 128 x 256 (leaves fan up from the root)
c = cell(128, 256); root = (64 * S, 252 * S)
for (k, base, tip, ang, sc) in [(2, (.55, .99), -90, -118, 1.0), (1, (.45, .01), 90, -62, .95), (18, (.02, .5), 0, -96, .9), (2, (.55, .99), -90, -80, .85), (27, (0., .35), 0, -140, .7), (18, (.02, .5), 0, -42, .65)]:
    place(c, leaf('dandelion_01', k), base, root, tip, ang, sc * 0.62)
cells.append(('T0', c, 128, 256))
# T1: nettle clump: two stems with leaves along them, alternate sides
c = cell(128, 256)
for sx, top, lean in [(58, 40, -6), (74, 90, 8)]:
    tx = sx + (254 - top) * math.tan(math.radians(lean))
    ImageDraw.Draw(c).line([(sx * S, 254 * S), (tx * S, top * S)], fill=(92, 104, 58, 255), width=int(2.2 * S))
    for j, y in enumerate(range(top + 14, 240, 34)):
        side = 1 if (j + (sx > 60)) % 2 else -1; k = [2, 6, 10, 13][(j + sx) % 4]
        x = sx + (254 - y) * math.tan(math.radians(lean))
        place(c, leaf('nettle_plant', k), (1., .5), (x * S, y * S), 180, -90 + side * (55 + 10 * rng.random()), (0.42 + 0.14 * (y / 254)))
    place(c, leaf('nettle_plant', 5), (.5, 1.), ((sx + (254 - top) * math.tan(math.radians(lean))) * S, (top + 30) * S), -90, -90 + lean, 0.55)
cells.append(('T1', c, 128, 256))
# T2: dock-like broad leaves (weed_plant_02), fanned
c = cell(128, 256); root = (70 * S, 254 * S)
for (k, base, tip, ang, sc) in [(4, (1., .2), 190, -112, .62), (0, (1., .5), 180, -62, .66), (5, (1., .55), 180, -94, .74), (3, (1., .55), 180, -134, .5), (3, (1., .55), 180, -40, .5)]:
    place(c, leaf('weed_plant_02', k), base, root, tip, ang, sc)
cells.append(('T2', c, 128, 256))
# T3: moss and fern-like sprigs in a clump
c = cell(128, 256)
for (k, x, sc) in [(3, 44, .85), (7, 70, .8), (8, 92, .75), (5, 58, .9), (4, 30, .65)]:
    im = leaf('moss_01', k); place(c, im, (.5, 1.), (x * S, 254 * S), -90, -90 + rng.uniform(-14, 14), sc * 300 * S / 4 / im.size[1] * 4 / 3)
cells.append(('T3', c, 128, 256))
# Short cells, 128 x 128
c = cell(128, 128)
for (k, x, sc) in [(6, 30, .55), (4, 62, .5), (6, 96, .5), (2, 48, .5), (2, 80, .45)]:
    im = leaf('moss_01', k); place(c, im, (.5, 1.), (x * S, 126 * S), -90, -90 + rng.uniform(-30, 30), sc * 200 * S / 4 / im.size[1] * 4 / 3 * .8)
cells.append(('S0', c, 128, 128))
c = cell(128, 128); root = (64 * S, 126 * S)
for (k, base, tip, ang, sc) in [(2, (.55, .99), -90, -140, .55), (1, (.45, .01), 90, -40, .5), (18, (.02, .5), 0, -95, .5), (18, (.02, .5), 0, -165, .45), (27, (0., .35), 0, -15, .4)]:
    place(c, leaf('dandelion_01', k), base, root, tip, ang, sc * 0.33)
cells.append(('S1', c, 128, 128))
c = cell(128, 128)
for (k, x, ang, sc) in [(5, 50, -100, .55), (8, 80, -80, .5), (5, 66, -90, .45)]:
    im = leaf('nettle_plant', k); place(c, im, (.5, 1.), (x * S, 126 * S), -90, ang, sc * 1.6)
cells.append(('S2', c, 128, 128))
c = cell(128, 128)
for (k, x, sc) in [(0, 30, .5), (1, 50, .45), (0, 72, .42), (1, 95, .48), (2, 62, .4)]:
    im = leaf('moss_01', k); place(c, im, (.5, 1.), (x * S, 126 * S), -90, -90 + rng.uniform(-22, 22), sc * 120 * S / im.size[1])
cells.append(('S3', c, 128, 128))
# Scatter, 64 x 64 each: fallen leaves (cut leaves, browned) and litter (drawn).
def brown(im, f, g):
    a = np.asarray(im).astype(float); l = a[..., :3].mean(-1, keepdims=True)
    tone = np.array(f)[None, None, :] * (0.55 + 0.9 * l / 255) * 255
    a[..., :3] = a[..., :3] * (1 - g) + tone * g; return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
for j, (p, k, base, tip, f, g) in enumerate([('weed_plant_02', 1, (.45, .01), 90, (.55, .38, .16), .55), ('dandelion_01', 18, (.02, .5), 0, (.42, .3, .14), .8), ('nettle_plant', 13, (1., .5), 180, (.35, .24, .12), .75), ('weed_plant_02', 3, (1., .55), 180, (.5, .33, .15), .85), ('nettle_plant', 2, (1., .5), 180, (.48, .36, .16), .7), ('weed_plant_02', 1, (.45, .01), 90, (.62, .45, .2), .35)]):
    c = cell(64, 64); im = brown(leaf(p, k), f, g); sc = 60 * S / max(im.size)
    place(c, im, base, (32 * S - 0 , 32 * S), tip, tip, 1.0 * sc) if False else None
    w2 = im.resize((int(im.size[0] * sc), int(im.size[1] * sc)), Image.LANCZOS); c.alpha_composite(w2.rotate(rng.uniform(0, 360), resample=Image.BICUBIC, expand=False), ((64 * S - w2.size[0]) // 2, (64 * S - w2.size[1]) // 2))
    cells.append((f'F{j}', c, 64, 64))
def paper(fill, lines, seed):
    r = random.Random(seed); c = cell(64, 64); d = ImageDraw.Draw(c)
    pts = [(32 * S + math.cos(a) * r.uniform(14, 27) * S, 32 * S + math.sin(a) * r.uniform(12, 24) * S) for a in [i * 2 * math.pi / 9 + r.uniform(-.2, .2) for i in range(9)]]
    d.polygon(pts, fill=fill + (255,))
    # creases: lines of shade from edge to edge
    for _ in range(5):
        a, b = r.choice(pts), r.choice(pts); sh = r.uniform(.72, .9)
        d.line([a, b], fill=tuple(int(v * sh) for v in fill) + (255,), width=S)
    if lines:  # faint unreadable print: grey dashes
        for yy in range(int(22 * S), int(42 * S), int(3 * S)):
            x = 18 * S
            while x < 44 * S:
                L = r.uniform(2, 6) * S; d.line([(x, yy), (x + L, yy)], fill=(110, 110, 105, 255), width=1); x += L + r.uniform(1, 3) * S
    return c.filter(ImageFilter.GaussianBlur(1.2))
cells.append(('P0', paper((214, 210, 196), True, 1), 64, 64))
cells.append(('P1', paper((196, 190, 170), False, 2), 64, 64))
def wrapper(col, seed):
    r = random.Random(seed); c = cell(64, 64); d = ImageDraw.Draw(c)
    cx, cy = 32 * S, 32 * S; pts = [(cx + math.cos(a) * r.uniform(8, 18) * S, cy + math.sin(a) * r.uniform(6, 12) * S) for a in [i * 2 * math.pi / 8 for i in range(8)]]
    d.polygon(pts, fill=col + (255,))
    for _ in range(6):  # foil glints and creases
        a, b = r.choice(pts), r.choice(pts); d.line([a, b], fill=(200, 200, 196, 255) if r.random() < .4 else tuple(int(v * .6) for v in col) + (255,), width=S)
    return c.filter(ImageFilter.GaussianBlur(1.0))
cells.append(('P2', wrapper((140, 46, 40), 3), 64, 64))   # a faded red wrapper, no print
cells.append(('P3', wrapper((52, 74, 120), 4), 64, 64))   # a faded blue one
# P4: three cigarette ends and a bottle cap
c = cell(64, 64); d = ImageDraw.Draw(c)
for (x, y, a) in [(18, 20, .3), (40, 44, 2.1), (46, 18, 1.2)]:
    dx, dy = math.cos(a) * 7 * S, math.sin(a) * 7 * S
    d.line([(x * S - dx, y * S - dy), (x * S, y * S)], fill=(176, 120, 60, 255), width=3 * S); d.line([(x * S, y * S), (x * S + dx * .6, y * S + dy * .6)], fill=(222, 218, 205, 255), width=3 * S)
d.ellipse([20 * S, 38 * S, 31 * S, 49 * S], fill=(150, 150, 146, 255)); d.ellipse([22 * S, 40 * S, 29 * S, 47 * S], fill=(118, 118, 114, 255))
cells.append(('P4', c.filter(ImageFilter.GaussianBlur(1.0)), 64, 64))
# P5: a flattened paper cup lid / card scrap, buff
cells.append(('P5', paper((170, 150, 118), False, 6), 64, 64))
# Lay out: row 0 (y 0-256) T0..T3; row 1 (y 256-384) S0..S3; rows 2-3 (y 384-512) 8 scatter cells of 64 a row.
A = np.zeros((512, 512, 4)); uv = {}
x = 0
for name, c, w, h in cells:
    if name.startswith('T'): ox, oy = 128 * int(name[1]), 0
    elif name.startswith('S'): ox, oy = 128 * int(name[1]), 256
    elif name.startswith('F'): j = int(name[1]); ox, oy = 64 * j, 384
    else: j = int(name[1]); ox, oy = 64 * j, 448
    if name.startswith('F') and int(name[1]) >= 8: continue
    A[oy:oy + h, ox:ox + w] = reduce(c, w, h)
    uv[name] = [ox / 512, 1 - (oy + h) / 512, w / 512, h / 512]  # u0, v0 (three flips y on load), du, dv
# un-premultiply, then bleed colour into clear texels (8 passes of a 3x3 mean of the opaque neighbours)
al = A[..., 3:4]; rgb = np.where(al > 1e-4, A[..., :3] / np.maximum(al, 1e-4), 0)
have = (al[..., 0] > .02).astype(float)
for _ in range(12):
    acc = np.zeros_like(rgb); n = np.zeros(have.shape)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            acc += np.roll(np.roll(rgb * have[..., None], dy, 0), dx, 1); n += np.roll(np.roll(have, dy, 0), dx, 1)
    fill = (have == 0) & (n > 0); rgb[fill] = acc[fill] / n[fill][:, None]; have = np.maximum(have, fill.astype(float))
rgb[have == 0] = rgb[have > 0].mean(0)
img = Image.fromarray(np.concatenate([np.clip(rgb, 0, 1), al], -1).__mul__(255).astype(np.uint8), 'RGBA')
img.save(out, 'WEBP', quality=88, alpha_quality=100, method=6)
json.dump(uv, open(out + '.uv.json', 'w'), indent=0)
if len(sys.argv) > 3:
    bg = Image.new('RGBA', (512, 512), (255, 0, 255, 255)); bg.alpha_composite(img); bg.convert('RGB').resize((1024, 1024), Image.NEAREST).save(sys.argv[3], quality=90)
import os; print(out, os.path.getsize(out), 'bytes', len(uv), 'cells')
