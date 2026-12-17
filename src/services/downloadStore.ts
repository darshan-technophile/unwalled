/**
 * IndexedDB storage for downloaded tracks, so a completed download
 * plays offline in-app through the same audio engine (EQ included).
 */

const DB_NAME = 'unwalled-downloads';
const DB_VERSION = 1;
const STORE = 'files';

export interface StoredDownload {
  id: string; // download item id, dl-<track id>
  blob: Blob;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  savedAt: string;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: 'id' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('indexeddb open failed'));
    });
  }
  return dbPromise;
}

function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const request = action(tx.objectStore(STORE));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error('indexeddb request failed'));
        tx.onerror = () => reject(tx.error || new Error('indexeddb transaction failed'));
      }),
  );
}

export const downloadStore = {
  async put(item: StoredDownload): Promise<void> {
    await run('readwrite', (store) => store.put(item));
  },
  async get(id: string): Promise<StoredDownload | null> {
    const result = await run<StoredDownload | undefined>('readonly', (store) => store.get(id));
    return result || null;
  },
  async remove(id: string): Promise<void> {
    await run('readwrite', (store) => store.delete(id));
  },
};
