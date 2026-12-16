#!/usr/bin/env python3
"""Regenerate the write-up figures and the web gallery thumbnails from the port's frames.
Needs FRAMES_DIR with frames.bin + pals.bin written by `node figures/dumpframes.mjs FRAMES_DIR` (the readable port, bit-exact on 0..5207).
Usage: ~/venv/bin/python figures/make_figures.py FRAMES_DIR   (from the acme_303 directory)"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
F = sys.argv[1]
OUT = os.path.join(R, 'figures'); WEB = os.path.join(R, 'web/assets')
FONT = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf', 13)
MT = json.load(open(os.path.join(R, 'web/assets/mt.json')))   # frame -> module seconds

def idx(k):
    with open(os.path.join(F, 'frames.bin'), 'rb') as f:
        f.seek(k * 64000); return np.frombuffer(f.read(64000), np.uint8).reshape(200, 320)
def pal(k):
    with open(os.path.join(F, 'pals.bin'), 'rb') as f:
        f.seek(k * 768); p = np.frombuffer(f.read(768), np.uint8).reshape(256, 3).astype(np.uint16)
    return (p * 255 // 63).astype(np.uint8)
def frame(k): return Image.fromarray(pal(k)[idx(k)])
def wide(im, w=320):      # 320x200 shown 4:3 (pixels 1.2x taller than wide)
    return im.resize((w, w * 3 // 4), Image.LANCZOS)
def zoom(k, box, s):      # nearest-neighbour crop, pixel aspect kept 1:1.2
    x0, y0, x1, y1 = box; c = frame(k).crop(box)
    return c.resize(((x1 - x0) * s, int((y1 - y0) * s * 1.2)), Image.NEAREST)
def mmss(k): t = MT[k]; return '%d:%02d' % (t // 60, t % 60)
def label(im, text, xy=(4, 2)):
    d = ImageDraw.Draw(im); x, y = xy; w = d.textlength(text, font=FONT)
    d.rectangle((x - 2, y - 1, x + w + 2, y + 15), fill=(0, 0, 0)); d.text((x, y), text, fill=(255, 230, 80), font=FONT); return im
def grid(tiles, cols, pad=4, bg=(24, 24, 24)):
    w = max(t.width for t in tiles); h = max(t.height for t in tiles); rows = (len(tiles) + cols - 1) // cols
    out = Image.new('RGB', (cols * (w + pad) + pad, rows * (h + pad) + pad), bg)
    for i, t in enumerate(tiles): out.paste(t, (pad + (i % cols) * (w + pad), pad + (i // cols) * (h + pad)))
    return out
def save(im, name): im.save(os.path.join(OUT, name), optimize=True); print(name, im.size)

# scenes: first frame of each, from the function-entry trace of the recompile (see WRITEUP-effects.md section 2)
SCENES = [(600, 'feedback tunnel'), (830, '303 counter'), (1100, 'stripes + inset'), (1420, 'it mings'),
          (1480, 'blob + vic'), (1650, 'video: harlequin'), (1850, 'glow lines'), (1900, 'rings'),
          (2100, 'kaleidoscope'), (2200, 'mask'), (2700, 'hex tunnel'), (2850, 'spiral lines'),
          (3000, 'vic / music'), (3300, 'plasma ball'), (3500, 'flare'), (3650, 'face + inset'),
          (3820, 'face in tunnel'), (4170, 'video: by you'), (4600, 'icons'), (5000, 'the 303')]
save(grid([label(wide(frame(k), 256), '%s %s' % (mmss(k), t)) for k, t in SCENES], 4), 'parts.png')

# texture grid (asm 1): a frame of the opening and a crop with the 8x8 block grid drawn over it
k = 600; z = zoom(k, (120, 56, 200, 112), 5); d = ImageDraw.Draw(z)   # crop on the 8x8 block grid
for x in range(0, 80, 8): d.line([(x * 5, 0), (x * 5, z.height)], fill=(255, 220, 0))
for y in range(0, 56, 8): yy = int(y * 5 * 1.2); d.line([(0, yy), (z.width, yy)], fill=(255, 220, 0))
save(grid([label(wide(frame(k), 400), 'frame %d (%s)' % (k, mmss(k))), label(z.resize((400, 360)), 'x5, 8x8 blocks')], 2), 'grid.png')

# video decoder (asm 2): a frame of the harlequin sequence and an x8 crop showing the 4x4 ordered dither
k = 1650
save(grid([label(wide(frame(k), 400), 'frame %d (%s)' % (k, mmss(k))), label(zoom(k, (150, 60, 200, 98), 8).resize((400, 365)), 'x8 crop')], 2), 'video.png')

# glow lines (asm 5): one dword add = three pixels
k = 2850
save(grid([label(wide(frame(k), 400), 'frame %d (%s)' % (k, mmss(k))), label(zoom(k, (140, 80, 190, 118), 8).resize((400, 365)), 'x8 crop')], 2), 'glow.png')

# film grain (asm 6) and the inset picture (effects)
k = 1480
save(grid([label(wide(frame(k), 400), 'frame %d (%s)' % (k, mmss(k))), label(zoom(k, (20, 40, 70, 78), 8).resize((400, 365)), 'x8 crop: noise')], 2), 'grain.png')

# gallery thumbnails for the web pages (4:3, webp)
for k, _ in SCENES: wide(frame(k), 480).save(os.path.join(WEB, 'g%04d.webp' % k), quality=85)
print('ok')
