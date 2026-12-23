{
const $ = s => document.querySelector(s), ficha = $('#ficha'), vista = $('#vista'), barra = $('#barra');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const TABS = [['inicio', 'Tablero'], ['drones', 'Drones'], ['mandos', 'Mandos'], ['baterias', 'Baterías'], ['averias', 'Averías'], ['historial', 'Historial']];
const UNO = { drones: 'Dron', mandos: 'Mando', baterias: 'Batería' };
const LOCAL = typeof Local !== 'undefined' ? Local : null; // solo en la versión independiente
let db, sample, downloads, conFotos = false;
let base = { drones: null, mandos: null, baterias: null }, st = { drones: {}, mandos: {}, baterias: {} }, hist = [];
let cola = [], enviando = false, tab = 'inicio', filtro = {}, pila = [], repes = [], scan = null, verPass = false, vacio = false;

/* ---------- guardar y sincronizar ---------- */
const listo = () => L.COLS.every(c => base[c]);
try { cola = JSON.parse(localStorage.getItem('gestion-udr-cola') || '[]'); } catch { cola = []; }
const guardaCola = () => { try { localStorage.setItem('gestion-udr-cola', JSON.stringify(cola)); } catch { /* sin almacenamiento local */ } };
function recalcula() {
  let r = { drones: base.drones || {}, mandos: base.mandos || {}, baterias: base.baterias || {} };
  for (const c of cola) if (c.patch) r = L.aplica(r, c.patch);
  st = r;
  repes = L.duplicados(st);
}
function estado(txt) { $('#estado').textContent = txt; }
function pintaEstado(aviso) {
  if (aviso) return estado(aviso);
  if (!listo()) return;
  estado(cola.length ? 'Guardando…' : LOCAL ? 'Guardado en este dispositivo' : 'Todo guardado');
}
function cambia(patch, txt, refs, { deshacer = true, quieto = false } = {}) {
  if (!listo()) return avisa('Espera a que carguen los datos.');
  const inv = L.inverso(st, patch), t = Date.now(), id = 'h' + t + Math.random().toString(36).slice(2, 6);
  cola.push({ patch, h: { id, t, txt, refs } });
  guardaCola(); recalcula(); envia(); pinta(false, quieto);
  avisa(txt, deshacer && (() => cambia(inv, 'Deshecho: ' + txt, refs, { deshacer: false })));
}
const conLimite = p => Promise.race([p, new Promise((_, no) => setTimeout(() => no({ code: 'unavailable' }), 20000))]);
async function envia() {
  if (enviando || !db || !listo()) return;
  enviando = true; pintaEstado();
  while (cola.length) {
    const c = cola[0];
    try {
      for (const col in c.patch) if (!c['ok_' + col]) { await conLimite(db.doc('flota/' + col).update(c.patch[col])); c['ok_' + col] = true; guardaCola(); }
      await conLimite(db.doc('historial/' + c.h.id).set({ t: c.h.t, txt: c.h.txt, refs: c.h.refs }));
      // el cambio ya está guardado: se incorpora a la base local hasta que llegue la confirmación
      for (const col in c.patch) base[col] = L.aplica(base, c.patch)[col];
      cola.shift(); guardaCola();
    } catch (e) {
      if (['unavailable', 'resource_exhausted'].includes(e?.code) || !e?.code) {
        pintaEstado('Sin conexión: ' + cola.length + ' cambio(s) en espera'); setTimeout(envia, 15000);
      } else if (['revoked', 'not_granted', 'capability_disabled'].includes(e.code)) {
        pintaEstado('Se perdió el acceso a los datos. Vuelve a abrir la app: los cambios en espera se conservan.');
      } else {
        cola.shift(); guardaCola(); recalcula(); pinta(); avisa('No se pudo guardar el último cambio (' + e.code + ').'); setTimeout(envia, 500);
      }
      enviando = false; return;
    }
  }
  enviando = false; pintaEstado();
}
addEventListener('online', envia);

let tToast;
function avisa(txt, deshacer, boton = 'Deshacer') {
  $('#toast').hidden = true;
  const t = $('#fl-toast'); t.textContent = '';
  const s = document.createElement('span'); s.textContent = txt; t.append(s);
  if (deshacer) { const b = document.createElement('button'); b.textContent = boton; b.onclick = () => { t.hidden = true; deshacer(); }; t.append(b); }
  (ficha.open ? ficha : document.body).append(t); t.hidden = false; clearTimeout(tToast); tToast = setTimeout(() => t.hidden = true, 7000);
}

/* ---------- textos ---------- */
const nombre = (col, id) => { const x = st[col][id]; return !x ? UNO[col] + ' eliminado' : col === 'drones' ? 'Dron ' + x.n : `${UNO[col]} ${x.cod}`; };
const donde = d => d && st.drones[d] ? `Dron ${st.drones[d].n} · ${st.drones[d].asignado}` : 'En reserva';
const serieH = s => s ? `<span class="mono">${esc(s)}</span>` : '<span class="falta">Nº de serie pendiente</span>';
const conQuien = id => repes.flatMap(r => r.equipos.some(e => e.id === id) ? r.equipos.filter(e => e.id !== id).map(e => ({ ...e, serie: r.serie })) : []);
const repeH = id => conQuien(id).length ? '<small class="repe">Nº de serie repetido</small>' : '';
const repeFicha = id => { const l = conQuien(id); return l.length ? `<div class="nota mal"><strong>Número de serie repetido</strong>${l.map(e => `<br><span class="mono">${esc(e.serie)}</span> también está en <button class="link" data-a="abre" data-col="${e.col}" data-id="${esc(e.id)}">${esc(nombre(e.col, e.id))}</button>`).join('')}<br>Mira las etiquetas y corrige el que esté mal.</div>` : ''; };
const etq = e => ({ ok: '<span class="et ok">Operativa</span>', mal: '<span class="et mal">Inutilizada</span>', aviso: '<span class="et aviso">Con avería parcial</span>' })[e];
const est = (col, x) => col === 'drones' ? L.estadoDron(st, x.id) : x.averia ? 'mal' : 'ok';
const ops = (l, sel) => l.map(([v, t]) => `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(t)}</option>`).join('');
const opsAsig = sel => L.ASIGNACIONES.map(([g, l]) => `<optgroup label="${esc(g)}">${ops(l.map(x => [x, x]), sel)}</optgroup>`).join('');
const opsMod = sel => ops(Object.keys(L.MODELOS).map(m => [m, m]), sel);
const cuando = t => new Date(t).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });

