// What every solid surface in the game has in common, added to three's standard material:
//  · a map of the zone seen from above (what stands where, and how high). It tells each pixel
//    whether the sky is over it, how closed in it is (soft shade at the foot of walls, under
//    roofs, between containers) and whether something far away keeps the sun off it
//  · rain: wet ground, puddles with rings, and a reflection strength the post chain picks up
//  · a cover that settles on top of things: snow, sand, ash
//  · air: haze that thins with height and glows towards the sun
//  · large soft patches on the ground, so a texture never repeats visibly
import { THREE, G } from './core.js';
import { T } from './textures.js';

// ---------------------------------------------------------------- shared values
// air, as four vec4 every fogged material reads: [fog rgb, near] [glow rgb, far] [sun dir, power] [1/height, base y, top opacity, -]
export const ATM = new Float32Array(16);
const v4 = (x = 0, y = 0, z = 0, w = 0) => ({ value: new THREE.Vector4(x, y, z, w) });
export const SU = {
  uSkyT: { value: null },            // R shelter height, G blurred height, B grass, A raw height
  uShT: { value: null },             // R height below which the sun is blocked
  uNoiT: { value: null },
  uSkyR: v4(0, 0, 0, 0),             // map origin and 1/size
  uCover: v4(1, 1, 1, 0),            // colour and amount of what lies on top of things
  uEnvA: v4(0, 0, 0, 0),             // wetness, time, cloud shade, rain now
  uLampT: { value: null },           // street lamps: RG way to the lamp x strength, B strength, A height x strength
  uLampC: v4(1, 0.72, 0.42, 0),      // their colour, and how far they are switched on
  uShC: v4(0, 0, 40, 0),             // centre and radius of the real shadow map, far shade strength
};
const NOSRF = new THREE.Vector4(1, 0, 0, 0.6);

// ---------------------------------------------------------------- air for every built-in material
const C = THREE.ShaderChunk;
C.fog_pars_vertex = `
#ifdef USE_FOG
  varying vec3 vFogW;
#endif`;
C.fog_vertex = `
#ifdef USE_FOG
  vFogW = mvPosition.xyz * mat3(viewMatrix);
#endif`;
export const AIR_GLSL = `
vec4 airAt(vec3 rel, vec4 a, vec4 b, vec4 c, vec4 d){
  float dist = length(rel);
  vec3 dir = rel / max(dist, 0.001);
  float k = max(0.0, dist - a.w) / max(1.0, b.w - a.w);
  float y = max(0.0, cameraPosition.y + rel.y - d.y) * d.x, y0 = max(0.0, cameraPosition.y - d.y) * d.x;
  float thin = abs(y - y0) < 0.001 ? exp(-y0) : (exp(-min(y, y0)) - exp(-max(y, y0))) / abs(y - y0);
  float f = (1.0 - exp(-1.15 * k * (0.35 + k))) ;
  f = 1.0 - pow(1.0 - min(f, 0.9999), mix(1.0, thin, d.z));
  float s = max(0.0, dot(dir, c.xyz));
  vec3 col = a.rgb + b.rgb * (pow(s, 5.0) * 0.45 + pow(s, 40.0) * 0.55) * c.w;
  return vec4(col, f);
}`;
C.fog_pars_fragment = `
#ifdef USE_FOG
  varying vec3 vFogW;
  uniform vec4 uAtm[4];
  ${AIR_GLSL}
#endif`;
C.fog_fragment = '';
// the air goes on before tone mapping, so it looks the same with and without the post chain
C.tonemapping_fragment = `
#ifdef USE_FOG
  { vec4 air = airAt(vFogW, uAtm[0], uAtm[1], uAtm[2], uAtm[3]); gl_FragColor.rgb = mix(gl_FragColor.rgb, air.rgb, air.a); }
#endif
` + C.tonemapping_fragment;
for (const k in THREE.ShaderLib) { const L = THREE.ShaderLib[k]; if (L.uniforms && L.uniforms.fogColor) L.uniforms.uAtm = { value: ATM }; }

// ---------------------------------------------------------------- the filmic curve with a grade in it
// (used on every level: straight to the screen on the light ones, in the last pass on the others)
C.tonemapping_pars_fragment = C.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', `
vec3 CustomToneMapping( vec3 color ) {
  color *= toneMappingExposure;
  // a touch more colour before the curve washes the bright parts out
  float l = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = max(vec3(0.0), mix(vec3(l), color, 1.16));
  // cool shadows, warm lights
  color *= mix(vec3(0.95, 0.99, 1.07), vec3(1.035, 1.0, 0.955), smoothstep(0.02, 0.7, l));
  // filmic curve: soft toe, long shoulder
  color *= 1.02;
  vec3 x = max(vec3(0.0), color);
  vec3 y = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  // very bright colours burn towards white like film, without going grey in between
  float pk = max(y.r, max(y.g, y.b));
  y = mix(y, vec3(pk), smoothstep(1.4, 9.0, l) * 0.6);
  return clamp(y, 0.0, 1.0);
}`);

// ---------------------------------------------------------------- the surface itself
const V_PARS = `
varying vec3 vWP;
#ifdef SRF_RANGE
  attribute float cav; varying float vCav;
#endif
#ifdef SRF_SWAY
  uniform vec4 uEnvA;
