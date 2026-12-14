import { start, clean } from './fx_common.mjs';
export default async ({ ev, shot, sim, page }) => {
  await start(ev, sim);
  await ev(() => { const g = __game; g.state.world.day = 1; g.sky.hour = 22; g.weather.set('sunny', true); g.player.setPos(-10, 2, 248, Math.PI); g.cameraCtl.snapBehind(Math.PI, 0.1); });
  await sim(1);
  console.log('night', JSON.stringify(await ev(() => { const g = __game; const m = g.sys.fun.meteors; return { tonight: m.tonight, tips: Object.keys(g.state.fun.tips) }; })));
  // wait for one on screen
  let ok = false; for (let i = 0; i < 40 && !ok; i++) { await sim(0.25); ok = await ev(() => __game.sys.fun.meteors.list.some((it) => it.on && it.bVis && it.t > 0.5)); }
  const pos = await ev(() => { const it = __game.sys.fun.meteors.list.find((q) => q.on && q.bVis); return it ? { x: it.sx, y: it.sy } : null; });
  console.log('meteor', JSON.stringify(pos));
  await clean(ev); await shot('fx-met-0-star');
  if (pos) { await page.touchscreen.tap(Math.round(pos.x), Math.round(pos.y)); await sim(0.2); }
  console.log('wish', JSON.stringify(await ev(() => { const g = __game; return { wishes: g.state.fun.wishes, n: g.state.fun.wishN, ach: Object.keys(g.state.ach) }; })));
  await shot('fx-met-1-wished');
  // keyboard: I wishes on the most central one
  ok = false; for (let i = 0; i < 40 && !ok; i++) { await sim(0.25); ok = await ev(() => __game.sys.fun.meteors.list.some((it) => it.on && it.bVis && it.t > 0.3)); }
  await ev(() => { const g = __game; g.input.press('wish'); g.update(0.05); g.input.release('wish'); });
  console.log('key', JSON.stringify(await ev(() => { const g = __game; return { wishes: g.state.fun.wishes }; })));
};
