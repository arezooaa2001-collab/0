// Falling and drifting things (rain, snow, ash, sand, petals, spores, bubbles) wrapped around the
// camera on the GPU, plus the weather presets that also steer sky, wind, wetness and fog.
import * as THREE from '../vendor/three.js';
import { shared, setG, getG, Q, glslHead } from './globals.js';
import { TERR_H } from './terrain.js';
import { clamp, lerp, damp, TAU } from '../core/util.js';

// shape: 0 streak, 1 flake, 2 tumbling petal, 3 glow, 4 bubble, 5 ground splash, 6 a seed under its parachute,
// 7 a leaf with its veins, 8 a heart, 9 a coin; lit: seen by the light of the sun
const KIND = {
  rain: { sh: 0, v: [0, -21, 0], box: [17, 13], s: [.008, .42], c: [.66, .74, .82, .42], w: .32, n: 1 },
  snow: { sh: 1, v: [0, -1.5, 0], box: [24, 16], s: [.030, .03], c: [.95, .97, 1, .95], w: .55, sw: .8, n: .9 },
  blizzard: { sh: 0, v: [0, -4.5, 0], box: [17, 10], s: [.020, .17], c: [.95, .97, 1, .95], w: 2.1, sw: 1.1, n: 2.6 },
  ash: { sh: 1, v: [0, -.9, 0], box: [24, 16], s: [.034, .034], c: [.18, .17, .16, .8], w: .5, sw: 1.2, n: .5 },
  sand: { sh: 0, v: [0, -.4, 0], box: [18, 8], s: [.012, .42], c: [.93, .72, .44, .5], w: 2.6, sw: .9, n: 1.3 },
  petals: { sh: 2, v: [0, -1.05, 0], box: [22, 14], s: [.062, .062], c: [.96, .52, .64, 1], w: .8, sw: 1.6, n: .5 },
  leaves: { sh: 7, v: [0, -1.2, 0], box: [30, 18], s: [.085, .085], c: [.60, .33, .07, 1], w: .9, sw: 1.8, n: .3 },
  embers: { sh: 3, v: [0, 1.1, 0], box: [28, 16], s: [.022, .022], c: [6, 1.9, .3, 1], w: .7, sw: 1.7, n: .20 },
  fireflies: { sh: 3, v: [0, .05, 0], box: [34, 7], s: [.030, .03], c: [3.4, 4.2, .7, 1], w: .05, sw: 2.6, n: .06, bl: 1 },
  spores: { sh: 3, v: [0, .22, 0], box: [26, 14], s: [.028, .028], c: [.5, 2.6, 3.0, 1], w: .25, sw: 1.8, n: .16, bl: 1 },
  motes: { sh: 3, v: [0, -.05, 0], box: [16, 9], s: [.007, .007], c: [.9, .8, .6, .5], w: .25, sw: 1.1, n: .22 },
  dust: { sh: 3, lit: 1, v: [0, -.05, 0], box: [10, 5], s: [.010, .010], c: [1.1, .90, .62, .8], w: .5, sw: 1.0, n: .16 },
  pollen: { sh: 3, lit: 1, v: [0, -.03, 0], box: [10, 4.5], s: [.012, .012], c: [1.15, .98, .50, .85], w: .22, sw: 1.0, n: .17 },
  seeds: { sh: 6, v: [0, .04, 0], box: [14, 5], s: [.036, .036], c: [1.0, .98, .92, .95], w: .5, sw: 1.5, n: .04 },
  glitter: { sh: 3, lit: 1, v: [0, -.20, 0], box: [10, 5], s: [.011, .011], c: [2.0, 2.2, 2.5, 1], w: .3, sw: .7, n: .34, bl: 2 },
  bubbles: { sh: 4, v: [0, 1.2, 0], box: [26, 18], s: [.05, .05], c: [.7, .9, 1, .7], w: 0, sw: .9, n: .10 },
  plankton: { sh: 3, v: [0, -.10, 0], box: [16, 10], s: [.010, .010], c: [.5, .75, .8, .55], w: 0, sw: .8, n: .4 },
  splash: { sh: 5, v: [0, 0, 0], box: [15, 1], s: [.16, .16], c: [.7, .78, .85, .55], w: 0, n: .35 },
  hearts: { sh: 8, v: [0, -1.4, 0], box: [28, 18], s: [.11, .11], c: [1, .15, .3, 1], w: .3, sw: 1.2, n: .42 },
  gold: { sh: 9, v: [0, -4.2, 0], box: [26, 18], s: [.075, .075], c: [1.5, 1.05, .25, 1], w: .1, sw: .3, n: .5 },
  blood: { sh: 0, v: [0, -19, 0], box: [26, 20], s: [.012, .45], c: [.45, .02, .02, .6], w: .3, n: .9 }
};
const VS = /* glsl */`
uniform vec4 uBox, uSz, uCo, uVe, uOp; attribute vec4 iR; varying vec2 vU; varying vec4 vC; varying vec3 vW; varying float vL;
void main(){
  int sh = int(uOp.x + .5); float t = uTime; vec3 bx = vec3(uBox.x, uBox.y, uBox.x) * 2.; vec3 sway = uOp.y * vec3(sin(t * (.7 + iR.w) + iR.x * 40.), .25 * sin(t * (.9 + iR.x) + iR.z * 30.), cos(t * (.6 + iR.z) + iR.y * 40.)); vec3 p = iR.xyz * bx + uVe.xyz * (.75 + .5 * iR.w) + sway;
  vec3 c0 = cameraPosition - (viewMatrix[0].z * vec3(1., 0., 0.) + viewMatrix[2].z * vec3(0., 0., 1.)) * uBox.x * .45; p = mod(p - c0 + bx * .5, bx) - bx * .5 + c0; float sz = uSz.x * (.6 + .8 * iR.w); vec2 q = position.xy; vec3 w; vU = q; vC = uCo; vL = 1.; float d = distance(p, cameraPosition);
  vec3 rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  if (sh == 0) { vec3 ax = normalize(uSz.w * vec3(uG[6].x, 0., uG[6].y) + vec3(0., uOp.w, 0.)); vec3 sd = normalize(cross(ax, cameraPosition - p) + 1e-5); w = p + sd * q.x * max(sz, d * .0009) + ax * q.y * uSz.y * (.6 + .8 * iR.w); }
  else if (sh == 2 || sh > 6) {
    float a = t * (1.6 + 2.5 * iR.w) + iR.x * 50., b = t * (1.1 + 2. * iR.z) + iR.y * 50.; vec3 u1 = vec3(cos(a), sin(a) * sin(b), sin(a) * cos(b)), v1 = vec3(0., cos(b), -sin(b)); if (sh == 8) { vec3 bk = cross(rt, up); a = .8 * sin(a * .6); b = .4 * sin(b * .6); u1 = rt * cos(a) + bk * sin(a); v1 = up * cos(b) + bk * sin(b); }
    w = p + (u1 * q.x + v1 * q.y) * sz; vec3 n = normalize(cross(u1, v1)); vL = .55 + .45 * abs(dot(n, uSun)); if (sh == 7) vC.rgb = mix(vC.rgb, iR.y < .30 ? vec3(.86, .56, .07) : iR.y < .52 ? vec3(.36, .42, .09) : iR.y < .74 ? vec3(.70, .19, .05) : vec3(.42, .24, .10), .8); if (sh == 9) vL += 3. * pow(abs(dot(n, normalize(uSun + normalize(cameraPosition - p)))), 18.);
  }
  else if (sh == 5) { float ph = fract(t * (1.7 + iR.w) + iR.x * 9.); vec3 g = p; g.y = max(terrH(g.xz), waterAt(g.xz)) + .03; w = g + vec3(q.x, 0., q.y) * sz * (.2 + ph); vC.a *= 1. - ph; vL = ph; }
  else { w = p + (rt * q.x + up * q.y) * max(sz, d * .0011); if (uOp.z > 1.5) vC.a *= pow(max(0., sin(t * (2.5 + 5. * iR.w) + iR.y * 60.)), 16.) * 2.; else if (uOp.z > 0.) vC.a *= pow(max(0., sin(t * (1. + 2. * iR.w) + iR.y * 60.)), 3.); }
  vC.a *= smoothstep(uBox.x * 1.35, uBox.x * .8, d) * smoothstep(max(.25, sz * 5.), max(.8, sz * 17.), d); if (iR.w > uBox.z) w = vec3(0., -9999., 0.); if (uBox.w > 0.) { float wl = waterAt(w.xz); if (sh == 4 ? w.y > wl : w.y < wl - .1) vC.a = 0.; } vW = w; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
}`;
const FS = /* glsl */`
uniform vec4 uOp, uSz; uniform vec3 uAmb; varying vec2 vU; varying vec4 vC; varying vec3 vW; varying float vL;
void main(){ int sh = int(uOp.x + .5); float r = length(vU), a, tn = 1.; float em = 0.;
  if (sh == 0) a = smoothstep(1., .1, abs(vU.x)) * smoothstep(1., .3, abs(vU.y)); else if (sh == 1) a = smoothstep(1., .2, r); else if (sh == 2) { vec2 q = vU; float w = .66 * sqrt(max(0., 1. - q.y * q.y)) * (1. - .3 * q.y); a = step(abs(q.x), w) * step(.18, length(q - vec2(0., .98))); } else if (sh == 3) { a = pow(max(0., 1. - r), 2.) + smoothstep(.32, .1, r); em = 1.; }
  else if (sh == 6) { vec2 q = vU - vec2(0., .28); float rr = length(q), ray = smoothstep(.30, .02, abs(fract(atan(q.y, q.x) * 1.4324) - .5)); a = ray * smoothstep(.72, .45, rr) * .75 + smoothstep(.16, .05, rr) + smoothstep(.055, .02, abs(vU.x)) * step(vU.y, .28) * step(-.70, vU.y) * .8 + smoothstep(.13, .07, length((vU - vec2(0., -.76)) * vec2(1.5, 1.))); }
  else if (sh == 7) { float y = vU.y * .5 + .5, x = abs(vU.x), wd = 1.24 * pow(max(y - .10, 0.), .62) * pow(max(1. - y, 0.), .82) * (1. - .16 * abs(fract(y * 8.) - .5)); a = max(step(x, wd), step(x, .045) * step(y, .3)); tn = 1. + .55 * smoothstep(.07, .02, x) - .30 * smoothstep(.16, .04, abs(fract((y - x * .55) * 6.) - .5)) * step(.08, x) + .25 * (x / max(wd, .05)) - .12; }
  else if (sh == 8) { vec2 q = vU * 1.22; float h = dot(q, q) - 1.; a = step(h * h * h - q.x * q.x * q.y * q.y * q.y, 0.); tn = .8 + .5 * smoothstep(.45, .1, distance(vU, vec2(-.38, .42))); }
  else if (sh == 9) { a = step(r, .94); tn = r > .76 ? 1.25 : .82 + .3 * step(abs(r - .45), .07); }
  else if (sh == 4) a = smoothstep(1., .9, r) * (smoothstep(.55, .95, r) * .8 + .05) + smoothstep(.2, .05, distance(vU, vec2(-.35, .4))); else a = smoothstep(.16, .0, abs(r - .8)) * .9;
  a *= vC.a; if (a < .01) discard; vec3 c = vC.rgb * tn; if (uSz.z > 0.) c *= uAmb * .6 + uG[2].rgb * .30 * worldSun(vW) * (.35 + 4.5 * pow(max(dot(normalize(vW - cameraPosition), uSun), 0.), 3.)); if (em < .5) c *= (uAmb * (sh == 7 ? 1.5 : 1.) + uG[2].rgb * .30 * worldSun(vW) * (sh == 2 || sh > 6 ? vL * 1.2 : .8) + uG[14].rgb * .5); vec4 f = fogOf(vW, cameraPosition); c = mix(c, f.rgb * step(em, .5), f.a); float al = min(a, 1.); gl_FragColor = vec4(c * al, al * (1. - em)); }`;