#endif`;
const V_MAIN = `
  {
    vec4 swp = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      swp = instanceMatrix * swp;
    #endif
    vWP = (modelMatrix * swp).xyz;
    #ifdef SRF_RANGE
      vCav = cav;
    #endif
  }`;
// leaves and branches move in the wind, more the higher up they are
const V_SWAY = `
#ifdef SRF_SWAY
  {
    vec3 sp = (modelMatrix * vec4(transformed, 1.0)).xyz;
    float hk = clamp((sp.y - 1.0) * 0.16, 0.0, 1.0), wt = uEnvA.y, gust = 0.55 + 0.45 * sin(wt * 0.35 + sp.x * 0.03 + sp.z * 0.021) + uEnvA.x * 0.8;
    transformed.x += (sin(wt * 1.3 + sp.x * 0.35 + sp.z * 0.2) * 0.11 + sin(wt * 4.3 + sp.x * 2.1 + sp.y * 1.7) * 0.035) * hk * gust;
    transformed.z += (cos(wt * 1.1 + sp.z * 0.32) * 0.09 + sin(wt * 3.7 + sp.z * 2.3 + sp.y * 1.3) * 0.035) * hk * gust;
    transformed.y += sin(wt * 3.1 + sp.x * 1.3 + sp.z * 1.7) * 0.025 * hk * gust;
  }
#endif`;
const F_PARS = `
varying vec3 vWP;
uniform sampler2D uSkyT, uShT, uNoiT, uLampT;
uniform vec4 uSkyR, uCover, uEnvA, uShC, uSurf, uLampC;
#ifdef SRF_RANGE
  varying float vCav; uniform float uMt[10];
#endif
vec3 srfLampL = vec3(0.0, 1.0, 0.0); float srfLamp = 0.0;
float srfAO = 1.0, srfSun = 1.0, srfRefl = 0.0;
#ifndef SRF_LQ
vec2 rainRing(vec2 p, float t){
  vec2 c = floor(p), f = fract(p) - 0.5;
  vec3 h = fract(sin(vec3(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)), dot(c, vec2(419.2, 371.9)))) * 43758.5453);
  vec2 q = f - (h.xy - 0.5) * 0.5; float a = fract(t * 1.1 + h.z), d = length(q), r = a * 0.42;
  float w = smoothstep(0.07, 0.0, abs(d - r)) * (1.0 - a) * sin((d - r) * 60.0);
  return q / max(d, 0.001) * w;
}
#endif`;
const F_MAP = `
#ifdef USE_MAP
  #ifdef SRF_WAVES
  // ribs finer than the pixels melt into a plain sheet instead of shimmering
  float ribB = smoothstep(0.1, 0.24, length(vec2(dFdx(vMapUv.x), dFdy(vMapUv.x))) * 16.0);
  vec4 sampledDiffuseColor = mix(texture2D( map, vMapUv ), textureLod( map, vMapUv, 6.5 ), ribB);
  #else
  vec4 sampledDiffuseColor = texture2D( map, vMapUv );
  #endif
  #ifdef DECODE_VIDEO_TEXTURE
    sampledDiffuseColor = vec4( mix( pow( sampledDiffuseColor.rgb * 0.9478672986 + vec3( 0.0521327014 ), vec3( 2.4 ) ), sampledDiffuseColor.rgb * 0.0773993808, vec3( lessThanEqual( sampledDiffuseColor.rgb, vec3( 0.04045 ) ) ) ), sampledDiffuseColor.w );
  #endif
  #if defined(SRF_LQ) && defined(SRF_GROUND)
  { vec2 px = max(abs(dFdx(vMapUv)), abs(dFdy(vMapUv)));
    vec3 big = texture2D( map, vec2(vMapUv.x * 0.171 + vMapUv.y * 0.122, vMapUv.y * 0.171 - vMapUv.x * 0.122) + 0.61 ).rgb;
    sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, big, 0.2 + 0.55 * smoothstep(0.004, 0.022, max(px.x, px.y))); }
  #elif !defined(SRF_LQ) && !defined(SRF_WAVES)
  if (uSurf.z > 0.0) {
    // a second, larger and turned copy of the texture shows through in patches
    float pk = smoothstep(0.38, 0.62, texture2D(uNoiT, vWP.xz * 0.017).b) * 0.75 * uSurf.z;
    vec2 u2 = vec2(vMapUv.x * 0.31 - vMapUv.y * 0.22, vMapUv.x * 0.22 + vMapUv.y * 0.31) + 0.37;
    // from far off the copies would line up like tiles: bigger and bigger ones take over
    vec2 px = max(abs(dFdx(vMapUv)), abs(dFdy(vMapUv))); float far1 = smoothstep(0.006, 0.03, max(px.x, px.y)) * uSurf.z;
    sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, texture2D( map, u2 ).rgb, max(pk, far1 * 0.7));
    if (far1 > 0.0) sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, texture2D( map, vec2(vMapUv.x * 0.071 + vMapUv.y * 0.052, vMapUv.y * 0.071 - vMapUv.x * 0.052) + 0.61 ).rgb, far1 * 0.6);
  }
  #endif
  diffuseColor *= sampledDiffuseColor;
#endif`;
const F_SURF = `
{
  #ifdef SRF_LEAF
    // leaves are lit like the soft outline of the whole crown, whichever side is seen
    normal = normalize(vNormal); nonPerturbedNormal = normal;
  #endif
  vec3 wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
  vec3 wn0 = normalize((vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz);
  vec2 suv = (vWP.xz + wn0.xz * 0.8 - uSkyR.xy) * uSkyR.zw, ed = min(suv, 1.0 - suv);
  float inMap = smoothstep(0.0, 0.03, min(ed.x, ed.y)) * step(1e-6, uSkyR.z);
  vec4 sk = texture2D(uSkyT, suv);
  float expo = mix(1.0, smoothstep(-1.4, -0.35, vWP.y - sk.r), inMap);
  float occ = clamp((sk.g - vWP.y - 0.25) * 0.2, 0.0, 1.0) * inMap;
  srfAO = 1.0 - 0.5 * occ * (1.0 - 0.35 * max(0.0, wn0.y));
  // the sun, where the real shadow map does not reach
  float farK = smoothstep(uShC.z * 0.72, uShC.z * 0.94, distance(vWP.xz, uShC.xy)) * uShC.w * inMap;
  if (farK > 0.0) srfSun = 1.0 - farK * (1.0 - smoothstep(-0.55, 0.35, vWP.y - texture2D(uShT, suv).r));
  #ifndef SRF_LQ
  // clouds drift over the ground
  srfSun *= 1.0 - uEnvA.z * smoothstep(0.42, 0.68, texture2D(uNoiT, vWP.xz * 0.0031 + vec2(uEnvA.y * 0.0011, uEnvA.y * 0.0004)).r);
  #endif
  float up = smoothstep(0.55, 0.92, wn0.y);
  #if !defined(SRF_LQ) || defined(SRF_GROUND)
  vec4 nz = texture2D(uNoiT, vWP.xz * 0.023);
  #else
  vec4 nz = vec4(0.5);
  #endif
  #ifndef SRF_LQ
  if (uSurf.z > 0.0) {
    vec4 nl = texture2D(uNoiT, vWP.xz * 0.0061 + 0.31);
    float mk = (nz.g * 0.45 + nl.r * 0.55 - 0.5) * 1.5 * uSurf.z;
    diffuseColor.rgb *= vec3(1.0) + mk * vec3(0.5, 0.46, 0.4);
    roughnessFactor = clamp(roughnessFactor - mk * 0.18, 0.05, 1.0);
  }
  #endif
  #ifdef SRF_RANGE
  // ---- bare rock: layers, cracks and loose stone, something growing on the gentle parts, snow up high
  {
    float sc = uMt[9]; vec3 aw = wn0 * wn0; aw *= aw; aw /= aw.x + aw.y + aw.z;
    #define RTN(s) (texture2D(uNoiT, vWP.zy * (s)) * aw.x + texture2D(uNoiT, vWP.xz * (s)) * aw.y + texture2D(uNoiT, vWP.xy * (s)) * aw.z)
    vec4 r1 = RTN(0.0085 * sc), r2 = RTN(0.041 * sc);
    // a turned copy at another size hides where the pattern starts again
    r2 = clamp((r2 + texture2D(uNoiT, (vec2(vWP.x * 0.83 - vWP.z * 0.56, vWP.x * 0.56 + vWP.z * 0.83) + vWP.y * vec2(0.37, 0.61)) * 0.0267 * sc) - 1.0) * 0.72 + 0.5, 0.0, 1.0);
    #ifndef SRF_LQ
    vec4 r3 = RTN(0.21 * sc);
    float hh = (r1.r * 9.0 + r2.r * 3.2 + r2.g * 1.1 + r3.g * 0.35) / sc;
    vec3 dpx = dFdx(vWP), dpy = dFdy(vWP), rc1 = cross(dpy, wn0), rc2 = cross(wn0, dpx); float dt = dot(dpx, rc1);
    vec3 gd = sign(dt) * (dFdx(hh) * rc1 + dFdy(hh) * rc2);
    wn = normalize(abs(dt) * wn0 - gd * 0.8 * smoothstep(620.0, 40.0, length(vViewPosition) * sc));
    normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
    #else
    vec4 r3 = r2;
    #endif
    float band = texture2D(uNoiT, vec2(vWP.y * 0.017 * sc + r1.r * 0.3, 0.37 + r1.b * 0.05)).g;
    vec3 rock = mix(diffuseColor.rgb, vec3(uMt[4], uMt[5], uMt[6]), smoothstep(0.35, 0.7, band));
    rock *= 0.62 + 0.42 * r2.g + 0.28 * r3.r;
    float cv = clamp(vCav, -0.5, 1.0);
    rock *= 1.0 - 0.5 * max(cv, 0.0) + 0.35 * max(-cv, 0.0);
    float low = 1.0 - smoothstep(uMt[3] * 0.6, uMt[3] * 1.35, vWP.y + (r1.b - 0.5) * 40.0);
    float soil = smoothstep(0.52, 0.8, wn0.y + (r2.r - 0.5) * 0.5 + cv * 0.18) * (0.25 + 0.75 * low);
    vec3 foot = vec3(uMt[0], uMt[1], uMt[2]) * (0.62 + 0.5 * r2.b + 0.25 * r3.g);
    // woods: dark dots that thicken in the hollows
    float wd = uMt[7] * smoothstep(0.5, 0.62, r3.b * 0.55 + r2.r * 0.5 + cv * 0.25) * low;
    #ifndef SRF_LQ
    // what looks like woods from afar is grass, moss and grit under your feet
    float vd = length(vViewPosition), nk = smoothstep(26.0, 3.0, vd); wd *= smoothstep(5.0, 45.0, vd);
    if (nk > 0.0) { vec4 r4 = RTN(0.62 * sc), r5 = RTN(2.3 * sc); float gr = r4.g * 0.55 + r5.g * 0.6; foot *= mix(vec3(1.0), mix(vec3(0.5, 0.56, 0.44), vec3(1.3, 1.24, 1.05), smoothstep(0.32, 0.8, gr)), nk); rock *= mix(1.0, 0.62 + 0.7 * gr, nk); }
    #endif
    foot = mix(foot, foot * vec3(0.32, 0.42, 0.3), wd);
    diffuseColor.rgb = mix(rock, foot, soil);
    float sn = smoothstep(-6.0, 16.0, vWP.y - uMt[8] + (r1.r - 0.5) * 60.0 + (r2.g - 0.5) * 26.0) * smoothstep(0.38, 0.62, wn0.y + (r2.r - 0.5) * 0.35 + cv * 0.25);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 0.96), sn); roughnessFactor = mix(1.0, 0.75, sn);
    srfAO *= 1.0 - 0.45 * max(cv, 0.0);
  }
  #endif
  // ---- snow, sand or ash on top
  #ifndef USE_SKINNING
  if (uCover.a * uSurf.x > 0.0) {
    float lie = smoothstep(0.42, 0.78, wn0.y + (nz.g - 0.5) * 0.35 + (wn.y - wn0.y) * 0.5) * expo;
    lie *= smoothstep(0.0, 0.35, uCover.a * uSurf.x * 1.35 - nz.b * 0.9);
    diffuseColor.rgb = mix(diffuseColor.rgb, uCover.rgb * (0.66 + 0.24 * nz.g + 0.12 * nz.r), lie);
    roughnessFactor = mix(roughnessFactor, 0.88, lie); metalnessFactor *= 1.0 - lie;
    normal = normalize(mix(normal, nonPerturbedNormal, lie * 0.65));
  }
  #endif
  // ---- rain
  float wet = uEnvA.x * expo;
  if (wet > 0.002) {
    float soak = wet * uSurf.w;
    diffuseColor.rgb *= 1.0 - 0.42 * soak * (1.0 - metalnessFactor * 0.7);
    roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.42 + 0.03, wet * (0.35 + 0.65 * up));
    #ifndef SRF_LQ
    if (uSurf.y > 0.0) {
      float lvl = 0.66 - 0.17 * wet;
      float pud = up * smoothstep(lvl, lvl + 0.05, nz.r * 0.7 + nz.b * 0.42) * smoothstep(0.12, 0.5, wet) * uSurf.y;
      vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
      vec3 rn = upV;
      float near = smoothstep(26.0, 8.0, length(vViewPosition));
      if (uEnvA.w > 0.0 && near > 0.0 && pud + soak > 0.05) {
        vec2 rr = rainRing(vWP.xz * 2.3, uEnvA.y) + rainRing(vWP.xz * 3.1 + 7.7, uEnvA.y * 1.13 + 0.4);
        rn = normalize((viewMatrix * vec4(normalize(vec3(rr.x, 5.0, rr.y) * vec3(near * uEnvA.w * 1.6, 1.0, near * uEnvA.w * 1.6)), 0.0)).xyz);
      }
      diffuseColor.rgb *= 1.0 - 0.45 * pud;
      roughnessFactor = mix(roughnessFactor, 0.035, pud); metalnessFactor *= 1.0 - pud;
      normal = normalize(mix(normal, rn, max(pud, up * wet * 0.3)));
      srfRefl = clamp(pud * 0.9 + up * wet * 0.22 * uSurf.y, 0.0, 1.0);
    }
    #endif
  }
  #ifdef SRF_POLISH
  srfRefl = max(srfRefl, up * SRF_POLISH);
  #endif
  #ifdef SRF_WATER
  {
    float wt = uEnvA.y;
    vec3 a = texture2D(normalMap, vWP.xz * 0.085 + vec2(wt * 0.012, wt * 0.019)).xyz * 2.0 - 1.0;
    vec3 b = texture2D(normalMap, vWP.xz * 0.21 + vec2(-wt * 0.026, wt * 0.017)).xyz * 2.0 - 1.0;
    vec3 c2 = texture2D(normalMap, vWP.xz * 0.019 + vec2(wt * 0.004, -wt * 0.003)).xyz * 2.0 - 1.0;
    vec2 slope = (a.xy * 0.42 + b.xy * 0.3 + c2.xy * 0.55) * 0.34;
    #ifndef SRF_LQ
    if (uEnvA.w > 0.0) slope += (rainRing(vWP.xz * 2.1, wt) + rainRing(vWP.xz * 3.3 + 3.1, wt * 1.1)) * 0.25 * uEnvA.w * expo;
    #endif
    normal = normalize((viewMatrix * vec4(normalize(vec3(slope.x, 1.0, slope.y)), 0.0)).xyz);
    float fr = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 4.0);
    diffuseColor.rgb = mix(diffuseColor.rgb * 1.25, diffuseColor.rgb * 0.45, clamp(fr + 0.25 - slope.x * 0.9, 0.0, 1.0));
    roughnessFactor = 0.06; metalnessFactor = 0.0;
    srfRefl = clamp(0.28 + fr * 0.75, 0.0, 0.95);
  }
  #endif
  // ---- the street lamps: one picture of all of them, seen from above
  if (uLampC.a > 0.01) {
    vec4 lm = texture2D(uLampT, suv);
    if (lm.b > 0.0004 && inMap > 0.0) {
      vec3 tl = vec3(lm.r, lm.a, lm.g) / lm.b; float g2 = dot(tl, tl); tl.y -= vWP.y; float d2 = max(dot(tl, tl), 1.0);
      srfLampL = normalize((viewMatrix * vec4(tl / sqrt(d2), 0.0)).xyz);
      srfLamp = lm.b * min(g2 / d2, 6.0) * smoothstep(-0.2, 1.2, tl.y) * uLampC.a * inMap * max(expo, 0.15);
    }
  }
  #ifdef SRF_LEAF
  // sunlight glows through a leaf seen against the light
  totalEmissiveRadiance += diffuseColor.rgb * uAtm[2].w * uAtm[1].rgb * pow(max(0.0, dot(normalize(vViewPosition), -(viewMatrix * vec4(uAtm[2].xyz, 0.0)).xyz)), 3.0) * 0.8 * srfSun;
  #endif
}`;
// far away the holes between leaves would eat the whole crown: fill it as the texture gets smaller
const LEAF_A = `
#if defined(SRF_LEAF) && defined(USE_MAP)
  { vec2 tx = vMapUv * 256.0, ax = dFdx(tx), ay = dFdy(tx); diffuseColor.a *= 1.0 + 0.3 * max(0.0, 0.5 * log2(max(max(dot(ax, ax), dot(ay, ay)), 1e-6))); }
#endif`;
let LFB = C.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= srfSun;');
LFB += `
#if defined( RE_Direct )
  if (srfLamp > 0.0) {
    IncidentLight lampLight; lampLight.color = uLampC.rgb * srfLamp; lampLight.direction = srfLampL; lampLight.visible = true;
    RE_Direct( lampLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  }
#endif`;
if (!LFB.includes('srfSun')) console.warn('surface: light chunk changed');

