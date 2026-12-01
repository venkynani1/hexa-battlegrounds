// The player's own match captures, kept on this device (IndexedDB) for the "Download memories" page.
// The 3D view snaps a frame at the moments that matter: the drop, landing, points, eliminations, the finale,
// every zone change and every solved challenge (labelled with the place the squad was at).
import { useEffect, useRef } from 'react';
export type Capture = { at: number; label: string; data: string };
const DB = 'hb-memories'; const ST = 'captures'; const MAX = 20;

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

/** Captures for the journey: one when the match moves to a new zone / phase, one for each challenge the
 *  squad solves — each labelled with the place the squad is at. `snap` is the 3D view's capture call. */
export function useJourneyCaptures(s: any, map: { locations: { id: string; name: string }[] } | null, snap: { current: (label: string) => void }) {
  const at = () => { const id = s?.team?.location; const n = id && map?.locations.find((l) => l.id === id)?.name; return n ? ` · ${n}` : ''; };
  const phase: number | undefined = s?.arena?.overlay?.match?.phase;
  const ring: number | undefined = s?.arena?.zone_stage;
  const last = s?.last_result;
  const seen = useRef<{ phase?: number; ring?: number; res?: string }>({ phase, ring, res: last?.id });
  useEffect(() => {
    const p = seen.current;
    if (s?.arena?.phase === 'play' && s?.team?.dropped !== false) {
      if (phase !== undefined && p.phase !== undefined && phase !== p.phase) snap.current(`Zone ${phase + 1} begins${at()}`);
      else if (ring !== undefined && p.ring !== undefined && ring > p.ring) snap.current(`The zone closes in${at()}`);
    }
    if (last?.id && last.id !== p.res && last.status === 'solved') snap.current(`Solved: ${last.title}${at()}`);
    seen.current = { phase, ring, res: last?.id };
  }, [phase, ring, last?.id]);
}
