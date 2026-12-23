// Importa el Excel real ($FIXTURE_XLSX) y escribe su exportación en la ruta indicada.
import { FIXTURE, readFixture } from './setup.mjs';
import fs from 'node:fs';
import { importWorkbook } from '../pilotos/xlsx-read.js';
import { exportWorkbook } from '../pilotos/xlsx-write.js';

if (!FIXTURE) { console.error('Define FIXTURE_XLSX'); process.exit(2); }
const out = process.argv[2];
const state = await importWorkbook(readFixture());
fs.writeFileSync(out, await exportWorkbook(state));
console.log(`escrito ${out}`);
