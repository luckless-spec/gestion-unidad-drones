// Pilotos, ACU y ACA, y marco común de la app (secciones, ficha y Datos). Todo dato del Excel se pinta con textContent (nunca como HTML).
import {
  STATUS, STS_CHOICES, emptyState, addPilot, addAcuPerson, addPilotColumn, addAcuColumn,
  pilotLevel, canFly, counts, fold, matchesQuery, PATROLS, patrolLabel, clearAvisoIfRenewed,
  patrolRank, compareNames, migrateState,
} from './model.js';
import { todayISO, formatDate, expiryLevel, daysBetween } from './dates.js';
import { loadState, saveState, requestPersistence } from './store.js';
import { importWorkbook } from './xlsx-read.js';
import { exportWorkbook } from './xlsx-write.js';
import { pintaInicio, pintaPatrullas } from '../js/resumen.js';

const EXPORT_NAME = 'Control_formación_pilotos.xlsx';
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const TEORICO = 'SOLO TIENE TEÓRICO';

const UDR_LOGO = 'icons/unidad-drones.png';
const SORTS = [['excel', 'Como en el Excel'], ['alfabetico', 'Alfabético (A-Z)'], ['urgent', 'Más urgente primero']];
const SORT_KEY = 'gestion-udr-orden';
function savedSort() {
  try { const v = localStorage.getItem(SORT_KEY); return SORTS.some(([k]) => k === v) ? v : 'excel'; } catch { return 'excel'; }
}

let state = null;
const ui = { view: 'inicio', query: '', level: null, chip: 'todos', sort: savedSort(), detail: null };

const $ = (sel) => document.querySelector(sel);
const main = $('#main');
const detailEl = $('#detail');
const sheet = $('#sheet');
const fileInput = $('#file-import');

// ---------- utilidades de DOM ----------
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

