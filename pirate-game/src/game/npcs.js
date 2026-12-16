// NPCs: named port characters (dialogue → quests / shop panels), townsfolk that stroll, chat, laugh and shop,
// extra quest characters (castaway), and rendered face portraits for the dialogue box.
import * as THREE from 'three';
import { Character, randomLook, makeTool } from '../models/character.js';
import { NPCS, DIALOGS } from '../world/data.js';
import { wrapAngle, clamp } from '../core/util.js';

const _v = new THREE.Vector3();
const lines = (key) => (DIALOGS[key] || []).map((l) => ({ who: l[0] === 'Q' ? 'parrot' : l[0], text: l[1] }));
const PANEL = { rahim: 'market', jahangir: 'shipyard', goli: 'tavern', niloofar: 'museum', shirin: 'market' };
const ROLE_POSE = { rahim: 'shop', jahangir: 'idle', goli: 'idle', niloofar: 'idle', kian: 'fish', yunes: 'idle', bahram: 'idle', taraneh: 'idle', shirin: 'shop' };
const BUBBLES = ['😄', '💬', '🎵', '😂', '👋', '❤️', '🐟', '⛵'];

export class Npcs {
  constructor(game) {
    this.name = 'npcs'; this.game = game; this.list = []; this.byId = {}; this.folk = []; this.portraits = {}; this.extras = [];
  }
  init() {}

  // place a named NPC. where: 'outdoor' or an interior id (scene provided by the interiors manager later)
  place(id, o) {
    const g = this.game; const def = NPCS[id]; if (!def) return null;
    let model, char = null;
    if (def.animal === 'monkeyKing') { const A = g.opts.animals; if (!A?.Monkey) return null; model = new A.Monkey({ king: true }); }
    else { char = new Character(def.look, { name: id }); model = char; if (o.tool) char.setTool(o.tool); }
    const n = { id, def, model, char, group: model.group, where: o.where || 'outdoor', x: o.x, y: o.y ?? 0, z: o.z, rot: o.rot ?? 0, home: { x: o.x, z: o.z, rot: o.rot ?? 0 }, pose: o.pose || ROLE_POSE[id] || 'idle', door: o.door || null, wander: o.wander || 0, talkT: 0, wT: Math.random() * 5, target: null, visible: true };
    n.group.position.set(n.x, n.y, n.z); n.group.rotation.y = n.rot;
    if (char) char.play(n.pose); else model.setState?.('sit');
    if (n.where === 'outdoor') { g.scene.add(n.group); this.addTalk(n, g.world.interactables, g.world); }
    else if (o.scene) { o.scene.add(n.group); if (o.interactables) this.addTalk(n, o.interactables, null); }
    this.list.push(n); this.byId[id] = n; return n;
  }
  addTalk(n, list, world) {
    const it = { id: 'npc_' + n.id, x: n.x, y: n.y, z: n.z, r: n.def.animal ? 3.2 : 2.6, dy: 3, label: `صحبت با ${n.def.name}`, icon: '💬', modes: ['foot'], use: () => this.talk(n.id) };
    if (world) world.addInteract(it); else list.push(it); n.it = it;
  }
  // used by the interiors manager when it builds an interior scene
  attachInterior(where, scene, interactables, spots = {}) {
    for (const n of this.list) {
      if (n.where !== where) continue; const s = spots[n.id] || spots.npc; if (s) { n.x = s.x; n.y = s.y ?? 0; n.z = s.z; n.rot = s.rot ?? n.rot; n.home = { x: n.x, z: n.z, rot: n.rot }; }
      n.group.position.set(n.x, n.y, n.z); n.group.rotation.y = n.rot; scene.add(n.group);
      if (n.it) { const i = interactables.indexOf(n.it); if (i < 0) { n.it.x = n.x; n.it.y = n.y; n.it.z = n.z; interactables.push(n.it); } } else this.addTalk(n, interactables, null);
    }
  }
  spawnExtra(id, look, x, y, z, pose = 'idle') {
    const g = this.game; const char = new Character(look, { name: id }); char.play(pose); char.group.position.set(x, y, z); g.scene.add(char.group);
    const e = { id, char, group: char.group, x, y, z, remove: () => { g.scene.remove(char.group); const i = this.extras.indexOf(e); if (i >= 0) this.extras.splice(i, 1); } };
    this.extras.push(e); return e;
  }
  posOf(id) {
    const n = this.byId[id]; if (!n) return null;
    if (n.where !== 'outdoor') { if (this.game.inInterior && this.game.interior?.id === n.where) return null; return n.door || null; }
    return n.group.position;
  }

