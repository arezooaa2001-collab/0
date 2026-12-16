// 52 procedural car models, drivable cars, city traffic, mass-spawn swarms, parking instances, dealership & garage
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { G } from '../core/ctx.js';
import { Events } from '../core/events.js';
import { Audio } from '../core/audio.js';
import { mat, stdMat, TEX } from '../world/textures.js';
import { clamp, lerp, damp, mulberry, rand, pick, angDiff, fa, faInt, disposeTree, esc } from '../core/util.js';
import { fmt, P10, B, mulFloat } from '../core/bignum.js';

const CLS = {
  hyper: { fa: 'هایپراسپرت', L: 4.7, W: 2.05, belt: 0.62, clear: 0.12, R: 0.36, cab: [0.08, 0.5], roof: 1.12, hood: 0.32, deck: 0.18, noseH: 0.45, rearH: 1.0, kmh: 440, acc: 16, price: 13, eng: [62, 'sawtooth'] },
  super: { fa: 'سوپراسپرت', L: 4.55, W: 1.98, belt: 0.66, clear: 0.12, R: 0.35, cab: [0.1, 0.52], roof: 1.18, hood: 0.3, deck: 0.2, noseH: 0.5, rearH: 1.0, kmh: 345, acc: 13, price: 11, eng: [55, 'sawtooth'] },
  gt: { fa: 'گرند تورر', L: 4.85, W: 1.95, belt: 0.72, clear: 0.13, R: 0.36, cab: [0.12, 0.5], roof: 1.3, hood: 0.36, deck: 0.12, noseH: 0.55, rearH: 0.95, kmh: 310, acc: 11, price: 10, eng: [48, 'sawtooth'] },
  race: { fa: 'مسابقه‌ای', L: 5.0, W: 2.0, belt: 0.55, clear: 0.08, R: 0.34, cab: [0.2, 0.55], roof: 1.0, hood: 0.38, deck: 0.25, noseH: 0.35, rearH: 1.05, kmh: 360, acc: 15, price: 12, eng: [70, 'square'], wing: 1 },
  muscle: { fa: 'ماسل‌کار', L: 4.9, W: 1.95, belt: 0.8, clear: 0.15, R: 0.37, cab: [0.18, 0.55], roof: 1.35, hood: 0.38, deck: 0.18, noseH: 0.75, rearH: 0.95, kmh: 285, acc: 12, price: 8, eng: [38, 'sawtooth'] },
  sedan: { fa: 'سدان', L: 4.7, W: 1.85, belt: 0.82, clear: 0.16, R: 0.34, cab: [0.22, 0.72], roof: 1.45, hood: 0.27, deck: 0.18, noseH: 0.7, rearH: 0.95, kmh: 205, acc: 7, price: 5, eng: [45, 'triangle'] },
  lux: { fa: 'لوکس', L: 5.3, W: 1.95, belt: 0.85, clear: 0.17, R: 0.37, cab: [0.24, 0.72], roof: 1.5, hood: 0.3, deck: 0.18, noseH: 0.72, rearH: 0.95, kmh: 255, acc: 9, price: 9, eng: [40, 'triangle'] },
  hatch: { fa: 'هاچ‌بک', L: 4.0, W: 1.8, belt: 0.85, clear: 0.16, R: 0.32, cab: [0.05, 0.68], roof: 1.5, hood: 0.25, deck: 0.04, noseH: 0.7, rearH: 1.0, kmh: 190, acc: 7, price: 4, eng: [52, 'square'] },
  suv: { fa: 'شاسی‌بلند', L: 4.9, W: 2.0, belt: 1.05, clear: 0.28, R: 0.42, cab: [0.06, 0.7], roof: 1.88, hood: 0.25, deck: 0.04, noseH: 0.8, rearH: 1.0, kmh: 225, acc: 8, price: 7, eng: [36, 'sawtooth'] },
  pickup: { fa: 'وانت', L: 5.5, W: 2.0, belt: 1.0, clear: 0.3, R: 0.42, cab: [0.42, 0.68], roof: 1.9, hood: 0.27, deck: 0.04, noseH: 0.8, rearH: 1.0, kmh: 185, acc: 7, price: 5, eng: [32, 'sawtooth'], bed: 1 },
  truck: { fa: 'کامیون', L: 7.6, W: 2.5, belt: 1.5, clear: 0.45, R: 0.55, cab: [0.7, 0.92], roof: 3.2, hood: 0.06, deck: 0.02, noseH: 0.95, rearH: 1.0, kmh: 145, acc: 4, price: 6, eng: [24, 'sawtooth'], cargo: 1 },
  van: { fa: 'ون', L: 5.2, W: 2.0, belt: 1.05, clear: 0.2, R: 0.38, cab: [0.02, 0.82], roof: 2.25, hood: 0.15, deck: 0.02, noseH: 0.85, rearH: 1.0, kmh: 155, acc: 5, price: 5, eng: [34, 'triangle'] },
  limo: { fa: 'لیموزین', L: 7.2, W: 2.0, belt: 0.85, clear: 0.17, R: 0.37, cab: [0.12, 0.8], roof: 1.5, hood: 0.18, deck: 0.1, noseH: 0.72, rearH: 0.95, kmh: 205, acc: 6, price: 10, eng: [38, 'triangle'] },
  mini: { fa: 'کوچک شهری', L: 3.2, W: 1.65, belt: 0.82, clear: 0.15, R: 0.3, cab: [0.08, 0.7], roof: 1.48, hood: 0.18, deck: 0.04, noseH: 0.72, rearH: 1.0, kmh: 150, acc: 6, price: 3, eng: [60, 'square'] },
  buggy: { fa: 'باگی', L: 3.8, W: 2.0, belt: 0.7, clear: 0.4, R: 0.45, cab: [0.25, 0.65], roof: 1.65, hood: 0.3, deck: 0.15, noseH: 0.6, rearH: 1.0, kmh: 170, acc: 9, price: 4, eng: [58, 'square'], open: 1 },
  classic: { fa: 'کلاسیک', L: 4.6, W: 1.85, belt: 0.85, clear: 0.2, R: 0.36, cab: [0.25, 0.65], roof: 1.5, hood: 0.32, deck: 0.22, noseH: 0.8, rearH: 0.85, kmh: 160, acc: 5, price: 7, eng: [30, 'sawtooth'] },
  electric: { fa: 'برقی آینده', L: 4.8, W: 2.0, belt: 0.7, clear: 0.14, R: 0.36, cab: [0.05, 0.75], roof: 1.38, hood: 0.18, deck: 0.1, noseH: 0.6, rearH: 0.95, kmh: 300, acc: 17, price: 9, eng: [180, 'sine'] },
  rover: { fa: 'مریخ‌نورد', L: 4.5, W: 2.6, belt: 0.9, clear: 0.55, R: 0.6, cab: [0.3, 0.7], roof: 2.0, hood: 0.2, deck: 0.1, noseH: 0.8, rearH: 1.0, kmh: 110, acc: 6, price: 8, eng: [120, 'sine'] },
  monster: { fa: 'مانستر', L: 5.0, W: 2.7, belt: 0.95, clear: 1.1, R: 0.95, cab: [0.2, 0.62], roof: 2.6, hood: 0.3, deck: 0.15, noseH: 0.75, rearH: 0.95, kmh: 165, acc: 9, price: 7, eng: [28, 'sawtooth'] },
};
const NAMES = [
  ['hyper', 'رعد ۹۰۰۰', 0xffd600], ['hyper', 'شبح نقره‌ای X', 0xc0c6cf], ['hyper', 'آذرخش V16', 0x2962ff], ['hyper', 'فالکون هایپر', 0x111111], ['hyper', 'قابلمه توربو ∞', 0xff6d00],
  ['super', 'پلنگ طلایی', 0xffc107], ['super', 'گردباد RS', 0xd50000], ['super', 'عقاب V12', 0x00c853], ['super', 'ستاره قرمز GT3', 0xc62828], ['super', 'شاهین کربنی', 0x263238], ['super', 'آتشفشان SVJ', 0xff3d00],
  ['gt', 'سفیر GT', 0x1a237e], ['gt', 'کهکشان کوپه', 0x6a1b9a], ['gt', 'ماه‌نورد GTS', 0xeceff1], ['gt', 'افسانه گرند تور', 0x004d40],
  ['race', 'تیزپا F1', 0xff1744], ['race', 'پروتو LM', 0x00b0ff], ['race', 'رالی صحرا', 0xffffff], ['race', 'دریفت کینگ', 0x76ff03],
  ['muscle', 'غرش V8', 0xff9100], ['muscle', 'گاومیش آمریکایی', 0x000000], ['muscle', 'تندر ۶۹', 0x1565c0],
  ['sedan', 'آرامش سدان', 0x90a4ae], ['sedan', 'شهرگرد ۲۰۰۰', 0x8d6e63], ['sedan', 'تاکسی زرد شهر قابلمه', 0xffeb3b],
  ['lux', 'امپراتور S', 0x212121], ['lux', 'پادشاه سلطنتی', 0x4e342e], ['lux', 'تشریفات طلایی', 0xffcc33],
  ['hatch', 'جوجه شهری', 0xffee58], ['hatch', 'فندق GTI', 0xb71c1c], ['hatch', 'کوچولوی پرانرژی', 0x26c6da],
  ['suv', 'کوهستان‌نورد', 0x33691e], ['suv', 'پلنگ برفی', 0xfafafa], ['suv', 'غول شنی', 0xd7b377], ['suv', 'سلطان جاده', 0x37474f],
  ['pickup', 'وانت هندوانه‌بر', 0x2e7d32], ['pickup', 'آفرود ۴×۴', 0xbf360c], ['pickup', 'باربر صحرا', 0xa1887f],
  ['truck', 'کامیون غول‌پیکر', 0x1565c0], ['truck', 'تریلی کهکشانی', 0x7b1fa2], ['truck', 'آتش‌نشانی خیالی', 0xd50000],
  ['van', 'ون جشن', 0xff4fd8], ['van', 'ون بستنی', 0xf8bbd0], ['limo', 'لیموزین ۱۲ متری', 0x000000], ['mini', 'نخودچی', 0x9ccc65],
  ['buggy', 'باگی ساحلی', 0xff6f00], ['classic', 'کلاسیک ۱۳۴۰', 0x80cbc4], ['classic', 'عتیقه طلایی', 0xd4a017],
  ['electric', 'برق‌آسا EV', 0xe0f7fa], ['electric', 'آینده ۳۰۰۰', 0x00e5ff], ['rover', 'مریخ‌نورد', 0xeeeeee], ['monster', 'هیولای چرخ‌بزرگ', 0x64dd17],
];
export const MODELS = NAMES.map(([cls, name, color], i) => {
  const c = CLS[cls], r = mulberry(i * 7717 + 3), v = (a) => 1 + (r() - 0.5) * a;
  const m = { i, cls, name, color, clsFa: c.fa, L: c.L * v(0.12), W: c.W * v(0.05), belt: c.belt * v(0.1), clear: c.clear, R: c.R * v(0.08), cab: [c.cab[0] + (r() - 0.5) * 0.06, c.cab[1] + (r() - 0.5) * 0.06], roof: c.roof * v(0.06), hood: c.hood * v(0.2), deck: c.deck * v(0.3), noseH: c.noseH, rearH: c.rearH, open: c.open, bed: c.bed, cargo: c.cargo };
  m.kmh = Math.round(c.kmh * v(0.12)); m.acc = c.acc * v(0.15); m.eng = { base: c.eng[0] * v(0.2), wave: c.eng[1] };
  m.spoiler = c.wing || (['hyper', 'super', 'race', 'muscle'].includes(cls) && r() < 0.65); m.scoop = r() < 0.3 && ['muscle', 'super', 'hyper'].includes(cls);
  m.rim = pick([0xdddddd, 0x222222, 0xffc23a, 0x9e9e9e]); m.stripe = r() < 0.3; m.price = (B(r() * 8 + 1) * P10(c.price)).toString();
  if (cls === 'mini') { m.price = '45000'; } return m;
});

