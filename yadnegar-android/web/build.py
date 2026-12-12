#!/usr/bin/env python3
"""Builds the single-file web version: release/Yadnegar.html.

Everything is put inside one HTML file (styles, scripts, the Vazirmatn font and the
app's own icons, taken from the Android vector drawables), so the file works offline
and can simply be copied to a phone or a web server.

    python3 web/build.py
"""
import base64
import pathlib
import re
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
SRC = WEB / "src"
DRAWABLE = ROOT / "app/src/main/res/drawable"
OUT = ROOT / "release/Yadnegar.html"
ANDROID = "{http://schemas.android.com/apk/res/android}"

ICONS = [
    "add", "ar", "back", "brush", "check", "close", "delete", "eraser", "marker", "neon",
    "note", "palette", "pen", "pin", "rainbow", "redo", "search", "share", "sweep", "undo",
    "recenter", "arrow_point",
]


def icon_symbols() -> str:
    out = []
    for name in ICONS:
        root = ET.parse(DRAWABLE / f"ic_{name}.xml").getroot()
        w = root.get(ANDROID + "viewportWidth")
        h = root.get(ANDROID + "viewportHeight")
        paths = "".join(
            f'<path d="{p.get(ANDROID + "pathData")}"/>' for p in root.iter("path")
        )
        out.append(f'<symbol id="i-{name}" viewBox="0 0 {w} {h}">{paths}</symbol>')
    return '<svg xmlns="http://www.w3.org/2000/svg" style="display:none">' + "".join(out) + "</svg>"


def font_faces() -> str:
    faces = []
    for weight, name in ((400, "regular"), (700, "bold")):
        data = base64.b64encode((WEB / f"fonts/vazirmatn-{name}.woff2").read_bytes()).decode()
        faces.append(
            "@font-face{font-family:Vazirmatn;font-weight:%d;font-display:swap;"
            "src:url(data:font/woff2;base64,%s) format('woff2')}" % (weight, data)
        )
    return "\n".join(faces)


def main() -> None:
    html = (SRC / "index.html").read_text(encoding="utf-8")
    icon = re.search(r'<link rel="icon" href="([^"]+)"', html).group(1)
    css = (
        font_faces()
        + "\n:root{--app-icon:url(\"" + icon + "\")}\n"
        + (SRC / "style.css").read_text(encoding="utf-8")
    )
    js = "\n".join(
        (SRC / f).read_text(encoding="utf-8")
        for f in ("util.js", "store.js", "tubes.js", "solid.js", "ar.js", "draw.js", "app.js")
    )
    html = html.replace("/*STYLE*/", css)
    html = html.replace("<!--ICONS-->", icon_symbols())
    # a function replacement keeps backslashes in the scripts as they are
    html = re.sub(r"/\*SCRIPT\*/", lambda _: js, html)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(html, encoding="utf-8")
    print(f"{OUT.relative_to(ROOT)}: {OUT.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
