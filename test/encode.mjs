// Writes recordings in Rayhunter's format. Only used by the tests and the sample trip.
import { crc16 } from '../site/lib/decode.js';
export class BitWriter { constructor() { this.a = []; } put(v, n) { for (let i = n - 1; i >= 0; i--) this.a.push(Math.floor(v / 2 ** i) % 2); return this; } bytes() { const b = Buffer.alloc(Math.ceil(this.a.length / 8)); this.a.forEach((x, i) => { if (x) b[i >> 3] |= 128 >> (i & 7); }); return b; } }
export function encodeSib1({ plmns, tac, eci, barred = false, csg = null, offset = null, pmax = null, band = 2 }) {
  const w = new BitWriter().put(0, 1).put(1, 1).put(pmax != null ? 1 : 0, 1).put(0, 2).put(csg != null ? 1 : 0, 1).put(plmns.length - 1, 3);
  plmns.forEach((p, i) => { const [mcc, mnc] = p.split('-'), own = i === 0 || mcc !== plmns[i - 1].split('-')[0]; w.put(own ? 1 : 0, 1); if (own) for (const d of mcc) w.put(+d, 4); w.put(mnc.length - 2, 1); for (const d of mnc) w.put(+d, 4); w.put(1, 1); });
  w.put(tac, 16).put(eci, 28).put(barred ? 0 : 1, 1).put(0, 1).put(csg != null ? 1 : 0, 1); if (csg != null) w.put(csg, 27);
  w.put(offset != null ? 1 : 0, 1).put(10, 6); if (offset != null) w.put(offset, 3);
  if (pmax != null) w.put(pmax + 30, 6);
  w.put(band - 1, 6).put(0, 5).put(1, 3).put(0, 5); // one scheduling entry, no extra blocks
  w.put(4, 3).put(7, 5);
  return w.bytes();
}
export function hdlc(m) { const c = Buffer.alloc(2); c.writeUInt16LE(crc16(m)); const o = []; for (const b of Buffer.concat([m, c])) b === 0x7e || b === 0x7d ? o.push(0x7d, b ^ 0x20) : o.push(b); o.push(0x7e); return Buffer.from(o); }
export function log(type, t, body) { const h = Buffer.alloc(16), d = t - Date.UTC(1980, 0, 6), up = Math.floor(d / 1.25); h[0] = 16; h.writeUInt16LE(body.length + 12, 2); h.writeUInt16LE(body.length + 12, 4); h.writeUInt16LE(type, 6); h.writeBigUInt64LE((BigInt(up) << 16n) | BigInt(Math.floor((d - up * 1.25) * 40960)), 8); return hdlc(Buffer.concat([h, body])); }
export function rrc(t, pci, earfcn, pdu, msg, v = 20) { const x = v >= 25 ? 2 : 0, wide = v >= 8, b = Buffer.alloc(6 + x + (wide ? 4 : 2) + 3 + (v >= 5 ? 4 : 0) + 2); b[0] = v; b.writeUInt16LE(pci, 4 + x); wide ? b.writeUInt32LE(earfcn, 6 + x) : b.writeUInt16LE(earfcn, 6); b[6 + x + (wide ? 4 : 2) + 2] = pdu; b.writeUInt16LE(msg.length, b.length - 2); return log(0xb0c0, t, Buffer.concat([b, msg])); }
export function meas(t, pci, earfcn, rsrp) { const b = Buffer.alloc(36); b[0] = 5; b[1] = 1; b.writeUInt32LE(earfcn, 4); b.writeUInt16LE(pci, 8); b.writeUInt32LE(Math.round((rsrp + 180) * 16), 12); b.writeUInt32LE(Math.round((rsrp + 180) * 16), 16); return log(0xb17f, t, b); }
export function rach(t, ta) { const b = Buffer.from('0101a06906022400010001071BFF98FF000001231A0400181C010007000600465C80BD0648000000', 'hex'); b.writeUInt16LE(ta, 21); return log(0xb062, t, b); }
export function toQmdl(rec) {
  const m = [...rec.sib1.map(s => [s.t, rrc(s.t, s.pci, s.earfcn, 2, encodeSib1({ plmns: [s.plmn], tac: s.tac, eci: s.eci }))]), ...rec.meas.map(s => [s.t, meas(s.t, s.pci, s.earfcn, s.rsrp)]), ...rec.ta.map(s => [s.t, rach(s.t, s.ta)]), ...rec.serving.map(s => [s.t, rrc(s.t, s.pci, s.earfcn, 6, Buffer.from('4001eeadd54dd0', 'hex'))])];
  return Buffer.concat(m.sort((a, b) => a[0] - b[0]).map(x => x[1]));
}
export const toGpsLog = rec => Buffer.from(rec.gps.map(g => JSON.stringify({ latest_packet_timestamp: Math.round(g.t / 1000), system_time: Math.round(g.t / 1000), lat: g.lat, lon: g.lon })).join('\n') + '\n');
// `big` lays the zip out the way Rayhunter's own zip library streams it: all-ones sizes, with the real ones in a ZIP64 extra field.
export function zip(files, big = false) {
  const parts = [], dir = []; let at = 0; const ONES = 0xffffffff, u64 = (...v) => { const b = Buffer.alloc(4 + v.length * 8); b.writeUInt16LE(1); b.writeUInt16LE(v.length * 8, 2); v.forEach((x, i) => b.writeBigUInt64LE(BigInt(x), 4 + i * 8)); return b; };
  const table = Array.from({ length: 256 }, (_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; return c >>> 0; });
  for (const [name, data] of files) {
    let c = 0xffffffff; for (const b of data) c = table[(c ^ b) & 255] ^ (c >>> 8); c = ~c >>> 0;
    const n = Buffer.from(name), h = Buffer.alloc(30), e = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50); h.writeUInt16LE(20, 4); h.writeUInt32LE(c, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    e.writeUInt32LE(0x02014b50); e.writeUInt16LE(20, 6); e.writeUInt32LE(c, 16); e.writeUInt32LE(data.length, 20); e.writeUInt32LE(data.length, 24); e.writeUInt16LE(n.length, 28); e.writeUInt32LE(at, 42);
    if (big) {
      const near = u64(0, 0), far = u64(data.length, data.length, at), tail = Buffer.alloc(16); tail.writeUInt32LE(0x08074b50); tail.writeUInt32LE(c, 4); tail.writeUInt32LE(ONES, 8); tail.writeUInt32LE(ONES, 12);
      h.writeUInt16LE(8, 6); h.writeUInt32LE(0, 14); h.writeUInt32LE(ONES, 18); h.writeUInt32LE(ONES, 22); h.writeUInt16LE(near.length, 28);
      e.writeUInt16LE(8, 8); e.writeUInt32LE(ONES, 20); e.writeUInt32LE(ONES, 24); e.writeUInt16LE(far.length, 30); e.writeUInt32LE(ONES, 42);
      parts.push(h, n, near, data, tail); dir.push(e, n, far); at += 30 + n.length + near.length + data.length + tail.length; continue;
    }
    parts.push(h, n, data); dir.push(e, n); at += 30 + n.length + data.length;
  }
  const d = Buffer.concat(dir), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(d.length, 12); end.writeUInt32LE(at, 16);
  const mark = Buffer.alloc(big ? 76 : 0); if (big) { mark.writeUInt32LE(0x06064b50); mark.writeBigUInt64LE(44n, 4); mark.writeUInt16LE(45, 12); mark.writeUInt16LE(46, 14); [files.length, files.length, d.length, at].forEach((v, i) => mark.writeBigUInt64LE(BigInt(v), 24 + i * 8)); mark.writeUInt32LE(0x07064b50, 56); mark.writeBigUInt64LE(BigInt(at + d.length), 64); mark.writeUInt32LE(1, 72); }
  return Buffer.concat([...parts, d, mark, end]);
}
