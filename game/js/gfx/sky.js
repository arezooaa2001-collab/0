// Sky: scattering solved on the CPU into a small direction table (used by the dome, the fog and the
// ambient light), clouds marched through a slab, stars, moon, planets and aurora in the dome shader.
import * as THREE from '../vendor/three.js';
import { G, S, setG, shared, Q, glslHead } from './globals.js';
import { clamp, lerp, sat, smooth, TAU, damp } from '../core/util.js';

const W = 96, H = 64, half = THREE.DataUtils.toHalfFloat;
const BR = [5.8e-3, 13.5e-3, 33.1e-3], RE = 6371, HR = 8.2, HM = 1.25; // km

// optical depth from a point at radius r looking along mu (cosine of the zenith angle)
function depth(r, mu, scale) {
  const x = (r) / scale, c = Math.sqrt(1.5707963 * x), h = Math.exp(-(r - RE) / scale);
  if (mu >= 0) return h * scale * c / ((c - 1) * mu + 1);
  const s = Math.sqrt(1 - mu * mu), x0 = Math.sqrt(1.5707963 * r * s / scale);
  return scale * (2 * x0 * Math.exp(Math.min(20, -(r * s - RE) / scale)) - h * c / ((c - 1) * -mu + 1));
}
const V = new THREE.Vector3();

