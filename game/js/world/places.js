// Places to discover further out in each world, and the big things that travel there.
import { TAU } from '../core/util.js';
import { K, lamp } from './kit.js';
import { W } from './works.js';
import { B } from './works2.js';
import * as PA from './places/a.js';
import * as PB from './places/b.js';
import * as PC from './places/c.js';
import * as PD from './places/d.js';

export const PLACES = { ...PA.PLACES, ...PB.PLACES, ...PC.PLACES, ...PD.PLACES };
const MOVES = { ...PA.MOVES, ...PB.MOVES, ...PC.MOVES, ...PD.MOVES };

// one place while it is being built. Its own coordinates: the middle is 0, 0 and +Z is the front
export class Site {
  constructor(w, S, R, N, p) { this.w = w; this.S = S; this.R = R; this.N = N; this.p = p; this.c = Math.cos(p.yaw); this.s = Math.sin(p.yaw); this.yaw = p.yaw; this.y = p.y; this.K = K; this.W = W; this.B = B; this.lamp = lamp; }
  at(x, z) { return [this.p.x + x * this.c + z * this.s, this.p.z - x * this.s + z * this.c]; }
  h(x, z) { return this.w.t.heightAt(...this.at(x, z)); }
  // the point in space `up` metres above the middle's ground, or above the ground right there
  v(x, z, up = 0, own = true) { const [X, Z] = this.at(x, z); return new (this.w.group.position.constructor)(X, (own ? this.y : this.w.t.heightAt(X, Z)) + up, Z); }
  put(x, z, yaw, fn, o = {}) { const [X, Z] = this.at(x, z); this.w.put(X, Z, this.yaw + yaw, 0, S => fn(S, this), { force: true, ...o, ...(o.up !== undefined ? { y: this.y + o.up } : {}) }); return this; }
  // things for whoever comes here
  gift(x, z, up) { const [X, Z] = this.at(x, z); this.p.gifts.push([X, Z, up === undefined ? undefined : this.y + up]); return this; }
  model(id, x, z, yaw = 0, o = {}) { const [X, Z] = this.at(x, z); return this.w.model(id, X, Z, this.yaw + yaw, { ...o, ...(o.up !== undefined ? { y: this.y + o.up } : {}) }); }
  // n things strewn between two distances, apart from each other; keep says where nothing may stand
  strew(n, r0, r1, gap, fn, keep) { const R = this.R, L = []; for (let k = 0; k < n * 20 && L.length < n; k++) { const a = R.next() * TAU, r = Math.sqrt(R.range(r0 * r0, r1 * r1)), x = Math.sin(a) * r, z = Math.cos(a) * r; if (L.some(q => Math.hypot(q[0] - x, q[1] - z) < gap) || keep?.(x, z)) continue; L.push([x, z]); this.put(x, z, R.next() * TAU, (S, q) => fn(S, q, L.length - 1)); } return this; }
  // where the land in one direction goes under the level y, in metres from the middle
  shore(a, from, to, y = .4) { for (let r = from; r < to; r += .5) if (this.h(Math.sin(a) * r, Math.cos(a) * r) < y) return r; return to; }
  // a boat that lies at its rope, rises with the tide and rides out a wave
  moor(draw, x, z, yaw, o = {}) { const w = this.w, [X, Z] = this.at(x, z), g = w.t.heightAt(X, Z), k = X * .7 + Z, a = this.yaw + yaw; return w.mov.make(draw, (t, q) => { q.x = X; q.z = Z; q.yaw = a + Math.sin(t * .23 + k) * .06; q.y = Math.max(w.wl(X, Z) + Math.sin(t * .9 + k) * .07, g + (o.keel ?? .3)); q.roll = Math.sin(t * 1.1 + k) * .035; q.pitch = Math.sin(t * .8 + k * 2) * .025; }, { far: 420, ...o }); }
}

// build one of them
export function raise(w, S, R, N, p) { p.y = p.base ?? w.t.heightAt(p.x, p.z); p.gifts = []; p.site = new Site(w, S, R, N, p); p.build?.(p.site); }
// what travels through the whole world
export function travel(w, S, R, N) { MOVES[w.env.id]?.(w, S, R, N, { K, W, B }); }
