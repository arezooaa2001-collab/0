// Interior tour: enter every interior, look around, try its interactables/traps, screenshot, exit.
export default async ({ ev, shot, sim, wait }) => {
  await ev(() => { const g = __game; g.actions.newGame({ name: 'آرش', parrotName: 'پیکو' }); });
  await sim(1.0);
  await ev(() => { const g = __game; g.ui.dialog?.cutscene?.(false); g.cameraCtl.cinematic = null; if (g.mode === 'cutscene') { g.mode = 'foot'; g.touch.setMode('foot'); g.ui.hud.setVisible(true); } g.sys.progress?.skipTutorial?.(); g.ui.dialog?.close?.(); });
  const ids = ['tavern', 'captain', 'museum', 'temple', 'cave_skull', 'cave_rock', 'cave_waterfall', 'cave_crystal'];
  for (const id of ids) {
    await ev((id) => { const g = __game; const p = g.player.pos; g.enterInterior(id, { x: p.x, y: p.y, z: p.z, rot: 0 }); }, id);
    await wait(1600); await sim(0.4);
    const info = await ev(() => { const g = __game; const i = g.interior; return { id: i?.id, mode: g.mode, p: g.player.pos.toArray().map((v) => +v.toFixed(2)), inter: i?.interactables.map((x) => x.id), lights: i?.data.lights?.length, cols: i?.space.colliders.all.size }; });
    console.log(id, JSON.stringify(info));
    await shot('in-' + id);
    // walk forward a few seconds with the joystick held (tests colliders) and shoot again
    await ev(() => { const g = __game; g.input.virtual = g.input.virtual || {}; g.player.heading = Math.PI; g.cameraCtl.snapBehind(Math.PI, 0.32); });
    await ev(() => { const g = __game; const I = g.input; I._testMove = { x: 0, y: 1 }; if (!I.__wrapped) { const orig = I.move.bind(I); I.move = () => (I._testMove ? { x: I._testMove.x, y: I._testMove.y, mag: 1 } : orig()); I.__wrapped = true; } });
    await sim(id.startsWith('cave') ? 5.5 : 2.5, 0.033);
    await ev(() => { __game.input._testMove = null; });
    await sim(0.6);
    console.log('  walked to', JSON.stringify(await ev(() => __game.player.pos.toArray().map((v) => +v.toFixed(2)))));
    await shot('in-' + id + '-2');
    await ev(() => __game.exitInterior(true)); await wait(400); await sim(0.2);
  }
  console.log('final', JSON.stringify(await ev(() => ({ mode: __game.mode, inInterior: __game.inInterior }))));
};
