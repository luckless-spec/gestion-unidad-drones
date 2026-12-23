import { FIXTURE, readFixture } from './setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importWorkbook } from '../pilotos/xlsx-read.js';
import { STATUS } from '../pilotos/model.js';
import { makeXlsx } from './helpers.mjs';

const real = { skip: !FIXTURE && 'FIXTURE_XLSX no definido (Excel real fuera del repositorio)' };
// Sin nombres reales en el repositorio: se localiza a cada piloto por su fila del Excel.
const row = (s, r) => s.pilots[r - 2];
const col = (s, header) => s.pilotColumns.find(c => c.header === header);

test('importa los 99 pilotos y las 13 personas ACU/ACA', real, async () => {
  const s = await importWorkbook(readFixture());
  assert.equal(s.pilots.length, 99);
  assert.equal(s.acu.length, 13);
  assert.equal(s.pilotColumns.length, 9);
  assert.equal(s.acuColumns.length, 1);
});

test('deduce el estado por el color de la fila', real, async () => {
  const s = await importWorkbook(readFixture());
  assert.equal(s.pilots.filter(p => p.status === STATUS.SIN_TITULOS).length, 7);
  assert.equal(s.pilots.filter(p => p.status === STATUS.BAJA).length, 1);
  assert.equal(row(s, 65).status, STATUS.BAJA);
  assert.equal(row(s, 34).status, STATUS.SIN_TITULOS);
});

test('lee fechas, textos y la lista de Habilitado STS', real, async () => {
  const s = await importWorkbook(readFixture());
  const first = s.pilots[0];
  assert.deepEqual(first.values[col(s, 'Caducidad A1/A3').id], { t: 'd', v: '2026-03-24' });
  assert.deepEqual(first.values[col(s, 'Habilitado STS').id], { t: 's', v: 'SÍ' });
  assert.equal(first.unit, 'Unidad');
  assert.deepEqual(row(s, 14).values[col(s, 'Curso Matrice 350 RTK (ACRE)').id],
    { t: 's', v: 'Pendiente certificado' });
});

test('lee las notas sin el nombre del autor', real, async () => {
  const s = await importWorkbook(readFixture());
  const pilotNotes = s.pilots.reduce((n, p) => n + Object.keys(p.cellNotes).length + (p.notes.name ? 1 : 0) + (p.notes.unit ? 1 : 0), 0);
  const acuNotes = s.acu.reduce((n, p) => n + Object.keys(p.cellNotes).length + (p.nameNote ? 1 : 0), 0);
  assert.equal(pilotNotes, 17);
  assert.equal(acuNotes, 8);
  assert.equal(row(s, 65).notes.name, 'Jubilado');
  assert.ok(!row(s, 65).notes.name.includes(s.meta.noteAuthor));
  assert.equal(row(s, 5).cellNotes[col(s, 'Caducidad STS').id], 'Solo STS01');
  assert.ok(s.meta.noteAuthor.length > 0);
});

test('guarda título, subtítulo y logo de la hoja ACU y ACA', real, async () => {
  const s = await importWorkbook(readFixture());
  assert.match(s.meta.acuTitle, /SERVICIO DE AGENTES DEL MEDIO NATURAL\n/);
  assert.match(s.meta.acuSubtitle, /ACU Y ACA/);
  assert.equal(s.meta.logo.ext, 'jpeg');
  assert.ok(s.meta.logo.base64.length > 1000);
  assert.equal(s.acu[0].values[s.acuColumns[0].id].v, '2026-03-06');
});

test('rechaza un Excel que no es el de formación', async () => {
  const buf = await makeXlsx([{ name: 'Hoja1', rows: [['Producto', 'Precio'], ['Pan', 1]] }]);
  await assert.rejects(importWorkbook(buf), { message: 'NO_ES_FORMACION' });
});

test('rechaza un archivo que no es un Excel', async () => {
  const buf = new TextEncoder().encode('esto no es un excel').buffer;
  await assert.rejects(importWorkbook(buf), { message: 'NO_ES_EXCEL' });
});

test('importa un Excel mínimo sin hoja ACU ni estilos', async () => {
  const buf = await makeXlsx([{ name: 'Formación Pilotos UAS', rows: [
    ['Nombre y apellidos', 'Columna1', 'Caducidad A1/A3', 'Curso nuevo'],
    ['Ana & <Luz>', 'Unidad', 47543, 'pendiente'],
  ] }]);
  const s = await importWorkbook(buf);
  assert.equal(s.pilots.length, 1);
  assert.equal(s.pilots[0].name, 'Ana & <Luz>');
  assert.deepEqual(s.pilotColumns.map(c => c.kind), ['expiry', 'date']);
  assert.deepEqual(s.pilots[0].values[s.pilotColumns[0].id], { t: 'd', v: '2030-03-01' });
  assert.equal(s.acu.length, 0);
  assert.equal(s.acuColumns.length, 1);
});

test('al importar, «Reserva 1» pasa a «Reserva» y las patrullas a su grafía oficial', async () => {
  const buf = await makeXlsx([{ name: 'Formación Pilotos UAS', rows: [
    ['Nombre y apellidos', 'Columna1', 'Caducidad A1/A3'],
    ['Uno', 'Reserva 1', null],
    ['Dos', 'caceres 1', null],
    ['Tres', 'Unidad', null],
    ['Cuatro', null, null],
  ] }]);
  const s = await importWorkbook(buf);
  assert.deepEqual(s.pilots.map(p => p.unit), ['Reserva', 'Cáceres 1', 'Unidad', '']);
});
