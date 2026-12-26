// Keeps a copy of the site on the device, so it still opens on the hotspot's Wi-Fi, which has no internet.
const NAME = 'standstill-1', FILES = ['./', 'setup.html', 'trips.html', 'found.html', 'css.css', 'app.webmanifest', 'fonts/archivo.woff2', 'assets/icon.svg', 'assets/sample-trip.zip',
  ...['common', 'home', 'game', 'scene', 'parts', 'setup', 'hotspot3d', 'trips', 'map', 'store', 'worker', 'found'].map(f => `js/${f}.js`), ...['decode', 'engine', 'sim', 'trips', 'three.min'].map(f => `lib/${f}.js`)];
addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES)).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== NAME).map(n => caches.delete(n)))).then(() => clients.claim())));
addEventListener('fetch', e => { // newest first, saved copy if the network is slow or missing
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const box = caches.open(NAME); let save; const net = fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); save = box.then(c => c.put(e.request, copy)); } return r; });
  e.waitUntil(net.then(() => save).catch(() => {})); // asked for up front, so a slow download still gets saved after the old copy was shown
  e.respondWith((async () => { const old = await (await box).match(e.request, { ignoreSearch: true }); if (!old) return net; return Promise.race([net.catch(() => old), new Promise(ok => setTimeout(() => ok(old), 2500))]); })());
});
