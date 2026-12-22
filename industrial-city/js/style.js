import { THREE, G, PI, clamp, damp, faNum } from './core.js';
import { Audio } from './audio.js';
import { FX } from './particles.js';

// ---------------------------------------------------------------------------------------------
// The wardrobe: a hero's cape (real cloth that flaps in the wind), a gold crown, sunglasses,
// headphones, wings (angel feathers or glowing neon), a trail behind you (fire, rainbow, sparks,
// stars) and an aura. Bought once in the shop, then worn or taken off at will.
// ---------------------------------------------------------------------------------------------
export const WEAR = [
  { g: 'cape', title: 'شنل قهرمانی', items: [['#c8102e', 'قرمز', 400], ['#1d4ed8', 'آبی', 400], ['#111214', 'مشکی', 400], ['#d4a017', 'طلایی', 700], ['#6d28d9', 'بنفش', 450]] },
  { g: 'wings', title: 'بال', items: [['angel', 'بال فرشته', 1200], ['neon', 'بال نئونی', 1500], ['bat', 'بال اژدها', 1300]] },
  { g: 'crown', title: 'تاج', items: [['gold', 'تاج طلایی', 900], ['ice', 'تاج یخی', 1100]] },
  { g: 'shades', title: 'عینک', items: [['black', 'عینک آفتابی', 200], ['neon', 'عینک نئونی', 350]] },
  { g: 'phones', title: 'هدفون', items: [['on', 'هدفون بزرگ', 250]] },
  { g: 'trail', title: 'رد پا و دنباله', items: [['fire', 'آتش', 500], ['rainbow', 'رنگین‌کمان', 600], ['spark', 'جرقهٔ برق', 450], ['star', 'ستاره‌های طلایی', 500], ['heart', 'قلب‌های صورتی', 400]] },
  { g: 'aura', title: 'هاله', items: [['gold', 'هالهٔ طلایی', 1000], ['blue', 'هالهٔ آبی', 1000], ['dark', 'هالهٔ بنفش تاریک', 1200]] },
];
const W = () => (G.save.wear || (G.save.wear = { owned: [] }));
const own = (g, v) => W().owned.includes(g + ':' + v);
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _m = new THREE.Matrix4(), _c = new THREE.Color();

