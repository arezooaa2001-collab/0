// نمای سه‌بعدی سازندهٔ مرحله: دوربین مداری، انتخاب قطعه با پرتو، قاب انتخاب، قطعه‌های قرمز، خط مسیر و شبکه
import * as THREE from 'three';
import { worldOf } from './editor-doc.js';
import { clamp } from './util.js';

const V3 = THREE.Vector3;
const MAX_ERR = 24;

// جعبهٔ دربرگیرندهٔ هر قطعهٔ سند (از روی مرحلهٔ ساخته‌شده، پس همان چیزی است که روی صحنه دیده می‌شود)
export function itemBox(doc, L, i) {
  const it = doc.items[i], ref = L.editor.itemRef[i] || {};
  if (ref.plat !== undefined) {
    const p = L.platforms[ref.plat];
    if (p.shape === 'cyl') return { x: p.x, y: p.y, z: p.z, sx: p.r * 2, sy: p.sy, sz: p.r * 2, yaw: 0 };
    return { x: p.x, y: p.y, z: p.z, sx: p.sx, sy: p.sy, sz: p.sz, yaw: p.yaw };
  }
  if (ref.conn) {
    const g = ref.conn;
    if (g.type === 'bar') return { x: g.x, y: g.y, z: g.z, sx: g.len, sy: 0.5, sz: 0.5, yaw: g.yaw };
    if (g.type === 'hook') return { x: g.x, y: g.y, z: g.z, sx: 1.4, sy: 1.4, sz: 1.4, yaw: 0 };
    // فن: فقط دهانه (ستون بلند باد جلوی انتخاب قطعه‌های دیگر را نگیرد) · دروازه: حلقهٔ ورود
    if (g.type === 'fan') return { x: g.x, y: g.y0 - 0.2, z: g.z, sx: g.r * 2, sy: 1.2, sz: g.r * 2, yaw: 0 };
    if (g.type === 'portal') return { x: g.a.x, y: g.a.y, z: g.a.z, sx: 2.9, sy: 2.9, sz: 0.5, yaw: g.a.yaw };
    const dx = g.b.x - g.a.x, dy = g.b.y - g.a.y, dz = g.b.z - g.a.z, hl = Math.hypot(dx, dz);
    return { x: (g.a.x + g.b.x) / 2, y: (g.a.y + g.b.y) / 2, z: (g.a.z + g.b.z) / 2, sx: 0.7, sy: 0.7, sz: Math.hypot(hl, dy), yaw: Math.atan2(dx, dz), pitch: -Math.atan2(dy, hl) };
  }
  if (ref.pad >= 0) {
    const d = L.pads[ref.pad], p = L.platforms[d.p], w = worldOf(p, d.lx, d.lz);
    return { x: w.x, y: p.top + 0.1, z: w.z, sx: d.w, sy: 0.3, sz: d.l, yaw: p.yaw };
  }
  if (ref.haz !== undefined && ref.haz >= 0) {
    const h = L.hazards[ref.haz], p = L.platforms[h.p], w = worldOf(p, 0, h.lz);
    const dims = h.type === 'laser' ? [p.sx + 0.6, 2.3, 0.5, 1.15] : h.type === 'hammer' ? [p.sx + 3.1, 6.2, 0.8, 3.1] : h.type === 'bar' ? [h.w, 2.35, 0.45, 2.22] : [h.w, h.y1, 0.55, h.y1 / 2];
    return { x: w.x, y: p.top + dims[3], z: w.z, sx: dims[0], sy: dims[1], sz: dims[2], yaw: p.yaw };
  }
  if (it.k === 'coins') return { x: it.x, y: it.y, z: it.z, sx: 0.8, sy: 0.8, sz: (ref.n || 3) * 1.3, yaw: (it.r || 0) * Math.PI / 12 };
  if (it.k === 'pu') return { x: it.x, y: it.y, z: it.z, sx: 0.95, sy: 0.95, sz: 0.95, yaw: 0 };
  return { x: it.x, y: it.y + 0.8, z: it.z, sx: 2.4, sy: 1.6, sz: 0.6, yaw: 0 };
}

