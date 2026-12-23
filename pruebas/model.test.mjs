import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  STATUS, emptyState, addPilot, addPilotColumn, addAcuColumn, counts, PILOT_COLUMN_DEFAULTS,
  matchesQuery, PATROLS, patrolLabel, avisoColumn, clearAvisoIfRenewed,
  normalizeUnit, patrolRank, compareNames, migrateState,
} from '../pilotos/model.js';

function stateWithPilots() {
  const s = emptyState();
  const cad = s.pilotColumns.filter(c => c.kind === 'expiry');
  const mk = (name, status, dates) => {
    const p = addPilot(s, name);
    p.status = status;
    dates.forEach((d, i) => { if (d) p.values[cad[i].id] = { t: 'd', v: d }; });
    return p;
  };
  mk('Caducado', STATUS.ACTIVO, ['2030-01-01', '2026-01-01']);
  mk('Próximo', STATUS.ACTIVO, ['2027-01-15']);
  mk('Al día', STATUS.ACTIVO, ['2030-01-01', '2031-01-01']);
  mk('Baja caducado', STATUS.BAJA, ['2020-01-01']);
  mk('Sin títulos caducado', STATUS.SIN_TITULOS, ['2020-01-01']);
  mk('Sin fechas', STATUS.ACTIVO, []);
  return s;
}

test('emptyState trae las columnas C–K del Excel en orden', () => {
  const s = emptyState();
  assert.deepEqual(s.pilotColumns.map(c => c.header), PILOT_COLUMN_DEFAULTS.map(c => c.header));
  assert.equal(s.pilotColumns[0].header, 'Caducidad A1/A3');
  assert.equal(s.pilotColumns.filter(c => c.kind === 'expiry').length, 4);
  assert.equal(s.pilotColumns.find(c => c.header === 'Habilitado STS').kind, 'choice');
});

test('addPilot añade al final con estado activo', () => {
  const s = emptyState();
  addPilot(s, 'Uno'); const p = addPilot(s, 'Dos');
  assert.equal(s.pilots.at(-1), p);
  assert.equal(p.status, STATUS.ACTIVO);
  assert.equal(p.unit, '');
});

test('addPilotColumn y addAcuColumn crean columnas nuevas al final', () => {
  const s = emptyState();
  const c = addPilotColumn(s, 'Curso X');
  assert.equal(s.pilotColumns.at(-1), c);
  assert.equal(c.kind, 'date');
  const a = addAcuColumn(s, 'Reciclaje');
  assert.equal(s.acuColumns.at(-1), a);
});

test('counts solo cuenta pilotos activos, en su peor nivel', () => {
  assert.deepEqual(counts(stateWithPilots(), '2026-12-20'), { expired: 1, soon: 1, ok: 1 });
});

test('matchesQuery busca por nombre y patrulla, sin tildes y en cualquier orden', () => {
  const carla = { name: 'Carla Al Día', unit: '' };
  const ana = { name: 'Ana Prueba', unit: 'Cáceres 2' };
  assert.equal(matchesQuery(carla, 'dia carla'), true);
  assert.equal(matchesQuery(carla, 'CARLA'), true);
  assert.equal(matchesQuery(ana, 'caceres 2'), true);
  assert.equal(matchesQuery(ana, 'caceres 3'), false);
  assert.equal(matchesQuery(carla, 'zzz'), false);
  assert.equal(matchesQuery(carla, '   '), true);
});

test('PATROLS son las patrullas de la Unidad de Drones, en orden', () => {
  assert.deepEqual(PATROLS, ['Badajoz 1', 'Badajoz 2', 'Badajoz 3', 'Cáceres 1', 'Cáceres 2', 'Cáceres 3', 'Reserva']);
});

test('patrolLabel explica la columna B', () => {
  assert.equal(patrolLabel('Badajoz 1'), 'Badajoz 1');
  assert.equal(patrolLabel('Unidad'), 'Unidad, falta la patrulla');
  assert.equal(patrolLabel(' unidad '), 'Unidad, falta la patrulla');
  assert.equal(patrolLabel('Reserva 1'), 'Reserva 1');
  assert.equal(patrolLabel(''), 'No pertenece');
});

