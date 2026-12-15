// Pooled GPU-point particles + pooled physical cubes (for poofs, confetti, money, block bits)
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { rand, pick } from '../core/util.js';
import { TEX, textTex } from './textures.js';

const MAXP = 6000, MAXC = 700;
export class Particles {
  constructor() {
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(MAXP * 3); this.col = new Float32Array(MAXP * 3); this.size = new Float32Array(MAXP); this.alpha = new Float32Array(MAXP);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1)); g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: TEX.glow() }, scale: { value: 400 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vC; varying float vA; uniform float scale; void main(){ vC=color; vA=alpha; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=min(size*scale/-mv.z, 256.0); gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'uniform sampler2D map; varying vec3 vC; varying float vA; void main(){ vec4 t=texture2D(map,gl_PointCoord); gl_FragColor=vec4(vC*t.rgb, t.a*vA); }',
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; G.scene.add(this.points);
    this.p = []; for (let i = 0; i < MAXP; i++) this.p.push({ life: 0 }); this.n = 0;
    // cubes
    this.cubes = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.1 }), MAXC);
    this.cubes.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAXC * 3), 3);
    this.cubes.frustumCulled = false; this.cubes.castShadow = false; G.scene.add(this.cubes); this.c = []; for (let i = 0; i < MAXC; i++) this.c.push({ life: 0 });
    this.cubes.count = 0; this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3();
    this.texts = [];
    this.applyQuality();
  }
  applyQuality() { this.cap = Math.min(MAXP, G.Q.particles); }
  reattach() { G.scene.add(this.points); G.scene.add(this.cubes); }
  emit(pos, n, o = {}) {
    const cols = (o.colors || [o.color ?? 0xffd36b]).map(c => new THREE.Color(c));
    n = Math.min(n, Math.ceil(this.cap / 4));
    for (let k = 0; k < n; k++) {
      let i = -1; for (let t = 0; t < this.cap; t++) { const j = (this.n + t) % this.cap; if (this.p[j].life <= 0) { i = j; break; } }
      if (i < 0) i = (this.n++) % this.cap; this.n = i + 1;
      const p = this.p[i], sp = o.speed ?? 6, sc = o.scale ?? 1;
      const th = Math.random() * Math.PI * 2, ph = o.up ? rand(0, 0.6) : Math.acos(rand(-1, 1));
      const r = o.shape === 'ring' ? sc * 1 : 0;
      p.x = pos.x + (o.spread ? rand(-o.spread, o.spread) : 0) + Math.cos(th) * r; p.y = pos.y + (o.spreadY ? rand(0, o.spreadY) : 0); p.z = pos.z + (o.spread ? rand(-o.spread, o.spread) : 0) + Math.sin(th) * r;
      const s = sp * rand(0.4, 1) * sc;
      if (o.up) { p.vx = Math.cos(th) * Math.sin(ph) * s; p.vy = Math.cos(ph) * s * 1.5; p.vz = Math.sin(th) * Math.sin(ph) * s; }
      else { p.vx = Math.sin(ph) * Math.cos(th) * s; p.vy = Math.cos(ph) * s; p.vz = Math.sin(ph) * Math.sin(th) * s; }
      if (o.vel) { p.vx += o.vel.x; p.vy += o.vel.y; p.vz += o.vel.z; }
      p.g = (o.gravity ?? 0) * sc; p.life = p.max = (o.life ?? 1.2) * rand(0.6, 1.2); p.size = (o.size ?? 0.6) * sc * rand(0.6, 1.3); p.drag = o.drag ?? 0.98;
      const c = pick(cols); p.r = c.r; p.gc = c.g; p.b = c.b;
    }
  }
  burst(pos, o = {}) { this.emit(pos, o.n ?? 60, o); }
  /** physical cubes: poof into cubes, confetti, money bills */
  cubesBurst(pos, n, o = {}) {
    const cols = (o.colors || [0x44dd66]).map(c => new THREE.Color(c));
    for (let k = 0; k < n; k++) {
      let c = this.c.find(x => x.life <= 0); if (!c) c = this.c[Math.floor(Math.random() * MAXC)];
      const sc = o.scale ?? 1, sp = (o.speed ?? 6) * sc;
      c.x = pos.x + rand(-0.5, 0.5) * sc * (o.spread ?? 1); c.y = pos.y + rand(0, 1) * sc * (o.spread ?? 1); c.z = pos.z + rand(-0.5, 0.5) * sc * (o.spread ?? 1);
      c.vx = rand(-1, 1) * sp; c.vy = rand(0.5, 1.5) * sp * (o.upMul ?? 1); c.vz = rand(-1, 1) * sp;
      if (o.fall) { c.vx *= 0.2; c.vz *= 0.2; c.vy = -rand(0, 2); }
      c.rx = rand(0, 6); c.ry = rand(0, 6); c.wr = rand(-6, 6); c.life = c.max = (o.life ?? 2.5) * rand(0.7, 1.2);
      c.sx = (o.size?.[0] ?? 0.25) * sc; c.sy = (o.size?.[1] ?? 0.25) * sc; c.sz = (o.size?.[2] ?? 0.25) * sc; c.g = (o.gravity ?? 14) * sc; c.drag = o.drag ?? 0.99; c.flutter = !!o.flutter; c.sc = sc;
      c.col = pick(cols); c.ground = o.ground ?? null;
    }
  }
  floatText(pos, text, color = '#ffd34a', size = 1) {
    const tex = textTex([text], { w: 512, h: 128, fg: color, font: 64, glow: '#000' });
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    const sc = size * (G.player?.scale || 1); sp.scale.set(4 * sc, 1 * sc, 1); sp.position.copy(pos); sp.renderOrder = 999; G.scene.add(sp);
    this.texts.push({ sp, life: 1.8, vy: 1.5 * sc });
  }
  update(dt) {
    let alive = 0; const P = this.pos, C = this.col, Z = this.size, A = this.alpha;
    for (let i = 0; i < this.cap; i++) {
      const p = this.p[i];
      if (p.life > 0) {
        p.life -= dt; p.vy -= p.g * dt; p.vx *= p.drag; p.vy *= p.drag; p.vz *= p.drag; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        P[i * 3] = p.x; P[i * 3 + 1] = p.y; P[i * 3 + 2] = p.z; C[i * 3] = p.r; C[i * 3 + 1] = p.gc; C[i * 3 + 2] = p.b;
        const f = Math.max(0, p.life / p.max); Z[i] = p.size * (0.5 + f * 0.5); A[i] = Math.min(1, f * 2); alive++;
      } else { A[i] = 0; Z[i] = 0; }
    }
    const g = this.points.geometry; g.setDrawRange(0, this.cap);
    g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = g.attributes.size.needsUpdate = g.attributes.alpha.needsUpdate = true;
    this.mat.uniforms.scale.value = G.renderer.domElement.height / 2 / Math.tan(G.camera.fov * Math.PI / 360) / 10;
    // cubes
    let k = 0; const m = this.m4, q = this.q, e = this.e, v = this.v, s = this.s, dim = G.dim;
    for (const c of this.c) {
      if (c.life <= 0) continue;
      c.life -= dt; c.vy -= c.g * dt * (c.flutter ? 0.12 : 1); c.vx *= c.drag; c.vz *= c.drag;
      if (c.flutter) { c.vx += Math.sin(G.time * 3 + c.rx) * dt * 3; c.vy = Math.max(c.vy, -3 * c.sc); }
      c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.rx += c.wr * dt; c.ry += c.wr * 0.7 * dt;
      const gh = c.ground ?? (dim ? dim.heightAt(c.x, c.z) : 0);
      if (c.y < gh + c.sy / 2) { c.y = gh + c.sy / 2; c.vy *= -0.35; c.vx *= 0.7; c.vz *= 0.7; c.wr *= 0.7; }
      const f = Math.min(1, c.life / 0.4);
      e.set(c.rx, c.ry, 0); q.setFromEuler(e); v.set(c.x, c.y, c.z); s.set(c.sx * f, c.sy * f, c.sz * f); m.compose(v, q, s);
      this.cubes.setMatrixAt(k, m); this.cubes.setColorAt(k, c.col); k++;
    }
    this.cubes.count = k; this.cubes.instanceMatrix.needsUpdate = true; if (this.cubes.instanceColor) this.cubes.instanceColor.needsUpdate = true;
    for (let i = this.texts.length - 1; i >= 0; i--) { const t = this.texts[i]; t.life -= dt; t.sp.position.y += t.vy * dt; t.sp.material.opacity = Math.min(1, t.life); if (t.life <= 0) { G.scene.remove(t.sp); t.sp.material.map.dispose(); t.sp.material.dispose(); this.texts.splice(i, 1); } }
  }
}
