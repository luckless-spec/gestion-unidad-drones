// Reglas de la flota. Sin pantalla ni base de datos: se prueba con node.
(function (G) {
  const ASIGNACIONES = [
    ['UTV', Array.from({ length: 10 }, (_, i) => 'UTV ' + (i + 1))],
    ['Coordinación', ['Sección de Coordinación']],
    ['Unidad de Drones', ['Badajoz', 'Cáceres'].flatMap(p => [1, 2, 3].map(n => `Patrulla ${p} ${n}`))],
  ];
  const ACCIONES = [
    'Reparación interna (mandar al Jefe de Unidad)',
    'Mandar a servicio técnico',
    'Mandada a servicio técnico',
    'Pendiente de verificar reparación',
    'Desechada',
  ];
  const MODELOS = { 'Mavic 3T': 4, 'Matrice 350 RTK': 6, 'Matrice 4TD': 4 }; // modelo → baterías de serie
  const COLS = ['drones', 'mandos', 'baterias'];

  const lista = (st, col) => Object.entries(st[col] || {}).filter(([, v]) => v).map(([id, v]) => ({ id, ...v }))
    .sort((a, b) => (a.n ?? 0) - (b.n ?? 0) || a.id.localeCompare(b.id));
  const de = (st, col, dron) => lista(st, col).filter(x => x.dron === dron);

  function aplica(st, patch) {
    const r = { ...st };
    for (const col in patch) {
      r[col] = { ...r[col] };
      for (const id in patch[col]) {
        const v = patch[col][id];
        r[col][id] = v === null ? null : { ...r[col][id], ...v };
      }
    }
    return r;
  }
  function inverso(st, patch) {
    const r = {};
    for (const col in patch) {
      r[col] = {};
      for (const id in patch[col]) {
        const antes = st[col]?.[id], v = patch[col][id];
        if (!antes) r[col][id] = null;
        else if (v === null) r[col][id] = { ...antes };
        else r[col][id] = Object.fromEntries(Object.keys(v).map(k => [k, antes[k] ?? null]));
      }
    }
    return r;
  }

  const normaliza = s => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const PREFIJO = /^(1581F|1622F|4LFC|5YSZ|9N9U|4ERP)/;
  // Posibles números de serie dentro del texto de un código o de una etiqueta, el más probable primero.
  function seriales(texto) {
    let t = String(texto ?? '');
    try { t = decodeURIComponent(t); } catch { /* se deja tal cual */ }
    const puntos = s => PREFIJO.test(s) ? 3 : /[A-Z]/.test(s) && /\d/.test(s) ? (s.length === 14 || s.length === 20 ? 2 : 1) : 0;
    const vistos = [...new Set(t.toUpperCase().match(/[A-Z0-9]{8,24}/g) || [])].filter(s => /\d/.test(s));
    return vistos.map((s, i) => [s, puntos(s), i]).sort((a, b) => b[1] - a[1] || a[2] - b[2]).map(x => x[0]).slice(0, 5);
  }
  const fiable = s => /[A-Z]/.test(s) && /\d/.test(s) && s.length >= 12;

  const CAMPOS_SERIE = { drones: ['serie', 'serie2', 'paraSerie', 'ftsSerie'], mandos: ['serie'], baterias: ['serie'] };
  function duplicado(st, serie, col, id, campo) {
    const s = normaliza(serie);
    if (!s) return null;
    for (const c of COLS) for (const x of lista(st, c)) for (const k of CAMPOS_SERIE[c])
      if (normaliza(x[k]) === s && !(c === col && x.id === id && k === campo)) return { col: c, id: x.id };
    return null;
  }

  // Todos los números que están en más de un equipo
  function duplicados(st) {
    const m = new Map();
    for (const col of COLS) for (const x of lista(st, col)) for (const s of new Set(CAMPOS_SERIE[col].map(k => normaliza(x[k])).filter(Boolean))) m.set(s, [...(m.get(s) || []), { col, id: x.id }]);
    return [...m].filter(([, e]) => e.length > 1).map(([serie, equipos]) => ({ serie, equipos }));
  }

  // Paracaídas y FTS que lleva un dron. Su avería se guarda en el propio dron, aparte de la de la aeronave.
  const EXTRAS = [['paracaidas', 'paraAveria', 'paraSerie', 'Paracaídas'], ['fts', 'ftsAveria', 'ftsSerie', 'FTS']];
  const extras = d => EXTRAS.filter(e => d?.[e[0]]).map(([, k, s, nombre]) => ({ k, nombre, serie: d[s], averia: d[k] || null }));

  // 'mal' = inutilizado; 'aviso' = la aeronave está bien, pero falla el mando, una batería, el paracaídas o el FTS
  function estadoDron(st, id) {
    if (st.drones[id]?.averia) return 'mal';
    return [...de(st, 'mandos', id), ...de(st, 'baterias', id), ...extras(st.drones[id])].some(x => x.averia) ? 'aviso' : 'ok';
  }

  // Pone un mando a un dron. Si se intercambia, el otro dron recibe el mando que éste tenía; si no, pasa a la reserva.
  function cambiaMando(st, dron, mando, intercambiar) {
    const p = {}, otro = mando ? st.mandos[mando].dron : null;
    for (const m of de(st, 'mandos', dron)) if (m.id !== mando) p[m.id] = { dron: intercambiar && otro ? otro : null };
    if (mando) p[mando] = { dron };
    return { mandos: p };
  }

  const nuevoId = (st, col) => {
    const l = { drones: 'd', mandos: 'm', baterias: 'b' }[col];
    const n = Math.max(0, ...Object.keys(st[col] || {}).map(k => +k.slice(1) || 0)) + 1;
    return { id: l + String(n).padStart(3, '0'), n };
  };

  const hoyISO = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const dias = (iso, hoy) => Math.round((Date.parse(iso) - Date.parse(hoy)) / 864e5);
  const fecha = iso => /^\d{4}-\d\d-\d\d$/.test(iso || '') ? iso.split('-').reverse().join('/') : '';

  function avisos(st, hoy, margen = 90) {
    const r = [];
    for (const d of lista(st, 'drones')) {
      for (const [k, que] of [['care', 'DJI Care'], ['paraCaduca', 'Paracaídas']]) {
        if (!d[k] || (k === 'paraCaduca' && !d.paracaidas)) continue;
        const n = dias(d[k], hoy);
        if (n <= margen) r.push({ id: d.id, n: d.n, que, fecha: d[k], dias: n });
      }
    }
    return r.sort((a, b) => a.dias - b.dias);
  }

  const L = { ASIGNACIONES, ACCIONES, MODELOS, COLS, lista, de, aplica, inverso, normaliza, seriales, fiable, duplicado, duplicados, extras, estadoDron, cambiaMando, nuevoId, hoyISO, dias, fecha, avisos };
  if (typeof module !== 'undefined') module.exports = L; else G.L = L;
})(globalThis);
