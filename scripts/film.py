"""Cuts the opening film's characters out of their magenta pose sheets.

python3 scripts/film.py <bowler sheet> <batter sheet> <stadium picture>
Sheet positions are fractions of a 750 x 500 sheet, so any resolution works.
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

OUT = Path(__file__).parent.parent / 'public/film'
HEIGHT = 900  # pixels for a full 500-unit sheet height
POSES = {
    'run': (0, 12, 55, 242, 496), 'leap': (0, 288, 0, 452, 456), 'release': (0, 548, 0, 684, 498),
    'stance': (1, 12, 8, 256, 482), 'contact': (1, 300, 50, 440, 484), 'follow': (1, 514, 0, 740, 486),
}

def cut(path):
    a = np.asarray(Image.open(path).convert('RGB')).astype(float)
    corner = max(2, a.shape[0] // 60)
    bg = np.median(np.concatenate([a[:corner].reshape(-1, 3), a[:, :corner].reshape(-1, 3)]), axis=0)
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

bowler, batter, stadium = sys.argv[1:4]
OUT.mkdir(exist_ok=True)
sheets = [cut(bowler), cut(batter)]
for name, (i, x1, y1, x2, y2) in POSES.items():
    im = sheets[i]
    u = im.width / 750
    im = im.crop([round(v * u) for v in (x1, y1, x2, y2)])
    k = HEIGHT / 500
    im.resize((round((x2 - x1) * k), round((y2 - y1) * k)), Image.LANCZOS).save(OUT / f'{name}.webp', quality=80, alpha_quality=85, method=6)
Image.open(stadium).convert('RGB').resize((1350, 900), Image.LANCZOS).save(OUT / 'stadium.webp', quality=66, method=6)
print({p.name: f'{p.stat().st_size // 1024} KB' for p in sorted(OUT.glob('*.webp'))})
