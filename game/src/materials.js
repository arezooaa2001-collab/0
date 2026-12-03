// Shared materials and shader patches
import * as THREE from 'three';
import * as T from './textures.js';

export const U = {
  uTime: { value: 0 },
  uNight: { value: 0 },
  uRain: { value: 0 },
  uCam: { value: new THREE.Vector3() },
  uWind: { value: new THREE.Vector2(1, 0.3) },
  uWindStr: { value: 1 },
  uNoise: { value: null },
  uSnow: { value: 0 },
};

// Patch helper. hooks: {uniforms, vHead, vMain (after begin_vertex), vWorld (after worldpos), fHead, fColor (after color_fragment), fRough, fEmis (before output)}
export function patch(mat, key, h) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, h.uniforms || {});
    let vs = sh.vertexShader, fs = sh.fragmentShader;
    const uniDecl = 'uniform float uTime; uniform float uNight; uniform float uRain; uniform vec3 uCam; uniform vec2 uWind; uniform float uWindStr; uniform sampler2D uNoise; uniform float uSnow;\n';
    vs = uniDecl + (h.vHead || '') + vs;
    fs = uniDecl + (h.fHead || '') + fs;
    if (h.vMain) vs = vs.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + h.vMain);
    if (h.vEnd) vs = vs.replace('#include <fog_vertex>', '#include <fog_vertex>\n' + h.vEnd);
    if (h.fColor) fs = fs.replace('#include <color_fragment>', '#include <color_fragment>\n' + h.fColor);
    if (h.fRough) fs = fs.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + h.fRough);
    if (h.fMetal) fs = fs.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + h.fMetal);
    if (h.fEmis) fs = fs.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + h.fEmis);
    if (h.fEnd) fs = fs.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n' + h.fEnd);
    sh.vertexShader = vs; sh.fragmentShader = fs;
    if (h.onShader) h.onShader(sh);
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

// world-position varying (works with instancing)
export const WORLD_V = `
  vec4 _wp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    _wp = instanceMatrix * _wp;
  #endif
  _wp = modelMatrix * _wp;
  vWPos = _wp.xyz;
`;