// rooms behind the windows of a facade: the ray through the pane is followed to the back wall, a
// side wall, the floor or the ceiling of a box; each window has its own walls, curtains and lamp
const ROOM_PARS = `
uniform vec4 uRoom;
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`;
const ROOM = `
#include <emissivemap_fragment>
{
  float gm = texture2D(roughnessMap, vRoughnessMapUv).r;
  if (gm > 0.02) {
    vec2 cu = vMapUv * uRoom.xy, id = floor(cu), f = cu - id, fw2 = fwidth(cu); float far = smoothstep(0.12, 0.42, max(fw2.x, fw2.y));
    vec3 dpx = dFdx(vWP), dpy = dFdy(vWP); vec2 dux = dFdx(vMapUv), duy = dFdy(vMapUv); float det = dux.x * duy.y - duy.x * dux.y; det = abs(det) < 1e-12 ? 1e-12 : det;
    vec3 Tt = (dpx * duy.y - dpy * dux.y) / det, Bt = (dpy * dux.x - dpx * duy.x) / det, V = normalize(vWP - cameraPosition), Ng = normalize(cross(dpx, dpy)); Ng *= -sign(dot(Ng, V));
    vec3 sd = vec3(floor(vWP * 0.02 + 0.5)); vec2 rid = id + floor(Ng.xz * 3.0 + 0.5) * 17.0 + uRoom.z; float r0 = h2(rid), r1 = h2(rid + 31.7), r2 = h2(rid + 71.3);
    vec3 dr = vec3(dot(V, Tt) / max(dot(Tt, Tt), 1e-6) * uRoom.x, dot(V, Bt) / max(dot(Bt, Bt), 1e-6) * uRoom.y, max(-dot(V, Ng), 0.02) / 5.0);
    if (abs(dr.x) < 1e-4) dr.x = 1e-4; if (abs(dr.y) < 1e-4) dr.y = 1e-4; // a ray exactly level meets no floor
    vec3 tt = vec3((step(0.0, dr.x) - f.x) / dr.x, (step(0.0, dr.y) - f.y) / dr.y, 1.0 / dr.z);
    float t = min(tt.x, min(tt.y, tt.z)); vec3 p = vec3(f, 0.0) + dr * t;
    vec3 wall = mix(mix(vec3(0.62, 0.55, 0.44), vec3(0.5, 0.56, 0.58), step(0.5, r1)), vec3(0.66, 0.62, 0.58), step(0.8, r1)), col = wall;
    if (t == tt.y) { col = dr.y < 0.0 ? vec3(0.2, 0.15, 0.11) * (0.8 + 0.4 * step(0.5, fract(p.x * 6.0))) : vec3(0.74); }
    else if (t == tt.z) { vec2 q = p.xy; col *= 1.0 - 0.75 * step(abs(q.x - 0.3 - r2 * 0.4), 0.13) * step(q.y, 0.62); col = mix(col, vec3(0.16, 0.24, 0.34), step(abs(q.x - 0.75 + r2 * 0.3), 0.09) * step(abs(q.y - 0.62), 0.08)); }
    else { col *= 0.78; col *= 1.0 - 0.5 * step(p.y, 0.4) * step(abs(p.z - 0.6), 0.22); }
    float nt = clamp(emissive.r, 0.0, 1.3), lit = step(0.36, r0), lampd = length(p - vec3(0.5, 0.96, 0.5));
    vec3 warm = mix(vec3(1.0, 0.68, 0.36), vec3(0.86, 0.94, 1.0), step(0.7, r2));
    vec3 inside = col * (mix(0.42, 0.1, p.z) * (1.0 - min(nt, 1.0)) * 0.55 + lit * (nt * 1.25 + 0.05) * warm * (0.35 + 0.65 / (1.0 + 5.0 * lampd * lampd)));
    if (t == tt.y && dr.y > 0.0) inside += lit * (nt * 3.0 + 0.12) * warm * step(abs(p.x - 0.5), 0.2) * step(abs(p.z - 0.45), 0.12);
    // curtains and blinds hang right behind the glass
    vec2 q = f + dr.xy * (0.06 / dr.z); float cw = r2 < 0.45 ? 0.24 + r1 * 0.1 : 0.0, cur = step(q.x, cw) + step(1.0 - cw, q.x); vec3 cloth = mix(vec3(0.7, 0.66, 0.58), vec3(0.42, 0.24, 0.2), step(0.6, r1)) * (0.72 + 0.28 * sin(q.x * 95.0));
    if (r2 > 0.72) { cur = step(1.0 - 0.5 * r1 - 0.12, q.y); cloth = vec3(0.68) * (0.6 + 0.4 * step(0.35, fract(q.y * 34.0))); }
    inside = mix(inside, cloth * ((1.0 - min(nt, 1.0)) * 0.3 + lit * nt * 0.5 * warm), min(cur, 1.0));
    inside = mix(inside, vec3(0.12, 0.13, 0.14) * (1.0 - min(nt, 1.0)) * 0.7 + lit * nt * 0.42 * warm, far);
    float fr = pow(1.0 - clamp(-dot(V, Ng), 0.0, 1.0), 4.0);
    totalEmissiveRadiance = gm * (inside * (1.0 - 0.85 * fr) * mix(vec3(1.0), diffuseColor.rgb * 3.0, 0.45));
    diffuseColor.rgb *= 1.0 - 0.8 * gm;
  } else totalEmissiveRadiance = vec3(0.0);
}`;

