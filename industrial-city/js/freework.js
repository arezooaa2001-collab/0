import { THREE, G, rand, pick, clamp, PI, faNum } from './core.js';
import { Marker } from './missions.js';
import { Audio } from './audio.js';
import { emit } from './particles.js';
import { isFree } from './physics.js';

// Work the player can pick up any time, mission or not, paid per piece:
// chain jobs a zone defines (K.freeWork) and surveying the streets with a phone.
//
// chain job:  { id, title, desc, item | itemOf(pick), picks: [P], drops: [D], hint }
//   P: { at() -> [x,y,z], near(pos), label, ready(), take(n) -> k, giveBack(n), kind? }
//   D: { at(), near(pos), label, ready(kind), put(kind, n) -> k, pay(kind, from) }
const near2 = (P, x, y, z, r) => Math.hypot(P.x - x, P.z - z) < r && Math.abs(P.y - y) < 1.4;
export function spotAt(x, z, y = 0, r = 1.9) { return { at: () => [x, y, z], near: (P) => near2(P, x, y, z, r) }; }

const SURVEY_N = 6, SURVEY_PAY = 24, SURVEY_BONUS = 70;

export class FreeWork {
  constructor(missions, ui) { this.M = missions; this.ui = ui; this.survey = null; this.guide = null; this.payAcc = 0; }
  start(K) { this.clear(); this.K = K; }
  clear() {
    if (this.survey) { for (const s of this.survey.pts) s.marker && s.marker.dispose(); this.survey = null; this.ui.surveyMap(null); }
    if (this.guide) { this.guide.marker.dispose(); this.guide = null; }
  }
  get jobs() { return (this.K && this.K.freeWork) || []; }

  // ------------------------------------------------------------ actions
  findAction(p) {
    const P = p.pos;
    // surveying: stand on the point and take it with the phone
    if (this.survey && p.carry.n === 0) {
      const s = this.survey.pts[this.survey.i];
      if (s && Math.hypot(P.x - s.x, P.z - s.z) < 1.6 && P.y < 1.2) return { label: 'ثبت نقطه نقشه با گوشی (+' + faNum(this.survey.pay) + ')', go: () => p.startWork(s.target, 2.4, 'phone') };
    }
    if (p.carry.n > 0) {
      // carrying something from free work (or left from a mission): any drop that takes it
      for (const J of this.jobs) {
        if (!this.carries(J, p)) continue;
        for (const D of J.drops) {
          if (!D.near(P)) continue;
          if (D.ready && !D.ready(p.carry.kind, p.carry.from)) return { label: D.wait || 'الان جا ندارد', go: () => { Audio.play('deny'); this.ui.toast(D.wait || 'الان جا ندارد؛ کمی صبر کن.', '', null, 2600); } };
          const pay = D.pay(p.carry.kind, p.carry.from) * p.carry.n;
          return { label: D.label + ' (' + faNum(p.carry.n) + ') +' + faNum(this.mul(pay)), go: () => p.startWork(dropTarget(J, D, P), 0.55, 'crouch') };
        }
      }
      return null;
    }
    for (const J of this.jobs) for (const Pk of J.picks) {
      if (!Pk.near(P)) continue;
      if (Pk.ready && !Pk.ready()) continue;
      return { label: Pk.label + ' (کار آزاد)', go: () => p.startWork(pickTarget(J, Pk, P), Pk.dur || 0.5, Pk.anim || 'crouch') };
    }
    return null;
  }
  carries(J, p) { const k = p.carry.kind; return J.items ? J.items.includes(k) : J.item === k; }
  mul(v) { return Math.round(v * this.M.rewardMul); }
  // a timed action from free work ended (true when it was one)
  workDone(t, p) {
    if (t.freePick) {
      const { J, Pk } = t, cap = p.mods().cap - p.carry.n;
      const kind = Pk.kind ? Pk.kind() : J.item;
      if (p.carry.n && p.carry.kind !== kind) return true;
      const n = cap > 0 ? Pk.take(Math.min(cap, J.max || 9)) : 0;
      if (n > 0) {
        p.carry.kind = kind; p.carry.n += n; p.carry.from = Pk; p.carry.free = true; p.hum.setCarry(kind, p.carry.n); Audio.play('pickup');
        if (!this.tipShown) { this.tipShown = true; this.ui.toast(J.hint || 'کار آزاد: بار را به جای درستش ببر؛ برای هر تکه پول می‌گیری.', 'good', 'کار آزاد', 4200); }
      } else { Audio.play('deny'); this.ui.toast('چیزی برای برداشتن نیست.', '', null, 2000); }
      this.M.rebuildMarkers();
      return true;
    }
    if (t.freeDrop) {
      const { D } = t, kind = p.carry.kind, n0 = p.carry.n;
      if (!n0 || (D.ready && !D.ready(kind, p.carry.from))) { Audio.play('deny'); return true; }
      const n = D.put(kind, n0);
      if (n > 0) {
        const pay = this.mul(D.pay(kind, p.carry.from) * n);
        p.carry.n -= n; if (!p.carry.n) { p.carry.kind = null; p.carry.from = null; p.carry.free = false; }
        p.hum.setCarry(p.carry.kind, p.carry.n);
        this.ui.addMoney(pay, p.pos); Audio.play('coin'); Audio.play('drop');
        const [x, y, z] = D.at(); emit.coin(x, y + 1, z);
        G.save.stats.free = (G.save.stats.free || 0) + n;
      }
      this.M.rebuildMarkers();
      return true;
    }
    if (t.surveyPt) { this.surveyPoint(p); return true; }
    return false;
  }
  // put a free load back where it came from
  giveBack(p) {
    const from = p.carry.from;
    if (from && from.giveBack) from.giveBack(p.carry.n, p.carry.kind);
  }

