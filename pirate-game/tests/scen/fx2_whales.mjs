import { start, clean } from './fx_common.mjs';
// whale watching: a pod surfaces beside the ship, blows, breaches, dives, sings after sailing alongside
export default async ({ ev, shot, sim, wait }) => {
  await start(ev, sim);
  await ev(() => { const g = __game; g.boardShip(true); }); await wait(1500);
  await ev(() => { const g = __game; const s = g.ship; s.pos.set(600, 0, 150); s.heading = 0.3; s.speed = 0; s.anchored = true; g.sky.hour = 10; g.weather.set('sunny', true); g.cameraCtl.snapBehind(s.heading + 0.75, 0.16); });
  await sim(1);
  console.log('ok', await ev(() => { const g = __game; const w = g.sys.fun.whales; return JSON.stringify({ ok: w.ok(), depth: w.depth(g.ship.pos.x, g.ship.pos.z), mode: g.mode }); }));
  await ev(() => { const g = __game; const w = g.sys.fun.whales; w.spawn(true); const p = w.pod; const s = g.ship; p.x = s.pos.x + Math.sin(s.heading + 1.0) * 75; p.z = s.pos.z + Math.cos(s.heading + 1.0) * 75; p.heading = s.heading + 1.6; p.speed = 1.2; });
  await sim(3.6); await clean(ev); await shot('fx2-whale-0-surface');
  await sim(2.0); await clean(ev); await shot('fx2-whale-1-blow');
  await ev(() => { const w = __game.sys.fun.whales; w.next(w.pod, 'breach'); });
  await sim(0.95); await clean(ev); await shot('fx2-whale-2-breach');
  await sim(0.95); await clean(ev); await shot('fx2-whale-3-splash');
  console.log('breach', await ev(() => JSON.stringify({ ach: !!__game.state.ach.whaleSeen, phase: __game.sys.fun.whales.pod?.phase })));
  await ev(() => { const w = __game.sys.fun.whales; w.next(w.pod, 'dive'); });
  await sim(2.6); await clean(ev); await shot('fx2-whale-4-flukes');
  // sail alongside for a while
  await ev(() => { const g = __game; const w = g.sys.fun.whales; g.noRender = true; for (let i = 0; i < 46 * 20; i++) { const p = w.pod; if (p) { p.x = g.ship.pos.x + 50; p.z = g.ship.pos.z + 20; } g.update(0.05); } g.noRender = false; g.update(0.016); });
  console.log('friend', await ev(() => { const g = __game; return JSON.stringify({ ach: !!g.state.ach.whaleFriend, amb: g.state.inv.ambergris || 0, more: g.state.fun.more.whale }); }));
  await clean(ev); await shot('fx2-whale-5-friend');
};
