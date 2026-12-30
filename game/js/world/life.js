// Animals that live in a world: they graze, look up, run away, take off, circle, land again, swim and
// flutter about. They only enliven the place: every player sees their own, and nobody is hurt by them.
// Loud noises and people who come too near startle them.
import { Pack, ZOO } from '../gfx/critter.js';
import { Q } from '../gfx/globals.js';
import { LAYER } from '../gfx/engine.js';
import { RNG, TAU, PI, clamp, lerp, damp, dampAng, angDiff, smooth, hashStr } from '../core/util.js';

const rnd = Math.random, rr = (a, b) => a + (b - a) * rnd(), { sin, cos, hypot, atan2, abs, min, max } = Math, pick = L => L[rnd() * L.length | 0];
// how far away animals hear a noise, in metres
export const LOUD = { boom: 60, nuke: 260, cannon: 70, rocket: 26, shot: 17, laser: 13, zap: 13, roar: 48, screech: 40, growl: 18, crash: 34, crack: 26, collapse: 60, slam: 34, rumble: 60, thunder: 55, thud: 16, stomp: 26, hook: 9, pulse: 26, horn: 30, whistle: 26, siren: 26, charge: 12, throw: 7, ufo: 40, skid: 14 };

// s size, w and r speed when walking and running, fear metres, hop height of its leaps, solid radius, voice [sound, seconds between, how loud, pitch]
const BEAST = {
  deer: { w: 1, r: 9.5, fear: 17, hop: .10 }, doe: { w: 1, r: 9.5, fear: 17, hop: .10 }, reindeer: { w: 1, r: 8.5, fear: 13, hop: .08 }, gazelle: { w: 1.1, r: 12, fear: 20, hop: .16 }, sheep: { w: .7, r: 4.6, fear: 5.5, hop: .06, voice: ['baa', 7, .55] }, ibex: { w: .9, r: 7.5, fear: 13, hop: .10, slope: .95 }, cow: { w: .8, r: 4, fear: 4, solid: .55, voice: ['moo', 12, .8] }, boar: { w: 1, r: 7, fear: 9, hop: .05, voice: ['growl', 22, .12, 1.7] },
  fox: { w: 1.5, r: 7.5, fear: 13 }, icefox: { w: 1.5, r: 7.5, fear: 11 }, dog: { w: 1.5, r: 6.5, fear: 2.6, tame: 1, voice: ['bark', 11, .5] }, cat: { w: .9, r: 6, fear: 5, voice: ['meow', 17, .4, 1] }, rabbit: { w: 1.1, r: 7.2, fear: 8, hop: .13, hops: 1 }, hare: { w: 1.1, r: 7.8, fear: 9, hop: .15, hops: 1 }, capybara: { w: .6, r: 3.6, fear: 4, gap: .66 }, tortoise: { w: .13, r: .2, fear: 0 },
  longneck: { w: 1.1, r: 1.5, fear: 0, solid: 1.3, turn: .22, voice: ['whale', 26, .5, .5] }, trike: { w: .9, r: 4.4, fear: 5, solid: .8, turn: .7, voice: ['growl', 20, .4, .7] }, compy: { s: 1.5, w: 1.6, r: 6.4, fear: 6.5, hop: .05, voice: ['screech', 24, .16, 2.1] }, seal: { w: .3, r: 1.1, fear: 4.5, wave: 1, voice: ['seal', 9, .5] }, hen: { s: .8, w: .5, r: 3.4, fear: 3, voice: ['cluck', 6, .4] }, puff: { w: .9, r: 4.8, fear: 5, hop: .28, hops: 1, voice: ['alien', 14, .25, 1.6] }, grazer: { w: 1.1, r: 7.5, fear: 13, voice: ['alien', 24, .2, .7] }, robot: { w: .7, r: 1.2, fear: 0, turn: .8, busy: 1, roll: 1 },
  lion: { w: 1.1, r: 11, fear: 3, hop: .10, voice: ['roar', 26, .34, 1.35] }, tiger: { w: 1.1, r: 11.5, fear: 3, hop: .10, voice: ['growl', 18, .5, .9] }, leopard: { w: 1.1, r: 12.5, fear: 3.2, hop: .12, voice: ['growl', 18, .4, 1.1] }, zebra: { w: 1.2, r: 11, fear: 11, hop: .11, voice: ['whinny', 24, .3, 1.25] }, giraffe: { w: 1.3, r: 8.5, fear: 9, hop: .12, solid: .5, turn: .6 }, elephant: { w: 1.3, r: 6, fear: 3, solid: 1.05, turn: .5, voice: ['trumpet', 20, .7] },
  horse: { w: 1.4, r: 12.5, fear: 5, hop: .13, solid: .42, voice: ['whinny', 18, .5] }, donkey: { w: 1, r: 7.5, fear: 4, hop: .07, voice: ['bray', 20, .5] }, camel: { w: 1.2, r: 8, fear: 4, solid: .5, turn: .8, voice: ['moo', 20, .4, .7] }, wolf: { w: 1.4, r: 10, fear: 6, hop: .08, voice: ['howl', 22, .45] }, panda: { w: .6, r: 3.4, fear: 3, turn: .8 }, monkey: { s: 1.3, w: 1.1, r: 6.5, fear: 4, hop: .16, voice: ['monkey', 9, .4] },
  pig: { w: .7, r: 4.6, fear: 3, hop: .05, voice: ['growl', 9, .22, 2.3] }, goat: { w: .9, r: 6.8, fear: 5, hop: .10, slope: .85, voice: ['baa', 9, .5, 1.25] }, croc: { w: .5, r: 3.6, fear: 0, turn: .6, voice: ['growl', 20, .35, .55] }, squirrel: { s: 1.6, w: 1.2, r: 5.6, fear: 5, hop: .10, hops: 1 }, mouse: { s: 2, w: .8, r: 3.6, fear: 4 }, penguin: { s: 1.15, w: .5, r: 1.8, fear: 2.6, wad: .15, gap: .4, voice: ['seal', 12, .3, 1.7] }, snake: { s: 1.3, w: .7, r: 2.4, fear: 2.6, glide: 1, voice: ['hiss', 12, .3, 1] }, peacock: { s: 1.35, w: .5, r: 3.2, fear: 2.6, voice: ['screech', 18, .18, 1.35] }
};
// s span of the wings, v speed, f wing beats a second, fear metres, g share of gliding
const WING = {
  gull: { s: 1.6, v: 9, f: 2.9, g: .5, fear: 8, voice: ['gull', 9, .5] }, crow: { s: 1.2, v: 9, f: 3.6, g: .3, fear: 9, voice: ['caw', 9, .5] }, pigeon: { s: .85, v: 12, f: 6.5, g: .2, fear: 5, flap: 1 }, dove: { s: .84, v: 11, f: 6.5, g: .2, fear: 5.5, flap: 1 }, sparrow: { s: .30, v: 8, f: 11, g: .3, fear: 5, voice: ['bird', 7, .4] }, robin: { s: .30, v: 8, f: 11, g: .3, fear: 5, voice: ['bird', 7, .4] }, bluetit: { s: .27, v: 8, f: 12, g: .3, fear: 5, voice: ['bird', 6, .4] }, swallow: { s: .42, v: 13, f: 7, g: .5, fear: 9 },
  macaw: { s: 1.35, v: 10, f: 4.2, g: .25, fear: 8, voice: ['screech', 9, .22, 1.5] }, parrot: { s: .85, v: 10, f: 6.5, g: .2, fear: 7, voice: ['bird', 6, .5, .7] }, eagle: { s: 2.3, v: 11, f: 1.9, g: .85, fear: 16, voice: ['screech', 18, .2, 1.9] }, vulture: { s: 2.7, v: 10, f: 1.7, g: .9, fear: 14 }, crane: { s: 2.3, v: 10, f: 2.1, g: .3, fear: 13 }, flamingo: { s: 1.6, v: 10, f: 2.8, g: .15, fear: 15 }, heron: { s: 1.9, v: 8, f: 2.1, g: .3, fear: 13 }, duck: { s: 1.1, v: 13, f: 7.5, g: .1, fear: 8, voice: ['quack', 8, .4] }, swan: { s: 2.4, v: 11, f: 2.4, g: .1, fear: 6 }, bat: { s: .5, v: 6.5, f: 8.5, g: .1, fear: 0 }, ptero: { s: 6.5, v: 12, f: 1.1, g: .7, fear: 26, voice: ['screech', 17, .4, .8] }, ray: { s: 5, v: 6, f: .55, g: .25, fear: 0 }, glowfly: { s: .5, v: 3, f: 3, g: 0, fear: 0 }, owl: { s: 1.15, v: 7, f: 2.6, g: .5, fear: 7, voice: ['owl', 13, .5] }
};
// those who fly or swim because somebody wished for them: s size, v speed, f beats a second, h height above the ground, flit each for itself
const FISH = new Set(['clown', 'tang', 'yellow', 'silver', 'perch', 'reef']), SEA = new Set([...FISH, 'dolphin', 'whale', 'turtle', 'jelly', 'ray']), BUGS = new Set(['butterfly', 'dragonfly', 'glowfly', 'bee']), ALOFT = new Set(['bat', 'eagle', 'vulture', 'ptero', 'swallow', ...BUGS, ...SEA, 'drone']);
const FREE = {
  butterfly: { s: .25, v: 2.4, f: 7.5, h: [.5, 2.9], flit: 1 }, dragonfly: { s: .28, v: 5, f: 21, h: [.6, 2.6], flit: 1 }, glowfly: { s: .19, v: 1.5, f: 3.4, h: [.5, 3.6], flit: 1 }, bee: { s: .13, v: 3.8, f: 24, h: [.7, 2.8], flit: 1, voice: ['buzz', 4, .35, 1] }, silver: { s: .40, v: 2.6, h: [.7, 3.6] }, dolphin: { s: 2.4, v: 7, f: 1.3, h: [2.5, 8] }, whale: { s: 11, v: 5, f: .42, h: [10, 17], voice: ['whale', 14, .8] }, turtle: { s: 1.3, v: 1.4, f: .35, h: [.8, 4], flit: 1 }, jelly: { s: .9, v: .7, f: .3, h: [1, 6], flit: 1 }, ray: { s: 3.2, v: 5, f: .5, h: [3, 9] }, drone: { s: 1, v: 6, f: 0, h: [3, 8] }, bat: { h: [2.5, 8] }, eagle: { h: [9, 20] }, vulture: { h: [10, 22] }, ptero: { h: [12, 24] }, swallow: { h: [2.5, 9] }
};
const free = k => ({ s: .44, v: 2.2, f: 1.6, g: 0, h: FISH.has(k) ? [.7, 3.4] : [3, 9], ...(BEAST[k] ? { s: BEAST[k].s ?? 1, v: 5, f: 0, voice: BEAST[k].voice, walk: 1 } : {}), ...(WING[k] ?? {}), ...(FREE[k] ?? {}) }), CLOSE = new Set(['follow', 'circle', 'dance']);

// too small to be seen in high grass
const LOW = new Set(['rabbit', 'hare', 'hen', 'cat', 'compy', 'tortoise', 'capybara', 'fox', 'pig', 'goat', 'peacock', 'squirrel', 'snake', 'monkey', 'croc']);
// colours of butterflies
const BUTTER = [[1.1, .8, .55], [1.2, 1.1, .5], [.45, .8, 1.5], [1.25, .55, .8], [1.3, 1.5, 2.2], [.85, .55, 1.6]];

