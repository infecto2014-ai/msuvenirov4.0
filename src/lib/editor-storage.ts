import type { EditorDoc, Placement } from './editor-price';

export interface DesignRecord {
  doc: EditorDoc;
  files: File[];
  placements: Placement[];
}

let connection: Promise<IDBDatabase> | undefined;
function database() {
  return connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('msuv-order-designs', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('files');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch(error => { connection = undefined; throw error; });
}

async function request<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await database();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction('files', mode);
    const req = operation(tx.objectStore('files'));
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = tx.onerror = () => reject(tx.error ?? req.error);
  });
}

export const readDesign = (key: string): Promise<DesignRecord | undefined> => request('readonly', s => s.get(key));
export const writeDesign = (key: string, record: DesignRecord) => request('readwrite', s => s.add(record, key));
export const removeDesign = (key: string) => request('readwrite', s => s.delete(key));
export const readExtras = (): Promise<File[] | undefined> => request('readonly', s => s.get('extra-files'));
export const writeExtras = (files: File[]) => files.length
  ? request('readwrite', s => s.put(files, 'extra-files')) : request('readwrite', s => s.delete('extra-files'));

