// Ground and wall photo textures are uploaded as texture arrays, so one material can blend many of them.
import * as THREE from '../vendor/three.js';
import { Q } from './globals.js';

let meta = null;
export async function texMeta(base) { return meta ??= await fetch(base + 'textures.json').then(r => r.json()); }
export async function image(url, size) {
  const r = await fetch(url); if (!r.ok) throw new Error('image ' + url + ' ' + r.status); const b = await r.blob(), o = { colorSpaceConversion: 'none', premultiplyAlpha: 'none', imageOrientation: 'flipY' };
  let im = await createImageBitmap(b, o); if (size && im.width !== size) { const s = await createImageBitmap(im, { resizeWidth: size, resizeHeight: size, resizeQuality: 'high' }); im.close(); im = s; } return im;
}

// one GL texture array from equally sized images; kind 'c' is colour (sRGB), 'n' is data
export async function textureArray(renderer, base, ids, kind, size) {
  const list = await Promise.all(ids.map(i => image(`${base}t/${i}_${kind}.webp`, size)));
  const gl = renderer.getContext(), t = new THREE.DataArrayTexture(null, size, size, ids.length), p = renderer.properties.get(t), g = gl.createTexture();
  const lv = Math.floor(Math.log2(size)) + 1; renderer.state.activeTexture(gl.TEXTURE0); renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, g);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, lv, kind === 'c' ? gl.SRGB8_ALPHA8 : gl.RGBA8, size, size, ids.length);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  list.forEach((im, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, im)); list.forEach(im => im.close());
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
  const an = renderer.extensions.get('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D_ARRAY, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min([2, 4, 8, 16][Q.level], renderer.capabilities.getMaxAnisotropy()));
  p.__webglInit = true; p.__webglTexture = g; p.__version = t.version = 0; t.colorSpace = kind === 'c' ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.generateMipmaps = false;
  renderer.state.unbindTexture?.(); t.userData.free = () => gl.deleteTexture(g);
  return t;
}

export const texBytes = { n: 0 };
export async function tex(url, { srgb = true, repeat = false, size = 0, aniso = 4, flip = true } = {}) {
  const im = await image(url, size), t = new THREE.Texture(im); t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.needsUpdate = true; t.onUpdate = () => { t.onUpdate = null; im.close(); }; return t;
}
export function canvasTex(w, h, draw, { srgb = true, repeat = false, mip = true, aniso = 4 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d', { willReadFrequently: false }), w, h, c);
  const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = mip; if (!mip) t.minFilter = THREE.LinearFilter; t.anisotropy = aniso; return t;
}
