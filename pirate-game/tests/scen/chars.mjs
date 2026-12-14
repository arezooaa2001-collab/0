// Character close-ups (HUD hidden): hero idle face, hero walking / running, townsfolk crowd, an NPC talking,
// the crew on deck. Used to judge faces, shading, walk cycles and secondary motion.
export default async ({ ev, shot, sim }) => {
  await ev(() => { const g = __game; g.actions.newGame({ name: 'آرش', parrotName: 'پیکو' }); });
  await sim(1.0);
  const hide = () => ev(() => { const g = __game; if (g.mode === 'cutscene' && g.ui.dialog?.onSkip) g.ui.dialog.onSkip(); g.ui.dialog?.cutscene?.(false); g.cameraCtl.cinematic = null; if (g.mode === 'cutscene') { g.mode = 'foot'; g.touch.setMode('foot'); } g.sys.progress?.skipTutorial?.(); g.ui.menus?.close?.(); g.ui.hud.setVisible(false); g.touch.btnWrap.style.visibility = 'hidden'; if (g.touch.joyEl) g.touch.joyEl.style.visibility = 'hidden'; document.querySelectorAll('.toast, .big-banner').forEach((e) => e.remove()); const f = document.querySelector('.fade-black'); if (f) { f.style.transition = 'none'; f.style.opacity = '0'; } });
  await hide(); await ev(() => { const g = __game; g.ui.dialog?.close?.(); g.sky.hour = 10; g.weather.set('sunny', true); });
  const cam = (o) => ev((o) => { const g = __game; const V = g.camera.position.constructor; const p = g.player.pos; const h = o.h ?? g.player.heading;
    const fx = Math.sin(h + (o.yaw || 0)), fz = Math.cos(h + (o.yaw || 0));
    g.debugCam = { pos: new V(p.x + fx * o.d, p.y + o.y, p.z + fz * o.d), look: new V(p.x, p.y + (o.ly ?? 1.4), p.z) }; }, o);
  // ---- hero idle, face close-up
  await ev(() => { const g = __game; g.player.setPos(-35, 2.7, 262, 0.6); g.player.pos.y = g.player.groundAt(-35, 262, 10); g.player.setPos(-35, g.player.pos.y, 262, 0.6); });
  await sim(1.2); await cam({ d: 2.2, y: 1.7, ly: 1.45 }); await sim(0.6); await hide(); await shot('c-face');
  await cam({ d: 4.2, y: 1.5, ly: 0.95, yaw: 0.7 }); await sim(0.3); await shot('c-idle');
  // ---- walking (keyboard forward), side view
  await ev(() => { const g = __game; g.debugCam = null; g.cameraCtl.snapBehind(g.player.heading, 0.25); g.input.held.add('up'); });
  await sim(1.3); await ev(() => { const g = __game; g.input.held.add('up'); }); await cam({ d: 4.5, y: 1.3, ly: 0.9, yaw: 1.45 }); await sim(0.05); await shot('c-walk');
  // ---- running
  await ev(() => { const g = __game; g.player.runToggle = true; g.input.held.add('up'); }); await sim(1.0); await cam({ d: 5, y: 1.4, ly: 0.9, yaw: 1.3 }); await sim(0.05); await shot('c-run');
  await ev(() => { const g = __game; g.player.runToggle = false; g.input.held.delete('up'); }); await sim(0.6);
  // ---- townsfolk crowd: frame the nearest few
  const crowd = await ev(() => { const g = __game; const F = g.sys.npcs.folk; const p = g.player.pos; const s = [...F].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)); const f = s[0]; if (!f) return null;
    g.player.setPos(f.x + 2.5, g.player.groundAt(f.x + 2.5, f.z, 50), f.z, -Math.PI / 2); return { x: f.x, z: f.z }; });
  if (crowd) { await sim(1.5); await ev(() => { const g = __game; const F = g.sys.npcs.folk; const p = g.player.pos; const s = [...F].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)); const f = s[0]; const V = g.camera.position.constructor;
    g.debugCam = { pos: new V(f.x - 4.5, f.group.position.y + 2.0, f.z + 3.2), look: new V(f.x, f.group.position.y + 1.1, f.z) }; }); await sim(0.3); await hide(); await shot('c-folk'); }
  // ---- named NPC talking (Rahim at the market stall)
  await ev(() => { const g = __game; g.debugCam = null; const n = g.sys.npcs.byId.rahim; if (!n) return; const P = n.group.position; const h = n.home.rot; g.player.setPos(P.x + Math.sin(h) * 2.2, P.y, P.z + Math.cos(h) * 2.2, h + Math.PI); });
  await sim(0.8);
  await ev(() => { const g = __game; const n = g.sys.npcs.byId.rahim; if (!n) return; n.talkT = 6; g.ui.dialog.show([{ who: 'rahim', text: 'سلام ناخدا! امروز ماهی تازه داریم، بیا ببین!' }]);
    const P = n.group.position; const h = n.group.rotation.y; const V = g.camera.position.constructor; g.debugCam = { pos: new V(P.x + Math.sin(h + 0.5) * 2.6, P.y + 1.8, P.z + Math.cos(h + 0.5) * 2.6), look: new V(P.x, P.y + 1.4, P.z) }; });
  await sim(0.5); await ev(() => { const g = __game; g.ui.hud.setVisible(false); }); await shot('c-talk');
  await ev(() => { const g = __game; g.ui.dialog.close(); g.debugCam = null; });
  // ---- crew on deck of the ship
  await ev(() => { const g = __game; g.boardShip(true); }); await sim(2.0); await hide();
  await ev(() => { const g = __game; const s = g.ship; s.anchored = true; const V = g.camera.position.constructor; const m = s.model; const fx = Math.sin(s.heading), fz = Math.cos(s.heading); const rx = Math.cos(s.heading), rz = -Math.sin(s.heading);
    g.debugCam = { pos: new V(s.pos.x + rx * 6 + fx * 2, s.bob + m.dm.deck + 3.2, s.pos.z + rz * 6 + fz * 2), look: new V(s.pos.x, s.bob + m.dm.deck + 1, s.pos.z) }; });
  await sim(0.5); await shot('c-crew');
};
