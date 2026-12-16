import { start, clean } from './fx_common.mjs';
// touch layout of the pack-2 buttons (every contextual button visible) on foot, on deck and in each new mode
const rects = (page) => page.evaluate(() => [...document.querySelectorAll('.abtn:not(.hidden)')].map((b) => { const r = b.getBoundingClientRect(); return [b.dataset.id, Math.round(r.left), Math.round(r.top), Math.round(r.width)]; }));
const overl = (R) => { const o = []; for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) { const a = R[i], b = R[j]; const dx = (a[1] + a[3] / 2) - (b[1] + b[3] / 2), dy = (a[2] + a[3] / 2) - (b[2] + b[3] / 2); if (Math.hypot(dx, dy) < (a[3] + b[3]) / 2 - 2) o.push(a[0] + '/' + b[0]); } return o; };
export default async ({ ev, shot, sim, wait, page }) => {
  await start(ev, sim);
  const vw = page.viewportSize().width; const report = async (name) => { await clean(ev); await shot(`fx2-lay-${vw}-${name}`); const r = await rects(page); console.log(name, JSON.stringify(r.map((x) => x[0])), 'overlaps', JSON.stringify(overl(r))); };
  await ev(() => { const g = __game; Object.assign(g.state.inv, { spyglass: 1, detector: 1, paraglider: 1, fireworks: 3 }); for (const k of ['own_spyglass', 'own_detector', 'own_paraglider', 'own_fireworks', 'campHint', 'campfire']) g.state.fun.tips[k] = 1; g.sky.hour = 21; g.state.world.day = 2; const palm = g.world.islandById('palm'); let l = null; for (let a = 0; a < 6.28 && !l; a += 0.3) { const q = g.world.landingSpot(palm, palm.x + Math.sin(a) * 400, palm.z + Math.cos(a) * 400); if (g.world.surfaceAt(q.x, q.z, q.y) === 'sand' && q.y > 0.4 && q.y < 3) l = q; } g.player.setPos(l.x, l.y, l.z, 0); });
  await sim(1); await report('foot');
  await ev(() => __game.sys.fun.camp.light()); await sim(1); await report('camp');
  await ev(() => __game.sys.fun.camp.sing()); await sim(2.4); await report('shanty');
  await ev(() => { const g = __game; g.sys.fun.shanty.stop(false); g.sys.fun.camp.out(false); g.sky.hour = 11; }); await sim(0.5);
  await ev(() => { const g = __game; const P = g.sys.fun.balloon.pad; g.player.setPos(P.x, P.y + 0.3, P.z, 0); g.sys.fun.balloon.board(); }); await sim(1); await report('balloon');
  await ev(() => { const g = __game; g.sys.fun.balloon.leave(true); g.sys.fun.exitMode('foot'); g.sys.fun.balloon.home(); const S = g.sys.fun.horses.list[0]; g.player.setPos(S.h.x + 1, S.h.y, S.h.z, 0); g.sys.fun.horses.mount(S); }); await sim(1); await report('horse');
  await ev(() => { const g = __game; g.sys.fun.horses.dismount(); g.boardShip(true); }); await wait(1500);
  await ev(() => { const g = __game; const s = g.ship; s.pos.set(100, 0, 112); s.speed = 0; s.anchored = true; g.sky.hour = 21; }); await sim(1.5); await report('ship');
  await ev(() => { const g = __game; const s = g.ship; s.pos.set(600, 0, 150); s.heading = 0.2; s.anchored = false; s.sailTarget = 1; s.sailLevel = 1; s.speed = 11; }); await sim(1); await report('shipfast');
  await ev(() => __game.sys.fun.wakeboard.start()); await sim(1); await report('board');
};
