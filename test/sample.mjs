// A made-up trip with a van in it, written to a real Rayhunter-style zip and read back like any other recording.
import { City, Rider, Hotspot, vanTower } from '../site/lib/sim.js'; import { empty } from '../site/lib/decode.js'; import { toQmdl, toGpsLog, zip } from './encode.mjs';
export function sampleZip(seed = 26, t0 = Date.UTC(2026, 11, 1, 15), minutes = 30) {
  const city = new City(seed), rec = empty(), car = new Rider(city, 11), hot = new Hotspot(city, rec, t0), van = vanTower(city, 0, 0), trail = [];
  for (let i = 0; i < minutes * 30; i++) { car.step(2); trail.push([car.x, car.y]); [van.x, van.y] = trail[Math.max(0, i - 20)]; hot.tick(car.x, car.y, 2, i > 240 ? van : null); }
  return zip([['1.qmdl', toQmdl(rec)], ['1-gps.ndjson', toGpsLog(rec)]]);
}

if (process.argv[2] && process.argv[1]?.endsWith('sample.mjs')) (await import('node:fs')).writeFileSync(process.argv[2], sampleZip());