export class Wardrobe {
  constructor(scene, UI) {
    this.scene = scene; this.UI = UI; this.hum = null; this.parts = {};
    this.cape = null; this.t = 0;
  }
  // ---- the shop tab
  render(box) {
    box.textContent = '';
    const S = W();
    const intro = document.createElement('p'); intro.className = 'gIntro';
    intro.textContent = 'استایل کارگرت را بساز! هر چیز را یک بار بخر و بعد هر وقت خواستی بپوش یا در بیاور.';
    box.appendChild(intro);
    for (const grp of WEAR) {
      const row = document.createElement('div'); row.className = 'gRow';
      const h = document.createElement('h5'); h.textContent = grp.title; row.appendChild(h);
      const list = document.createElement('div'); list.className = 'gList';
      const none = document.createElement('button'); none.className = 'gIt' + (!S[grp.g] ? ' on' : ''); none.textContent = 'هیچ';
      none.addEventListener('click', () => { S[grp.g] = null; this.dirty = true; this.render(box); Audio.play('click'); });
      list.appendChild(none);
      for (const [v, label, price] of grp.items) {
        const b = document.createElement('button'); b.className = 'gIt' + (S[grp.g] === v ? ' on' : '');
        if (grp.g === 'cape') { const sw = document.createElement('i'); sw.style.background = v; b.appendChild(sw); }
        const t = document.createElement('span'); t.textContent = label; b.appendChild(t);
        const have = own(grp.g, v);
        if (!have) { const pr = document.createElement('small'); pr.textContent = faNum(price) + ' سکه'; b.appendChild(pr); }
        b.addEventListener('click', () => {
          if (!have) {
            if (G.save.money < price) { Audio.play('deny'); this.UI.toast('پول کافی نداری.', '', null, 2200); return; }
            this.UI.addMoney(-price); S.owned.push(grp.g + ':' + v); Audio.play('buy');
            G.game && G.game.achieve('style');
          } else Audio.play('click');
          S[grp.g] = S[grp.g] === v && have ? null : v;
          this.dirty = true; this.render(box); G.saveNow && G.saveNow();
          const n = WEAR.filter((q) => S[q.g]).length; if (n >= 5) G.game && G.game.achieve('fashion');
        });
        list.appendChild(b);
      }
      row.appendChild(list); box.appendChild(row);
    }
  }
  // ---- attachments on the bones of the current body
  build(p) {
    const hum = p.hum, B = hum.B, S = W();
    for (const k in this.parts) { const o = this.parts[k]; if (o.parent) o.parent.remove(o); o.traverse((q) => { if (q.isMesh) { q.geometry.dispose(); if (q.material.userData.own) q.material.dispose(); } }); }
    this.parts = {};
    const mat = (o) => { const m = new THREE.MeshStandardMaterial(o); m.userData.own = true; return m; };
    const glow = (hex, o = 0.9) => { const m = new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }); m.userData.own = true; return m; };
    if (S.crown) {
      const g = new THREE.Group(), gold = S.crown === 'ice' ? mat({ color: 0xbfefff, roughness: 0.05, metalness: 0.2, emissive: 0x3aa8ff, emissiveIntensity: 0.4 }) : mat({ color: 0xf2c200, roughness: 0.22, metalness: 1 });
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.105, 0.07, 18, 1, true), gold); ring.material.side = THREE.DoubleSide; g.add(ring);
      for (let i = 0; i < 6; i++) { const a = (i / 6) * PI * 2, c = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.09, 6), gold); c.position.set(Math.cos(a) * 0.105, 0.075, Math.sin(a) * 0.105); g.add(c); const j = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), S.crown === 'ice' ? glow(0x9ff3ff) : mat({ color: [0xe0115f, 0x1d4ed8, 0x3aa655][i % 3], roughness: 0.1, metalness: 0.3 })); j.position.set(Math.cos(a) * 0.112, 0.0, Math.sin(a) * 0.112); g.add(j); }
      g.position.set(0, 0.255, -0.005); g.rotation.x = -0.08; B.head.add(g); this.parts.crown = g;
    }
    if (S.shades) {
      const g = new THREE.Group(), lens = S.shades === 'neon' ? glow(0xff2fa0, 0.95) : mat({ color: 0x0b0b0d, roughness: 0.05, metalness: 0.6 });
      for (const sx of [-1, 1]) { const l = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), lens); l.scale.set(0.038, 0.026, 0.012); l.position.set(sx * 0.044, 0, 0); g.add(l); }
      const br = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.008, 0.008), lens); g.add(br);
      for (const sx of [-1, 1]) { const arm = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.008, 0.11), mat({ color: 0x111111 })); arm.position.set(sx * 0.083, 0, -0.05); g.add(arm); }
      g.position.set(0, 0.122, 0.106); B.head.add(g); this.parts.shades = g;
    }
    if (S.phones) {
      const g = new THREE.Group(), m = mat({ color: 0x1b1c20, roughness: 0.4 }), acc = mat({ color: 0xff2fa0, roughness: 0.3, emissive: 0xff2fa0, emissiveIntensity: 0.6 });
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.012, 6, 20, PI), m); band.position.y = 0.11; g.add(band);
      for (const sx of [-1, 1]) { const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 14), m); cup.rotation.z = PI / 2; cup.position.set(sx * 0.135, 0.105, 0); g.add(cup); const ring = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.007, 6, 14), acc); ring.rotation.y = PI / 2; ring.position.set(sx * 0.157, 0.105, 0); g.add(ring); }
      B.head.add(g); this.parts.phones = g;
    }
    if (S.wings) {
      const g = new THREE.Group();
      const geo = S.wings === 'bat' ? batWing() : featherWing();
      const wm = S.wings === 'neon' ? glow(0x38e1ff, 0.8) : S.wings === 'bat' ? mat({ color: 0xffffff, vertexColors: true, roughness: 0.7, side: THREE.DoubleSide, emissive: 0x200000 }) : mat({ color: 0xffffff, vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
      this.wingL = new THREE.Group(); this.wingR = new THREE.Group();
      const mL = new THREE.Mesh(geo, wm), mR = new THREE.Mesh(geo, wm); mR.scale.x = -1;
      mL.castShadow = mR.castShadow = S.wings !== 'neon';
      if (S.wings === 'neon') { const edge = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 50), new THREE.LineBasicMaterial({ color: 0xffffff })); edge.material.userData.own = true; mL.add(edge); const e2 = edge.clone(); mR.add(e2); }
      this.wingL.add(mL); this.wingR.add(mR);
      this.wingL.position.set(0.06, 0.24, -0.15); this.wingR.position.set(-0.06, 0.24, -0.15);
      g.add(this.wingL, this.wingR); B.chest.add(g); this.parts.wings = g;
    } else { this.wingL = this.wingR = null; }
    // the cape is a cloth mesh in the world, pinned to the shoulders
    if (this.cape) { this.scene.remove(this.cape.mesh); this.cape.mesh.geometry.dispose(); this.cape.mesh.material.dispose(); this.cape = null; }
    if (S.cape) this.cape = makeCape(this.scene, S.cape);
    this.hum = hum; this.dirty = false;
  }
  update(dt, p) {
    if (!p) return;
    if (this.dirty || this.hum !== p.hum) this.build(p);
    this.t += dt;
    const S = W(), air = !p.grounded && !p.drive && !p.perch, glide = !!p.glide;
    // wings: a slow breath standing, beating in the air, spread wide under the glider
    if (this.wingL) {
      const beat = glide ? 0.05 * Math.sin(this.t * 2) : air ? 0.55 * Math.sin(this.t * 14) : 0.08 * Math.sin(this.t * 1.6);
      const open = glide ? 0.05 : air ? 0.35 : 0.85;
      this.wingL.rotation.set(0.15, -open - beat, 0.25); this.wingR.rotation.set(0.15, open + beat, -0.25);
    }
    if (this.cape) stepCape(this.cape, p, dt);
    // trails and auras: particles from the body while moving
    const hs = Math.hypot(p.vel.x, p.vel.z), moving = (hs > 2.5 || air) && !p.drive && !p.seated, q = G.quality === 'low' ? 0.5 : 1;
    if (S.trail && moving && Math.random() < q) {
      const B = p.hum.B;
      const at = (k) => { B[k].getWorldPosition(_w); return _w; };
      const T = S.trail;
      if (T === 'fire') { for (const k of ['footL', 'footR']) { const w = at(k); FX.add.spawn(w.x, w.y + 0.05, w.z, (Math.random() - 0.5) * 0.6, 1.2 + Math.random(), (Math.random() - 0.5) * 0.6, 0.45, 0.42, 0.05, 1, 0.45 + Math.random() * 0.3, 0.08, 0.9, 1, -2); } }
      else if (T === 'rainbow') { const w = at('hips'); _c.setHSL((this.t * 0.6) % 1, 1, 0.55); FX.add.spawn(w.x, w.y, w.z, 0, 0, 0, 0.9, 0.5, 0.35, _c.r, _c.g, _c.b, 0.7, 0, 0); }
      else if (T === 'spark') { const w = at(Math.random() < 0.5 ? 'footL' : 'footR'); for (let i = 0; i < 2; i++) FX.add.spawn(w.x, w.y + 0.1, w.z, (Math.random() - 0.5) * 3, Math.random() * 2.5, (Math.random() - 0.5) * 3, 0.3, 0.12, 0.02, 0.45, 0.85, 1, 1, 0.5, 6); }
      else if (T === 'star') { const w = at('hips'); FX.add.spawn(w.x + (Math.random() - 0.5) * 0.6, w.y + (Math.random() - 0.3) * 0.8, w.z + (Math.random() - 0.5) * 0.6, 0, 0.3, 0, 0.9, 0.05, 0.3, 1, 0.85, 0.3, 1, 0, 0.5); }
      else if (T === 'heart') { const w = at('chest'); FX.add.spawn(w.x + (Math.random() - 0.5) * 0.5, w.y, w.z + (Math.random() - 0.5) * 0.5, 0, 0.8, 0, 1.1, 0.18, 0.3, 1, 0.35, 0.65, 0.9, 0.5, -0.4); }
    }
    if (S.aura && !p.drive && !p.seated && (this.auraT = (this.auraT || 0) + dt) > (G.quality === 'low' ? 0.08 : 0.035)) {
      this.auraT = 0;
      const c = S.aura === 'gold' ? [1, 0.82, 0.25] : S.aura === 'blue' ? [0.35, 0.75, 1] : [0.6, 0.25, 1];
      const a = Math.random() * PI * 2, r = 0.45 + Math.random() * 0.2;
      FX.add.spawn(p.pos.x + Math.cos(a) * r, p.pos.y + Math.random() * 0.5, p.pos.z + Math.sin(a) * r, -Math.cos(a) * 0.15, 1.2 + Math.random() * 1.2, -Math.sin(a) * 0.15, 0.9, 0.16, 0.04, c[0], c[1], c[2], 0.9, 0.3, -0.6);
    }
  }
}

