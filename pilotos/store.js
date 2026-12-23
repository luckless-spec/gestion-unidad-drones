// Guarda el estado completo de la app en IndexedDB, solo en este dispositivo.
const DB_NAME = 'gestion-udr-pilotos';
const STORE = 'kv';
const KEY = 'state';

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function run(mode, fn) {
  return open().then(db => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => { db.close(); resolve(req.result); };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => { db.close(); reject(tx.error); };
  }));
}

export async function loadState() {
  const s = await run('readonly', st => st.get(KEY));
  return s || null;
}

export async function saveState(state) {
  await run('readwrite', st => st.put(JSON.parse(JSON.stringify(state)), KEY));
}

// Pide al navegador que no borre los datos aunque falte espacio o pase tiempo sin usarla.
export async function requestPersistence() {
  if (!navigator.storage || !navigator.storage.persist) return false;
  if (await navigator.storage.persisted()) return true;
  return navigator.storage.persist();
}
