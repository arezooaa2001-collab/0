// shared helpers for fun-feature scenarios
export async function start(ev, sim, opts = {}) {
  await ev(() => { const g = __game; if (g.sys.progress) g.sys.progress.dailyAvailable = () => false; g.actions.newGame({ name: 'آرش', parrotName: 'پیکو' }); });
  await sim(1.5);
  // the chapter intro may start a moment later (real time): skip it whenever it shows up
  for (let i = 0; i < 4; i++) {
    await ev((kb) => { const g = __game; g.ui.dialog?.cutscene?.(false); g.cameraCtl.cinematic = null; if (g.mode === 'cutscene') { g.mode = 'foot'; g.touch.setMode('foot'); g.ui.hud.setVisible(true); } g.sys.progress?.skipTutorial?.(); g.input.usingTouch = !kb; }, !!opts.keyboard);
    await sim(0.5); await new Promise((r) => setTimeout(r, 350));
  }
  await ev(() => { const g = __game; if (g.mode === 'cutscene') { g.mode = 'foot'; g.touch.setMode('foot'); g.ui.hud.setVisible(true); } g.ui.dialog?.e?.card?.classList.add('hidden'); });
}
export const tap = (ev, a, dt = 0.05) => ev(({ a, dt }) => { const g = __game; g.input.press(a); g.update(dt); g.input.release(a); return g.mode; }, { a, dt });
export const clean = (ev) => ev(() => { document.querySelectorAll('.toast').forEach((t) => t.remove()); __game.ui.dialog?.e?.card?.classList.add('hidden'); });
