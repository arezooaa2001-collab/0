// Named townspeople (world/people-data.js): pooled characters with portraits, dialogue trees (chat / about me /
// quest / favour / bye), side quests through the quests framework (quest log, compass, map markers) and small
// repeatable favours. Everything is built on the loading screen; far people use the shared crowd impostors.
//
// Hooks: npcs.talk() asks people.talk(id) first (also for letters to the old cast); quests.js calls the per-quest
// handlers set here (canTurnIn / onAccept / onComplete / onFail / target / progressOf / hide); townlife.addFeed()
// gives us the shared impostor batch every outdoor frame.
import * as THREE from 'three';
import { NPCS, ITEMS, SIDE_QUESTS } from '../world/data.js';
import { PEOPLE, PEOPLE_ITEMS, PEOPLE_QUESTS, MAIL_LINES, MAIL_TO } from '../world/people-data.js';
import { Character, POSES } from '../models/character.js';
import { makeChar, makeProp, propGeometry, setShown, lodChar, glowMaterial, glassMaterial, sitLegs, warmCompile } from './crowdkit.js';
import { wrapAngle, clamp, fa } from '../core/util.js';

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const _v = new THREE.Vector3();
const RIVAL_ISLANDS = ['palm', 'flower', 'cactus', 'turtle', 'twins'];
const REPEAT_MS = 60000;

// ---- merge the cast into the shared tables (module load, before any system reads them)
function dress(d, ch) {
  for (const [name, joint, pos, rot] of d.wear || []) {
    const m = makeProp(name); m.position.set(pos[0], pos[1], pos[2]); if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    (ch[joint] || ch.group).add(m);
  }
  if (d.tool) ch.setTool(d.tool);
  ch.seated = !!d.seated;
  return ch;
}
for (const [id, d] of Object.entries(PEOPLE)) if (!NPCS[id]) NPCS[id] = { name: d.name, role: d.role, look: d.look, portraitModel: () => dress(d, new Character(d.look, { name: id })) };
for (const [k, v] of Object.entries(PEOPLE_ITEMS)) if (!ITEMS[k]) ITEMS[k] = v;
for (const q of PEOPLE_QUESTS) if (!SIDE_QUESTS.some((x) => x.id === q.id)) SIDE_QUESTS.push(q);

// seated variants of talking / waving
POSES.sitTalk = (T, t, a, f, ch) => { sitLegs(T, ch); T.shRX = -0.5 + Math.sin(t * 2.3) * 0.25; T.elRX = -1.0 + Math.sin(t * 3.1) * 0.3; T.shLX = -0.55; T.elLX = -0.8; T.shRZ = 0.3 + Math.sin(t * 1.9) * 0.2; T.neckZ = Math.sin(t * 1.3) * 0.08; return { smile: 0.7, mouth: 0.15 + Math.abs(Math.sin(t * 13)) * 0.5, brow: Math.sin(t * 1.1) * 0.4 }; };
POSES.sitWave = (T, t, a, f, ch) => { sitLegs(T, ch); T.shRZ = 2.5; T.elRX = -0.6 + Math.sin(t * 10) * 0.4; T.shRX = -0.2; T.shLX = -0.6; T.elLX = -0.6; return { smile: 0.9, mouth: 0.3 }; };

function markMaterial(ch, bg) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  x.fillStyle = 'rgba(0,0,0,0.25)'; x.beginPath(); x.arc(32, 35, 26, 0, 7); x.fill();
  x.fillStyle = bg; x.beginPath(); x.arc(32, 32, 26, 0, 7); x.fill(); x.lineWidth = 4; x.strokeStyle = '#ffffff'; x.stroke();
  x.fillStyle = '#3a2410'; x.strokeStyle = '#3a2410'; x.lineWidth = 3;
  if (ch === 'mail') { x.fillStyle = '#ffffff'; x.fillRect(17, 21, 30, 22); x.strokeRect(17, 21, 30, 22); x.beginPath(); x.moveTo(17, 21); x.lineTo(32, 34); x.lineTo(47, 21); x.stroke(); }
  else if (ch === '!') { x.fillRect(28, 13, 8, 24); x.beginPath(); x.arc(32, 46, 5, 0, 7); x.fill(); }
  else { x.lineWidth = 7; x.lineCap = 'round'; x.beginPath(); x.moveTo(20, 33); x.lineTo(29, 42); x.lineTo(45, 22); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.SpriteMaterial({ map: t, depthWrite: false, transparent: true });
}

export class People {
  constructor(game) {
    this.name = 'people'; this.game = game; this.list = []; this.byId = {}; this.pickups = []; this.frame = 0; this.ready = false; this.later = [];
    this.myBottles = []; this.mailMarks = [];
  }

  // ---------- API (region modules: call at load time, before or after init) ----------
  /** add a named person (same format as world/people-data.js PEOPLE entries; `town` may be any townlife town id) */
  addPerson(id, d) { PEOPLE[id] = d; if (!NPCS[id]) NPCS[id] = { name: d.name, role: d.role, look: d.look, portraitModel: () => dress(d, new Character(d.look, { name: id })) }; if (this.ready) this.build(id, d); }
  /** add a side quest for one of them (same format as PEOPLE_QUESTS) */
  addQuest(q) { if (PEOPLE_QUESTS.some((x) => x.id === q.id)) return; PEOPLE_QUESTS.push(q); if (!SIDE_QUESTS.some((x) => x.id === q.id)) SIDE_QUESTS.push(q); if (this.ready) { this.wire(q); this.sync(); } }

