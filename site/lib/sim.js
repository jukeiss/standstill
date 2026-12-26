// A made-up city with honest towers, a commuter carrying the hotspot, and a van. Used by the practice drive and the tests.
import { flat, STEP } from './engine.js';
export const rng = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const HOME = [40, -100]; // an empty field in Nebraska, on purpose
export const grid = flat(...HOME);

export class City {
  constructor(seed = 1, { w = 5200, h = 3800, towers = 14, noise = 1 } = {}) {
    const r = this.r = rng(seed); this.w = w; this.h = h; this.noise = noise;
    const lines = (len, gap) => { const a = [0]; while (a.at(-1) < len - gap) a.push(a.at(-1) + gap * (0.75 + r() * 0.5)); a[a.length - 1] = len; return a; };
    this.xs = lines(w, 330); this.ys = lines(h, 270);
    this.towers = [];
    for (let tries = 0; this.towers.length < towers && tries < 4000; tries++) {
      const x = -200 + r() * (w + 400), y = -200 + r() * (h + 400);
      if (this.towers.some(t => Math.hypot(t.x - x, t.y - y) < 780)) continue;
      this.towers.push(this.make(x, y, 30 + r() * 8));
    }
  }
  make(x, y, power) { const r = this.r; return { x, y, power, plmn: '310-260', tac: 11200 + (r() * 3 | 0), eci: (400000 + (r() * 60000 | 0)) * 256 + (r() * 3 | 0) + 1, pci: r() * 504 | 0, earfcn: [5110, 1950, 66886][r() * 3 | 0] }; }
  gauss() { return Math.sqrt(-2 * Math.log(1 - this.r())) * Math.cos(6.2832 * this.r()); }
  corner() { return [this.r() * this.xs.length | 0, this.r() * this.ys.length | 0]; }
  // streets only: along one axis, then the other, mixed up a bit
  route(a, b) { const p = [[...a]], c = [...a]; while (c[0] !== b[0] || c[1] !== b[1]) { const goX = c[0] !== b[0] && (c[1] === b[1] || this.r() < 0.5); c[goX ? 0 : 1] += Math.sign(b[goX ? 0 : 1] - c[goX ? 0 : 1]); p.push([...c]); } return p.map(([i, j]) => [this.xs[i], this.ys[j]]); }
}

export class Rider { // anything that follows streets
  constructor(city, speed = 11) { this.city = city; this.speed = speed; this.at = city.corner(); [this.x, this.y] = [city.xs[this.at[0]], city.ys[this.at[1]]]; this.path = []; }
  step(dt) {
    let left = this.speed * dt;
    while (left > 0) {
      if (!this.path.length) { let to; do to = this.city.corner(); while (Math.abs(to[0] - this.at[0]) + Math.abs(to[1] - this.at[1]) < 8); this.path = this.city.route(this.at, to).slice(1); this.at = to; }
      const [x, y] = this.path[0], d = Math.hypot(x - this.x, y - this.y);
      if (d <= left) { this.x = x; this.y = y; left -= d; this.path.shift(); } else { this.x += (x - this.x) / d * left; this.y += (y - this.y) / d * left; left = 0; }
    }
  }
}

export class Hotspot { // what a Rayhunter box would log
  constructor(city, rec, t0 = Date.UTC(2026, 11, 1, 8)) { Object.assign(this, { city, rec, t: t0, on: null, nextId: 0, nextTalk: 0, nextFix: 0 }); }
  loss(d) { return 128.1 + 37.6 * Math.log10(Math.max(d, 35) / 1000); }
  tick(x, y, dt, van) {
    const { city, rec } = this; this.t += dt * 1000; const t = this.t;
    if (t >= this.nextFix) { const [lat, lon] = grid.from(x + city.gauss() * 6 * city.noise, y + city.gauss() * 6 * city.noise); rec.gps.push({ t, lat, lon, acc: 25 }); this.nextFix = t + 5000; }
    const all = van ? [...city.towers, van] : city.towers; let best = null, bv = -Infinity;
    for (const c of all) {
      c.shade = (c.shade ?? city.gauss() * 6) * 0.93 + city.gauss() * 6 * 0.367; c.far = Math.hypot(c.x - x, c.y - y);
      c.rsrp = c.power - this.loss(c.far) + c.shade;
      const v = c.rsrp + (c === van ? van.pull : 0) + (c === this.on ? 4 : 0); if (v > bv) { bv = v; best = c; }
    }
    if (best.rsrp < -122) { this.on = null; return; }
    const swapped = best !== this.on; this.on = best; const { pci, earfcn, plmn, tac, eci } = best;
    if (swapped || t >= this.nextId) { rec.sib1.push({ t, pci, earfcn, plmn, plmns: [plmn], tac, eci }); rec.serving.push({ t, pci, earfcn }); this.nextId = t + 20000; }
    rec.meas.push({ t: t + 20, pci, earfcn, rsrp: Math.max(-140, best.rsrp + city.gauss() * 1.5) });
    if (swapped || t >= this.nextTalk) { const path = best.far - 60 * Math.log(1 - city.r()) * city.noise; rec.serving.push({ t: t + 40, pci, earfcn }); rec.ta.push({ t: t + 60, ta: Math.floor(path / STEP) }); this.nextTalk = t + 15000 + city.r() * 20000; }
  }
}
export function vanTower(city, x, y) { return { ...city.make(x, y, 12), pull: 25 }; }
