// Lee el Excel de formación (.xlsx) y lo convierte en el estado de la app.
import { serialToISO } from './dates.js';
import {
  STATUS, emptyState, makePilotColumn, newId, ACU_COLUMN_DEFAULT, normalizeUnit,
} from './model.js';

export const PILOTS_SHEET = 'Formación Pilotos UAS';
export const ACU_SHEET = 'Formación ACU y ACA';

const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const YELLOW = 'FFFFFF00';
const RED = 'FFFF0000';

const parseXml = (text) => new DOMParser().parseFromString(text, 'application/xml');
const all = (node, local) => Array.from(node.getElementsByTagNameNS('*', local));
const children = (node, local) => Array.from(node.childNodes).filter(n => n.nodeType === 1 && n.localName === local);
const relAttr = (el, local) => {
  const a = Array.from(el.attributes).find(x => x.localName === local && x.namespaceURI === REL_NS);
  return a ? a.value : null;
};

export function colIndex(letters) {
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function splitRef(ref) {
  const m = /^([A-Z]+)(\d+)$/.exec(ref);
  return { col: colIndex(m[1]), row: Number(m[2]) };
}

// Ruta de destino de una relación, relativa a la carpeta del fichero origen.
function resolvePath(fromFile, target) {
  if (target.startsWith('/')) return target.slice(1);
  const parts = fromFile.split('/').slice(0, -1);
  for (const seg of target.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg !== '.') parts.push(seg);
  }
  return parts.join('/');
}

const relsPathFor = (file) => {
  const parts = file.split('/');
  const name = parts.pop();
  return [...parts, '_rels', `${name}.rels`].join('/');
};

async function readText(zip, path) {
  const f = zip.file(path);
  return f ? f.async('string') : null;
}

async function readRels(zip, file) {
  const text = await readText(zip, relsPathFor(file));
  if (!text) return [];
  return all(parseXml(text), 'Relationship').map(r => ({
    id: r.getAttribute('Id'),
    type: r.getAttribute('Type') || '',
    target: resolvePath(file, r.getAttribute('Target')),
  }));
}

function runText(si) {
  // Texto de un <si>/<is>/<text>: <t> directo o <r><t>, sin las guías fonéticas.
  let out = '';
  for (const n of Array.from(si.childNodes)) {
    if (n.nodeType !== 1) continue;
    if (n.localName === 't') out += n.textContent;
    else if (n.localName === 'r') children(n, 't').forEach(t => { out += t.textContent; });
  }
  return out;
}

async function readSharedStrings(zip, wbRels) {
  const rel = wbRels.find(r => r.type.endsWith('/sharedStrings'));
  const text = rel && await readText(zip, rel.target);
  return text ? children(parseXml(text).documentElement, 'si').map(runText) : [];
}

async function readFills(zip, wbRels) {
  // Devuelve, por índice de estilo de celda, el color de relleno 'FFRRGGBB' (o null).
  const rel = wbRels.find(r => r.type.endsWith('/styles'));
  const text = rel && await readText(zip, rel.target);
  if (!text) return [];
  const doc = parseXml(text);
  const fillsEl = all(doc, 'fills')[0];
  const fills = fillsEl ? children(fillsEl, 'fill').map((f) => {
    const fg = all(f, 'fgColor')[0];
    return fg && fg.getAttribute('rgb') ? fg.getAttribute('rgb').toUpperCase() : null;
  }) : [];
  const xfsEl = all(doc, 'cellXfs')[0];
  return xfsEl ? children(xfsEl, 'xf').map(xf => fills[Number(xf.getAttribute('fillId') || 0)] || null) : [];
}

