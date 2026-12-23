// Inicio y Patrullas: juntan lo que hay en Pilotos y en Drones. Solo leen; los cambios se hacen en cada ficha.
import { canFly, counts, PATROLS, patrolRank, compareNames, STATUS } from '../pilotos/model.js';
import { todayISO } from '../pilotos/dates.js';

const LISTA = 6; // filas a la vista en Inicio
const ESTADO = { ok: 'Operativo', aviso: 'Avería parcial', mal: 'Inutilizado' };
const F = () => window.Flota;
const NIVEL = { expired: 2, soon: 1 };

// Certificados caducados o a punto de caducar de un piloto, el peor primero.
function pendientes(c, p, today) {
  return c.state.pilotColumns.filter(k => k.kind === 'expiry' && p.values[k.id]?.t === 'd')
    .map(k => ({ que: k.short, fecha: p.values[k.id].v, ...c.pillInfo(p.values[k.id], today) }))
    .filter(x => NIVEL[x.level]).sort((a, b) => a.fecha.localeCompare(b.fecha));
}

function filaPiloto(c, p, today) {
  const { h } = c, l = pendientes(c, p, today), tiene = c.state.pilotColumns.some(k => k.kind === 'expiry' && p.values[k.id]?.t === 'd');
  const [cls, txt] = p.status === STATUS.BAJA ? ['mal', 'Baja'] : p.status === STATUS.SIN_TITULOS ? ['aviso', 'Sin títulos']
    : l.length ? [l[0].level, l[0].level === 'expired' ? 'Caducado' : l[0].text] : tiene ? ['ok', 'Al día'] : ['', 'Sin fechas'];
  return h('button', { class: 'fila-r sin-num', dataset: { id: p.id }, onclick: () => c.abrePiloto(p.id) },
    h('span', { class: 'q' }, p.name, canFly(p) && l.length ? h('small', { text: l.map(x => `${x.que}: ${x.level === 'expired' ? 'caducado' : x.text === 'Hoy' ? 'hoy' : x.text}`).join(' · ') }) : null),
    h('span', { class: `marca ${cls}`, text: txt }));
}

function filaDron(c, d) {
  const { h } = c, st = F().st(), e = F().etq(d), b = L.de(st, 'baterias', d.id), m = L.de(st, 'mandos', d.id), buenas = b.filter(x => !x.averia).length;
  const mando = !m.length ? 'sin mando' : m.some(x => !x.averia) ? 'mando operativo' : 'mando inutilizado';
  return h('button', { class: 'fila-r', onclick: () => F().abre('drones', d.id) },
    h('span', { class: `num ${e}`, text: d.n }),
    h('span', { class: 'q' }, d.modelo, h('small', { text: `${mando} · ${buenas === b.length ? c.plural(b.length, 'batería', 'baterías') : `${buenas} de ${b.length} baterías operativas`}` })),
    h('span', { class: `marca ${e}`, text: ESTADO[e] }));
}

const cifra = ({ h }, n, txt, cls, onclick) => h('button', { class: cls, onclick, 'data-n': n }, h('strong', { text: n }), h('span', { text: txt }));

