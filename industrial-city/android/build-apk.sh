#!/usr/bin/env bash
# Builds dist/sanatshahr.apk without Gradle: aapt2 -> javac -> d8 -> zipalign -> apksigner.
#   BUILD_TOOLS  folder with aapt2, d8, zipalign, apksigner (Android build-tools 34)
#   ANDROID_JAR  android.jar of platform 34
#   KEYSTORE     signing keystore; created on first use (keep it to sign later updates)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
: "${BUILD_TOOLS:?set BUILD_TOOLS to the Android build-tools folder}"
: "${ANDROID_JAR:?set ANDROID_JAR to platforms/android-34/android.jar}"
KEYSTORE="${KEYSTORE:-$HERE/.keystore/sanatshahr.jks}"
KS_PASS="${KS_PASS:-sanatshahr}"
VERSION_CODE="${VERSION_CODE:-1}"
VERSION_NAME="${VERSION_NAME:-1.0}"
OUT="$ROOT/dist/sanatshahr.apk"
B="$(mktemp -d)"; trap 'rm -rf "$B"' EXIT

# 1. the game page (one offline HTML file) goes in as the only asset
[ -f "$ROOT/dist/sanatshahr.html" ] || (cd "$ROOT/build" && node build-single.mjs)
mkdir -p "$B/assets" "$B/res" "$B/classes" "$B/dex"
cp "$ROOT/dist/sanatshahr.html" "$B/assets/index.html"

# 2. resources and manifest
"$BUILD_TOOLS/aapt2" compile --dir "$HERE/res" -o "$B/res.zip"
"$BUILD_TOOLS/aapt2" link -o "$B/base.apk" -I "$ANDROID_JAR" --manifest "$HERE/AndroidManifest.xml" \
  -A "$B/assets" --min-sdk-version 24 --target-sdk-version 34 \
  --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" --java "$B/gen" "$B/res.zip"

# 3. code
javac -nowarn -Xlint:none -source 8 -target 8 -encoding UTF-8 -bootclasspath "$ANDROID_JAR" -d "$B/classes" \
  $(find "$HERE/src" "$B/gen" -name '*.java') 2>&1 | grep -v 'warning: \[options\]' || true
[ -f "$B/classes/ir/sanatshahr/game/MainActivity.class" ] || { echo "javac failed"; exit 1; }
"$BUILD_TOOLS/d8" --release --min-api 24 --lib "$ANDROID_JAR" --output "$B/dex" $(find "$B/classes" -name '*.class')
(cd "$B/dex" && zip -q -X "$B/base.apk" classes.dex)

# 4. align and sign
"$BUILD_TOOLS/zipalign" -p -f 4 "$B/base.apk" "$B/aligned.apk"
if [ ! -f "$KEYSTORE" ]; then
  mkdir -p "$(dirname "$KEYSTORE")"
  keytool -genkeypair -keystore "$KEYSTORE" -storepass "$KS_PASS" -keypass "$KS_PASS" -alias sanatshahr \
    -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Sanatshahr, O=Sanatshahr Game" >/dev/null 2>&1
  echo "created signing key: $KEYSTORE (keep it: updates must be signed with the same key)"
fi
mkdir -p "$(dirname "$OUT")"
"$BUILD_TOOLS/apksigner" sign --ks "$KEYSTORE" --ks-pass "pass:$KS_PASS" --ks-key-alias sanatshahr --out "$OUT" "$B/aligned.apk"
rm -f "$OUT.idsig"
"$BUILD_TOOLS/apksigner" verify "$OUT"
echo "wrote $OUT ($(du -h "$OUT" | cut -f1))"
