# هزارتوی تاریک (Dark Maze)

A third-person 3D maze shooter that runs in the browser (Three.js, no build step).

- You wake up in a dark, torch-lit labyrinth. Behind you is a table with a note: walk up to it and press **E** (or tap the button) and the explorer picks it up and reads it. The note is the game guide.
- Pick up the light blaster from the crate in front of you, then clear the friendly, toy-like creatures in each level. When they are all gone the exit gate opens.
- 400 levels across 16 environments (stone dungeon, ice cave, jungle temple, sand tunnels, crystal cavern, old mine, mushroom grove, coral palace, iron factory, volcanic pass, ancient library, autumn garden, hedge maze, candy castle, golden temple, star station), each pass with new colours, layouts and creature mixes. Every 10th level has a crowned boss.
- Keyboard and mouse or touch controls. Progress is saved in the browser.

Run locally: `python3 -m http.server` in this folder and open `http://localhost:8000`.
Three.js loads from the jsDelivr CDN, with `vendor/three.min.js` (MIT) as an offline fallback.