  // ---------- conversation ----------
  talk(id) {
    const g = this.game; const n = this.byId[id]; const D = g.ui.dialog; if (!n) return;
    n.talkT = 6; g.audio.play('click');
    // face the player
    if (n.char) { const p = g.player.pos; n.faceTo = Math.atan2(p.x - n.group.position.x, p.z - n.group.position.z); }
    if (g.sys.quests?.onNpcArrive?.(id)) return;
    if (g.sys.people?.talk?.(id)) return; // named townspeople, their quests & letters (game/people.js)
    if (g.sys.quests?.talk?.(id)) return;
    if (!D) { if (PANEL[id]) g.ui.menus?.open(PANEL[id], { npc: id }); return; }
    const S = g.state; const met = (S.story.flags.met = S.story.flags.met || {});
    const first = !met[id]; met[id] = true;
    const hello = lines(id + '_hello');
    const openPanel = () => { if (PANEL[id]) g.ui.menus?.open(PANEL[id], { npc: id, port: id === 'shirin' ? 'port2' : 'port' }); };
    if (PANEL[id]) {
      if (first && hello.length) D.show(hello, { onDone: openPanel });
      else openPanel();
      return;
    }
    // characters without a shop: chatter + small services
    if (id === 'bahram') { D.show([{ who: 'bahram', text: this.bahramTip() }]); return; }
    if (id === 'taraneh') {
      D.show([{ who: 'taraneh', text: first ? 'سلام! من ترانه‌ام، نقشه‌کش بندر. هر جای دنیا رو بخوای برات می‌کشم!' : 'یه نقشه‌ی تازه کشیدم! نقشه‌ی بزرگ 🗺️ رو باز کن؛ جزیره‌هایی که دیدی روش رنگی شدن.' }], { choices: [{ text: '🗺️ نقشه رو نشونم بده', onPick: () => g.ui.menus?.open('map') }, { text: 'ممنون!', onPick: () => {} }] });
      return;
    }
    if (id === 'kian') { D.show(hello.length && first ? hello : [{ who: 'kian', text: 'امروز ماهی‌ها گرسنه‌ان! طعمه داری؟ 🪱' }]); return; }
    if (id === 'yunes') { D.show(hello.length && first ? hello : [{ who: 'yunes', text: g.sky.night > 0.5 ? 'شب شده؛ کشتی‌ها به نور فانوس نیاز دارن!' : 'از بالای فانوس می‌شه تا جزیره‌ی میمون‌ها رو دید!' }]); return; }
    if (id === 'monkeyKing') { D.show([{ who: 'monkeyKing', text: 'اوک اوک! 🍌 (شاه میمون‌ها با خوشحالی دست تکان می‌دهد)' }]); return; }
    D.show(hello.length ? hello : [{ who: id, text: 'سلام ناخدا!' }]);
  }
  bahramTip() {
    const g = this.game; const S = g.state; const tips = [
      'یادت باشه: باد از پشت که بوزه، کشتی مثل اسب می‌دوه! 🌬️',
      'اگه کشتیت آسیب دید، استاد جهانگیر توی کارگاه تعمیرش می‌کنه.',
      'گلوله‌ی زنجیری بادبان دشمن رو می‌بنده، گلوله‌ی رنگی گیجش می‌کنه! 🎨',
      'شب‌ها فانوس کشتی رو روشن نگه دار؛ دریا تاریک‌تر از اونیه که فکر می‌کنی.',
      'بطری‌های شناور رو بگیر؛ بعضی‌هاشون نقشه‌ی گنج دارن! 🍾',
      `تو الان «${g.title()}» هستی. ادامه بده جوون!`,
    ];
    return tips[(S.stats.talks = (S.stats.talks || 0) + 1) % tips.length];
  }

