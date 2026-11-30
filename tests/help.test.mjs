// 0997: captains ask the host from their phone; the host answers from the console.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

let db;
const MIG = new URL(process.env.SQL_DIR || '../supabase/migrations/', import.meta.url);
async function call(fn, ...args) {
  const ph = args.map((_, i) => `$${i + 1}`).join(', ');
  const r = await db.query(`select ${fn}(${ph}) as r`, args.map((a) => (a !== null && typeof a === 'object' ? JSON.stringify(a) : a)));
  return r.rows[0].r;
}
const fails = async (p, code) => { await assert.rejects(p, (e) => String(e.message).includes(code)); };

let host, toks = [];
before(async () => {
  db = new PGlite();
  await db.exec('create role anon nologin; create role authenticated nologin;');
  for (const f of readdirSync(MIG).filter((f) => f.endsWith('.sql')).sort()) await db.exec(readFileSync(new URL(f, MIG), 'utf8'));
  host = (await call('host_create_event', 'HELP1', 'Help', 'helppass1234', 1)).token;
  await call('host_settings', host, { online: 1, segue: 0, arena_size: 35, online_max_maps: 1, game_minutes: 60 });
  for (let i = 0; i < 8; i++) { const id = String(9400000000 + i); toks.push((await call('online_join', 'HELP1', id, `h${id}@x.com`, `H${i}`, 'queue', null, true, null)).token); }
});

test('before roles are dealt any player can ask; the host sees it with a badge', async () => {
  const s = await call('player_state', toks[1]);
  assert.equal(s.help.ok, true);
  assert.equal(s.segue, false);
  await call('help_send', toks[1], 'How do I join a squad?');
  const inbox = await call('host_help_inbox', host);
  assert.equal(inbox.unread, 1);
  assert.equal(inbox.threads[0].messages[0].body, 'How do I join a squad?');
  assert.equal((await call('host_overview', host)).help_unread, 1);
});

test('host reply reaches the squad, marks the question read and bumps help.last', async () => {
  const inbox = await call('host_help_inbox', host);
  await call('host_help_reply', host, inbox.threads[0].team_id, 'Use Find me a squad.');
  assert.equal((await call('host_help_inbox', host)).unread, 0);
  const th = await call('help_thread', toks[1], 0);
  assert.deepEqual(th.messages.map((m) => [m.host, m.body]), [[false, 'How do I join a squad?'], [true, 'Use Find me a squad.']]);
  const s = await call('player_state', toks[1]);
  assert.equal(s.help.last, th.messages[1].id);
});

test('after roles only the captain may write; broadcasts reach every squad', async () => {
  const [{ id: team }] = (await db.query(`select p.team_id as id from players p where p.display_name = 'H2'`)).rows;
  await db.query(`update players p set role = r.role from (select id, (array['captain','scout','decoder','intel'])[row_number() over (order by joined_at)] as role from players where team_id = $1) r where r.id = p.id`, [team]);
  const roles = (await db.query(`select display_name, role from players where team_id = $1`, [team])).rows;
  const tokOf = (name) => toks[Number(name.slice(1))];
  const cap = roles.find((r) => r.role === 'captain'); const other = roles.find((r) => r.role !== 'captain');
  await fails(call('help_send', tokOf(other.display_name), 'hi'), 'NOT_CAPTAIN');
  assert.equal((await call('player_state', tokOf(other.display_name))).help.ok, false);
  await call('help_send', tokOf(cap.display_name), 'Our answer was not accepted');
  await call('host_help_reply', host, null, 'Final battles start in 2 minutes');
  for (const t of toks) {
    const th = await call('help_thread', t, 0);
    assert.ok(th.messages.some((m) => m.all && m.body.startsWith('Final battles')), 'broadcast everywhere');
  }
});

test('limits: message length, rate, and host scope', async () => {
  await fails(call('help_send', toks[5], ''), 'BAD_MESSAGE');
  await fails(call('help_send', toks[5], 'x'.repeat(281)), 'BAD_MESSAGE');
  for (let i = 0; i < 3; i++) await call('help_send', toks[6], `q${i}`).catch(() => {});
  await fails(call('help_send', toks[6], 'q4'), 'SLOW_DOWN');
  const other = (await call('host_create_event', 'HELP2', 'Other', 'otherpass1234', 1)).token;
  const inbox = await call('host_help_inbox', host);
  await fails(call('host_help_reply', other, inbox.threads[0].team_id, 'nope'), 'NOT_FOUND');
  const priv = (await db.query(`select has_function_privilege('anon', '_player_state_v17(text)', 'execute') a, has_function_privilege('anon', 'help_send(text,text)', 'execute') b, has_table_privilege('anon', 'host_help', 'select') c`)).rows[0];
  assert.deepEqual(priv, { a: false, b: true, c: false });
});

test('Segue events tell the phone (no Teams buttons there)', async () => {
  await call('host_settings', host, { segue: 1 });
  assert.equal((await call('player_state', toks[0])).segue, true);
});
