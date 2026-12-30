// How the wind moves leaves, flowers and branches: a slow sway in gusts that cross the land, and a quick flutter.
export const WIND_V = /* glsl */`
#ifndef WINDY
#define WINDY
uniform vec4 uG[20]; uniform sampler2D tCl; attribute vec2 aE;
vec3 windOff(vec3 wo, float y, float flex, float ph, float leaf){ float t = uG[0].x; float g = texture2D(tCl, wo.xz * .0021 - uG[6].xy * t * .014).r; float st = uG[6].z * (.25 + 1.5 * g); float sw = sin(t * 1.25 + wo.x * .21 + wo.z * .17) * .45 + .75; vec3 o = vec3(uG[6].x, 0., uG[6].y) * st * sw * flex; float f = t * (4.2 + ph * 4.) + ph * 41. + y * 1.7; o += vec3(sin(f), sin(f * 1.3 + 1.), cos(f * .9)) * .05 * leaf * (.35 + st); return o; }
#endif
`;