export class EditorView {
  constructor(game) {
    this.g = game;
    this.cam = { target: new V3(), yaw: 0, pitch: 0.95, dist: 34 };
    this.focusTo = null;
    this.group = new THREE.Group();
    this.pickGroup = new THREE.Group();
    this.ray = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.plane = new THREE.Plane(new V3(0, 1, 0), 0);
    this.boxes = [];
    const unit = (this.unit = new THREE.BoxGeometry(1, 1, 1));
    const edges = (this.edges = new THREE.EdgesGeometry(unit));
    this.pickMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    // قاب انتخاب
    const selFill = new THREE.MeshBasicMaterial({ color: new THREE.Color('#3de1ff').multiplyScalar(1.4), transparent: true, opacity: 0.14, depthWrite: false });
    this.sel = new THREE.Mesh(unit, selFill);
    this.sel.add(new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: new THREE.Color('#3de1ff').multiplyScalar(3), depthTest: false, transparent: true })));
    this.sel.renderOrder = 10;
    this.sel.visible = false;
    this.group.add(this.sel);
    // قطعه‌های مشکل‌دار
    this.errFill = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff2a3d').multiplyScalar(2), transparent: true, opacity: 0.32, depthWrite: false });
    this.errEdge = new THREE.LineBasicMaterial({ color: new THREE.Color('#ff4d5e').multiplyScalar(3), transparent: true });
    this.errs = [];
    for (let k = 0; k < MAX_ERR; k++) {
      const m = new THREE.Mesh(unit, this.errFill);
      m.add(new THREE.LineSegments(edges, this.errEdge));
      m.visible = false;
      this.group.add(m);
      this.errs.push(m);
    }
    // خط ترتیب مسیر
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 320), 3));
    this.routeLine = new THREE.Line(lg, new THREE.LineDashedMaterial({ color: new THREE.Color('#ffd23d').multiplyScalar(2.2), dashSize: 0.7, gapSize: 0.45, transparent: true, opacity: 0.9 }));
    this.routeLine.frustumCulled = false;
    this.group.add(this.routeLine);
    // مسیر حرکت سکوی متحرک انتخابی
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    this.moveLine = new THREE.Line(mg, new THREE.LineBasicMaterial({ color: new THREE.Color('#3de1ff').multiplyScalar(2.5) }));
    this.moveLine.frustumCulled = false;
    this.moveLine.visible = false;
    this.group.add(this.moveLine);
    // شبکهٔ نیم‌متری در ارتفاع کار
    this.grid = new THREE.GridHelper(30, 60, 0x6fe8ff, 0x6fe8ff);
    this.grid.material.transparent = true;
    this.grid.material.opacity = 0.12;
    this.grid.material.depthWrite = false;
    this.group.add(this.grid);
  }

  attach() { this.g.scene.add(this.group); }
  detach() { this.g.scene.remove(this.group); }

  // ساخت دوبارهٔ جعبه‌های انتخاب و خط مسیر از روی مرحلهٔ تازه
  setLevel(doc, L) {
    this.doc = doc;
    this.L = L;
    this.boxes = doc.items.map((_, i) => itemBox(doc, L, i));
    const kids = this.pickGroup.children;
    while (kids.length > this.boxes.length) this.pickGroup.remove(kids[kids.length - 1]);
    while (kids.length < this.boxes.length) this.pickGroup.add(new THREE.Mesh(this.unit, this.pickMat));
    this.boxes.forEach((b, i) => { place(kids[i], b, 0.25); kids[i].userData.i = i; });
    this.pickGroup.updateMatrixWorld(true);
    const pos = this.routeLine.geometry.attributes.position;
    let n = 0;
    for (const i of L.editor.seq) {
      if (n >= 320) break;
      const ref = L.editor.itemRef[i];
      const b = this.boxes[i];
      const y = ref.plat !== undefined ? L.platforms[ref.plat].top + 0.25 : b.y;
      pos.setXYZ(n++, b.x, y, b.z);
    }
    pos.needsUpdate = true;
    this.routeLine.geometry.setDrawRange(0, n);
    this.routeLine.geometry.computeBoundingSphere();
    this.routeLine.computeLineDistances();
  }

  // قاب انتخاب؛ off = جابه‌جایی موقت هنگام کشیدن (پیش از ساخت دوباره)
  setSelection(i, off) {
    const b = i >= 0 ? this.boxes[i] : null;
    this.sel.visible = !!b;
    this.moveLine.visible = false;
    if (!b) return;
    place(this.sel, b, 0.16, off);
    const ref = this.L.editor.itemRef[i];
    const p = ref && ref.plat !== undefined ? this.L.platforms[ref.plat] : null;
    if (p && p.axis) {
      const pos = this.moveLine.geometry.attributes.position, ox = off ? off.x : 0, oz = off ? off.z : 0;
      pos.setXYZ(0, p.x + ox - p.axis.x * p.amp, p.top - p.axis.y * p.amp + 0.1, p.z + oz - p.axis.z * p.amp);
      pos.setXYZ(1, p.x + ox + p.axis.x * p.amp, p.top + p.axis.y * p.amp + 0.1, p.z + oz + p.axis.z * p.amp);
      pos.needsUpdate = true;
      this.moveLine.visible = true;
    }
  }
  setErrors(list) {
    this.errs.forEach((m, k) => {
      const b = list[k] !== undefined ? this.boxes[list[k]] : null;
      m.visible = !!b;
      if (b) place(m, b, 0.22);
    });
  }
  setGrid(x, y, z) {
    this.grid.position.set(Math.round(x), y + 0.03, Math.round(z));
  }

  // ---------- دوربین ----------
  frame(dt) {
    const c = this.cam;
    if (this.focusTo) {
      const k = 1 - Math.exp(-dt * 5);
      c.target.lerp(this.focusTo, k);
      if (c.target.distanceToSquared(this.focusTo) < 0.01) this.focusTo = null;
    }
    this.apply();
  }
  apply() {
    const c = this.cam, cam = this.g.camera, cp = Math.cos(c.pitch);
    cam.position.set(c.target.x - Math.sin(c.yaw) * cp * c.dist, c.target.y + Math.sin(c.pitch) * c.dist, c.target.z - Math.cos(c.yaw) * cp * c.dist);
    cam.lookAt(c.target);
    cam.updateMatrixWorld();
  }
  orbit(dYaw, dPitch) {
    this.cam.yaw += dYaw;
    this.cam.pitch = clamp(this.cam.pitch + dPitch, 0.12, 1.53);
    this.apply();
  }
  zoom(f) {
    this.cam.dist = clamp(this.cam.dist * f, 6, 170);
    this.apply();
  }
  // جابه‌جایی دوربین طوری که نقطهٔ «from» زیر انگشت به «to» برسد
  pan(from, to) {
    this.focusTo = null;
    this.cam.target.x += from.x - to.x;
    this.cam.target.z += from.z - to.z;
    this.apply();
  }
  focus(x, y, z) {
    this.focusTo = new V3(x, y, z);
  }

  // ---------- پرتو ----------
  setRay(cx, cy) {
    this.ndc.set((cx / innerWidth) * 2 - 1, -(cy / innerHeight) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.g.camera);
  }
  pick(cx, cy) {
    this.setRay(cx, cy);
    const hit = this.ray.intersectObjects(this.pickGroup.children, false)[0];
    return hit ? { i: hit.object.userData.i, point: hit.point.clone() } : null;
  }
  // برخورد با صفحهٔ افقی در ارتفاع y (یا null اگر خیلی دور / موازی)
  planeHit(cx, cy, y) {
    this.setRay(cx, cy);
    this.plane.constant = -y;
    const out = new V3();
    if (!this.ray.ray.intersectPlane(this.plane, out)) return null;
    if (out.distanceTo(this.g.camera.position) > 400) return null;
    return out;
  }
  // مختصات صفحه برای برچسب‌ها
  project(x, y, z, out) {
    const v = this._pv || (this._pv = new V3());
    v.set(x, y, z).project(this.g.camera);
    out.vis = v.z < 1 && v.z > -1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
    out.x = (v.x * 0.5 + 0.5) * innerWidth;
    out.y = (-v.y * 0.5 + 0.5) * innerHeight;
    return out;
  }
}

function place(obj, b, pad, off) {
  obj.position.set(b.x + (off ? off.x : 0), b.y + (off ? off.y || 0 : 0), b.z + (off ? off.z : 0));
  obj.rotation.set(b.pitch || 0, b.yaw, 0, 'YXZ');
  obj.scale.set(b.sx + pad, b.sy + pad, b.sz + pad);
}
