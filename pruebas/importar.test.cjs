// Exporta la flota inventada a Excel y la vuelve a cargar: no debe perderse nada.  LIB=<node_modules> node --test test/importar.test.js
const test = require('node:test'), a = require('node:assert/strict'), fs = require('fs'), vm = require('vm');
const ExcelJS = require(process.env.LIB + '/exceljs'); globalThis.L = require('../flota/logica.js'); globalThis.ExcelJS = ExcelJS;
globalThis.Escaner = { carga: async () => {} }; globalThis.fetch = async () => { throw 0; };
const creaExcel = vm.runInThisContext(fs.readFileSync(__dirname + '/../flota/excel.js', 'utf8') + ';creaExcel'), lee = require('../flota/importar.js');
const st = structuredClone(require('./ejemplo.cjs')), av = { accion: L.ACCIONES[2], desde: '2026-12-01', nota: 'hélice, <b>rota</b>' };
st.drones.d005.averia = av; st.baterias.b014.averia = av; st.baterias.b015.averia = { accion: '', desde: '2026-12-02', nota: '' }; st.baterias.b020.dron = null; st.mandos.m007.dron = null; st.drones.d003.fts = true; st.drones.d003.ftsSerie = 'FTSEJEMPLO12'; st.drones.d025.paraSerie = 'PARAEJEMPLO1'; st.drones.d025.paraAveria = { accion: L.ACCIONES[1], desde: '2026-12-03', nota: 'tela rasgada' }; st.drones.d003.ftsAveria = { accion: '', desde: '2026-12-04', nota: '' }; st.drones.d009.notas = 'línea 1\nlínea 2';
const hist = [{ id: 'a', t: Date.UTC(2026, 11, 20, 10, 30), txt: 'Dron 3: prueba', refs: ['d003', 'b014'] }];
const abre = async b => { const w = new ExcelJS.Workbook(); await w.xlsx.load(b); return w; };
test('ida y vuelta sin pérdidas', async () => {
  const r = lee(await abre(await creaExcel(st, hist)));
  for (const c of L.COLS) a.deepEqual(r[c], st[c]);
  a.deepEqual(r.avisos, []); a.equal(r.historial[0].t, hist[0].t); a.deepEqual(r.historial[0].refs, ['d003', 'b014']);
});
test('errores del archivo', async () => {
  const w = await abre(await creaExcel(st, hist)), d = w.getWorksheet('Control_UAS'), b = w.getWorksheet('Baterías');
  d.getCell('C4').value = 'UTV 77'; d.getCell('A6').value = 4; d.getRow(5).getCell(d.getRow(3).values.indexOf('CORREO ACTIVACIÓN')).value = { text: 'x@example.com', hyperlink: 'mailto:x@example.com' }; b.getCell('D4').value = 99; b.getCell('C5').value = '1581F5EJEMPLO0000010';
  const r = lee(w); a.equal(r.avisos.length >= 4, true, r.avisos.join('\n')); a.equal(r.drones.d001.asignado, 'Sección de Coordinación'); a.equal(r.baterias.b001.dron, null); a.equal(r.drones.d002.correo, 'x@example.com');
  a.throws(() => lee(new ExcelJS.Workbook()), /no es el Excel de la app/);
});
