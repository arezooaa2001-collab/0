// Sea traffic: merchants & fishing boats — close-ups, crews waving, hailing a merchant to trade, nets & gulls,
// the minimap dots, a head-on pass (the player is never blocked), a long run (nobody gets stuck), update cost.
export default async ({ ev, shot, sim }) => {
  const closeAll = () => ev(() => { const g = __game; g.ui.dialog?.close?.(); if (g.ui.map?.isOpen) g.ui.map.close(); if (g.ui.menus?.isOpen?.()) g.ui.menus.close(); if (g.sys.progress) g.sys.progress.pendingDaily = false; g.paused = false; });
  await ev(() => { const g = __game; if (g.sys.progress) g.sys.progress.dailyAvailable = () => false; /* before newGame: onStart schedules the popup */ g.actions.newGame({ name: 'آرش', parrotName: 'پیکو' }); if (g.sys.progress) g.sys.progress.pendingDaily = false; });
  await sim(1.0); await closeAll();
  await ev(() => { const g = __game; g.ui.dialog?.cutscene?.(false); g.cameraCtl.cinematic = null; if (g.mode === 'cutscene') { g.mode = 'foot'; g.touch.setMode('foot'); } g.sys.progress?.skipTutorial?.(); });
  const info = async (label) => console.log(label, JSON.stringify(await ev(() => __game.sys.seatraffic.debugInfo())));
  await info('start');
  await ev(() => { const g = __game; g.boardShip(true); }); await sim(1.5); await closeAll();
  const S = (fn, a) => ev(fn, a);
  // ---- next to a merchant: player ship alongside, sailing the same way
  const near = async (idx, side, back, shotName, secs = 3) => {
    await S(({ idx, side, back }) => {
      const g = __game; const v = g.sys.seatraffic.ships[idx]; const s = g.ship; const h = v.heading;
      s.pos.x = v.x + Math.cos(h) * side - Math.sin(h) * back; s.pos.z = v.z - Math.sin(h) * side - Math.cos(h) * back; s.heading = h; s.speed = 0; s.anchored = true; s.sailTarget = 0;
      g.world.decorateNear(v.x, v.z, 400); g.sky.hour = 10.5; g.weather.set('sunny', true);
      const V = g.camera.position.constructor; g.debugCam = { pos: new V(s.pos.x + Math.cos(h) * 6 - Math.sin(h) * 22, 12, s.pos.z - Math.sin(h) * 6 - Math.cos(h) * 22), look: new V(v.x, 4, v.z) };
    }, { idx, side, back });
    await sim(secs); await closeAll(); if (shotName) await shot(shotName);
  };
  await near(0, 42, 10, 'st-merchant-galleon');
  await near(1, -40, 0, 'st-merchant-brig');
  // ---- hail: the interactable must be found from the ship, open the trade dialog
  await near(0, 34, 0, null, 1);
  const hail = await S(() => { const g = __game; const it = g.shipInteract(); return it ? it.id + ' ' + it.label : null; }); console.log('ship interact', hail);
  await S(() => { const g = __game; g.debugCam = null; g.cameraCtl.snapBehind(g.ship.heading + 0.9, 0.3); g.addItem('sardine', 3); g.addItem('tuna', 1); g.state.gold = 500; const it = g.shipInteract(); it?.use(); });
  await sim(0.6); await shot('st-hail-shop');
  const dlg = () => S(() => { const D = __game.ui.dialog; return { open: D.isOpen, who: D.curWho, text: D.lines?.[0]?.text, choices: (D.choices || []).map((c) => c.text) }; });
  console.log('shop', JSON.stringify(await dlg()));
  const choose = async (re) => { const r = await S((re) => { const D = __game.ui.dialog; D.endType?.(); const i = (D.choices || []).findIndex((c) => new RegExp(re).test(c.text)); if (i < 0) return 'missing ' + re; const c = D.choices[i]; D.close(); c.onPick(); return c.text; }, re); console.log('choose', r); await sim(0.3); };
  const before = await S(() => ({ gold: __game.state.gold, silk: __game.state.inv.silk || 0, fish: (__game.state.inv.sardine || 0) + (__game.state.inv.tuna || 0) }));
  await choose('ابریشم'); await choose('ابریشم'); await choose('فروش'); await choose('خبر');
  const after = await S(() => ({ gold: __game.state.gold, silk: __game.state.inv.silk || 0, fish: (__game.state.inv.sardine || 0) + (__game.state.inv.tuna || 0) }));
  console.log('trade before', JSON.stringify(before), 'after', JSON.stringify(after), JSON.stringify(await dlg()));
  await shot('st-hail-after');
  await choose('خداحافظ'); await sim(0.5);
  console.log('merchant stopped while hailed', JSON.stringify(await S(() => { const v = __game.sys.seatraffic.ships[0]; return { speed: v.speed.toFixed(2), hailed: __game.sys.seatraffic.hailed === v }; })));
  // ---- fishing boats at work: net + gulls
  const fi = await S(() => __game.sys.seatraffic.ships.findIndex((v) => v.kind === 'fisher' && !v.row));
  await S((fi) => { const v = __game.sys.seatraffic.ships[fi]; v.state = 'fish'; v.stateT = 0; v.fishFor = 60; v.speed = 0; v.target = 0; }, fi);
  await near(fi, 26, -6, 'st-fisher-net', 4);
  const ri = await S(() => __game.sys.seatraffic.ships.findIndex((v) => v.kind === 'fisher' && v.row));
  await near(ri, 16, 4, 'st-fisher-rowboat', 3);
  // ---- crews wave at the player's ship (close pass)
  await near(1, 22, 0, null, 0.5);
  await S(() => { const g = __game; const v = g.sys.seatraffic.ships[1]; const V = g.camera.position.constructor; g.sys.seatraffic.hailed = v; v.speed = 0; v.waveCD = 0; const h = v.heading; g.debugCam = { pos: new V(v.x + Math.cos(h) * 15 + Math.sin(h) * 3, 10.5, v.z - Math.sin(h) * 15 + Math.cos(h) * 3), look: new V(v.x, 3, v.z) }; });
  await sim(1.2); await shot('st-crew-wave'); await S(() => { __game.sys.seatraffic.hailed = null; });
  // ---- minimap + map dots
  await S(() => { const g = __game; g.debugCam = null; g.cameraCtl.snapBehind(g.ship.heading, 0.3); }); await sim(0.5); await shot('st-minimap');
  await S(() => { __game.ui.map?.open?.(); }); await sim(0.3); await shot('st-map'); await closeAll();
  // ---- head-on: player ship sails straight at a merchant; must keep going (only traffic gets pushed)
  const head = await S(() => {
    const g = __game; const v = g.sys.seatraffic.ships[2]; const s = g.ship; const h = v.heading;
    s.pos.x = v.x + Math.sin(h) * 120; s.pos.z = v.z + Math.cos(h) * 120; s.heading = h + Math.PI; s.anchored = false; s.sailTarget = 1; s.speed = 8; return { x: s.pos.x, z: s.pos.z, h: s.heading, vx: v.x, vz: v.z };
  });
  let minD = 1e9, path = 0, last = head;
  for (let k = 0; k < 40; k++) {
    const r = await S(() => { const g = __game; g.ship.sailTarget = 1; g.ship.anchored = false; for (let i = 0; i < 10; i++) g.update(0.05); const v = g.sys.seatraffic.ships[2]; return { x: g.ship.pos.x, z: g.ship.pos.z, d: Math.hypot(v.x - g.ship.pos.x, v.z - g.ship.pos.z), sp: g.ship.speed }; });
    minD = Math.min(minD, r.d); path += Math.hypot(r.x - last.x, r.z - last.z); last = r;
  }
  console.log('head-on: player travelled', path.toFixed(1), 'm in 20 s; closest approach', minD.toFixed(1), 'm');
  // control: the same 20 s from the same start with that merchant far away (same wind) — the distances should match
  await S((head) => { const g = __game; const v = g.sys.seatraffic.ships[2]; v.x = head.x + 4000; v.z = head.z; const s = g.ship; s.pos.x = head.x; s.pos.z = head.z; s.heading = head.h; s.speed = 8; s.anchored = false; s.sailTarget = 1; }, head);
  let path2 = 0, last2 = head;
  for (let k = 0; k < 40; k++) { const r = await S(() => { const g = __game; g.ship.sailTarget = 1; g.ship.anchored = false; for (let i = 0; i < 10; i++) g.update(0.05); return { x: g.ship.pos.x, z: g.ship.pos.z }; }); path2 += Math.hypot(r.x - last2.x, r.z - last2.z); last2 = r; }
  console.log('head-on control (no merchant):', path2.toFixed(1), 'm in 20 s');
  await S((head) => { const v = __game.sys.seatraffic.ships[2]; v.x = head.vx; v.z = head.vz; }, head);
  // ---- long run: everyone keeps moving and stays in water
  const p0 = await S(() => __game.sys.seatraffic.ships.map((v) => [v.x, v.z]));
  await S(() => { const g = __game; g.ship.anchored = true; g.ship.sailTarget = 0; g.mode = 'foot'; g.detachPlayer?.(); g.player.setPos(-35, 3, 260, 0); });
  for (let k = 0; k < 12; k++) await sim(50, 0.1);
  const p1 = await S(() => __game.sys.seatraffic.ships.map((v) => [v.x, v.z, __game.terrain.heightAt(v.x, v.z)]));
  console.log('long run moved', JSON.stringify(p1.map((p, i) => Math.round(Math.hypot(p[0] - p0[i][0], p[1] - p0[i][1])))), 'depths', JSON.stringify(p1.map((p) => +p[2].toFixed(1))));
  await info('after 600 s');
  // ---- update cost (port, on foot): seatraffic.update per frame
  const cost = await S(() => { const g = __game; const T = g.sys.seatraffic; const t0 = performance.now(); for (let i = 0; i < 300; i++) T.update(0.016); return ((performance.now() - t0) / 300).toFixed(3); });
  console.log('seatraffic.update ms/frame (port, on foot)', cost);
};
