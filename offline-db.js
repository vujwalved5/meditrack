/* MediTrack Offline-First IndexedDB Store & Mutation Queue */
(function () {
  const DB_NAME = 'meditrack_offline_v1';
  const DB_VERSION = 1;
  const STORE_SNAPSHOTS = 'snapshots';
  const STORE_QUEUE = 'mutation_queue';

  let dbPromise = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_SNAPSHOTS)) {
          db.createObjectStore(STORE_SNAPSHOTS, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_QUEUE)) {
          const qs = db.createObjectStore(STORE_QUEUE, { keyPath: 'id', autoIncrement: true });
          qs.createIndex('by_hospital', 'hospital_id', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        reject(req.error || new Error('IndexedDB open failed'));
      };
    });
    return dbPromise;
  }

  function emitQueueChanged(hospitalId) {
    try {
      document.dispatchEvent(new CustomEvent('meditrack:queue-changed', {
        detail: { hospital_id: hospitalId }
      }));
    } catch (_) {}
  }

  async function saveSnapshot(hospitalId, name, data) {
    if (!hospitalId || !name) return;
    try {
      const db = await openDb();
      const tx = db.transaction(STORE_SNAPSHOTS, 'readwrite');
      tx.objectStore(STORE_SNAPSHOTS).put({
        key: String(hospitalId) + ':' + name,
        hospital_id: hospitalId,
        name: name,
        data: data,
        updated_at: Date.now()
      });
      await new Promise((res, rej) => {
        tx.oncomplete = res;
        tx.onerror = () => rej(tx.error);
      });
    } catch (e) {
      console.warn('[offline-db] saveSnapshot failed:', e);
    }
  }

  async function getSnapshot(hospitalId, name) {
    if (!hospitalId || !name) return null;
    try {
      const db = await openDb();
      const tx = db.transaction(STORE_SNAPSHOTS, 'readonly');
      const req = tx.objectStore(STORE_SNAPSHOTS).get(String(hospitalId) + ':' + name);
      const row = await new Promise((res, rej) => {
        req.onsuccess = () => res(req.result || null);
        req.onerror = () => rej(req.error);
      });
      return row ? row.data : null;
    } catch (e) {
      console.warn('[offline-db] getSnapshot failed:', e);
      return null;
    }
  }

  async function enqueue(hospitalId, type, payload) {
    if (!hospitalId || !type) throw new Error('Missing hospitalId or mutation type');
    const db = await openDb();
    const record = {
      hospital_id: hospitalId,
      type: type,
      payload: payload || {},
      created_at: new Date().toISOString(),
      status: 'pending',
      attempts: 0,
      last_error: null
    };
    const tx = db.transaction(STORE_QUEUE, 'readwrite');
    const req = tx.objectStore(STORE_QUEUE).add(record);
    const id = await new Promise((res, rej) => {
      req.onsuccess = () => res(req.result);
      req.onerror = () => rej(req.error);
    });
    record.id = id;
    emitQueueChanged(hospitalId);

    // Ask Service Worker for Background Sync if supported
    try {
      if ('serviceWorker' in navigator && 'SyncManager' in window) {
        const reg = await navigator.serviceWorker.ready;
        if (reg && reg.sync) {
          await reg.sync.register('meditrack-sync-queue');
        }
      }
    } catch (_) {}

    return record;
  }

  async function listQueue(hospitalId) {
    if (!hospitalId) return [];
    try {
      const db = await openDb();
      const tx = db.transaction(STORE_QUEUE, 'readonly');
      const idx = tx.objectStore(STORE_QUEUE).index('by_hospital');
      const req = idx.getAll(IDBKeyRange.only(hospitalId));
      const rows = await new Promise((res, rej) => {
        req.onsuccess = () => res(req.result || []);
        req.onerror = () => rej(req.error);
      });
      return rows.sort((a, b) => a.id - b.id);
    } catch (e) {
      console.warn('[offline-db] listQueue failed:', e);
      return [];
    }
  }

  async function getPendingCount(hospitalId) {
    const rows = await listQueue(hospitalId);
    return rows.length;
  }

  async function removeQueueItem(id, hospitalId) {
    try {
      const db = await openDb();
      const tx = db.transaction(STORE_QUEUE, 'readwrite');
      tx.objectStore(STORE_QUEUE).delete(id);
      await new Promise((res, rej) => {
        tx.oncomplete = res;
        tx.onerror = () => rej(tx.error);
      });
      emitQueueChanged(hospitalId);
    } catch (e) {
      console.warn('[offline-db] removeQueueItem failed:', e);
    }
  }

  async function updateQueueItem(item) {
    try {
      const db = await openDb();
      const tx = db.transaction(STORE_QUEUE, 'readwrite');
      tx.objectStore(STORE_QUEUE).put(item);
      await new Promise((res, rej) => {
        tx.oncomplete = res;
        tx.onerror = () => rej(tx.error);
      });
      emitQueueChanged(item.hospital_id);
    } catch (e) {
      console.warn('[offline-db] updateQueueItem failed:', e);
    }
  }

  window.MediTrackOffline = {
    saveSnapshot,
    getSnapshot,
    enqueue,
    listQueue,
    getPendingCount,
    removeQueueItem,
    updateQueueItem
  };
})();
