// Checks our reader against Wireshark (tshark) and against Rayhunter's own published test values.
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { spawnSync } from 'node:child_process';
import * as D from '../site/lib/decode.js'; import * as E from './encode.mjs'; import { rng } from '../site/lib/sim.js';
const hex = s => Buffer.from(s, 'hex');
for (const [h, pci, earfcn, rsrp] of [['040100009C18D60AECC44E00E2244E00FFFCE30FFED80A0047AD56021D310100A2624100', 214, 6300, -101.25], ['05010000160d0000d40e00004bb444005444450039e514133149070048adfe019f310100a23f0000', 212, 3350, -111.3125], ['0501000000190000a90d0000d9944d00d9944d006081d5d55d2568bc48ad3e027f314fe0891900e0', 425, 6400, -102.4375]]) assert.deepEqual(D.decodeServing(hex(h)), { pci, earfcn, rsrp });
assert.deepEqual(D.decodeNeighbours(hex('040100009C1847008348E44DDEA44C00CAB4CC32B6D8420300000000FF773301FF77330122020100')), [{ pci: 131, earfcn: 6300, rsrp: -102.125 }]);
assert.deepEqual(D.decodeNeighbours(hex('05010000160d0000480000006cea413bb4433b00b4f3cc33cf3c130200000000ffefc00fffefc00f45081600')), [{ pci: 108, earfcn: 3350, rsrp: -120.75 }]);
const rachs = ['0101a06906022400010001071BFF98FF000001231A0400181C010007000600465C80BD0648000000', '0101a0690603280001000100010718ffa4ff000001c6610b00b4a2000012000120061f423f8d95075800', '0101739e063134000100010000033f0098ff0000013c6b070058ac010007000000468f47e2d446000000644b0000180001000000d5040000', '01010000063134000100010001070aff98ff0000011c48070018e2000007000000523b7dfd69b6000000f5540000ff0001000000d6040000', '01010000063238000100010000032900a4ffeb000000000195b603000000a0b412000420061f425dc9be41b800885e000017000100000065050000', '010100000632380001000100010713ffa0ffeb0000000001ad5a0500000146b412000420061f425dc9be41b400665300001800010000001a050000'];
assert.deepEqual(rachs.map(h => D.decodeRach(hex(h))), [4, 11, 7, 7, 3, 5]);
const real = await D.decodeQmdl(Buffer.concat([E.hdlc(Buffer.from([16, 0, 38, 0, 38, 0, 192, 176, 26, 165, 245, 135, 118, 35, 2, 1, 20, 14, 48, 0, 160, 0, 2, 8, 0, 0, 217, 15, 5, 0, 0, 0, 0, 7, 0, 64, 1, 238, 173, 213, 77, 208]))]));
assert.equal(real.serving[0].pci, 160); assert.equal(real.serving[0].earfcn, 2050);
console.log('ok  Rayhunter\'s own captured packets read the same');