function profileShape(m) {
  const L = m.L, h = m.belt, c = m.clear, x0 = -L / 2, x1 = L / 2, R = m.R + 0.06, wb = L * 0.3;
  const s = new THREE.Shape(); s.moveTo(x0 + 0.12, c);
  s.lineTo(-wb - R, c); s.absarc(-wb, c, R, Math.PI, 0, true);
  s.lineTo(wb - R, c); s.absarc(wb, c, R, Math.PI, 0, true);
  s.lineTo(x1 - 0.2, c); s.quadraticCurveTo(x1, c, x1, c + h * m.noseH);
  s.quadraticCurveTo(x1 - 0.05, c + h, x1 - L * m.hood, c + h);
  s.lineTo(x0 + L * m.deck, c + h * m.rearH); s.quadraticCurveTo(x0, c + h * m.rearH, x0, c + h * 0.5); s.lineTo(x0, c + 0.12);
  return s;
}
function cabinShape(m) {
  const L = m.L, y0 = m.clear + m.belt - 0.02, y1 = m.roof, a = -L / 2 + L * m.cab[0], b = -L / 2 + L * m.cab[1] + L * 0.18, H = y1 - y0;
  const s = new THREE.Shape(); s.moveTo(a, y0); s.lineTo(a + H * 0.6, y1); s.lineTo(b - H * 1.1, y1); s.lineTo(b, y0); s.lineTo(a, y0); return s;
}
const geoCache = {};
function modelGeos(m) {
  if (geoCache[m.i]) return geoCache[m.i];
  const W = m.W, bev = { bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.06, bevelSegments: 2, curveSegments: 10 };
  const body = new THREE.ExtrudeGeometry(profileShape(m), { depth: W - 0.14, ...bev }).translate(0, 0, -(W - 0.14) / 2);
  const cabW = W * 0.82; const cab = m.open ? null : new THREE.ExtrudeGeometry(cabinShape(m), { depth: cabW - 0.1, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 1 }).translate(0, 0, -(cabW - 0.1) / 2);
  const g = { body, cab, cabW };
  [body, cab].forEach(x => x && (x.userData.shared = true));
  return geoCache[m.i] = g;
}
const wheelGeo = () => geoCache.wheel ||= (() => { const g = new THREE.CylinderGeometry(1, 1, 1, 20); g.rotateX(Math.PI / 2); g.userData.shared = true; return g; })();
const carMat = (k, mk) => geoCache['m_' + k] ||= (() => { const mm = mk(); mm.userData.shared = true; return mm; })();
const rimMat = (c) => carMat('rim' + c, () => new THREE.MeshStandardMaterial({ color: c, metalness: 1, roughness: 0.18, envMapIntensity: 1.5 }));
const tyreGeo = () => geoCache.tyre ||= (() => { const p = [[0.68, -0.15], [0.86, -0.155], [0.97, -0.12], [1.0, -0.05], [1.0, 0.05], [0.97, 0.12], [0.86, 0.155], [0.68, 0.15]].map(([r, y]) => new THREE.Vector2(r, y)); const g = new THREE.LatheGeometry(p, 28); g.rotateX(Math.PI / 2); g.userData.shared = true; return g; })();
const discGeo = () => geoCache.disc ||= (() => { const g = new THREE.CylinderGeometry(0.58, 0.58, 0.03, 20); g.rotateX(Math.PI / 2); g.userData.shared = true; return g; })();
const caliperGeo = () => geoCache.cal ||= (() => { const g = new THREE.BoxGeometry(0.22, 0.36, 0.12); g.userData.shared = true; return g; })();
const rimGeo = () => geoCache.rim ||= (() => { const g = new THREE.CylinderGeometry(0.66, 0.66, 0.9, 24, 1, true); g.rotateX(Math.PI / 2); g.userData.shared = true; return g; })();
const spokeGeo = () => geoCache.spoke ||= (() => { const parts = []; for (let i = 0; i < 10; i++) { const b = new THREE.BoxGeometry(0.09, 1.1, 1.08); b.translate(0, 0.55, 0); b.rotateZ(i / 10 * Math.PI * 2); parts.push(b); } const g = mergeGeometries(parts); g.userData.shared = true; return g; })();