const NFM = '#ifdef SRF_WAVES\n' + C.normal_fragment_maps.replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale * (1.0 - 0.95 * ribB);') + '\n#else\n#include <normal_fragment_maps>\n#endif';
export function enhance(sh) {
  if (this.userData.room) { sh.uniforms.uRoom = { value: this.userData.room }; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + ROOM_PARS).replace('#include <emissivemap_fragment>', ROOM); }
  const m = this, s = m.userData.srf;
  Object.assign(sh.uniforms, SU);
  sh.uniforms.uSurf = { value: s ? new THREE.Vector4(s[0], s[1], s[2], s[3]) : m.transparent ? new THREE.Vector4(0, 0, 0, 0.3) : NOSRF };
  sh.uniforms.uAtm = { value: ATM };
  if (m.userData.mt) sh.uniforms.uMt = { value: m.userData.mt };
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>' + V_PARS)
    .replace('#include <begin_vertex>', '#include <begin_vertex>' + V_SWAY)
    .replace('#include <project_vertex>', V_MAIN + '\n#include <project_vertex>');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + F_PARS)
    .replace('#include <map_fragment>', F_MAP).replace('#include <normal_fragment_maps>', NFM)
    .replace('#include <alphatest_fragment>', LEAF_A + '\n#include <alphatest_fragment>')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + F_SURF)
    .replace('#include <lights_fragment_begin>', LFB)
    .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n  reflectedLight.indirectDiffuse *= srfAO; reflectedLight.indirectSpecular *= srfAO * srfAO;')
    .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n#ifdef OPAQUE\n  gl_FragColor.a += srfRefl;\n#endif');
  if (G.quality === 'low') sh.fragmentShader = '#define SRF_LQ\n' + sh.fragmentShader;
}
const P = THREE.MeshStandardMaterial.prototype;
P.onBeforeCompile = enhance;
P.customProgramCacheKey = function () { return 'srf' + (G.quality === 'low' ? 'L' : ''); };

