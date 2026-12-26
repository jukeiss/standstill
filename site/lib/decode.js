// Reads Rayhunter recordings (zip, qmdl, qmdl.gz, pcapng), GPS logs and GPX tracks.
// Formats follow Rayhunter's own source: github.com/EFForg/rayhunter
// Works the same in a browser and in Node. Nothing here talks to the network.
const text = b => new TextDecoder().decode(b);
const bytes = b => b instanceof Uint8Array ? b : new Uint8Array(b);
const view = new WeakMap(), dv = b => view.get(b) ?? (view.set(b, new DataView(b.buffer, b.byteOffset, b.byteLength)), view.get(b));
async function inflate(buf, kind) { // a recording that's still being written has no proper ending, so keep whatever came out
  const reader = new Blob([buf]).stream().pipeThrough(new DecompressionStream(kind)).getReader(), parts = []; let n = 0;
  try { for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); n += value.length; if (n > 1.5e9) throw new RangeError('too big'); } } catch (e) { if (!n || e instanceof RangeError) throw new Error('This file is damaged.'); }
  const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
}

const EPOCH_1980 = Date.UTC(1980, 0, 6);
export const empty = () => ({ sib1: [], meas: [], ta: [], serving: [], gps: [], warnings: [], stats: { messages: 0, bad: 0, unreadable: 0 } });

/* ---------- tower identity card (LTE SIB1, packed bits) ---------- */
export class Bits {
  constructor(buf) { this.b = buf; this.p = 0; }
  get(n) {
    let v = 0;
    for (let i = 0; i < n; i++, this.p++) {
      if (this.p >> 3 >= this.b.length) throw new RangeError('message too short');
      v = v * 2 + ((this.b[this.p >> 3] >> (7 - (this.p & 7))) & 1);
    }
    return v;
  }
}
export function decodeSib1(buf) {
  const r = new Bits(buf);
  if (r.get(1) !== 0 || r.get(1) !== 1) return null; // some other broadcast
  r.get(3); // optional-field flags we don't need
  const hasCsg = r.get(1);
  const n = r.get(3) + 1;
  if (n > 6) return null;
  const plmns = [];
  let mcc = '';
  for (let i = 0; i < n; i++) {
    if (r.get(1)) mcc = `${r.get(4)}${r.get(4)}${r.get(4)}`;
    const len = r.get(1) + 2;
    let mnc = '';
    for (let j = 0; j < len; j++) mnc += r.get(4);
    r.get(1);
    plmns.push(`${mcc}-${mnc}`);
  }
  const tac = r.get(16), eci = r.get(28), barred = r.get(1) === 0;
  r.get(1);
  const csg = r.get(1) === 1;
  if (hasCsg) r.get(27);
  if (r.get(1)) { r.get(6); r.get(3); } else r.get(6);
  return { plmn: plmns[0], plmns, tac, eci, barred, csg };
}

/* ---------- raw modem log ---------- */
const CRC = new Uint16Array(256).map((_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? (c >> 1) ^ 0x8408 : c >> 1; return c; });
export function crc16(buf, end = buf.length) { let c = 0xffff; for (let i = 0; i < end; i++) c = (c >> 8) ^ CRC[(c ^ buf[i]) & 255]; return c ^ 0xffff; }

const SIB_PDU = v => [2, 3, 4, 6, 7, 8, 0xd, 0x16, 0xe, 0xf, 0x10, 0x14, 0x18, 0x19].includes(v) ? 2 : [9, 0xc].includes(v) ? 9 : [0x13, 0x1a, 0x1b].includes(v) ? 3 : -1;
const u16 = (b, o) => dv(b).getUint16(o, true), u32 = (b, o) => dv(b).getUint32(o, true), be32 = (b, o) => dv(b).getUint32(o), be16 = (b, o) => dv(b).getUint16(o);

export function decodeServing(b) {
  const v = b[0];
  if (v !== 4 && v !== 5) return null;
  const earfcn = v === 4 ? u16(b, 4) : u32(b, 4), pci = u16(b, v === 4 ? 6 : 8) & 511, o = v === 4 ? 8 : 12;
  return { pci, earfcn, rsrp: (u32(b, o) & 4095) / 16 - 180 };
}
export function decodeNeighbours(b) {
  const v = b[0];
  if (v !== 4 && v !== 5) return [];
  const earfcn = v === 4 ? u16(b, 4) : u32(b, 4), n = v === 4 ? u16(b, 6) >> 6 : u32(b, 8) >>> 6, out = [];
  for (let i = 0, o = v === 4 ? 8 : 12; i < n && o + 32 <= b.length; i++, o += 32) {
    const w = u32(b, o);
    out.push({ pci: w & 511, earfcn, rsrp: (w >>> 20) / 16 - 180 });
  }
  return out;
}
export function decodeRach(b) {
  if (b[0] !== 1) return null;
  for (let i = 0, o = 4; i < b[1] && o + 4 <= b.length; i++) {
    const id = b[o], v = b[o + 1], size = u16(b, o + 2);
    if (id === 6) {
      const h = v === 2 ? 4 : [3, 0x31, 0x32].includes(v) ? 6 : 0;
      if (!h) return null;
      const mask = b[o + 4 + h - 1];
      if (!(mask & 2)) return null; // tower never answered
      return u16(b, o + 4 + h + (v === 0x32 ? 7 : 4) + 5) & 2047;
    }
    if (size < 4) return null;
    o += size;
  }
  return null;
}

