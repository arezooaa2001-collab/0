#!/usr/bin/env bash
# Package the single-file HTML5 game into a signed, installable Android APK.
#
# Usage:  android/build-apk.sh [game.html] [output.apk]
#   game.html   default: <repo>/dist/pirate-treasure.html
#   output.apk  default: <repo>/dist/stormy-sea-treasures.apk
#
# Env overrides: VERSION_CODE (default 1), VERSION_NAME (default 1.0),
#                REGEN_ICONS=1 (re-render launcher icons with Playwright).
#
# No Gradle/AGP: aapt2 -> javac -> d8 -> zip -> zipalign -> apksigner.
# The SDK pieces are downloaded once from dl.google.com into android/.sdk/.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
IN_HTML="$(realpath -m "${1:-$ROOT/dist/pirate-treasure.html}")"
OUT_APK="$(realpath -m "${2:-$ROOT/dist/stormy-sea-treasures.apk}")"

APP_ID="com.stormysea.treasures"
MIN_SDK=24
TARGET_SDK=35
VERSION_CODE="${VERSION_CODE:-1}"
VERSION_NAME="${VERSION_NAME:-1.0}"

# Pinned SDK packages (from https://dl.google.com/android/repository/repository2-3.xml)
REPO_URL="https://dl.google.com/android/repository"
BT_VER="35.0.1"
BT_ZIP="build-tools_r35.0.1_linux.zip"
BT_SHA1="e009a9b188cfeb1d2b4c318ab5cb4f1ddc368861"
PL_ZIP="platform-35_r02.zip"
PL_SHA1="0bb560a90a7a2cbd0dd8348224d518b638fe7949"

SDK="$HERE/.sdk"
BT="$SDK/build-tools/$BT_VER"
PLATFORM_DIR="$SDK/platforms/android-$TARGET_SDK"
ANDROID_JAR="$PLATFORM_DIR/android.jar"

# Hobby-app release key. Keep keystore/release.jks backed up: every future
# update of the installed app must be signed with this same key.
KEYSTORE="$HERE/keystore/release.jks"
KEY_ALIAS="stormysea"
KEY_PASS="StormySea-Treasures-2026"
KEY_DNAME="CN=Stormy Sea Treasures, OU=Hobby, O=Stormy Sea Games"

BUILD="$HERE/build"

# Run a JVM tool, hide the "Picked up JAVA_TOOL_OPTIONS" noise, keep its exit status.
jrun() {
  local out rc=0
  out="$("$@" 2>&1)" || rc=$?
  if [ -n "$out" ]; then printf '%s\n' "$out" | grep -v '^Picked up ' || true; fi
  return "$rc"
}
log() { printf '\033[1;36m==>\033[0m %s\n' "$*"; }
die() { printf '\033[1;31mERROR:\033[0m %s\n' "$*" >&2; exit 1; }

[ -f "$IN_HTML" ] || die "game HTML not found: $IN_HTML"
for tool in java javac keytool curl unzip zip sha1sum; do
  command -v "$tool" >/dev/null || die "missing required tool: $tool"
done

# ---------------------------------------------------------------- SDK cache --
fetch_zip() { # <zip-name> <sha1>  -> prints local path
  local name="$1" sha="$2" dest="$SDK/downloads/$1"
  mkdir -p "$SDK/downloads"
  if ! { [ -f "$dest" ] && echo "$sha  $dest" | sha1sum -c --status; }; then
    log "Downloading $name" >&2
    curl -fL --retry 3 --retry-delay 3 --progress-bar -o "$dest.part" "$REPO_URL/$name" >&2
    mv -f "$dest.part" "$dest"
    echo "$sha  $dest" | sha1sum -c --status || { rm -f "$dest"; die "SHA-1 mismatch for $name"; }
  fi
  printf '%s\n' "$dest"
}

