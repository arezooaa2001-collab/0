#!/usr/bin/env python3
"""
Shows the app's invisible hand on any photo or video, on the computer, without a phone or emulator.

The app finds a hand with MediaPipe, works out how far away it is (as if it were an adult's hand)
and builds an invisible hand from balls, cones, a palm plate and the start of the forearm; the
drawing is hidden wherever that invisible hand is nearer than it. This script does the same with the
same model file and the same numbers (read from the app's own Kotlin source, so it stays in step)
and paints the invisible hand pink over the picture. Where the pink covers the real hand, a drawing
behind the hand disappears into it the right way; pink outside the hand would cut a wrong hole.

    python3 testing/hand-fit.py photo.jpg [more.jpg ...] [video.mp4] [--every 0.5] [--fov 66]

Pictures go to testing/results/hand-fit/ (a video: one picture every --every seconds).
--fov: the camera's angle across the short side of the picture, in degrees. It changes only the
distance printed, not where the pink lands. Needs: pip install mediapipe pillow numpy, and ffmpeg
for videos.
"""
import argparse
import math
import os
import re
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(HERE, "..", "app", "src", "main")
CODE = os.path.join(APP, "java", "com", "yadnegar", "notes", "ar")
MODEL = os.path.join(APP, "assets", "hand_landmarker.task")
OUT = os.path.join(HERE, "results", "hand-fit")
PINK = (255, 64, 216, 120)


def kotlin(file: str) -> str:
    with open(os.path.join(CODE, file), encoding="utf-8") as f:
        return f.read()


def numbers(src: str, name: str) -> list:
    """The numbers of `name = floatArrayOf(...)` / `intArrayOf(...)`, comments left out."""
    m = re.search(r"\b%s\s*=\s*(?:float|int)ArrayOf\((.*?)\)" % name, src, re.S)
    if not m:
        sys.exit("not found in the app's code: " + name)
    body = re.sub(r"//[^\n]*", "", m.group(1))
    return [float(x) for x in re.findall(r"-?\d+(?:\.\d+)?", body)]


def constant(src: str, name: str) -> float:
    m = re.search(r"const val %s\s*=\s*(-?\d+(?:\.\d+)?)f?" % name, src)
    if not m:
        sys.exit("not found in the app's code: " + name)
    return float(m.group(1))


class Hand:
    """The app's numbers: HandMath (distance) and HandOccluder (the invisible hand's shape)."""

    def __init__(self):
        math_src = kotlin("HandTracker.kt")
        occ = kotlin("HandOccluder.kt")
        self.adult = constant(math_src, "ADULT_BONES")
        self.bones = [int(x) for x in numbers(math_src, "BONES")]
        self.radii = numbers(occ, "RADII")
        self.edges = [int(x) for x in numbers(occ, "BONES")]
        self.palm = [int(x) for x in numbers(occ, "PALM")]
        self.fit = constant(occ, "FIT")
        self.forearm = constant(occ, "FOREARM")
        self.forearm_r = constant(occ, "FOREARM_RADIUS")
        self.min_depth = constant(math_src, "MIN_DEPTH")

    def place(self, screen, shape, p0, p5):
        """HandMath.place: every joint on its screen point, the whole hand at the best distance."""
        s = np.array(shape)
        k = self.adult / sum(np.linalg.norm(s[self.bones[i]] - s[self.bones[i + 1]])
                             for i in range(0, len(self.bones), 2))
        a = np.array([p[0] for p in screen]) / p0
        b = np.array([p[1] for p in screen]) / p5
        x, y, z = s[:, 0] * k, s[:, 1] * k, s[:, 2] * k
        ex = a * z - x
        ey = b * z + y
        n = len(a)
        kk = (a * a + b * b).sum() - (a.sum() ** 2 + b.sum() ** 2) / n
        d = ((-a * ex - b * ey).sum() + (a.sum() * ex.sum() + b.sum() * ey.sum()) / n) / kk
        di = np.maximum(d + z, self.min_depth * 0.5)
        return d, np.stack([a * di, b * di, -di], 1)


