// Motion study: short frame sequences (the real-time loop is frozen; each frame is stepped by hand) of the hero
// (walk -> run -> stop, jump & land, turning, idle, swimming), a townsfolk chat, the ship in waves and turning,
// and gulls. Frames go to tests/out/<MPRE>-<seq>-<i>.png; tile them with ImageMagick `montage`.
// Usage: MPRE=after GAME_HTML=... node tests/play.mjs tests/scen/motion.mjs 640 400   (MSEQ=walk,jump to pick)
const PRE = process.env.MPRE || 'm';
const ONLY = process.env.MSEQ ? new Set(process.env.MSEQ.split(',')) : null;
export default async ({ ev, shot }) => {
  await ev(() => { const g = __game; if (g.sys.progress) g.sys.progress.dailyAvailable = () => false; g.actions.newGame({ name: 'آرش', parrotName: 'پیکو' }); if (g.sys.progress) g.sys.progress.pendingDaily = false;
    // freeze the real-time loop: frames are stepped by hand below
    const upd = g.update.bind(g); window.__upd = upd; g.update = (dt) => { if (!window.__hold) upd(dt); }; window.__hold = true; });
  const hide = () => ev(() => { const g = __game; if (g.mode === 'cutscene' && g.ui.dialog?.onSkip) g.ui.dialog.onSkip(); g.ui.dialog?.cutscene?.(false); g.cameraCtl.cinematic = null; if (g.mode === 'cutscene') { g.mode = 'foot'; g.touch.setMode('foot'); } g.sys.progress?.skipTutorial?.(); g.ui.menus?.close?.(); g.ui.dialog?.close?.(); g.ui.hud.setVisible(false); g.touch.btnWrap.style.visibility = 'hidden'; if (g.touch.joyEl) g.touch.joyEl.style.visibility = 'hidden'; document.querySelectorAll('.toast, .big-banner').forEach((e) => e.remove()); g.ui.dialog?.e?.card?.classList.add('hidden'); g.ui.dialog?.e?.sub?.classList.add('hidden'); const f = document.querySelector('.fade-black'); if (f) { f.style.transition = 'none'; f.style.opacity = '0'; } if (g.sys.progress) g.sys.progress.pendingDaily = false; g.paused = false; });
  // step `sec` of game time at 30 fps (no render), then place the camera with camFn and render one frame
  const step = (sec, cam) => ev(({ sec, cam }) => { const g = __game; g.noRender = true; const n = Math.max(1, Math.round(sec / 0.0333)); for (let i = 0; i < n; i++) __upd(sec / n); g.noRender = false;
    const V = g.camera.position.constructor;
    if (cam && cam.kind === 'hero') { const p = g.player.pos; const h = cam.h ?? g.player.heading; const a = h + cam.yaw; const c = window.__camC || (window.__camC = new V()); if (cam.fix) { if (!window.__camFix) window.__camFix = p.clone(); c.copy(window.__camFix); } else c.copy(p);
      g.debugCam = { pos: new V(c.x + Math.sin(a) * cam.d, c.y + cam.y, c.z + Math.cos(a) * cam.d), look: new V(c.x, c.y + cam.ly, c.z) }; }
    else if (cam && cam.kind === 'free') g.debugCam = null;
    __upd(0.0001); return true; }, { sec, cam });
  const seq = async (name, n, dt, cam, each) => { if (ONLY && !ONLY.has(name)) return; for (let i = 0; i < n; i++) { if (each) await each(i); await step(dt, cam); await shot(`${PRE}-${name}-${i}`); } };
  const want = (name) => !ONLY || ONLY.has(name);
  await step(0.6); await hide(); await ev(() => { const g = __game; g.sky.hour = 10; g.weather.set('sunny', true); }); await step(0.4); await hide();
  const home = async () => { await ev(() => { const g = __game; g.debugCam = null; window.__camFix = null; g.input.held.clear(); g.player.runToggle = false; const x = -35, z = 252; g.player.setPos(x, g.player.groundAt(x, z, 50), z, Math.PI - 0.2); g.cameraCtl.snapBehind(Math.PI - 0.2, 0.25); }); await step(0.8); await hide(); };

  // ---- hero: walk -> run -> stop (side view, camera fixed in space)
  if (want('walkrun')) {
    await home(); await ev(() => { __game.input.held.add('up'); }); await step(0.2);
    const cam = { kind: 'hero', yaw: Math.PI / 2, d: 4.6, y: 1.2, ly: 0.9, fix: false };
    await seq('walkrun', 4, 0.12, cam);
    await ev(() => { __game.player.runToggle = true; });
    await seq('walkrun', 0, 0, cam);
    for (let i = 4; i < 9; i++) { await step(0.12, cam); await shot(`${PRE}-walkrun-${i}`); }
    await ev(() => { const g = __game; g.input.held.delete('up'); });
    for (let i = 9; i < 15; i++) { await step(0.1, cam); await shot(`${PRE}-walkrun-${i}`); }
  }
  // ---- hero: jump & land (from standing, camera fixed)
  if (want('jump')) {
    await home(); await ev(() => { window.__camFix = null; });
    const cam = { kind: 'hero', yaw: Math.PI / 2, d: 4.4, y: 1.3, ly: 1.2, fix: true };
    await step(0.05, cam); await shot(`${PRE}-jump-0`);
    await ev(() => { __game.input.pressed.add('jump'); });
    for (let i = 1; i < 14; i++) { await step(0.07, cam); await shot(`${PRE}-jump-${i}`); }
  }
  // ---- hero: running jump (lands with forward momentum)
  if (want('runjump')) {
    await home(); await ev(() => { const g = __game; g.input.held.add('up'); g.player.runToggle = true; }); await step(1.0);
    const cam = { kind: 'hero', yaw: Math.PI / 2, d: 5, y: 1.3, ly: 1.0 };
    await ev(() => { __game.input.pressed.add('jump'); });
    for (let i = 0; i < 12; i++) { await step(0.07, cam); await shot(`${PRE}-runjump-${i}`); }
    await ev(() => { __game.input.held.clear(); __game.player.runToggle = false; });
  }
  // ---- hero: turning hard while running (seen from behind-above)
  if (want('turn')) {
    await home(); await ev(() => { const g = __game; g.input.held.add('up'); g.player.runToggle = true; }); await step(0.8);
    await ev(() => { const g = __game; window.__turnH = g.player.heading; g.input.held.delete('up'); g.input.held.add('left'); });
    const cam = { kind: 'hero', yaw: Math.PI + 0.3, d: 6, y: 3.2, ly: 0.9 };
    for (let i = 0; i < 10; i++) { await ev(() => { const g = __game; g.cameraCtl.yaw = window.__turnH; g.cameraCtl.idle = 0; }); await step(0.08, { ...cam, h: await ev(() => window.__turnH) }); await shot(`${PRE}-turn-${i}`); }
    await ev(() => { __game.input.held.clear(); __game.player.runToggle = false; });
  }
  // ---- hero: idle (weight shift, breathing, looking around) — 8 frames over ~6 s, 3/4 front view
  if (want('idle')) {
    await home(); const cam = { kind: 'hero', yaw: 0.7, d: 3.0, y: 1.4, ly: 1.0 };
    await seq('idle', 15, 0.8, cam);
  }
  // ---- hero: swimming (deep water off the port)
  if (want('swim')) {
    await ev(() => { const g = __game; g.debugCam = null; g.input.held.clear(); const x = -70, z = 150; g.player.setPos(x, g.ocean.heightAt(x, z) - 1.1, z, Math.PI); g.player.enterSwim(); g.cameraCtl.snapBehind(Math.PI, 0.25); g.input.held.add('up'); });
    await step(1.0); await hide();
    const cam = { kind: 'hero', yaw: Math.PI / 2 + 0.6, d: 3.6, y: 2.4, ly: 0.9 };
    await seq('swim', 8, 0.1, cam);
    await ev(() => { __game.input.held.clear(); });
    await seq('tread', 6, 0.15, cam);
  }
  // ---- townsfolk: two strollers meet and chat (seen from the side), the hero stands a few metres away
  if (want('folk')) {
    await home();
    const ok = await ev(() => { const g = __game; const TL = g.sys.townlife; const p = g.player.pos;
      const L = TL.actors.filter((A) => A.K.chat && A.presence === 'in' && A.people[0] && !A.people[0].hidden && !A.people[0].kid).sort((a, b) => Math.hypot(a.people[0].x - p.x, a.people[0].z - p.z) - Math.hypot(b.people[0].x - p.x, b.people[0].z - p.z));
      if (L.length < 2) return false; const A = L[0], B = L[1]; const P = A.people[0], Q = B.people[0];
      Q.x = P.x + 1.3; Q.z = P.z; Q.y = P.y; Q.arrive = null; P.arrive = null; A.K.chat(A, B, TL); A.st.dur = B.st.dur = 60; P.h = Math.PI / 2; Q.h = -Math.PI / 2;
      window.__pair = [P, Q]; g.player.setPos(P.x + 0.65, g.player.groundAt(P.x + 0.65, P.z - 5, 50), P.z - 5, 0); return true; });
    if (ok) {
      await step(1.5);
      const camF = () => ev(() => { const g = __game; const [P, Q] = window.__pair; const V = g.camera.position.constructor; const mx = (P.x + Q.x) / 2, mz = (P.z + Q.z) / 2; g.debugCam = { pos: new V(mx + 0.4, P.y + 1.55, mz + 3.4), look: new V(mx, P.y + 1.05, mz) }; });
      for (let i = 0; i < 12; i++) { await camF(); await step(0.5); await camF(); await step(0.001); await shot(`${PRE}-folk-${i}`); }
    }
  }
  // ---- ship: sailing in a swell and turning (camera fixed beside the ship's path)
  if (want('ship')) {
    await ev(() => { const g = __game; g.debugCam = null; g.boardShip(true); }); await step(1.5); await hide();
    await ev(() => { const g = __game; const s = g.ship; s.pos.x = 300; s.pos.z = 80; s.heading = Math.PI / 2; s.speed = 8; s.sailTarget = 1; s.anchored = false; g.weather.set('windy', true); g.sky.hour = 11; });
    await step(3);
    const shipCam = () => ev(() => { const g = __game; const s = g.ship; const V = g.camera.position.constructor; const rx = Math.cos(s.heading), rz = -Math.sin(s.heading), fx = Math.sin(s.heading), fz = Math.cos(s.heading); g.debugCam = { pos: new V(s.pos.x + rx * 26 + fx * 6, s.bob + 5, s.pos.z + rz * 26 + fz * 6), look: new V(s.pos.x, s.bob + 3, s.pos.z) }; });
    for (let i = 0; i < 8; i++) { await shipCam(); await step(0.25); await shot(`${PRE}-ship-${i}`); }
    // hard turn
    await ev(() => { const g = __game; g.input.held.add('left'); });
    for (let i = 0; i < 8; i++) { await shipCam(); await step(0.35); await shot(`${PRE}-shipturn-${i}`); }
    await ev(() => { const g = __game; g.input.held.clear(); });
    // helm close-up: hero at the wheel while turning
    await ev(() => { const g = __game; g.input.held.add('right'); });
    const helmCam = () => ev(() => { const g = __game; const s = g.ship; const V = g.camera.position.constructor; const hp = s.model.helmPos; const p = s.deckWorld(hp.clone().add(new V(0, 1.2, 0))); const fx = Math.sin(s.heading), fz = Math.cos(s.heading), rx = Math.cos(s.heading), rz = -Math.sin(s.heading); g.debugCam = { pos: new V(p.x - fx * 2.0 + rx * 2.6, p.y + 0.7, p.z - fz * 2.0 + rz * 2.6), look: new V(p.x, p.y - 0.1, p.z) }; });
    for (let i = 0; i < 6; i++) { await helmCam(); await step(0.2); await helmCam(); await step(0.001); await shot(`${PRE}-helm-${i}`); }
    await ev(() => { const g = __game; g.input.held.clear(); });
  }
  // ---- the game's own camera at sea (close view) while the ship rolls and turns: horizon lean, follow
  if (want('shipcam')) {
    await ev(() => { const g = __game; g.debugCam = null; if (g.mode !== 'ship') g.boardShip(true); }); await step(1.0); await hide();
    await ev(() => { const g = __game; const s = g.ship; s.pos.x = 320; s.pos.z = 60; s.heading = 2.2; s.speed = 8; s.sailTarget = 1; s.anchored = false; g.weather.set('storm', true); g.sky.hour = 13; g.cameraCtl.mode = 'close'; g.cameraCtl.snapBehind(s.heading, 0.2); g.cameraCtl.idle = 0; });
    await step(3); await hide();
    await ev(() => { __game.input.held.add('right'); });
    for (let i = 0; i < 10; i++) { await step(0.3); await shot(`${PRE}-shipcam-${i}`); }
    await ev(() => { const g = __game; g.input.held.clear(); g.weather.set('sunny', true); });
  }
  // ---- the game's own camera following a jump off a ledge (landing dip)
  if (want('landcam')) {
    await ev(() => { const g = __game; g.debugCam = null; if (g.mode === 'ship') { g.detachPlayer(); g.mode = 'foot'; g.touch.setMode('foot'); } }); await step(0.5);
    await home(); await ev(() => { const g = __game; g.debugCam = null; g.player.pos.y += 3.5; g.player.onGround = false; g.player.state = 'air'; g.player.fallStart = g.player.pos.y; g.cameraCtl.snapBehind(g.player.heading + 0.9, 0.15); g.cameraCtl.idle = -99; });
    for (let i = 0; i < 12; i++) { await step(0.07); await shot(`${PRE}-landcam-${i}`); }
  }
  // ---- gulls over the port
  if (want('gulls')) {
    await ev(() => { const g = __game; if (g.mode === 'ship') { g.ship.speed = 0; } g.debugCam = null; });
    const found = await ev(() => { const g = __game; const W = g.sys.wildlife; const fl = W.sea.find((a) => a.kind === 'gulls'); if (!fl) return null; window.__gf = fl; if (g.mode === 'ship') { g.ship.pos.x = fl.x + 30; g.ship.pos.z = fl.z + 30; } const V = g.camera.position.constructor; g.debugCam = { pos: new V(fl.x + 30, fl.y + 12, fl.z + 30), look: new V(fl.x, fl.y + 20, fl.z) }; return true; });
    if (found) {
      await step(1.0);
      const gcam = () => ev(() => { const g = __game; const F = window.__gf.model; const V = g.camera.position.constructor; const gp = F.gulls[0].pos; const w = gp.clone().multiply(F.group.scale).add(F.group.position); g.debugCam = { pos: new V(w.x + 2.2, w.y + 0.5, w.z + 2.2), look: w }; });
      for (let i = 0; i < 10; i++) { await gcam(); await step(0.12); await gcam(); await step(0.001); await shot(`${PRE}-gulls-${i}`); }
    }
  }
};
