import { start, tap, clean } from './fx_common.mjs';
export default async ({ ev, shot, sim }) => {
  await start(ev, sim);
  console.log('lines', JSON.stringify(await ev(() => __game.sys.fun.zip.lines.map((L) => ({ id: L.id, L: L.L, s: [Math.round(L.sx), Math.round(L.hs), Math.round(L.sz)], e: [Math.round(L.ex), Math.round(L.he), Math.round(L.ez)], slope: +((L.ys - L.ye) / L.L).toFixed(2), tower: +L.tower.toFixed(1) })))));
  for (const id of ['jungle', 'monkey', 'volcano']) {
    const has = await ev((id) => { const g = __game; const L = g.sys.fun.zip.lines.find((q) => q.id === id); if (!L) return false; g.state.found[id] = 1;
      const k = L.tower > 0.6 ? 3.3 : 0.8; const x = L.sx - Math.sin(L.yaw) * k, z = L.sz - Math.cos(L.yaw) * k; g.player.setPos(x, L.tower > 0.6 ? g.terrain.heightAt(x, z) : L.deckY + 0.05, z, L.yaw); g.cameraCtl.snapBehind(L.yaw, 0.3); return true; }, id);
    if (!has) { console.log(id, 'no line'); continue; }
    await sim(1);
    console.log(id, 'at', JSON.stringify(await ev(() => { const g = __game; const it = g.world.nearestInteract?.(g.player.pos, g.mode) || null; return { st: g.player.state, y: +g.player.pos.y.toFixed(2), prompt: document.querySelector('.prompt:not(.hidden)')?.textContent || null }; })));
    await clean(ev); await shot(`fx-zip-${id}-0-deck`);
    await tap(ev, 'interact'); await sim(0.3);
    if (await ev(() => __game.sys.fun.zip.ride?.climb)) { await sim(0.6); await clean(ev); await shot(`fx-zip-${id}-0b-climb`); await sim(3); }
    console.log(id, 'ride', JSON.stringify(await ev(() => { const g = __game; return { mode: g.mode, tm: g.touch.mode }; })));
    await sim(2.5); await clean(ev); await shot(`fx-zip-${id}-1-ride`);
    if (id === 'monkey') {
      await ev(() => { const c = __game.cameraCtl; c.yaw += 1.6; c.pitch = 0.15; c.idle = -99; }); await sim(0.4); await clean(ev); await shot(`fx-zip-${id}-2-side`);
      await tap(ev, 'letgo'); await sim(0.3);
      console.log(id, 'letgo', JSON.stringify(await ev(() => { const g = __game; return { mode: g.mode, st: g.player.state, tm: g.touch.mode }; })));
      await sim(4);
    } else {
      let n = 0; while (n++ < 60 && (await ev(() => __game.mode)) === 'zip') await sim(1);
    }
    console.log(id, 'end', JSON.stringify(await ev(() => { const g = __game; return { mode: g.mode, st: g.player.state, pos: g.player.pos.toArray().map(Math.round), ach: Object.keys(g.state.ach) }; })));
    await clean(ev); await shot(`fx-zip-${id}-3-end`);
  }
};
