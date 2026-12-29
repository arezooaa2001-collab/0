// Places to discover further out in each world.
export const PLACES = {};

// build one of them; everything is drawn around its middle, front towards +Z
export function raise(w, S, R, K, N, p) {
  p.y = w.t.heightAt(p.x, p.z); p.gifts = [];
  p.build?.(w, S, R, K, N, p);
}
