// Genera el Excel de formación con el mismo aspecto que el de la oficina.
// Los estilos y el tema vienen del original (js/xlsx-template.js); el resto se escribe aquí.
import { TEMPLATE } from './xlsx-template.js';
import { isoToSerial } from './dates.js';
import { STATUS } from './model.js';
import { PILOTS_SHEET, ACU_SHEET } from './xlsx-read.js';

const MAIN_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG_REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const CT = 'application/vnd.openxmlformats-officedocument';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

const SOLO_TEORICO = 'SOLO TIENE TEÓRICO';
const STS_LIST = '"SÍ, NO, SOLO TIENE TEÓRICO"';
const HELPER_COL = 38; // AM: celda auxiliar del formato de "Habilitado STS"

// Índices de estilo (cellXfs) del Excel original.
const S1 = {
  headerAB: 20,
  header: [1, 1, 1, 1, 12, 10, 5, 11, 5],
  headerDefault: 5,
  name: { [STATUS.ACTIVO]: 13, [STATUS.SIN_TITULOS]: 15, [STATUS.BAJA]: 16 },
  data: [[4, 4], [4, 4], [4, 4], [4, 4], [6, 6], [4, 4], [8, 9], [18, 17], [8, 9]], // [fecha, otro]
  dataDefault: [8, 9],
  trailingHeader: 5,
  trailing: 9,
  widthAB: 35.6640625,
  widths: [21, 14.88671875, 18.5546875, 23.6640625, 47.88671875, 15.44140625, 21.5546875, 23.44140625, 20.21875],
  widthDefault: 19.44140625,
  tableDxf: [33, 32, 31, 30, 29, 28, 27, 26, 25, 24, 23],
};
const S2 = {
  a1: 7, title: [34, 35, 36], subtitle: [37, 38, 39], a3: 40, b3: 41, a4: 41, header: 5,
  name: 3, date: 8, other: 9,
  widths: [30.88671875, 26.21875, 19.88671875, 20.21875, 19.44140625], widthDefault: 19.44140625,
  minSlots: 4, minRows: 25,
};

const IMAGE_TYPES = { jpeg: 'image/jpeg', jpg: 'image/jpeg', png: 'image/png', gif: 'image/gif', bmp: 'image/bmp' };

