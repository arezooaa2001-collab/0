// Curated gameplay screenshots (HUD on): title, sailing by day, port, island, combat, night, storm, interiors.
export default async ({ ev, shot, sim, wait }) => {
  await shot('s-title');
  await ev(() => { const g = __game; g.actions.newGame({ name: 'آرش', parrotName: 'پیکو' }); });
  await sim(1.0);
  // the chapter-1 intro starts on a real-time timer after a new game: wait for it, then skip it like a player would
  const skipCine = () => ev(() => { const g = __game; if (g.mode === 'cutscene' && g.ui.dialog?.onSkip) g.ui.dialog.onSkip(); return g.mode !== 'cutscene' && !document.querySelector('#ui.cine'); });
  for (let i = 0; i < 30; i++) { await wait(200); if (await ev(() => __game.mode === 'cutscene')) break; }
  for (let i = 0; i < 20 && !(await skipCine()); i++) await sim(0.3);
  await ev(() => { const g = __game; g.ui.dialog?.cutscene?.(false); g.cameraCtl.cinematic = null; if (g.mode === 'cutscene') { g.mode = 'foot'; g.touch.setMode('foot'); g.ui.hud.setVisible(true); } g.sys.progress?.skipTutorial?.(); g.actions.claimDaily?.(); g.ui.dialog?.close?.(); g.ui.menus?.close?.(); g.state.story.chapter = 3; g.state.gold = 1250; g.state.level = 4; });
  const clean = () => ev(() => { const g = __game; if (g.mode === 'cutscene' && g.ui.dialog?.onSkip) g.ui.dialog.onSkip(); g.ui.dialog?.close?.(); g.ui.menus?.close?.(); if (g.ui.map?.isOpen) g.ui.map.close(); g.sys.progress && (g.sys.progress.pendingDaily = false); document.querySelectorAll('.toast, .big-banner').forEach((e) => e.remove()); const c = document.querySelector('.chapter-card'); if (c) c.classList.add('hidden'); const n = document.querySelector('.island-name'); if (n) n.classList.add('hidden'); const f = document.querySelector('.fade-black'); if (f) { f.style.transition = 'none'; f.style.opacity = '0'; } });
  // ---- port plaza on foot (morning)
  await ev(() => { const g = __game; g.sky.hour = 9.5; g.weather.set('sunny', true); g.player.setPos(-35, 2.7, 262, 0.25); g.cameraCtl.snapBehind(0.25, 0.22); });
  await sim(1.5); await clean(); await shot('s-port');
  // ---- sailing out of the harbour
  await ev(() => { const g = __game; g.boardShip(true); }); await wait(1500); await sim(0.5);
  await ev(() => { const g = __game; const s = g.ship; s.pos.x = -60; s.pos.z = 120; s.heading = Math.PI * 0.86; s.anchored = false; s.sailTarget = 1; s.speed = 9; g.cameraCtl.mode = 'close'; g.cameraCtl.snapBehind(s.heading + Math.PI + 0.55, 0.18); g.cameraCtl.idle = -99; g.sky.hour = 10.5; });
  await sim(4); await ev(() => { const g = __game; g.cameraCtl.snapBehind(g.ship.heading + Math.PI + 0.6, 0.16); g.cameraCtl.idle = -99; }); await sim(0.6); await clean(); await shot('s-sailing-day');
  // ---- island: arriving at the jungle waterfall
  await ev(() => { const g = __game; const j = g.world.islandById('jungle'); const wf = j.landmarks.waterfall; const s = g.ship; const sp = g.world.shorePoint(j, wf.pool.x + Math.sin(wf.yaw) * 900, wf.pool.z + Math.cos(wf.yaw) * 900); s.pos.x = sp.water.x - sp.dx * 70; s.pos.z = sp.water.z - sp.dz * 70; s.heading = Math.atan2(sp.dx, sp.dz) + 0.9; s.speed = 3; s.sailTarget = 0.5; g.world.decorateNear(j.x, j.z, 300); g.sky.hour = 12; g.cameraCtl.mode = 'far'; g.cameraCtl.snapBehind(s.heading + 0.2, 0.12); g.cameraCtl.idle = -99; });
  await sim(3); await ev(() => { const g = __game; const j = g.world.islandById('jungle'); const wf = j.landmarks.waterfall; const s = g.ship; const V = g.camera.position.constructor;
    const lx = (s.pos.x + wf.pool.x) / 2, lz = (s.pos.z + wf.pool.z) / 2; const dx = s.pos.x - wf.pool.x, dz = s.pos.z - wf.pool.z; const d = Math.hypot(dx, dz);
    g.debugCam = { pos: new V(s.pos.x + dx / d * 38 + dz / d * 14, 16, s.pos.z + dz / d * 38 - dx / d * 14), look: new V(lx, 14, lz) }; });
  await sim(0.4); await clean(); await shot('s-island'); await ev(() => { __game.debugCam = null; });
  // ---- combat: broadside at a rival pirate ship
  await ev(() => { const g = __game; const s = g.ship; s.pos.x = 300; s.pos.z = 80; s.heading = Math.PI / 2; s.speed = 5; s.sailTarget = 0.6; g.sky.hour = 14; g.cameraCtl.mode = 'far';
    const rx = -Math.cos(s.heading), rz = Math.sin(s.heading); window.__e = g.sys.combat.spawnEnemy('pirate', s.pos.x + rx * 55 + 15, s.pos.z + rz * 55, { heading: s.heading }); });
  await sim(1);
  await ev(() => { const g = __game; const s = g.ship; const e = window.__e; const rx = -Math.cos(s.heading), rz = Math.sin(s.heading); e.ship.pos.x = s.pos.x + rx * 50 + 12; e.ship.pos.z = s.pos.z + rz * 50; e.ship.heading = s.heading; g.cameraCtl.snapBehind(s.heading + Math.PI - 0.9, 0.3); g.cameraCtl.idle = -99; g.sys.combat.playerFire('right'); });
  await ev(() => { const g = __game; const s = g.ship; const e = window.__e; const V = g.camera.position.constructor; const mx = (s.pos.x + e.ship.pos.x) / 2, mz = (s.pos.z + e.ship.pos.z) / 2; const fx = Math.sin(s.heading), fz = Math.cos(s.heading);
    g.debugCam = { pos: new V(mx - fx * 62 + (e.ship.pos.x - s.pos.x) * -0.25, 17, mz - fz * 62 + (e.ship.pos.z - s.pos.z) * -0.25), look: new V(mx, 3, mz) }; });
  await sim(0.55); await ev(() => { const g = __game; const e = window.__e; g.sys.combat.fireFrom(e.ship, 'left', 'normal', 1, [g.ship]); }); await sim(0.3); await clean(); await shot('s-combat'); await ev(() => { __game.debugCam = null; });
  await ev(() => { const g = __game; const C = g.sys.combat; for (const e of [...C.enemies]) C.removeEnemy(e); C.battleT = 0; g.ship.hp = g.ship.maxHp; });
  // ---- night at the port: lanterns, lighthouse beam, stars
  await ev(() => { const g = __game; const s = g.ship; s.pos.x = -120; s.pos.z = 150; s.heading = Math.PI * 1.1; s.speed = 3; s.sailTarget = 0.4; g.sky.hour = 22.3; g.weather.set('sunny', true); g.cameraCtl.mode = 'close'; g.cameraCtl.snapBehind(s.heading + Math.PI + 0.35, 0.12); g.cameraCtl.idle = -99; });
  await sim(3); await ev(() => { const g = __game; g.cameraCtl.snapBehind(g.ship.heading + Math.PI + 0.4, 0.12); g.cameraCtl.idle = -99; }); await sim(0.4); await clean(); await shot('s-night');
  // ---- storm on the open sea
  await ev(() => { const g = __game; const s = g.ship; s.pos.x = 600; s.pos.z = -900; s.heading = 0.7; s.speed = 8; s.sailTarget = 1; g.sky.hour = 16; g.weather.set('storm', true); g.cameraCtl.mode = 'close'; g.cameraCtl.snapBehind(s.heading + 0.4, 0.14); g.cameraCtl.idle = -99; });
  await sim(5); await ev(() => { const g = __game; g.weather.strike?.(g.ship.pos); g.cameraCtl.snapBehind(g.ship.heading + 0.45, 0.14); g.cameraCtl.idle = -99; }); await sim(0.15); await clean(); await shot('s-storm');
  // ---- sunset with rainbow after rain
  await ev(() => { const g = __game; g.weather.set('sunny', true); const s = g.ship; s.pos.x = -300; s.pos.z = 600; s.heading = -1.2; g.sky.hour = 18.4; g.cameraCtl.snapBehind(s.heading + Math.PI * 0.9, 0.1); g.cameraCtl.idle = -99; });
  await sim(3); await clean(); await shot('s-sunset');
};
