// Every named-people side quest, end to end (logic only, few screenshots): accept → do it → turn in → done.
export default async ({ ev, shot, sim }) => {
  await ev(() => { const g = __game; if (g.sys.progress) g.sys.progress.dailyAvailable = () => false; /* before newGame: onStart schedules the popup */ g.actions.newGame({ name: 'آرش', parrotName: 'پیکو' }); });
  await sim(1.0);
  await ev(() => { const g = __game; g.ui.dialog?.cutscene?.(false); g.cameraCtl.cinematic = null; if (g.mode === 'cutscene') { g.mode = 'foot'; g.touch.setMode('foot'); } g.sys.progress?.skipTutorial?.(); g.ui.dialog?.close?.(); g.ui.menus?.close?.(); g.state.gold = 1000; });
  const side = (id) => ev((id) => __game.state.side[id] || null, id);
  const finish = () => ev(() => { const D = __game.ui.dialog; for (let i = 0; i < 12 && D.isOpen && !D.choices; i++) { D.endType?.(); D.finish(); } if (D.isOpen && D.choices) D.close(); });
  const goTo = (x, z) => ev(({ x, z }) => { const g = __game; if (g.mode !== 'foot') { g.mode = 'foot'; g.detachPlayer?.(); } g.world.decorateNear(x, z, 300); g.player.setPos(x, g.terrain.heightAt(x, z) + 0.4, z, 0); }, { x, z });
  const talkTo = async (id) => { const p = await ev((id) => { const n = __game.sys.people.byId[id]; return { x: n.x + 1.5, z: n.z + 1.5 }; }, id); await goTo(p.x, p.z); await sim(0.3); await ev((id) => { __game.ui.dialog?.close?.(); __game.sys.npcs.talk(id); }, id); await sim(0.2); await finish(); await sim(0.3); };
  const accept = async (id) => { await ev((id) => { const g = __game; const q = g.sys.quests; const giver = (q && window.__sq?.(id)) || null; void giver; g.state.story.flags.met = g.state.story.flags.met || {}; q.acceptSide(id); }, id); await sim(0.3); };
  const results = {};
  const done = async (id) => { const s = await side(id); results[id] = s?.state || 'none'; console.log(id, JSON.stringify(s)); };
  const usePickups = async (id, night = false) => {
    const list = await ev((id) => __game.sys.people.pickups.filter((p) => p.q.id === id).map((p) => ({ x: p.x, z: p.z, i: p.i })), id);
    for (const p of list) { await goTo(p.x + 1, p.z + 1); if (night) await ev(() => { __game.sky.hour = 22; }); await sim(0.4); await ev(({ id, i }) => { const P = __game.sys.people.pickups.find((x) => x.q.id === id && x.i === i); P.it.use(); }, { id, i: p.i }); await sim(0.3); }
  };
  // fetch quests
  for (const [id, giver, items] of [['tlSoup', 'fereydoun', { sardine: 3, fruit: 2, spice: 1 }], ['tlSilk', 'zhaleh', { silk: 3 }], ['tlToys', 'behrouz', { pearl: 2, silk: 1 }], ['tlSalmon', 'golab', { salmon: 3 }]]) {
    await accept(id); await talkTo(giver); const early = (await side(id))?.state; // not ready yet → still active
    await ev((items) => { for (const [k, n] of Object.entries(items)) __game.addItem(k, n, false); }, items); await talkTo(giver); await done(id); console.log('  (before items:', early, ')');
  }
  console.log('toys flag', await ev(() => !!__game.state.story.flags.tlToys), 'meals', await ev(() => __game.state.inv.meal || 0));
  // pickups
  for (const [id, giver, night] of [['tlKite', 'nazanin'], ['tlBand', 'nava'], ['tlLanterns', 'darya', true], ['tlGarden', 'rostam'], ['tlTurtles', 'arman'], ['tlOrchid', 'kamran']]) {
    await accept(id); console.log('  target', JSON.stringify(await ev(() => __game.sys.quests.target()))); await usePickups(id, night); if (id === 'tlTurtles') { await sim(3); await shot('pq-turtles-walk'); await sim(20); }
    await ev(() => { __game.sky.hour = 11; }); await talkTo(giver); await done(id);
  }
  console.log('band flag', await ev(() => !!__game.state.story.flags.tlBand), 'kite flag', await ev(() => !!__game.state.story.flags.tlKite));
  // star (telescope at night, then the meteor)
  await accept('tlStar'); await talkTo('mahtab');
  await ev(() => { const g = __game; g.sky.hour = 11; g.sys.people.byId.mahtab.scopeIt.use(); g.ui.dialog.close(); });
  console.log('  day look → seen?', (await side('tlStar')).seen);
  await ev(() => { const g = __game; g.sky.hour = 22.5; }); await sim(0.5); await ev(() => { const g = __game; g.sys.people.byId.mahtab.scopeIt.use(); }); await finish();
  console.log('  night look → seen?', (await side('tlStar')).seen, 'target', JSON.stringify(await ev(() => __game.sys.quests.target())));
  await usePickups('tlStar', true); await ev(() => { __game.sky.hour = 11; }); await talkTo('mahtab'); await done('tlStar');
  // stat (bottles)
  await accept('tlPoems'); console.log('  bottles spawned', await ev(() => __game.sys.people.myBottles.length), 'target', JSON.stringify(await ev(() => __game.sys.quests.target())));
  await ev(() => { const g = __game; for (let i = 0; i < 3; i++) g.stat('bottles'); }); await talkTo('bahar'); await done('tlPoems');
  // event (dance by the monkey king)
  await accept('tlMonkeyDance'); const king = await ev(() => { const L = __game.world.islandById('monkey').landmarks.king; return { x: L.x + 3, z: L.z + 3 }; });
  await goTo(king.x, king.z); for (let i = 0; i < 3; i++) { await ev(() => __game.sys.quests.onEvent('dance')); await sim(0.2); }
  await talkTo('pari'); await done('tlMonkeyDance');
  // anything popped up meanwhile (level-up / achievement panels pause the game)? note it and close it
  const calm = (l) => ev((l) => { const g = __game; const o = { l, paused: g.paused, menu: g.ui.menus?.isOpen?.() ? g.ui.menus.current : null, map: !!g.ui.map?.isOpen, dlg: !!g.ui.dialog?.isOpen, mode: g.mode }; g.ui.dialog?.close?.(); g.ui.menus?.close?.(); if (g.ui.map?.isOpen) g.ui.map.close(); g.paused = false; if (g.mode === 'cutscene') { g.ui.dialog?.cutscene?.(false); g.cameraCtl.cinematic = null; g.mode = 'foot'; g.touch.setMode('foot'); } return o; }, l).then((o) => console.log('  calm', JSON.stringify(o)));
  await calm('before dig');
  // dig (sirous' chest)
  await accept('tlChest'); const site = await ev(() => { const s = __game.sys.treasure.sites.find((x) => x.id === 'tl_tlChest'); return s && { x: s.x, z: s.z }; }); console.log('  chest site', JSON.stringify(site));
  await goTo(site.x, site.z); await sim(0.3); await ev(() => __game.sys.treasure.dig()); await sim(9); await talkTo('sirous'); await done('tlChest');
  await calm('before rival');
  // rival: fail by timeout, then win
  await accept('tlRival'); console.log('  timer', JSON.stringify(await ev(() => __game.sys.quests.timer)));
  await ev(() => { __game.sys.quests.timer.t = 0.05; }); await sim(0.5); console.log('  after timeout', JSON.stringify(await side('tlRival')), 'site left?', await ev(() => !!__game.sys.treasure.sites.find((x) => x.id === 'tl_tlRival')));
  await accept('tlRival'); const rs = await ev(() => { const s = __game.sys.treasure.sites.find((x) => x.id === 'tl_tlRival'); return s && { x: s.x, z: s.z, isl: s.island }; }); console.log('  rival site', JSON.stringify(rs));
  await calm('rival dig'); await goTo(rs.x, rs.z); await sim(0.3); await ev(() => __game.sys.treasure.dig()); await sim(9); await done('tlRival'); console.log('  timer after win', JSON.stringify(await ev(() => __game.sys.quests.timer)));
  // mail
  await accept('tlMail'); const to = (await side('tlMail')).to; for (const id of to) { await ev((id) => { __game.ui.dialog.close(); __game.sys.npcs.talk(id); }, id); await finish(); } await talkTo('parastoo'); await done('tlMail');
  // quest log + save/load round trip
  console.log('log', JSON.stringify(await ev(() => __game.sys.quests.questInfo().side.filter((s) => s.id.startsWith('tl')).map((s) => `${s.id}:${s.state}:${s.progress}/${s.goal}`))));
  const sv = await ev(() => { const g = __game; const r = g.save('slot1'); const r2 = g.load('slot1'); return [r.ok, r2.ok, Object.keys(g.state.side).filter((k) => k.startsWith('tl')).length]; }); console.log('save/load', JSON.stringify(sv));
  console.log('RESULTS', JSON.stringify(results), Object.values(results).filter((s) => s === 'done').length + '/' + Object.keys(results).length);
};
