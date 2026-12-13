# Builds bars/02-letter/props/plate.webp (256 x 128 RGBA, hand-made): the lane's street name plate (an invented name, black on white
# enamel with a black rule, as the Old Town's plates are), a solid white patch for the plain prop pieces, and four painted numbers
# (white, tinted by the piece that carries them: a bin's, a door's). Lettering is DejaVu Sans Bold, squeezed to 80% width (Bitstream Vera licence,
# free to embed), baked here; no font loads at runtime. Usage: python3 -I plate.py <out.webp> [preview.jpg]
import sys, os
from PIL import Image, ImageDraw, ImageFont, ImageFilter
NAME = 'TALLOW WYND'
S = 4
im = Image.new('RGBA', (256 * S, 128 * S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
F = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
# the plate: an off-white enamel, a black rule inset, the name centred
d.rectangle([0, 0, 256 * S - 1, 64 * S - 1], fill=(226, 224, 214, 255))
d.rectangle([5 * S, 5 * S, 251 * S, 59 * S], outline=(22, 22, 22, 255), width=3 * S)
f = ImageFont.truetype(F, 34 * S); w = int(d.textlength(NAME, font=f))
t = Image.new('RGBA', (w, 48 * S), (0, 0, 0, 0)); ImageDraw.Draw(t).text((0, 0), NAME, font=f, fill=(18, 18, 18, 255))
t = t.resize((min(int(w * .8), 226 * S), 48 * S), Image.LANCZOS); im.alpha_composite(t, ((256 * S - t.size[0]) // 2, 12 * S))
# the white patch
d.rectangle([0, 64 * S, 32 * S - 1, 128 * S - 1], fill=(255, 255, 255, 255))
# painted numbers, brushed: white, a little ragged
fn = ImageFont.truetype(F, 46 * S)
for k, n in enumerate(['7', '9', '11', '8']):
    x0 = (32 + 56 * k) * S; w = int(d.textlength(n, font=fn))
    t = Image.new('RGBA', (w, 56 * S), (0, 0, 0, 0)); ImageDraw.Draw(t).text((0, 0), n, font=fn, fill=(255, 255, 255, 255))
    t = t.resize((min(w, 44 * S), 56 * S), Image.LANCZOS); im.alpha_composite(t, (x0 + (56 * S - t.size[0]) // 2, 68 * S))
im = im.resize((256, 128), Image.LANCZOS)
# bleed colour into clear texels (white) so filtering never pulls in black
px = im.load()
for y in range(64, 128):
    for x in range(32, 256):
        r, g, b, a = px[x, y]; px[x, y] = (255, 255, 255, a)
out = sys.argv[1]; im.save(out, 'WEBP', quality=90, alpha_quality=100, method=6)
print(out, os.path.getsize(out), 'bytes')
if len(sys.argv) > 2:
    bg = Image.new('RGBA', im.size, (60, 90, 60, 255)); bg.alpha_composite(im); bg.convert('RGB').resize((1024, 512), Image.NEAREST).save(sys.argv[2])
