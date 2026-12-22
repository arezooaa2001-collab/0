import { THREE, G, PI, clamp, damp, faNum } from './core.js';
import { T } from './textures.js';
import { Drivable, NOCTL } from './drive.js';
import { placeColliders, syncColliders } from './cars.js';
import { Audio } from './audio.js';
import { emit, FX } from './particles.js';
import { M, paint, carPaint } from './materials.js';

// ---------------------------------------------------------------------------------------------
// The garage: paint, neon under-glow, a spoiler, gold rims, a turbo and fun horns for the car and
// the motorbike, bought once and switched on or off in the shop. Also the motorbike itself (lean,
// wheelies, nitro) and the skid marks a drift leaves on the road.
// ---------------------------------------------------------------------------------------------
export const GARAGE = [
  { g: 'paint', title: 'رنگ بدنه', items: [['#d21f2b', 'قرمز', 120], ['#111214', 'مشکی براق', 120], ['#f4f4f2', 'سفید', 120], ['#2f7fd0', 'آبی', 120], ['#f2c200', 'زرد', 120], ['#3aa655', 'سبز', 120], ['#9b5cff', 'بنفش', 150], ['#ff6a00', 'نارنجی', 150], ['#d4a017', 'طلایی', 600], ['#c7cdd3', 'نقره‌ای کروم', 450]] },
  { g: 'neon', title: 'نور نئون زیر ماشین', items: [['#38e1ff', 'آبی یخی', 300], ['#ff2fa0', 'صورتی', 300], ['#3dff6a', 'سبز', 300], ['#a86bff', 'بنفش', 300], ['rainbow', 'رنگین‌کمان', 800]] },
  { g: 'spoiler', title: 'بال عقب (اسپویلر)', items: [['on', 'اسپویلر مسابقه‌ای', 250]] },
  { g: 'rims', title: 'رینگ', items: [['gold', 'رینگ طلایی', 350]] },
  { g: 'turbo', title: 'توربو (سرعت و شتاب)', items: [['1', 'توربو سطح ۱ (+۱۸٪)', 600], ['2', 'توربو سطح ۲ (+۳۸٪)', 1500]] },
  { g: 'horn', title: 'بوق', items: [['hornTrain', 'بوق قطار', 200], ['hornTune', 'بوق آهنگین', 250], ['hornClown', 'بوق دلقکی', 150]] },
];
const save = () => (G.save.garage || (G.save.garage = { owned: [] }));
const owned = (g, v) => save().owned.includes(g + ':' + v);