let M = null;
export function materials() {
  if (M) return M;
  U.uNoise.value = T.noiseTex();
  const std = (o) => new THREE.MeshStandardMaterial(Object.assign({ vertexColors: true, roughness: 0.85, metalness: 0 }, o));

  const terrain = patch(std({ roughness: 0.96 }), 'terrain', {
    vHead: 'varying vec3 vWPos; varying vec3 vWN;\n', vEnd: WORLD_V + 'vWN = normalize(mat3(modelMatrix) * objectNormal);',
    fHead: 'varying vec3 vWPos; varying vec3 vWN;\n',
    fColor: `
      float dn = texture2D(uNoise, vWPos.xz * 0.11).r * 0.6 + texture2D(uNoise, vWPos.xz * 0.013).r * 0.6 + texture2D(uNoise, vWPos.xz * 0.9).r * 0.3;
      diffuseColor.rgb *= 0.62 + 0.52 * dn;
      if (vWPos.y < 0.05) {
        float dep = clamp(-vWPos.y * 0.25, 0.0, 1.0);
        vec2 cp = vWPos.xz * 0.45;
        float c = sin(cp.x * 2.1 + uTime * 1.3 + sin(cp.y * 1.7 + uTime)) * sin(cp.y * 2.3 - uTime * 1.1 + sin(cp.x * 1.4));
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.55, 0.75, 0.8), dep);
        diffuseColor.rgb += vec3(0.25, 0.3, 0.3) * pow(max(c, 0.0), 3.0) * (1.0 - dep * 0.6) * (1.0 - uNight);
      }
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.94, 0.98), uSnow * smoothstep(0.55, 0.8, vWN.y));
    `,
    fRough: 'roughnessFactor = mix(roughnessFactor, 0.35, uRain * 0.6);',
  });

  const road = patch(new THREE.MeshStandardMaterial({ map: T.asphaltTex(), roughness: 0.88, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 'road', {
    fRough: 'roughnessFactor = mix(roughnessFactor, 0.12, uRain);',
    fColor: 'diffuseColor.rgb *= mix(1.0, 0.55, uRain);',
  });
  const asphalt = patch(new THREE.MeshStandardMaterial({ map: T.plainAsphaltTex(), roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, vertexColors: true }), 'asphalt', {
    fRough: 'roughnessFactor = mix(roughnessFactor, 0.12, uRain);',
    fColor: 'diffuseColor.rgb *= mix(1.0, 0.55, uRain);',
  });
  const walk = std({ map: T.sidewalkTex(), roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const marking = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });

  const lampPatch = { fEmis: 'totalEmissiveRadiance = vColor * uNight * 2.4;' };
  const facades = [0, 1, 2, 3, 4].map((s) => {
    const f = T.facadeTex(s);
    const m = std({ map: f.map, emissiveMap: f.emissive, emissive: 0xffffff, roughnessMap: f.orm, metalnessMap: f.orm, roughness: 1, metalness: 1 });
    return patch(m, 'facade', { fEmis: 'totalEmissiveRadiance *= uNight * 1.35;', fColor: 'diffuseColor.rgb *= mix(1.0, 0.7, uRain);' });
  });
  const shop = T.shopfrontTex();
  const shopfront = patch(std({ map: shop.map, emissiveMap: shop.emissive, emissive: 0xffffff, roughness: 0.3, metalness: 0.2 }), 'shopfront', { fEmis: 'totalEmissiveRadiance *= 0.25 + uNight * 1.4;' });

  const multi = patch(std({ roughness: 1, metalness: 1 }), 'multi', {
    vHead: 'attribute vec2 rm; varying vec2 vRM;\n', vMain: 'vRM = rm;',
    fHead: 'varying vec2 vRM;\n', fRough: 'roughnessFactor = vRM.x;', fMetal: 'metalnessFactor = vRM.y;',
  });
  M = {
    terrain, multi, road, asphalt, walk, marking, shopfront,
    facade0: facades[0], facade1: facades[1], facade2: facades[2], facade3: facades[3], facade4: facades[4],
    rough: std({ roughness: 0.92 }),
    paint: std({ roughness: 0.55 }),
    plastic: std({ roughness: 0.4 }),
    metal: std({ roughness: 0.32, metalness: 0.85 }),
    chrome: std({ roughness: 0.12, metalness: 1 }),
    wood: std({ map: T.woodTex(), roughness: 0.8 }),
    floor: std({ map: T.tileFloorTex(), roughness: 0.35 }),
    fabric: std({ map: T.fabricTex(), roughness: 0.95 }),
    stone: patch(std({ roughness: 0.9 }), 'stone', { vHead: 'varying vec3 vWPos;\n', vEnd: WORLD_V, fHead: 'varying vec3 vWPos;\n', fColor: 'diffuseColor.rgb *= 0.7 + 0.55 * texture2D(uNoise, (vWPos.xz + vWPos.yy) * 0.35).r;' }),
    sand: std({ map: T.sandTex(), roughness: 1 }),
    dirt: patch(std({ roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), 'dirt', { vHead: 'varying vec3 vWPos;\n', vEnd: WORLD_V, fHead: 'varying vec3 vWPos;\n', fColor: 'diffuseColor.rgb *= 0.6 + 0.6 * texture2D(uNoise, vWPos.xz * 0.5).r + 0.25 * texture2D(uNoise, vWPos.xz * 2.3).r;', fRough: 'roughnessFactor = mix(roughnessFactor, 0.4, uRain);' }),
    glass: new THREE.MeshStandardMaterial({ color: 0x9ec4d8, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }),
    lamp: patch(std({ emissive: 0xffffff, roughness: 0.4 }), 'lamp', lampPatch),
    emissive: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    grassPatch: patch(std({ roughness: 1 }), 'grasspatch', { vHead: 'varying vec3 vWPos;\n', vEnd: WORLD_V, fHead: 'varying vec3 vWPos;\n', fColor: 'diffuseColor.rgb *= 0.7 + 0.5 * texture2D(uNoise, vWPos.xz * 0.2).r;' }),
    water2: null,
  };
  M.glass.envMapIntensity = 1.6;
  return M;
}

export function setEnv(envTex) {
  const m = materials();
  for (const k in m) { const mm = m[k]; if (mm && mm.isMeshStandardMaterial) { mm.envMap = envTex; mm.needsUpdate = true; } }
}