export function pintaInicio(main, c) {
  const { h, state } = c, flota = F().listo(), today = todayISO();
  c.subtitulo('Agentes del Medio Natural');
  main.classList.remove('ancho');
  if (!state || F().vacio()) { const b = h('div', { class: 'fl bloque' }); b.innerHTML = F().instala(); if (b.firstChild) main.append(b); }
  if (state?.meta.dirty) main.append(h('div', { class: 'banner' }, h('p', { text: 'Hay cambios en Pilotos que no están en ningún Excel.' }), h('button', { class: 'btn small primary', onclick: c.exportaPilotos }, 'Exportar')));
  const rec = F().recordatorio();
  if (rec) { const b = h('div', { class: 'fl bloque' }); b.innerHTML = rec; main.append(b); } // texto fijo, sin datos

  if (state) {
    const n = counts(state, today);
    main.append(h('section', { class: 'bloque' }, h('h2', { text: 'Pilotos' }), h('div', { class: 'cifras' },
      cifra(c, n.expired, 'Con algo caducado', 'mal', () => c.verPilotos('expired')),
      cifra(c, n.soon, 'Caducan en 120 días', 'aviso', () => c.verPilotos('soon')),
      cifra(c, n.ok, 'Al día', 'bien', () => c.verPilotos('ok')))));
  } else {
    main.append(h('section', { class: 'bloque carga' }, h('h2', { text: 'Pilotos' }), h('p', { class: 'nada', text: 'Carga el Excel de formación de la oficina, o el que exporta tu app de Formación.' }),
      h('button', { class: 'btn primary block', onclick: c.importaPilotos }, 'Cargar Excel de formación')));
  }
  if (flota) {
    const ds = L.lista(F().st(), 'drones'), k = e => ds.filter(d => F().etq(d) === e).length;
    main.append(h('section', { class: 'bloque' }, h('h2', { text: 'Drones' }), h('div', { class: 'cifras' },
      cifra(c, k('mal'), 'Inutilizados', 'mal', () => c.verDrones('drones', { e: 'mal' })),
      cifra(c, k('aviso'), 'Con avería parcial', 'aviso', () => c.verDrones('drones', { e: 'aviso' })),
      cifra(c, k('ok'), 'Operativos', 'bien', () => c.verDrones('drones', { e: 'ok' })))));
  } else if (F().vacio()) {
    main.append(h('section', { class: 'bloque carga' }, h('h2', { text: 'Drones' }), h('p', { class: 'nada', text: 'Carga el Excel que descarga tu app Control de drones.' }),
      h('label', { class: 'btn primary block', for: 'x-file' }, 'Cargar Excel de drones')));
  }

  const bloque = (t, filas, mas) => filas.length && main.append(h('section', { class: 'bloque' }, h('h2', { text: t }), h('div', { class: 'rows' }, filas.slice(0, LISTA)),
    filas.length > LISTA ? h('button', { class: 'link mas', onclick: mas }, `Ver los ${filas.length}`) : null));
  if (state) {
    const l = state.pilots.filter(p => canFly(p) && pendientes(c, p, today).length).map(p => ({ p, k: c.urgencia(p) }))
      .sort((a, b) => b.k.rank - a.k.rank || a.k.first.localeCompare(b.k.first));
    const cad = l.filter(x => x.k.rank === 3), pro = l.filter(x => x.k.rank === 2);
    bloque('Certificados caducados', cad.map(x => filaPiloto(c, x.p, today)), () => c.verPilotos('expired'));
    bloque('Certificados que caducan pronto', pro.map(x => filaPiloto(c, x.p, today)), () => c.verPilotos('soon'));
  }
  if (flota) {
    const st = F().st();
    bloque('Equipos averiados', F().averias().map(({ c: col, x, extra, averia }) => {
      const d = col === 'drones' ? x : st.drones[x.dron];
      return h('button', { class: 'fila-r sin-num', onclick: () => F().abre(col, x.id) },
        h('span', { class: 'q' }, extra ? `${extra.nombre} del dron ${x.n}` : col === 'drones' ? `Dron ${x.n}` : `${col === 'mandos' ? 'Mando' : 'Batería'} ${x.cod}`,
          h('small', { text: [d ? (col === 'drones' ? d.asignado : `Dron ${d.n} · ${d.asignado}`) : 'En reserva', averia.accion || 'Falta elegir la acción'].join(' · ') })),
        h('span', { class: 'marca', text: `Desde ${L.fecha(averia.desde)}` }));
    }), () => c.verDrones('averias'));
    bloque('Caducidades de los drones', L.avisos(st, L.hoyISO()).map(a => h('button', { class: 'fila-r sin-num', onclick: () => F().abre('drones', a.id) },
      h('span', { class: 'q' }, `Dron ${a.n}`, h('small', { text: `${a.que} · ${L.fecha(a.fecha)}` })),
      h('span', { class: `marca ${a.dias < 0 ? 'mal' : 'aviso'}`, text: a.dias < 0 ? 'Caducado' : a.dias === 0 ? 'Hoy' : c.plural(a.dias, 'día', 'días') }))), () => c.verDrones('inicio'));
  }
}

export function pintaPatrullas(main, c) {
  const { h, state } = c, flota = F().listo(), today = todayISO();
  main.classList.add('ancho');
  c.subtitulo('Pilotos y equipos de cada patrulla');
  const caja = h('div', { class: 'dos-col' });
  main.append(caja);
  const pilotos = r => (state?.pilots || []).filter(p => p.unit.trim() && patrolRank(p.unit) === r).sort(compareNames);
  const seccion = (nombre, ps, ds) => caja.append(h('section', { class: 'bloque', 'data-patrulla': nombre },
    h('h2', {}, nombre, h('small', { text: [state && c.plural(ps.length, 'piloto', 'pilotos'), ds && c.plural(ds.length, 'dron', 'drones')].filter(Boolean).join(', ') })),
    h('div', { class: 'rows' },
      h('p', { class: 'sub', text: 'Pilotos' }), !state ? h('p', { class: 'nada', text: 'Falta cargar el Excel de formación.' }) : ps.length ? ps.map(p => filaPiloto(c, p, today)) : h('p', { class: 'nada', text: 'Sin pilotos asignados' }),
      ds ? [h('p', { class: 'sub', text: 'Drones' }), ...(ds.length ? ds.map(d => filaDron(c, d)) : [h('p', { class: 'nada', text: flota ? 'Sin drones asignados' : 'Falta cargar el Excel de drones.' })])] : null)));
  PATROLS.forEach((nombre, r) => seccion(nombre, pilotos(r), nombre === 'Reserva' ? null : flota ? L.lista(F().st(), 'drones').filter(d => d.asignado === 'Patrulla ' + nombre) : []));
  const sin = pilotos(PATROLS.length);
  if (sin.length) seccion('Falta la patrulla', sin, null);
}
