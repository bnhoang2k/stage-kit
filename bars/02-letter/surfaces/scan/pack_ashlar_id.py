# pack_ashlar_id.py <download dir> <out dir>: packs the ashlar scan's detail map, ashlar_detail.webp, with each stone's identity in alpha.
#
# Source: Poly Haven sandstone_blocks_05 by Rob Tuytel, CC0 (https://polyhaven.com/a/sandstone_blocks_05). The download dir holds
# sandstone_blocks_05/sandstone_blocks_05_{diff,ao,disp}_1k.jpg from https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/sandstone_blocks_05/
# (the API lists them at https://api.polyhaven.com/files/sandstone_blocks_05). Needs numpy and Pillow.
#
# RGB is the first packing (R tone, G ambient occlusion, B height): rolled 763 rows so a full-width bed joint lies on the tile edge,
# and each course's stone tone flattened to the scan's mean (ashlar.json "rows_flattened"). Its lossy VP8 bitstream (WebP quality 80)
# is unchanged by the alpha.
# Alpha (lossless, the WebP ALPH chunk) is each stone's identity: alpha = 128 + 127 v. v is 0 in the joints (the bed joints' band and
# each head joint's run), 0.10 to 0.45 for the stones the tile's vertical edge cuts (the shader hashes the tile edge they straddle, so
# their two halves match) and 0.55 to 1 for the rest (hashed per tile); stratified in each band and shuffled by a seeded stream, so
# neighbours differ. Head joints: in each course's middle rows, the columns dark in the AO in most rows (scanUVc in scene/coded.ts
# reads it). Prints a report (stones, edge stones, joint share, bytes, that the alpha reads back exactly and the RGB is unchanged).
import sys, json, os, numpy as np
from PIL import Image
dl, out = sys.argv[1], sys.argv[2]; os.makedirs(out, exist_ok=True)
pid, size, r = 'sandstone_blocks_05', 1024, 763
SEED = int(os.environ.get('SEED', '20261210'))
def lin(c): c = c / 255.0; return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def g(p): return np.asarray(Image.open(p).convert('L'), dtype=np.float64) / 255
def rgb(p): return np.asarray(Image.open(p).convert('RGB'), dtype=np.float64)
d = f'{dl}/{pid}'
diff, ao, disp = rgb(f'{d}/{pid}_diff_1k.jpg'), g(f'{d}/{pid}_ao_1k.jpg'), g(f'{d}/{pid}_disp_1k.jpg')
diff, ao, disp = (np.roll(a, -r, axis=0) for a in (diff, ao, disp))
L = lin(diff) @ np.array([0.2126, 0.7152, 0.0722])
T = 0.5 * L / L.mean()
am = ao.mean(axis=1); stone_ao = np.median(am)
low = am < stone_ao - 0.06
band = low.copy()
for k in range(1, 4): band |= np.roll(low, k) | np.roll(low, -k)
edges = []; n = size
idx = np.where(low)[0]
runs = []
for i in idx:
    if runs and (i - runs[-1][-1]) <= 2: runs[-1].append(i)
    else: runs.append([i])
if len(runs) > 1 and runs[0][0] == 0 and runs[-1][-1] == n - 1: runs[0] = runs.pop() + runs[0]
for run in runs: edges.append(int(run[int(np.argmin(am[run]))]))
edges = sorted(e % n for e in edges)
ys = np.arange(n); good = ~band
cid = np.searchsorted(np.array(edges), ys, side='right') % len(edges)
KEEP = 1.0
def flatten(X, keep):
    m = X.mean(axis=1)
    yy = np.concatenate([ys[good] - n, ys[good], ys[good] + n]); mm = np.concatenate([m[good]] * 3)
    P = np.interp(ys, yy, mm)
    k = 9; P = np.convolve(np.concatenate([P[-k:], P, P[:k]]), np.ones(k) / k, 'same')[k:-k]
    target = P[good].mean()
    Pc = np.array([P[good & (cid == c)].mean() for c in range(len(edges))])[cid]
    Pc = np.where(band, P, Pc)
    return X * (target / (Pc * (P / Pc) ** (1 - keep)))[:, None]
