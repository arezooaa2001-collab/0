'use strict';
/* ---------- small helpers shared by every file ---------- */
const TAU = Math.PI * 2, SEED = 90210;
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const smooth = t => { t = clamp(t); return t * t * (3 - 2 * t); };
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const dampAng = (a, b, k, dt) => a + angDiff(a, b) * (1 - Math.exp(-k * dt));
const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/* deterministic hash and value noise: the same forest for everyone, every time */
function hash(x, z, s = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul((s | 0) + SEED, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x, z, s = 0) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  return lerp(lerp(hash(ix, iz, s), hash(ix + 1, iz, s), u), lerp(hash(ix, iz + 1, s), hash(ix + 1, iz + 1, s), u), v);
}

const $ = id => document.getElementById(id);
const fa = n => Math.round(n).toLocaleString('fa-IR', { useGrouping: Math.abs(n) >= 10000 });
const icon = (n, cls = '') => `<svg class="i ${cls}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const calmMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- global game state ---------- */
const G = {
  mode: 'title',            // title | intro | play | caught | monster | end
  menu: null,               // open panel: null | bag | build | pause | help | chat | end
  dt: 0, t: 0,              // real seconds since start
  day: 1, time: 0.06,       // fraction of the current day
  wood: 0, coins: 10, axe: 0,
  when: 'any',              // when the giant comes: any | night | noon
  store: {},                // buildings carried in the bag: id -> [hp, ...]
  slot: 'axe', lantern: false,
  shake: 0, quality: 1, sound: true,
  stats: { trees: 0, wood: 0, coins: 0, hired: 0, hits: 0 },
  quest: 0, taste: 0
};

/* ---------- geometry kit: painted parts merged into one mesh ---------- */
const _c = new THREE.Color(), _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);

/** weld duplicate vertices so soft normals can be computed */
function weld(geo) {
  const p = geo.attributes.position, map = new Map(), out = [], idx = [], src = geo.index;
  const n = src ? src.count : p.count;
  for (let k = 0; k < n; k++) {
    const i = src ? src.getX(k) : k;
    const key = Math.round(p.getX(i) * 1e4) + '_' + Math.round(p.getY(i) * 1e4) + '_' + Math.round(p.getZ(i) * 1e4);
    let j = map.get(key);
    if (j === undefined) { j = out.length / 3; map.set(key, j); out.push(p.getX(i), p.getY(i), p.getZ(i)); }
    idx.push(j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
/** paint(geo, color | [low, high] | fn, {p,r,s,flex}) -> geometry with colour and sway weight */
function paint(geo, col, o = {}) {
  const g = geo.clone();
  if (o.s !== undefined) Array.isArray(o.s) ? g.scale(...o.s) : g.scale(o.s, o.s, o.s);
  if (o.r) g.applyMatrix4(_m.makeRotationFromEuler(_e.set(...o.r)));
  if (o.p) g.translate(...o.p);
  const p = g.attributes.position, n = p.count, c = new Float32Array(n * 3), f = new Float32Array(n);
  g.computeBoundingBox();
  const y0 = g.boundingBox.min.y, y1 = g.boundingBox.max.y;
  const a = new THREE.Color(), b = new THREE.Color();
  if (Array.isArray(col)) { a.set(col[0]); b.set(col[1]); } else if (typeof col !== 'function') { a.set(col); b.set(col); }
  for (let i = 0; i < n; i++) {
    if (typeof col === 'function') col(_c, p.getX(i), p.getY(i), p.getZ(i), i);
    else _c.copy(a).lerp(b, clamp((p.getY(i) - y0) / (y1 - y0 || 1)));
    c[i * 3] = _c.r; c[i * 3 + 1] = _c.g; c[i * 3 + 2] = _c.b;
    f[i] = o.flex ? (typeof o.flex === 'function' ? o.flex(p.getX(i), p.getY(i), p.getZ(i)) : o.flex) : 0;
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setAttribute('flex', new THREE.BufferAttribute(f, 1));
  return g;
}
function merge(parts) {
  let nv = 0, ni = 0;
  for (const g of parts) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 3), F = new Float32Array(nv);
  const I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let v = 0, k = 0;
  for (const g of parts) {
    const a = g.attributes, n = a.position.count;
    P.set(a.position.array, v * 3); N.set(a.normal.array, v * 3); C.set(a.color.array, v * 3); F.set(a.flex.array, v);
    if (g.index) for (let i = 0; i < g.index.count; i++) I[k++] = g.index.getX(i) + v;
    else for (let i = 0; i < n; i++) I[k++] = i + v;
    v += n;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.setAttribute('flex', new THREE.BufferAttribute(F, 1));
  g.setIndex(new THREE.BufferAttribute(I, 1));
  return g;
}
const Box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const Cyl = (a, b, h, s = 10, o = false) => new THREE.CylinderGeometry(a, b, h, s, 1, o);
const Ball = (r, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h);
const Caps = (r, l, s = 10) => new THREE.CapsuleGeometry(r, l, 4, s);
const Cone = (r, h, s = 8) => new THREE.ConeGeometry(r, h, s);
/** soft lumpy ball used for foliage */
function blob(r, detail, seed, lump = .16) {
  const g = weld(new THREE.IcosahedronGeometry(1, detail)), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = r * (1 + lump * (vnoise(x * 2.3 + seed * 7 + 40, z * 2.3 + y * 3.1 + 40, seed) - .5) * 2);
    p.setXYZ(i, x * k, y * k, z * k);
  }
  g.computeVertexNormals();
  return g;
}

/* ---------- shared materials ---------- */
const U = { time: { value: 0 }, wind: { value: 1 }, giant: { value: new THREE.Vector4(0, 0, 0, 0) }, fade: { value: 0 }, cut: { value: 0 }, duck: { value: 0 } };

/** foliage material: wind sway, bends away from the giant, melts away in front of the camera */
function leafMaterial(opt = {}, lag = null, kind = 0) { // kind 1: tree, 2: bush (these shrink out of the camera's way)
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, ...opt });
  const L = lag || { value: new THREE.Vector3() };
  m.userData.lag = L;
  m.onBeforeCompile = s => {
    s.uniforms.uTime = U.time; s.uniforms.uWind = U.wind; s.uniforms.uGiant = U.giant; s.uniforms.uFade = U.fade; s.uniforms.uCut = U.cut; s.uniforms.uDuck = U.duck; s.uniforms.uLag = L;
    s.vertexShader = 'attribute float flex;uniform float uTime,uWind,uCut,uDuck;uniform vec4 uGiant;uniform vec3 uLag;\n' + s.vertexShader.replace('#include <begin_vertex>', `
      vec3 transformed = vec3(position);
      #ifdef USE_INSTANCING
        mat4 mI = instanceMatrix; vec3 ip = mI[3].xyz; float isc = length(mI[1].xyz);
      #else
        mat4 mI = modelMatrix; vec3 ip = mI[3].xyz; float isc = 1.0;
      #endif
      float ph = ip.x*.13 + ip.z*.17;
      vec2 sw = vec2(sin(uTime*1.25+ph), cos(uTime*1.05+ph*1.3))*.55 + vec2(sin(uTime*2.9+ph*3.+position.y), cos(uTime*3.3+position.x*2.))*.22;
      vec2 off = sw * flex * uWind;
      #ifdef USE_INSTANCING
        vec2 gd = ip.xz - uGiant.xz; float gl = length(gd);
        off += gd/max(gl,.1) * smoothstep(9.,2.5,gl) * uGiant.w * (flex*5.+position.y*position.y*.012);
      #endif
      vec3 lw = vec3(off.x,0.,off.y)/isc;
      transformed += vec3(dot(lw,normalize(mI[0].xyz)),dot(lw,normalize(mI[1].xyz)),dot(lw,normalize(mI[2].xyz)));
      transformed += uLag * position.y*position.y*.01;
      ${kind ? `#ifdef USE_INSTANCING
        float cd = distance(ip.xz, cameraPosition.xz); if(uCut>0.) transformed *= smoothstep(uCut*.88,uCut,cd);${kind === 2 ? ' else if(uDuck>0.) transformed *= smoothstep(1.5,3.1,cd);' : ''}
      #endif` : ''}`);
    s.fragmentShader = 'uniform float uFade;\n' + s.fragmentShader.replace('#include <clipping_planes_fragment>', `
      #include <clipping_planes_fragment>
      if(uFade>0.){ float d=length(vViewPosition); vec2 q=floor(mod(gl_FragCoord.xy,4.)); float b=fract((q.x*5.+q.y*11.+mod(q.x*q.y,3.)*3.)/16.);
        if(d<uFade && d/uFade<b*.8+.2) discard; }`);
  };
  m.customProgramCacheKey = () => 'leaf' + (opt.side || 0) + kind;
  return m;
}
const leafMat = leafMaterial();
const treeMat = leafMaterial({}, null, 1), bushMat = leafMaterial({}, null, 2);
const leafMat2 = leafMaterial({ side: THREE.DoubleSide });
const solidMat = new THREE.MeshLambertMaterial({ vertexColors: true });
const toonMat = (() => {
  const d = new Uint8Array([120, 175, 226, 255]);
  const t = new THREE.DataTexture(d, 4, 1, THREE.RedFormat); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true;
  return new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: t });
})();
const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
const mesh = (parts, mat = toonMat, shadow = true) => {
  const m = new THREE.Mesh(Array.isArray(parts) ? merge(parts) : parts, mat);
  m.castShadow = shadow; m.receiveShadow = shadow; return m;
};
