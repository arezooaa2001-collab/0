#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Launcher icons, adaptive-icon layers, splash icon and store art for «پارکور اوج».

    python3 parkour/android/art/make_art.py            # writes into app/src/main/res and store/
    python3 parkour/android/art/make_art.py --preview DIR   # also writes a contact sheet to DIR

Everything is drawn from the geometry below (no source images): a deep navy night
sky, an orange->magenta mountain peak, a small runner leaping over the summit and a
cyan sun dot. The adaptive layers are drawn 3x supersampled on the 108 dp canvas at
1536 px (so the 72 dp visible icon is 1024 px) and downsampled with Lanczos; every
smaller size is resampled from that master.

Needs numpy and Pillow built with libraqm (HarfBuzz/FriBiDi shaping for the Persian
title on the feature graphic): python3 -c "from PIL import features; print(features.check('raqm'))"
"""
import argparse
import math
import os
import random
import sys

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont, features

HERE = os.path.dirname(os.path.abspath(__file__))
ANDROID = os.path.dirname(HERE)
RES = os.path.join(ANDROID, 'app', 'src', 'main', 'res')
STORE = os.path.join(ANDROID, 'store')
FONT_DIRS = [
    os.path.join(ANDROID, '..', 'node_modules', 'vazirmatn', 'fonts', 'ttf'),
    os.path.join(ANDROID, '..', 'node_modules', 'vazirmatn', 'fonts', 'webfonts'),
]

SS = 3                 # supersampling factor
LAYER_PX = 1536        # 108 dp adaptive canvas at master resolution (72 dp visible = 1024 px)
UNITS = 108.0

# Palette: the game's CSS (--peak-a #ff7a3d, --peak-b #ff3d8b, --sky #3de1ff) on deep navy.
SKY_TOP = (27, 37, 104)
SKY_MID = (13, 19, 66)
SKY_BOT = (5, 8, 31)
SPLASH_NAVY = (10, 16, 51)        # @color/ouj_navy (#0A1033)
GOLD = (255, 196, 92)
ORANGE = (255, 122, 61)
MAGENTA = (255, 61, 139)
DEEP_MAGENTA = (176, 26, 104)
CYAN = (61, 225, 255)
CREAM = (255, 246, 233)

DENSITIES = [('mdpi', 1.0), ('hdpi', 1.5), ('xhdpi', 2.0), ('xxhdpi', 3.0), ('xxxhdpi', 4.0)]


# ----------------------------------------------------------------------------- primitives

class T:
    """Maps design units (the 108-unit adaptive canvas) to pixels."""

    def __init__(self, scale, ox=0.0, oy=0.0):
        self.s, self.ox, self.oy = scale, ox, oy

    def p(self, x, y):
        return (self.ox + x * self.s, self.oy + y * self.s)

    def pts(self, pts):
        return [self.p(x, y) for x, y in pts]

    def d(self, v):
        return v * self.s


def _rgba(c, a=None):
    if len(c) == 4:
        return tuple(float(v) for v in c)
    return (float(c[0]), float(c[1]), float(c[2]), 255.0 if a is None else float(a))


def _ramp(t, stops):
    pos = np.array([s[0] for s in stops], np.float32)
    cols = np.array([_rgba(s[1]) for s in stops], np.float32)
    out = np.empty(t.shape + (4,), np.float32)
    for c in range(4):
        out[..., c] = np.interp(t, pos, cols[:, c])
    return out


_rng = np.random.default_rng(1729)


def _to_img(arr, dither=True):
    if dither:  # +-0.5 LSB noise: no banding in the long navy gradients
        arr = arr + (_rng.random(arr.shape, dtype=np.float32) - 0.5)
    return Image.fromarray(np.clip(arr + 0.5, 0, 255).astype(np.uint8), 'RGBA')


def linear(size, p0, p1, stops, dither=True):
    w, h = size
    x = np.arange(w, dtype=np.float32)[None, :] + 0.5
    y = np.arange(h, dtype=np.float32)[:, None] + 0.5
    dx, dy = p1[0] - p0[0], p1[1] - p0[1]
    t = ((x - p0[0]) * dx + (y - p0[1]) * dy) / max(dx * dx + dy * dy, 1e-6)
    return _to_img(_ramp(np.clip(t, 0, 1), stops), dither)


def radial(size, c, r, stops, sy=1.0, dither=True):
    w, h = size
    x = np.arange(w, dtype=np.float32)[None, :] + 0.5
    y = np.arange(h, dtype=np.float32)[:, None] + 0.5
    t = np.sqrt((x - c[0]) ** 2 + ((y - c[1]) / sy) ** 2) / r
    return _to_img(_ramp(np.clip(t, 0, 1), stops), dither)


def paint(dst, src, mask=None, at=(0, 0)):
    """Alpha-composite src onto dst (optionally through an L mask of src's size)."""
    if mask is not None:
        src = src.copy()
        src.putalpha(ImageChops.multiply(src.getchannel('A'), mask))
    dst.alpha_composite(src, dest=(int(round(at[0])), int(round(at[1]))))


def solid(size, color, alpha=255):
    return Image.new('RGBA', size, (*color[:3], alpha))


def poly_mask(size, pts):
    m = Image.new('L', size, 0)
    ImageDraw.Draw(m).polygon(pts, fill=255)
    return m


def sprite(dst, c, r, stops):
    """Small radial gradient blob centred at c (pixels) with radius r."""
    r = max(r, 1.0)
    n = int(math.ceil(r)) + 1
    ox, oy = int(math.floor(c[0])) - n, int(math.floor(c[1])) - n
    im = radial((2 * n, 2 * n), (c[0] - ox, c[1] - oy), r, stops, dither=False)
    paint(dst, im, at=(ox, oy))


def stroke_mask(size, segments, width, dots=()):
    """Thick polylines with round caps/joins (+ filled circles) drawn into an L mask."""
    m = Image.new('L', size, 0)
    d = ImageDraw.Draw(m)
    hw = width / 2.0
    for seg in segments:
        d.line(seg, fill=255, width=int(round(width)), joint='curve')
        for (x, y) in seg:
            d.ellipse((x - hw, y - hw, x + hw, y + hw), fill=255)
    for (x, y, r) in dots:
        d.ellipse((x - r, y - r, x + r, y + r), fill=255)
    return m


def down(img, size):
    return img.resize(size, Image.LANCZOS)


# ----------------------------------------------------------------------------- the scene
# Design units: 108 x 108 adaptive canvas, centre (54, 54). The launcher shows the
# central 72 units; the summit, the runner and the sun stay inside the 66-unit safe
# circle, only the mountain base bleeds off the mask.

APEX = (53.0, 44.0)
MAIN_PEAK = [APEX, (61.5, 54.0), (64.0, 53.0), (106.0, 104.0), (106.0, 112.0),
             (2.0, 112.0), (2.0, 104.0), (37.5, 63.5), (40.0, 64.5)]
# Right (shadowed) face, split from the lit face by a slightly broken ridge.
SHADOW_FACE = [APEX, (61.5, 54.0), (64.0, 53.0), (106.0, 104.0), (106.0, 112.0),
               (64.0, 112.0), (62.0, 92.0), (56.5, 75.0), (58.5, 59.0)]
LEFT_BACK = [(-6.0, 92.0), (23.5, 61.0), (29.0, 66.0), (32.0, 64.5), (54.0, 112.0), (-6.0, 112.0)]
RIGHT_BACK = [(54.0, 112.0), (84.0, 59.0), (114.0, 92.0), (114.0, 112.0)]

SUN = (71.5, 31.5)
SUN_R = 4.0

STARS = [  # x, y, radius, alpha (design units)
    (27.5, 31.0, 0.80, 0.95), (35.0, 23.5, 0.55, 0.70), (45.0, 19.5, 0.45, 0.55),
    (21.5, 45.0, 0.55, 0.60), (31.0, 51.0, 0.45, 0.50), (16.0, 27.0, 0.50, 0.45),
    (62.5, 20.0, 0.50, 0.65), (82.0, 24.5, 0.75, 0.85), (88.5, 34.0, 0.45, 0.55),
    (85.5, 45.5, 0.60, 0.65), (91.0, 54.0, 0.45, 0.45), (55.5, 16.5, 0.40, 0.45),
    (76.0, 42.0, 0.40, 0.45),
]


def runner_pose(hip, s=1.0):
    """Pictogram runner moving right in a stride leap: lead leg reaching forward, trail
    leg folded behind, arms in opposition. Returns (limb segments, head centre, head radius)."""
    hx, hy = hip

    def j(dx, dy):
        return (hx + dx * s, hy + dy * s)

    shoulder = j(4.6, -5.6)
    torso = [j(0, 0), shoulder]
    head = j(7.3, -9.0)
    arm_front = [shoulder, j(8.4, -3.6), j(11.6, -5.4)]
    arm_back = [shoulder, j(1.1, -7.6), j(-2.6, -6.4)]
    leg_front = [j(0, 0), j(5.0, 1.6), j(9.6, 0.6)]
    leg_back = [j(0, 0), j(-3.0, 4.0), j(-7.2, 2.4)]
    return [arm_back, leg_back, torso, leg_front, arm_front], head, 2.75 * s


HIP = (49.6, 34.2)
RUNNER, HEAD, HEAD_R = runner_pose(HIP)
LIMB = 3.15


def trail_points():
    # The jump arc: a parabola through the hip with its vertex just past the summit.
    vx, vy, k = 54.0, 33.4, 0.040
    return [(x, vy + k * (x - vx) ** 2) for x in np.linspace(29.0, 44.5, 60)]


def draw_sky(img, t, rect=None, glow=APEX, glow_r=47.0, stars=STARS):
    w, h = img.size
    x0, y0, x1, y1 = rect or (0, 0, UNITS, UNITS)
    g = linear((w, h), t.p(0, y0), t.p(0, y1),
               [(0.0, SKY_TOP), (0.45, SKY_MID), (1.0, SKY_BOT)])
    paint(img, g)
    # Warm sunset glow behind the peak.
    paint(img, radial((w, h), t.p(*glow), t.d(glow_r),
                      [(0.0, (*ORANGE, 112)), (0.33, (*MAGENTA, 52)), (0.7, (*MAGENTA, 14)), (1.0, (*MAGENTA, 0))],
                      sy=0.82))
    for (sx, sy_, r, a) in stars:
        c = t.p(sx, sy_)
        sprite(img, c, t.d(r * 3.2), [(0.0, (255, 255, 255, int(70 * a))), (1.0, (255, 255, 255, 0))])
        sprite(img, c, t.d(r), [(0.0, (255, 255, 255, int(255 * a))), (0.6, (255, 255, 255, int(220 * a))),
                                (1.0, (255, 255, 255, 0))])


def draw_peaks(img, t, apex=APEX, main=MAIN_PEAK, shadow=SHADOW_FACE, backs=(LEFT_BACK, RIGHT_BACK), base_y=108.0):
    w, h = img.size
    for poly in backs:
        top = min(y for _, y in poly)
        g = linear((w, h), t.p(0, top), t.p(0, base_y),
                   [(0.0, (128, 44, 140)), (0.5, (78, 24, 104)), (1.0, (34, 12, 66))])
        paint(img, g, poly_mask((w, h), t.pts(poly)))
    # Lit face: gold at the summit, orange, then magenta toward the base.
    g = linear((w, h), t.p(apex[0] - 6, apex[1]), t.p(apex[0] + 10, base_y),
               [(0.0, GOLD), (0.2, ORANGE), (0.62, MAGENTA), (1.0, DEEP_MAGENTA)])
    paint(img, g, poly_mask((w, h), t.pts(main)))
    # Shadowed face.
    g = linear((w, h), t.p(apex[0], apex[1]), t.p(apex[0] + 14, base_y),
               [(0.0, (120, 10, 60, 70)), (1.0, (40, 0, 40, 120))])
    paint(img, g, poly_mask((w, h), t.pts(shadow)))
    # Thin light rim on the lit slope just below the summit.
    rim = [(apex[0] - 0.55, apex[1] + 1.2), (apex[0] - 11.5, apex[1] + 15.4)]
    m = ImageChops.multiply(stroke_mask((w, h), [t.pts(rim)], t.d(1.0)), poly_mask((w, h), t.pts(main)))
    fade = linear((w, h), t.p(*rim[0]), t.p(*rim[1]),
                  [(0.0, (255, 236, 200, 200)), (1.0, (255, 236, 200, 0))], dither=False)
    paint(img, fade, m)


def draw_sun(img, t, c=SUN, r=SUN_R):
    p = t.p(*c)
    sprite(img, p, t.d(r * 3.0), [(0.0, (*CYAN, 92)), (0.4, (*CYAN, 34)), (1.0, (*CYAN, 0))])
    w, h = img.size
    rr = t.d(r)
    n = int(rr) + 3
    box = (int(p[0]) - n, int(p[1]) - n)
    m = Image.new('L', (2 * n, 2 * n), 0)
    ImageDraw.Draw(m).ellipse((p[0] - box[0] - rr, p[1] - box[1] - rr, p[0] - box[0] + rr, p[1] - box[1] + rr), fill=255)
    core = radial((2 * n, 2 * n), (p[0] - box[0] - rr * 0.3, p[1] - box[1] - rr * 0.35), rr * 1.25,
                  [(0.0, (225, 252, 255)), (0.45, (120, 236, 255)), (1.0, CYAN)], dither=False)
    paint(img, core, m, at=box)


def draw_trail(img, t, pts=None, color=(170, 240, 255), max_alpha=150):
    pts = pts or trail_points()
    n = len(pts)
    for i, (x, y) in enumerate(pts):
        f = i / (n - 1)
        r = t.d(0.25 + 1.05 * f)
        a = int(max_alpha * f ** 1.6)
        sprite(img, t.p(x, y), r, [(0.0, (*color, a)), (0.55, (*color, int(a * 0.8))), (1.0, (*color, 0))])


def runner_mask(t, size, limbs=RUNNER, head=HEAD, head_r=HEAD_R, limb=LIMB):
    return stroke_mask(size, [t.pts(s) for s in limbs], t.d(limb), dots=[(*t.p(*head), t.d(head_r))])


def draw_runner(img, t, **kw):
    w, h = img.size
    m = runner_mask(t, (w, h), **kw)
    # Soft navy halo so the figure separates from the glow and the peak at small sizes.
    halo = m.resize((w // 4, h // 4), Image.BILINEAR).filter(ImageFilter.GaussianBlur(t.d(1.1) / 4))
    halo = halo.resize((w, h), Image.BILINEAR)
    paint(img, solid((w, h), (8, 10, 40), 150), halo)
    paint(img, solid((w, h), CREAM), m)


# ----------------------------------------------------------------------------- icon layers

def render_layers():
    size = LAYER_PX * SS
    t = T(size / UNITS)
    bg = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    draw_sky(bg, t)
    fg = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    draw_peaks(fg, t)
    draw_trail(fg, t)
    draw_sun(fg, t)
    draw_runner(fg, t)
    # Android 13 themed icon: alpha-only silhouette of the same shapes.
    mono = Image.new('L', (size, size), 0)
    md = ImageDraw.Draw(mono)
    md.polygon(t.pts(MAIN_PEAK), fill=255)
    ImageDraw.Draw(mono).polygon(t.pts(SHADOW_FACE), fill=200)
    rr = t.d(SUN_R)
    sx, sy = t.p(*SUN)
    md.ellipse((sx - rr, sy - rr, sx + rr, sy + rr), fill=255)
    gap = stroke_mask((size, size), [t.pts(s) for s in RUNNER], t.d(LIMB + 2.6),
                      dots=[(*t.p(*HEAD), t.d(HEAD_R + 1.3))])
    mono = ImageChops.subtract(mono, gap)          # keep a clear gap around the figure
    mono = ImageChops.lighter(mono, runner_mask(t, (size, size)))
    for i, (x, y) in enumerate(trail_points()[::6]):
        f = i / 9.0
        r = t.d(0.35 + 0.8 * f)
        cx, cy = t.p(x, y)
        md2 = ImageDraw.Draw(mono)
        md2.ellipse((cx - r, cy - r, cx + r, cy + r), fill=int(90 + 120 * f))
    white = Image.new('RGBA', (size, size), (255, 255, 255, 0))
    white.putalpha(mono)
    out = (LAYER_PX, LAYER_PX)
    return down(bg, out), down(fg, out), down(white, out)


def visible(full):
    """Central 72 of the 108 units (what an adaptive-icon mask shows), as a 1024 px square."""
    m = LAYER_PX * 18 // 108
    return full.crop((m, m, LAYER_PX - m, LAYER_PX - m))


def masked_icon(vis, shape, out_px):
    """Legacy (pre-Android 8) launcher icon: art in a rounded square or a circle with a soft shadow."""
    n = vis.size[0]
    canvas = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    if shape == 'round':
        inset = 0.045 * n
        box = (inset, inset * 0.8, n - inset, n - inset * 1.2)
    else:
        inset = 0.06 * n
        box = (inset, inset * 0.8, n - inset, n - inset * 1.2)
    m = Image.new('L', (n * 2, n * 2), 0)
    b2 = tuple(v * 2 for v in box)
    if shape == 'round':
        ImageDraw.Draw(m).ellipse(b2, fill=255)
    else:
        ImageDraw.Draw(m).rounded_rectangle(b2, radius=0.2 * (b2[2] - b2[0]), fill=255)
    m = m.resize((n, n), Image.LANCZOS)
    shadow = ImageChops.offset(m, 0, int(0.018 * n)).filter(ImageFilter.GaussianBlur(0.02 * n))
    paint(canvas, solid((n, n), (0, 0, 0), 110), shadow)
    bw, bh = int(round(box[2] - box[0])), int(round(box[3] - box[1]))
    art = vis.resize((bw, bh), Image.LANCZOS)
    layer = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    layer.paste(art, (int(round(box[0])), int(round(box[1]))))
    paint(canvas, layer, m)
    # Hairline highlight on the top edge for a little depth.
    edge = ImageChops.subtract(m, ImageChops.offset(m, 0, max(1, n // 300)))
    paint(canvas, solid((n, n), (255, 255, 255), 40), edge)
    return down(canvas, (out_px, out_px))


def splash_icon(vis, px):
    """Android 12+ splash icon (also used by the API 24-30 window background).

    The platform draws it in a 288 dp box and masks it to the central 192 dp circle,
    so the art is a disc inside that circle with a soft halo that fades out before the
    mask edge."""
    n = px * 2
    out = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    c = n / 2.0
    disc_d = n * 0.585                      # 168 dp of 288
    sprite(out, (c, c), n * 0.33, [(0.0, (*MAGENTA, 0)), (0.80, (*MAGENTA, 0)), (0.88, (*ORANGE, 70)),
                                   (0.94, (*MAGENTA, 26)), (1.0, (*MAGENTA, 0))])
    art = vis.resize((int(disc_d), int(disc_d)), Image.LANCZOS)
    m = Image.new('L', art.size, 0)
    ImageDraw.Draw(m).ellipse((0, 0, art.size[0] - 1, art.size[1] - 1), fill=255)
    m2 = Image.new('L', (art.size[0] * 2, art.size[1] * 2), 0)
    ImageDraw.Draw(m2).ellipse((1, 1, m2.size[0] - 2, m2.size[1] - 2), fill=255)
    m = m2.resize(art.size, Image.LANCZOS)
    o = int(round(c - disc_d / 2))
    layer = Image.new('RGBA', art.size, (0, 0, 0, 0))
    layer.paste(art, (0, 0))
    paint(out, layer, m, at=(o, o))
    # Thin warm ring.
    ring = Image.new('L', (n, n), 0)
    rd = ImageDraw.Draw(ring)
    rd.ellipse((o - n * 0.004, o - n * 0.004, o + disc_d + n * 0.004, o + disc_d + n * 0.004),
               outline=255, width=max(2, int(n * 0.006)))
    g = linear((n, n), (o, o), (o + disc_d, o + disc_d), [(0.0, (*GOLD, 210)), (0.5, (*ORANGE, 150)), (1.0, (*MAGENTA, 120))],
               dither=False)
    paint(out, g, ring)
    return down(out, (px, px))


# ----------------------------------------------------------------------------- store art

def find_font(name):
    for d in FONT_DIRS:
        p = os.path.join(d, name)
        if os.path.isfile(p):
            return p
    sys.exit('Font %s not found (run npm ci in parkour/ for the vazirmatn package).' % name)


def fa_font(weight, size):
    return ImageFont.truetype(find_font('Vazirmatn-%s.ttf' % weight), size, layout_engine=ImageFont.Layout.RAQM)


def fa_text(img, xy, text, font, fill, anchor='rs'):
    ImageDraw.Draw(img).text(xy, text, font=font, fill=fill, anchor=anchor, direction='rtl', language='fa')


def feature_graphic():
    W, H = 1024, 500
    w, h = W * SS, H * SS
    img = Image.new('RGBA', (w, h), (0, 0, 0, 255))
    k = 6.0 * SS                                  # px per design unit
    apex_px = (282 * SS, 262 * SS)
    t = T(k, apex_px[0] - APEX[0] * k, apex_px[1] - APEX[1] * k)
    x0, y0 = (0 - t.ox) / k, (0 - t.oy) / k
    x1, y1 = (w - t.ox) / k, (h - t.oy) / k
    rnd = random.Random(42)
    stars = []
    while len(stars) < 70:
        sx, sy = rnd.uniform(x0, x1), rnd.uniform(y0, y0 + (y1 - y0) * 0.72)
        if math.hypot(sx - 50, sy - 31) < 13 or math.hypot(sx - SUN[0], sy - SUN[1]) < 9:
            continue
        stars.append((sx, sy, rnd.uniform(0.18, 0.42), rnd.uniform(0.35, 0.95)))
    draw_sky(img, t, rect=(x0, y0, x1, y1), glow=(APEX[0] + 4, APEX[1] + 4), glow_r=95.0, stars=stars)
    base = y1 + 2
    # A wide range: far ridge across the whole width, the hero peak with the runner on the left.
    far = [(x0 - 5, base), (x0 - 5, 70), (8, 77), (20, 70.5), (33, 79), (88, 75), (104, 68), (121, 77),
           (140, 72), (158, 79), (176, 74.5), (x1 + 5, 80), (x1 + 5, base)]
    g = linear((w, h), t.p(0, 66), t.p(0, base), [(0.0, (70, 26, 104)), (1.0, (20, 8, 48))])
    paint(img, g, poly_mask((w, h), t.pts(far)))
    left_back = [(x0 - 5, base), (x0 - 5, 86), (14, 66), (21, 71), (24, 69), (48, base)]
    right_back = [(60, base), (85.5, 63), (98, 74), (102, 72.5), (124, base)]
    main = [APEX, (61.5, 54.0), (64.0, 53.0), (118.0, base), (-6.0, base), (37.5, 63.5), (40.0, 64.5)]
    shadow = [APEX, (61.5, 54.0), (64.0, 53.0), (118.0, base), (64.0, base), (62.0, 92.0), (56.5, 75.0),
              (58.5, 59.0)]
    draw_peaks(img, t, main=main, shadow=shadow, backs=(left_back, right_back), base_y=base)
    draw_trail(img, t)
    draw_sun(img, t)
    draw_runner(img, t)
    # Soft vignette on the far right so the title sits on calm navy.
    paint(img, linear((w, h), (w * 0.42, 0), (w * 0.62, 0), [(0.0, (*SKY_MID, 0)), (1.0, (*SKY_MID, 80))]))
    img = down(img, (W, H)).convert('RGBA')

    # Title block (RTL: right-aligned).
    right = W - 70
    title = 'پارکور اوج'
    tf = fa_font('Black', 124)
    sub = 'بازی پارکور سه‌بعدی با ۱۰۰۰ مرحله'
    sf = fa_font('Medium', 34)
    base_title = 236
    # Shadow + glow.
    glow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    fa_text(glow, (right, base_title + 6), title, tf, (4, 4, 20, 200))
    glow = glow.filter(ImageFilter.GaussianBlur(9))
    img.alpha_composite(glow)
    # Gradient-filled title (cream at the top, warm peach at the bottom).
    tm = Image.new('L', (W, H), 0)
    ImageDraw.Draw(tm).text((right, base_title), title, font=tf, fill=255, anchor='rs', direction='rtl', language='fa')
    bbox = tm.getbbox()
    g = linear((W, H), (0, bbox[1]), (0, bbox[3]), [(0.0, (255, 250, 240)), (0.55, (255, 232, 214)), (1.0, (255, 196, 168))],
               dither=False)
    paint(img, g, tm)
    # Accent bar: orange -> magenta, right-aligned under the title.
    bar = Image.new('L', (W, H), 0)
    bar_w = 190
    ImageDraw.Draw(bar).rounded_rectangle((right - bar_w, base_title + 50, right, base_title + 57), radius=4, fill=255)
    paint(img, linear((W, H), (right, 0), (right - bar_w, 0), [(0.0, ORANGE), (1.0, MAGENTA)], dither=False), bar)
    fa_text(img, (right, base_title + 118), sub, sf, (205, 200, 232, 255))
    return img.convert('RGB'), bbox


# ----------------------------------------------------------------------------- outputs

def save(img, *parts):
    path = os.path.join(*parts)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path, optimize=True)
    return path


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--preview', help='also write preview images into this directory')
    args = ap.parse_args()
    if not features.check('raqm'):
        sys.exit('Pillow was built without libraqm: Persian text would not be shaped. '
                 'Install a Pillow wheel from PyPI (pip install -U pillow).')

    bg, fg, mono = render_layers()
    full = bg.copy()
    full.alpha_composite(fg)
    vis = visible(full)                                       # 1024 x 1024 master
    written = []
    for name, f in DENSITIES:
        layer = int(round(108 * f))
        icon = int(round(48 * f))
        d = os.path.join(RES, 'mipmap-' + name)
        written.append(save(down(bg, (layer, layer)).convert('RGB'), d, 'ic_launcher_background.png'))
        written.append(save(down(fg, (layer, layer)), d, 'ic_launcher_foreground.png'))
        written.append(save(down(mono, (layer, layer)), d, 'ic_launcher_monochrome.png'))
        written.append(save(masked_icon(vis, 'square', icon), d, 'ic_launcher.png'))
        written.append(save(masked_icon(vis, 'round', icon), d, 'ic_launcher_round.png'))
    # Splash icon: 288 dp box; one xxxhdpi bitmap, scaled down by the platform elsewhere.
    # Lossy WebP (alpha kept lossless) is visually identical here at under a quarter of the PNG size.
    sp = splash_icon(vis, 288 * 4)
    sp_path = os.path.join(RES, 'drawable-xxxhdpi', 'splash_icon.webp')
    os.makedirs(os.path.dirname(sp_path), exist_ok=True)
    sp.save(sp_path, quality=92, method=6, alpha_quality=100)
    written.append(sp_path)
    # Store listing.
    written.append(save(down(vis, (512, 512)).convert('RGB'), STORE, 'icon-512.png'))
    fgx, title_bbox = feature_graphic()
    written.append(save(fgx, STORE, 'feature-1024x500.png'))
    for p in written:
        print('%8d  %s' % (os.path.getsize(p), os.path.relpath(p, ANDROID)))

    if args.preview:
        os.makedirs(args.preview, exist_ok=True)
        vis.save(os.path.join(args.preview, 'icon-1024.png'))
        sheet = Image.new('RGBA', (1400, 760), (40, 44, 60, 255))
        sheet.alpha_composite(down(vis, (512, 512)), (20, 20))
        sheet.alpha_composite(masked_icon(vis, 'square', 192), (560, 20))
        sheet.alpha_composite(masked_icon(vis, 'round', 192), (780, 20))
        sheet.alpha_composite(masked_icon(vis, 'square', 48), (1000, 20))
        sheet.alpha_composite(masked_icon(vis, 'round', 48), (1060, 20))
        sheet.alpha_composite(masked_icon(vis, 'square', 72), (1000, 90))
        circ = Image.new('L', (288, 288), 0)
        ImageDraw.Draw(circ).ellipse((0, 0, 287, 287), fill=255)
        rnd = Image.new('RGBA', (288, 288), (0, 0, 0, 0))
        paint(rnd, down(vis, (288, 288)), circ)
        sheet.alpha_composite(rnd, (560, 240))
        sq = Image.new('L', (288, 288), 0)
        ImageDraw.Draw(sq).rounded_rectangle((0, 0, 287, 287), radius=70, fill=255)
        rnd2 = Image.new('RGBA', (288, 288), (0, 0, 0, 0))
        paint(rnd2, down(vis, (288, 288)), sq)
        sheet.alpha_composite(rnd2, (870, 240))
        mono_bg = Image.new('RGBA', (288, 288), (60, 70, 90, 255))
        mc = Image.new('RGBA', (288, 288), (200, 220, 255, 255))
        mv = visible(mono).resize((288, 288), Image.LANCZOS)
        mc.putalpha(ImageChops.multiply(mv.getchannel('A'), circ))
        mono_bg.alpha_composite(mc)
        m2 = Image.new('RGBA', (288, 288), (0, 0, 0, 0))
        paint(m2, mono_bg, circ)
        sheet.alpha_composite(m2, (1100, 240))
        sp_bg = Image.new('RGBA', (600, 400), (*SPLASH_NAVY, 255))
        sp_small = down(sp, (288, 288))
        sp_bg.alpha_composite(sp_small, (156, 56))
        sheet.alpha_composite(sp_bg, (20, 550 - 200 + 0))
        sheet.save(os.path.join(args.preview, 'sheet.png'))
        sp_full = Image.new('RGBA', (1200, 800), (*SPLASH_NAVY, 255))
        sp_full.alpha_composite(down(sp, (576, 576)), (312, 112))
        sp_full.save(os.path.join(args.preview, 'splash.png'))
        print('preview:', args.preview)


if __name__ == '__main__':
    main()
