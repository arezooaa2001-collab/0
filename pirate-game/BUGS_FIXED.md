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

## Saving and loading

15. **Loading a save during the rowboat trip teleported you into the sea afterwards.** The trip kept running and,
    when it finished, moved the player to the old landing spot. This is reachable on Android: Back → pause → load.
    In-progress sequences are now cancelled when a game is loaded or started.
16. **Loading a save during a treasure reveal or a dig paid that treasure into the loaded save.** The dig and
    reveal animations kept running after the load. Example: +64 gold, plus the dig site marked as done. Same fix.

## Hardening (found by the new monkey test; not reachable from the current UI)

- Leaving an interior entered through a door without a height put the player at a NaN position, so they vanished
  for good. The door height now falls back to the ground height.
17. **A save whose story data lacked its flags crashed the load.** "Cannot read properties of undefined (reading
    'gateOpen')". Save migration now fills in every nested record.
18. **Gold stored as text stayed text after loading.** Adding gold then joined strings instead of adding numbers
    ("120" + 50 → "12050"). Every numeric field is now coerced back to a number.
19. **A save naming a ship type the game doesn't know became unreadable.** It showed as "slot empty" and all
    progress was lost. Unknown ship types are now dropped and the player gets their sloop back.
20. **A save with a missing or invalid position put the player in the sea at the world's origin.** The player is
    now put back at the port. A non-numeric hour or an unknown weather name is also reset to a valid value.

## Screen layout

21. **On small landscape phones (568–760 px wide, for example 640×360) the title-screen buttons ran off the left
    edge.** Up to 108 px was cut off, so "تنظیمات" (settings) showed as "تنظ". The logo and the buttons now share
    the width at those sizes.

## Story and battles across a load or a new game

22. **Loading a save during a chapter-intro cutscene left the cutscene bars on.** The intro can be interrupted with
    the Android back button and the pause menu. The bars hide the HUD and every touch control, so the player was
    left without controls. Loading and starting a new game now end any cutscene.
23. **A chapter intro scheduled by the previous game could play inside the newly loaded game.** For example, a
    chapter finished and a save was loaded within 3.5 seconds. The intro then showed the wrong chapter card and
    pointed the camera at the wrong objective. Pending intros are now cancelled on load and on a new game. An intro
    also waits while a menu or a conversation is open.
24. **Loading a save during the shipwreck animation broke shipwrecks for the rest of the session.** The sinking
    flag stayed set, so the next time the ship's hull reached zero nothing happened. The battle state, cannonballs
    in flight, boarding pirates and enemy ships are now cleared on load.
25. **Starting a new game after a story boss had appeared meant that boss never appeared in the new game.** Captain
    Redbeard, the ghost ship and the octopus were affected, and the story could not continue. The same happened when
    a save was loaded during the octopus fight. The "boss already spawned" flag is now reset; the boss appears again
    when the player sails back to it.

## Shops

26. **With a full cargo hold, cannon ammunition could not be bought at the market.** Ammo takes no cargo space,
    but the buy button stayed disabled and the quantity was stuck at 1. Ammo is now limited only by gold.
27. **Treasure found with a full cargo hold was thrown away for good.** Affected finds were crowns, goblets, statues
    and the temple altar's ancient map. The treasure banner still listed them, and one-time chests stay opened, so a
    museum piece could be lost forever and the museum could never be completed. Museum-grade finds are now always
    kept, even past the hold's limit. The banner lists only what was actually received.

## Pets

28. **The monkey pet could never be obtained.** The pets page only said "find him on monkey island". Befriending the
    monkey king gave a map piece but no monkey, and the page had no button for the monkey at any point. Once the
    monkey king is your friend, the monkey can now be chosen.
29. **Switching back to a pet you had already bought cost its full price again.** Pets you buy are now remembered,
    and switching between them is free. Saves from older versions keep their current pet.

## Achievements

30. **The "Diver" achievement ("find a treasure under water") unlocked when opening a chest in a cave or the temple
    altar.** The game counted any opened chest and never counted dives. It now unlocks only for underwater chests.

## Side quests

31. **After closing and reopening the game, or loading a save, three side quests could never be finished.** "Lost
    cat", "Rescue the sailor" and "Timed treasure" were affected. The quest stayed active, but the cat, the stranded
    sailor and the marked treasure spot were gone. They are now rebuilt after loading. The timed treasure gets a new
    spot and a fresh 6 minutes.
32. **Loading a save made during the boat race left the race active with no rings, so it was stuck forever.** A race
    in progress is now dropped on load, and Kian offers it again.
33. **After starting a new game, the previous game's lost cat, stranded sailor and timed treasure spot stayed in the
    world.** Picking up the old cat caused an error ("Cannot set properties of undefined"). They are now cleared
    when a new game starts or a save is loaded.
34. **Chapter 2 ("the three-piece map"): after closing and reopening the game, the map-piece dig spot on Turtle
    Island was gone.** The compass then sent the player after a random floating bottle somewhere at sea. The spot is
    now restored after loading. In a new game, the old game's spot (and its ✕ on the map) no longer carries over.

## Interiors