// ---------------------------------------------------------------- wings: rows of feathers, or skin between long fingers
function sheet(list) { const g = new THREE.BufferGeometry(), P = [], C = [], I = []; for (const f of list) f(P, C, I); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals(); return g; }
function featherWing() {
  const feather = (x, y, ang, len, w, z, shade) => (P, C, I) => {
    const dx = Math.cos(ang), dy = Math.sin(ang), n = 7, s = P.length / 3;
    for (let i = 0; i <= n; i++) {
      const t = i / n, hw = w * Math.pow(Math.max(0, Math.sin(PI * (0.1 + 0.88 * t))), 0.55), bow = Math.sin(t * PI * 0.6) * len * 0.07, cx = x + dx * t * len + dy * bow, cy = y + dy * t * len - dx * bow, cz = z - t * t * len * 0.12;
      for (const k of [-1, 0, 1]) { P.push(cx - dy * hw * k, cy + dx * hw * k, cz + (k ? 0 : 0.009)); const c = shade * (k ? 0.84 : 1) * (0.78 + 0.22 * Math.min(1, t * 2.2)); C.push(c, c * 0.992, c * 0.965); }
      if (i < n) for (const k of [0, 1]) { const q = s + i * 3 + k; I.push(q, q + 3, q + 1, q + 1, q + 3, q + 4); }
    }
  }, arm = (t) => [0.02 + t * 0.62, Math.sin(t * PI * 0.62) * 0.36 - 0.02], L = [];
  for (let r = 0; r < 3; r++) { const n = [13, 12, 11][r]; for (let i = 0; i < n; i++) { const t = i / (n - 1), [x, y] = arm(t), ang = -1.75 + Math.pow(t, 0.8) * 2.1, len = [0.44 + 0.2 * t, 0.27 + 0.13 * t, 0.15 + 0.06 * t][r]; L.push(feather(x, y + r * 0.012, ang, len, [0.052, 0.045, 0.036][r], r * 0.014 + i * 0.0009, [0.9, 0.96, 1][r])); } }
  return sheet(L);
}
function batWing() {
  const W = [0.27, 0.34], tips = [[0.97, 0.44], [0.93, -0.1], [0.62, -0.32], [0.29, -0.38], [0.02, -0.2]], skin = (P, C, I) => {
    // between two fingers the skin hangs in a curve and sags a little backwards
    for (let f = 0; f < 4; f++) { const a = tips[f], b = tips[f + 1], s = P.length / 3, n = 8, m = 5; for (let i = 0; i <= n; i++) { const t = i / n, sag = Math.sin(t * PI), ex = a[0] + (b[0] - a[0]) * t, ey = a[1] + (b[1] - a[1]) * t, k = 1 - sag * 0.24; for (let j = 0; j <= m; j++) { const u = j / m; P.push(W[0] + (ex - W[0]) * u * k, W[1] + (ey - W[1]) * u * k, -sag * u * 0.05); const c = 0.55 + 0.45 * (1 - sag) + u * 0.12; C.push(0.2 * c, 0.02 * c, 0.03 * c); } } for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const q = s + i * (m + 1) + j; I.push(q, q + m + 1, q + 1, q + 1, q + m + 1, q + m + 2); } }
  }, bone = (a, b, r0, r1) => (P, C, I) => { const s = P.length / 3, dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), nx = -dy / l, ny = dx / l; for (const [p, r] of [[a, r0], [b, r1]]) for (let k = 0; k < 6; k++) { const t = (k / 6) * PI * 2; P.push(p[0] + nx * Math.cos(t) * r, p[1] + ny * Math.cos(t) * r, Math.sin(t) * r); C.push(0.05, 0.012, 0.014); } for (let k = 0; k < 6; k++) { const q = s + k, w = s + (k + 1) % 6; I.push(q, w, q + 6, w, w + 6, q + 6); } };
  return sheet([skin, bone([0, 0], W, 0.026, 0.02), ...tips.slice(0, 4).map((t) => bone(W, t, 0.017, 0.004)), bone(W, [0.24, 0.45], 0.014, 0.002)]);
}