export function buildCarVisual(m, color, o = {}) {
  const outer = new THREE.Group(), inner = new THREE.Group(); inner.rotation.y = -Math.PI / 2; outer.add(inner);
  const G2 = modelGeos(m); const hq = G.Q?.level >= 3;
  const paint = hq ? new THREE.MeshPhysicalMaterial({ color, metalness: 0.6, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.6 }) : new THREE.MeshStandardMaterial({ color, metalness: 0.55, roughness: 0.25, envMapIntensity: 1.4 });
  const glassM = carMat('glass', () => new THREE.MeshPhysicalMaterial({ color: 0x0b1016, metalness: 0.2, roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.8 }));
  const plastic = carMat('plastic', () => new THREE.MeshStandardMaterial({ color: 0x141517, roughness: 0.6, metalness: 0.1 }));
  const chrome = mat('chrome');
  const body = new THREE.Mesh(G2.body, paint); body.castShadow = true; inner.add(body);
  if (G2.cab) { const cab = new THREE.Mesh(G2.cab, glassM); cab.castShadow = true; inner.add(cab); const cs = cabinShape(m).getPoints(); const xs = cs.map(p => p.x); const top = Math.max(...cs.map(p => p.y)); const tps = cs.filter(p => Math.abs(p.y - top) < 0.01).map(p => p.x); const roof = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.3, Math.max(...tps) - Math.min(...tps) + 0.1), 0.06, G2.cabW - 0.02), paint); roof.position.set((Math.max(...tps) + Math.min(...tps)) / 2, top + 0.03, 0); inner.add(roof); }
  else { const rb = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.05, 6, 16, Math.PI), mat('chrome')); rb.position.set(-0.2, m.clear + m.belt, 0); rb.rotation.y = Math.PI / 2; inner.add(rb); }
  const x1 = m.L / 2, x0 = -m.L / 2, c = m.clear, hb = m.belt;
  if (m.stripe) { const st = new THREE.Mesh(new THREE.BoxGeometry(m.L * 0.95, 0.02, 0.35), stdMat(0xffffff, { r: 0.3 })); st.position.set(0, c + hb + 0.07, 0); inner.add(st); }
  if (m.spoiler) { const w = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.05, m.W * 0.95), paint); w.position.set(x0 + 0.25, c + hb * m.rearH + 0.38, 0); inner.add(w); for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, 0.05), mat('dark')); p.position.set(x0 + 0.28, c + hb * m.rearH + 0.18, s * m.W * 0.3); inner.add(p); } }
  if (m.scoop) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.12, 0.5), mat('dark')); s.position.set(x1 - m.L * m.hood - 0.4, c + hb + 0.06, 0); inner.add(s); }
  if (m.bed) { const bed = new THREE.Mesh(new THREE.BoxGeometry(m.L * 0.34, 0.45, m.W - 0.1), paint); bed.position.set(x0 + m.L * 0.2, c + hb + 0.2, 0); inner.add(bed); }
  if (m.cargo) { const cg = new THREE.Mesh(new THREE.BoxGeometry(m.L * 0.66, 2.6, m.W), stdMat(0xeeeeee, { r: 0.5 })); cg.position.set(x0 + m.L * 0.34, c + hb + 1.2, 0); cg.castShadow = true; inner.add(cg); }
  // lights, grille, plate
  const tail = mat('taillight').clone(); tail.userData.shared = false;
  for (const s of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.36), mat('headlight')); hl.position.set(x1 - 0.06, c + hb * m.noseH * 0.92, s * (m.W / 2 - 0.32)); inner.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 0.4), tail); tl.position.set(x0 + 0.02, c + hb * m.rearH * 0.85, s * (m.W / 2 - 0.3)); inner.add(tl);
    const mir = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.16), paint); mir.position.set(-m.L / 2 + m.L * m.cab[0] + 0.25, c + hb + 0.1, s * (m.W / 2 + 0.05)); inner.add(mir);
  }
  const add = (g, mm, x, y, z) => { const o2 = new THREE.Mesh(g, mm); o2.position.set(x, y, z); inner.add(o2); return o2; };
  for (const sd of [-1, 1]) {
    add(new THREE.BoxGeometry(m.L * 0.62, 0.03, 0.02), chrome, -m.L * 0.02, c + hb + 0.01, sd * (m.W / 2 + 0.005));             // beltline trim
    add(new THREE.BoxGeometry(m.L * 0.52, 0.1, 0.05), plastic, 0, c + 0.08, sd * (m.W / 2 - 0.01));                               // side skirt
    const sxD = -m.L / 2 + m.L * (m.cab[0] + m.cab[1]) / 2 + 0.1; for (const xs of [sxD + 0.45, sxD + 0.45 - m.L * 0.26]) add(new THREE.BoxGeometry(0.012, hb * 0.85, 0.01), plastic, xs, c + hb * 0.5, sd * (m.W / 2 + 0.03)); // door seams
  }
  add(new THREE.BoxGeometry(0.12, 0.14, m.W * 0.98), plastic, x1 - 0.02, c + 0.12, 0); add(new THREE.BoxGeometry(0.12, 0.14, m.W * 0.98), plastic, x0 + 0.02, c + 0.12, 0);
  const gr = new THREE.Mesh(new THREE.BoxGeometry(0.05, hb * m.noseH * 0.5, m.W * 0.45), mat('dark')); gr.position.set(x1 + 0.01, c + hb * m.noseH * 0.45, 0); inner.add(gr);
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.12), new THREE.MeshBasicMaterial({ map: TEX.plate() })); plate.position.set(x0 - 0.075, c + hb * 0.45, 0); plate.rotation.y = -Math.PI / 2; inner.add(plate);
  // interior
  const seatM = stdMat(0x3e2723, { r: 0.8 }); const sx = -m.L / 2 + m.L * (m.cab[0] + m.cab[1]) / 2 + 0.1;
  for (const s of [-1, 1]) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.15, 0.5), seatM); st.position.set(sx, c + 0.38, s * m.W * 0.22); inner.add(st); const bk = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.6, 0.5), seatM); bk.position.set(sx - 0.28, c + 0.65, s * m.W * 0.22); bk.rotation.z = 0.2; inner.add(bk); }
  const dash = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, m.W * 0.8), mat('dark')); dash.position.set(sx + 0.85, c + hb - 0.05, 0); inner.add(dash);
  const swg = new THREE.Group(); swg.position.set(sx + 0.55, c + hb - 0.02, -m.W * 0.22); swg.rotation.y = Math.PI / 2; swg.rotation.x = -0.35; inner.add(swg);
  const sw = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.025, 6, 20), mat('black')); swg.add(sw); const swb = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.03, 0.03), mat('chrome')); sw.add(swb);
  // driver door (hinge at front edge)
  const hinge = new THREE.Group(); const dl = m.L * 0.26; hinge.position.set(sx + 0.45, c + 0.1, -(m.W / 2 + 0.025)); inner.add(hinge);
  const door = new THREE.Mesh(new THREE.BoxGeometry(dl, hb - 0.05, 0.04), paint); door.position.set(-dl / 2, (hb - 0.05) / 2, 0); hinge.add(door);
  // wheels
  const wheels = []; const wb = m.L * 0.3, tw = m.cls === 'monster' ? 0.7 : 0.3;
  for (const [x, z] of [[wb, 1], [wb, -1], [-wb, 1], [-wb, -1]]) {
    const st = new THREE.Group(); st.position.set(x, m.R + c * (m.cls === 'monster' ? 0 : 0) , z * (m.W / 2 - tw / 2 + 0.02)); inner.add(st);
    const sp = new THREE.Group(); st.add(sp);
    const tire = new THREE.Mesh(tyreGeo(), mat('tire')); tire.scale.set(m.R, m.R, tw / 0.3); tire.castShadow = true; sp.add(tire);
    const rim = new THREE.Mesh(rimGeo(), rimMat(m.rim)); rim.scale.set(m.R * 0.98, m.R * 0.98, tw); sp.add(rim);
    const spk = new THREE.Mesh(spokeGeo(), rimMat(m.rim)); spk.scale.set(m.R * 0.6, m.R * 0.6, tw); sp.add(spk);
    const disc = new THREE.Mesh(discGeo(), mat('steel')); disc.scale.set(m.R, m.R, 1); disc.position.z = -z * tw * 0.1; st.add(disc);
    const cal = new THREE.Mesh(caliperGeo(), carMat('caliper', () => new THREE.MeshStandardMaterial({ color: 0xc62828, roughness: 0.4, metalness: 0.3 }))); cal.scale.setScalar(m.R); cal.position.set(m.R * 0.15, m.R * 0.35, -z * tw * 0.05); st.add(cal);
    wheels.push({ st, sp, front: x > 0 });
  }
  if (m.cls === 'monster' || m.cls === 'rover' || m.cls === 'buggy') { inner.position.y = 0; }
  return { outer, inner, paint, tail, wheels, sw, hinge, seat: new THREE.Vector3(sx, c + 0.45, -m.W * 0.22), eyeOffset: new THREE.Vector3(-m.W * 0.22, c + 1.05, sx + 0.05) };
}

