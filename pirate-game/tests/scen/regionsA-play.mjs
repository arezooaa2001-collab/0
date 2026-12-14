// Region pack A interactions: carnival rides + bell striker, badgir tea/merchant, fortress gate/vault, big-tree climb.
// node tests/play.mjs tests/scen/regionsA-play.mjs   (ONLY=carnival,...)
export default async ({ ev, shot, sim }) => {
  await ev(() => { const g = __game; g.actions.newGame({ name: 'آرش', parrotName: 'پیکو' }); const d = new Date(); g.state.daily.last = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; if (g.sys.progress) g.sys.progress.dailyAvailable = () => false; });
  await sim(1.0);
  await ev(() => { const g = __game; g.ui.dialog?.cutscene?.(false); g.cameraCtl.cinematic = null; if (g.mode === 'cutscene') { g.mode = 'foot'; g.touch.setMode('foot'); } g.sys.progress?.skipTutorial?.(); g.ui.dialog?.close?.(); g.locks = 0; });
  const only = process.env.ONLY ? process.env.ONLY.split(',') : ['carnival', 'badgir', 'fortress', 'bigtree'];
  const goto = (id, itId, dh = 0) => ev(({ id, itId, dh }) => { const g = __game; const isl = g.world.islandById(id); g.world.decorateNear(isl.x, isl.z, 10); const it = g.world.interactables.find((o) => o.id === itId); if (!it) return 'no ' + itId;
    if (g.mode !== 'foot') { g.mode = 'foot'; g.detachPlayer(); g.touch.setMode('foot'); } g.player.setPos(it.x, (it.y ?? g.terrain.heightAt(it.x, it.z)) + 0.1, it.z, dh); g.cameraCtl.snapBehind(dh, 0.3); g.ui.menus?.close?.(); g.ui.dialog?.close?.(); return 'ok'; }, { id, itId, dh });
  const use = (itId) => ev((itId) => { const g = __game; const it = g.world.interactables.find((o) => o.id === itId); if (!it) return 'none'; if (it.enabled && !it.enabled()) return 'disabled'; it.use(); return { mode: g.mode, locks: g.locks }; }, itId);
  const st = () => ev(() => { const g = __game; const p = g.player.pos, c = g.camera.position; return JSON.stringify({ mode: g.mode, p: [p.x, p.y, p.z].map((v) => +v.toFixed(1)), cam: [c.x, c.y, c.z].map((v) => +v.toFixed(1)), gold: g.state.gold, st: g.player.state }); });
  const hud = (on) => ev((on) => { const g = __game; g.ui.hud.setVisible(on); }, on);
  if (only.includes('carnival')) {
    await ev(() => { __game.sky.hour = 17; });
    console.log('goto wheel', await goto('carnival', 'carnival:wheel', 0)); await sim(0.5);
    console.log('use wheel', JSON.stringify(await use('carnival:wheel'))); await sim(2); console.log('wheel 2s', await st()); await shot('rap-wheel-start');
    await sim(12); console.log('wheel top', await st()); await shot('rap-wheel-top');
    await sim(18); console.log('wheel end', await st()); await shot('rap-wheel-end');
    console.log('goto carousel', await goto('carnival', 'carnival:carousel', 0)); await sim(0.5);
    console.log('use carousel', JSON.stringify(await use('carnival:carousel'))); await sim(5); console.log('carousel 5s', await st()); await shot('rap-carousel');
    await sim(15); console.log('carousel end', await st());
    console.log('goto bell', await goto('carnival', 'carnival:bell', 0)); await sim(0.5);
    for (let i = 0; i < 4; i++) { console.log('bell', i, JSON.stringify(await use('carnival:bell'))); await sim(i === 0 ? 0.75 : 3.2); if (i === 0) await shot('rap-bell-swing'); console.log('  ', await st()); }
    await shot('rap-bell');
  }
};
