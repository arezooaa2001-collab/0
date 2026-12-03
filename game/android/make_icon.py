#!/usr/bin/env python3
"""Draws the launcher icon (android/icon.png, 192x192): dusk city skyline, a road and a red car."""
import os
from PIL import Image, ImageDraw, ImageFilter

S = 4 * 192  # draw large, then downsample for smooth edges
img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)

# rounded tile with a vertical sky gradient
sky = Image.new('RGBA', (S, S))
sd = ImageDraw.Draw(sky)
top, mid, bot = (20, 34, 74), (232, 110, 74), (255, 196, 110)
for y in range(S):
    t = y / S
    if t < 0.55: k = t / 0.55; c = tuple(int(top[i] + (mid[i] - top[i]) * k) for i in range(3))
    else: k = (t - 0.55) / 0.45; c = tuple(int(mid[i] + (bot[i] - mid[i]) * k) for i in range(3))
    sd.line([(0, y), (S, y)], fill=c + (255,))
mask = Image.new('L', (S, S), 0)
ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=S * 0.22, fill=255)
img.paste(sky, (0, 0), mask)
d = ImageDraw.Draw(img)

# sun
d.ellipse([S * 0.56, S * 0.22, S * 0.82, S * 0.48], fill=(255, 226, 150, 255))
# skyline
sil = (30, 26, 52, 255)
blds = [(0.04, 0.42, 0.16), (0.15, 0.30, 0.25), (0.26, 0.48, 0.34), (0.33, 0.20, 0.43), (0.44, 0.36, 0.52), (0.52, 0.27, 0.60), (0.61, 0.44, 0.70), (0.69, 0.33, 0.80), (0.80, 0.40, 0.96)]
for x0, y0, x1 in blds:
    d.rectangle([S * x0, S * y0, S * x1, S * 0.66], fill=sil)
    for wy in range(int(S * (y0 + 0.04)), int(S * 0.62), int(S * 0.055)):
        for wx in range(int(S * (x0 + 0.02)), int(S * (x1 - 0.03)), int(S * 0.04)):
            if (wx * 7 + wy * 3) % 5 < 3: d.rectangle([wx, wy, wx + S * 0.018, wy + S * 0.025], fill=(255, 214, 120, 255))
d.polygon([(S * 0.36, S * 0.20), (S * 0.395, S * 0.12), (S * 0.43, S * 0.20)], fill=sil)  # spire
# road in perspective
d.polygon([(S * 0.0, S * 1.0), (S * 0.42, S * 0.66), (S * 0.58, S * 0.66), (S * 1.0, S * 1.0)], fill=(52, 56, 66, 255))
d.rectangle([0, S * 0.64, S, S * 0.67], fill=(70, 110, 60, 255))
for k in range(5):
    t0, t1 = 0.68 + k * 0.07, 0.71 + k * 0.07
    w0, w1 = 0.008 + (t0 - 0.66) * 0.06, 0.008 + (t1 - 0.66) * 0.06
    d.polygon([(S * (0.5 - w0), S * t0), (S * (0.5 + w0), S * t0), (S * (0.5 + w1), S * t1), (S * (0.5 - w1), S * t1)], fill=(255, 210, 60, 255))
# car (rear view)
cx, cy, cw = S * 0.5, S * 0.83, S * 0.42
shadow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
ImageDraw.Draw(shadow).ellipse([cx - cw * 0.58, cy + S * 0.07, cx + cw * 0.58, cy + S * 0.13], fill=(0, 0, 0, 120))
img.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(S * 0.01)))
d = ImageDraw.Draw(img)
d.rounded_rectangle([cx - cw * 0.36, cy - S * 0.15, cx + cw * 0.36, cy - S * 0.02], radius=S * 0.04, fill=(176, 26, 32, 255))  # cabin
d.rounded_rectangle([cx - cw * 0.30, cy - S * 0.13, cx + cw * 0.30, cy - S * 0.045], radius=S * 0.025, fill=(120, 170, 205, 255))  # rear window
d.rounded_rectangle([cx - cw * 0.5, cy - S * 0.05, cx + cw * 0.5, cy + S * 0.07], radius=S * 0.035, fill=(214, 36, 40, 255))  # body
for s in (-1, 1):
    d.rounded_rectangle([cx + s * cw * 0.40 - S * 0.035, cy - S * 0.03, cx + s * cw * 0.40 + S * 0.035, cy + S * 0.0], radius=S * 0.01, fill=(255, 70, 50, 255))  # tail lights
    d.rounded_rectangle([cx + s * cw * 0.36 - S * 0.04, cy + S * 0.06, cx + s * cw * 0.36 + S * 0.04, cy + S * 0.105], radius=S * 0.012, fill=(24, 24, 28, 255))  # tyres
d.rectangle([cx - S * 0.055, cy + S * 0.015, cx + S * 0.055, cy + S * 0.042], fill=(245, 245, 240, 255))  # plate
img.putalpha(Image.composite(img.getchannel('A'), Image.new('L', (S, S), 0), mask))
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'icon.png')
img.resize((192, 192), Image.LANCZOS).save(out, optimize=True)
print(out)
