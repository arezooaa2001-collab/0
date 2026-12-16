import { start, tap, clean } from './fx_common.mjs';
// beach campfire at night: light, cook, a tale, sing a shanty by the fire, sleep till morning; then a shanty on deck
const play = (ev, acc = 1) => ev((acc) => { const g = __game; const sh = g.sys.fun.shanty; g.noRender = true; let n = 0; for (let i = 0; i < 4000 && sh.active; i++) { for (const q of sh.notes) if (!q.hit && !q.miss && Math.abs(q.time - sh.t) < 0.03 && Math.random() < acc) { sh.wall = performance.now(); sh.tap(q.lane); n++; } g.update(0.02); if (window.__stopAt && sh.t > window.__stopAt) break; } g.noRender = false; g.update(0.016); return { n, t: +sh.t.toFixed(1), active: sh.active }; }, acc);
export default async ({ ev, shot, sim, wait, page }) => {
  await start(ev, sim);
  await ev(() => { const g = __game; const palm = g.world.islandById('palm'); g.sky.hour = 20.2; g.weather.set('sunny', true); let best = null; for (let a = 0; a < 6.28 && !best; a += 0.3) { const l = g.world.landingSpot(palm, palm.x + Math.sin(a) * 400, palm.z + Math.cos(a) * 400); if (g.world.surfaceAt(l.x, l.z, l.y) === 'sand' && l.y > 0.4 && l.y < 3) best = l; } window.__beach = best; g.player.setPos(best.x, best.y, best.z, Math.atan2(best.dx, best.dz)); g.cameraCtl.snapBehind(Math.atan2(best.dx, best.dz), 0.25); g.world.decorateNear(best.x, best.z, 300); });
  await sim(1.2);
  console.log('canLight', JSON.stringify(await ev(() => { const g = __game; const b = document.querySelector('.abtn[data-id="camp"]'); return { can: g.sys.fun.camp.canLight(), vis: !!b && !b.classList.contains('hidden') }; })));
  await clean(ev); await shot('fx2-camp-0-beach');
  await tap(ev, 'camp'); await sim(1.5);
  console.log('lit', JSON.stringify(await ev(() => { const g = __game; return { mode: g.mode, tm: g.touch.mode, crew: g.sys.fun.camp.crew.length, ach: !!g.state.ach.campfire1 }; })));
  await clean(ev); await shot('fx2-camp-1-fire');
  await ev(() => { __game.state.inv.sardine = 2; }); await tap(ev, 'cook'); await sim(0.8);
  await tap(ev, 'story'); await sim(0.6);
  console.log('cook', JSON.stringify(await ev(() => { const g = __game; return { grilled: g.state.inv.grilledFish, sardine: g.state.inv.sardine, waypoint: g.state.waypoint, story: document.querySelector('.camp-story')?.textContent }; })));
  await clean(ev); await shot('fx2-camp-2-story');
  await tap(ev, 'sing'); await sim(0.2);
  console.log('sing', JSON.stringify(await ev(() => { const g = __game; return { mode: g.mode, tm: g.touch.mode, campOn: g.sys.fun.camp.on, song: g.sys.fun.shanty.song?.id }; })));
  await ev(() => { window.__stopAt = 6; }); console.log('play1', JSON.stringify(await play(ev, 0.9)));
  await clean(ev); await shot('fx2-camp-3-shanty');
  await ev(() => { window.__stopAt = 0; }); console.log('play2', JSON.stringify(await play(ev, 0.9)));
  console.log('after', JSON.stringify(await ev(() => { const g = __game; return { mode: g.mode, tm: g.touch.mode, campOn: g.sys.fun.camp.on, more: g.state.fun.more.shanty, ach1: !!g.state.ach.shanty1 }; })));
  await clean(ev); await shot('fx2-camp-4-after-song');
  await tap(ev, 'sleep'); await wait(1600); await sim(0.2); await wait(1300); await sim(0.5);
  console.log('slept', JSON.stringify(await ev(() => { const g = __game; return { mode: g.mode, tm: g.touch.mode, hour: +g.sky.hour.toFixed(2), day: g.state.world.day, locks: g.locks, ach: !!g.state.ach.sleepStars, fire: g.sys.fun.camp.on }; })));
  await clean(ev); await shot('fx2-camp-5-morning');
  // shanty on deck
  await ev(() => { const g = __game; g.boardShip(true); }); await wait(1500);
  await ev(() => { const g = __game; const s = g.ship; s.pos.set(100, 0, 112); s.speed = 0; s.anchored = true; g.cameraCtl.snapBehind(s.heading + 0.4, 0.25); }); await sim(1);
  console.log('shipBtn', await ev(() => { const b = document.querySelector('.abtn[data-id="shanty"]'); return !!b && !b.classList.contains('hidden'); }));
  await tap(ev, 'shanty'); await sim(0.2); await ev(() => { window.__stopAt = 5; }); await play(ev, 1);
  await clean(ev); await shot('fx2-camp-6-deck');
  await ev(() => { window.__stopAt = 0; }); await play(ev, 1);
  console.log('deck', JSON.stringify(await ev(() => { const g = __game; return { mode: g.mode, tm: g.touch.mode, more: g.state.fun.more.shanty, star: !!g.state.ach.shantyStar, mul: +g.ship.speedMul.toFixed(3) }; })));
  await clean(ev); await shot('fx2-camp-7-deck-done');
};
