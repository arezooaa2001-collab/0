// Named townspeople: placement check, close-ups, conversations (portraits + choices), and three side quests
// accepted and completed end-to-end (soup fetch, kite pickup, letters to deliver) plus a favour.
export default async ({ ev, shot, sim }) => {
  await ev(() => { const g = __game; if (g.sys.progress) g.sys.progress.dailyAvailable = () => false; /* before newGame: onStart schedules the popup */ g.actions.newGame({ name: 'آرش', parrotName: 'پیکو' }); });
  await sim(1.0);
  const calm = () => ev(() => { const g = __game; g.ui.dialog?.cutscene?.(false); g.cameraCtl.cinematic = null; if (g.mode === 'cutscene') { g.mode = 'foot'; g.touch.setMode('foot'); } g.sys.progress?.skipTutorial?.(); g.ui.menus?.close?.(); g.paused = false; });
  await calm(); await ev(() => __game.ui.dialog?.close?.());
  const log = async (label, fn, arg) => console.log(label, JSON.stringify(await ev(fn, arg)));
  await log('placement', () => __game.sys.people.debugInfo().filter((n) => n.y > n.terrain + 1.2 || n.terrain < 0.2 || Math.hypot(n.x, n.z) > 2340).map((n) => n.id + ' y' + n.y + ' t' + n.terrain));
  await log('pickups off land / out of bounds', () => __game.sys.people.pickups.filter((p) => __game.terrain.heightAt(p.x, p.z) < 0.2 || Math.hypot(p.x, p.z) > 2340).map((p) => p.q.id + '#' + p.i + ' t' + __game.terrain.heightAt(p.x, p.z).toFixed(1)));
  await log('people', () => __game.sys.people.debugInfo().map((n) => `${n.id}@${n.x},${n.z}`).join(' '));
  // teleport next to someone and look at them
  const visit = async (id, shotName, { hour = 11, dist = 3.2, side = 0.6, camH = 1.9, secs = 2 } = {}) => {
    await ev(({ id, hour, dist, side, camH }) => {
      const g = __game; const n = g.sys.people.byId[id]; g.sky.hour = hour; g.ui.hud.setVisible(true);
      const a = n.home.rot + side; const px = n.x + Math.sin(a) * dist, pz = n.z + Math.cos(a) * dist;
      g.world.decorateNear(n.x, n.z, 300); g.player.setPos(px, g.terrain.heightAt(px, pz) + 0.3, pz, Math.atan2(n.x - px, n.z - pz));
      const V = g.camera.position.constructor; const cx = n.x + Math.sin(a - 0.5) * (dist + 2.6), cz = n.z + Math.cos(a - 0.5) * (dist + 2.6);
      g.debugCam = { pos: new V(cx, n.y + camH + 0.8, cz), look: new V(n.x, n.y + 1.0, n.z) };
    }, { id, hour, dist, side, camH });
    await sim(secs); if (shotName) await shot(shotName);
  };
  const talk = async (id) => { await ev((id) => { const g = __game; g.ui.dialog?.close?.(); g.sys.npcs.talk(id); }, id); await sim(0.4); };
  const dlg = () => ev(() => { const D = __game.ui.dialog; return { open: D.isOpen, who: D.curWho, lines: (D.lines || []).map((l) => l.text).slice(0, 3), choices: (D.choices || []).map((c) => c.text) }; });
  const finish = async () => { await ev(() => { const D = __game.ui.dialog; for (let i = 0; i < 12 && D.isOpen && !D.choices; i++) { D.endType?.(); D.finish(); } }); await sim(0.2); };
  const choose = async (re) => { const r = await ev((re) => { const D = __game.ui.dialog; D.endType?.(); const i = (D.choices || []).findIndex((c) => new RegExp(re).test(c.text)); if (i < 0) return 'no choice ' + re + ' in ' + (D.choices || []).map((c) => c.text).join('|'); const c = D.choices[i]; D.close(); c.onPick(); return c.text; }, re); console.log('choose', r); await sim(0.3); };
  const side = (id) => ev((id) => JSON.stringify(__game.state.side[id] || null), id);
  const skip = async () => { await ev(() => { const D = __game.ui.dialog; D.endType?.(); D.idx = D.lines.length - 1; D.endType?.(); }); await sim(0.2); };

  // ---- close-ups around the port by day
  for (const id of ['fereydoun', 'nava', 'raha', 'parastoo', 'nazanin', 'darya']) await visit(id, 'pp-' + id, { secs: 1.5 });
  // ---- first conversation: hello → menu (portrait + choices)
  await visit('fereydoun', null);
  await talk('fereydoun'); await shot('pp-talk-fereydoun-hello'); console.log('dlg', JSON.stringify(await dlg()));
  await finish(); console.log('menu', JSON.stringify(await dlg())); await skip(); await shot('pp-talk-fereydoun-menu');
  await choose('گپ'); await skip(); console.log('chat', JSON.stringify(await dlg()));
  await choose('از خودت'); await finish(); console.log('lore→menu', JSON.stringify(await dlg()));

  // ---- QUEST 1: soup (fetch). accept via the dialogue tree, gather items, turn in
  await choose('کاری از دستم'); await finish(); await skip(); console.log('offer', JSON.stringify(await dlg())); await shot('pp-soup-offer');
  await choose('قبول'); console.log('soup accepted', await side('tlSoup'));
  await log('quest log', () => __game.sys.quests.questInfo().side.filter((s) => s.id.startsWith('tl')).map((s) => `${s.id}:${s.state}:${s.progress}/${s.goal}`));
  await log('compass', () => __game.sys.quests.target());
  await ev(() => { const g = __game; g.addItem('sardine', 2); g.addItem('tuna', 1); g.addItem('fruit', 2); g.addItem('spice', 1); });
  const gold0 = await ev(() => __game.state.gold);
  await talk('fereydoun'); console.log('turn-in', JSON.stringify(await dlg())); await shot('pp-soup-thanks'); await finish(); await sim(0.5);
  console.log('soup', await side('tlSoup'), 'gold +', (await ev(() => __game.state.gold)) - gold0, 'meal', await ev(() => __game.state.inv.meal || 0), 'fish left', await ev(() => (__game.state.inv.sardine || 0) + (__game.state.inv.tuna || 0)));
  await shot('pp-soup-done');

  // ---- favour: fish for a meal
  await ev(() => __game.addItem('mackerel', 2)); await talk('fereydoun'); await skip(); await choose('غذای داغ'); console.log('favour', JSON.stringify(await dlg()), 'meal', await ev(() => __game.state.inv.meal || 0));
  await finish();

  // ---- QUEST 2: letters (mail) — deliver to the two named recipients, then back to parastoo
  await visit('parastoo', null); await talk('parastoo'); await finish(); await skip(); await choose('کاری از دستم'); await finish(); await choose('قبول');
  const mail = JSON.parse(await side('tlMail')); console.log('mail to', mail.to, 'letters', await ev(() => __game.state.inv.postLetter || 0));
  await log('mail target', () => __game.sys.quests.target());
  await sim(0.5); await shot('pp-mail-marks');
  for (const id of mail.to) { await talk(id); console.log('deliver', id, JSON.stringify(await dlg())); await finish(); }
  await talk('parastoo'); await shot('pp-mail-thanks'); await finish(); await sim(0.3);
  console.log('mail', await side('tlMail'), 'letters left', await ev(() => __game.state.inv.postLetter || 0));

  // ---- QUEST 3: lost kite on the twins (pickup → flag → kite act appears in the port)
  await visit('nazanin', null); await talk('nazanin'); await finish(); await skip(); await choose('کاری از دستم'); await finish(); await choose('قبول');
  await log('kite target', () => __game.sys.quests.target());
  await ev(() => { const g = __game; const p = g.sys.people.pickups.find((x) => x.q.id === 'tlKite'); g.world.decorateNear(p.x, p.z, 300); g.player.setPos(p.x + 1.5, g.terrain.heightAt(p.x + 1.5, p.z) + 0.3, p.z, -Math.PI / 2); const V = g.camera.position.constructor; g.debugCam = { pos: new V(p.x + 5, p.y + 3, p.z + 4), look: new V(p.x, p.y, p.z) }; });
  await sim(1.5); await shot('pp-kite-found');
  await ev(() => { const g = __game; const p = g.sys.people.pickups.find((x) => x.q.id === 'tlKite'); p.it.use(); });
  await sim(0.5); console.log('kite', await side('tlKite'), 'item', await ev(() => __game.state.inv.lostKite || 0));
  await visit('nazanin', null); await talk('nazanin'); await finish(); await sim(0.5);
  console.log('kite done', await side('tlKite'), 'flag', await ev(() => !!__game.state.story.flags.tlKite));

  // ---- QUEST 4: garden (5 beds) — plant and turn in, flowers stay
  await visit('rostam', 'pp-rostam', { secs: 1.5 });
  await talk('rostam'); await finish(); await skip(); await choose('کاری از دستم'); await finish(); await choose('قبول');
  await ev(() => { const g = __game; for (const p of g.sys.people.pickups.filter((x) => x.q.id === 'tlGarden')) p.it.use(); });
  await sim(1); await talk('rostam'); await finish(); await sim(0.5); console.log('garden', await side('tlGarden'));
  await ev(() => { const g = __game; const n = g.sys.people.byId.rostam; const V = g.camera.position.constructor; g.debugCam = { pos: new V(n.x + 6, n.y + 7, n.z - 8), look: new V(n.x, n.y, n.z + 4) }; });
  await sim(0.5); await shot('pp-garden-done');

  // ---- islands: a look at everyone else
  for (const id of ['bahar', 'mahtab', 'arman', 'golab', 'kamran', 'pari', 'baran', 'omid', 'sirous', 'zhaleh', 'behrouz']) await visit(id, 'pp-' + id, { secs: 1.2 });
  await talk('sirous'); await skip(); await shot('pp-talk-sirous');
  await finish();
  // ---- night: darya's lanterns (accept + light them)
  await visit('darya', null, { hour: 21.5 }); await talk('darya'); await finish(); await skip(); await choose('کاری از دستم'); await finish(); await choose('قبول');
  await ev(() => { const g = __game; for (const p of g.sys.people.pickups.filter((x) => x.q.id === 'tlLanterns')) p.it.use(); const p = g.sys.people.pickups.find((x) => x.q.id === 'tlLanterns'); const V = g.camera.position.constructor; g.debugCam = { pos: new V(p.x + 8, p.y + 5, p.z + 8), look: new V(p.x, p.y + 1.5, p.z) }; });
  await sim(1.5); await shot('pp-lanterns-night');
  console.log('lanterns', await side('tlLanterns'));
  await log('markers', () => __game.sys.people.markers());
  await log('stats', () => ({ fps: __game.renderer?.info?.render?.calls }));
};