function readCells(sheetDoc, strings) {
  // Mapa 'fila:columna' → { value, isNumber, style }.
  const cells = new Map();
  for (const c of all(sheetDoc, 'c')) {
    const ref = c.getAttribute('r');
    if (!ref) continue;
    const { row, col } = splitRef(ref);
    const t = c.getAttribute('t');
    const vEl = children(c, 'v')[0];
    let value = null;
    let isNumber = false;
    if (t === 'inlineStr') {
      const is = children(c, 'is')[0];
      value = is ? runText(is) : null;
    } else if (vEl) {
      const raw = vEl.textContent;
      if (t === 's') value = strings[Number(raw)] ?? '';
      else if (t === 'str' || t === 'e') value = raw;
      else if (t === 'b') value = raw === '1' ? 'VERDADERO' : 'FALSO';
      else { value = Number(raw); isNumber = !Number.isNaN(value); if (!isNumber) value = raw; }
    }
    cells.set(`${row}:${col}`, { value, isNumber, style: Number(c.getAttribute('s') || 0) });
  }
  return cells;
}

async function readComments(zip, sheetRels) {
  // Mapa 'fila:columna' → texto de la nota, y el autor encontrado.
  const out = new Map();
  let author = '';
  const rel = sheetRels.find(r => r.type.endsWith('/comments'));
  const text = rel && await readText(zip, rel.target);
  if (!text) return { notes: out, author };
  const doc = parseXml(text);
  const authors = all(doc, 'author').map(a => a.textContent);
  for (const cm of all(doc, 'comment')) {
    const who = authors[Number(cm.getAttribute('authorId') || 0)] || '';
    if (!author && who) author = who;
    const textEl = children(cm, 'text')[0];
    let body = textEl ? runText(textEl) : '';
    if (who && body.startsWith(`${who}:`)) body = body.slice(who.length + 1);
    body = body.replace(/^\s+/, '').replace(/\s+$/, '');
    const { row, col } = splitRef(cm.getAttribute('ref'));
    out.set(`${row}:${col}`, body);
  }
  return { notes: out, author };
}

async function readLogo(zip, sheetFile, sheetRels) {
  const rel = sheetRels.find(r => r.type.endsWith('/drawing'));
  const text = rel && await readText(zip, rel.target);
  if (!text) return null;
  const blip = all(parseXml(text), 'blip')[0];
  const embed = blip && relAttr(blip, 'embed');
  if (!embed) return null;
  const img = (await readRels(zip, rel.target)).find(r => r.id === embed);
  const file = img && zip.file(img.target);
  if (!file) return null;
  const ext = img.target.split('.').pop().toLowerCase();
  return { base64: await file.async('base64'), ext };
}

function cellValue(cell) {
  if (!cell || cell.value === null || cell.value === '') return undefined;
  if (cell.isNumber) return { t: 'd', v: serialToISO(cell.value) };
  return { t: 's', v: String(cell.value) };
}

const text = (cell) => (cell && cell.value !== null ? String(cell.value) : '');

async function loadSheet(zip, sheets, name, fallbackIndex, strings) {
  const sh = sheets.find(s => s.name === name) || sheets[fallbackIndex];
  if (!sh) return null;
  const xml = await readText(zip, sh.target);
  if (!xml) return null;
  const rels = await readRels(zip, sh.target);
  return { ...sh, cells: readCells(parseXml(xml), strings), rels };
}

