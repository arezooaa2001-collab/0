// Renderer, lights with a two-step sun shadow, image-based ambient light, optional mirror pass for
// water and wet streets, quality levels and resolution scaling.
import * as THREE from '../vendor/three.js';
import { G, S, setG, Q, shared, patchChunks } from './globals.js';
import { Sky, bakeNoise } from './sky.js';
import { Post } from './post.js';
import { clamp, lerp, damp } from '../core/util.js';

export const LAYER = { MAIN: 0, DETAIL: 1, FX: 2 }; // the mirror pass sees MAIN only
const V = () => new THREE.Vector3();

export class Engine {
  constructor(canvas) {
    this.canvas = canvas; this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    const r = this.renderer; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.BasicShadowMap; r.info.autoReset = false; r.autoClear = true;
    this.camera = new THREE.PerspectiveCamera(62, 1, .12, 9000); this.camera.layers.enable(1); this.camera.layers.enable(2);
    this.scene = new THREE.Scene(); this.scene.fog = new THREE.Fog(0, 1, 2); this.time = 0; this.scale = 1; this.frustum = new THREE.Frustum(); this.pm = new THREE.Matrix4();
    this.focus = V(); this.fwd = V(); this.lights = []; this.flashes = []; this.shake = 0; this.env = null; this.envT = 0; this.reflectY = null; this.grade = {}; this.lost = false;
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; this.onLost?.(); });
  }
  init(level) {
    Q.level = level; const r = this.renderer; patchChunks(); this.noise ??= bakeNoise(r); this.post ??= new Post(r); this.sky = new Sky(this); this.scene.add(this.sky.dome);
    this.sun = []; const sm = [1024, 1024, 2048, 3072][level], rad = [30, 26, 30, 32][level], n = level === 0 ? 1 : 2;
    for (let i = 0; i < n; i++) { const l = new THREE.DirectionalLight(0xffffff, 1), s = l.shadow; l.castShadow = true; s.mapSize.set(i ? Math.min(2048, sm) : sm, i ? Math.min(2048, sm) : sm); const R = i ? 150 : rad; Object.assign(s.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 620 }); s.bias = i ? -.0011 : -.0005; s.normalBias = i ? .35 : .045; s.radius = [1, 1, 1.5, 1.9][level]; s.camera.updateProjectionMatrix(); s.autoUpdate = false; l.userData.R = R; this.scene.add(l, l.target); this.sun.push(l); }
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1); this.scene.add(this.hemi);
    const pn = [1, 2, 4, 6][level]; this.pts = Array.from({ length: pn }, () => { const p = new THREE.PointLight(0xffffff, 0, 30, 1.6); this.scene.add(p); return p; });
    this.pmrem ??= new THREE.PMREMGenerator(r); this.envScene = new THREE.Scene(); this.envDome = new THREE.Mesh(this.sky.dome.geometry, this.sky.mat); this.envDome.scale.setScalar(5); this.envDome.frustumCulled = false; this.envScene.add(this.envDome);
    this.mirror = null; this.resize(true);
  }
  // make shaders ready without a freeze; a material that is thrown away in the meantime is forgotten
  async compile(what, scene = null) { const R = this.renderer, L = R.compile(what, this.camera, scene); for (let i = 0; i < 700 && L.size; i++) { for (const m of L) { const p = R.properties.get(m).currentProgram; if (!p || p.isReady()) L.delete(m); } if (L.size) await new Promise(r => setTimeout(r, 12)); } }
  setScale(s) { if (Math.abs(s - this.scale) < .01) return; this.scale = s; this.resize(true); }
  resize(force) {
    const c = this.canvas, cw = c.clientWidth || innerWidth, ch = c.clientHeight || innerHeight, cap = [1.1, 1.35, 1.6, 2][Q.level], pr = Math.min(devicePixelRatio || 1, cap) * this.scale; let w = Math.max(160, Math.round(cw * pr)), h = Math.max(120, Math.round(ch * pr));
    const mx = [900, 1300, 2100, 3000][Q.level], k = Math.min(1, mx / Math.max(w, h)); w = Math.round(w * k); h = Math.round(h * k); if (!force && w === this.w && h === this.h) return; this.w = w; this.h = h; this.renderer.setPixelRatio(1); this.renderer.setSize(w, h, false); this.post.size(w, h); this.camera.aspect = cw / ch; this.camera.updateProjectionMatrix();
    this.mirror?.dispose(); this.mirror = Q.level >= 2 ? new THREE.WebGLRenderTarget(w >> 1, h >> 1, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }) : null; shared.tMir.value = this.mirror?.texture ?? null;
  }
  // short lived lights: explosions, spells, torches (torches re-add themselves every frame)
  light(pos, color, power, range, ttl = 0) { this.flashes.push({ p: pos.clone(), c: new THREE.Color(color), w: power, r: range, t: ttl, T: ttl }); }
  bakeEnv() {
    const s = this.sky, d = s.uni.uDisk.value, o = d.clone(), st = s.uni.uSteps.value; d.set(0, 0, 0, 1); s.uni.uSteps.value = 5; const au = G[S.cam * 4 + 3]; G[S.cam * 4 + 3] = 0;
    const rt = this.pmrem.fromScene(this.envScene, 0, .1, 50, { size: Q.level < 2 ? 64 : 128 }); d.copy(o); s.uni.uSteps.value = st; G[S.cam * 4 + 3] = au; this.envRT?.dispose(); this.envRT = rt; this.scene.environment = rt.texture; this.scene.environmentIntensity = 1; this.envT = 0; s.changed = false; this.renderer.setRenderTarget(null);
  }
  update(dt) {
    this.time += dt; const c = this.camera, s = this.sky; setG('time', this.time); s.update(dt, c); this.envT += dt; if (!this.envRT || (s.changed && this.envT > (this.fastEnv ? .5 : 2.5))) this.bakeEnv();
    c.updateMatrixWorld(); this.pm.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.pm); c.getWorldDirection(this.fwd);
    // sun boxes follow the view, snapped to their own texels so edges do not crawl
    const L = s.lightDir, dir = this._d ??= V(); dir.copy(L); if (dir.y < .12) { dir.y = .12; dir.normalize(); }
    this.frame = (this.frame ?? 0) + 1; const up = Math.abs(dir.y) > .99 ? this._ux ??= new THREE.Vector3(1, 0, 0) : this._uy ??= new THREE.Vector3(0, 1, 0);
    this.sun.forEach((l, i) => {
      if (i && this.frame % 3 && !this.shadowNow) return; const R = l.userData.R, tx = 2 * R / l.shadow.mapSize.x, f = this._f ??= V(), a = this._a ??= V(), b = this._b ??= V();
      f.copy(this.focus); if (i === 0) { f.copy(c.position).lerp(this.focus, .6); a.copy(this.fwd).setY(0).normalize(); f.addScaledVector(a, R * .5); } else { a.copy(this.fwd).setY(0).normalize(); f.addScaledVector(a, R * .55); }
      a.crossVectors(up, dir).normalize(); b.crossVectors(dir, a); const u = Math.round(f.dot(a) / tx) * tx, v = Math.round(f.dot(b) / tx) * tx, w = f.dot(dir); f.set(0, 0, 0).addScaledVector(a, u).addScaledVector(b, v).addScaledVector(dir, w);
      l.target.position.copy(f); l.position.copy(f).addScaledVector(dir, 300); l.up.copy(up); l.shadow.camera.up.copy(up); l.target.updateMatrixWorld(); l.updateMatrixWorld(); l.shadow.needsUpdate = true;
    }); this.shadowNow = false;
    this.sun[0].color.copy(s.sunCol); this.sun[0].intensity = 1; if (this.sun[1]) { this.sun[1].intensity = 0; }
    const lowEnv = false; this.hemi.color.copy(s.amb); this.hemi.groundColor.copy(s.gnd); this.hemi.intensity = .13 * Math.PI; this.scene.environmentIntensity = .84;
    const F = this.flashes; for (let i = F.length - 1; i >= 0; i--) { const f = F[i]; if (f.T > 0) { f.t -= dt; if (f.t <= 0) { F.splice(i, 1); continue; } } f.k = f.T > 0 ? (f.t / f.T) ** 1.6 : 1; f.s = f.w * f.k * f.r / (8 + f.p.distanceTo(this.focus)); }
    F.sort((a, b) => b.s - a.s); this.pts.forEach((p, i) => { const f = F[i]; if (f) { p.position.copy(f.p); p.color.copy(f.c); p.intensity = f.w * f.k; p.distance = f.r; } else p.intensity = 0; }); for (let i = F.length - 1; i >= 0; i--) if (!(F[i].T > 0)) F.splice(i, 1);
    const g = this.grade, u = this.post.u; u.uT.value = this.time; u.uExp.value = s.exposure * (g.exp ?? 1); u.uSat.value = g.sat ?? 1.14; u.uCon.value = g.con ?? 1.12; u.uTemp.value = g.temp ?? 0; u.uTintG.value = g.tint ?? 0; u.uVig.value = g.vig ?? .3; u.uBloom.value = g.bloom ?? .07; u.uAo.value = Q.level >= 2 ? (g.ao ?? .8) : 0; if (g.lift) u.uLift.value.set(...g.lift); else u.uLift.value.set(0, 0, 0); if (g.gain) u.uGain.value.set(...g.gain); else u.uGain.value.set(1, 1, 1);
  }
  renderMirror() {
    const y = this.reflectY; if (this.mirror == null || y == null || this.camera.position.y < y + .05) { G[S.extra * 4] = 0; return; } const c = this.camera, m = this.mcam ??= new THREE.PerspectiveCamera(); m.fov = c.fov; m.aspect = c.aspect; m.near = c.near; m.far = c.far; m.layers.set(0);
    const p = this._mp ??= V(), t = this._mt ??= V(); p.copy(c.position); p.y = 2 * y - p.y; t.copy(this.fwd); t.y = -t.y; m.position.copy(p); const upv = this._mu ??= V(); upv.set(0, 1, 0).applyQuaternion(c.quaternion); upv.y = -upv.y; upv.negate(); m.up.copy(upv); m.lookAt(t.add(p)); m.updateMatrixWorld(); m.projectionMatrix.copy(c.projectionMatrix); m.matrixWorldInverse.copy(m.matrixWorld).invert();
    // slant the near plane onto the water so nothing below it is drawn
    const pl = this._pl ??= new THREE.Plane(), cv = this._cv ??= new THREE.Vector4(), q = this._q ??= new THREE.Vector4(); pl.set(this._n ??= new THREE.Vector3(0, 1, 0), -y + .02); pl.normal.set(0, 1, 0); pl.constant = -y + .06; pl.applyMatrix4(m.matrixWorldInverse); cv.set(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant); const P = m.projectionMatrix, e = P.elements; q.x = (Math.sign(cv.x) + e[8]) / e[0]; q.y = (Math.sign(cv.y) + e[9]) / e[5]; q.z = -1; q.w = (1 + e[10]) / e[14]; cv.multiplyScalar(2 / cv.dot(q)); e[2] = cv.x; e[6] = cv.y; e[10] = cv.z + 1; e[14] = cv.w; m.projectionMatrixInverse.copy(P).invert();
    const mm = shared.uMir.value; mm.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse); G[S.extra * 4] = 1; G[S.extra * 4 + 1] = y;
    const r = this.renderer; r.setRenderTarget(this.mirror); r.clear(); this.onMirror?.(true); const w = shared.tMir.value; shared.tMir.value = null; r.render(this.scene, m); shared.tMir.value = w; this.onMirror?.(false); r.setRenderTarget(null);
  }
  render(target = null) {
    if (this.lost) return; const r = this.renderer; r.info.reset(); const need = this.sun.some(l => l.shadow.needsUpdate); r.shadowMap.needsUpdate = need; r.shadowMap.autoUpdate = true;
    this.renderMirror(); r.setRenderTarget(this.post.main); r.clear(); r.render(this.scene, this.camera); const s = this.sky; this.post.run(this.camera, s.lightDir, (s.night > .5 ? .25 : 1) * (1 - s.cur.storm * .8) * (this.grade.shaft ?? 1), target);
  }
  // project a world point to CSS pixels; z<0 means behind the camera
  project(p, out = {}) { const v = this._pv ??= V(); v.copy(p).applyMatrix4(this.camera.matrixWorldInverse); const z = -v.z; v.applyMatrix4(this.camera.projectionMatrix); const c = this.canvas; out.x = (v.x * .5 + .5) * c.clientWidth; out.y = (.5 - v.y * .5) * c.clientHeight; out.z = z; return out; }
}
