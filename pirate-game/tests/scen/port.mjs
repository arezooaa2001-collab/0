export default async ({ ev, shot, sim }) => {
  await shot('p-title');
  await ev(() => { const g = __game; g.actions.newGame({ name: 'آرش', parrotName: 'پیکو' }); });
  await sim(1.5);
  await ev(() => { const g = __game; g.ui.dialog?.cutscene?.(false); g.cameraCtl.cinematic = null; if (g.mode === 'cutscene') { g.mode = 'foot'; g.touch.setMode('foot'); g.ui.hud.setVisible(true); } g.sys.progress?.skipTutorial?.(); });
  await sim(0.5);
  console.log(JSON.stringify(await ev(() => { const g = __game; return { mode: g.mode, p: g.player.pos.toArray().map(Math.round), ship: g.ship.pos.toArray().map(Math.round), state: g.player.state, near: g.nearInteract?.label }; })));
  await shot('p-spawn');
  await ev(() => { const g = __game; g.cameraCtl.snapBehind(Math.PI, 0.35); });
  await sim(0.3); await shot('p-spawn-north');
  // walk toward the plaza
  await ev(() => { const g = __game; g.player.setPos(-35, 2.7, 258, 0); g.cameraCtl.snapBehind(0, 0.25); });
  await sim(1); await shot('p-plaza');
  await ev(() => { const g = __game; g.player.setPos(-40, 2.1, 232, Math.PI); g.cameraCtl.snapBehind(Math.PI, 0.3); });
  await sim(1); await shot('p-pier');
  await ev(() => { const g = __game; g.debugCam = { pos: new g.camera.position.constructor(-30, 95, 150), look: new g.camera.position.constructor(-30, 0, 285) }; });
  await sim(0.2);
  await shot('p-aerial');
};
