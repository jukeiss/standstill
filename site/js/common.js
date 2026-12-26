export const $ = s => document.querySelector(s);
// anything that came out of a file goes on the page as plain text, never as code
export function h(tag, a = {}, ...kids) { const e = document.createElement(tag); for (const [k, v] of Object.entries(a)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : v === true ? e.setAttribute(k, '') : v !== false && v != null && e.setAttribute(k, v); e.append(...kids.flat(3).filter(x => x != null && x !== false)); return e; }
let timer; export function toast(t) { let e = $('#toast'); if (!e) document.body.append(e = h('div', { id: 'toast', role: 'status' })); requestAnimationFrame(() => { e.textContent = t; e.classList.add('on'); }); clearTimeout(timer); timer = setTimeout(() => e.classList.remove('on'), 5000); }
export async function copy(text, said = 'Copied.') { try { await navigator.clipboard.writeText(text); toast(said); return true; } catch { toast('Your browser blocked copying. Select the text and copy it yourself.'); return false; } }
const bar = () => $('.top').classList.toggle('solid', scrollY > 30); addEventListener('scroll', bar, { passive: true }); bar();
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js'); // lets the page open on the hotspot's Wi-Fi, which has no internet