export class Car {
  constructor(mi, color, pos, yaw = 0, o = {}) {
    this.m = MODELS[mi]; this.mi = mi; this.color = color ?? this.m.color; const v = buildCarVisual(this.m, this.color); Object.assign(this, v);
    this.pos = pos.clone(); this.yaw = yaw; this.speed = 0; this.steer = 0; this.vy = 0; this.pitch = 0; this.roll = 0; this.lat = 0; this.doorOpen = 0; this.lightsOn = false; this.brake = 0;
    this.owned = !!o.owned; this.statue = !!o.statue; this.sc = o.scale || 1; this.outer.scale.setScalar(this.sc); this.radius = Math.max(this.m.L, this.m.W) * 0.5 * this.sc;
    (o.parent || G.dim.root).add(this.outer); this.sync();
  }
  setColor(c) { this.color = c; this.paint.color.set(c); }
  sync() { this.outer.position.copy(this.pos); this.outer.rotation.set(-this.pitch - (this.sp || 0), this.yaw, this.roll + (this.sr || 0), 'YXZ'); if (this.inner) this.inner.position.y = -(Math.abs(this.sp || 0) + Math.abs(this.sr || 0)) * 0.6 * (this.m?.W || 1) * 0.3; }
  forward(v = new THREE.Vector3()) { return v.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  groundAt(x, z, y) {
    let g = G.dim.heightAt(x, z); const out = _b; G.dim.queryBoxes(x - 0.3, y - 2, z - 0.3, x + 0.3, y + 0.7, z + 0.3, out);
    for (const b of out) if (b.max[1] <= y + 0.7 && b.max[1] > g && !b.trigger) g = b.max[1];
    if (G.dim.waterLevel > -1e9 && g < G.dim.waterLevel - 0.6) g = Math.max(g, G.dim.waterLevel - 0.6);
    return g;
  }
  update(dt, ctl) {
    const m = this.m, sim = G.S.sim; const maxV = m.kmh / 3.6 * (sim.carSpeed || 1) * this.sc; const f = this.forward(_f);
    if (ctl) {
      const th = ctl.throttle, kmh = Math.abs(this.speed) * 3.6;
      if (th > 0) { if (this.speed < -0.5) this.speed += 28 * dt; else this.speed += m.acc * th * (1 - clamp(this.speed / maxV, 0, 1) ** 2) * dt * this.sc * (sim.carSpeed || 1); this.brake = this.speed < -0.5 ? 1 : 0; }
      else if (th < 0) { if (this.speed > 0.5) { this.speed -= 26 * dt * this.sc; this.brake = 1; } else { this.speed = Math.max(-maxV * 0.15, this.speed - m.acc * 0.6 * dt); this.brake = 0; } }
      else { this.speed *= 1 - 0.35 * dt; this.brake = 0; }
      if (ctl.handbrake) { this.speed *= 1 - 1.6 * dt; this.brake = 1; }
      this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), (0.0009 * this.speed * this.speed / this.sc + 0.12) * dt); // drag + rolling resistance
      const maxSt = lerp(0.62, 0.1, clamp(Math.abs(this.speed) / (maxV * 0.8), 0, 1));
      this.steer = damp(this.steer, ctl.steer * maxSt, 7, dt);
      // 6-speed gearbox -> rpm (engine note & shift blips)
      const frac = clamp(Math.abs(this.speed) / maxV, 0, 1), gears = [0, 0.12, 0.26, 0.42, 0.6, 0.8, 1.0];
      let gi = 1; while (gi < 6 && frac > gears[gi]) gi++; if (this.gear && gi !== this.gear && gi > this.gear) this.shiftT = 0.15; this.gear = gi;
      const gf = (frac - gears[gi - 1]) / (gears[gi] - gears[gi - 1]); this.shiftT = Math.max(0, (this.shiftT || 0) - dt);
      this.rpm = damp(this.rpm || 900, (this.speed < 0.5 && th <= 0 ? 900 : 1500 + gf * 5200) * (this.shiftT > 0 ? 0.7 : 1) + Math.abs(th) * (frac < 0.05 ? 2500 : 300), 10, dt);
      Audio.engineSet(this.rpm, Math.abs(th));
    } else { this.speed *= 1 - 1.5 * dt; this.steer = damp(this.steer, 0, 4, dt); this.brake = 0; }
    const wbL = m.L * 0.6 * this.sc;
    let yawRate = this.speed / wbL * Math.tan(this.steer) * (ctl?.handbrake ? 1.6 : 1);
    // tyre grip: past the limit the car understeers and the rear slides out (drift)
    const grip = (G.dim.gravity || 22) * 0.55 * (G.S.world.weather === 'rain' || G.S.world.weather === 'storm' ? 0.7 : 1) * this.sc, latA = Math.abs(this.speed * yawRate);
    let slideT = ctl?.handbrake ? yawRate * Math.abs(this.speed) * 0.08 : 0;
    if (latA > grip) { const ex = latA - grip; yawRate *= grip / latA * 0.6 + 0.4; slideT += Math.sign(yawRate) * Math.min(ex * 0.25, 8 * this.sc); }
    this.yaw += yawRate * dt;
    this.lat = damp(this.lat, slideT, 2.5, dt);
    // suspension: spring-damper pitch (squat/dive) and roll from accelerations
    const aLong = (this.speed - (this.prevSpeed ?? this.speed)) / Math.max(dt, 1e-3); this.prevSpeed = this.speed;
    const tP = clamp(aLong * 0.006, -0.07, 0.07), tR = clamp(-this.speed * yawRate * 0.0045, -0.09, 0.09);
    this.spv = (this.spv || 0) + ((tP - (this.sp || 0)) * 90 - (this.spv || 0) * 11) * dt; this.sp = (this.sp || 0) + this.spv * dt;
    this.srv = (this.srv || 0) + ((tR - (this.sr || 0)) * 70 - (this.srv || 0) * 9) * dt; this.sr = (this.sr || 0) + this.srv * dt;
    // effects: tyre smoke + skid marks while sliding / locking wheels, exhaust puffs
    const sliding = Math.abs(this.lat) > 2.2 * this.sc || (this.brake && Math.abs(this.speed) > 12 && ctl?.handbrake) || (ctl && ctl.throttle > 0.8 && Math.abs(this.speed) < 6 && m.acc > 10);
    if (ctl && sliding && !this.statue) {
      const back = -m.L * 0.3 * this.sc, f2 = this.forward(_f2);
      for (const sd of [-1, 1]) { const wx = this.pos.x + f2.x * back + f2.z * sd * m.W * 0.42 * this.sc, wz = this.pos.z + f2.z * back - f2.x * sd * m.W * 0.42 * this.sc; const key = sd > 0 ? 'skR' : 'skL'; const prev = this[key]; if (prev) G.vehicles.addSkid(prev.x, prev.z, wx, wz, this.pos.y, 0.24 * this.sc); this[key] = { x: wx, z: wz }; if (Math.random() < 0.5) G.particles.emit(_v.set(wx, this.pos.y + 0.3, wz), 1, { colors: [0xdddddd, 0xbbbbbb], speed: 1.2, gravity: -1.5, life: 1.6, size: 1.6 * this.sc }); }
      if (!this.skidSnd || G.time - this.skidSnd > 0.5) { this.skidSnd = G.time; Audio.sfx('whoosh', 0.4); }
    } else { this.skL = this.skR = null; }
    if (ctl && Math.random() < (0.05 + Math.abs(ctl.throttle) * 0.25) * dt * 30 && G.Q.level >= 2) { const f2 = this.forward(_f2); G.particles.emit(_v.set(this.pos.x - f2.x * m.L * 0.5 * this.sc, this.pos.y + 0.3 * this.sc, this.pos.z - f2.z * m.L * 0.5 * this.sc), 1, { colors: [0x9e9e9e, 0x777777], speed: 0.6, gravity: -0.8, life: 0.9, size: 0.5 * this.sc }); }
    const nx = this.pos.x + (f.x * this.speed + f.z * this.lat) * dt, nz = this.pos.z + (f.z * this.speed - f.x * this.lat) * dt;
    this.pos.x = nx; this.pos.z = nz;
    this.collide();
    // ground follow
    const hl = m.L * 0.32 * this.sc, hw = m.W * 0.4 * this.sc, y = this.pos.y;
    const gF = this.groundAt(this.pos.x + f.x * hl, this.pos.z + f.z * hl, y), gB = this.groundAt(this.pos.x - f.x * hl, this.pos.z - f.z * hl, y);
    const gL = this.groundAt(this.pos.x - f.z * hw, this.pos.z + f.x * hw, y), gR = this.groundAt(this.pos.x + f.z * hw, this.pos.z - f.x * hw, y);
    const gy = Math.max((gF + gB) / 2, (gL + gR) / 2, this.groundAt(this.pos.x, this.pos.z, y));
    if (this.pos.y > gy + 0.08) { this.vy -= G.dim.gravity * (G.S.sim.gravity ?? 1) * dt; this.pos.y += this.vy * dt; if (this.pos.y <= gy) { this.pos.y = gy; if (this.vy < -8) { Audio.sfx('land', 1.5); G.particles.emit(this.pos, 12, { color: 0xbbaa88, speed: 4, life: 0.8, size: 1.2 }); } this.vy = 0; } }
    else { if (gy - this.pos.y > 0.8 * this.sc) { this.speed *= 0.4; } this.pos.y = damp(this.pos.y, gy, 20, dt); this.vy = Math.max(0, (gy - this.pos.y) * 3); }
    if (G.dim.waterLevel > -1e9 && this.pos.y < G.dim.waterLevel) { this.speed *= 1 - 0.8 * dt; if (Math.random() < 0.3) G.particles.emit(this.pos, 3, { color: 0xbfe6ff, speed: 3, gravity: 9, life: 0.6, up: true }); }
    this.pitch = damp(this.pitch, Math.atan2(gF - gB, hl * 2) * (this.vy === 0 ? 1 : 0.3), 8, dt); this.roll = damp(this.roll, -Math.atan2(gL - gR, hw * 2) * 0.8, 8, dt);
    // wheels & details
    for (const w of this.wheels) { w.sp.rotation.z -= this.speed / (m.R * this.sc) * dt; if (w.front) w.st.rotation.y = this.steer; }
    this.sw.rotation.z = -this.steer * 3;
    this.tail.emissiveIntensity = this.brake ? 3 : this.lightsOn ? 1.2 : 0.5;
    this.hinge.rotation.y = -this.doorOpen * 1.15;
    this.sync();
  }
  collide() {
    const r = this.radius * 0.8, p = this.pos; const out = _b; G.dim.queryBoxes(p.x - r, p.y + 0.5 * this.sc, p.z - r, p.x + r, p.y + 1.6 * this.sc, p.z + r, out);
    for (const b of out) {
      if (b.trigger || b.max[1] < p.y + 0.6 * this.sc) continue;
      const dx1 = b.max[0] - (p.x - r), dx2 = (p.x + r) - b.min[0], dz1 = b.max[2] - (p.z - r), dz2 = (p.z + r) - b.min[2];
      const mn = Math.min(dx1, dx2, dz1, dz2); if (mn <= 0) continue;
      if (mn === dx1) p.x += dx1; else if (mn === dx2) p.x -= dx2; else if (mn === dz1) p.z += dz1; else p.z -= dz2;
      if (Math.abs(this.speed) > 6) { Audio.sfx('hit'); G.particles.emit(p.clone().setY(p.y + 0.6), 14, { color: 0xffcc66, speed: 8, life: 0.5, size: 0.4 }); G.cam?.shake(0.25); }
      this.speed *= -0.25;
    }
    for (const c of G.vehicles.cars) { if (c === this) continue; const d = Math.hypot(c.pos.x - p.x, c.pos.z - p.z), min = (c.radius + this.radius) * 0.75; if (d < min && d > 0.01 && Math.abs(c.pos.y - p.y) < 2) { const k = (min - d) / d; p.x -= (c.pos.x - p.x) * k * 0.5; p.z -= (c.pos.z - p.z) * k * 0.5; if (!c.statue) { c.pos.x += (c.pos.x - p.x) * k * 0.5; c.pos.z += (c.pos.z - p.z) * k * 0.5; c.speed += this.speed * 0.3; c.sync(); } this.speed *= 0.7; } }
  }
  dispose() { disposeTree(this.outer); this.paint.dispose(); this.tail.dispose(); }
}
const _b = [], _f = new THREE.Vector3(), _f2 = new THREE.Vector3(), _v = new THREE.Vector3(), _sc = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0); let _skM, _skQ;

