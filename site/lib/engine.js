// Finds towers that move. Runs the same in the app, the practice drive and the tests.
//
// Every sighting puts a hard limit on how far away the tower can be:
//   timing  - the tower tells the hotspot how early to talk. One step is 78 m. Echoes only ever make it read long.
//   strength - a signal can't be stronger than the loudest legal-sized tower would be in open air at that distance.
// So each sighting draws a circle the tower must be inside. A real tower is inside all of them.
// If no spot on the map is inside every circle, the tower wasn't standing still.

export const STEP = 78.12;             // metres per timing step
const TIMING_SLACK = 150;              // radios are allowed to be this sloppy
const LOUDEST = 52;                    // dBm per slice of signal: biggest tower + reflections + meter error
const FARTHEST = 100000;               // LTE can't reach past this
export const MOVED = 200;              // metres of impossibility before we say it
const BUCKET = 5000;

const BANDS = [[1, 0, 2110], [2, 600, 1930], [3, 1200, 1805], [4, 1950, 2110], [5, 2400, 869], [7, 2750, 2620], [8, 3450, 925], [12, 5010, 729], [13, 5180, 746], [14, 5280, 758], [17, 5730, 734], [18, 5850, 860], [19, 6000, 875], [20, 6150, 791], [21, 6450, 1495.9], [25, 8040, 1930], [26, 8690, 859], [28, 9210, 758], [29, 9660, 717], [30, 9770, 2350], [32, 9920, 1452], [34, 36200, 2010], [38, 37750, 2570], [39, 38250, 1880], [40, 38650, 2300], [41, 39650, 2496], [42, 41590, 3400], [43, 43590, 3600], [46, 46790, 5150], [48, 55240, 3550], [66, 66436, 2110], [71, 68586, 617]];
const TOPS = { 5: 2649, 8: 3799, 21: 6599, 32: 10359, 71: 68935 };
export function frequency(earfcn) {
  for (let i = BANDS.length - 1; i >= 0; i--) if (earfcn >= BANDS[i][1]) return earfcn <= (TOPS[BANDS[i][0]] ?? Infinity) ? { band: BANDS[i][0], mhz: BANDS[i][2] + (earfcn - BANDS[i][1]) / 10 } : null;
  return null;
}

export function reach(s) {
  let r = FARTHEST, by = 'none';
  if (s.rsrp != null) {
    const mhz = frequency(s.earfcn)?.mhz ?? 600; // lowest band carries farthest, so it's the safe guess
    const d = 10 ** ((LOUDEST - s.rsrp - 32.45 - 20 * Math.log10(mhz)) / 20) * 1000;
    if (d < r) { r = d; by = 'strength'; }
  }
  if (s.ta != null) { const d = (s.ta + 1) * STEP + TIMING_SLACK; if (d < r) { r = d; by = 'timing'; } }
  return { r: r + (s.err ?? 0), by };
}

