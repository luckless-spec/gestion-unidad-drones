// Guarda la app en el dispositivo para abrirla sin cobertura. Solo la app: aquí no hay datos. Se genera con herramientas/version.mjs.
const CACHE = 'gestion-udr-bd1d8c29c1';
const FILES = [
 "./",
 "css/app.css",
 "css/flota.css",
 "escudo.png",
 "flota/app.js",
 "flota/escaner.js",
 "flota/excel.js",
 "flota/importar.js",
 "flota/libs.js",
 "flota/local.js",
 "flota/logica.js",
 "fonts/Barlow-400.woff2",
 "fonts/Barlow-500.woff2",
 "fonts/Barlow-600.woff2",
 "fonts/BarlowSemiCondensed-600.woff2",
 "fonts/BarlowSemiCondensed-700.woff2",
 "icons/icono-180.png",
 "icons/icono-192.png",
 "icons/icono-512.png",
 "icons/unidad-drones.png",
 "index.html",
 "js/resumen.js",
 "libs/eng.traineddata.gz",
 "libs/exceljs.min.js",
 "libs/jszip.min.js",
 "libs/tesseract-core-simd-lstm.wasm.js",
 "libs/tesseract.min.js",
 "libs/worker.min.js",
 "libs/zxing.min.js",
 "logo.png",
 "manifest.webmanifest",
 "pilotos/dates.js",
 "pilotos/model.js",
 "pilotos/store.js",
 "pilotos/vista.js",
 "pilotos/xlsx-read.js",
 "pilotos/xlsx-template.js",
 "pilotos/xlsx-write.js"
];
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