35. **Loading an older save kept the interiors' progress from the current session.** The temple door stayed open
    without solving its puzzle, the statues stayed turned, and the museum kept showing pieces the loaded save had
    never donated. The museum display was also rechecked every frame because its count never matched. Interiors
    are now rebuilt from the save after a load or a new game, and the old ones' geometry is freed.

## Daily reward

36. **The daily-reward popup came up at the wrong time.** One minute into a new game it opened even when the reward
    had already been claimed from the pause menu, and it could open over the intro cutscene. After "new game" then
    "continue", the abandoned new game's timer still opened the popup inside the loaded game. Each of these pauses
    the game unexpectedly. The popup now opens only while the reward is still unclaimed, waits for a cutscene,
    menu, dialog, map or ride to finish, and a timer from an earlier game never fires into the current one.

## New regions

37. **Loading a save (or starting a new game) during a ride on the Ferris wheel, the carousel or the giant tree's
    zipline left the game half-locked.** The ride's lock was never released. The player could no longer get off
    the ship, enter any building or shop, start another ride or use the spyglass and fireworks on the ship, and the
    next story chapter never began. The ride itself stayed "in use" for the rest of the session. A load or new
    game now ends any ride without a reward and releases every lock, and a lock can no longer drop below zero.

## Fun features

38. **Raising the spyglass on deck left the ship sailing at full speed with nobody at the helm.** It ran straight on
    while you looked around, into rocks or an island. The sails are now reefed while you look, so the ship coasts
    to a stop. When you lower the glass, the sails go back to how they were.
39. **The Android Back button (and Esc) opened the pause menu during a ride or a cutscene, which kept playing
    behind the menu.** Back now skips a skippable cutscene or ride, the same as its skip button. Only a cutscene
    that cannot be skipped still opens the pause menu.

## People, merchants and their side quests

40. **Cannon shot bought from a passing merchant ship, or given by Zhaleh for her silk, went into the cargo hold.**
    The cannons only fire from the ammo racks, so the shot could never be used. With an almost full hold, the silk
    favour took the silk and gave nothing. Shot now goes to the racks and takes no cargo space, as at the market.
    Shot stuck in the hold of an older save is moved to the racks.
41. **Loading a save in the middle of a conversation carried the conversation into the loaded game.** The menu can
    be opened during a conversation. Finishing Zhaleh's thank-you there paid 260 gold without the silk. A merchant's
    shop kept selling to a hero who was now standing in town. Loading or starting a game now closes the dialog.
42. **A merchant's treasure tip (the "hot news ❌") disappeared after restarting the app, and showed up again in a
    new game.** The "already told you today" flag was saved, so that captain gave no new tip that day. Tips are now
    saved with the game and cleared in a new one.
43. **A merchant's tip could give away the secret storm-crown island in chapter 1, by name, on the map.** In the
    probe, 4 of 196 tips landed there. Tips now skip islands that are not revealed yet.
44. **Taraneh's timed treasure could still be dug up for the full reward after time ran out.** The quest failed but
    the X stayed. The spot is now removed when the timer ends.
45. **Red X marks were left on the sand for good.** This happened when Taraneh's timed spot or the Turtle Island
    map-piece spot was removed (by a load, a new game or a retry). The mark now goes with the spot.
46. **Bahar's bottle-poem quest showed 3/3 in the quest log before it was taken, then fell to 0/3 on accepting it.**
    It counted every bottle ever opened. It now counts only from when the quest is taken.
47. **Treasure notes found in floating bottles had the same three problems as the merchants' tips.** The marked
    spot was lost after a restart, carried into a new game, and could be on the secret island in chapter 1. In the
    probe, 5 of 150 notes pointed there. Fixed the same way.
48. **Only one quest countdown could run at a time.** Taking Raha's treasure race during Taraneh's timed treasure (or
    the delivery job) silently erased the first countdown. That quest then never ran out: its treasure could be dug
    up at any time. Several countdowns now run side by side; the HUD shows the most urgent and how many are running.

## Smoothness (round 3)

49. **Changing the graphics quality in the middle of a game caused short freezes for a while afterwards.** Going to a
    quality that turns post-processing or shadows on or off needs every shader rebuilt. They were rebuilt one by one,
    the first time each thing came into view. In the probe, 30 stutters were spread over the next islands visited.
    All of them are now rebuilt at once, right after the change, behind the settings menu.

### Hardening (not counted above)

- Photo mode now always ends when its panel is left with "back", and the photo key does nothing over a menu or
  during a cutscene. Before, pressing it there could leave the free photo camera on under the pause menu. This
  needs a keyboard (desktop, or a phone or Chromebook with a keyboard), so it is not counted as a fixed bug.

## Found while adding the second fun pack

50. **The music could go silent after a stall that came right as the mood changed.** A new music track that fell
    behind before its first note skipped its section start, so it had no phrase yet, and every following step threw
    ("Cannot read properties of undefined (reading 'c')"). It showed up after sleeping by a campfire (a save and a
    mood change in the same frame). A track now picks its phrase on the first step it plays.

## Found during the animation pass

51. **Townsfolk who had strolled more than 220 m from their home spot walked on the spot forever.** They were no
    longer updated, so when the camera came near them they marched in place without moving. They now walk normally.
