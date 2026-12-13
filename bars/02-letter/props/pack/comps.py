# Label the keyed islands (alpha x not-black) of each plant at 256 px, list their boxes, draw a numbered sheet.
# Usage: python3 -I comps.py <dir holding isl_<plant>.png from islands.py> [sheet.jpg]; writes key_<plant>.png and comps.json there.
import sys, os, json, numpy as np
from PIL import Image, ImageDraw
from collections import deque
out = {}
D = sys.argv[1]
sheet = Image.new('RGB', (2048, 512), (255, 0, 255)); d = ImageDraw.Draw(sheet)
for pi, p in enumerate(['weed_plant_02', 'nettle_plant', 'dandelion_01', 'moss_01']):
    im = Image.open(os.path.join(D, f'isl_{p}.png')); a = np.asarray(im).astype(float)
    lum = a[..., :3].max(-1); al = a[..., 3] / 255 * np.clip((lum - 18) / 20, 0, 1)
    small = np.asarray(Image.fromarray((al * 255).astype(np.uint8)).resize((256, 256), Image.BOX)) > 40
    lab = np.zeros(small.shape, int); n = 0; boxes = []
    for y in range(256):
        for x in range(256):
            if small[y, x] and not lab[y, x]:
                n += 1; q = deque([(y, x)]); lab[y, x] = n; ys = [y, y]; xs = [x, x]; cnt = 0
                while q:
                    cy, cx = q.popleft(); cnt += 1
                    ys[0] = min(ys[0], cy); ys[1] = max(ys[1], cy); xs[0] = min(xs[0], cx); xs[1] = max(xs[1], cx)
                    for dy, dx in ((1,0),(-1,0),(0,1),(0,-1),(1,1),(-1,-1),(1,-1),(-1,1)):
                        yy, xx = cy+dy, cx+dx
                        if 0 <= yy < 256 and 0 <= xx < 256 and small[yy, xx] and not lab[yy, xx]: lab[yy, xx] = n; q.append((yy, xx))
                if cnt > 12: boxes.append([xs[0]*4, ys[0]*4, xs[1]*4+4, ys[1]*4+4, cnt])
    out[p] = boxes
    keyed = im.copy(); keyed.putalpha(Image.fromarray((al * 255).astype(np.uint8)))
    keyed.save(os.path.join(D, f'key_{p}.png'))
    sheet.paste(keyed.resize((512, 512)), (512 * pi, 0), keyed.resize((512, 512)))
    for k, b in enumerate(boxes):
        d.rectangle([512*pi + b[0]/2, b[1]/2, 512*pi + b[2]/2, b[3]/2], outline=(255,255,0)); d.text((512*pi + b[0]/2 + 2, b[1]/2 + 1), str(k), fill=(255,255,255))
json.dump(out, open(os.path.join(D, 'comps.json'), 'w'))
if len(sys.argv) > 2: sheet.save(sys.argv[2], quality=88)
for p, b in out.items(): print(p, len(b))
