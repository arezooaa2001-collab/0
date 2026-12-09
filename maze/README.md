# هزارتوی تاریک (Dark Maze)

A third-person 3D maze shooter that runs in the browser (Three.js, no build step).

- You wake up in a dark, torch-lit labyrinth. Behind you is a table with a note: walk up to it and press **E** (or tap the button) and the explorer picks it up and reads it. The note is the game guide.
- Pick up the light blaster from the crate in front of you, then clear the friendly, toy-like creatures in each level. When they are all gone the exit gate opens.
- Floors: every level has rooms up the stairs on top of the floor you start on: levels 1–5 have one, 6–10 two, 11–20 four, 21–50 seven, 51–150 nine, 151–250 eleven and 251–400 sixteen (so 2 to 17 floors in all). You always start on the first floor. The stairs carry a glowing sign and are marked on the minimap from the start. Clearing a floor opens a staircase to the next; every floor is a different maze with its own environment, creatures and size, and upper floors add paired teleport pads. The exit gate (and any boss) is on the last floor. Progress is checkpointed per floor, and a knock-out restarts only the current floor.
- Computers: two desks in the starting hall of every floor. The first shows live pictures from hidden security cameras around the maze (starting hall, the stairs or gate, and the longest corridors) plus a live map of the whole maze with you, creatures, chests and the exit marked. The second controls an invisible flying camera: drag to move it up, down, left and right, switch to drag-to-turn, and fly forward and back with the buttons, a pinch, the mouse wheel or W A S D / Q E.
- 400 levels across 16 environments (stone dungeon, ice cave, jungle temple, sand tunnels, crystal cavern, old mine, mushroom grove, coral palace, iron factory, volcanic pass, ancient library, autumn garden, hedge maze, candy castle, golden temple, star station), each pass with new colours, layouts and creature mixes. Every 10th level has a crowned boss.
- Six weapons that unlock as you progress: light blaster, spread gun (level 3), rapid laser (level 6), a bubble launcher with splash damage (level 10), chain lightning that jumps between up to four creatures (level 15) and a boomerang disc that cuts through creatures and flies back to you (level 22). Switch with 1–6, the mouse wheel or the weapon button.
- Super power: hits and defeats fill a meter; when it is full press **F** (or the «ویژه» button). Pick one in the workshop: light nova (blast around you that clears enemy orbs), time freeze (creatures freeze and take 50% more damage) or star rain (stars fall on nearby creatures).
- Bosses: crowned bosses fire slow rings of orbs to weave through, leap and send a ground shockwave you dodge with a dash, call two or three helpers at 70% and 35% health, and get energized below half health.
- Golden creatures hide on some floors from level 2. They run away and escape after 30 seconds; catch one for a pile of coins, a power-up and super charge.
- From level 3 one floor hides a golden key and a locked legendary vault chest; find the key to open it for big coins, two power-ups and a full super meter.
- Missions: three side goals per level (combo, critical hits, chests, coins, using the super, the golden creature, the vault, kills with a set weapon), shown on screen and in the pause menu, paid in coins once.
- 24 achievements with coin rewards, a daily lucky wheel (coins, a full super or a shield to start the next level) and a survival arena: endless waves in a random environment, stronger each wave, a boss every fifth wave, health back between waves and a best-wave record.
- Dodge dash with a moment of invulnerability (Q or the dash button), critical hits, floating damage numbers, kill combos and a slow-motion finish on bosses.
- Creatures drop coins and dead ends hide treasure chests. Spend coins in the workshop on upgrades (damage, fire rate, health, magazine, speed, dash, coin magnet, critical chance), outfits, and a helper drone that flies beside you and shoots.
- Power-ups: heart, double-power star, shield bubble, speed bolt and triple shot.
- Per-theme ambient particles (snow, embers, falling leaves, spores, bubbles…) and a 1–3 star rating for every level.
- Keyboard and mouse or touch controls (with vibration on phones). Progress is saved in the browser.

Run locally: `python3 -m http.server` in this folder and open `http://localhost:8000`.
Three.js loads from the jsDelivr CDN, with `vendor/three.min.js` (MIT) as an offline fallback.

## Offline builds

- `python3 build/bundle.py` writes `../dist/dark-maze.html`, the whole game in one file (Three.js, fonts and scripts inlined).
- `build/android/build_apk.sh` wraps that file in a full-screen WebView app and writes a signed `../dist/dark-maze.apk` (set `VERSION_CODE` / `VERSION_NAME` for updates; keep the same keystore so updates install over the old version).
