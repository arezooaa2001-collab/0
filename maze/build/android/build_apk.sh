#!/usr/bin/env bash
# Build a signed Android APK that runs the single-file game in a full-screen WebView.
#
#   maze/build/android/build_apk.sh [out.apk]
#
# Needs (Debian/Ubuntu packages): openjdk, aapt, apksigner, zipalign, dalvik-exchange,
# android-sdk-platform-23, python3-pil.
# Env: VERSION_CODE (1) VERSION_NAME (1.0) KEYSTORE (./darkmaze.keystore, created if missing)
#      KS_PASS (darkmaze) HTML (dist/dark-maze.html, rebuilt with bundle.py if missing)
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$HERE/../../.." && pwd)
JAR=${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}
OUT=$(realpath -m "${1:-$ROOT/dist/dark-maze.apk}")
HTML=${HTML:-$ROOT/dist/dark-maze.html}
KEYSTORE=${KEYSTORE:-$HERE/darkmaze.keystore}
KS_PASS=${KS_PASS:-darkmaze}
VERSION_CODE=${VERSION_CODE:-1}
VERSION_NAME=${VERSION_NAME:-1.0}

W=$(mktemp -d)
trap 'rm -rf "$W"' EXIT

[ -f "$HTML" ] || python3 "$ROOT/maze/build/bundle.py" "$HTML"

echo "• icons"
cp -r "$HERE/res" "$W/res"
python3 "$HERE/make_icons.py" "$W/res"

echo "• java → dex"
mkdir -p "$W/classes"
javac -nowarn --release 8 -encoding UTF-8 -classpath "$JAR" -d "$W/classes" \
  $(find "$HERE/src" -name '*.java') 2>&1 | grep -v '^warning\|^Picked up' || true
dalvik-exchange --dex --min-sdk-version=21 --output="$W/classes.dex" "$W/classes"

echo "• resources + assets"
mkdir -p "$W/assets"
cp "$HTML" "$W/assets/index.html"
aapt2 compile --dir "$W/res" -o "$W/res.zip"
aapt2 link -o "$W/unsigned.apk" -I "$JAR" --manifest "$HERE/AndroidManifest.xml" \
  -A "$W/assets" --min-sdk-version 21 --target-sdk-version 34 \
  --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" "$W/res.zip"
(cd "$W" && zip -q unsigned.apk classes.dex)

echo "• align + sign"
zipalign -p -f 4 "$W/unsigned.apk" "$W/aligned.apk"
if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair -keystore "$KEYSTORE" -storepass "$KS_PASS" -keypass "$KS_PASS" \
    -alias darkmaze -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=Dark Maze, O=Dark Maze, C=IR" 2>&1 | grep -v '^Picked up' || true
fi
mkdir -p "$(dirname "$OUT")"
apksigner sign --ks "$KEYSTORE" --ks-pass "pass:$KS_PASS" --ks-key-alias darkmaze \
  --min-sdk-version 21 --v4-signing-enabled false --out "$OUT" "$W/aligned.apk"
apksigner verify --min-sdk-version 21 -v "$OUT" | grep -i 'verified\|scheme'
echo "✓ $OUT ($(du -h "$OUT" | cut -f1))"
