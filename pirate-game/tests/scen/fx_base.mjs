export default async ({ ev, shot, sim }) => {
  await ev(() => { const g = __game; g.actions.newGame({ name: 'آرش', parrotName: 'پیکو' }); });
  await sim(1.5);
  await ev(() => { const g = __game; g.ui.dialog?.cutscene?.(false); g.cameraCtl.cinematic = null; if (g.mode === 'cutscene') { g.mode = 'foot'; g.touch.setMode('foot'); g.ui.hud.setVisible(true); } g.sys.progress?.skipTutorial?.(); });
  await sim(0.5);
  await shot('fx-base-foot');
  await ev(() => { const g = __game; g.player.setPos(-20, 0, 170, 0); });
  await sim(1.5);
  await shot('fx-base-swim');
  await ev(() => { const g = __game; g.boardShip(true); });
  await sim(2);
  await shot('fx-base-ship');
};
