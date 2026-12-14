import { start, tap, clean } from './fx_common.mjs';
export default async ({ ev, shot, sim }) => {
  await start(ev, sim);
  await ev(() => { const g = __game; g.state.inv.fireworks = 3; g.state.world.day = 2; g.sky.hour = 12; });
  await sim(0.5);
  console.log('day', JSON.stringify(await ev(() => { const g = __game; return { btn: !g.touch.els.firework?.classList.contains('hidden'), can: g.sys.fun.fireworks.canLaunch() }; })));
  await ev(() => { const g = __game; g.sky.hour = 21.5; g.player.setPos(-10, 2, 248, Math.PI); g.cameraCtl.snapBehind(Math.PI, 0.3); });
  await sim(1);
  console.log('night', JSON.stringify(await ev(() => { const g = __game; return { night: g.sky.night, btn: !g.touch.els.firework?.classList.contains('hidden'), can: g.sys.fun.fireworks.canLaunch() }; })));
  await tap(ev, 'firework'); await sim(1.0); await clean(ev); await shot('fx-fw-0-rocket');
  await sim(0.7); await clean(ev); await shot('fx-fw-1-burst');
  await sim(0.6); await clean(ev); await shot('fx-fw-1b-burst');
  console.log('launched', JSON.stringify(await ev(() => { const g = __game; return { left: g.state.inv.fireworks, n: g.state.fun.fwLaunched, ach: Object.keys(g.state.ach) }; })));
  // from the ship too
  // festival night (day 3) at the plaza
  await ev(() => { const g = __game; g.state.world.day = 3; g.sky.hour = 18; });
  await sim(0.5);
  console.log('dusk', JSON.stringify(await ev(() => { const g = __game; const f = g.sys.fun.fireworks; return { decor: f.decor.visible, mk: g.sys.fun.markers() }; })));
  await ev(() => { const g = __game; g.sky.hour = 20.5; g.player.setPos(-30, 2.2, 246, Math.PI); g.cameraCtl.snapBehind(Math.PI, 0.1); });
  await sim(8);
  console.log('fest', JSON.stringify(await ev(() => { const g = __game; return { fest: g.sys.fun.fireworks.festivalNight(), fw: g.state.inv.fireworks, fd: g.state.fun.festivalDay, ach: Object.keys(g.state.ach), rockets: g.sys.fun.fireworks.rockets.filter((r) => r.on).length }; })));
  await clean(ev); await shot('fx-fw-2-festival');
  await sim(1.2); await clean(ev); await shot('fx-fw-3-show'); await sim(1.1); await clean(ev); await shot('fx-fw-3b-show');
  // decor close-up on the pier
  await ev(() => { const g = __game; g.player.setPos(-40, 2.2, 222, Math.PI); g.cameraCtl.snapBehind(Math.PI * 0.85, 0.25); g.cameraCtl.zoom = 1.3; });
  await sim(1.2); await clean(ev); await shot('fx-fw-4-pier');
  await ev(() => { const g = __game; g.player.setPos(-60, 2.2, 250, 0); g.cameraCtl.snapBehind(-Math.PI * 0.5, 0.15); g.cameraCtl.zoom = 1.6; });
  await sim(1.2); await clean(ev); await shot('fx-fw-5-quay');
};
