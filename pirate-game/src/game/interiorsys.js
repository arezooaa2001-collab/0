// Interior manager: wraps buildInterior(id) results into playable spaces (scene, lights, colliders, exits,
// interactables, camera clamp) and runs interior logic: tavern patrons & notice board, captain's map table,
// museum pedestals, temple puzzles & cartoon traps, crystal-beam puzzle, cave chests.
import * as THREE from 'three';
import { Colliders } from './colliders.js';
import { Character, randomLook } from '../models/character.js';
import { ITEMS, TIPS, DIALOGS } from '../world/data.js';
import { clamp } from '../core/util.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
const lines = (key) => (DIALOGS[key] || []).map((l) => ({ who: l[0] === 'Q' ? 'parrot' : l[0] === 'P' ? 'player' : l[0], text: l[1] }));
const PLATE_ORDER = ['sun', 'moon', 'star', 'wave'];
const PLATE_NAME = { sun: 'خورشید ☀️', moon: 'ماه 🌙', star: 'ستاره ⭐', wave: 'موج 🌊' };
const NPC_SPOT = { tavern: { goli: 'keeper' }, museum: { niloofar: 'curator' }, captain: { bahram: 'captain' } };
const CHEST_LOOT = { cave_skull: { table: 'big', items: { goblet: 1 } }, cave_rock: { table: 'medium', items: { rum: 0 } }, cave_waterfall: { table: 'medium', items: { statue: 1 } }, cave_crystal: { table: 'medium', items: { crystalLantern: 1 } } };

