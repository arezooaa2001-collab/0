// Region pack A interactions: carnival rides + bell striker, badgir tea/merchant, fortress gate/vault, big-tree climb.
// node tests/play.mjs tests/scen/regionsA-play.mjs   (ONLY=carnival,...)
export default async ({ ev, shot: shot0, sim }) => {
  const shot = async (n) => { for (let i = 0; i < 3; i++) { try { return await shot0(n); } catch (e) { console.log('shot retry', n, String(e.message).slice(0, 60)); } } }; // SwiftShader can stall under load
  await ev(() => { const g = __game; g.actions.newGame({ name: 'آرش', parrotName: 'پیکو' }); const d = new Date(); g.state.daily.last = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; if (g.sys.progress) g.sys.progress.dailyAvailable = () => false; });
  await sim(1.0);
  await ev(() => { const g = __game; g.ui.dialog?.cutscene?.(false); g.cameraCtl.cinematic = null; if (g.mode === 'cutscene') { g.mode = 'foot'; g.touch.setMode('foot'); } g.sys.progress?.skipTutorial?.(); g.ui.dialog?.close?.(); g.locks = 0; });
  const only = process.env.ONLY ? process.env.ONLY.split(',') : ['carnival', 'badgir', 'fortress', 'bigtree'];
  const goto = (id, itId, dh = 0) => ev(({ id, itId, dh }) => { const g = __game; const isl = g.world.islandById(id); g.world.decorateNear(isl.x, isl.z, 10); const it = g.world.interactables.find((o) => o.id === itId); if (!it) return 'no ' + itId;
    if (g.mode !== 'foot') { g.mode = 'foot'; g.detachPlayer(); g.touch.setMode('foot'); } g.player.setPos(it.x, (it.y ?? g.terrain.heightAt(it.x, it.z)) + 0.1, it.z, dh); g.cameraCtl.snapBehind(dh, 0.3); g.ui.menus?.close?.(); g.ui.dialog?.close?.(); return 'ok'; }, { id, itId, dh });
  const use = (itId) => ev((itId) => { const g = __game; const it = g.world.interactables.find((o) => o.id === itId); if (!it) return 'none'; if (it.enabled && !it.enabled()) return 'disabled'; it.use(); return { mode: g.mode, locks: g.locks }; }, itId);
  const st = () => ev(() => { const g = __game; const p = g.player.pos, c = g.camera.position; return JSON.stringify({ mode: g.mode, p: [p.x, p.y, p.z].map((v) => +v.toFixed(1)), cam: [c.x, c.y, c.z].map((v) => +v.toFixed(1)), gold: g.state.gold, st: g.player.state }); });
  const hud = (on) => ev((on) => { const g = __game; g.ui.hud.setVisible(on); }, on);
  // walk the player through local-frame waypoints [u, v] of island `id` by steering the joystick (holds 'up' on ropes); returns a short trace
  const walk = (id, pts, maxT = 60, run = false) => ev(({ id, pts, maxT, run }) => { const g = __game; const isl = g.world.islandById(id); const yaw = isl._fy ?? Math.atan2(-isl.x, 420 - isl.z); const c = Math.cos(yaw), s = Math.sin(yaw);
    const W = (u, v) => ({ x: isl.x + u * c + v * s, z: isl.z - u * s + v * c }); const I = g.input; let k = 0, t = 0; const tr = []; let lastY = -99;
    if (run) I.held.add('run');
    while (k < pts.length && t < maxT) { const p = g.player.pos; const w = W(pts[k][0], pts[k][1]); const dx = w.x - p.x, dz = w.z - p.z; const d = Math.hypot(dx, dz);
      if (d < 0.6 && g.player.state !== 'rope') { k++; continue; } const yw = g.cameraCtl.yaw; const ux = dx / (d || 1), uz = dz / (d || 1);
      I.joy.y = ux * Math.sin(yw) + uz * Math.cos(yw); I.joy.x = -ux * Math.cos(yw) + uz * Math.sin(yw); if (g.player.state === 'rope') I.held.add('up'); else I.held.delete('up');
      g.noRender = true; g.update(0.033); g.noRender = false; t += 0.033; if (Math.abs(p.y - lastY) > 2 || tr.length === 0) { tr.push([+t.toFixed(1), k, +p.y.toFixed(1), g.player.state]); lastY = p.y; } }
    I.joy.x = I.joy.y = 0; I.held.delete('up'); I.held.delete('run'); const p = g.player.pos; const dx = p.x - isl.x, dz = p.z - isl.z;
    return JSON.stringify({ reached: k >= pts.length, k, t: +t.toFixed(1), u: +(dx * c - dz * s).toFixed(1), v: +(dx * s + dz * c).toFixed(1), y: +p.y.toFixed(2), st: g.player.state, tr: tr.slice(-12) }); }, { id, pts, maxT, run });
  const place = (id, u, y, v, h = 0) => ev(({ id, u, y, v, h }) => { const g = __game; const isl = g.world.islandById(id); g.world.decorateNear(isl.x, isl.z, 10); const yaw = isl._fy ?? Math.atan2(-isl.x, 420 - isl.z); const c = Math.cos(yaw), s = Math.sin(yaw);
    if (g.mode !== 'foot') { g.mode = 'foot'; g.detachPlayer(); g.touch.setMode('foot'); } g.player.setPos(isl.x + u * c + v * s, y + 0.05, isl.z - u * s + v * c, yaw + h); g.cameraCtl.snapBehind(yaw + h, 0.3); g.ui.menus?.close?.(); g.ui.dialog?.close?.(); return 'ok'; }, { id, u, y, v, h });
  const iuse = (itId) => ev((itId) => { const g = __game; const it = g.interior?.interactables.find((o) => o.id === itId); if (!it) return 'none'; if (it.enabled && !it.enabled()) return 'disabled'; const p = g.player.pos; g.player.setPos(it.x, it.y ?? 0, it.z, g.player.heading); it.use(); return 'used'; }, itId);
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
  // follow the big tree's spiral walkway from segment i0 to i1 (steering a few segments ahead); fails if the player drops off
  const climb = (i0, i1, maxT = 120) => ev(({ i0, i1, maxT }) => { const g = __game; const isl = g.world.islandById('bigtree'); const S = isl._spiral; const yaw = isl._fy; const c = Math.cos(yaw), s = Math.sin(yaw);
    const W = (sg) => { const u = S.TA.u + sg.Rw * Math.sin(sg.th), v = S.TA.v + sg.Rw * Math.cos(sg.th); return { x: isl.x + u * c + v * s, z: isl.z - u * s + v * c, y: S.Y0 + sg.h }; };
    const I = g.input; let k = i0, t = 0, minDy = 0; const tr = [];
    while (k < i1 && t < maxT) { const p = g.player.pos; while (k < i1) { const w = W(S.segs[k]); if (Math.hypot(w.x - p.x, w.z - p.z) < 1.3 && Math.abs(w.y - p.y) < 0.8) k++; else break; }
      const w = W(S.segs[Math.min(k + 3, i1)]); const dx = w.x - p.x, dz = w.z - p.z; const d = Math.hypot(dx, dz) || 1; const yw = g.cameraCtl.yaw;
      I.joy.y = (dx / d) * Math.sin(yw) + (dz / d) * Math.cos(yw); I.joy.x = -(dx / d) * Math.cos(yw) + (dz / d) * Math.sin(yw);
      g.noRender = true; g.update(0.033); g.noRender = false; t += 0.033; const ex = W(S.segs[k]).y; minDy = Math.min(minDy, p.y - ex); if (p.y < ex - 3) break; if ((t * 30 | 0) % 150 === 0) tr.push([+t.toFixed(0), k, +p.y.toFixed(1)]); }
    I.joy.x = I.joy.y = 0; const p = g.player.pos; return JSON.stringify({ reached: k >= i1, k, t: +t.toFixed(1), y: +p.y.toFixed(2), minDy: +minDy.toFixed(2), st: g.player.state, tr }); }, { i0, i1, maxT });
  const hold = (key, maxT, until) => ev(({ key, maxT, until }) => { const g = __game; const I = g.input; let t = 0; I.held.add(key); while (t < maxT) { g.noRender = true; g.update(0.033); g.noRender = false; t += 0.033; if (until === 'notRope' && g.player.state !== 'rope') break; } I.held.delete(key); const p = g.player.pos; return JSON.stringify({ t: +t.toFixed(1), y: +p.y.toFixed(2), st: g.player.state }); }, { key, maxT, until });
  if (only.includes('bigtree')) {
    await ev(() => { __game.sky.hour = 15; });
    const seg = (i) => ev((i) => { const g = __game; const isl = g.world.islandById('bigtree'); g.world.decorateNear(isl.x, isl.z, 10); const S = isl._spiral; const sg = S.segs[i]; return { u: S.TA.u + sg.Rw * Math.sin(sg.th), v: S.TA.v + sg.Rw * Math.cos(sg.th), y: S.Y0 + sg.h, th: sg.th, n: S.segs.length, lands: S.lands.map((l) => [l.i0, l.i1, +l.h.toFixed(2)]) }; }, i);
    const s0 = await seg(0); console.log('spiral', JSON.stringify(s0));
    const L = s0.lands;
    // start on the ground just before the first plank, facing along the walkway
    const sb = await seg(0); console.log('place', await place('bigtree', sb.u - Math.cos(sb.th) * 1.5, 5, sb.v + Math.sin(sb.th) * 1.5, Math.atan2(Math.cos(sb.th), -Math.sin(sb.th))));
    await sim(0.3);
    console.log('climb to L1', await climb(0, L[0][0] + 6, 60)); await shot('rap-tree-l1');
    // bridge to the left pillar tree, then down its rope ladder
    console.log('bridge', await ev(() => { const g = __game; const isl = g.world.islandById('bigtree'); const S = isl._spiral; const L0 = S.lands[0]; const ro = L0.Rw + 1.1 + L0.dx; const th = L0.th0 + 0.045; const thS = L0.th0 - 0.55; return JSON.stringify({ a: [S.TA.u + (ro - 2.2) * Math.sin(th + 0.1), S.TA.v + (ro - 2.2) * Math.cos(th + 0.1)], b: [S.TA.u + 26 * Math.sin(thS), S.TA.v + 26 * Math.cos(thS)] }); }));
    const br = JSON.parse(await ev(() => { const g = __game; const isl = g.world.islandById('bigtree'); const S = isl._spiral; const L0 = S.lands[0]; const ro = L0.Rw + 1.1 + L0.dx; const th = L0.th0 + 0.045; const thS = L0.th0 - 0.55; const a = [S.TA.u + (ro - 0.6) * Math.sin(th), S.TA.v + (ro - 0.6) * Math.cos(th)]; const c0 = [S.TA.u + 26 * Math.sin(thS), S.TA.v + 26 * Math.cos(thS)]; const m = [S.TA.u + (ro - 2.4) * Math.sin(th + 0.12), S.TA.v + (ro - 2.4) * Math.cos(th + 0.12)]; return JSON.stringify({ a, c0, m }); }));
    const dir = [br.c0[0] - br.a[0], br.c0[1] - br.a[1]]; const dl = Math.hypot(dir[0], dir[1]); const pre = [br.c0[0] - dir[0] / dl * 2.0, br.c0[1] - dir[1] / dl * 2.0];
    console.log('walk bridge', await walk('bigtree', [br.m, br.a, pre], 30)); await shot('rap-tree-bridge');
    console.log('ladder top', JSON.stringify(await use('bigtree:ladder0Top')), await hold('down', 15, 'notRope')); await sim(1); console.log('after ladder down', await st());
    console.log('ladder up', JSON.stringify(await use('bigtree:ladder0')), await hold('up', 15, 'notRope')); console.log('after ladder up', await st()); await shot('rap-tree-sat');
    // the rest of the climb
    const sm = await seg(L[0][1]); console.log('place L1 end', await place('bigtree', sm.u, sm.y, sm.v, Math.atan2(Math.cos(sm.th), -Math.sin(sm.th)))); await sim(0.3);
    console.log('climb to L4', await climb(L[0][1], L[3][0] + 8, 160)); await shot('rap-tree-l4');
    console.log('ladder to lookout', JSON.stringify(await use('bigtree:ladder2')), await hold('up', 12, 'notRope')); await sim(0.5); console.log('lookout', await st()); await shot('rap-tree-lookout');
    console.log('telescope', JSON.stringify(await use('bigtree:telescope'))); await sim(1.5); await shot('rap-tree-telescope');
    await sim(2.5); console.log('goto zip', await goto('bigtree', 'bigtree:zip', 0)); await sim(0.3);
    console.log('before zip', await ev(() => { const g = __game; const p = g.player; return JSON.stringify({ action: p.action, seq: !!p.seq, actionT: p.actionT, locks: g.locks, mode: g.mode, st: p.state, cut: !!g.cutscene }); }));
    console.log('zip', JSON.stringify(await use('bigtree:zip'))); await sim(2.5); console.log('zip 2.5s', await st()); await shot('rap-tree-zip1'); await sim(3); await shot('rap-tree-zip2'); await sim(4.5); console.log('zip end', await st()); await shot('rap-tree-zip-end');
  }
  if (only.includes('fortress')) {
    await ev(() => { __game.sky.hour = 16; });
    console.log('place road top', await place('fortress', -54, 24, 2, Math.PI / 2)); await sim(0.3);
    console.log('walk through gate', await walk('fortress', [[-44, 2], [-30, 2], [-20, 2]], 25));
    console.log('gate collider', await ev(() => JSON.stringify([...__game.world.colliders.all].filter((o) => o.id === 'fortGate').map((o) => o.enabled))));
    await shot('rap-fort-inside-gate');
    console.log('walk out (gate closes)', await walk('fortress', [[-26, 8]], 10)); await sim(3);
    console.log('gate collider later', await ev(() => JSON.stringify([...__game.world.colliders.all].filter((o) => o.id === 'fortGate').map((o) => o.enabled))));
    console.log('place stairs', await place('fortress', -32.5, 24, 11.5, 0)); await sim(0.3);
    console.log('climb stairs', await walk('fortress', [[-32.5, 13.2], [-32.5, 24.2], [-32.6, 25.4], [-36, 25.4], [-36, 30], [-30, 34], [-10, 33]], 40));
    await shot('rap-fort-wallwalk');
    console.log('walk wall circuit', await walk('fortress', [[10, 33], [30, 34], [36, 28], [36, 0], [36, -24], [30, -30], [0, -30.5], [-30, -30], [-36, -24], [-36, -10], [-36, 2], [-36, 14]], 90, true));
    // vault
    console.log('goto vault door', await goto('fortress', 'door:fortress_vault', 0)); await sim(0.3);
    console.log('enter', JSON.stringify(await use('door:fortress_vault'))); await sim(2.5); console.log('inside', await st(), await ev(() => __game.interior?.id));
    await shot('rap-vault-enter');
    console.log('painting', await iuse('vaultPainting')); await sim(0.5);
    console.log('wrong lever', await iuse('vaultLever0')); await sim(0.4); await shot('rap-vault-wrong'); await sim(1.6);
    console.log('after reset', await ev(() => JSON.stringify(__game.interior.interactables.filter((o) => o.id.startsWith('vaultLever')).map((o) => o.enabled()))));
    for (const i of [1, 2, 0]) { console.log('lever', i, await iuse('vaultLever' + i)); await sim(0.6); }
    await sim(3); console.log('solved', await ev(() => JSON.stringify(__game.state.opened)));
    await shot('rap-vault-open');
    const g0 = await ev(() => __game.state.gold);
    console.log('chest', await iuse('vaultChest')); await sim(2); console.log('gold', g0, '->', await ev(() => __game.state.gold));
    await shot('rap-vault-chest');
    console.log('chest again', await iuse('vaultChest'));
    console.log('exit', await ev(() => { __game.exitInterior(true); return __game.mode; })); await sim(1);
    // salute: put the ship in the bay
    console.log('salute', await ev(() => { const g = __game; const isl = g.world.islandById('fortress'); const yaw = isl._fy; const c = Math.cos(yaw), s = Math.sin(yaw); const W = (u, v) => ({ x: isl.x + u * c + v * s, z: isl.z - u * s + v * c });
      const p = W(10, 130); g.ship.pos.set(p.x, 0, p.z); g.ship.heading = yaw + Math.PI; g.mode = 'ship'; g.attachPlayerToHelm(); g.touch.setMode('ship'); const a = W(40, 120), b = W(0, 30); g.debugCam = { pos: new g.camera.position.constructor(a.x, 22, a.z), look: new g.camera.position.constructor(b.x, 29, b.z) }; return g.mode; }));
    await sim(1.6); await shot('rap-fort-salute'); await sim(3); await shot('rap-fort-salute2'); await ev(() => { __game.debugCam = null; });
  }
};
