// Foot planting close-up: finds a spot at the port where the hero's feet stand at different heights (a kerb, a step,
// a slope), stands the hero there side-on and takes a picture. Usage: node tests/play.mjs tests/scen/footik.mjs 640 400
const PRE = process.env.MPRE || 'ik';
export default async ({ ev, shot }) => {
  await ev(() => { const g = __game; if (g.sys.progress) g.sys.progress.dailyAvailable = () => false; g.actions.newGame({ name: 'آرش', parrotName: 'پیکو' }); if (g.sys.progress) g.sys.progress.pendingDaily = false;
    const upd = g.update.bind(g); window.__upd = upd; g.update = (dt) => { if (!window.__hold) upd(dt); }; window.__hold = true; });
  const step = (sec) => ev((sec) => { const g = __game; g.noRender = true; const n = Math.max(1, Math.round(sec / 0.0333)); for (let i = 0; i < n; i++) __upd(sec / n); g.noRender = false; __upd(0.0001); }, sec);
  await step(0.6);
  await ev(() => { const g = __game; if (g.mode === 'cutscene' && g.ui.dialog?.onSkip) g.ui.dialog.onSkip(); g.ui.dialog?.cutscene?.(false); g.cameraCtl.cinematic = null; if (g.mode === 'cutscene') { g.mode = 'foot'; g.touch.setMode('foot'); } g.sys.progress?.skipTutorial?.(); g.ui.menus?.close?.(); g.ui.dialog?.close?.(); g.ui.hud.setVisible(false); g.touch.btnWrap.style.visibility = 'hidden'; if (g.touch.joyEl) g.touch.joyEl.style.visibility = 'hidden'; g.ui.dialog?.e?.card?.classList.add('hidden'); g.sky.hour = 10; g.weather.set('sunny', true); });
  const spots = await ev(() => { const g = __game; const p = g.player; const out = []; const sp = g.space;
    const footGround = (x, z, maxY) => { let y = sp.terrain ? sp.terrain.heightAt(x, z) : (sp.floor ?? 0); if (sp.colliders) { const c = sp.colliders.groundAt(x, z, maxY, 0.06); if (c > y) y = c; } return y; };
    for (let x = -80; x <= 20; x += 0.7) for (let z = 180; z <= 290; z += 0.7) for (const h of [0, Math.PI / 2]) {
      const c = p.groundAt(x, z, 60); if (c < 0.3) continue; const sx = Math.cos(h) * 0.11, sz = -Math.sin(h) * 0.11;
      const l = footGround(x + sx, z + sz, c + 0.45), r = footGround(x - sx, z - sz, c + 0.45); const d = Math.abs(l - r);
      if (d > 0.1 && d < 0.3 && Math.abs(Math.max(l, r) - c) < 0.02) out.push([x, z, h, +d.toFixed(2)]);
    }
    return out.sort((a, b) => b[3] - a[3]).slice(0, 3); });
  console.log('spots', JSON.stringify(spots));
  for (let i = 0; i < spots.length; i++) {
    const [x, z, h] = spots[i];
    await ev(({ x, z, h }) => { const g = __game; if (g.mode === 'cutscene' && g.ui.dialog?.onSkip) g.ui.dialog.onSkip(); g.ui.dialog?.cutscene?.(false); g.cameraCtl.cinematic = null; if (g.mode === 'cutscene') { g.mode = 'foot'; g.touch.setMode('foot'); } g.ui.dialog?.close?.(); g.paused = false; const p = g.player; p.setPos(x, p.groundAt(x, z, 60), z, h); const V = g.camera.position.constructor; const fx = Math.sin(h), fz = Math.cos(h);
      g.debugCam = { pos: new V(x + fx * 2.4 + Math.cos(h) * 0.5, p.pos.y + 0.55, z + fz * 2.4 - Math.sin(h) * 0.5), look: new V(x, p.pos.y + 0.4, z) }; }, { x, z, h });
    await step(1.5); await ev(() => { const g = __game; g.ui.dialog?.e?.card?.classList.add('hidden'); g.ui.dialog?.e?.sub?.classList.add('hidden'); document.querySelectorAll('.toast, .big-banner').forEach((e) => e.remove()); g.ui.hud.setVisible(false); }); await step(0.05); await shot(`${PRE}-${i}`);
  }
};
