// core/idb.js — IndexedDB wrapper for handles, capture queue, and working index.
// Safe to import in both extension documents (side panel) and the service worker.

const DB_NAME = 'magicbox';
const DB_VERSION = 1;

export const STORES = {
  HANDLES: 'handles',
  QUEUE: 'queue',
  INDEX: 'index',
};

let dbPromise = null;

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB request failed'));
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
  });
}

/** Open or return the cached IndexedDB database instance. */
export function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORES.HANDLES)) {
        db.createObjectStore(STORES.HANDLES);
      }
      if (!db.objectStoreNames.contains(STORES.QUEUE)) {
        db.createObjectStore(STORES.QUEUE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.INDEX)) {
        db.createObjectStore(STORES.INDEX, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error('Failed to open IndexedDB'));
    };
  });
  return dbPromise;
}

/** Reset cached handle if needed (e.g. in tests). */
export function resetDbCache() {
  dbPromise = null;
}

export async function getHandle(key = 'root') {
  const db = await openDb();
  const tx = db.transaction(STORES.HANDLES, 'readonly');
  return reqToPromise(tx.objectStore(STORES.HANDLES).get(key));
}

export async function setHandle(handle, key = 'root') {
  const db = await openDb();
  const tx = db.transaction(STORES.HANDLES, 'readwrite');
  tx.objectStore(STORES.HANDLES).put(handle, key);
  await txDone(tx);
}

export async function deleteHandle(key = 'root') {
  const db = await openDb();
  const tx = db.transaction(STORES.HANDLES, 'readwrite');
  tx.objectStore(STORES.HANDLES).delete(key);
  await txDone(tx);
}

export async function queuePut(entry) {
  const db = await openDb();
  const tx = db.transaction(STORES.QUEUE, 'readwrite');
  tx.objectStore(STORES.QUEUE).put(entry);
  await txDone(tx);
}

export async function queueGet(id) {
  const db = await openDb();
  const tx = db.transaction(STORES.QUEUE, 'readonly');
  return reqToPromise(tx.objectStore(STORES.QUEUE).get(id));
}

export async function queueAll() {
  const db = await openDb();
  const tx = db.transaction(STORES.QUEUE, 'readonly');
  const items = await reqToPromise(tx.objectStore(STORES.QUEUE).getAll());
  return (items || []).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}

export async function queueDelete(id) {
  const db = await openDb();
  const tx = db.transaction(STORES.QUEUE, 'readwrite');
  tx.objectStore(STORES.QUEUE).delete(id);
  await txDone(tx);
}

export async function queueClear() {
  const db = await openDb();
  const tx = db.transaction(STORES.QUEUE, 'readwrite');
  tx.objectStore(STORES.QUEUE).clear();
  await txDone(tx);
}

export async function indexPut(row) {
  const db = await openDb();
  const tx = db.transaction(STORES.INDEX, 'readwrite');
  tx.objectStore(STORES.INDEX).put(row);
  await txDone(tx);
}

export async function indexGet(id) {
  const db = await openDb();
  const tx = db.transaction(STORES.INDEX, 'readonly');
  return reqToPromise(tx.objectStore(STORES.INDEX).get(id));
}

export async function indexAll() {
  const db = await openDb();
  const tx = db.transaction(STORES.INDEX, 'readonly');
  return (await reqToPromise(tx.objectStore(STORES.INDEX).getAll())) || [];
}

export async function indexDelete(id) {
  const db = await openDb();
  const tx = db.transaction(STORES.INDEX, 'readwrite');
  tx.objectStore(STORES.INDEX).delete(id);
  await txDone(tx);
}

export async function indexClear() {
  const db = await openDb();
  const tx = db.transaction(STORES.INDEX, 'readwrite');
  tx.objectStore(STORES.INDEX).clear();
  await txDone(tx);
}

export async function indexPutMany(rows) {
  if (!rows?.length) return;
  const db = await openDb();
  const tx = db.transaction(STORES.INDEX, 'readwrite');
  const store = tx.objectStore(STORES.INDEX);
  for (const row of rows) {
    store.put(row);
  }
  await txDone(tx);
}

/** Pick a target path that does not collide with any existing index or queue entry. */
export async function avoidPlannedCollision(initialPath, isBinary) {
  const taken = new Set();
  const [rows, queued] = await Promise.all([indexAll(), queueAll()]);
  for (const r of rows) if (r.path) taken.add(r.path);
  for (const q of queued) if (q.targetPath) taken.add(q.targetPath);
  if (!taken.has(initialPath)) return initialPath;

  const dot = initialPath.lastIndexOf('.');
  const slash = initialPath.lastIndexOf('/');
  for (let i = 2; i < 10000; i++) {
    const suffix = isBinary ? ` (${i})` : `-${i}`;
    const candidate = dot > slash + 1
      ? `${initialPath.slice(0, dot)}${suffix}${initialPath.slice(dot)}`
      : `${initialPath}${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
  return initialPath;
}
