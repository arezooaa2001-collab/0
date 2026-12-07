# Draws the launcher icon (a yellow hard hat in front of a factory skyline) at every density.
import os, sys
from PIL import Image, ImageDraw, ImageFilter

RES = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'res')
S = 1024  # master size, drawn on a 108-unit adaptive-icon canvas (inner 72 units are the safe zone)

def u(v): return v * S / 108.0

def foreground():
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # factory skyline
    sky = (52, 66, 84, 255)
    d.rectangle([u(24), u(52), u(84), u(76)], fill=sky)
    for x0, top in ((28, 30), (40, 36), (70, 33)):
        d.rectangle([u(x0), u(top), u(x0 + 6), u(56)], fill=sky)
        d.rectangle([u(x0), u(top + 3), u(x0 + 6), u(top + 5)], fill=(255, 122, 26, 255))
    for i in range(4):
        x = 46 + i * 9
        d.polygon([(u(x), u(52)), (u(x + 9), u(44)), (u(x + 9), u(52))], fill=sky)
    # hard hat shadow
    sh = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(sh).ellipse([u(26), u(72), u(82), u(82)], fill=(0, 0, 0, 120))
    im = Image.alpha_composite(im, sh.filter(ImageFilter.GaussianBlur(u(1.6))))
    d = ImageDraw.Draw(im)
    yel, dark, light = (255, 196, 0, 255), (214, 150, 0, 255), (255, 228, 120, 255)
    # dome
    d.chord([u(31), u(40), u(77), u(86)], 180, 360, fill=yel)
    # highlight
    d.chord([u(37), u(45), u(58), u(70)], 200, 280, fill=light)
    # ridge
    d.rounded_rectangle([u(51), u(39.2), u(57), u(63)], radius=u(3), fill=dark)
    # brim
    d.rounded_rectangle([u(25), u(60), u(83), u(67)], radius=u(3.5), fill=yel)
    d.rounded_rectangle([u(25), u(64.5), u(83), u(67)], radius=u(1.2), fill=dark)
    # reflective band
    d.rectangle([u(33.5), u(55), u(74.5), u(58)], fill=(255, 122, 26, 255))
    return im

def background():
    im = Image.new('RGBA', (S, S))
    d = ImageDraw.Draw(im)
    top, bot = (39, 52, 70), (16, 21, 29)
    for y in range(S):
        k = y / (S - 1)
        d.line([(0, y), (S, y)], fill=tuple(int(top[i] * (1 - k) + bot[i] * k) for i in range(3)) + (255,))
    return im

DENS = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}
fg, bg = foreground(), background()
full = Image.alpha_composite(bg, fg)
# legacy (pre-Android 8) square icon with rounded corners, cropped to the 72-unit inner area plus a margin
crop = full.crop((int(u(14)), int(u(14)), int(u(94)), int(u(94))))
mask = Image.new('L', crop.size, 0)
ImageDraw.Draw(mask).rounded_rectangle([0, 0, crop.size[0] - 1, crop.size[1] - 1], radius=crop.size[0] * 0.2, fill=255)
legacy = Image.new('RGBA', crop.size, (0, 0, 0, 0)); legacy.paste(crop, (0, 0), mask)
for name, k in DENS.items():
    out = os.path.join(RES, 'mipmap-' + name); os.makedirs(out, exist_ok=True)
    legacy.resize((int(48 * k), int(48 * k)), Image.LANCZOS).save(os.path.join(out, 'ic_launcher.png'), optimize=True)
    fg.resize((int(108 * k), int(108 * k)), Image.LANCZOS).save(os.path.join(out, 'ic_launcher_fg.png'), optimize=True)
if len(sys.argv) > 1:
    prev = full.copy(); m = Image.new('L', prev.size, 0)
    ImageDraw.Draw(m).ellipse([u(9), u(9), u(99), u(99)], fill=255)
    circ = Image.new('RGBA', prev.size, (255, 255, 255, 255)); circ.paste(prev, (0, 0), m)
    preview = Image.new('RGBA', (S * 2, S), (255, 255, 255, 255))
    preview.paste(legacy.resize((S, S)), (0, 0)); preview.paste(circ, (S, 0))
    preview.resize((512, 256)).save(sys.argv[1])
