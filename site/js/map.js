// The map: your path, circles each tower must have been inside, and where fixed towers probably are.
const N = Math.PI, world = (lat, lon) => [(lon + 180) / 360, (1 - Math.log(Math.tan(lat * N / 180) + 1 / Math.cos(lat * N / 180)) / N) / 2], back = y => Math.atan(Math.sinh(N * (1 - 2 * y))) * 180 / N;
export const COLORS = { moving: '#ff5233', relocated: '#f0b04a', odd: '#f0b04a', still: '#8fc79f', unsure: '#8d8072' };
export class TripMap {
  constructor(cv, pick) {
    Object.assign(this, { cv, pick, x: 0.5, y: 0.4, z: 2, on: false, streets: false, tiles: new Map(), data: { cells: [], trips: [] }, chosen: null, pad: [0, 0, 0] }); const p = new Map(); let moved = 0;
    cv.addEventListener('pointerdown', e => { if (!this.on) return; cv.setPointerCapture(e.pointerId); p.set(e.pointerId, [e.offsetX, e.offsetY]); moved = 0; });
    cv.addEventListener('pointermove', e => { const o = p.get(e.pointerId); if (!o || !this.on) return; const n = [e.offsetX, e.offsetY], other = [...p].find(([k]) => k !== e.pointerId)?.[1]; if (other) this.zoom(Math.log2(Math.hypot(n[0] - other[0], n[1] - other[1]) / Math.max(1, Math.hypot(o[0] - other[0], o[1] - other[1]))), (n[0] + other[0]) / 2, (n[1] + other[1]) / 2); else { this.x -= (n[0] - o[0]) / this.size; this.y -= (n[1] - o[1]) / this.size; } moved += Math.abs(n[0] - o[0]) + Math.abs(n[1] - o[1]); p.set(e.pointerId, n); this.draw(); });
    const up = e => { if (p.delete(e.pointerId) && this.on && moved < 5 && e.type === 'pointerup') this.tap(e.offsetX, e.offsetY); }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', e => { if (!this.on) return; e.preventDefault(); this.zoom(-e.deltaY * (e.ctrlKey ? 0.012 : 0.003), e.offsetX, e.offsetY); }, { passive: false });
    cv.addEventListener('keydown', e => { if (!this.on) return; const d = { ArrowLeft: [-60, 0], ArrowRight: [60, 0], ArrowUp: [0, -60], ArrowDown: [0, 60] }[e.key]; if (d) { this.x += d[0] / this.size; this.y += d[1] / this.size; } else if (e.key === '+' || e.key === '=') this.zoom(0.5, cv.clientWidth / 2, cv.clientHeight / 2); else if (e.key === '-') this.zoom(-0.5, cv.clientWidth / 2, cv.clientHeight / 2); else return; e.preventDefault(); this.draw(); });
    new ResizeObserver(() => this.draw()).observe(cv);
  }
  get size() { return 256 * 2 ** this.z; }
  zoom(d, px, py) { const w = this.cv.clientWidth, h = this.cv.clientHeight, wx = this.x + (px - w / 2) / this.size, wy = this.y + (py - h / 2) / this.size; this.z = Math.max(2, Math.min(18, this.z + d)); this.x = wx - (px - w / 2) / this.size; this.y = wy - (py - h / 2) / this.size; this.draw(); }
  at(lat, lon) { const [x, y] = world(lat, lon); return [(x - this.x) * this.size + this.cv.clientWidth / 2, (y - this.y) * this.size + this.cv.clientHeight / 2]; }
  mpp() { return 40075016 * Math.cos(back(this.y) * N / 180) / this.size; }
  fit(points) {
    const w = points.map(p => world(...p)); if (!w.length) return; let a = 1, b = 0, c = 1, d = 0; for (const [x, y] of w) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); }
    this.x = (a + b) / 2; this.y = (c + d) / 2; this.z = Math.min(16, Math.log2(Math.max(4e-3, Math.min((this.cv.clientWidth - this.pad[0] - 60) / Math.max(b - a, 1e-7), (this.cv.clientHeight - this.pad[1] - this.pad[2] - 60) / Math.max(d - c, 1e-7)) / 256))); this.x -= this.pad[0] / 2 / this.size; this.y += (this.pad[1] - this.pad[2]) / 2 / this.size; this.draw();
  }
  fitAll() { this.fit(this.data.trips.flatMap(t => t.path)); }
  tap(px, py) { let best = null, bd = 18; for (const c of this.data.cells) { const s = c.pair?.[1] ?? (c.level !== 'unsure' && c.spot); if (!s) continue; const [x, y] = this.at(s.lat, s.lon), d = Math.hypot(x - px, y - py); if (d < bd) { bd = d; best = c.id; } } if (best) this.pick(best); }
  draw() { if (this.on && !this.due) this.due = requestAnimationFrame(() => { this.due = 0; if (this.on) this.paint(); }); }
  paint() {
    const { cv } = this, k = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight; if (cv.width !== Math.round(w * k) || cv.height !== Math.round(h * k)) { cv.width = Math.round(w * k); cv.height = Math.round(h * k); }
    const g = cv.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0); g.fillStyle = '#17120e'; g.fillRect(0, 0, w, h); const mpp = this.mpp();
    if (this.streets) this.paintTiles(g, w, h); else if (this.data.trips.length) { const m = [100, 200, 500, 1000, 2000, 5000, 1e4, 5e4, 2e5].find(m => m / mpp > 70) ?? 1e6, s = m / mpp, [ox, oy] = this.at(0, 0); g.strokeStyle = '#251d16'; g.lineWidth = 1; g.beginPath(); for (let x = ((ox % s) + s) % s; x < w; x += s) { g.moveTo(x, 0); g.lineTo(x, h); } for (let y = ((oy % s) + s) % s; y < h; y += s) { g.moveTo(0, y); g.lineTo(w, y); } g.stroke(); }
    g.lineJoin = g.lineCap = 'round';
    for (const t of this.data.trips) { if (!t.path.length) continue; const trace = () => { g.beginPath(); t.path.forEach((p, i) => { const [x, y] = this.at(...p); i ? g.lineTo(x, y) : g.moveTo(x, y); }); }; trace(); g.strokeStyle = '#17120e'; g.lineWidth = 8; g.stroke(); trace(); g.strokeStyle = '#5b97f5'; g.lineWidth = 3.5; g.stroke(); }
    const sel = this.data.cells.find(c => c.id === this.chosen), dot = (lat, lon, c, r = 7) => { const [x, y] = this.at(lat, lon); g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = c; g.fill(); g.lineWidth = 2.5; g.strokeStyle = '#17120e'; g.stroke(); return [x, y]; };
    const ring = (s, c, a) => { const [x, y] = this.at(s.lat, s.lon); g.beginPath(); g.arc(x, y, s.r / mpp, 0, 7); g.globalAlpha = a; g.fillStyle = c; g.fill(); g.globalAlpha = Math.min(1, a * 5); g.strokeStyle = c; g.lineWidth = 1.5; g.stroke(); g.globalAlpha = 1; };
    for (const c of this.data.cells) if (c !== sel && c.level !== 'unsure' && c.level !== 'moving' && c.spot) { g.globalAlpha = sel ? 0.35 : 1; dot(c.spot.lat, c.spot.lon, COLORS[c.level], 5.5); g.globalAlpha = 1; }
    for (const c of this.data.cells) if (c.pair && (c === sel || (!sel && c.level === 'moving'))) this.paintPair(g, c, ring, dot);
    if (sel && !sel.pair) { for (const s of sel.seen.filter(s => s.by === 'timing')) ring(s, COLORS[sel.level], 0.05); if (sel.spot && sel.level !== 'unsure') dot(sel.spot.lat, sel.spot.lon, COLORS[sel.level], 8); else for (const s of sel.seen) dot(s.lat, s.lon, COLORS[sel.level], 4); }
    if (this.data.trips.some(t => t.path.length)) { const m = [50, 100, 200, 500, 1000, 2000, 5000, 1e4, 5e4, 2e5, 1e6].find(m => m / mpp > 60) ?? 1e6, x = w - 20 - m / mpp; g.fillStyle = '#e9dcc6'; g.font = '12px Archivo,sans-serif'; g.textAlign = 'right'; g.fillText(m < 1000 ? m + ' m' : m / 1000 + ' km', w - 20, h - 26); g.fillRect(x, h - 20, m / mpp, 2); }
  }
  paintPair(g, c, ring, dot) {
    const col = COLORS[c.level]; const some = c.seen.filter(s => s.by === 'timing'), skip = Math.ceil(some.length / 9); for (let i = 0; i < some.length; i += skip) ring(some[i], col, 0.018); for (const s of c.pair) ring(s, col, 0.2);
    const [a, b] = c.pair.map(s => dot(s.lat, s.lon, col)), d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d > 40) { const u = [(b[0] - a[0]) / d, (b[1] - a[1]) / d], e = [b[0] - u[0] * 12, b[1] - u[1] * 12]; g.setLineDash([7, 6]); g.strokeStyle = col; g.lineWidth = 2.5; g.beginPath(); g.moveTo(a[0] + u[0] * 11, a[1] + u[1] * 11); g.lineTo(...e); g.stroke(); g.setLineDash([]); g.beginPath(); g.moveTo(...e); g.lineTo(e[0] - u[0] * 11 - u[1] * 6, e[1] - u[1] * 11 + u[0] * 6); g.lineTo(e[0] - u[0] * 11 + u[1] * 6, e[1] - u[1] * 11 - u[0] * 6); g.fillStyle = col; g.fill(); }
    c.pair.forEach((s, i) => { const [x, y] = [a, b][i], text = new Date(s.t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); g.font = '600 13px Archivo,sans-serif'; g.textAlign = 'left'; const tw = g.measureText(text).width; g.fillStyle = '#17120e'; g.beginPath(); g.roundRect(x + 12, y - 25, tw + 14, 22, 6); g.fill(); g.fillStyle = col; g.fillText(text, x + 19, y - 9); });
  }
  paintTiles(g, w, h) {
    const z = Math.max(0, Math.min(18, Math.round(this.z))), n = 2 ** z, s = this.size / n, x0 = this.x * n - w / 2 / s, y0 = this.y * n - h / 2 / s;
    for (let i = Math.floor(x0); i < x0 + w / s; i++) for (let j = Math.max(0, Math.floor(y0)); j < Math.min(n, y0 + h / s); j++) { const id = `${z}/${((i % n) + n) % n}/${j}`; let t = this.tiles.get(id); if (!t) { if (this.tiles.size > 300) this.tiles.delete(this.tiles.keys().next().value); t = new Image(); t.onload = () => this.draw(); t.src = `https://tile.openstreetmap.org/${id}.png`; this.tiles.set(id, t); } if (t.complete && t.naturalWidth) g.drawImage(t, (i - x0) * s, (j - y0) * s, s + 0.6, s + 0.6); }
    g.fillStyle = 'rgba(18,13,9,.62)'; g.fillRect(0, 0, w, h);
  }
}