function item(col, x) {
  const e = est(col, x), d = col === 'drones';
  const l2 = d ? `${esc(x.modelo)} · ${L.de(st, 'baterias', x.id).length} baterías${x.paracaidas ? ' · Paracaídas' : ''}${x.fts ? ' · FTS' : ''}` : esc(donde(x.dron));
  return `<li><button class="it ${e}" data-a="abre" data-col="${col}" data-id="${esc(x.id)}"><b>${esc(d ? x.n : x.cod)}</b><span>${d ? esc(x.asignado) : serieH(x.serie)}<small>${l2}</small>${d ? `<small>${serieH(x.serie)}</small>` : `<small>${esc(x.modelo)}</small>`}${x.averia ? `<small><strong>${esc(accion(x))}</strong></small>` : ''}${d ? L.extras(x).filter(v => v.averia).map(v => `<small class="repe">${v.nombre}: ${esc(accion(v))}</small>`).join('') : ''}${repeH(x.id)}</span>${etq(e)}</button></li>`;
}
const histH = l => l.length ? `<ul class="hist">${l.map(h => `<li><time>${esc(cuando(h.t))}</time>${esc(h.txt)}</li>`).join('')}</ul>` : '<p>Aún no hay cambios anotados.</p>';

/* ---------- pantallas ---------- */
// Todo lo inutilizado, con los paracaídas y FTS averiados como equipos aparte
const averias = () => L.COLS.flatMap(c => L.lista(st, c).flatMap(x => [...(x.averia ? [{ c, x, averia: x.averia }] : []), ...(c === 'drones' ? L.extras(x).filter(v => v.averia).map(v => ({ c, x, extra: v, averia: v.averia })) : [])]));
const itemExtra = (x, v) => `<li><button class="it mal" data-a="abre" data-col="drones" data-id="${esc(x.id)}"><b>${esc(x.n)}</b><span>${v.nombre}<small>${esc(donde(x.id))}</small><small>${serieH(v.serie)}</small></span>${etq('mal')}</button></li>`;
function pintaNav() {
  const n = averias().length;
  $('#nav').innerHTML = TABS.map(([k, t]) => `<button data-a="tab" data-id="${k}"${k === tab ? ' aria-current="page"' : ''}>${t}${k === 'averias' && n ? `<b>${n}</b>` : ''}</button>`).join('');
}
function pintaBarra() {
  if (tab === 'series') return barra.innerHTML = `<h2 style="margin-top:4px">Números de serie</h2><div class="fila"><input id="f-q" type="search" placeholder="Buscar dron, unidad o número…" aria-label="Buscar" value="${esc(filtro.q)}"><select id="f-a" aria-label="Asignación"><option value="">Todas las unidades</option>${opsAsig(filtro.a)}</select></div>`;
  if (!L.COLS.includes(tab)) return barra.innerHTML = '';
  const d = tab === 'drones';
  barra.innerHTML = `<div class="fila"><input id="f-q" type="search" placeholder="Buscar por número, serie, unidad…" aria-label="Buscar" value="${esc(filtro.q)}">
    <select id="f-a" aria-label="Asignación"><option value="">Todas las unidades</option>${opsAsig(filtro.a)}${d ? '' : '<option value="-">En reserva</option>'}</select>
    <select id="f-m" aria-label="Modelo"><option value="">Todos los modelos</option>${opsMod(filtro.m)}</select>
    <select id="f-e" aria-label="Estado">${ops([['', 'Cualquier estado'], ['ok', 'Operativa'], ...(d ? [['aviso', 'Con avería parcial'], ['para', 'Con paracaídas'], ['fts', 'Con FTS']] : []), ['mal', 'Inutilizada'], ['sin', 'Sin nº de serie']], filtro.e)}</select>
    <button class="pri" data-a="nuevo" data-col="${tab}">Añadir ${UNO[tab].toLowerCase()}</button></div>`;
}
const filtra = col => L.lista(st, col).filter(x => {
  const d = col === 'drones' ? x : st.drones[x.dron], e = filtro.e;
  if (filtro.a && (filtro.a === '-' ? x.dron : d?.asignado !== filtro.a)) return false;
  if (filtro.m && x.modelo !== filtro.m) return false;
  if (e && !(e === 'sin' ? !x.serie : e === 'para' ? x.paracaidas : e === 'fts' ? x.fts : est(col, x) === e)) return false;
  if (!filtro.q) return true;
  const mandos = col === 'drones' ? [...L.de(st, 'mandos', x.id), ...L.de(st, 'baterias', x.id)].map(m => m.cod + ' ' + m.serie).join(' ') + ` ${x.paraSerie} ${x.ftsSerie}` : '';
  const t = [x.n && 'dron ' + x.n, x.cod, x.serie, x.serie2, x.modelo, x.notas, d && `dron ${d.n} ${d.asignado}`, mandos].join(' ').toLowerCase();
  // «utv 8» o «dron 3» se buscan como expresión; un número corto suelto, como palabra entera
  return (filtro.q.toLowerCase().match(/(?:utv|dron|badajoz|c[aá]ceres)\s+\d+|\S+/g) || []).every(p => /^\d{1,2}$|\s\d+$/.test(p) ? ` ${t} `.includes(` ${p.replace(/\s+/, ' ')} `) : t.includes(p));
});
const filaS = (col, id, t, s, mal) => `<li><button class="ns${mal ? ' mal' : ''}" data-a="abre" data-col="${col}" data-id="${esc(id)}"><span>${esc(t)}${s && repes.some(r => r.serie === L.normaliza(s)) ? '<small class="repe">Repetido</small>' : ''}</span>${s ? `<b class="mono">${esc(s)}</b>` : '<em class="falta">Pendiente</em>'}</button></li>`;
function seriesH() {
  const ds = filtra('drones'), suelto = ['mandos', 'baterias'].flatMap(c => filtra(c).filter(x => !st.drones[x.dron]).map(x => filaS(c, x.id, nombre(c, x.id), x.serie, x.averia)));
  return `<p style="margin-top:12px">Toca un número para abrir el equipo, corregirlo o escanearlo.</p>` + ds.map(d => `<section class="grupo"><h3>Dron ${esc(d.n)} · ${esc(d.modelo)}<small>${esc(d.asignado)}</small></h3><ul>${[
    filaS('drones', d.id, 'Aeronave', d.serie, d.averia), d.serie2 ? filaS('drones', d.id, 'Otro nº de serie', d.serie2, d.averia) : '',
    ...L.de(st, 'mandos', d.id).map(m => filaS('mandos', m.id, 'Mando ' + m.cod, m.serie, m.averia)),
    ...L.de(st, 'baterias', d.id).map(b => filaS('baterias', b.id, 'Batería ' + b.cod, b.serie, b.averia)),
    d.paracaidas ? filaS('drones', d.id, 'Paracaídas', d.paraSerie, d.averia || d.paraAveria) : '', d.fts ? filaS('drones', d.id, 'FTS', d.ftsSerie, d.averia || d.ftsAveria) : ''].join('')}</ul></section>`).join('')
    + (suelto.length ? `<section class="grupo"><h3>En reserva</h3><ul>${suelto.join('')}</ul></section>` : '') + (ds.length || suelto.length ? '' : '<p>No hay ningún equipo con esa búsqueda.</p>');
}
function pintaVista() {
  if (!listo()) return vista.innerHTML = vacio && LOCAL ? LOCAL.bienvenida() : '<p>Cargando la flota…</p>';
  if (tab === 'inicio') {
    const c = Object.fromEntries(L.COLS.map(k => [k, L.lista(st, k)])), malos = l => l.filter(x => x.averia).length;
    const sin = c.baterias.filter(b => !b.serie).length + c.mandos.filter(b => !b.serie).length + c.drones.filter(b => !b.serie).length;
    const num = (k, t) => `<div><strong>${c[k].length - malos(c[k])}</strong>${t}<br>${malos(c[k]) ? `<em>${malos(c[k])} inutilizada${malos(c[k]) > 1 ? 's' : ''}</em>` : ''}</div>`;
    const aviso = L.avisos(st, L.hoyISO());
    vista.innerHTML = `${LOCAL ? LOCAL.recordatorio() : ''}${repes.length ? `<div class="nota mal" id="repes"><strong>${repes.length === 1 ? 'Hay un número de serie repetido' : `Hay ${repes.length} números de serie repetidos`}</strong>${repes.map(r => `<br><span class="mono">${esc(r.serie)}</span>: ${r.equipos.map(e => `<button class="link" data-a="abre" data-col="${e.col}" data-id="${esc(e.id)}">${esc(nombre(e.col, e.id))}</button>`).join(' y ')}`).join('')}</div>` : ''}<div class="nums">${num('drones', 'drones operativos')}${num('mandos', 'mandos operativos')}${num('baterias', 'baterías operativas')}</div>
      ${Object.values(NOMX).map(n => [n, averias().filter(v => v.extra?.nombre === n).length]).filter(v => v[1]).map(([n, k]) => `<p class="repe">${n}: ${k} inutilizada${k > 1 ? 's' : ''}</p>`).join('')}<button class="grande" data-a="tab" data-id="series" style="margin:0 0 18px">Ver todos los números de serie</button>
      <div class="tablero">${L.ASIGNACIONES.flatMap(g => g[1]).map(a => { const l = c.drones.filter(d => d.asignado === a); return `<section class="uni${l.length > 4 ? ' gr' : ''}"><h3>${esc(a)}</h3><div>${l.map(d => { const e = L.estadoDron(st, d.id); return `<button class="cas ${e}" data-a="abre" data-col="drones" data-id="${esc(d.id)}" aria-label="Dron ${esc(d.n)}, ${e === 'mal' ? 'inutilizada' : e === 'aviso' ? 'con avería parcial' : 'operativa'}">${esc(d.n)}</button>`; }).join('') || '<span>Sin drones</span>'}</div></section>`; }).join('')}</div>
      ${aviso.length ? `<h2>Caducidades</h2><ul class="lista">${aviso.map(x => `<li><button class="it sin ${x.dias < 0 ? 'mal' : ''}" data-a="abre" data-col="drones" data-id="${esc(x.id)}"><b>${esc(x.n)}</b><span>${x.que} · ${L.fecha(x.fecha)}</span><span class="et ${x.dias < 0 ? 'mal' : 'aviso'}">${x.dias < 0 ? 'Caducado' : x.dias === 0 ? 'Hoy' : 'Quedan ' + x.dias + ' días'}</span></button></li>`).join('')}</ul>` : ''}
      ${sin ? `<h2>Números de serie</h2><p>Quedan ${sin} equipos sin número de serie.</p><button data-a="pendientes">Ver baterías pendientes</button>` : ''}
`;
  } else if (tab === 'averias') {
    const l = averias();
    vista.innerHTML = l.length ? ['', ...L.ACCIONES].map(a => { const g = l.filter(v => v.averia.accion === a); return g.length ? `<h2>${esc(a || 'Falta elegir la acción')}</h2><ul class="lista">${g.map(({ c, x, extra, averia: v }) => (extra ? itemExtra(x, extra) : item(c, x)).replace('</span><span class="et', () => `<small>Desde el ${L.fecha(v.desde)}${v.nota ? ' · ' + esc(v.nota) : ''}</small></span><span class="et`)).join('')}</ul>` : ''; }).join('') : '<h2>Ningún equipo inutilizado</h2><p>Para anotar una avería, abre el dron, mando o batería y pulsa «Marcar como inutilizada». El paracaídas y el FTS se marcan en la ficha de su dron.</p>';
  } else if (tab === 'series') vista.innerHTML = seriesH();
  else if (tab === 'historial') vista.innerHTML = '<h2>Historial de cambios</h2>' + histH(hist) + (hist.length >= 300 ? '<p>Se muestran los 300 últimos. El Excel incluye ' + (LOCAL ? 'todos' : 'hasta 1000') + '.</p>' : '');
  else { const l = filtra(tab); vista.innerHTML = `<p style="margin-top:12px">${l.length} de ${L.lista(st, tab).length}</p><ul class="lista">${l.map(x => item(tab, x)).join('')}</ul>`; }
}

/* ---------- ficha ---------- */
const campo = (col, x, k, t, tipo = 'text') => `<label class="c">${t}<input id="c-${k}" type="${tipo}" data-c="${k}" value="${esc(x[k])}" autocomplete="off"></label>`;
const serie = (col, x, k, t) => `<div class="ser">${campo(col, x, k, t).replace('<input', '<input autocapitalize="characters" spellcheck="false" placeholder="Pendiente"')}<button data-a="scan" data-col="${col}" data-id="${esc(x.id)}" data-k="${k}">Escanear</button></div>`;
const check = (x, k, t) => `<label class="ch"><input id="c-${k}" type="checkbox" data-c="${k}"${x[k] ? ' checked' : ''}>${t}</label>`;
const accion = x => x.averia.accion || 'Falta elegir la acción';
// k = 'averia' para el equipo; 'paraAveria' o 'ftsAveria' para el paracaídas o el FTS que lleva el dron
const NOMX = { paraAveria: 'Paracaídas', ftsAveria: 'FTS' };
const nomAv = (p, k) => (NOMX[k] ? NOMX[k] + ' del ' + nombre(p.col, p.id).toLowerCase() : nombre(p.col, p.id));
function averiaH(x, k = 'averia') {
  const v = x[k], suf = k === 'averia' ? '' : '-' + k, que = NOMX[k] ? NOMX[k] + ': ' : '';
  if (!v) return `<div class="fila" style="margin-top:14px"><strong style="flex:1">${que}Operativa</strong><button class="rojo" data-a="av-marca" data-k="${k}">Marcar ${NOMX[k] || ''} como inutilizada</button></div>`.replace('Marcar  como', 'Marcar como').replace('Marcar Paracaídas', 'Marcar paracaídas');
  return `<div class="nota mal"><strong>${que}Inutilizada</strong> desde el ${L.fecha(v.desde)}</div>
    <label class="c">Acción a seguir<select id="av-accion${suf}" data-av="accion" data-k="${k}"${v.accion ? '' : ' class="pide"'}>${v.accion ? '' : '<option value="">Elige una acción…</option>'}${ops(L.ACCIONES.map(a => [a, a]), v.accion)}</select></label>
    <label class="c">Qué le pasa (opcional)<textarea id="av-nota${suf}" data-av="nota" data-k="${k}">${esc(v.nota)}</textarea></label><p>Se guarda solo.</p><button data-a="av-fin" data-k="${k}">${NOMX[k] ? NOMX[k] + ': volver' : 'Volver'} a operativa</button>`;
}
const mini = (col, x) => `<li><button class="it sin ${x.averia ? 'mal' : ''}" data-a="abre" data-col="${col}" data-id="${esc(x.id)}"><b>${esc(x.cod)}</b><span>${serieH(x.serie)}${x.averia ? `<small>${esc(accion(x))}</small>` : ''}${repeH(x.id)}</span>${x.averia ? etq('mal') : ''}</button></li>`;
const PAG = {
  drones(p, x) {
    const m = L.de(st, 'mandos', x.id), b = L.de(st, 'baterias', x.id), n = b.filter(y => !y.averia).length;
    return [`Dron ${x.n} · ${x.modelo}`, `<p style="margin:10px 0 0">Nº de serie de la aeronave<br><b class="mono ns-g">${esc(x.serie) || 'Pendiente'}</b></p>${averiaH(x)}
      <label class="c">Asignado a<select id="c-asignado" data-c="asignado">${opsAsig(x.asignado)}</select></label>
      <h3>Mando</h3><ul class="lista">${m.map(y => mini('mandos', y)).join('') || '<li>Sin mando asignado</li>'}</ul><button data-a="va" data-t="elige-mando">Cambiar mando</button>
      <h3>Baterías: ${b.length}${n < b.length ? ` (${n} operativas)` : ''}</h3><ul class="lista">${b.map(y => mini('baterias', y)).join('') || '<li>Sin baterías</li>'}</ul><button data-a="va" data-t="mas-baterias">Añadir baterías</button>
      <hr><h3>Números de serie</h3>${serie('drones', x, 'serie', 'Aeronave')}${serie('drones', x, 'serie2', 'Otro nº de serie')}
      <hr><h3>Equipamiento</h3>${check(x, 'paracaidas', 'Paracaídas')}${x.paracaidas ? serie('drones', x, 'paraSerie', 'Nº de serie del paracaídas') + campo('drones', x, 'paraCaduca', 'Caducidad del paracaídas', 'date') + averiaH(x, 'paraAveria') : ''}${check(x, 'fts', 'FTS')}${x.fts ? serie('drones', x, 'ftsSerie', 'Nº de serie del FTS') + averiaH(x, 'ftsAveria') : ''}
      <hr><h3>Activación</h3><div class="dos">${campo('drones', x, 'activacion', 'Fecha de activación', 'date')}${campo('drones', x, 'care', 'Vigencia DJI Care', 'date')}${campo('drones', x, 'correo', 'Correo', 'email')}
      <label class="c">Contraseña${verPass ? `<input id="c-pass" data-c="pass" autocomplete="off" value="${esc(x.pass)}">` : '<button data-a="pass" style="display:flex;width:100%">Mostrar</button>'}</label></div>${check(x, 'dri', 'DRI activado')}`];
  },
  equipo(p, x, col) {
    const dr = L.lista(st, 'drones').filter(d => d.modelo === x.modelo);
    return [nombre(col, x.id), `${averiaH(x)}${serie(col, x, 'serie', 'Nº de serie')}<p style="margin-top:12px">Para ${esc(x.modelo)}</p>` + (col === 'mandos'
      ? `<p><strong>${esc(donde(x.dron))}</strong></p><p>Para cambiarlo de dron, abre el dron que lo va a recibir y pulsa «Cambiar mando».</p>${x.dron ? '<button data-a="reserva">Dejar en reserva</button>' : ''}`
      : `<label class="c">Asignada a<select id="c-dron" data-c="dron"><option value="">En reserva</option>${ops(dr.map(d => [d.id, `Dron ${d.n} · ${d.asignado}`]), x.dron)}</select></label>`)
      + (x.dron && st.drones[x.dron] ? `<p><button class="link" data-a="abre" data-col="drones" data-id="${esc(x.dron)}">Abrir dron ${esc(st.drones[x.dron].n)}</button></p>` : '')];
  },
  'elige-mando'(p) {
    const d = st.drones[p.id], act = L.de(st, 'mandos', p.id), l = L.lista(st, 'mandos').filter(m => m.modelo === d.modelo && m.dron !== p.id);
    if (p.m) {
      const m = st.mandos[p.m], o = st.drones[m.dron];
      return ['Cambiar mando', `<p>El mando ${esc(m.cod)} lo tiene ahora el <strong>dron ${esc(o.n)}</strong> (${esc(o.asignado)}).</p>
        ${act.length ? `<button class="grande pri" data-a="mando" data-id="${esc(p.m)}" data-x="1">Intercambiar los mandos</button><p>El dron ${esc(o.n)} se queda con el ${esc(act.map(a => a.cod).join(', '))}.</p>` : ''}
        <button class="grande" data-a="mando" data-id="${esc(p.m)}">Pasarlo sin intercambiar</button><p>El dron ${esc(o.n)} se queda sin mando${act.length ? ` y el ${esc(act.map(a => a.cod).join(', '))} pasa a la reserva` : ''}.</p>`];
    }
    const orden = [...l.filter(m => !m.dron), ...l.filter(m => m.dron)];
    return [`Mando para el dron ${d.n}`, `<p>Mandos de ${esc(d.modelo)}. Primero, los que están en reserva.</p><ul class="lista">${orden.map(m => `<li><button class="it ${m.averia ? 'mal' : ''}" data-a="mando" data-id="${esc(m.id)}"><b>${esc(m.cod)}</b><span>${serieH(m.serie)}<small>${esc(donde(m.dron))}</small></span>${m.averia ? etq('mal') : ''}</button></li>`).join('') || '<li>No hay otros mandos de este modelo.</li>'}</ul>
      <div class="fila"><button data-a="nuevo" data-col="mandos" data-d="${esc(p.id)}">Añadir mando nuevo</button>${act.length ? '<button data-a="mando" data-id="">Dejar el dron sin mando</button>' : ''}</div>`];
  },
  'mas-baterias'(p) {
    const d = st.drones[p.id], l = L.lista(st, 'baterias').filter(b => b.modelo === d.modelo && b.dron !== p.id), orden = [...l.filter(b => !b.dron), ...l.filter(b => b.dron)];
    return [`Baterías para el dron ${d.n}`, `<h3>Baterías nuevas</h3><div class="fila"><input id="n-cuantas" type="number" min="1" max="20" value="1" inputmode="numeric" aria-label="Cuántas" style="flex:0 1 90px"><button class="pri" data-a="bat-nuevas">Añadir al dron</button></div>
      <h3>Traer de la reserva o de otro dron</h3><ul class="lista">${orden.map(b => `<li><button class="it ${b.averia ? 'mal' : ''}" data-a="bat-trae" data-id="${esc(b.id)}"><b>${esc(b.cod)}</b><span>${serieH(b.serie)}<small>${esc(donde(b.dron))}</small></span>${b.averia ? etq('mal') : ''}</button></li>`).join('') || '<li>No hay otras de este modelo.</li>'}</ul>`];
  },
  importa() { return ['Cargar Excel', LOCAL.resumen(leido, listo())]; },
  nuevo(p) {
    const c = p.col, n = L.nuevoId(st, c).n;
    return ['Añadir ' + UNO[c].toLowerCase(), `<label class="c">${c === 'drones' ? 'Modelo' : 'Para drones'}<select id="n-modelo"${p.d ? ' disabled' : ''}>${opsMod(p.d ? st.drones[p.d].modelo : 'Mavic 3T')}</select></label>` + (c === 'drones'
      ? `<div class="dos"><label class="c">Nº de dron<input id="n-n" type="number" min="1" inputmode="numeric" value="${Math.max(0, ...L.lista(st, 'drones').map(d => +d.n || 0)) + 1}"></label><label class="c">Asignado a<select id="n-asig">${opsAsig('Sección de Coordinación')}</select></label></div><p>Se crea con sus baterías (4, o 6 si es un Matrice 350) y un mando nuevo, pendientes de número de serie.</p>`
      : `<p>${p.d ? `Será para el dron ${esc(st.drones[p.d].n)}.` : 'Entra en reserva. Después puedes asignarla a un dron.'} Código: ${c === 'mandos' ? 'M-' + String(n).padStart(2, '0') : 'B-' + String(n).padStart(3, '0')}</p>`) + '<button class="grande pri" data-a="crea">Añadir</button>'];
  },
  scan(p) {
    const x = st[p.col][p.id], sc = scan;
    return ['Escanear nº de serie', `<p><strong>${esc(nombre(p.col, p.id))}</strong>${p.k === 'paraSerie' ? ' · paracaídas' : p.k === 'ftsSerie' ? ' · FTS' : ''}${x[p.k] ? `<br>Ahora: <span class="mono">${esc(x[p.k])}</span>` : ''}</p>
      <label class="btn grande pri" for="s-foto">Hacer foto a la etiqueta</label><input id="s-foto" type="file" accept="image/*" capture="environment" style="position:absolute;left:16px;width:1px;min-height:1px;height:1px;opacity:0;padding:0">
      ${navigator.mediaDevices?.getUserMedia && !sinCamara ? '<button class="grande" data-a="s-directo">Leer QR en directo</button>' : ''}
      <video id="s-video" playsinline muted hidden></video><p id="s-msg" class="${sc.msg ? 'nota' : ''}" role="status">${esc(sc.msg)}</p>
      ${sc.cand.map(c => `<button class="cand mono" data-a="s-usa" data-id="${esc(c)}">${esc(c)}</button>`).join('')}
      <label class="c">Nº de serie<input id="s-val" class="mono" autocapitalize="characters" autocomplete="off" spellcheck="false" value="${esc(sc.val)}" style="font-size:20px"></label><p>Compáralo con la etiqueta antes de guardar: 0 y O, 1 e I, 5 y S se confunden.</p>
      <button class="grande pri" data-a="s-guarda">Guardar número</button>`];
  },
};
let sinCamara = false, leido = null;
function pintaFicha() {
  const p = pila.at(-1);
  if (!p) { if (ficha.open) ficha.close(); return; }
  if (p.id && p.col && !st[p.col][p.id]) { pila.pop(); return pintaFicha(); }
  const x = p.col && p.id ? { id: p.id, ...st[p.col][p.id] } : null, eq = p.t === 'drones' || p.t === 'equipo';
  let [tit, h] = PAG[p.t](p, x, p.col);
  if (eq) h = repeFicha(p.id) + h;
  if (eq) h += `<label class="c">Observaciones<textarea id="c-notas" data-c="notas">${esc(x.notas)}</textarea></label><hr><h3>Últimos cambios</h3>${histH(hist.filter(y => y.refs?.includes(p.id)).slice(0, 15))}
    ${p.borra ? `<div class="nota mal">Se quitará de la app y del Excel. ${p.col === 'drones' ? 'Su mando y sus baterías pasarán a la reserva. ' : ''}Si está averiado, es mejor marcarlo como «Desechada».</div><div class="fila"><button class="rojo" data-a="borra-si">Eliminar</button><button data-a="borra-no">Cancelar</button></div>` : '<button class="link" data-a="borra">Eliminar este equipo</button>'}`;
  const y = ficha.scrollTop, misma = ficha.dataset.p === p.t + p.id;
  const t = $('#fl-toast'); if (ficha.contains(t)) document.body.append(t);
  ficha.innerHTML = `<div class="cab${x?.averia && eq ? ' mal' : ''}"><button data-a="atras">${pila.length > 1 ? 'Volver' : 'Cerrar'}</button><h2>${esc(tit)}</h2></div><div class="cuerpo">${h}</div>`;
  if (!ficha.open) ficha.showModal();
  if (!t.hidden) ficha.append(t);
  ficha.dataset.p = p.t + p.id; ficha.scrollTop = misma ? y : 0;
}
const escribiendo = () => ficha.contains(document.activeElement) && document.activeElement.matches('input:not([type=checkbox]),textarea,select');
let pulsando = false, pendiente = false;
document.addEventListener('pointerdown', () => pulsando = true, true);
for (const e of ['pointerup', 'pointercancel']) document.addEventListener(e, () => setTimeout(() => { pulsando = false; if (pendiente) { pendiente = false; pinta(true); } }, 80), true);
function pinta(remoto, quieto) {
  if (remoto && pulsando) return pendiente = true; // no se cambia un botón mientras se está pulsando
  pintaNav(); pintaVista(); pintaEstado();
  if (!pila.length && ficha.open) ficha.close();
  // no se redibuja la ficha mientras se escribe o la cámara está abierta
  Flota.alCambiar?.();
  if (pila.length && !quieto && !(remoto && (escribiendo() || pila.at(-1).t === 'scan' || pila.at(-1).t === 'nuevo'))) pintaFicha();
}
function va(p) { pila.push(p); verPass = false; pintaFicha(); }
function atras(n = 1) { Escaner.para(); pila.splice(-n); pintaFicha(); }
ficha.addEventListener('close', () => { Escaner.para(); pila = []; verPass = false; delete ficha.dataset.p; const t = $('#fl-toast'); if (ficha.contains(t)) document.body.append(t); });

/* ---------- acciones ---------- */
const NOM = { serie: 'nº de serie', serie2: 'otro nº de serie', paraSerie: 'nº de serie del paracaídas', ftsSerie: 'nº de serie del FTS', paraCaduca: 'caducidad del paracaídas', activacion: 'fecha de activación', care: 'vigencia DJI Care', correo: 'correo', pass: 'contraseña', notas: 'observaciones', paracaidas: 'paracaídas', fts: 'FTS', dri: 'DRI' };
function pon(col, id, k, v, quieto) {
  const x = st[col][id]; let txt, refs = [id];
  if ((x[k] ?? '') === (v ?? '')) return true;
  const n = nombre(col, id);
  if (/serie/i.test(k)) {
    v = L.normaliza(v); if (v === (x[k] ?? '')) return true;
    const dup = L.duplicado(st, v, col, id, k);
    if (dup) { avisa(`Número repetido: ya lo tiene ${nombre(dup.col, dup.id)}${dup.col !== 'drones' && st[dup.col][dup.id].dron ? ` (dron ${st.drones[st[dup.col][dup.id].dron]?.n})` : ''}. No se ha guardado.`, dup.id !== id && (() => { Escaner.para(); HAZ.abre({ dataset: dup }); }), 'Ver'); return false; }
  }
  if (k === 'asignado') txt = `${n}: pasa de ${x[k]} a ${v}`;
  else if (k === 'dron') { v = v || null; txt = `${n}: pasa de ${donde(x.dron)} a ${donde(v)}`; refs = [id, x.dron, v].filter(Boolean); }
  else if (typeof v === 'boolean') txt = `${n}: ${NOM[k]} ${v ? 'sí' : 'no'}`;
  else if (k === 'pass' || k === 'notas') txt = `${n}: cambia ${NOM[k]}`;
  else { const f = s => /^\d{4}-/.test(s) ? L.fecha(s) : s || 'vacío'; txt = `${n}: ${NOM[k]} ${f(x[k])} → ${f(v)}`; }
  cambia({ [col]: { [id]: { [k]: v } } }, txt, refs, { quieto }); return true;
}
const nuevaBat = (modelo, dron, i = 0) => { const n = L.nuevoId(st, 'baterias').n + i; return ['b' + String(n).padStart(3, '0'), { cod: 'B-' + String(n).padStart(3, '0'), modelo, serie: '', dron, averia: null, notas: '' }]; };
const nuevoMan = (modelo, dron) => { const { id, n } = L.nuevoId(st, 'mandos'); return [id, { cod: 'M-' + String(n).padStart(2, '0'), modelo, serie: '', dron, averia: null, notas: '' }]; };
const val = s => $(s)?.value ?? '';
function lee(cand, msg) { scan = { cand, val: cand[0] || val('#s-val'), msg }; if (pila.at(-1)?.t === 'scan') pintaFicha(); }

const HAZ = {
  tab(b) { tab = b.dataset.id; filtro = {}; pintaBarra(); pinta(); scrollTo(0, 0); },
  pendientes() { tab = 'baterias'; filtro = { e: 'sin' }; pintaBarra(); pinta(); scrollTo(0, 0); },
  abre({ dataset: d }) {
    const i = pila.findIndex(p => p.col === d.col && p.id === d.id && (p.t === 'drones' || p.t === 'equipo'));
    if (i >= 0) atras(pila.length - 1 - i); else va({ t: d.col === 'drones' ? 'drones' : 'equipo', col: d.col, id: d.id });
  },
  atras() { atras(); },
  va(b, p) { va({ t: b.dataset.t, col: 'drones', id: p.id }); },
  nuevo(b) { va({ t: 'nuevo', col: b.dataset.col, d: b.dataset.d }); },
  pass() { verPass = true; pintaFicha(); },
  'av-marca'({ dataset: { k } }, p) {
    const x = st[p.col][p.id];
    cambia({ [p.col]: { [p.id]: { [k]: { accion: '', nota: '', desde: L.hoyISO() } } } }, `${nomAv(p, k)}: Inutilizada`, [p.id, x.dron].filter(Boolean));
    if (k === 'averia') ficha.scrollTop = 0;
    $('#av-accion' + (k === 'averia' ? '' : '-' + k)).focus();
  },
  'av-fin'({ dataset: { k } }, p) { const x = st[p.col][p.id]; cambia({ [p.col]: { [p.id]: { [k]: null } } }, `${nomAv(p, k)}: vuelve a estar operativa`, [p.id, x.dron].filter(Boolean)); },
  mando(b, p) {
    const m = b.dataset.id, o = m && st.mandos[m].dron;
    if (o && st.drones[o] && !p.m) return va({ ...p, m });
    const antes = L.de(st, 'mandos', p.id), x = !!b.dataset.x, n = nombre('drones', p.id), patch = L.cambiaMando(st, p.id, m || null, x);
    pila.splice(p.m ? -2 : -1);
    cambia(patch, !m ? `${n}: se queda sin mando` : `${n}: recibe el mando ${st.mandos[m].cod}` + (o ? (x ? ` y el dron ${st.drones[o].n} recibe el ${antes.map(a => a.cod).join(', ')}` : `, que tenía el dron ${st.drones[o].n}`) : ''), [p.id, m, o, ...antes.map(a => a.id)].filter(Boolean));
  },
  reserva(b, p) { pon('mandos', p.id, 'dron', null); },
  'bat-nuevas'(b, p) {
    const k = Math.min(20, Math.max(1, Math.floor(+val('#n-cuantas')) || 1)), l = Array.from({ length: k }, (_, i) => nuevaBat(st.drones[p.id].modelo, p.id, i));
    pila.pop(); cambia({ baterias: Object.fromEntries(l) }, `${nombre('drones', p.id)}: ${k === 1 ? 'nueva batería' : k + ' baterías nuevas'} (${l.map(x => x[1].cod).join(', ')})`, [p.id, ...l.map(x => x[0])]);
  },
  'bat-trae'(b, p) { pila.pop(); pon('baterias', b.dataset.id, 'dron', p.id); },
  crea(b, p) {
    const modelo = val('#n-modelo'); let patch, txt, id, x;
    if (p.col === 'drones') {
      const n = Math.floor(+val('#n-n'));
      if (!(n > 0)) return avisa('Escribe el número del dron.');
      if (L.lista(st, 'drones').some(d => d.n === n)) return avisa(`Ya existe el dron ${n}.`);
      id = L.nuevoId(st, 'drones').id;
      x = { n, modelo, serie: '', serie2: '', asignado: val('#n-asig'), activacion: null, correo: '', care: null, dri: false, pass: '', paracaidas: false, paraSerie: '', paraCaduca: null, fts: false, ftsSerie: '', averia: null, notas: '' };
      patch = { drones: { [id]: x }, mandos: Object.fromEntries([nuevoMan(modelo, id)]), baterias: Object.fromEntries(Array.from({ length: L.MODELOS[modelo] }, (_, i) => nuevaBat(modelo, id, i))) };
      txt = `Dron ${n} (${modelo}): añadido a ${x.asignado}`;
    } else {
      [id, x] = p.col === 'mandos' ? nuevoMan(modelo, null) : nuevaBat(modelo, null);
      patch = { [p.col]: { [id]: x } }; txt = `${UNO[p.col]} ${x.cod}: añadido a la reserva`;
      if (p.d) { patch = L.aplica(patch, { mandos: Object.fromEntries(L.de(st, 'mandos', p.d).map(m => [m.id, { dron: null }])) }); patch.mandos[id] = { ...x, dron: p.d }; txt = `${nombre('drones', p.d)}: recibe el mando nuevo ${x.cod}`; }
    }
    pila.splice(p.d ? -2 : -1); pila.push({ t: p.col === 'drones' ? 'drones' : 'equipo', col: p.col, id });
    cambia(patch, txt, [id, p.d].filter(Boolean));
  },
  borra(b, p) { p.borra = true; pintaFicha(); }, 'borra-no'(b, p) { p.borra = false; pintaFicha(); },
  'borra-si'(b, p) {
    const n = nombre(p.col, p.id), patch = { [p.col]: { [p.id]: null } };
    if (p.col === 'drones') for (const c of ['mandos', 'baterias']) { const l = L.de(st, c, p.id); if (l.length) patch[c] = Object.fromEntries(l.map(x => [x.id, { dron: null }])); }
    pila.pop(); cambia(patch, `${n}: eliminado`, [p.id]);
  },
  scan({ dataset: d }) { scan = { cand: [], val: '', msg: '' }; va({ t: 'scan', col: d.col, id: d.id, k: d.k }); },
  's-usa'(b) { $('#s-val').value = b.dataset.id; },
  's-guarda'(b, p) { const v = L.normaliza(val('#s-val')); if (!v) return avisa('Escanea o escribe el número.'); if (!pon(p.col, p.id, p.k, v)) return; atras(); },
  async 's-directo'(b, p) {
    const m = $('#s-msg'); b.disabled = true; m.className = 'nota'; m.textContent = 'Apunta al QR o al código de barras de la etiqueta.';
    try { sessionStorage.setItem('gestion-udr-scan', JSON.stringify({ t: Date.now(), pila })); } catch { /* opcional */ }
    try { await Escaner.directo($('#s-video'), l => lee(l, 'Código leído. Comprueba el número y guárdalo.')); }
    catch (e) { Escaner.para(); if (e?.message === 'sin conexión') return lee([], 'Falta conexión para cargar el lector. Escribe el número a mano.'); sinCamara = true; lee([], 'Aquí no se puede usar la cámara en directo. Usa «Hacer foto a la etiqueta»: también lee el QR.'); }
  },
  async 'x-carga'(b) {
    b.disabled = true;
    try {
      cola = []; guardaCola(); const antes = await LOCAL.carga(leido); leido = null; pila = []; ficha.close();
      avisa('Datos cargados.', antes.docs['flota/drones'] && (() => LOCAL.recupera(antes).then(() => avisa('Se han recuperado los datos anteriores.'))));
    } catch { b.disabled = false; avisa('No se pudieron guardar los datos en este dispositivo.'); }
  },
  'x-vacia'() { LOCAL.vacia(); },
  async excel(b) {
    b.disabled = true; b.textContent = 'Preparando el Excel…';
    try {
      const h = db ? (await db.collection('historial').orderBy('t', 'desc').limit(1000).get()).docs.map(d => d.data()) : hist;
      const buf = await creaExcel(st, h);
      if (!downloads) throw { code: 'unavailable' };
      await downloads.save({ filename: `Control_UAS_${L.hoyISO()}.xlsx`, data: new Blob([buf]) }); avisa('Excel descargado.');
    } catch (e) { if (e?.code !== 'declined') avisa(e?.code === 'host_unavailable' || e?.code === 'unavailable' ? 'Desde aquí no se pueden guardar archivos. Abre la app en el navegador o en el ordenador.' : 'No se pudo preparar el Excel. Comprueba la conexión y prueba otra vez.'); }
    b.disabled = false; b.textContent = 'Descargar Excel';
  },
};
async function importa(f) {
  avisa('Leyendo el Excel…');
  try { leido = await LOCAL.lee(f); $('#fl-toast').hidden = true; va({ t: 'importa' }); } catch (e) { avisa(e?.message || 'No se pudo leer el archivo.'); }
}
async function foto(f) {
  const p = pila.at(-1), sigue = () => pila.at(-1) === p;
  Escaner.para(); lee([], 'Buscando el código en la foto…');
  let img; try { img = await Escaner.abre(f); } catch { return lee([], 'No se pudo abrir la foto. Prueba otra vez.'); }
  const c = await Escaner.codigosDeFoto(img);
  if (!sigue()) return;
  if (c.some(L.fiable)) return lee(c, 'Código leído. Comprueba el número y guárdalo.');
  if (!sample || !conFotos) return lee(c, c.length ? 'Comprueba si es este número.' : 'No se ve ningún código. Acerca más la cámara o escribe el número.');
  lee(c, 'No hay un código claro. Leyendo el número impreso… puede tardar un poco.');
  try {
    const n = await Escaner.numeroImpreso(sample, img); if (!sigue()) return;
    lee([...new Set([...n, ...c])], n.length ? 'Número leído de la etiqueta. Compáralo carácter a carácter.' : 'No se distingue el número. Acerca más la cámara, con buena luz, o escríbelo.');
  } catch (e) { if (sigue()) lee(c, e?.code === 'not_granted' ? 'Sin permiso para leer el número impreso. Escríbelo a mano.' : 'No se pudo leer el número impreso. Prueba otra vez o escríbelo.'); }
}
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) { e.preventDefault(); HAZ[b.dataset.a]?.(b, pila.at(-1)); } });
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'f-q') { filtro.q = t.value; pintaVista(); }
  if (t.id === 's-val' && scan) scan.val = t.value;
});
document.addEventListener('change', e => {
  const t = e.target, p = pila.at(-1);
  if (/^f-[ame]$/.test(t.id)) { filtro[t.id[2]] = t.value; pintaVista(); }
  else if (t.dataset.av && p) {
    const x = st[p.col][p.id], { av, k } = t.dataset, v = t.value.trim(); if (!x[k] || x[k][av] === v) return;
    cambia({ [p.col]: { [p.id]: { [k]: { ...x[k], [av]: v } } } }, `${nomAv(p, k)}: Inutilizada · ${av === 'nota' ? v || 'sin detalle' : v}`, [p.id, x.dron].filter(Boolean), { quieto: av === 'nota' });
  }
  else if (t.id === 's-foto') { if (t.files[0]) foto(t.files[0]); }
  else if (t.id === 'x-file') { if (t.files[0]) importa(t.files[0]); t.value = ''; }
  else if (t.dataset.c && p) {
    const ok = pon(p.col, p.id, t.dataset.c, t.type === 'checkbox' ? t.checked : t.type === 'date' ? t.value || null : t.value.trim(), t.matches('textarea,input:not([type=checkbox])'));
    if (ok && /serie/i.test(t.dataset.c)) t.value = st[p.col][p.id][t.dataset.c] ?? '';
    if (!ok) t.value = st[p.col][p.id][t.dataset.c] ?? '';
  }
});
addEventListener('claude:export', e => { if (listo() && L.COLS.includes(tab)) e.detail.setRows('#vista .lista', L.lista(st, tab).map(x => ({ Equipo: nombre(tab, x.id), Modelo: x.modelo, Serie: x.serie, Asignación: tab === 'drones' ? x.asignado : donde(x.dron), Estado: x.averia ? 'Inutilizada · ' + x.averia.accion : 'Operativa' }))); });