if [ ! -f "$BT/.ok" ]; then
  zipf="$(fetch_zip "$BT_ZIP" "$BT_SHA1")"
  log "Installing build-tools $BT_VER"
  tmp="$SDK/.tmp-bt"; rm -rf "$tmp" "$BT"; mkdir -p "$tmp" "$(dirname "$BT")"
  unzip -q "$zipf" -d "$tmp"
  mv "$tmp"/* "$BT"; rm -rf "$tmp" "$zipf"
  touch "$BT/.ok"
fi
if [ ! -f "$PLATFORM_DIR/.ok" ]; then
  zipf="$(fetch_zip "$PL_ZIP" "$PL_SHA1")"
  log "Installing platform android-$TARGET_SDK (android.jar only)"
  rm -rf "$PLATFORM_DIR"; mkdir -p "$PLATFORM_DIR"
  unzip -q -j -o "$zipf" '*/android.jar' '*/source.properties' -d "$PLATFORM_DIR"
  [ -f "$ANDROID_JAR" ] || die "android.jar missing from $PL_ZIP"
  rm -f "$zipf"
  touch "$PLATFORM_DIR/.ok"
fi
rmdir "$SDK/downloads" 2>/dev/null || true

AAPT2="$BT/aapt2"
ZIPALIGN="$BT/zipalign"
D8=(java -Xmx1g -cp "$BT/lib/d8.jar" com.android.tools.r8.D8)
APKSIGNER=(java -Xmx1g -jar "$BT/lib/apksigner.jar")

# ------------------------------------------------------------------- icons --
ICON_PNG="$HERE/res/mipmap-xxxhdpi/ic_launcher.png"
if [ "${REGEN_ICONS:-0}" = 1 ] || [ ! -f "$ICON_PNG" ] || [ ! -f "$HERE/icon-512.png" ]; then
  log "Rendering launcher icons (Playwright/Chromium)"
  NODE_PATH="${NODE_PATH:+$NODE_PATH:}$(npm root -g 2>/dev/null || true)" \
    node "$HERE/icon/render-icons.cjs"
fi

# ---------------------------------------------------------------- keystore --
if [ ! -f "$KEYSTORE" ]; then
  log "Generating release keystore $KEYSTORE"
  mkdir -p "$(dirname "$KEYSTORE")"
  jrun keytool -genkeypair -noprompt -storetype PKCS12 -keystore "$KEYSTORE" \
    -alias "$KEY_ALIAS" -keyalg RSA -keysize 3072 -validity 10000 \
    -storepass "$KEY_PASS" -keypass "$KEY_PASS" -dname "$KEY_DNAME" || die "keytool failed"
fi

# ------------------------------------------------------------------- build --
mkdir -p "$BUILD"
rm -rf "$BUILD/assets" "$BUILD/apk"
mkdir -p "$BUILD/assets" "$BUILD/apk"

# 1. Resources (re-compiled only when res/ changed)
RES_STAMP="$( (cd "$HERE" && find res -type f -print0 | sort -z | xargs -0 sha1sum; echo "$BT_VER") | sha1sum | cut -c1-40)"
if [ ! -f "$BUILD/res.zip" ] || [ "$(cat "$BUILD/res.stamp" 2>/dev/null)" != "$RES_STAMP" ]; then
  log "aapt2 compile"
  rm -f "$BUILD/res.zip"
  "$AAPT2" compile --dir "$HERE/res" -o "$BUILD/res.zip"
  echo "$RES_STAMP" > "$BUILD/res.stamp"
fi

# 2. Java -> dex (re-compiled only when sources changed)
SRC_STAMP="$( (cd "$HERE" && find src -name '*.java' -print0 | sort -z | xargs -0 sha1sum; echo "$BT_VER $TARGET_SDK $MIN_SDK") | sha1sum | cut -c1-40)"
if [ ! -f "$BUILD/dex/classes.dex" ] || [ "$(cat "$BUILD/dex.stamp" 2>/dev/null)" != "$SRC_STAMP" ]; then
  log "javac (against android-$TARGET_SDK android.jar)"
  rm -rf "$BUILD/classes" "$BUILD/dex"; mkdir -p "$BUILD/classes" "$BUILD/dex"
  find "$HERE/src" -name '*.java' > "$BUILD/sources.txt"
  jrun javac -J-Xmx512m -encoding UTF-8 -source 8 -target 8 -Xlint:all,-options -Werror \
    -bootclasspath "$ANDROID_JAR" -classpath "$ANDROID_JAR" \
    -d "$BUILD/classes" @"$BUILD/sources.txt" || die "javac failed"
  log "d8 (min-api $MIN_SDK)"
  find "$BUILD/classes" -name '*.class' > "$BUILD/classes.txt"
  jrun "${D8[@]}" --release --min-api "$MIN_SDK" --lib "$ANDROID_JAR" \
    --output "$BUILD/dex" @"$BUILD/classes.txt" || die "d8 failed"
  [ -f "$BUILD/dex/classes.dex" ] || die "d8 produced no classes.dex"
  echo "$SRC_STAMP" > "$BUILD/dex.stamp"