  // ------------------------------------------------------------ guide: show where a chain job starts
  show(J) {
    if (this.guide) this.guide.marker.dispose();
    const Pk = J.spot ? { at: J.spot } : J.picks.find((q) => !q.ready || q.ready()) || J.picks[0];
    const [x, y, z] = Pk.at();
    this.guide = { J, marker: new Marker('#b388ff').at(x, y, z, 2.2), t: 0 };
    this.ui.toast('«' + J.title + '»: ' + J.desc, 'good', 'کار آزاد', 5200);
  }

  // ------------------------------------------------------------ surveying with a phone
  startSurvey(p) {
    if (this.survey) { this.ui.toast('نقشه‌برداری در جریان است؛ نقطه بنفش بعدی را پیدا کن.', '', null, 2600); return; }
    const pts = surveyRoute(this.K, p.pos, SURVEY_N);
    if (pts.length < 3) { this.ui.toast('اینجا جای مناسبی برای نقشه‌برداری پیدا نشد.', '', null, 2600); return; }
    this.survey = { pts: pts.map(([x, z]) => ({ x, z, done: false })), i: 0, pay: this.mul(SURVEY_PAY) };
    for (const s of this.survey.pts) s.target = { pos: new THREE.Vector3(s.x, 0, s.z), look: new THREE.Vector3(s.x + 1, 1.2, s.z), surveyPt: true };
    this.markSurvey();
    Audio.play('radio');
    this.ui.toast('نقشه‌برداری با گوشی: به نقطه‌های بنفش کنار خیابان برو و با گوشی ثبتشان کن. نقشه کم‌کم کشیده می‌شود.', 'radio', 'نقشه‌برداری', 5200);
    this.ui.surveyMap(this.survey);
  }
  markSurvey() {
    const S = this.survey;
    for (const s of S.pts) if (s.marker) { s.marker.dispose(); s.marker = null; }
    const s = S.pts[S.i];
    if (s) s.marker = new Marker('#b388ff', 0.8).at(s.x, 0, s.z, 1.9);
  }
  surveyPoint(p) {
    const S = this.survey; if (!S) return;
    const s = S.pts[S.i]; if (!s) return;
    s.done = true; S.i++;
    this.ui.addMoney(S.pay, p.pos); Audio.play('coin');
    emit.coin(s.x, 1.6, s.z);
    G.save.stats.survey = (G.save.stats.survey || 0) + 1;
    if (S.i >= S.pts.length) {
      const bonus = this.mul(SURVEY_BONUS);
      this.ui.addMoney(bonus, p.pos); Audio.play('complete');
      this.ui.big('نقشه کامل شد!', 'نقشه‌برداری خیابان تمام شد: +' + faNum(bonus) + ' سکه جایزه');
      emit.confetti(p.pos.x, p.pos.y + 2, p.pos.z);
      for (const q of S.pts) if (q.marker) q.marker.dispose();
      this.ui.surveyMap(S, true);
      this.survey = null;
      return;
    }
    this.markSurvey(); this.ui.surveyMap(S);
    this.ui.toast('نقطه ' + faNum(S.i) + ' از ' + faNum(S.pts.length) + ' ثبت شد.', 'good', null, 1800);
  }

