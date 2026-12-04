#!/usr/bin/env bash
# Builds Ava-AI.apk with the plain Android SDK tools (no Gradle, no extra libraries).
# Needs: JDK 17+, ANDROID_HOME with platforms;android-34 and build-tools;35.0.0
set -euo pipefail
cd "$(dirname "$0")"
SDK="${ANDROID_HOME:-/opt/android-sdk}"
BT="$SDK/build-tools/35.0.0"
JAR="$SDK/platforms/android-34/android.jar"
OUT=build
rm -rf "$OUT" && mkdir -p "$OUT/classes" "$OUT/assets/www" "$OUT/dex"

# 1) web app goes into the APK assets
cp ../index.html "$OUT/assets/www/index.html"

# real Python (Pyodide core) runs offline inside the app; extra packages download on demand
PYV=314.0.8
if [ ! -f vendor/pyodide/pyodide.asm.wasm ]; then
  mkdir -p vendor && (cd vendor && npm pack "pyodide@$PYV" --silent >/dev/null && mkdir -p tmp && tar xzf "pyodide-$PYV.tgz" -C tmp \
    && rm -rf pyodide && mv tmp/package pyodide && rm -rf tmp "pyodide-$PYV.tgz")
fi
mkdir -p "$OUT/assets/www/pyodide"
for f in pyodide.js pyodide.mjs pyodide.asm.mjs pyodide.asm.wasm python_stdlib.zip pyodide-lock.json; do
  cp "vendor/pyodide/$f" "$OUT/assets/www/pyodide/"
done

# Puter.js: free Claude / Gemini / GPT models with no API key (the user signs in to a free Puter account)
PUV=2.6.5
if [ ! -f vendor/puter/puter.js ]; then
  mkdir -p vendor/puter && (cd vendor && npm pack "@heyputer/puter.js@$PUV" --silent >/dev/null && mkdir -p tmp && tar xzf "heyputer-puter.js-$PUV.tgz" -C tmp \
    && cp tmp/package/dist/puter.cjs puter/puter.js && rm -rf tmp "heyputer-puter.js-$PUV.tgz")
fi
cp vendor/puter/puter.js "$OUT/assets/www/puter.js"

# 2) resources + manifest
"$BT/aapt2" compile --dir res -o "$OUT/res.zip"
"$BT/aapt2" link -o "$OUT/base.apk" -I "$JAR" --manifest AndroidManifest.xml \
  -A "$OUT/assets" --java "$OUT/gen" --min-sdk-version 24 --target-sdk-version 34 "$OUT/res.zip"

# 3) java -> dex
javac -source 8 -target 8 -nowarn -Xlint:-options -encoding UTF-8 -bootclasspath "$JAR:$BT/core-lambda-stubs.jar" \
  -d "$OUT/classes" $(find src "$OUT/gen" -name '*.java')
"$BT/d8" --release --min-api 24 --lib "$JAR" --output "$OUT/dex" $(find "$OUT/classes" -name '*.class')

# 4) package, align, sign
cp "$OUT/base.apk" "$OUT/unsigned.apk"
(cd "$OUT/dex" && zip -q -j ../unsigned.apk classes.dex)
"$BT/zipalign" -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"
KS=ava.keystore
if [ ! -f "$KS" ]; then
  keytool -genkeypair -keystore "$KS" -storepass android -keypass android -alias ava \
    -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Ava AI, O=Ava, C=IR" >/dev/null 2>&1
fi
"$BT/apksigner" sign --ks "$KS" --ks-pass pass:android --key-pass pass:android --ks-key-alias ava \
  --out ../Ava-AI.apk "$OUT/aligned.apk"
"$BT/apksigner" verify ../Ava-AI.apk
rm -f ../Ava-AI.apk.idsig
echo "Built: $(cd .. && pwd)/Ava-AI.apk ($(du -h ../Ava-AI.apk | cut -f1))"
