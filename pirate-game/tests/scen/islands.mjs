// Island tour: frame each landmark with a debug camera and take a clean (HUD-less) screenshot.
export default async ({ ev, shot, sim }) => {
  await ev(() => { const g = __game; g.actions.newGame({ name: 'آرش', parrotName: 'پیکو' }); });
  await sim(1.0);
  await ev(() => { const g = __game; g.ui.dialog?.cutscene?.(false); g.cameraCtl.cinematic = null; if (g.mode === 'cutscene') g.mode = 'foot'; g.sys.progress?.skipTutorial?.(); g.ui.dialog?.close?.(); g.state.time = 10.5; });
  const views = [
    // [name, island, landmark key | null, dist, height, side angle offset, look height]
    ['i-jungle', 'jungle', 'waterfall', 70, 22, 0.5, -14],
    ['i-camp', 'jungle', 'camp', 16, 7, 0.9, 1],
    ['i-temple', 'temple', 'temple', 40, 14, -0.25, 5],
    ['i-skull', 'skull', 'skull', 38, 10, 0.2, 7],
    ['i-crystal', 'crystal', 'cave', 26, 9, 0.4, 2],
    ['i-volcano', 'volcano', null, 330, 90, 0.4, 40],
    ['i-monkey', 'monkey', 'king', 26, 9, 0.6, 2],
    ['i-ice', 'ice', 'village', 34, 12, 0.5, 2],
    ['i-ice2', 'ice', null, 300, 80, 0.2, 10],
    ['i-waterfall', 'jungle', 'waterfall', 60, -8, 0.0, -10],
    ['i-secret', 'secret', 'gate', 40, 14, 0.3, 6],
    ['i-palm', 'palm', null, 170, 45, 0.8, 2],
    ['i-wreck', 'wreck', null, 120, 35, 0.3, 0],
  ];
  const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
  for (const [name, id, key, dist, h, side, lookH] of views) {
    if (only && !only.includes(id)) continue;
    const info = await ev(({ id, key, dist, h, side, lookH }) => {
      const g = __game; const W = g.world; const isl = W.islandById(id); if (!isl) return { err: 'no island ' + id };
      const lm = key ? isl.landmarks?.[key] : null; if (key && !lm) return { err: 'no landmark ' + key, keys: Object.keys(isl.landmarks || {}) };
      const tx = lm ? lm.x : isl.x, tz = lm ? lm.z : isl.z; const ty = lm ? (lm.y ?? g.terrain.heightAt(tx, tz)) : 0;
      // camera in front of the landmark (yaw = facing) or toward the port side for whole-island shots
      const yaw = (lm && lm.yaw != null ? lm.yaw : Math.atan2(-isl.x, 420 - isl.z)) + side;
      const cx = tx + Math.sin(yaw) * dist, cz = tz + Math.cos(yaw) * dist;
      const cy = Math.max(g.terrain.heightAt(cx, cz) + 3, ty + h);
      W.decorateNear(tx, tz, 200); if (isl.hidden) isl.revealed = true;
      const V = g.camera.position.constructor;
      g.player.setPos(tx + Math.sin(yaw) * Math.min(8, dist * 0.3), 0, tz + Math.cos(yaw) * Math.min(8, dist * 0.3), yaw + Math.PI);
      g.player.pos.y = g.terrain.heightAt(g.player.pos.x, g.player.pos.z);
      g.debugCam = { pos: new V(cx, cy, cz), look: new V(tx, ty + lookH, tz) };
      g.ui.hud.setVisible(false); g.touch.btnWrap.style.visibility = 'hidden'; if (g.touch.joyEl) g.touch.joyEl.style.visibility = 'hidden'; g.ui.menus?.close?.();
      return { tx: Math.round(tx), tz: Math.round(tz), ty: +ty.toFixed(1), cam: [cx, cy, cz].map(Math.round) };
    }, { id, key, dist, h, side, lookH });
    console.log(name, JSON.stringify(info));
    if (info.err) continue;
    await sim(1.2); await sim(0.6); await ev(() => __game.ui.menus?.close?.());
    await shot(name);
  }
};
