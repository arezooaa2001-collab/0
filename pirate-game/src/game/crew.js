// Crew on deck: hired crew (and two deckhands) animate at the ship's crew spots — pulling ropes, loading cannons,
// mopping, scanning with a spyglass. Applies crew skills (navigator speed, carpenter repairs, lookout range),
// gives crew XP, and lights the ship's lantern at night.
import * as THREE from 'three';
import { Character, randomLook } from '../models/character.js';
import { clamp } from '../core/util.js';

const ROLE_ACT = { gunner: 'cannon', navigator: 'spyglass', lookout: 'spyglass', carpenter: 'rope', cook: 'mop' };
const ACT_TOOL = { mop: 'mop', spyglass: 'spyglass', rope: null, cannon: null, row: null };
const DECKHANDS = [{ id: 'dh1', role: 'deckhand', seed: 501 }, { id: 'dh2', role: 'deckhand', seed: 777 }];

export class Crew {
  constructor(game) { this.name = 'crew'; this.game = game; this.members = []; this.ship = null; this.xpT = 0; }
  init() {
    const g = this.game;
    this.light = new THREE.PointLight(0xffb45a, 0, 26, 1.6); this.light.castShadow = false; g.scene.add(this.light);
    this.refresh();
  }
  refresh() {
    const g = this.game; const ship = g.ship; for (const m of this.members) m.char.group.parent?.remove(m.char.group); this.members = [];
    this.ship = ship; if (!ship) return; const spots = ship.model.crewSpots || []; if (!spots.length || ship.type === 'rowboat') { this.applySkills(); return; }
    const crew = [...g.state.crew]; for (const d of DECKHANDS) if (crew.length < 2) crew.push(d);
    const used = new Set();
    for (const c of crew) {
      const want = ROLE_ACT[c.role] || (c.id === 'dh1' ? 'rope' : 'mop');
      let idx = spots.findIndex((s, i) => !used.has(i) && s.act === want); if (idx < 0) idx = spots.findIndex((s, i) => !used.has(i)); if (idx < 0) break; used.add(idx);
      const sp = spots[idx]; const look = randomLook(c.seed || (typeof c.id === 'number' ? c.id : 99) + 7, 'adult');
      if (c.role === 'cook') { look.hat = 'none'; look.apron = 0xffffff; } if (c.role === 'gunner') look.hat = 'bandana'; if (c.role === 'navigator') look.hat = 'tricorn';
      const char = new Character(look, { name: 'crew' }); char.setTool(ACT_TOOL[sp.act] || null); char.play(sp.act === 'row' ? 'idle' : sp.act);
      char.group.position.copy(sp.pos); char.group.rotation.y = sp.act === 'cannon' ? (sp.pos.x > 0 ? Math.PI / 2 : -Math.PI / 2) : sp.act === 'spyglass' ? 0 : sp.act === 'rope' ? (sp.pos.x > 0 ? -Math.PI / 2 : Math.PI / 2) : Math.random() * 6;
      ship.model.root.add(char.group); this.members.push({ c, char, spot: sp, act: sp.act, t: Math.random() * 5, base: char.group.position.clone() });
    }
    this.applySkills();
  }
  applySkills() {
    const g = this.game; const nav = g.state.crew.find((c) => c.role === 'navigator');
    if (g.ship) g.ship.speedMul = nav ? 1 + 0.03 * nav.level : 1;
  }
  lookoutRange() { const l = this.game.state.crew.find((c) => c.role === 'lookout'); return l ? 260 + l.level * 60 : 200; }
  reset() { this.refresh(); }
  load() { this.refresh(); }
  update(dt) {
    const g = this.game; if (g.ship !== this.ship) this.refresh();
    const ship = g.ship; const camD2 = g.camera.position.distanceToSquared(ship.pos); const near = camD2 < 90 * 90; const battle = g.sys.combat?.inBattle?.();
    for (const m of this.members) {
      m.char.group.visible = camD2 < 160 * 160; if (!near) continue;
      m.t += dt; let anim = m.act;
      // in battle everyone mans the cannons; mop guy keeps mopping between shots
      if (battle && m.act !== 'cannon' && m.c.role !== 'cook') anim = m.c.role === 'lookout' || m.c.role === 'navigator' ? 'spyglass' : 'cannon';
      if (g.weather.storm > 0.7 && m.act === 'mop') anim = 'rope';
      // celebrate when the player dances on deck or after a victory
      if (this.cheerT > 0) anim = 'cheer';
      if (m.act === 'mop') { m.char.group.position.x = m.base.x + Math.sin(m.t * 0.35) * 0.9; m.char.group.position.z = m.base.z + Math.sin(m.t * 0.22) * 1.6; m.char.group.rotation.y = Math.cos(m.t * 0.35) > 0 ? Math.PI / 2 : -Math.PI / 2; }
      if (anim === 'mop' && Math.random() < dt * 2) g.particles.bubbles?.(m.char.group.localToWorld(new THREE.Vector3(0, 0.1, 0.6)), 1);
      m.char.setLOD(camD2 > 35 * 35); m.char.play(anim); m.char.deck = ship.tilt; m.char.update(dt, anim === 'mop' ? 0.4 : 0);
    }
    if (this.cheerT > 0) this.cheerT -= dt;
    // crew XP while sailing
    if (g.mode === 'ship' && Math.abs(ship.speed) > 2) { this.xpT += dt; if (this.xpT > 30) { this.xpT = 0; for (const c of g.state.crew) g.sys.combat?.crewXp?.(c, 1); } }
    // ship lantern light at night
    const night = g.sky.night; const lv = g.state.ships[g.state.ship]?.upgrades.lantern || 0; const on = night > 0.25 && !g.inInterior && camD2 < 300 * 300 && g.quality.lights !== 0;
    // keep the light in the scene (toggling visibility would recompile every shader); fade intensity instead
    this.light.visible = g.quality.lights !== 0; if (!on) this.light.intensity = 0;
    if (on) { const m = ship.model; const hp = m.helmPos || new THREE.Vector3(0, m.dm.deck, 0); this.light.position.copy(ship.deckWorld ? ship.deckWorld(new THREE.Vector3(hp.x, hp.y + 2.6, hp.z + 1.2)) : ship.pos); this.light.intensity = clamp((night - 0.25) / 0.5, 0, 1) * (22 + lv * 14) * (0.92 + Math.sin(g.time * 9) * 0.04 + Math.sin(g.time * 23) * 0.03); this.light.distance = 24 + lv * 8; }
  }
  cheer(t = 4) { this.cheerT = t; }
}
