// Treasure: dig sites (story X marks, 3-piece treasure maps, hidden sparkling spots), digging with the shovel,
// chests that rise, open and burst with coins & light, message bottles with clues, floating chests at sea,
// sunken chests to dive for.
import * as THREE from 'three';
import { clamp, rng, lerp } from '../core/util.js';
import { GeoBatch, goldMat, woodMat, std } from '../core/materials.js';
import { crate } from '../models/ship.js';
import { ITEMS, TREASURE_TABLES } from '../world/data.js';

const _v = new THREE.Vector3();
function fa(n) { return String(n).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]); }

export class Treasure {
  constructor(game) {
    this.name = 'treasure'; this.game = game; this.sites = []; this.bottles = []; this.floaters = []; this.sunken = []; this.digProgress = null; this.anim = null;
    this.props = game.opts.props || {};
  }
  init() {
    const g = this.game; const T = g.terrain; const W = g.world;
    // one reusable glow light (adding/removing lights at runtime recompiles every shader → long freezes on phones)
    this.glow = new THREE.PointLight(0xffd36b, 0, 9, 2); this.glow.castShadow = false; g.scene.add(this.glow);
    // hidden spots on every island (deterministic)
    for (const isl of g.islands) {
      if (isl.type === 'port' || isl.type === 'port2') continue;
      const r = rng(isl.seed * 31 + 7); const n = isl.r > 150 ? 3 : isl.r > 80 ? 2 : 1; let made = 0;
      for (let k = 0; k < 60 && made < n; k++) {
        const a = r() * 6.28, d = r() * isl.r * 0.75; const x = isl.x + Math.sin(a) * d, z = isl.z + Math.cos(a) * d; const h = T.heightAt(x, z);
        if (h < 0.9 || h > 14) continue; const nrm = T.normalAt(x, z); if (nrm.y < 0.85) continue;
        this.addSite({ id: `${isl.id}_h${made}`, x, z, kind: 'hidden', table: isl.r > 150 ? 'medium' : 'small', island: isl.id }); made++;
      }
    }
    // story spots
    const palm = W.islandById('palm'); const p1 = W.landingSpot(palm, 0, 420);
    this.addSite({ id: 'tut1', x: p1.x + p1.dx * 9, z: p1.z + p1.dz * 9, kind: 'story', table: 'small', items: { letter: 1 }, gold: 60, island: 'palm', marked: () => g.state.story.chapter <= 1 });
    const skull = W.islandById('skull'); const s1 = W.landingSpot(skull, skull.x + 300, skull.z + 200);
    this.addSite({ id: 'stormX', x: lerp(s1.x, skull.x, 0.45), z: lerp(s1.z, skull.z, 0.45), kind: 'story', table: 'big', items: { journal: 1 }, gold: 250, island: 'skull', marked: () => (g.state.mapPieces?.length || 0) >= 3 });
    const sec = W.islandById('secret');
    this.addSite({ id: 'crownSpot', x: sec.x + 6, z: sec.z + 10, kind: 'story', table: 'big', items: { stormCrown: 1 }, gold: 2000, island: 'secret', marked: () => !!g.state.story.flags.gateOpen, legendary: true });
    for (const s of this.sites) s.y = T.heightAt(s.x, s.z);
    // message bottles & floating chests drifting in open water
    const r = rng(9001);
    for (let i = 0; i < 9; i++) this.spawnBottle(r);
    for (let i = 0; i < 7; i++) this.spawnFloater(r);
    // sunken chests near the wreck island & reefs
    const wreck = W.islandById('wreck');
    this.addSunken({ id: 'blueGemChest', x: wreck.x + 12, z: wreck.z - 18, items: { blueGem: 1 }, gold: 300, story: true });
    for (let i = 0; i < 5; i++) { const a = r() * 6.28, d = wreck.r * (0.15 + r() * 0.35); this.addSunken({ id: 'wreck' + i, x: wreck.x + Math.sin(a) * d, z: wreck.z + Math.cos(a) * d, table: 'sunken' }); }
    for (const id of ['crescent', 'shell', 'turtle', 'twins']) { const isl = W.islandById(id); for (let k = 0; k < 30; k++) { const a = r() * 6.28; const x = isl.x + Math.sin(a) * isl.r * 1.25, z = isl.z + Math.cos(a) * isl.r * 1.25; const h = T.heightAt(x, z); if (h < -3 && h > -9) { this.addSunken({ id: 'reef_' + id, x, z, table: 'sunken' }); break; } } }
  }
  addSite(s) { this.sites.push({ done: false, ...s }); }
  reset() { this.game.state.digSites = {}; this.game.state.opened = {}; this.refreshMarks(); }
  load() { this.refreshMarks(); }
  isDone(id) { return !!this.game.state.digSites[id]; }
  // X decals for marked spots
  refreshMarks() {
    const g = this.game;
    for (const s of this.sites) {
      const show = s.kind === 'story' ? s.marked?.() && !this.isDone(s.id) : s.kind === 'map' && !this.isDone(s.id);
      if (show && !s.mark) { s.mark = this.makeMark(); s.mark.position.set(s.x, g.terrain.heightAt(s.x, s.z) + 0.03, s.z); g.scene.add(s.mark); }
      if (!show && s.mark) { g.scene.remove(s.mark); s.mark = null; }
    }
    this.cullSunken();
  }
  makeMark() {
    if (this.props.digMound) return this.props.digMound();
    const grp = new THREE.Group(); const m = std(0xd23a2a, { emissive: 0x5a0000, emissiveIntensity: 0.4 });
    for (const a of [0.785, -0.785]) { const b = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.06, 0.32), m); b.rotation.y = a; grp.add(b); }
    const mound = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 6, 0, 6.28, 0, 1.2), std(0xe6cf94)); mound.scale.set(1.2, 0.25, 1.2); mound.position.y = -0.12; grp.add(mound);
    return grp;
  }
  markers() {
    const out = [];
    for (const s of this.sites) if (!this.isDone(s.id) && ((s.kind === 'story' && s.marked?.()) || s.kind === 'map')) out.push({ x: s.x, z: s.z, icon: '❌', label: 'محل گنج' });
    return out;
  }

  // ---------- digging ----------
  dig() {
    const g = this.game; const p = g.player; if (p.busy() || !p.onGround || g.inInterior) return;
    if (g.terrain.heightAt(p.pos.x, p.pos.z) < p.pos.y - 0.4) { g.toast('روی زمین ماسه‌ای حفاری کن ⛏️', 'red'); return; } // on a deck / rock
    const surf = g.world.surfaceAt(p.pos.x, p.pos.z, p.pos.y);
    if (surf === 'stone') { g.toast('اینجا سنگیه! جای نرم‌تری پیدا کن ⛏️'); g.audio.play('error'); return; }
    const site = this.sites.find((s) => !this.isDone(s.id) && Math.hypot(s.x - p.pos.x, s.z - p.pos.z) < (s.kind === 'hidden' ? 2.2 : 3.0) && (s.kind !== 'story' || s.marked?.()));
    p.doAction('dig', 2.4, { tool: 'shovel' }); this.digProgress = 0; let t = 0; const strokes = new Set();
    const hole = this.makeHole(p.pos.x + Math.sin(p.heading) * 0.9, p.pos.z + Math.cos(p.heading) * 0.9);
    this.anim = (dt) => {
      t += dt; this.digProgress = clamp(t / 2.4, 0, 1); hole.scale.setScalar(0.3 + this.digProgress * 0.7);
      const k = Math.floor(t / 0.45); if (!strokes.has(k)) { strokes.add(k); g.audio.play('dig'); g.particles.sand?.(_v.copy(hole.position).setY(hole.position.y + 0.3)); }
      if (t >= 2.4) {
        this.digProgress = null; this.anim = null; g.stat('digs');
        if (site) { this.game.state.digSites[site.id] = Date.now(); this.refreshMarks(); this.revealChest(site, hole.position); }
        else this.nothing(hole.position);
        setTimeout(() => g.scene.remove(hole), 25000);
      }
    };
  }
  makeHole(x, z) {
    const g = this.game; let m;
    if (this.props.digHole) m = this.props.digHole();
    else { m = new THREE.Group(); const rim = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.22, 6, 14), std(0xe2c98d)); rim.rotation.x = Math.PI / 2; m.add(rim); const h = new THREE.Mesh(new THREE.CircleGeometry(0.62, 14), std(0x5a4228)); h.rotation.x = -Math.PI / 2; h.position.y = 0.02; m.add(h); }
    m.position.set(x, g.terrain.heightAt(x, z) + 0.02, z); g.scene.add(m); return m;
  }
  nothing(pos) {
    const g = this.game; const r = Math.random();
    if (r < 0.18) { g.addItem('bait', 1, false); g.toast('🪱 فقط یک کرم پیدا شد! (طعمه +۱)'); }
    else if (r < 0.3) { g.addGold(5 + Math.floor(Math.random() * 10)); g.toast('🪙 چند سکه‌ی گمشده!'); }
    else if (r < 0.36) { g.addItem('pearl', 1); }
    else { g.toast(['اینجا چیزی نیست... 🤔', 'فقط ماسه! جای دیگه رو امتحان کن', 'یک صدف خالی! 🐚 دنبال برق زدن بگرد ✨'][Math.floor(Math.random() * 3)]); }
    g.sys.quests?.onEvent?.('digNothing');
    void pos;
  }
  // chest rises, opens, coins burst; rewards
  revealChest(site, pos) {
    const g = this.game; const chest = this.makeChest(site.legendary ? 'gold' : 'wood'); const y0 = pos.y - 1.2;
    chest.group.position.set(pos.x, y0, pos.z); chest.group.rotation.y = g.player.heading + Math.PI; g.scene.add(chest.group);
    const glow = this.glow; glow.intensity = 0; glow.position.set(pos.x, pos.y + 1.2, pos.z);
    let t = 0; g.audio.play('magic'); g.locks++; this.revealing = true; this.revealGroup = chest.group;
    const rewards = this.rollRewards(site);
    g.player.pose = null;
    this.anim = (dt) => {
      t += dt;
      const rise = clamp(t / 1.1, 0, 1); chest.group.position.y = y0 + (1 - Math.pow(1 - rise, 3)) * 1.25 + Math.sin(t * 6) * 0.03 * (1 - rise);
      if (t < 1.1 && Math.random() < 0.5) g.particles.sand?.(_v.set(pos.x, pos.y + 0.2, pos.z));
      if (t > 1.3) { const o = clamp((t - 1.3) / 0.6, 0, 1); chest.setOpen(o); glow.intensity = o * 6; }
      if (t > 1.5 && !this._burst) { this._burst = true; g.audio.play('chestOpen'); g.particles.coins(_v.set(pos.x, pos.y + 1.3, pos.z), 40); g.particles.sparkle(_v, 30, 0xfff3a0); g.particles.emit({ pos: _v, count: 1, tile: 0, additive: true, color: 0xffe08a, size: [7, 7], grow: 1.2, life: [0.6, 0.6] }); g.cameraCtl.shake(0.2); }
      if (t > 2.2 && !this._given) { this._given = true; this.give(rewards, site); g.player.doAction('cheer', 2.2); }
      if (t > 5.5) {
        this._burst = this._given = false; this.anim = null; g.locks--; this.revealing = false; this.revealGroup = null;
        let f = 0; const fade = (dt2) => { f += dt2; chest.group.position.y -= dt2 * 0.8; glow.intensity = Math.max(0, glow.intensity - dt2 * 4); if (f > 1.6) { g.scene.remove(chest.group); glow.intensity = 0; return true; } return false; };
        this.fades = this.fades || []; this.fades.push(fade);
      }
    };
  }
  makeChest(kind) {
    if (this.props.treasureChest) { const c = this.props.treasureChest({ kind }); return { group: c.group, setOpen: c.setOpen }; }
    const grp = new THREE.Group(); const b = new GeoBatch(); crate(b, new THREE.Matrix4(), 1.0); b.build(grp);
    const lid = new THREE.Group(); lid.position.set(0, 0.95, -0.5); const lm = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.3, 1.0), woodMat(0x6b3c1f)); lm.position.set(0, 0.15, 0.5); lid.add(lm); grp.add(lid);
    const gold = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 6), goldMat()); gold.scale.set(1.1, 0.4, 0.8); gold.position.y = 0.95; grp.add(gold);
    return { group: grp, setOpen: (o) => { lid.rotation.x = -o * 1.9; } };
  }
  rollRewards(site) {
    const items = { ...(site.items || {}) }; let gold = site.gold || 0;
    const table = TREASURE_TABLES[site.table || 'small'] || [];
    for (const [id, a, b] of table) {
      if (id === 'gold') { gold += Math.round(a + Math.random() * (b - a)); continue; }
      const n = a + Math.floor(Math.random() * (b - a + 1)); if (n > 0) items[id] = (items[id] || 0) + n;
    }
    return { items, gold };
  }
  give(rw, site) {
    const g = this.game;
    g.addGold(rw.gold); const got = Object.entries(rw.items).filter(([id, n]) => g.addItem(id, n)); // the banner lists only what fit in the hold
    g.stat('treasures'); g.addXP(site?.legendary ? 600 : site?.kind === 'story' ? 120 : 60);
    const names = got.map(([id, n]) => `${ITEMS[id]?.icon || ''}${n > 1 ? '×' + fa(n) : ''}`).join(' ');
    g.ui.hud?.banner?.('💰 گنج پیدا شد!', `${fa(rw.gold)} سکه ${names}`);
    site?.onDig?.();
    g.sys.quests?.onEvent?.('dig', site?.id);
  }

  // ---------- bottles & floating chests ----------
  spawnBottle(r) {
    const g = this.game; let x, z;
    for (let k = 0; k < 40; k++) { x = (r() - 0.5) * 4200; z = (r() - 0.5) * 4200; if (g.terrain.heightAt(x, z) < -10 && Math.hypot(x - 0, z - 420) > 300) break; }
    const m = this.props.messageBottle ? this.props.messageBottle() : (() => { const o = new THREE.Group(); const b = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.7, 10), new THREE.MeshStandardMaterial({ color: 0x5fd08a, transparent: true, opacity: 0.7, roughness: 0.1 })); b.rotation.z = 1.2; o.add(b); return o; })();
    m.scale.setScalar(1.6); g.scene.add(m); this.bottles.push({ group: m, x, z, t: r() * 6, kind: 'bottle' });
  }
  spawnFloater(r) {
    const g = this.game; let x, z;
    for (let k = 0; k < 40; k++) { x = (r() - 0.5) * 4200; z = (r() - 0.5) * 4200; if (g.terrain.heightAt(x, z) < -10 && Math.hypot(x, z - 420) > 300) break; }
    const m = this.props.floatingCrate ? this.props.floatingCrate() : (() => { const o = new THREE.Group(); const b = new GeoBatch(); crate(b, new THREE.Matrix4(), 1.1); b.build(o); return o; })();
    g.scene.add(m); this.floaters.push({ group: m, x, z, t: r() * 6, kind: 'crate' });
  }
  updateFloating(dt) {
    const g = this.game; const pp = g.mode === 'ship' ? g.ship.pos : g.player.pos; const reach = g.mode === 'ship' ? g.ship.halfLen + 5 : 2.5;
    const cam = g.camera.position;
    for (const list of [this.bottles, this.floaters]) for (let i = list.length - 1; i >= 0; i--) {
      const b = list[i]; b.t += dt; b.x += g.weather.wind.x * dt * 0.25; b.z += g.weather.wind.z * dt * 0.25;
      const far = Math.hypot(cam.x - b.x, cam.z - b.z) > 700; b.group.visible = !far; if (far) continue;
      const y = g.ocean.heightAt(b.x, b.z); b.group.position.set(b.x, y - (b.kind === 'crate' ? 0.35 : 0.05), b.z); b.group.rotation.set(Math.sin(b.t * 1.3) * 0.25, b.t * 0.3, Math.cos(b.t * 1.1) * 0.2);
      if (Math.random() < dt * 0.8) g.particles.sparkle(_v.set(b.x, y + 0.8, b.z), 2);
      if (Math.hypot(pp.x - b.x, pp.z - b.z) < reach) { list.splice(i, 1); g.scene.remove(b.group); if (b.kind === 'bottle') this.openBottle(); else this.openFloater(b); }
    }
  }
  openBottle() {
    const g = this.game; g.audio.play('magic'); g.stat('bottles');
    const S = g.state; S.mapPieces = S.mapPieces || [];
    // story map pieces come from chapter 2; extra bottles carry clues to hidden spots or a bonus
    const ch2 = S.story.chapter === 2 && S.mapPieces.length < 3;
    if (ch2) { this.addMapPiece(); return; }
    // never on an island that is still a secret (the storm-crown island before the last chapter)
    const hidden = this.sites.filter((s) => { if (s.kind !== 'hidden' || this.isDone(s.id) || s.revealed) return false; const i = g.world.islandById(s.island); return !(i?.hidden && !i.revealed); });
    if (hidden.length && Math.random() < 0.75) {
      const s = hidden[Math.floor(Math.random() * hidden.length)]; s.revealed = true; s.kind = 'map';
      // kept in the save like a merchant's tip, so it survives a restart and is unmarked in another game (SeaTraffic.applyTips)
      s.traderTip = true; (S.story.flags.traderSites = S.story.flags.traderSites || {})[s.id] = 1;
      const isl = g.world.islandById(s.island);
      g.ui.dialog?.show?.([{ who: 'parrot', text: `یک نامه توی بطری! 📜 نوشته: «گنجی زیر ماسه‌های ${isl.name} خوابیده.» روی نقشه علامت زدم! ❌` }]);
      this.refreshMarks();
    } else { g.addGold(40 + Math.floor(Math.random() * 60)); g.ui.hud?.parrot?.('توی بطری چند سکه بود! 🍾🪙', 3); }
  }
  addMapPiece() {
    const g = this.game; const S = g.state; S.mapPieces = S.mapPieces || []; if (S.mapPieces.length >= 3) return;
    S.mapPieces.push(Date.now()); const n = S.mapPieces.length;
    g.audio.play('unlock'); g.ui.hud?.banner?.(`🗺️ تکه‌ی ${fa(n)} از ۳ نقشه`, n < 3 ? 'تکه‌های بعدی را پیدا کن!' : 'نقشه کامل شد! محل گنج علامت خورد ❌');
    if (n >= 3) this.refreshMarks();
    g.sys.quests?.onEvent?.('mapPiece', n);
  }
  openFloater(b) {
    const g = this.game; g.audio.play('chestOpen'); g.particles.coins(_v.set(b.x, 1, b.z), 18);
    const rw = this.rollRewards({ table: 'small' }); this.give(rw, { kind: 'float' });
  }

  // ---------- sunken chests (dive) ----------
  addSunken(o) {
    const g = this.game; const y = g.terrain.heightAt(o.x, o.z);
    const c = this.makeChest('sunken'); c.group.position.set(o.x, y, o.z); c.group.rotation.set(0.15, Math.random() * 6, 0.1); g.scene.add(c.group);
    c.group.traverse((m) => { if (m.isMesh) m.castShadow = false; }); c.group.visible = false; // under water: no shadow; shown only up close (see cullSunken)
    const it = g.world.addInteract({ id: o.id, x: o.x, y: y + 0.5, z: o.z, r: 2.6, dy: 3, modes: ['swim', 'foot'], label: 'باز کردن صندوق غرق‌شده', icon: '🧰', enabled: () => !g.state.opened[o.id] && g.player.state === 'dive', use: () => this.openSunken(o, c) });
    this.sunken.push({ ...o, id: o.id, group: c.group, it, chest: c });
  }
  openSunken(o, c) {
    const g = this.game; g.state.opened[o.id] = Date.now(); let t = 0; g.audio.play('chestOpen'); c.fading = true;
    this.fades = this.fades || []; this.fades.push((dt) => { t += dt; c.setOpen(clamp(t / 0.7, 0, 1)); if (Math.random() < 0.4) g.particles.bubbles(_v.copy(c.group.position).setY(c.group.position.y + 1), 3); if (t > 3) { c.fading = false; c.group.visible = false; return true; } return false; });
    const rw = this.rollRewards({ table: o.table || 'sunken', items: o.items, gold: o.gold }); this.give(rw, { kind: 'sunken', id: o.id });
    g.stat('dives'); g.sys.quests?.onEvent?.('dive', o.id);
  }

  // sword can pop open small crates later (hook)
  swordHit() {}

  // stop a dig or a chest reveal that is still playing (loading a save / new game must not finish it into the new state)
  cancel() {
    const g = this.game;
    if (this.revealing) { g.locks = Math.max(0, g.locks - 1); this.revealing = false; }
    if (this.revealGroup) { g.scene.remove(this.revealGroup); this.revealGroup = null; }
    this.anim = null; this.digProgress = null; this._burst = this._given = false; if (this.glow) this.glow.intensity = 0;
  }
  // sunken chests are drawn only near the camera (they used to be drawn from a kilometre away through the sea)
  cullSunken() {
    const g = this.game; const c = g.camera.position;
    for (const s of this.sunken) { const show = (!g.state.opened[s.id] || s.chest.fading) && !g.inInterior && Math.hypot(c.x - s.x, c.z - s.z) < 150; if (s.group.visible !== show) s.group.visible = show; }
  }
  update(dt) {
    const g = this.game; if (this.anim) this.anim(dt);
    this.cullT = (this.cullT || 0) - dt; if (this.cullT <= 0) { this.cullT = 0.3; this.cullSunken(); }
    if (this.fades) for (let i = this.fades.length - 1; i >= 0; i--) if (this.fades[i](dt)) this.fades.splice(i, 1);
    this.updateFloating(dt);
    for (const s of this.sites) if (s.mark) { s.mark.rotation.y += dt * 0.3; }
    // sparkle hints near hidden spots when on foot
    if (g.mode === 'foot' && !g.inInterior) {
      this.hintT = (this.hintT || 0) - dt;
      if (this.hintT <= 0) {
        this.hintT = 0.25; const p = g.player.pos;
        for (const s of this.sites) {
          if (this.isDone(s.id) || s.quiet || (s.kind === 'story' && !s.marked?.())) continue; const d = Math.hypot(s.x - p.x, s.z - p.z);
          if (d < 9) { g.particles.sparkle(_v.set(s.x + (Math.random() - 0.5), s.y + 0.4, s.z + (Math.random() - 0.5)), 3); if (d < 6 && !s.hinted) { s.hinted = true; g.say(s.kind === 'hidden' ? 'اون برق رو ببین! ✨ شاید چیزی زیر ماسه باشه... ⛏️' : 'ضربدر همینجاست! ⛏️ حفاری کن!', 3.5); } }
        }
      }
    }
  }
  save(S) { void S; }
}
