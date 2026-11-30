// Help desk: a captain asks the host a question from the phone; the host answers from the console.
// Before roles are dealt any player can ask; after that only the captain (the server enforces it).
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { friendly, rpc, store } from '../lib/api';
import { sfx } from '../lib/sound';
import { toast } from './ui';

const ASK = ['How do I join a squad?', 'My teammate dropped out', 'The game is stuck on my phone', 'How do we score points?', 'Our answer was not accepted'];

/** Phone side. Opens from the 🎧 button (lobby) or the captain's Comms tab (in game) via the `hb:help` event. */
export function PlayerHelp({ s, token, inGame = false }: { s: any; token: string; inGame?: boolean }) {
  const ok = !!s.help?.ok;
  const hostLast = Number(s.help?.last || 0);
  const seenKey = `hb_help_seen_${s.team?.id}`;
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<any[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [seen, setSeen] = useState(() => Number(store.get(seenKey) || 0));
  const lastId = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const inflight = useRef(false);

  const load = useCallback(async () => {
    if (inflight.current) return;
    inflight.current = true;
    try {
      const r = await rpc<any>('help_thread', { p_token: token, p_after: lastId.current });
      const add = (r.messages || []).filter((m: any) => m.id > lastId.current);
      if (add.length) { lastId.current = add[add.length - 1].id; setMsgs((m) => [...m, ...add].slice(-80)); }
    } catch { /* next time */ } finally { inflight.current = false; }
  }, [token]);

  useEffect(() => { lastId.current = 0; setMsgs([]); }, [s.team?.id]);
  // a host reply arrived (seen through the regular state refresh)
  useEffect(() => {
    if (!hostLast || hostLast <= seen) return;
    if (open) { load(); setSeen(hostLast); store.set(seenKey, String(hostLast)); return; }
    sfx.tap();
    toast(inGame ? '🎧 The host replied — open Comms → Host' : '🎧 The host replied', 'info');
  }, [hostLast]);
  useEffect(() => {
    if (!open) return;
    load();
    if (hostLast > seen) { setSeen(hostLast); store.set(seenKey, String(hostLast)); }
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [open]);
  useEffect(() => { box.current?.scrollTo({ top: 1e6 }); }, [msgs.length, open]);
  useEffect(() => {
    const f = () => setOpen((o) => !o);
    window.addEventListener('hb:help', f);
    return () => window.removeEventListener('hb:help', f);
  }, []);

  async function send(body: string, e?: FormEvent) {
    e?.preventDefault();
    if (!body.trim() || busy) return;
    setBusy(true);
    try { await rpc('help_send', { p_token: token, p_body: body.trim() }); setText(''); sfx.tap(); await load(); }
    catch (ex) { toast(friendly(ex), 'bad'); }
    finally { setBusy(false); }
  }

  const unread = hostLast > seen;
  if (!ok && !open) return null;
  return (
    <>
      {!inGame && ok && (
        <button className={`help-fab ${unread ? 'new' : ''}`} onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={`Ask the host${unread ? ', new reply' : ''}`}>
          🎧<span>Ask host</span>{unread && <em>1</em>}
        </button>
      )}
      {open && (
        <aside className={`comms-panel help-panel ${inGame ? 'in-game' : ''}`} aria-label="Chat with the host">
          <header>
            <b>🎧 Host help desk</b>
            <button className="gd-close" onClick={() => setOpen(false)} aria-label="Close host chat">✕</button>
          </header>
          <p className="muted" style={{ fontSize: 12, margin: 0 }}>Questions about the game go straight to the organiser. {ok ? '' : 'Only your captain can write here now.'}</p>
          <div className="comms-msgs" ref={box}>
            {msgs.length === 0 && <p className="muted" style={{ fontSize: 13 }}>No messages yet. Ask anything about the game — the host answers here.</p>}
            {msgs.map((m) => (
              <div key={m.id} className={`cm ${m.me ? 'me' : ''} ${m.host ? 'host' : ''}`}>
                {!m.me && <small>{m.host ? (m.all ? 'Host · to all captains' : 'Host') : m.name}</small>}
                <span>{m.body}</span>
              </div>
            ))}
          </div>
          {ok && <div className="comms-pings">{ASK.map((q) => <button key={q} disabled={busy} onClick={() => send(q)}>{q}</button>)}</div>}
          {ok && (
            <form className="comms-input" onSubmit={(e) => send(text, e)}>
              <input className="input" value={text} onChange={(e) => setText(e.target.value.slice(0, 280))} placeholder="Type your question" aria-label="Your question for the host" />
              <button className="btn primary sm" disabled={busy || !text.trim()}>Send</button>
            </form>
          )}
        </aside>
      )}
    </>
  );
}

const REPLIES = ['Looking into it — give me a minute.', 'Reload the page; you will land back in your squad.', 'Your squad is fine, keep playing!',
  'Read the clues out loud — each role sees a different part.', 'Fixed — try again now.'];

/** Host console section: one thread per squad, plus a message to every captain. */
export function HostHelpDesk({ token }: { token: string }) {
  const [data, setData] = useState<any>(null);
  const [sel, setSel] = useState<string | null>(null);   // team id, or 'all'
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const load = useCallback(() => rpc<any>('host_help_inbox', { p_token: token }).then(setData).catch(() => {}), [token]);
  useEffect(() => { load(); const t = setInterval(load, 3500); return () => clearInterval(t); }, [load]);
  const threads: any[] = data?.threads || [];
  const cur = sel && sel !== 'all' ? threads.find((t) => t.team_id === sel) : null;
  useEffect(() => { if (!sel && threads.length) setSel(threads[0].team_id); }, [threads.length]);
  useEffect(() => {
    if (cur && cur.unread > 0) rpc('host_help_read', { p_token: token, p_team: cur.team_id }).then(load).catch(() => {});
  }, [cur?.team_id, cur?.unread]);
  useEffect(() => { box.current?.scrollTo({ top: 1e6 }); }, [sel, cur?.messages?.length, data?.broadcasts?.length]);

  async function reply(body = text) {
    if (!body.trim() || !sel) return;
    setBusy(true);
    try { await rpc('host_help_reply', { p_token: token, p_team: sel === 'all' ? null : sel, p_body: body.trim() }); setText(''); toast(sel === 'all' ? 'Sent to every captain' : 'Reply sent', 'good'); load(); }
    catch (e) { toast(friendly(e), 'bad'); }
    finally { setBusy(false); }
  }
  const list = sel === 'all' ? (data?.broadcasts || []).map((b: any) => ({ ...b, host: true })) : cur?.messages || [];
  return (
    <div className="helpdesk">
      <div className="panel col helpdesk-list">
        <div className="panel-title">Help desk {data?.unread ? <span className="chip bad">{data.unread} new</span> : <span className="chip good">all answered</span>}</div>
        <button className={`hd-thread ${sel === 'all' ? 'on' : ''}`} onClick={() => setSel('all')}><b>📢 All captains</b><small>One message to every captain's phone</small></button>
        {threads.length === 0 && <p className="muted" style={{ fontSize: 13 }}>No questions yet. Captains see an “Ask host” button on their phone.</p>}
        {threads.map((t) => (
          <button key={t.team_id} className={`hd-thread ${sel === t.team_id ? 'on' : ''} ${t.unread ? 'new' : ''}`} onClick={() => setSel(t.team_id)}>
            <b>Squad {t.number} · {t.name}{t.unread ? <em>{t.unread}</em> : null}</b>
            <small>{[t.map, t.captain && `Captain ${t.captain}`].filter(Boolean).join(' · ')}</small>
            <small className="muted">{String(t.messages?.[t.messages.length - 1]?.body || '').slice(0, 60)}</small>
          </button>
        ))}
      </div>
      <div className="panel col helpdesk-chat">
        <div className="panel-title">{sel === 'all' ? 'Message every captain' : cur ? `Squad ${cur.number} · ${cur.name}` : 'Pick a question'}</div>
        <div className="comms-msgs" ref={box}>
          {list.map((m: any) => (
            <div key={m.id} className={`cm ${m.host ? 'me' : ''}`}>
              {!m.host && <small>{m.name}</small>}
              <span>{m.body}</span>
              <small className="muted">{new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small>
            </div>
          ))}
          {sel === 'all' && list.length === 0 && <p className="muted" style={{ fontSize: 13 }}>Use this for announcements: “Zone closes in 2 minutes”, “Final battles start now”.</p>}
        </div>
        {sel && (
          <>
            <div className="comms-pings">{REPLIES.map((r) => <button key={r} disabled={busy} onClick={() => reply(r)}>{r}</button>)}</div>
            <form className="comms-input" onSubmit={(e) => { e.preventDefault(); reply(); }}>
              <input className="input" value={text} onChange={(e) => setText(e.target.value.slice(0, 400))} placeholder={sel === 'all' ? 'Announcement to every captain' : 'Your reply'} aria-label="Reply" />
              <button className="btn primary sm" disabled={busy || !text.trim()}>Send</button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
