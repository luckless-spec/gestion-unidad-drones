// Regenera sw.js. Ejecútalo cada vez que cambies un archivo:  node herramientas/version.mjs
import fs from 'node:fs';
import { createHash } from 'node:crypto';
const R = new URL('../', import.meta.url), dirs = ['css', 'js', 'pilotos', 'flota', 'libs', 'fonts', 'icons'];
const files = ['index.html', 'manifest.webmanifest', 'logo.png', 'escudo.png', ...dirs.flatMap(d => fs.readdirSync(new URL(d, R)).map(f => `${d}/${f}`))].filter(f => !f.endsWith('.txt')).sort();
const h = createHash('sha256'); for (const f of files) h.update(f).update(fs.readFileSync(new URL(f, R)));
fs.writeFileSync(new URL('sw.js', R), fs.readFileSync(new URL('herramientas/sw.plantilla.js', R), 'utf8').replace('__VERSION__', h.digest('hex').slice(0, 10)).replace('__FILES__', JSON.stringify(['./', ...files], null, 1)));
console.log(files.length, 'archivos');