// a ground material: patches, puddles, how readily cover lies on it
export function ground(m, o = {}) {
  m.userData.srf = [o.cover ?? 1, o.puddle ?? 1, o.macro ?? 1, o.soak ?? 1];
  m.defines = Object.assign(m.defines || {}, { SRF_GROUND: '' });
  return m;
}

// rock with layers and cracks, green or sandy feet, snow above a line. Numbers live in userData.mt
export function rangeMat(o) {
  const m = new THREE.MeshStandardMaterial({ color: o.rock, roughness: 1, flatShading: !!o.flat });
  const c = (h) => { const q = new THREE.Color(h); return [q.r, q.g, q.b]; };
  m.defines = Object.assign(m.defines || {}, { SRF_RANGE: '' });
  m.userData.mt = [...c(o.foot ?? o.rock), o.footTop ?? 60, ...c(o.rock2 ?? o.rock), o.woods ?? 0, o.snow ?? 9999, o.scale ?? 1];
  if (o.flat) m.userData.srf = [1, 0, 0, 1];
  return m;
}

export function initSurface(noise) {
  SU.uNoiT.value = noise;
  const one = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); one.needsUpdate = true;
  SU.uSkyT.value = one; SU.uShT.value = one; SU.uLampT.value = one;
}
// every street lamp in one small picture (so there can be any number of them, for the price of one)
const LN = 256;
let lampTex = null, lampD = null;
function lampMap(heads, x0, z0, W, D) {
  if (!lampTex) { lampD = new Uint16Array(LN * LN * 4); lampTex = new THREE.DataTexture(lampD, LN, LN, THREE.RGBAFormat, THREE.HalfFloatType); lampTex.magFilter = lampTex.minFilter = THREE.LinearFilter; }
  const F = new Float32Array(LN * LN * 4), R = 19, sx = W / LN, sz = D / LN;
  for (const [lx, ly, lz] of heads) {
    const i0 = Math.max(0, Math.floor((lx - R - x0) / sx)), i1 = Math.min(LN - 1, Math.ceil((lx + R - x0) / sx)), j0 = Math.max(0, Math.floor((lz - R - z0) / sz)), j1 = Math.min(LN - 1, Math.ceil((lz + R - z0) / sz));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = lx - (x0 + (i + 0.5) * sx), dz = lz - (z0 + (j + 0.5) * sz), r = Math.hypot(dx, dz); if (r > R) continue;
      const w = 1 - r / R, I = (62 * w * w * (3 - 2 * w)) / (r * r + ly * ly), k = (j * LN + i) * 4;
      F[k] += dx * I; F[k + 1] += dz * I; F[k + 2] += I; F[k + 3] += ly * I;
    }
  }
  for (let i = 0; i < F.length; i++) lampD[i] = THREE.DataUtils.toHalfFloat(F[i]);
  lampTex.needsUpdate = true; SU.uLampT.value = lampTex;
}