  // ------------------------------------------------------------ per frame
  update(dt, p) {
    if (this.survey) { const s = this.survey.pts[this.survey.i]; if (s && s.marker) s.marker.update(dt, Math.hypot(p.pos.x - s.x, p.pos.z - s.z) < 1.8); }
    if (this.guide) {
      const g = this.guide; g.t += dt;
      g.marker.update(dt, false);
      const [x, , z] = g.marker.g.position.toArray();
      if (Math.hypot(p.pos.x - x, p.pos.z - z) < 2.2 || g.t > 90 || p.carry.n) { g.marker.dispose(); this.guide = null; }
    }
  }
  targets(p) {
    const out = [];
    if (this.survey) { const s = this.survey.pts[this.survey.i]; if (s) out.push({ x: s.x, y: 1, z: s.z }); }
    if (this.guide) { const q = this.guide.marker.g.position; out.push({ x: q.x, y: q.y + 1, z: q.z }); }
    for (const o of out) o.d = Math.hypot(o.x - p.pos.x, o.z - p.pos.z);
    return out;
  }
}
function pickTarget(J, Pk, P) { const [x, y, z] = Pk.at(); return { freePick: true, J, Pk, pos: new THREE.Vector3(P.x, P.y, P.z), look: new THREE.Vector3(x, y + 0.6, z) }; }
function dropTarget(J, D, P) { const [x, y, z] = D.at(); return { freeDrop: true, J, D, pos: new THREE.Vector3(P.x, P.y, P.z), look: new THREE.Vector3(x, y + 0.6, z) }; }

// points on sidewalks and road edges, in a walkable chain starting near the player
export function sidewalkPoints(K, n = 60) {
  const b = K.bounds, out = [];
  const roads = K.mapPaint.filter((r) => r.t === 'road');
  const onRoad = (x, z) => roads.some((r) => x > r.x0 - 0.3 && x < r.x1 + 0.3 && z > r.z0 - 0.3 && z < r.z1 + 0.3);
  for (const r of roads) {
    const alongX = r.x1 - r.x0 > r.z1 - r.z0;
    const len = alongX ? r.x1 - r.x0 : r.z1 - r.z0;
    for (let t = 4; t < len - 4; t += 7) for (const side of [0, 1]) {
      const x = alongX ? r.x0 + t : side ? r.x1 + 1.3 : r.x0 - 1.3, z = alongX ? (side ? r.z1 + 1.3 : r.z0 - 1.3) : r.z0 + t;
      if (x < b.x0 + 3 || x > b.x1 - 3 || z > b.z1 - 3 || z < -49.4) continue;
      if (onRoad(x, z) || !isFree(x, z, 0.55)) continue;
      out.push([x, z]);
    }
  }
  return out;
}
function surveyRoute(K, pos, n) {
  const all = sidewalkPoints(K);
  if (!all.length) return [];
  const used = new Set(), route = [];
  let cx = pos.x, cz = pos.z;
  // first point a short walk away, then each next one 7-22 m on
  for (let k = 0; k < n; k++) {
    let best = -1, bd = 1e9;
    all.forEach(([x, z], i) => {
      if (used.has(i)) return;
      const d = Math.hypot(x - cx, z - cz), want = k === 0 ? 6 : 12;
      if (k > 0 && (d < 6 || d > 26)) return;
      const score = Math.abs(d - want) + rand(0, 3);
      if (score < bd) { bd = score; best = i; }
    });
    if (best < 0) break;
    used.add(best); route.push(all[best]); [cx, cz] = all[best];
  }
  return route;
}
