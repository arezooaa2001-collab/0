# صنعت‌شهر (Sanatshahr)

A 3D industrial-city worker game (three.js), in Persian.

## Ready-made files

- `dist/sanatshahr.html`: the whole game in one file. Works offline: open it in Chrome, Edge or Firefox (on a computer or a phone).
- `dist/sanatshahr.apk`: Android app (Android 7.0 and newer). Runs fully offline and needs no permissions.

## Run from source

Serve this folder with any static web server and open `index.html`. This version loads three.js and the font from a CDN.

## Rebuild

```sh
cd build && npm install && node build-single.mjs      # -> dist/sanatshahr.html
BUILD_TOOLS=~/Android/Sdk/build-tools/34.0.0 \
ANDROID_JAR=~/Android/Sdk/platforms/android-34/android.jar \
  ../android/build-apk.sh                               # -> dist/sanatshahr.apk
```

`build-apk.sh` needs a JDK and Android build-tools 34. It does not use Gradle. On first run it creates a signing key in `android/.keystore/` (git-ignored). Keep that key: an update signed with a different key will not install over the old app.