/* ---------- flat-map maths ---------- */
const RAD = Math.PI / 180, M = 111320;
export const flat = (lat0, lon0) => {
  const k = Math.cos(lat0 * RAD) * M;
  return { to: (lat, lon) => [(((lon - lon0 + 540) % 360) - 180) * k, (lat - lat0) * M], from: (x, y) => [lat0 + y / M, lon0 + x / k] };
};
export function metres(a, b) {
  const h = Math.sin((b.lat - a.lat) * RAD / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin((b.lon - a.lon) * RAD / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

// The spot that comes closest to being inside every circle, and by how much it still misses.
export function bestSpot(discs) {
  if (!discs.length) return { gap: -Infinity, x: 0, y: 0 };
  const worst = (set, x, y) => { let g = -Infinity, w; for (const d of set) { const v = Math.hypot(d.x - x, d.y - y) - d.r; if (v > g) { g = v; w = d; } } return [g, w]; };
  const solve = set => { // the miss distance is a bowl shape, so squeeze in from both sides
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const d of set) { x0 = Math.min(x0, d.x); x1 = Math.max(x1, d.x); y0 = Math.min(y0, d.y); y1 = Math.max(y1, d.y); }
    const slide = (a, b, f) => { const G = 0.6180339887; let c = b - G * (b - a), d = a + G * (b - a), fc = f(c), fd = f(d); for (let i = 0; i < 40 && b - a > 0.5; i++) if (fc < fd) { b = d; d = c; fd = fc; c = b - G * (b - a); fc = f(c); } else { a = c; c = d; fc = fd; d = a + G * (b - a); fd = f(d); } return (a + b) / 2; };
    const yFor = x => slide(y0, y1, y => worst(set, x, y)[0]);
    const x = slide(x0, x1, v => worst(set, v, yFor(v))[0]), y = yFor(x);
    return { x, y, gap: worst(set, x, y)[0] };
  };
  const set = [discs.reduce((a, b) => (b.r < a.r ? b : a))];
  let s;
  for (let i = 0; i < 24; i++) {
    s = solve(set);
    const [g, w] = worst(discs, s.x, s.y);
    if (set.includes(w) || g <= s.gap + 1) { s.gap = g; break; }
    set.push(w);
  }
  s.pins = set.filter(d => Math.hypot(d.x - s.x, d.y - s.y) - d.r > s.gap - 3);
  return s;
}

/* ---------- recording -> sightings ---------- */
const before = (list, t) => { let a = 0, b = list.length; while (a < b) { const m = (a + b) >> 1; if (list[m].t <= t) a = m + 1; else b = m; } return a - 1; };
export function whereAt(track, t) {
  const i = before(track, t), a = track[i], b = track[i + 1];
  if (!a && !b) return null;
  let lat, lon, err;
  if (a && b && b.t - a.t <= 180000) {
    const f = (t - a.t) / (b.t - a.t), d = metres(a, b), speed = d / Math.max(1, (b.t - a.t) / 1000);
    lat = a.lat + (b.lat - a.lat) * f; lon = a.lon + (b.lon - a.lon) * f;
    // between two fixes you can stray off the straight line; if clocks disagree you were further along
    err = Math.max(a.acc, b.acc) + Math.min(d / 2, (b.t - a.t) / 1000 > 15 ? d / 2 : d / 8) + speed * (a.skew ?? 0);
  } else {
    const n = !b || (a && t - a.t < b.t - t) ? a : b, gap = Math.abs(t - n.t) / 1000;
    if (n.fixed) return { lat: n.lat, lon: n.lon, err: n.acc };
    if (gap > 60) return null;
    lat = n.lat; lon = n.lon; err = n.acc + gap * 30;
  }
  return { lat, lon, err };
}

export function sightings(rec, id = 'trip') {
  const byT = (a, b) => a.t - b.t;
  const track = [...rec.gps].sort(byT), sib = [...rec.sib1].sort(byT), serving = [...rec.serving].sort(byT);
  if (track.length === 1 && track[0].set) track[0] = { ...track[0], fixed: true }; // a hotspot that never moves
  const ids = new Map(), out = new Map();
  for (const s of sib) { const k = s.pci + '/' + s.earfcn; (ids.get(k) ?? ids.set(k, []).get(k)).push(s); }
  // short radio numbers get reused across a city, so only trust one near when the tower said its full name
  const nameOf = (pci, earfcn, t, max = 300000) => {
    const l = ids.get(pci + '/' + earfcn); if (!l) return null;
    const i = before(l, t), c = [l[i], l[i + 1]].filter(Boolean).sort((a, b) => Math.abs(a.t - t) - Math.abs(b.t - t));
    if (!c[0] || Math.abs(c[0].t - t) > max) return null;
    return c[1] && cellId(c[1]) !== cellId(c[0]) && Math.abs(c[1].t - t) <= max ? null : c[0];
  };
  const add = (s, t, extra) => {
    const at = whereAt(track, t), b = Math.floor(t / BUCKET), key = cellId(s) + '@' + b;
    let o = out.get(key);
    if (!o) out.set(key, o = { cell: cellId(s), trip: id, t, lat: at?.lat ?? null, lon: at?.lon ?? null, err: at?.err ?? 0, pci: s.pci, earfcn: s.earfcn, tac: s.tac, plmn: s.plmn, eci: s.eci });
    // One circle has to describe one spot, so whichever reading wins brings its own position with it.
    if (extra.ta != null && (o.ta == null || extra.ta < o.ta)) Object.assign(o, { ta: extra.ta, t, lat: at?.lat ?? null, lon: at?.lon ?? null, err: at?.err ?? 0 }, { rsrp: extra.rsrp });
    else if (extra.rsrp != null && o.ta == null && (o.rsrp == null || extra.rsrp > o.rsrp)) Object.assign(o, { rsrp: extra.rsrp, t, lat: at?.lat ?? null, lon: at?.lon ?? null, err: at?.err ?? 0 });
  };
  for (const s of sib) add(s, s.t, {});
  for (const m of rec.meas) { const s = nameOf(m.pci, m.earfcn, m.t); if (s) add(s, m.t, { rsrp: m.rsrp }); }
  for (const a of rec.ta) {
    // The answer belongs to whichever tower the hotspot is talking to. Mid-switch that's unclear, so skip it.
    const i = before(serving, a.t), p = serving[i], n = serving[i + 1];
    if (!p || a.t - p.t > 30000) continue;
    if (n && n.t - a.t < 1000 && (n.pci !== p.pci || n.earfcn !== p.earfcn)) continue;
    const s = p.pci === -1 ? sib[before(sib, a.t)] : nameOf(p.pci, p.earfcn, a.t);
    if (s && s.earfcn === p.earfcn) add(s, a.t, { ta: a.ta });
  }
  const warned = new Map();
  for (const w of rec.warnings) {
    const s = sib[before(sib, w.t + 500)];
    if (s && Math.abs(s.t - w.t) < 120000) (warned.get(cellId(s)) ?? warned.set(cellId(s), []).get(cellId(s))).push(w);
  }
  return { list: [...out.values()].sort(byT), warned, track };
}
export const cellId = s => `${s.plmn}-${s.eci}`;

/* ---------- the verdicts ---------- */
const mins = ms => { const m = Math.round(ms / 60000); return m < 1 ? 'under a minute' : m === 1 ? '1 minute' : m < 90 ? `${m} minutes` : m < 2880 ? `${Math.round(m / 60)} hours` : `${Math.round(m / 1440)} days`; };
const far = m => m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;

export function judge(trips) {
  // trips: [{ id, list, warned }]
  const cells = new Map(), days = new Map();
  for (const trip of trips) for (const s of trip.list) {
    let c = cells.get(s.cell);
    if (!c) cells.set(s.cell, c = { id: s.cell, plmn: s.plmn, eci: s.eci, tacs: new Set(), seen: [], warnings: [] });
    c.seen.push(s); c.tacs.add(s.tac);
    if (s.lat != null) {
      const sq = square(s), day = Math.floor(s.t / 864e5);
      (days.get(sq) ?? days.set(sq, new Set()).get(sq)).add(day);
    }
  }
  for (const trip of trips) for (const [id, w] of trip.warned ?? []) cells.get(id)?.warnings.push(...w);
  const areaOf = new Map();
  for (const c of cells.values()) for (const t of c.tacs) areaOf.set(c.plmn + t, (areaOf.get(c.plmn + t) ?? 0) + 1);
  const perNet = new Map(); for (const c of cells.values()) perNet.set(c.plmn, (perNet.get(c.plmn) ?? 0) + 1);

  const out = [];
  for (const c of cells.values()) {
    c.seen.sort((a, b) => a.t - b.t);
    const v = place(c.seen), clues = [];
    const real = c.warnings.filter(w => w.level === 'High' || w.level === 'Medium');
    if (real.length) clues.push({ strong: true, text: `Rayhunter raised ${real.length === 1 ? 'a warning' : real.length + ' warnings'} on this tower: ${real[0].message}` });
    if (/^(001|999)-/.test(c.plmn)) clues.push({ strong: true, text: 'It uses a network number reserved for test gear. No phone company does.' });
    if (perNet.get(c.plmn) >= 8 && [...c.tacs].every(t => areaOf.get(c.plmn + t) === 1)) clues.push({ text: 'No other tower from this phone company here uses its area code.' });
    if (c.tacs.size > 1) clues.push({ text: 'It changed its area code between sightings.' });
    const home = newcomer(c, days);
    if (home) clues.push({ strong: true, text: `It showed up strong somewhere you'd been on ${home} other days without ever seeing it.` });
    let level = v.moved ? 'moving' : clues.some(x => x.strong) || clues.length > 1 || v.almost ? 'odd' : v.checked ? 'still' : 'unsure';
    if (v.moved && !v.sameTrip) level = 'relocated';
    out.push({ id: c.id, plmn: c.plmn, eci: c.eci, level, ...v, clues, count: c.seen.length, first: c.seen[0].t, last: c.seen.at(-1).t, seen: c.seen });
  }
  const rank = { moving: 0, relocated: 1, odd: 2, still: 3, unsure: 4 };
  return out.sort((a, b) => rank[a.level] - rank[b.level] || (b.gap ?? 0) - (a.gap ?? 0) || b.count - a.count);
}
const square = s => `${Math.round(s.lat / 0.003)}/${Math.round(s.lon / 0.004)}`;
function newcomer(c, days) {
  // it has to be loud (so: close), heard more than once, and in squares you'd already covered on 3+ earlier days
  const mine = Math.floor(c.seen[0].t / 864e5), first = c.seen.filter(x => x.lat != null && x.rsrp > -80 && Math.floor(x.t / 864e5) === mine);
  const known = first.map(s => [...(days.get(square(s)) ?? [])].filter(d => d < mine).length).filter(n => n >= 3);
  return known.length >= 3 ? Math.max(...known) : 0;
}

export function place(seen) {
  const at = seen.filter(s => s.lat != null);
  if (!at.length) return { moved: false, checked: false, why: 'No location for these sightings yet.' };
  const f = flat(at[0].lat, at[0].lon);
  const all = at.map(s => { const [x, y] = f.to(s.lat, s.lon), { r, by } = reach(s); return { x, y, r, by, s }; });
  const discs = all.filter(d => d.by !== 'none');
  if (discs.length < 2) return { moved: false, checked: false, why: 'Not enough readings to place it yet.' };
  const full = bestSpot(discs);
  let gap = full.gap;
  const spanX = Math.max(...discs.map(d => d.x)) - Math.min(...discs.map(d => d.x)), spanY = Math.max(...discs.map(d => d.y)) - Math.min(...discs.map(d => d.y)), span = Math.hypot(spanX, spanY);
  if (gap > MOVED) // one bad reading must never be enough: it has to hold with any single minute thrown away
    for (const p of full.pins) gap = Math.min(gap, bestSpot(discs.filter(d => Math.abs(d.s.t - p.s.t) > 30000)).gap);
  const [lat, lon] = f.from(full.x, full.y), timed = discs.filter(d => d.by === 'timing').length;
  if (!(gap > MOVED)) {
    // only call a tower fixed if we've measured it often enough, from far enough apart, that moving would have shown
    const checked = timed >= 5 && span > 1000 && full.gap <= MOVED, almost = full.gap > MOVED * 2 ? full.gap : 0;
    return { moved: false, checked, almost, gap: full.gap, spot: { lat, lon }, why: almost ? `One reading says it moved ${far(almost)}. One reading isn't proof, so keep listening.` : checked ? `One fixed spot explains all ${discs.length} readings.` : 'Not enough readings from different places to tell yet.' };
  }
  // pick the clearest pair to show a person
  const pool = [...discs].sort((a, b) => a.r - b.r).slice(0, 400); let pair = null, top = -Infinity;
  for (let i = 0; i < pool.length; i++) for (let j = i + 1; j < pool.length; j++) { const g = Math.hypot(pool[i].x - pool[j].x, pool[i].y - pool[j].y) - pool[i].r - pool[j].r; if (g > top) { top = g; pair = [pool[i], pool[j]]; } }
  pair.sort((a, b) => a.s.t - b.s.t);
  const [a, b] = pair, apart = Math.hypot(a.x - b.x, a.y - b.y);
  // did it move during one outing, or was a temporary tower put somewhere else on another day?
  // (an outing ends after two quiet hours, and friends' recordings from the same outing count together)
  const outings = []; for (const d of [...discs].sort((a, b) => a.s.t - b.s.t)) { const o = outings.at(-1); if (o && d.s.t - o.at(-1).s.t < 72e5) o.push(d); else outings.push([d]); }
  let sameTrip = false;
  for (const ds of outings) {
    if (ds.length < 3) continue;
    const s = bestSpot(ds); let g = s.gap;
    if (g > MOVED) for (const p of s.pins) g = Math.min(g, bestSpot(ds.filter(d => Math.abs(d.s.t - p.s.t) > 30000)).gap);
    if (g > MOVED) sameTrip = true;
  }
  const why = top > 0
    ? `First it was within ${far(a.r)} of you. ${mins(b.s.t - a.s.t).replace(/^./, c => c.toUpperCase())} later you were ${far(apart)} away, and it was within ${far(b.r)} of you again. So it moved at least ${far(top)}.`
    : `No single spot fits. The best one still misses by ${far(gap)}.`;
  return { moved: true, checked: true, sameTrip, gap, atLeast: Math.max(top, gap), why, pair: pair.map(d => ({ lat: d.s.lat, lon: d.s.lon, r: d.r, t: d.s.t, by: d.by })) };
}
