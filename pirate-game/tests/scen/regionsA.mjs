// Region pack A tour: «بندر بادگیر», «شهربازی شادی», «قلعه‌ی ریش‌قرمز», «درخت کهن».
// Sea approach by day, on foot up close, and at night. ONLY=badgir,carnival node tests/play.mjs tests/scen/regionsA.mjs
// Views are in each island's local frame: u = right, v = towards Coral Port (the front), y = absolute height.
const VIEWS = {
  badgir: [
    ['sea', 10.5, { cam: [-70, 26, 360], look: [0, 6, 110] }],
    ['quay', 16, { cam: [34, 7, 178], look: [-6, 5, 132] }],
    ['street', 11, { foot: [0, 2.6, 124, Math.PI] }],
    ['bazaar', 11, { foot: [0, 2.6, 84, Math.PI] }],
    ['caravan', 10, { cam: [14, 9, 33], look: [-2, 3, 18] }],
    ['reservoir', 9.5, { cam: [-27, 12, 48], look: [-44, 6, 78] }],
    ['grove', 9, { cam: [-48, 8, 70], look: [-76, 4, 26] }],
    ['n-sea', 21, { cam: [-50, 20, 300], look: [0, 5, 120] }],
    ['n-street', 21.5, { foot: [0, 2.6, 128, Math.PI] }],
    ['n-bazaar', 21.5, { foot: [0, 2.6, 66, 0] }],
  ],
  carnival: [
    ['sea', 10.5, { cam: [70, 25.6, 300], look: [0, 11.6, 60] }],
    ['entrance', 16, { foot: [0, 4, 152, Math.PI] }],
    ['midway', 11, { cam: [6, 6.1, 112], look: [0, 6.6, 50] }],
    ['wheel', 9.5, { cam: [-12, 7.6, 58], look: [-40, 14.6, 24] }],
    ['carousel', 15, { cam: [12, 6.1, 54], look: [30, 4.6, 36] }],
    ['coaster', 10, { cam: [-14, 13.6, 4], look: [34, 8.6, -58] }],
    ['bigtop', 16.5, { cam: [-6, 6.6, 94], look: [-34, 6.6, 78] }],
    ['bell', 10.5, { foot: [8.6, 4, 68, Math.PI / 2] }],
    ['n-sea', 21, { cam: [60, 23.6, 290], look: [0, 11.6, 50] }],
    ['n-midway', 21.5, { foot: [0, 4, 128, Math.PI] }],
    ['n-wheel', 21, { cam: [-6, 8.6, 64], look: [-40, 16.6, 24] }],
  ],
};
export default async ({ ev, shot, sim }) => {
  await ev(() => { const g = __game; const W = g.world; const T = (window.__decT = {}); const f = W.decorFn; W.decorFn = (isl) => { const a = performance.now(); f(isl); T[isl.id] = +(performance.now() - a).toFixed(1); }; T._pre = [...W.decorated]; });
  await ev(() => { const g = __game; g.actions.newGame({ name: 'آرش', parrotName: 'پیکو' }); const d = new Date(); g.state.daily.last = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; if (g.sys.progress) g.sys.progress.dailyAvailable = () => false; });
  await sim(1.0);
  await ev(() => { const g = __game; g.ui.dialog?.cutscene?.(false); g.cameraCtl.cinematic = null; if (g.mode === 'cutscene') { g.mode = 'foot'; g.touch.setMode('foot'); } g.sys.progress?.skipTutorial?.(); g.ui.dialog?.close?.(); g.locks = 0; });
  const only = process.env.ONLY ? process.env.ONLY.split(',') : Object.keys(VIEWS);
  for (const id of only) {
    const t = await ev((id) => { const g = __game; const isl = g.world.islandById(id); if (!isl) return 'no island'; if (g.world.decorated.has(id)) return 'already'; const a = performance.now(); g.world.decorateNear(isl.x, isl.z, 10); return +(performance.now() - a).toFixed(1); }, id);
    console.log('decorate', id, t, 'ms', JSON.stringify(await ev(() => window.__decT)));
    const vs = (process.env.VIEW ? VIEWS[id].filter((v) => process.env.VIEW.split(',').includes(v[0])) : VIEWS[id]) || [];
    for (const [name, hour, o] of vs) {
      const info = await ev(({ id, hour, o }) => {
        const g = __game; const isl = g.world.islandById(id); const yaw = isl._fy ?? Math.atan2(-isl.x, 420 - isl.z); const c = Math.cos(yaw), s = Math.sin(yaw);
        const W = (u, v) => ({ x: isl.x + u * c + v * s, z: isl.z - u * s + v * c }); const V = g.camera.position.constructor;
        g.sky.hour = hour; g._nightPrev = -1; g.ui.menus?.close?.(); g.ui.dialog?.close?.();
        g.ui.hud.setVisible(false); g.touch.btnWrap.style.visibility = 'hidden'; if (g.touch.joyEl) g.touch.joyEl.style.visibility = 'hidden';
        if (o.cam) { const a = W(o.cam[0], o.cam[2]), b = W(o.look[0], o.look[2]); g.debugCam = { pos: new V(a.x, o.cam[1], a.z), look: new V(b.x, o.look[1], b.z) }; const p = W(o.look[0], o.look[2]); if (g.mode !== 'foot') { g.mode = 'foot'; g.detachPlayer(); g.touch.setMode('foot'); } g.player.setPos(p.x, g.terrain.heightAt(p.x, p.z) - 30, p.z, 0); }
        else { g.debugCam = null; if (g.mode !== 'foot') { g.mode = 'foot'; g.detachPlayer(); g.touch.setMode('foot'); } const p = W(o.foot[0], o.foot[2]); const h = yaw + o.foot[3]; g.player.setPos(p.x, o.foot[1] + 0.1, p.z, h); g.cameraCtl.snapBehind(h, 0.28); }
        return { ok: 1 };
      }, { id, hour, o });
      await sim(o.foot ? 1.2 : 0.4);
      await ev(() => { const g = __game; g.ui.menus?.close?.(); g.ui.dialog?.close?.(); g.update(0.016); });
      if (o.foot) console.log(name, JSON.stringify(await ev(() => { const g = __game; const c = g.camera.position, p = g.player.pos; return { cam: [c.x, c.y, c.z].map(Math.round), pl: [p.x, p.y, p.z].map((v) => +v.toFixed(1)), st: g.player.state, mode: g.mode, fade: g.ui.dialog?.e?.fade?.classList?.contains('on') }; })));
      await shot(`ra-${id}-${name}`); void info;
    }
    await ev(() => { __game.debugCam = null; });
  }
};
