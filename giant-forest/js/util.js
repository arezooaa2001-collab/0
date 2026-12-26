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
  wood: 0, coins: 10, axe: 0, pick: 0,
  ore: { stone: 0, iron: 0, gold: 0, gem: 0 }, // what the pickaxe brings home
  smoke: 0, cure: 0,        // smoke bombs and antidotes in the bag
  bite: null,               // after the giant's bite: { p: 0..1 } on the way to becoming a monster
  xp: 0,
  mineScary: false, mineBig: true, cheap: true, // settings: the player's own monster, cheaper helpers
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
/** paint(geo, color | [low, high] | fn, {p,r,s,flex,uv}) -> geometry with colour and sway weight.
    uv: -1 plain colour, 0..1 a leaf card, 2..3 bark (see leafMaterial) */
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
  if (!o.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2).fill(-1), 2));
  return g;
}
function merge(parts) {
  let nv = 0, ni = 0;
  for (const g of parts) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 3), F = new Float32Array(nv), T = new Float32Array(nv * 2).fill(-1);
  const I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let v = 0, k = 0;
  for (const g of parts) {
    const a = g.attributes, n = a.position.count;
    P.set(a.position.array, v * 3); N.set(a.normal.array, v * 3); C.set(a.color.array, v * 3); if (a.flex) F.set(a.flex.array, v); if (a.uv) T.set(a.uv.array, v * 2);
    if (g.index) for (let i = 0; i < g.index.count; i++) I[k++] = g.index.getX(i) + v;
    else for (let i = 0; i < n; i++) I[k++] = i + v;
    v += n;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.setAttribute('flex', new THREE.BufferAttribute(F, 1));
  g.setAttribute('uv', new THREE.BufferAttribute(T, 2));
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
const U = { time: { value: 0 }, wind: { value: 1 }, giant: { value: new THREE.Vector4(0, 0, 0, 0) }, fade: { value: 0 }, cut: { value: 0 }, aa: { value: .5 }, duck: { value: 0 }, me: { value: new THREE.Vector4(0, 0, 0, 0) }, wet: { value: 0 }, flash: { value: 0 }, nite: { value: 0 }, rim: { value: new THREE.Color('#9fd0ff') } };

/* one small picture: broad leaves on the left half, pine needles on the right */
const leafTex = (() => {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d'); let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 34; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 44, px = 64 + Math.cos(a) * d, py = 64 + Math.sin(a) * d, l = 13 + r() * 9, v = Math.floor(165 + r() * 90); x.save(); x.translate(px, py); x.rotate(a + r() * 1.6 - .8); x.fillStyle = `rgb(${v},${v},${v})`; x.beginPath(); x.moveTo(-l, 0); x.quadraticCurveTo(0, -l * .72, l, 0); x.quadraticCurveTo(0, l * .72, -l, 0); x.fill(); x.strokeStyle = `rgba(90,90,90,.55)`; x.lineWidth = 1.4; x.beginPath(); x.moveTo(-l * .8, 0); x.lineTo(l * .85, 0); x.stroke(); x.restore(); }
  for (let i = 0; i < 150; i++) { const k = r(), px = 192 + (r() - .5) * 92 * (1 - k * .55), py = 8 + k * 78, l = 26 + r() * 26, a = (px - 192) / 60 + (r() - .5) * .7, v = Math.floor(150 + r() * 105); x.strokeStyle = `rgb(${v},${v},${v})`; x.lineWidth = 2.6; x.lineCap = 'round'; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.sin(a) * l, py + Math.cos(a) * l * .8); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 2; t.generateMipmaps = true; return t;
})();
const LEAFTEX = { value: leafTex };
/** flat cards of leaves standing out of a list of [x, y, z, r, squash] balls: this is what makes a crown look like leaves */
function leafCards(balls, per, size, col, flex = .18, needle = 0) {
  const P = [], N = [], C = [], F = [], T = [], I = [], d = new THREE.Vector3(), t = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Color();
  balls.forEach(([x, y, z, r, sy = .82], q) => { const n = Math.round(per * r * r); for (let i = 0; i < n; i++) {
    const v = 1 - 1.72 * (i + .5) / n, a = i * 2.39996 + q, s = Math.sqrt(1 - v * v); d.set(Math.cos(a) * s, v, Math.sin(a) * s); const h1 = hash(i, q, 91), h2 = hash(i, q, 92), h3 = hash(i, q, 93), px = x + d.x * r * 1.02, py = y + d.y * r * sy * 1.02, pz = z + d.z * r * 1.02;
    t.set(h1 - .5, h2 - .5, h3 - .5).cross(d).normalize(); b.crossVectors(d, t).addScaledVector(d, (h1 - .5) * 1.1).normalize(); t.addScaledVector(d, (h2 - .5) * 1.1).normalize(); if (needle) { b.set(d.x * .55, -1, d.z * .55).normalize().negate(); t.crossVectors(b, d).normalize(); }
    const w = size * (.75 + .6 * h3), k = P.length / 3; for (const [u, e] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(px + (t.x * u + b.x * e) * w, py + (t.y * u + b.y * e) * w, pz + (t.z * u + b.z * e) * w); N.push(d.x, d.y * .8 + .25, d.z); col(c, px, py, pz); const m = .9 + .28 * h2 + e * .05; C.push(c.r * m, c.g * m, c.b * m); F.push(flex * (1 + e * .25)); T.push(needle ? .5 + (u + 1) * .245 + .005 : (u + 1) * .245 + .005, (e + 1) / 2 * .98 + .01); }
    I.push(k, k + 1, k + 2, k, k + 2, k + 3, k, k + 2, k + 1, k, k + 3, k + 2);
  } });
  const g = new THREE.BufferGeometry(); for (const [n, a, s] of [['position', P, 3], ['normal', N, 3], ['color', C, 3], ['flex', F, 1], ['uv', T, 2]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); g.setIndex(I); return g;
}
const NOISE = `float h2(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float vnw(vec2 p,float w){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);float a=mod(i.x,w),b=mod(i.x+1.,w);return mix(mix(h2(vec2(a,i.y)),h2(vec2(b,i.y)),f.x),mix(h2(vec2(a,i.y+1.)),h2(vec2(b,i.y+1.)),f.x),f.y);}
`;

/* colours are read inside the triangle, never past its edge (else dotted lines run along trunks) */
const CEN = 'WebGL2RenderingContext' in window ? 'centroid ' : '';
for (const k of ['color_pars_vertex', 'color_pars_fragment', 'normal_pars_vertex', 'normal_pars_fragment']) THREE.ShaderChunk[k] = THREE.ShaderChunk[k].replace(/varying/g, CEN + 'varying');
/** foliage material: wind sway, bends away from the giant, melts away in front of the camera */
function leafMaterial(opt = {}, lag = null, kind = 0) { // kind 1: tree, 2: bush (these shrink out of the camera's way)
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, ...opt });
  const L = lag || { value: new THREE.Vector3() };
  m.userData.lag = L; m.alphaToCoverage = true; // with several samples per pixel this is smooth see-through
  m.onBeforeCompile = s => {
    s.uniforms.uTime = U.time; s.uniforms.uWind = U.wind; s.uniforms.uGiant = U.giant; s.uniforms.uFade = U.fade; s.uniforms.uCut = U.cut; s.uniforms.uDuck = U.duck; s.uniforms.uLag = L; s.uniforms.uMe = U.me; s.uniforms.uLeaf = LEAFTEX; s.uniforms.uWet = U.wet;
    s.vertexShader = 'attribute float flex;uniform float uTime,uWind,uCut,uDuck;uniform vec4 uGiant,uMe;uniform vec3 uLag;' + CEN + 'varying vec2 vLf;\n' + s.vertexShader.replace('#include <begin_vertex>', `
      vec3 transformed = vec3(position); vLf = uv;
      #ifdef USE_INSTANCING
        mat4 mI = instanceMatrix; vec3 ip = mI[3].xyz; float isc = length(mI[1].xyz);
      #else
        mat4 mI = modelMatrix; vec3 ip = mI[3].xyz; float isc = 1.0;
      #endif
      float ph = ip.x*.13 + ip.z*.17;
      vec2 sw = vec2(sin(uTime*1.25+ph), cos(uTime*1.05+ph*1.3))*.55 + vec2(sin(uTime*2.9+ph*3.+position.y), cos(uTime*3.3+position.x*2.))*.22;
      float gust = sin(ip.x*.05+ip.z*.035-uTime*1.5)*.5+.5;
      vec2 off = (sw*(.6+gust*.7) + vec2(.5,.36)*gust*uWind*.7) * flex * uWind;
      #ifdef USE_INSTANCING
        vec2 gd = ip.xz - uGiant.xz; float gl = length(gd);
        off += gd/max(gl,.1) * smoothstep(9.,2.5,gl) * uGiant.w * (flex*5.+position.y*position.y*.012);
        vec2 md = ip.xz - uMe.xz; float ml = length(md); if(uMe.w>1.) off += md/max(ml,.1) * smoothstep(8.,2.,ml) * .5 * (flex*5.+position.y*position.y*.012); else off += md/max(ml,.05) * smoothstep(1.25,.15,ml) * flex * 3.2;
      #endif
      vec3 lw = vec3(off.x,0.,off.y)/isc;
      transformed += vec3(dot(lw,normalize(mI[0].xyz)),dot(lw,normalize(mI[1].xyz)),dot(lw,normalize(mI[2].xyz)));
      transformed += uLag * position.y*position.y*.01;
      ${kind ? `#ifdef USE_INSTANCING
        float cd = distance(ip.xz, cameraPosition.xz); if(uCut>0.) transformed *= smoothstep(uCut*.88,uCut,cd);${kind === 2 ? ' else if(uDuck>0.) transformed *= smoothstep(1.5,3.1,cd);' : ''}
      #endif` : ''}`);
    s.uniforms.uAA = U.aa;
    s.fragmentShader = 'uniform vec4 uMe;uniform float uFade,uWet,uAA;uniform sampler2D uLeaf;' + CEN + 'varying vec2 vLf;float cov=1.;\n' + NOISE + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      if(vLf.x>1.5){ float bx=fract(vLf.x); float n=vnw(vec2(bx*18.,vLf.y*1.9),18.), m=vnw(vec2(bx*46.,vLf.y*8.),46.); diffuseColor.rgb*=(.5+.66*smoothstep(.12,.62,n)+.3*(m-.5))*(1.-.3*uWet); }
      else if(vLf.x>=0.){ vec4 lt=texture2D(uLeaf,vLf); cov*=clamp((lt.a-.42)/max(fwidth(lt.a),.02)+.5,0.,1.); if(cov<uAA) discard; diffuseColor.rgb*=.5+.72*lt.r; }
      else if(vLf.x<-5.){ vec2 wp=vec2(vLf.x+20.,vLf.y); float wr=length(wp), wf=fwidth(wr)*140., g=.5+.5*sin((wr+.03*vn(wp*7.+31.))*140.), k=1.-smoothstep(.5,2.4,wf); diffuseColor.rgb*=mix(vec3(1.),vec3(.7,.5,.32),mix(.25,g*g*g,k)*.62)*mix(vec3(.88,.74,.58),vec3(1.),smoothstep(0.,.32,wr))*(.93+.14*vn(wp*vec2(38.,9.))); }`).replace('#include <clipping_planes_fragment>', `
      #include <clipping_planes_fragment>
      if(uMe.w>1.){ vec3 mp=(viewMatrix*vec4(uMe.x,uMe.y+4.8,uMe.z,1.)).xyz, fp=-vViewPosition; float ch=dot(fp,mp)/dot(mp,mp); if(ch<.97) cov*=smoothstep(.72,1.12,length(fp-mp*ch)/(5.4*ch+.6)); }
      if(uFade>0.) cov*=smoothstep(.25,1.,length(vViewPosition)/uFade);
      if(cov<uAA) discard;`).replace('#include <opaque_fragment>', 'gl_FragColor=vec4(outgoingLight,cov);');
  };
  m.customProgramCacheKey = () => 'leaf' + (opt.side || 0) + kind;
  return m;
}
/** shadows of leaf cards must have holes too */
const leafDepth = (() => { const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); m.onBeforeCompile = s => { s.uniforms.uLeaf = LEAFTEX; s.uniforms.uTime = U.time; s.uniforms.uWind = U.wind; s.vertexShader = 'attribute float flex;uniform float uTime,uWind;varying vec2 vLf;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLf=uv; transformed.x+=sin(uTime*1.25+position.y)*flex*uWind*.4;'); s.fragmentShader = 'uniform sampler2D uLeaf;varying vec2 vLf;\n' + s.fragmentShader.replace('#include <map_fragment>', 'if(vLf.x>=0.&&vLf.x<1.5&&texture2D(uLeaf,vLf).a<.42) discard;'); }; return m; })();
const leafMat = leafMaterial();
const treeMat = leafMaterial({}, null, 1), bushMat = leafMaterial({}, null, 2);
const leafMat2 = leafMaterial({ side: THREE.DoubleSide });
const solidMat = new THREE.MeshLambertMaterial({ vertexColors: true });
const toonMat = (() => {
  // four tones with a short soft step between them: a hard step draws little stairs on round shapes
  const v = [120, 175, 226, 255], d = Uint8Array.from({ length: 128 }, (_, i) => { const x = i / 32, k = Math.min(3, Math.floor(x + .5)), f = clamp((x + .5 - k - .5) / .24 + .5); return k < 1 ? v[0] : lerp(v[k - 1], v[k], f * f * (3 - 2 * f)); });
  const t = new THREE.DataTexture(d, 128, 1, THREE.RedFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return toonMaterial(t);
})();
/** soft cartoon shading with a rim of sky light around every silhouette */
function toonMaterial(t) {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: t }), tint = { value: new THREE.Color('#ffffff') }, glow = { value: new THREE.Color(0) }; m.userData.tint = tint; m.userData.glow = glow;
  m.onBeforeCompile = s => { s.uniforms.uRim = U.rim; s.uniforms.uTint = tint; s.uniforms.uGlow = glow; s.fragmentShader = 'uniform vec3 uRim,uTint,uGlow;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=uTint;').replace('#include <opaque_fragment>', 'float rm=1.-clamp(dot(normalize(normal),normalize(vViewPosition)),0.,1.); outgoingLight+=uRim*pow(rm,3.2)*.42*(.35+diffuseColor.rgb)+uGlow*(.12+pow(rm,2.)); \n#include <opaque_fragment>'); };
  m.customProgramCacheKey = () => 'toon-rim'; return m;
}
const newToon = () => toonMaterial(toonMat.gradientMap);
/* real metal and crystal: these reflect a small painted sky */
const metalMat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .92, roughness: .28 });
const gemMat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .1, roughness: .05, emissive: '#1fa8d8', emissiveIntensity: .55, flatShading: true });
const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0, roughness: .95, flatShading: true });
function makeEnv(R) {
  const sc = new THREE.Scene(), g = new THREE.SphereGeometry(10, 24, 16), p = g.attributes.position, c = new Float32Array(p.count * 3), a = new THREE.Color('#dff2ff'), b = new THREE.Color('#5fa0c8'), d = new THREE.Color('#3f5a2c');
  for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 10; if (y < 0) _c.copy(d).lerp(a, clamp(1 + y * 7)); else _c.copy(a).lerp(b, y); c.set([_c.r, _c.g, _c.b], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); sc.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const s = new THREE.Mesh(new THREE.SphereGeometry(1.5, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 8, 6) })); s.position.set(5, 6, 4); sc.add(s); const f = new THREE.PMREMGenerator(R), t = f.fromScene(sc, .02).texture; f.dispose(); for (const m of [metalMat, gemMat]) { m.envMap = t; m.needsUpdate = true; } return t;
}
const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
const mesh = (parts, mat = toonMat, shadow = true) => {
  const m = new THREE.Mesh(Array.isArray(parts) ? merge(parts) : parts, mat);
  m.castShadow = shadow; m.receiveShadow = shadow; return m;
};