export class InteriorManager {
  constructor(game) { this.name = 'interiors'; this.game = game; this.cache = {}; }
  get S() { return this.game.state; }
  get(id) {
    if (this.cache[id]) return this.cache[id];
    const build = this.game.opts.buildInterior; if (!build) return null;
    let data; try { data = build(id); } catch (e) { console.error('interior', id, e); return null; }
    if (!data) return null;
    const scene = new THREE.Scene(); scene.background = new THREE.Color(data.background ?? 0x1a1410);
    if (data.fog) scene.fog = new THREE.Fog(data.fog.color, data.fog.near, data.fog.far);
    scene.add(data.group);
    const A = data.ambient || { sky: 0xffe6c0, ground: 0x3a2a1a, intensity: 0.8 };
    scene.add(new THREE.HemisphereLight(A.sky, A.ground, A.intensity));
    for (const l of data.lights || []) if (!l.parent) scene.add(l);
    // one spare light for effects (chest glow, beams): a fixed light count means no shader recompiles mid-play
    const fxLight = new THREE.PointLight(0xffd36b, 0, 8, 2); fxLight.castShadow = false; scene.add(fxLight);
    const colliders = new Colliders(); for (const c of data.colliders || []) colliders.add(c);
    const zones = data.zones || [];
    data.onColliderToggle = (cid, en) => colliders.setEnabled(cid, en);
    const inZone = (z, x, zz, pad = 0) => { const dx = x - z.x, dz = zz - z.z; const c = Math.cos(-(z.rot || 0)), s = Math.sin(-(z.rot || 0)); const lx = dx * c - dz * s, lz = dx * s + dz * c; return Math.abs(lx) < z.w / 2 + pad && Math.abs(lz) < z.d / 2 + pad; };
    const space = {
      colliders, terrain: null, ocean: null, floor: data.floor ?? 0, surface: id.startsWith('cave') || id === 'temple' ? 'stone' : 'wood', waterLevel: data.waterLevel ?? -99,
      slippery: (x, z) => zones.some((zn) => zn.type === 'slippery' && inZone(zn, x, z)),
      bounds: (p) => { if (p.y < (data.floor ?? 0) - 6) { const s = data.spawn; p.x = s.x; p.y = s.y; p.z = s.z; } },
    };
    const inter = { id, scene, space, data, zones, inZone, fxLight, interactables: [], music: id === 'tavern' || id === 'captain' || id === 'museum' ? 'port' : 'cave' };
    inter.clampDist = (target, yaw, pitch, d) => this.clampDist(inter, target, yaw, pitch, d);
    inter.update = (dt) => data.update?.(dt, { player: this.game.player.pos, time: this.game.time, night: this.game.sky.night });
    // exit
    const ex = data.exit || { ...data.spawn, r: 1.6 };
    inter.interactables.push({ id: 'exit', x: ex.x, y: ex.y ?? 0, z: ex.z, r: ex.r || 1.8, dy: 3, label: ex.label || 'خروج 🚪', icon: '🚪', modes: ['foot'], use: () => this.game.exitInterior() });
    // interactables from the builder
    for (const it of data.interactables || []) inter.interactables.push({ ...it, r: it.r || 1.8, dy: it.dy ?? 3, icon: it.icon || '✋', modes: ['foot'], use: () => this.use(inter, it) });
    // named NPCs who live here
    const npcs = this.game.sys.npcs; if (npcs) { const spots = {}; for (const [npc, spot] of Object.entries(NPC_SPOT[id] || {})) if (data.spots?.[spot]) spots[npc] = data.spots[spot]; npcs.attachInterior(id, scene, inter.interactables, spots); }
    this.setupExtras(inter);
    this.cache[id] = inter; return inter;
  }
  // camera: pull in before walls/ceilings
  clampDist(inter, target, yaw, pitch, d) {
    const C = inter.space.colliders; const cp = Math.cos(pitch), sp = Math.sin(pitch); const fx = Math.sin(yaw), fz = Math.cos(yaw); const ceil = inter.data.ceiling ?? 99;
    const list = C.query(target.x, target.z, d + 1, this._q || (this._q = []));
    for (let t = 0.6; t <= d; t += 0.25) {
      const x = target.x - fx * cp * t, z = target.z - fz * cp * t, y = target.y + sp * t;
      if (y > ceil - 0.35) return Math.max(1.2, t - 0.3);
      for (const o of list) { if (o.noCam || !o.enabled) continue; if (y > o.y0 - 0.2 && y < o.y1 + 0.2 && C.inside2D(o, x, z, 0.3)) return Math.max(1.2, t - 0.35); }
    }
    return d;
  }
  onEnter(inter) {
    const id = inter.id; const g = this.game;
    if (id === 'temple') { inter.boulderArmed = true; this.templeSync(inter); }
    if (id === 'museum') this.museumSync(inter);
    if (id === 'cave_crystal') this.crystalSync(inter);
    if (inter.chest && this.S.opened['chest_' + id]) inter.chest.setOpen(1);
    if (id === 'tavern') g.audio.play('cheer', { vol: 0.3 });
  }
  onExit(inter) { void inter; }