export class Garage {
  constructor(UI) { this.UI = UI; }
  // the shop tab
  render(box) {
    box.textContent = '';
    const S = save();
    const intro = document.createElement('p'); intro.className = 'gIntro';
    intro.textContent = 'هر چیزی را یک بار بخر، بعد هر وقت خواستی روشن یا خاموشش کن. روی ماشین‌ها و موتورسیکلت تو اعمال می‌شود.';
    box.appendChild(intro);
    for (const grp of GARAGE) {
      const row = document.createElement('div'); row.className = 'gRow';
      const h = document.createElement('h5'); h.textContent = grp.title; row.appendChild(h);
      const list = document.createElement('div'); list.className = 'gList';
      // "none" first (not for paint: no paint is the zone's own colour)
      const none = document.createElement('button'); none.className = 'gIt' + (S[grp.g] == null || S[grp.g] === 'std' ? ' on' : '');
      none.textContent = grp.g === 'paint' ? 'رنگ اصلی' : 'هیچ';
      none.addEventListener('click', () => { S[grp.g] = null; this.changed(); this.render(box); Audio.play('click'); });
      list.appendChild(none);
      for (const [v, label, price] of grp.items) {
        const b = document.createElement('button'); b.className = 'gIt' + (S[grp.g] === v ? ' on' : '');
        if (grp.g === 'paint' || grp.g === 'neon') { const sw = document.createElement('i'); sw.style.background = v === 'rainbow' ? 'linear-gradient(90deg,#f33,#fc3,#3f6,#3cf,#a6f)' : v; b.appendChild(sw); }
        const t = document.createElement('span'); t.textContent = label; b.appendChild(t);
        const have = owned(grp.g, v) || (grp.g === 'turbo' && v === '1' && owned('turbo', '2'));
        if (!have) { const pr = document.createElement('small'); pr.textContent = faNum(price) + ' سکه'; b.appendChild(pr); }
        b.addEventListener('click', () => {
          if (!have) {
            if (G.save.money < price) { Audio.play('deny'); this.UI.toast('پول کافی نداری.', '', null, 2200); return; }
            this.UI.addMoney(-price); S.owned.push(grp.g + ':' + v); Audio.play('buy');
            G.game && G.game.achieve('garage');
          } else Audio.play('click');
          S[grp.g] = S[grp.g] === v && have ? null : v;
          this.changed(); this.render(box); G.saveNow && G.saveNow();
        });
        list.appendChild(b);
      }
      row.appendChild(list); box.appendChild(row);
    }
  }
  changed() { const K = G.zone; for (const d of (K && K.drivables) || []) if (d.kind === 'car' || d.kind === 'bike') this.apply(d); }
  // dress one vehicle in the garage parts chosen now
  apply(V) {
    const S = save(), base = V.base; if (!base) return;
    const k = S.turbo === '2' ? 1.38 : S.turbo === '1' ? 1.18 : 1;
    V.o.vmax = base.vmax * k; V.o.accel = base.accel * k;
    const col = S.paint ? new THREE.Color(S.paint).getHex() : base.color;
    V.repaint && V.repaint(col);
    // neon: two glow sheets under the body, the outer one wide and faint
    if (S.neon) {
      if (!V.neon) {
        const mk = (sx, sz, o) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, map: T.soft, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); m.rotation.x = -PI / 2; m.scale.set(sx, sz, 1); m.position.y = 0.06; m.renderOrder = 2; m.material.userData.own = true; return m; };
        const w = V.kind === 'bike' ? 0.7 : 2.0, l = V.kind === 'bike' ? 2.0 : 4.6;
        V.neon = new THREE.Group(); V.neon.add(mk(w * 1.75, l * 1.35, 0.75), mk(w * 3.4, l * 1.9, 0.3));
        V.g.add(V.neon);
      }
      V.neon.visible = true; V.neonC = S.neon;
      if (S.neon !== 'rainbow') for (const m of V.neon.children) m.material.color.set(S.neon);
    } else if (V.neon) V.neon.visible = false;
    V.spoilerOn && V.spoilerOn(S.spoiler === 'on');
    V.rimsGold && V.rimsGold(S.rims === 'gold');
    V.garageFx = (dt) => {
      if (V.neon && V.neon.visible) {
        const pul = (0.85 + Math.sin(G.t * 4) * 0.15) * (0.35 + 0.65 * clamp(G.night || 0, 0, 1));
        V.neon.children.forEach((m, i) => { m.material.opacity = (i ? 0.3 : 0.75) * pul; if (V.neonC === 'rainbow') m.material.color.setHSL((G.t * 0.25 + i * 0.1) % 1, 1, 0.55); });
      }
    };
  }
}

// car parts: the paint swap, a spoiler, gold rims (added to PlayerCar from here, so drive.js
// keeps no garage code)
export function carParts(PC) {
  PC.prototype.repaint = function (hex) {
    const from = this.curPaint ?? this.base.color; if (from === hex) return;
    const b = carPaint(hex), a = this.coat || carPaint(from); this.coat = b;
    this.car.group.traverse((o) => { if (o.isMesh && o.material === a) o.material = b; });
    this.curPaint = hex;
  };
  PC.prototype.spoilerOn = function (on) {
    if (on && !this.spoiler) {
      const g = new THREE.Group(), mat = paint(0x151618, 0.4, 0.5);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.05, 0.42), mat); wing.position.set(0, 1.28, -2.05); wing.rotation.x = -0.12; wing.castShadow = true;
      const s1 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.12), mat); s1.position.set(0.6, 1.1, -2.05);
      const s2 = s1.clone(); s2.position.x = -0.6;
      g.add(wing, s1, s2); this.car.group.add(g); this.spoiler = g;
    }
    if (this.spoiler) this.spoiler.visible = !!on;
  };
  PC.prototype.rimsGold = function (on) {
    const gold = paint(0xd4a017, 0.25, 0.95);
    for (const w of this.car.wheels) w.g.traverse((o) => { if (o.isMesh && (o.material === M.chrome || o.material === gold || o.userData.rim)) { if (!o.userData.rim) o.userData.rim = o.material; o.material = on ? gold : o.userData.rim; } });
  };
}

