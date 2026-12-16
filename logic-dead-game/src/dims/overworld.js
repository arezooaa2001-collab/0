// The main open world: 7x7 km of regions, streamed in 250 m chunks
import * as THREE from 'three';
import { Water } from 'three/examples/jsm/objects/Water.js';
import { G } from '../core/ctx.js';
import { Dimension } from './base.js';
import { mulberry, smooth, fbm2, ridge2, vnoise2, hash2, clamp, disposeTree, rand, pick } from '../core/util.js';
import { TEX, mat, BOXB } from '../world/textures.js';
import { buildLandmarks } from '../world/structures.js';
import { Grass } from '../world/grass.js';
import { floraGeos, floraLow, floraMaterial } from '../world/flora.js';
import { propGeos, propMaterial, blockSlots, propHash } from '../world/props.js';
import { simpleCarGeo, simpleMat } from '../entities/vehicles.js';

export const CELL = 1000, CH = 250;
const WALK_H = 0.14, WALK_RING = [[8, 8, 92, 12], [8, 88, 92, 92], [8, 12, 12, 88], [88, 12, 92, 88]];
export const REGIONS = {
  main: { name: 'شهر قابلمه (شهر اصلی)', city: 1, col: '#f0b44c' },
  luxury: { name: 'شهر مدرن و لوکس', city: 1, col: '#5fb8ff' },
  golden: { name: 'شهر طلایی', city: 1, col: '#ffd700' },
  cars: { name: 'شهر ماشین‌ها و پارکینگ عظیم', city: 1, col: '#ff6b6b' },
  party: { name: 'منطقه جشن جهانی، هتل و رستوران', city: 1, col: '#ff4fd8' },
  factory: { name: 'کارخانه پول‌سازی', city: 1, col: '#4caf50' },
  robots: { name: 'شهر ربات‌ها', city: 1, col: '#9fa8da' },
  contest: { name: 'مرکز مسابقات رپ و امتحانات غول‌آسا', city: 1, col: '#ff9800' },
  forest: { name: 'جنگل انبوه', col: '#2e7d32' },
  mount: { name: 'کوهستان برفی', col: '#8d8d8d' },
  desert: { name: 'بیابان بی‌انتها', col: '#e6c27a' },
  sea: { name: 'دریای آبی', col: '#1e6fb8' },
};
const GRID = [
  'sea sea sea sea sea sea sea',
  'sea mount mount mount mount sea sea',
  'sea forest forest contest robots sea sea',
  'sea forest golden main luxury sea sea',
  'sea desert cars party factory desert sea',
  'sea desert desert desert desert desert sea',
  'sea sea sea sea sea sea sea',
].map(r => r.split(' '));
export function typeAt(i, j) { if (i < -3 || i > 3 || j < -3 || j > 3) return 'sea'; return GRID[j + 3][i + 3]; }
export const cellOf = (x, z) => [Math.round(x / CELL), Math.round(z / CELL)];
export const regionTypeAt = (x, z) => { const [i, j] = cellOf(x, z); return typeAt(i, j); };

const STYLE = {
  main: { hmin: 8, hmax: 60, cols: [0xe8d5b7, 0xd98c6a, 0xf2e8cf, 0xa8c5da, 0xc9b79c, 0xe9b44c, 0x9ec1a3, 0xd4a5a5], park: 0.14, split: [1, 2, 4] },
  luxury: { hmin: 60, hmax: 320, cols: [0x8fb8d8, 0x5f7f99, 0xc8d8e8, 0x2f4f6f, 0xa0c4c8, 0xe0e8f0], park: 0.1, split: [1, 1, 2] },
  golden: { hmin: 15, hmax: 110, cols: [0xffd36b, 0xf5c542, 0xe8b130, 0xfff0a0], park: 0.12, split: [1, 2], gold: 1 },
  cars: { hmin: 8, hmax: 30, cols: [0xd0d0d0, 0xff6b6b, 0x4a4a4a, 0xffffff, 0x3a86ff], park: 0.05, split: [1, 2] },
  party: { hmin: 10, hmax: 70, cols: [0xff9ad5, 0xffd6a5, 0xcaffbf, 0x9bf6ff, 0xbdb2ff, 0xffc6ff], park: 0.12, split: [1, 2, 4] },
  factory: { hmin: 10, hmax: 35, cols: [0x8d99ae, 0x6c757d, 0xadb5bd, 0x5c677d, 0x7f5539], park: 0.05, split: [1, 2] },
  robots: { hmin: 25, hmax: 180, cols: [0x9fa8da, 0x607d8b, 0xb0bec5, 0x37474f, 0x80deea], park: 0.06, split: [1, 2] },
  contest: { hmin: 10, hmax: 50, cols: [0xffb74d, 0xff8a65, 0xfff176, 0xaed581, 0x81d4fa], park: 0.12, split: [1, 2, 4] },
};
// reserved blocks [bi0,bj0,bi1,bj1] per region for landmarks
export const RESERVED = {
  main: [[4, 5, 4, 5], [5, 4, 5, 4], [6, 6, 6, 6]],
  party: [[4, 4, 5, 5], [7, 3, 7, 4], [2, 4, 2, 4], [6, 4, 6, 4]],
  cars: [[4, 4, 5, 5], [3, 6, 3, 6]],
  factory: [[4, 4, 5, 5]],
  contest: [[3, 4, 4, 5], [6, 4, 7, 5], [5, 7, 5, 7]],
  robots: [[5, 5, 5, 5]], golden: [[5, 5, 5, 5]], luxury: [[5, 5, 5, 5]],
};

export function buildingMaterial(U) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0.02 });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'attribute vec4 aMeta;\nvarying vec4 vMeta;\nvarying vec3 vWP;\nvarying vec3 vWN;\nvarying vec3 vLoc;\nvarying vec3 vScl;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vMeta = aMeta; vec4 _wp = modelMatrix * instanceMatrix * vec4(position,1.0); vWP = _wp.xyz; vWN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
      vLoc = position; vScl = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));`);
    sh.fragmentShader = `uniform float uNight; uniform float uStyle; uniform float uTime; uniform float uLights;
