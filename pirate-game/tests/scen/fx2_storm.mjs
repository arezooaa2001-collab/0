import { start, clean } from './fx_common.mjs';
// storm hazards: a waterspout (hit + dodge) and a whirlpool (caught, escape with full sail)
export default async ({ ev, shot, sim, wait }) => {
  await start(ev, sim);
  await ev(() => { const g = __game; g.boardShip(true); }); await wait(1500);
  await ev(() => { const g = __game; const s = g.ship; s.pos.set(600, 0, 150); s.heading = 0; s.speed = 4; s.anchored = false; s.sailTarget = 0.5; g.sky.hour = 15; g.weather.set('storm', true); g.cameraCtl.snapBehind(0.35, 0.12); });
  await sim(2);
  await ev(() => { const g = __game; const h = g.sys.fun.hazards; h.spawnSpout(630, 260); h.spoutT = 999; h.whirlT = 999; });
  await sim(4); await clean(ev); await shot('fx2-storm-0-spout');
  const hp0 = await ev(() => __game.ship.hp);
  await ev(() => { const g = __game; const s = g.sys.fun.hazards.spouts.find((q) => q.on); s.x = g.ship.pos.x + 4; s.z = g.ship.pos.z + 3; });
  await sim(0.3); await clean(ev); await shot('fx2-storm-1-hit');
  console.log('hit', JSON.stringify(await ev((hp0) => { const g = __game; return { hp0, hp: Math.round(g.ship.hp), yawRate: +g.ship.yawRate.toFixed(2) }; }, hp0)));
  // dodge three spouts: pass within ~35 m, then they drift away
  for (let k = 0; k < 3; k++) {
    await ev(() => { const g = __game; const h = g.sys.fun.hazards; for (const q of h.spouts) { q.on = false; q.m.visible = false; } const s = h.spawnSpout(g.ship.pos.x + 35, g.ship.pos.z); s.fade = 1; });
    await sim(0.3);
    await ev(() => { const g = __game; const s = g.sys.fun.hazards.spouts.find((q) => q.on); s.x = g.ship.pos.x + 90; });
    await sim(0.3);
  }
  console.log('dodge', JSON.stringify(await ev(() => ({ more: __game.state.fun.more.storm, ach: !!__game.state.ach.spoutDodge }))));
  // whirlpool
  await ev(() => { const g = __game; const h = g.sys.fun.hazards; for (const q of h.spouts) { q.on = false; q.m.visible = false; } h.spawnWhirl(g.ship.pos.x + 25, g.ship.pos.z + 10); h.whirl.fade = 1; g.ship.speed = 2; g.ship.sailTarget = 0; g.cameraCtl.snapBehind(0.9, 0.42); });
  await sim(3); await clean(ev); await shot('fx2-storm-2-whirl');
  console.log('whirl', JSON.stringify(await ev(() => { const g = __game; const W = g.sys.fun.hazards.whirl; return { d: Math.round(Math.hypot(g.ship.pos.x - W.x, g.ship.pos.z - W.z)), caught: W.caught, min: Math.round(W.min), pill: g.sys.fun.pill.textContent }; })));
  // full sail, steer straight away from the centre
  await ev(() => { const g = __game; const s = g.ship; s.sailTarget = 1; s.anchored = false; g.noRender = true; for (let i = 0; i < 25 * 20; i++) { const W = g.sys.fun.hazards.whirl; if (W) s.heading = Math.atan2(s.pos.x - W.x, s.pos.z - W.z); g.update(0.05); } g.noRender = false; g.update(0.016); });
  console.log('escape', JSON.stringify(await ev(() => ({ more: __game.state.fun.more.storm, ach: !!__game.state.ach.whirlEscape, gold: __game.state.gold }))));
  await clean(ev); await shot('fx2-storm-3-escaped');
};
