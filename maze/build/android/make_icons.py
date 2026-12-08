"""Draw the launcher icon (a torch glowing in a dark maze) at every Android density.

Usage: python3 make_icons.py <res-dir>
Writes mipmap-*/ic_launcher.png (legacy), plus ic_bg/ic_fg layers and an
adaptive-icon XML for Android 8+.
"""
import math
import os
import random
import sys

from PIL import Image, ImageDraw, ImageFilter

S = 1024  # master size
DENS = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}


def radial(size, inner, outer, cx=0.5, cy=0.5, r=0.75):
    img = Image.new('RGB', (size, size))
    px = img.load()
    for y in range(size):
        for x in range(size):
            d = math.hypot(x / size - cx, y / size - cy) / r
            t = min(1.0, d) ** 1.4
            px[x, y] = tuple(int(inner[i] + (outer[i] - inner[i]) * t) for i in range(3))
    return img


def background(size):
    """Warm-lit stone maze seen from above."""
    small = 256
    bg = radial(small, (92, 58, 30), (10, 9, 16), cy=0.52, r=0.72).resize((size, size), Image.BICUBIC)
    d = ImageDraw.Draw(bg, 'RGBA')
    rnd = random.Random(7)
    n = 7
    cell = size / n
    w = cell * 0.34
    # maze walls: a fixed random grid of segments, lit stronger near the centre
    for gy in range(n + 1):
        for gx in range(n + 1):
            x, y = gx * cell, gy * cell
            for horiz in (True, False):
                if rnd.random() < 0.52:
                    continue
                x2, y2 = (x + cell, y) if horiz else (x, y + cell)
                mx, my = (x + x2) / 2 / size - 0.5, (y + y2) / 2 / size - 0.52
                lit = max(0.0, 1 - math.hypot(mx, my) / 0.62)
                base = (int(40 + 120 * lit), int(30 + 80 * lit), int(26 + 46 * lit), 255)
                top = (int(60 + 170 * lit), int(44 + 120 * lit), int(34 + 64 * lit), 255)
                if horiz:
                    d.rectangle([x - w / 2, y - w / 2, x2 + w / 2, y + w / 2], fill=base)
                    d.rectangle([x - w / 2, y - w / 2, x2 + w / 2, y - w / 2 + w * 0.35], fill=top)
                else:
                    d.rectangle([x - w / 2, y - w / 2, x + w / 2, y2 + w / 2], fill=base)
                    d.rectangle([x - w / 2, y - w / 2, x - w / 2 + w * 0.35, y2 + w / 2], fill=top)
    # vignette
    vig = radial(small, (0, 0, 0), (0, 0, 0)).convert('L')
    vp = vig.load()
    for y in range(small):
        for x in range(small):
            dd = math.hypot(x / small - 0.5, y / small - 0.52)
            vp[x, y] = int(255 * min(1, max(0, (dd - 0.28) / 0.45)) ** 1.2 * 0.85)
    black = Image.new('RGB', (size, size), (6, 5, 10))
    bg = Image.composite(black, bg, vig.resize((size, size), Image.BICUBIC))
    return bg


def torch(size):
    """Torch with a layered flame and soft glow, on transparent background."""
    layer = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    k = size / 1024
    cx = size / 2
    # glow
    glow = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([cx - 280 * k, 120 * k, cx + 280 * k, 600 * k], fill=(255, 150, 50, 160))
    glow = glow.filter(ImageFilter.GaussianBlur(110 * k))
    layer.alpha_composite(glow)
    d = ImageDraw.Draw(layer)
    def flame(h, w, base, color, lean):
        left, right = [], []
        for i in range(48):
            u = i / 47
            r = w * (1 - u) ** 0.85 * math.sqrt(min(1.0, u / 0.2))
            x = cx + lean * u * u * k
            y = (base - u * h) * k
            left.append((x - r * k, y)); right.append((x + r * k, y))
        d.polygon(left + right[::-1], fill=color)
        d.ellipse([cx - w * 0.62 * k, (base - w * 0.62) * k, cx + w * 0.62 * k, (base + w * 0.5) * k], fill=color)

    flame(430, 150, 505, (255, 104, 28, 255), 26)
    flame(330, 112, 498, (255, 164, 46, 255), 20)
    flame(225, 76, 490, (255, 222, 110, 255), 12)
    flame(120, 40, 482, (255, 250, 222, 255), 6)
    # handle
    d.polygon([(cx - 38 * k, 560 * k), (cx + 38 * k, 560 * k), (cx + 22 * k, 820 * k), (cx - 22 * k, 820 * k)], fill=(96, 58, 30, 255))
    d.polygon([(cx - 38 * k, 560 * k), (cx - 8 * k, 560 * k), (cx - 6 * k, 820 * k), (cx - 22 * k, 820 * k)], fill=(130, 82, 44, 255))
    # metal cup the flame rises from
    d.polygon([(cx - 100 * k, 486 * k), (cx + 100 * k, 486 * k), (cx + 56 * k, 590 * k), (cx - 56 * k, 590 * k)], fill=(70, 66, 74, 255))
    d.rectangle([cx - 108 * k, 470 * k, cx + 108 * k, 500 * k], fill=(128, 120, 130, 255))
    d.rectangle([cx - 108 * k, 470 * k, cx + 108 * k, 478 * k], fill=(176, 168, 176, 255))
    return layer


def rounded(img, radius_frac=0.22):
    s = img.size[0]
    mask = Image.new('L', (s, s), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * radius_frac), fill=255)
    out = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    return out


def main(res):
    bg = background(S)
    fg = torch(S)
    legacy = bg.convert('RGBA')
    t = fg.resize((int(S * 0.86), int(S * 0.86)), Image.LANCZOS)
    legacy.alpha_composite(t, ((S - t.size[0]) // 2, (S - t.size[1]) // 2 + 10))
    legacy = rounded(legacy)
    # Adaptive layers are 108dp with a 72dp visible area: shrink the torch into the safe zone.
    fg_ad = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    t2 = fg.resize((int(S * 0.62), int(S * 0.62)), Image.LANCZOS)
    fg_ad.alpha_composite(t2, ((S - t2.size[0]) // 2, (S - t2.size[1]) // 2 + 8))
    for name, m in DENS.items():
        d = os.path.join(res, 'mipmap-' + name)
        os.makedirs(d, exist_ok=True)
        legacy.resize((int(48 * m), int(48 * m)), Image.LANCZOS).save(os.path.join(d, 'ic_launcher.png'))
        a = int(108 * m)
        bg.resize((a, a), Image.LANCZOS).save(os.path.join(d, 'ic_bg.png'))
        fg_ad.resize((a, a), Image.LANCZOS).save(os.path.join(d, 'ic_fg.png'))
    d = os.path.join(res, 'mipmap-anydpi-v26')
    os.makedirs(d, exist_ok=True)
    with open(os.path.join(d, 'ic_launcher.xml'), 'w') as f:
        f.write('<?xml version="1.0" encoding="utf-8"?>\n'
                '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
                '    <background android:drawable="@mipmap/ic_bg" />\n'
                '    <foreground android:drawable="@mipmap/ic_fg" />\n'
                '</adaptive-icon>\n')
    legacy.resize((512, 512), Image.LANCZOS).save(os.path.join(res, '..', 'icon-512.png'))


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), 'res'))
