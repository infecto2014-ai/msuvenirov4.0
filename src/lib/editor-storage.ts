import type { EditorDoc, Placement } from './editor-price';

export interface DesignRecord {
  doc: EditorDoc;
  files: File[];
  preview?: Blob;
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
export interface OrderAttachment { id: string; file: File }

// Keep the stored array readable as File[] by existing clients. IndexedDB also
// clones its enumerable attachmentIds property in the same transaction.
type StoredExtras = File[] & { attachmentIds?: string[] };
function unpackExtras(saved: StoredExtras = []): OrderAttachment[] {
  return saved.map((file, index) => ({ id: saved.attachmentIds?.[index] ?? `legacy-${index}`, file }));
}

export async function readExtras(): Promise<OrderAttachment[]> {
  return unpackExtras(await request('readonly', s => s.get('extra-files')));
}

export async function updateExtras(edit: (current: OrderAttachment[]) => OrderAttachment[]) {
  const db = await database();
  return new Promise<OrderAttachment[]>((resolve, reject) => {
    const tx = db.transaction('files', 'readwrite');
    const store = tx.objectStore('files');
    const read = store.get('extra-files');
    let next: OrderAttachment[];
    read.onsuccess = () => {
      next = edit(unpackExtras(read.result));
      if (next.length) {
        const files: StoredExtras = next.map(entry => entry.file);
        files.attachmentIds = next.map(entry => entry.id);
        store.put(files, 'extra-files');
      } else store.delete('extra-files');
    };
    tx.oncomplete = () => resolve(next);
    tx.onabort = () => reject(tx.error ?? new Error('Не удалось сохранить вложения.'));
  });
}