  // ---------- townsfolk ----------
  // points: walkable street points [{x,z}], spots: [{x,z,rot,kind:'shop'|'bench'|'look'}]
  addTownsfolk(count, points, spots = [], seed = 1) {
    const g = this.game; if (!points.length) return;
    if (g.sys.townlife?.adoptFolk?.(count, points, spots, seed)) return; // pooled, schedule-aware strollers (game/townlife.js)
    for (let i = 0; i < count; i++) {
      const kid = i % 6 === 5; const look = randomLook(seed * 97 + i * 13, kid ? 'kid' : 'adult');
      const char = new Character(look, { name: 'folk' }); const p = points[(i * 7) % points.length];
      const f = { char, group: char.group, points, spots, x: p.x + (Math.random() - 0.5) * 3, z: p.z + (Math.random() - 0.5) * 3, h: Math.random() * 6, state: 'walk', t: 0, target: null, kid, speed: kid ? 1.9 : 1.25 + Math.random() * 0.35, partner: null, bubble: null };
      if (i % 4 === 1) char.setTool(['banana', 'map', 'mop', 'spyglass'][i % 4]);
      this.pickTarget(f); g.scene.add(char.group); this.folk.push(f);
    }
  }
  pickTarget(f) {
    const r = Math.random();
    if (r < 0.25 && f.spots.length) { const s = f.spots[Math.floor(Math.random() * f.spots.length)]; if (!s.busy) { f.target = { x: s.x, z: s.z, spot: s }; return; } }
    // walk to a random nearby point
    let best = null, bd = 1e9; for (let k = 0; k < 6; k++) { const p = f.points[Math.floor(Math.random() * f.points.length)]; const d = Math.abs(Math.hypot(p.x - f.x, p.z - f.z) - 30); if (d < bd) { bd = d; best = p; } }
    f.target = { x: best.x + (Math.random() - 0.5) * 4, z: best.z + (Math.random() - 0.5) * 4 };
  }
  groundY(x, z, y = 50) { const g = this.game; return Math.max(g.terrain.heightAt(x, z), g.world.colliders.groundAt(x, z, y + 0.6, 0.2)); }
  updateFolk(dt, cam) {
    const g = this.game; const pl = g.player.pos;
    for (const f of this.folk) {
      const d2 = (f.x - cam.x) ** 2 + (f.z - cam.z) ** 2; const far = d2 > 150 * 150; f.group.visible = !far && !g.inInterior; if (far) { f.t += dt; continue; }
      f.char.setLOD(d2 > 30 * 30);
      f.t += dt; let speed = 0;
      if (f.state === 'walk') {
        const dx = f.target.x - f.x, dz = f.target.z - f.z; const d = Math.hypot(dx, dz);
        if (d < 0.6) {
          const s = f.target.spot; if (s && !s.busy) { s.busy = true; f.state = s.kind === 'bench' ? 'sit' : s.kind === 'shop' ? 'shop' : 'look'; f.t = 0; f.dur = 6 + Math.random() * 8; f.spot = s; f.h = s.rot ?? f.h; }
          else { f.state = 'idle'; f.t = 0; f.dur = 1 + Math.random() * 3; }
        } else {
          const want = Math.atan2(dx, dz); f.h += clamp(wrapAngle(want - f.h), -dt * 4, dt * 4);
          speed = f.speed; let nx = f.x + Math.sin(f.h) * speed * dt, nz = f.z + Math.cos(f.h) * speed * dt;
          // avoid the player & other walkers
          const pd = Math.hypot(nx - pl.x, nz - pl.z); if (pd < 1.2 && g.mode !== 'ship') { nx += (nx - pl.x) / pd * 0.05; nz += (nz - pl.z) / pd * 0.05; }
          _v.set(nx, 0, nz); _v.y = this.groundY(nx, nz); const hit = g.world.colliders.push(_v, 0.35, 1.6, 0.45);
          if (hit && Math.random() < dt * 2) this.pickTarget(f);
          f.x = _v.x; f.z = _v.z;
          // meet someone → chat
          if (Math.random() < dt * 0.15) for (const o of this.folk) { if (o === f || o.state !== 'walk') continue; if (Math.abs(o.x - f.x) < 2.4 && Math.abs(o.z - f.z) < 2.4) { this.startChat(f, o); break; } }
        }
      } else if (f.t > f.dur) {
        if (f.spot) { f.spot.busy = false; f.spot = null; } if (f.partner) { f.partner.partner = null; f.partner = null; }
        f.state = 'walk'; this.pickTarget(f);
      }
      // player nearby → wave / greet once in a while
      const pd = Math.hypot(f.x - pl.x, f.z - pl.z);
      if (pd < 3.5 && f.state === 'walk' && !f.greeted && g.mode === 'foot') { f.greeted = 12; f.state = 'wave'; f.t = 0; f.dur = 1.8; f.h = Math.atan2(pl.x - f.x, pl.z - f.z); this.bubble(f, DIALOGS.townsfolk[Math.floor(Math.random() * DIALOGS.townsfolk.length)]); }
      if (f.greeted) f.greeted = Math.max(0, f.greeted - dt);
      const anim = f.state === 'walk' ? 'walk' : f.state === 'chat' ? (Math.sin(f.t * 0.9 + f.x) > 0.6 ? 'laugh' : 'talk') : f.state === 'sit' ? 'sit' : f.state === 'shop' ? 'shop' : f.state === 'wave' ? 'wave' : f.state === 'look' ? 'idle' : 'idle';
      f.char.play(anim); f.char.talking = f.state === 'chat' && Math.sin(f.t * 1.3 + (f.flip ? 2 : 0)) > 0;
      const y = this.groundY(f.x, f.z, f.group.position.y + 1);
      f.group.position.set(f.x, f.state === 'sit' && f.spot ? (f.spot.y ?? y) : y, f.z); f.group.rotation.y = f.h;
      f.char.update(dt, speed);
      if (f.bubble) { f.bubbleT -= dt; if (f.bubbleT <= 0) { f.group.remove(f.bubble); f.bubble.material.map.dispose(); f.bubble.material.dispose(); f.bubble = null; } }
    }
  }
  startChat(a, b) {
    a.state = b.state = 'chat'; a.t = b.t = 0; a.dur = b.dur = 5 + Math.random() * 6; a.partner = b; b.partner = a; b.flip = true; a.flip = false;
    a.h = Math.atan2(b.x - a.x, b.z - a.z); b.h = a.h + Math.PI;
    if (Math.random() < 0.6) this.bubble(a, BUBBLES[Math.floor(Math.random() * BUBBLES.length)]);
  }
  // little speech bubble sprite above a head
  bubble(f, text) {
    if (f.bubble) { f.group.remove(f.bubble); f.bubble.material.map.dispose(); f.bubble.material.dispose(); }
    const c = document.createElement('canvas'); const ctx = c.getContext('2d'); ctx.font = '600 30px Vazirmatn, sans-serif';
    const w = Math.min(460, ctx.measureText(text).width + 36); c.width = w; c.height = 64;
    ctx.fillStyle = 'rgba(255,250,235,0.95)'; ctx.strokeStyle = 'rgba(90,60,30,0.7)'; ctx.lineWidth = 3;
    const r = 22; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(2, 2, w - 4, 52, r) : ctx.rect(2, 2, w - 4, 52); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#3a2614'; ctx.font = '600 30px Vazirmatn, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.direction = 'rtl'; ctx.fillText(text, w / 2, 29);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true })); sp.scale.set(w / 64 * 0.55, 0.55, 1); sp.position.y = 2.35; sp.renderOrder = 5;
    f.group.add(sp); f.bubble = sp; f.bubbleT = 3.2;
  }