// ── who lives where ──
// b behaviour, k kind(s), n how many in a group, m further groups over the land, near metres from the start, where they stay
const LIFE = {
  island: [{ b: 'flock', k: 'gull', n: 12, m: 3, near: [16, 42], where: 'beach' }, { b: 'soar', k: 'gull', n: 6, h: [15, 32], R: [14, 34] }, { b: 'flock', k: 'macaw', n: 6, m: 3, near: [20, 48], where: 'land' }, { b: 'small', k: 'crab', n: 12, where: 'beach', s: .13 }, { b: 'flit', k: 'butterfly', n: 12 }, { b: 'school', k: 'yellow', n: 22, s: .26 }, { b: 'school', k: 'tang', n: 14, s: .30 }, { b: 'school', k: 'clown', n: 10, s: .20 }, { b: 'pod', k: 'dolphin', n: 4, r: [70, 150], s: 2.5 }, { b: 'herd', k: 'tortoise', n: 2, m: 3, near: [14, 34], s: 1.5 }, { b: 'herd', k: 'monkey', n: 5, m: 2, near: [22, 50], r: 5 }],
  jurassic: [{ b: 'herd', k: 'longneck', n: 3, m: 2, near: [62, 120], r: 22, far: 420 }, { b: 'herd', k: 'trike', n: 4, m: 3, near: [30, 64], r: 13, far: 260 }, { b: 'herd', k: 'compy', n: 8, m: 5, near: [13, 32], r: 6 }, { b: 'soar', k: 'ptero', n: 5, h: [30, 62], R: [34, 74] }, { b: 'flit', k: 'dragonfly', n: 10, s: .30 }, { b: 'flit', k: 'butterfly', n: 6, s: .20 }, { b: 'school', k: 'perch', n: 16, s: .42 }],
  lut: [{ b: 'herd', k: 'gazelle', n: 8, m: 4, near: [30, 60], r: 12 }, { b: 'soar', k: 'vulture', n: 5, h: [34, 60], R: [22, 46] }, { b: 'flock', k: 'dove', n: 14, m: 3, near: [14, 34], where: 'land' }, { b: 'herd', k: 'tortoise', n: 1, m: 4, near: [10, 24], s: 1.3 }, { b: 'herd', k: 'fox', n: 1, m: 3, near: [34, 60], gain: [1.05, 1.35, 1.7] }, { b: 'herd', k: 'camel', n: 5, m: 3, near: [24, 52], r: 10, gain: [1.1, 1.05, 1] }],
  arctic: [{ b: 'herd', k: 'reindeer', n: 8, m: 4, near: [26, 56], r: 12 }, { b: 'herd', k: 'icefox', n: 2, m: 4, near: [16, 36], r: 7 }, { b: 'herd', k: 'seal', n: 6, m: 4, near: [20, 80], r: 7, where: 'ice' }, { b: 'flock', k: 'gull', n: 9, m: 2, near: [18, 44], where: 'land' }, { b: 'soar', k: 'gull', n: 5, h: [16, 32], R: [16, 34] }, { b: 'pod', k: 'whale', n: 1, r: [80, 260], s: 11, wait: 26 }, { b: 'herd', k: 'wolf', n: 4, m: 2, near: [50, 90], r: 7, gain: [1.5, 1.5, 1.55] }],
  volcano: [{ b: 'flock', k: 'crow', n: 11, m: 4, near: [16, 40], where: 'land', gain: [4.4, 4, 3.9] }, { b: 'soar', k: 'vulture', n: 5, h: [30, 56], R: [20, 44] }, { b: 'herd', k: 'ibex', n: 6, m: 4, near: [22, 50], r: 11, gain: [1.5, 1.4, 1.35] }, { b: 'flit', k: 'glowfly', n: 14, s: .16, args: [0xff8a2a, 0xa02408], glow: 1, any: 1 }],
  city: [{ b: 'flock', k: 'pigeon', n: 20, m: 6, near: [9, 26], where: 'land', slope: .1, r: 4.5, gain: [1.7, 1.7, 1.8] }, { b: 'lane', k: 'drone', n: 14, h: [11, 19], s: 1.5 }, { b: 'herd', k: 'cat', n: 1, m: 7, near: [9, 24], s: 1.25 }, { b: 'herd', k: 'dog', n: 1, m: 4, near: [10, 26], s: 1.1 }],
  ruins: [{ b: 'flock', k: 'crow', n: 13, m: 5, near: [13, 34], where: 'land' }, { b: 'herd', k: ['deer', 'doe', 'doe'], n: 6, m: 4, near: [24, 52], r: 9 }, { b: 'herd', k: 'dog', n: 3, m: 4, near: [13, 34], r: 5 }, { b: 'herd', k: 'fox', n: 1, m: 5, near: [20, 44] }, { b: 'soar', k: 'crow', n: 7, h: [20, 40], R: [14, 34] }, { b: 'flit', k: 'butterfly', n: 6 }],
  moon: [{ b: 'herd', k: 'robot', n: 2, m: 7, near: [10, 26], r: 14 }],
  mars: [{ b: 'herd', k: 'robot', n: 2, m: 7, near: [10, 26], r: 14, args: [0xe9d9c4, 0xffa23a] }, { b: 'lane', k: 'drone', n: 5, h: [8, 16], s: 1.7, free: 1 }],
  deep: [{ b: 'school', k: 'yellow', n: 34, s: .30, m: 1 }, { b: 'school', k: 'tang', n: 24, s: .36 }, { b: 'school', k: 'clown', n: 14, s: .24 }, { b: 'school', k: 'silver', n: 60, s: .34, m: 1, R: 3.4 }, { b: 'school', k: 'reef', n: 18, s: .32 }, { b: 'drift', k: 'jelly', n: 12, s: [.8, 2.2], h: [3, 22] }, { b: 'soar', k: 'ray', n: 4, h: [7, 17], R: [12, 34], s: 4 }, { b: 'drift', k: 'turtle', n: 4, s: [1.1, 1.7], h: [2, 11], v: .9 }, { b: 'small', k: 'crab', n: 9, where: 'land', s: .17 }],
  skyisles: [{ b: 'air', k: 'dove', n: 20, h: [7, 22], R: [16, 44] }, { b: 'flock', k: 'dove', n: 10, m: 2, near: [9, 28], where: 'land' }, { b: 'soar', k: 'ray', n: 6, h: [10, 42], R: [40, 120], s: 7, gain: [1.5, 1.7, 2.2] }, { b: 'flit', k: 'butterfly', n: 18 }, { b: 'herd', k: 'rabbit', n: 4, m: 2, near: [9, 26], r: 6 }, { b: 'air', k: 'swan', n: 7, h: [16, 30], R: [40, 80] }],
  alpine: [{ b: 'herd', k: 'ibex', n: 7, m: 4, near: [26, 56], r: 11 }, { b: 'herd', k: 'hare', n: 3, m: 7, near: [11, 28], r: 6 }, { b: 'soar', k: 'eagle', n: 3, h: [32, 58], R: [26, 52] }, { b: 'flock', k: 'bluetit', n: 12, m: 4, near: [10, 26], where: 'land', s: .34 }, { b: 'herd', k: ['deer', 'doe', 'doe'], n: 5, m: 3, near: [40, 74], r: 9 }, { b: 'herd', k: 'squirrel', n: 2, m: 5, near: [10, 26], r: 4 }, { b: 'herd', k: 'wolf', n: 4, m: 2, near: [56, 96], r: 7 }],
  prairie: [{ b: 'herd', k: 'cow', n: 7, m: 4, near: [18, 40], r: 12 }, { b: 'herd', k: 'sheep', n: 12, m: 3, near: [22, 50], r: 9 }, { b: 'herd', k: 'hen', n: 9, m: 3, near: [10, 24], r: 5 }, { b: 'flock', k: 'crow', n: 14, m: 4, near: [24, 50], where: 'land' }, { b: 'flit', k: 'butterfly', n: 16 }, { b: 'soar', k: 'eagle', n: 2, h: [36, 60], R: [26, 50] }, { b: 'air', k: 'swallow', n: 12, h: [3, 14], R: [16, 36] }, { b: 'herd', k: 'dog', n: 1, m: 2, near: [10, 24] }, { b: 'herd', k: 'horse', n: 6, m: 3, near: [26, 58], r: 12 }, { b: 'herd', k: 'pig', n: 5, m: 2, near: [16, 40], r: 6 }, { b: 'herd', k: 'goat', n: 5, m: 2, near: [18, 44], r: 7 }],
  swamp: [{ b: 'small', k: 'frog', n: 12, where: 'wet', s: .15 }, { b: 'flock', k: 'heron', n: 4, m: 6, near: [16, 40], where: 'shallow', r: 9 }, { b: 'flock', k: 'duck', n: 9, m: 5, near: [16, 44], where: 'water' }, { b: 'herd', k: 'capybara', n: 6, m: 5, near: [14, 36], r: 7 }, { b: 'flit', k: 'dragonfly', n: 14, s: .26 }, { b: 'flock', k: 'flamingo', n: 12, m: 2, near: [40, 90], where: 'shallow', r: 8 }, { b: 'school', k: 'perch', n: 16, s: .40 }, { b: 'herd', k: 'croc', n: 2, m: 6, near: [22, 50], r: 6, where: 'wet' }, { b: 'herd', k: 'snake', n: 1, m: 6, near: [12, 34], s: 1.2 }],
  cave: [{ b: 'air', k: 'bat', n: 26, h: [5, 13], R: [9, 26] }, { b: 'air', k: 'bat', n: 16, h: [6, 15], R: [14, 34] }, { b: 'flit', k: 'glowfly', n: 22, s: .15, glow: 1, any: 1 }, { b: 'school', k: 'silver', n: 18, s: .32 }, { b: 'small', k: 'crab', n: 7, where: 'wet', s: .13, gain: [.5, 1.2, 1.6] }],
  castle: [{ b: 'herd', k: 'sheep', n: 11, m: 3, near: [18, 42], r: 9 }, { b: 'herd', k: ['deer', 'doe', 'doe'], n: 6, m: 4, near: [30, 64], r: 9 }, { b: 'flock', k: 'pigeon', n: 14, m: 3, near: [11, 28], where: 'land' }, { b: 'flock', k: 'crow', n: 9, m: 3, near: [24, 60], where: 'land' }, { b: 'herd', k: 'rabbit', n: 4, m: 6, near: [10, 26], r: 6 }, { b: 'herd', k: 'hen', n: 6, m: 2, near: [12, 30], r: 4 }, { b: 'flit', k: 'butterfly', n: 10 }, { b: 'flock', k: 'swan', n: 4, m: 2, near: [20, 90], where: 'water', r: 6 }, { b: 'soar', k: 'crow', n: 6, h: [22, 40], R: [14, 32] }, { b: 'herd', k: 'horse', n: 5, m: 2, near: [24, 54], r: 11 }, { b: 'herd', k: 'peacock', n: 3, m: 2, near: [12, 30], r: 5 }, { b: 'herd', k: 'pig', n: 4, m: 1, near: [16, 40], r: 5 }],
  pirate: [{ b: 'flock', k: 'gull', n: 13, m: 4, near: [14, 40], where: 'beach' }, { b: 'soar', k: 'gull', n: 8, h: [14, 34], R: [14, 38] }, { b: 'flock', k: 'macaw', n: 7, m: 3, near: [16, 42], where: 'land' }, { b: 'small', k: 'crab', n: 12, where: 'beach', s: .13 }, { b: 'pod', k: 'dolphin', n: 5, r: [60, 150], s: 2.5 }, { b: 'school', k: 'silver', n: 26, s: .32 }, { b: 'school', k: 'yellow', n: 14, s: .28 }, { b: 'pod', k: 'whale', n: 1, r: [150, 330], s: 13, wait: 34 }, { b: 'herd', k: 'monkey', n: 6, m: 3, near: [14, 38], r: 5 }, { b: 'herd', k: 'tortoise', n: 2, m: 3, near: [12, 34], s: 1.5, where: 'beach' }],
  alien: [{ b: 'herd', k: 'puff', n: 7, m: 6, near: [11, 28], r: 7 }, { b: 'herd', k: 'grazer', n: 6, m: 4, near: [26, 58], r: 12 }, { b: 'flit', k: 'glowfly', n: 24, s: .24, glow: 1, any: 1 }, { b: 'air', k: 'ray', n: 7, h: [9, 26], R: [20, 56], s: 2.6, gain: [1.2, 1.6, 1.8] }, { b: 'school', k: 'reef', n: 16, s: .40, gain: [1.2, 1.4, 1.6] }],
  sakura: [{ b: 'herd', k: ['deer', 'doe', 'doe'], n: 6, m: 5, near: [18, 44], r: 9, fear: 7 }, { b: 'flock', k: 'duck', n: 7, m: 4, near: [16, 60], where: 'water' }, { b: 'flock', k: 'sparrow', n: 14, m: 5, near: [8, 22], where: 'land', s: .36 }, { b: 'flit', k: 'butterfly', n: 16 }, { b: 'air', k: 'crane', n: 7, h: [20, 36], R: [34, 70] }, { b: 'flock', k: 'crane', n: 4, m: 3, near: [24, 80], where: 'shallow', r: 8 }, { b: 'school', k: 'clown', n: 14, s: .5, gain: [1, .8, .7] }, { b: 'herd', k: 'rabbit', n: 3, m: 4, near: [11, 28], r: 5 }, { b: 'herd', k: 'monkey', n: 5, m: 2, near: [20, 48], r: 5, gain: [1.15, 1.05, 1] }],
  persepolis: [{ b: 'herd', k: 'gazelle', n: 8, m: 4, near: [28, 58], r: 11 }, { b: 'flock', k: 'dove', n: 20, m: 5, near: [10, 26], where: 'land' }, { b: 'soar', k: 'eagle', n: 3, h: [30, 56], R: [24, 48] }, { b: 'herd', k: 'ibex', n: 6, m: 3, near: [34, 66], r: 10 }, { b: 'air', k: 'swallow', n: 12, h: [6, 20], R: [18, 40] }, { b: 'flit', k: 'butterfly', n: 8 }, { b: 'flock', k: 'duck', n: 6, m: 1, near: [10, 120], where: 'water', r: 4 }, { b: 'herd', k: 'horse', n: 5, m: 2, near: [26, 56], r: 10 }, { b: 'herd', k: 'peacock', n: 4, m: 2, near: [11, 28], r: 5 }, { b: 'herd', k: 'camel', n: 4, m: 1, near: [30, 60], r: 8 }]
};