function avisoCase(dates, aviso = { t: 'd', v: '2026-11-01' }) {
  const s = emptyState();
  const cad = s.pilotColumns.filter(c => c.kind === 'expiry');
  const p = addPilot(s, 'Piloto');
  dates.forEach((d, i) => { if (d) p.values[cad[i].id] = typeof d === 'string' ? { t: 'd', v: d } : d; });
  const av = avisoColumn(s);
  if (aviso) p.values[av.id] = aviso;
  p.cellNotes[av.id] = 'Avisado por teléfono';
  return { s, p, av };
}
const HOY = '2026-12-20';

test('avisoColumn es la columna «Avisado para que renueve…»', () => {
  assert.equal(avisoColumn(emptyState()).header, 'Avisado para que renueve certificados (fecha aviso)');
});

test('clearAvisoIfRenewed borra el aviso cuando todas sus caducidades están al día', () => {
  const { s, p, av } = avisoCase(['2028-01-01', null, '2027-06-01']);
  assert.deepEqual(clearAvisoIfRenewed(s, p, HOY), { t: 'd', v: '2026-11-01' });
  assert.equal(p.values[av.id], undefined);
  assert.equal(p.cellNotes[av.id], 'Avisado por teléfono');
});

test('clearAvisoIfRenewed no borra si alguna sigue próxima o caducada', () => {
  for (const other of ['2027-01-10', '2026-12-01']) {
    const { s, p, av } = avisoCase(['2028-01-01', other]);
    assert.equal(clearAvisoIfRenewed(s, p, HOY), null);
    assert.deepEqual(p.values[av.id], { t: 'd', v: '2026-11-01' });
  }
});

test('clearAvisoIfRenewed no borra sin fechas, con texto o sin aviso', () => {
  const sinFechas = avisoCase([]);
  assert.equal(clearAvisoIfRenewed(sinFechas.s, sinFechas.p, HOY), null);
  assert.ok(sinFechas.p.values[sinFechas.av.id]);
  const conTexto = avisoCase(['2028-01-01', { t: 's', v: 'Pendiente' }]);
  assert.equal(clearAvisoIfRenewed(conTexto.s, conTexto.p, HOY), null);
  assert.ok(conTexto.p.values[conTexto.av.id]);
  const sinAviso = avisoCase(['2028-01-01'], null);
  assert.equal(clearAvisoIfRenewed(sinAviso.s, sinAviso.p, HOY), null);
});

test('normalizeUnit deja una sola Reserva y la grafía oficial de cada patrulla', () => {
  for (const r of ['Reserva 1', 'Reserva 2', 'RESERVA', 'reserva1', ' Reserva ']) assert.equal(normalizeUnit(r), 'Reserva');
  assert.equal(normalizeUnit('caceres 1'), 'Cáceres 1');
  assert.equal(normalizeUnit('BADAJOZ 2 '), 'Badajoz 2');
  assert.equal(normalizeUnit('Unidad'), 'Unidad');
  assert.equal(normalizeUnit(' Otra cosa '), 'Otra cosa');
  assert.equal(normalizeUnit(''), '');
  assert.equal(normalizeUnit(undefined), '');
});

test('patrolRank sigue el orden de PATROLS y deja al final a quien no tiene patrulla', () => {
  assert.equal(patrolRank('Badajoz 1'), 0);
  assert.equal(patrolRank('Reserva'), 6);
  assert.equal(patrolRank('Unidad'), 7);
  assert.equal(patrolRank('Otra cosa'), 7);
});

test('compareNames ordena en español sin distinguir tildes ni mayúsculas', () => {
  const names = ['Carla Al Día', 'bruno Próximo', 'Ana Caducada', 'Álvaro Primero', 'Zoe Nueva'];
  assert.deepEqual(names.map(name => ({ name })).sort(compareNames).map(p => p.name),
    ['Álvaro Primero', 'Ana Caducada', 'bruno Próximo', 'Carla Al Día', 'Zoe Nueva']);
});

test('migrateState normaliza la patrulla de los datos ya guardados', () => {
  const s = emptyState();
  addPilot(s, 'Uno').unit = 'Reserva 1';
  addPilot(s, 'Dos').unit = 'Unidad';
  assert.equal(migrateState(s), s);
  assert.deepEqual(s.pilots.map(p => p.unit), ['Reserva', 'Unidad']);
});
