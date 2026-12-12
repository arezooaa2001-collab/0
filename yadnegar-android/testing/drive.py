#!/usr/bin/env python3
"""
Moves the virtual phone for the tests, like a hand would: it turns (and shifts) in the emulator's
virtual room, so the camera picture AND the phone's motion sensors change together.

A test running on the virtual phone asks for a move by writing a log line
    YadnegarDrive: turn <n> <x> <y> <z>     (degrees: the phone's rotation in the room)
    YadnegarDrive: move <n> <x> <y> <z>     (metres: the phone's position in the room)
and waits until the phone's property debug.yadnegar.drive says <n> (done).

The emulator must be started with gRPC on (start-emulator.sh does that: -grpc 8554).
Needs Python 3 with:  pip install grpcio grpcio-tools
"""
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
GEN = os.path.join(HERE, "media", "grpc")
SDK = os.environ.get("ANDROID_HOME", os.path.expanduser("~/Android/Sdk"))
ADB = os.path.join(SDK, "platform-tools", "adb")
PORT = os.environ.get("EMULATOR_GRPC_PORT", "8554")


def stubs():
    """The emulator's gRPC API, generated once from the proto file that comes with it."""
    if not os.path.exists(os.path.join(GEN, "emulator_controller_pb2_grpc.py")):
        import importlib.resources
        from grpc_tools import protoc
        os.makedirs(GEN, exist_ok=True)
        proto_dir = os.path.join(SDK, "emulator", "lib")
        # protobuf's own files (google/protobuf/empty.proto, ...) come with grpc_tools
        well_known = str(importlib.resources.files("grpc_tools") / "_proto")
        failed = protoc.main(["protoc", "-I" + proto_dir, "-I" + well_known, "--python_out=" + GEN,
                              "--grpc_python_out=" + GEN, os.path.join(proto_dir, "emulator_controller.proto")])
        if failed:
            sys.exit("could not make the emulator's gRPC stubs from " + proto_dir)
    sys.path.insert(0, GEN)
    import emulator_controller_pb2 as pb
    import emulator_controller_pb2_grpc as rpc
    return pb, rpc


def main() -> None:
    import grpc
    pb, rpc = stubs()
    phone = rpc.EmulatorControllerStub(grpc.insecure_channel("localhost:" + PORT))

    def put(kind, x, y, z):
        v = pb.PhysicalModelValue(target=kind, value=pb.ParameterValue(data=[x, y, z]))
        phone.setPhysicalModel(v)

    def done(n):
        subprocess.run([ADB, "shell", "setprop", "debug.yadnegar.drive", str(n)], check=False)

    # start upright in the middle of the room, and tell the tests a driver is here
    put(pb.PhysicalModelValue.ROTATION, 0.0, 0.0, 0.0)
    put(pb.PhysicalModelValue.POSITION, 0.0, 0.0, 0.0)
    done(0)
    subprocess.run([ADB, "logcat", "-c"], check=False)
    log = subprocess.Popen([ADB, "logcat", "-v", "brief", "-s", "YadnegarDrive:I"],
                           stdout=subprocess.PIPE, text=True)
    print("driving the virtual phone (ctrl-c to stop)", flush=True)
    for line in log.stdout:
        words = line.split(":", 1)[-1].split()
        if len(words) != 5 or words[0] not in ("turn", "move"):
            continue
        n = words[1]
        x, y, z = (float(w) for w in words[2:])
        kind = pb.PhysicalModelValue.ROTATION if words[0] == "turn" else pb.PhysicalModelValue.POSITION
        put(kind, x, y, z)
        done(n)
        print(words[0], n, x, y, z, flush=True)


if __name__ == "__main__":
    main()