// ── animals on foot ──
class Herd {
  constructor(L, o) {
    this.L = L; this.o = o; const ks = this.ks = [o.k].flat(), d = this.d = BEAST[ks[0]] ?? {}; [this.x, this.z] = o.at; this.hx = this.x; this.hz = this.z; this.r = o.r ?? 8; this.close = CLOSE.has(o.act); this.fear = this.close ? 0 : o.wish ? min(d.fear ?? 3, 3.2) : o.fear ?? d.fear ?? 6; this.far = o.far ?? 170; this.ca = rnd() * TAU; this.sg = rnd() < .5 ? 1 : -1; this.al = 0; this.wt = rr(8, 30); this.vt = rr(2, 14); this.A = [];
    for (let i = 0; i < o.n; i++) { let x = this.x, z = this.z; for (let q = 0; q < 14; q++) { const a = rnd() * TAU, e = Math.sqrt(rnd()) * this.r, X = this.x + sin(a) * e, Z = this.z + cos(a) * e; if (L.ok(X, Z, .5, o)) { x = X; z = Z; break; } } const kd = BEAST[ks[i % ks.length]] ?? d, t = .88 + rnd() * .24, a = { i, k: ks[i % ks.length], d: kd, x, z, y: L.w.height(x, z), yaw: rnd() * TAU, pit: 0, v: 0, ph: rnd() * TAU, am: 0, hd: 0, s: (kd.s ?? 1) * (o.s ?? 1) * (.88 + rnd() * .22) * (i && ks.length > 1 && rnd() < .3 ? .72 : 1), st: 'eat', t: rnd() * 8, tt: rnd() * .3, dir: 0, c: [t, t * (.97 + rnd() * .06), t * (.94 + rnd() * .1)] }; a.dir = a.yaw; if (o.drop) { a.fy = rr(12, 20) + rnd() * o.n * .5; a.fv = 0; } if (o.gain) a.c = a.c.map((v, j) => v * o.gain[j]); this.A.push(a); }
    if (d.solid) for (const a of this.A) { a.col = { k: 'c', x: a.x, z: a.z, y0: a.y, y1: a.y + a.s * 1.3, r: d.solid * a.s, life: 1, noray: true }; L.w.ph.add(a.col); }
  }
  scare(x, z, r) { const D = hypot(this.x - x, this.z - z); if (D > r + this.r || !this.fear) return; this.al = max(this.al, rr(2.2, 4.2)); this.ax = x; this.az = z; }
  update(dt, cam) {
    const L = this.L, o = this.o, w = L.w, F = L.dist(this.far), n = this.A.length, cl = this.close, H = cl && o.of ? w.game?.person?.(o.of) : null, gp = (this.d.solid ? this.d.solid * 2.6 : max(.75, L.H[this.ks[0]] * 1.15 || .8)) * (this.A[0]?.s ?? 1), Rc = max(2.4 + gp * .8, n * gp * 1.35 / TAU);
    if (H) { const dx = H.p.x - this.x, dz = H.p.z - this.z; if (dx * dx + dz * dz > 8100) for (const a of this.A) { a.x += dx; a.z += dz; a.y = w.height(a.x, a.z); } this.x = this.hx = H.p.x; this.z = this.hz = H.p.z; } if (cl) this.ca += this.sg * dt * min((this.d.r ?? 6) * .6, 5.4) / Rc;
    const dc = hypot(this.x - cam.x, this.z - cam.z); if (dc > F + 40 + this.r) { this.asleep = true; return; } const woke = this.asleep; this.asleep = false; this.al -= dt; let mx = 0, mz = 0;
    if ((this.wt -= dt) < 0) { this.wt = rr(16, 44); for (let q = 0; q < 8; q++) { const a = rnd() * TAU, e = rr(4, o.leash ?? 26), x = this.hx + sin(a) * e, z = this.hz + cos(a) * e; if (L.ok(x, z, 1.4, o)) { this.x = x; this.z = z; break; } } }
    const V = this.d.voice; if (V && (this.vt -= dt) < 0) { this.vt = V[1] * (.5 + rnd()); if (dc < 70) { const a = pick(this.A); L.say(V[0], a, V[2] * a.s ** .3, (V[3] ?? 1) * (.88 + rnd() * .24) / a.s ** .4); } }
    const T_ = w.game?.trail; for (const a of this.A) {
      const d = a.d, run = d.r ?? 6; a.t -= dt; if (woke) a.y = w.height(a.x, a.z);
      if ((a.tt -= dt) < 0) {
        a.tt = rr(.14, .26); const [T, D] = this.fear ? L.nearest(a.x, a.z, this.fear) : [null, 0];
        if (cl) {
          // a place of its own beside, around or behind the one they keep to
          const cir = o.act === 'circle', q = cir ? this.ca + a.i / n * TAU : a.i * 2.4, e = cir ? Rc : 1.5 + gp * (.6 + .95 * Math.sqrt(a.i)), X = this.x + sin(q) * e - a.x, Z = this.z + cos(q) * e - a.z, l = hypot(X, Z); a.dir = atan2(X, Z);
          if (cir) { a.sp = clamp(l * 1.5, .3, max(run, 5.5)); a.st = a.sp > d.w * 1.6 ? 'run' : 'go'; a.t = 1; } else if (l > (a.v > .2 ? .6 : 1.5)) { a.sp = l > 5 ? max(run, 4.5) * (1 + clamp((l - 9) / 12, 0, 2)) : clamp(l * 1.3, d.w * .7, run); a.st = a.sp > d.w * 1.7 ? 'run' : 'go'; a.t = 1; } else { a.sp = undefined; if (a.st === 'go' || a.st === 'run') { a.st = 'look'; a.t = rr(1, 4); a.dir = a.yaw; } }
        } else if (T && this.fear && D < this.fear * (T.k ?? 1)) { a.dir = atan2(a.x - T.x, a.z - T.z) + rr(-.45, .45); if (a.st !== 'run') a.t = rr(1.2, 2.8); a.st = 'run'; if (D < this.fear * .6 && this.d.fear > 7) { this.al = max(this.al, 1.6); this.ax = T.x; this.az = T.z; } }
        else if (this.al > 0) { if (a.st !== 'run') a.t = rr(1.5, 3); a.st = 'run'; a.dir = atan2(a.x - this.ax, a.z - this.az) + rr(-.3, .3); }
        else if (a.st === 'run' && a.t < 0) { a.st = 'look'; a.t = rr(1.5, 4); }
        for (const b of this.A) if (b !== a) { const dx = a.x - b.x, dz = a.z - b.z, q = hypot(dx, dz), m = (d.solid ?? d.gap ?? .52) * (a.s + b.s) * .9; if (q < m && q > .01) { a.x += dx / q * (m - q) * .3; a.z += dz / q * (m - q) * .3; } }
        if (a.st === 'go' || a.st === 'run') { const e = a.st === 'run' ? 2.4 + run * .25 : 1.3 + (d.solid ?? 0), f = q => L.ok(a.x + sin(q) * e, a.z + cos(q) * e, .35 * a.s + (d.solid ?? 0) * .6, o); if (!f(a.dir)) { let ok = false; const s = rnd() < .5 ? 1 : -1; for (const q of [.7, -.7, 1.4, -1.4, 2.2, -2.2, 3.1]) if (f(a.dir + q * s)) { a.dir += q * s; ok = true; break; } if (!ok) { a.st = 'look'; a.t = rr(.6, 1.6); } } }
        const e = .45 * a.s, s = sin(a.yaw) * e, c = cos(a.yaw) * e; a.pt = -clamp((w.height(a.x + s, a.z + c) - w.height(a.x - s, a.z - c)) / (2 * e), -.8, .8);
      }
      if (a.t < 0 && cl) { a.st = a.st === 'eat' ? 'look' : 'eat'; a.t = rr(2, 6); } else if (a.t < 0) { const q = rnd(), back = hypot(a.x - this.x, a.z - this.z); if (d.busy || back > this.r * 1.15 || a.st === 'eat' && q < .5 || a.st === 'look' && q < .3) { a.st = 'go'; a.t = back > this.r ? back / d.w * .8 : rr(1.6, 5); const g = rnd() * TAU, e = rnd() * this.r; a.dir = atan2(this.x + sin(g) * e - a.x, this.z + cos(g) * e - a.z); } else if (q < .75) { a.st = 'eat'; a.t = rr(4, 13); } else { a.st = 'look'; a.t = rr(1.5, 4.5); } }
      const jig = o.act === 'dance' && a.v < .5, vt = a.st === 'run' || a.st === 'go' ? a.sp ?? (a.st === 'run' ? run : d.w) : 0; a.v = damp(a.v, vt * (o.speed ?? 1), a.st === 'run' ? 2.2 : 3, dt); if (a.v > .02) { a.yaw = dampAng(a.yaw, a.dir, (d.turn ?? 1) * (a.st === 'run' ? 4.4 : 2.1), dt); a.x += sin(a.yaw) * a.v * dt; a.z += cos(a.yaw) * a.v * dt; }
      if (a.fy > 0) { a.fv += 15 * dt * (w.gravity ?? 1); a.fy -= a.fv * dt; a.v = 0; if (a.fy <= 0) { a.fy = 0; if (dc < 80) { w.fx.dust({ x: a.x, y: a.y, z: a.z }, .5 + (d.solid ?? .3) * a.s * 1.6, w.stepCol); L.say(d.solid ? 'thud' : 'plop', a, d.solid ? .5 : .3, .8 + rnd() * .5); } a.st = 'look'; a.t = rr(.5, 2); } } mx += a.x; mz += a.z; const gh = w.height(a.x, a.z), y = abs(gh - a.y) > 3 ? gh : damp(a.y, gh, 14, dt); a.y = y; a.pit = damp(a.pit, a.pt ?? 0, 6, dt); const H = L.H[a.k] * a.s || .3, A = a.v < .04 ? 0 : d.roll ? .3 : clamp(lerp(.30, .64, a.v / run), .26, .66); a.am = damp(a.am, jig ? .3 : A, 7, dt); a.ph += jig ? dt * 9 : d.glide ? a.v * 7 * dt : A ? min(34, PI * a.v / (2 * A * H)) * dt : 0; if (a.ph > 600) a.ph -= TAU * 90;
      if (a.v > .2 && !(a.fy > 0) && T_) T_.walk(a, a.k, H, H * .8, a, a.yaw, a.v, dt, cam, T_.near);
      if (a.fy > 0) { a.am = .6; a.ph += dt * 14; } a.hd = damp(a.hd, a.st === 'eat' ? 1 : a.st === 'run' ? .02 : a.st === 'go' ? .22 : 0, 2.4, dt); if (a.col) { a.col.y0 = y; a.col.y1 = y + a.s * 1.3; w.ph.carry(a.col, a.x, a.z, 0); }
      const dx = a.x - cam.x, dz = a.z - cam.z, dd = dx * dx + dz * dz; if (dd > F * F || !L.seen(dx, dz, 3 + a.s * 4)) continue; if (w.wl(a.x, a.z) > y + .5 * H + .25) continue; const P = L.P[a.k], hop = (d.hops ? (a.v > .1 || jig ? abs(sin(a.ph * .5)) : 0) : (a.st === 'run' || jig ? abs(sin(a.ph)) * clamp(a.v / run + (jig ? 1 : 0)) : 0)) * (d.hop ?? (jig ? .12 : 0)) * a.s * (d.hops ? 1 + a.v * .12 : 1), nib = a.st === 'eat' ? .05 * sin(a.t * 5 + a.ph) : 0;
      P.add(a.x, y + hop + (a.fy ?? 0), a.z, a.yaw + (jig ? sin(a.ph * .4) * .8 : 0), a.pit * .85 + (d.hops && hop > .01 ? -.22 * cos(a.ph * .5) * clamp(a.v / 3) : 0), d.wad && (a.v > .1 || jig) ? d.wad * sin(a.ph) : jig ? .10 * sin(a.ph * .8) : 0, a.s, a.ph, a.am, clamp(a.hd + nib), P.bird ? (a.st === 'run' ? .78 : 1) : 0, a.c);
    }
    if (this.al > 0 && this.A.length) { this.x = mx / this.A.length; this.z = mz / this.A.length; const e = hypot(this.x - this.hx, this.z - this.hz); if (e > 70) { this.hx = lerp(this.hx, this.x, .02); this.hz = lerp(this.hz, this.z, .02); } }
  }
  end() { for (const a of this.A) if (a.col) this.L.w.ph.remove(a.col); }
}

