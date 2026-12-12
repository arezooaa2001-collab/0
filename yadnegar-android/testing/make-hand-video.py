#!/usr/bin/env python3
"""
Makes testing/media/hand.mp4: what the virtual phone's camera sees in the hand tests,
and testing/media/hand.png: the same hand, held still, small, several times across the picture (for
a slow emulator, where finding a hand in one picture takes longer than the hand stays in one place;
the emulator's camera shows only part of the picture, so wherever that part is, whole hands are in it).

A real open hand (a photo from Google MediaPipe's own test pictures, Apache 2.0, downloaded once)
is cut out of its white background and moved over a rug-like pattern: it comes up from the bottom
of the picture, stops in the middle (where the test draws), comes closer, and goes back down.
The emulator plays the video as a camera:  emulator ... -camera-back videofile:testing/media/hand.mp4

Needs Python 3 with Pillow (pip install pillow) and ffmpeg.
"""
import math
import os
import random
import subprocess
import sys
import urllib.request

from PIL import Image, ImageChops, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
MEDIA = os.path.join(HERE, "media")
PHOTO_URL = "https://storage.googleapis.com/mediapipe-assets/right_hands.jpg"
W, H = 960, 1280          # portrait, like the phone held upright
FPS = 15
SECONDS = 12


def photo() -> Image.Image:
    os.makedirs(MEDIA, exist_ok=True)
    path = os.path.join(MEDIA, "right_hands.jpg")
    if not os.path.exists(path):
        urllib.request.urlretrieve(PHOTO_URL, path)
    return Image.open(path).convert("RGB")


def cut_hand(img: Image.Image) -> Image.Image:
    """The open hand on the right of the photo (fingers up), its white background made see-through,
    with its wrist drawn on into a forearm so it can come in from the bottom of the picture."""
    hand = img.crop((img.width // 2, 0, img.width, img.height))
    grey = hand.convert("L")
    # background is near white; skin is darker or more coloured
    r, g, b = hand.split()
    spread = ImageChops.subtract(ImageChops.lighter(ImageChops.lighter(r, g), b),
                                 ImageChops.darker(ImageChops.darker(r, g), b))
    mask = Image.eval(grey, lambda v: 255 if v < 225 else 0)
    mask = ImageChops.lighter(mask, Image.eval(spread, lambda v: 255 if v > 22 else 0))
    mask = mask.filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.MinFilter(5)).filter(ImageFilter.GaussianBlur(1.2))
    hand.putalpha(mask)
    box = mask.point(lambda v: 255 if v > 128 else 0).getbbox()
    hand = hand.crop(box)
    # the photo ends at the wrist: stretch its last rows downwards into a forearm
    arm_len = hand.height
    rows = hand.crop((0, hand.height - 6, hand.width, hand.height - 2))
    arm = rows.resize((hand.width, arm_len), Image.BILINEAR)
    whole = Image.new("RGBA", (hand.width, hand.height + arm_len), (0, 0, 0, 0))
    whole.paste(arm, (0, hand.height - 4))
    whole.paste(hand, (0, 0), hand)
    return whole


def rug() -> Image.Image:
    """A red, navy and cream rug-like pattern (made here, nothing downloaded)."""
    rnd = random.Random(7)
    img = Image.new("RGB", (W, H), (120, 28, 34))
    d = ImageDraw.Draw(img)
    d.rectangle((60, 60, W - 60, H - 60), fill=(232, 220, 196))
    d.rectangle((110, 110, W - 110, H - 110), outline=(28, 36, 78), width=26)
    for y in range(150, H - 150, 70):
        for x in range(150, W - 150, 70):
            c = rnd.choice([(170, 40, 50), (40, 52, 110), (205, 160, 90), (120, 140, 120)])
            s = rnd.randint(12, 26)
            d.polygon([(x, y - s), (x + s, y), (x, y + s), (x - s, y)], fill=c)
    noise = Image.effect_noise((W, H), 18).convert("RGB")
    return Image.blend(img, noise, 0.12).filter(ImageFilter.GaussianBlur(0.6))


def frame(hand: Image.Image, back: Image.Image, t: float) -> Image.Image:
    """The picture at time t (0-1) of the video."""
    # 0-0.25 up from the bottom, 0.25-0.75 in the middle (closer, a little sway), 0.75-1 back down
    if t < 0.25:
        k = t / 0.25
        rise = 1 - (1 - k) ** 2
        scale, cy = 0.95, H * (1.3 - 0.8 * rise)
    elif t < 0.75:
        k = (t - 0.25) / 0.5
        scale = 0.95 + 0.2 * math.sin(math.pi * k)
        cy = H * 0.5 + 12 * math.sin(2 * math.pi * k * 2)
    else:
        k = (t - 0.75) / 0.25
        scale, cy = 0.95, H * (0.5 + 0.8 * k * k)
    cx = W * 0.5 + 18 * math.sin(2 * math.pi * t * 3)
    hw = int(W * 0.55 * scale)
    hh = int(hand.height * hw / hand.width)
    h = hand.resize((hw, hh), Image.LANCZOS)
    f = back.copy()
    # cy: the middle of the palm; the forearm goes on below the picture
    f.paste(h, (int(cx - hw / 2), int(cy - hh * 0.32)), h)
    return f


def still(hand: Image.Image, back: Image.Image) -> Image.Image:
    """Small still hands in two rows of three, a little different in size."""
    f = back.copy()
    for row, cy in enumerate((0.45, 0.8)):
        for col, cx in enumerate((0.2, 0.5, 0.8)):
            hw = int(W * (0.17 + 0.02 * ((row + col) % 2)))
            hh = int(hand.height * hw / hand.width)
            h = hand.resize((hw, hh), Image.LANCZOS)
            f.paste(h, (int(W * cx - hw / 2), int(H * cy - hh * 0.32)), h)
    return f


def main() -> None:
    hand = cut_hand(photo())
    back = rug()
    still(hand, back).save(os.path.join(MEDIA, "hand.png"))
    frames = os.path.join(MEDIA, "frames")
    os.makedirs(frames, exist_ok=True)
    n = FPS * SECONDS
    for i in range(n):
        frame(hand, back, i / n).save(os.path.join(frames, "f_%04d.png" % i))
    out = os.path.join(MEDIA, "hand.mp4")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(FPS), "-i",
                    os.path.join(frames, "f_%04d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p",
                    "-crf", "20", out], check=True)
    print(out)


if __name__ == "__main__":
    sys.exit(main())
