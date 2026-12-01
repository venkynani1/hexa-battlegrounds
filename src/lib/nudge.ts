// "Something changed on this map — look now": a client-to-client ping on the map's realtime topic, the same
// event the database sends where it can. Used by the projector and the host console at the moments that
// must land on every phone together (boarding opens, take-off, results), so short beats are not missed
// by phones that would otherwise wait for their next poll. Presentation only; harmless if nobody listens.
import { supabase } from './supabase';

export function nudgeArena(arenaId?: string | null) {
  if (!supabase || !arenaId) return;
  try {
    const topic = `arena-${arenaId}`;
    const msg = { type: 'broadcast' as const, event: 'ping', payload: {} };
    const open = supabase.getChannels().find((c) => c.topic === `realtime:${topic}`);
    if (open) { void open.send(msg).catch(() => {}); return; }
    const ch = supabase.channel(topic, { config: { broadcast: { self: false } } });
    const done = () => setTimeout(() => { try { void supabase!.removeChannel(ch); } catch { /* gone */ } }, 800);
    ch.subscribe((st) => {
      if (st === 'SUBSCRIBED') void ch.send(msg).catch(() => {}).finally(done);
      else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') done();
    });
  } catch { /* realtime unavailable: phones fall back to polling */ }
}