// ---------------------------------------------------------------- the map from above
const N = 512;
const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const quadGeo = new THREE.BufferGeometry();
quadGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3));
quadGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
const QV = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export class SkyMap {
  constructor(renderer) {
    this.r = renderer;
    const ok = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
    this.ok = ok;
    if (!ok) return;
    const rt = () => { const t = new THREE.WebGLRenderTarget(N, N, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, depthBuffer: false }); t.texture.generateMipmaps = false; return t; };
    this.raw = new THREE.WebGLRenderTarget(N, N, { type: THREE.HalfFloatType, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter, depthBuffer: true });
    this.a = rt(); this.b = rt(); this.sky = rt(); this.sh = rt(); this.shB = rt();
    this.scene = new THREE.Scene(); this.quad = new THREE.Mesh(quadGeo, null); this.quad.frustumCulled = false; this.scene.add(this.quad);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
    // height of what is seen from above, and whether it is grass
    const hm = (grass) => new THREE.ShaderMaterial({
      uniforms: { uG: { value: grass } }, side: THREE.DoubleSide,
      vertexShader: `varying float vY; void main(){ vec3 transformed = position; vec4 p = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
        #endif
        p = modelMatrix * p; vY = p.y; gl_Position = projectionMatrix * viewMatrix * p; }`,
      fragmentShader: 'uniform float uG; varying float vY; void main(){ gl_FragColor = vec4(vY, 0.0, uG, 1.0); }',
    });
    this.mat0 = hm(0); this.mat1 = hm(1);
    const pass = (fs, u) => new THREE.ShaderMaterial({ vertexShader: QV, fragmentShader: fs, depthTest: false, depthWrite: false, uniforms: Object.assign({ t: { value: null }, px: { value: 1 / N } }, u) });
    // thin things (cables, rails, lamp posts) are no roof: shrink, then grow back
    this.mMin = pass('uniform sampler2D t; uniform float px; varying vec2 vUv; void main(){ vec4 c = texture2D(t, vUv); float m = c.r; for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++) m = min(m, texture2D(t, vUv + vec2(i,j)*px).r); gl_FragColor = vec4(m, c.r, c.b, c.r); }');
    this.mMax = pass('uniform sampler2D t; uniform float px; varying vec2 vUv; void main(){ vec4 c = texture2D(t, vUv); float m = c.r; for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++) m = max(m, texture2D(t, vUv + vec2(i,j)*px).r); gl_FragColor = vec4(m, min(m, c.a), c.b, c.a); }');
    this.mBlur = pass('uniform sampler2D t; uniform vec2 dir; varying vec2 vUv; void main(){ vec4 c = texture2D(t, vUv); float s = 0.0, w = 0.0; for(int i=-6;i<=6;i++){ float k = exp(-float(i*i)/14.0); s += min(texture2D(t, vUv + dir*float(i)).g, 26.0)*k; w += k; } gl_FragColor = vec4(c.r, s/w, c.b, c.a); }', { dir: { value: new THREE.Vector2() } });
    // walk towards the sun over the heights: the highest line of shade over each point
    this.mSun = pass(`uniform sampler2D t; uniform vec3 sun; uniform vec2 inv; varying vec2 vUv;
      void main(){ vec2 h = normalize(sun.xz + 1e-5); float tan1 = sun.y / max(0.05, length(sun.xz)); float s = 1.6, top = -50.0;
        float jit = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(0.06711056,0.00583715))));
        s += jit * 0.8;
        for(int i=0;i<44;i++){ vec2 u = vUv + h*s*inv; if(u.x<0.0||u.y<0.0||u.x>1.0||u.y>1.0) break; top = max(top, texture2D(t, u).r - s*tan1); s *= 1.075; s += 0.35; }
        gl_FragColor = vec4(top, 0.0, 0.0, 1.0); }`, { sun: { value: new THREE.Vector3(0, 1, 0) }, inv: { value: new THREE.Vector2() } });
    this.mShB = pass('uniform sampler2D t; uniform float px; varying vec2 vUv; void main(){ float s = 0.0; for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++) s += max(-30.0, texture2D(t, vUv + vec2(i,j)*px).r); gl_FragColor = vec4(s/9.0, 0.0, 0.0, 1.0); }');
    this.lastSun = new THREE.Vector3(9, 9, 9);
  }
  pass(mat, src, dst) { mat.uniforms.t.value = src.texture; this.quad.material = mat; this.r.setRenderTarget(dst); this.r.render(this.scene, quadCam); }
  // draw the zone's fixed things from straight above
  bake(K, isGrass) {
    if (!this.ok) return;
    const r = this.r, b = K.bounds || { x0: -70, x1: 70, z0: -70, z1: 70 }, M = 46;
    const x0 = b.x0 - M, x1 = b.x1 + M, z0 = (b.z0 ?? -70) - M, z1 = b.z1 + M;
    const W = x1 - x0, D = z1 - z0;
    this.box = { x0, z0, W, D };
    const c = this.cam; c.left = W / 2; c.right = -W / 2; c.top = D / 2; c.bottom = -D / 2; c.updateProjectionMatrix();
    // looking down with +x to the right and +z up the map, so a point's place in it is a plain scale
    c.position.set(x0 + W / 2, 250, z0 + D / 2); c.up.set(0, 0, 1); c.lookAt(c.position.x, 0, c.position.z); c.updateMatrixWorld(true);
    const swap = [], hidden = [];
    K.group.updateMatrixWorld(true);
    K.group.traverse((o) => {
      if (o === K.group) return;
      const m = o.isMesh && !o.isSkinnedMesh ? (Array.isArray(o.material) ? o.material[0] : o.material) : null;
      // the static batches and what stands directly in the zone; nothing that moves
      if (m && (o.matrixAutoUpdate === false || o.parent === K.group) && !m.userData.noSky && !(m.transparent && m.blending !== THREE.NormalBlending)) { swap.push([o, o.material]); o.material = isGrass && isGrass(m) ? this.mat1 : this.mat0; }
      else if (m || o.isSprite || o.isPoints || o.isLine || o.isSkinnedMesh) { if (o.layers.isEnabled(0)) { o.layers.disable(0); hidden.push(o); } }
    });
    const shown = K.group.visible; K.group.visible = true;
    const oldT = r.getRenderTarget(), ac = r.autoClear, shadow = r.shadowMap.autoUpdate, tm = r.toneMapping, cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha();
    r.autoClear = true; r.shadowMap.autoUpdate = false; r.toneMapping = THREE.NoToneMapping;
    r.setClearColor(0x000000, 1);
    r.setRenderTarget(this.raw); r.render(K.group, c);
    for (const [o, m] of swap) o.material = m;
    for (const o of hidden) o.layers.enable(0);
    K.group.visible = shown;
    this.pass(this.mMin, this.raw, this.a);
    this.pass(this.mMax, this.a, this.b);
    const d = this.mBlur.uniforms.dir.value;
    d.set(0.62 / W, 0); this.pass(this.mBlur, this.b, this.a);
    d.set(0, 0.62 / D); this.pass(this.mBlur, this.a, this.sky);
    r.setClearColor(cc, ca); r.setRenderTarget(oldT); r.autoClear = ac; r.shadowMap.autoUpdate = shadow; r.toneMapping = tm;
    SU.uSkyT.value = this.sky.texture; SU.uSkyR.value.set(x0, z0, 1 / W, 1 / D);
    this.lastSun.set(9, 9, 9); this.ready = true; this.muted = false;
    lampMap(K.lampHeads || [], x0, z0, W, D);
  }
  // on the highway between two zones the photo does not apply
  mute(on) { if (!this.ready || this.muted === on) return; this.muted = on; const b = this.box; if (on) SU.uSkyR.value.set(0, 0, 0, 0); else SU.uSkyR.value.set(b.x0, b.z0, 1 / b.W, 1 / b.D); }
  // the shade of far buildings, again whenever the sun has moved a little
  sun(dir) {
    if (!this.ok || !this.ready || this.lastSun.distanceToSquared(dir) < 0.00012) return;
    this.lastSun.copy(dir);
    const r = this.r, old = r.getRenderTarget(), ac = r.autoClear, tm = r.toneMapping, sh = r.shadowMap.autoUpdate;
    r.autoClear = false; r.toneMapping = THREE.NoToneMapping; r.shadowMap.autoUpdate = false;
    this.mSun.uniforms.sun.value.copy(dir); this.mSun.uniforms.inv.value.set(1 / this.box.W, 1 / this.box.D);
    this.pass(this.mSun, this.sky, this.shB);
    this.pass(this.mShB, this.shB, this.sh);
    r.setRenderTarget(old); r.autoClear = ac; r.toneMapping = tm; r.shadowMap.autoUpdate = sh;
    SU.uShT.value = this.sh.texture;
  }
}
