// The game's rules, with no drawing in here. You're the van. Three blue cars carry hotspots and share what they hear.
import { City, Rider, Hotspot, vanTower, rng } from '../lib/sim.js';
import { sightings, judge, cellId } from '../lib/engine.js';
export const FAST = 8, RANGE = 380;
const DIR = { up: [0, 1], down: [0, -1], left: [-1, 0], right: [1, 0] };
const blank = () => ({ sib1: [], meas: [], ta: [], serving: [], gps: [], warnings: [] });
export class Game {
  constructor(seed = 3) { this.seed = seed; this.demo = true; this.held = []; this.fresh(); }
  fresh() {
    const c = this.city = new City(this.seed++ * 7, { w: 3600, h: 2600, towers: 8 }), r = rng(this.seed);
    this.rigs = Array.from({ length: 3 }, () => { const rec = blank(); return { rec, car: new Rider(c, 11), hot: new Hotspot(c, rec, Date.UTC(2026, 11, 1, 15)), face: [1, 0] }; });
    const i = c.xs.length >> 1, j = c.ys.length >> 1; this.x = c.xs[i]; this.y = c.ys[j]; this.face = [1, 0]; this.van = vanTower(c, this.x, this.y); this.live = true;
    this.auto = new Rider(c, 12); Object.assign(this.auto, { x: this.x, y: this.y, at: [i, j] });
    this.people = Array.from({ length: 170 }, () => { const w = new Rider(c, 1.3), side = r() < 0.5 ? 24 : -24; return Object.assign(w, { side, got: false }); });
    Object.assign(this, { clock: 0, debt: 0, checked: 0, grabbed: 0, heat: 0, over: null, rest: 0, moved: 0, held: [] });
  }
  play() { this.demo = false; this.fresh(); }
  watch() { this.demo = true; this.fresh(); }
  press(k) { if (!this.held.includes(k)) this.held.push(k); }
  release(k) { this.held = this.held.filter(x => x !== k); }
  steer(dist) { // you're always on a street: line up with the nearest one, then drive along it
    const k = this.held.at(-1); if (!k) return; const c = this.city, d = DIR[k], across = d[0] ? 'y' : 'x', along = d[0] ? 'x' : 'y', lines = d[0] ? c.ys : c.xs, end = d[0] ? c.w : c.h;
    // between two corners, aim for the one ahead of you, so a turn never sends you backwards
    const ahead = this.face[d[0] ? 1 : 0], here = this[across]; let near = lines.reduce((a, b) => (Math.abs(b - here) < Math.abs(a - here) ? b : a));
    if (ahead && Math.abs(near - here) > 40) near = lines.filter(v => (v - here) * ahead > 0).sort((a, b) => Math.abs(a - here) - Math.abs(b - here))[0] ?? near;
    const off = near - here;
    if (Math.abs(off) > 0.5) { const m = Math.min(Math.abs(off), dist); this[across] += Math.sign(off) * m; this.face = d[0] ? [0, Math.sign(off)] : [Math.sign(off), 0]; dist -= m; }
    if (dist > 0 && Math.abs(near - this[across]) <= 0.5) { this[across] = near; const was = this[along]; this[along] = Math.max(0, Math.min(end, was + (d[0] || d[1]) * dist)); this.face = d; }
  }
  step(real) {
    if (this.over) { this.rest += real; if (this.demo && this.rest > 7) this.fresh(); return; }
    const dt = Math.max(0, Math.min(0.1, real)) * FAST, x = this.x, y = this.y; this.clock += dt;
    if (this.demo) { this.auto.step(dt); this.x = this.auto.x; this.y = this.auto.y; const dx = this.x - x, dy = this.y - y; if (dx || dy) this.face = Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)]; } else this.steer(17 * dt);
    this.moved += Math.hypot(this.x - x, this.y - y); this.van.x = this.x; this.van.y = this.y;
    for (const r of this.rigs) { r.car.step(dt); const n = r.car.path[0]; if (n) r.face = Math.abs(n[0] - r.car.x) > Math.abs(n[1] - r.car.y) ? [Math.sign(n[0] - r.car.x), 0] : [0, Math.sign(n[1] - r.car.y)]; }
    for (const p of this.people) { p.step(dt); if (this.live && !p.got && Math.hypot(p.x - this.x, p.y - this.y) < RANGE) { p.got = true; this.grabbed++; } }
    this.debt += dt; while (this.debt >= 2) { this.debt -= 2; for (const r of this.rigs) r.hot.tick(r.car.x, r.car.y, 2, this.live ? this.van : null); }
    if (this.clock - this.checked > 14) this.check();
  }
  check() {
    this.checked = this.clock; const v = judge(this.rigs.map((r, i) => ({ id: 'r' + i, ...sightings(r.rec) }))).find(c => c.id === cellId(this.van));
    if (!v) return; if (v.level === 'moving') { this.over = v; this.heat = 1; this.held = []; } else if (Number.isFinite(v.gap)) this.heat = Math.max(this.heat, Math.min(0.97, (v.gap + 900) / 1150));
  }
}
