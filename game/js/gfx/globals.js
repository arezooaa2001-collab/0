// Values every shader in the world can read. One vec4 array is uploaded per material, and the
// built-in three.js shader chunks are extended so that all objects share fog, sun shadow, wetness,
// snow, tint and underwater light without any per-material work.
import * as THREE from '../vendor/three.js';

export const G = new Float32Array(20 * 4);
// slot names → index of the vec4
export const S = { time: 0, sun: 1, sunCol: 2, fog: 3, fogA: 4, fogB: 5, wind: 6, tint: 7, world: 8, cam: 9, player: 10, terr: 11, flood: 12, water: 13, flash: 14, wave: 15, misc: 16, hole: 17, beam: 18, extra: 19 };
export const setG = (slot, x, y, z, w) => { const o = S[slot] * 4; G[o] = x; if (y !== undefined) G[o + 1] = y; if (z !== undefined) G[o + 2] = z; if (w !== undefined) G[o + 3] = w; };
export const getG = (slot, i) => G[S[slot] * 4 + i];

const px = (r, g, b, a) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1); t.needsUpdate = true; return t; };
export const shared = {
  uG: { value: G },
  tI: { value: px(0, 0, 255, 0) },      // terrain: normal x, normal z, sky visibility, height
  tS: { value: px(0, 0, 0, 0) },        // terrain: height below which the sun is blocked
  tCl: { value: px(0, 0, 0, 255) },     // tiling noise: r soft fbm, g cells, b fine fbm, a caustic
  tSk: { value: px(120, 150, 190, 255) }, // sky colours by direction
  tGl: { value: px(0, 0, 0, 0) },       // baked glow of lamps, fires and crystals on their surroundings
  tMir: { value: null }, uMir: { value: new THREE.Matrix4() } // mirrored view for water and wet ground
};
export const Q = { level: 2 };          // 0 low, 1 medium, 2 high, 3 ultra

export const GLSL = /* glsl */`
uniform vec4 uG[20];
uniform sampler2D tI, tS, tCl, tSk, tGl;
#define uTime uG[0].x
#define uSun uG[1].xyz
#define uWaterY uG[8].z
vec2 terrUV(vec2 p){ return p * uG[11].x + .5; }
// water surface height, with the flooded side of a tsunami raised
float waterAt(vec2 p){ float s = dot(p, uG[12].xy) - uG[12].z; return max(uG[8].z, mix(uG[12].w, uG[8].z, smoothstep(-30., 4., s))); }
vec3 skyAt(vec3 d){ float e = asin(clamp(d.y,-1.,1.)) * .63662; return texture2D(tSk, vec2(atan(d.z, d.x) * .159155 + .5, .5 + .5 * sign(e) * sqrt(abs(e)))).rgb; }
float worldSun(vec3 p){
  float s = 1.; vec2 uv = terrUV(p.xz);
  if (abs(uv.x-.5) < .499 && abs(uv.y-.5) < .499) { float h = texture2D(tS, uv).r; s = smoothstep(-.9, .9, p.y - h + .55); }
  #if QL > 0
  if (uG[2].w > .01) { vec2 c = (p.xz - uSun.xz / max(uSun.y,.15) * (p.y - 300.)) * .00085 + uG[6].xy * uTime * .0016; s *= 1. - uG[2].w * smoothstep(.48, .72, texture2D(tCl, c).r); }
  #endif
  float w = waterAt(p.xz) - p.y;
  if (w > 0.) {
    #if QL > 0
    vec2 q = (p.xz + uSun.xz * w) * .085; float t = uTime * .021;
    float c1 = texture2D(tCl, q + vec2(t, t*.7)).a, c2 = texture2D(tCl, q * 1.31 - vec2(t*.8, -t)).a; float ca = min(c1, c2);
    s *= mix(1., .55 + 2.6 * ca * ca, exp(-w * .045));
    #endif
    s *= exp(-w * uG[13].w * .35);
  }
  return s;
}
vec4 fogOf(vec3 wp, vec3 cam){
  vec3 v = wp - cam; float d = max(length(v), .001); vec3 rd = v / d;
  if (uG[9].w > .5) { // camera below the surface
    float f = 1. - exp(-d * uG[13].w * 1.25); float up = clamp(rd.y * .5 + .5, 0., 1.);
    float deep = exp(-max(waterAt(wp.xz) - mix(wp.y, cam.y, .5), 0.) * .02);
    return vec4(uG[13].rgb * (.35 + 1.25 * up * up) * deep * uG[16].x + uG[14].rgb * .3, f);
  }
  float b = uG[3].y, k = b * rd.y * d;
  float fi = uG[3].x * exp(-b * clamp(cam.y - uG[3].z, -30., 400.)) * max(d - uG[4].w, 0.) * (abs(k) > 1e-3 ? (1. - exp(-k)) / k : 1.);
  float f = min(1. - exp(-max(fi, 0.)), uG[3].w);
  vec3 fc = skyAt(normalize(vec3(rd.x, clamp(rd.y, .015, .35), rd.z))) * uG[4].rgb;
  float s = pow(max(dot(rd, uSun), 0.), 7.); fc += uG[5].rgb * s; fc += uG[14].rgb * .22;
  return vec4(fc, f);
}
// light swallowed by water between the surface and something below it, seen from above
vec3 throughWater(vec3 col, vec3 wp, vec3 cam){
  float wl = waterAt(wp.xz), dep = wl - wp.y; if (dep <= 0. || uG[9].w > .5 || cam.y < wl) return col;
  vec3 rd = normalize(wp - cam); float t = min(dep / max(-rd.y, .06), dep * 3.2 + 6.) + dep;
  vec3 k = exp(-t * uG[13].w * (vec3(1.45, .72, .55) + .25 * (1. - uG[13].rgb)));
  return col * k + uG[13].rgb * uG[16].x * (1. - k);
}
`;

