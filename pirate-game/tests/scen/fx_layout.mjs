import { start, clean } from './fx_common.mjs';
// all contextual buttons at once (night, every gadget owned), on foot and on the ship
export default async ({ ev, shot, sim, wait, page }) => {
  await start(ev, sim);
  const vw = page.viewportSize().width;
  await ev(() => { const g = __game; Object.assign(g.state.inv, { spyglass: 1, detector: 1, paraglider: 1, fireworks: 3 }); for (const k of ['own_spyglass', 'own_detector', 'own_paraglider', 'own_fireworks']) g.state.fun.tips[k] = 1; g.sky.hour = 21; g.state.world.day = 2; g.player.setPos(-10, 2, 248, Math.PI); g.cameraCtl.snapBehind(Math.PI, 0.3); });
  await sim(1); await clean(ev); await shot(`fx-lay-${vw}-foot`);
  const rects = await page.evaluate(() => [...document.querySelectorAll('.abtn:not(.hidden)')].map((b) => { const r = b.getBoundingClientRect(); return [b.dataset.id, Math.round(r.left), Math.round(r.top), Math.round(r.width)]; }));
  const overl = (R) => { const o = []; for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) { const a = R[i], b = R[j]; const dx = (a[1] + a[3] / 2) - (b[1] + b[3] / 2), dy = (a[2] + a[3] / 2) - (b[2] + b[3] / 2); if (Math.hypot(dx, dy) < (a[3] + b[3]) / 2 - 2) o.push(a[0] + '/' + b[0]); } return o; };
  console.log('foot', JSON.stringify(rects), 'overlaps', JSON.stringify(overl(rects)));
  await ev(() => { const g = __game; g.boardShip(true); }); await wait(1500);
  await ev(() => { const g = __game; const s = g.ship; s.pos.set(100, 0, 112); s.speed = 0; s.anchored = true; }); await sim(1);
  await clean(ev); await shot(`fx-lay-${vw}-ship`);
  const r2 = await page.evaluate(() => [...document.querySelectorAll('.abtn:not(.hidden)')].map((b) => { const r = b.getBoundingClientRect(); return [b.dataset.id, Math.round(r.left), Math.round(r.top), Math.round(r.width)]; }));
  console.log('ship', JSON.stringify(r2), 'overlaps', JSON.stringify(overl(r2)));
  await ev(() => { const g = __game; g.disembark?.(); }); await wait(500);
};