// 400 random tower broadcasts, decoded by us and by Wireshark
const r = rng(7), pick = n => r() * n | 0, want = [];
for (let i = 0; i < 400; i++) {
  const mcc = () => String(100 + pick(900)), a = mcc();
  want.push({ plmns: Array.from({ length: 1 + pick(6) }, (_, k) => `${k && r() < 0.6 ? a : k ? mcc() : a}-${r() < 0.5 ? String(pick(100)).padStart(2, '0') : String(pick(1000)).padStart(3, '0')}`), tac: pick(65536), eci: pick(2 ** 28), barred: r() < 0.3, csg: r() < 0.3 ? pick(2 ** 27) : null, offset: r() < 0.3 ? pick(8) : null, pmax: r() < 0.5 ? pick(60) - 30 : null, band: 1 + pick(64) });
}
const ip = m => { const g = Buffer.alloc(16); g[0] = 2; g[1] = 4; g[2] = 0x0d; g.writeUInt16BE(5110, 4); g[12] = 5; const u = Buffer.alloc(8), h = Buffer.alloc(20); u.writeUInt16BE(13337, 0); u.writeUInt16BE(4729, 2); u.writeUInt16BE(8 + 16 + m.length, 4); h[0] = 0x45; h.writeUInt16BE(20 + 8 + 16 + m.length, 2); h[8] = 64; h[9] = 17; h.writeUInt32BE(0x7f000001, 12); h.writeUInt32BE(0x7f000001, 16); return Buffer.concat([h, u, g, m]); };
const block = (type, body) => { const p = Buffer.alloc((4 - body.length % 4) % 4), h = Buffer.alloc(8), e = Buffer.alloc(4), L = 12 + body.length + p.length; h.writeUInt32BE(type); h.writeUInt32BE(L, 4); e.writeUInt32BE(L); return Buffer.concat([h, body, p, e]); };
const epb = (us, d, note) => { const h = Buffer.alloc(20); h.writeUInt32BE(Math.floor(us / 2 ** 32), 4); h.writeUInt32BE(us % 2 ** 32, 8); h.writeUInt32BE(d.length, 12); h.writeUInt32BE(d.length, 16); const c = Buffer.from(note), o = Buffer.alloc(4), pad = n => Buffer.alloc((4 - n % 4) % 4); o.writeUInt16BE(1); o.writeUInt16BE(c.length, 2); return block(6, Buffer.concat([h, d, pad(d.length), o, c, pad(c.length), Buffer.alloc(4)])); };
const t0 = 1765000000, file = Buffer.concat([block(0x0a0d0d0a, hex('1a2b3c4d00010000ffffffffffffffff')), block(1, hex('00e400000000ffff')), ...want.map((w, i) => epb((t0 + i) * 1e6, ip(E.encodeSib1(w)), JSON.stringify({ unix_ts: t0 + i, lat: 40.5, lon: -99.25 })))]);
const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'standstill-')), 'a.pcapng'); fs.writeFileSync(tmp, file);
const ours = D.decodePcapng(file);
if (spawnSync('tshark', ['-v']).error) console.log('--  Wireshark isn\'t installed, so that comparison was skipped'); else compare();
function compare() {
assert.equal(ours.sib1.length, 400); assert.equal(ours.gps.length, 400); assert.equal(ours.gps[3].t, (t0 + 3) * 1000);
const F = ['frame.time_epoch', 'lte-rrc.trackingAreaCode', 'lte-rrc.cellIdentity', 'lte-rrc.cellBarred', 'lte-rrc.csg_Indication', 'lte-rrc.MCC_MNC_Digit', '_ws.malformed'];
const shark = execFileSync('tshark', ['-r', tmp, '-T', 'fields', ...F.flatMap(f => ['-e', f])], { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1e8 }).toString().trimEnd().split('\n').map(l => l.split('\t'));
const num = s => /^0x/.test(s) ? parseInt(s, 16) : /^[0-9a-f]{4,8}$/i.test(s) ? parseInt(s, 16) : +s;
ours.sib1.forEach((o, i) => {
  const s = shark[i], w = want[i];
  assert.equal(o.tac, num(s[1]), 'area code ' + i); assert.equal(o.eci, num(s[2]) >>> 4, 'tower number ' + i + ' ' + s[2]); assert.equal(o.barred, s[3] === '0'); assert.equal(o.csg, /^(1|True)$/i.test(s[4]));
  assert.deepEqual(o.plmns, w.plmns); let digits = ''; w.plmns.forEach((p, k) => { const [m, n] = p.split('-'); digits += (k && w.plmns[k - 1].startsWith(m + '-') ? '' : m) + n; }); assert.equal(s[5].replaceAll(',', ''), digits); assert.ok(!s[6], 'Wireshark says malformed ' + i);
});
console.log('ok  400 random tower broadcasts: same answer as Wireshark on every one');
}

// whole-file round trip, compressed and cut off mid-write, with junk mixed in
const rec = { sib1: [{ t: 1765000000000, pci: 160, earfcn: 66886, plmn: '310-260', tac: 11200, eci: 102400001 }], meas: [{ t: 1765000001000, pci: 160, earfcn: 66886, rsrp: -84.5 }], ta: [{ t: 1765000002000, ta: 126 }], serving: [{ t: 1765000001500, pci: 160, earfcn: 66886 }], gps: [{ t: 1765000000000, lat: 40, lon: -100 }] };
const zlib = await import('node:zlib'), q = E.toQmdl(rec), gz = zlib.gzipSync(Buffer.concat([Buffer.from([1, 2, 3, 0x7e, 9, 9, 9, 9, 0x7e]), q]));
for (const b of [gz, gz.subarray(0, gz.length - 6)]) { const o = await D.decodeFile('x.qmdl.gz', b); assert.equal(o.sib1[0].eci, 102400001); assert.equal(o.meas[0].rsrp, -84.5); assert.equal(o.ta[0].ta, 126); assert.ok(Math.abs(o.ta[0].t - 1765000002000) < 2); assert.equal(o.stats.bad, 2); }
const z = await D.decodeFile('r.zip', E.zip([['1.qmdl', q], ['1.ndjson', Buffer.from('{"rayhunter":{}}\n{"packet_timestamp":"2025-12-06T05:46:41Z","skipped_message_reason":null,"events":[null,{"event_type":"High","message":"Test"}]}\n')], ['1-gps.ndjson', E.toGpsLog(rec)], ['1.pcapng', file]]));
assert.equal(z.sib1.length, 1); assert.equal(z.gps.length, 1); assert.equal(z.warnings[0].level, 'High');
const like = [['1.qmdl', q], ['1.ndjson', Buffer.from('{}\n')], ['1-gps.ndjson', E.toGpsLog(rec)], ['1.pcapng', file]], made = E.zip(like, true), opened = await D.unzip(made); assert.deepEqual(opened.map(f => [f.name, Buffer.from(f.data)]), like);
const r0 = await D.decodeFile('r.zip', made); assert.equal(r0.sib1.length, 1); assert.equal(r0.gps.length, 1); console.log('ok  a zip laid out like the ones Rayhunter really makes');
for (let i = 0; i < 3000; i++) { const b = Buffer.from(gz); const u = Buffer.from(q); u[pick(u.length)] ^= 1 << pick(8); await D.decodeQmdl(u); const p = Buffer.from(file.subarray(0, 900)); p[pick(900)] = pick(256); D.decodePcapng(p); }
console.log('ok  zips, half-written files and 6,000 damaged files all handled');