  // ---------- extras per interior ----------
  setupExtras(inter) {
    const g = this.game; const d = inter.data; const sp = d.spots || {};
    // tavern patrons + musician
    if (inter.id === 'tavern') {
      inter.patrons = [];
      const seats = ['patron1', 'patron2', 'patron3', 'patron4'].map((k) => sp[k]).filter(Boolean);
      seats.forEach((s, i) => { const c = new Character(randomLook(900 + i * 17), { name: 'patron' }); c.group.position.set(s.x, s.y ?? 0, s.z); c.group.rotation.y = s.rot ?? 0; c.play('sit'); inter.scene.add(c.group); inter.patrons.push({ c, t: i * 1.7, s }); });
      if (sp.musician) { const c = new Character({ ...randomLook(4242), hat: 'tricorn' }, { name: 'musician' }); c.group.position.set(sp.musician.x, sp.musician.y ?? 0, sp.musician.z); c.group.rotation.y = sp.musician.rot ?? 0; c.play('dance'); inter.scene.add(c.group); inter.musician = c; }
    }
    // chests in caves / temple
    const chestSpot = sp.chest; const P = g.opts.props;
    if (chestSpot && (inter.id.startsWith('cave') || inter.id === 'temple')) {
      const ch = P?.treasureChest ? P.treasureChest({ kind: inter.id === 'temple' ? 'gold' : 'wood' }) : null;
      if (ch) { ch.group.position.set(chestSpot.x, chestSpot.y ?? 0, chestSpot.z); ch.group.rotation.y = chestSpot.rot ?? 0; inter.scene.add(ch.group); inter.chest = ch; }
      const key = 'chest_' + inter.id;
      inter.interactables.push({ id: 'chest', x: chestSpot.x, y: chestSpot.y ?? 0, z: chestSpot.z, r: 2.2, dy: 3, label: 'باز کردن صندوق', icon: '🧰', modes: ['foot'], enabled: () => !this.S.opened[key] && this.chestReady(inter), use: () => this.openChest(inter) });
    }
    if (inter.id === 'cave_crystal') this.buildCrystalPuzzle(inter);
    if (inter.id === 'museum') inter.shown = {};
  }
  chestReady(inter) {
    if (inter.id === 'temple') return !!this.S.story.flags.templeSecret;
    if (inter.id === 'cave_crystal') return !!this.S.story.flags.crystalBeam || this.S.story.chapter > 8;
    return true;
  }
  openChest(inter) {
    const g = this.game; const key = 'chest_' + inter.id; if (this.S.opened[key]) return; this.S.opened[key] = Date.now();
    const ch = inter.chest; const pos = ch ? ch.group.position.clone() : g.player.pos.clone(); let t = 0;
    g.audio.play('chestOpen'); g.player.doAction('cheer', 2);
    const light = inter.fxLight; light.color.set(0xffd36b); light.distance = 8; light.intensity = 0; light.position.copy(pos).add(_v.set(0, 1.4, 0));
    inter.anims = inter.anims || []; inter.anims.push((dt) => { t += dt; ch?.setOpen(clamp(t / 0.7, 0, 1)); light.intensity = Math.min(1, t) * 5 * (t < 3 ? 1 : Math.max(0, 1 - (t - 3))); if (t > 0.5 && !inter._burst) { inter._burst = true; g.particles.coins(_v.copy(pos).setY(pos.y + 1.2), 40); g.particles.sparkle(_v, 30); } if (t > 4.2) { light.intensity = 0; inter._burst = false; return true; } return false; });
    if (inter.id === 'temple') {
      g.addItem('greenGem', 1); g.addGold(350); g.addXP(150); g.ui.hud?.banner?.('🟢 گوهر سبز طوفان!', 'معبد خورشید رازش را به تو سپرد');
      this.templeSync(inter); inter.data.openDoor?.('vault'); inter.space.colliders.setEnabled('doorVault', false);
      g.sys.quests?.onEvent?.('puzzle', 'sunTiles'); g.stat('puzzles');
      return;
    }
    const L = CHEST_LOOT[inter.id] || { table: 'medium' }; const T = g.sys.treasure;
    const rw = T ? T.rollRewards({ table: L.table, items: Object.fromEntries(Object.entries(L.items || {}).filter(([, n]) => n > 0)), gold: 80 }) : { items: {}, gold: 120 };
    if (inter.id === 'cave_crystal') { g.addItem('crystalLantern', 1); delete rw.items.crystalLantern; g.sys.quests?.onEvent?.('puzzle', 'crystals'); }
    if (T) T.give(rw, { kind: 'cave', id: key }); else g.addGold(rw.gold);
  }

