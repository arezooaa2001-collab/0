// Effects: one sorted particle draw, camera-facing ribbons (lightning, beams, ropes), glowing shells
// (shockwaves, shields) and tumbling debris, with ready-made explosions, splashes and fires on top.
import * as THREE from '../vendor/three.js';
import { shared, Q, glslHead } from './globals.js';
import { TAU, clamp, lerp } from '../core/util.js';

const rnd = Math.random, r1 = () => rnd() * 2 - 1, V3 = THREE.Vector3;
export const CELL = { glow: 0, smoke: 1, smoke2: 2, fire: 3, fire2: 4, spark: 5, splash: 6, dust: 7, flake: 8, petal: 9, chip: 10, ring: 11, star: 12, bubble: 13, drop: 14, mist: 15 };

function atlas(renderer) {
  const N = Q.level === 0 ? 512 : 1024, rt = new THREE.WebGLRenderTarget(N, N, { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false });
  const m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: /* glsl */`varying vec2 u;
    float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i + vec2(1,0)), f.x), mix(h(i + vec2(0,1)), h(i + 1.), f.x), f.y); }
    float fb(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 6; i++) { s += a * n(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; a *= .5; } return s; }
    vec2 cellD(vec2 p){ vec2 i = floor(p); float d = 9., id = 0.; for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { vec2 c = i + vec2(float(x), float(y)); vec2 o = c + vec2(h(c), h(c + 9.1)); float q = distance(p, o); if (q < d) { d = q; id = h(c + 4.7); } } return vec2(d, id); }
    float puff(vec2 p, float s, float sharp){ float r = length(p); vec2 q = p * 1.6 + s; float f = fb(q * 1.5 + fb(q * 2.2) * 1.4); float e = 1. - r * 1.12 + (f - .5) * 1.25 * smoothstep(.1, .8, r); return smoothstep(.0, sharp, e) * smoothstep(1., .82, r); }
    float shape(vec2 p, int c){ float r = length(p), a = atan(p.y, p.x);
      if (c == 0) return pow(max(0., 1. - r), 2.2);
      if (c == 1) return puff(p, 3.7, .62); if (c == 2) return puff(p, 17.3, .5);
      if (c == 3 || c == 4) { float s = c == 3 ? 5.1 : 29.7; vec2 q = p * 2.1 + s; q += (fb(q * 1.3) - .5) * 2.2; float f = 1. - abs(fb(q * 1.4) * 2. - 1.); float e = 1. - r * 1.15 + (f - .62) * 1.5 * smoothstep(0., .7, r); return smoothstep(0., .55, e) * smoothstep(1., .8, r) * (.55 + .45 * f); }
      if (c == 5) { float w = smoothstep(.34, 0., abs(p.x)); return w * w * smoothstep(1., .2, abs(p.y)); }
      if (c == 6) { vec2 d = cellD(p * 4.2 + 7.); float sp = smoothstep(.42 * d.y + .06, .0, d.x) ; float str = smoothstep(.55, .9, fb(vec2(a * 2.6, r * 1.6) + 4.)); return clamp((sp * 1.4 + str * .8) * smoothstep(1., .35, r) , 0., 1.); }
      if (c == 7) { float f = fb(p * 5. + 2.); return smoothstep(.40, .75, f + (1. - r) * .42 - .12) * smoothstep(1., .5, r); }
      if (c == 8) { return smoothstep(1., .25, r) * (.8 + .2 * cos(a * 6.)); }
      if (c == 9) { vec2 q = p; q.y += .15; float w = .62 * sqrt(max(0., 1. - q.y * q.y)) * (1. - .35 * q.y); float e = smoothstep(.06, -.02, abs(q.x) - w); return e * smoothstep(0., .1, length(p - vec2(0., .95)) - .16); }
      if (c == 10) { float k = cos(floor(.5 + a / 1.2566) * 1.2566 - a) * r; return smoothstep(.74, .68, k + .12 * n(p * 3.)); }
      if (c == 11) { return smoothstep(.10, .0, abs(r - .84)) + .25 * smoothstep(.45, 0., abs(r - .7)) * step(r, .84); }
      if (c == 12) { float s = pow(max(0., 1. - abs(p.x)), 14.) * pow(max(0., 1. - abs(p.y)), 1.5) + pow(max(0., 1. - abs(p.y)), 14.) * pow(max(0., 1. - abs(p.x)), 1.5); return clamp(s + pow(max(0., 1. - r), 5.), 0., 1.); }
      if (c == 13) { return smoothstep(.95, .88, r) * (smoothstep(.55, .92, r) * .75 + .06) + smoothstep(.2, .05, distance(p, vec2(-.35, .4))); }
      if (c == 14) { return smoothstep(.55, .3, length(p * vec2(1., .8))); }
      float f = fb(p * 1.7 + 9.); return smoothstep(1., .0, r) * (.35 + .9 * f) * .8; }
    void main(){ vec2 g = u * 4.; ivec2 ci = ivec2(floor(g)); int c = ci.x + ci.y * 4; vec2 p = (fract(g) * 2. - 1.) * 1.04; float a = shape(p, c); float e = .02; vec2 d = vec2(shape(p - vec2(e, 0.), c) - shape(p + vec2(e, 0.), c), shape(p - vec2(0., e), c) - shape(p + vec2(0., e), c)) * 2.2; d += p * .55; d /= max(1., length(d) * 1.05); if (max(abs(p.x), abs(p.y)) > .995) a = 0.; gl_FragColor = vec4(d * .5 + .5, a, a); }` });
  const s = new THREE.Scene(); s.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m)); renderer.setRenderTarget(rt); renderer.render(s, new THREE.Camera()); renderer.setRenderTarget(null); m.dispose(); return rt;
}

