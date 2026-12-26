// How much faster do several hotspots catch a van that's driving its own way?
import { City, Rider, Hotspot, vanTower } from '../site/lib/sim.js'; import { sightings, judge, cellId } from '../site/lib/engine.js'; import { empty } from '../site/lib/decode.js';
const N = +process.argv[2] || 16, LIMIT = 40;
for (const cars of [1, 2, 4, 6]) {
  const took = []; let wrong = 0;
  for (let s = 1; s <= N; s++) {
    const city = new City(s * 7), rigs = Array.from({ length: cars }, () => { const rec = empty(), car = new Rider(city, 11); return { rec, car, hot: new Hotspot(city, rec) }; }), d = new Rider(city, 12), van = vanTower(city, d.x, d.y); let t = null;
    for (let i = 1; i <= LIMIT * 30 && t == null; i++) { d.step(2); van.x = d.x; van.y = d.y; for (const r of rigs) { r.car.step(2); r.hot.tick(r.car.x, r.car.y, 2, van); } if (i % 30 === 0) { const v = judge(rigs.map((r, k) => ({ id: 'c' + k, ...sightings(r.rec) }))).filter(c => c.level === 'moving'); if (v.some(c => c.id !== cellId(van))) wrong++; if (v.some(c => c.id === cellId(van))) t = i / 30; } }
    took.push(t ?? Infinity);
  }
  took.sort((a, b) => a - b); console.log(`${cars} hotspot${cars > 1 ? 's' : ' '}  caught ${took.filter(Number.isFinite).length}/${N} within ${LIMIT} min, half of them by ${took[N >> 1]} min, false alarms ${wrong}`); if (wrong) process.exitCode = 1;
}
