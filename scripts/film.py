"""Cuts the drawn characters out of their magenta pose pictures.

python3 scripts/film.py <folder with the source pictures>

Opening film: bowlA/bowlB and batA/batB are the left and right two thirds of a 750 x 500 pose sheet.
Live animations: run0-2 and walk0-2 hold one batter each, duck0-3 one duck each (feet at the bottom).
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

SRC = Path(sys.argv[1])
OUT = Path(__file__).parent.parent / 'public/film'
HEIGHT = 750  # pixels for a full 500-unit sheet height
POSES = {
    'run': ('bowlA', 12, 55, 242, 496), 'leap': ('bowlA', 288, 0, 452, 456), 'release': ('bowlB', 548, 0, 684, 498),
    'stance': ('batA', 12, 8, 256, 482), 'contact': ('batA', 300, 50, 440, 484), 'follow': ('batB', 514, 0, 740, 486),
}

def cut(name, rows=None):
    a = np.asarray(Image.open(SRC / f'{name}.png').convert('RGB')).astype(float)
    if rows: a = a[rows[0]:rows[1]]
    edge = max(2, a.shape[0] // 60)
    bg = np.median(np.concatenate([a[-edge:].reshape(-1, 3), a[:, :edge].reshape(-1, 3)]), axis=0)
    key = np.minimum(a[..., 0], a[..., 2]) - a[..., 1]
    full = min(bg[0], bg[2]) - bg[1]
    alpha = 1 - np.clip((key / full - 0.08) / 0.8, 0, 1)
    safe = np.maximum(alpha, 0.05)[..., None]
    color = np.clip((a - (1 - alpha[..., None]) * bg) / safe, 0, 255)
    # No pink edge light left on the figures.
    limit = color[..., 1] + 14
    spill = (color[..., 0] > limit) & (color[..., 2] > limit)
    for ch in (0, 2):
        color[..., ch] = np.where(spill, np.minimum(color[..., ch], limit), color[..., ch])
    return Image.fromarray(np.dstack([color, alpha * 255]).round().astype('uint8'), 'RGBA')

def save(im, name):
    im.save(OUT / f'{name}.webp', quality=80, alpha_quality=85, method=6)

for name, (sheet, x1, y1, x2, y2) in POSES.items():
    im = cut(sheet)
    u, left = im.height / 500, 250 if sheet.endswith('B') else 0
    k = HEIGHT / 500
    save(im.crop([round(v * u) for v in (x1 - left, y1, x2 - left, y2)]).resize((round((x2 - x1) * k), round((y2 - y1) * k)), Image.LANCZOS), name)

def stand(im, cell, scale, middle):
    """Puts a figure into a square cell: feet on the bottom edge, `middle` (source x) in the centre."""
    box = Image.fromarray(np.asarray(im)[..., 3] > 60).getbbox()
    im = im.crop((0, 0, im.width, box[3])).resize((round(im.width * scale), round(box[3] * scale)), Image.LANCZOS)
    left, top = round(middle * scale - cell / 2), im.height - cell
    out = im.crop((left, top, left + cell, top + cell))
    return out

def strip(cells):
    out = Image.new('RGBA', (sum(c.width for c in cells), cells[0].height))
    for i, c in enumerate(cells): out.paste(c, (i * c.width, 0))
    return out

def stride(im, s, hip=235, middle=268, bat=((205, 240), (262, 236), (290, 478), (242, 482))):
    """The legs swing past each other: below the hip the picture closes towards the middle, the bat keeps its shape."""
    from PIL import ImageDraw
    a = np.asarray(im).astype(float); a[..., :3] *= a[..., 3:] / 255
    foot = 535
    out = a.copy()
    xs = np.arange(a.shape[1])
    lift = (1 - s) * 16
    for y in range(a.shape[0]):
        src_y = y if y < hip else hip + (y - hip) * (foot - hip) / (foot - hip + lift)
        k = 1 - (1 - s) * np.clip((src_y - hip) / 110, 0, 1)
        xx = middle + (xs - middle) / k
        r0 = min(int(src_y), a.shape[0] - 2); f = src_y - r0
        row = a[r0] * (1 - f) + a[r0 + 1] * f
        out[y] = np.stack([np.interp(xx, xs, row[:, c], 0, 0) for c in range(4)], axis=1)
    mask = Image.new('L', im.size); ImageDraw.Draw(mask).polygon([(x, y) for x, y in bat], fill=255)
    m = (np.asarray(mask) > 0)[..., None] * a[..., 3:] / 255
    out = a * (m > 0) + out * (1 - m)
    out[..., :3] = np.where(out[..., 3:] > 0, out[..., :3] / np.maximum(out[..., 3:], 1) * 255, 0)
    return Image.fromarray(out.clip(0, 255).round().astype('uint8'), 'RGBA')

run = [stand(cut(f'run{i}'), 440, 0.86, m) for i, m in enumerate((280, 268, 268))]
walk = cut('walk0')
WALK = 8
steps = [stand(stride(walk, 0.5 + 0.5 * abs(np.cos(np.pi * i / WALK))), 440, 0.82, 268) for i in range(WALK)]
save(strip(run), 'batter-run')
save(strip(steps), 'batter-walk')
ducks = [stand(cut(f'duck{i}', r), 340, 0.92, m) for i, (r, m) in enumerate((((0, 395), 300), ((0, 395), 243), ((190, 600), 300), ((190, 600), 243)))]
save(strip(ducks), 'duck')
print({p.name: f'{p.stat().st_size // 1024} KB' for p in sorted(OUT.glob('*.webp'))})
