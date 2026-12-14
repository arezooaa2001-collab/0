import { start } from './fx_common.mjs';
// keyboard-only: every feature reachable with keys (real key events)
export default async ({ ev, sim, page, wait, shot }) => {
  await start(ev, sim, { keyboard: true });
  const key = async (k) => { await page.keyboard.down(k); await wait(120); await page.keyboard.up(k); await wait(200); };
  const S = () => ev(() => { const g = __game; const f = g.sys.fun; return { mode: g.mode, spy: f.spy.on, det: f.detector.on, fw: g.state.fun.fwLaunched, dol: f.dolphin.state, glide: f.glider.on, zip: !!f.zip.ride }; });
  await ev(() => { const g = __game; Object.assign(g.state.inv, { spyglass: 1, detector: 1, paraglider: 1, fireworks: 2 }); g.player.setPos(-10, 2, 248, Math.PI); });
  await sim(0.5);
  await key('KeyL'); console.log('L', JSON.stringify(await S()));
  await key('Equal'); console.log('+ zoomT', await ev(() => __game.sys.fun.spy.zoomT));
  await key('Escape'); console.log('Esc', JSON.stringify(await S()), await ev(() => __game.ui.menus?.current || null));
  await key('KeyY'); console.log('Y', JSON.stringify(await S()));
  await key('KeyY');
  await ev(() => { __game.sky.hour = 21.5; }); await sim(0.5);
  await key('KeyU'); console.log('U', JSON.stringify(await S()));
  await ev(() => { __game.sky.hour = 10; }); await sim(0.3);
  // jump off the lighthouse and press Space to open the wing
  await ev(() => { const g = __game; g.player.setPos(-147.5, 26.5, 250, 2.4); g.player.state = 'air'; g.player.onGround = false; g.player.vy = 0; }); await sim(0.3);
  await key('Space'); console.log('Space(air)', JSON.stringify(await S()));
  await wait(300); await key('Space'); console.log('Space(fold)', JSON.stringify(await S()));
  // swim far out and whistle
  await ev(() => { const g = __game; g.player.setPos(100, -1, 100, 0); g.player.enterSwim?.(); }); await sim(0.6);
  await key('KeyK'); console.log('K', JSON.stringify(await S()));
  let n = 0; while (n++ < 20 && (await ev(() => __game.mode)) !== 'ride') await sim(0.5);
  await page.keyboard.down('KeyW'); await sim(1); await key('ShiftLeft'); await key('Space'); await page.keyboard.up('KeyW');
  console.log('ride', JSON.stringify(await S()), await ev(() => __game.sys.fun.dolphin.boostT > 0 || __game.sys.fun.dolphin.air));
  await key('KeyG'); console.log('G', JSON.stringify(await S()));
};
