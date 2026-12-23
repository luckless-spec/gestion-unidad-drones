import { expiryLevel } from './dates.js';

export const STATUS = { ACTIVO: 'activo', SIN_TITULOS: 'sin_titulos', BAJA: 'baja' };

// Columnas C–K de la hoja "Formación Pilotos UAS", en el orden del Excel.
export const PILOT_COLUMN_DEFAULTS = [
  { header: 'Caducidad A1/A3', kind: 'expiry', short: 'A1/A3' },
  { header: 'Caducidad A2', kind: 'expiry', short: 'A2' },
  { header: 'Caducidad STS', kind: 'expiry', short: 'STS' },
  { header: 'Caducidad Radiofonista', kind: 'expiry', short: 'Radio' },
  { header: 'Avisado para que renueve certificados (fecha aviso)', kind: 'date', short: 'Aviso renovación' },
  { header: 'Habilitado STS', kind: 'choice', short: 'Habilitado STS' },
  { header: 'Curso Matrice 350 RTK (ACRE)', kind: 'date', short: 'Matrice 350 RTK' },
  { header: 'Refresco aptitudes prácticas y teóricas', kind: 'date', short: 'Refresco' },
  { header: 'Curso ERP', kind: 'date', short: 'ERP' },
];

export const STS_CHOICES = ['SÍ', 'NO', 'SOLO TIENE TEÓRICO'];
export const ACU_COLUMN_DEFAULT = 'Formación inicial funciones como Resp. Seg. Operacional';

let counter = 0;
export function newId() {
  counter += 1;
  return `${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function kindForHeader(header) {
  if (/^\s*caducidad/i.test(header)) return 'expiry';
  if (/habilitado\s+sts/i.test(header)) return 'choice';
  return 'date';
}

export function shortForHeader(header) {
  const known = PILOT_COLUMN_DEFAULTS.find(c => c.header === header);
  if (known) return known.short;
  return header.replace(/^\s*(caducidad|curso)\s+/i, '').trim() || header;
}

export function makePilotColumn(header) {
  return { id: newId(), header, kind: kindForHeader(header), short: shortForHeader(header) };
}

export function emptyState() {
  return {
    version: 1,
    meta: { noteAuthor: '', unitHeader: 'Columna1', acuTitle: '', acuSubtitle: '', logo: null, lastImport: null, lastExport: null, dirty: false },
    pilotColumns: PILOT_COLUMN_DEFAULTS.map(c => ({ id: newId(), ...c })),
    pilots: [],
    acuColumns: [{ id: newId(), header: ACU_COLUMN_DEFAULT }],
    acu: [],
  };
}

export function addPilot(state, name) {
  const p = { id: newId(), name, unit: '', status: STATUS.ACTIVO, notes: {}, values: {}, cellNotes: {} };
  state.pilots.push(p);
  return p;
}

export function addAcuPerson(state, name) {
  const p = { id: newId(), name, nameNote: '', values: {}, cellNotes: {} };
  state.acu.push(p);
  return p;
}

export function addPilotColumn(state, header) {
  const c = { id: newId(), header, kind: 'date', short: shortForHeader(header) };
  state.pilotColumns.push(c);
  return c;
}

export function addAcuColumn(state, header) {
  const c = { id: newId(), header };
  state.acuColumns.push(c);
  return c;
}

const RANK = { none: 0, ok: 1, soon: 2, expired: 3 };

// Peor nivel de caducidad de un piloto: 'expired' | 'soon' | 'ok' | 'none'.
export function pilotLevel(state, pilot, today) {
  let worst = 'none';
  for (const c of state.pilotColumns) {
    if (c.kind !== 'expiry') continue;
    const val = pilot.values[c.id];
    const lvl = val && val.t === 'd' ? expiryLevel(val.v, today) : 'none';
    if (RANK[lvl] > RANK[worst]) worst = lvl;
  }
  return worst;
}

export function canFly(pilot) {
  return pilot.status === STATUS.ACTIVO;
}

export function counts(state, today) {
  const out = { expired: 0, soon: 0, ok: 0 };
  for (const p of state.pilots) {
    if (!canFly(p)) continue;
    const lvl = pilotLevel(state, p, today);
    if (lvl !== 'none') out[lvl] += 1;
  }
  return out;
}

// ---------- búsqueda ----------
// Sin tildes ni mayúsculas, para comparar textos escritos en el móvil.
export const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u00a0/g, ' ').toLowerCase();

// Cada palabra buscada tiene que aparecer en el nombre o en la patrulla, en cualquier orden.
export function matchesQuery(pilot, query) {
  const hay = fold(`${pilot.name} ${pilot.unit}`);
  return fold(query).split(/\s+/).filter(Boolean).every(w => hay.includes(w));
}

// ---------- Unidad de Drones (columna B del Excel) ----------
export const PATROLS = ['Badajoz 1', 'Badajoz 2', 'Badajoz 3', 'Cáceres 1', 'Cáceres 2', 'Cáceres 3', 'Reserva'];

export function patrolLabel(unit) {
  const u = String(unit ?? '').trim();
  if (!u) return 'No pertenece';
  if (fold(u) === 'unidad') return 'Unidad, falta la patrulla';
  return u;
}

// ---------- aviso de renovación ----------
export function avisoColumn(state) {
  return state.pilotColumns.find(c => c.kind !== 'choice' && /avisado/i.test(c.header));
}

// Si el piloto tiene aviso y todas las caducidades que tiene con fecha están al día,
// borra la fecha de aviso (la nota se queda) y devuelve el valor borrado; si no, null.
export function clearAvisoIfRenewed(state, pilot, today) {
  const av = avisoColumn(state);
  if (!av || !pilot.values[av.id]) return null;
  const vals = state.pilotColumns.filter(c => c.kind === 'expiry').map(c => pilot.values[c.id]).filter(Boolean);
  if (!vals.length || vals.some(v => v.t !== 'd' || expiryLevel(v.v, today) !== 'ok')) return null;
  const old = pilot.values[av.id];
  delete pilot.values[av.id];
  return old;
}

// Grafía oficial de la columna B: una sola «Reserva» y cada patrulla bien escrita.
// Otros textos («Unidad») se conservan tal cual.
export function normalizeUnit(unit) {
  const u = String(unit ?? '').trim();
  const f = fold(u).replace(/\s+/g, ' ');
  if (/^reserva\s*\d*$/.test(f)) return 'Reserva';
  return PATROLS.find(p => fold(p) === f) ?? u;
}

// Posición en el orden oficial de patrullas; quien no tiene una válida va al final.
export function patrolRank(unit) {
  const i = PATROLS.indexOf(String(unit ?? '').trim());
  return i === -1 ? PATROLS.length : i;
}

export const compareNames = (a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });

// Ajustes a los datos ya guardados en el móvil por versiones anteriores de la app.
export function migrateState(state) {
  for (const p of state.pilots) p.unit = normalizeUnit(p.unit);
  return state;
}