// ── birds that sit and take off; air: they never land ──
class Flock {
  constructor(L, o) {
    this.L = L; this.o = o; this.d = WING[o.k] ?? {}; this.r = o.r ?? 5; this.air = o.b === 'air'; [this.x, this.z] = o.at; this.hx = this.x; this.hz = this.z; this.st = this.air ? 'fly' : 'sit'; this.t = this.air ? 1e9 : rr(20, 70); this.a = rnd() * TAU; this.sg = rnd() < .5 ? 1 : -1; this.R = this.air ? rr(...o.R) : rr(12, 26); this.h = this.air ? rr(...o.h) : rr(9, 20); this.vt = rr(1, 8); this.B = []; this.fear = o.wish ? min(this.d.fear ?? 4, 4) : o.fear ?? this.d.fear ?? 6; this.gt = 0; if (o.arrive) { this.st = 'fly'; this.t = rr(4, 8); }
    for (let i = 0; i < o.n; i++) { const t = .9 + rnd() * .2, b = { s: (o.s ?? this.d.s ?? 1) * (.9 + rnd() * .2), x: this.x, y: 0, z: this.z, vx: 0, vy: 0, vz: 0, yaw: rnd() * TAU, pit: 0, rol: 0, ph: rnd() * TAU, am: 0, hd: 0, f: this.st === 'fly' ? 0 : 1, st: this.st, t: rnd() * 5, ox: rr(-1, 1), oy: rr(-1, 1), oz: rr(-1, 1), c: [t, t, t], go: 0, wk: 0 }; if (o.gain) b.c = b.c.map((v, j) => v * o.gain[j]); this.seat(b); if (this.st === 'fly') { b.y = this.gy(this.x, this.z) + this.h * (o.arrive ? .5 : 1) + b.oy * 3; b.x += b.ox * 5; b.z += b.oz * 5; } else { b.x = b.lx; b.z = b.lz; b.y = b.ly; } this.B.push(b); }
  }
  gy(x, z) { return max(this.L.w.height(x, z), this.L.w.wl(x, z)); }
  seat(b) { const L = this.L; for (let q = 0; q < 16; q++) { const a = rnd() * TAU, e = Math.sqrt(rnd()) * this.r, x = this.x + sin(a) * e, z = this.z + cos(a) * e; if (q > 14 || L.fits(x, z, this.o)) { b.lx = x; b.lz = z; break; } } b.ly = this.o.where === 'water' ? L.w.wl(b.lx, b.lz) - .035 * b.s : L.w.height(b.lx, b.lz); }
  scare(x, z, r) { if (this.air) return; if (hypot(this.x - x, this.z - z) < r + this.r) this.up(x, z); }
  up(x, z) { if (this.st === 'fly' && this.t > 3) return; const L = this.L; if (this.st !== 'fly') { const dc = hypot(this.x - L.cx, this.z - L.cz); if (dc < 60 && this.B.length > 2) { L.say('flap', { x: this.x, y: this.gy(this.x, this.z) + 1, z: this.z }, clamp(this.B.length / 12, .3, 1) * .8); const V = this.d.voice; if (V) L.say(V[0], { x: this.x, y: this.gy(this.x, this.z) + 3, z: this.z }, V[2] * 1.4, V[3] ?? 1); } } this.st = 'fly'; this.t = rr(12, 26); this.a = atan2(this.x - x, this.z - z); this.R = rr(12, 28); this.h = rr(9, 20); for (const b of this.B) if (b.st !== 'fly') { b.go = hypot(b.x - x, b.z - z) * .035 + rnd() * .35; b.ax = b.x - x; b.az = b.z - z; } }
  land() { const L = this.L, q = this.lt = (this.lt ?? 0) + 1; for (let i = 0; i < 2; i++) { const p = L.site(this.o.where, this.hx, this.hz, 0, q < 12 ? 30 : 60, this.o, 3); if (!p) continue; const [T, D] = L.nearest(p[0], p[1], 40); if (T && D < this.fear * 2.4) continue; [this.x, this.z] = p; this.st = 'sit'; this.lt = 0; this.t = rr(26, 80); for (const b of this.B) { this.seat(b); b.st = 'down'; b.go = rnd() * 1.6; } return true; } if (q > 40) { this.lt = 0; this.t = rr(4, 9); } else this.t = .12; return false; }
  update(dt, cam) {
    const L = this.L, o = this.o, d = this.d, w = L.w, F = L.dist(o.far ?? 90 + 75 * this.B[0].s); let dc = hypot(this.x - cam.x, this.z - cam.z); if (this.st === 'sit' && dc > F + 40) return; if (this.air && dc > 150) { const a = atan2(this.x - cam.x, this.z - cam.z) + rr(-.8, .8); this.x = this.hx = cam.x + sin(a) * 120; this.z = this.hz = cam.z + cos(a) * 120; }
    this.t -= dt; const v0 = d.v ?? 9; if (this.st === 'sit') { if ((this.tt = (this.tt ?? 0) - dt) < 0) { this.tt = .2; const [T, D] = this.fear ? L.nearest(this.x, this.z, this.fear + this.r) : [null, 0]; let near = null; if (T) for (const b of this.B) if (hypot(b.x - T.x, b.z - T.z) < this.fear * (T.k ?? 1)) { near = T; break; } if (near) this.up(near.x, near.z); else if (o.where !== 'water' && this.wet(this.x, this.z)) this.up(this.x + 1, this.z); else if (this.t < 0) { if (dc < 90) this.up(this.x + rr(-1, 1), this.z + rr(-1, 1)); else this.t = rr(20, 60); } } }
    else { this.a += this.sg * v0 / max(this.R, 8) * dt * .92; if (this.air && (this.gt -= dt) < 0) { this.gt = rr(7, 18); if (rnd() < .3) this.sg *= -1; this.hx = clamp(this.hx + rr(-24, 24), cam.x - 90, cam.x + 90); this.hz = clamp(this.hz + rr(-24, 24), cam.z - 90, cam.z + 90); this.R = rr(...o.R); this.h = rr(...o.h); } if (this.air) { this.x = damp(this.x, this.hx, .3, dt); this.z = damp(this.z, this.hz, .3, dt); } else if (this.t < 0) this.land(); }
    const V = d.voice; if (V && (this.vt -= dt) < 0) { this.vt = V[1] * (.5 + rnd()); const b = pick(this.B); if (dc < 75) L.say(V[0], b, V[2], (V[3] ?? 1) * (.9 + rnd() * .2)); }
    const Cx = this.x + sin(this.a) * this.R, Cz = this.z + cos(this.a) * this.R, Cy = this.gy(Cx, Cz) + this.h, sp = 1.2 + .42 * Math.cbrt(this.B.length) * (1 + this.B[0].s), P = L.P[o.k]; let roof = w.ceil ? w.ceil(Cx, Cz) - 3 : 1e9;
    for (const b of this.B) {
      b.t -= dt; if (b.go > 0 && (b.go -= dt) <= 0 && this.st === 'fly' && b.st !== 'fly') { b.st = 'fly'; const e = hypot(b.ax, b.az) || 1; b.vx = b.ax / e * 3 + rr(-1, 1); b.vz = b.az / e * 3 + rr(-1, 1); b.vy = 2.4 + rnd() * 1.6; }
      if (b.st === 'sit') {
        // pecking, looking up, a few steps; on water slowly paddling
        if (b.t < 0) { const q = rnd(); if (q < .45) { b.m = 'eat'; b.t = rr(.8, 2.6); } else if (q < .75) { b.m = 'go'; b.t = rr(.6, 2); b.dir = atan2(b.lx + rr(-1.4, 1.4) - b.x, b.lz + rr(-1.4, 1.4) - b.z); } else { b.m = 'look'; b.t = rr(.8, 3.4); } }
        const wa = o.where === 'water', v = b.m === 'go' ? (wa ? .45 : .35 + .5 * b.s) : wa ? .10 : 0; b.wk = damp(b.wk, v, 5, dt); if (b.wk > .03) { b.yaw = dampAng(b.yaw, b.dir ?? b.yaw, 4, dt); const x = b.x + sin(b.yaw) * b.wk * dt, z = b.z + cos(b.yaw) * b.wk * dt; if (hypot(x - b.lx, z - b.lz) < 3.2 && L.fits(x, z, o)) { b.x = x; b.z = z; } else b.dir = (b.dir ?? 0) + 2.4; }
        b.y = wa ? w.water.heightAt(b.x, b.z) - .035 * b.s : damp(b.y, w.height(b.x, b.z), 12, dt); const H = max(.03, (L.H[o.k] ?? .06) * b.s); b.ph += wa ? dt * 5 : min(30, PI * b.wk / (.8 * H)) * dt; b.am = damp(b.am, !wa && b.wk > .05 ? .4 : 0, 9, dt); b.hd = damp(b.hd, b.m === 'eat' ? .82 + .18 * sin(b.t * 9) : 0, 9, dt); b.f = damp(b.f, 1, 9, dt); b.pit = damp(b.pit, 0, 6, dt); b.rol = damp(b.rol, 0, 6, dt);
      } else {
        let tx = Cx + b.ox * sp * 1.6 + sin(b.ph * .013 + b.oy * 9) * 1.5, ty = min(Cy + b.oy * sp, roof), tz = Cz + b.oz * sp * 1.6 + cos(b.ph * .011 + b.ox * 9) * 1.5, v = v0; if (o.form) { const i = this.B.indexOf(b), q = (i + 1 >> 1) * (i & 1 ? 1 : -1), e = this.a + this.sg * PI / 2; tx = Cx - sin(e) * abs(q) * b.s * .8 + cos(e) * q * b.s * .9; tz = Cz - cos(e) * abs(q) * b.s * .8 - sin(e) * q * b.s * .9; ty = Cy; }
        if (b.st === 'down') { if (b.go > 0) b.go -= dt; else { const e = hypot(b.lx - b.x, b.lz - b.z); tx = b.lx; tz = b.lz; ty = b.ly + e * .42; v = clamp(e * .8, 1.1, v0); if (e < .5 && b.y < b.ly + .35) { b.st = 'sit'; b.t = rr(.5, 2); b.m = 'look'; b.vx = b.vy = b.vz = 0; b.wk = 0; continue; } } }
        const dx = tx - b.x, dy = ty - b.y, dz = tz - b.z, e = hypot(dx, dy, dz) || 1, vv = v * clamp(e / 7, .72, 1.45), k = min(1, dt * (b.st === 'down' ? 3 : 1.7)); b.vx += (dx / e * vv - b.vx) * k; b.vy += (clamp(dy / e * vv, -4.5, 4.2) - b.vy) * k; b.vz += (dz / e * vv - b.vz) * k; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; const g = this.gy(b.x, b.z); if (b.y < g + (b.st === 'down' ? .02 : .5)) { b.y = g + (b.st === 'down' ? .02 : .5); if (b.vy < 0) b.vy = 0; }
        const dy2 = angDiff(b.yaw, atan2(b.vx, b.vz)), sv = hypot(b.vx, b.vz), up = b.vy / (sv + 1); b.yaw += dy2 * min(1, dt * 5); b.rol = damp(b.rol, -clamp(dy2 * 1.5, -.95, .95), 4, dt); b.pit = damp(b.pit, -clamp(up * .8, -.5, .7) - (b.st === 'down' && e < 3 ? .5 : 0), 5, dt);
        const gl = up < .12 && sin(b.ph * .05 + b.ox * 7) < (d.g ?? .3) * 2 - 1 && b.st !== 'down'; b.am = damp(b.am, gl ? .05 : up > .2 || b.st === 'down' && e < 4 ? .92 : .68, 7, dt); b.ph += TAU * (d.f ?? 4) * (up > .3 ? 1.35 : 1) * dt * (gl ? .25 : 1); b.f = damp(b.f, 0, 10, dt); b.hd = damp(b.hd, 0, 5, dt);
      }
      if (b.ph > 6000) b.ph -= TAU * 900; const dx = b.x - cam.x, dz = b.z - cam.z; if (dx * dx + dz * dz > F * F || !L.seen(dx, dz, 3)) continue; P.add(b.x, b.y, b.z, b.yaw, b.pit, b.rol, b.s, b.ph, b.am, b.hd, o.where === 'water' ? b.f * 2 : b.f, b.c);
    }
  }
  wet(x, z) { return this.L.w.wl(x, z) > this.L.w.height(x, z) + (this.o.where === 'shallow' ? .7 : .12); }
}

