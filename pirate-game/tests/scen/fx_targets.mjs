import { start, tap, clean } from './fx_common.mjs';
export default async ({ ev, shot, sim, wait }) => {
  await start(ev, sim);
  await ev(() => { const g = __game; g.boardShip(true); }); await wait(1500); await sim(0.5);
  // park beside the raft, broadside to the range
  await ev(() => { const g = __game; const s = g.ship; const h = Math.atan2(165 - 100, 42 - 112) + Math.PI / 2; s.pos.set(100, 0, 112); s.heading = h; s.speed = 0; s.anchored = true; g.cameraCtl.snapBehind(h, 0.32); });
  await sim(1);
  console.log('near', JSON.stringify(await ev(() => { const g = __game; const it = g.shipInteract?.(); return { mode: g.mode, it: it && it.label, btn: !g.touch.els.interact?.classList.contains('hidden'), tips: Object.keys(g.state.fun.tips) }; })));
  await clean(ev); await shot('fx-tg-0-near');
  await tap(ev, 'interact'); await sim(1.5);
  console.log('started', JSON.stringify(await ev(() => { const g = __game; const t = g.sys.fun.targets; return { on: t.on, live: t.list.filter((o) => o.on).length, timer: t.timer.textContent }; })));
  await ev(() => { const g = __game; g.cameraCtl.yaw = g.ship.heading - Math.PI / 2; g.cameraCtl.pitch = 0.18; g.cameraCtl.idle = -99; });
  await sim(0.5); await clean(ev); await shot('fx-tg-1-range');
  for (let k = 0; k < 6; k++) { await tap(ev, 'fireLeft'); await tap(ev, 'fireRight'); await sim(2.2); }
  console.log('fired', JSON.stringify(await ev(() => { const g = __game; const t = g.sys.fun.targets; return { score: t.score, hits: t.hits, t: Math.round(t.t) }; })));
  await clean(ev); await shot('fx-tg-2-hits');
  await sim(50);
  console.log('end', JSON.stringify(await ev(() => { const g = __game; const t = g.sys.fun.targets; return { on: t.on, best: g.state.fun.targetBest, rounds: g.state.fun.targetRounds, ach: Object.keys(g.state.ach), gold: g.state.gold }; })));
  await shot('fx-tg-3-end');
};
