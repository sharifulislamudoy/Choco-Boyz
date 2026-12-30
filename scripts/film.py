"""Cuts the drawn characters out of their magenta pose pictures.

python3 scripts/film.py <folder with the source pictures>

Opening film: bowlA/bowlB and batA/batB are the left and right two thirds of a 750 x 500 pose sheet.
Live animations: puppet sheets with the loose body parts of one batter (man* in profile, side for batting) and one fielder (field*), the umpire
with loose arms, and one duck. Each puppet becomes one picture, its joints are written to src/live/parts.ts.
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

# --- Puppets of the live animations: every character is one drawing that bends at its joints. ---
from PIL import ImageDraw

def mask(size, poly, soft=1.2):
    from PIL import ImageFilter
    m = Image.new('L', size); ImageDraw.Draw(m).polygon(poly, fill=255)
    return np.asarray(m.filter(ImageFilter.GaussianBlur(soft))) / 255

def part(sheet, box, joints, only=None, without=None, under=(), disc=None, tint=None):
    """Cuts one body part. `under` paints hidden flesh below it, `disc` smooths over the drawn end of a limb."""
    im = sheets.setdefault(sheet, None) or cut(sheet)
    sheets[sheet] = im
    a = np.asarray(im).astype(float).copy()
    if only: a[..., 3] *= mask(im.size, only)
    if without:
        for w in without: a[..., 3] *= 1 - mask(im.size, w)
    im2 = Image.fromarray(a.round().astype('uint8'), 'RGBA')
    if tint: im2 = tint(im2)
    if disc:
        (x, y, r), at = disc
        ImageDraw.Draw(im2).ellipse((x - r, y - r, x + r, y + r), fill=im2.getpixel(at)[:3] + (255,))
    for poly, at in under:
        low = Image.new('RGBA', im2.size); ImageDraw.Draw(low).polygon(poly, fill=im.getpixel(at)[:3] + (255,))
        low.alpha_composite(im2); im2 = low
    x1, y1, x2, y2 = box
    return im2.crop(box), [(x - x1, y - y1) for x, y in joints]

def white_legs(im):
    """The keeper wears the same pads over white trousers."""
    a = np.asarray(im).astype(float).copy(); c = a[..., :3]
    leg = mask(im.size, [(400, 125), (505, 125), (497, 160), (478, 170), (458, 208), (449, 384), (400, 384)], 0.6)[..., None]
    v, sat = c.max(-1), c.max(-1) - c.min(-1)
    top = np.arange(a.shape[0])[:, None] < 160
    cloth = ((sat < 30) & (v < 110)) | (top & (sat > 45) & (c[..., 1] < 190))
    pale = np.where(cloth, 205 + np.minimum(v, 60) * 0.5, 0)[..., None] * [1, 0.99, 0.96]
    c[:] = np.where(cloth[..., None], c * (1 - leg) + pale * leg, c)
    return Image.fromarray(a.clip(0, 255).round().astype('uint8'), 'RGBA')

def black_knee(im):
    a = np.asarray(im).copy(); c = a[..., :3].astype(int)
    m = np.zeros(a.shape[:2], bool); m[:160, :498] = (c[:160, :498, 0] - c[:160, :498, 2] > 45) & (c[:160, :498, 1] < 190)
    a[m, :3] = (32, 31, 29)
    return Image.fromarray(a, 'RGBA')

def puppet(name, k, parts):
    """All parts side by side in one picture. Table: x, y, w, h, then each joint, in source units."""
    pad, x, cells, rows = 3, 3, [], {}
    for key, (im, joints) in parts.items():
        small = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
        cells.append((small, x)); rows[key] = [x, pad, small.width, small.height, *[round(v * k, 1) for j in joints for v in j]]
        x += small.width + pad * 2
    out = Image.new('RGBA', (x, max(c.height for c, _ in cells) + pad * 2))
    for im, at in cells: out.paste(im, (at, pad))
    save(out, f'rig3-{name}')  # a new number whenever parts move: phones keep the old picture for a while
    return rows

sheets = {}
man_head = [(160, 0), (330, 0), (330, 128), (262, 128), (257, 138), (249, 133), (240, 122), (229, 113), (216, 106), (160, 104)]
field_head = [(160, 0), (330, 0), (330, 141), (259, 141), (254, 147), (232, 135), (212, 125), (196, 121), (160, 121)]
# The shoe is a part of its own, so that it can stand flat on the ground.
SHIN = ((410, 134, 548, 405), [(474, 160), (449, 382)])
shoe = [(400, 384), (447, 384), (450, 396), (462, 400), (485, 392), (487, 374), (560, 374), (560, 450), (400, 450)]
field_shoe = [(400, 367), (497, 363), (497, 356), (580, 356), (580, 450), (400, 450)]
man = {
    'head': part('manT1', (165, 10, 325, 165), [(238, 118)], only=man_head, under=[([(219, 104), (263, 120), (257, 152), (228, 140)], (232, 104))]),
    'torso': part('manT1', (165, 90, 292, 390), [(228, 358), (206, 160), (238, 118)], without=[man_head]),
    'upper': part('manT1', (443, 120, 515, 338), [(479, 155), (481, 312)], disc=((481, 315, 13), (478, 290))),
    'fore': part('manT2', (85, 135, 155, 355), [(119, 168), (119, 316)], only=[(80, 176), (160, 176), (160, 360), (80, 360)], disc=((119, 172, 14), (117, 200))),
    'thigh': part('manB1', (176, 122, 277, 360), [(226, 160), (240, 334)]),
    'shin': part('manB1', *SHIN, tint=black_knee, without=[shoe]),
    'foot': part('manB1', (410, 352, 548, 440), [(449, 382), (449, 433)], only=shoe, under=[([(424, 358), (484, 358), (486, 392), (424, 392)], (440, 300))]),
}
field = {
    'head': part('fieldT1', (165, 10, 308, 172), [(228, 130)], only=field_head, under=[([(204, 118), (258, 138), (250, 160), (214, 142)], (222, 118))]),
    'torso': part('fieldT1', (165, 112, 306, 431), [(233, 392), (212, 200), (228, 130)], without=[field_head]),
    'upper': part('fieldT1', (450, 94, 545, 358), [(497, 140), (490, 330)]),
    'fore': part('fieldT2', (68, 94, 143, 414), [(101, 128), (108, 340)]),
    'held': part('fieldT2', (297, 94, 380, 386), [(330, 128), (350, 352)]),
    'thigh': part('fieldB1', (186, 128, 303, 405), [(244, 170), (246, 374)]),
    'shin': part('fieldB1', (412, 113, 571, 376), [(472, 152), (464, 366)], without=[field_shoe]),
    'foot': part('fieldB1', (412, 340, 571, 444), [(464, 366), (464, 436)], only=field_shoe, under=[([(436, 344), (482, 344), (486, 380), (434, 380)], (458, 375))]),
    'pad': part('manB1', *SHIN, tint=white_legs, without=[shoe]),
    'boot': part('manB1', (410, 352, 548, 440), [(449, 382), (449, 433)], only=shoe, under=[([(424, 358), (484, 358), (486, 392), (424, 392)], (430, 400))]),
    'glove': part('manT2', (85, 135, 155, 355), [(119, 163), (119, 316)], disc=((119, 162, 17), (117, 200))),
}
# The batter while batting, seen from behind: drawn on a transparent sheet with the chest in front.
sheets['side'] = Image.open(SRC / 'side.png').convert('RGBA')
def from_behind(im):
    """No buttons and no open collar: plain cloth, a folded collar, the spine and two back pockets."""
    big = im.resize((im.width * 4, im.height * 4), Image.LANCZOS); d = ImageDraw.Draw(big)
    q = lambda pts: [(x * 4, y * 4) for x, y in pts]
    def arch(x1, x2, y, deep, n=24): return [(x1 + (x2 - x1) * i / n, y + deep * (1 - (2 * i / n - 1) ** 2)) for i in range(n + 1)]
    ink, cloth, fold = (12, 11, 10, 255), (39, 39, 40, 255), (24, 24, 25, 255)
    d.polygon(q([(108, 186), (128, 166), (222, 168), (234, 196), (217, 236), (199, 238), (186, 252), (160, 300), (126, 300), (112, 250), (120, 226), (92, 224)]), fill=cloth)
    d.polygon(q([(178, 205), (185, 300), (180, 420), (174, 420), (178, 300)]), fill=fold)
    for x1, x2, y in ((100, 158, 292), (196, 238, 300)): d.polygon(q(arch(x1, x2, y, 10) + arch(x1, x2, y, 4)[::-1]), fill=fold)
    band = arch(110, 232, 184, 22) + [(222, 166)] + arch(222, 128, 165, 4)
    d.polygon(q(band), fill=(247, 186, 40, 255)); d.line(q(band + band[:1]), fill=ink, width=11, joint='curve')
    d.line(q(arch(122, 226, 176, 13)), fill=(196, 134, 20, 255), width=8)
    for x in (92, 192): d.line(q([(x, 490), (x + 52, 488)]), fill=ink, width=9); d.line(q([(x, 494), (x + 52, 492)]), fill=(66, 66, 66, 255), width=5)
    out = big.resize(im.size, Image.LANCZOS); out.putalpha(im.getchannel('A'))
    # Piping that belongs to the chest, and the stripes of the hips, which the legs have themselves.
    a = np.asarray(out).copy(); y, x = np.mgrid[:a.shape[0], :a.shape[1]]
    gold = (a[..., 0].astype(int) - a[..., 2] > 24) & (((y > 214) & (y < 312) & (x > 60) & (x < 262)) | (y > 447))
    a[gold, :3] = (39, 39, 40)
    return Image.fromarray(a, 'RGBA')
side = {
    'torso': part('side', (30, 153, 321, 599), [(177, 528), (82, 240), (272, 246), (180, 180)], tint=from_behind, only=[(0, 0), (360, 0), (360, 440), (292, 446), (296, 500), (284, 540), (250, 562), (178, 552), (110, 562), (68, 540), (58, 500), (64, 446), (0, 440)]),
    'bat': part('side', (1143, 56, 1233, 655), [(1188, 118), (1188, 204), (1188, 520), (1188, 648)]),
}
ELBOW = 372
CUFF = 537
def sleeve(x):
    """An umpire's arm in two pieces that overlap around the elbow; the hand is drawn by the app."""
    r = 35
    ball = lambda up: [(x + r * np.cos(a), ELBOW + up * r * np.sin(a)) for a in np.linspace(0, np.pi, 24)]
    high = [(x + 60, 150), (x + 60, ELBOW)] + ball(1) + [(x - 60, ELBOW), (x - 60, 150)]
    low = [(x + 60, 700), (x + 60, ELBOW)] + ball(-1) + [(x - 60, ELBOW), (x - 60, 700)]
    return part('umpire', (x - 48, 160, x + 48, ELBOW + 40), [(x, 205), (x, ELBOW)], only=high), part('umpire', (x - 48, ELBOW - 40, x + 48, CUFF), [(x, ELBOW), (x, CUFF - 6)], only=low)