// instanced car (traffic, swarms, parking): extruded body profile, glass cabin, rounded tyres + rims, lights, bumpers.
// attribute aPaint marks the parts that take the per-instance paint colour.
function carParts(hd) {
  const parts = [], col = (g, c, paint) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); const n = g.attributes.position.count, a = new Float32Array(n * 3), pa = new Float32Array(n).fill(paint ? 1 : 0); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.setAttribute('aPaint', new THREE.BufferAttribute(pa, 1)); parts.push(g); return g; };
  const side = (pts, depth, bevel) => { const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) { const p = pts[i]; if (p.length === 4) sh.quadraticCurveTo(p[2], p[3], p[0], p[1]); else sh.lineTo(p[0], p[1]); } const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: !!bevel, bevelThickness: bevel, bevelSize: bevel, bevelSegments: hd ? 2 : 1, curveSegments: hd ? 6 : 3 }); g.translate(0, 0, -depth / 2); g.rotateY(-Math.PI / 2); return g; };
  // body side profile (x = along length, y = up); wheel arches at +-1.4
  const R = 0.42, arch = (cx) => { const out = []; for (let k = 0; k <= (hd ? 8 : 4); k++) { const a = Math.PI - k / (hd ? 8 : 4) * Math.PI; out.push([cx + Math.cos(a) * R, 0.34 + Math.sin(a) * R]); } return out; };
  col(side([[-2.15, 0.3], ...arch(-1.4), ...arch(1.4), [2.12, 0.3], [2.2, 0.38], [2.24, 0.66, 2.24, 0.55], [1.35, 0.9, 2.1, 0.86], [-1.55, 0.95], [-2.2, 0.86, -2.0, 0.95], [-2.22, 0.45, -2.25, 0.7], [-2.15, 0.3]].concat([]), 1.72, 0.07), [1, 1, 1], true);
  // cabin glass + paint roof + pillars
  const cab = side([[-1.45, 0.92], [-0.95, 1.38], [0.45, 1.4], [1.25, 0.92]], 1.46, 0.04); col(cab, [0.1, 0.13, 0.17], false);
  col(new THREE.BoxGeometry(1.42, 0.05, 1.32).translate(0, 1.42, -0.27), [1, 1, 1], true);
  // lights, grille, bumpers, mirrors, plates
  for (const x of [0.62, -0.62]) { col(new THREE.BoxGeometry(0.42, 0.1, 0.06).translate(x, 0.73, 2.21), [1.6, 1.55, 1.35], false); col(new THREE.BoxGeometry(0.4, 0.1, 0.06).translate(x, 0.78, -2.21), [0.9, 0.05, 0.05], false); col(new THREE.BoxGeometry(0.12, 0.1, 0.16).translate(x * 1.5, 1.0, 0.95), [1, 1, 1], true); }
  col(new THREE.BoxGeometry(0.8, 0.16, 0.05).translate(0, 0.55, 2.22), [0.08, 0.08, 0.09], false);
  for (const z of [2.24, -2.24]) col(new THREE.BoxGeometry(1.78, 0.14, 0.08).translate(0, 0.38, z), [0.12, 0.12, 0.13], false);
  col(new THREE.BoxGeometry(0.5, 0.12, 0.02).translate(0, 0.58, -2.27), [0.95, 0.95, 0.95], false);
  // wheels: rounded tyre lathe + rim disc + hub
  const tp = [[0.24, -0.13], [0.33, -0.14], [0.39, -0.1], [0.42, 0], [0.39, 0.1], [0.33, 0.14], [0.24, 0.13]].map(([r, y]) => new THREE.Vector2(r, y));
  for (const [x, z] of [[0.83, 1.4], [-0.83, 1.4], [0.83, -1.4], [-0.83, -1.4]]) {
    col(new THREE.LatheGeometry(tp, hd ? 18 : 8).rotateZ(Math.PI / 2).translate(x, 0.42, z), [0.06, 0.06, 0.06], false);
    col(new THREE.CylinderGeometry(0.25, 0.25, 0.22, hd ? 14 : 6).rotateZ(Math.PI / 2).translate(x, 0.42, z), [0.62, 0.63, 0.65], false);
    if (hd) col(new THREE.CylinderGeometry(0.07, 0.07, 0.25, 8).rotateZ(Math.PI / 2).translate(x, 0.42, z), [0.25, 0.25, 0.27], false);
  }
  const g = mergeGeometries(parts); g.computeBoundingSphere(); g.userData.shared = true; return g;
}
export function simpleCarGeo(hd = true) { return geoCache[hd ? 'simple' : 'simpleLo'] ||= carParts(hd); }
export const simpleMat = () => geoCache.smat ||= (() => {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.45 });
  m.onBeforeCompile = sh => {
    sh.vertexShader = 'attribute float aPaint;\nvarying float vPaint;\n' + sh.vertexShader.replace('#include <color_vertex>', THREE.ShaderChunk.color_vertex.replace('vColor.xyz *= instanceColor.xyz;', 'vColor.xyz *= mix(vec3(1.0), instanceColor.xyz, aPaint);') + '\nvPaint = aPaint;');
    sh.fragmentShader = 'varying float vPaint;\n' + sh.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.12, 0.28, vPaint); float _lum = dot(vColor.rgb, vec3(0.33)); if (vPaint < 0.5 && _lum < 0.2) roughnessFactor = 0.85;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(0.3, 0.55, vPaint);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (vPaint < 0.5 && (vColor.r > 1.2 || (vColor.r > 0.8 && vColor.g < 0.1))) totalEmissiveRadiance += vColor.rgb * 0.8;');
  };
  m.customProgramCacheKey = () => 'carI2'; m.userData.shared = true; return m;
})();

