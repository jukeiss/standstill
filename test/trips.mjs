// Saved trips and routes, judged together the way the Trips page does it.
import assert from 'node:assert/strict'; import { City, Rider, Hotspot, vanTower } from '../site/lib/sim.js'; import { empty, decodeNdjson } from '../site/lib/decode.js'; import { sightings, cellId } from '../site/lib/engine.js'; import { answer, slim } from '../site/lib/trips.js';
const N = +process.argv[2] || 20, route = (id, gps) => ({ id, name: id, track: true, rec: { ...empty(), gps: gps.map(g => ({ ...g, skew: 20 })) } }), file = (id, rec, gps = []) => ({ id, name: id, rec: slim({ ...rec, gps }) });
const accused = (a, van) => a.cells.filter(c => ['moving', 'relocated'].includes(c.level) && c.id !== van).length;
let caught = 0, pieces = 0, wrong = 0;
for (let s = 1; s <= N; s++) for (const followed of [true, false]) {
  const city = new City(s), me = new Rider(city, 11), friend = new Rider(city, 11), a = empty(), b = empty(), mine = new Hotspot(city, a), theirs = new Hotspot(city, b), van = followed ? vanTower(city, 0, 0) : null, trail = [];
  for (let i = 0; i < 900; i++) { me.step(2); friend.step(2); trail.push([me.x, me.y]); if (van) [van.x, van.y] = trail[Math.max(0, i - 20)]; mine.tick(me.x, me.y, 2, van); theirs.tick(friend.x, friend.y, 2, van); }
  const id = van && cellId(van), hit = r => r.cells.some(c => c.id === id && c.level === 'moving'), half = a.gps.length >> 1;
  const both = answer([route('friend', b.gps), route('me', a.gps), file('x', a)]), split = answer([route('one', a.gps.slice(0, half)), route('two', a.gps.slice(half + 3)), file('x', a)]), one = answer([file('y', b, b.gps), file('x', a, a.gps.slice(0, 1))]);
  if (van) { caught += hit(both); pieces += hit(split); } wrong += accused(both, id) + accused(split, id) + accused(one, id);
}
console.log(`van caught with a friend's route saved too ${caught}/${N}, with a route in two pieces ${pieces}/${N}, honest towers accused ${wrong}`);
assert.equal(wrong, 0); assert.ok(caught >= N * 0.95 && pieces >= N * 0.95);
const c = new City(3), r = empty(), hot = new Hotspot(c, r, Date.UTC(2026, 11, 1, 15)); for (let i = 0; i < 300; i++) hot.tick(900, 900, 2, null);
const typed = decodeNdjson(JSON.stringify({ latest_packet_timestamp: null, system_time: 1764600000, lat: 40, lon: -100 }));
assert.ok(sightings({ ...r, gps: typed.gps }).list.every(s => s.lat === 40)); console.log('ok  a hotspot set to one fixed place still works');
