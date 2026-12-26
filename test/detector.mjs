// How often does it catch a van, and how often does it accuse an honest tower?
import { City, Rider, Hotspot, vanTower, rng } from '../site/lib/sim.js'; import { sightings, judge, cellId } from '../site/lib/engine.js'; import { empty } from '../site/lib/decode.js';
const N = +process.argv[2] || 60;
function run(seed, mode, { minutes = 30, speed = 11, twist, days = 1 } = {}) {
  const city = new City(seed), car = new Rider(city, speed); let van = null, drv = null; const trail = [];
  if (mode !== 'none') { drv = new Rider(city, 10); van = vanTower(city, drv.x, drv.y); if (mode === 'parked') { van.x = city.w / 2; van.y = city.h / 2; } }
  const trips = [];
  for (let day = 0; day < days; day++) { const rec = empty(), hot = new Hotspot(city, rec, Date.UTC(2026, 11, 1 + day, 8));
  for (let i = 0; i < minutes * 30; i++) { car.step(2); trail.push([car.x, car.y]); if (mode === 'tail') [van.x, van.y] = trail[Math.max(0, i - 15)]; if (mode === 'roam') { drv.step(2); van.x = drv.x; van.y = drv.y; } hot.tick(car.x, car.y, 2, van); }
  twist?.(rec, rng(seed + 999));
  trips.push({ id: 'd' + day, ...sightings(rec) }); }
  const v = judge(trips), id = van && cellId(van);
  return { caught: ['moving', 'relocated'].includes(v.find(c => c.id === id)?.level), vanStill: v.find(c => c.id === id)?.level === 'still', odd: v.filter(c => c.id !== id && c.level === 'odd').length, heard: v.some(c => c.id === id), wrong: v.filter(c => c.id !== id && (c.level === 'moving' || c.level === 'relocated')).length, honest: v.filter(c => c.id !== id).length, still: v.filter(c => c.level === 'still').length };
}
const cases = {
  'no van': ['none'], 'no van, 110 km/h': ['none', { speed: 30 }], 'no van, clocks 18 s apart': ['none', { speed: 18, twist: r => r.gps.forEach(g => { g.t += 18000; g.skew = 20; }) }],
  'no van, GPS jumps 3 km once': ['none', { twist: (r, q) => { r.gps[q() * r.gps.length | 0].lat += 0.027; } }],
  'no van, 1 in 100 timings garbage': ['none', { twist: (r, q) => r.ta.forEach(a => { if (q() < 0.01) a.ta = q() * 5 | 0; }) }],
  'van follows you': ['tail'], 'van drives its own way': ['roam'], 'van drives its own way, 5 days': ['roam', { days: 5 }], 'no van, 5 days': ['none', { days: 5 }], 'van parked all trip': ['parked'],
};
const only = process.argv[3]; let bad = 0;
for (const [name, [mode, o]] of Object.entries(cases)) {
  if (only && !name.includes(only)) continue;
  let caught = 0, heard = 0, wrong = 0, honest = 0, still = 0, odd = 0, vs = 0; for (let s = 1; s <= N; s++) { const r = run(s * 13, mode, o); caught += r.caught; heard += r.heard; wrong += r.wrong; honest += r.honest; still += r.still; odd += r.odd; vs += r.vanStill; }
  console.log(name.padEnd(34), mode === 'none' ? '' : `caught ${caught}/${heard} trips, wrongly cleared ${vs}  `, `honest towers accused ${wrong}/${honest}   cleared ${still}   hinted at ${odd}`);
  if (wrong || (mode === 'parked' && caught) || (mode === 'tail' && caught < heard * 0.95)) bad++;
}
if (bad) { console.log('NOT GOOD ENOUGH'); process.exit(1); }