// ---------------------------------------------------------------- skid marks: dark strips left on the ground
export class Skids {
  constructor(scene) {
    const N = 420;
    const geo = new THREE.PlaneGeometry(0.26, 0.55); geo.rotateX(-PI / 2);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0x0a0a0a, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }), N);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; scene.add(this.mesh);
    this.N = N; this.i = 0; this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.p = new THREE.Vector3(); this.s = new THREE.Vector3(1, 1, 1); this.last = new Map();
  }
  add(x, z, yaw) {
    const key = Math.round(x * 2) + ':' + Math.round(z * 2);
    if (this.last.get('k') === key) return; this.last.set('k', key);
    this.p.set(x, 0.035, z); this.q.setFromAxisAngle(UP, yaw); this.m.compose(this.p, this.q, this.s);
    this.mesh.setMatrixAt(this.i, this.m); this.i = (this.i + 1) % this.N; this.mesh.count = Math.min(this.N, this.mesh.count + 1);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  clear() { this.mesh.count = 0; this.i = 0; }
}
const UP = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------- the motorbike
let lamps = null;
const LAMP = () => lamps || (lamps = { tail: new THREE.MeshStandardMaterial({ color: 0xff2a2a, emissive: 0xff1010, emissiveIntensity: 1.6 }), head: new THREE.MeshStandardMaterial({ color: 0xfff6d0, emissive: 0xfff0b0, emissiveIntensity: 2.2 }) });
export class PlayerBike extends Drivable {
  constructor(K, x, z, yaw, color = 0xd21f2b) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = yaw; K.group.add(g);
    super(K, g, { kind: 'bike', name: 'موتورسیکلت', vmax: 23, vrev: 3, accel: 9.5, brake: 15, roll: 2.4, steerMax: 0.52, steerFade: 0.055, wheelbase: 1.42, reach: 2.0, exitX: 0.9, back: 1.9, camDist: 5.6, camH: 1.6, tag: 'pcar', seat: { x: 0, y: 0.34, z: -0.18, s: 1 }, boxes: [{ x: 0, z: 0.05, hx: 0.34, hz: 1.05, y0: 0, y1: 1.3 }], exhaust: [[0.24, 0.42, -0.95]], rearAxle: -0.71, rearWheels: [0] });
    this.base = { vmax: 23, accel: 9.5, color };
    // lean (around the contact line) and wheelie (around the rear axle)
    const lean = this.lean = new THREE.Group(); g.add(lean);
    const pitch = this.pitch = new THREE.Group(); pitch.position.set(0, 0.33, -0.71); lean.add(pitch);
    const body = this.body = new THREE.Group(); body.position.set(0, -0.33, 0.71); pitch.add(body);
    const paintM = this.paintM = paint(color, 0.25, 0.55), dark = M.darkSteel, chrome = M.chrome, black = paint(0x141416, 0.6, 0.2);
    const add = (geo, m, px, py, pz, sx, sy, sz, rx = 0, ry = 0, rz = 0, parent = body) => { const me = new THREE.Mesh(geo, m); me.position.set(px, py, pz); me.scale.set(sx, sy, sz); me.rotation.set(rx, ry, rz); me.castShadow = true; parent.add(me); return me; };
    const box = new THREE.BoxGeometry(1, 1, 1), cyl = new THREE.CylinderGeometry(1, 1, 1, 14), sph = new THREE.SphereGeometry(1, 16, 12);
    const tire = new THREE.TorusGeometry(0.27, 0.075, 10, 24); tire.rotateY(PI / 2);
    // wheels: a tyre, a rim disc, spokes
    this.wheels = [];
    for (const wz of [0.71, -0.71]) {
      const w = new THREE.Group(); w.position.set(0, 0.34, wz); body.add(w);
      add(tire, black, 0, 0, 0, 1, 1, 1, 0, 0, 0, w);
      const rim = add(cyl, chrome, 0, 0, 0, 0.21, 0.05, 0.21, 0, 0, PI / 2, w); rim.userData.rimPart = true;
      for (let i = 0; i < 3; i++) add(box, dark, 0, 0, 0, 0.03, 0.4, 0.04, i * PI / 3, 0, 0, w);
      this.wheels.push(w);
    }
    this.front = this.wheels[0];
    // frame, engine, tank, seat, tail
    add(box, dark, 0, 0.52, 0.05, 0.12, 0.1, 1.05, -0.12);
    add(box, M.darkSteel, 0, 0.42, 0.02, 0.32, 0.3, 0.42);
    add(cyl, chrome, 0, 0.4, 0.02, 0.1, 0.34, 0.1, 0, 0, PI / 2);
    add(sph, paintM, 0, 0.78, 0.22, 0.2, 0.14, 0.36);
    add(box, black, 0, 0.78, -0.22, 0.24, 0.08, 0.52, 0.04);
    add(box, paintM, 0, 0.82, -0.6, 0.2, 0.1, 0.34, 0.25);
    add(box, LAMP().tail, 0, 0.84, -0.78, 0.12, 0.05, 0.02);
    // swing arm and exhaust
    add(box, dark, 0.12, 0.36, -0.36, 0.04, 0.06, 0.72); add(box, dark, -0.12, 0.36, -0.36, 0.04, 0.06, 0.72);
    add(cyl, chrome, 0.24, 0.42, -0.5, 0.05, 0.85, 0.05, PI / 2 - 0.15);
    // front: fork, fairing, headlight, handlebar
    const steer = this.steerG = new THREE.Group(); steer.position.set(0, 0.95, 0.5); steer.rotation.x = 0.42; body.add(steer);
    add(cyl, chrome, 0.1, -0.35, 0, 0.03, 0.72, 0.03, 0, 0, 0, steer); add(cyl, chrome, -0.1, -0.35, 0, 0.03, 0.72, 0.03, 0, 0, 0, steer);
    add(cyl, dark, 0, 0.06, -0.05, 0.022, 0.72, 0.022, 0, 0, PI / 2, steer);
    add(cyl, black, 0.33, 0.06, -0.05, 0.03, 0.12, 0.03, 0, 0, PI / 2, steer); add(cyl, black, -0.33, 0.06, -0.05, 0.03, 0.12, 0.03, 0, 0, PI / 2, steer);
    add(sph, paintM, 0, -0.02, 0.1, 0.22, 0.2, 0.16, 0, 0, 0, steer);
    add(cyl, LAMP().head, 0, -0.04, 0.23, 0.08, 0.03, 0.08, PI / 2, 0, 0, steer);
    add(box, M.carGlass || M.glass, 0, 0.14, 0.12, 0.3, 0.18, 0.02, -0.3, 0, 0, steer);
    this.cols = placeColliders([{ x: 0, z: 0, hx: 0.3, hz: 0.98, y0: 0, y1: 1.05 }], x, z, yaw, true, 'pcar');
    for (const c of this.cols) this.own.add(c);
    this.wh = 0; this.leanA = 0;
    K.anim.push((dt) => this.update(dt));
    G.game && G.game.garage && G.game.garage.apply(this);
  }
  repaint(hex) { this.paintM && this.body.traverse((o) => { if (o.isMesh && o.material === this.paintM) o.material = paint(hex, 0.25, 0.55); }); this.paintM = paint(hex, 0.25, 0.55); }
  rimsGold(on) { const gold = paint(0xd4a017, 0.25, 0.95); for (const w of this.wheels) w.traverse((o) => { if (o.userData.rimPart) o.material = on ? gold : M.chrome; }); }
  onEnter(p) { this.body.add(p.root); p.root.position.set(0, 0.34, -0.2); p.root.rotation.set(0, 0, 0); Audio.play('bikeRev'); G.game && G.game.achieve('bike'); }
  update(dt) {
    const c = this.ctl || NOCTL;
    this.driftCtl(dt);
    this.physics(dt);
    this.nitroFx(dt);
    this.garageFx && this.garageFx(dt);
    // wheelie: hold the up button with some speed; points for every second up
    const want = this.player && c.up && this.speed > 3 ? 0.5 : 0;
    this.wh = damp(this.wh, want, want > this.wh ? 3.5 : 6, dt);
    this.pitch.rotation.x = -this.wh;
    if (this.wh > 0.3 && this.player) {
      G.game && G.game.tricks && G.game.tricks.hold('wheelie', dt);
      G.save.stats.wheelieT = (G.save.stats.wheelieT || 0) + dt;
      if (G.save.stats.wheelieT > 10) G.game && G.game.achieve('wheelie');
    }
    if (want === 0 && this.wh > 0.05 && this.wh < 0.12 && this.lastWh > 0.12) { emit.dust(this.g.position.x + Math.sin(this.g.rotation.y) * 0.7, 0, this.g.position.z + Math.cos(this.g.rotation.y) * 0.7, 4, 0.6); Audio.play('land', 0.4); }
    this.lastWh = this.wh;
    // lean into the turn
    this.leanA = damp(this.leanA, clamp(-this.yawRate * Math.abs(this.speed) * 0.045, -0.6, 0.6), 6, dt);
    this.lean.rotation.z = this.leanA;
    for (const w of this.wheels) w.rotation.x += (this.speed * dt) / 0.34;
    this.steerG.rotation.y = this.steer * 0.8;
    if (this.player) {
      const d = Math.abs(this.speed) * dt; G.save.stats.driven = (G.save.stats.driven || 0) + d;
      if ((this.dAcc = (this.dAcc || 0) + d) > 10) { G.game && G.game.prog && G.game.prog.bump('drive', this.dAcc); this.dAcc = 0; }
    }
    syncColliders(this.cols, this.g);
    this.carry(dt);
  }
  action() { return { label: 'پیاده شدن از موتور', go: () => this.requestExit() }; }
}