const ICON = {
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
};
function icon(name) {
  const t = document.createElement('template');
  t.innerHTML = ICON[name];
  return t.content.firstChild;
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const fmtDateTime = (iso) => {
  const d = new Date(iso);
  return `${formatDate(iso.slice(0, 10))} a las ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

let toastTimer = null;
function toast(message, isError = false) {
  const el = $('#toast');
  $('#fl-toast').hidden = true;
  el.textContent = message;
  el.classList.toggle('error', isError);
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, isError ? 7000 : 4000);
}

// ---------- estado ----------
async function commit() {
  state.meta.dirty = true;
  if (!state.meta.dirtySince) state.meta.dirtySince = new Date().toISOString();
  render();
  try {
    await saveState(state);
  } catch (e) {
    toast(`No se ha podido guardar el cambio en el móvil: ${e.message}`, true);
  }
}

const findPilot = (id) => state.pilots.find(p => p.id === id);
const findAcu = (id) => state.acu.find(p => p.id === id);

// ---------- textos de caducidad ----------
function pillInfo(val, today) {
  if (!val) return { level: 'none', text: '—' };
  if (val.t === 's') return { level: 'none', text: val.v };
  const level = expiryLevel(val.v, today);
  const d = daysBetween(today, val.v);
  if (level === 'expired') return { level, text: 'Caducado' };
  if (level === 'soon') return { level, text: d === 0 ? 'Hoy' : plural(d, 'día', 'días') };
  return { level, text: val.v.slice(0, 4) };
}

function stateText(val, today) {
  if (!val || val.t !== 'd') return null;
  const level = expiryLevel(val.v, today);
  const d = daysBetween(today, val.v);
  if (level === 'expired') return { level, text: d === -1 ? 'Caducó ayer' : `Caducó hace ${-d} días` };
  if (level === 'soon') return { level, text: d === 0 ? 'Caduca hoy' : `Quedan ${plural(d, 'día', 'días')}` };
  return { level, text: 'Vigente' };
}

const valueText = (val) => (!val ? 'Sin fecha' : val.t === 'd' ? formatDate(val.v) : val.v);

// ---------- navegación ----------
function setView(view) {
  ui.view = view;
  ui.detail = null;
  render();
  main.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function openDetail(kind, id) {
  ui.detail = { kind, id };
  renderDetail();
  detailEl.scrollTop = 0;
  const back = detailEl.querySelector('.back');
  if (back) back.focus();
}

function closeDetail() {
  const prev = ui.detail;
  ui.detail = null;
  render();
  if (prev) {
    const card = main.querySelector(`[data-id="${prev.id}"]`);
    if (card) card.focus();
  }
}

// ---------- render general ----------
function render() {
  document.querySelectorAll('.tabs [role="tab"]').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.view === ui.view)));
  document.querySelector('.tabs [data-view="pilots"]').setAttribute('aria-selected', String(ui.view === 'pilots' || ui.view === 'acu'));
  $('#title').textContent = { inicio: 'Unidad de Drones', pilots: 'Pilotos', acu: 'ACU y ACA', drones: 'Drones', patrullas: 'Patrullas', data: 'Datos' }[ui.view];
  const flota = ui.view === 'drones';
  $('#flota').hidden = !flota;
  main.hidden = flota;
  main.replaceChildren();
  if (state && (ui.view === 'pilots' || ui.view === 'acu')) {
    main.append(h('div', { class: 'cambio', role: 'group', 'aria-label': 'Lista' }, [['pilots', 'Pilotos'], ['acu', 'ACU y ACA']].map(([v, t]) => h('button', { 'aria-pressed': String(ui.view === v), onclick: () => setView(v) }, t))));
  }
  if (flota) $('#subtitle').textContent = '';
  else if (ui.view === 'inicio') pintaInicio(main, ctx);
  else if (ui.view === 'patrullas') pintaPatrullas(main, ctx);
  else if (ui.view === 'data') renderData();
  else if (!state) {
    $('#subtitle').textContent = '';
    main.append(renderEmpty());
  } else if (ui.view === 'pilots') renderPilots();
  else renderAcu();
  renderDetail();
}

function renderEmpty() {
  return h('div', { class: 'empty' },
    h('h2', { text: 'Carga el Excel de formación' }),
    h('p', { text: 'La app empieza vacía. Elige el Excel de la oficina, o el que exporta tu app de Formación. Sus datos quedarán guardados solo en este dispositivo.' }),
    h('button', { class: 'btn primary block', onclick: () => fileInput.click() }, 'Importar Excel'),
    h('p', {}),
    h('button', {
      class: 'link',
      onclick: async () => { state = emptyState(); await saveState(state); render(); },
    }, 'Empezar sin Excel'));
}

// ---------- pilotos ----------
function matches(p, today) {
  if (ui.query.trim()) return matchesQuery(p, ui.query);
  if (ui.level && !(canFly(p) && pilotLevel(state, p, today) === ui.level)) return false;
  switch (ui.chip) {
    case 'unidad': return p.unit.trim() !== '';
    case 'teorico': return state.pilotColumns.some(c => c.kind === 'choice' && p.values[c.id]?.v === TEORICO);
    case STATUS.SIN_TITULOS: return p.status === STATUS.SIN_TITULOS;
    case STATUS.BAJA: return p.status === STATUS.BAJA;
    default: return true;
  }
}

const RANK = { expired: 3, soon: 2, ok: 1, none: 0 };
function urgencyKey(p, today) {
  const level = canFly(p) ? pilotLevel(state, p, today) : 'none';
  const dates = state.pilotColumns.filter(c => c.kind === 'expiry').map(c => p.values[c.id]).filter(v => v && v.t === 'd').map(v => v.v).sort();
  return { fly: canFly(p) ? 1 : 0, rank: RANK[level], first: dates[0] || '9999' };
}

function pilotCard(p, today) {
  const expiry = state.pilotColumns.filter(c => c.kind === 'expiry');
  const level = canFly(p) ? pilotLevel(state, p, today) : 'none';
  const tags = [];
  if (p.status === STATUS.SIN_TITULOS) tags.push(h('span', { class: 'tag sin_titulos', text: 'Sin títulos: no puede volar' }));
  if (p.status === STATUS.BAJA) tags.push(h('span', { class: 'tag baja', text: 'Baja: no puede volar' }));
  if (state.pilotColumns.some(c => c.kind === 'choice' && p.values[c.id]?.v === TEORICO)) tags.push(h('span', { class: 'tag teorico', text: 'STS solo teórico' }));
  const noteCount = Object.keys(p.cellNotes).length + (p.notes.name ? 1 : 0) + (p.notes.unit ? 1 : 0);
  if (noteCount) tags.push(h('span', { class: 'tag note', text: plural(noteCount, 'nota', 'notas') }));
  return h('li', {},
    h('button', {
      class: 'card', 'data-testid': 'pilot-card', dataset: { id: p.id, level, status: p.status },
      onclick: () => openDetail('pilot', p.id),
    },
    h('div', { class: 'top' }, h('span', { class: 'who', text: p.name }), p.unit.trim() ? h('span', { class: 'unit' }, h('img', { class: 'udr-logo', src: UDR_LOGO, alt: '', width: 28, height: 28 }), h('span', { text: patrolLabel(p.unit) })) : null),
    tags.length ? h('div', { class: 'tags' }, tags) : null,
    h('div', { class: 'pills' }, expiry.map((c) => {
      const info = pillInfo(p.values[c.id], today);
      return h('div', { class: `pill ${info.level}` }, h('b', { text: c.short }), h('span', { text: info.text }));
    }))));
}

function sortPilots(list, today) {
  if (ui.sort === 'alfabetico') return [...list].sort(compareNames);
  if (ui.sort === 'urgent') {
    return list.map(p => ({ p, k: urgencyKey(p, today) }))
      .sort((a, b) => b.k.fly - a.k.fly || b.k.rank - a.k.rank || a.k.first.localeCompare(b.k.first))
      .map(x => x.p);
  }
  return list;
}

// Filtro Unidad de Drones: un grupo por patrulla, en el orden oficial; sin patrulla, al final.
function patrolGroups(list, today) {
  const byRank = new Map();
  for (const p of list) {
    const r = patrolRank(p.unit);
    if (!byRank.has(r)) byRank.set(r, []);
    byRank.get(r).push(p);
  }
  return [...byRank.keys()].sort((a, b) => a - b).map(r => h('section', { class: 'patrol-group', 'data-testid': 'patrol-group' },
    h('h3', {}, h('span', { class: 'name', text: r < PATROLS.length ? PATROLS[r] : 'Falta la patrulla' }),
      h('span', { class: 'count', text: plural(byRank.get(r).length, 'piloto', 'pilotos') })),
    h('ul', { class: 'cards' }, byRank.get(r).map(p => pilotCard(p, today)))));
}

function renderPilotList(container, today) {
  const list = sortPilots(state.pilots.filter(p => matches(p, today)), today);
  const head = h('div', { class: 'list-head' },
    h('span', { text: list.length === state.pilots.length ? plural(list.length, 'piloto', 'pilotos') : `${list.length} de ${state.pilots.length}` }),
    h('label', { class: 'sort' }, h('span', { text: 'Ordenar' }), h('select', {
      'aria-label': 'Ordenar',
      onchange: (e) => {
        ui.sort = e.target.value;
        try { localStorage.setItem(SORT_KEY, ui.sort); } catch { /* sin almacenamiento: solo esta vez */ }
        renderPilotList(container, today);
      },
    }, SORTS.map(([v, label]) => h('option', { value: v, selected: ui.sort === v }, label)))));
  const grouped = ui.chip === 'unidad' && !ui.query.trim();
  const ul = grouped ? h('div', {}, patrolGroups(list, today)) : h('ul', { class: 'cards' }, list.map(p => pilotCard(p, today)));
  const empty = list.length ? null : h('div', { class: 'empty' }, h('p', { text: state.pilots.length ? 'Ningún piloto cumple estos filtros.' : 'Todavía no hay pilotos. Añade el primero con el botón +.' }));
  container.replaceChildren(head, ul, empty || '');
}

function renderPilots() {
  const today = todayISO();
  const flying = state.pilots.filter(canFly).length;
  $('#subtitle').textContent = `${plural(state.pilots.length, 'piloto', 'pilotos')}, ${flying} pueden volar`;
  const c = counts(state, today);
  const listBox = h('div', {});
  main.append(h('div', { class: 'searchbar' }, h('input', {
    class: 'search', type: 'search', placeholder: 'Buscar piloto o patrulla', 'aria-label': 'Buscar piloto', value: ui.query,
    oninput: (e) => {
      ui.query = e.target.value;
      if (ui.query.trim() && (ui.level || ui.chip !== 'todos')) {
        // Buscar siempre es entre todos: se sueltan el grupo y el filtro pulsados.
        ui.level = null;
        ui.chip = 'todos';
        main.querySelectorAll('.status [aria-pressed], .chips [aria-pressed]')
          .forEach(b => b.setAttribute('aria-pressed', String(b.dataset.chip === 'todos')));
      }
      renderPilotList(listBox, today);
    },
  })));
  const levelBtn = (level, label, cls) => h('button', {
    class: cls, 'aria-pressed': String(ui.level === level), 'data-count': c[level],
    onclick: () => { ui.level = ui.level === level ? null : level; ui.query = ''; render(); },
  }, h('strong', { text: c[level] }), h('span', { text: label }));
  main.append(h('div', { class: 'status' },
    levelBtn('expired', 'Caducados', 's-expired'),
    levelBtn('soon', 'Próximos', 's-soon'),
    levelBtn('ok', 'Al día', 's-ok')));
  if (state.meta.dirty) {
    main.append(h('div', { class: 'banner' },
      h('p', { text: `Hay cambios sin exportar desde el ${formatDate((state.meta.dirtySince || new Date().toISOString()).slice(0, 10))}.` }),
      h('button', { class: 'btn small primary', onclick: doExport }, 'Exportar')));
  }
  const chips = [['todos', 'Todos'], ['unidad', 'Unidad de Drones'], ['teorico', 'STS solo teórico'], [STATUS.SIN_TITULOS, 'Sin títulos'], [STATUS.BAJA, 'Baja']];
  main.append(h('div', { class: 'tools' },
    h('div', { class: 'chips', role: 'group', 'aria-label': 'Filtros' }, chips.map(([key, label]) => h('button', {
      class: 'chip', 'aria-pressed': String(ui.chip === key), dataset: { chip: key },
      onclick: () => { ui.chip = key; ui.query = ''; render(); },
    }, label)))));
  main.append(listBox);
  renderPilotList(listBox, today);
  const pressed = main.querySelector('.chips [aria-pressed="true"]');
  if (pressed && pressed.offsetLeft > window.innerWidth / 2) pressed.parentElement.scrollLeft = pressed.offsetLeft - 12;
  main.append(h('button', { class: 'fab', 'aria-label': 'Añadir piloto', onclick: newPilotDialog }, icon('plus')));
}

// ---------- ficha de piloto ----------
function fieldRow(label, val, opts = {}) {
  const today = todayISO();
  const st = opts.expiry ? stateText(val, today) : null;
  return h('button', { class: 'row', onclick: opts.onclick },
    h('span', { class: 'label', text: label }),
    h('span', { class: `value${val ? '' : ' none'}`, text: opts.display ?? valueText(val) }),
    st ? h('span', { class: `state ${st.level}`, text: st.text }) : null,
    opts.note ? h('span', { class: 'note', text: opts.note }) : null);
}

function renderPilotDetail(p) {
  const statusHelp = {
    [STATUS.SIN_TITULOS]: 'No puede volar: se ha formado pero no ha mandado sus titulaciones.',
    [STATUS.BAJA]: 'No puede volar: ha causado baja.',
  }[p.status];
  const seg = [[STATUS.ACTIVO, 'Puede volar'], [STATUS.SIN_TITULOS, 'Sin títulos'], [STATUS.BAJA, 'Baja']];
  const bar = h('div', { class: 'detail-bar' },
    h('button', { class: 'back', 'aria-label': 'Volver', onclick: closeDetail }, icon('back'), 'Volver'),
    h('div', { class: 'detail-name' },
      h('h2', { id: 'detail-title' }, h('button', { class: 'name-btn', 'aria-label': `Cambiar nombre de ${p.name}`, onclick: () => nameDialog(p, 'pilot') }, p.name)),
      p.unit.trim() ? h('img', { class: 'udr-logo', src: UDR_LOGO, alt: 'Unidad de Drones', width: 52, height: 52 }) : null),
    p.notes.name ? h('p', { class: 'name-note', text: `Nota: ${p.notes.name}` }) : null,
    h('div', { class: 'seg', role: 'group', 'aria-label': 'Estado' }, seg.map(([key, label]) => h('button', {
      'aria-pressed': String(p.status === key), dataset: { status: key },
      onclick: async () => { if (p.status !== key) { p.status = key; await commit(); } },
    }, label))),
    statusHelp ? h('p', { class: 'seg-help', text: statusHelp }) : null);

  const cols = state.pilotColumns;
  const groups = {
    cert: cols.filter(c => c.kind === 'expiry'),
    follow: cols.filter(c => c.kind === 'choice' || /avisado/i.test(c.header)),
  };
  groups.courses = cols.filter(c => !groups.cert.includes(c) && !groups.follow.includes(c));
  const row = (c) => fieldRow(c.header, p.values[c.id], { expiry: c.kind === 'expiry', note: p.cellNotes[c.id], onclick: () => fieldDialog(p, c) });
  const followRows = groups.follow.map((c) => {
    if (c.kind !== 'choice' && /avisado/i.test(c.header)) {
      return h('div', { class: 'row-with-action' }, row(c),
        h('button', {
          class: 'btn small',
          onclick: async () => { p.values[c.id] = { t: 'd', v: todayISO() }; await commit(); toast('Fecha de aviso puesta a hoy.'); },
        }, 'Avisado hoy'));
    }
    return row(c);
  });

  detailEl.replaceChildren(bar,
    h('div', { class: 'group' }, h('h3', { text: 'Unidad de Drones' }), h('div', { class: 'rows' },
      fieldRow('Patrulla', p.unit.trim() ? { t: 's', v: p.unit } : null, { display: patrolLabel(p.unit), note: p.notes.unit, onclick: () => patrolDialog(p) }))),
    groups.cert.length ? h('div', { class: 'group' }, h('h3', { text: 'Certificados' }), h('div', { class: 'rows' }, groups.cert.map(row))) : null,
    followRows.length ? h('div', { class: 'group' }, h('h3', { text: 'Seguimiento' }), h('div', { class: 'rows' }, followRows)) : null,
    groups.courses.length ? h('div', { class: 'group' }, h('h3', { text: 'Cursos' }), h('div', { class: 'rows' }, groups.courses.map(row))) : null,
    h('div', { class: 'danger-zone' }, h('button', {
      class: 'btn danger block',
      onclick: async () => {
        if (!window.confirm(`¿Eliminar a ${p.name}? Si ha dejado de volar, es mejor marcarlo como Baja.`)) return;
        state.pilots = state.pilots.filter(x => x !== p);
        ui.detail = null;
        await commit();
        toast('Piloto eliminado.');
      },
    }, 'Eliminar piloto')));
}

// ---------- ACU y ACA ----------
const shortHeader = (s) => (s.length > 30 ? `${s.slice(0, 28).trim()}…` : s);

function renderAcu() {
  $('#subtitle').textContent = plural(state.acu.length, 'persona', 'personas');
  const list = state.acu.map(p => h('li', {},
    h('button', { class: 'card', dataset: { id: p.id }, onclick: () => openDetail('acu', p.id) },
      h('div', { class: 'top' }, h('span', { class: 'who', text: p.name })),
      h('div', { class: 'acu-dates' }, state.acuColumns.filter(c => p.values[c.id]).map(c => h('span', { text: `${shortHeader(c.header)}: ${valueText(p.values[c.id])}` }))),
      (p.nameNote || Object.keys(p.cellNotes).length) ? h('div', { class: 'tags' }, h('span', { class: 'tag note', text: 'Con notas' })) : null)));
  main.append(h('div', { class: 'list-head' }, h('span', { text: 'Responsables de seguridad operacional' })));
  main.append(list.length ? h('ul', { class: 'cards' }, list) : h('div', { class: 'empty' }, h('p', { text: 'Todavía no hay nadie. Añade a la primera persona con el botón +.' })));
  main.append(h('button', { class: 'fab', 'aria-label': 'Añadir persona ACU o ACA', onclick: newAcuDialog }, icon('plus')));
}

function renderAcuDetail(p) {
  detailEl.replaceChildren(
    h('div', { class: 'detail-bar' },
      h('button', { class: 'back', 'aria-label': 'Volver a la lista', onclick: closeDetail }, icon('back'), 'ACU y ACA'),
      h('h2', { id: 'detail-title' }, h('button', { class: 'name-btn', 'aria-label': `Cambiar nombre de ${p.name}`, onclick: () => nameDialog(p, 'acu') }, p.name)),
      p.nameNote ? h('p', { class: 'name-note', text: `Nota: ${p.nameNote}` }) : null),
    h('div', { class: 'group' }, h('h3', { text: 'Formaciones' }), h('div', { class: 'rows' },
      state.acuColumns.map(c => fieldRow(c.header, p.values[c.id], { note: p.cellNotes[c.id], onclick: () => fieldDialog(p, { ...c, kind: 'date' }) })))),
    h('div', { class: 'danger-zone' }, h('button', {
      class: 'btn danger block',
      onclick: async () => {
        if (!window.confirm(`¿Eliminar a ${p.name} de ACU y ACA?`)) return;
        state.acu = state.acu.filter(x => x !== p);
        ui.detail = null;
        await commit();
      },
    }, 'Eliminar persona')));
}

function renderDetail() {
  const d = ui.detail;
  const item = d && state ? (d.kind === 'pilot' ? findPilot(d.id) : findAcu(d.id)) : null;
  if (!item) { ui.detail = null; detailEl.hidden = true; detailEl.replaceChildren(); return; }
  if (d.kind === 'pilot') renderPilotDetail(item); else renderAcuDetail(item);
  detailEl.hidden = false;
}

// ---------- hojas de edición ----------
function openSheet(title, subtitle, body, onSave, extraActions = []) {
  const error = h('p', { class: 'seg-help', role: 'status', style: 'color: var(--rojo); margin: 0' });
  const form = h('form', { method: 'dialog', novalidate: true },
    h('h2', { text: title }),
    subtitle ? h('p', { class: 'who-line', text: subtitle }) : null,
    body, error,
    h('div', { class: 'actions' },
      h('button', { class: 'btn primary', type: 'submit', value: 'save' }, onSave.label || 'Guardar'),
      ...extraActions,
      h('button', { class: 'btn', type: 'button', onclick: () => sheet.close() }, 'Cancelar')));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const problem = await onSave(form);
    if (problem) { error.textContent = problem; return; }
    sheet.close();
  });
  sheet.replaceChildren(form);
  sheet.showModal();
  // Con opciones para elegir, el foco va a la marcada: así el móvil no saca el teclado.
  const first = form.querySelector('input[type="radio"]:checked')
    || form.querySelector('input:not([type="checkbox"]):not([type="radio"]), textarea');
  if (first && !first.closest('[hidden]')) first.focus();
}

function noteField(value) {
  return h('label', { class: 'field' }, h('span', { text: 'Nota (sale como comentario en el Excel)' }),
    h('textarea', { name: 'note', rows: 3 }, value || ''));
}
const readNote = (form) => form.elements.note.value.trim();
function setNote(obj, key, text) { if (text) obj[key] = text; else delete obj[key]; }

function fieldDialog(p, col) {
  const current = p.values[col.id];
  const notes = p.cellNotes;
  let body;
  let read;
  if (col.kind === 'choice') {
    const options = [...STS_CHOICES, ''];
    if (current && !options.includes(current.v)) options.unshift(current.v);
    body = h('div', { class: 'choices', role: 'radiogroup', 'aria-label': col.header }, options.map(o => h('label', { class: 'choice' },
      h('input', { type: 'radio', name: 'choice', value: o, checked: (current?.v ?? '') === o }), o || 'Sin indicar')));
    read = (form) => {
      const v = form.elements.choice.value;
      return v ? { t: 's', v } : undefined;
    };
  } else {
    const isText = current?.t === 's';
    const dateInput = h('input', { type: 'date', name: 'date', value: current?.t === 'd' ? current.v : '' });
    const textInput = h('input', { type: 'text', name: 'text', value: isText ? current.v : '', placeholder: 'Por ejemplo: Pendiente certificado' });
    const dateBox = h('label', { class: 'field', hidden: isText }, h('span', { text: col.kind === 'expiry' ? 'Fecha de caducidad' : 'Fecha' }), dateInput);
    const textBox = h('label', { class: 'field', hidden: !isText }, h('span', { text: 'Texto' }), textInput);
    const toggle = h('input', {
      type: 'checkbox', name: 'useText', checked: isText,
      onchange: (e) => { dateBox.hidden = e.target.checked; textBox.hidden = !e.target.checked; },
    });
    const quick = h('div', { class: 'quick' },
      h('button', { class: 'btn small', type: 'button', onclick: () => { toggle.checked = false; dateBox.hidden = false; textBox.hidden = true; dateInput.value = todayISO(); } }, 'Hoy'));
    body = h('div', { class: 'field' }, dateBox, textBox, quick, h('label', { class: 'check' }, toggle, 'Escribir un texto en lugar de fecha'));
    read = (form) => {
      if (form.elements.useText.checked) {
        const t = form.elements.text.value.trim();
        return t ? { t: 's', v: t } : undefined;
      }
      const d = form.elements.date.value;
      return /^\d{4}-\d{2}-\d{2}$/.test(d) ? { t: 'd', v: d } : undefined;
    };
  }
  const save = async (form) => {
    const v = read(form);
    if (v) p.values[col.id] = v; else delete p.values[col.id];
    setNote(notes, col.id, readNote(form));
    const cleared = col.kind === 'expiry' ? clearAvisoIfRenewed(state, p, todayISO()) : null;
    await commit();
    avisoClearedToast(cleared);
    return null;
  };
  const clear = h('button', {
    class: 'btn danger', type: 'button',
    onclick: async () => {
      delete p.values[col.id];
      const cleared = col.kind === 'expiry' ? clearAvisoIfRenewed(state, p, todayISO()) : null;
      sheet.close();
      await commit();
      avisoClearedToast(cleared);
    },
  }, 'Vaciar');
  openSheet(col.header, p.name, h('div', { style: 'display:grid;gap:14px' }, body, noteField(notes[col.id])), save, [clear]);
}

function avisoClearedToast(cleared) {
  if (!cleared) return;
  const when = cleared.t === 'd' ? `del ${formatDate(cleared.v)}` : `(«${cleared.v}»)`;
  toast(`Todas sus titulaciones están al día: se ha quitado el aviso ${when}.`);
}

function nameDialog(p, kind) {
  const noteVal = kind === 'pilot' ? p.notes.name : p.nameNote;
  openSheet('Nombre y apellidos', null, h('div', { style: 'display:grid;gap:14px' },
    h('label', { class: 'field' }, h('span', { text: 'Nombre y apellidos' }), h('input', { name: 'name', value: p.name, autocomplete: 'off' })),
    noteField(noteVal)), async (form) => {
    const name = form.elements.name.value;
    if (!name.trim()) return 'Escribe el nombre.';
    p.name = name;
    if (kind === 'pilot') setNote(p.notes, 'name', readNote(form)); else p.nameNote = readNote(form);
    await commit();
    return null;
  });
}

function patrolDialog(p) {
  const current = p.unit.trim();
  const options = ['', ...PATROLS];
  // Un valor antiguo del Excel («Unidad», «Reserva 1»…) se ofrece tal cual para no perderlo.
  if (current && !PATROLS.includes(current)) options.splice(1, 0, current);
  openSheet('Unidad de Drones', p.name, h('div', { style: 'display:grid;gap:14px' },
    h('div', { class: 'choices', role: 'radiogroup', 'aria-label': 'Patrulla' }, options.map(o => h('label', { class: 'choice' },
      h('input', { type: 'radio', name: 'unit', value: o, checked: current === o }), patrolLabel(o)))),
    noteField(p.notes.unit)), async (form) => {
    p.unit = form.elements.unit.value;
    setNote(p.notes, 'unit', readNote(form));
    await commit();
    return null;
  });
}

function newPilotDialog() {
  const save = async (form) => {
    const name = form.elements.name.value.trim();
    if (!name) return 'Escribe el nombre del piloto.';
    const p = addPilot(state, name);
    p.unit = form.elements.unit.value;
    await commit();
    openDetail('pilot', p.id);
    return null;
  };
  save.label = 'Añadir';
  openSheet('Nuevo piloto', 'Se añade al final de la tabla, como en el Excel.', h('div', { style: 'display:grid;gap:14px' },
    h('label', { class: 'field' }, h('span', { text: 'Nombre y apellidos' }), h('input', { name: 'name', autocomplete: 'off', required: true })),
    h('label', { class: 'field' }, h('span', { text: 'Patrulla de la Unidad de Drones' }),
      h('select', { name: 'unit' }, ['', ...PATROLS].map(o => h('option', { value: o }, patrolLabel(o)))))), save);
}

function newAcuDialog() {
  const save = async (form) => {
    const name = form.elements.name.value.trim();
    if (!name) return 'Escribe el nombre.';
    const p = addAcuPerson(state, name);
    await commit();
    openDetail('acu', p.id);
    return null;
  };
  save.label = 'Añadir';
  openSheet('Nueva persona ACU o ACA', null,
    h('label', { class: 'field' }, h('span', { text: 'Nombre y apellidos' }), h('input', { name: 'name', autocomplete: 'off', required: true })), save);
}

function newColumnDialog(kind) {
  const existing = kind === 'pilot'
    ? ['Nombre y apellidos', state.meta.unitHeader || 'Columna1', ...state.pilotColumns.map(c => c.header)]
    : state.acuColumns.map(c => c.header);
  const save = async (form) => {
    const header = form.elements.header.value.trim();
    if (!header) return 'Escribe el nombre de la formación.';
    if (existing.some(e => fold(e) === fold(header))) return 'Ya existe una formación con ese nombre.';
    if (kind === 'pilot') addPilotColumn(state, header); else addAcuColumn(state, header);
    await commit();
    toast(`Formación «${header}» añadida.`);
    return null;
  };
  save.label = 'Añadir';
  openSheet(kind === 'pilot' ? 'Nueva formación de pilotos' : 'Nueva formación ACU y ACA',
    kind === 'pilot' ? 'Saldrá como una columna nueva al final de la tabla del Excel.' : 'Saldrá como una columna más bajo «FORMACIONES».',
    h('label', { class: 'field' }, h('span', { text: 'Nombre de la formación (encabezado de la columna)' }), h('input', { name: 'header', autocomplete: 'off' })), save);
}

// ---------- datos: importar y exportar ----------
async function doExport() {
  let bytes;
  try {
    bytes = await exportWorkbook(state);
  } catch (e) {
    toast(`No se ha podido generar el Excel: ${e.message}`, true);
    return;
  }
  const file = new File([bytes], EXPORT_NAME, { type: XLSX_MIME });
  const touch = window.matchMedia('(pointer: coarse)').matches;
  let done = false;
  if (touch && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: EXPORT_NAME });
      done = true;
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  if (!done) {
    const url = URL.createObjectURL(file);
    const a = h('a', { href: url, download: EXPORT_NAME });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  state.meta.lastExport = new Date().toISOString();
  state.meta.dirty = false;
  state.meta.dirtySince = null;
  await saveState(state);
  render();
  toast('Excel exportado.');
}

async function doImport(file) {
  if (!file) return;
  if (state && (state.pilots.length || state.acu.length)) {
    const lost = state.meta.dirty ? ' Tienes cambios sin exportar: se perderán.' : '';
    const ok = window.confirm(`Esto sustituye los ${state.pilots.length} pilotos y ${state.acu.length} personas ACU/ACA de la app por los del Excel.${lost} ¿Continuar?`);
    if (!ok) return;
  }
  let next;
  try {
    next = await importWorkbook(await file.arrayBuffer());
  } catch (e) {
    const msg = {
      NO_ES_EXCEL: 'Ese archivo no es un Excel (.xlsx). No se ha cambiado nada.',
      NO_ES_FORMACION: 'Ese Excel no es el de formación de pilotos: falta la hoja con «Nombre y apellidos» y las caducidades. No se ha cambiado nada.',
    }[e.message] || `No se ha podido leer el Excel (${e.message}). No se ha cambiado nada.`;
    toast(msg, true);
    return;
  }
  state = next;
  await saveState(state);
  ui.detail = null;
  ui.level = null;
  ui.chip = 'todos';
  ui.query = '';
  render();
  toast(`Excel importado: ${plural(state.pilots.length, 'piloto', 'pilotos')} y ${plural(state.acu.length, 'persona', 'personas')} ACU/ACA.`);
  requestPersistence().then(() => { if (ui.view === 'data') render(); });
}

async function renderData() {
  $('#subtitle').textContent = 'Guardados solo en este dispositivo';
  const persist = h('p', { class: 'meta-line' });
  main.append(h('h2', { class: 'titulo', text: 'Formación de pilotos' }));
  if (state) renderDataPilots();
  else main.append(h('section', { class: 'section' }, h('h2', { text: 'Importar Excel' }), h('p', { text: 'Carga el Excel de formación de la oficina.' }), h('button', { class: 'btn primary block', onclick: () => fileInput.click() }, 'Importar Excel')));
  main.append(h('h2', { class: 'titulo', text: 'Drones, mandos y baterías' }));
  const caja = h('section', { class: 'section fl' });
  caja.innerHTML = window.Flota.datos(); // textos fijos de la app, sin datos de los Excel
  main.append(caja,
    h('h2', { class: 'titulo', text: 'Privacidad' }),
    h('section', { class: 'section' },
      h('p', { text: 'Los datos están solo en este dispositivo, dentro de la app, y no se envían a ningún sitio. Si borras los datos del navegador o desinstalas la app, se pierden: guarda los dos Excel cuando hagas cambios.' }),
      h('p', { text: 'El Excel de drones incluye las contraseñas de activación. Guárdalo en un sitio seguro.' }),
      h('p', { text: 'En iPhone, ábrela siempre desde su icono en la pantalla de inicio. Así Safari no borra los datos aunque pases días sin abrirla.' }),
      persist));
  if (navigator.storage && navigator.storage.persisted) {
    const ok = await navigator.storage.persisted();
    persist.textContent = ok ? 'El navegador ha aceptado conservar los datos.' : 'El navegador podría borrar los datos si le falta espacio. Instalar la app lo evita.';
  }
}

function renderDataPilots() {
  const m = state.meta;
  const authorInput = h('input', { name: 'author', value: m.noteAuthor || '', autocomplete: 'off' });
  authorInput.addEventListener('change', async () => { m.noteAuthor = authorInput.value.trim(); await commit(); toast('Autor de las notas guardado.'); });
  main.append(
    h('section', { class: 'section' },
      h('h2', { text: 'Exportar a Excel' }),
      h('p', { text: 'Genera el Excel con el mismo formato que el de la oficina, listo para sustituirlo.' }),
      h('button', { class: 'btn primary block', onclick: doExport }, 'Exportar Excel'),
      h('p', { class: 'meta-line', text: m.lastExport ? `Último exportado: ${fmtDateTime(m.lastExport)}.` : 'Todavía no has exportado desde este móvil.' }),
      m.dirty ? h('p', { class: 'meta-line', text: 'Tienes cambios que aún no están en ningún Excel.' }) : null),
    h('section', { class: 'section' },
      h('h2', { text: 'Importar Excel' }),
      h('p', { text: 'Carga el Excel de la oficina. Sustituye todo lo que hay ahora en la app: úsalo al empezar o si alguien ha cambiado el de la oficina.' }),
      h('button', { class: 'btn block', onclick: () => fileInput.click() }, 'Importar Excel'),
      m.lastImport ? h('p', { class: 'meta-line', text: `Último importado: ${fmtDateTime(m.lastImport)}.` }) : null),
    h('section', { class: 'section' },
      h('h2', { text: 'Formaciones' }),
      h('p', { text: 'Columnas de la hoja de pilotos, en el orden del Excel:' }),
      h('ul', {}, state.pilotColumns.map(c => h('li', { text: c.header }))),
      h('button', { class: 'btn block', onclick: () => newColumnDialog('pilot') }, 'Añadir formación de pilotos'),
      h('p', { text: 'Formaciones de ACU y ACA:', style: 'margin-top:16px' }),
      h('ul', {}, state.acuColumns.map(c => h('li', { text: c.header }))),
      h('button', { class: 'btn block', onclick: () => newColumnDialog('acu') }, 'Añadir formación ACU y ACA')),
    h('section', { class: 'section' },
      h('h2', { text: 'Notas' }),
      h('label', { class: 'field' }, h('span', { text: 'Autor que aparece en los comentarios del Excel' }), authorInput)));
}

// ---------- lo que usan Inicio y Patrullas ----------
const ctx = {
  h, plural, pillInfo,
  get state() { return state; },
  subtitulo: (t) => { $('#subtitle').textContent = t; },
  abrePiloto: (id) => openDetail('pilot', id),
  verPilotos: (level) => { ui.level = level; ui.chip = 'todos'; ui.query = ''; setView('pilots'); },
  verDrones: (tab, filtro) => { window.Flota.irA(tab, filtro); setView('drones'); },
  verDatos: () => setView('data'),
  importaPilotos: () => fileInput.click(),
  exportaPilotos: doExport,
  urgencia: (p) => urgencyKey(p, todayISO()),
};
// Cuando cambia la flota se repasan las pantallas que la resumen.
window.Flota.alCambiar = () => { if (['inicio', 'patrullas', 'data'].includes(ui.view) && !main.contains(document.activeElement?.closest('input,textarea'))) render(); };

// ---------- arranque ----------
document.querySelectorAll('.tabs [role="tab"]').forEach((t) => t.addEventListener('click', () => setView(t.dataset.view)));
fileInput.addEventListener('change', async () => {
  const f = fileInput.files[0];
  fileInput.value = '';
  await doImport(f);
});
sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });

(async () => {
  try {
    state = await loadState();
    if (state) migrateState(state);
  } catch {
    state = null;
    toast('No se han podido leer los datos guardados en este móvil.', true);
  }
  render();
})();