export class Vehicles {
  constructor() { this.cars = []; this.traffic = []; this.swarmData = []; this.parkedGroups = []; this.skidN = 0; }
  /** dark tyre marks on the ground (ring buffer of quads) */
  addSkid(x0, z0, x1, z1, y, w) {
    const L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.05 || L > 6) return;
    if (!this.skidMesh || this.skidMesh.parent !== G.dim.root) {
      if (this.skidMesh) this.skidMesh.removeFromParent();
      this.skidMesh = new THREE.InstancedMesh(geoCache.skidG ||= (() => { const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); g.userData.shared = true; return g; })(), geoCache.skidM ||= (() => { const m = new THREE.MeshBasicMaterial({ color: 0x0a0a0a, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }); m.userData.shared = true; return m; })(), 700);
      this.skidMesh.count = 0; this.skidMesh.frustumCulled = false; this.skidMesh.renderOrder = 1; G.dim.root.add(this.skidMesh); this.skidN = 0;
    }
    const m4 = _skM ||= new THREE.Matrix4(), q = _skQ ||= new THREE.Quaternion(); q.setFromAxisAngle(_up, Math.atan2(x1 - x0, z1 - z0) + Math.PI / 2);
    m4.compose(_v.set((x0 + x1) / 2, y + 0.03, (z0 + z1) / 2), q, _sc.set(L + 0.05, 1, w)); const i = this.skidN++ % 700;
    this.skidMesh.setMatrixAt(i, m4); this.skidMesh.count = Math.min(700, this.skidN); this.skidMesh.instanceMatrix.needsUpdate = true;
  }
  attach() {
    // called after a dimension is built
    this.cars.forEach(c => c.dispose()); this.cars = [];
    for (const m of [this.trafficMesh, this.swarmMesh]) if (m) { m.removeFromParent(); m.dispose(); }
    this.trafficMesh = new THREE.InstancedMesh(simpleCarGeo(), simpleMat(), 80); this.trafficMesh.frustumCulled = false; this.trafficMesh.count = 0; this.trafficMesh.castShadow = true; G.dim.root.add(this.trafficMesh);
    this.trafficMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(80 * 3), 3);
    this.swarmMesh = new THREE.InstancedMesh(simpleCarGeo(false), simpleMat(), 3500); this.swarmMesh.frustumCulled = false; this.swarmMesh.count = 0; this.swarmMesh.castShadow = G.Q.level >= 5; G.dim.root.add(this.swarmMesh);
    this.swarmMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3500 * 3), 3);
    this.traffic = []; this.swarmData = []; this.swarmDirty = true;
    if (G.dim.id === 'earth' && B(G.S.stats.carsSpawned || 0) > 0n) this.carField(G.S.world.carField || { x: -1150, z: 1350 }, Number(B(G.S.stats.carsSpawned) > 100000n ? 100000n : B(G.S.stats.carsSpawned)), true);
    // restore last spawned/owned car near the player
    for (const sc of (G.S.spawnedCars || []).filter(c => c.dim === G.dim.id).slice(-6)) this.spawn(sc.mi, new THREE.Vector3(sc.x, sc.y, sc.z), sc.yaw, sc.color, { noSave: true });
  }
  spawn(mi, pos, yaw = 0, color, o = {}) {
    if (this.cars.length >= 14) { const old = this.cars.find(c => c !== G.player?.car && !c.statue); if (old) this.remove(old); }
    const c = new Car(mi, color, pos, yaw, o); c.pos.y = c.groundAt(pos.x, pos.z, pos.y + 5); c.sync(); this.cars.push(c);
    if (!o.noSave && !o.statue) { const L = G.S.spawnedCars ||= []; L.push({ mi, x: pos.x, y: pos.y, z: pos.z, yaw, color: c.color, dim: G.dim.id }); if (L.length > 12) L.shift(); }
    return c;
  }
  remove(c) { const i = this.cars.indexOf(c); if (i >= 0) this.cars.splice(i, 1); c.dispose(); }
  nearest(p, r) { let best = null, bd = r; for (const c of this.cars) { if (c.statue) continue; const d = c.pos.distanceTo(p) - c.radius * 0.5; if (d < bd) { bd = d; best = c; } } return best; }
  addParked(list, parent) {
    const n = Math.min(list.length, 400); const im = new THREE.InstancedMesh(simpleCarGeo(n < 60), simpleMat(), n); const mt = new THREE.Matrix4(), col = new THREE.Color();
    for (let i = 0; i < n; i++) { const [x, y, z, ry, s] = list[i]; mt.makeRotationY(ry); mt.setPosition(x, y + 0.02, z); im.setMatrixAt(i, mt); im.setColorAt(i, col.setHSL((s * 0.618) % 1, 0.7, 0.45)); }
    im.computeBoundingSphere(); im.castShadow = G.Q.level >= 4; parent.add(im);
  }
  showcase(tables) { const day = G.S.world.day || 0; tables.forEach((t, i) => { const mi = (day * 3 + i * 7) % MODELS.length; const v = buildCarVisual(MODELS[mi], MODELS[mi].color); v.outer.position.y = 0.2; t.add(v.outer); }); }
  // ---------------- traffic
  updateTraffic(dt) {
    const p = G.player.pos, dim = G.dim; if (dim.id !== 'earth' || !G.Q) { this.trafficMesh && (this.trafficMesh.count = 0); return; }
    const want = dim.isCity(p.x, p.z) ? G.Q.traffic : Math.floor(G.Q.traffic * 0.3);
    while (this.traffic.length < want) { const t = this.newTraffic(p); if (!t) break; this.traffic.push(t); }
    const mt = new THREE.Matrix4(), col = new THREE.Color(); let k = 0; const pc = G.player.car;
    for (let i = this.traffic.length - 1; i >= 0; i--) {
      const t = this.traffic[i];
      if (Math.hypot(t.x - p.x, t.z - p.z) > 320 || i >= want) { this.traffic.splice(i, 1); continue; }
      const dx = [1, 0, -1, 0][t.dir], dz = [0, 1, 0, -1][t.dir];
      // obstacle check: player / player car ahead
      const ox = (pc ? pc.pos.x : p.x) - t.x, oz = (pc ? pc.pos.z : p.z) - t.z, ahead = ox * dx + oz * dz, side = Math.abs(ox * dz - oz * dx);
      const blocked = ahead > 0 && ahead < 11 && side < 2.6 && !G.player.invisible;
      t.v = damp(t.v, blocked ? 0 : t.vmax * (G.S.sim.carSpeed || 1), blocked ? 6 : 1.2, dt);
      if (blocked && Math.random() < dt * 0.4) Audio.sfx('horn');
      if (t.spin > 0) { t.spin -= dt; t.yawOff += dt * 12; t.v *= 0.95; } else t.yawOff = 0;
      const move = t.v * dt; const along = t.dir % 2 === 0 ? t.x : t.z; const next = along + move * (t.dir < 2 ? 1 : -1);
      const lane = (t.dir < 2 ? 1 : -1);
      // intersection crossing
      const sCell = Math.floor((along - 0) / 100), nCell = Math.floor((next - 0) / 100);
      if (sCell !== nCell && t.cool <= 0) {
        const ix = t.dir % 2 === 0 ? (t.dir === 0 ? nCell * 100 : sCell * 100) : t.line, iz = t.dir % 2 === 1 ? (t.dir === 1 ? nCell * 100 : sCell * 100) : t.line;
        const opts = [t.dir, (t.dir + 1) % 4, (t.dir + 3) % 4].filter(d => dim.isCity(ix + [1, 0, -1, 0][d] * 60, iz + [0, 1, 0, -1][d] * 60));
        const nd = opts.length ? (Math.random() < 0.6 && opts.includes(t.dir) ? t.dir : pick(opts)) : (t.dir + 2) % 4;
        if (nd !== t.dir) { t.dir = nd; t.line = nd % 2 === 0 ? iz : ix; const l2 = nd < 2 ? 1 : -1; if (nd % 2 === 0) { t.x = ix; t.z = iz + (nd === 0 ? 4 : -4); } else { t.z = iz; t.x = ix + (nd === 1 ? -4 : 4); } t.cool = 1; }
        else { if (t.dir % 2 === 0) t.x = next; else t.z = next; }
      } else { if (t.dir % 2 === 0) t.x = next; else t.z = next; }
      t.cool -= dt;
      // bump with player car
      if (pc && Math.hypot(pc.pos.x - t.x, pc.pos.z - t.z) < 3.2 && Math.abs(pc.speed) > 3) { t.spin = 1.2; pc.speed *= 0.6; Audio.sfx('hit'); Audio.sfx('horn'); G.particles.emit(new THREE.Vector3(t.x, 1, t.z), 20, { colors: [0xffffff, 0xffeb3b], speed: 6, life: 0.6 }); Events.emit('bump'); }
      const yaw = [Math.PI / 2, 0, -Math.PI / 2, Math.PI][t.dir] + t.yawOff;
      mt.makeRotationY(yaw); mt.setPosition(t.x, 0, t.z); this.trafficMesh.setMatrixAt(k, mt); this.trafficMesh.setColorAt(k, col.set(t.color)); k++;
      if (k >= 80) break;
    }
    this.trafficMesh.count = k; this.trafficMesh.instanceMatrix.needsUpdate = true; this.trafficMesh.instanceColor.needsUpdate = true;
  }
  newTraffic(p) {
    for (let tries = 0; tries < 6; tries++) {
      const a = rand(0, Math.PI * 2), d = rand(70, 260); const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
      if (!G.dim.isCity(x, z)) continue;
      const dir = Math.floor(rand(0, 4)); const t = { dir, v: 0, vmax: rand(9, 17), color: pick([0xd32f2f, 0x1976d2, 0xfbc02d, 0xffffff, 0x212121, 0x388e3c, 0x7b1fa2, 0xf57c00, 0x9e9e9e, 0x00acc1]), cool: 0, spin: 0, yawOff: 0 };
      if (dir % 2 === 0) { t.line = Math.round(z / 100) * 100; t.z = t.line + (dir === 0 ? 4 : -4); t.x = x; } else { t.line = Math.round(x / 100) * 100; t.x = t.line + (dir === 1 ? -4 : 4); t.z = z; }
      if (!G.dim.isCity(t.x, t.z)) continue; return t;
    }
    return null;
  }
  // ---------------- swarms of spawned cars (real count kept as BigInt in stats)
  rain(center, n) {
    const cap = G.Q.swarm; for (let i = 0; i < Math.min(n, 400); i++) {
      if (this.swarmData.length >= cap) this.swarmData.shift();
      this.swarmData.push({ x: center.x + rand(-40, 40), y: center.y + rand(40, 120), z: center.z + rand(-40, 40), vy: 0, yaw: rand(0, 6.28), spin: rand(-3, 3), color: new THREE.Color().setHSL(Math.random(), 0.8, 0.5), fall: true });
    }
    this.swarmDirty = true;
  }
  carField(c, n, silent) {
    const cap = G.Q.swarm, show = Math.min(n, cap); this.swarmData = this.swarmData.filter(s => s.fall);
    const side = Math.ceil(Math.sqrt(show)); for (let i = 0; i < show; i++) { const gx = i % side, gz = Math.floor(i / side); const x = c.x + (gx - side / 2) * 3.2, z = c.z + (gz - side / 2) * 6; this.swarmData.push({ x, y: G.dim.heightAt(x, z), z, yaw: 0, color: new THREE.Color().setHSL((i * 0.618) % 1, 0.75, 0.5), fall: false }); }
    G.S.world.carField = { x: c.x, z: c.z }; this.swarmDirty = true;
    if (!silent) G.ui.toast(`🚗 ${faInt(show)} ماشین به‌صورت سه‌بعدی نمایش داده شد؛ تعداد واقعی در آمار ثبت شد.`);
  }
  updateSwarm(dt) {
    if (!this.swarmMesh) return; const mt = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1);
    let falling = false;
    this.swarmData.forEach((d, i) => {
      if (d.fall) { falling = true; d.vy -= 25 * dt; d.y += d.vy * dt; d.yaw += d.spin * dt; const g = G.dim.heightAt(d.x, d.z); if (d.y <= g) { d.y = g; d.vy = -d.vy * 0.25; if (Math.abs(d.vy) < 2) { d.fall = false; d.vy = 0; } if (d.vy > 1) { if (Math.random() < 0.15) Audio.sfx('land', 0.6); } } }
      if (d.fall || this.swarmDirty) { e.set(d.fall ? d.yaw * 0.3 : 0, d.yaw, 0); q.setFromEuler(e); v.set(d.x, d.y, d.z); mt.compose(v, q, s); this.swarmMesh.setMatrixAt(i, mt); this.swarmMesh.setColorAt(i, d.color); }
    });
    if (falling || this.swarmDirty) { this.swarmMesh.count = this.swarmData.length; this.swarmMesh.instanceMatrix.needsUpdate = true; this.swarmMesh.instanceColor.needsUpdate = true; this.swarmDirty = false; }
  }
  update(dt) {
    for (const c of this.cars) if (c !== G.player.car && !c.statue && (Math.abs(c.speed) > 0.05 || c.pos.y > c.groundAt(c.pos.x, c.pos.z, c.pos.y) + 0.1 || c.doorOpen > 0)) c.update(dt, null);
    this.updateTraffic(dt); this.updateSwarm(dt);
  }
  // ---------------- UI: dealership & garage
  dealer() {
    const own = G.S.cars.owned; let html = '<div class="cards">';
    MODELS.forEach(m => { html += `<div class="card"><div class="cardT" style="border-color:#${m.color.toString(16).padStart(6, '0')}">🚗 ${esc(m.name)}</div><small>${m.clsFa} • حداکثر ${fa(m.kmh)} کیلومتر</small><b>${fmt(m.price)} سکه</b><small>تعداد در گاراژ: ${fa(own[m.i] || 0)}</small><div class="row"><button data-buy="${m.i}" data-n="1">خرید</button><button data-buy="${m.i}" data-n="10">×۱۰</button><button data-buy="${m.i}" data-n="100">×۱۰۰</button><button data-sell="${m.i}">فروش</button></div></div>`; });
    html += '</div>';
    const p = G.ui.panel('نمایشگاه خودروهای رویایی 🚗 (۵۲ مدل)', html, { wide: true });
    p.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.buy) { const m = MODELS[+b.dataset.buy], n = +b.dataset.n; const cost = B(m.price) * BigInt(n); if (!G.econ.spend(cost)) return; own[m.i] = (own[m.i] || 0) + n; G.S.stats.carsBought = (G.S.stats.carsBought || 0) + n; Audio.sfx('cash'); G.ui.toast(`${fa(n)} عدد ${m.name} خریدی! 🎉`); Events.emit('buyCar', { n, mi: m.i }); this.dealer(); }
      if (b.dataset.sell) { const m = MODELS[+b.dataset.sell]; if (!own[m.i]) { G.ui.toast('این ماشین رو نداری!'); Audio.sfx('error'); return; } own[m.i]--; G.econ.add(mulFloat(B(m.price), 0.7)); Audio.sfx('coin'); G.ui.toast(`${m.name} فروخته شد (۷۰٪ قیمت)`); this.dealer(); }
    };
  }
  garage() {
    const own = G.S.cars.owned; const list = MODELS.filter(m => own[m.i] > 0);
    const total = list.reduce((a, m) => a + own[m.i], 0);
    let html = `<p>تعداد کل ماشین‌های تو: <b>${faInt(total)}</b> • ماشین‌های ظاهرشده با جادو: <b>${fmt(G.S.stats.carsSpawned || 0)}</b></p>`;
    if (G.player.car) html += `<div class="row">رنگ ماشین فعلی: ${['#e53935', '#1e88e5', '#43a047', '#fdd835', '#8e24aa', '#ff6d00', '#212121', '#fafafa', '#ffc23a', '#00e5ff', '#ff4fd8'].map(c => `<button class="sw" data-col="${c}" style="background:${c}"></button>`).join('')}</div>`;
    html += '<div class="cards">' + (list.length ? list.map(m => `<div class="card"><div class="cardT">🚗 ${esc(m.name)}</div><small>${m.clsFa} × ${fa(own[m.i])}</small><div class="row"><button data-call="${m.i}">احضار کنارم</button></div></div>`).join('') : '<p>هنوز ماشینی نخریدی. به نمایشگاه برو یا با جادو ماشین ظاهر کن!</p>') + '</div>';
    const p = G.ui.panel('گاراژ من 🅿️', html, { wide: true });
    p.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.col && G.player.car) { G.player.car.setColor(b.dataset.col); Audio.sfx('pop'); G.ui.toast('رنگ ماشین عوض شد 🎨'); Events.emit('paintCar'); }
      if (b.dataset.call) { if (!G.dim.allowCars) { G.ui.toast('اینجا ماشین جا نمی‌شه!'); return; } const pp = G.player.pos, f = G.player.forward(); const c = this.spawn(+b.dataset.call, new THREE.Vector3(pp.x + f.x * 6, pp.y + 2, pp.z + f.z * 6), G.player.yaw); c.owned = true; G.magic.fx(c.pos, 0x66ccff); G.ui.closeAll(); }
    };
  }
}
