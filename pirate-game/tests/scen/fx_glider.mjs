import { start, tap, clean } from './fx_common.mjs';
export default async ({ ev, shot, sim, wait }) => {
  await start(ev, sim);
  // buy it at the market
  console.log('buy', JSON.stringify(await ev(() => { const g = __game; g.state.gold = 999; const r = g.actions.buy?.('paraglider', 1, 'port'); const r2 = g.actions.buy?.('paraglider', 1, 'port'); return { r, r2, inv: g.state.inv.paraglider }; })));
  // stand on the lighthouse gallery and jump off towards the sea
  await ev(() => { const g = __game; g.player.setPos(-147.5, 26.5, 250, 2.4); g.player.state = 'air'; g.player.onGround = false; g.player.vy = 2; g.cameraCtl.snapBehind(2.4, 0.3); });
  await sim(0.35);
  console.log('air', JSON.stringify(await ev(() => { const g = __game; const gl = g.sys.fun.glider; return { st: g.player.state, h: +gl.heightAbove().toFixed(1), can: gl.canOpen(), label: g.touch.els.jump?.textContent }; })));
  await clean(ev); await shot('fx-gl-0-eligible');
  await tap(ev, 'jump'); await sim(0.5); await clean(ev); await shot('fx-gl-1-open');
  await ev(() => { __game.input.press('up'); });
  await sim(3); await clean(ev); await shot('fx-gl-2-glide');
  await ev(() => { const c = __game.cameraCtl; c.yaw += 2.4; c.pitch = 0.1; c.idle = -99; });
  await sim(0.6); await clean(ev); await shot('fx-gl-3-side');
  await ev(() => { __game.input.release('up'); });
  console.log('gliding', JSON.stringify(await ev(() => { const g = __game; const gl = g.sys.fun.glider; return { mode: g.mode, tm: g.touch.mode, pos: g.player.pos.toArray().map(Math.round), h: +gl.heightAbove().toFixed(1), pill: g.sys.fun.pill.textContent }; })));
  let n = 0; while (n++ < 40) { const m = await ev(() => __game.mode); if (m !== 'glide') break; await sim(1); }
  console.log('landed', JSON.stringify(await ev(() => { const g = __game; return { mode: g.mode, st: g.player.state, tm: g.touch.mode, ach: Object.keys(g.state.ach), best: g.state.fun.glideBest, label: g.touch.els.jump?.textContent }; })));
  await clean(ev); await shot('fx-gl-4-landed');
  // mast jump from the ship
  await ev(() => { const g = __game; g.boardShip(true); });
  await wait(1500); await sim(1);
  console.log('ship', JSON.stringify(await ev(() => { const g = __game; return { mode: g.mode, tm: g.touch.mode, mast: !g.touch.els.mastJump?.classList.contains('hidden'), can: g.sys.fun.glider.canMastJump() }; })));
  await clean(ev); await shot('fx-gl-5-ship');
  await tap(ev, 'mastJump'); await sim(0.8); await clean(ev); await shot('fx-gl-6-mast');
  await ev(() => { const c = __game.cameraCtl; c.zoom *= 1.4; c.pitch = 0.25; });
  await sim(0.3); await clean(ev); await shot("fx-gl-6b-mast");
  console.log('mast', JSON.stringify(await ev(() => { const g = __game; return { mode: g.mode, pos: g.player.pos.toArray().map(Math.round), anchored: g.ship.anchored }; })));
  await ev(() => { const g = __game; g.player.heading = Math.atan2(0 - g.player.pos.x, 420 - g.player.pos.z); g.cameraCtl.yaw = g.player.heading; });
  let k = 0; while (k++ < 30) { const m = await ev(() => { const g = __game; const gl = g.sys.fun.glider; return { m: g.mode, on: gl.on, t: +gl.t.toFixed(2), p: g.player.pos.toArray().map((v) => +v.toFixed(1)), sp: +gl.speed.toFixed(2), sink: +gl.sink.toFixed(2), dlg: !!g.ui.dialog?.isOpen, paused: g.paused, menu: g.ui.menus?.current, map: !!g.ui.map?.isOpen }; }); if (k % 4 === 1 || k > 8) console.log(JSON.stringify(m)); if (m.m !== 'glide') break; await sim(0.5); }
  console.log('mastLand', JSON.stringify(await ev(() => { const g = __game; return { mode: g.mode, st: g.player.state, pos: g.player.pos.toArray().map(Math.round), dinghy: g.dinghy ? [Math.round(g.dinghy.x), Math.round(g.dinghy.z)] : null }; })));
  await sim(1.5); await clean(ev); await shot('fx-gl-6c-mastland');
  await ev(() => { const g = __game; g.dinghy && g.removeDinghy(); g.boardShip(true); }); await wait(1500); await sim(1);
  await tap(ev, 'mastJump'); await sim(1.5); await tap(ev, 'fold'); await sim(0.2);
  console.log('folded', JSON.stringify(await ev(() => { const g = __game; return { mode: g.mode, st: g.player.state, tm: g.touch.mode }; })));
  await sim(4);
  console.log('end', JSON.stringify(await ev(() => { const g = __game; return { mode: g.mode, st: g.player.state, tm: g.touch.mode, jump: g.touch.els.jump?.textContent }; })));
  await clean(ev); await shot('fx-gl-7-end');
};
