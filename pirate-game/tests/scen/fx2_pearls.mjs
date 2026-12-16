import { start, tap, clean } from './fx_common.mjs';
// pearl diving at Shell Island: swim over the bed, dive, pry an oyster open
export default async ({ ev, shot, sim }) => {
  await start(ev, sim);
  await ev(() => { const g = __game; const b = g.sys.fun.pearls.beds[0]; window.__bed = b; const o = b.list[0]; const w = g.ocean.heightAt(o.x - 4, o.z); g.world.decorateNear(o.x, o.z, 300); g.player.setPos(o.x - 4, w - 1.12, o.z, Math.PI / 2); g.player.enterSwim(); g.sky.hour = 11; g.weather.set('sunny', true); g.cameraCtl.snapBehind(Math.PI / 2, 0.35); });
  await sim(1.2); await clean(ev); await shot('fx2-pearl-0-surface');
  await tap(ev, 'dive'); await sim(3);
  await ev(() => { const g = __game; const o = window.__bed.list[0]; g.player.pos.set(o.x - 1.2, o.y + 0.7, o.z); g.player.heading = Math.PI / 2; g.cameraCtl.snapBehind(Math.PI / 2 + 0.5, 0.15); });
  await sim(0.4);
  console.log('dive', JSON.stringify(await ev(() => { const g = __game; return { st: g.player.state, tm: g.touch.mode, prompt: document.querySelector('.prompt:not(.hidden)')?.textContent, near: g.nearInteract?.id }; })));
  await clean(ev); await shot('fx2-pearl-1-oysters');
  await tap(ev, 'interact'); await sim(0.9);
  console.log('open', JSON.stringify(await ev(() => { const g = __game; const P = g.state.fun.more.pearl; return { inv: Object.fromEntries(Object.entries(g.state.inv).filter(([k]) => /earl/.test(k))), count: P.count, ach: !!g.state.ach.pearl1, opened: P.opened }; })));
  await clean(ev); await shot('fx2-pearl-2-open');
  // a new day: the oyster is shut again
  await ev(() => { const g = __game; g.state.world.day += 1; }); await sim(0.3);
  console.log('nextday', JSON.stringify(await ev(() => { const o = window.__bed.list[0]; return { ready: __game.sys.fun.pearls.ready(o), open: o.open }; })));
};