export const glslHead = (vertex = false) => `#define QL ${Q.level}\n` + (vertex ? GLSL.replace('uniform sampler2D tI', 'uniform highp sampler2D tI') : GLSL);

const FOG_V = /* glsl */`
#ifdef USE_FOG
  vFogW = cameraPosition + (mvPosition.xyz) * mat3(viewMatrix);
#endif`;
const FOG_F = /* glsl */`
#ifdef USE_FOG
  #ifndef NO_WATERTINT
  gl_FragColor.rgb = throughWater(gl_FragColor.rgb, vFogW, cameraPosition);
  #endif
  { vec4 fg = fogOf(vFogW, cameraPosition);
  #ifdef ADD_BLEND
    gl_FragColor.rgb *= 1. - fg.a;
  #else
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fg.rgb * (
    #ifdef PREMUL
      gl_FragColor.a
    #else
      1.
    #endif
    ), fg.a);
  #endif
  }
#endif`;

// shading of the surface itself: wet, snowed on, recoloured by a wish, swept by the wish wave
const SURFACE = /* glsl */`
#if defined( STANDARD ) && defined( USE_FOG )
{
  vec3 wn = inverseTransformDirection(normal, viewMatrix);
  #ifndef NO_SURF
  float wl = waterAt(vFogW.xz), above = vFogW.y - wl;
  float wet = max(uG[0].z * smoothstep(-.3, .6, wn.y), smoothstep(.75, .05, above) * smoothstep(-2.2, -.3, above) * step(-900., wl));
  #ifndef TERRAIN
  wet *= .75;
  #endif
  if (wet > .004) { float por = 1. - metalnessFactor; diffuseColor.rgb *= mix(1., .52, wet * por * smoothstep(.02, .25, roughnessFactor)); roughnessFactor = mix(roughnessFactor, .13, wet * .72); }
  float sn = uG[0].w; if (sn > .004) { float nz = texture2D(tCl, vFogW.xz * .06).b; sn *= smoothstep(.35, .62, wn.y - .25 + nz * .45 + sn * .2); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86,.89,.94), sn); roughnessFactor = mix(roughnessFactor, .72, sn); metalnessFactor *= 1. - sn; }
  if (uG[7].w > .004) {
    float a = uG[7].w; int md = int(uG[8].x + .5); vec3 tc = uG[7].rgb; float lum = dot(diffuseColor.rgb, vec3(.3,.59,.11));
    if (md == 2) { diffuseColor.rgb = mix(diffuseColor.rgb, tc * (.55 + lum), a); metalnessFactor = mix(metalnessFactor, .95, a); roughnessFactor = mix(roughnessFactor, .2 + lum * .3, a); }
    else if (md == 3) { diffuseColor.rgb = mix(diffuseColor.rgb, mix(tc, vec3(.85,.95,1.), .4) * (.45 + lum * .7), a); roughnessFactor = mix(roughnessFactor, .07, a); }
    else if (md == 4) { vec3 gp = abs(fract(vFogW * .5) - .5); vec3 gw = fwidth(vFogW * .5) * 1.2; vec3 ln = 1. - smoothstep(vec3(.0), gw + .012, .5 - gp); vec3 bn = abs(wn); float g1 = max(max(ln.x * (1.-bn.x), ln.y * (1.-bn.y)), ln.z * (1.-bn.z)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.012,.014,.02), a); totalEmissiveRadiance += tc * g1 * 2.2 * a; roughnessFactor = mix(roughnessFactor, .3, a); }
    else if (md == 5) { float st = sin((vFogW.x + vFogW.z * .6 + vFogW.y * 1.4) * 1.7 + 2. * texture2D(tCl, vFogW.xz * .02).r); diffuseColor.rgb = mix(diffuseColor.rgb, mix(tc, vec3(.93), smoothstep(-.12, .12, st)) * (.65 + lum * .5), a); roughnessFactor = mix(roughnessFactor, .28, a); }
    else if (md == 6) { vec3 cb = floor(vFogW * 1.001); float ck = mod(cb.x + cb.y + cb.z, 2.); vec3 q = floor(diffuseColor.rgb * 6. + .5) / 6.; diffuseColor.rgb = mix(diffuseColor.rgb, q * tc * (.82 + .3 * ck), a); roughnessFactor = mix(roughnessFactor, .9, a); }
    else if (md == 7) { float h = fract(texture2D(tCl, vFogW.xz * .004).r * 2. + vFogW.y * .02 + uTime * .05); vec3 rb = .55 + .45 * cos(6.2831 * (h + vec3(0.,.33,.67))); diffuseColor.rgb = mix(diffuseColor.rgb, rb * (.35 + lum * 1.2), a); }
    else if (md == 8) {
      #ifdef TERRAIN
      float c1 = texture2D(tCl, vFogW.xz * .019 + uTime * .0011).b, c2 = texture2D(tCl, vFogW.xz * .087 - uTime * .0017).r, c3 = texture2D(tCl, vFogW.xz * .0061 + uTime * .0005).g, cw = abs(c1 - .47 + (c2 - .5) * .34);
      float cr = 1. - smoothstep(.004, .062, cw), pool = smoothstep(.57, .70, c1 * .62 + c3 * .40), vv = clamp(cr * cr + pool, 0., 1.), rk = texture2D(tCl, vFogW.xz * .31).b; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.034, .027, .025) * (.35 + rk * 1.5), a); vec3 hot = tc * tc * (.8 + 3.6 * vv) + vec3(1.2, .62, .22) * tc.r * pow(vv, 5.) * 1.4;
      totalEmissiveRadiance += a * hot * vv * (.8 + .2 * sin(uTime * 1.9 + vFogW.x * .35 + c1 * 9.)) + a * tc * .055 * (1. - vv) * smoothstep(.2, .02, cw); roughnessFactor = mix(roughnessFactor, .62, a);
      #endif
    }
    else diffuseColor.rgb = mix(diffuseColor.rgb, tc * (.25 + lum * 1.5), a);
  }
  #endif
  if (uG[15].w > 0.) { float d = length(vFogW - uG[15].xyz) - uG[15].w; float r = exp(-abs(d) * (d > 0. ? 1.6 : .22)); totalEmissiveRadiance += vec3(1.25, .86, .38) * r * uG[16].y; }
}
#endif`;

