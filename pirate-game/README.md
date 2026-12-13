# گنج‌های دریای طوفانی — Stormy Sea Treasures

A cartoon 3D pirate adventure in Persian (right-to-left). It is built with Three.js and bundled into **one offline HTML file**. A small native wrapper turns that file into an Android APK.

## Build

```bash
npm install                 # three, esbuild, vazirmatn (font is inlined)
node build.mjs              # -> dist/pirate-treasure.html (minified, fully offline)
node build.mjs --dev        # unminified, for debugging
android/build-apk.sh        # -> dist/stormy-sea-treasures.apk (signed, v1+v2+v3)
```

The APK script uses neither Gradle nor Android Studio.
- **Pipeline:** `aapt2 → javac → d8 → zipalign → apksigner`.
- **Needs:** a JDK, `curl`, `unzip` and `zip`.
- **SDK:** the pinned build-tools and the `android.jar` platform are downloaded once from dl.google.com into `android/.sdk/`, with their SHA-1 checked.
- **Signing key:** the release key is created on the first build at `android/keystore/release.jks`.
  - The key is git-ignored. **Back it up:** every update of the installed app must be signed with the same key.

## Android wrapper (`android/src/.../MainActivity.java`)

- **Loading:** a WebView serves the game from the APK's assets at `https://appassets.androidplatform.net/assets/index.html`. The origin is stable, so `localStorage` persists.
- **Screen:** fullscreen and immersive (system bars hidden), `sensorLandscape`, and the screen is kept awake.
- **Back button:** calls `window.onAndroidBack()`. This closes the open dialog or map, goes one step back in menus, or opens the pause menu. It works with the predictive back gesture on Android 13 and later.
- **Saves:**
  - every save is mirrored into `SharedPreferences` through `window.AndroidBridge.saveData/loadData`, so progress also survives a cleared WebView cache;
  - the game autosaves on `onPause`.
- **Photos:** photo-mode pictures go to the gallery (`Pictures/StormySea`) through `AndroidBridge.savePhoto`.
- **Other:** vibration goes through `AndroidBridge.vibrate`. The app requests no internet permission.

## Tests (headless Chromium + SwiftShader)

```bash
node tests/e2e.mjs [--shots]            # end-to-end: real CDP multitouch input, ~50 checks
node tests/play.mjs tests/scen/showcase.mjs   # curated screenshots -> tests/out/
node tests/play.mjs tests/scen/islands.mjs    # island tour (ONLY=jungle,temple ...)
node tests/play.mjs tests/scen/interiors.mjs  # every enterable interior and cave
```

The e2e run covers these areas:

- **Start and touch controls:** the title screen and new-game flow by touch; the joystick and multitouch; every foot, ship and interior button.
- **HUD and menus:** the HUD buttons and the Android back button.
- **Moving around:** entering and leaving buildings; boarding a ship; sailing and steering; disembarking; swimming and diving.
- **Activities:** cannon combat; fishing to a catch; digging up treasure; the sword duel.
- **Saving:** save and load, and persistence across a page reload.

## Source map

| Folder | Contents |
| --- | --- |
| `src/env` | sky (day/night, aurora, rainbow), shader ocean, weather |
| `src/fx` | particles, wake, post-processing (bloom, grading) |
| `src/models` | ships, characters, animals, buildings, nature, props |
| `src/world` | island data, terrain, port towns, landmarks, interiors, caves |
| `src/game` | game hub, player, ship physics, camera, colliders, and the systems: combat, bosses, treasure, fishing, quests, progress, crew, pets, NPCs, photo |
| `src/ui` | HUD, touch controls, menus, map, dialogs |