  // ---------- interactable routing ----------
  use(inter, it) {
    const g = this.game; const D = g.ui.dialog; const id = it.id;
    if (typeof it.use === 'function') { it.use(g, inter, it); return; } // add-on region interiors bring their own handlers
    if (id === 'counter' && inter.id === 'tavern') { g.sys.npcs?.talk('goli'); return; }
    if (id === 'curator' || id === 'counter' && inter.id === 'museum') { g.sys.npcs?.talk('niloofar'); return; }
    if (id === 'captain') { g.sys.npcs?.talk('bahram'); return; }
    if (id === 'board') { const tip = TIPS[Math.floor(Math.random() * TIPS.length)]; D?.show([{ who: 'parrot', text: '📜 روی تابلوی اعلانات نوشته: ' + tip }], { choices: [{ text: '📜 مأموریت‌ها', onPick: () => g.ui.menus?.open('quests') }, { text: 'باشه', onPick: () => {} }] }); return; }
    if (id === 'mapTable') { g.audio.play('open'); g.ui.menus?.open('map'); return; }
    if (inter.id === 'temple') { this.templeUse(inter, it); return; }
    if (inter.id === 'cave_crystal' && id.startsWith('prism')) { this.rotatePrism(inter, +id.slice(5)); return; }
    if (id === 'altar') { if (!this.S.opened.altar) { this.S.opened.altar = 1; g.addItem('ancientMap', 1); g.addXP(60); g.particles.sparkle(_v.set(it.x, (it.y ?? 0) + 1.2, it.z), 30); g.audio.play('magic'); } else g.toast('محراب خالی است 🍄'); return; }
    if (id === 'chest') return;
    g.toast(it.label || '...');
  }