  // ---------- build (loading screen) ----------
  init() {
    const g = this.game; const TL = g.sys.townlife; if (!TL?.ready) return;
    this.root = new THREE.Group(); this.root.name = 'people'; g.scene.add(this.root);
    this.mats = { offer: markMaterial('!', '#ffd23a'), turn: markMaterial('ok', '#8be37a'), mail: markMaterial('mail', '#9fd3ff') };
    for (const [id, d] of Object.entries(PEOPLE)) { try { this.build(id, d); } catch (e) { console.warn('people', id, e); } }
    for (const q of PEOPLE_QUESTS) { try { this.wire(q); } catch (e) { console.warn('people quest', q.id, e); } }
    for (let i = 0; i < 2; i++) { const s = new THREE.Sprite(this.mats.mail); s.scale.setScalar(0.75); s.renderOrder = 5; this.mailMarks.push(s); }
    TL.addFeed((imp, cam, dt) => this.feed(imp, cam, dt));
    const warm = new THREE.Group(); for (const k in this.mats) warm.add(new THREE.Sprite(this.mats[k]));
    warmCompile(g, [this.root, warm, ...this.list.map((n) => n.char.group), ...this.pickups.flatMap((p) => [p.glow, p.lit, p.dark, p.mesh, p.bed, p.bloom])]);
    this.ready = true;
  }
  ground(x, z) { return this.game.sys.townlife.ground(x, z); }
  /** { town, at, rot, face, abs } → world { x, y, z, rot } */
  spot(o) {
    const TL = this.game.sys.townlife; const abs = o.abs || !o.town;
    const w = abs ? { x: o.at[0], z: o.at[1], rot: o.rot || 0 } : TL.resolve(o.town, o.at, o.rot || 0); if (!w) return null;
    if (o.face) { const f = abs ? { x: o.face[0], z: o.face[1] } : TL.resolve(o.town, o.face); w.rot = Math.atan2(f.x - w.x, f.z - w.z); }
    this.dry(w); w.y = this.ground(w.x, w.z); return w;
  }
  /** nudge a spot out of the water (a beach that is narrower than the data assumed): nearest dry ground within 16 m */
  dry(w) {
    const T = this.game.terrain; if (T.heightAt(w.x, w.z) > 0.35) return w;
    for (let r = 1.5; r <= 16; r += 1.5) for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; const x = w.x + Math.sin(a) * r, z = w.z + Math.cos(a) * r; if (T.heightAt(x, z) > 0.45 && T.heightAt(x + Math.sin(a) * 1.5, z + Math.cos(a) * 1.5) > 0.35) { w.x = x; w.z = z; return w; } }
    return w;
  }
  /** can the hero stand (and dig) here? dry land, inside the world's walkable circle, not inside a building/rock */
  standable(x, z) {
    const g = this.game; const h = g.terrain.heightAt(x, z); if (h < 0.45) return false;
    const sp = g.outdoorSpace; if (!sp) return true;
    _v.set(x, h, z); sp.bounds?.(_v); if (Math.abs(_v.x - x) + Math.abs(_v.z - z) > 0.01) return false; // e.g. the far side of Shell Island
    if (sp.colliders) { sp.colliders.push(_v, 0.45, 1.7, 0.45); if (Math.abs(_v.x - x) + Math.abs(_v.z - z) > 0.2) return false; }
    return true;
  }
  build(id, d) {
    const g = this.game; const w = this.spot(d); if (!w) return;
    const ch = dress(d, makeChar(d.look, 'people')); ch.group.name = 'people:' + id;
    const n = { id, d, def: NPCS[id], char: ch, model: ch, group: ch.group, where: 'outdoor', x: w.x, y: w.y, z: w.z, h: w.rot, home: { x: w.x, z: w.z, rot: w.rot }, pose: d.pose || 'idle', yOff: d.seated ? 0.06 : 0, talkT: 0, faceTo: null, greetT: 0, greeted: false, ovT: 0, ovAnim: null, acc: 0, mk: null, props: [] };
    ch.group.position.set(w.x, w.y + n.yOff, w.z); ch.group.rotation.y = w.rot; ch.play(n.pose); ch._lod = 2;
    const c = Math.cos(w.rot), s = Math.sin(w.rot);
    for (const [name, dx, dz, r] of d.props || []) {
      const x = w.x + dx * c + dz * s, z = w.z - dx * s + dz * c; const m = makeProp(name); m.position.set(x, name === 'stool' ? w.y : this.ground(x, z), z); m.rotation.y = w.rot + (r || 0); m.updateMatrix(); m.matrixAutoUpdate = false; this.root.add(m); n.props.push(m);
      if (name === 'windvane') { const a = makeProp('vaneArrow'); a.position.set(x, m.position.y + 2.3, z); this.root.add(a); n.vane = a; }
      if (name === 'telescope') n.scope = { x, z, y: m.position.y };
    }
    n.mark = new THREE.Sprite(this.mats.offer); n.mark.scale.setScalar(0.8); n.mark.renderOrder = 5; n.mark.position.set(w.x, w.y + (d.look.kid ? 2.05 : 2.75) - (d.seated ? 0.45 : 0), w.z);
    n.it = g.world.addInteract({ id: 'npc_' + id, x: w.x, y: w.y, z: w.z, r: 2.6, dy: 3, label: `صحبت با ${d.name}`, icon: '💬', modes: ['foot'], use: () => g.sys.npcs?.talk ? g.sys.npcs.talk(id) : this.talk(id) });
    if (n.scope) n.scopeIt = g.world.addInteract({ id: 'scope_' + id, x: n.scope.x, y: n.scope.y, z: n.scope.z, r: 2, dy: 2.4, label: 'نگاه با تلسکوپ 🔭', icon: '🔭', modes: ['foot'], enabled: () => this.sideOf('tlStar')?.state === 'active' && !this.sideOf('tlStar').seen, use: () => this.lookScope(n) });
    const N = g.sys.npcs; if (N && !N.byId[id]) N.byId[id] = n;
    this.list.push(n); this.byId[id] = n;
  }

  // ---------- quests ----------
  get S() { return this.game.state; }
  sideOf(id) { return this.S?.side?.[id]; }
  questOf(n) { return n.d.quest ? SIDE_QUESTS.find((q) => q.id === n.d.quest) : null; }
  canRepeat(q, s) { return !s || (s.state === 'done' && q.repeat && Date.now() - (s.at || 0) > REPEAT_MS); }
  giverPos(q) { const n = this.byId[q.giver]; return n ? { x: n.x, z: n.z } : null; }
  count(id) {
    const inv = this.S.inv || {};
    if (id === 'fish') { let n = 0; for (const k in inv) if (ITEMS[k]?.kind === 'fish' && !ITEMS[k].museum) n += inv[k] || 0; return n; }
    return inv[id] || 0;
  }
  take(id, n) {
    const g = this.game; const inv = this.S.inv;
    if (id !== 'fish') { g.removeItem(id, n); return; }
    const ks = Object.keys(inv).filter((k) => ITEMS[k]?.kind === 'fish' && !ITEMS[k].museum).sort((a, b) => ITEMS[a].value - ITEMS[b].value);
    for (const k of ks) while (n > 0 && (inv[k] || 0) > 0) { g.removeItem(k, 1); n--; }
  }
  has(need) { for (const k in need) if (this.count(k) < need[k]) return false; return true; }
  needText(need) { return Object.entries(need).map(([k, n]) => `${fa(n)} ${k === 'fish' ? 'ماهی 🐟' : `${ITEMS[k]?.name || k} ${ITEMS[k]?.icon || ''}`}`).join('، '); }
  give(items) {
    const g = this.game;
    for (const [k, n] of Object.entries(items || {})) {
      // cannon shot goes to the ammo racks (as from the market or a sea battle), not into the hold where the cannons cannot reach it
      const it = ITEMS[k]; if (it?.kind === 'ammo') { const a = k === 'chainShot' ? 'chain' : 'color'; this.S.ammo[a] = (this.S.ammo[a] || 0) + n; g.toast(`${it.icon} ${it.name} ×${fa(n)}`, 'green'); }
      else g.addItem(k, n);
    }
  }

  wire(q) {
    const g = this.game; const P = this;
    q.hide = (S) => !S.side?.[q.id] && !S.story?.flags?.met?.[q.giver];
    const giver = () => P.giverPos(q);
    if (q.type === 'fetch') {
      q.goal = Object.values(q.need).reduce((a, b) => a + b, 0);
      q.progressOf = (s) => (s?.state === 'done' ? q.goal : Object.entries(q.need).reduce((a, [k, n]) => a + Math.min(n, P.count(k)), 0));
      q.canTurnIn = () => P.has(q.need);
      q.onComplete = () => { for (const [k, n] of Object.entries(q.need)) P.take(k, n); P.give(q.give); };
      q.target = giver;
    } else if (q.type === 'pickup' || q.type === 'star') {
      const list = q.pickups.map((o, i) => P.makePickup(q, o, i)).filter(Boolean);
      q.goal = list.length;
      q.progressOf = (s) => (s?.state === 'done' ? q.goal : (s?.got || []).length);
      q.canTurnIn = (s) => (s.got || []).length >= q.goal;
      q.onAccept = (s) => { s.got = []; if (q.type === 'star') s.seen = false; P.sync(); if (q.night && g.sky.night < 0.5) g.say?.('فانوس‌ها فقط شب روشن می‌شن! 🌙 می‌تونی توی کافه استراحت کنی تا شب بشه', 5); };
      q.onComplete = () => { if (q.item) g.removeItem(q.item, Math.min(q.goal, P.count(q.item))); P.give(q.give); P.sync(); };
      q.onFail = () => P.sync();
      q.target = (s) => {
        if (q.type === 'star' && !s.seen) { const n = P.byId[q.giver]; return n?.scope || giver(); }
        const p = list.find((x) => !(s.got || []).includes(x.i)); return p ? { x: p.x, z: p.z } : giver();
      };
    } else if (q.type === 'stat') {
      q.goal = q.count;
      q.progressOf = (s) => (s?.state === 'done' ? q.goal : s ? clamp((P.S.stats[q.stat] || 0) - (s.base || 0), 0, q.count) : 0); // counts from the moment it is accepted
      q.canTurnIn = (s) => q.progressOf(s) >= q.count;
      q.onAccept = (s) => { s.base = P.S.stats[q.stat] || 0; P.spawnBottles(q, s); };
      q.onComplete = () => P.clearBottles(); q.onFail = () => P.clearBottles();
      q.target = (s) => { if (q.canTurnIn(s)) return giver(); const b = P.nearestBottle(); return b || giver(); };
    } else if (q.type === 'event') {
      q.goal = q.count;
      q.progressOf = (s) => (s?.state === 'done' ? q.goal : Math.min(q.count, s?.progress || 0));
      q.canTurnIn = (s) => (s.progress || 0) >= q.count;
      q.target = (s) => (q.canTurnIn(s) ? giver() : P.eventSpot(q) || giver());
    } else if (q.type === 'dig' || q.type === 'rival') {
      q.goal = 1;
      q.progressOf = (s) => (s?.state === 'done' || s?.dug ? 1 : 0);
      q.canTurnIn = (s) => !!s.dug;
      q.onAccept = (s) => { s.dug = false; s.ang = Math.random() * Math.PI * 2; if (q.type === 'rival') { s.isl = pick(RIVAL_ISLANDS); g.sys.quests.timer = { id: q.id, t: q.time || 300 }; } P.digSite(q, s); };
      q.onComplete = () => P.clearSite(q); q.onFail = () => P.clearSite(q);
      q.target = (s) => { if (s.dug) return giver(); const T = g.sys.treasure; const site = T?.sites.find((x) => x.id === 'tl_' + q.id); return site ? { x: site.x, z: site.z } : giver(); };
      if (q.type === 'rival') {
        const fail = q.failMsg; q.onFail = () => { P.clearSite(q); const n = P.byId.raha; if (n) g.say?.(fail, 4); };
      }
    } else if (q.type === 'mail') {
      q.progressOf = (s) => (s?.state === 'done' ? q.goal : (s?.done || []).length);
      q.canTurnIn = (s) => (s.done || []).length >= q.goal;
      q.onAccept = (s) => {
        const N = g.sys.npcs; const home = P.byId[q.giver]; const near = MAIL_TO.filter((id) => id !== q.giver && N?.byId?.[id] && (() => { const p = N.posOf(id) || P.byId[id]; return p && home && Math.hypot(p.x - home.x, p.z - home.z) < 320; })());
        const to = []; while (to.length < q.goal && near.length) to.push(near.splice(Math.floor(Math.random() * near.length), 1)[0]);
        s.to = to; s.done = []; g.addItem('postLetter', to.length, false);
        g.toast(`✉️ نامه برای ${to.map((id) => NPCS[id]?.name || id).join(' و ')}`, 'gold');
      };
      q.onComplete = () => { const n = P.count('postLetter'); if (n) g.removeItem('postLetter', n); };
      q.onFail = q.onComplete;
      q.target = (s) => { const id = (s.to || []).find((x) => !(s.done || []).includes(x)); if (!id) return giver(); const p = g.sys.npcs?.posOf?.(id); return p ? { x: p.x, z: p.z } : giver(); };
    }
    const comp = q.onComplete;
    q.onComplete = (s, gg) => { const r = comp?.(s, gg); if (q.flag) P.S.story.flags[q.flag] = true; return r; };
  }

  // ---------- pickups (things to find, light, plant or help) ----------
  makePickup(q, o, i) {
    const g = this.game; const w = this.spot(o); if (!w) return null;
    const p = { q, o, i, x: w.x, z: w.z, y: w.y + (o.lift || 0), meshes: [], walk: null };
    const add = (name, mat) => { const m = mat ? new THREE.Mesh(propGeometry(name), mat) : makeProp(name); m.position.set(p.x, p.y, p.z); m.rotation.y = w.rot + i * 1.7; if (o.lay) m.rotation.x = -Math.PI / 2; if (o.tilt) { m.rotation.z = 0.5; m.position.y += 0.45; } return m; };
    if (o.prop === 'lanternPost') {
      p.post = add('lanternPost'); p.post.updateMatrix(); p.post.matrixAutoUpdate = false; this.root.add(p.post);
      p.dark = add('lanternPostGlass'); p.lit = add('lanternPostGlass', glassMaterial());
      p.glow = new THREE.Sprite(glowMaterial()); p.glow.scale.setScalar(2.2); p.glow.renderOrder = 4;
      const c = Math.cos(p.post.rotation.y), s = Math.sin(p.post.rotation.y); p.glow.position.set(p.x + 0.42 * c, p.y + 1.74, p.z - 0.42 * s);
      for (const m of [p.dark, p.lit]) { m.updateMatrix(); m.matrixAutoUpdate = false; }
    } else if (o.prop === 'flowerBed') {
      p.bed = add('flowerBed'); p.bloom = add('flowers'); for (const m of [p.bed, p.bloom]) { m.updateMatrix(); m.matrixAutoUpdate = false; }
    } else {
      p.mesh = add(o.prop); if (o.prop === 'babyTurtle') p.mesh.scale.setScalar(1.4);
      if (o.glow) { p.glow = new THREE.Sprite(glowMaterial()); p.glow.scale.setScalar(2.6); p.glow.position.set(p.x, p.y + 0.3, p.z); p.glow.renderOrder = 4; }
    }
    p.it = g.world.addInteract({ id: `tlp_${q.id}_${i}`, x: p.x, y: p.y, z: p.z, r: 2.2, dy: 1.6, label: o.label, icon: q.icon, modes: ['foot'], enabled: () => this.pickupOpen(p), use: () => this.collect(p) });
    this.pickups.push(p); return p;
  }
  got(p) { const s = this.sideOf(p.q.id); return !!s && (s.state === 'done' || (s.got || []).includes(p.i)); }
  pickupOpen(p) { const s = this.sideOf(p.q.id); return s?.state === 'active' && !(s.got || []).includes(p.i) && (p.q.type !== 'star' || !!s.seen); }
  collect(p) {
    const g = this.game; const q = p.q; const s = this.sideOf(q.id); if (!this.pickupOpen(p)) return;
    if (q.night && g.sky.night < 0.5) { g.toast('فانوس رو فقط شب می‌شه روشن کرد 🌙', 'red'); g.audio.play('error'); return; }
    s.got = s.got || []; s.got.push(p.i); s.progress = s.got.length;
    if (q.item) g.addItem(q.item, 1, false);
    if (q.keep === 'flowers') g.player.doAction?.('dig', 1.2, { tool: 'shovel' }); else g.player.doAction?.('cheer', 0.9);
    g.audio.play(q.keep === 'lantern' ? 'magic' : 'coin'); g.particles.sparkle?.(_v.set(p.x, p.y + (q.keep === 'lantern' ? 1.8 : 0.6), p.z), 14, 0xfff3a0);
    if (q.walk) { p.walk = { t: 0 }; const isl = g.world.islandById(this.islandOf(p)); const dx = p.x - (isl?.x ?? p.x - 1), dz = p.z - (isl?.z ?? p.z); const L = Math.hypot(dx, dz) || 1; p.walk.dx = dx / L; p.walk.dz = dz / L; }
    const left = q.goal - s.got.length;
    g.toast(left > 0 ? `${q.icon} ${fa(s.got.length)} از ${fa(q.goal)}` : `${q.icon} همه رو پیدا کردی! برگرد پیش ${NPCS[q.giver]?.name || ''}`, left > 0 ? 'green' : 'gold');
    this.sync();
  }
  islandOf(p) { const t = this.game.sys.townlife.towns.find((x) => x.id === p.o.town); return t?.island || p.o.island || null; }
  /** show / hide pickups to match quest state (called on changes, not every frame) */
  sync() {
    if (!this.ready) return;
    for (const p of this.pickups) {
      const s = this.sideOf(p.q.id); const active = s?.state === 'active'; const got = this.got(p);
      if (p.post) { setShown(p.dark, !got, this.root); setShown(p.lit, got, this.root); p.litOn = got; }
      else if (p.bed) { setShown(p.bed, !got, this.root); setShown(p.bloom, got, this.root); }
      else { const on = (active && !got && (p.q.type !== 'star' || !!s.seen)) || !!p.walk; setShown(p.mesh, on, this.root); if (p.glow) setShown(p.glow, on, this.root); }
    }
  }
  lookScope(n) {
    const g = this.game; const D = g.ui.dialog; const s = this.sideOf('tlStar'); if (!s || s.state !== 'active') return;
    if (g.sky.night < 0.5) { D?.show([{ who: 'mahtab', text: 'الان که روزه! ☀️ ستاره‌ها خوابن. شب که شد بیا؛ می‌تونی توی کافه‌ی بندر استراحت کنی تا شب بشه.' }]); return; }
    s.seen = true; this.sync(); g.audio.play('magic'); g.particles.sparkle?.(_v.set(n.scope.x, n.scope.y + 2.2, n.scope.z), 30, 0xbfe6ff);
    D?.show([{ who: 'player', text: 'واااای! یه ستاره‌ی دنباله‌دار! 🌠' }, { who: 'mahtab', text: 'دیدی؟! افتاد طرف «جزیره‌ی هلالی»! برو پیداش کن، قبل از اینکه یه خرچنگ برش داره! 🦀✨' }]);
  }

  // ---------- dig sites / bottles ----------
  digSite(q, s) {
    const g = this.game; const T = g.sys.treasure; if (!T) return; this.clearSite(q);
    const isl = g.world.islandById(q.island || s.isl); if (!isl) return;
    // a beach spot ~10 m inland from where you'd land, seen from the angle rolled at accept (deterministic → same after load)
    const at = (a) => { const l = g.world.landingSpot(isl, isl.x + Math.sin(a) * isl.r * 3, isl.z + Math.cos(a) * isl.r * 3); return { x: l.x + l.dx * 10, z: l.z + l.dz * 10 }; };
    const a0 = s.ang ?? 0; let p = at(a0);
    for (let k = 1; k < 16 && !this.standable(p.x, p.z); k++) p = at(a0 + k * 0.41);
    const x = p.x, z = p.z;
    T.addSite({ id: 'tl_' + q.id, x, z, y: g.terrain.heightAt(x, z), kind: 'map', table: 'small', gold: q.type === 'rival' ? 80 : 150, items: q.type === 'dig' ? { pearl: 2, ruby: 1 } : undefined, island: isl.id, onDig: () => this.dug(q) });
    T.refreshMarks();
  }
  clearSite(q) {
    const g = this.game; const T = g.sys.treasure; if (!T) return; const id = 'tl_' + q.id;
    for (const s of T.sites) if (s.id === id && s.mark) { s.mark.parent?.remove(s.mark); s.mark = null; }
    T.sites = T.sites.filter((s) => s.id !== id); if (g.state.digSites) delete g.state.digSites[id];
  }
  dug(q) {
    const g = this.game; const s = this.sideOf(q.id); if (!s || s.state !== 'active') return; s.dug = true;
    if (q.type === 'rival') { const Q = g.sys.quests; if (Q.timer?.id === q.id) Q.timer = null; this.after(3.2, () => { g.toast('🏁 رها: «چی؟! زودتر از من؟!» 😲', 'gold'); Q.completeSide(q.id); }); }
    else this.after(3.2, () => g.toast(`🗝️ پیداش کردی! برگرد پیش ${NPCS[q.giver]?.name || ''}`, 'gold'));
  }
  spawnBottles(q, s) {
    const g = this.game; const T = g.sys.treasure; if (!T?.spawnBottle) return; this.clearBottles();
    const n = this.byId[q.giver]; const isl = g.world.islandById('palm'); const cx = n?.x ?? isl.x, cz = n?.z ?? isl.z; const need = q.count - (q.progressOf(s) || 0);
    for (let i = 0; i < need; i++) {
      T.spawnBottle(Math.random); const b = T.bottles[T.bottles.length - 1]; if (!b) break;
      for (let k = 0; k < 30; k++) { const a = (i / need) * Math.PI * 2 + 0.6 + Math.random() * 0.8; const r = 150 + Math.random() * 90; const x = isl.x + (cx - isl.x) * 0.3 + Math.sin(a) * r, z = isl.z + (cz - isl.z) * 0.3 + Math.cos(a) * r; if (g.terrain.heightAt(x, z) < -6) { b.x = x; b.z = z; break; } }
      b.tl = true; this.myBottles.push(b);
    }
  }
  clearBottles() { const T = this.game.sys.treasure; if (!T) return; for (const b of this.myBottles) { const i = T.bottles.indexOf(b); if (i >= 0) { T.bottles.splice(i, 1); b.group.parent?.remove(b.group); } } this.myBottles = []; }
  nearestBottle() { const T = this.game.sys.treasure; const p = this.game.mode === 'ship' ? this.game.ship.pos : this.game.player.pos; let best = null, bd = 1e9; for (const b of this.myBottles) { if (!T.bottles.includes(b)) continue; const d = Math.hypot(b.x - p.x, b.z - p.z); if (d < bd) { bd = d; best = b; } } return best ? { x: best.x, z: best.z } : null; }
  eventSpot(q) { const isl = this.game.world.islandById(q.near.island); const L = isl?.landmarks?.[q.near.landmark]; return L ? { x: L.x, z: L.z } : isl ? { x: isl.x, z: isl.z } : null; }
  onGameEvent(type) {
    const g = this.game; if (!this.ready) return;
    for (const q of PEOPLE_QUESTS) {
      if (q.type !== 'event' || q.event !== type) continue; const s = this.sideOf(q.id); if (s?.state !== 'active') continue;
      const p = this.eventSpot(q); if (!p || g.mode !== 'foot' || Math.hypot(g.player.pos.x - p.x, g.player.pos.z - p.z) > q.near.r) continue;
      s.progress = Math.min(q.count, (s.progress || 0) + 1); g.toast(`${q.icon} ${fa(s.progress)} از ${fa(q.count)}`, s.progress >= q.count ? 'gold' : 'green');
      if (s.progress >= q.count) this.after(4, () => g.say?.(`میمون‌ها دارن می‌رقصن! 🐒💃 برگرد پیش ${NPCS[q.giver]?.name || ''}`, 4));
    }
  }
  after(t, fn) { this.later.push({ t, fn }); }

  // ---------- conversation ----------
  /** called by npcs.talk() for every character; true = handled */
  talk(id) {
    const g = this.game; const D = g.ui.dialog; if (!D || !this.ready) return false;
    const st = g.sys.quests?.step?.(); if (st && st.type === 'talk' && st.npc === id) return false;
    if (this.deliver(id)) return true;
    const n = this.byId[id]; if (!n) return false;
    const met = (this.S.story.flags.met = this.S.story.flags.met || {}); const first = !met[id]; met[id] = true;
    const q = this.questOf(n); const s = q && this.sideOf(q.id); const Q = g.sys.quests;
    if (q && s?.state === 'active' && Q.canTurnIn(q)) { D.show(n.d.thanks, { onDone: () => { Q.completeSide(q.id); this.cheerAt(n); } }); return true; }
    if (first) { D.show(n.d.hello, { onDone: () => this.menu(n, null) }); return true; }
    this.menu(n, this.smallTalk(n)); return true;
  }
  smallTalk(n) {
    const q = this.questOf(n); const s = q && this.sideOf(q.id);
    if (s?.state === 'active') return n.d.waiting;
    if (s?.state === 'done' && n.d.after && Math.random() < 0.6) return pick(n.d.after);
    return pick(n.d.chat);
  }
  menu(n, text) {
    const g = this.game; const D = g.ui.dialog; const d = n.d; const q = this.questOf(n); const s = q && this.sideOf(q.id);
    const ch = [];
    if (q && this.canRepeat(q, s) && !(s?.state === 'active')) ch.push({ text: `${q.icon} ${s?.state === 'done' ? 'یه بار دیگه؟' : 'کاری از دستم برمیاد؟'}`, onPick: () => this.offer(n, q) });
    if (d.favour) ch.push({ text: d.favour.text, onPick: () => this.favour(n) });
    ch.push({ text: '💬 گپ بزنیم', onPick: () => { let t = pick(d.chat); for (let k = 0; k < 4 && t === n.lastChat; k++) t = pick(d.chat); n.lastChat = t; this.menu(n, t); } });
    ch.push({ text: '🙂 از خودت بگو', onPick: () => D.show(d.lore, { onDone: () => this.menu(n, 'دیگه چی دوست داری بدونی؟ 😊') }) });
    ch.push({ text: '👋 خداحافظ', onPick: () => { const b = pick(['به سلامت ناخدا! 👋', 'دریا آروم باشه! 🌊', 'باز هم بیا! 😊', 'مراقب مرغای دریایی باش! 🐦']); this.bubble(n, b); } });
    D.show([{ who: n.id, text: text || pick(d.chat) }], { choices: ch });
  }
  offer(n, q) {
    const g = this.game; const D = g.ui.dialog;
    D.show(n.d.offer, { choices: [{ text: 'قبول می‌کنم! 👍', onPick: () => { g.sys.quests.acceptSide(q.id); this.sync(); this.bubble(n, 'آخ جون! 😍'); } }, { text: 'بعداً', onPick: () => this.bubble(n, 'باشه، هر وقت خواستی! 😊') }] });
  }
  favour(n) {
    const g = this.game; const D = g.ui.dialog; const f = n.d.favour;
    if (f.dance) { D.show([{ who: n.id, text: f.say }], { onDone: () => { const p = g.player; if (p.onGround && !p.busy?.()) { p.doAction('dance', 4); g.particles.notes?.(_v.copy(p.pos).setY(p.pos.y + 2)); g.stat('dances'); g.sys.quests?.onEvent?.('dance'); } n.ovAnim = 'dance'; n.ovT = 4; g.audio.play('cheer', { volume: 0.4 }); } }); return; }
    if (!this.has(f.need)) { D.show([{ who: n.id, text: `برای این کار ${this.needText(f.need)} لازم دارم! 😊` }]); return; }
    for (const [k, c] of Object.entries(f.need)) this.take(k, c);
    this.give(f.give); if (f.weather) { g.weather.set(f.weather); g.particles.sparkle?.(_v.set(n.x, n.y + 2.5, n.z), 20, 0xfff3a0); }
    g.audio.play('buy'); this.cheerAt(n); D.show([{ who: n.id, text: f.say }]);
  }
  deliver(id) {
    const g = this.game; const q = PEOPLE_QUESTS.find((x) => x.type === 'mail'); const s = q && this.sideOf(q.id); if (!s || s.state !== 'active') return false;
    if (!(s.to || []).includes(id) || (s.done || []).includes(id)) return false;
    s.done = s.done || []; s.done.push(id); s.progress = s.done.length; g.removeItem('postLetter', 1); g.audio.play('coin'); if (this.byId[id]) this.cheerAt(this.byId[id]);
    const left = q.goal - s.done.length;
    g.ui.dialog.show([{ who: 'player', text: 'یه نامه داری! ✉️' }, { who: id, text: MAIL_LINES[id] || 'نامه برای من؟! ممنونم! 💌' }], { onDone: () => g.toast(left > 0 ? `✉️ ${fa(s.done.length)} از ${fa(q.goal)} نامه رسید` : '✉️ همه‌ی نامه‌ها رسید! برگرد پیش پرستو', left > 0 ? 'green' : 'gold') });
    return true;
  }
  cheerAt(n) { n.ovAnim = n.d.seated ? 'sitWave' : 'cheer'; n.ovT = 2.2; }
  bubble(n, text) { const TL = this.game.sys.townlife; if (n.group.parent) { TL?.bubbles?.show(n.group, text, 2.6, n.d.seated ? 1.75 : n.d.look.kid ? 1.65 : 2.3); n.bubT = 2.6; } }
  markOf(n) {
    const q = this.questOf(n); if (!q) return null; const s = this.sideOf(q.id);
    if (s?.state === 'active') return q.canTurnIn(s) ? 'turn' : null;
    return this.canRepeat(q, s) ? 'offer' : null;
  }

  // ---------- per frame ----------
  /** runs inside townlife.update while the shared impostor batch is open (outdoors only) */
  feed(imp, cam, dt) {
    const g = this.game; if (!this.ready) return; this.frame++;
    const pl = g.player.pos; const DL = g.ui.dialog; const foot = g.mode === 'foot'; const night = g.sky?.night ?? 0;
    for (const n of this.list) {
      const d2 = (n.x - cam.x) ** 2 + (n.z - cam.z) ** 2; const ch = n.char;
      if (d2 > 220 * 220) { if (ch._lod !== 2) { setShown(ch, false); ch._lod = 2; } if (n.mark.parent) this.root.remove(n.mark); continue; }
      if ((this.frame + n.x) % 20 < 1 || n.mk === undefined) { n.mk = this.markOf(n); if (n.d.poseDone) n.pose = this.sideOf(n.d.quest)?.state === 'done' ? n.d.poseDone : n.d.pose; }
      if (n.bubT > 0) n.bubT -= dt;
      const showMark = n.mk && d2 < 80 * 80 && !(n.talkT > 0 && DL?.isOpen) && !(n.bubT > 0);
      if (showMark) { n.mark.material = this.mats[n.mk]; n.mark.position.y = n.y + (n.d.look.kid ? 2.05 : 2.75) - (n.d.seated ? 0.45 : 0) + Math.sin(this.frame * 0.08 + n.x) * 0.08; }
      setShown(n.mark, !!showMark, this.root);
      const lod = lodChar(imp, ch, d2, n.x, n.y + n.yOff, n.z, n.h, this.root, 0, n.d.seated ? 1 : 0);
      if (lod !== 0) { n.acc = 0; continue; }
      if (n.talkT > 0) n.talkT -= dt; if (n.greetT > 0) n.greetT -= dt; if (n.ovT > 0) n.ovT -= dt;
      const talking = n.talkT > 0 && DL?.isOpen; ch.talking = talking && DL.curWho === n.id && !DL.typed;
      const dPl = foot ? Math.hypot(pl.x - n.x, pl.z - n.z) : 99; let anim = n.pose; let want = n.home.rot;
      if (n.ovT > 0) { anim = n.ovAnim; if (dPl < 12) want = Math.atan2(pl.x - n.x, pl.z - n.z); }
      else if (talking) { anim = n.d.seated ? 'sitTalk' : 'talk'; want = Math.atan2(pl.x - n.x, pl.z - n.z); }
      else if (dPl < 4.5) {
        want = Math.atan2(pl.x - n.x, pl.z - n.z);
        if (!n.greeted) { n.greeted = true; n.greetT = 1.8; this.bubble(n, n.mk === 'offer' && !this.S.story.flags.met?.[n.id] ? 'سلام ناخدا! یه لحظه بیا! 👋' : n.mk === 'turn' ? 'آوردی؟! 😍' : pick(['سلام! 👋', 'به‌به! ناخدا! 😄', 'چه خبر؟ 🙂'])); }
        if (n.greetT > 0) anim = n.d.seated ? 'sitWave' : 'wave';
      } else if (dPl > 9) n.greeted = false;
      n.h += wrapAngle(want - n.h) * Math.min(1, dt * 5);
      const G = n.group; G.position.set(n.x, n.y + n.yOff, n.z); G.rotation.y = n.h;
      n.acc += dt; if (d2 < 22 * 22 || (this.frame + n.x) % 2 < 1) { ch.play(anim); ch.update(n.acc, 0); n.acc = 0; }
      if (n.vane && d2 < 60 * 60) { const w = g.weather?.wind; if (w) n.vane.rotation.y += wrapAngle(Math.atan2(w.x, w.z) - n.vane.rotation.y) * Math.min(1, dt * 1.5) + Math.sin(this.frame * 0.05) * 0.004; }
      if (n.id === 'fereydoun' && d2 < 30 * 30 && Math.random() < dt * 2.5) g.particles.dust?.(_v.set(n.x + Math.sin(n.home.rot) * 1.25, n.y + 0.9, n.z + Math.cos(n.home.rot) * 1.25), 0xffffff, 1);
    }
    // lit lanterns glow at night; walking turtles
    for (const p of this.pickups) {
      if (p.post) { const on = p.litOn && night > 0.3 && Math.abs(p.x - cam.x) < 260 && Math.abs(p.z - cam.z) < 260; setShown(p.glow, on, this.root); }
      if (p.walk) this.walkTurtle(p, dt);
    }
    // letters: little envelopes over the people still waiting for one
    const mq = this.sideOf('tlMail'); let k = 0;
    if (mq?.state === 'active') for (const id of mq.to || []) {
      if ((mq.done || []).includes(id) || k >= this.mailMarks.length) continue; const pos = g.sys.npcs?.posOf?.(id); if (!pos) continue;
      const m = this.mailMarks[k++]; m.position.set(pos.x, (pos.y ?? this.ground(pos.x, pos.z)) + 2.9 + Math.sin(this.frame * 0.08) * 0.08, pos.z); setShown(m, true, this.root);
    }
    for (; k < this.mailMarks.length; k++) setShown(this.mailMarks[k], false, this.root);
  }
  walkTurtle(p, dt) {
    const g = this.game; const W = p.walk; W.t += dt; const m = p.mesh;
    const x = m.position.x + W.dx * dt * 1.1, z = m.position.z + W.dz * dt * 1.1; const h = g.terrain.heightAt(x, z); const sea = g.ocean?.heightAt?.(x, z) ?? 0;
    m.position.set(x, Math.max(h, sea - 0.15) + Math.abs(Math.sin(W.t * 9)) * 0.03, z); m.rotation.y = Math.atan2(W.dx, W.dz) + Math.sin(W.t * 9) * 0.12;
    if (h < sea - 0.25 || W.t > 25) { if (!W.splash) { W.splash = true; g.particles.splash?.(_v.set(x, sea, z), 0.5); } m.scale.setScalar(Math.max(0.01, m.scale.x - dt * 1.5)); if (m.scale.x <= 0.02) { p.walk = null; m.scale.setScalar(1.4); this.sync(); } }
  }
  update(dt) {
    const g = this.game; if (!this.ready) return;
    this.root.visible = !g.inInterior;
    for (let i = this.later.length - 1; i >= 0; i--) { const L = this.later[i]; L.t -= dt; if (L.t <= 0) { this.later.splice(i, 1); L.fn(); } }
  }

  // ---------- markers / hooks ----------
  markers() {
    const out = this._mk || (this._mk = []); out.length = 0; if (!this.ready || !this.S) return out; // read every HUD frame: reuse
    const tracked = this.S.tracked;
    for (const q of PEOPLE_QUESTS) {
      const s = this.sideOf(q.id); if (s?.state !== 'active' || q.id === tracked || !q.target) continue;
      const t = q.target(s); if (!t) continue;
      const m = q._mark || (q._mark = { x: 0, z: 0, icon: q.icon, label: q.name }); m.x = t.x; m.z = t.z; out.push(m);
    }
    return out;
  }
  onStart() {
    if (!this.ready) return; const g = this.game; this.later = []; this.clearBottles();
    for (const n of this.list) { n.talkT = 0; n.ovT = 0; n.greeted = false; n.mk = undefined; }
    for (const p of this.pickups) if (p.walk) { p.walk = null; p.mesh.scale.setScalar(1.4); p.mesh.position.set(p.x, p.y, p.z); }
    for (const q of PEOPLE_QUESTS) {
      const s = this.sideOf(q.id);
      if (q.type === 'dig' || q.type === 'rival') { if (s?.state === 'active' && !s.dug) { this.digSite(q, s); if (q.type === 'rival' && !g.sys.quests.timer) g.sys.quests.timer = { id: q.id, t: q.time || 300 }; } else this.clearSite(q); }
      if (q.type === 'stat' && s?.state === 'active' && !q.canTurnIn(s)) this.spawnBottles(q, s);
    }
    this.sync();
  }
  reset() { this.later = []; }
  save() {}
  debugInfo() {
    const g = this.game; return this.list.map((n) => ({ id: n.id, x: +n.x.toFixed(1), z: +n.z.toFixed(1), y: +n.y.toFixed(2), terrain: +g.terrain.heightAt(n.x, n.z).toFixed(2), lod: n.char._lod, mark: n.mk || null }));
  }
}
