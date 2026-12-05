#!/usr/bin/env bash
# Builds Camera.apk with the Android tools from Ubuntu's repositories:
#   sudo apt-get install aapt dalvik-exchange apksigner zipalign android-sdk-platform-23
#   bash android/build.sh          -> Camera.apk
#   bash android/build.sh a71      -> Camera-A71.apk (Samsung Galaxy A71 and similar mid-range phones:
#                                     starts in the lighter performance level, separate app id)
set -euo pipefail
PROFILE="${1:-}"
cd "$(dirname "$0")"
SDK=/usr/lib/android-sdk
JAR=$SDK/platforms/android-23/android.jar
BUILD=build
rm -rf "$BUILD" && mkdir -p "$BUILD"/gen "$BUILD"/classes "$BUILD"/assets/www

# The web app, bundled into one file.
node ../camera/build-single.js > /dev/null
cp ../camera/Camera.html "$BUILD"/assets/www/Camera.html
if [ -n "$PROFILE" ]; then
  sed -i "s#<script>window.__CAMERA_SINGLE_FILE = true;</script>#<script>window.__CAMERA_SINGLE_FILE = true; window.__CAMERA_PROFILE = '$PROFILE';</script>#" "$BUILD"/assets/www/Camera.html
  grep -q "__CAMERA_PROFILE = '$PROFILE'" "$BUILD"/assets/www/Camera.html
  RENAME="--rename-manifest-package com.camera250.app.$PROFILE"
  OUT="Camera-$(echo "$PROFILE" | tr a-z A-Z).apk"
else
  RENAME=""
  OUT="Camera.apk"
fi
cp -r ../camera/ai "$BUILD"/assets/www/ai

# Older phones (e.g. the Galaxy A71 on Android 10-13) get a manifest that targets their own Android
# version, so no installer has to deal with a newer target than it knows.
MANIFEST=AndroidManifest.xml
if [ "$PROFILE" = "a71" ]; then
  sed 's/android:targetSdkVersion="34"/android:targetSdkVersion="33"/' AndroidManifest.xml > "$BUILD"/AndroidManifest.xml
  MANIFEST="$BUILD"/AndroidManifest.xml
fi
aapt package -f -m -J "$BUILD"/gen -M "$MANIFEST" -S res -I "$JAR"
javac -nowarn -Xlint:-options -source 8 -target 8 -encoding UTF-8 -bootclasspath "$JAR" \
  -d "$BUILD"/classes "$BUILD"/gen/com/camera250/app/R.java src/com/camera250/app/*.java
dalvik-exchange --dex --output="$BUILD"/classes.dex "$BUILD"/classes

aapt package -f $RENAME -M "$MANIFEST" -S res -A "$BUILD"/assets -I "$JAR" -F "$BUILD"/unsigned.apk
(cd "$BUILD" && aapt add -f unsigned.apk classes.dex > /dev/null)
zipalign -f -p 4 "$BUILD"/unsigned.apk "$BUILD"/aligned.apk

# Same key every build, so a new Camera.apk installs over the old one as an update.
if [ ! -f camera.keystore ]; then
  keytool -genkeypair -keystore camera.keystore -storepass camera250 -keypass camera250 -alias camera \
    -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Camera, O=Camera, C=IR" > /dev/null 2>&1
fi
apksigner sign --ks camera.keystore --ks-pass pass:camera250 --key-pass pass:camera250 --ks-key-alias camera \
  --min-sdk-version 24 --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled false \
  --out "$OUT" "$BUILD"/aligned.apk
apksigner verify --min-sdk-version 24 "$OUT"
rm -f "$OUT".idsig
echo "Built $(pwd)/$OUT ($(du -h "$OUT" | cut -f1))"