def paint(img: Image.Image, finder, hand: Hand, fov: float):
    """Finds the hands in img and paints the app's invisible hands on it. Returns (picture, notes)."""
    import mediapipe as mp

    w, h = img.size
    fl = (min(w, h) / 2) / math.tan(math.radians(fov) / 2)
    p0, p5 = 2 * fl / w, 2 * fl / h
    rgb = np.ascontiguousarray(np.asarray(img.convert("RGB")))
    found = finder.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb))
    over = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(over)

    def at(p):
        return ((p[0] / -p[2]) * p0 * 0.5 + 0.5) * w, (0.5 - (p[1] / -p[2]) * p5 * 0.5) * h

    def ball(p, r):  # a ball seen from the camera is a disc
        if -p[2] < 0.01:
            return
        x, y = at(p)
        rr = r / -p[2] * fl
        d.ellipse((x - rr, y - rr, x + rr, y + rr), fill=PINK)

    def cone(p, rp, q, rq, steps=24):
        for t in np.linspace(0, 1, steps):
            ball(p + (q - p) * t, rp + (rq - rp) * t)

    notes = []
    for marks, world in zip(found.hand_landmarks, found.hand_world_landmarks):
        screen = [(m.x * 2 - 1, 1 - m.y * 2) for m in marks]
        shape = [(m.x, m.y, m.z) for m in world]
        dist, e = hand.place(screen, shape, p0, p5)
        r = [x * hand.fit for x in hand.radii]
        for i in range(len(e)):
            ball(e[i], r[i])
        for i in range(0, len(hand.edges), 2):
            cone(e[hand.edges[i]], r[hand.edges[i]], e[hand.edges[i + 1]], r[hand.edges[i + 1]])
        d.polygon([at(e[i]) for i in hand.palm], fill=PINK)
        arm = e[0] - e[9]
        if np.linalg.norm(arm) > 1e-4:
            end = e[0] + arm / np.linalg.norm(arm) * hand.forearm
            cone(e[0], r[0], end, hand.forearm_r * hand.fit)
            ball(end, hand.forearm_r * hand.fit)
        notes.append("%.2f m" % dist)
    out = Image.alpha_composite(img.convert("RGBA"), over).convert("RGB")
    return out, notes


def pictures(path: str, every: float, tmp: str):
    """(name, picture) for a photo, or for every `every` seconds of a video."""
    if path.lower().endswith((".mp4", ".mov", ".mkv", ".webm", ".3gp")):
        base = os.path.splitext(os.path.basename(path))[0]
        subprocess.run(["ffmpeg", "-loglevel", "error", "-i", path, "-vf", "fps=%g" % (1 / every),
                        os.path.join(tmp, base + "_%04d.png")], check=True)
        for f in sorted(os.listdir(tmp)):
            if f.startswith(base + "_"):
                yield f[:-4], Image.open(os.path.join(tmp, f))
    else:
        yield os.path.splitext(os.path.basename(path))[0], Image.open(path)


def main():
    ap = argparse.ArgumentParser(description=__doc__.strip().splitlines()[0])
    ap.add_argument("files", nargs="+")
    ap.add_argument("--every", type=float, default=0.5, help="seconds between pictures of a video")
    ap.add_argument("--fov", type=float, default=66, help="camera angle across the short side")
    args = ap.parse_args()

    from mediapipe.tasks import python as mpt
    from mediapipe.tasks.python import vision

    finder = vision.HandLandmarker.create_from_options(vision.HandLandmarkerOptions(
        base_options=mpt.BaseOptions(model_asset_path=MODEL),
        running_mode=vision.RunningMode.IMAGE, num_hands=2))
    hand = Hand()
    os.makedirs(OUT, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        for path in args.files:
            for name, img in pictures(path, args.every, tmp):
                out, notes = paint(img, finder, hand, args.fov)
                out.save(os.path.join(OUT, name + "_fit.png"))
                print("%s: %s" % (name, ("hands at " + ", ".join(notes)) if notes else "no hand"))
    finder.close()
    print("pictures in", os.path.relpath(OUT))


if __name__ == "__main__":
    main()
