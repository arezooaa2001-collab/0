#!/bin/bash
# Makes the virtual phone the AR tests run on: a Pixel 6 with Android 14 (API 34).
# Needs the Android SDK (it comes with Android Studio); ANDROID_HOME points at it.
set -e
SDK="${ANDROID_HOME:-$HOME/Android/Sdk}"
IMAGE="system-images;android-34;default;x86_64"
"$SDK/cmdline-tools/latest/bin/sdkmanager" "emulator" "platform-tools" "$IMAGE"
echo no | "$SDK/cmdline-tools/latest/bin/avdmanager" create avd -n yadnegar-test -k "$IMAGE" -d pixel_6 --force
echo "Made the virtual phone 'yadnegar-test'."