// ── large birds that circle high up ──
class Soar {
  constructor(L, o) { this.L = L; this.o = o; this.d = WING[o.k] ?? {}; [this.x, this.z] = o.at; this.hx = this.x; this.hz = this.z; this.vt = rr(4, 14); this.B = Array.from({ length: o.n }, (_, i) => { const t = .9 + rnd() * .2; return { a: rnd() * TAU, R: rr(...o.R), h: rr(...o.h), sg: i % 3 ? 1 : -1, s: (o.s ?? this.d.s ?? 2) * (.85 + rnd() * .3), ph: rnd() * TAU, am: 0, t: rnd() * 6, gl: 1, p: rnd() * 9, y: null, c: [t, t, t].map((v, j) => v * (o.gain?.[j] ?? 1)) }; }); }
  scare() {}
  update(dt, cam) {
    const L = this.L, o = this.o, d = this.d, w = L.w, F = L.dist(o.far ?? 150 + 60 * this.B[0].s), dc = hypot(this.hx - cam.x, this.hz - cam.z); if (dc > 95) { this.hx = lerp(this.hx, cam.x, min(1, dt * (dc > 400 ? 9 : .06))); this.hz = lerp(this.hz, cam.z, min(1, dt * (dc > 400 ? 9 : .06))); } this.x = damp(this.x, this.hx, .2, dt); this.z = damp(this.z, this.hz, .2, dt); const V = d.voice; if (V && (this.vt -= dt) < 0) { this.vt = V[1] * (.5 + rnd()); const b = pick(this.B); if (b.X !== undefined) L.say(V[0], { x: b.X, y: b.y, z: b.Z }, V[2] * 1.6, (V[3] ?? 1) * (.9 + rnd() * .2)); }
    for (const b of this.B) {
      const v = d.v ?? 10; b.a += b.sg * v / b.R * dt; b.p += dt * .11; const R = b.R * (1 + .22 * sin(b.p * 1.7)), x = this.x + sin(b.a) * R, z = this.z + cos(b.a) * R; let y = w.height(x, z); y = max(y, w.wl(x, z) > 40 ? y : w.wl(x, z)) + b.h * (1 + .14 * sin(b.p * 2.3)); if (w.ceil) y = min(y, w.ceil(x, z) - 4); b.y = b.y === null ? y : damp(b.y, y, .8, dt); b.X = x; b.Z = z; if ((b.t -= dt) < 0) { b.gl ^= 1; b.t = b.gl ? rr(3, 8) * (d.g ?? .6) * 1.4 : rr(1, 2.6); } b.am = damp(b.am, b.gl ? .03 : .55, 3, dt); b.ph += TAU * (d.f ?? 2) * dt * (b.gl ? .4 : 1); if (b.ph > 6000) b.ph -= TAU * 900;
      const dx = x - cam.x, dz = z - cam.z; if (dx * dx + dz * dz > F * F || !L.seen(dx, dz, 6)) continue; L.P[o.k].add(x, b.y, z, b.a + b.sg * PI / 2, 0, -b.sg * clamp(v * v / b.R / 11, .08, .6), b.s, b.ph, b.am, 0, 0, b.c);
    }
  }
}

// ── butterflies, dragonflies and glowing moths around the player ──
class Flit {
  constructor(L, o) { this.L = L; this.o = o; this.B = Array.from({ length: Math.round(o.n * [.5, .8, 1, 1.3][Q.level]) }, (_, i) => ({ s: (o.s ?? (o.k === 'butterfly' ? .17 : .2)) * (.8 + rnd() * .5), x: 1e9, y: 0, z: 0, ph: rnd() * TAU, yaw: 0, pit: 0, t: 0, h: 1, v: 1, dir: 0, sit: 0, c: o.gain ?? (o.k === 'butterfly' ? BUTTER[i % BUTTER.length] : [1, 1, 1]), a: 0 })); this.fst = 1; }
  scare() {}
  update(dt, cam) {
    const L = this.L, o = this.o, w = L.w, dr = o.k === 'dragonfly', day = L.day > .35 && L.wet < .25, on = o.any || (o.glow ? !day : day), P = L.P[o.k];
    for (const b of this.B) {
      const dx = b.x - cam.x, dz = b.z - cam.z, d2 = dx * dx + dz * dz; if (d2 > 420) { if (!on) continue; const a = L.yaw + (this.fst || rnd() < .75 ? rr(-.9, .9) : rnd() * TAU), e = this.fst ? rr(3, 16) : rr(11, 19), x = cam.x + sin(a) * e, z = cam.z + cos(a) * e, h = w.height(x, z); if (!o.any && w.wl(x, z) > h + (dr ? 9 : .1) || cam.y - h > 26) continue; b.x = x; b.z = z; b.h = o.glow ? rr(.5, 3.4) : dr ? rr(.4, 1.6) : rr(.35, 1.7); b.y = max(h, w.wl(x, z) > 40 ? h : w.wl(x, z)) + b.h; b.dir = rnd() * TAU; b.sit = 0; b.a = 0; }
      b.a = min(1, b.a + dt * 1.6); if ((b.t -= dt) < 0) { b.t = dr ? rr(.5, 1.8) : rr(.25, .9); b.dir += rr(-1.5, 1.5); if (d2 > 200) b.dir = atan2(-dx, -dz) + rr(-.9, .9); if (d2 < 2.4) b.dir = atan2(dx, dz); b.v = dr ? (rnd() < .4 ? .1 : rr(2.5, 5.5)) : o.glow ? rr(.3, .9) : rr(.8, 1.9); b.h = clamp(b.h + rr(-.5, .5), .25, o.glow ? 4 : 2.1); if (!dr && !o.glow && b.sit <= 0 && rnd() < .07) b.sit = rr(1.5, 4); }
      const h0 = w.height(b.x, b.z), wl = w.wl(b.x, b.z), g = wl > h0 && wl < h0 + 40 ? wl : h0; b.ph += TAU * (dr ? 21 : o.glow ? 3.4 : 7.5) * dt; if (b.ph > 6000) b.ph -= TAU * 900; b.sit -= dt;
      if (b.sit > 0 && !on) b.sit = 0; if (b.sit > 0) b.y = damp(b.y, g + .12, 4, dt); else { b.yaw = dampAng(b.yaw, b.dir, 5, dt); b.x += sin(b.yaw) * b.v * dt; b.z += cos(b.yaw) * b.v * dt; b.y = damp(b.y, g + b.h + (dr ? 0 : .22 * sin(b.ph * .19 + b.s * 90)) + (on ? 0 : 9), on ? 2.4 : .7, dt); if (!on && b.y > g + 6) b.x = 1e9; }
      if (!L.seen(dx, dz, 1) || b.x > 1e8) continue; const c = b.c; if (b.sit > 0) P.add(b.x, b.y, b.z, b.yaw, 0, 0, b.s * b.a, PI / 2, .75 + .5 * sin(b.ph * .05), 0, 0, c); else P.add(b.x, b.y, b.z, b.yaw, dr ? 0 : -.25, 0, b.s * b.a, b.ph, dr ? .5 : 1.05, 0, 0, c);
    } this.fst = 0;
  }
}

// ── shoals that swim where the player is in or above the water ──
class School {
  constructor(L, o) { this.L = L; this.o = o; this.G = Array.from({ length: 1 + (o.m ?? 0) }, () => ({ x: 1e9, y: 0, z: 0, dir: rnd() * TAU, t: 0, v: 1, al: 0, F: Array.from({ length: Math.round(o.n * [.5, .75, 1, 1.2][Q.level] / (1 + (o.m ?? 0))) }, () => ({ ox: rr(-1, 1), oy: rr(-1, 1), oz: rr(-1, 1), x: 0, y: 0, z: 0, yaw: 0, ph: rnd() * TAU, s: (o.s ?? .3) * (.75 + rnd() * .5), t: .85 + rnd() * .3, jx: 0, jy: 0, jz: 0 })) })); }
  scare(x, z, r) { for (const g of this.G) if (hypot(g.x - x, g.z - z) < r) g.al = 1.6; }
  update(dt, cam) {
    const L = this.L, o = this.o, w = L.w, under = w.env.under, P = L.P[o.k], far = L.dist(under ? 60 : 42);
    for (const g of this.G) {
      const R = (o.R ?? .5 + .42 * Math.cbrt(g.F.length)) * (o.s ?? .3) * 3.2, dx = g.x - cam.x, dz = g.z - cam.z, d = hypot(dx, dz);
      if (d > far + 12) { if ((g.t -= dt) > 0) continue; g.t = .4; const a = rnd() * TAU, e = rr(8, far), x = cam.x + sin(a) * e, z = cam.z + cos(a) * e, h = w.height(x, z), lv = w.wl(x, z); if (lv - h < 1.1 + R * .4 || abs(cam.y - (under ? h : lv)) > 34) continue; g.x = x; g.z = z; g.y = under ? h + rr(1.4, 9) : lerp(h, lv, rr(.35, .7)); g.t = 0; for (const f of g.F) { f.x = x + f.ox * R; f.y = g.y; f.z = z + f.oz * R; } continue; }
      g.al -= dt; if ((g.t -= dt) < 0) { g.t = rr(1.2, 4); g.dir += rr(-1.1, 1.1); g.v = rr(.35, 1.1); g.ty = under ? rr(1.2, 9) : rr(.3, .72); } const [T, D] = L.nearest(g.x, g.z, R + 3.2); if (T && abs((T.y ?? g.y) - g.y) < 5) { g.dir = atan2(g.x - T.x, g.z - T.z); g.al = max(g.al, .7); }
      const sp = g.al > 0 ? 4.4 : g.v, nx = g.x + sin(g.dir) * (R + 1.2), nz = g.z + cos(g.dir) * (R + 1.2), dn = w.wl(nx, nz) - w.height(nx, nz); if (dn < 1 + R * .35) { g.dir += 2.1 * dt * 6; g.t = max(g.t, .5); } else { g.x += sin(g.dir) * sp * dt; g.z += cos(g.dir) * sp * dt; } const h = w.height(g.x, g.z), lv = w.wl(g.x, g.z), wy = under ? h + (g.ty ?? 3) : lerp(h + .3, lv - .35, g.ty ?? .5); g.y = damp(g.y, wy, .6, dt); g.sm = damp(g.sm ?? 0, sp, 2.5, dt); g.q = dampAng(g.q ?? g.dir, g.dir, 2.2, dt);
      for (const f of g.F) {
        f.ph += dt * (4 + g.sm * 7); if (f.ph > 6000) f.ph -= TAU * 900; const k = min(1, dt * (g.al > 0 ? 4 : 1.7)), e = g.al > 0 ? .7 : 1, tx = g.x + (f.ox + .22 * sin(f.ph * .07 + f.oz * 9)) * R * e, ty = g.y + f.oy * R * .5 * e + .06 * sin(f.ph * .11), tz = g.z + (f.oz + .22 * cos(f.ph * .06 + f.ox * 9)) * R * e, vx = (tx - f.x) * k, vz = (tz - f.z) * k; f.x += vx; f.z += vz; f.y += (ty - f.y) * k; const b = w.height(f.x, f.z) + .12; if (f.y < b) f.y = b; else if (!under && f.y > lv - .14) f.y = lv - .14; f.yaw = dampAng(f.yaw, g.q + .35 * sin(f.ph * .05 + f.ox * 5), 5, dt);
        const X = f.x - cam.x, Z = f.z - cam.z; if (X * X + Z * Z > far * far || !L.seen(X, Z, 1)) continue; const c = o.gain ?? [1, 1, 1]; P.add(f.x, f.y, f.z, f.yaw, 0, 0, f.s, f.ph, clamp(.35 + g.sm * .28, .35, 1), 0, 0, f.c ?? [c[0] * f.t, c[1] * f.t, c[2] * f.t]);
      }
    }
  }
}