// ---------------------------------------------------------------- the cape: a small verlet cloth
const CW = 11, CH = 9, DX = 0.0385, DY = 0.11;
function makeCape(scene, hex) {
  const geo = new THREE.PlaneGeometry(1, 1, CW - 1, CH - 1);
  const mat = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.62, side: THREE.DoubleSide, metalness: hex === '#d4a017' ? 0.6 : 0.05 });
  const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = true; mesh.frustumCulled = false; scene.add(mesh);
  const n = CW * CH;
  return { mesh, p: new Float32Array(n * 3), o: new Float32Array(n * 3), init: false };
}
// the pinned row at the shoulders, in the chest's space
const pin = (i) => _v.set((i / (CW - 1) - 0.5) * 0.35, 0.28 - Math.pow(Math.abs(i / (CW - 1) - 0.5) * 2, 3) * 0.02, -0.142 - (i % 2) * 0.022); // gathered in pleats
function stepCape(C, p, dt) {
  const B = p.hum.B; B.chest.updateWorldMatrix(true, false);
  const M = B.chest.matrixWorld, P = C.p, O = C.o;
  pin(0).applyMatrix4(M);
  // reset when the body jumped far (a teleport, a zone change)
  if (!C.init || Math.hypot(_v.x - P[0], _v.y - P[1], _v.z - P[2]) > 2.5) {
    for (let j = 0; j < CH; j++) for (let i = 0; i < CW; i++) { pin(i); _v.y -= j * DY; _v.z -= j * 0.01; _v.applyMatrix4(M); const k = (j * CW + i) * 3; P[k] = O[k] = _v.x; P[k + 1] = O[k + 1] = _v.y; P[k + 2] = O[k + 2] = _v.z; }
    C.init = true;
  }
  const h = Math.min(dt, 1 / 30), g = 9.8 * h * h, sp = Math.hypot(p.vel.x, p.vel.z);
  // verlet: keep the motion, add gravity and a flutter when moving fast
  for (let j = 1; j < CH; j++) for (let i = 0; i < CW; i++) {
    const k = (j * CW + i) * 3;
    const vx = (P[k] - O[k]) * 0.97, vy = (P[k + 1] - O[k + 1]) * 0.97, vz = (P[k + 2] - O[k + 2]) * 0.97;
    O[k] = P[k]; O[k + 1] = P[k + 1]; O[k + 2] = P[k + 2];
    const fl = sp > 3 ? Math.sin(G.t * 18 + j * 0.9 + i) * 0.0009 * Math.min(1, sp / 10) * j : 0;
    P[k] += vx; P[k + 1] += vy - g + fl; P[k + 2] += vz + fl * 0.5;
  }
  for (let i = 0; i < CW; i++) { pin(i).applyMatrix4(M); const k = i * 3; O[k] = P[k]; O[k + 1] = P[k + 1]; O[k + 2] = P[k + 2]; P[k] = _v.x; P[k + 1] = _v.y; P[k + 2] = _v.z; }
  // keep the cloth's shape: distance constraints along rows and columns
  const inv = _m.copy(M).invert();
  for (let it = 0; it < 3; it++) {
    for (let j = 0; j < CH; j++) for (let i = 0; i < CW; i++) {
      const k = (j * CW + i) * 3;
      if (i < CW - 1 && j > 0) link(P, k, k + 3, DX * (1 + j * 0.055), false); // wider towards the hem
      if (j < CH - 1) link(P, k, k + CW * 3, DY, j === 0);
    }
    // behind the back: never through the body
    for (let j = 1; j < CH; j++) for (let i = 0; i < CW; i++) {
      const k = (j * CW + i) * 3; _v.set(P[k], P[k + 1], P[k + 2]).applyMatrix4(inv);
      const lim = -0.15 - (_v.y < 0 ? 0.04 : 0) - (i % 2) * 0.016;
      if (_v.z > lim && _v.y > -0.75) { _v.z = lim; _v.applyMatrix4(M); P[k] = _v.x; P[k + 1] = _v.y; P[k + 2] = _v.z; }
    }
  }
  // into the mesh
  const pos = C.mesh.geometry.attributes.position;
  for (let j = 0; j < CH; j++) for (let i = 0; i < CW; i++) { const k = (j * CW + i) * 3, v = j * CW + (CW - 1 - i); pos.setXYZ(v, P[k], P[k + 1], P[k + 2]); }
  pos.needsUpdate = true; C.mesh.geometry.computeVertexNormals(); C.mesh.geometry.computeBoundingSphere();
}
function link(P, a, b, rest, pinA) {
  const dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], dz = P[b + 2] - P[a + 2], d = Math.hypot(dx, dy, dz) || 1e-6, e = (d - rest) / d;
  if (pinA) { P[b] -= dx * e; P[b + 1] -= dy * e; P[b + 2] -= dz * e; return; }
  P[a] += dx * e * 0.5; P[a + 1] += dy * e * 0.5; P[a + 2] += dz * e * 0.5;
  P[b] -= dx * e * 0.5; P[b + 1] -= dy * e * 0.5; P[b + 2] -= dz * e * 0.5;
}