export class Sky {
  constructor(engine) {
    this.e = engine;
    this.buf = new Uint16Array(W * H * 4); this.lin = new Float32Array(W * H * 3);
    this.lut = new THREE.DataTexture(this.buf, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
    this.lut.wrapS = THREE.RepeatWrapping; this.lut.minFilter = this.lut.magFilter = THREE.LinearFilter; this.lut.generateMipmaps = false;
    shared.tSk.value = this.lut;
    this.sunDir = new THREE.Vector3(0, 1, 0); this.lightDir = new THREE.Vector3(0, 1, 0);
    this.sunCol = new THREE.Color(); this.amb = new THREE.Color(); this.gnd = new THREE.Color();
    this.p = { time: 14, az: 40, maxEl: 62, turb: 1, tint: [1, 1, 1], sat: 1, ground: [.25, .23, .2], cloud: .45, cloudTint: [1, 1, 1], cirrus: .3, stars: 1, aurora: 0, auroraCol: [.2, 1, .55], custom: null, sunSize: 1, sunTint: [1, 1, 1], sunMul: 1, nightLift: 1, body: null, cloudSpeed: 1, moon: true, shoot: .07 };
    this.cur = { time: 14, cloud: .45, aurora: 0, storm: 0 };
    this.uni = {
      ...shared, uCl: { value: new THREE.Vector4(.45, .3, 1, 0) }, uClT: { value: new THREE.Vector3(1, 1, 1) }, uSunC: { value: new THREE.Vector3(1, 1, 1) }, uDisk: { value: new THREE.Vector4(1, 1, 1, 1) },
      uSunD: { value: this.sunDir }, uMoonD: { value: new THREE.Vector3(0, -1, 0) }, uStar: { value: 0 }, uAur: { value: new THREE.Vector4(.2, 1, .55, 0) }, uAmb: { value: new THREE.Vector3() },
      uB0: { value: new THREE.Vector4(0, 1, 0, 0) }, uB0c: { value: new THREE.Vector4(1, 1, 1, 0) }, uB1: { value: new THREE.Vector4(0, 1, 0, 0) }, uB1c: { value: new THREE.Vector4(1, 1, 1, 0) }, uTintS: { value: new THREE.Vector4(1, 1, 1, 0) }, uSteps: { value: 10 }, uBow: { value: new THREE.Vector4(0, -1, 0, 0) }, uShoot: { value: 0 }
    };
    this.mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false, uniforms: this.uni,
      vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; gl_Position.z = p.w * .999999; }`,
      fragmentShader: glslHead() + DOME
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), this.mat);
    this.dome.frustumCulled = false; this.dome.renderOrder = -1000; this.dome.matrixAutoUpdate = false;
    this.lastKey = ''; this.exposure = 1; this.expo = 1; this.dirty = true;
  }

  set(p) { Object.assign(this.p, { custom: null, body: null, body2: null, aurora: 0, tint: [1, 1, 1], sat: 1, cloudTint: [1, 1, 1], sunTint: [1, 1, 1], sunMul: 1, sunSize: 1, stars: 1, moon: true, turb: 1, nightLift: 1, cirrus: .3, cloudSpeed: 1, ground: [.25, .23, .2], exposure: 1, shoot: .07 }, p); this.cur.bow = 0; this.cur.bowAz = this.cur.shoot = null; this.cur.time = this.p.time; this.cur.cloud = this.p.cloud; this.cur.aurora = this.p.aurora; this.cur.storm = 0; this.override = null; this.dirty = true; }

  angles(t) {
    const p = this.p, a = (t - 12) / 12 * Math.PI; // 0 at noon
    const el = Math.cos(a) * (p.maxEl * Math.PI / 180) + (Math.cos(a) < 0 ? -.05 : 0), az = p.az * Math.PI / 180 + a * .9;
    return [el, az];
  }

  // radiance arriving from direction d for a sun at mu/az; colours in the scene's own units
  solve() {
    const p = this.p, c = p.custom, sd = this.sunDir, L = this.lin, B = this.buf, night = smooth(.02, -.16, sd.y);
    const steps = 9, I = 17 * p.sunMul, bm = 21e-3 * .16 * p.turb * p.turb, storm = this.cur.storm;
    const ov = this.override;
    let sr = 0, sg = 0, sb = 0, sw = 0, gr = 0, gg = 0, gb = 0;
    for (let j = 0; j < H; j++) {
      const v = (j + .5) / H * 2 - 1, e = Math.sign(v) * v * v * Math.PI / 2, y = Math.sin(e), cy = Math.cos(e);
      for (let i = 0; i < W; i++) {
        const u = ((i + .5) / W - .5) * TAU, dx = Math.cos(u) * cy, dz = Math.sin(u) * cy; let r, g, b;
        const mu = dx * sd.x + y * sd.y + dz * sd.z;
        if (c) {
          const h = Math.max(0, y), k = Math.pow(1 - h, c.pow ?? 4), low = y < 0 ? sat(-y * 6) : 0, day = c.fixed ? 1 : lerp(.03, 1, smooth(-.12, .25, sd.y));
          const gl = Math.pow(Math.max(0, mu), c.glowPow ?? 12) * (c.glow ?? .5);
          r = (lerp(c.zen[0], c.hor[0], k) + gl * c.sun[0]) * day; g = (lerp(c.zen[1], c.hor[1], k) + gl * c.sun[1]) * day; b = (lerp(c.zen[2], c.hor[2], k) + gl * c.sun[2]) * day;
          if (low) { r = lerp(r, c.gnd[0], low); g = lerp(g, c.gnd[1], low); b = lerp(b, c.gnd[2], low); }
        } else {
          const yy = Math.max(y, .004 + .02 * Math.max(0, -y)), rs = RE + .3, tmax = Math.min(-rs * yy + Math.sqrt(rs * rs * yy * yy + (RE + 70) ** 2 - rs * rs), 420);
          const phR = .0597 * (1 + mu * mu), g1 = .78, phM = .1194 * (1 - g1 * g1) * (1 + mu * mu) / ((2 + g1 * g1) * Math.pow(1 + g1 * g1 - 2 * g1 * mu, 1.5));
          let odR = 0, odM = 0, R0 = 0, R1 = 0, R2 = 0, t0 = 0, ms = 0;
          for (let s = 0; s < steps; s++) {
            const t1 = tmax * ((s + 1) / steps) ** 2.2, t = (t0 + t1) / 2, dt = t1 - t0; t0 = t1;
            const px = dx * t, py = rs + yy * t, pz = dz * t, r2 = Math.hypot(px, py, pz), h = r2 - RE, eR = Math.exp(-h / HR) * dt, eM = Math.exp(-h / HM) * dt; odR += eR; odM += eM;
            const mz = (px * sd.x + py * sd.y + pz * sd.z) / r2; const oR = odR + depth(r2, mz, HR), oM = odM + depth(r2, mz, HM); const sh = r2 * Math.sqrt(Math.max(0, 1 - mz * mz)); const vis = mz < 0 ? smooth(RE - 6, RE + 10, sh) : 1;
            const m = bm * 1.1 * oM; const a0 = Math.exp(-(BR[0] * oR + m)) * vis, a1 = Math.exp(-(BR[1] * oR + m + .9e-3 * oR)) * vis, a2 = Math.exp(-(BR[2] * oR + m)) * vis;
            const q = phR * eR, w = phM * eM * bm; const iso = .0597 * eR * 1.5 + .5 * .0796 * eM * bm * 6;
            R0 += a0 * (BR[0] * q + w) + BR[0] * iso * vis * .16; R1 += a1 * (BR[1] * q + w) + BR[1] * iso * vis * .16; R2 += a2 * (BR[2] * q + w) + BR[2] * iso * vis * .16;
          }
          r = R0 * I; g = R1 * I; b = R2 * I;
          if (y < 0) { const k = sat(-y * 5), gd = p.ground, l = .8 * (r + g + b) / 3; r = lerp(r, gd[0] * l * 2.2, k); g = lerp(g, gd[1] * l * 2.2, k); b = lerp(b, gd[2] * l * 2.2, k); }
          if (night > 0) { const hz = Math.pow(1 - Math.abs(y), 3), n = night * p.nightLift; r += (.010 + .012 * hz) * n; g += (.017 + .018 * hz) * n; b += (.038 + .03 * hz) * n; }
        }
        let l = r * .3 + g * .59 + b * .11;
        if (storm > 0) { const sl = l * .42 + .01; r = lerp(r, sl * .9, storm); g = lerp(g, sl * .97, storm); b = lerp(b, sl * 1.06, storm); l = r * .3 + g * .59 + b * .11; }
        if (p.sat !== 1) { r = l + (r - l) * p.sat; g = l + (g - l) * p.sat; b = l + (b - l) * p.sat; }
        r = Math.max(0, r * p.tint[0]); g = Math.max(0, g * p.tint[1]); b = Math.max(0, b * p.tint[2]);
        if (ov) { const m2 = ov.a, br = .35 + .65 * Math.pow(1 - Math.abs(y), 2), k = Math.max(l, .12); r = lerp(r, ov.c[0] * k * br * 2.4, m2); g = lerp(g, ov.c[1] * k * br * 2.4, m2); b = lerp(b, ov.c[2] * k * br * 2.4, m2); }
        const o = (j * W + i); L[o * 3] = r; L[o * 3 + 1] = g; L[o * 3 + 2] = b; B[o * 4] = half(r); B[o * 4 + 1] = half(g); B[o * 4 + 2] = half(b); B[o * 4 + 3] = 15360;
        const w = Math.abs(cy) * Math.abs(v); if (y > 0) { sr += r * w; sg += g * w; sb += b * w; sw += w; } else { gr += r * w; gg += g * w; gb += b * w; }
      }
    }
    this.amb.setRGB(sr / sw, sg / sw, sb / sw); this.gnd.setRGB(gr / sw, gg / sw, gb / sw);
    this.lut.needsUpdate = true;
    // direct light through the air
    const day = smooth(-.06, .03, sd.y);
    if (c) this.sunCol.setRGB(...(c.light ?? c.sun)).multiplyScalar((c.lightMul ?? 4) * (c.fixed ? 1 : day));
    else { const m = Math.max(sd.y, .0), oR = depth(RE + .2, m, HR), oM = depth(RE + .2, m, HM); this.sunCol.setRGB(Math.exp(-(BR[0] * oR + bm * 1.1 * oM)), Math.exp(-(BR[1] * oR + .9e-3 * oR + bm * 1.1 * oM)), Math.exp(-(BR[2] * oR + bm * 1.1 * oM))).multiplyScalar(6.2 * p.sunMul * day); }
    this.sunCol.r *= p.sunTint[0]; this.sunCol.g *= p.sunTint[1]; this.sunCol.b *= p.sunTint[2];
    this.uni.uDisk.value.set(this.sunCol.r, this.sunCol.g, this.sunCol.b, p.sunSize);
    this.night = c?.fixed ? (c.night ?? 0) : night; this.lamps = c?.fixed ? 1 : lerp(.3, 1, night); // lamps and fires light up less of the ground by day
    if (this.night > .5 && !c?.fixed) { this.lightDir.copy(this.uni.uMoonD.value); this.sunCol.setRGB(.30, .40, .62).multiplyScalar(.62 * smooth(.5, .95, this.night) * (p.moon ? 1 : .35)); } else this.lightDir.copy(sd);
    this.sunCol.multiplyScalar(1 - .82 * storm);
    if (ov?.dark) this.sunCol.multiplyScalar(1 - ov.dark);
    const lum = (this.amb.r * .3 + this.amb.g * .59 + this.amb.b * .11) * 1.0 + (this.sunCol.r * .3 + this.sunCol.g * .59 + this.sunCol.b * .11) * Math.max(.12, this.lightDir.y) / Math.PI * .75;
    this.expo = (p.exposure ?? 1) * clamp(1.12 / Math.pow(Math.max(lum, .004), .74), .5, 9);
  }

  update(dt, cam) {
    const u = this.uni, p = this.p, c = this.cur;
    const [el, az] = this.angles(c.time);
    this.sunDir.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
    const mel = .72, maz = az + 2.6; u.uMoonD.value.set(Math.cos(mel) * Math.cos(maz), Math.sin(mel), Math.cos(mel) * Math.sin(maz));
    const key = [el.toFixed(3), az.toFixed(2), c.storm.toFixed(2), this.override ? this.override.a.toFixed(2) + this.override.c.join() : ''].join();
    if (this.dirty || key !== this.lastKey) { this.lastKey = key; this.dirty = false; this.solve(); this.changed = true; }
    this.exposure = this.exposure === 1 ? this.expo : damp(this.exposure, this.expo, 1.6, dt);
    const cov = lerp(c.cloud, Math.max(c.cloud, .95), c.storm);
    u.uCl.value.set(cov, p.cirrus, p.cloudSpeed, c.storm); u.uClT.value.set(...p.cloudTint); u.uSunC.value.set(this.sunCol.r, this.sunCol.g, this.sunCol.b);
    u.uStar.value = p.stars * (p.custom?.fixed ? (p.custom.stars ?? 0) : this.night); u.uAur.value.set(...p.auroraCol, c.aurora * (p.custom?.fixed ? 1 : smooth(.2, .8, this.night)));
    // a rainbow stands opposite the sun; a high sun would sink it below the horizon, so it is lifted a little
    const bow = c.bow ?? 0; if (bow > .003) { const a = c.bowAz ?? az + Math.PI, e = -clamp(el, .04, .26); u.uBow.value.set(Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a), bow); } else u.uBow.value.w = 0; u.uShoot.value = c.shoot ?? p.shoot;
    u.uAmb.value.set(this.amb.r, this.amb.g, this.amb.b); u.uSteps.value = [4, 7, 12, 16][Q.level];
    for (const [k, b] of [['uB0', p.body], ['uB1', p.body2]]) { const o = u[k].value, q = u[k + 'c'].value; if (b) { V.set(Math.cos(b.el) * Math.cos(b.az), Math.sin(b.el), Math.cos(b.el) * Math.sin(b.az)); o.set(V.x, V.y, V.z, b.r); q.set(...b.col, b.type); } else o.w = 0; }
    const ld = this.lightDir; setG('sun', ld.x, ld.y, ld.z, 1); setG('sunCol', this.sunCol.r, this.sunCol.g, this.sunCol.b, (p.noCloudShadow ? 0 : 1) * .72 * smooth(.12, .5, cov) * (1 - this.night * .7) * (1 - c.storm));
    const glow = this.night > .5 ? .02 : .07 * (1 - c.storm); setG('fogB', this.sunCol.r * glow, this.sunCol.g * glow, this.sunCol.b * glow, this.cover ?? 0);
    // ambient light under water follows the day
    G[S.misc * 4 + 2] = this.lamps ?? 1; G[S.misc * 4] = clamp((this.amb.r * .3 + this.amb.g * .6 + this.amb.b * .1) * 1.6 + this.sunCol.g * .10 * Math.max(0, ld.y), .012, 1.6);
  }
}

const DOME = /* glsl */`
varying vec3 vD; uniform vec4 uCl, uDisk, uAur, uB0, uB0c, uB1, uB1c, uTintS; uniform vec4 uBow; uniform vec3 uClT, uSunC, uSunD, uMoonD, uAmb; uniform float uStar, uSteps, uShoot;
float h31(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec3 stars(vec3 d){
  vec3 a = abs(d); vec2 uv; float f; if (a.x > a.y && a.x > a.z) { uv = d.yz / a.x; f = d.x > 0. ? 1. : 2.; } else if (a.y > a.z) { uv = d.xz / a.y; f = d.y > 0. ? 3. : 4.; } else { uv = d.xy / a.z; f = d.z > 0. ? 5. : 6.; }
  vec3 c = vec3(0.);
  for (int l = 0; l < 2; l++) { float sc = l == 0 ? 75. : 160.; vec2 g = uv * sc, id = floor(g), q = fract(g) - .5; float r = h31(vec3(id, f + float(l) * 7.)); if (r > .86) { vec2 o = vec2(h31(vec3(id, f + 11.)), h31(vec3(id, f + 23.))) - .5; float dd = length(q - o * .7); float m = pow(h31(vec3(id, f + 5.)), 6.) * 3. + .16; float tw = .75 + .25 * sin(uTime * (2. + r * 5.) + r * 90.); c += mix(vec3(.75,.85,1.25), vec3(1.25,1.,.75), h31(vec3(id, 3.))) * m * tw * smoothstep(.11 + .05 * m, .0, dd); } }
  float b = dot(d, normalize(vec3(.35,.5,-.79))); float band = exp(-b * b * 14.); float th = atan(d.z, d.x) * .15915494; // whole numbers of turns, or there is a seam
  float n = textureLod(tCl, vec2(th * 2., d.y * .77), 0.).r, n2 = textureLod(tCl, vec2(th * 6. + .3, d.y * 1.9 + .3), 0.).b; c += band * (vec3(.30,.26,.36) * smoothstep(.35, .85, n) * .32 + vec3(.5,.42,.34) * smoothstep(.55, .95, n * .6 + n2 * .5) * .22);
  return c;
}
// shooting stars: six slots that light up now and then, each with a way of its own
vec3 shoot(vec3 d){
  vec3 c = vec3(0.); for (int i = 0; i < 6; i++) { float fi = float(i), t = uTime / 2.2 + fi * .37, k = floor(t), f = fract(t) * 2.2; vec3 s = vec3(k, fi * 13.1 + 1., 4.7); if (f > 1.15 || h31(s) > uShoot) continue;
    float a = h31(s + 3.1) * 6.2832, e = .30 + .8 * h31(s + 7.7), b = h31(s + 11.3) * 6.2832; vec3 o = vec3(cos(e) * cos(a), sin(e), cos(e) * sin(a)), u = normalize(cross(vec3(0., 1., 0.), o)), v = cross(o, u), w = normalize(u * cos(b) - v * (abs(sin(b)) * .8 + .12)), n = cross(o, w);
    float y = dot(d, n), z = dot(d, o); if (z < .25 || abs(y) > .03) continue; float len = .34 + .4 * h31(s + 17.), q = f / .8 * len - atan(dot(d, w), z), r = .0012 + .0009 * h31(s + 19.), on = smoothstep(1.15, .6, f) * smoothstep(0., .08, f);
    float tail = q > 0. ? pow(max(0., 1. - q / (.12 + .20 * on)), 2.2) : 0.; c += mix(vec3(.8,.95,1.25), vec3(1.2,1.,.8), h31(s + 23.)) * exp(-y * y / (r * r * (.35 + tail))) * tail * on * 2.4 + vec3(1.1,1.2,1.3) * exp(-(y * y + q * q) / (r * r * 5.)) * on * 5.; }
  return c;
}
// the colours of a rainbow from the inside (0) to the outside (1)
vec3 bowCol(float t){ if (t <= 0. || t >= 1.) return vec3(0.); return vec3(smoothstep(.46, .72, t) + .42 * smoothstep(.26, 0., t), smoothstep(.16, .48, t) * smoothstep(1., .64, t), smoothstep(.58, .24, t)) * smoothstep(0., .16, t) * smoothstep(1., .86, t); }
vec4 body(vec3 d, vec4 b, vec4 bc, vec3 sun){
  if (b.w <= 0.) return vec4(0.); vec3 up = abs(b.y) > .95 ? vec3(1.,0.,0.) : vec3(0.,1.,0.), x = normalize(cross(up, b.xyz)), y = cross(b.xyz, x); float z = dot(d, b.xyz); if (z < 0.) return vec4(0.);
  vec2 p = vec2(dot(d, x), dot(d, y)) / z / b.w; float r2 = dot(p, p), t = bc.w; vec4 o = vec4(0.); float px = fwidth(p.x) * 1.5;
  if (r2 < 1.02) { vec3 n = vec3(p, sqrt(max(0., 1. - r2))); vec3 wn = normalize(x * n.x + y * n.y - b.xyz * n.z); float l = max(dot(wn, sun), 0.);
    vec2 s = vec2(atan(n.x, n.z) * .28, n.y * .5); vec3 c = bc.rgb;
    if (t < .5) { float k = texture2D(tCl, s * 1.4).g, k2 = texture2D(tCl, s * .6 + .2).r; c *= .55 + .5 * k2 - .25 * smoothstep(.4, .1, k); }
    else if (t < 1.5) { float land = smoothstep(.5, .56, texture2D(tCl, s * .8 + .13).r + .12 * texture2D(tCl, s * 3.).b - .06), cl = smoothstep(.5, .75, texture2D(tCl, s * vec2(1., 1.7) + .5 + uTime * .0004).r); c = mix(vec3(.02,.09,.30), mix(vec3(.10,.22,.06), vec3(.42,.32,.16), texture2D(tCl, s * 2.).r), land); c = mix(c, vec3(.95), max(cl, smoothstep(.86, .95, abs(n.y)))); c += vec3(.15,.35,.9) * pow(1. - n.z, 3.); }
    else { float w = texture2D(tCl, s * vec2(.7, 2.) + vec2(uTime * .0006, 0.)).r; float bd = sin(n.y * 19. + w * 5.) * .5 + .5; c = mix(c, c.zxy * .75 + .12, bd * .6) * (.75 + .4 * texture2D(tCl, vec2(s.x * .3, n.y * 1.6)).b); }
    o = vec4(c * (l * 1.6 + .012) * 1.1, smoothstep(1. , 1. - px * 2. - .01, sqrt(r2))); }
  if (t > 1.5) { vec2 q = mat2(.94,.34,-.34,.94) * p; float rr = length(q * vec2(1., 4.2)); float ring = smoothstep(1.35, 1.42, rr) * smoothstep(2.35, 2.2, rr) * (.55 + .45 * sin(rr * 34.)) * (.6 + .4 * step(rr, 1.9)); if (!(r2 < 1. && q.y > 0.)) o = mix(o, vec4(bc.rgb * 1.1 + .12, 1.), ring * .8); }
  return o;
}
float cd(vec2 p, float h, float cov){ vec4 n = texture2D(tCl, p * .055 + uTime * .00018 * uCl.z * vec2(1., .3)); vec4 m = texture2D(tCl, p * .21 + uTime * .0004 * uCl.z * vec2(1., .3)); float s = n.r * .72 + (1. - n.g) * .16 + m.b * .2 - .06; float edge = mix(.92, .30, cov) + pow(abs(h - .28) * 1.35, 2.) * .5; return clamp((s - edge) * 5.5, 0., 1.); }
void main(){
  vec3 d = normalize(vD); vec3 col = skyAt(d); vec3 sd = uSunD; float mu = dot(d, sd);
  float hz = smoothstep(-.02, .06, d.y);
  if (uStar > .003) col += stars(d) * uStar * hz * (1. - uCl.w); if (uStar > .05 && uShoot > 0.) col += shoot(d) * min(uStar, 1.) * hz * (1. - uCl.w);
  if (uMoonD.y > 0. && uStar > .05 && uB0.w <= 0.) { vec4 m = body(d, vec4(uMoonD, .028), vec4(1.25, 1.2, 1.1, 0.), -uMoonD * .8 + vec3(.5,.35,.2)); col = mix(col, m.rgb * 1.6, m.a * uStar); col += vec3(.35,.42,.6) * pow(max(dot(d, uMoonD), 0.), 180.) * .35 * uStar; }
  vec4 b1 = body(d, uB1, uB1c, sd); col = mix(col, b1.rgb + col * .25, b1.a); vec4 b0 = body(d, uB0, uB0c, sd); col = mix(col, b0.rgb + col * .2, b0.a);
  // sun disc and bloom around it
  float ds = acos(clamp(mu, -1., 1.)); float sr = .0125 * uDisk.w; if (uStar < .9 || uB0.w > 0.) { col += uDisk.rgb * 34. * smoothstep(sr, sr * .8, ds) * hz; col += uDisk.rgb * (.35 * exp(-ds * 26.) + .09 * exp(-ds * 7.)) * hz; }
  if (uAur.w > .004 && d.y > .04) { vec3 ac = vec3(0.); for (int i = 0; i < 9; i++) { float h = float(i) / 9.; vec2 p = d.xz / (d.y + .22) * (1. + h * .42); float a = texture2D(tCl, p * .045 + vec2(uTime * .0011, h * .004)).r, c = texture2D(tCl, p * vec2(.35, .02) + uTime * .003).b; float cur = smoothstep(.045, .0, abs(a - .52)) * (.35 + c); ac += cur * mix(uAur.rgb, vec3(.55,.18,.95), h) * exp(-h * 1.7); } col += ac * uAur.w * .42 * smoothstep(.04, .28, d.y); }
  // high thin clouds
  vec3 lit = uSunC * .235 + uAmb * .62, dark = uAmb * .72 + uSunC * .022;
  if (d.y > .01 && uCl.y > 0.) { vec2 p = d.xz / (d.y + .16); float n = texture2D(tCl, p * vec2(.10, .035) + uTime * .00025).r * .62 + texture2D(tCl, p * vec2(.31, .12) + .3).b * .42; float c = smoothstep(.62, 1.05, n + uCl.y * .28) * .55 * smoothstep(.01, .2, d.y); col = mix(col, lit * 1.02 + uSunC * pow(max(mu, 0.), 6.) * .12, c); }
  // cumulus slab
  if (d.y > .012 && uCl.x > .02) {
    float T = 1.; vec3 acc = vec3(0.); float n = uSteps, jit = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))); vec2 toS = sd.xz / max(.25, abs(sd.y) + .2) * .32;
    float ph = .55 + 1.9 * pow(max(mu, 0.), 10.) + .5 * pow(max(mu, 0.), 2.);
    for (float i = 0.; i < 16.; i++) { if (i >= n || T < .03) break; float h = (i + jit) / n; vec2 p = d.xz / (d.y + .055) * (1. + h * .22); float a = cd(p, h, uCl.x); if (a > .004) {
        float l = cd(p + toS, h + .16, uCl.x); float sh = exp(-(l * 2.1 + a * .6)) * (.45 + .75 * h); float al = 1. - exp(-a * 15. / n); vec3 c = mix(dark * (.55 + .6 * h), lit * 1.18, sh) + uSunC * sh * ph * .075; acc += T * al * c; T *= 1. - al; } }
    float far = smoothstep(.012, .13, d.y); vec3 hc = skyAt(vec3(d.x, max(d.y, .03), d.z)); col = mix(col, acc * uClT + col * T, far * (1. - .0 * T)); }
  if (uBow.w > .003) { float an = acos(clamp(dot(d, uBow.xyz), -1., 1.)) * 57.2958; col *= 1. + uBow.w * (.10 * smoothstep(39.4, 36., an) * smoothstep(18., 34., an) - .08 * smoothstep(42.2, 43.4, an) * smoothstep(50.6, 49.4, an)); col += (uAmb * .8 + uSunC * .10) * uBow.w * (.62 + .6 * textureLod(tCl, d.xy * .23, 0.).r) * smoothstep(-.02, .06, d.y) * (bowCol((an - 38.7) / 3.7) * .62 + bowCol((55.4 - an) / 5.) * .17); }
  if (d.y < .015) { float k = smoothstep(.015, -.02, d.y); col = mix(col, skyAt(normalize(vec3(d.x, .012, d.z))) * uG[4].rgb, k); }
  if (uG[5].w > .004) { vec3 hc = skyAt(normalize(vec3(d.x, clamp(d.y, .015, .35), d.z))) * uG[4].rgb + uG[5].rgb * pow(max(mu, 0.), 7.); col = mix(col, hc, uG[5].w * mix(1., .86, smoothstep(.1, .9, d.y))); }
  col += uG[14].rgb * (.35 + .8 * pow(max(d.y, 0.), .5));
  if (uG[9].w > .5) { float up = clamp(d.y * .5 + .5, 0., 1.); col = uG[13].rgb * (.35 + 1.25 * up * up) * uG[16].x + uG[14].rgb * .3; }
  gl_FragColor = vec4(min(col, vec3(60.)), 1.);
}`;

// Tiling noise used by clouds, cloud shadows, caustics, snow and tint patterns.
export function bakeNoise(renderer) {
  const N = 512, rt = new THREE.WebGLRenderTarget(N, N, { type: THREE.UnsignedByteType, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false });
  const m = new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }', depthTest: false, depthWrite: false, fragmentShader: /* glsl */`
    varying vec2 u;
    vec2 h2(vec2 p, float w){ p = mod(p, w); vec3 q = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
    float gn(vec2 p, float w){ vec2 i = floor(p), f = fract(p), s = f*f*f*(f*(f*6.-15.)+10.); float r[4]; for (int k = 0; k < 4; k++) { vec2 o = vec2(float(k & 1), float(k >> 1)); float a = h2(i + o, w).x * 6.2831; r[k] = dot(vec2(cos(a), sin(a)), f - o); } return mix(mix(r[0], r[1], s.x), mix(r[2], r[3], s.x), s.y); }
    float fb(vec2 p, float w, int o){ float s = 0., a = .5; for (int i = 0; i < 8; i++) { if (i >= o) break; s += a * gn(p, w); p = p * 2. + 17.; w *= 2.; a *= .52; } return s; }
    vec2 wor(vec2 p, float w, float t){ vec2 i = floor(p), f = fract(p); float a = 9., b = 9.; for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { vec2 o = vec2(float(x), float(y)), h = h2(i + o, w); h = .5 + .42 * sin(6.2831 * h + t); float d = length(o + h - f); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return vec2(a, b); }
    void main(){
      vec2 w = vec2(fb(u * 4. + 3., 4., 4), fb(u * 4. + 31., 4., 4));
      float r = .5 + .95 * fb(u * 4. + w * .55, 4., 7);
      float g = wor(u * 8. + w * .4, 8., 0.).x * .62 + wor(u * 16., 16., 1.).x * .38;
      float b = .5 + 1.05 * fb(u * 16. + 9., 16., 6);
      vec2 c = wor(u * 10. + w * .8, 10., 2.); float ca = pow(clamp(1. - (c.y - c.x) * 1.5, 0., 1.), 3.);
      gl_FragColor = vec4(clamp(vec3(r, g, b), 0., 1.), ca);
    }`
  });
  const scene = new THREE.Scene(), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m), cam = new THREE.Camera(); scene.add(q);
  const old = renderer.getRenderTarget(); renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.setRenderTarget(old); m.dispose();
  shared.tCl.value = rt.texture; return rt;
}