// ── dolphins and whales that leap out of the sea ──
class Pod {
  constructor(L, o) {
    this.L = L; this.o = o; const w = L.w, [sx, sz] = o.wish ? o.at : w.spawn; let b = null, bs = -1e9; const lim = w.R0 + 60, deep = o.k === 'whale' ? 5 : 2.6; for (let q = 0; q < 160; q++) { const a = rnd() * TAU, e = rr(...o.r), x = sx + sin(a) * e, z = sz + cos(a) * e, R = o.k === 'whale' ? 26 : 16; if (hypot(x, z) > lim + 90) continue; let m = 1e9; for (let i = 0; i < 8; i++) for (const f of [.5, 1]) { const X = x + sin(i / 8 * TAU) * R * f, Z = z + cos(i / 8 * TAU) * R * f; m = min(m, w.wl(X, Z) - w.height(X, Z)); } const s = min(m, deep) * 10 - e * .05; if (s > bs) { bs = s; b = { x, z, R, m }; } }
    this.ok = b && b.m >= deep; this.p = b ?? { x: 0, z: 0, R: 20 }; this.B = Array.from({ length: o.n }, (_, i) => ({ a: i * .16 + rnd() * .1, R: this.p.R * (.9 + rnd() * .3), s: o.s * (.85 + rnd() * .3), ph: rnd() * TAU, t: rnd() * .3 + i * .35 + 1, up: 0, st: 0, x: this.p.x, y: 0, z: this.p.z })); this.v = o.k === 'whale' ? 4.2 : 6.4;
  }
  scare() {}
  update(dt, cam) {
    if (!this.ok) return; const L = this.L, w = L.w, o = this.o, big = o.k === 'whale', F = L.dist(big ? 460 : 260), dc = hypot(this.p.x - cam.x, this.p.z - cam.z); if (dc > F + 60) return; const P = L.P[o.k], T = big ? 2.6 : 1.15, hgt = big ? .52 : .85;
    for (const b of this.B) {
      b.a += this.v / b.R * dt; b.ph += dt * (big ? 3 : 9); const x = b.x = this.p.x + sin(b.a) * b.R, z = b.z = this.p.z + cos(b.a) * b.R, lv = w.water.heightAt(x, z); let y = -(big ? .22 : .5) * b.s, vy = 0;
      if (b.st) { b.up += dt / T; const u = b.up; y = lerp(-.28 * b.s, hgt * b.s, 4 * u * (1 - u)); vy = 4 * (hgt + .28) * b.s * (1 - 2 * u) / T; const top = u > .5; if (!b.out && y > -.05 * b.s) { b.out = 1; this.splash(x, lv, z, b.s, .6, dc); } if (b.out === 1 && top && y < .02 * b.s) { b.out = 2; this.splash(x, lv, z, b.s, 1, dc); } if (u >= 1) { b.st = 0; b.t = big ? (o.wait ?? 24) * rr(.6, 1.4) : rr(2.2, 6.5); b.out = 0; } }
      else { b.t -= dt; const near = big ? smooth(3, 0, b.t) : smooth(1.2, 0, b.t); y = lerp(y, -.28 * b.s, near); vy = big ? 0 : near * 1.2; if (b.t < 0) { b.st = 1; b.up = 0; } if (big && b.t > 3 && b.t < 9) { y = -.075 * b.s; if (rnd() < dt * .35) w.fx.p({ x, y: lv + .4, z, vx: 0, vy: 6, vz: 0, drag: 1.6, s: .5, s1: 3.4, life: 1.8, c: [.85, .9, .95, .5], c1: [.85, .9, .95, 0], cell: 15 }); } }
      b.y = lv + y; const dx = x - cam.x, dz = z - cam.z; if (dx * dx + dz * dz > F * F || !L.seen(dx, dz, 12)) continue; P.add(x, lv + y, z, b.a + PI / 2, -clamp(vy / this.v, -1.1, 1.1) * .95, big && b.st ? b.up * 1.5 : 0, b.s, b.ph, b.st ? .5 : .8, 0, 0, null);
    }
  }
  splash(x, y, z, s, k, d) { if (d > 220) return; const fx = this.L.w.fx, r = s * .34 * k; for (let i = fx.num(6 + s * 3); i--;) { const a = rnd() * TAU, v = r * (.5 + rnd()); fx.p({ x: x + cos(a) * r * .5, y: y + .1, z: z + sin(a) * r * .5, vx: cos(a) * v, vy: r * (1.4 + rnd() * 2.2), vz: sin(a) * v, g: 9.8, drag: .4, s: .1 + r * .12, s1: .2 + r * .4, life: .8 + rnd() * .8, c: [.86, .93, .96, .8], c1: [.86, .93, .96, 0], cell: rnd() < .6 ? 6 : 15 }); } if (d < 90) this.L.say('splash', { x, y, z }, clamp(s / 9, .15, .9), s > 5 ? .6 : 1.2); }
}

// ── crabs and frogs close by ──
class Small {
  constructor(L, o) { this.L = L; this.o = o; this.B = Array.from({ length: Math.round(o.n * [.6, .85, 1, 1.2][Q.level]) }, () => ({ s: o.s * (.75 + rnd() * .5), x: 1e9, y: 0, z: 0, yaw: 0, t: 0, tt: rnd(), v: 0, vt: 0, dir: 0, ph: rnd() * TAU, u: 1, c: (t => [t, t, t].map((v, j) => v * (o.gain?.[j] ?? 1)))(.8 + rnd() * .35) })); this.nt = 0; this.hm = o.wish ? { x: o.at[0], z: o.at[1] } : null; }
  scare(x, z, r) { for (const b of this.B) if (hypot(b.x - x, b.z - z) < r) { b.dir = atan2(b.x - x, b.z - z); b.t = 0; b.fl = 1; } }
  update(dt, cam) {
    const L = this.L, o = this.o, w = L.w, frog = o.k === 'frog', P = L.P[o.k], h = this.hm; this.nt -= dt; let tries = h ? 9 : 3; if (h) { const H = o.of && CLOSE.has(o.act) ? w.game?.person?.(o.of) : null; if (H) { h.x = H.p.x; h.z = H.p.z; } if (hypot(h.x - cam.x, h.z - cam.z) > 90) return; } const hx = h?.x ?? cam.x, hz = h?.z ?? cam.z, r1 = h ? min(24, 4 + Math.sqrt(this.B.length) * 1.3) : 24;
    for (const b of this.B) {
      const dx = b.x - cam.x, dz = b.z - cam.z, d2 = (b.x - hx) ** 2 + (b.z - hz) ** 2; if (d2 > 780) { if (tries-- < 0 || !h && this.nt > 0) continue; const a = rnd() * TAU, e = rr(h ? 1.2 : 5, r1), x = hx + sin(a) * e, z = hz + cos(a) * e; if (!L.fits(x, z, o) || !L.ok(x, z, .2, { ...o, wade: 1 })) continue; b.x = x; b.z = z; b.y = w.height(x, z); b.dir = b.yaw = rnd() * TAU; b.t = rnd() * 3; b.u = 1; if (o.drop) { b.y += rr(9, 22); b.fv = 0; } }
      if ((b.tt -= dt) < 0) { b.tt = .16; const [T, D] = L.nearest(b.x, b.z, 2.8); if (T && D < 2.6) { b.dir = atan2(b.x - T.x, b.z - T.z) + rr(-.5, .5); b.fl = 1; b.t = min(b.t, 0); } }
      if (frog) { if (b.u < 1) { b.u += dt / .42; const x = b.x + sin(b.yaw) * b.L * dt / .42, z = b.z + cos(b.yaw) * b.L * dt / .42; if (L.fits(x, z, o)) { b.x = x; b.z = z; } } else { b.t -= dt; b.yaw = dampAng(b.yaw, b.dir, 8, dt); if (b.t < 0) { b.u = 0; b.L = b.fl ? rr(.7, 1.1) : rr(.25, .6); b.yaw = b.dir; b.t = b.fl ? .08 : rr(1, 6); if (b.fl && rnd() < .5) b.fl = 0; b.dir += rr(-.9, .9); if (h && d2 > r1 * r1) { b.dir = atan2(hx - b.x, hz - b.z); if (o.of) { b.fl = 1; b.t = min(b.t, .1); } } if (rnd() < .06) L.say('frog', b, .3); } } }
      else { b.t -= dt; if (b.t < 0) { if (b.vt && !b.fl) { b.vt = 0; b.t = rr(1, 5); } else { b.vt = b.fl ? rr(1.6, 2.6) : rr(.3, .8); b.t = b.fl ? rr(.5, 1.1) : rr(.5, 1.8); if (!b.fl) b.dir += rr(-1.6, 1.6); if (h && !b.fl && d2 > r1 * r1) b.dir = atan2(hx - b.x, hz - b.z); b.fl = 0; } } b.v = damp(b.v, b.vt, 9, dt); const x = b.x + sin(b.dir) * b.v * dt, z = b.z + cos(b.dir) * b.v * dt; if (L.fits(x, z, o)) { b.x = x; b.z = z; } else b.dir += 2.6; b.yaw = dampAng(b.yaw, b.dir + PI / 2, 7, dt); b.ph += b.v * dt * 62; if (b.ph > 6000) b.ph -= TAU * 900; }
      if (b.fv !== undefined) { const g = w.height(b.x, b.z); b.fv += 15 * dt * (w.gravity ?? 1); b.y -= b.fv * dt; b.t = max(b.t, .3); if (b.y <= g) { b.y = g; b.fv = undefined; if (rnd() < .4) L.say('plop', b, .4, .8 + rnd() * .5); } } else b.y = damp(b.y, w.height(b.x, b.z), 14, dt); if (!L.seen(dx, dz, 1)) continue; const hop = frog ? 4 * b.u * (1 - min(1, b.u)) * .26 : 0; P.add(b.x, b.y + hop, b.z, b.yaw, frog ? -.5 * (1 - min(1, b.u) * 2) * (b.u < 1 ? 1 : 0) : 0, 0, b.s, b.ph, clamp(b.v * .5, 0, .42), 0, 0, b.c);
    } if (this.nt < 0) this.nt = .25;
  }
}

// ── jellyfish and turtles floating by ──
class Drift {
  constructor(L, o) { this.L = L; this.o = o; this.B = Array.from({ length: Math.round(o.n * [.6, .8, 1, 1.2][Q.level]) }, () => ({ s: rr(...o.s), x: 1e9, y: 0, z: 0, ph: rnd() * TAU, yaw: rnd() * TAU, dir: rnd() * TAU, h: rr(...o.h), t: 0, f: .8 + rnd() * .5, c: (t => o.k === 'jelly' ? pick([[1, 1, 1], [.5, 1, 1.5], [1.3, 1, .5], [.6, 1.5, 1]]) : [t, t, t])(.85 + rnd() * .3) })); }
  scare() {}
  update(dt, cam) {
    const L = this.L, o = this.o, w = L.w, F = L.dist(o.far ?? 75), jl = o.k === 'jelly', P = L.P[o.k]; for (const b of this.B) {
      let dx = b.x - cam.x, dz = b.z - cam.z, d2 = dx * dx + dz * dz; if (d2 > (F + 10) ** 2) { const a = rnd() * TAU, e = b.x > 1e8 ? rr(8, F) : rr(F * .8, F); b.x = cam.x + sin(a) * e; b.z = cam.z + cos(a) * e; b.y = w.height(b.x, b.z) + b.h; continue; }
      if ((b.t -= dt) < 0) { b.t = rr(3, 8); b.dir += rr(-1.2, 1.2); } b.ph += dt * (jl ? 1.7 * b.f : 2.1 * b.f); if (b.ph > 6000) b.ph -= TAU * 900; const v = o.v ?? .25, pu = jl ? max(0, cos(b.ph)) : 1; b.yaw = dampAng(b.yaw, b.dir, .8, dt); b.x += sin(b.yaw) * v * dt; b.z += cos(b.yaw) * v * dt; const lim = w.env.under ? 1e9 : w.wl(b.x, b.z) - .4; b.y = min(lim, damp(b.y, w.height(b.x, b.z) + b.h * (1 + .12 * sin(b.ph * .09)), .4, dt) + (jl ? (pu - .32) * .35 * dt : 0));
      if (d2 > F * F || !L.seen(dx, dz, 2)) continue; P.add(b.x, b.y, b.z, b.yaw, jl ? .12 * sin(b.ph * .2) : .1 * sin(b.ph * .3), 0, b.s, b.ph, jl ? 1 : .55, 0, 0, b.c);
    }
  }
}

// ── parcels in the air: drones that follow the streets ──
class Lane {
  constructor(L, o) { this.L = L; this.o = o; const g = 46, w = L.w, R = w.R0 - 20; this.B = Array.from({ length: o.n }, () => ({ s: o.s * (.8 + rnd() * .4), h: rr(...o.h), ax: rnd() < .5, k: Math.round(rr(-R, R) / g) * g + rr(-3.5, 3.5), u: rr(-R, R), sg: rnd() < .5 ? 1 : -1, v: rr(4, 9), ph: rnd() * 9, y: null, rol: 0 })); for (const [i, b] of this.B.entries()) if (i < 5 && !o.free) { b.k = Math.round(w.spawn[b.ax ? 1 : 0] / g) * g + rr(-3.5, 3.5) + (i & 1 ? g : 0); b.u = w.spawn[b.ax ? 0 : 1] + rr(-60, 60); } this.R = R; }
  scare() {}
  update(dt, cam) { const L = this.L, w = L.w, F = L.dist(170), P = L.P[this.o.k]; for (const b of this.B) { b.u += b.sg * b.v * dt; if (abs(b.u) > this.R) b.sg *= -1; b.ph += dt; const x = b.x = b.ax ? b.u : b.k, z = b.z = b.ax ? b.k : b.u, y = w.height(x, z) + b.h + .3 * sin(b.ph * 1.3); b.y = b.y === null ? y : damp(b.y, y, 1.2, dt); const dx = x - cam.x, dz = z - cam.z; if (dx * dx + dz * dz > F * F || !L.seen(dx, dz, 2)) continue; P.add(x, b.y, z, atan2(b.ax ? b.sg : 0, b.ax ? 0 : b.sg), .16, .05 * sin(b.ph * 2.1), b.s, 0, 0, 0, 0, null); } }
}