(upper, fore), (upper2, fore2) = sleeve(674), sleeve(1325)
umpire = {'body': part('umpire', (140, 5, 480, 998), [(309, 985), (207, 218), (413, 218)]), 'upper': upper, 'fore': fore, 'upper2': upper2, 'fore2': fore2}
back_leg = [(196, 296), (206, 304), (211, 312), (219, 315), (232, 330), (232, 385), (155, 385), (155, 318), (190, 306)]
front_leg = [(337, 328), (346, 326), (354, 321), (360, 317), (366, 322), (378, 338), (445, 330), (445, 385), (352, 385), (352, 350), (338, 338)]
duck = {
    'body': part('duck0', (150, 0, 470, 335), [(290, 372)], without=[back_leg, front_leg]),
    'leg': part('duck0', (330, 296, 442, 380), [(352, 304), (368, 371)], only=front_leg, under=[([(343, 298), (359, 298), (361, 326), (347, 332)], (356, 335))]),
}
table = {'man': puppet('man', 0.72, man), 'side': puppet('side', 0.5, side), 'field': puppet('field', 0.66, field), 'umpire': puppet('umpire', 0.6, umpire), 'duck': puppet('duck', 0.8, duck)}
rows = ''.join(f"  {n}: {{\n" + ''.join(f"    {k}: {v},\n" for k, v in t.items()) + '  },\n' for n, t in table.items())
(Path(__file__).parent.parent / 'src/live/parts.ts').write_text(
    '/** Written by scripts/film.py: x, y, width, height in the picture, then the joints of each part. */\nexport const PARTS = {\n' + rows + '} as const\n')
print({p.name: f'{p.stat().st_size // 1024} KB' for p in sorted(OUT.glob('*.webp'))})
