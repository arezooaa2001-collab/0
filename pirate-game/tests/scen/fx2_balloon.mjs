import { start, tap, clean } from './fx_common.mjs';
// hot-air balloon: pad, boarding, burner climb, sky star, high view, landing on another island
export default async ({ ev, shot, sim }) => {
  await start(ev, sim);
  await ev(() => { const g = __game; const P = g.sys.fun.balloon.pad; g.player.setPos(P.x - 7, g.terrain.heightAt(P.x - 7, P.z + 3), P.z + 3, Math.PI * 0.6); g.cameraCtl.snapBehind(Math.atan2(7, -3), 0.18); g.sky.hour = 10; });
  await sim(1.2); await clean(ev); await shot('fx2-bal-0-pad');
  await ev(() => { const g = __game; const P = g.sys.fun.balloon.pad; g.player.setPos(P.x - 1, P.y + 0.2, P.z, 0); });
  await sim(0.3); console.log('prompt', await ev(() => document.querySelector('.prompt')?.textContent));
  await tap(ev, 'interact'); await sim(1.0);
  console.log('board', JSON.stringify(await ev(() => { const g = __game; const b = g.sys.fun.balloon; return { mode: g.mode, tm: g.touch.mode, st: b.state, ach: !!g.state.ach.balloon1 }; })));
  await clean(ev); await shot('fx2-bal-1-basket');
  await ev(() => __game.input.press('burner')); await sim(7);
  console.log('climb', JSON.stringify(await ev(() => { const b = __game.sys.fun.balloon; return { y: +b.pos.y.toFixed(1), heat: +b.heat.toFixed(2), vy: +b.vel.y.toFixed(2) }; })));
  await clean(ev); await shot('fx2-bal-2-climb');
  await ev(() => __game.input.release('burner'));
  // fly to the lighthouse star
  await ev(() => { const b = __game.sys.fun.balloon; b.pos.set(-150 - 12, 70, 256); b.vel.set(4, 0, 0); });
  await sim(0.4); await clean(ev); await shot('fx2-bal-3-star');
  await ev(() => { const g = __game; const b = g.sys.fun.balloon; b.pos.set(-150, 71, 256); }); await sim(0.5);
  console.log('star', JSON.stringify(await ev(() => { const g = __game; return { stars: g.state.fun.more.balloon.stars, gold: g.state.gold }; })));
  await ev(() => { const g = __game; const b = g.sys.fun.balloon; b.pos.set(60, 160, 250); b.heat = 0.45; g.cameraCtl.pitch = 0.55; }); await sim(1.5);
  await clean(ev); await shot('fx2-bal-4-high');
  await ev(() => { const g = __game; g.sky.hour = 20.5; }); await sim(0.2); await ev(() => __game.input.press('burner')); await sim(1.5); await clean(ev); await shot('fx2-bal-5-night'); await ev(() => __game.input.release('burner'));
  // land on Golden Palm Island
  await ev(() => { const g = __game; g.sky.hour = 11; const b = g.sys.fun.balloon; b.pos.set(-480, 14, -200); b.vel.set(0, 0, 0); b.heat = 0.2; g.weather.wind.x = 0; g.weather.wind.z = 0; });
  await ev(() => __game.input.press('vent')); await sim(5); await ev(() => __game.input.release('vent')); await sim(0.5);
  console.log('ground', JSON.stringify(await ev(() => { const g = __game; const b = g.sys.fun.balloon; return { y: +b.pos.y.toFixed(2), gr: b.grounded, water: b.water, prompt: document.querySelector('.prompt')?.textContent }; })));
  await clean(ev); await shot('fx2-bal-6-landed');
  await tap(ev, 'bLand'); await sim(0.6);
  console.log('off', JSON.stringify(await ev(() => { const g = __game; const b = g.sys.fun.balloon; return { mode: g.mode, tm: g.touch.mode, st: b.state, ach: Object.keys(g.state.ach), dinghy: !!g.dinghy, locks: g.locks }; })));
  await clean(ev); await shot('fx2-bal-7-parked');
};