class Layer {
  constructor(w, kind) {
    const k = this.k = KIND[kind], n = Math.round([900, 2200, 4000, 6200][Q.level] * k.n), g = new THREE.InstancedBufferGeometry(), R = new Float32Array(n * 4); for (let i = 0; i < R.length; i++) R[i] = Math.random(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 1, 3, 2]); g.setAttribute('iR', new THREE.InstancedBufferAttribute(R, 4)); g.instanceCount = n; this.kind = kind; this.a = 0; this.to = 1; this.off = new THREE.Vector3(); this.under = kind === 'bubbles' || kind === 'plankton';
    this.u = { ...shared, uBox: { value: new THREE.Vector4(k.box[0], k.box[1], 1, 0) }, uSz: { value: new THREE.Vector4(k.s[0], k.s[1], k.lit ?? 0, k.w) }, uCo: { value: new THREE.Vector4(...k.c) }, uVe: { value: new THREE.Vector4() }, uOp: { value: new THREE.Vector4(k.sh, k.sw ?? 0, k.bl ?? 0, k.v[1]) }, uAmb: w.amb, tH: { value: w.t?.tH ?? null }, tF: { value: w.t?.tF ?? null }, uR: { value: w.t?.uni?.uR.value ?? new THREE.Vector4(1, 1, 1, 1) } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: glslHead(true) + TERR_H + VS, fragmentShader: glslHead() + FS })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 14; this.mesh.layers.set(2);
  }
  update(dt, wind, dt2, under) { this.a = damp(this.a, this.to, 1.2, dt); const k = this.k; this.off.x += (wind.x * k.w + k.v[0]) * dt; this.off.y += k.v[1] * dt; this.off.z += (wind.z * k.w + k.v[2]) * dt; this.u.uVe.value.set(this.off.x, this.off.y, this.off.z, 0); this.u.uBox.value.z = this.a; const sp = Math.hypot(wind.x, wind.z); this.u.uSz.value.w = k.w * sp; this.mesh.visible = this.a > .01 && (this.under ? under : !under); }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