Tf = flatten(T, KEEP)
tone = np.clip(Tf * (0.5 / Tf.mean()), 0.0, 0.85)
rgb8 = np.clip(np.round(np.dstack([tone, ao, disp]) * 255), 0, 255).astype(np.uint8)
# --- stones ---
# Head joints: in each course's middle rows, the columns that are dark (AO under the course median - .15, within a px either side) in
# more than 60% of the rows (a joint runs the course's height; pores do not), local maxima merged within 30 px.
beds = [0] + [e for e in edges if e] + [n]
lab = -np.ones((n, n), np.int32); cross = np.zeros((n, n), bool); head = np.zeros((n, n), bool); cut_stats = []; nl = 0; ncross = 0
for c in range(len(beds) - 1):
    y0, y1 = beds[c], beds[c + 1]; m0, m1 = y0 + (y1 - y0) // 8 + 6, y1 - (y1 - y0) // 8 - 6
    blk = ao[m0:m1]; med = np.median(blk); dk = blk < med - .15
    fr = (dk | np.roll(dk, 1, 1) | np.roll(dk, -1, 1)).mean(0)
    cand = [x for x in range(n) if fr[x] > .6 and fr[x] >= fr[(x - 1) % n] and fr[x] >= fr[(x + 1) % n]]
    cs = []
    for x in cand:
        if cs and (x - cs[-1]) < 30:
            if fr[x] > fr[cs[-1]]: cs[-1] = x
        else: cs.append(x)
    if len(cs) > 1 and cs[0] + n - cs[-1] < 30: cs.pop(0 if fr[cs[0]] < fr[cs[-1]] else -1)
    colm = blk.mean(0); cm = np.median(colm)
    for x in cs:  # the joint's run: either side of the cut while the column mean stays dark (at most 9 px), and 2 px more
        lo_, hi_ = x, x
        while (x - lo_) < 9 and colm[(lo_ - 1) % n] < cm - .04: lo_ -= 1
        while (hi_ - x) < 9 and colm[(hi_ + 1) % n] < cm - .04: hi_ += 1
        for xx in range(lo_ - 2, hi_ + 3): head[y0:y1, xx % n] = True
    for i, x in enumerate(cs):
        xe = cs[(i + 1) % len(cs)]; span = (xe - x) % n or n
        cols = np.array([(x + k) % n for k in range(span)])
        lab[y0:y1, cols] = nl
        if (x + span) > n: cross[y0:y1, cols] = True; ncross += 1
        nl += 1
    cut_stats.append(len(cs))
jm = band[:, None] | head
# ids: joints 0; stones that cross the tile's vertical edge 0.10 to 0.45 (the shader hashes them by the tile edge they straddle, so
# their two halves, in two tiles, match); every other stone 0.55 to 1 (the shader adds a per-tile hash). Stratified within each band, shuffled.
rng = np.random.default_rng(SEED)
isc = np.array([cross[lab == k].any() for k in range(nl)])
v = np.zeros(nl)
ki = np.where(~isc)[0]; kc_ = np.where(isc)[0]
v[ki] = .55 + .45 * (rng.permutation(len(ki)) + 0.5) / len(ki)
v[kc_] = .10 + .35 * (rng.permutation(len(kc_)) + 0.5) / len(kc_)
va = np.where((lab >= 0) & ~jm, v[np.maximum(lab, 0)], 0.0)
alpha = np.clip(np.round(128 + 127 * va), 128, 255).astype(np.uint8)
path = f'{out}/ashlar_detail.webp'
import struct, tempfile
tmp = tempfile.mkdtemp()
def chunks(b):
    i = 12; o = {}
    while i < len(b):
        t = b[i:i + 4]; ln = struct.unpack('<I', b[i + 4:i + 8])[0]; o[t] = b[i:i + 8 + ln + (ln & 1)]; i += 8 + ln + (ln & 1)
    return o
Image.fromarray(np.dstack([rgb8, alpha]), 'RGBA').save(f'{tmp}/rgba.webp', quality=80, method=6, alpha_quality=100)
Image.fromarray(rgb8).save(f'{tmp}/rgb.webp', quality=80, method=6)
ca, cr = chunks(open(f'{tmp}/rgba.webp', 'rb').read()), chunks(open(f'{tmp}/rgb.webp', 'rb').read())
# lossy RGB + lossless alpha: VP8X (alpha flag), ALPH (from the RGBA encode), VP8 (the RGB-only encode, the shipped bitstream)
vp8x = b'VP8X' + struct.pack('<I', 10) + bytes([0x10, 0, 0, 0]) + (size - 1).to_bytes(3, 'little') + (size - 1).to_bytes(3, 'little')
body = b'WEBP' + vp8x + ca[b'ALPH'] + cr[b'VP8 ']
open(path, 'wb').write(b'RIFF' + struct.pack('<I', len(body)) + body)
back = np.asarray(Image.open(path).convert('RGBA'))
back0 = np.asarray(Image.open(f'{tmp}/rgb.webp').convert('RGB'))
rep = dict(id=pid, size=size, roll=r, stones=int(nl), heads_per_course=cut_stats, edge_crossers=int(ncross),
           joint_share=round(float(jm.mean()), 3), alpha_exact=bool((back[..., 3] == alpha).all()),
           rgb_same_as_rgb_only=bool((back[..., :3] == back0).all()), bytes=os.path.getsize(path), bytes_rgb_only=os.path.getsize(f'{tmp}/rgb.webp'),
           id_scheme='alpha = 128 + 127*v (lossless); v 0 joints, 0.10-0.45 stones crossing the tile edge (per-row variation only), 0.55-1 other stones (per-tile hash); stratified, shuffled by numpy default_rng(%d)' % SEED)
print(json.dumps(rep))
