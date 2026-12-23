// El código se publica en una web pública: ningún dato personal puede estar en él.
// Los términos prohibidos se sacan del Excel real ($FIXTURE_XLSX), que nunca está en el repositorio.
import { FIXTURE, readFixture } from './setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import JSZip from 'jszip';
import { importWorkbook } from '../pilotos/xlsx-read.js';

function repoFiles() {
  const out = execSync('git ls-files --cached --others --exclude-standard', { encoding: 'utf8' });
  return out.split('\n').filter(f => f && fs.existsSync(f));
}

const norm = (s) => s.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

test('no hay ningún Excel dentro del repositorio', () => {
  assert.deepEqual(repoFiles().filter(f => /\.xls[xm]?$/i.test(f)), []);
});

test('ningún fichero del repositorio contiene datos del Excel real', { skip: !FIXTURE && 'sin FIXTURE_XLSX' }, async () => {
  const s = await importWorkbook(readFixture());
  const terms = new Set();
  for (const p of [...s.pilots, ...s.acu]) {
    const n = norm(p.name).replace(/\s*\(.*\)$/, '');
    if (n.split(' ').length >= 2) terms.add(n);
  }
  terms.add(norm(s.meta.noteAuthor));
  for (const line of s.meta.acuTitle.split('\n')) for (const w of line.split(' ')) if (/\d/.test(w)) terms.add(norm(w));
  const wb = await (await JSZip.loadAsync(readFixture())).file('xl/workbook.xml').async('string');
  for (const m of wb.matchAll(/https?:\/\/([^/"]+)/g)) if (!/schemas\.(openxmlformats|microsoft)/.test(m[1])) terms.add(norm(m[1]));
  const hits = [];
  for (const f of repoFiles()) {
    if (/\.(png|jpe?g)$/i.test(f) || f.endsWith('jszip.min.js')) continue;
    const text = norm(fs.readFileSync(f, 'utf8'));
    for (const t of terms) if (t && text.includes(t)) hits.push(`${f}: ${t}`);
  }
  assert.deepEqual(hits, []);
});