// each preset lists what the sky and air should become; the world eases towards it
export const WEATHER = {
  clear: { cloud: .32, wind: .5 }, sunny: { cloud: .12, wind: .35 }, cloudy: { cloud: .8, wind: .7, dim: .15 }, overcast: { cloud: .97, wind: .8, dim: .35, fog: 1.6 },
  rain: { cloud: .96, wind: 1.1, wet: .8, dim: .42, fog: 2.2, haze: .0022, fall: ['rain', 'splash'], snd: 'rain' }, storm: { cloud: 1, wind: 2.3, wet: 1, dim: .62, fog: 3, haze: .0042, fall: ['rain', 'splash'], bolts: 7, snd: 'storm' },
  snow: { cloud: .9, wind: .5, snow: .85, dim: .2, fog: 2.2, haze: .0042, fall: ['snow'], snd: 'wind' }, blizzard: { cloud: 1, wind: 2.8, snow: 1, dim: .3, fog: 3, haze: .030, puff: [.84, .89, .96], fall: ['blizzard'], snd: 'blizzard', cold: 1 },
  fog: { cloud: .7, wind: .25, fog: 3, haze: .036, dim: .15 }, sandstorm: { cloud: .3, wind: 3, fog: 3, haze: .031, puff: [.78, .56, .33], fall: ['sand'], tint: [1.12, .76, .44], snd: 'blizzard', dim: .42 }, ash: { cloud: .95, wind: .7, fall: ['ash', 'embers'], dim: .5, fog: 3, haze: .010, tint: [.8, .62, .55] },
  petals: { cloud: .3, wind: .8, fall: ['petals'] }, leaves: { cloud: .45, wind: 1.1, fall: ['leaves'] }, embers: { cloud: .6, wind: .6, fall: ['embers'], dim: .2 }, fireflies: { cloud: .3, wind: .3, fall: ['fireflies'] }, spores: { cloud: .3, wind: .3, fall: ['spores'] }, wind: { cloud: .5, wind: 3.2, fall: ['leaves'], snd: 'blizzard' }, hearts: { cloud: .25, wind: .4, fall: ['hearts'] }, gold: { cloud: .25, wind: .3, fall: ['gold'], snd: 'coins' }, blood: { cloud: .95, wind: 1, fall: ['blood', 'splash'], wet: .7, dim: .4, tint: [1.1, .3, .25], snd: 'rain' }, acid: { cloud: .95, wind: .8, fall: ['rain', 'splash'], wet: .8, dim: .3, tint: [.6, 1.05, .4], snd: 'rain', acid: 1 }
};

