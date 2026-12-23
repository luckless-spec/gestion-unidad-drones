// Lee el Excel que genera la propia app y lo convierte en los datos de la flota. Las columnas se buscan por su título.
function leeLibro(wb) {
  const avisos = [], plano = v => v == null ? '' : typeof v !== 'object' || v instanceof Date ? v : v.richText ? v.richText.map(r => r.text).join('') : 'result' in v ? plano(v.result) : 'text' in v ? plano(v.text) : '';
  const clave = s => String(plano(s)).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
  function filas(nombre) {
    const ws = wb.worksheets.find(w => clave(w.name) === clave(nombre)); if (!ws) return null;
    let cab = null; const r = [];
    ws.eachRow((row, i) => {
      const v = []; row.eachCell({ includeEmpty: true }, (c, k) => v[k] = plano(c.value));
      if (!cab) { const t = v.map(clave); if (['Nº DRON', 'CODIGO', 'FECHA'].map(clave).some(k => t.includes(k)) && t.length > 2) cab = t; return; }
      if (v.every(x => x === '' || x == null)) return;
      r.push({ i, v: k => { const j = cab.indexOf(clave(k)); const x = j < 0 ? '' : v[j] ?? ''; return typeof x === 'string' ? x.trim() : x; } });
    });
    return cab ? r : null;
  }
  const txt = x => x instanceof Date ? L.fecha(iso(x)) : String(x ?? '');
  const iso = x => {
    if (x instanceof Date) return isNaN(x) ? null : x.toISOString().slice(0, 10);
    const m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(String(x)); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    return /^\d{4}-\d\d-\d\d$/.test(x) ? x : null;
  };
  const si = x => ['SI', 'S', 'X', 'TRUE', 'VERDADERO', '1'].includes(clave(x));
  const modelo = (x, donde) => { const s = clave(x), m = /350/.test(s) ? 'Matrice 350 RTK' : /4\s?TD/.test(s) ? 'Matrice 4TD' : /MAVIC|3T/.test(s) ? 'Mavic 3T' : null; if (!m) avisos.push(`${donde}: modelo «${txt(x)}» desconocido; se pone Mavic 3T.`); return m || 'Mavic 3T'; };
  const UNIDADES = L.ASIGNACIONES.flatMap(g => g[1]);
  const unidad = (x, donde) => { const s = clave(x), u = UNIDADES.find(a => clave(a) === s) || UNIDADES.find(a => clave(a) === 'UTV ' + s); if (!u) avisos.push(`${donde}: unidad «${txt(x)}» desconocida; se pone Sección de Coordinación.`); return u || 'Sección de Coordinación'; };
  const averia = (f, donde, suf = '') => {
    if (clave(f.v('ESTADO' + suf)) !== 'INUTILIZADA') return null;
    const s = clave(f.v('ACCIÓN' + suf)), a = L.ACCIONES.find(x => clave(x) === s); let nota = txt(f.v('DETALLE' + (suf || ' AVERÍA')));
    if (!s || s === clave('Falta elegir la acción')) return { accion: '', desde: iso(f.v('DESDE' + suf)) || L.hoyISO(), nota };
    if (!a) { avisos.push(`${donde}: acción «${txt(f.v('ACCIÓN' + suf))}» desconocida; revísala.`); nota = [txt(f.v('ACCIÓN' + suf)), nota].filter(Boolean).join(' · '); }
    return { accion: a || L.ACCIONES[0], desde: iso(f.v('DESDE' + suf)) || L.hoyISO(), nota };
  };
  const hd = filas('Control_UAS'), hm = filas('Mandos'), hb = filas('Baterías');
  if (!hd || !hm || !hb) throw new Error('Este archivo no es el Excel de la app: faltan las hojas Control_UAS, Mandos o Baterías. Descárgalo desde el botón «Descargar Excel» y no cambies los nombres de las hojas.');
  const drones = {}, porN = {};
  for (const f of hd) {
    const n = Math.floor(+f.v('Nº DRON')), d = `Fila ${f.i} de drones`;
    if (!(n > 0)) { avisos.push(`${d}: sin número de dron; no se carga.`); continue; }
    if (porN[n]) { avisos.push(`${d}: el dron ${n} está repetido; se conserva el primero.`); continue; }
    const id = porN[n] = 'd' + String(n).padStart(3, '0'), q = 'Dron ' + n;
    drones[id] = { n, modelo: modelo(f.v('MODELO'), q), serie: L.normaliza(txt(f.v('Nº SERIE AERONAVE'))), serie2: L.normaliza(txt(f.v('OTRO Nº SERIE'))), asignado: unidad(f.v('ASIGNADO A'), q), activacion: iso(f.v('FECHA ACTIVACIÓN')), correo: txt(f.v('CORREO ACTIVACIÓN')), care: iso(f.v('VIGENCIA DJI CARE')), dri: si(f.v('DRI ACTIVADO')), pass: txt(f.v('PASSWORD ACTIVACIÓN')), paracaidas: si(f.v('PARACAÍDAS')), paraSerie: L.normaliza(txt(f.v('Nº SERIE PARACAÍDAS'))), paraCaduca: iso(f.v('CADUCIDAD PARACAÍDAS')), fts: si(f.v('FTS')), ftsSerie: L.normaliza(txt(f.v('Nº SERIE FTS'))), averia: averia(f, q), paraAveria: averia(f, q + ' (paracaídas)', ' PARACAÍDAS'), ftsAveria: averia(f, q + ' (FTS)', ' FTS'), notas: txt(f.v('OBSERVACIONES')) };
  }
  const refs = {};
  for (const id in drones) refs['DRON ' + drones[id].n] = id;
  function equipos(hoja, letra, anch, que) {
    const r = {};
    for (const f of hoja) {
      const k = +(/\d+/.exec(txt(f.v('CÓDIGO'))) || [0])[0], dn = txt(f.v('Nº DRON'));
      if (!(k > 0)) { avisos.push(`Fila ${f.i} de ${que}: sin código; no se carga.`); continue; }
      const id = letra.toLowerCase() + String(k).padStart(3, '0'), cod = `${letra}-${String(k).padStart(anch, '0')}`;
      if (r[id]) { avisos.push(`${cod} está repetido; se conserva el primero.`); continue; }
      const s = txt(f.v('Nº SERIE')), dron = porN[dn] || null;
      if (!dron && dn && clave(dn) !== 'RESERVA') avisos.push(`${cod}: el dron ${dn} no existe; queda en reserva.`);
      r[id] = { cod, modelo: modelo(f.v('PARA MODELO'), cod), serie: clave(s) === 'PENDIENTE' ? '' : L.normaliza(s), dron, averia: averia(f, cod), notas: txt(f.v('OBSERVACIONES')) };
      refs[cod] = id;
    }
    return r;
  }
  const mandos = equipos(hm, 'M', 2, 'mandos'), baterias = equipos(hb, 'B', 3, 'baterías');
  const st = { drones, mandos, baterias };
  for (const d of L.duplicados(st)) avisos.push(`El número ${d.serie} está repetido en ${d.equipos.map(e => st[e.col][e.id].cod || 'Dron ' + st[e.col][e.id].n).join(' y ')}.`);
  const historial = (filas('Historial') || []).filter(f => f.v('FECHA') instanceof Date && f.v('CAMBIO')).map((f, i) => {
    const t = f.v('FECHA').getTime(); // la hora se guardó como hora local
    return { id: 'i' + String(i).padStart(5, '0'), t: t + new Date(t).getTimezoneOffset() * 6e4, txt: txt(f.v('CAMBIO')), refs: txt(f.v('EQUIPOS')).split(',').map(s => refs[s.trim().toUpperCase()]).filter(Boolean) };
  });
  return { ...st, historial, avisos };
}
if (typeof module !== 'undefined') module.exports = leeLibro;
