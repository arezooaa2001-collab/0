import { start, tap, clean } from './fx_common.mjs';
export default async ({ ev, shot, sim, wait }) => {
  await start(ev, sim);
  await ev(() => { const g = __game; g.state.inv.spyglass = 1; });
  await sim(0.5);
  console.log('foot', JSON.stringify(await ev(() => { const g = __game; return { spyBtn: !g.touch.els.spy?.classList.contains('hidden'), tips: Object.keys(g.state.fun.tips) }; })));
  await clean(ev); await shot('fx-spy-0-foot');
  // look out to sea from the beach
  await ev(() => { const g = __game; g.player.setPos(-10, 2, 250, Math.PI); g.cameraCtl.snapBehind(Math.PI, 0.3); });
  await sim(0.5);
  await tap(ev, 'spy'); await sim(1);
  console.log('open', JSON.stringify(await ev(() => { const g = __game; const s = g.sys.fun.spy; return { mode: g.mode, tm: g.touch.mode, on: s.on, fov: g.camera.fov, labels: s.labels.filter((l) => l.shown).map((l) => l.el.textContent) }; })));
  await clean(ev); await shot('fx-spy-1-open');
  await tap(ev, 'spyIn'); await tap(ev, 'spyIn'); await sim(1);
  await ev(() => { const g = __game; const s = g.sys.fun.spy; const m = g.islands.find((i) => i.id === 'twins'); s.yaw = Math.atan2(m.x - g.player.pos.x, m.z - g.player.pos.z) + 0.03; s.pitch = 0; });
  await ev(() => { const g = __game; g.input.joy.x = 0.6; g.input.joy.y = 0; g.input.joy.active = true; });
  await sim(0.6); await ev(() => { const g = __game; g.input.joy.x = 0; g.input.joy.active = false; });
  console.log('zoom', JSON.stringify(await ev(() => { const g = __game; const s = g.sys.fun.spy; return { zoom: +s.zoom.toFixed(2), yaw: +s.yaw.toFixed(2), labels: s.labels.filter((l) => l.shown).map((l) => l.el.textContent) }; })));
  await clean(ev); await shot('fx-spy-2-zoom');
  // Android back closes the glass first
  console.log('back', JSON.stringify(await ev(() => { const g = __game; const r = window.onAndroidBack?.(); g.update(0.05); return { r, mode: g.mode, tm: g.touch.mode, vis: g.player.group.visible, fov: g.camera.fov }; })));
  // from the ship's crow's nest
  await ev(() => { const g = __game; g.boardShip(true); }); await wait(1500); await sim(1);
  await ev(() => { const g = __game; g.cameraCtl.yaw = g.ship.heading + Math.PI / 2; });
  await tap(ev, 'spy'); await sim(1);
  console.log('ship', JSON.stringify(await ev(() => { const g = __game; const s = g.sys.fun.spy; const r = g.save('auto'); return { mode: g.mode, tm: g.touch.mode, prev: s.prev, cam: g.camera.position.toArray().map(Math.round), saved: r.ok, posMode: g.state.pos?.mode, labels: s.labels.filter((l) => l.shown).map((l) => l.el.textContent) }; })));
  await clean(ev); await shot('fx-spy-3-ship');
  await ev(() => { const g = __game; g.input.press('menu'); g.update(0.05); g.input.release('menu'); });
  console.log('esc', JSON.stringify(await ev(() => { const g = __game; return { mode: g.mode, tm: g.touch.mode, menu: g.ui.menus?.current }; })));
  await sim(0.5); await clean(ev); await shot('fx-spy-4-back');
};