// what hangs in the air of a world on any day
export const AIR = { island: ['pollen'], jurassic: ['pollen'], lut: ['dust'], arctic: ['glitter'], mars: ['dust'], skyisles: ['pollen', 'seeds'], alpine: ['glitter'], prairie: ['seeds'], swamp: ['pollen'], castle: ['pollen', 'seeds'], pirate: ['pollen'], sakura: ['pollen'], persepolis: ['pollen', 'seeds'] };

export class Weather {
  constructor(engine, terrain) { this.e = engine; this.t = terrain; this.group = new THREE.Group(); this.amb = { value: new THREE.Color(.5, .5, .5) }; this.layers = new Map(); this.w = { ...WEATHER.clear }; this.dir = .7; this.wind = new THREE.Vector3(); this.cur = { cloud: .4, wind: .5, wet: 0, snow: 0, dim: 0, fog: 1, haze: 0, tint: [1, 1, 1], bolts: 0 }; this.gust = 0; this.base = { snow: 0, wet: 0 }; this.boltT = 5; this.extra = 0; }
  set(name, o = {}) { const w = typeof name === 'string' ? WEATHER[name] : name; if (!w) return false; this.name = typeof name === 'string' ? name : 'custom'; this.w = { ...w, ...o }; const f = new Set([...(this.w.fall ?? []), ...(this.keep ?? [])]); for (const [k, l] of this.layers) l.to = f.has(k) ? 1 : 0; for (const k of f) if (!this.layers.has(k)) { const l = new Layer(this, k); this.layers.set(k, l); this.group.add(l.mesh); } return true; }
  jump() { const c = this.cur, w = this.w; Object.assign(c, { cloud: w.cloud ?? .4, wind: w.wind ?? .5, wet: w.wet ?? 0, snow: w.snow ?? 0, dim: w.dim ?? 0, fog: w.fog ?? 1, haze: w.haze ?? 0, tint: [...(w.tint ?? [1, 1, 1])] }); for (const l of this.layers.values()) l.a = l.to; }
  update(dt, under) {
    const c = this.cur, w = this.w, k = .55; c.cloud = damp(c.cloud, w.cloud ?? .4, k, dt); c.wind = damp(c.wind, (w.wind ?? .5) + this.extra, .8, dt); c.wet = damp(c.wet, Math.max(this.base.wet, w.wet ?? 0), w.wet ? .25 : .06, dt); c.snow = damp(c.snow, Math.max(this.base.snow, w.snow ?? 0), w.snow ? .10 : .05, dt); c.dim = damp(c.dim, w.dim ?? 0, k, dt); c.fog = damp(c.fog, w.fog ?? 1, .45, dt); c.haze = damp(c.haze, w.haze ?? 0, w.haze ? .55 : .35, dt); const t = w.tint ?? [1, 1, 1]; for (let i = 0; i < 3; i++) c.tint[i] = damp(c.tint[i], t[i], .5, dt);
    this.gust = .75 + .25 * Math.sin(this.e.time * .37) + .22 * Math.sin(this.e.time * 1.13 + 2); const s = c.wind * this.gust; this.wind.set(Math.cos(this.dir) * s * 4.2, 0, Math.sin(this.dir) * s * 4.2); setG('wind', Math.cos(this.dir), Math.sin(this.dir), Math.min(2.2, s * .8), this.gust); setG('time', this.e.time, 0, c.wet, c.snow); this.amb.value.copy(this.e.sky.amb).lerp(this.e.sky.gnd, .3);
    for (const [n, l] of this.layers) { l.update(dt, this.wind, 0, under); if (l.to === 0 && l.a < .01) { this.group.remove(l.mesh); l.dispose(); this.layers.delete(n); } }
  }
  dispose() { for (const l of this.layers.values()) l.dispose(); this.layers.clear(); }
}