/* ---------- lo que usa el resto de la app ---------- */
window.Flota = {
  listo, averias, accion, etq: (d) => L.estadoDron(st, d.id),
  st: () => st, repes: () => repes, vacio: () => vacio && !listo(),
  abre: (col, id) => { pila = []; HAZ.abre({ dataset: { col, id } }); },
  irA: (t, f = {}) => { tab = t; filtro = f; pintaBarra(); pintaNav(); pintaVista(); },
  instala: () => LOCAL.instala(),
  recordatorio: () => listo() ? LOCAL.recordatorio() : '',
  datos: () => listo() ? `<h2>Descargar Excel</h2><p>Drones, mandos, baterías, averías e historial, con los datos de este momento. Incluye la columna de contraseñas.</p><button class="grande pri" data-a="excel">Descargar Excel</button>${LOCAL.panel()}` : LOCAL.bienvenida(),
};

/* ---------- arranque ---------- */
pintaNav(); pintaVista();
(async () => {
  const usa = n => window.claude?.use ? claude.use(n).catch(() => null) : Promise.resolve(null);
  usa('sample').then(async s => { sample = s; conFotos = !!(await s?.limits().catch(() => null))?.images; });
  usa('downloads').then(d => downloads = d);
  const lento = setTimeout(() => { if (!listo()) estado('Tarda más de lo normal. Comprueba la conexión.'); }, 10000);
  db = await usa('db');
  if (!db) { clearTimeout(lento); estado('No se puede acceder a los datos'); return vista.innerHTML = '<p>El navegador no deja guardar datos. Sal del modo privado o instala la app.</p>'; }
  const fallo = () => { clearTimeout(lento); pintaEstado('Se perdió la conexión con los datos. Cierra y vuelve a abrir la app.'); };
  let abierto = false;
  for (const c of L.COLS) db.doc('flota/' + c).onSnapshot(s => {
    if (!s.exists) { if (!s.metadata.fromCache) { clearTimeout(lento); estado('Aún no hay datos cargados'); vacio = true; pintaVista(); Flota.alCambiar?.(); } return; }
    base[c] = s.data(); if (!listo()) return;
    clearTimeout(lento); recalcula(); pinta(true); envia();
    if (!abierto) {
      abierto = true;
      try { // al dar permiso a la cámara la página se recarga: se vuelve al mismo punto
        const g = JSON.parse(sessionStorage.getItem('gestion-udr-scan')); sessionStorage.removeItem('gestion-udr-scan');
        if (g && Date.now() - g.t < 60000 && g.pila.at(-1)?.t === 'scan') { pila = g.pila; scan = { cand: [], val: '', msg: 'Permiso concedido. Pulsa otra vez «Leer QR en directo».' }; pintaFicha(); }
      } catch { /* nada que recuperar */ }
    }
  }, fallo);
  db.collection('historial').orderBy('t', 'desc').limit(300).onSnapshot(s => { hist = s.docs.map(d => d.data()); if (listo()) pinta(true); }, () => {});
})();
}