export async function importWorkbook(arrayBuffer) {
  let zip;
  try {
    zip = await globalThis.JSZip.loadAsync(arrayBuffer);
  } catch {
    throw new Error('NO_ES_EXCEL');
  }
  const wbText = await readText(zip, 'xl/workbook.xml');
  if (!wbText) throw new Error('NO_ES_EXCEL');
  const wbRels = await readRels(zip, 'xl/workbook.xml');
  const sheets = all(parseXml(wbText), 'sheet').map(s => ({
    name: s.getAttribute('name'),
    target: (wbRels.find(r => r.id === relAttr(s, 'id')) || {}).target,
  })).filter(s => s.target);
  const strings = await readSharedStrings(zip, wbRels);
  const fills = await readFills(zip, wbRels);

  const ps = await loadSheet(zip, sheets, PILOTS_SHEET, 0, strings);
  const get = (cells, row, col) => cells.get(`${row}:${col}`);
  if (!ps || text(get(ps.cells, 1, 0)).trim().toLowerCase() !== 'nombre y apellidos') {
    throw new Error('NO_ES_FORMACION');
  }

  const state = emptyState();
  // Columnas desde la C, contiguas, mientras haya encabezado.
  const cols = [];
  for (let c = 2; text(get(ps.cells, 1, c)).trim(); c += 1) {
    cols.push({ index: c, col: makePilotColumn(text(get(ps.cells, 1, c))) });
  }
  if (!cols.some(c => c.col.kind === 'expiry')) throw new Error('NO_ES_FORMACION');
  state.pilotColumns = cols.map(c => c.col);
  state.meta.unitHeader = text(get(ps.cells, 1, 1)) || 'Columna1';

  const pComments = await readComments(zip, ps.rels);
  const maxRow = Math.max(0, ...Array.from(ps.cells.keys()).map(k => Number(k.split(':')[0])));
  for (let r = 2; r <= maxRow; r += 1) {
    const nameCell = get(ps.cells, r, 0);
    if (!text(nameCell).trim()) continue;
    const fill = fills[nameCell.style] || null;
    const p = {
      id: newId(),
      name: text(nameCell),
      unit: normalizeUnit(text(get(ps.cells, r, 1))),
      status: fill === YELLOW ? STATUS.SIN_TITULOS : fill === RED ? STATUS.BAJA : STATUS.ACTIVO,
      notes: {},
      values: {},
      cellNotes: {},
    };
    const n0 = pComments.notes.get(`${r}:0`);
    const n1 = pComments.notes.get(`${r}:1`);
    if (n0) p.notes.name = n0;
    if (n1) p.notes.unit = n1;
    for (const { index, col } of cols) {
      const v = cellValue(get(ps.cells, r, index));
      if (v) p.values[col.id] = v;
      const note = pComments.notes.get(`${r}:${index}`);
      if (note) p.cellNotes[col.id] = note;
    }
    state.pilots.push(p);
  }
  state.meta.noteAuthor = pComments.author;

  const as = sheets.length > 1 || sheets.some(s => s.name === ACU_SHEET)
    ? await loadSheet(zip, sheets, ACU_SHEET, 1, strings) : null;
  if (as && as !== ps && as.target !== ps.target) {
    state.meta.acuTitle = text(get(as.cells, 1, 1));
    state.meta.acuSubtitle = text(get(as.cells, 2, 0));
    const acols = [];
    let lastCol = 1;
    for (const k of as.cells.keys()) {
      const [r, c] = k.split(':').map(Number);
      if (r === 4 && c > lastCol) lastCol = c;
    }
    for (let c = 1; c <= lastCol; c += 1) {
      const h = text(get(as.cells, 4, c)).trim();
      if (h) acols.push({ index: c, col: { id: newId(), header: text(get(as.cells, 4, c)) } });
    }
    if (acols.length) state.acuColumns = acols.map(c => c.col);
    else state.acuColumns = [{ id: newId(), header: ACU_COLUMN_DEFAULT }];
    const aComments = await readComments(zip, as.rels);
    if (!state.meta.noteAuthor) state.meta.noteAuthor = aComments.author;
    const aMax = Math.max(0, ...Array.from(as.cells.keys()).map(k => Number(k.split(':')[0])));
    for (let r = 5; r <= aMax; r += 1) {
      const nameCell = get(as.cells, r, 0);
      if (!text(nameCell).trim()) continue;
      const p = { id: newId(), name: text(nameCell), nameNote: aComments.notes.get(`${r}:0`) || '', values: {}, cellNotes: {} };
      for (const { index, col } of acols) {
        const v = cellValue(get(as.cells, r, index));
        if (v) p.values[col.id] = v;
        const note = aComments.notes.get(`${r}:${index}`);
        if (note) p.cellNotes[col.id] = note;
      }
      state.acu.push(p);
    }
    state.meta.logo = await readLogo(zip, as.target, as.rels);
  }

  state.meta.lastImport = new Date().toISOString();
  state.meta.dirty = false;
  return state;
}
