"""Draws the launcher icon (glowing orb) at every Android density."""
import math, os, sys
from PIL import Image, ImageDraw, ImageFilter

out = sys.argv[1]
SIZES = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
N = 768
img = Image.new("RGBA", (N, N), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
d.rounded_rectangle([0, 0, N - 1, N - 1], radius=N * 0.24, fill=(11, 15, 26, 255))
# glow
glow = Image.new("RGBA", (N, N), (0, 0, 0, 0))
ImageDraw.Draw(glow).ellipse([N * .14, N * .14, N * .86, N * .86], fill=(124, 92, 255, 170))
img.alpha_composite(glow.filter(ImageFilter.GaussianBlur(N * .06)))
# orb with radial gradient
orb = Image.new("RGBA", (N, N), (0, 0, 0, 0))
px = orb.load()
cx, cy, r = N / 2, N / 2, N * .3
hx, hy = cx - r * .35, cy - r * .4
stops = [(0, (236, 230, 255)), (.3, (157, 134, 255)), (.65, (91, 61, 245)), (1, (21, 134, 201))]
def col(t):
    for (a, ca), (b, cb) in zip(stops, stops[1:]):
        if t <= b:
            k = (t - a) / (b - a)
            return tuple(int(ca[i] + (cb[i] - ca[i]) * k) for i in range(3))
    return stops[-1][1]
for y in range(N):
    for x in range(N):
        if (x - cx) ** 2 + (y - cy) ** 2 <= r * r:
            t = min(1, math.hypot(x - hx, y - hy) / (r * 1.45))
            px[x, y] = col(t) + (255,)
img.alpha_composite(orb)
# sound wave bars
d = ImageDraw.Draw(img)
bars = [.10, .2, .3, .2, .10]
w = N * .035
for i, h in enumerate(bars):
    x = cx + (i - 2) * w * 2.1
    d.rounded_rectangle([x - w / 2, cy - N * h / 2, x + w / 2, cy + N * h / 2], radius=w / 2, fill=(255, 255, 255, 235))
for name, s in SIZES.items():
    p = os.path.join(out, f"mipmap-{name}")
    os.makedirs(p, exist_ok=True)
    img.resize((s, s), Image.LANCZOS).save(os.path.join(p, "ic_launcher.png"))
img.resize((512, 512), Image.LANCZOS).save(os.path.join(out, "..", "icon-512.png"))
print("icons ok")