const W = 30; // floats per particle
export class Fx {
  constructor(engine) {
    this.e = engine; this.group = new THREE.Group(); this.cap = [700, 1500, 3000, 4500][Q.level]; this.k = [.45, .7, 1, 1.3][Q.level]; this.D = new Float32Array(this.cap * W); this.live = new Uint8Array(this.cap); this.n = 0; this.head = 0; this.trauma = 0; this.wind = new V3(); this.later = []; this.emit = []; this.snd = () => {}; this.ground = () => -1e3; this.atl = atlas(engine.renderer);
    const g = this.geo = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 1, 3, 2]);
    const at = (n, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; }; this.A = at('iA', 4); this.B = at('iB', 4); this.C = at('iC', 4); this.V = at('iV', 3); g.instanceCount = 0; this.keys = new Float64Array(this.cap);
    this.amb = { value: new THREE.Color(.5, .5, .5) };
    const m = this.mat = new THREE.ShaderMaterial({ uniforms: { ...shared, tP: { value: this.atl.texture }, uAmb: this.amb }, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: glslHead(true) + /* glsl */`
      attribute vec4 iA, iB, iC; attribute vec3 iV; varying vec2 vU; varying vec4 vC; varying vec4 vK; varying vec3 vW; varying vec2 vR;
      void main(){ vec3 rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); vec3 p; float c = cos(iC.y), s = sin(iC.y); vR = vec2(c, s);
        if (iC.w > 0.) { float l = length(iV); vec3 ax = l > .001 ? iV / l : vec3(0., 1., 0.); vec3 sd = normalize(cross(ax, cameraPosition - iA.xyz) + 1e-5); p = iA.xyz + sd * position.x * iA.w + ax * position.y * max(iC.w * l, iA.w); }
        else { vec2 q = mat2(c, s, -s, c) * position.xy; p = iA.xyz + (rt * q.x + up * q.y) * iA.w; }
        float cell = floor(iC.x + .5); vU = (vec2(mod(cell, 4.), floor(cell / 4.)) + position.xy * .5 + .5) * .25; vC = iB; vK = vec4(iC.z, iA.w, iA.y, 0.); vW = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`, fragmentShader: glslHead() + /* glsl */`
      uniform sampler2D tP; uniform vec3 uAmb; varying vec2 vU; varying vec4 vC; varying vec4 vK; varying vec3 vW; varying vec2 vR;
      void main(){ vec4 t = texture2D(tP, vU); float a = t.a * vC.a; if (a < .003) discard; vec2 tuv = terrUV(vW.xz); if (abs(tuv.x - .5) < .499 && abs(tuv.y - .5) < .499) { float gh = texture2D(tI, tuv).a; a *= mix(1., smoothstep(-.02, .45 * vK.y + .08, vW.y - gh), step(vK.x, .97)); }
        a *= smoothstep(.15, .9 + vK.y * .35, distance(vW, cameraPosition)); vec2 nn = t.rg * 2. - 1.; nn = mat2(vR.x, vR.y, -vR.y, vR.x) * nn; vec3 N = vec3(nn, sqrt(max(0., 1. - dot(nn, nn)))); vec3 L = (viewMatrix * vec4(uSun, 0.)).xyz; float nl = dot(N, L); vec3 lit = uAmb * (.75 + .35 * nn.y) + uG[2].rgb * .3183 * worldSun(vW) * (max(nl * .7 + .3, 0.) + pow(max(-L.z, 0.), 3.) * .6 * (1. - t.a * .6));
        vec3 col = vC.rgb * mix(lit + uG[14].rgb * .4, vec3(1.), vK.x); vec4 fg = fogOf(vW, cameraPosition); float al = a * (1. - vK.x); gl_FragColor = vec4(col * a * (1. - fg.a) + fg.rgb * fg.a * al, al); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 12; this.mesh.layers.set(2); this.group.add(this.mesh);
    // ribbons
    this.rc = 6000; const rg = this.rg = new THREE.BufferGeometry(); this.rp = new THREE.BufferAttribute(new Float32Array(this.rc * 3), 3); this.rcol = new THREE.BufferAttribute(new Float32Array(this.rc * 4), 4); this.ru = new THREE.BufferAttribute(new Float32Array(this.rc), 1); for (const a of [this.rp, this.rcol, this.ru]) a.setUsage(THREE.DynamicDrawUsage); rg.setAttribute('position', this.rp); rg.setAttribute('aC', this.rcol); rg.setAttribute('aU', this.ru); this.ri = new THREE.BufferAttribute(new Uint16Array(this.rc * 3), 1); this.ri.setUsage(THREE.DynamicDrawUsage); rg.setIndex(this.ri); rg.setDrawRange(0, 0);
    this.rib = new THREE.Mesh(rg, new THREE.ShaderMaterial({ uniforms: { ...shared }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: 'attribute vec4 aC; attribute float aU; varying vec4 vC; varying float vU; varying vec3 vW; void main(){ vC = aC; vU = aU; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }', fragmentShader: glslHead() + 'varying vec4 vC; varying float vU; varying vec3 vW; void main(){ float e = 1. - abs(vU); vec4 f = fogOf(vW, cameraPosition); if (vC.a > 0.) { float k = smoothstep(0., .35, e); gl_FragColor = vec4(mix(vC.rgb * (uG[2].rgb * .2 + .3), f.rgb, f.a) * k, k) * vC.a; } else { float c = smoothstep(.55, 1., e), g = e * e; gl_FragColor = vec4((vC.rgb * g + vec3(2.) * c * length(vC.rgb) * .4) * -vC.a * (1. - f.a * .8), 0.); } }' })); this.rib.frustumCulled = false; this.rib.renderOrder = 13; this.rib.layers.set(2); this.group.add(this.rib); this.rs = [];
    // shells
    const sg = new THREE.InstancedBufferGeometry().copy(new THREE.IcosahedronGeometry(1, 4)); this.sc = 28; this.sA = new THREE.InstancedBufferAttribute(new Float32Array(this.sc * 4), 4); this.sB = new THREE.InstancedBufferAttribute(new Float32Array(this.sc * 4), 4); this.sC = new THREE.InstancedBufferAttribute(new Float32Array(this.sc * 2), 2); for (const [k, a] of [['iA', this.sA], ['iB', this.sB], ['iC', this.sC]]) { a.setUsage(THREE.DynamicDrawUsage); sg.setAttribute(k, a); } sg.instanceCount = 0;
    this.sh = new THREE.Mesh(sg, new THREE.ShaderMaterial({ uniforms: { ...shared }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: 'attribute vec4 iA, iB; attribute vec2 iC; varying vec3 vN, vW; varying vec4 vC; varying float vM; void main(){ vN = normalize(position); vW = iA.xyz + position * iA.w * vec3(1., iC.y, 1.); vC = iB; vM = iC.x; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }', fragmentShader: glslHead() + /* glsl */`varying vec3 vN, vW; varying vec4 vC; varying float vM; void main(){ vec3 V = normalize(cameraPosition - vW); float nv = abs(dot(normalize(vN), V)), f = pow(1. - nv, 2.6); vec4 fg = fogOf(vW, cameraPosition); float a; vec2 q = vec2(atan(vN.z, vN.x) * .9549, vN.y * 2.); float n1 = texture2D(tCl, q * .5 + uTime * .03).r, n2 = texture2D(tCl, q * 1.1 - uTime * .05).b;
        if (vM < .5) { a = f * (.6 + .8 * n1); gl_FragColor = vec4(vC.rgb * a * vC.a * (1. - fg.a), 0.); }
        else if (vM < 1.5) { vec2 g = texture2D(tCl, q * 1.9).gr; float hx = smoothstep(.10, .02, abs(g.x - .42)); a = (f * .9 + hx * .28 * (.3 + f) + .05) * vC.a; float gr = texture2D(tI, terrUV(vW.xz)).a; a += vC.a * .8 * exp(-abs(vW.y - gr) * 5.); gl_FragColor = vec4(vC.rgb * a, 0.); }
        else if (vM < 2.5) { a = smoothstep(.0, .5, nv) ; float h = smoothstep(.3, .75, n1 * .6 + n2 * .5); vec3 c = mix(vC.rgb * .5, vC.rgb + .8, h); gl_FragColor = vec4(c * a * vC.a, a * vC.a * .85); }
        else { gl_FragColor = vec4(vec3(0.), step(.0, nv)); } }` })); this.sh.frustumCulled = false; this.sh.renderOrder = 11; this.sh.layers.set(2); this.group.add(this.sh); this.ss = [];
    // debris
    this.dc = [40, 90, 180, 260][Q.level]; const dg = new THREE.DodecahedronGeometry(.5, 0), dp = dg.attributes.position; for (let i = 0; i < dp.count; i++) { const k = .8 + .35 * Math.sin(dp.getX(i) * 9 + dp.getY(i) * 7 + dp.getZ(i) * 5); dp.setXYZ(i, dp.getX(i) * k * 1.2, dp.getY(i) * k * .8, dp.getZ(i) * k); } dg.computeVertexNormals(); this.dm = new THREE.InstancedMesh(dg, new THREE.MeshStandardMaterial({ roughness: .9 }), this.dc); this.dm.castShadow = Q.level > 0; this.dm.receiveShadow = true; this.dm.count = 0; this.dm.frustumCulled = false; this.dm.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.dm.layers.set(1); this.dm.setColorAt(0, new THREE.Color(1, 1, 1)); this.group.add(this.dm); this.ds = [];
    this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.v = new V3(); this.v2 = new V3(); this.v3 = new V3(); this.eu = new THREE.Euler();
  }
  // one particle; every field is optional except the position
  p(o) {
    let i = this.head, t = 0; while (this.live[i] && t++ < 24) i = (i + 1) % this.cap; this.head = (i + 1) % this.cap; this.live[i] = 1; const D = this.D, k = i * W, c0 = o.c ?? [1, 1, 1, 1], c1 = o.c1 ?? c0, s = o.s ?? .3;
    D[k] = o.x; D[k + 1] = o.y; D[k + 2] = o.z; D[k + 3] = o.vx ?? 0; D[k + 4] = o.vy ?? 0; D[k + 5] = o.vz ?? 0; D[k + 6] = -(o.delay ?? 0); D[k + 7] = o.life ?? 1; D[k + 8] = s; D[k + 9] = o.s1 ?? s; D[k + 10] = c0[0]; D[k + 11] = c0[1]; D[k + 12] = c0[2]; D[k + 13] = c0[3] ?? 1; D[k + 14] = c1[0]; D[k + 15] = c1[1]; D[k + 16] = c1[2]; D[k + 17] = c1[3] ?? 0; D[k + 18] = o.em ?? 0; D[k + 19] = o.em1 ?? o.em ?? 0; D[k + 20] = o.cell ?? 0; D[k + 21] = o.rot ?? rnd() * TAU; D[k + 22] = o.rv ?? 0; D[k + 23] = o.drag ?? 0; D[k + 24] = o.g ?? 0; D[k + 25] = o.st ?? 0; D[k + 26] = o.wind ?? 0; D[k + 27] = o.fin ?? .08; D[k + 28] = o.bounce ?? 0; D[k + 29] = o.grow ?? .5;
  }
  after(t, fn) { this.later.push([t, fn]); }
  // continuous emitter: fn(dt, age) returns false to stop
  loop(ttl, fn) { const o = { t: 0, ttl, fn, stop: () => { o.dead = true; } }; this.emit.push(o); return o; }
  num(n) { const x = n * this.k; return Math.floor(x) + (rnd() < x % 1 ? 1 : 0); }
  update(dt, cam) {
    for (let i = this.later.length - 1; i >= 0; i--) { const l = this.later[i]; l[0] -= dt; if (l[0] <= 0) { this.later.splice(i, 1); l[1](); } }
    for (let i = this.emit.length - 1; i >= 0; i--) { const e = this.emit[i]; e.t += dt; if (e.dead || (e.ttl && e.t > e.ttl) || e.fn(dt, e.t) === false) this.emit.splice(i, 1); }
    const { D, live, cap, keys } = this, w = this.wind, cx = cam.x, cy = cam.y, cz = cam.z; let n = 0;
    for (let i = 0; i < cap; i++) {
      if (!live[i]) continue; const k = i * W; const age = D[k + 6] += dt; if (age < 0) continue; if (age >= D[k + 7]) { live[i] = 0; continue; }
      const dr = D[k + 23], wd = D[k + 26]; if (dr) { const f = Math.exp(-dr * dt); D[k + 3] = w.x * wd + (D[k + 3] - w.x * wd) * f; D[k + 4] *= f; D[k + 5] = w.z * wd + (D[k + 5] - w.z * wd) * f; } D[k + 4] -= D[k + 24] * dt; D[k] += D[k + 3] * dt; D[k + 1] += D[k + 4] * dt; D[k + 2] += D[k + 5] * dt; D[k + 21] += D[k + 22] * dt;
      if (D[k + 28]) { const g = this.ground(D[k], D[k + 2]); if (D[k + 1] < g) { D[k + 1] = g; D[k + 4] = Math.abs(D[k + 4]) * D[k + 28] * .5; D[k + 3] *= .6; D[k + 5] *= .6; } }
      const d = (D[k] - cx) ** 2 + (D[k + 1] - cy) ** 2 + (D[k + 2] - cz) ** 2; if (d < 260000) keys[n++] = -Math.floor(Math.min(d, 260000) * 100) * 8192 + (i - 0);
    }
    const sub = keys.subarray(0, n); if (Q.level > 0) sub.sort(); const a = this.A.array, b = this.B.array, c = this.C.array, v = this.V.array;
    for (let j = 0; j < n; j++) {
      const i = ((sub[j] % 8192) + 8192) % 8192, k = i * W, t = D[k + 6] / D[k + 7], g = Math.pow(t, D[k + 29]), s = D[k + 8] + (D[k + 9] - D[k + 8]) * g, fi = Math.min(1, t / D[k + 27]); a[j * 4] = D[k]; a[j * 4 + 1] = D[k + 1]; a[j * 4 + 2] = D[k + 2]; a[j * 4 + 3] = s;
      for (let q = 0; q < 4; q++) b[j * 4 + q] = D[k + 10 + q] + (D[k + 14 + q] - D[k + 10 + q]) * t; b[j * 4 + 3] *= fi; c[j * 4] = D[k + 20]; c[j * 4 + 1] = D[k + 21]; c[j * 4 + 2] = D[k + 18] + (D[k + 19] - D[k + 18]) * Math.min(1, t * 1.6); c[j * 4 + 3] = D[k + 25]; v[j * 3] = D[k + 3]; v[j * 3 + 1] = D[k + 4]; v[j * 3 + 2] = D[k + 5];
    }
    this.n = n; this.geo.instanceCount = n; for (const [x, z] of [[this.A, 4], [this.B, 4], [this.C, 4], [this.V, 3]]) { x.clearUpdateRanges(); x.addUpdateRange(0, n * z); x.needsUpdate = true; } this.mesh.visible = n > 0; this.amb.value.copy(this.e.sky.amb).lerp(this.e.sky.gnd, .35);
    this.ribbons(dt, cam); this.shells(dt); this.debris(dt); this.trauma = Math.max(0, this.trauma - dt * 1.1);
  }
  // ribbon: {pts:[Vector3…], w, c:[r,g,b], ttl, add:true, taper}
  ribbon(o) { o.t = 0; this.rs.push(o); return o; }
  ribbons(dt, cam) {
    const P = this.rp.array, C = this.rcol.array, U = this.ru.array, X = this.ri.array; let nv = 0, ni = 0; const a = this.v, b = this.v2, c = this.v3;
    for (let i = this.rs.length - 1; i >= 0; i--) {
      const r = this.rs[i]; r.t += dt; if (r.dead || (r.ttl && r.t > r.ttl)) { this.rs.splice(i, 1); continue; } r.up?.(r, dt); const n = r.pts.length; if (n < 2 || nv + n * 2 > this.rc) continue; const f = r.ttl ? 1 - r.t / r.ttl : 1, fl = r.flick ? (rnd() < .3 ? .25 : 1) : 1, k = (r.add === false ? 1 : -1) * (r.add === false ? Math.min(1, f * 3) : Math.pow(f, .6) * fl) * (r.a ?? 1), base = nv;
      for (let j = 0; j < n; j++) { const p = r.pts[j], q0 = r.pts[Math.max(0, j - 1)], q1 = r.pts[Math.min(n - 1, j + 1)]; a.subVectors(q1, q0); b.set(cam.x - p.x, cam.y - p.y, cam.z - p.z); const dist = b.length(); c.crossVectors(a, b).normalize().multiplyScalar(Math.max(r.w * (r.taper ? 1 - j / (n - 1) * r.taper : 1), r.add === false ? 0 : dist * .0011)); for (let s = -1; s < 2; s += 2) { P[nv * 3] = p.x + c.x * s; P[nv * 3 + 1] = p.y + c.y * s; P[nv * 3 + 2] = p.z + c.z * s; C[nv * 4] = r.c[0]; C[nv * 4 + 1] = r.c[1]; C[nv * 4 + 2] = r.c[2]; C[nv * 4 + 3] = k * (r.fade ? 1 - j / (n - 1) : 1); U[nv] = s; nv++; } if (j) { const q = base + j * 2; X[ni++] = q - 2; X[ni++] = q - 1; X[ni++] = q; X[ni++] = q - 1; X[ni++] = q + 1; X[ni++] = q; } }
    }
    this.rg.setDrawRange(0, ni); this.rib.visible = ni > 0; if (ni) { this.rp.needsUpdate = this.rcol.needsUpdate = this.ru.needsUpdate = this.ri.needsUpdate = true; }
  }
  // glowing sphere: mode 0 shock front, 1 shield, 2 plasma, 3 black
  shell(o) { o.t = 0; o.r0 ??= .1; this.ss.push(o); if (this.ss.length > this.sc) this.ss.shift(); return o; }
  shells(dt) {
    let n = 0; for (let i = this.ss.length - 1; i >= 0; i--) { const s = this.ss[i]; s.t += dt; if (s.dead || (s.ttl && s.t > s.ttl)) { this.ss.splice(i, 1); continue; } s.up?.(s, dt); const t = s.ttl ? s.t / s.ttl : 1, r = s.ttl ? s.r0 + (s.r - s.r0) * (1 - (1 - t) ** 2.4) : s.r, a = (s.a ?? 1) * (s.ttl ? (1 - t) ** 1.4 : 1), p = s.p; this.sA.array.set([p.x, p.y, p.z, r], n * 4); this.sB.array.set([s.c[0], s.c[1], s.c[2], a], n * 4); this.sC.array.set([s.mode ?? 0, s.flat ?? 1], n * 2); n++; }
    this.sh.geometry.instanceCount = n; this.sh.visible = n > 0; if (n) this.sA.needsUpdate = this.sB.needsUpdate = this.sC.needsUpdate = true;
  }
  chunk(p, v, size, col, ttl = 5) { if (this.ds.length >= this.dc) this.ds.shift(); this.ds.push({ x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, s: size, r: [rnd() * 6, rnd() * 6, rnd() * 6], w: [r1() * 6, r1() * 6, r1() * 6], t: ttl, c: new THREE.Color(col) }); }
  debris(dt) {
    const m = this.dm; let n = 0; for (let i = this.ds.length - 1; i >= 0; i--) { const d = this.ds[i]; d.t -= dt; if (d.t <= 0) { this.ds.splice(i, 1); continue; } d.vy -= 13 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; const g = this.ground(d.x, d.z) + d.s * .28; if (d.y < g) { d.y = g; if (Math.abs(d.vy) > 1.5) { d.vy = -d.vy * .32; } else d.vy = 0; d.vx *= .62; d.vz *= .62; d.w = d.w.map(x => x * .55); } for (let k = 0; k < 3; k++) d.r[k] += d.w[k] * dt; this.eu.set(...d.r); this.q.setFromEuler(this.eu); const s = d.s * Math.min(1, d.t * 1.5); this.m4.compose(this.v.set(d.x, d.y, d.z), this.q, this.v2.set(s, s, s)); m.setMatrixAt(n, this.m4); m.setColorAt(n, d.c); n++; }
    m.count = n; m.visible = n > 0; if (n) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
  }
  shake(p, amt, range = 60) { const d = p ? this.e.focus.distanceTo(p) : 0; this.trauma = Math.min(1.4, this.trauma + amt * Math.max(0, 1 - d / range)); }

  // ── ready-made effects ──────────────────────────────────────────────────
  boom(p, r = 6, o = {}) {
    const E = this.e, hot = o.hot ?? [5.2, 1.35, .10], sm = o.smoke ?? [.10, .095, .09], N = x => this.num(x); E.light(this.v.copy(p).setY(p.y + r * .3), o.light ?? 0xffa24a, 190 * r, r * 7, .5); this.snd(o.snd ?? 'boom', p, clamp(r / 8, .4, 1.6)); this.shake(p, o.shake ?? clamp(r * .09, .15, 1.1), 30 + r * 10);
    this.p({ x: p.x, y: p.y + r * .2, z: p.z, s: r * 1.4, s1: r * 2.6, life: .16, c: [hot[0] * 1.6, hot[1] * 1.6, hot[2] * 1.6, 1], c1: [hot[0], hot[1], hot[2], 0], em: 1, cell: 0 }); this.shell({ p: new V3(p.x, p.y, p.z), r: r * 2.3, r0: r * .3, ttl: .42, c: [hot[0] * .13, hot[1] * .16, hot[2] * .3], mode: 0 });
    for (let i = N(16); i--;) { const a = rnd() * TAU, e = rnd() * 1.4 - .1, v = r * (1 + rnd() * 1.9), cx = Math.cos(a) * Math.cos(e), cy = Math.sin(e), cz = Math.sin(a) * Math.cos(e); this.p({ x: p.x + cx * r * .15, y: p.y + r * .12 + cy * r * .15, z: p.z + cz * r * .15, vx: cx * v, vy: cy * v + r * .25, vz: cz * v, drag: 3.4, s: r * .22, s1: r * (.55 + rnd() * .4), life: .5 + rnd() * .55, c: [...hot, .95], c1: [hot[0] * .07, hot[1] * .05, hot[2] * .3, 0], em: .92, em1: .1, cell: 3 + (rnd() * 2 | 0), rv: r1() * 2 }); }
    for (let i = N(o.nosmoke ? 0 : 13); i--;) { const a = rnd() * TAU, d = r * rnd() * .45, v = r * (.3 + rnd() * .9); this.p({ x: p.x + Math.cos(a) * d, y: p.y + rnd() * r * .4, z: p.z + Math.sin(a) * d, vx: Math.cos(a) * v, vy: r * (.25 + rnd() * .5), vz: Math.sin(a) * v, drag: 1.7, g: -.5, wind: .7, s: r * .3, s1: r * (.9 + rnd() * .7), life: 1.6 + rnd() * 2.1, delay: .08 + rnd() * .22, c: [...sm, .62], c1: [sm[0] * 1.8, sm[1] * 1.8, sm[2] * 1.8, 0], cell: 1 + (rnd() * 2 | 0), rv: r1() * .5, fin: .12 }); }
    for (let i = N(o.sparks ?? 26); i--;) { const a = rnd() * TAU, e = rnd() * 1.5, v = r * (2 + rnd() * 4); this.p({ x: p.x, y: p.y + .2, z: p.z, vx: Math.cos(a) * Math.cos(e) * v, vy: Math.sin(e) * v, vz: Math.sin(a) * Math.cos(e) * v, g: 12, drag: .9, s: .05 + r * .008, s1: .02, life: .5 + rnd() * .9, c: [hot[0], hot[1], hot[2], 1], c1: [hot[0] * .4, hot[1] * .15, 0, 0], em: 1, cell: 5, st: .035 }); }
    for (let i = N(o.chunks ?? r * 1.6); i--;) { const a = rnd() * TAU, v = r * (.7 + rnd() * 1.6); this.chunk(this.v.set(p.x, p.y + .4, p.z), this.v2.set(Math.cos(a) * v, r * (.8 + rnd() * 1.5), Math.sin(a) * v), r * (.03 + rnd() * .07), o.chunk ?? 0x5a5148, 3 + rnd() * 3); } this.dust(p, r * 1.4, o.dust);
  }
  dust(p, r = 3, col = [.42, .36, .28], n = 12, a = .42) { for (let i = this.num(n); i--;) { const q = rnd() * TAU, v = r * (.7 + rnd()); this.p({ x: p.x + Math.cos(q) * r * .25, y: p.y + .15 + rnd() * r * .1, z: p.z + Math.sin(q) * r * .25, vx: Math.cos(q) * v, vy: r * .12 + rnd() * .5, vz: Math.sin(q) * v, drag: 2.2, wind: .6, s: r * .16, s1: r * (.5 + rnd() * .4), life: .9 + rnd() * 1.3, c: [...col, a], c1: [...col, 0], cell: 1 + (rnd() * 2 | 0), rv: r1() * .6 }); } }
  splash(p, r = 1.5, col = [.75, .86, .9]) {
    for (let i = this.num(10 + r * 7); i--;) { const a = rnd() * TAU, v = r * (.5 + rnd() * 1.5); this.p({ x: p.x + Math.cos(a) * r * .3, y: p.y + .05, z: p.z + Math.sin(a) * r * .3, vx: Math.cos(a) * v, vy: r * (1.6 + rnd() * 2.6), vz: Math.sin(a) * v, g: 9.8, drag: .4, s: .06 + r * .07, s1: .10 + r * .22, life: .6 + rnd() * .7, c: [...col, .85], c1: [...col, 0], cell: rnd() < .6 ? 6 : 14, rv: r1() * 3 }); }
    for (let i = this.num(6 + r * 2); i--;) { const a = rnd() * TAU; this.p({ x: p.x, y: p.y + .1, z: p.z, vx: Math.cos(a) * r, vy: r * .8 * rnd(), vz: Math.sin(a) * r, drag: 1.6, s: r * .3, s1: r * 1.1, life: .8 + rnd() * .6, c: [...col, .35], c1: [...col, 0], cell: 15 }); } this.snd('splash', p, clamp(r / 3, .25, 1.3));
  }
  sparks(p, n = 14, col = [7, 4, 1.2], v = 6, dir) { for (let i = this.num(n); i--;) { const a = rnd() * TAU, e = r1() * 1.4; let x = Math.cos(a) * Math.cos(e), y = Math.sin(e), z = Math.sin(a) * Math.cos(e); if (dir) { x += dir.x * 1.6; y += dir.y * 1.6; z += dir.z * 1.6; } const s = v * (.4 + rnd()); this.p({ x: p.x, y: p.y, z: p.z, vx: x * s, vy: y * s, vz: z * s, g: 9, drag: 1.2, s: .035, s1: .012, life: .25 + rnd() * .45, c: [...col, 1], c1: [...col.map(q => q * .4), 0], em: 1, cell: 5, st: .035 }); } }
  // a burning spot: call every frame
  flame(p, r = .8, dt = .016, o = {}) { const c = o.c ?? [4.2, 1.05, .08]; let n = this.num(dt * 34 * (o.n ?? 1)); while (n--) { const a = rnd() * TAU, d = r * Math.sqrt(rnd()) * .7; this.p({ x: p.x + Math.cos(a) * d, y: p.y + rnd() * r * .3, z: p.z + Math.sin(a) * d, vy: r * (1.7 + rnd() * 1.6), vx: r1() * r * .3, vz: r1() * r * .3, wind: .5, drag: .8, s: r * (.36 + rnd() * .25), s1: r * .12, life: .45 + rnd() * .5, c: [...c, .85], c1: [c[0] * .4, c[1] * .16, c[2] * .1, 0], em: 1, cell: 3 + (rnd() * 2 | 0), rv: r1() * 2, grow: 1.4 }); } if (o.smoke !== false && rnd() < dt * 5 * this.k) this.p({ x: p.x, y: p.y + r * 1.4, z: p.z, vy: r * 1.5 + .8, wind: 1, drag: .5, s: r * .5, s1: r * 2.4, life: 2.6 + rnd() * 1.5, c: [.07, .065, .06, .34], c1: [.13, .12, .11, 0], cell: 1, rv: r1() * .4, fin: .2 }); if (rnd() < dt * 9 * this.k) this.p({ x: p.x + r1() * r * .4, y: p.y + r * .5, z: p.z + r1() * r * .4, vy: 2 + rnd() * 2.5, vx: r1(), vz: r1(), wind: .8, drag: .6, s: .03, s1: .01, life: 1 + rnd(), c: [7, 2.6, .5, 1], c1: [3, .7, .1, 0], em: 1, cell: 0 }); }
  smoke(p, r = 1, dt = .016, o = {}) { const c = o.c ?? [.16, .15, .14]; let n = this.num(dt * (o.rate ?? 9)); while (n--) this.p({ x: p.x + r1() * r * .3, y: p.y, z: p.z + r1() * r * .3, vy: (o.up ?? 2.2) * (.7 + rnd() * .6), vx: r1() * .4, vz: r1() * .4, wind: o.wind ?? 1, drag: .35, s: r * .45, s1: r * (o.grow ?? 3), life: (o.life ?? 4) * (.7 + rnd() * .6), c: [...c, o.a ?? .4], c1: [...c.map(x => x * 1.6), 0], cell: 1 + (rnd() * 2 | 0), rv: r1() * .4, fin: .15 }); }
  magic(p, c = [1.5, 4, 5], r = 1.4, n = 26) { for (let i = this.num(n); i--;) { const a = rnd() * TAU, e = r1() * 1.5, v = r * (1 + rnd() * 2.5); this.p({ x: p.x + Math.cos(a) * r * .3, y: p.y + rnd() * r, z: p.z + Math.sin(a) * r * .3, vx: Math.cos(a) * Math.cos(e) * v, vy: Math.sin(e) * v + r, vz: Math.sin(a) * Math.cos(e) * v, drag: 2.4, g: -.6, s: .05 + rnd() * .10, s1: .01, life: .6 + rnd() * .9, c: [...c, 1], c1: [...c, 0], em: 1, cell: rnd() < .35 ? 12 : 0, rv: r1() * 3 }); } this.shell({ p: new V3(p.x, p.y + r * .5, p.z), r: r * 1.8, r0: r * .3, ttl: .5, c: c.map(x => x * .35), mode: 0 }); this.e.light(p, new THREE.Color(...c.map(x => x / Math.max(...c))), 70 * r, 9 * r, .45); }
  poof(p, r = 1, col = [.8, .8, .8]) { for (let i = this.num(9); i--;) { const a = rnd() * TAU; this.p({ x: p.x, y: p.y + r * .4 * rnd(), z: p.z, vx: Math.cos(a) * r * 1.6, vy: r1() * r + r * .4, vz: Math.sin(a) * r * 1.6, drag: 3, s: r * .3, s1: r * .9, life: .5 + rnd() * .5, c: [...col, .5], c1: [...col, 0], cell: 1 + (rnd() * 2 | 0), rv: r1() }); } }
  confetti(p, n = 60) { const C = [[1, .25, .2], [.2, .6, 1], [1, .8, .1], [.25, .85, .35], [.9, .35, .9]]; for (let i = this.num(n); i--;) { const a = rnd() * TAU, v = 3 + rnd() * 6, c = C[rnd() * 5 | 0]; this.p({ x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * v * .6, vy: 5 + rnd() * 7, vz: Math.sin(a) * v * .6, g: 5, drag: 1.4, s: .07, s1: .07, life: 2.4 + rnd() * 1.6, c: [...c, 1], c1: [...c, .9], cell: 10, rv: r1() * 9 }); } }

  bolt(a, b, o = {}) {
    const c = o.c ?? [5, 6, 10], w = o.w ?? .16, dv = o.dev ?? .16, L = a.distanceTo(b); const path = (p, q, dep, amp) => { let P = [p.clone(), q.clone()]; for (let i = 0; i < dep; i++) { const N = [P[0]]; for (let j = 1; j < P.length; j++) { const m = P[j - 1].clone().lerp(P[j], .5), l = P[j].distanceTo(P[j - 1]) * amp; m.x += r1() * l; m.y += r1() * l * .5; m.z += r1() * l; N.push(m, P[j]); } P = N; } return P; };
    const main = path(a, b, o.dep ?? 6, dv); const T = o.ttl ?? .34; this.ribbon({ pts: main, w, c, ttl: T, flick: true }); this.ribbon({ pts: main, w: w * 6, c: c.map(x => x * .10), ttl: T * 1.2 });
    for (let i = o.br ?? 5; i--;) { const k = Math.floor(main.length * (.1 + rnd() * .7)), s = main[k], l = L * (.08 + rnd() * .2), e = s.clone().add(this.v.copy(b).sub(a).normalize().multiplyScalar(l * .7)).add(this.v2.set(r1() * l, r1() * l * .3, r1() * l)); this.ribbon({ pts: path(s, e, 4, .2), w: w * .5, c: c.map(x => x * .7), ttl: T * .8, flick: true, taper: .8 }); } return main;
  }
  clear() { this.live.fill(0); this.rs.length = this.ss.length = this.ds.length = this.later.length = this.emit.length = 0; this.trauma = 0; }
  dispose() { this.geo.dispose(); this.mat.dispose(); this.atl.dispose(); this.rg.dispose(); this.rib.material.dispose(); this.sh.geometry.dispose(); this.sh.material.dispose(); this.dm.geometry.dispose(); this.dm.material.dispose(); this.dm.dispose(); }
}
