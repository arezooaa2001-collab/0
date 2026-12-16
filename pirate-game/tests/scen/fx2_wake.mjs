import { start, tap, clean } from './fx_common.mjs';
// wakeboarding behind the ship: board, swing over the wake, spin in the air, fly through a ring, back on deck
export default async ({ ev, shot, sim, wait }) => {
  await start(ev, sim);
  await ev(() => { const g = __game; g.boardShip(true); }); await wait(1500);
  await ev(() => { const g = __game; const s = g.ship; s.pos.set(600, 0, 150); s.heading = 0.2; s.anchored = false; s.sailTarget = 1; s.sailLevel = 1; s.speed = 11; g.sky.hour = 16; g.weather.set('sunny', true); g.cameraCtl.snapBehind(0.2, 0.25); });
  await sim(1.5);
  console.log('btn', JSON.stringify(await ev(() => { const g = __game; const b = document.querySelector('.abtn[data-id="wakeboard"]'); return { vis: !!b && !b.classList.contains('hidden'), can: g.sys.fun.wakeboard.can(), speed: +g.ship.speed.toFixed(1) }; })));
  await clean(ev); await shot('fx2-wake-0-deck');
  await tap(ev, 'wakeboard'); await sim(1.5);
  console.log('on', JSON.stringify(await ev(() => { const g = __game; return { mode: g.mode, tm: g.touch.mode, ach: !!g.state.ach.wake1 }; })));
  await clean(ev); await shot('fx2-wake-1-ride');
  await ev(() => __game.input.press('left')); await sim(1.4); await ev(() => __game.input.release('left'));
  await ev(() => __game.input.press('right'));
  const air = await ev(() => { const g = __game; const w = g.sys.fun.wakeboard; g.noRender = true; let k = 0; for (; k < 200 && !w.air; k++) g.update(0.02); for (let i = 0; i < 18; i++) g.update(0.02); g.noRender = false; g.update(0.016); return { k, air: w.air, y: +w.y.toFixed(2), spin: +w.spin.toFixed(2) }; });
  console.log('air', JSON.stringify(air));
  await clean(ev); await shot('fx2-wake-2-air');
  await ev(() => __game.input.release('right')); await sim(1.6);
  console.log('score', JSON.stringify(await ev(() => { const w = __game.sys.fun.wakeboard; return { score: w.score, combo: w.combo, wipe: w.wipeT > 0 }; })));
  // a ring right in front
  await ev(() => { const g = __game; const w = g.sys.fun.wakeboard; const r = w.rings[0]; const s = g.ship; r.x = w.pos.x + Math.sin(s.heading) * 6; r.z = w.pos.z + Math.cos(s.heading) * 6; r.hy = 1.1; r.on = true; r.m.visible = true; r.t = 1; });
  await sim(0.25); await clean(ev); await shot('fx2-wake-3-ring'); await sim(0.6);
  console.log('ring', JSON.stringify(await ev(() => ({ score: __game.sys.fun.wakeboard.score }))));
  await tap(ev, 'boardOff'); await sim(0.5);
  console.log('off', JSON.stringify(await ev(() => { const g = __game; return { mode: g.mode, tm: g.touch.mode, best: g.state.fun.more.wake.best, gold: g.state.gold, pstate: g.player.state }; })));
  await clean(ev); await shot('fx2-wake-4-back');
};
