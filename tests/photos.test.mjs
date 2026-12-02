// 1005/1006: game lengths, squad photoshoot, memories, and the 5-minute guided demo.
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
const JPEG = 'data:image/jpeg;base64,' + Buffer.alloc(3000, 7).toString('base64');

let demo;
before(async () => {
  db = new PGlite();
  await db.exec('create role anon nologin; create role authenticated nologin;');
  for (const f of readdirSync(MIG).filter((f) => f.endsWith('.sql')).sort()) await db.exec(readFileSync(new URL(f, MIG), 'utf8'));
  demo = await call('demo_create', 1, 6, 'quick', null);
});

test('every game length paces the match (45 … 120 minutes)', async () => {
  for (const [len, fin] of [['45', 28], ['60', null], ['75', 52], ['90', null], ['105', 79], ['120', null]]) {
    const p = await call('_auto_preset', len);
    assert.equal(Number(p.game_minutes), Number(len), `game_minutes for ${len}`);
    if (fin) assert.equal(Number(p.finale_minute), fin);
  }
  const p45 = await call('_auto_preset', '45'); const p120 = await call('_auto_preset', '120');
  assert.ok(Number(p45.finale_minute) < Number(p120.finale_minute));
});

test('the captain registers a squad photo with consent; it syncs to every squad phone', async () => {
  const cap = (await call('demo_view', demo.token, 1, 'captain')).token;
  const mate = (await call('demo_view', demo.token, 1, 'scout')).token;
  await fails(call('squad_photo_set', cap, JPEG, false), 'PHOTO_CONSENT');
  await fails(call('squad_photo_set', cap, 'data:text/html;base64,PHA+', true), 'BAD_IMAGE');
  await fails(call('squad_photo_set', cap, 'data:image/jpeg;base64,' + 'A'.repeat(950000), true), 'IMAGE_TOO_BIG');
  const r = await call('squad_photo_set', cap, JPEG, true);
  assert.equal(r.has, true);
  const s = await call('player_state', mate);
  assert.equal(s.photo.has, true); assert.equal(s.photo.v, r.v);
  const lean = await call('player_state', mate, {});
  assert.equal(lean.photo.v, r.v, 'the lean wire carries it too');
  const team = (await db.query(`select id from teams where event_id = $1 and number = 1`, [demo.event_id])).rows[0].id;
  assert.equal((await call('squad_photo', team)).data, JPEG);
});

test('declining keeps the emblem and never blocks; the photo is not served without consent', async () => {
  const cap2 = (await call('demo_view', demo.token, 2, 'captain')).token;
  const r = await call('squad_photo_set', cap2, null, false);
  assert.equal(r.has, false);
  const s = await call('player_state', cap2);
  assert.equal(s.photo.declined, true); assert.equal(s.photo.has, false);
  const team2 = (await db.query(`select id from teams where event_id = $1 and number = 2`, [demo.event_id])).rows[0].id;
  assert.equal((await call('squad_photo', team2)).data, null);
  const priv = (await db.query(`select has_table_privilege('anon', 'squad_photos', 'select') t, has_function_privilege('anon', '_photo_info(uuid)', 'execute') f`)).rows[0];
  assert.deepEqual(priv, { t: false, f: false });
});

test('the tour fast-forwards a demo to the results; the projector shows photos and players; memories are ready', async () => {
  const ORDER = ['lobby', 'boarding', 'shuttle', 'roles', 'play', 'finale', 'results', 'ended'];
  const to = async (ph) => { let r; for (let i = 0; i < 12; i++) { r = await call('demo_advance', demo.token, ph, 10); if (ORDER.indexOf(r.phase) >= ORDER.indexOf(ph)) break; } return r; };
  for (const ph of ['shuttle', 'play']) assert.equal((await to(ph)).phase, ph);
  const res = await to('results');
  assert.ok(['results', 'ended'].includes(res.phase), JSON.stringify(res));
  const spec = (await db.query(`select spectator_token from arenas where event_id = $1`, [demo.event_id])).rows[0].spectator_token;
  const sp = await call('spectator_state', spec);
  assert.ok(sp.photos.some((p) => p.number === 1), 'squad 1 photo on the projector');
  assert.equal(sp.members['1'].length, 4);
  const cap = (await call('demo_view', demo.token, 1, 'captain')).token;
  const m = await call('my_memories', cap);
  assert.equal(m.finished, true);
  assert.equal(m.team.number, 1); assert.equal(m.squad.length, 4); assert.equal(m.photo.has, true);
  assert.ok(m.achievements.length >= 1);
  await fails(call('demo_advance', (await call('host_create_event', 'REAL1', 'Real', 'realpass1234', 1)).token, 'play', 5), 'NOT_DEMO');
});

test('a Coimbatore demo runs with Siruseri settings (1010: same map, no overrides) and reveals by itself', async () => {
  const d = await call('demo_create', 1, 3, 'quick', 'coimbatore');
  const st = (await db.query(`select settings from events where id = $1`, [d.event_id])).rows[0].settings;
  assert.equal(Number(st.campus), 1); assert.equal(st.move_speed, undefined, 'no Coimbatore speed override'); assert.equal(Number(st.auto_reveal), 1);
});

test('a real event: create with 45 min, squads join, Start — the copilot runs it and the results reveal by themselves', async () => {
  const host = (await call('host_create_event', 'LEN45', 'Hexaware Battlegrounds', 'len45pass1234', 1)).token;
  await call('host_settings', host, { online: 1, campus: 0, segue: 0, game_minutes: 45, auto_reveal: 1, arena_size: 35, online_max_maps: 1 });
  for (let i = 0; i < 12; i++) await call('online_join', 'LEN45', String(9300000000 + i), `l${i}@x.com`, `L${i}`, 'queue', null, true, null);
  await call('host_online_start', host, '45');
  const ev = (await db.query(`select id, settings from events where code = 'LEN45'`)).rows[0];
  assert.equal(Number(ev.settings.game_minutes), 45); assert.equal(Number(ev.settings.finale_minute), 28);
  assert.equal(Number(ev.settings.auto_reveal), 1, 'Start keeps the automatic reveal');
  const ORDER = ['lobby', 'boarding', 'shuttle', 'roles', 'play', 'finale', 'results', 'ended'];
  const arena = (await db.query(`select id from arenas where event_id = $1 order by number limit 1`, [ev.id])).rows[0].id;
  let a;
  for (let k = 0; k < 400; k++) {
    a = (await db.query(`select phase, winner_revealed from arenas where id = $1`, [arena])).rows[0];
    if (a.winner_revealed) break;
    await db.query(`select set_config('hexa.campus', 'siruseri', false), _shift_arena($1, -interval '45 seconds')`, [arena]);
    if (a.phase === 'play') await db.query(`update arenas set play_started_at = play_started_at - interval '2 minutes' where id = $1`, [arena]);
    await db.query(`select _tick($1, true)`, [arena]);
  }
  assert.ok(ORDER.indexOf(a.phase) >= ORDER.indexOf('results'), `reached ${a.phase}`);
  assert.equal(a.winner_revealed, true, 'nobody pressed Reveal: the copilot revealed it');
});
