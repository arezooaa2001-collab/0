// Warnings painted on the ground: a disc or a strip draped over the land that fills up until the
// thing it announces arrives. Read at a glance: the rim is where it will hurt, the fill is the clock.
import * as THREE from '../vendor/three.js';
import { glslHead, shared } from './globals.js';
import { TAU, clamp } from '../core/util.js';

const RINGS = 7, SEG = 34;
export class Marks {
  constructor(w) { this.w = w; this.pool = []; this.list = []; this.group = new THREE.Group(); w.group.add(this.group); }
  mk() {
    const g = new THREE.BufferGeometry(), n = (RINGS + 1) * (SEG + 1), X = []; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aU', new THREE.BufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage)); for (let j = 0; j < RINGS; j++) for (let i = 0; i < SEG; i++) { const a = j * (SEG + 1) + i, b = a + SEG + 1; X.push(a, b, a + 1, a + 1, b, b + 1); } g.setIndex(X);
    const u = { ...shared, uK: { value: new THREE.Vector4() }, uC: { value: new THREE.Color() } }, m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      vertexShader: 'attribute vec2 aU; varying vec2 vU; varying vec3 vW; void main(){ vU = aU; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
      fragmentShader: glslHead() + /* glsl */`uniform vec4 uK; uniform vec3 uC; varying vec2 vU; varying vec3 vW; void main(){ float R = uK.y, p = uK.x, strip = uK.z; float d = strip > .5 ? max(abs(vU.x), abs(vU.y)) : length(vU); if (d > 1.) discard; float e = (1. - d) * R; float aa = fwidth(e) * 1.2; float rim = smoothstep(.16 + aa, .16, e) + .45 * smoothstep(.9, 0., e); float f = strip > .5 ? abs(vU.x) : d; float fill = smoothstep(p + .02, p - .02, f); float edge = smoothstep(.09, 0., abs(f - p)) * step(.03, p); float s = fract((vW.x + vW.z) * .42 - uTime * .55); float hatch = smoothstep(.42, .5, s) * smoothstep(1., .92, s); float blink = .8 + .2 * sin(uTime * (8. + 16. * p)); float a = (rim * .85 + fill * (.035 + .075 * hatch) + edge * .5 + .012) * blink * uK.w; vec4 fg = fogOf(vW, cameraPosition); a *= 1. - fg.a; gl_FragColor = vec4(uC * a * .55, a * .16); }` })); m.frustumCulled = false; m.renderOrder = 5; m.layers.set(2); m.visible = false; this.group.add(m); return { m, u, g };
  }
  // o: {x, z, y, r, ttl, c, L (strip length), a (strip angle)}
  add(o) {
    const q = this.pool.pop() ?? this.mk(), w = this.w, P = q.g.attributes.position, U = q.g.attributes.aU, strip = !!o.L, ca = Math.cos(o.a ?? 0), sa = Math.sin(o.a ?? 0), wl = !w.env.under && w.water.level > -500 && w.water.mode !== 4 ? w.water.level : -1e4; let k = 0;
    for (let j = 0; j <= RINGS; j++) for (let i = 0; i <= SEG; i++, k++) { let x, z, u, v; if (strip) { u = i / SEG * 2 - 1; v = j / RINGS * 2 - 1; const a = u * o.L / 2, b = v * o.r; x = o.x + ca * a - sa * b; z = o.z + sa * a + ca * b; } else { const r = j / RINGS, t = i / SEG * TAU; u = Math.cos(t) * r; v = Math.sin(t) * r; x = o.x + u * o.r; z = o.z + v * o.r; } let y = Math.max(w.ph.floor(x, z, (o.y ?? w.height(x, z)) + 1.2, 0, .05), wl); if (o.y !== undefined && Math.abs(y - o.y) > 7) y = o.y; P.setXYZ(k, x, y + .07, z); U.setXY(k, u, v); }
    P.needsUpdate = U.needsUpdate = true; q.o = o; q.t = 0; const c = o.c ?? [3.9, .30, .14]; q.u.uC.value.setRGB(...c); q.u.uK.value.set(0, strip ? Math.min(o.r, o.L / 2) : o.r, strip ? 1 : 0, 1); q.m.visible = true; Object.assign(q, { x: o.x, z: o.z, y: o.y, r: strip ? Math.max(o.r, o.L * .3) : o.r }); this.list.push(q); return q;
  }
  update(dt) { for (let i = this.list.length - 1; i >= 0; i--) { const q = this.list[i]; q.t += dt; const k = q.t / q.o.ttl; q.u.uK.value.x = clamp(k); q.u.uK.value.w = k > 1 ? Math.max(0, 1 - (q.t - q.o.ttl) * 6) : Math.min(1, q.t * 7); if (q.t > q.o.ttl + .17 || q.dead) { q.m.visible = false; this.list.splice(i, 1); this.pool.push(q); } } }
  clear() { for (const q of this.list) { q.m.visible = false; this.pool.push(q); } this.list.length = 0; }
  dispose() { for (const q of [...this.list, ...this.pool]) { q.g.dispose(); q.m.material.dispose(); } this.list.length = this.pool.length = 0; }
}
