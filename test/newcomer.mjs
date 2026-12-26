// A van that parks near your usual route on day 6. Does "never seen here before" notice, and how often is that wrong?
import { City, Rider, Hotspot, vanTower } from '../site/lib/sim.js'; import { sightings, judge, cellId } from '../site/lib/engine.js'; import { empty } from '../site/lib/decode.js';
let hit = 0, heard = 0, wrong = 0, honest = 0; const N = +process.argv[2] || 40;
for (let s = 1; s <= N; s++) {
  const city = new City(s * 17), a = city.corner(); let b; do b = city.corner(); while (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) < 12);
  const way = city.route(a, b), trips = []; let van;
  for (let day = 0; day < 6; day++) {
    const rec = empty(), hot = new Hotspot(city, rec, Date.UTC(2026, 11, 1 + day, 8)), car = new Rider(city, 11); [car.x, car.y] = way[0]; car.path = [...way.slice(1), ...way.toReversed().slice(1)];
    if (day === 5) { const m = way[way.length >> 1]; van = vanTower(city, m[0] + 60, m[1] + 40); }
    const pts = [[car.x, car.y], ...car.path], len = pts.slice(1).reduce((t, p, i) => t + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);
    for (let i = 0, n = Math.floor(len / 22); i < n; i++) { car.step(2); hot.tick(car.x, car.y, 2, van); }
    trips.push({ id: 'd' + day, ...sightings(rec) });
  }
  for (const c of judge(trips)) { const flag = c.clues.some(x => x.text.startsWith('It showed up strong')); if (c.id === cellId(van)) { heard++; hit += flag; } else { honest++; wrong += flag; } }
}
console.log(`parked van noticed ${hit}/${heard}   honest towers wrongly called new ${wrong}/${honest}`);
if (hit < heard * 0.9 || wrong > honest * 0.02) process.exit(1);
