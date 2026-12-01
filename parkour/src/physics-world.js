// دنیای فیزیکی مستقل از گرافیک: برخورددهنده‌ها، دستگیره‌ها (میله، طناب، قلاب) و جعبه‌های قدرت
// هم بازی و هم «حل‌کنندهٔ مسیر» (بدون رندر) از همین استفاده می‌کنند.
import { platTransform, blinkOn } from './level.js';
import { buildMechWorld } from './mech-phys.js';

export class PhysicsWorld {
  constructor(L, opts = {}) {
    this.L = L;
    this.colliders = [];
    this.hazards = [];
    this.groundY = opts.groundY ?? (L.bounds ? L.bounds.minY - 48 : -50);
    // bind=false: دنیای جداگانه (مثلاً برای رقبا) که پیوندهای p.col و h._col دنیای اصلی را عوض نمی‌کند
    const bind = opts.bind !== false;
    for (let i = 0; i < L.platforms.length; i++) {
      const p = L.platforms[i];
      if (bind) p._fallen = false;
      const isDyn = ['mover', 'elevator', 'crumble', 'blink', 'spinner'].includes(p.kind);
      const col = {
        id: i, p, shape: p.shape, hx: (p.sx || 0) / 2, hy: p.sy / 2, hz: (p.sz || 0) / 2, r: p.r || 0,
        cx: p.x, cy: p.y, cz: p.z, yaw: p.yaw, cos: Math.cos(p.yaw), sin: Math.sin(p.yaw),
        top: p.top, bottom: p.y - p.sy / 2, solid: true, dynamic: isDyn,
        dx: 0, dy: 0, dz: 0, dyaw: 0, kind: p.kind, wall: p.kind === 'wall', hidden: !!p.hidden,
        bound: p.shape === 'cyl' ? p.r : Math.hypot(p.sx, p.sz) / 2,
      };
      this.colliders.push(col);
      if (bind) p.col = col;
    }
    // میله‌های سُر و موانع کوتاه (پرش از روی مانع)
    for (const h of L.hazards) {
      if (h.type !== 'bar' && h.type !== 'vault') continue;
      const p = L.platforms[h.p];
      const topOff = p.top - p.y;
      const hgt = h.y1 - h.y0;
      const col = {
        id: -1, p, shape: 'box', hx: h.w / 2, hy: hgt / 2, hz: (h.depth || 0.35) / 2, r: 0,
        local: { lx: h.lx || 0, ly: topOff + h.y0 + hgt / 2, lz: h.lz },
        cx: 0, cy: 0, cz: 0, yaw: p.yaw, cos: 1, sin: 0, top: 0, bottom: 0, solid: true, dynamic: false,
        dx: 0, dy: 0, dz: 0, dyaw: 0, kind: h.type, bound: h.w / 2 + 0.3,
      };
      this.colliders.push(col);
      if (bind) h._col = col;
    }
    if (L.tower) {
      const T = L.tower;
      const h = L.bounds.maxY - this.groundY + 80;
      this.colliders.push({ id: -2, p: null, shape: 'cyl', r: T.r, hy: h / 2, cx: T.x || 0, cy: this.groundY + h / 2, cz: T.z || 0, yaw: 0, cos: 1, sin: 0, top: this.groundY + h, bottom: this.groundY, solid: true, dynamic: false, dx: 0, dy: 0, dz: 0, dyaw: 0, kind: 'tower', bound: T.r });
    }
    // دستگیره‌ها: میلهٔ تاب، طناب سُرسُره، نقطهٔ قلاب (همه ثابت در جهان)
    this.grabs = (L.grabs || []).map((g) => ({ ...g }));
    this.powerups = (L.powerups || []).map((b) => ({ ...b, taken: false, respawn: 0 }));
    // ریل، پد سرعت، فن هوا و دروازه (mech-phys.js)؛ mech.any = آیا اصلاً چیزی هست
    this.mech = buildMechWorld(L);
    this.update(0);
    // بعد از مقداردهی اول، فقط برخورددهنده‌های متحرک هر بار به‌روز می‌شوند
    this.movers = this.colliders.filter((c) => c.p && (c.dynamic || c.local));
  }

  update(t) {
    const tr = this._tr || (this._tr = { x: 0, y: 0, z: 0, yaw: 0 });
    for (const c of this.movers || this.colliders) {
      if (!c.p) continue;
      const p = c.p;
      const moving = c.dynamic || c.local;
      if (!moving && c._init) continue;
      platTransform(p, t, tr);
      let { x, y, z, yaw } = tr;
      if (c.local) {
        const cs = Math.cos(yaw), sn = Math.sin(yaw);
        x += cs * c.local.lx + sn * c.local.lz;
        z += -sn * c.local.lx + cs * c.local.lz;
        y += c.local.ly;
      }
      if (c._init) {
        c.dx = x - c.cx; c.dy = y - c.cy; c.dz = z - c.cz; c.dyaw = yaw - c.yaw;
      }
      c.cx = x; c.cy = y; c.cz = z; c.yaw = yaw;
      c.cos = Math.cos(yaw); c.sin = Math.sin(yaw);
      c.top = y + c.hy; c.bottom = y - c.hy;
      if (c.shape === 'box' && !c.local) { c.top = y + p.sy / 2; c.bottom = y - p.sy / 2; }
      c._init = true;
      if (p.kind === 'blink') c.solid = blinkOn(p, t);
      else if (p.kind === 'crumble') c.solid = !p._fallen;
    }
  }

  nearby(pos, radius, out = []) {
    out.length = 0;
    for (const c of this.colliders) {
      const dx = c.cx - pos.x, dz = c.cz - pos.z;
      const r = radius + c.bound;
      if (dx * dx + dz * dz < r * r) out.push(c);
    }
    return out;
  }
}
