#!/bin/bash
# Installs the app and its tests on the running virtual phone, then runs AR tests one by one.
#   ./run-ar-tests.sh                        the AR and hand tests
#   ./run-ar-tests.sh ArMathTest             one test class
#   ./run-ar-tests.sh "ArDoodleTest#arFrontCamera_drawsMirrored3dSelfie"   one test
# Options (before the test names):
#   --hand     the phone was started with --hand or --hand-still: also run the tests with a real hand
#              in the camera
#   --drive    turn the virtual phone for real during the tests (starts drive.py)
#   --record   film the phone's screen during every test (testing/results/films/<test>.mp4), one
#              picture a second. Each picture costs the phone work: on a very slow emulator
#              (no hardware acceleration) leave it out, or the tests may run out of time.
# Results and logs go to testing/results/, the tests' pictures to testing/results/shots.
cd "$(dirname "$0")/.."
SDK="${ANDROID_HOME:-$HOME/Android/Sdk}"
A="$SDK/platform-tools/adb"
OUT=testing/results
mkdir -p $OUT
ARGS=()
RECORD=0
DRIVER=""
while [[ "$1" == --* ]]; do
  case "$1" in
    --hand) ARGS+=(-e handCamera true) ;;
    --drive) ARGS+=(-e drive true); DRIVER=1 ;;
    --record) RECORD=1 ;;
  esac
  shift
done
TESTS=("$@")
[ ${#TESTS[@]} -eq 0 ] && TESTS=(ArMathTest HandTest ArDoodleTest)

./gradlew -q assembleDebug assembleDebugAndroidTest || exit 1
$A wait-for-device
$A shell settings put secure immersive_mode_confirmations confirmed
$A shell svc power stayon true
$A shell rm -rf /sdcard/Android/data/com.yadnegar.notes/files/shots3d
$A install -r app/build/outputs/apk/debug/app-debug.apk | tail -1
$A install -r app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk | tail -1
if [ -n "$DRIVER" ]; then
  python3 testing/drive.py > $OUT/drive.log 2>&1 &
  DRIVER=$!
  sleep 3
fi

for t in "${TESTS[@]}"; do
  $A shell am force-stop com.yadnegar.notes
  if [ $RECORD = 1 ]; then
    frames=$OUT/films/.frames; rm -rf $frames; mkdir -p $frames
    ( i=0; while true; do $A exec-out screencap -p > "$frames/f_$(printf %05d $i).png" 2>/dev/null; i=$((i+1)); sleep 1; done ) &
    REC=$!
  fi
  $A logcat -c
  $A shell am instrument -w "${ARGS[@]}" -e class "com.yadnegar.notes.$t" \
    com.yadnegar.notes.test/androidx.test.runner.AndroidJUnitRunner > "$OUT/$t.txt" 2>&1
  echo "== $t: $(grep -E '^OK|^Tests run|FAILURES|Process crashed|INSTRUMENTATION_FAILED' "$OUT/$t.txt" | tr '\n' ' ')"
  $A logcat -d -v time > "$OUT/$t.log"
  if [ $RECORD = 1 ]; then
    kill $REC; wait $REC 2>/dev/null
    find $frames -size 0 -delete
    ffmpeg -y -loglevel error -framerate 2 -pattern_type glob -i "$frames/f_*.png" \
      -vf "scale=540:-2,format=yuv420p" -c:v libx264 -crf 28 "$OUT/films/${t//#/_}.mp4" && rm -rf $frames
  fi
done
[ -n "$DRIVER" ] && kill $DRIVER
$A pull /sdcard/Android/data/com.yadnegar.notes/files/shots3d "$OUT/shots" > /dev/null 2>&1
echo "Results: $OUT"
