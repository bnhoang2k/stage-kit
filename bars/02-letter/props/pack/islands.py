# Rasterise a Poly Haven plant's UV triangles into a mask (its leaves' exact outlines), so the diffuse's padding smears key out.
# Usage: python3 -I islands.py <gltf> <diffuse> <out.png>   (writes RGBA at the diffuse's size)
import sys, json, numpy as np
from PIL import Image, ImageDraw
gp, dp, op = sys.argv[1:4]
g = json.load(open(gp)); import os
binp = os.path.join(os.path.dirname(gp), g['buffers'][0]['uri']); B = open(binp, 'rb').read()
def acc(i):
    a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]; n = {'VEC3': 3, 'VEC2': 2, 'SCALAR': 1}[a['type']]
    dt = {5126: np.float32, 5123: np.uint16, 5125: np.uint32}[a['componentType']]
    off = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    return np.frombuffer(B, dt, a['count'] * n, off).reshape(-1, n) if n > 1 else np.frombuffer(B, dt, a['count'], off)
im = Image.open(dp).convert('RGB'); W, H = im.size
S = 4; mask = Image.new('L', (W * S, H * S), 0); d = ImageDraw.Draw(mask)
for m in g['meshes']:
    for pr in m['primitives']:
        uv = acc(pr['attributes']['TEXCOORD_0']); ix = acc(pr['indices']).reshape(-1, 3)
        for t in ix:
            d.polygon([(uv[k][0] * W * S, uv[k][1] * H * S) for k in t], fill=255)
mask = mask.resize((W, H), Image.LANCZOS)
rgba = im.copy(); rgba.putalpha(mask); rgba.save(op)
print(op, W, H, 'coverage', np.asarray(mask).mean() / 255)
