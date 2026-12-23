// Versión independiente: hace de base de datos, descargas y lector de números usando solo este dispositivo. No envía nada fuera.
const Local = (() => {
  const abierta = new Promise((ok, no) => {
    const r = indexedDB.open('gestion-udr-flota', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('docs');
    r.onsuccess = () => ok(r.result); r.onerror = () => no({ code: 'revoked' });
  });
  async function tx(modo, f) {
    const b = await abierta;
    return new Promise((ok, no) => {
      const t = b.transaction('docs', modo), s = t.objectStore('docs'), r = f(s);
      t.oncomplete = () => ok(r instanceof IDBRequest ? r.result : undefined); t.onabort = t.onerror = () => no({ code: t.error?.name === 'QuotaExceededError' ? 'quota_exceeded' : 'escritura' });
    });
  }
  const mezcla = (a, b) => { const r = { ...a }; for (const k in b) r[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && r[k] && typeof r[k] === 'object' ? mezcla(r[k], b[k]) : b[k]; return r; };
  const oyentes = {}, avisaA = k => oyentes[k]?.forEach(f => f());
  const oye = (k, f) => { (oyentes[k] ||= []).push(f); f(); };
  const leeDoc = k => tx('readonly', s => s.get(k));
  const RANGO = IDBKeyRange.bound('historial/', 'historial/\uffff');
  const leeHist = async () => (await tx('readonly', s => s.getAll(RANGO))).sort((a, b) => b.t - a.t);
  const META = { ultimaCopia: 0, cambios: 0 }; let meta = { ...META };
  const guardaMeta = m => { meta = { ...meta, ...m }; return tx('readwrite', s => s.put(meta, 'meta')); };

  const db = {
    doc: k => ({
      onSnapshot: (f, mal) => oye(k, () => leeDoc(k).then(v => { const e = v && typeof v === 'object'; f({ exists: !!e, data: () => v, metadata: { fromCache: false } }); }, mal)),
      update: async p => { await tx('readwrite', s => { const g = s.get(k); g.onsuccess = () => s.put(mezcla(g.result || {}, p), k); }); avisaA(k); },
      set: async v => { await tx('readwrite', s => { s.put(v, k); }); if (k.startsWith('historial/')) { await guardaMeta({ cambios: meta.cambios + 1 }); avisaA('historial'); } },
    }),
    collection: k => { let n = Infinity; const snap = async () => ({ docs: (await leeHist()).slice(0, n).map(h => ({ data: () => h })) });
      const q = { orderBy: () => q, limit: x => (n = x, q), get: () => (n = Infinity, snap()), onSnapshot: (f, mal) => oye(k, () => snap().then(f, mal)) }; return q; },
  };

  // Cambia todos los datos de una vez. Devuelve los anteriores para poder deshacerlo.
  async function sustituye(d, m) {
    const antes = { docs: {}, meta };
    for (const c of L.COLS) antes.docs['flota/' + c] = await leeDoc('flota/' + c);
    for (const h of await leeHist()) antes.docs['historial/' + h.id] = h;
    meta = m;
    await tx('readwrite', s => { s.clear(); for (const k in d) if (d[k]) s.put(d[k], k); s.put(meta, 'meta'); });
    L.COLS.forEach(c => avisaA('flota/' + c)); avisaA('historial');
    return antes;
  }
  const aDocs = r => ({ ...Object.fromEntries(L.COLS.map(c => ['flota/' + c, r[c]])), ...Object.fromEntries((r.historial || []).map(h => ['historial/' + h.id, h])) });
  async function lee(file) {
    await Escaner.carga(LIBS.exceljs);
    const wb = new ExcelJS.Workbook();
    try { await wb.xlsx.load(await file.arrayBuffer()); } catch { throw new Error('No se puede abrir. Tiene que ser un archivo de Excel .xlsx descargado desde la app.'); }
    return leeLibro(wb);
  }

  const tactil = matchMedia('(pointer: coarse)').matches;
  const pulsa = f => new Promise((ok, no) => { // el iPhone exige un toque reciente para abrir el menú de compartir
    const d = document.createElement('dialog'); d.className = 'aviso-guardar fl';
    d.innerHTML = '<p><strong>El Excel está listo.</strong></p><p>Elige «Guardar en Archivos» para conservar la copia.</p><button class="grande pri">Guardar Excel</button><button class="grande">Cancelar</button>';
    const [si, na] = d.querySelectorAll('button');
    si.onclick = () => f().then(ok, no).finally(() => { d.close(); d.remove(); }); na.onclick = () => { d.close(); d.remove(); no({ code: 'declined' }); };
    d.oncancel = () => { d.remove(); no({ code: 'declined' }); };
    document.body.append(d); d.showModal();
  });
  const downloads = {
    async save({ filename, data }) {
      const f = new File([data], filename, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      if (tactil && navigator.canShare?.({ files: [f] })) {
        try { await pulsa(() => navigator.share({ files: [f] })); } catch (e) { throw e?.name === 'AbortError' ? { code: 'declined' } : e; }
      } else { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
      await guardaMeta({ ultimaCopia: Date.now(), cambios: 0 }); avisaA('flota/drones');
      return { status: 'saved' };
    },
  };

  // Lectura del número impreso dentro del propio móvil
  let ocr;
  const sample = {
    limits: async () => ({ images: {} }),
    async json(_, { images }) {
      ocr ||= (async () => {
        await Escaner.carga(LIBS.tesseract);
        const abs = p => new URL(p, location.href).href;
        const w = await Tesseract.createWorker('eng', 1, { workerPath: abs('libs/worker.min.js'), corePath: abs('libs/tesseract-core-simd-lstm.wasm.js'), langPath: abs('libs'), workerBlobURL: false, cacheMethod: 'none' });
        await w.setParameters({ tessedit_pageseg_mode: '11', tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:/-. ' });
        return w;
      })().catch(e => { ocr = null; throw e; });
      const { data } = await (await ocr).recognize(images[0]);
      return { seriales: L.seriales(data.text).filter(L.fiable) };
    },
  };

  const NOMBRE = { drones: 'drones', mandos: 'mandos', baterias: 'baterías' };
  const instalada = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const iphone = /iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const instala = () => iphone && !instalada ? '<div class="nota"><strong>Instálala antes de cargar los datos.</strong><br>En Safari, pulsa Compartir y «Añadir a pantalla de inicio». Después ábrela desde el icono y carga allí el Excel: el icono y Safari guardan los datos por separado.</div>' : '';
  const boton = (t, c = '') => `<label class="btn grande ${c}" for="x-file">${t}</label>`;
  let sinRed = false;
  const L_ = {
    instala,
    bienvenida: () => `${instala()}<h2>Carga el Excel de drones</h2><p>Elige el que descarga tu app Control de drones con «Descargar Excel». Los datos se guardan solo en este dispositivo.</p>${boton('Cargar Excel', 'pri')}<button class="link" data-a="x-vacia">Empezar sin datos</button>`,
    recordatorio() {
      const d = Math.floor((Date.now() - meta.ultimaCopia) / 864e5);
      return meta.cambios && (meta.cambios >= 20 || !meta.ultimaCopia || d >= 7) ? `<div class="nota"><strong>Haz una copia.</strong> ${meta.cambios === 1 ? 'Hay 1 cambio' : `Hay ${meta.cambios} cambios`} que no ${meta.cambios === 1 ? 'está' : 'están'} en ningún Excel. <button class="link" data-a="excel">Descargar Excel</button></div>` : '';
    },
    panel: () => `<p>${meta.ultimaCopia ? 'Última copia: ' + new Date(meta.ultimaCopia).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) + '.' : 'Aún no has guardado ninguna copia.'} Cambios desde entonces: ${meta.cambios}.</p><h2>Cargar un Excel</h2><p>Sustituye todo lo que hay en este dispositivo por el contenido del archivo.</p>${boton('Cargar Excel')}${instala()}<p>${sinRed ? 'Lista para usarse sin cobertura.' : 'Preparando el uso sin cobertura…'}</p>`,
    resumen: (r, hay) => `<p>El archivo contiene:</p><div class="nums">${L.COLS.map(c => `<div><strong>${Object.keys(r[c]).length}</strong>${NOMBRE[c]}</div>`).join('')}</div><p>Y ${r.historial.length} cambios en el historial.</p>${hay ? '<div class="nota mal">Se sustituirán todos los datos que hay ahora en este dispositivo.</div>' : ''}${r.avisos.length ? `<div class="nota"><strong>Revisa esto:</strong><ul>${r.avisos.map(a => `<li>${a.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)}</li>`).join('')}</ul></div>` : ''}<button class="grande pri" data-a="x-carga">Cargar estos datos</button>`,
    lee, carga: r => sustituye(aDocs(r), { ultimaCopia: Date.now(), cambios: 0 }), recupera: a => sustituye(a.docs, a.meta),
    vacia: () => sustituye(aDocs({ drones: {}, mandos: {}, baterias: {} }), { ...META }),
  };
  window.claude = { use: async n => {
    if (n === 'db') { try { meta = await leeDoc('meta') || meta; } catch { return null; } navigator.storage?.persist?.().catch(() => {}); return db; }
    return { sample, downloads }[n] ?? null;
  } };
  if ('serviceWorker' in navigator && navigator.serviceWorker.controller) { // al llegar una versión nueva se recarga, salvo que haya una ficha abierta
    let nueva = false; const recarga = () => { if (nueva && !document.querySelector('dialog[open]')) location.reload(); };
    navigator.serviceWorker.addEventListener('controllerchange', () => { nueva = true; recarga(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { recarga(); navigator.serviceWorker.getRegistration().then(r => r?.update()).catch(() => {}); } });
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(r => { r.active?.postMessage('repasa'); sinRed = true; avisaA('flota/drones'); }).catch(() => {});
  return L_;
})();
