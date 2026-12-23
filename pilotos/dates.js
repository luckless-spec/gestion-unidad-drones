// Fechas como texto ISO 'aaaa-mm-dd' (sin horas ni zonas horarias).
const DAY = 86400000;
const EPOCH = Date.UTC(1899, 11, 30); // origen de los números de serie de Excel

const toUTC = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
const fromUTC = (ms) => new Date(ms).toISOString().slice(0, 10);

export function serialToISO(n) {
  return fromUTC(EPOCH + Math.floor(n) * DAY);
}

export function isoToSerial(iso) {
  return Math.round((toUTC(iso) - EPOCH) / DAY);
}

export function todayISO() {
  const d = new Date();
  return fromUTC(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
}

export function daysBetween(fromISO, toISO) {
  return Math.round((toUTC(toISO) - toUTC(fromISO)) / DAY);
}

export const SOON_DAYS = 120;

// Mismas reglas que el formato condicional del Excel:
// fecha < hoy → caducado; fecha - hoy <= 120 → próximo; si no → vigente.
export function expiryLevel(iso, today) {
  if (!iso) return 'none';
  const d = daysBetween(today, iso);
  if (d < 0) return 'expired';
  if (d <= SOON_DAYS) return 'soon';
  return 'ok';
}

export function formatDate(iso) {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}
