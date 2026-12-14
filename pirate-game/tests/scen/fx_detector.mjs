import { start, tap, clean } from './fx_common.mjs';
export default async ({ ev, shot, sim }) => {
  await start(ev, sim);
  const info = await ev(() => { const g = __game; g.state.inv.detector = 1; const d = g.sys.fun.detector; const by = {}; for (const s of d.spots) by[s.island] = (by[s.island] || 0) + 1; return { n: d.spots.length, by }; });
  console.log('spots', JSON.stringify(info));
  // 18 m from a buried spot on Palm island, facing it
  await ev(() => { const g = __game; const d = g.sys.fun.detector; const s = d.spots.find((x) => x.island === 'palm') || d.spots[0]; window.__spot = s;
    let x = s.x + 18, z = s.z; for (let a = 0; a < 6.28; a += 0.4) { const tx = s.x + Math.sin(a) * 18, tz = s.z + Math.cos(a) * 18; const h = g.terrain.heightAt(tx, tz); if (h > 0.8) { x = tx; z = tz; break; } }
    const h = Math.atan2(s.x - x, s.z - z); g.player.setPos(x, g.terrain.heightAt(x, z), z, h); g.cameraCtl.snapBehind(h, 0.3); });
  await sim(0.6);
  console.log('btn', JSON.stringify(await ev(() => { const g = __game; return { det: !g.touch.els.detector?.classList.contains('hidden') }; })));
  await tap(ev, 'detector'); await sim(1);
  console.log('far', JSON.stringify(await ev(() => { const g = __game; const d = g.sys.fun.detector; return { on: d.on, str: +d.str.toFixed(2), dist: +d.dist.toFixed(1), pill: g.sys.fun.pill.textContent }; })));
  await clean(ev); await shot('fx-det-0-far');
  // walk to it
  await ev(() => { const g = __game; const s = window.__spot; g.player.setPos(s.x + 0.6, g.terrain.heightAt(s.x + 0.6, s.z), s.z, -Math.PI / 2); });
  await sim(1);
  console.log('here', JSON.stringify(await ev(() => { const g = __game; const d = g.sys.fun.detector; return { str: +d.str.toFixed(2), dist: +d.dist.toFixed(1), pill: g.sys.fun.pill.textContent, cls: g.sys.fun.pill.className, glow: g.touch.els.dig?.classList.contains('glow') }; })));
  await ev(() => { const c = __game.cameraCtl; c.zoom = 0.6; c.yaw += 1.2; c.pitch = 0.2; });
  await sim(0.4); await clean(ev); await shot('fx-det-1-here');
  await tap(ev, 'dig'); await sim(3.6); await clean(ev); await shot('fx-det-2a-chest'); await sim(2.5);
  console.log('dug', JSON.stringify(await ev(() => { const g = __game; return { found: g.state.fun.detFound, ach: Object.keys(g.state.ach), done: !!g.state.digSites[window.__spot.id], inv: Object.entries(g.state.inv).filter(([k]) => ['oldCoin', 'brassKey', 'silverRing', 'medal', 'tinBoat', 'pocketWatch'].includes(k)) }; })));
  await clean(ev); await shot('fx-det-2-dug');
  await tap(ev, 'detector'); await sim(0.3);
  console.log('off', JSON.stringify(await ev(() => { const g = __game; return { on: g.sys.fun.detector.on, pill: g.sys.fun.pill.className }; })));
};
