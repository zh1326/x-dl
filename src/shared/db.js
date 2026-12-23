// IndexedDB 封装：历史记录全部保存在本地，不上传任何数据
const DB_NAME = 'x-media-plucker';
const DB_VERSION = 1;
const STORE_HISTORY = 'history';

let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_HISTORY)) {
        const store = db.createObjectStore(STORE_HISTORY, { keyPath: 'key' });
        store.createIndex('savedAt', 'savedAt');
        store.createIndex('author', 'author');
        store.createIndex('kind', 'kind');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function store(mode) {
  const db = await openDB();
  return db.transaction(STORE_HISTORY, mode).objectStore(STORE_HISTORY);
}

export async function addHistory(record) {
  const s = await store('readwrite');
  return requestToPromise(s.put(record));
}

export async function hasHistory(key) {
  const s = await store('readonly');
  const found = await requestToPromise(s.get(key));
  return Boolean(found);
}

export async function getHistoryByKeys(keys) {
  const s = await store('readonly');
  const results = await Promise.all(keys.map((k) => requestToPromise(s.get(k))));
  return results.filter(Boolean);
}

export async function listHistory({ query = '', kind = 'all' } = {}) {
  const s = await store('readonly');
  const all = await requestToPromise(s.getAll());
  const q = query.trim().toLowerCase();
  return all
    .filter((r) => (kind === 'all' ? true : r.kind === kind))
    .filter((r) => {
      if (!q) return true;
      return [r.filename, r.author, r.displayName, r.text, r.tweetId]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    })
    .sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
}

export async function deleteHistory(key) {
  const s = await store('readwrite');
  return requestToPromise(s.delete(key));
}

export async function clearHistory() {
  const s = await store('readwrite');
  return requestToPromise(s.clear());
}

export async function countHistory() {
  const s = await store('readonly');
  return requestToPromise(s.count());
}
