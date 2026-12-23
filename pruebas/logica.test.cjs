const test = require('node:test'), a = require('node:assert/strict'), L = require('../flota/logica.js');
const st = require('./ejemplo.cjs');
test('datos iniciales', () => {
  a.equal(L.lista(st, 'drones').length, 29); a.equal(L.lista(st, 'baterias').length, 120);
  for (const d of L.lista(st, 'drones')) { a.equal(L.de(st, 'baterias', d.id).length, L.MODELOS[d.modelo]); a.equal(L.de(st, 'mandos', d.id).length, 1); a.equal(L.estadoDron(st, d.id), 'ok'); }
  a.deepEqual(L.lista(st, 'drones').filter(d => d.paracaidas).map(d => d.n), [25, 26]);
  a.equal(st.drones.d025.paraCaduca, '2031-05-26');
  a.equal(L.lista(st, 'baterias').filter(b => b.serie).length, 4);
  for (const c of L.COLS) for (const x of L.lista(st, c)) if (x.serie) a.equal(L.duplicado(st, x.serie, c, x.id, 'serie'), null);
});
test('mando: intercambio, traspaso y reserva', () => {
  let r = L.aplica(st, L.cambiaMando(st, 'd003', 'm004', true));
  a.equal(r.mandos.m004.dron, 'd003'); a.equal(r.mandos.m003.dron, 'd004');
  r = L.aplica(st, L.cambiaMando(st, 'd003', 'm004', false));
  a.equal(r.mandos.m003.dron, null); a.equal(L.de(r, 'mandos', 'd004').length, 0);
  r = L.aplica(st, L.cambiaMando(st, 'd003', null, false)); a.equal(L.de(r, 'mandos', 'd003').length, 0);
});
test('deshacer devuelve el estado anterior', () => {
  const p = L.cambiaMando(st, 'd003', 'm004', true);
  a.deepEqual(L.aplica(L.aplica(st, p), L.inverso(st, p)), st);
  const n = { baterias: { b121: { cod: 'B-121' } } };
  a.equal(L.lista(L.aplica(L.aplica(st, n), L.inverso(st, n)), 'baterias').length, 120);
  const del = { baterias: { b001: null } };
  a.deepEqual(L.aplica(L.aplica(st, del), L.inverso(st, del)), st);
});
test('estado del dron', () => {
  const av = { accion: L.ACCIONES[0], desde: '2026-12-22', nota: '' };
  a.equal(L.estadoDron(L.aplica(st, { baterias: { b001: { averia: av } } }), 'd001'), 'aviso');
  a.equal(L.estadoDron(L.aplica(st, { drones: { d001: { averia: av } } }), 'd001'), 'mal');
  a.equal(L.estadoDron(L.aplica(st, { drones: { d025: { paraAveria: av } } }), 'd025'), 'aviso');
  a.equal(L.estadoDron(L.aplica(st, { drones: { d001: { paraAveria: av } } }), 'd001'), 'ok'); // no lleva paracaídas
});
test('lectura de números de serie', () => {
  a.equal(L.seriales('https://www.dji.com/qr?sn=1581F5EJEMPLO0000003&x=12345678')[0], '1581F5EJEMPLO0000003');
  a.equal(L.seriales('SN: 5YSZMEJEMP0003 EAN 6941565999999')[0], '5YSZMEJEMP0003');
  a.deepEqual(L.seriales('hola'), []); a.deepEqual(L.seriales('%E0%A4%A'), []);
  a.equal(L.fiable('6941565999999'), false);
  a.deepEqual(L.duplicado(st, ' 4erpejempl0003 ', 'baterias', 'b001', 'serie').col, 'baterias');
});
test('números repetidos', () => {
  a.deepEqual(L.duplicados(st), []);
  const r = L.aplica(st, { baterias: { b014: { serie: '4ERPREPE000001' }, b050: { serie: '4erp-repe000001' } }, drones: { d001: { serie2: st.drones.d001.serie } } });
  a.deepEqual(L.duplicados(r), [{ serie: '4ERPREPE000001', equipos: [{ col: 'baterias', id: 'b014' }, { col: 'baterias', id: 'b050' }] }]);
});
test('avisos de caducidad e ids', () => {
  const v = L.avisos(st, '2026-12-22');
  a.deepEqual(v.filter(x => x.dias < 0).map(x => x.n).sort((x, y) => x - y), [2, 18, 19]);
  a.deepEqual(v.filter(x => x.dias >= 0).map(x => x.n), [20, 6, 21]);
  a.equal(L.nuevoId(L.aplica(st, { baterias: { b120: null } }), 'baterias').id, 'b121');
});
