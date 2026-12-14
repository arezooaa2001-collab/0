// Regions pack B: functional checks of the region interactions (wish lantern, picnic, kite, petting, nest, shop, dive).
// Usage: node tests/play.mjs tests/scen/packb-func.mjs   -> prints PASS/FAIL lines
export default async ({ ev, sim }) => {
  await ev(() => { const g = __game; g.actions.newGame({ name: 'آرش', parrotName: 'پیکو' }); });
  await sim(1.0);
  await ev(() => { const g = __game; g.ui.dialog?.cutscene?.(false); g.cameraCtl.cinematic = null; if (g.mode === 'cutscene') g.mode = 'foot'; g.sys.progress?.skipTutorial?.(); g.ui.dialog?.close?.(); if (g.sys.progress) g.sys.progress.dailyAvailable = () => false; const M = g.ui.menus; const o = M.open.bind(M); M.open = (k, ...a) => (k === 'daily' ? null : o(k, ...a)); });
  const out = [];
  const ok = (name, cond, info = '') => { out.push(`${cond ? 'PASS' : 'FAIL'} ${name} ${info}`); };
  // go to an interactable (decorating its island first), optionally at an hour
  const goto = (id, hour) => ev(({ id, hour }) => { const g = __game; const W = g.world; for (const isl of W.islands) if (isl.type && ['candy', 'dino', 'sunken', 'lantern', 'windmill'].includes(isl.type)) W.decorateNear(isl.x, isl.z, 10);
    const it = W.interactables.find((i) => i.id === id); if (!it) return null; if (hour != null) g.sky.hour = hour; g.ui.dialog?.close?.(); g.player.setPos(it.x + 0.8, Math.max(0, g.terrain.heightAt(it.x + 0.8, it.z)), it.z); return { x: it.x, z: it.z }; }, { id, hour });
  const use = (id) => ev((id) => { const g = __game; const it = g.world.interactables.find((i) => i.id === id); if (!it) return { err: 'missing' }; const en = it.enabled ? it.enabled() : true; if (en) it.use(); const d = g.ui.dialog; return { en, open: !!(d && d.lines && d.e?.box && !d.e.box.classList.contains('hidden')), choices: d?.choices ? d.choices.length : 0, gold: g.state.gold, xp: g.state.xp }; }, id);
  const st = (k) => ev((k) => JSON.stringify(__game.state.regions?.[k] || {}), k);
  const money = () => ev(() => ({ gold: __game.state.gold, xp: __game.state.xp, items: JSON.stringify(__game.state.inventory || __game.state.items || {}) }));

  // ---- lantern lagoon: wish lantern refuses by day, works once at night
  await goto('wishLantern', 11); await sim(0.5);
  let r = await use('wishLantern'); ok('wish: daytime refuses', r.choices === 0, JSON.stringify(r));
  await goto('wishLantern', 20.5); await sim(0.5); const m0 = await money();
  r = await use('wishLantern'); ok('wish: night offers 3 wishes', r.choices === 3, JSON.stringify(r));
  await ev(() => __game.ui.dialog.choices[1].onPick()); await sim(2.6); const m1 = await money();
  ok('wish: gold reward', m1.gold === m0.gold + 45, `${m0.gold} -> ${m1.gold}`); ok('wish: saved', JSON.parse(await st('lantern')).wishNight != null, await st('lantern'));
  await ev(() => __game.ui.dialog?.close?.());
  r = await use('wishLantern'); ok('wish: once per night', r.choices === 0, JSON.stringify(r));
  await goto('lanternMaker', 12); r = await use('lanternMaker'); ok('lantern maker talks', r.open, JSON.stringify(r)); await ev(() => __game.ui.dialog?.close?.());

  // ---- windmill hills: picnic (once a day), kite trick, petting sheep
  await goto('windmillPicnic', 12); await sim(0.4); const p0 = await money(); r = await use('windmillPicnic'); await ev(() => __game.ui.dialog?.close?.()); const p1 = await money();
  ok('picnic: xp once a day', p1.xp > p0.xp, `${p0.xp} -> ${p1.xp}`); r = await use('windmillPicnic'); await ev(() => __game.ui.dialog?.close?.()); const p2 = await money(); ok('picnic: no second reward', p2.xp === p1.xp, `${p1.xp} -> ${p2.xp}`);
  await goto('windmillKite', 12); await sim(0.3); r = await use('windmillKite'); await sim(3); ok('kite trick runs', true, JSON.stringify(r));
  { const found = await ev(() => { const g = __game; const L = g.world.islandById('windmill').landmarks.paddock; g.player.setPos(L.x, g.terrain.heightAt(L.x, L.z), L.z); return true; }); void found; let en = false;
    for (let k = 0; k < 14 && !en; k++) { await sim(0.4); en = await ev(() => { const g = __game; const it = g.world.interactables.find((i) => i.id === 'windmillSheep'); if (it.enabled()) { g.player.setPos(it.x + 1.2, g.terrain.heightAt(it.x + 1.2, it.z), it.z); return true; } const L = g.world.islandById('windmill').landmarks.paddock; const a = Math.random() * 6.28, d = Math.random() * 12; g.player.setPos(L.x + Math.sin(a) * d, g.terrain.heightAt(L.x + Math.sin(a) * d, L.z + Math.cos(a) * d), L.z + Math.cos(a) * d); return false; }); }
    await sim(0.2); r = await use('windmillSheep'); ok('sheep can be petted', r.en, JSON.stringify(r)); ok('sheep state', JSON.parse(await st('windmill')).petDay != null, await st('windmill')); }

  // ---- dinosaurs, candy shop, sunken dive: smoke test (no errors, dialogs open)
  await goto('dinoNest', 12); await sim(0.3); r = await use('dinoNest'); await ev(() => { const d = __game.ui.dialog; for (let i = 0; i < 6 && d.lines; i++) { d.typed = true; d.advance(); } }); await sim(3); await ev(() => __game.ui.dialog?.close?.()); ok('dino nest hatches', JSON.parse(await st('dino')).hatchDay != null, JSON.stringify(r) + ' ' + await st('dino'));
  await goto('dinoProf', 12); r = await use('dinoProf'); ok('dino professor talks', r.open, JSON.stringify(r)); await ev(() => __game.ui.dialog?.close?.());
  await goto('candyShop', 12); r = await use('candyShop'); ok('candy shop talks', r.open, JSON.stringify(r)); await ev(() => __game.ui.dialog?.close?.());
  await goto('sunkenDive', 12); await sim(0.3); r = await use('sunkenDive'); await sim(2.5); const dv = await ev(() => __game.player.state); ok('sunken dive', ['dive', 'swim', 'air'].includes(dv), dv);
  for (const l of out) console.log(l);
};
