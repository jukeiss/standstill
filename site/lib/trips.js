// Turns saved trips into an answer. Runs in a background worker so the page never freezes.
import { sightings, judge, reach, place, whereAt } from './engine.js';
export function slim(rec) { // hours of several-a-second readings, kept to the loudest one per second
  const best = new Map(); for (const m of rec.meas) { const k = `${m.pci}/${m.earfcn}/${Math.floor(m.t / 1000)}`, o = best.get(k); if (!o || m.rsrp > o.rsrp) best.set(k, m); }
  const same = (a, b) => a && b && a.pci === b.pci && a.earfcn === b.earfcn, serving = rec.serving.sort((a, b) => a.t - b.t).filter((s, i, a) => !same(a[i - 1], s) || !same(a[i + 1], s) || Math.floor(a[i - 1].t / 10000) !== Math.floor(s.t / 10000));
  return { ...rec, meas: [...best.values()], serving };
}
const thin = (a, n) => a.length <= n ? a : a.filter((_, i) => i % Math.ceil(a.length / n) === 0 || i === a.length - 1);
// Which saved routes belong to this recording? Two that overlap in time are two different people (or the same drive twice),
// so only one of them can be right: take the one that covers it well and puts the towers in places that make sense.
function misfit(rec, gps) { const by = new Map(); for (const s of sightings({ ...rec, gps }).list) (by.get(s.cell) ?? by.set(s.cell, []).get(s.cell)).push(s); let sum = 0; for (const l of by.values()) sum += Math.min(500, Math.max(0, place(l).gap || 0)); return sum; }
function routeFor(rec, routes) {
  let left = routes.map(gps => ({ gps, hits: rec.sib1.filter(s => whereAt(gps, s.t)).length })).filter(r => r.hits); const out = [], clash = (a, b) => a.gps[0].t <= b.gps.at(-1).t && b.gps[0].t <= a.gps.at(-1).t;
  while (left.length) {
    const top = left.reduce((a, b) => (b.hits > a.hits ? b : a)), same = left.filter(r => clash(r, top) && r.hits >= top.hits / 2);
    const best = same.length > 1 ? same.map(r => [misfit(rec, r.gps), r]).reduce((a, b) => (b[0] < a[0] ? b : a))[1] : top;
    out.push(...best.gps); left = left.filter(r => !clash(r, best));
  }
  return out.sort((a, b) => a.t - b.t);
}
export function answer(all) {
  const routes = all.filter(t => t.track && t.rec.gps.length).map(t => [...t.rec.gps].sort((a, b) => a.t - b.t)), done = [];
  for (const t of all) {
    if (t.track) continue; let a = Infinity, b = -Infinity; for (const l of [t.rec.sib1, t.rec.meas]) for (const s of l) { if (s.t < a) a = s.t; if (s.t > b) b = s.t; }
    const gps = t.rec.gps.length ? t.rec.gps : routeFor(t.rec, routes).filter(g => g.t > a - 120000 && g.t < b + 120000);
    done.push({ id: t.id, name: t.name, sample: !!t.sample, added: t.added ?? 0, from: a, to: b, ...sightings({ ...t.rec, gps }, t.id) });
  }
  const cells = judge(done).map(c => ({ ...c, tacs: undefined, seen: thin(c.seen.filter(s => s.lat != null).map(s => ({ t: s.t, lat: s.lat, lon: s.lon, ...reach(s) })), 300) }));
  return { cells, trips: done.map(t => ({ id: t.id, name: t.name, sample: t.sample, added: t.added, from: t.from, to: t.to, located: t.list.some(s => s.lat != null), path: thin(t.track, 1500).map(g => [g.lat, g.lon]) })), tracks: all.filter(t => t.track).map(t => ({ id: t.id, name: t.name, fixes: t.rec.gps.length })) };
}
