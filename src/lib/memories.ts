// The player's own match captures, kept on this device (IndexedDB) for the "Download memories" page.
// The 3D view snaps a frame at the moments that matter: the drop, landing, points, eliminations, the finale.
export type Capture = { at: number; label: string; data: string };
const DB = 'hb-memories'; const ST = 'captures'; const MAX = 14;

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ST);
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((res, rej) => { const t = db.transaction(ST, mode); const q = f(t.objectStore(ST)); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
}

export async function listCaptures(key: string): Promise<Capture[]> {
  try { return ((await tx('readonly', (s) => s.get(key))) as Capture[] | undefined) || []; } catch { return []; }
}

export async function addCapture(key: string, c: Capture) {
  try {
    let list = await listCaptures(key);
    if (list.some((x) => x.label === c.label && c.at - x.at < 45000)) return; // the same moment twice
    list = [...list, c];
    // keep the first (the drop) and the latest moments
    if (list.length > MAX) list = [list[0], ...list.slice(list.length - MAX + 1)];
    await tx('readwrite', (s) => s.put(list, key));
  } catch { /* memories are a bonus: never disturb the game */ }
}

export const memKey = (s: any) => `${s.event?.code || 'event'}|${s.team?.id}|${s.me?.name}`;