varying vec4 vMeta; varying vec3 vWP; varying vec3 vWN; varying vec3 vLoc; varying vec3 vScl;
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
float box2(vec2 p, vec2 a, vec2 b){ return step(a.x,p.x)*step(p.x,b.x)*step(a.y,p.y)*step(p.y,b.y); }
float aas(float e, float x, float w){ return smoothstep(e - w, e + w, x); }
float boxA(vec2 p, vec2 a, vec2 b, vec2 w){ return aas(a.x,p.x,w.x)*(1.0-aas(b.x,p.x,w.x))*aas(a.y,p.y,w.y)*(1.0-aas(b.y,p.y,w.y)); }
` + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 N0 = normalize(vWN); float side = step(abs(N0.y), 0.5);
        float sd = floor(vMeta.z * 997.0 + 0.5) / 997.0; /* quantized: hashing an interpolated value would sparkle */ float r1 = h21(vec2(sd*91.7, 1.3)), r2 = h21(vec2(sd*37.1, 7.9)), r3 = h21(vec2(sd*13.3, 3.1));
        bool onX = abs(N0.x) > 0.5; float faceW = onX ? vScl.z : vScl.x; float Hb = vScl.y;
        float u = ((onX ? vLoc.z : vLoc.x) + 0.5) * faceW; float y = vLoc.y * Hb; float edgeD = min(u, faceW - u); float topD = Hb - y;
        float fw = length(fwidth(vWP)); float aa = 1.0 - smoothstep(0.006, 0.028, fw); float mid = 1.0 - smoothstep(0.04, 0.16, fw);
        float ws = vMeta.w; float wallT = floor(r1 * 3.0); // 0 concrete panels, 1 brick, 2 plaster/stone
        float gf = 4.6, fh = 3.3 + r2 * 0.6, pil = Hb > 9.0 ? 0.7 : 0.35, par = Hb > 9.0 ? 1.2 : 0.6;
        float span = max(faceW - 2.0 * pil, 0.5), wwant = ws > 1.5 ? 1.6 : ws > 0.5 ? 2.0 : 2.7 + r3 * 0.9;
        float nW = max(1.0, floor(span / wwant)), cw = span / nW, uu = u - pil;
        vec2 cell = vec2(floor(uu / cw), floor((y - gf) / fh)); vec2 ff = vec2(fract(uu / cw), fract((y - gf) / fh)); vec2 fwc = max(fwidth(vec2(uu / cw, (y - gf) / fh)) * 0.8, vec2(1e-4));
        float upper = step(gf, y) * step(par, topD) * step(pil, edgeD) * side;
        float wx = ws > 1.5 ? 0.03 : ws > 0.5 ? 0.12 : 0.2, wy0 = ws > 1.5 ? 0.06 : 0.27, wy1 = ws > 1.5 ? 0.97 : 0.86;
        float isWin = upper * boxA(ff, vec2(wx, wy0), vec2(1.0 - wx, wy1), fwc);
        float fr = ws > 1.5 ? 0.0 : 0.035; float isFrame = upper * boxA(ff, vec2(wx - fr, wy0 - fr * 1.6), vec2(1.0 - wx + fr, wy1 + fr), fwc) * (1.0 - isWin) * mid;
        float sill = upper * boxA(ff, vec2(wx - 0.05, wy0 - 0.07), vec2(1.0 - wx + 0.05, wy0 - fr * 1.6), fwc) * step(ws, 1.5) * mid;
        float mull = (isWin * (1.0 - aas(0.01, abs(ff.x - 0.5), fwc.x)) * step(ws, 0.5) * step(cw, 4.0) + isWin * (1.0 - aas(0.012, abs(ff.y - 0.62), fwc.y)) * step(ws, 0.5)) * mid;
        mull = min(mull, 1.0);
        float slab = upper * (1.0 - aas(0.075, ff.y, fwc.y)) * step(ws, 1.5) * mid;
        // ground floor: shop fronts, awnings and sign band
        float shopW = 4.2, sfx = fract(u / shopW), sid = floor(u / shopW);
        float gfl = side * step(y, gf) * step(pil, edgeD);
        float isShop = gfl * box2(vec2(sfx, y), vec2(0.07, 0.35), vec2(0.93, 3.25)) * step(0.25, h21(vec2(sid, sd * 9.0)));
        float isDoor = gfl * box2(vec2(sfx, y), vec2(0.38, 0.0), vec2(0.62, 2.6)) * (1.0 - step(0.25, h21(vec2(sid, sd * 9.0))));
        float awn = gfl * step(3.4, y) * step(y, 3.95) * step(0.5, h21(vec2(sid + 3.0, sd)));
        float signB = gfl * step(3.95, y) * step(y, 4.5);
        float isPar = side * step(topD, par); float cornice = side * step(topD, par) * step(par - 0.22, topD);
        float isPil = side * (1.0 - step(pil, edgeD)) * step(0.0, y);
        // wall material
        vec3 base = diffuseColor.rgb;
        if (uStyle > 0.5 && uStyle < 1.5) base = mix(base, vec3(1.0,0.72,0.86) + 0.25*vec3(h21(vec2(sd)), h21(vec2(sd+3.0)), 0.6), 0.75);
        if (uStyle > 2.5) base = 0.55 + 0.45*cos(6.28*(vWP.y*0.008 + uTime*0.08 + sd + vec3(0.0,0.33,0.67)));
        if (vMeta.x > 0.5) base = vec3(1.0,0.77,0.28);
        float bump = 0.0, wallRough = 0.85;
        float nz = vn(vec2(u, y) * 1.7 + sd * 40.0) * 0.6 + vn(vec2(u, y) * 0.35) * 0.4;
        if (wallT < 0.5) { // concrete panels
          vec2 pj = abs(fract(vec2(u / 3.0, y / 1.5)) - 0.5); float joint = (1.0 - step(0.485, max(pj.x * 1.0, 0.0))) ; joint = step(0.488, max(pj.x, pj.y));
          base *= 0.92 + nz * 0.16 - joint * 0.12 * aa; bump -= joint * 0.4 * aa; wallRough = 0.82;
        } else if (wallT < 1.5) { // brick
          float bh = 0.075, bw = 0.24, row = floor(y / bh); vec2 bf = vec2(fract(u / bw + 0.5 * mod(row, 2.0)), fract(y / bh));
          float mort = 1.0 - box2(bf, vec2(0.05, 0.12), vec2(0.95, 0.88)); float bv = h21(vec2(floor(u / bw + 0.5 * mod(row, 2.0)), row));
          vec3 brick = base * (0.82 + bv * 0.3); base = mix(base * (0.9 + nz * 0.2), mix(brick, vec3(0.78, 0.76, 0.72), mort), aa); bump -= mort * 0.35 * aa; wallRough = 0.92;
        } else { // plaster / stone courses
          float course = 1.0 - step(0.04, fract(y / 0.6)); base *= 0.94 + nz * 0.12 - course * 0.06 * aa; bump -= course * 0.25 * aa; wallRough = 0.78;
        }
        base *= 1.0 - vMeta.y*0.6*(0.6+0.4*h21(floor(vWP.xz*0.4+vWP.y*0.3)));
        // weathering: dirt at street level, streaks below sills
        base *= mix(0.72, 1.0, smoothstep(0.0, 1.6, y)) * (1.0 - side * upper * (1.0 - isWin) * smoothstep(0.25, 0.0, ff.y) * 0.08 * vn(vec2(u * 4.0, 1.0)));
        vec3 trim = vMeta.x > 0.5 ? vec3(1.0, 0.84, 0.4) : mix(vec3(0.86, 0.85, 0.82), base * 1.25, 0.25);
        vec3 frameC = vMeta.x > 0.5 ? vec3(1.0, 0.8, 0.3) : (r2 > 0.6 ? vec3(0.12, 0.12, 0.13) : vec3(0.78, 0.79, 0.8));
        vec3 col = base;
        col = mix(col, trim, max(max(slab, sill), cornice) * 0.85);
        col = mix(col, base * 1.1, isPil * 0.6); col = mix(col, base * 0.92, isPar * (1.0 - cornice));
        col = mix(col, frameC, max(isFrame, mull));
        // glass: interior variation (dark rooms, curtains, blinds) + night lights
        float wid = h21(cell + sd * 13.0); float curtain = step(0.72, wid); float blinds = step(0.55, wid) * (1.0 - curtain);
        vec3 glassT = vMeta.x > 0.5 ? vec3(0.45, 0.33, 0.1) : (uStyle > 1.5 && uStyle < 2.5 ? vec3(0.3,0.6,0.9) : mix(vec3(0.06, 0.09, 0.12), vec3(0.12, 0.16, 0.2), r3));
        vec3 inside = curtain > 0.5 ? mix(vec3(0.85, 0.78, 0.62), vec3(0.6, 0.7, 0.8), h21(cell * 1.7)) * 0.55 : glassT;
        if (blinds > 0.5) inside = mix(glassT, vec3(0.7, 0.7, 0.66) * 0.5, mix(0.5, step(0.5, fract(ff.y * 14.0)), aa));
        float isLit = isWin * (1.0 - mull) * step(0.48, h21(cell + sd*13.0 + 0.5)) * max(uNight, uLights);
        float shopLit = isShop * max(uNight, uLights);
        vec3 shopC = mix(vec3(0.08, 0.09, 0.1), vec3(0.55, 0.5, 0.42), 0.25);
        col = mix(col, inside, isWin * (1.0 - mull) * (1.0 - isLit * 0.7));
        col = mix(col, shopC, isShop); col = mix(col, vec3(0.16, 0.12, 0.09), isDoor);
        vec3 awnC = 0.5 + 0.45 * cos(6.28 * (h21(vec2(sid, sd)) + vec3(0.0, 0.33, 0.67)));
        col = mix(col, awnC * (0.8 + 0.2 * step(0.5, fract(u * 1.4))), awn);
        col = mix(col, mix(vec3(0.15), awnC * 0.7, 0.5), signB * step(0.4, h21(vec2(sid, sd + 1.0))));
        float isGlass = max(isWin * (1.0 - mull) * (1.0 - curtain * 0.7), isShop);
        bump += isPil * 0.5 + (slab + sill + cornice) * 0.6 + isFrame * 0.25 - isWin * 0.9 - isShop * 0.6 - isDoor * 0.5 + awn * 0.8;
        // roof: gravel + parapet cap
        if (N0.y > 0.5) { float er = min((0.5 - abs(vLoc.x)) * vScl.x, (0.5 - abs(vLoc.z)) * vScl.z); float cap = 1.0 - step(0.45, er);
          col = mix(base * 0.5 * (0.85 + 0.3 * vn(vWP.xz * 3.0)), trim * 0.9, cap); bump = vn(vWP.xz * 6.0) * 0.4 + cap * 0.6; isGlass = 0.0; wallRough = 0.95; }
        if (uStyle > 1.5 && uStyle < 2.5) col = mix(col, vec3(0.55,0.85,1.0), 0.6);
        diffuseColor.rgb = col;
        float isWinF = isGlass; float _bump = bump * 0.035 * mid;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(wallRough, mix(0.22, 0.05, mid), isWinF); roughnessFactor = mix(roughnessFactor, 0.35, max(isFrame, mull) * (1.0 - isWinF));
        if (vMeta.x > 0.5) roughnessFactor = mix(0.24, 0.08, isWinF); if (uStyle > 1.5 && uStyle < 2.5) roughnessFactor = 0.04;`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = mix(0.02, 0.9, isWinF); metalnessFactor = max(metalnessFactor, max(isFrame, mull) * 0.6 * step(r2, 0.6));
        if (vMeta.x > 0.5) metalnessFactor = 1.0; if (uStyle > 1.5 && uStyle < 2.5) metalnessFactor = 0.95;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 sX = dFdx(-vViewPosition), sY = dFdy(-vViewPosition); float dBx = dFdx(_bump), dBy = dFdy(_bump);
          vec3 R1 = cross(sY, normal), R2 = cross(normal, sX); float fDet = dot(sX, R1) * faceDirection;
          vec3 vGrad = sign(fDet) * (dBx * R1 + dBy * R2); vec3 nn = abs(fDet) * normal - vGrad; normal = normalize(mix(normal, normalize(nn), mid)); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += isLit * mix(vec3(1.0,0.78,0.45), vec3(0.75,0.85,1.0), step(0.8, h21(cell*7.7))) * (0.6 + 0.9*h21(cell*3.1));
        totalEmissiveRadiance += shopLit * vec3(1.0, 0.86, 0.6) * 1.2 + isShop * vec3(0.9, 0.8, 0.6) * 0.06;
        totalEmissiveRadiance += signB * max(uNight, uLights) * awnC * 1.4 * step(0.4, h21(vec2(sid, sd + 1.0)));`);
  };
  m.customProgramCacheKey = () => 'bld2';
  return m;
}


/** city ground: world-space UVs, asphalt patches & cracks, sidewalk tiles, curb faces, rain puddles, street-lamp light pools */
export function cityGroundMaterial(U) {
  const m = new THREE.MeshStandardMaterial({ map: TEX.city(), roughness: 0.9, metalness: 0 });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'varying vec3 vCW;\nvarying vec3 vCN;\n' + sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      vec4 _cw = vec4(position, 1.0); vec3 _cn = normal;
      #ifdef USE_INSTANCING
        _cw = instanceMatrix * _cw; _cn = mat3(instanceMatrix) * _cn;
      #endif
      _cw = modelMatrix * _cw; vCW = _cw.xyz; vCN = normalize(mat3(modelMatrix) * _cn);
      #ifdef USE_MAP
        vMapUv = vec2(_cw.x / 100.0, -_cw.z / 100.0);
      #endif`);
    sh.fragmentShader = `uniform float uNight; uniform float uWet; uniform float uLights; varying vec3 vCW; varying vec3 vCN;
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
const vec2 LAMPO[6] = vec2[6](vec2(10.0,10.0), vec2(-10.0,10.0), vec2(10.0,-10.0), vec2(-10.0,-10.0), vec2(50.0,10.0), vec2(10.0,50.0));
` + sh.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 L = mod(vCW.xz, 100.0);
        float inB = step(8.0,L.x)*step(L.x,92.0)*step(8.0,L.y)*step(L.y,92.0), lot = step(12.0,L.x)*step(L.x,88.0)*step(12.0,L.y)*step(L.y,88.0);
        float walk = inB * (1.0 - lot), road = 1.0 - inB, vert = 1.0 - step(0.5, vCN.y);
        float fwc = length(fwidth(vCW)); float fine = 1.0 - smoothstep(0.008, 0.05, fwc);
        float patchN = vn(vCW.xz * 0.06) * 0.6 + vn(vCW.xz * 0.23) * 0.4, grain = vn(vCW.xz * 9.0);
        float paint = step(0.62, dot(diffuseColor.rgb, vec3(0.33)));
        vec3 cc = diffuseColor.rgb;
        cc *= mix(1.0, 0.84 + patchN * 0.3, road * (1.0 - paint));
        cc *= mix(1.0, 0.9 + grain * 0.2, fine);
        float crack = road * (1.0 - smoothstep(0.0, 0.025, abs(vn(vCW.xz * 0.45 + 3.0) - 0.5))) * 0.4 * fine;
        cc *= 1.0 - crack;
        vec2 tf = abs(fract(vCW.xz) - 0.5); float groove = smoothstep(0.46, 0.49, max(tf.x, tf.y)) * walk;
        cc *= 1.0 - groove * 0.2 * fine; cc *= mix(1.0, 0.93 + h21(floor(vCW.xz)) * 0.14, walk);
        cc = mix(cc, vec3(0.6, 0.59, 0.56) * (0.88 + grain * 0.24), vert);
        float pud = smoothstep(0.55, 0.66, vn(vCW.xz * 0.045) * 0.7 + vn(vCW.xz * 0.21) * 0.3) * uWet * (1.0 - vert);
        float wetAll = uWet * (1.0 - vert);
        cc *= 1.0 - wetAll * 0.3 - pud * 0.15;
        diffuseColor.rgb = cc;
        float _cb = (road * grain * 0.35 - groove * 0.7 - crack * 2.0) * fine * (1.0 - pud);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(mix(0.93, 0.82, walk), 0.55, paint * road); roughnessFactor = mix(roughnessFactor, 0.35, wetAll); roughnessFactor = mix(roughnessFactor, 0.04, pud);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 sX = dFdx(-vViewPosition), sY = dFdy(-vViewPosition); float dBx = dFdx(_cb * 0.02), dBy = dFdy(_cb * 0.02);
          vec3 R1 = cross(sY, normal), R2 = cross(normal, sX); float fDet = dot(sX, R1) * faceDirection;
          vec3 vGrad = sign(fDet) * (dBx * R1 + dBy * R2); normal = normalize(mix(normal, normalize(abs(fDet) * normal - vGrad), fine)); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float lampOn = max(uNight, uLights * 0.35);
        if (lampOn > 0.01) { vec2 c0 = floor(vCW.xz / 100.0) * 100.0; float acc = 0.0;
          for (int gi = 0; gi < 4; gi++) { vec2 gp = c0 + vec2(float(gi - (gi / 2) * 2), float(gi / 2)) * 100.0;
            for (int k = 0; k < 6; k++) { vec2 dd = vCW.xz - gp - LAMPO[k]; acc += exp(-dot(dd, dd) / 70.0); } }
          totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.74, 0.45) * min(acc, 1.6) * 2.4 * lampOn; }`);
  };
  m.customProgramCacheKey = () => 'cityG';
  return m;
}


/** terrain: vertex-colour biome + procedural detail (dirt patches, slope rock with strata, snow line, sand ripples, wet shore) */
export function terrainMaterial(U) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'varying vec3 vTW;\nvarying vec3 vTN;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vTW = (modelMatrix * vec4(position, 1.0)).xyz; vTN = normalize(mat3(modelMatrix) * normal);`);
    sh.fragmentShader = `uniform float uWet; varying vec3 vTW; varying vec3 vTN;
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
` + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 c = diffuseColor.rgb; float fw = length(fwidth(vTW)); float fine = 1.0 - smoothstep(0.02, 0.12, fw), midF = 1.0 - smoothstep(0.15, 0.8, fw);
        float n1 = vn(vTW.xz * 0.07) * 0.65 + vn(vTW.xz * 0.31) * 0.35, n2 = vn(vTW.xz * 1.9), n3 = vn(vTW.xz * 8.0);
        float green = smoothstep(0.02, 0.12, c.g - c.r), sand = smoothstep(0.08, 0.2, c.r - c.b) * (1.0 - green);
        float slope = 1.0 - vTN.y;
        // grass: hue drift + dirt patches
        vec3 g2 = c * vec3(1.0 + (n1 - 0.5) * 0.35, 1.0 + (n2 - 0.5) * 0.18, 0.9);
        g2 = mix(g2, vec3(0.11, 0.07, 0.035), smoothstep(0.32, 0.18, n1) * 0.65);
        c = mix(c, g2, green);
        // sand ripples
        float rip = sin(vTW.x * 0.9 + vTW.z * 0.35 + n1 * 9.0) * 0.5 + 0.5; c *= mix(1.0, 0.93 + rip * 0.1, sand * midF);
        // rock on slopes with strata
        float rock = smoothstep(0.26, 0.42, slope + (n2 - 0.5) * 0.12);
        vec3 rc = vec3(0.19, 0.17, 0.145) * (0.75 + n2 * 0.35) * (0.92 + 0.08 * sin(vTW.y * 2.2 + n1 * 5.0));
        c = mix(c, rc, rock);
        // snow line
        float snow = smoothstep(215.0, 245.0, vTW.y + (n1 - 0.5) * 60.0) * (1.0 - smoothstep(0.45, 0.6, slope));
        c = mix(c, vec3(0.93, 0.95, 1.0) * (0.95 + n3 * 0.05), snow);
        // wet shore
        float shore = 1.0 - smoothstep(-0.2, 0.9, vTW.y);
        #ifdef PARK
          shore = 0.0;
        #endif
        c *= 1.0 - shore * 0.35;
        c *= mix(1.0, 0.86 + n3 * 0.28, fine);
        diffuseColor.rgb = c;
        float _tb = ((n3 - 0.5) * 0.6 * fine + (n2 - 0.5) * 0.8 * midF) * (1.0 + rock * 2.0) * (1.0 - snow * 0.7);
        float _rough = mix(mix(0.96, 0.88, rock), 0.55, snow); _rough = mix(_rough, 0.35, shore);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(_rough, 0.3, uWet * 0.6);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 sX = dFdx(-vViewPosition), sY = dFdy(-vViewPosition); float dBx = dFdx(_tb * 0.06), dBy = dFdy(_tb * 0.06);
          vec3 R1 = cross(sY, normal), R2 = cross(normal, sX); float fDet = dot(sX, R1) * faceDirection;
          vec3 vGrad = sign(fDet) * (dBx * R1 + dBy * R2); normal = normalize(mix(normal, normalize(abs(fDet) * normal - vGrad), midF)); }`);
  };
  m.customProgramCacheKey = () => 'terr2';
  return m;
}

function simpleWaterMaterial(sky) {
  return new THREE.ShaderMaterial({
    transparent: true, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { t: { value: 0 }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, deep: { value: new THREE.Color(0x0b4f7a) }, skyC: { value: new THREE.Color(0x9fd0ff) }, night: { value: 0 }, clean: { value: 1 } }]),
    vertexShader: `varying vec3 vW; #include <fog_pars_vertex>
      void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW=w.xyz; vec4 mvPosition = viewMatrix*w; gl_Position=projectionMatrix*mvPosition; #include <fog_vertex> }`.replace(/#include <fog_pars_vertex>/, '\n#include <fog_pars_vertex>\n').replace(/#include <fog_vertex>/, '\n#include <fog_vertex>\n'),
    fragmentShader: `uniform float t; uniform vec3 sunDir; uniform vec3 deep; uniform vec3 skyC; uniform float night; uniform float clean; varying vec3 vW;
      #include <fog_pars_fragment>
      void main(){
        vec2 p = vW.xz;
        float a = sin(p.x*0.11+t*1.3)+sin(p.y*0.13-t*1.1)+sin((p.x+p.y)*0.07+t*0.7)*0.8+sin(p.x*0.43-p.y*0.31+t*2.3)*0.3;
        float b = cos(p.x*0.12-t*1.2)+cos(p.y*0.1+t*1.4)+cos((p.x-p.y)*0.08+t*0.9)*0.8+cos(p.x*0.37+p.y*0.41-t*2.1)*0.3;
        vec3 n = normalize(vec3(a*0.08, 1.0, b*0.08));
        vec3 v = normalize(cameraPosition - vW);
        float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
        vec3 col = mix(deep * mix(0.55, 1.0, clean), skyC, 0.15 + fres*0.75);
        vec3 h = normalize(normalize(sunDir) + v); col += vec3(1.0,0.95,0.8) * pow(max(dot(n,h),0.0), 180.0) * (1.0-night) * 2.0;
        col *= mix(1.0, 0.25, night);
        gl_FragColor = vec4(col, 0.92);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

export class Overworld extends Dimension {
  constructor() {
    super('earth', 'زمین');
    this.gravity = 22; this.music = 'city'; this.waterLevel = -0.3; this.crowdType = 'auto';
    this.spawn.set(-38, 0, 28); this.spawnYaw = Math.PI;
    this.U = { uWind: { value: 1 }, uWet: { value: 0 }, uNight: G.sky.uNight, uStyle: { value: G.S.world.cityStyle || 0 }, uTime: { value: 0 }, uLights: { value: G.S.world.lightsAll ? 1 : 0 } };
    this.bmat = buildingMaterial(this.U);
    this.chunks = new Map(); this.buildings = []; this.byChunk = new Map(); this.parks = []; this.reservedSet = new Set();
  }
  build() {
    super.build();
    this.genBuildings();
    buildLandmarks(this);
    this.makeWater();
    this.makeTrash();
    this.grass = new Grass(this);
    this.update(0, true);
  }
  grassAt(x, z) {
    const t = regionTypeAt(x, z);
    if (REGIONS[t].city) { const k = this.chunkKey(Math.floor(x / CH), Math.floor(z / CH)); for (const it of (this.byChunk.get(k) || [])) if (it.park && Math.abs(x - it.park.x) < 35 && Math.abs(z - it.park.z) < 35) return G.S.world.candyLand ? 0 : 0.9; return 0; }
    if (t === 'desert' || t === 'sea' || G.S.world.candyLand) return 0;
    const h = this.heightAt(x, z); if (h < 1.6) return 0;
    if (t === 'mount') return h > 150 ? 0 : 0.8 * (1 - smooth(70, 150, h));
    return t === 'forest' ? 0.85 : 0.95;
  }
  // ---------------- terrain
  rawHeight(t, x, z) {
    switch (t) {
      case 'mount': { const r = ridge2(x / 700, z / 700, 5, 3); return 15 + r * r * 360 + fbm2(x / 90, z / 90, 3, 9) * 8; }
      case 'forest': return 6 + fbm2(x / 280, z / 280, 4, 5) * 14 + 6;
      case 'desert': { const d = Math.sin(x / 55 + fbm2(x / 400, z / 400, 3, 2) * 6) * 0.5 + 0.5; return 3 + d * d * 16 * (0.5 + 0.5 * vnoise2(x / 500, z / 500, 4)) + fbm2(x / 150, z / 150, 2, 8) * 4 + 4; }
      case 'sea': return -26 + fbm2(x / 200, z / 200, 3, 6) * 6;
      default: return 0;
    }
  }
  heightAt(x, z) {
    const i = Math.round(x / CELL), j = Math.round(z / CELL), t = typeAt(i, j);
    if (REGIONS[t].city) return 0;
    const lx = x - i * CELL, lz = z - j * CELL, H = CELL / 2, W = t === 'sea' ? 320 : 300;
    let f = 1;
    if (typeAt(i + 1, j) !== t) f = Math.min(f, smooth(0, W, H - lx));
    if (typeAt(i - 1, j) !== t) f = Math.min(f, smooth(0, W, H + lx));
    if (typeAt(i, j + 1) !== t) f = Math.min(f, smooth(0, W, H - lz));
    if (typeAt(i, j - 1) !== t) f = Math.min(f, smooth(0, W, H + lz));
    for (const [di, dj] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) if (typeAt(i + di, j + dj) !== t) f = Math.min(f, smooth(0, W, Math.hypot(H - lx * di, H - lz * dj)));
    if (f <= 0) return 0;
    return this.rawHeight(t, x, z) * f;
  }
  // ---------------- cities
  genBuildings() {
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
      const t = typeAt(i, j), st = STYLE[t]; if (!st) continue;
      const r = mulberry((i + 7) * 131 + (j + 7) * 977), x0 = i * CELL - 500, z0 = j * CELL - 500;
      const res = RESERVED[t] || [];
      for (let bj = 0; bj < 10; bj++) for (let bi = 0; bi < 10; bi++) {
        if (res.some(q => bi >= q[0] && bi <= q[2] && bj >= q[1] && bj <= q[3])) { this.reservedSet.add(`${i},${j},${bi},${bj}`); continue; }
        const lx = x0 + bi * 100 + 12, lz = z0 + bj * 100 + 12;
        if (r() < st.park) { this.parks.push({ x: lx + 38, z: lz + 38, s: 76, seed: r() * 1e6 }); continue; }
        const n = st.split[Math.floor(r() * st.split.length)];
        const cells = n === 1 ? [[0, 0, 76, 76]] : n === 2 ? (r() < 0.5 ? [[0, 0, 37, 76], [39, 0, 37, 76]] : [[0, 0, 76, 37], [0, 39, 76, 37]]) : [[0, 0, 37, 37], [39, 0, 37, 37], [0, 39, 37, 37], [39, 39, 37, 37]];
        for (const [cx, cz, cw, cd] of cells) {
          const m = 2 + r() * 4, w = cw - m * 2 - r() * cw * 0.25, d = cd - m * 2 - r() * cd * 0.25;
          let h = st.hmin + Math.pow(r(), 1.8) * (st.hmax - st.hmin);
          const distC = Math.hypot(i * CELL - (lx + cx + cw / 2), j * CELL - (lz + cz + cd / 2));
          if (t === 'luxury' || t === 'main') h *= 0.6 + 0.8 * (1 - clamp(distC / 700, 0, 1));
          const b = { id: this.buildings.length, x: lx + cx + cw / 2, z: lz + cz + cd / 2, w, d, h: Math.max(6, h), col: st.cols[Math.floor(r() * st.cols.length)], region: t, seed: r(), roof: r(), win: t === 'luxury' || t === 'robots' ? (r() < 0.5 ? 2 : 1) : r() < 0.2 ? 1 : 0 };
          b.goldBase = !!st.gold;
          this.buildings.push(b);
          b.box = this.addBox(b.x - w / 2, 0, b.z - d / 2, b.x + w / 2, b.h, b.z + d / 2, { tag: 'building', ref: b });
          const k = this.chunkKey(Math.floor(b.x / CH), Math.floor(b.z / CH)); if (!this.byChunk.has(k)) this.byChunk.set(k, []); this.byChunk.get(k).push(b);
        }
      }
    }
    for (const p of this.parks) { const k = this.chunkKey(Math.floor(p.x / CH), Math.floor(p.z / CH)); if (!this.byChunk.has(k)) this.byChunk.set(k, []); this.byChunk.get(k).push({ park: p }); }
  }
  isGold(b) { const S = G.S.world; return b.goldBase || S.goldAll || (S.goldRegions || []).includes(b.region) || (S.gold && S.gold[b.id]); }
  isDamaged(b) { return G.S.world.damaged && G.S.world.damaged[b.id] ? 1 : 0; }
  refreshBuildings() { for (const c of this.chunks.values()) if (c.bmesh) this.fillBuildingAttrs(c); if (this.giantB) this.fillBuildingAttrs(this.giantB); }
  chunkKey(ci, cj) { return ci * 1000 + cj; }
  // ---------------- chunk streaming
  update(dt, force) {
    this.U.uTime.value += dt; this.grass?.update(dt);
    const p = G.player ? G.player.pos : this.spawn; const sc = G.player ? Math.max(1, G.player.scale) : 1;
    const R = G.Q.view * Math.min(4, Math.sqrt(sc)) + CH, RD = G.Q.detail * Math.min(3, Math.sqrt(sc));
    const ci0 = Math.floor((p.x - R) / CH), ci1 = Math.floor((p.x + R) / CH), cj0 = Math.floor((p.z - R) / CH), cj1 = Math.floor((p.z + R) / CH);
    const gs = G.player ? G.player.scale : 1; if (!this.giantOn && gs > 40) this.setGiant(true); else if (this.giantOn && gs < 25) this.setGiant(false);
    let budget = force ? 999 : 2; const want = new Set();
    if (!this.giantOn) {
    const list = [];
    for (let ci = ci0; ci <= ci1; ci++) for (let cj = cj0; cj <= cj1; cj++) {
      const cx = (ci + 0.5) * CH, cz = (cj + 0.5) * CH; const d = Math.hypot(cx - p.x, cz - p.z);
      if (d > R) continue; if (Math.abs(cx) > 6000 || Math.abs(cz) > 6000) continue;
      const k = this.chunkKey(ci, cj); want.add(k); list.push([d, ci, cj, k]);
    }
    list.sort((a, b) => a[0] - b[0]);
    for (const [d, ci, cj, k] of list) {
      let c = this.chunks.get(k);
      if (!c) { if (budget-- <= 0) continue; c = this.makeChunk(ci, cj); this.chunks.set(k, c); }
      const wantDetail = d < RD + CH * 0.7;
      if (wantDetail && !c.detail && budget-- > 0) this.makeDetail(c);
      else if (!wantDetail && c.detail && d > RD + CH * 1.2) this.dropDetail(c);
      if (c.detail && c.lodHD) { const ex = Math.max(ci * CH - p.x, 0, p.x - (ci + 1) * CH), ez = Math.max(cj * CH - p.z, 0, p.z - (cj + 1) * CH); const near = G.Q.level >= 2 && Math.hypot(ex, ez) < LOD_NEAR + G.Q.level * 8; if (c.lodNear !== near) { c.lodNear = near; c.lodHD.forEach((m, k) => { m.visible = near; const l = c.lodLD[k]; if (l) l.visible = !near; }); } }
    }
    for (const [k, c] of this.chunks) if (!want.has(k)) { const cx = (c.ci + 0.5) * CH, cz = (c.cj + 0.5) * CH; if (Math.hypot(cx - p.x, cz - p.z) > R + CH * 1.5) { this.dropDetail(c); disposeTree(c.group); this.chunks.delete(k); } }
    }
    // water follows camera
    if (this.water) {
      const cam = G.camera.position; this.water.position.x = Math.round(cam.x / 50) * 50; this.water.position.z = Math.round(cam.z / 50) * 50;
      const u = this.water.material.uniforms;
      if (u.t) { u.t.value += dt; u.sunDir.value.copy(G.sky.sun.position).sub(G.sky.sun.target.position).normalize(); u.skyC.value.copy(G.scene.fog.color); u.night.value = G.sky.night; u.clean.value = G.S.world.cleanSea ? 1 : 0.55; }
      else { u.time.value += dt * 0.6; u.sunDirection.value.copy(G.sky.sun.position).sub(G.sky.sun.target.position).normalize(); }
    }
    if (this.trash) this.trash.visible = !(G.S.world.cleanCity && G.S.world.cleanSea);
    this.trashCity.visible = !G.S.world.cleanCity; this.trashSea.visible = !G.S.world.cleanSea;
    this.landmarksUpdate?.(dt);
    // wet roads while raining, glowing lamp heads and real lights at the two nearest street lamps after dark
    const w = G.S.world.weather; this.U.uWind.value = damp1(this.U.uWind.value, w === 'storm' ? 3.2 : w === 'rain' ? 1.8 : 1, 0.05, dt); this.U.uWet.value = damp1(this.U.uWet.value, w === 'rain' || w === 'storm' ? 1 : 0, w === 'rain' || w === 'storm' ? 0.12 : 0.03, dt);
    const night = Math.max(G.sky.night, this.U.uLights.value ? 0.35 : 0); mat('lamp').emissiveIntensity = night * 6; mat('lamp').emissive.setHex(0xffc878);
    if (!this.lampLights) { this.lampLights = [0, 1].map(() => { const l = new THREE.PointLight(0xffc27a, 0, 26, 1.6); l.castShadow = false; this.root.add(l); return l; }); this.lampT = 0; }
    this.lampT -= dt;
    if (this.lampT < 0) { this.lampT = 0.3; const pp = G.player ? G.player.pos : this.spawn; const cand = [];
      if (night > 0.02 && this.isCity(pp.x, pp.z) && pp.y < 60) { const gx = Math.floor(pp.x / 100) * 100, gz = Math.floor(pp.z / 100) * 100;
        for (let a = 0; a <= 1; a++) for (let b = 0; b <= 1; b++) for (const [dx, dz] of LAMP_OFS) { const x = gx + a * 100 + dx, z = gz + b * 100 + dz; cand.push([Math.hypot(x - pp.x, z - pp.z), x, z]); }
        cand.sort((p, q) => p[0] - q[0]); }
      this.lampLights.forEach((l, k) => { const c = cand[k]; if (c && c[0] < 45) { l.position.set(c[1], 6.6, c[2]); l.intensity = 60 * night; } else l.intensity = 0; });
    }
  }
  rebuildChunks() { for (const c of this.chunks.values()) { this.dropDetail(c); disposeTree(c.group); } this.chunks.clear(); if (this.giantG) { disposeTree(this.giantG); this.giantG = null; this.giantB = null; if (this.giantOn) this.setGiant(true); } this.update(0, true); }
  onQuality() { for (const c of this.chunks.values()) { this.dropDetail(c); disposeTree(c.group); } this.chunks.clear(); this.makeWater(); this.grass?.rebuild(); this.update(0, true); }
  makeChunk(ci, cj) {
    const g = new THREE.Group(); this.root.add(g);
    const c = { ci, cj, group: g, detail: false, boxes: [] };
    const x0 = ci * CH, z0 = cj * CH; const t = regionTypeAt(x0 + CH / 2, z0 + CH / 2); c.type = t;
    if (REGIONS[t].city) {
      const geo = new THREE.PlaneGeometry(CH, CH).rotateX(-Math.PI / 2); const uv = geo.attributes.uv, pos = geo.attributes.position;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, (pos.getX(k) + x0 + CH / 2) / 100, -(pos.getZ(k) + z0 + CH / 2) / 100);
      const ground = new THREE.Mesh(geo, this.cityGroundMat ||= (() => { const t2 = TEX.city(); t2.wrapS = t2.wrapT = THREE.RepeatWrapping; return mkSharedMat(cityGroundMaterial(this.U)); })());
      ground.position.set(x0 + CH / 2, 0, z0 + CH / 2); ground.receiveShadow = true; g.add(ground);
      c.walks = this.sidewalkBlocks(ci, cj);
      if (c.walks.length) { const sw = new THREE.InstancedMesh(BOXB(), this.cityGroundMat, c.walks.length * 4); const mt = new THREE.Matrix4(); let k = 0;
        for (const [bx, bz] of c.walks) for (const [a0, b0, a1, b1] of WALK_RING) { mt.makeScale(a1 - a0, WALK_H, b1 - b0).setPosition(bx + (a0 + a1) / 2, 0, bz + (b0 + b1) / 2); sw.setMatrixAt(k++, mt); }
        sw.receiveShadow = true; sw.computeBoundingSphere(); g.add(sw); }
      const list = (this.byChunk.get(this.chunkKey(ci, cj)) || []).filter(b => !b.park);
      if (list.length) {
        c.geoInst = BOXB().clone(); c.geoInst.userData = {};
        const m = new THREE.InstancedMesh(c.geoInst, this.bmat, list.length); m.castShadow = m.receiveShadow = true;
        c.blist = list; c.bmesh = m;
        m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 3), 3);
        this.fillBuildingAttrs(c); g.add(m);
        // roofs: domes / spires / AC boxes
        const domes = list.filter(b => b.roof > 0.82 && b.region !== 'factory'), spires = list.filter(b => b.roof > 0.6 && b.roof <= 0.82 && (b.region === 'luxury' || b.region === 'robots' || b.region === 'golden'));
        if (domes.length) { const dm = new THREE.InstancedMesh(this.domeGeo ||= mkShared(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2)), this.roofMat ||= mkSharedMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.6 })), domes.length); const mt = new THREE.Matrix4(); domes.forEach((b, k) => { const r = Math.min(b.w, b.d) * 0.4; mt.makeScale(r, r * 0.8, r).setPosition(b.x, b.h, b.z); dm.setMatrixAt(k, mt); dm.setColorAt(k, new THREE.Color(this.isGold(b) ? 0xffcc33 : b.region === 'party' ? 0xff77cc : 0x99bbdd)); }); dm.castShadow = true; dm.computeBoundingSphere(); g.add(dm); c.domes = dm; c.domeList = domes; }
        if (spires.length) { const sm = new THREE.InstancedMesh(this.spireGeo ||= mkShared(new THREE.ConeGeometry(1, 1, 8).translate(0, 0.5, 0)), mat('chrome'), spires.length); const mt = new THREE.Matrix4(); spires.forEach((b, k) => { const r = Math.min(b.w, b.d) * 0.12; mt.makeScale(r, b.h * 0.18 + 10, r).setPosition(b.x, b.h, b.z); sm.setMatrixAt(k, mt); }); sm.computeBoundingSphere(); g.add(sm); }
      }
    } else {
      const seg = Math.max(8, Math.round(G.Q.seg * (t === 'mount' ? 1 : t === 'sea' ? 0.4 : 0.7)));
      const geo = new THREE.PlaneGeometry(CH, CH, seg, seg).rotateX(-Math.PI / 2);
      const pos = geo.attributes.position, nrm = geo.attributes.normal, uv = geo.attributes.uv; const cols = new Float32Array(pos.count * 3);
      const col = new THREE.Color();
      for (let k = 0; k < pos.count; k++) {
        const x = pos.getX(k) + x0 + CH / 2, z = pos.getZ(k) + z0 + CH / 2, h = this.heightAt(x, z);
        pos.setY(k, h); uv.setXY(k, x / 24, z / 24);
        const e = 1.5, nx = this.heightAt(x - e, z) - this.heightAt(x + e, z), nz = this.heightAt(x, z - e) - this.heightAt(x, z + e); const l = Math.hypot(nx, 2 * e, nz); nrm.setXYZ(k, nx / l, 2 * e / l, nz / l);
        this.terrColor(x, z, h, 1 - 2 * e / l, col);
        cols[k * 3] = col.r; cols[k * 3 + 1] = col.g; cols[k * 3 + 2] = col.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(cols, 3)); geo.computeBoundingSphere();
      const ground = new THREE.Mesh(geo, this.terrMat ||= mkSharedMat(terrainMaterial(this.U)));
      ground.position.set(x0 + CH / 2, 0, z0 + CH / 2); ground.receiveShadow = true; g.add(ground);
    }
    return c;
  }
  sidewalkBlocks(ci, cj) {
    const out = [], x0 = ci * CH, z0 = cj * CH;
    for (let bx = Math.ceil(x0 / 100) * 100; bx < x0 + CH; bx += 100) for (let bz = Math.ceil(z0 / 100) * 100; bz < z0 + CH; bz += 100) {
      if (!this.isCity(bx + 50, bz + 50)) continue; const [i, j] = cellOf(bx + 50, bz + 50);
      const bi = Math.round((bx - (i * CELL - 500)) / 100), bj = Math.round((bz - (j * CELL - 500)) / 100);
      if (bi < 0 || bi > 9 || bj < 0 || bj > 9 || this.reservedSet.has(`${i},${j},${bi},${bj}`)) continue; out.push([bx, bz]);
    }
    return out;
  }
  terrColor(x, z, h, slope, col) {
    const n = vnoise2(x / 30, z / 30, 1) * 0.06; const rt = regionTypeAt(x, z);
    if (REGIONS[rt].city && h < 0.5) col.setRGB(0.42 + n, 0.42 + n, 0.44 + n);
    else if (h < 1.2 && h > -4) col.setRGB(0.86 + n, 0.78 + n, 0.55 + n);
    else if (h <= -4) col.setRGB(0.55 + n, 0.5 + n, 0.38);
    else if (rt === 'desert') col.setRGB(0.92 + n, 0.76 + n, 0.47 + n);
    else if (rt === 'mount') { if (h > 250 - n * 300) col.setRGB(0.95, 0.96, 1); else if (slope > 0.35 || h > 120) col.setRGB(0.48 + n, 0.47 + n, 0.46 + n); else col.setRGB(0.3 + n, 0.5 + n, 0.25); }
    else if (rt === 'forest') col.setRGB(0.22 + n, 0.45 + n * 2, 0.18);
    else col.setRGB(0.35 + n, 0.55 + n, 0.3);
    if (G.S.world.candyLand && !REGIONS[rt].city) col.setRGB(0.95, 0.6 + n * 2, 0.8);
    return col.convertSRGBToLinear(); // palette above is authored in sRGB
  }
  // ---------------- giant-scale LOD: whole world as one terrain mesh + one instanced city (chunks unloaded)
  setGiant(on) {
    this.giantOn = on;
    if (on) {
      for (const c of this.chunks.values()) { this.dropDetail(c); disposeTree(c.group); } this.chunks.clear();
      if (!this.giantG) {
        const g = this.giantG = new THREE.Group(); const S = 12000, N = Math.min(220, 80 + G.Q.level * 14);
        const geo = new THREE.PlaneGeometry(S, S, N, N).rotateX(-Math.PI / 2); const pos = geo.attributes.position, cols = new Float32Array(pos.count * 3), col = new THREE.Color();
        for (let k = 0; k < pos.count; k++) { const x = pos.getX(k), z = pos.getZ(k), h = this.heightAt(x, z); pos.setY(k, h); this.terrColor(x, z, h, 0, col); cols.set([col.r, col.g, col.b], k * 3); }
        geo.setAttribute('color', new THREE.BufferAttribute(cols, 3)); geo.computeVertexNormals();
        const t = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true })); t.receiveShadow = true; g.add(t);
        const geoI = BOXB().clone(); geoI.userData = {}; const m = new THREE.InstancedMesh(geoI, this.bmat, this.buildings.length); m.castShadow = m.receiveShadow = true;
        m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.buildings.length * 3), 3); this.giantB = { bmesh: m, blist: this.buildings }; this.fillBuildingAttrs(this.giantB); g.add(m);
      }
      this.root.add(this.giantG); this.giantG.visible = true;
    } else if (this.giantG) { this.giantG.visible = false; this.update(0, true); }
  }
  fillBuildingAttrs(c) {
    const m = c.bmesh, list = c.blist, mt = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
    const meta = new Float32Array(list.length * 4);
    list.forEach((b, k) => {
      const dmg = this.isDamaged(b); e.set(dmg ? 0.04 * (b.seed - 0.5) : 0, 0, dmg ? 0.05 * (b.roof - 0.5) : 0); q.setFromEuler(e);
      mt.compose(new THREE.Vector3(b.x, dmg ? -1.5 : 0, b.z), q, new THREE.Vector3(b.w, b.h, b.d)); m.setMatrixAt(k, mt);
      col.set(b.col); m.setColorAt(k, col);
      meta[k * 4] = this.isGold(b) ? 1 : 0; meta[k * 4 + 1] = dmg; meta[k * 4 + 2] = b.seed; meta[k * 4 + 3] = b.win;
    });
    m.geometry.setAttribute('aMeta', new THREE.InstancedBufferAttribute(meta, 4));
    m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; m.computeBoundingSphere();
    if (c.domes) c.domeList.forEach((b, k) => { c.domes.setColorAt(k, new THREE.Color(this.isGold(b) ? 0xffcc33 : b.region === 'party' ? 0xff77cc : 0x99bbdd)); c.domes.instanceColor.needsUpdate = true; });
  }
  makeDetail(c) {
    c.detail = true; const dg = new THREE.Group(); c.dgroup = dg; c.group.add(dg);
    const x0 = c.ci * CH, z0 = c.cj * CH, t = c.type, r = mulberry(c.ci * 7919 + c.cj * 104729 + 5);
    const trees = []; const Q = G.Q.trees;
    if (REGIONS[t].city) {
      // parks
      for (const it of (this.byChunk.get(this.chunkKey(c.ci, c.cj)) || [])) if (it.park) {
        const p = it.park; const gm = new THREE.Mesh(this.parkGeo ||= mkShared(new THREE.PlaneGeometry(76, 76).rotateX(-Math.PI / 2)), this.parkMat ||= mkSharedMat((() => { const pm = terrainMaterial(this.U); pm.vertexColors = false; pm.color.set(0x3f7a2c); pm.defines = { PARK: 1 }; pm.customProgramCacheKey = () => 'terr2park'; return pm; })()));
        gm.position.set(p.x, 0.05, p.z); gm.receiveShadow = true; dg.add(gm);
        const pr = mulberry(p.seed | 0); for (let k = 0; k < 14 * Q; k++) trees.push({ x: p.x + (pr() - 0.5) * 66, z: p.z + (pr() - 0.5) * 66, s: 0.8 + pr() * 0.7, kind: 'round' }); for (let k = 0; k < 18 * Q; k++) trees.push({ x: p.x + (pr() - 0.5) * 70, z: p.z + (pr() - 0.5) * 70, s: 0.6 + pr() * 0.6, kind: 'bush', noCol: true });
      }
      for (const [bx, bz] of (c.walks || [])) for (const [a0, b0, a1, b1] of WALK_RING) c.boxes.push(this.addBox(bx + a0, 0, bz + b0, bx + a1, WALK_H, bz + b1, { noCam: true, tag: 'walk' }));
      // lamps at block corners
      const lamps = [];
      for (let x = Math.ceil(x0 / 100) * 100; x < x0 + CH; x += 100) for (let z = Math.ceil(z0 / 100) * 100; z < z0 + CH; z += 100) for (const [dx, dz] of [[10, 10], [-10, 10], [10, -10], [-10, -10], [50, 10], [10, 50]]) lamps.push([x + dx, z + dz]);
      if (lamps.length) {
        const pole = new THREE.InstancedMesh(this.poleGeo ||= mkShared(new THREE.CylinderGeometry(0.12, 0.16, 7, 6).translate(0, 3.5, 0)), mat('dark'), lamps.length);
        const head = new THREE.InstancedMesh(this.headGeo ||= mkShared(new THREE.BoxGeometry(1.4, 0.3, 0.6)), mat('lamp'), lamps.length); const mt = new THREE.Matrix4();
        lamps.forEach(([x, z], k) => { mt.makeTranslation(x, 0, z); pole.setMatrixAt(k, mt); mt.makeTranslation(x, 7, z); head.setMatrixAt(k, mt); c.boxes.push(this.addBox(x - 0.2, 0, z - 0.2, x + 0.2, 7, z + 0.2, { noCam: true })); });
        pole.computeBoundingSphere(); head.computeBoundingSphere(); pole.castShadow = true; dg.add(pole, head);
      }
      if (G.Q.props > 0) this.addProps(c, dg);
      // street trees along luxury/party/golden boulevards
      if (t === 'luxury' || t === 'party' || t === 'golden' || t === 'main') for (let x = Math.ceil(x0 / 100) * 100; x < x0 + CH; x += 100) for (let k = 0; k < 8 * Q; k++) { const z = z0 + r() * CH; if (Math.abs(((z % 100) + 100) % 100 - 50) < 30) trees.push({ x: x + (r() < 0.5 ? 10.5 : -10.5), z, s: 0.7, kind: t === 'luxury' ? 'palm' : 'round', noCol: true }); }
    } else {
      const dens = { forest: 260, mount: 60, desert: 14, sea: 0 }[t] * Q;
      for (let k = 0; k < dens; k++) {
        const x = x0 + r() * CH, z = z0 + r() * CH, h = this.heightAt(x, z);
        if (h < 1.5) { if (h > -0.2 && h < 1.5 && r() < 0.3 && t !== 'mount') trees.push({ x, z, s: 1, kind: 'palm' }); continue; }
        if (t === 'mount' && h > 200) continue;
        trees.push({ x, z, y: h, s: 0.7 + r() * 0.9, kind: t === 'desert' ? (r() < 0.6 ? 'cactus' : 'rock') : t === 'mount' ? (r() < 0.75 ? 'pine' : 'rock') : (r() < 0.35 ? 'pine' : 'round') });
        if (t === 'forest' && r() < 0.6) { const bx = x + (r() - 0.5) * 8, bz = z + (r() - 0.5) * 8; trees.push({ x: bx, z: bz, s: 0.5 + r() * 0.7, kind: r() < 0.15 ? 'rock' : 'bush', noCol: true }); }
      }
    }
    if (trees.length) this.addTrees(c, dg, trees);
  }
  addProps(c, dg) {
    const PG = propGeos(), PM = propMaterial(this.U), Q = G.Q.props, L = { bench: [], bin: [], hydrant: [], planter: [], bus: [], light: [], ac: [], tank: [], mast: [] }, cars = [];
    for (const [bx, bz] of (c.walks || [])) {
      for (const [x, z, yaw, side, t] of blockSlots(bx, bz)) {
        if (propHash(x, z) > Q) continue; const k = propHash(x, z, 1);
        const kind = side === 'N' && t === 36 && k < 0.35 ? 'bus' : k < 0.38 ? 'bench' : k < 0.6 ? 'bin' : k < 0.75 ? 'planter' : k < 0.85 ? 'hydrant' : null;
        if (kind) L[kind].push([x, WALK_H, z, yaw]);
      }
      L.light.push([bx + 9.4, WALK_H, bz + 9.4, Math.PI]); L.light.push([bx + 90.6, WALK_H, bz + 90.6, 0]);
      for (const [side, yaw] of [['N', Math.PI / 2], ['S', -Math.PI / 2], ['W', 0], ['E', Math.PI]]) for (const t of [26, 44, 58, 74]) {
        if (propHash(bx + t, bz + 3, side.charCodeAt(0)) > 0.45 * Q) continue;
        const x = side === 'N' || side === 'S' ? bx + t : side === 'W' ? bx + 6.9 : bx + 93.1, z = side === 'W' || side === 'E' ? bz + t : side === 'N' ? bz + 6.9 : bz + 93.1;
        cars.push([x, z, yaw + (propHash(x, z, 3) < 0.5 ? Math.PI : 0)]);
      }
    }
    for (const b of (this.byChunk.get(this.chunkKey(c.ci, c.cj)) || [])) {
      if (b.park || b.roof > 0.6 || this.isDamaged(b) || b.w < 8 || b.d < 8) continue; const n = 1 + Math.floor(b.seed * 3);
      for (let i = 0; i < n; i++) L.ac.push([b.x + (propHash(b.x, b.z, i + 5) - 0.5) * (b.w - 5), b.h, b.z + (propHash(b.z, b.x, i + 9) - 0.5) * (b.d - 5), Math.round(propHash(b.x, i, 2) * 4) * Math.PI / 2]);
      if ((b.region === 'main' || b.region === 'cars' || b.region === 'factory') && b.seed > 0.45) L.tank.push([b.x - b.w * 0.22, b.h, b.z + b.d * 0.2, 0]);
      if (b.h > 70) L.mast.push([b.x + b.w * 0.2, b.h, b.z - b.d * 0.2, 0]);
    }
    const mt = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    for (const k in L) { const list = L[k]; if (!list.length) continue; const m = new THREE.InstancedMesh(PG[k], PM, list.length);
      list.forEach(([x, y, z, yaw], i) => { e.set(0, yaw, 0); q.setFromEuler(e); v.set(x, y, z); mt.compose(v, q, one); m.setMatrixAt(i, mt); });
      m.castShadow = G.Q.level >= 3 && (k === 'bus' || k === 'light' || k === 'tank' || k === 'bench'); m.receiveShadow = true; m.computeBoundingSphere(); dg.add(m);
      if (k === 'bin' || k === 'planter' || k === 'hydrant' || k === 'light') for (const [x, y, z] of list) { const r = k === 'planter' ? 0.65 : k === 'light' ? 0.16 : 0.28; c.boxes.push(this.addBox(x - r, y, z - r, x + r, y + (k === 'light' ? 5.6 : 0.9), z + r, { noCam: true })); }
      if (k === 'bus') for (const [x, y, z, yaw] of list) { const ax = Math.abs(Math.sin(yaw)) > 0.5; c.boxes.push(this.addBox(x - (ax ? 0.75 : 1.8), y, z - (ax ? 1.8 : 0.75), x + (ax ? 0.75 : 1.8), y + 2.5, z + (ax ? 1.8 : 0.75), { noCam: true })); }
    }
    if (cars.length) { const cm = new THREE.InstancedMesh(simpleCarGeo(false), simpleMat(), cars.length); const col = new THREE.Color(); const pal = [0xb71c1c, 0x0d47a1, 0xeeeeee, 0x212121, 0x9e9e9e, 0x1b5e20, 0xf9a825, 0x4e342e, 0x546e7a, 0x880e4f];
      cars.forEach(([x, z, yaw], i) => { e.set(0, yaw, 0); q.setFromEuler(e); v.set(x, 0, z); mt.compose(v, q, one); cm.setMatrixAt(i, mt); cm.setColorAt(i, col.set(pal[Math.floor(propHash(x, z, 4) * pal.length)])); const ax = Math.abs(Math.sin(yaw)) > 0.5; c.boxes.push(this.addBox(x - (ax ? 2.2 : 0.95), 0, z - (ax ? 0.95 : 2.2), x + (ax ? 2.2 : 0.95), 1.45, z + (ax ? 0.95 : 2.2), { tag: 'car', noCam: true })); });
      cm.castShadow = G.Q.level >= 3; cm.receiveShadow = true; cm.computeBoundingSphere(); dg.add(cm); }
  }
  addTrees(c, dg, trees) {
    const kinds = {};
    for (const t of trees) { (kinds[t.kind] ||= []).push(t); if (t.y === undefined) t.y = this.heightAt(t.x, t.z); }
    const mt = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color(), cand = G.S.world.candyLand;
    const FG = floraGeos(), U = this.U;
    const M = this.floraMats ||= { trunk: floraMaterial(U, { sway: 0.012 }), round: floraMaterial(U, { sway: 0.035, pivot: '1.0', rough: 0.8 }), pine: floraMaterial(U, { sway: 0.05, rough: 0.85 }), palm: floraMaterial(U, { sway: 0.0016, side: THREE.DoubleSide, rough: 0.7 }), cactus: floraMaterial(U, { sway: 0, rough: 0.7 }), rock: floraMaterial(U, { sway: 0, rough: 0.92 }), bush: floraMaterial(U, { sway: 0.06, rough: 0.85 }) };
    const place = (t, sx, sy, sz, oy, yaw = hash2(t.x | 0, t.z | 0) * 6.28) => { e.set(0, yaw, 0); q.setFromEuler(e); v.set(t.x, t.y + oy, t.z); sc.set(sx, sy, sz); mt.compose(v, q, sc); return mt; };
    const LO = floraLow(); c.lodHD = []; c.lodLD = [];
    const inst = (list, geo, matr, fn, colorFn, shadow = true) => {
      if (!list?.length) return null; const m = new THREE.InstancedMesh(geo, matr, list.length); list.forEach((t, k) => { m.setMatrixAt(k, fn(t)); if (colorFn) m.setColorAt(k, colorFn(t)); }); m.castShadow = shadow; m.receiveShadow = true; m.computeBoundingSphere(); dg.add(m);
      const kind = Object.keys(FG).find(k => FG[k] === geo); const lg = kind && LO[kind];
      if (lg && kind !== 'palm') { const l = new THREE.InstancedMesh(lg, matr, list.length); l.instanceMatrix.copy(m.instanceMatrix); if (m.instanceColor) l.instanceColor = m.instanceColor; l.castShadow = false; l.receiveShadow = true; l.boundingSphere = m.boundingSphere; l.visible = false; dg.add(l); c.lodHD.push(m); c.lodLD.push(l); }
      else if (kind === 'bush') c.lodHD.push(m), c.lodLD.push(null);
      return m; };
    const trunks = trees.filter(t => t.kind === 'round' || t.kind === 'pine');
    inst(trunks, FG.trunk, M.trunk, t => { const h = t.kind === 'pine' ? 3 : 4.6; if (!t.noCol) c.boxes.push(this.addBox(t.x - 0.4 * t.s, t.y, t.z - 0.4 * t.s, t.x + 0.4 * t.s, t.y + h * t.s, t.z + 0.4 * t.s, { noCam: true })); return place(t, t.s, h * t.s, t.s, -0.05); });
    inst(kinds.round, FG.round, M.round, t => place(t, 3 * t.s, 2.7 * t.s, 3 * t.s, 5.6 * t.s), t => cand ? col.setHSL((t.x * 0.01) % 1, 0.7, 0.7) : col.setHSL(0.24 + hash2(t.x | 0, t.z | 0) * 0.1, 0.55, 0.36 + hash2(t.z | 0, 3) * 0.1, THREE.SRGBColorSpace));
    inst(kinds.pine, FG.pine, M.pine, t => place(t, 2.6 * t.s, 7.5 * t.s, 2.6 * t.s, 1.6 * t.s), t => cand ? col.set(0xff88cc) : col.setHSL(0.31 + hash2(t.x | 0, 5) * 0.04, 0.45, 0.3 + hash2(t.x | 0, 1) * 0.07, THREE.SRGBColorSpace));
    inst(kinds.palm, FG.palm, M.palm, t => { if (!t.noCol) c.boxes.push(this.addBox(t.x - 0.35, t.y, t.z - 0.35, t.x + 0.35, t.y + 5, t.z + 0.35, { noCam: true })); return place(t, t.s, t.s, t.s, 0); }, () => col.set(cand ? 0xffaacc : 0xffffff));
    inst(kinds.cactus, FG.cactus, M.cactus, t => { c.boxes.push(this.addBox(t.x - 0.5, t.y, t.z - 0.5, t.x + 0.5, t.y + 4, t.z + 0.5, { noCam: true })); return place(t, t.s, t.s, t.s, 0); }, () => col.set(0xffffff));
    inst(kinds.rock, FG.rock, M.rock, t => { const s = t.s * 2.2; return place(t, s, s * 0.62, s * 1.15, s * 0.15); }, t => col.setHSL(0.08, 0.08, 0.6 + hash2(t.x | 0, 9) * 0.25, THREE.SRGBColorSpace));
    inst(kinds.bush, FG.bush, M.bush, t => place(t, t.s * 1.6, t.s * 1.3, t.s * 1.6, 0), t => cand ? col.set(0xff99dd) : col.setHSL(0.25 + hash2(t.x | 0, 2) * 0.08, 0.5, 0.34 + hash2(t.z | 0, 7) * 0.08, THREE.SRGBColorSpace), false);
  }
  dropDetail(c) { if (!c.detail) return; c.detail = false; for (const b of c.boxes) this.col.remove(b); c.boxes.length = 0; disposeTree(c.dgroup); c.dgroup = null; }
  makeWater() {
    if (this.water) { disposeTree(this.water); this.water = null; }
    const size = 16000;
    if (G.Q.water) {
      const w = new Water(new THREE.PlaneGeometry(size, size, 64, 64), { textureWidth: 512, textureHeight: 512, waterNormals: TEX.waterNormals(), sunDirection: new THREE.Vector3(0.5, 0.8, 0.2), sunColor: 0xffffff, waterColor: 0x0d4a70, distortionScale: 2.5, fog: true });
      w.material.uniforms.size.value = 6;
      w.rotation.x = -Math.PI / 2; this.water = w;
      // render the mirror before the main pass (switching render targets mid-pass drops the MSAA depth buffer)
      const orig = w.onBeforeRender; w.onBeforeRender = () => { }; w.userData.prerender = (r, sc, cam) => orig.call(w, r, sc, cam);
    } else { this.water = new THREE.Mesh(new THREE.PlaneGeometry(size, size, 64, 64).rotateX(-Math.PI / 2), simpleWaterMaterial()); }
    this.water.position.y = this.waterLevel - (G.Q.water ? 0.12 : 0); this.water.renderOrder = 1; this.root.add(this.water);
  }
  makeTrash() {
    const r = mulberry(99), mt = new THREE.Matrix4(), col = new THREE.Color();
    const geo = new THREE.BoxGeometry(1, 1, 1), m = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const mk = (n, posFn) => { const im = new THREE.InstancedMesh(geo, m, n); for (let k = 0; k < n; k++) { const [x, y, z, s] = posFn(); mt.makeRotationY(r() * 6).scale(new THREE.Vector3(s, s * 0.6, s * 1.4)).setPosition(x, y, z); im.setMatrixAt(k, mt); im.setColorAt(k, col.setHSL(r(), 0.4, 0.45)); } im.computeBoundingSphere(); this.root.add(im); return im; };
    this.trashCity = mk(260, () => { const x = -480 + r() * 960, z = -480 + r() * 960; const onRoad = r() < 0.5; return [onRoad ? Math.round(x / 100) * 100 + (r() - 0.5) * 12 : x, 0.2, onRoad ? z : Math.round(z / 100) * 100 + (r() - 0.5) * 12, 0.4 + r() * 0.5]; });
    this.trashSea = mk(220, () => { const a = r() * 6.28, d = 1600 + r() * 700; return [Math.cos(a) * d + 300, -0.2, Math.sin(a) * d * 0.6, 0.7 + r()]; });
  }
  regionAt(p) { const t = regionTypeAt(p.x, p.z); return { id: t, name: REGIONS[t].name }; }
  isCity(x, z) { return !!REGIONS[regionTypeAt(x, z)].city; }
  /** spawn point on a sidewalk (cities) or open terrain */
  randomSpawn(near, r = 70) {
    for (let k = 0; k < 8; k++) {
      const a = rand(0, Math.PI * 2), d = rand(r * 0.25, r); let x = near.x + Math.cos(a) * d, z = near.z + Math.sin(a) * d;
      if (this.isCity(x, z)) {
        const bx = Math.floor(x / 100) * 100, bz = Math.floor(z / 100) * 100;
        const [i, j] = cellOf(bx + 50, bz + 50); const bi = Math.floor((bx - (i * CELL - 500)) / 100), bj = Math.floor((bz - (j * CELL - 500)) / 100);
        const side = Math.floor(rand(0, 4)), along = rand(10, 90);
        if (side === 0) { x = bx + along; z = bz + 10; } else if (side === 1) { x = bx + 90; z = bz + along; } else if (side === 2) { x = bx + along; z = bz + 90; } else { x = bx + 10; z = bz + along; }
        return { x, z, y: 0, block: [bx, bz], sidewalk: true };
      }
      const y = this.heightAt(x, z); if (y > 0.5 && y < 140) return { x, z, y };
    }
    return null;
  }
}
const LOD_NEAR = 35;
const LAMP_OFS = [[10, 10], [-10, 10], [10, -10], [-10, -10], [50, 10], [10, 50]];
const damp1 = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt * 10));
const mkShared = g => { g.userData.shared = true; return g; };
const mkSharedMat = m => { m.userData.shared = true; return m; };