// ── whatever flies or swims because somebody wished for it: rings around a head, a cloud that follows, a dance, a flight around a place ──
class Swarm {
  constructor(L, o) {
    this.L = L; this.o = o; const w = L.w, ks = [o.k].flat(), n = o.n, D = ks.map(free), S = o.size ?? 1; [this.x, this.z] = o.at; this.X = this.x; this.Z = this.z; this.vx = this.vz = 0; this.t = rnd() * 9; this.a = rnd() * TAU; this.sg = rnd() < .5 ? 1 : -1; this.vt = rr(1, 5); this.act = o.act ?? 'roam';
    this.wet = !w.env.under && ks.every(k => SEA.has(k)) && w.wl(this.x, this.z) - w.height(this.x, this.z) > 1.8; const s = this.s = max(...D.map(d => d.s)) * S, one = this.act === 'follow' ? .5 : 1; this.v = max(...D.map(d => d.v)) * (.6 + .4 * Math.sqrt(S)); this.sp = (.35 + .5 * Math.cbrt(n)) * (.45 + s);
    const R0 = n * s * 1.3 / TAU, Rm = 3.2 + s * 2.4, m = this.m = max(1, Math.ceil(R0 / Rm)); this.R = max(clamp(R0 / m, 1.3 + s * 1.1, Rm), o.R ?? 0); this.up = o.up ?? 0; this.per = Math.ceil(n / m); this.Rf = min(34, 3 + Math.sqrt(n) * .8 * (.6 + s)); this.y = this.ground(this.x, this.z);
    this.B = Array.from({ length: n }, (_, i) => { const d = D[i % ks.length], t = .85 + rnd() * .3, q = rnd() * TAU, e = Math.sqrt(rnd()) * this.sp * one, c = BUGS.has(ks[i % ks.length]) && ks[i % ks.length] === 'butterfly' && !o.gain ? BUTTER[i % BUTTER.length] : [t, t * (.97 + rnd() * .06), t]; return { i, k: ks[i % ks.length], d, s: d.s * S * (.85 + rnd() * .3), x: this.x + sin(q) * e, y: this.y + lerp(...d.h, rnd()) * (this.wet ? .2 : 1), z: this.z + cos(q) * e, vx: 0, vy: 0, vz: 0, yaw: rnd() * TAU, rol: 0, pit: 0, ph: rnd() * TAU, am: .5, t: 0, ox: rr(-1, 1), oy: rr(-1, 1), oz: rr(-1, 1), w: rr(.7, 1.35), tx: this.x, ty: this.y + 2, tz: this.z, c: c.map((v, j) => v * (o.gain?.[j] ?? 1)) }; });
  }
  ground(x, z) { const w = this.L.w, h = w.height(x, z), l = w.wl(x, z); return w.env.under || this.wet ? h : l > h && l < h + 60 ? l : h; }
  scare() {}
  update(dt, cam) {
    const L = this.L, o = this.o, w = L.w, act = this.act, H = CLOSE.has(act) && o.of ? w.game?.person?.(o.of) : null, F = L.dist(70 + 60 * this.s), s = this.s; this.t += dt;
    if (H) { const p = H.p, dx = p.x - this.x, dz = p.z - this.z; if (dx * dx + dz * dz > 900) for (const b of this.B) { b.x += dx; b.z += dz; b.y += p.y - this.y; } else if (dt > 0) { this.vx = damp(this.vx, dx / dt, 6, dt); this.vz = damp(this.vz, dz / dt, 6, dt); } this.x = p.x; this.z = p.z; this.y = p.y; } else { this.y = this.ground(this.x, this.z); this.vx = this.vz = 0; }
    if (hypot(this.x - cam.x, this.z - cam.z) > F + 60) return; const big = H ? H.size ?? 1 : 1, hc = (H ? 1.75 * big : 1.9) + s * .5 + this.up, Vc = hypot(this.vx, this.vz), wr = min(this.v / this.R, act === 'dance' ? .5 : 1.5), top = this.wet ? w.wl(this.x, this.z) - .25 - s * .1 : w.ceil ? w.ceil(this.x, this.z) - 1.2 : 1e9; this.a += this.sg * wr * dt; let gx, gz; const Rg = 5 + s * 3 + this.sp, wg = this.v * .8 / Rg; if (act === 'roam') { this.g = (this.g ?? rnd() * TAU) + this.sg * wg * dt; gx = this.x + sin(this.g) * Rg; gz = this.z + cos(this.g) * Rg; }
    if ((this.vt -= dt) < 0) { const b = pick(this.B), V = b.d.voice; this.vt = V ? V[1] * (.4 + rnd() * .8) : 9; if (V && hypot(b.x - cam.x, b.z - cam.z) < 60) L.say(V[0], b, V[2], (V[3] ?? 1) * (.9 + rnd() * .2)); }
    for (const b of this.B) {
      const d = b.d, fl = d.flit; let tx, ty, tz, ux = this.vx, uz = this.vz, uy = 0, stiff = 2.4, face = null, v0 = d.v;
      if (act === 'circle' || act === 'dance') { const j = b.i % this.m, q = this.a * (j & 1 && act === 'circle' ? -1 : 1) + (b.i / this.m | 0) / this.per * TAU + j * .9, R = this.R * (1 + .10 * (j % 3)) * (H ? .6 + .4 * big : 1), r = this.sg * wr * R * (j & 1 && act === 'circle' ? -1 : 1); tx = this.x + sin(q) * R; tz = this.z + cos(q) * R; ty = this.y + hc + j * (s * .62 + .14) + .10 * s * sin(this.t * 1.7 + b.i * 1.3); ux += cos(q) * r; uz -= sin(q) * r; stiff = 3.2; if (act === 'dance') { const u = this.t * 4.6 + (b.i & 1) * PI / 2; ty += abs(sin(u)) * (.25 + s * .4); const T = this.t % 5; face = q + PI + (T < 1.1 ? smooth(0, 1.1, T) * TAU : 0); } }
      else if (act === 'follow') { const r = (1 + s * .7 + this.sp * (.35 + .65 * abs(b.ox))) * big ** .5, q = this.t * b.w * v0 * .32 / max(r, 1) * (b.oz > 0 ? 1 : -1) + b.oy * 9; tx = this.x + sin(q) * r; tz = this.z + cos(q) * r; ty = this.y + 1.5 * big + s * .4 + (b.oy + .7) * this.sp * .55 + .2 * sin(this.t * b.w * 2 + b.i); const e = v0 * .32 * b.w * (b.oz > 0 ? 1 : -1); ux += cos(q) * e; uz -= sin(q) * e; stiff = 2; }
      else if (fl) { if ((b.t -= dt) < 0) { const q = rnd() * TAU, e = Math.sqrt(rnd()) * this.Rf; b.t = d.v > 3 ? rr(.5, 1.7) : rr(.7, 2.4); b.tx = this.x + sin(q) * e; b.tz = this.z + cos(q) * e; b.th = lerp(...d.h, rnd()); b.ty = this.ground(b.tx, b.tz) + b.th; } const X = b.tx - b.x, Z = b.tz - b.z, l = hypot(X, Z) || 1, e = min(l, v0 * b.w); tx = b.x + X / l * e * .5; tz = b.z + Z / l * e * .5; ty = b.ty + .25 * sin(this.t * 5 + b.i); stiff = 1.8; }
      else { tx = gx + b.ox * this.sp * 1.25 + sin(this.t * .7 + b.oy * 9) * s * .5; tz = gz + b.oz * this.sp * 1.25 + cos(this.t * .6 + b.ox * 9) * s * .5; ty = this.ground(tx, tz) + lerp(...d.h, .5 + .3 * sin(this.t * .23)) * (this.wet ? .4 : 1) + b.oy * this.sp * .5; const e = this.sg * wg * Rg; ux = cos(this.g) * e; uz = -sin(this.g) * e; stiff = 1.3; }
      let X = ux + (tx - b.x) * stiff, Y = uy + (ty - b.y) * stiff, Z = uz + (tz - b.z) * stiff; const l = hypot(X, Y, Z), lim = v0 * 1.7 + Vc * 1.25 + 1; if (l > lim) { X *= lim / l; Y *= lim / l; Z *= lim / l; } const k = min(1, dt * (fl ? 5 : 4)); b.vx += (X - b.vx) * k; b.vy += (Y - b.vy) * k; b.vz += (Z - b.vz) * k; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; const g = w.height(b.x, b.z) + .16 + s * .14; if (b.y > top) b.y = top; if (b.y < g) b.y = g;
      const hv = hypot(b.vx, b.vz), up = b.vy / (hv + .8), want = face ?? (hv > .2 ? atan2(b.vx, b.vz) : b.yaw), dy = angDiff(b.yaw, want); b.yaw += dy * min(1, dt * (face !== null ? 9 : 6)); const bird = L.P[b.k]?.bird && !d.walk; b.rol = damp(b.rol, bird ? -clamp(dy * 1.6 + (act === 'circle' ? this.sg * wr * .35 * (b.i % this.m & 1 ? -1 : 1) : 0), -.9, .9) : -clamp(dy, -.4, .4), 4, dt); b.pit = damp(b.pit, -clamp(up * .7, -.8, .8), 5, dt);
      if (bird) { const gl = up < .15 && sin(b.ph * .05 + b.ox * 7) < (d.g ?? 0) * 2 - 1 && act !== 'dance'; b.am = damp(b.am, gl ? .06 : .78, 7, dt); b.ph += TAU * d.f * dt * (gl ? .3 : 1); } else if (fl) b.ph += TAU * d.f * dt; else if (d.walk) b.ph += dt * (5 + hv * .8); else b.ph += dt * (3 + hypot(b.vx, b.vy, b.vz) * 3.4 / max(.5, b.s)); if (b.ph > 6000) b.ph -= TAU * 900;
      const dx = b.x - cam.x, dz = b.z - cam.z; if (dx * dx + dz * dz > F * F || !L.seen(dx, dz, 1.5 + s)) continue; const jl = b.k === 'jelly', bug = b.k === 'butterfly' || b.k === 'glowfly'; L.P[b.k].add(b.x, b.y, b.z, b.yaw, bug ? -.25 : jl ? .12 * sin(b.ph * .2) : b.pit, jl ? 0 : b.rol, b.s, b.ph, bird ? b.am : bug ? 1.05 : jl ? 1 : fl ? .5 : d.walk ? .62 : clamp(.42 + hv * .12, .42, .9), 0, 0, b.c);
    }
  }
}

const KIND = { swarm: Swarm, herd: Herd, flock: Flock, air: Flock, soar: Soar, flit: Flit, school: School, pod: Pod, small: Small, drift: Drift, lane: Lane };

