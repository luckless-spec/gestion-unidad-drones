import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serialToISO, isoToSerial, daysBetween, expiryLevel, formatDate } from '../pilotos/dates.js';

test('serialToISO convierte el número de serie de Excel a fecha ISO', () => {
  assert.equal(serialToISO(46105), '2026-03-24');
});

test('isoToSerial convierte una fecha ISO al número de serie de Excel', () => {
  assert.equal(isoToSerial('2030-03-01'), 47543);
  assert.equal(isoToSerial(serialToISO(48128)), 48128);
});

test('daysBetween cuenta días naturales', () => {
  assert.equal(daysBetween('2026-12-20', '2027-04-19'), 120);
  assert.equal(daysBetween('2026-12-20', '2026-12-19'), -1);
});

test('expiryLevel aplica las mismas reglas que el Excel', () => {
  const hoy = '2026-12-20';
  assert.equal(expiryLevel('2026-12-19', hoy), 'expired');
  assert.equal(expiryLevel('2026-12-20', hoy), 'soon');
  assert.equal(expiryLevel('2027-04-19', hoy), 'soon');
  assert.equal(expiryLevel('2027-04-20', hoy), 'ok');
  assert.equal(expiryLevel(null, hoy), 'none');
});

test('formatDate muestra dd/mm/aaaa', () => {
  assert.equal(formatDate('2030-03-01'), '01/03/2030');
});
