const map = new Map();
export const Events = {
  on(e, f) { if (!map.has(e)) map.set(e, new Set()); map.get(e).add(f); return () => map.get(e).delete(f); },
  emit(e, d) { const s = map.get(e); if (s) for (const f of [...s]) { try { f(d); } catch (err) { console.error('event', e, err); } } const a = map.get('*'); if (a) for (const f of a) f(e, d); },
};