export class Life {
  constructor(w) {
    this.w = w; this.P = {}; this.H = {}; this.G = []; this.T = []; this.tt = 0; this.cx = w.spawn[0]; this.cz = w.spawn[1]; this.yaw = 0; this.day = 1; this.wet = 0; this.tmp = []; this.vt = []; this.kq = [.55, .8, 1, 1.25][Q.level]; const R = this.R = new RNG(hashStr(w.env.id) + 555), [sx, sz] = w.spawn, T = w.tower(sx, sz), look = T ? atan2(T.x - sx, T.z - sz) : 0; this.look = look;
    for (const o of LIFE[w.env.id] ?? []) this.join(o);
    this.stock();
  }
  // one line of the list above becomes one group near the start and others over the land
  join(o) {
    const w = this.w, C = KIND[o.b], [sx, sz] = w.spawn, cut = this.kq < .7 ? .6 : 1; if (!['herd', 'flock'].includes(o.b)) { this.G.push(new C(this, { ...o, at: [sx + rr(-20, 20), sz + rr(-20, 20)] })); return; }
    const S = [], p = this.site(o.where, sx, sz, ...o.near, o, 60, this.look) ?? this.site(o.where, sx, sz, o.near[0], o.near[1] * 2.2, o, 60); if (p) S.push(p); for (let i = 0; i < (o.m ?? 0); i++) { const q = this.site(o.where, 0, 0, 40, w.R0 - 16, o, 26, null, S); if (q) S.push(q); } for (const at of S) this.G.push(new C(this, { ...o, n: max(1, Math.round(o.n * cut)), at }));
  }
  // a mesh for every kind that is needed, large enough for all groups of it
  stock(L = this.G) {
    const N = {}; for (const g of L) { const n = this.count(g); for (const k in n) { N[k] ??= { n: 0, o: g.o }; N[k].n += n[k]; } }
    for (const k in N) { const { n } = N[k], have = this.P[k], o = have?.o ?? N[k].o; if (have && have.max >= have.used + n) { have.used += n; continue; } const small = ['flit', 'small', 'school'].includes(o.b), used = (have?.used ?? 0) + n, P = new Pack(k, Math.max(n, used + (have ? 12 : 0)), { shadow: !small && !o.glow && Q.level > 0 && o.b !== 'soar', layer: small && !w0(this.w) ? LAYER.DETAIL : 0, args: o.args }); if (have) { this.w.group.remove(have.mesh); have.dispose(); } P.used = used; P.o = o; this.P[k] = P; this.H[k] = P.H; P.mesh.userData.life = 1; this.w.group.add(P.mesh); }
  }
  count(g) { const n = {}, add = (k, i) => { n[k] = (n[k] ?? 0) + i; }; if (g.A) for (const a of g.A) add(a.k, 1); else if (g.G) add(g.o.k, g.G.reduce((s, q) => s + q.F.length, 0)); else if (typeof g.B[0]?.k === 'string') for (const b of g.B) add(b.k, 1); else add(g.o.k, g.B.length); return n; }
  dist(d) { return d * this.kq; }
  // their own voices startle nobody
  say(n, p, v, r) { this.w.game?.audio?.play(n, p, v, r); }
  // how thick the grass stands: small animals look for open ground
  grass(x, z) { const t = this.w.t, n = 513, i = clamp(Math.round(x / 2 + 256), 0, n - 1), j = clamp(Math.round(z / 2 + 256), 0, n - 1); return this.w.env.grass ? (t.M?.[(j * n + i) * 4 + 3] ?? 0) / 255 : 0; }
  seen(dx, dz, m) { return dx * this.fx + dz * this.fz > -m; }
  // the nearest person, vehicle or beast that worries animals
  nearest(x, z, r) { let b = null, bd = r; for (const t of this.T) { const d = hypot(t.x - x, t.z - z) / (t.k ?? 1); if (d < bd) { bd = d; b = t; } } return [b, bd]; }
  // may an animal walk here?
  ok(x, z, m = .5, o = {}) {
    const w = this.w; if (hypot(x, z) > w.R0 - 5) return false; const h = w.height(x, z); if (h < (w.env.floorY ?? -1e9) + .5 || !o.wade && w.wl(x, z) > h + .14 && !w.env.under || w.t.slopeAt(x, z) > (o.slope ?? BEAST[[o.k].flat()[0]]?.slope ?? .62)) return false; for (const t of w.towers) if (abs(t.x - x) < 5.5 && abs(t.z - z) < 5.5) return false;
    for (const c of w.ph.near(x, z, m + .3, this.tmp)) if (!c.pass && !c.life && c.y0 < h + 1.5 && w.ph.topOf(c, x, z) > h + .3 && w.ph.inside(c, x, z, m)) return false; for (const c of w.veg?.near(x, z, this.vt) ?? []) if (hypot(c.x - x, c.z - z) < c.r + m) return false; return true;
  }
  // does the ground suit those who live on a beach, on or in the water?
  fits(x, z, o) { const w = this.w, h = w.height(x, z), d = w.wl(x, z) - h; switch (o.where) { case 'water': return d > .3 && d < 60; case 'shallow': return d > .02 && d < .42; case 'beach': return d < -.06 && d > -2.6 && w.t.slopeAt(x, z) < .4; case 'wet': return d < .02 && d > -1.1; case 'ice': return d < -.05 && d > -3.4; default: return d < 0 || !!w.env.under; } }
  site(where, cx, cz, r0, r1, o, tries, dir = null, S = []) {
    const w = this.w; let b = null, bs = -1e9; for (let q = 0; q < tries; q++) { const a = dir !== null && q < tries * .75 ? dir + rr(-.95, .95) : rnd() * TAU, e = Math.sqrt(rr(r0 * r0, r1 * r1)), x = cx + sin(a) * e, z = cz + cos(a) * e; if (hypot(x, z) > w.R0 - 8 || !this.fits(x, z, o) || where !== 'water' && !this.ok(x, z, 1.1, { ...o, wade: where === 'shallow' })) continue; if (S.some(p => hypot(p[0] - x, p[1] - z) < 46)) continue; let n = 0; const R = (o.r ?? 5) * .8; for (let i = 0; i < 6; i++) { const X = x + sin(i / 6 * TAU) * R, Z = z + cos(i / 6 * TAU) * R; if (this.fits(X, Z, o) && (where === 'water' || this.ok(X, Z, .5, { ...o, wade: where === 'shallow' }))) n++; } const s = n * 3 - this.grass(x, z) * (o.b === 'flock' && where === 'land' || LOW.has([o.k].flat()[0]) ? 7 : 0) - w.t.slopeAt(x, z) * 9 - (dir !== null ? abs(angDiff(dir, a)) * 2 + e * .05 : 0) + rnd(); if (s > bs) { bs = s; b = [x, z]; } } return b;
  }
  scare(x, z, r) { for (const g of this.G) g.scare(x, z, r); }
  update(dt, cam) {
    const w = this.w, g = w.game, E = w.e; dt = min(dt, .1); this.cx = cam.x; this.cz = cam.z; const m = E.camera.matrixWorld.elements, l = hypot(m[8], m[10]); if (l > .15) { this.fx = -m[8] / l; this.fz = -m[10] / l; this.yaw = atan2(this.fx, this.fz); } else { this.fx = this.fz = 0; }
    if ((this.tt -= dt) < 0) { this.tt = .15; const T = this.T; T.length = 0; if (g) { for (const p of g.people.values()) if (p.alive !== false) T.push({ x: p.p.x, y: p.p.y, z: p.p.z, k: p.veh ? 1.9 : 1 }); for (const c of g.crea?.list ?? []) if (!c.d?.calm && c.p) T.push({ x: c.p.x, y: c.p.y, z: c.p.z, k: 1.6 }); } const t = E.sky.cur.time; this.day = smooth(5, 6.6, t) * smooth(20.2, 18.6, t); this.wet = max(0, w.wx.cur.wet - w.wx.base.wet); }
    for (const k in this.P) this.P[k].begin(); for (const q of this.G) { if (q.ttl !== undefined) { q.age = (q.age ?? 0) + dt; Pack.z = max(.02, smooth(0, .8, q.age) * smooth(0, .8, q.ttl)); } q.update(dt, cam); Pack.z = 1; } for (const k in this.P) this.P[k].end();
    if (this.ends) for (const q of [...this.ends]) if ((q.ttl -= dt) < 0) this.leave(q);
  }
  // animals somebody wrote into the world. k kind or kinds, o: {act graze|roam|follow|circle|dance, of person they keep to, size, gain, ttl}
  call(k, n, x, z, o = {}) {
    const ks = [k].flat().filter(q => ZOO[q]), k0 = ks[0], w = this.w; if (!k0) return null; const act = o.act ?? 'graze', near = CLOSE.has(act), cut = [.5, .75, 1, 1][Q.level]; n = clamp(Math.round(n > 10 ? 10 + (n - 10) * cut : n), 1, BUGS.has(k0) || FISH.has(k0) ? [110, 180, 240, 300][Q.level] : [40, 60, 80, 90][Q.level]); const q = { ...o, act, k: ks.length > 1 ? ks : k0, n, at: [x, z], wish: 1, ...(BUGS.has(k0) || FISH.has(k0) ? { b: 'flit' } : k0 === 'crab' || k0 === 'frog' ? { b: 'small' } : {}) }, at = (r0, r1, t) => this.site('land', x, z, r0, r1, { ...q, r: q.r }, t); let G = null;
    if (o.fly && !WING[k0]) G = null; else if (BEAST[k0]) { const g = (BEAST[k0].solid ?? .45) * (o.size ?? 1); q.r = near ? 3 + Math.sqrt(n) * g * 1.7 : 2.4 + Math.sqrt(n) * g * 3.2; q.far = 240; q.s = o.size ?? 1; q.leash = 14; q.at = at(0, 5, 24) ?? at(4, 60, 60) ?? (w.env.under ? [x, z] : this.site('land', ...w.spawn, 0, 60, q, 60) ?? [x, z]); G = new Herd(this, q); }
    else if (k0 === 'crab' || k0 === 'frog') { q.k = k0; q.where = 'land'; q.s = .17 * (o.size ?? 1); G = new Small(this, q); }
    else if ((k0 === 'dolphin' || k0 === 'whale') && !near && !o.fly && w.water?.heightAt) { G = new Pod(this, { ...q, k: k0, n: Math.min(n, 12), r: [6, 150], s: (k0 === 'whale' ? 11 : 2.5) * (o.size ?? 1), wait: 10 }); if (!G.ok) G = null; }
    else if (!near && act !== 'roam' && WING[k0] && !ALOFT.has(k0)) { const wet = w.wl(x, z) > w.height(x, z) + .3 && !w.env.under, sw = ['duck', 'swan', 'gull', 'flamingo', 'heron', 'crane'].includes(k0); if (!wet || sw) { q.k = k0; q.where = wet ? 'water' : 'land'; q.r = 2 + Math.sqrt(n) * (.5 + .5 * WING[k0].s); q.s = WING[k0].s * (o.size ?? 1); q.arrive = 1; G = new Flock(this, q); } }
    G ??= new Swarm(this, { ...q, act: near ? act : 'roam' }); G.ttl = o.ttl ?? 180; this.stock([G]); if (o.color) for (const b of G.A ?? G.B ?? []) b.c = this.dye(o.color, b, k0); this.G.push(G); const E = this.ends ??= new Set(); E.add(G); let sum = 0; for (const g of [...E].reverse()) { const c = this.count(g); for (const i in c) sum += c[i]; if (g !== G && sum > [120, 200, 280, 360][Q.level]) this.bye(g); } return G;
  }
  // they shrink away and are gone: one group, every group of these kinds, or everything somebody wished for
  bye(g) { g.age ??= 1; g.ttl = min(g.ttl ?? 9, .8); (this.ends ??= new Set()).add(g); }
  byes(k = null) { for (const g of k ? [...this.G] : [...this.ends ?? []]) if (!k || [g.o.k].flat().some(q => k.includes(q))) this.bye(g); }
  // animals that are here already: another size, another colour, dancing. Gives back what undoes it
  change(k, { size = 1, color = null, act = null }) {
    const U = []; for (const g of this.G) {
      const o = g.o, k0 = [o.k].flat()[0]; if (k && ![o.k].flat().some(q => k.includes(q))) continue;
      for (const b of g.A ?? g.B ?? (g.G ?? []).flatMap(q => q.F)) { if (k && b.k && !k.includes(b.k)) continue; const { s, c } = b; b.s = s * size; if (b.col) b.col.r *= size; if (color) b.c = this.dye(color, b, k0); U.push(() => { b.s = s; b.c = c; if (b.col) b.col.r /= size; }); }
      if (act && (g instanceof Herd || g instanceof Swarm)) { const { close, act: a } = g; g.o = { ...o, act }; if (g.A) g.close = true; else g.act = act; U.push(() => { g.o = o; g.close = close; g.act = a; }); }
    } return () => { for (const f of U) f(); };
  }
  // a colour for one animal: its own markings stay visible
  dye(c, b, k) { const m = this.P[b.k ?? k]?.mean ?? [.4, .4, .4], t = .88 + rnd() * .24, i = b.i ?? rnd() * 6; return (c === 'rainbow' ? [0, 1, 2].map(j => .5 + .5 * cos(i * .9 + j * 2.1)) : c).map((v, j) => clamp(v / m[j], .03, 14) * t); }
  leave(g) { this.ends?.delete(g); const i = this.G.indexOf(g); if (i >= 0) this.G.splice(i, 1); g.end?.(); const k = this.count(g); for (const q in k) if (this.P[q]) this.P[q].used -= k[q]; }
  dispose() { for (const g of this.G) g.end?.(); for (const k in this.P) this.P[k].dispose(); this.G.length = 0; this.P = {}; }
}
const w0 = w => w.env.under;
export const ANIMALS = Object.keys(ZOO);