  // ---------- update ----------
  update(dt) {
    const g = this.game; const cam = g.camera.position; const pl = g.player.pos; const inside = g.inInterior ? g.interior?.id : null;
    for (const n of this.list) {
      const here = inside ? n.where === inside : n.where === 'outdoor'; if (!here) continue;
      const P = n.group.position; const d2 = (P.x - cam.x) ** 2 + (P.z - cam.z) ** 2;
      const far = d2 > 160 * 160; n.group.visible = !far; if (far) continue;
      if (n.talkT > 0) n.talkT -= dt;
      const dPl = Math.hypot(P.x - pl.x, P.z - pl.z);
      if (n.char) {
        n.char.setLOD(d2 > 30 * 30);
        const talking = n.talkT > 0 && g.ui.dialog?.isOpen;
        const DL = g.ui.dialog; n.char.talking = talking && DL?.curWho === n.id && !DL.typed;
        // greet the player when they come close; otherwise do the job pose
        let anim = n.pose; let faceTo = null;
        if (talking) { anim = 'talk'; faceTo = Math.atan2(pl.x - P.x, pl.z - P.z); }
        else if (dPl < 4.5 && g.mode !== 'ship' && n.pose !== 'sit' && n.pose !== 'fish') { anim = n.greetT > 0 ? 'wave' : 'idle'; faceTo = Math.atan2(pl.x - P.x, pl.z - P.z); if (!n.greeted) { n.greeted = true; n.greetT = 1.6; } }
        else if (dPl > 9) n.greeted = false;
        if (n.greetT > 0) n.greetT -= dt;
        const want = faceTo ?? n.home.rot; n.group.rotation.y += wrapAngle(want - n.group.rotation.y) * Math.min(1, dt * 5);
        // far away (beyond ~40 m) the pose is refreshed every other frame with the accumulated time
        n.char.play(anim); n.acc = (n.acc || 0) + dt; if (d2 < 1600 || ((g.frame + (n._par ??= this.list.indexOf(n))) & 1) === 0) { n.char.update(n.acc, 0); n.acc = 0; }
      } else { n.model.setState?.(n.talkT > 0 ? 'laugh' : dPl < 8 ? 'dance' : 'sit'); n.model.update?.(dt); }
      if (n.it) { n.it.x = P.x; n.it.z = P.z; n.it.y = P.y; }
    }
    for (const e of this.extras) { const d2 = (e.x - cam.x) ** 2 + (e.z - cam.z) ** 2; if (d2 < 140 * 140) e.char.update(dt, 0); }
    if (!inside) this.updateFolk(dt, cam);
  }

