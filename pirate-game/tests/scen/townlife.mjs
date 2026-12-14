// Town life screenshots: busy port by day, evening and night; port2; beaches & settlements.
const V = (g, x, y, z) => new g.camera.position.constructor(x, y, z);
export default async ({ ev, shot, sim }) => {
  await ev(() => { const g = __game; if (g.sys.progress) g.sys.progress.dailyAvailable = () => false; /* before newGame: onStart schedules the popup */ g.actions.newGame({ name: 'آرش', parrotName: 'پیکو' }); if (g.sys.progress) g.sys.progress.pendingDaily = false; });
  await sim(1.0);
  await ev(() => { const g = __game; g.ui.dialog?.cutscene?.(false); g.cameraCtl.cinematic = null; if (g.mode === 'cutscene') { g.mode = 'foot'; g.touch.setMode('foot'); g.ui.hud.setVisible(true); } g.sys.progress?.skipTutorial?.(); g.ui.dialog?.close?.(); });
  const info = () => ev(() => JSON.stringify(__game.sys.townlife.debugInfo()));
  const at = async (name, hour, px, pz, heading, cam, look, secs = 3) => {
    await ev(({ hour, px, pz, heading, cam, look }) => { const g = __game; g.sky.hour = hour; g.player.setPos(px, g.terrain.heightAt(px, pz) + 0.2, pz, heading); g.debugCam = cam ? { pos: new g.camera.position.constructor(...cam), look: new g.camera.position.constructor(...look) } : null; if (!cam) g.cameraCtl.snapBehind(heading, 0.3); }, { hour, px, pz, heading, cam, look });
    await sim(secs); await ev(() => { const g = __game; g.ui.dialog?.close?.(); if (g.ui.menus?.isOpen?.()) g.ui.menus.close(); if (g.sys.progress) g.sys.progress.pendingDaily = false; g.paused = false; g.ui.hud.setVisible(false); });
    await sim(0.1); console.log(name, await info()); await shot(name);
  };
  await at('tl-port-day-plaza', 10, -35, 252, 0, [-38, 7, 246], [-36, 1.5, 268], 6);
  await at('tl-port-day-market', 10.5, -35, 252, 0, [-12, 6, 250], [-40, 1.5, 268], 3);
  await at('tl-port-day-quay', 11, -30, 246, Math.PI, [-42, 6, 252], [-22, 1, 232], 4);
  await at('tl-port-day-west', 11, -100, 255, 0, [-104, 6, 240], [-88, 1.5, 262], 4);
  await at('tl-port-evening', 19.2, -10, 262, 0, [12, 6, 258], [32, 1.5, 274], 8);
  await at('tl-port-evening-plaza', 19.4, -10, 262, 0, [-38, 7, 246], [-36, 1.5, 268], 3);
  await at('tl-port-night', 23, -20, 250, 0, [-30, 7, 244], [-40, 1.5, 266], 8);
  await at('tl-port-aerial', 10.5, -35, 252, 0, [-30, 70, 175], [-35, 0, 275], 6);
  await at('tl-port2', 10, 1270, -1490, -Math.PI / 2, [1258, 12, -1470], [1285, 2, -1492], 5);
  for (const [id, nm] of [['palm', 'palmBeach'], ['ice', 'iceVillage'], ['jungle', 'jungleCamp'], ['monkey', 'monkeyVisit'], ['flower', 'flowerMeadow'], ['crescent', 'crescentLagoon'], ['shell', 'shellBeach']]) {
    const p = await ev((nm) => { const g = __game; const T = g.sys.townlife.towns.find((t) => t.id === nm); return T ? [T.cx, T.cz, T.frame.yaw || 0] : null; }, nm);
    if (!p) { console.log('no town', nm); continue; }
    const [x, z, yaw] = p; const bx = x - Math.sin(yaw) * 14 + Math.cos(yaw) * 6, bz = z - Math.cos(yaw) * 14 - Math.sin(yaw) * 6;
    await ev(({ x, z }) => { const g = __game; g.world.decorateNear(x, z, 300); }, { x, z });
    await at('tl-' + id, 11, x - Math.sin(yaw) * 3, z - Math.cos(yaw) * 3, yaw, [bx, g_h(x, z) + 9, bz], [x, 1, z], 4);
  }
  function g_h() { return 3; }
};
