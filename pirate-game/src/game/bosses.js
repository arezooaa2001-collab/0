// Non-ship bosses: the giant cute octopus (chapter 7). Cannon balls "tickle" it; it slams tentacles near the
// ship (splashes + bumps), gets dizzy, waves a white flag when defeated and sinks away laughing.
// Integrates with Combat as `bossOther` (targetable, hitTest, onCannonHit, hp/maxHp, bossName).
import * as THREE from 'three';
import { clamp } from '../core/util.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

export class Bosses {
  constructor(game) { this.name = 'bosses'; this.game = game; this.octo = null; }
  spawnOctopus(x, z) {
    const g = this.game; const A = g.opts.animals; if (!A?.OctopusBoss || this.octo) return null;
    const m = new A.OctopusBoss(); m.group.position.set(x, 0, z); g.scene.add(m.group);
    // rise near the player but not on top of them
    const S = g.ship.pos; const dx = x - S.x, dz = z - S.z; const d = Math.hypot(dx, dz) || 1; const k = Math.min(1, 45 / d);
    m.group.position.set(S.x + dx * k, 0, S.z + dz * k);
    const o = {
      model: m, group: m.group, pos: m.group.position, hp: 700, maxHp: 700, bossName: 'اختاپوس غول‌پیکر', targetable: true, attackT: 4, confused: 0, slow: 0, laughT: 0,
      hitTest: (p) => { if (m.state === 'hidden' || m.state === 'rise' || m.state === 'defeated') return false; const c = m.headCenter(_v); return c.distanceTo(p) < m.radius + 1.4 || (p.y < 2.5 && Math.hypot(p.x - o.pos.x, p.z - o.pos.z) < m.radius + 2); },
      onCannonHit: (b) => this.hit(o, b),
    };
    m.onSlam = (p) => this.slam(o, p);
    m.onSplash = (p, big) => g.particles[big ? 'bigSplash' : 'splash'](p || o.pos, big ? 3 : 1);
    m.onDone = () => { g.scene.remove(m.group); this.octo = null; if (g.sys.combat?.bossOther === o) g.sys.combat.bossOther = null; };
    m.setState('rise'); m.lookTarget = g.ship.pos;
    g.audio.play('octopus'); g.audio.play('bigSplash'); g.cameraCtl.shake(0.8); g.vibrate(120);
    if (g.sys.combat) { g.sys.combat.bossOther = o; g.sys.combat.battleT = 30; }
    this.octo = o; return o;
  }
  hit(o, b) {
    const g = this.game; const m = o.model; if (m.state === 'defeated') return;
    const p = b.pos; g.particles.stars(p, 8); g.particles.hitBonk?.(p); if (b.type === 'color') { g.particles.paint(p); o.confused = 6; }
    if (b.type === 'chain') o.slow = 8;
    o.hp -= b.dmg * (b.type === 'color' ? 0.7 : 1); if (g.sys.combat) g.sys.combat.battleT = 25;
    g.audio.play('hit', { pos: p, vol: 0.8 }); if (Math.random() < 0.6) g.audio.play('octopus', { pos: p, vol: 0.7 });
    g.ui.hud?.toast?.(['😂 قلقلکش اومد!', '🐙 هاهاها!', '🤭 اختاپوس غش‌غش می‌خنده!'][Math.floor(Math.random() * 3)]);
    g.sys.quests?.onEvent?.('bossHit', 'octopus');
    if (o.hp <= 0) this.defeat(o); else m.setState('hit');
  }
  defeat(o) {
    const g = this.game; const m = o.model; o.hp = 0; o.targetable = false; m.setState('defeated');
    const c = m.headCenter(_v); g.particles.colorSmoke(c, 3); g.particles.confetti(c, 2.5); g.particles.fireworks?.(c.clone().setY(c.y + 6));
    g.audio.play('confetti'); g.audio.play('cheer'); g.addXP(400); g.addGold(500); g.stat('bosses');
    g.ui.hud?.banner?.('🐙 اختاپوس تسلیم شد!', 'پرچم سفید را تکان می‌دهد و می‌خندد');
    g.sys.crew?.cheer?.(6); g.sys.quests?.onEvent?.('defeat', 'octopus');
    if (g.sys.combat) g.sys.combat.battleT = 4;
  }
  slam(o, p) {
    const g = this.game; const w = g.ocean.heightAt(p.x, p.z); g.particles.bigSplash(_v2.set(p.x, w, p.z), 2.2); g.audio.play('bigSplash', { pos: p });
    const S = g.ship; const d = Math.hypot(p.x - S.pos.x, p.z - S.pos.z);
    if (d < S.halfLen + 3.5) { S.damage(10 + (o.slow > 0 ? -3 : 0)); g.cameraCtl.shake(0.9); g.vibrate(80); g.ui.hud?.flash?.('rgba(120,180,255,0.3)'); S.roll = (S.roll || 0) + 0.12; if (S.hp <= 0) g.sys.combat?.playerSunk?.(); }
    else g.cameraCtl.shake(0.3);
  }
  update(dt) {
    const o = this.octo; if (!o) return; const g = this.game; const m = o.model; const S = g.ship;
    m.lookTarget = S.pos; o.confused = Math.max(0, o.confused - dt); o.slow = Math.max(0, o.slow - dt);
    const d = Math.hypot(S.pos.x - o.pos.x, S.pos.z - o.pos.z);
    // drift to stay 25–40 m from the ship (keeps the fight readable)
    if (m.state !== 'defeated' && m.state !== 'rise') {
      const want = d > 40 ? 1 : d < 22 ? -1 : 0;
      if (want) { const k = (want * dt * (o.slow > 0 ? 2 : 5)) / Math.max(d, 1); const nx = o.pos.x + (S.pos.x - o.pos.x) * k, nz = o.pos.z + (S.pos.z - o.pos.z) * k; if (g.terrain.heightAt(nx, nz) < -5) { o.pos.x = nx; o.pos.z = nz; } }
      o.pos.y = g.ocean.heightAt(o.pos.x, o.pos.z) * 0.5;
      o.attackT -= dt * (o.slow > 0 ? 0.5 : 1);
      if (o.attackT <= 0 && o.confused <= 0 && d < 34 && g.mode === 'ship') { o.attackT = 3.5 + Math.random() * 2.5; m.attack(_v.copy(S.pos).add(_v2.set((Math.random() - 0.5) * 6, 0, (Math.random() - 0.5) * 6))); }
      if (o.confused > 0 && Math.random() < dt * 2) g.particles.stars(m.headCenter(_v).add(_v2.set(0, 2.5, 0)), 2);
      if (g.sys.combat) g.sys.combat.battleT = Math.max(g.sys.combat.battleT, d < 260 ? 5 : 0);
      // player left: hide again
      if (d > 600) { g.scene.remove(m.group); if (g.sys.combat?.bossOther === o) g.sys.combat.bossOther = null; this.octo = null; if (g.sys.quests) g.sys.quests.bossSpawned = null; return; }
    }
    m.update(dt);
    void clamp;
  }
  reset() { if (this.octo) { this.game.scene.remove(this.octo.group); if (this.game.sys.combat) this.game.sys.combat.bossOther = null; this.octo = null; } }
  load() { this.reset(); }
}
