import { decodeFile } from '../lib/decode.js'; import { slim, answer } from '../lib/trips.js'; import { all, put, drop } from './store.js';
const jobs = {
  async add({ name, buf, sample }) {
    const rec = slim(await decodeFile(name, buf)), track = !rec.sib1.length && !rec.meas.length && rec.gps.length > 0;
    if (!rec.sib1.length && !track) throw new Error(rec.stats.messages ? 'The hotspot hadn\'t heard any towers yet. Leave it on for longer, then try again.' : 'That\'s not a Rayhunter file. Look for a .zip you downloaded from the hotspot.');
    let from = Infinity; for (const l of [rec.sib1, rec.gps]) for (const s of l) if (s.t < from) from = s.t;
    const when = new Date(from).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); // the same file twice replaces itself, never counts double
    await put({ id: sample ? 'sample' : `${track ? 'track' : 'trip'}-${from}`, name: sample ? 'Sample trip (made up)' : (track ? 'Route, ' : 'Trip, ') + when, added: Date.now(), track, sample: !!sample, rec }); if (!sample && !track) await drop('sample'); // a made-up van must never be judged with real trips
    return { track };
  },
  async look() { return answer(await all()); },
};
onmessage = async e => { const { n, job, data } = e.data; try { postMessage({ n, ok: await jobs[job](data) }); } catch (x) { postMessage({ n, error: x.message }); } };
