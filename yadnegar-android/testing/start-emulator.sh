#!/bin/bash
# Starts the virtual phone.
#   ./start-emulator.sh                  back camera: the emulator's virtual 3D living room
#   ./start-emulator.sh --hand           both cameras: a real hand coming into the picture
#                                        (testing/media/hand.mp4, made by make-hand-video.py)
#   ./start-emulator.sh --hand-still     both cameras: the same hand held still in the middle
#                                        (testing/media/hand.png; for a slow emulator, where finding
#                                        the hand in one picture takes longer than the hand stays put)
#   ./start-emulator.sh --no-window      without a window, as on a server
# gRPC is always on (port 8554): drive.py turns the virtual phone through it, so the camera
# picture and the motion sensors move together like a phone in a hand.
SDK="${ANDROID_HOME:-$HOME/Android/Sdk}"
HERE="$(cd "$(dirname "$0")" && pwd)"
BACK=virtualscene
FRONT=emulated
EXTRA=()
for a in "$@"; do
  case "$a" in
    --hand)
      [ -f "$HERE/media/hand.mp4" ] || python3 "$HERE/make-hand-video.py" || exit 1
      BACK="videofile:$HERE/media/hand.mp4"
      FRONT="videofile:$HERE/media/hand.mp4" ;;
    --hand-still)
      [ -f "$HERE/media/hand.png" ] || python3 "$HERE/make-hand-video.py" || exit 1
      BACK="imagefile:$HERE/media/hand.png"
      FRONT="imagefile:$HERE/media/hand.png" ;;
    --no-window) EXTRA+=(-no-window -no-audio) ;;
  esac
done
# Without hardware acceleration (no KVM, e.g. inside a cloud container) the emulator still
# runs, very slowly: then add -accel off and set ANDROID_I_WANT_MY_TCG=yes.
exec "$SDK/emulator/emulator" -avd yadnegar-test -no-boot-anim -no-snapshot -grpc 8554 \
  -camera-back "$BACK" -camera-front "$FRONT" -memory 3072 "${EXTRA[@]}"
