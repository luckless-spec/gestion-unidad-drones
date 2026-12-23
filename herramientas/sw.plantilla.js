// Guarda la app en el dispositivo para abrirla sin cobertura. Solo la app: aquí no hay datos. Se genera con herramientas/version.mjs.
const CACHE = 'gestion-udr-__VERSION__';
const FILES = __FILES__;
const pide = f => new Request(f, { cache: 'reload' });
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(pide))).then(() => self.skipWaiting())));
// Solo borra versiones antiguas de esta app. Las demás apps de la misma web no se tocan.
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('gestion-udr-') && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
// Si otra app de la misma web ha vaciado esta copia, se repone al abrir con cobertura.
self.addEventListener('message', e => { if (e.data === 'repasa') e.waitUntil(caches.open(CACHE).then(async c => { for (const f of FILES) if (!await c.match(f)) await c.add(pide(f)); }).catch(() => {})); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
