"""Regenerates the optimised logos and app icons from the two original JPGs. Needs Pillow."""
from PIL import Image, ImageDraw
cb = Image.open('public/logo-choco-boyz.jpg').convert('RGB'); hexa = Image.open('public/logo-cricket.jpg').convert('RGB')
print(cb.size, hexa.size)
sx = cb.width / 591
r, cx, cy = int(190*sx), int(283*sx), int(254*sx)
ring = cb.crop((cx-r, cy-r, cx+r, cy+r))
mask = Image.new('L', (r*8, r*8), 0); ImageDraw.Draw(mask).ellipse((0, 0, r*8-1, r*8-1), fill=255)
cut = ring.copy(); cut.putalpha(mask.resize(ring.size, Image.LANCZOS))
cut.save('public/brand/cb.webp', quality=90)
cut.resize((128, 128), Image.LANCZOS).save('public/brand/cb-sm.webp', quality=88)
k = hexa.width/1500
h = hexa.crop((int(190*k), int(400*k), int(1290*k), int(1625*k)))
h.resize((720, int(720*h.height/h.width)), Image.LANCZOS).save('public/brand/hex.webp', quality=86)
h.resize((160, int(160*h.height/h.width)), Image.LANCZOS).save('public/brand/hex-sm.webp', quality=86)
def icon(size, scale, name):
    c = Image.new('RGB', (size, size), (0, 0, 0)); s = int(size*scale)
    i = cut.resize((s, s), Image.LANCZOS); c.paste(i, ((size-s)//2,)*2, i); c.save(f'public/{name}')
icon(192, .96, 'icon-192.png'); icon(512, .96, 'icon-512.png')
icon(192, .74, 'icon-maskable-192.png'); icon(512, .74, 'icon-maskable-512.png')
icon(180, .9, 'apple-touch-icon.png'); icon(48, 1, 'favicon.png')
