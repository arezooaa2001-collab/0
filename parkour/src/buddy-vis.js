// گرافیک همکاری: دیوار و دروازه، صفحه‌های فشاری، نشانهٔ پرتاب، پل متحرک، و شال‌گردن بافتنی ثابت آرش.
// همه‌چیز ساده و ارزان: چند مش با مواد مشترک؛ به‌روزرسانی هر فریم بدون ساختن شیء تازه.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { COOP } from './buddy-course.js';
import { damp } from './util.js';

let M = null;
function mats() {
  if (M) return M;
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0.05, ...o });
  M = {
    wall: std({ color: '#55607d', roughness: 0.92 }),
    trim: new THREE.MeshBasicMaterial({ color: '#ffb347' }),
    door: std({ color: '#ff9f1c', emissive: '#ff7a1a', emissiveIntensity: 0.45, metalness: 0.3, roughness: 0.45 }),
    teamDoor: std({ color: '#b388ff', emissive: '#7a3dff', emissiveIntensity: 0.55, metalness: 0.3, roughness: 0.45 }),
    plateOff: std({ color: '#2a7d4f', emissive: '#2fae6a', emissiveIntensity: 0.25 }),
    plateOn: std({ color: '#5dff9a', emissive: '#3dff8a', emissiveIntensity: 1.1 }),
    ringBoost: new THREE.MeshBasicMaterial({ color: '#ff9f1c', transparent: true, opacity: 0.8, depthWrite: false }),
    ringBridge: new THREE.MeshBasicMaterial({ color: '#3de1ff', transparent: true, opacity: 0.8, depthWrite: false }),
    beam: new THREE.MeshBasicMaterial({ color: '#ffb347', transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
    wood: std({ color: '#9a6a3c', roughness: 0.85 }),
  };
  return M;
}
const G = {};
const geo = (k, f) => G[k] || (G[k] = f());

function frame(p) {
  const g = new THREE.Group();
  g.position.set(p.x, p.top, p.z);
  g.rotation.y = p.yaw;
  return g;
}
function mesh(geom, mat, x, y, z, shadow) {
  const m = new THREE.Mesh(geom, mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = !!shadow;
  return m;
}

export class CoopVis {
  constructor(L, scene, quality) {
    const m = mats();
    this.L = L;
    this.scene = scene;
    this.root = new THREE.Group();
    this.own = []; // هندسه‌های مخصوص همین مرحله
    this.els = [];
    const fx = !!(quality && quality.fx);
    (L.coop || []).forEach((el, ci) => {
      const A = L.platforms[el.a];
      const fa = frame(A);
      this.root.add(fa);
      const E = { el, ci, fa, t: 0, plates: [], open: 0, ang: 1 };
      if (el.type === 'gate' || el.type === 'team') {
        const hw = A.sx / 2, dw = COOP.doorW, ext = COOP.wallExt, T = COOP.wallT * 2, top = COOP.wallH, bot = -14, lint = 6.5;
        const len = hw + ext - dw, cx = (hw + ext + dw) / 2;
        const parts = [];
        for (const s of [-1, 1]) {
          const b = new THREE.BoxGeometry(len, top - bot, T);
          b.translate(s * cx, (top + bot) / 2, el.zD);
          parts.push(b);
        }
        const li = new THREE.BoxGeometry(dw * 2 + 0.02, top - lint, T);
        li.translate(0, (top + lint) / 2, el.zD);
        parts.push(li);
        const wg = mergeGeometries(parts);
        parts.forEach((p) => p.dispose());
        this.own.push(wg);
        fa.add(mesh(wg, m.wall, 0, 0, 0, fx));
        const tg = new THREE.BoxGeometry((hw + ext) * 2, 0.18, T + 0.06);
        this.own.push(tg);
        fa.add(mesh(tg, m.trim, 0, top + 0.09, el.zD, false));
        // در دولنگه که داخل دیوار می‌لغزد
        const dg = geo('door', () => new THREE.BoxGeometry(COOP.doorW, lint, COOP.wallT * 1.2));
        E.doors = [-1, 1].map((s) => {
          const d = mesh(dg, el.type === 'team' ? m.teamDoor : m.door, s * dw / 2, lint / 2, el.zD, fx);
          d.userData.s = s;
          fa.add(d);
          return d;
        });
        const plates = el.type === 'gate' ? [el.p1, el.p2] : el.plates;
        for (const q of plates) E.plates.push(this.plate(fa, q.lx, q.lz));
      } else if (el.type === 'boost') {
        E.ring = this.ring(fa, el.spot.lx, el.spot.lz, m.ringBoost);
        const C = L.platforms[el.c];
        const h = C.top - A.top;
        const bg = new THREE.CylinderGeometry(1.05, 1.05, h, 18, 1, true);
        bg.translate(0, h / 2, 0);
        this.own.push(bg);
        E.beam = mesh(bg, m.beam, el.spot.lx, 0, el.spot.lz, false);
        E.beam.visible = false;
        fa.add(E.beam);
      } else if (el.type === 'bridge') {
        const B = L.platforms[el.b];
        const fb = frame(B);
        this.root.add(fb);
        E.fb = fb;
        E.ring = this.ring(fa, el.spot.lx, el.spot.lz, m.ringBridge);
        E.plates.push(this.plate(fb, el.plate.lx, el.plate.lz));
        const half = el.gap / 2 + 0.06;
        const lg = new THREE.BoxGeometry(2.4, 0.32, half);
        lg.translate(0, -0.16, half / 2);
        this.own.push(lg);
        E.leaves = [];
        for (const [f, z, s] of [[fa, A.sz / 2, 1], [fb, -B.sz / 2, -1]]) {
          const piv = new THREE.Group();
          piv.position.set(0, 0, z);
          if (s < 0) piv.rotation.y = Math.PI;
          const leaf = mesh(lg, m.wood, 0, 0, 0, fx);
          piv.add(leaf);
          f.add(piv);
          E.leaves.push(piv);
        }
      }
      this.els.push(E);
    });
    scene.add(this.root);
  }
  plate(f, lx, lz) {
    const g = geo('plate', () => new THREE.CylinderGeometry(COOP.plateR, COOP.plateR + 0.06, 0.14, 24));
    const p = mesh(g, mats().plateOff, lx, 0.04, lz, false);
    p.receiveShadow = true;
    f.add(p);
    return p;
  }
  ring(f, lx, lz, mat) {
    const g = geo('ring', () => { const r = new THREE.RingGeometry(0.95, 1.32, 36); r.rotateX(-Math.PI / 2); return r; });
    const r = mesh(g, mat.clone(), lx, 0.05, lz, false);
    this.own.push(r.material);
    f.add(r);
    return r;
  }
  update(rt, dt, t) {
    const m = mats();
    for (const E of this.els) {
      const S = rt ? rt.S[E.ci] : null;
      if (!S) continue;
      const el = E.el;
      if (E.doors) {
        E.open = damp(E.open, S.open ? 1 : 0, S.open ? 14 : 9, dt);
        for (const d of E.doors) d.position.x = d.userData.s * COOP.doorW * (0.5 + E.open * 0.98);
      }
      for (let q = 0; q < E.plates.length; q++) {
        const on = el.type === 'bridge' ? !!S.p1 : !!S.plates[q];
        const p = E.plates[q];
        const mat = on || S.latched ? m.plateOn : m.plateOff;
        if (p.material !== mat) p.material = mat;
        p.position.y = on ? 0.0 : 0.04;
      }
      if (E.ring) {
        const live = el.type === 'boost' ? (S.ready || S.auto) && !S.passed[0] : !S.open && !S.passed[0];
        E.ring.material.opacity = S.passed[0] ? 0.15 : live ? 0.6 + 0.35 * Math.sin(t * 7) : 0.45;
        const k = live ? 1 + 0.08 * Math.sin(t * 7) : 1;
        E.ring.scale.set(k, 1, k);
      }
      if (E.beam) E.beam.visible = (S.ready || S.auto) && !S.passed[0];
      if (E.leaves) {
        E.ang = damp(E.ang, S.open ? 0 : 1, 5, dt);
        const a = -E.ang * 1.45;
        E.leaves[0].rotation.x = a;
        E.leaves[1].rotation.x = a;
      }
    }
  }
  dispose() {
    this.scene.remove(this.root);
    for (const g of this.own) g.dispose();
    this.own.length = 0;
  }
}

// شال‌گردن بافتنی ثابت روی گردن آرش (بدون چرخش و پارچهٔ پویا)
export function addScarf(char, colors) {
  const chest = char.bone && char.bone('chest');
  if (!chest) return null;
  const ring = geo('scarfRing', () => { const t = new THREE.TorusGeometry(0.11, 0.048, 8, 20); t.rotateX(Math.PI / 2); t.scale(1.25, 1, 1.05); return t; });
  const tail = geo('scarfTail', () => new THREE.BoxGeometry(0.085, 0.26, 0.03));
  const band = geo('scarfBand', () => new THREE.BoxGeometry(0.09, 0.05, 0.034));
  const a = new THREE.MeshStandardMaterial({ color: colors[0], roughness: 0.95 });
  const b = new THREE.MeshStandardMaterial({ color: colors[1], roughness: 0.9 });
  const g = new THREE.Group();
  g.add(mesh(ring, a, 0, 0.215, 0.005, true));
  const t1 = mesh(tail, a, 0.075, 0.09, 0.118, true);
  t1.rotation.z = 0.14;
  g.add(t1);
  g.add(mesh(band, b, 0.091, -0.02, 0.119, false));
  const t2 = mesh(tail, a, 0.03, 0.105, 0.123, true);
  t2.rotation.z = -0.1;
  t2.scale.y = 0.75;
  g.add(t2);
  chest.add(g);
  g.userData.mats = [a, b];
  return g;
}
export function removeScarf(g) {
  if (!g) return;
  if (g.parent) g.parent.remove(g);
  for (const m of g.userData.mats || []) m.dispose();
}
