import { FIXTURE, readFixture } from './setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { exportWorkbook } from '../pilotos/xlsx-write.js';
import { importWorkbook } from '../pilotos/xlsx-read.js';
import { STATUS, emptyState, addPilot, addPilotColumn, addAcuColumn, addAcuPerson } from '../pilotos/model.js';

const real = { skip: !FIXTURE && 'FIXTURE_XLSX no definido (Excel real fuera del repositorio)' };
const ab = (u8) => u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);

// Estado comparable: sin identificadores internos ni marcas de tiempo.
function normalize(s) {
  const byHeader = (cols, obj) => Object.fromEntries(cols.filter(c => obj[c.id] !== undefined).map(c => [c.header, obj[c.id]]));
  return {
    pilotColumns: s.pilotColumns.map(c => [c.header, c.kind]),
    pilots: s.pilots.map(p => ({
      name: p.name, unit: p.unit, status: p.status, notes: p.notes,
      values: byHeader(s.pilotColumns, p.values), cellNotes: byHeader(s.pilotColumns, p.cellNotes),
    })),
    acuColumns: s.acuColumns.map(c => c.header),
    acu: s.acu.map(p => ({ name: p.name, nameNote: p.nameNote, values: byHeader(s.acuColumns, p.values), cellNotes: byHeader(s.acuColumns, p.cellNotes) })),
    meta: { noteAuthor: s.meta.noteAuthor, acuTitle: s.meta.acuTitle, acuSubtitle: s.meta.acuSubtitle, logo: s.meta.logo },
  };
}

function syntheticState() {
  const s = emptyState();
  s.meta.noteAuthor = 'Autor Prueba';
  s.meta.acuTitle = 'TÍTULO DE PRUEBA\nSEGUNDA LÍNEA';
  s.meta.acuSubtitle = 'SUBTÍTULO DE PRUEBA';
  const [a13, a2, sts] = s.pilotColumns;
  const sts2 = s.pilotColumns.find(c => c.header === 'Habilitado STS');
  const nuevo = addPilotColumn(s, 'Curso X');
  const p1 = addPilot(s, 'Ana & <Luz> "Uno"\u00a0');
  p1.unit = 'Unidad';
  p1.values[a13.id] = { t: 'd', v: '2030-03-01' };
  p1.values[sts2.id] = { t: 's', v: 'SOLO TIENE TEÓRICO' };
  p1.values[nuevo.id] = { t: 'd', v: '2026-05-05' };
  p1.cellNotes[a2.id] = 'Nota en celda vacía';
  p1.notes.name = 'Nota del nombre';
  const p2 = addPilot(s, 'Baja Ejemplo');
  p2.status = STATUS.BAJA;
  p2.values[sts.id] = { t: 's', v: 'Pendiente certificado' };
  const p3 = addPilot(s, 'Sin Títulos Ejemplo');
  p3.status = STATUS.SIN_TITULOS;
  p3.notes.unit = 'Nota de unidad';
  addPilot(s, 'Cuarto');
  const extra = addAcuColumn(s, 'Reciclaje ACU');
  const q = addAcuPerson(s, 'Persona ACU');
  q.values[s.acuColumns[0].id] = { t: 'd', v: '2026-03-06' };
  q.values[extra.id] = { t: 'd', v: '2027-01-10' };
  q.nameNote = 'Impartió';
  q.cellNotes[extra.id] = 'Nota ACU';
  return s;
}

test('ida y vuelta con datos de prueba conserva todo', async () => {
  const s = syntheticState();
  const back = await importWorkbook(ab(await exportWorkbook(s)));
  assert.deepEqual(normalize(back), normalize(s));
});

test('ida y vuelta sin hoja ACU previa ni autor ni logo', async () => {
  const s = emptyState();
  addPilot(s, 'Solo');
  const back = await importWorkbook(ab(await exportWorkbook(s)));
  assert.deepEqual(normalize(back), normalize(s));
});

test('la tabla, el desplegable y los colores cubren todas las filas y columnas', async () => {
  const z = await JSZip.loadAsync(await exportWorkbook(syntheticState()));
  const sheet = await z.file('xl/worksheets/sheet1.xml').async('string');
  const table = await z.file('xl/tables/table1.xml').async('string');
  assert.match(table, /ref="A1:L5"/);
  assert.match(table, /name="Tabla1"/);
  assert.match(table, /TableStyleMedium2/);
  assert.match(sheet, /<conditionalFormatting sqref="C2:F5">/);
  assert.match(sheet, /<conditionalFormatting sqref="H2:H5">/);
  assert.match(sheet, /<dataValidation type="list"[^>]*sqref="H2:H5"/);
  assert.match(sheet, /<c r="AM1"[^>]*t="s"/);
  assert.match(sheet, /<pane ySplit="1"/);
});

test('las notas llevan el autor como en Excel', async () => {
  const z = await JSZip.loadAsync(await exportWorkbook(syntheticState()));
  const c1 = await z.file('xl/comments1.xml').async('string');
  assert.match(c1, /<author>Autor Prueba<\/author>/);
  assert.match(c1, /<t>Autor Prueba:<\/t>/);
  assert.ok(z.file('xl/drawings/vmlDrawing1.vml'));
});

test('el Excel real sale con los mismos datos', real, async () => {
  const s = await importWorkbook(readFixture());
  const back = await importWorkbook(ab(await exportWorkbook(s)));
  assert.deepEqual(normalize(back), normalize(s));
});