export async function decodeQmdl(buf, out = empty()) {
  buf = bytes(buf);
  if (buf[0] === 0x1f && buf[1] === 0x8b) buf = await inflate(buf, 'gzip');
  let start = 0;
  while (start < buf.length) {
    const end = buf.indexOf(0x7e, start);
    if (end < 0) break;
    const raw = buf.subarray(start, end); start = end + 1;
    if (raw.length < 3) continue;
    out.stats.messages++;
    let m = raw;
    if (raw.includes(0x7d)) {
      m = new Uint8Array(raw.length); let n = 0;
      for (let i = 0; i < raw.length; i++) m[n++] = raw[i] === 0x7d ? raw[++i] ^ 0x20 : raw[i];
      m = m.subarray(0, n);
    }
    if (m.length < 3 || crc16(m, m.length - 2) !== u16(m, m.length - 2)) { out.stats.bad++; continue; }
    if (m[0] !== 16 || m.length < 18) continue;
    try { logMessage(m.subarray(0, m.length - 2), out); } catch { out.stats.unreadable++; }
  }
  return out;
}
function logMessage(m, out) {
  const type = u16(m, 6), ts = dv(m).getBigUint64(8, true), b = m.subarray(16);
  if (!ts) return;
  const t = EPOCH_1980 + Number(ts >> 16n) * 1.25 + Number(ts & 0xffffn) / 40960;
  if (type === 0xb0c0) {
    const v = b[0], x = v >= 25 ? 2 : 0;
    const pci = u16(b, 4 + x), wide = v >= 8, earfcn = wide ? u32(b, 6 + x) : u16(b, 6);
    const p = 6 + x + (wide ? 4 : 2) + 2, l = p + 1 + (v >= 5 ? 4 : 0);
    out.serving.push({ t, pci, earfcn });
    if (b[p] === SIB_PDU(v)) {
      const s = decodeSib1(b.subarray(l + 2, l + 2 + u16(b, l)));
      if (s) out.sib1.push({ t, pci, earfcn, ...s });
    }
  } else if (type === 0xb17f) { const s = decodeServing(b); if (s) out.meas.push({ t, ...s }); }
  else if (type === 0xb180) for (const s of decodeNeighbours(b)) out.meas.push({ t, ...s });
  else if (type === 0xb062) { const ta = decodeRach(b); if (ta != null) out.ta.push({ t, ta }); }
}

/* ---------- pcapng (no signal strength in these, and no tower number shared with it) ---------- */
export function decodePcapng(buf, out = empty()) {
  buf = bytes(buf); let be = false, o = 0;
  const r16 = p => dv(buf).getUint16(p, !be), r32 = p => dv(buf).getUint32(p, !be);
  while (o + 12 <= buf.length) {
    if (be32(buf, o) === 0x0a0d0d0a) be = be32(buf, o + 8) === 0x1a2b3c4d;
    const type = r32(o), len = r32(o + 4);
    if (len < 12 || o + len > buf.length) break;
    if (type === 6 && len >= 32) {
      const t = (r32(o + 12) * 4294967296 + r32(o + 16)) / 1000, cap = Math.min(r32(o + 20), len - 32), d = buf.subarray(o + 28, o + 28 + cap);
      out.stats.messages++;
      for (let q = o + 28 + ((cap + 3) & ~3); q + 4 <= o + len - 4;) {
        const code = r16(q), l = r16(q + 2);
        if (!code || q + 4 + l > o + len - 4) break;
        if (code === 1) try {
          const g = JSON.parse(text(buf.subarray(q + 4, q + 4 + l)));
          // Rayhunter stamps the nearest fix on every packet; keep each fix once, at its own time
          const gt = g.unix_ts > 0 ? g.unix_ts * 1000 : t, last = out.gps.at(-1);
          if (Number.isFinite(g.lat) && Number.isFinite(g.lon) && (!last || last.t !== gt)) out.gps.push({ t: gt, lat: g.lat, lon: g.lon, acc: 25 });
        } catch { /* somebody else's comment */ }
        q += 4 + ((l + 3) & ~3);
      }
      try { gsmtap(d.subarray(28), t, out); } catch { out.stats.unreadable++; }
    }
    o += len;
  }
  return out;
}
function gsmtap(g, t, out) {
  if (g.length < 16 || g[0] !== 2) return;
  const p = g.subarray(g[1] * 4), arfcn = be16(g, 4) & 0x3fff;
  if (g[2] === 0x0d) {
    out.serving.push({ t, pci: -1, earfcn: arfcn });
    if (g[12] === 5) { const s = decodeSib1(p); if (s) out.sib1.push({ t, pci: -1, earfcn: arfcn, ...s }); }
  } else if (g[2] === 0x0e && p[2] === 2 && p[3] === 1) out.ta.push({ t, ta: ((p[5] & 0x7f) << 4) | (p[6] >> 4) });
}

