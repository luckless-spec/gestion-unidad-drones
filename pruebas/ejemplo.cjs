// Flota inventada para las pruebas, con la misma forma que la real. Ningún dato es verdadero.
const M = { 'Mavic 3T': 4, 'Matrice 350 RTK': 6, 'Matrice 4TD': 4 }, p = (n, k) => String(n).padStart(k, '0');
const drones = {}, mandos = {}, baterias = {};
const care = { 2: '2026-11-09', 18: '2026-11-13', 19: '2026-11-11', 20: '2027-02-28', 6: '2027-03-07', 21: '2027-03-10' }, conSerie = [3, 8, 12, 16];
const utv = [1, 1, 2, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10];
for (let n = 1; n <= 29; n++) {
  const id = 'd' + p(n, 3), modelo = n < 3 ? 'Matrice 350 RTK' : n > 27 ? 'Matrice 4TD' : 'Mavic 3T', para = n === 25 || n === 26;
  drones[id] = { n, modelo, serie: '1581F5EJEMPLO' + p(n, 7), serie2: n === 1 ? '00000001' : '', asignado: utv[n - 3] ? 'UTV ' + utv[n - 3] : 'Sección de Coordinación', activacion: '2026-03-09', correo: 'agente@example.com', care: care[n] || '2028-03-08', dri: true, pass: 'ejemplo', paracaidas: para, paraSerie: '', paraCaduca: n === 25 ? '2031-05-26' : null, fts: false, ftsSerie: '', paraAveria: null, ftsAveria: null, averia: null, notas: '' };
  mandos['m' + p(n, 3)] = { cod: 'M-' + p(n, 2), modelo, serie: '5YSZMEJEMP' + p(n, 4), dron: id, averia: null, notas: '' };
  for (let i = 0; i < M[modelo]; i++) { const k = Object.keys(baterias).length + 1; baterias['b' + p(k, 3)] = { cod: 'B-' + p(k, 3), modelo, serie: !i && conSerie.includes(n) ? '4ERPEJEMPL' + p(n, 4) : '', dron: id, averia: null, notas: '' }; }
}
module.exports = { drones, mandos, baterias };