  // ---------- portraits ----------
  portrait(id) {
    if (this.portraits[id] !== undefined) return this.portraits[id];
    const g = this.game; let url = null;
    try {
      const def = NPCS[id]; let model;
      if (id === 'parrot' || id === 'Q') { const A = g.opts.animals; if (!A?.Parrot) return (this.portraits[id] = null); model = new A.Parrot(); model.update?.(0.016); }
      else if (id === 'player' || id === 'P') model = new Character(g.player.char.look);
      else if (def?.animal === 'monkeyKing') { const A = g.opts.animals; if (!A?.Monkey) return (this.portraits[id] = null); model = new A.Monkey({ king: true }); model.update?.(0.016); }
      else if (def?.look) { model = def.portraitModel?.() || new Character(def.look); model.update(0.016, 0); }
      else return (this.portraits[id] = null);
      url = this.renderPortrait(model.group, id === 'parrot' || id === 'Q' ? 0.3 : def?.animal ? 0.85 : null);
    } catch (e) { console.warn('portrait', id, e); url = null; }
    this.portraits[id] = url; return url;
  }
  renderPortrait(obj, headY = null) {
    const R = this.game.renderer.renderer; const size = 160;
    const scene = new THREE.Scene(); scene.add(obj);
    scene.add(new THREE.HemisphereLight(0xfff6e0, 0x6a5a48, 1.6)); const dl = new THREE.DirectionalLight(0xffffff, 2.2); dl.position.set(1.5, 2.5, 3); scene.add(dl);
    obj.updateMatrixWorld(true); const box = new THREE.Box3().setFromObject(obj); const top = box.max.y;
    const hy = headY ?? top - 0.32 * Math.max(0.6, (top - box.min.y) / 1.8);
    const cam = new THREE.PerspectiveCamera(30, 1, 0.05, 20); cam.position.set(0.18, hy + 0.05, headY ? 1.1 : 1.45); cam.lookAt(0, hy, 0);
    const rt = new THREE.WebGLRenderTarget(size, size, { samples: 4 }); rt.texture.colorSpace = THREE.SRGBColorSpace;
    const prevT = R.getRenderTarget(); const prevClear = R.getClearAlpha();
    R.setRenderTarget(rt); R.setClearColor(0x000000, 0); R.clear(); R.render(scene, cam);
    const px = new Uint8Array(size * size * 4); R.readRenderTargetPixels(rt, 0, 0, size, size, px);
    R.setRenderTarget(prevT); R.setClearAlpha(prevClear); rt.dispose();
    const c = document.createElement('canvas'); c.width = c.height = size; const ctx = c.getContext('2d'); const img = ctx.createImageData(size, size);
    // render targets hold linear colour: convert to sRGB while flipping rows
    const lut = Npcs.lut || (Npcs.lut = Uint8Array.from({ length: 256 }, (_, i) => { const c = i / 255; return Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055)); }));
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const si = ((size - 1 - y) * size + x) * 4, di = (y * size + x) * 4; img.data[di] = lut[px[si]]; img.data[di + 1] = lut[px[si + 1]]; img.data[di + 2] = lut[px[si + 2]]; img.data[di + 3] = px[si + 3]; }
    ctx.putImageData(img, 0, 0);
    scene.remove(obj); void makeTool;
    return c.toDataURL('image/png');
  }
}