fi

# 3. Game -> assets/index.html, then link manifest + resources + assets
cp -f "$IN_HTML" "$BUILD/assets/index.html"
log "aapt2 link"
"$AAPT2" link -o "$BUILD/apk/unaligned.apk" -I "$ANDROID_JAR" \
  --manifest "$HERE/AndroidManifest.xml" \
  --min-sdk-version "$MIN_SDK" --target-sdk-version "$TARGET_SDK" \
  --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" --replace-version \
  -A "$BUILD/assets" "$BUILD/res.zip"

# 4. Add classes.dex
(cd "$BUILD/dex" && zip -q -X "$BUILD/apk/unaligned.apk" classes.dex)

# 5. Align (before signing!), then sign v1+v2+v3
log "zipalign -p 4"
"$ZIPALIGN" -f -p 4 "$BUILD/apk/unaligned.apk" "$BUILD/apk/aligned.apk"
log "apksigner sign (v1+v2+v3)"
mkdir -p "$(dirname "$OUT_APK")"
rm -f "$OUT_APK" "$OUT_APK.idsig"
jrun "${APKSIGNER[@]}" sign --ks "$KEYSTORE" --ks-key-alias "$KEY_ALIAS" \
  --ks-pass "pass:$KEY_PASS" --key-pass "pass:$KEY_PASS" \
  --min-sdk-version "$MIN_SDK" \
  --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true \
  --v4-signing-enabled false \
  --out "$OUT_APK" "$BUILD/apk/aligned.apk" || die "apksigner sign failed"

# ------------------------------------------------------------------ verify --
log "Verifying"
"$ZIPALIGN" -c -p 4 "$OUT_APK" || die "zipalign check failed"
echo "zipalign -c -p 4: OK"
VERIFY="$(jrun "${APKSIGNER[@]}" verify --verbose --print-certs "$OUT_APK")" || { echo "$VERIFY"; die "apksigner verify failed"; }
printf '%s\n' "$VERIFY" | grep -E "^(Verifies|Verified using v[23] scheme|Signer #1 certificate (DN|SHA-256))" || true
for v in 2 3; do
  printf '%s\n' "$VERIFY" | grep -q "^Verified using v$v scheme.*: true" || die "APK is not signed with scheme v$v"
done
# Android >= 7 (our minSdk) ignores v1, so apksigner only checks the JAR signature
# when asked to verify for an older platform level:
jrun "${APKSIGNER[@]}" verify --verbose --min-sdk-version 18 "$OUT_APK" | grep -q "^Verified using v1 scheme.*: true" \
  || die "APK is not signed with scheme v1"
echo "Verified using v1 scheme (JAR signing, checked with --min-sdk-version 18): true"
unzip -p "$OUT_APK" assets/index.html | cmp -s - "$IN_HTML" || die "assets/index.html differs from $IN_HTML"
unzip -l "$OUT_APK" classes.dex >/dev/null || die "classes.dex missing"
echo "assets/index.html is byte-identical to $(basename "$IN_HTML") ($(stat -c %s "$IN_HTML") bytes)"
BADGING="$("$AAPT2" dump badging "$OUT_APK")"
printf '%s\n' "$BADGING" | grep -E "^(package|minSdkVersion|targetSdkVersion|application-label:|application-icon-640|launchable-activity|uses-permission)" || true
printf '%s\n' "$BADGING" | grep -q "^package: name='$APP_ID'" || die "unexpected package name"
printf '%s\n' "$BADGING" | grep -q "^launchable-activity:" || die "no launchable activity"

log "OK: $OUT_APK ($(du -h "$OUT_APK" | cut -f1))"
