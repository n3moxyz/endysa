import { initial, type Closet } from "./model";
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    // Keep the original database name so existing wardrobes survive the rebrand.
    const req = indexedDB.open("pairly", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("wardrobe");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function read(): Promise<Closet> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = db
      .transaction("wardrobe")
      .objectStore("wardrobe")
      .get("closet");
    req.onsuccess = () => resolve(req.result ?? initial);
    req.onerror = () => reject(req.error);
    db.close();
  });
}
export async function write(data: Closet): Promise<Closet> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("wardrobe", "readwrite");
    const store = tx.objectStore("wardrobe");
    const req = store.get("closet");
    let stale = false;
    const next = { ...data, revision: data.revision + 1 };
    req.onsuccess = () => {
      if ((req.result?.revision ?? 0) !== data.revision) {
        stale = true;
        tx.abort();
        return;
      }
      store.put(next, "closet");
    };
    tx.onabort = () =>
      reject(
        new Error(
          stale
            ? "Your closet changed in another tab. Reload to see it."
            : "Could not save. Check your browser storage and try again.",
        ),
      );
    tx.oncomplete = () => resolve(next);
    db.close();
  });
}
