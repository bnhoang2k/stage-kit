# Packs Poly Haven's leafy_grass (2k jpg) into the coast's ground set: colour with its AO multiplied in, normal (GL), roughness;
# 1024 px WebP. usage: python3 -I pack_grass.py <src dir> <out dir>
import sys, json, os
import numpy as np
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
N = 1024
def load(k, mode):
    return Image.open(os.path.join(src, f"leafy_grass_{k}_2k.jpg")).convert(mode).resize((N, N), Image.LANCZOS)
diff = np.asarray(load("diff", "RGB")).astype(np.float64) / 255
ao = np.asarray(load("ao", "L")).astype(np.float64) / 255
lin = np.where(diff <= 0.04045, diff / 12.92, ((diff + 0.055) / 1.055) ** 2.4) * ao[..., None]
srgb = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * lin ** (1 / 2.4) - 0.055)
Image.fromarray((srgb * 255 + 0.5).clip(0, 255).astype(np.uint8)).save(os.path.join(out, "grass_color.webp"), quality=85, method=6)
load("nor_gl", "RGB").save(os.path.join(out, "grass_normal.webp"), quality=90, method=6)
load("rough", "L").convert("RGB").save(os.path.join(out, "grass_rough.webp"), quality=85, method=6)
mean = lin.reshape(-1, 3).mean(0)
print("linear mean (with AO):", [round(float(v), 4) for v in mean])
for f in ["grass_color.webp", "grass_normal.webp", "grass_rough.webp"]:
    print(f, os.path.getsize(os.path.join(out, f)))
