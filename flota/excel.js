// Libro de Excel con toda la flota.
async function creaExcel(st, historial) {
  await Escaner.carga(typeof LIBS !== 'undefined' ? LIBS.exceljs : 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js');
  const wb = new ExcelJS.Workbook(), si = b => b ? 'SÍ' : 'NO', dia = s => s ? new Date(s + 'T00:00:00Z') : '';
  wb.creator = 'Control de drones'; wb.created = new Date();
  const img = async n => wb.addImage({ buffer: await (await fetch(n)).arrayBuffer(), extension: 'png' });
  let logos = null; try { logos = [await img('escudo.png'), await img('logo.png')]; } catch { /* sin logos si no hay red */ }
  const nd = id => id && st.drones[id] ? st.drones[id].n : '';
  const ref = id => { const x = st.drones[id] || st.mandos[id] || st.baterias[id]; return x && (x.cod || 'Dron ' + x.n); };
  const av = (x, k = 'averia') => { const a = x[k]; return a ? ['Inutilizada', a.accion || 'Falta elegir la acción', dia(a.desde), a.nota] : ['Operativa', '', '', '']; };
  const avX = (hay, x, k) => hay ? av(x, k) : ['', '', '', ''];
  const AV = [['ESTADO', 13], ['ACCIÓN', 44], ['DESDE', 12], ['DETALLE AVERÍA', 34]];
  const AVX = n => [['ESTADO ' + n, 14], ['ACCIÓN ' + n, 40], ['DESDE ' + n, 13], ['DETALLE ' + n, 30]];
  function hoja(nombre, cols, filas) {
    const ws = wb.addWorksheet(nombre, { views: [{ state: 'frozen', ySplit: 3 }], pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '3:3' } });
    cols.forEach((c, i) => ws.getColumn(i + 1).width = c[1]);
    ws.getRow(1).height = 66;
    if (logos) { ws.addImage(logos[0], { tl: { col: 0.1, row: 0.05 }, ext: { width: 78, height: 80 } }); ws.addImage(logos[1], { tl: { col: cols[1][1] > 50 ? 1.02 : 1.55, row: 0.05 }, ext: { width: 80, height: 80 } }); }
    const tit = ws.getCell(cols[1][1] > 50 ? 'B1' : 'D1'); tit.value = `Unidad de Drones · Agentes del Medio Natural · ${nombre}`; tit.font = { bold: true, size: 16 }; tit.alignment = { vertical: 'middle', indent: cols[1][1] > 50 ? 12 : 0 };
    ws.getCell('A2').value = 'Actualizado el ' + L.fecha(L.hoyISO());
    const cab = ws.getRow(3); cab.values = cols.map(c => c[0]); cab.height = 32;
    cab.eachCell(c => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F5733' } }; c.alignment = { wrapText: true, vertical: 'middle' }; });
    for (const f of filas) {
      const r = ws.addRow(f.v);
      for (let i = 1; i <= cols.length; i++) {
        const c = r.getCell(i); c.alignment = { vertical: 'top', wrapText: true, horizontal: 'left' }; c.border = { bottom: { style: 'thin', color: { argb: 'FFC9D5C9' } } };
        if (c.value instanceof Date) c.numFmt = f.hora ? 'dd/mm/yyyy hh:mm' : 'dd/mm/yyyy';
        if (f.mal || f.marca?.some(m => cols[i - 1][0].endsWith(m))) { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8C7C5' } }; if (cols[i - 1][0].startsWith('ESTADO') && c.value === 'Inutilizada') c.font = { bold: true, color: { argb: 'FFC4161C' } }; }
      }
    }
    ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3 + Math.max(filas.length, 1), column: cols.length } };
  }
  hoja('Control_UAS', [['Nº DRON', 9], ['MODELO', 17], ['ASIGNADO A', 25], ['Nº SERIE AERONAVE', 25], ['OTRO Nº SERIE', 14], ['Nº SERIE MANDO', 19], ['Nº BATERÍAS', 11], ['BATERÍAS OPERATIVAS', 12], ['PARACAÍDAS', 13], ['Nº SERIE PARACAÍDAS', 18], ['CADUCIDAD PARACAÍDAS', 14], ...AVX('PARACAÍDAS'), ['FTS', 7], ['Nº SERIE FTS', 18], ...AVX('FTS'), ...AV, ['FECHA ACTIVACIÓN', 13], ['CORREO ACTIVACIÓN', 31], ['VIGENCIA DJI CARE', 13], ['DRI ACTIVADO', 11], ['PASSWORD ACTIVACIÓN', 28], ['OBSERVACIONES', 34]],
    L.lista(st, 'drones').map(d => {
      const b = L.de(st, 'baterias', d.id);
      return { mal: d.averia, marca: L.extras(d).filter(x => x.averia).map(x => x.nombre.toUpperCase()), v: [d.n, d.modelo, d.asignado, d.serie, d.serie2, L.de(st, 'mandos', d.id).map(m => m.serie || m.cod).join(', '), b.length, b.filter(x => !x.averia).length, si(d.paracaidas), d.paracaidas ? d.paraSerie : '', d.paracaidas ? dia(d.paraCaduca) : '', ...avX(d.paracaidas, d, 'paraAveria'), si(d.fts), d.fts ? d.ftsSerie : '', ...avX(d.fts, d, 'ftsAveria'), ...av(d), dia(d.activacion), d.correo, dia(d.care), si(d.dri), d.pass, d.notas] };
    }));
  for (const [col, nombre] of [['mandos', 'Mandos'], ['baterias', 'Baterías']])
    hoja(nombre, [['CÓDIGO', 10], ['PARA MODELO', 17], ['Nº SERIE', 23], ['Nº DRON', 10], ['ASIGNADO A', 25], ...AV, ['OBSERVACIONES', 34]],
      L.lista(st, col).map(x => ({ mal: x.averia, v: [x.cod, x.modelo, x.serie || 'PENDIENTE', nd(x.dron) || 'Reserva', st.drones[x.dron]?.asignado || '', ...av(x), x.notas] })));
  hoja('Averías', [['EQUIPO', 14], ['MODELO', 17], ['Nº SERIE', 25], ['Nº DRON', 10], ['ASIGNADO A', 25], ...AV],
    L.COLS.flatMap(col => L.lista(st, col).filter(x => x.averia).map(x => { const d = col === 'drones' ? x : st.drones[x.dron]; return { mal: true, v: [x.cod || 'Dron ' + x.n, x.modelo, x.serie, d?.n ?? 'Reserva', d?.asignado || '', ...av(x)] }; })).concat(L.lista(st, 'drones').flatMap(d => L.extras(d).filter(x => x.averia).map(x => ({ mal: true, v: [x.nombre, d.modelo, x.serie, d.n, d.asignado, ...av(x)] })))));
  hoja('Historial', [['FECHA', 18], ['CAMBIO', 110], ['EQUIPOS', 24]], historial.map(h => ({ hora: true, v: [new Date(h.t - new Date(h.t).getTimezoneOffset() * 6e4), h.txt, (h.refs || []).map(ref).filter(Boolean).join(', ')] })));
  return wb.xlsx.writeBuffer();
}
