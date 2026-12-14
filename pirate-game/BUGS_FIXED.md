# Bugs fixed — round 2

Every item here is a real defect that was found and fixed. The list was not padded to hit a target.
Each entry says what went wrong for the player and what changed.

## Sound

1. **Music cut in and out whenever the game was busy.** Notes were scheduled only 0.18 s ahead, so any
   main-thread stall (loading an island, compiling a shader, saving) made notes start late or get skipped.
   Now notes are scheduled 0.6 s ahead on desktop and 1.2 s on phones, and the scheduler catches up after long stalls.
2. **Music flipped back and forth at the edge of the port, storms and dusk.** The music choice used a single
   threshold for each mood. It now uses hysteresis plus a short "wanted for N seconds" delay before switching.
3. **Phones used an interactive-latency audio context.** That makes the audio thread starve more easily.
   Phones now use the `playback` latency hint and a shorter reverb.

## Smoothness and stutter

4. **Auto quality oscillated.** Every 4 s it stepped quality up or down, and each step rebuilt post-processing and
   switched shadows on or off. That recompiles every shader, causing multi-second freezes that also cut the sound.
   The new system:
   - uses dynamic resolution as the fast control;
   - steps a preset down only rarely;
   - never switches shadows or post-processing automatically;
   - ignores hitch frames.
5. **Digging up a treasure froze the game.** Each reveal added a new point light to the scene, which recompiles
   every outdoor shader. One glow light is now reused.
6. **Opening a chest inside caves and temples froze the game the same way.** A spare light is now created with the interior.
7. **50–190 ms hitch each time an island came into view.** Islands were decorated lazily while sailing.
   All islands are now built behind the loading bar.
8. **About 100 ms hitch when sailing up to an island with animals.** Animal colonies were spawned lazily.
   They are now built during loading.
9. **First-sight hitches.** A shader compiled the first time each kind of object appeared.
   All materials are now precompiled during loading, for the render target the frame actually uses.
10. **Sunken treasure chests were drawn from 1.5 km away, through the sea.** Each one also cast a shadow from underwater.
    They are now drawn only within 150 m, with no shadow.
11. **Colour-grading effects were lost after changing the quality setting.** These are the letterbox, tint and flash.
    The new post-processing chain now inherits them.
12. **Changing quality leaked GPU memory.** The old bloom and FXAA passes were never disposed. They are now.
13. **The town was built with the default "medium" density.** The saved quality setting was applied only after the
    world was built. It is now applied first.

## Graphics

14. **Shadows shimmered and crawled while walking or sailing.** The shadow box is now snapped to whole shadow-map texels.