/* ---------- small text formats ---------- */
export function decodeNdjson(str, out = empty()) {
  for (const line of str.split('\n')) {
    let j; try { j = JSON.parse(line); } catch { continue; }
    if (Number.isFinite(j?.lat) && Number.isFinite(j?.lon)) {
      const s = j.latest_packet_timestamp ?? j.system_time;
      // a position typed into Rayhunter's settings is written once, before any packet, so it has no packet time
      if (s > 0) out.gps.push({ t: s * 1000, lat: j.lat, lon: j.lon, acc: 25, ...(j.latest_packet_timestamp === null && { set: true }) });
    }
    const t = Date.parse(j?.packet_timestamp);
    if (t && Array.isArray(j.events)) for (const e of j.events) {
      if (!e) continue;
      const level = typeof e.event_type === 'string' ? e.event_type : e.event_type?.severity;
      if (level && level !== 'Informational') out.warnings.push({ t, level, message: String(e.message).slice(0, 300) });
    }
  }
  return out;
}
export function decodeGpx(str, out = empty()) {
  for (const m of str.matchAll(/<trkpt\b([^>]*)>([\s\S]*?)<\/trkpt>/g)) {
    const lat = +/\blat=["']([^"']+)/.exec(m[1])?.[1], lon = +/\blon=["']([^"']+)/.exec(m[1])?.[1], t = Date.parse(/<time>([^<]+)/.exec(m[2])?.[1]);
    // the phone's clock and the hotspot's clock can disagree by up to about 20 seconds, so say so
    if (Number.isFinite(lat) && Number.isFinite(lon) && t) out.gps.push({ t, lat, lon, acc: 20, skew: 20 });
  }
  return out;
}

/* ---------- zip, read from its directory at the end ---------- */
export async function unzip(buf) {
  buf = bytes(buf); let e = buf.length - 22;
  while (e >= 0 && u32(buf, e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('This zip is damaged or only half downloaded.');
  const files = []; let o = u32(buf, e + 16);
  for (let i = 0, n = u16(buf, e + 10); i < n && u32(buf, o) === 0x02014b50; i++) {
    const method = u16(buf, o + 10), nl = u16(buf, o + 28); let size = u32(buf, o + 20), full = u32(buf, o + 24), at = u32(buf, o + 42);
    // Rayhunter always writes the big-file kind of zip: these say "all ones" and the real numbers are in an extra field
    for (let x = o + 46 + nl, end = x + u16(buf, o + 30); x + 4 <= end; x += 4 + u16(buf, x + 2)) {
      if (u16(buf, x) !== 1) continue;
      let p = x + 4; const stop = Math.min(end, p + u16(buf, x + 2)), real = v => { if (v !== 0xffffffff || p + 8 > stop) return v; p += 8; return u32(buf, p - 8) + u32(buf, p - 4) * 4294967296; };
      full = real(full); size = real(size); at = real(at); break;
    }
    const name = text(buf.subarray(o + 46, o + 46 + nl)), d = at + 30 + u16(buf, at + 26) + u16(buf, at + 28);
    if (full < 1.5e9 && (method === 0 || method === 8)) {
      const raw = buf.subarray(d, d + size);
      files.push({ name, data: method ? await inflate(raw, 'deflate-raw') : raw });
    }
    o += 46 + nl + u16(buf, o + 30) + u16(buf, o + 32);
  }
  return files;
}

export async function decodeFile(name, buf, out = empty()) {
  buf = bytes(buf);
  const n = name.toLowerCase();
  if (buf.length > 4 && u32(buf, 0) === 0x04034b50) {
    const files = (await unzip(buf)).filter(f => !f.name.startsWith('__MACOSX')), hasQmdl = files.some(f => /\.qmdl(\.gz)?$/i.test(f.name) && f.data.length);
    const hasGps = files.some(f => /-gps\.ndjson$/i.test(f.name));
    for (const f of files) {
      if (hasQmdl && /\.pcapng$/i.test(f.name)) { // same messages twice; only borrow its GPS if there's no log
        if (!hasGps) out.gps.push(...decodePcapng(f.data).gps);
        continue;
      }
      if (/\.(qmdl|qmdl\.gz|pcapng|ndjson|gpx)$/i.test(f.name)) await decodeFile(f.name, f.data, out);
    }
    return out;
  }
  if (/\.qmdl(\.gz)?$/.test(n)) return decodeQmdl(buf, out);
  if (/\.pcapng$/.test(n) || (buf.length > 4 && be32(buf, 0) === 0x0a0d0d0a)) return decodePcapng(buf, out);
  if (/\.ndjson$/.test(n)) return decodeNdjson(text(buf), out);
  if (/\.gpx$/.test(n)) return decodeGpx(text(buf), out);
  throw new Error('That\'s not a Rayhunter file. Choose the zip you downloaded from the hotspot, or a GPX route.');
}