const DIR_LIGHTS = /* glsl */`
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
  DirectionalLight directionalLight = directionalLights[ 0 ];
  getDirectionalLightInfo( directionalLight, directLight );
  {
    float sSh = 1.0;
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    if ( receiveShadow ) sSh = cascadeShadow();
    #endif
    #ifdef USE_FOG
    sSh *= worldSun( vFogW );
    #endif
    directLight.color *= sSh;
    vec3 sunIn = directLight.color;
    RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
    #ifdef LEAF
    #ifndef LEAF_TINT
    #define LEAF_TINT vec3(1.05, 1.15, .45)
    #endif
    { float bk = saturate(dot(-geometryNormal, directLight.direction) * .6 + .4); float fw = pow(saturate(dot(-geometryViewDir, directLight.direction)), 4.);
      reflectedLight.directDiffuse += sunIn * diffuseColor.rgb * LEAF_TINT * (bk * .20 + fw * .55) * LEAF; }
    #endif
  }
  #if NUM_DIR_LIGHTS > 2
  directionalLight = directionalLights[ 2 ]; getDirectionalLightInfo( directionalLight, directLight );
  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  #endif
#endif`;

const SHADOW_FN = /* glsl */`
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  float shQuad(sampler2D m, vec2 uv, float z, float n){ vec2 t = uv * n - .5, f = fract(t); t = (floor(t) + .5) / n; float s = 1. / n;
    return mix(mix(texture2DCompare(m, t, z), texture2DCompare(m, t + vec2(s, 0.), z), f.x), mix(texture2DCompare(m, t + vec2(0., s), z), texture2DCompare(m, t + vec2(s), z), f.x), f.y); }
  float cascadeShadow(){
    vec3 a = vDirectionalShadowCoord[0].xyz; vec2 e = abs(a.xy - .5); float in0 = smoothstep(.5, .43, max(e.x, e.y)) * step(a.z, 1.);
    float s = 1.;
    #if NUM_DIR_LIGHT_SHADOWS > 1
    if (in0 < 1.) { vec3 b = vDirectionalShadowCoord[1].xyz; vec2 g = abs(b.xy - .5); float in1 = smoothstep(.5, .42, max(g.x, g.y)) * step(b.z, 1.); if (in1 > 0.) s = mix(1., shQuad(directionalShadowMap[1], b.xy, b.z + directionalLightShadows[1].shadowBias, directionalLightShadows[1].shadowMapSize.x), in1); }
    #endif
    if (in0 > 0.) { float n = directionalLightShadows[0].shadowMapSize.x, z = a.z + directionalLightShadows[0].shadowBias, o = directionalLightShadows[0].shadowRadius / n, r;
      #if QL > 1
      float an = 6.2831 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); vec2 q = vec2(cos(an), sin(an)) * o;
      r = .25 * (shQuad(directionalShadowMap[0], a.xy + q, z, n) + shQuad(directionalShadowMap[0], a.xy - q, z, n) + shQuad(directionalShadowMap[0], a.xy + vec2(-q.y, q.x) * .6, z, n) + shQuad(directionalShadowMap[0], a.xy + vec2(q.y, -q.x) * .6, z, n));
      #else
      r = shQuad(directionalShadowMap[0], a.xy, z, n);
      #endif
      s = mix(s, r, in0); }
    return s;
  }
#endif`;