export function colName(i) {
  let s = '';
  let n = i + 1;
  while (n) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

// eslint-disable-next-line no-control-regex
const clean = (s) => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
const esc = (s) => clean(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = (s) => esc(s).replace(/"/g, '&quot;');
const tEl = (s) => (/^[\s]|[\s]$|\n/.test(s) ? `<t xml:space="preserve">${esc(s)}</t>` : `<t>${esc(s)}</t>`);

function sharedStrings() {
  const index = new Map();
  const list = [];
  return {
    id(s) {
      const k = clean(s);
      if (!index.has(k)) { index.set(k, list.length); list.push(k); }
      return index.get(k);
    },
    xml() {
      return `${HEAD}<sst xmlns="${MAIN_NS}" count="${list.length}" uniqueCount="${list.length}">${list.map(s => `<si>${tEl(s)}</si>`).join('')}</sst>`;
    },
  };
}

function cellXml(ref, style, value, ss) {
  const s = style ? ` s="${style}"` : '';
  if (value === undefined || value === null || value === '') return `<c r="${ref}"${s}/>`;
  if (typeof value === 'object' && value.t === 'd') return `<c r="${ref}"${s}><v>${isoToSerial(value.v)}</v></c>`;
  const text = typeof value === 'object' ? value.v : value;
  return `<c r="${ref}"${s} t="s"><v>${ss.id(text)}</v></c>`;
}

// Agrupa índices de columna consecutivos en rangos 'C2:F9 H2:H9'.
function ranges(indices, lastRow) {
  const out = [];
  let start = null;
  let prev = null;
  for (const i of [...indices].sort((a, b) => a - b)) {
    if (start === null) { start = i; prev = i; continue; }
    if (i === prev + 1) { prev = i; continue; }
    out.push([start, prev]); start = i; prev = i;
  }
  if (start !== null) out.push([start, prev]);
  return out.map(([a, b]) => `${colName(a)}2:${colName(b)}${lastRow}`).join(' ');
}

// Encabezados únicos y no vacíos (Excel lo exige en las tablas).
function uniqueHeaders(headers) {
  const seen = new Set();
  return headers.map((h, i) => {
    let base = clean(h).trim() || `Columna${i + 1}`;
    let name = base;
    for (let n = 2; seen.has(name.toLowerCase()); n += 1) name = `${base} ${n}`;
    seen.add(name.toLowerCase());
    return name;
  });
}

function commentsXml(notes, author) {
  const rPr = (bold) => `<rPr>${bold ? '<b/>' : ''}<sz val="9"/><color indexed="81"/><rFont val="Tahoma"/><family val="2"/></rPr>`;
  const list = notes.map(({ ref, text }) => {
    const runs = author
      ? `<r>${rPr(true)}<t>${esc(author)}:</t></r><r>${rPr(false)}<t xml:space="preserve">\n${esc(text)}</t></r>`
      : `<r>${rPr(false)}${tEl(text)}</r>`;
    return `<comment ref="${ref}" authorId="0"><text>${runs}</text></comment>`;
  }).join('');
  return `${HEAD}<comments xmlns="${MAIN_NS}"><authors><author>${esc(author)}</author></authors><commentList>${list}</commentList></comments>`;
}

function vmlXml(notes, block) {
  const shapes = notes.map(({ row, col }, i) => `<v:shape id="_x0000_s${block * 1024 + 1 + i}" type="#_x0000_t202" style="position:absolute;margin-left:80pt;margin-top:2pt;width:190.2pt;height:58.8pt;z-index:${i + 1};visibility:hidden" fillcolor="infoBackground [80]" strokecolor="none [81]" o:insetmode="auto"><v:fill color2="infoBackground [80]"/><v:shadow color="none [81]" obscured="t"/><v:path o:connecttype="none"/><v:textbox style="mso-direction-alt:auto"><div style="text-align:left"></div></v:textbox><x:ClientData ObjectType="Note"><x:MoveWithCells/><x:SizeWithCells/><x:Anchor>${col + 1}, 15, ${Math.max(row - 2, 0)}, 10, ${col + 3}, 15, ${row + 2}, 4</x:Anchor><x:AutoFill>False</x:AutoFill><x:Row>${row - 1}</x:Row><x:Column>${col}</x:Column></x:ClientData></v:shape>`).join('');
  return `<xml xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><o:shapelayout v:ext="edit"><o:idmap v:ext="edit" data="${block}"/></o:shapelayout><v:shapetype id="_x0000_t202" coordsize="21600,21600" o:spt="202" path="m,l,21600r21600,l21600,xe"><v:stroke joinstyle="miter"/><v:path gradientshapeok="t" o:connecttype="rect"/></v:shapetype>${shapes}</xml>`;
}

const relsXml = (rels) => `${HEAD}<Relationships xmlns="${PKG_REL_NS}">${rels.map(r => `<Relationship Id="${r.id}" Type="${r.type}" Target="${r.target}"/>`).join('')}</Relationships>`;

function pilotsSheet(state, ss) {
  const cols = state.pilotColumns;
  const n = state.pilots.length;
  const lastRow = Math.max(n + 1, 2);
  const lastCol = cols.length + 1; // A=0, B=1, C.. columnas
  const trailing = lastCol + 1;
  const headers = uniqueHeaders(['Nombre y apellidos', state.meta.unitHeader || 'Columna1', ...cols.map(c => c.header)]);
  const notes = [];
  const addNote = (row, col, text) => { if (text) notes.push({ ref: `${colName(col)}${row}`, row, col, text }); };

  const colsXml = [
    `<col min="1" max="1" width="${S1.widthAB}" customWidth="1"/>`,
    `<col min="2" max="2" width="${S1.widthAB}" customWidth="1"/>`,
    ...cols.map((_, i) => `<col min="${i + 3}" max="${i + 3}" width="${S1.widths[i] ?? S1.widthDefault}" customWidth="1"/>`),
    `<col min="${trailing + 1}" max="${trailing + 1}" width="${S1.widthDefault}" customWidth="1"/>`,
  ].join('');

  const head = [
    cellXml('A1', S1.headerAB, headers[0], ss),
    cellXml('B1', S1.headerAB, headers[1], ss),
    ...cols.map((_, i) => cellXml(`${colName(i + 2)}1`, S1.header[i] ?? S1.headerDefault, headers[i + 2], ss)),
    cellXml(`${colName(trailing)}1`, S1.trailingHeader, undefined, ss),
  ];
  if (trailing < HELPER_COL) head.push(cellXml(`${colName(HELPER_COL)}1`, 0, SOLO_TEORICO, ss));
  const rows = [`<row r="1" ht="43.8" customHeight="1">${head.join('')}</row>`];

  for (let r = 2; r <= lastRow; r += 1) {
    const p = state.pilots[r - 2];
    const status = p ? p.status : STATUS.ACTIVO;
    const nameStyle = S1.name[status] ?? S1.name[STATUS.ACTIVO];
    const cells = [cellXml(`A${r}`, nameStyle, p?.name, ss), cellXml(`B${r}`, nameStyle, p?.unit, ss)];
    if (p) { addNote(r, 0, p.notes?.name); addNote(r, 1, p.notes?.unit); }
    cols.forEach((c, i) => {
      const v = p?.values[c.id];
      const [sd, so] = S1.data[i] ?? S1.dataDefault;
      cells.push(cellXml(`${colName(i + 2)}${r}`, v && v.t === 'd' ? sd : so, v, ss));
      if (p) addNote(r, i + 2, p.cellNotes[c.id]);
    });
    cells.push(cellXml(`${colName(trailing)}${r}`, S1.trailing, undefined, ss));
    rows.push(`<row r="${r}" ht="25.05" customHeight="1">${cells.join('')}</row>`);
  }

  const expiry = cols.map((c, i) => (c.kind === 'expiry' ? i + 2 : -1)).filter(i => i >= 0);
  const choice = cols.map((c, i) => (c.kind === 'choice' ? i + 2 : -1)).filter(i => i >= 0);
  let cf = '';
  if (expiry.length) {
    const sq = ranges(expiry, lastRow);
    const tl = sq.split(':')[0];
    cf += `<conditionalFormatting sqref="${sq}"><cfRule type="expression" dxfId="17" priority="1"><formula>${tl}&lt;TODAY()</formula></cfRule><cfRule type="expression" dxfId="16" priority="2"><formula>${tl}-TODAY()&lt;=120</formula></cfRule><cfRule type="expression" dxfId="15" priority="3"><formula>${tl}&gt;TODAY()</formula></cfRule></conditionalFormatting>`;
  }
  let dv = '';
  if (choice.length) {
    const sq = ranges(choice, lastRow);
    if (trailing < HELPER_COL) cf += `<conditionalFormatting sqref="${sq}"><cfRule type="cellIs" dxfId="8" priority="4" operator="equal"><formula>$AM$1</formula></cfRule></conditionalFormatting>`;
    dv = `<dataValidations count="1"><dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" sqref="${sq}"><formula1>${esc(STS_LIST)}</formula1></dataValidation></dataValidations>`;
  }

  const sheetRels = [{ id: 'rId1', type: `${REL}/table`, target: '../tables/table1.xml' }];
  let legacy = '';
  if (notes.length) {
    sheetRels.push({ id: 'rId2', type: `${REL}/vmlDrawing`, target: '../drawings/vmlDrawing1.vml' });
    sheetRels.push({ id: 'rId3', type: `${REL}/comments`, target: '../comments1.xml' });
    legacy = '<legacyDrawing r:id="rId2"/>';
  }
  const dimEnd = trailing < HELPER_COL ? colName(HELPER_COL) : colName(trailing);
  const sheet = `${HEAD}<worksheet xmlns="${MAIN_NS}" xmlns:r="${R_NS}"><dimension ref="A1:${dimEnd}${lastRow}"/><sheetViews><sheetView tabSelected="1" zoomScale="96" zoomScaleNormal="96" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews><sheetFormatPr baseColWidth="10" defaultColWidth="8.88671875" defaultRowHeight="25.05" customHeight="1"/><cols>${colsXml}</cols><sheetData>${rows.join('')}</sheetData>${cf}${dv}<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="portrait"/>${legacy}<tableParts count="1"><tablePart r:id="rId1"/></tableParts></worksheet>`;

  const tableRef = `A1:${colName(lastCol)}${lastRow}`;
  const tableCols = headers.map((h, i) => `<tableColumn id="${i + 1}" name="${escAttr(h)}"${S1.tableDxf[i] !== undefined ? ` dataDxfId="${S1.tableDxf[i]}"` : ''}/>`).join('');
  const table = `${HEAD}<table xmlns="${MAIN_NS}" id="1" name="Tabla1" displayName="Tabla1" ref="${tableRef}" totalsRowShown="0" tableBorderDxfId="34"><autoFilter ref="${tableRef}"/><tableColumns count="${lastCol + 1}">${tableCols}</tableColumns><tableStyleInfo name="TableStyleMedium2" showFirstColumn="0" showLastColumn="0" showRowStripes="1" showColumnStripes="0"/></table>`;

  return { sheet, table, rels: relsXml(sheetRels), notes };
}

function acuSheet(state, ss) {
  const cols = state.acuColumns;
  const slots = Math.max(S2.minSlots, cols.length);
  const last = slots; // índice de la última columna (A=0)
  const L = colName(last);
  const lastRow = Math.max(S2.minRows, state.acu.length + 4);
  const notes = [];
  const addNote = (row, col, text) => { if (text) notes.push({ ref: `${colName(col)}${row}`, row, col, text }); };
  const span = (row, styles, first) => Array.from({ length: slots }, (_, i) => {
    const style = i === 0 ? styles[0] : i === slots - 1 ? styles[2] : styles[1];
    return cellXml(`${colName(i + 1)}${row}`, style, i === 0 ? first : undefined, ss);
  }).join('');

  const rows = [
    `<row r="1" ht="90.6" customHeight="1">${cellXml('A1', S2.a1, undefined, ss)}${span(1, S2.title, state.meta.acuTitle)}</row>`,
    `<row r="2" ht="24.6" customHeight="1">${cellXml('A2', S2.subtitle[0], state.meta.acuSubtitle, ss)}${Array.from({ length: slots }, (_, i) => cellXml(`${colName(i + 1)}2`, i === slots - 1 ? S2.subtitle[2] : S2.subtitle[1], undefined, ss)).join('')}</row>`,
    `<row r="3" ht="32.4" customHeight="1">${cellXml('A3', S2.a3, 'Nombre y apellidos', ss)}${Array.from({ length: slots }, (_, i) => cellXml(`${colName(i + 1)}3`, S2.b3, i === 0 ? 'FORMACIONES' : undefined, ss)).join('')}</row>`,
    `<row r="4" ht="31.2" customHeight="1">${cellXml('A4', S2.a4, undefined, ss)}${Array.from({ length: slots }, (_, i) => cellXml(`${colName(i + 1)}4`, S2.header, cols[i]?.header, ss)).join('')}</row>`,
  ];
  for (let r = 5; r <= lastRow; r += 1) {
    const p = state.acu[r - 5];
    const cells = [cellXml(`A${r}`, S2.name, p?.name, ss)];
    if (p) addNote(r, 0, p.nameNote);
    for (let i = 0; i < slots; i += 1) {
      const c = cols[i];
      const v = p && c ? p.values[c.id] : undefined;
      cells.push(cellXml(`${colName(i + 1)}${r}`, v && v.t === 'd' ? S2.date : S2.other, v, ss));
      if (p && c) addNote(r, i + 1, p.cellNotes[c.id]);
    }
    rows.push(`<row r="${r}" ht="25.05" customHeight="1">${cells.join('')}</row>`);
  }

  const colsXml = Array.from({ length: slots + 1 }, (_, i) => `<col min="${i + 1}" max="${i + 1}" width="${S2.widths[i] ?? S2.widthDefault}" customWidth="1"/>`).join('');
  const filterCols = Array.from({ length: slots - 1 }, (_, i) => `<filterColumn colId="${i + 1}" showButton="0"/>`).join('');
  const rels = [];
  let drawing = '';
  let legacy = '';
  if (state.meta.logo) {
    rels.push({ id: 'rId1', type: `${REL}/drawing`, target: '../drawings/drawing1.xml' });
    drawing = '<drawing r:id="rId1"/>';
  }
  if (notes.length) {
    rels.push({ id: 'rId2', type: `${REL}/vmlDrawing`, target: '../drawings/vmlDrawing2.vml' });
    rels.push({ id: 'rId3', type: `${REL}/comments`, target: '../comments2.xml' });
    legacy = '<legacyDrawing r:id="rId2"/>';
  }
  const sheet = `${HEAD}<worksheet xmlns="${MAIN_NS}" xmlns:r="${R_NS}"><dimension ref="A1:${L}${lastRow}"/><sheetViews><sheetView workbookViewId="0"><selection activeCell="A5" sqref="A5"/></sheetView></sheetViews><sheetFormatPr baseColWidth="10" defaultColWidth="8.88671875" defaultRowHeight="25.05" customHeight="1"/><cols>${colsXml}</cols><sheetData>${rows.join('')}</sheetData><autoFilter ref="A3:${L}4">${filterCols}</autoFilter><mergeCells count="4"><mergeCell ref="B1:${L}1"/><mergeCell ref="A2:${L}2"/><mergeCell ref="A3:A4"/><mergeCell ref="B3:${L}3"/></mergeCells><pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>${drawing}${legacy}</worksheet>`;
  return { sheet, rels: rels.length ? relsXml(rels) : null, notes, filterRef: `$A$3:$${L}$4` };
}

const DRAWING = `${HEAD}<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><xdr:twoCellAnchor editAs="oneCell"><xdr:from><xdr:col>0</xdr:col><xdr:colOff>396240</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>45720</xdr:rowOff></xdr:from><xdr:to><xdr:col>0</xdr:col><xdr:colOff>1455420</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>1104900</xdr:rowOff></xdr:to><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="Imagen 1"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip xmlns:r="${R_NS}" r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="396240" y="45720"/><a:ext cx="1059180" cy="1059180"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:twoCellAnchor></xdr:wsDr>`;

export async function exportWorkbook(state) {
  const ss = sharedStrings();
  const p = pilotsSheet(state, ss);
  const a = acuSheet(state, ss);
  const author = state.meta.noteAuthor || '';
  const logo = state.meta.logo && IMAGE_TYPES[state.meta.logo.ext] ? state.meta.logo : null;
  const logoExt = logo ? logo.ext : null;
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const sheetPath = (s) => `'${s.replace(/'/g, "''")}'`;

  const types = [
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '<Default Extension="xml" ContentType="application/xml"/>',
    `<Default Extension="vml" ContentType="${CT}.vmlDrawing"/>`,
    logo ? `<Default Extension="${logoExt}" ContentType="${IMAGE_TYPES[logoExt]}"/>` : '',
    `<Override PartName="/xl/workbook.xml" ContentType="${CT}.spreadsheetml.sheet.main+xml"/>`,
    `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="${CT}.spreadsheetml.worksheet+xml"/>`,
    `<Override PartName="/xl/worksheets/sheet2.xml" ContentType="${CT}.spreadsheetml.worksheet+xml"/>`,
    `<Override PartName="/xl/theme/theme1.xml" ContentType="${CT}.theme+xml"/>`,
    `<Override PartName="/xl/styles.xml" ContentType="${CT}.spreadsheetml.styles+xml"/>`,
    `<Override PartName="/xl/sharedStrings.xml" ContentType="${CT}.spreadsheetml.sharedStrings+xml"/>`,
    `<Override PartName="/xl/tables/table1.xml" ContentType="${CT}.spreadsheetml.table+xml"/>`,
    p.notes.length ? `<Override PartName="/xl/comments1.xml" ContentType="${CT}.spreadsheetml.comments+xml"/>` : '',
    a.notes.length ? `<Override PartName="/xl/comments2.xml" ContentType="${CT}.spreadsheetml.comments+xml"/>` : '',
    logo ? `<Override PartName="/xl/drawings/drawing1.xml" ContentType="${CT}.drawing+xml"/>` : '',
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>',
    `<Override PartName="/docProps/app.xml" ContentType="${CT}.extended-properties+xml"/>`,
  ].join('');

  const zip = new globalThis.JSZip();
  zip.file('[Content_Types].xml', `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${types}</Types>`);
  zip.file('_rels/.rels', relsXml([
    { id: 'rId3', type: `${REL}/extended-properties`, target: 'docProps/app.xml' },
    { id: 'rId2', type: 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties', target: 'docProps/core.xml' },
    { id: 'rId1', type: `${REL}/officeDocument`, target: 'xl/workbook.xml' },
  ]));
  zip.file('docProps/core.xml', `${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:creator>${esc(author)}</dc:creator><cp:lastModifiedBy>${esc(author)}</cp:lastModifiedBy><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`);
  zip.file('docProps/app.xml', `${HEAD}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Application>Microsoft Excel</Application><DocSecurity>0</DocSecurity><ScaleCrop>false</ScaleCrop><HeadingPairs><vt:vector size="2" baseType="variant"><vt:variant><vt:lpstr>Hojas de cálculo</vt:lpstr></vt:variant><vt:variant><vt:i4>2</vt:i4></vt:variant></vt:vector></HeadingPairs><TitlesOfParts><vt:vector size="2" baseType="lpstr"><vt:lpstr>${esc(PILOTS_SHEET)}</vt:lpstr><vt:lpstr>${esc(ACU_SHEET)}</vt:lpstr></vt:vector></TitlesOfParts><Company></Company><LinksUpToDate>false</LinksUpToDate><SharedDoc>false</SharedDoc><HyperlinksChanged>false</HyperlinksChanged><AppVersion>16.0300</AppVersion></Properties>`);
  zip.file('xl/workbook.xml', `${HEAD}<workbook xmlns="${MAIN_NS}" xmlns:r="${R_NS}"><workbookPr/><bookViews><workbookView xWindow="0" yWindow="0" windowWidth="29040" windowHeight="15720"/></bookViews><sheets><sheet name="${escAttr(PILOTS_SHEET)}" sheetId="1" r:id="rId1"/><sheet name="${escAttr(ACU_SHEET)}" sheetId="2" r:id="rId2"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="1" hidden="1">${esc(sheetPath(ACU_SHEET))}!${a.filterRef}</definedName></definedNames><calcPr calcId="191029"/></workbook>`);
  zip.file('xl/_rels/workbook.xml.rels', relsXml([
    { id: 'rId1', type: `${REL}/worksheet`, target: 'worksheets/sheet1.xml' },
    { id: 'rId2', type: `${REL}/worksheet`, target: 'worksheets/sheet2.xml' },
    { id: 'rId3', type: `${REL}/theme`, target: 'theme/theme1.xml' },
    { id: 'rId4', type: `${REL}/styles`, target: 'styles.xml' },
    { id: 'rId5', type: `${REL}/sharedStrings`, target: 'sharedStrings.xml' },
  ]));
  zip.file('xl/styles.xml', TEMPLATE['xl/styles.xml']);
  zip.file('xl/theme/theme1.xml', TEMPLATE['xl/theme/theme1.xml']);
  zip.file('xl/worksheets/sheet1.xml', p.sheet);
  zip.file('xl/worksheets/_rels/sheet1.xml.rels', p.rels);
  zip.file('xl/tables/table1.xml', p.table);
  if (p.notes.length) {
    zip.file('xl/comments1.xml', commentsXml(p.notes, author));
    zip.file('xl/drawings/vmlDrawing1.vml', vmlXml(p.notes, 1));
  }
  zip.file('xl/worksheets/sheet2.xml', a.sheet);
  if (a.rels) zip.file('xl/worksheets/_rels/sheet2.xml.rels', a.rels);
  if (a.notes.length) {
    zip.file('xl/comments2.xml', commentsXml(a.notes, author));
    zip.file('xl/drawings/vmlDrawing2.vml', vmlXml(a.notes, 2));
  }
  if (logo) {
    zip.file('xl/drawings/drawing1.xml', DRAWING);
    zip.file('xl/drawings/_rels/drawing1.xml.rels', relsXml([{ id: 'rId1', type: `${REL}/image`, target: `../media/image1.${logoExt}` }]));
    zip.file(`xl/media/image1.${logoExt}`, logo.base64, { base64: true });
  }
  zip.file('xl/sharedStrings.xml', ss.xml());
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}