  // ---------- museum ----------
  museumSync(inter) {
    const g = this.game; const ped = inter.data.spots?.pedestals || []; const P = g.opts.props; const items = Object.keys(this.S.museum || {});
    items.forEach((id, i) => {
      if (i >= ped.length || inter.shown[id]) return; const p = ped[i];
      const m = P?.itemModel ? P.itemModel(id) : null; let obj = m?.group || m;
      if (!obj) { obj = new THREE.Mesh(new THREE.IcosahedronGeometry(0.25, 1), new THREE.MeshStandardMaterial({ color: 0xffd23a, metalness: 0.7, roughness: 0.25, emissive: 0x553300 })); }
      obj.position.set(p.x, p.y + 0.05, p.z); inter.scene.add(obj); inter.shown[id] = obj;
      // little floating label
      const c = document.createElement('canvas'); c.width = 256; c.height = 48; const x = c.getContext('2d'); x.font = '600 26px Vazirmatn, sans-serif'; x.fillStyle = '#ffe8b0'; x.textAlign = 'center'; x.direction = 'rtl'; x.fillText(`${ITEMS[id]?.icon || ''} ${ITEMS[id]?.name || id}`, 128, 32);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })); s.scale.set(1.6, 0.3, 1); s.position.set(p.x, p.y + 1.15, p.z); inter.scene.add(s);
    });
  }

  // ---------- temple ----------
  templeSync(inter) {
    const F = this.S.story.flags; const D = inter.data;
    const sol = D.puzzle?.statues || D.statueSolution || [0, 0, 0]; inter.statues = inter.statues || (F.templeStatues ? [...sol] : [1, 3, 2]);
    inter.statues.forEach((k, i) => D.setStatueRot?.(i, k));
    if (F.templeA) { D.openDoor?.('a'); inter.space.colliders.setEnabled('doorA', false); }
    if (F.templePlates) for (const p of (D.puzzle?.plates || PLATE_ORDER)) D.pressPlate?.(p, true);
    if (F.templeSecret) { D.openDoor?.('secret'); inter.space.colliders.setEnabled('doorSecret', false); }
    const inv = this.S.inv; ['redGem', 'greenGem', 'blueGem'].forEach((gm, i) => D.setGem?.(i, !!inv[gm] || !!F.gatePlaced));
    if (this.S.opened.chest_temple) { D.openDoor?.('vault'); inter.space.colliders.setEnabled('doorVault', false); }
    inter.plateSeq = []; inter.plateDown = {};
  }
  templeUse(inter, it) {
    const g = this.game; const D = inter.data; const F = this.S.story.flags; const id = it.id;
    if (id.startsWith('statue')) {
      const i = +id.slice(6); if (F.templeA) { g.toast('مجسمه‌ها سر جایشان قفل شده‌اند ☀️'); return; }
      inter.statues[i] = (inter.statues[i] + 1) % 4; D.setStatueRot?.(i, inter.statues[i]); g.audio.play('rockRoll', { vol: 0.5 }); g.cameraCtl.shake(0.15);
      const sol = D.puzzle?.statues || D.statueSolution || [0, 0, 0];
      if (inter.statues.every((k, j) => k === sol[j])) { F.templeA = true; F.templeStatues = true; setTimeout(() => { D.openDoor?.('a'); inter.space.colliders.setEnabled('doorA', false); g.audio.play('unlock'); g.cameraCtl.shake(0.4); g.say('دررر باز شد! همه‌ی خورشیدها به نقاشی نگاه می‌کنن! ☀️', 4); g.addXP(40); }, 600); }
      return;
    }
    if (id === 'torch') {
      if (!F.templePlates) { g.toast('مشعل تکان نمی‌خورد... شاید اول باید سنگ‌های نشانه را فشار داد 🤔'); g.audio.play('error'); return; }
      if (F.templeSecret) return; F.templeSecret = true; D.openDoor?.('secret'); inter.space.colliders.setEnabled('doorSecret', false); g.audio.play('unlock'); g.cameraCtl.shake(0.5); g.say('یه در مخفی! اتاق گنج! 💎', 4); g.addXP(50);
      return;
    }
    if (id === 'altar') {
      const have = ['redGem', 'greenGem', 'blueGem'].filter((gm) => this.S.inv[gm] || F.gatePlaced);
      ['redGem', 'greenGem', 'blueGem'].forEach((gm, i) => D.setGem?.(i, have.includes(gm)));
      g.audio.play('magic', { vol: 0.6 }); g.particles.sparkle(_v.set(it.x, (it.y ?? 0) + 1.4, it.z), 16);
      if (have.length >= 3) g.say('هر سه گوهر طوفان می‌درخشند! حالا دروازه‌ی جزیره‌ی تاج طوفان منتظر ماست! 🌀', 4);
      else g.say(`روی محراب جای سه گوهر است: قرمز، سبز و آبی. تو ${have.length} تا داری! 💎`, 4);
      return;
    }
    if (id === 'chest') return;
    g.toast(it.label || '');
  }
  templeUpdate(inter, dt) {
    const g = this.game; const D = inter.data; const F = this.S.story.flags; const p = g.player.pos;
    // pressure plates: step on them in the mural order
    const ORDER = D.puzzle?.plates || PLATE_ORDER;
    if (!F.templePlates) for (const pl of D.plates || []) {
      const on = Math.hypot(p.x - pl.x, p.z - pl.z) < (pl.r || 0.9) && Math.abs(p.y - (pl.y ?? D.floor ?? 0)) < 1.2;
      if (on && !inter.plateDown[pl.id]) {
        inter.plateDown[pl.id] = true; D.pressPlate?.(pl.id, true); g.audio.play('click');
        inter.plateSeq.push(pl.id); const k = inter.plateSeq.length - 1;
        if (inter.plateSeq[k] !== ORDER[k]) {
          // wrong: funny dust puff from the ceiling & reset
          g.audio.play('trap'); g.particles.dust(_v.set(p.x, p.y + 3, p.z), 0xd9c9a0, 20); g.particles.stars(_v.set(p.x, p.y + 2, p.z), 6); g.player.doAction('hit', 0.8);
          g.toast(`اشتباه! ترتیب درست روی نقاشی دیوار است (اول ${PLATE_NAME[ORDER[0]]})`, 'red');
          setTimeout(() => { for (const q of ORDER) { D.pressPlate?.(q, false); inter.plateDown[q] = false; } inter.plateSeq = []; }, 900);
        } else if (inter.plateSeq.length === ORDER.length) { F.templePlates = true; g.audio.play('unlock'); g.say('آفرین! حالا اون مشعل روی دیوار رو بکش! 🔥', 4); g.addXP(40); }
        else g.toast(`✔️ ${PLATE_NAME[pl.id]}`);
      }
      if (!on && inter.plateDown[pl.id] && !inter.plateSeq.includes(pl.id)) { inter.plateDown[pl.id] = false; D.pressPlate?.(pl.id, false); }
    }
    // rolling boulder trap
    for (const z of inter.zones) if (z.type === 'boulderTrigger' && inter.boulderArmed && inter.inZone(z, p.x, p.z)) { inter.boulderArmed = false; D.startBoulder?.(); g.audio.play('rockRoll'); g.say('وای! سنگ غلتان! برو توی تورفتگی دیوار! 😱', 3); g.cameraCtl.shake(0.4); }
    const b = D.boulderState?.();
    if (b?.active) {
      if (Math.random() < dt * 8) g.cameraCtl.shake(0.12);
      const d = Math.hypot(p.x - b.pos.x, p.z - b.pos.z);
      if (d < b.radius + 0.45 && Math.abs(p.y + 0.9 - b.pos.y) < b.radius + 1 && !inter.bonked) {
        inter.bonked = 1.5; g.audio.play('hit'); g.particles.hitBonk?.(_v.set(p.x, p.y + 1.5, p.z)); g.player.doAction('knocked', 1.2);
        g.toast('بوینگ! 🪨 سنگ تو رو تا اول راهرو قِل داد!', 'red'); const s = D.spots?.corridorStart || { x: 0, y: 0, z: -10, rot: Math.PI }; setTimeout(() => g.player.setPos(s.x, s.y ?? 0, s.z, s.rot ?? g.player.heading), 500);
        setTimeout(() => { inter.boulderArmed = true; }, 2500);
      }
    } else if (b && !b.active && !inter.boulderArmed && !inter.rearm) { inter.rearm = setTimeout(() => { inter.boulderArmed = true; inter.rearm = null; }, 6000); }
    if (inter.bonked) inter.bonked = Math.max(0, inter.bonked - dt);
  }

  // ---------- funny cave traps ----------
  traps(inter, dt) {
    const g = this.game; const p = g.player; if (!p.onGround) { for (const z of inter.zones) if (z.cool) z.cool = Math.max(0, z.cool - dt); return; }
    for (const z of inter.zones) {
      if (z.type !== 'trap') continue; if (z.cool) { z.cool = Math.max(0, z.cool - dt); continue; }
      if (!inter.inZone(z, p.pos.x, p.pos.z)) continue; z.cool = 7;
      const head = _v.set(p.pos.x, p.pos.y + 2.2, p.pos.z);
      if (z.kind === 'spring') { p.vy = 10.5; p.state = 'air'; g.audio.play('jump'); g.audio.play('poof', { vol: 0.6 }); g.particles.coins(head, 14); g.particles.stars(head, 6); g.cameraCtl.shake(0.3); g.toast('بوینگ! سکه‌ها تقلبی بودن و زیرشون فنر بود! 🤡'); }
      else if (z.kind === 'bats') { g.audio.play('trap'); g.particles.dust(head, 0x2a2430, 22); g.particles.stars(head, 5); p.doAction('hit', 0.8); g.cameraCtl.shake(0.2); g.toast('جیغ‌جیغ! یه دسته خفاش خواب‌آلود از جا پریدن! 🦇'); }
      else if (z.kind === 'drip') { g.audio.play('splash'); g.particles.splash(head, 0.6); p.doAction('hit', 0.6); g.toast('شلپ! یه قطره‌ی گنده افتاد رو کلاهت! 💧'); }
      g.stat?.('traps');
    }
  }

  // ---------- crystal-beam puzzle ----------
  buildCrystalPuzzle(inter) {
    const d = inter.data; const sp = d.spots || {}; const s0 = d.spawn; const c0 = sp.chest || { x: s0.x, y: s0.y, z: s0.z - 12 };
    // a light source near the entrance, 3 rotatable prisms along the path, a crystal barrier before the chest
    const P0 = new THREE.Vector3(s0.x + 2.2, (s0.y ?? 0) + 1.4, s0.z - 1.5); const P3 = new THREE.Vector3(c0.x, (c0.y ?? 0) + 1.4, c0.z + 2.2);
    const pts = [0.3, 0.55, 0.8].map((t, i) => new THREE.Vector3().lerpVectors(P0, P3, t).add(new THREE.Vector3(i === 1 ? -2.2 : 2.2, 0, 0)));
    inter.prismPts = pts; inter.beamSrc = P0; inter.beamDst = P3;
    const gem = (col) => new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.6, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.88 });
    const src = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), gem(0xfff3a0)); src.position.copy(P0); inter.scene.add(src); inter.srcMesh = src;
    inter.prisms = pts.map((p, i) => {
      const g = new THREE.Group(); g.position.copy(p).setY(p.y - 1.4);
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 1.0, 8), new THREE.MeshStandardMaterial({ color: 0x5a5470, roughness: 0.8 })); ped.position.y = 0.5; g.add(ped);
      const pr = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.9, 3), gem([0x7fd8ff, 0xff7fd8, 0x9dff7f][i])); pr.position.y = 1.4; pr.rotation.x = Math.PI; g.add(pr);
      inter.scene.add(g); inter.space.colliders.add({ type: 'cyl', x: p.x, y: p.y - 1.4, z: p.z, r: 0.55, h: 1.0 });
      inter.interactables.push({ id: 'prism' + i, x: p.x, y: p.y - 1.4, z: p.z, r: 1.8, dy: 3, label: 'چرخاندن کریستال', icon: '🔷', modes: ['foot'], use: () => this.rotatePrism(inter, i) });
      return { g, pr, rot: (i + 1) % 4, target: 0 };
    });
    // crystal barrier
    // a wall of tall crystal shards (hexagonal prisms with pointed tips) that melts away when the beam arrives
    const bar = new THREE.Group(); const shardMat = new THREE.MeshStandardMaterial({ color: 0xb69cff, emissive: 0x7a52ff, emissiveIntensity: 0.55, transparent: true, opacity: 0.82, roughness: 0.08, metalness: 0.1, flatShading: true });
    for (let i = 0; i < 11; i++) {
      const x = -1.75 + i * 0.35 + Math.sin(i * 7.1) * 0.06, h = 2.2 + Math.abs(Math.sin(i * 2.3)) * 1.6 + (i % 2) * 0.4, r = 0.2 + Math.abs(Math.sin(i * 3.7)) * 0.1;
      const s = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.1, h, 6), shardMat); s.position.set(x, h / 2, Math.sin(i * 5.3) * 0.12); s.rotation.z = Math.sin(i * 1.9) * 0.12; bar.add(s);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(r, r * 2.4, 6), shardMat); tip.position.set(0, h / 2 + r * 1.2, 0); s.add(tip);
    }
    bar.position.copy(P3).setY(P3.y - 1.4); inter.scene.add(bar); inter.barrier = bar; bar.material = shardMat; inter.space.colliders.add({ type: 'box', x: P3.x, y: P3.y + 0.1, z: P3.z, w: 3.4, h: 3, d: 0.6, id: 'crystalBarrier' });
    // beam segments
    inter.beams = [0, 1, 2, 3].map(() => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1, 6, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff6b0, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })); m.visible = false; inter.scene.add(m); return m; });
    inter.beamLight = new THREE.PointLight(0xfff0a0, 0, 7, 2); inter.scene.add(inter.beamLight);
  }
  // each prism must face its next waypoint: correct rotation = 0 (after k*90° steps)
  rotatePrism(inter, i) {
    const g = this.game; const p = inter.prisms[i]; if (this.S.story.flags.crystalBeam) { g.toast('نور به در رسیده ✨'); return; }
    p.rot = (p.rot + 1) % 4; g.audio.play('magic', { vol: 0.5 }); g.particles.sparkle(_v.copy(p.g.position).setY(p.g.position.y + 1.4), 10, 0xbfe8ff);
  }
  crystalSync(inter) { if (this.S.story.flags.crystalBeam) { for (const p of inter.prisms || []) p.rot = 0; this.openBarrier(inter, true); } }
  openBarrier(inter, instant) {
    const g = this.game; inter.space.colliders.setEnabled('crystalBarrier', false);
    if (instant) { inter.barrier.visible = false; return; }
    let t = 0; inter.anims = inter.anims || []; inter.anims.push((dt) => { t += dt; inter.barrier.material.opacity = Math.max(0, 0.7 - t * 0.5); inter.barrier.scale.y = Math.max(0.01, 1 - t * 0.6); if (t > 1.6) { inter.barrier.visible = false; return true; } return false; });
    g.audio.play('unlock'); g.particles.sparkle(_v.copy(inter.barrier.position), 40, 0xd8c8ff); g.cameraCtl.shake(0.3); g.addXP(60);
    g.say('نور به در رسید! دیوار بلوری آب شد! ✨', 4);
  }
  crystalUpdate(inter, dt) {
    const F = this.S.story.flags; if (!inter.prisms) return;
    let lit = 0; const nodes = [inter.beamSrc, ...inter.prismPts, inter.beamDst];
    for (let i = 0; i < inter.prisms.length; i++) { const p = inter.prisms[i]; const want = p.rot * Math.PI / 2; p.pr.rotation.y += (want - p.pr.rotation.y) * Math.min(1, dt * 8); }
    // the beam travels from the source through each prism while that prism is turned correctly (rot 0)
    lit = 0; while (lit < inter.prisms.length && inter.prisms[lit].rot === 0) lit++;
    const segs = Math.min(4, lit + 1);
    inter.beams.forEach((m, k) => {
      const on = k < segs; m.visible = on; if (!on) return;
      const a = nodes[k], b = k < lit ? nodes[k + 1] : nodes[k].clone().add(_v2.set(Math.sin(inter.prisms[k]?.rot * 1.3 + k) * 2.5, 0, -2.5));
      _v.subVectors(b, a); const len = _v.length(); m.position.copy(a).addScaledVector(_v, 0.5); m.scale.set(1, len, 1); m.quaternion.setFromUnitVectors(_v2.set(0, 1, 0), _v.normalize());
      m.material.opacity = 0.55 + Math.sin(this.game.time * 9 + k) * 0.2;
    });
    inter.beamLight.position.copy(nodes[Math.min(lit, 3)]); inter.beamLight.intensity = 3 + lit * 1.5;
    if (lit >= 3 && !F.crystalBeam) { F.crystalBeam = true; this.openBarrier(inter, false); }
    inter.srcMesh.rotation.y += dt;
  }

  update(dt) {
    const g = this.game; const inter = g.interior; if (!g.inInterior || !inter) return;
    if (inter.anims) inter.anims = inter.anims.filter((f) => !f(dt));
    if (inter.id === 'temple') this.templeUpdate(inter, dt);
    if (inter.id === 'cave_crystal') this.crystalUpdate(inter, dt);
    this.traps(inter, dt);
    if (inter.id === 'museum' && Object.keys(this.S.museum || {}).length !== Object.keys(inter.shown).length) this.museumSync(inter);
    for (const pt of inter.patrons || []) { pt.t += dt; const ph = Math.sin(pt.t * 0.4); pt.c.play(ph > 0.6 ? 'laugh' : 'sit'); pt.c.talking = ph > 0 && ph < 0.6 && Math.sin(pt.t * 3) > 0; pt.c.update(dt, 0); }
    inter.musician?.update(dt, 0);
    void lines;
  }
  // A cached interior carries puzzle state in its scene (open doors, turned statues, museum pedestals, open chests)
  // and the sync on entry only ever opens things. A load or a new game therefore rebuilds interiors from the save,
  // or the previous game's progress shows through. Geometry is freed (three re-uploads any that is shared).
  reset() { for (const k of Object.keys(this.cache)) { const inter = this.cache[k]; if (inter !== this.game.interior) inter.scene.traverse((o) => o.geometry?.dispose?.()); delete this.cache[k]; } }
  load() { this.reset(); }
}