let patched = false;
const orig = {};
export function patchChunks() {
  const C = THREE.ShaderChunk;
  if (!patched) for (const k of ['fog_pars_vertex', 'fog_vertex', 'fog_pars_fragment', 'fog_fragment', 'emissivemap_fragment', 'lights_fragment_begin', 'shadowmap_pars_fragment', 'aomap_fragment']) orig[k] = C[k];
  patched = true;
  C.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vFogW;\n#endif\n';
  C.fog_vertex = FOG_V;
  C.fog_pars_fragment = `#define QL ${Q.level}\n#ifdef USE_FOG\n varying vec3 vFogW;\n${GLSL}\n#endif\n`;
  C.fog_fragment = FOG_F;
  C.emissivemap_fragment = orig.emissivemap_fragment + SURFACE;
  // keep point/spot/hemi parts, replace the directional loop by the cascaded sun
  const L = orig.lights_fragment_begin, i0 = L.indexOf('#if ( NUM_DIR_LIGHTS > 0 )'), i1 = L.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )');
  C.lights_fragment_begin = L.slice(0, i0) + DIR_LIGHTS + '\n' + L.slice(i1);
  C.shadowmap_pars_fragment = orig.shadowmap_pars_fragment + `\n#ifndef QL\n#define QL ${Q.level}\n#endif\n` + SHADOW_FN;
  C.aomap_fragment = orig.aomap_fragment + /* glsl */`
#if defined( STANDARD ) && defined( USE_FOG )
{ vec2 tuv = terrUV(vFogW.xz); vec4 ti = texture2D(tI, tuv); float inb = step(abs(tuv.x-.5), .499) * step(abs(tuv.y-.5), .499);
  float ta = mix(1., ti.b, inb);
  #ifndef TERRAIN
  float gh = vFogW.y - ti.a; vec3 wn2 = inverseTransformDirection(normal, viewMatrix); ta = mix(1., mix(ta, 1., smoothstep(0., 14., gh)) * mix(.45, 1., clamp(smoothstep(-.35, 1.5, gh) + max(wn2.y, 0.) * .6, 0., 1.)), inb);
  #endif
  reflectedLight.indirectDiffuse *= ta; reflectedLight.indirectSpecular *= mix(1., ta, .85);
  vec4 gl = texture2D(tGl, tuv); reflectedLight.indirectDiffuse += gl.rgb * (inb * uG[16].z) * diffuseColor.rgb * exp(-abs(vFogW.y - gl.a) * .10); }
#endif`;
  THREE.Material.prototype.onBeforeCompile = function baseCompile(sh) { Object.assign(sh.uniforms, shared); };
  THREE.Material.prototype.customProgramCacheKey = function key() { return this.onBeforeCompile.toString().length + '|' + (this.userData.key ?? '') + '|q' + Q.level; };
}

// for materials that need their own shader edits
export function extend(mat, key, fn) {
  mat.userData.key = key;
  mat.onBeforeCompile = sh => { Object.assign(sh.uniforms, shared); fn(sh); };
  return mat;
}
