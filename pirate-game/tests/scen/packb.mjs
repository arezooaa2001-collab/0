// Regions pack B tour: frame each landmark of the five add-on regions (candy, dino, sunken, lantern, windmill) by day,
// at night, from the sea and underwater; prints decoration time and the region's own draw calls per view.
// Usage: REG=candy,dino node tests/play.mjs tests/scen/packb.mjs   (VIEWS=name1,name2 to pick views)
export default async ({ ev, shot, sim }) => {
  await ev(() => { const g = __game; g.actions.newGame({ name: 'آرش', parrotName: 'پیکو' }); });
  await sim(1.0);
  await ev(() => { const g = __game; g.ui.dialog?.cutscene?.(false); g.cameraCtl.cinematic = null; if (g.mode === 'cutscene') g.mode = 'foot'; g.sys.progress?.skipTutorial?.(); g.ui.dialog?.close?.(); g.sky.hour = 10.5; if (g.sys.progress) g.sys.progress.dailyAvailable = () => false; { const M = g.ui.menus; const o = M.open.bind(M); M.open = (k, ...a) => (k === 'daily' ? null : o(k, ...a)); }
    const R = g.renderer; const info = R.renderer.info; info.autoReset = false; const r = R.render.bind(R); window.__calls = 0;
    R.render = (dt) => { info.reset(); r(dt); window.__calls = info.render.calls; window.__tris = info.render.triangles; };
    const df = g.world.decorFn; window.__decor = {}; g.world.decorFn = (isl) => { const s = performance.now(); df(isl); window.__decor[isl.id] = Math.round(performance.now() - s); };
  });
  // [name, island, landmark | null, dist, height, yaw offset (rad, from the port direction) | {abs}, look height, hour, mode]
  const V = {
    candy: [
      ['cd-sea', null, 360, 95, 0, 0, 10.5], ['cd-sea-w', null, 300, 60, -1.6, 0, 16.5],
      ['cd-plaza', 'plaza', 32, 11, 0.15, 2, 10.5], ['cd-shop', 'plaza', 14, 4, 0.05, 2, 11], ['cd-ice', 'icecream', 26, 7, 0.7, 4, 12],
      ['cd-pond', 'pond', 24, 9, -0.6, 0, 9.5], ['cd-path', 'beach', 18, 6, 0.0, 2, 15], ['cd-night', 'plaza', 34, 12, 0.3, 2, 22], ['cd-night-sea', null, 300, 70, 0.2, 0, 21.5],
    ],
    dino: [
      ['dn-sea', null, 420, 110, 0, 10, 10.5], ['dn-meadow', 'meadow', 52, 16, 0.2, 4, 10], ['dn-close', 'meadow', 22, 5, -0.6, 3, 15.5], ['dn-nest', 'nest', 11, 4.5, 0.5, 0.5, 11],
      ['dn-dig', 'dig', 22, 9, 0.9, 0, 12], ['dn-volcano', 'volcano', 160, 30, 0.6, -10, 13], ['dn-night', 'meadow', 48, 14, 0.2, 3, 22.5],
    ],
    sunken: [
      ['sk-sea', null, 330, 70, 0, -4, 10.5], ['sk-ship', 'plaza', 70, 9, 0.0, -3, 11], ['sk-top', 'plaza', 14, 22, 0.4, 0, 12], ['sk-islet', 'pier', 30, 9, 1.2, 2, 15],
      ['sk-under', 'plaza', 15, 2.3, 0.3, 1.6, 11, 'under'], ['sk-under-temple', 'temple', 17, 3.2, 0, 3, 12, 'under'], ['sk-under-amph', 'amph', 18, 4.5, 0.2, 0, 12, 'under'],
      ['sk-night', 'plaza', 15, 2.3, 0.3, 1.6, 22, 'under'], ['sk-night-sea', null, 260, 50, 0.3, -4, 21.5],
    ],
    lantern: [
      ['ln-sea', null, 380, 90, 0, 0, 10.5], ['ln-hut', 'hut', 16, 4.5, 0.35, 2, 11], ['ln-lagoon', 'lagoon', 46, 12, 0.6, 0, 15.5], ['ln-dusk', 'pier', 16, 4, 0.5, 3, 19],
      ['ln-night', 'lagoon', 46, 12, 0.4, 4, 21.5], ['ln-jelly', 'lagoon', 10, -1.2, 0.3, -1.4, 22, 'under'], ['ln-night-sea', null, 300, 60, 0.2, 0, 21],
    ],
    windmill: [
      ['wm-sea', null, 420, 80, 0, 10, 10.5], ['wm-farm', 'farm', 40, 12, 0.4, 3, 10], ['wm-tulips', 'tulips', 36, 8, 0.5, 2, 16], ['wm-picnic', 'picnic', 12, 4, 0.2, 1, 11],
      ['wm-view', 'picnic', 120, 3.2, 0.25, -14, 17.5, 'from'], ['wm-paddock', 'paddock', 26, 8, 0.3, 1, 9.5], ['wm-mill', 'mill1', 30, 6, 0.1, 9, 12], ['wm-night', 'farm', 40, 14, 0.5, 3, 22], ['wm-night-sea', null, 380, 70, 0.2, 10, 21.5],
    ],
  };
  const regs = (process.env.REG || 'candy').split(','); const only = process.env.VIEWS ? process.env.VIEWS.split(',') : null;
  for (const id of regs) {
    for (const [name, key, dist, h, side, lookH, hour, extra] of V[id] || []) {
      if (only && !only.includes(name)) continue;
      const info = await ev(({ id, key, dist, h, side, lookH, hour, extra }) => {
        const g = __game; const W = g.world; const isl = W.islandById(id); if (!isl) return { err: 'no island ' + id };
        g.ui.dialog?.cutscene?.(false); g.cameraCtl.cinematic = null; if (g.mode === 'cutscene') g.mode = 'foot';
        W.decorateNear(isl.x, isl.z, 10);
        const lm = key ? isl.landmarks?.[key] : null; if (key && !lm) return { err: 'no landmark ' + key, keys: Object.keys(isl.landmarks || {}) };
        const tx = lm ? lm.x : isl.x, tz = lm ? lm.z : isl.z; const ty = lm ? (lm.y ?? g.terrain.heightAt(tx, tz)) : 0;
        const yaw = (lm && lm.yaw != null ? lm.yaw : Math.atan2(-isl.x, 420 - isl.z)) + side;
        const cx = tx + Math.sin(yaw) * dist, cz = tz + Math.cos(yaw) * dist;
        const cy = extra === 'under' ? ty + h : Math.max(g.terrain.heightAt(cx, cz) + 2, ty + h);
        g.sky.hour = hour;
        const Vc = g.camera.position.constructor;
        const pd = extra === 'under' ? dist + 4 : Math.min(8, dist * 0.3); g.player.setPos(tx + Math.sin(yaw) * pd, 0, tz + Math.cos(yaw) * pd, yaw + Math.PI);
        g.player.pos.y = Math.max(0, g.terrain.heightAt(g.player.pos.x, g.player.pos.z));
        g.debugCam = extra === 'from' ? { pos: new Vc(tx - Math.sin(yaw) * 2, ty + h, tz - Math.cos(yaw) * 2), look: new Vc(cx, ty + lookH, cz) } : { pos: new Vc(cx, cy, cz), look: new Vc(tx, ty + lookH, tz) };
        g.ui.hud.setVisible(false); g.touch.btnWrap.style.visibility = 'hidden'; if (g.touch.joyEl) g.touch.joyEl.style.visibility = 'hidden'; g.ui.menus?.close?.();
        return { t: [tx, ty, tz].map((v) => +v.toFixed(1)), cam: [cx, cy, cz].map(Math.round), decorMs: window.__decor[id] };
      }, { id, key, dist, h, side, lookH, hour, extra });
      if (info.err) { console.log(name, JSON.stringify(info)); continue; }
      await sim(1.2); await sim(0.6); await ev(() => __game.ui.menus?.close?.());
      // region-only draw calls: total minus total with the island's decoration hidden
      const calls = await ev((id) => { const g = __game; const isl = g.world.islandById(id); const a = window.__calls, ta = window.__tris; isl.meshes.deco.visible = false; g.renderer.render(0); const b = window.__calls, tb = window.__tris; isl.meshes.deco.visible = true; g.renderer.render(0); return { calls: a, region: a - b, tris: ta, regionTris: ta - tb }; }, id);
      console.log(name, JSON.stringify({ ...info, ...calls }));
      await shot(name);
    }
  }
};
