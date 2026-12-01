// Event length in hours (1 h / 1.5 h / 2 h), and results that reveal themselves: champion and runner-up, nobody presses Reveal.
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
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const A = (id) => one('select * from arenas where id = $1', [id]);
const tick = (id) => one('select _tick($1, true)', [id]);
let n = 0;
const join = (ev, mode, code = null) => { const id = String(8000000000 + ++n); return call('online_join', ev, id, `h${id}@x.com`, `H${n}`, mode, code, true, null); };

before(async () => {
  db = new PGlite();
  await db.exec('create role anon nologin; create role authenticated nologin;');
  for (const f of readdirSync(MIG).filter((f) => f.endsWith('.sql')).sort()) await db.exec(readFileSync(new URL(f, MIG), 'utf8'));
});

test('hour presets stretch the whole match', async () => {
  const p60 = await call('_auto_preset', '60'); const p90 = await call('_auto_preset', '90'); const p120 = await call('_auto_preset', '120');
  assert.equal(p60.finale_minute, 36); // 1050: two minutes of slack before the hour assert.equal(p90.finale_minute, 66); assert.equal(p120.finale_minute, 92);
  assert.equal(p120.finale_battles, 4);
  assert.ok(p60.lock_interval < p90.lock_interval && p90.lock_interval < p120.lock_interval);
  assert.equal(p60.auto_pacing, 1, 'keeps everything else from the full preset');
  assert.equal((await call('_auto_preset', 'quick')).finale_minute, 9, 'old lengths unchanged');
});

test('one Start with 90 minutes: settings follow; results always reveal by themselves', async () => {
  const host = (await call('host_create_event', 'HRS1', 'Hours', 'hourspass123', 1)).token;
  await call('host_settings', host, { online: 1, arena_size: 3 });
  for (let i = 0; i < 8; i++) await join('HRS1', 'queue');
  const s = await call('host_online_auto', host, '90', true);
  assert.equal(s.auto, true);
  const st = (await one(`select settings from events where code = 'HRS1'`)).settings;
  assert.equal(st.finale_minute, 66); assert.equal(st.phase_schedule, '3,17,32,47');
  assert.equal(st.online_auto_length, '90'); assert.equal(st.auto_reveal, 1); assert.equal(st.game_minutes, 90);
  // nothing waits for the host any more: an old "host reveals" choice is ignored
  const h2 = (await call('host_create_event', 'HRS9', 'Hours 9', 'hourspass123', 1)).token;
  const set = await call('host_settings', h2, { online: 1, arena_size: 3, auto_reveal: 0, boarding_seconds: 30 });
  assert.equal(set.auto_reveal, 1); assert.equal(set.boarding_seconds, 5, 'boarding is 2–5 s');
  assert.equal((await call('host_settings', h2, { boarding_seconds: 0 })).boarding_seconds, 2);
  for (let i = 0; i < 4; i++) await join('HRS9', 'queue');
  await call('host_online_auto', h2, '60', true);
  const st9 = (await one(`select settings from events where code = 'HRS9'`)).settings;
  assert.equal(st9.auto_reveal, 1); assert.equal(st9.boarding_seconds, 2, 'Start keeps the host\'s boarding time');
  for (const len of ['quick', 'standard', 'full', '45', '60', '75', '90', '105', '120']) {
    assert.equal((await call('_auto_preset', len)).boarding_seconds ?? null, null, `${len}: no boarding time in the preset`);
  }
  assert.equal((await call('_defaults')).boarding_seconds, 4);
});

test('host-run event: results show the top 2 by themselves the moment they lock', async () => {
  const ev = await call('host_create_event', 'HRS2', 'Hours 2', 'hourspass123', 1);
  const [{ id }] = (await db.query('select id from arenas where event_id = $1', [ev.event_id])).rows;
  const pins = await call('host_generate_teams', ev.token, 4);
  const tok = {};
  for (const p of pins) for (const k of ['A', 'B', 'C', 'D']) { const j = await call('join_team', 'HRS2', p.number, p.pin, `${p.number}${k}`, true, true, null); tok[p.number] = tok[p.number] || j.token; }
  await call('host_command', ev.token, id, 'start_match', { length: 'quick' }, null);
  await call('host_settings', ev.token, { auto_reveal: 0 });   // an old client asking for a host reveal changes nothing
  // Start → airborne within 5 s of server time
  assert.equal((await A(id)).phase, 'boarding');
  await db.query(`select _shift_arena($1, interval '-5 seconds')`, [id]); await tick(id);
  assert.equal((await A(id)).phase, 'shuttle', 'left the gate within 5 s');
  // fast-forward to the finale and through it
  await db.query(`update arenas set shuttle_arrive_at = now() - interval '1 second' where id = $1`, [id]); await tick(id);
  await db.query(`update arenas set roles_deadline = now() - interval '1 second' where id = $1`, [id]); await tick(id);
  await db.query(`update arenas set play_started_at = now() - interval '30 minutes', phase_next_at = now() - interval '1 second' where id = $1`, [id]);
  let before = null;
  for (let i = 0; i < 80 && !(await A(id)).results_locked; i++) {
    const a = await A(id);
    if (a.sync_round_id) await db.query(`update mission_instances set status = 'failed' where sync_round_id = $1 and status = 'active'`, [a.sync_round_id]);
    await db.query(`update arenas set auto_next_at = now() - interval '1 second', phase_next_at = case when phase = 'play' then now() - interval '1 second' else phase_next_at end where id = $1 and (auto_next_at is not null or phase = 'play')`, [id]);
    if (a.phase === 'finale') {
      // scores that make the order unambiguous: 3 > 1 > 4 > 2 (2 and 4 level on points, 4 ahead on final points)
      await db.query(`update teams set points = case number when 3 then 900 when 1 then 700 else 300 end, final_points = case number when 4 then 50 else 0 end,
        missions_completed = 0, battle_wins = 0 where arena_id = $1`, [id]);
      before = await call('spectator_state', a.spectator_token);
    }
    await tick(id);
  }
  assert.equal(before.podium ?? null, null, 'no podium before the match is over');
  assert.equal(before.results ?? null, null);
  let a = await A(id);
  assert.equal(a.results_locked, true, 'reached results');
  assert.equal(a.phase, 'results');
  assert.equal(a.winner_revealed, true, 'revealed in the same step as the lock');
  assert.equal((await one(`select count(*)::int n from audit_log where arena_id = $1 and action in ('reveal_winner', 'reveal_grand')`, [id])).n, 0, 'nobody pressed Reveal');
  assert.equal((await one(`select grand_revealed from events where id = $1`, [ev.event_id])).grand_revealed, false, 'one map: no grand champion');

  // the projector: champion and runner-up, in the game's own order, and nothing about anyone else
  const canon = (await db.query(`select id, number, name, points from teams where arena_id = $1 and ready
    order by points desc, final_points desc, missions_completed desc, battle_wins desc, number`, [id])).rows;
  assert.deepEqual(canon.map((c) => c.number), [3, 1, 4, 2]);
  const sv = await call('spectator_state', a.spectator_token);
  assert.deepEqual(sv.podium, canon.slice(0, 2).map((c, i) => ({ rank: i + 1, id: c.id, number: c.number, name: c.name, points: c.points, arena: 1, tie: false })));
  assert.deepEqual(sv.results, sv.podium, 'the old field carries the same two rows');
  assert.equal(sv.leaderboard, undefined);
  assert.ok(sv.squads.length === 4 && sv.squads.every((q) => q.points === undefined && q.rank === undefined && q.final_points === undefined), 'no scores for the rest');
  assert.ok(!JSON.stringify(sv).includes('"rank":3') && !JSON.stringify(sv).includes('"rank":4'));
  assert.equal(sv.members['3'].length, 4, 'names for the podium cards');

  // phones: the top 2 see their place, the others see the podium and their own numbers only
  const ps = Object.fromEntries(await Promise.all([1, 2, 3, 4].map(async (n) => [n, await call('player_state', tok[n])])));
  assert.equal(ps[3].mine.rank, 1); assert.equal(ps[1].mine.rank, 2);
  assert.equal(ps[4].mine.rank, null); assert.equal(ps[2].mine.rank, null);
  assert.equal(ps[2].mine.points, 300);
  for (const n of [1, 2, 3, 4]) {
    assert.deepEqual(ps[n].podium.map((x) => x.number), [3, 1]);
    assert.equal(ps[n].results.length, 2); assert.equal(ps[n].leaderboard, undefined);
  }
  const lean = await call('player_state', tok[2], {});
  assert.equal(lean.results.length, 2, 'the lean feed is trimmed too');
  const mem = Object.fromEntries(await Promise.all([1, 2, 3, 4].map(async (n) => [n, await call('my_memories', tok[n])])));
  assert.equal(mem[3].team.rank, 1); assert.ok(mem[3].achievements.includes('🏆 Champions'));
  assert.equal(mem[1].team.rank, 2); assert.ok(mem[1].achievements.includes('🥈 Runners-up') && !mem[1].achievements.includes('🏆 Champions'));
  for (const n of [2, 4]) { assert.equal(mem[n].team.rank, null); assert.ok(!mem[n].achievements.some((x) => /Champions|Runners-up/.test(x))); }

  // the host corrects a score: unlock, edit, lock again — the reveal follows, still without a Reveal button
  assert.equal((await call('host_command', ev.token, id, 'unlock_results', {}, null)).ok, true);
  a = await A(id);
  assert.equal(a.phase, 'finale'); assert.equal(a.winner_revealed, false);
  assert.equal((await call('spectator_state', a.spectator_token)).podium ?? null, null);
  await db.query(`update teams set points = 950 where arena_id = $1 and number = 2`, [id]);
  assert.equal((await call('host_command', ev.token, id, 'lock_results', {}, null)).ok, true);
  a = await A(id);
  assert.equal(a.winner_revealed, true, 'the manual lock reveals as well');
  assert.deepEqual((await call('spectator_state', a.spectator_token)).podium.map((x) => [x.rank, x.number, x.points]), [[1, 2, 950], [2, 3, 900]]);

  // a dead heat on every tie-breaker is settled the same way every time: lower squad number first
  await call('host_command', ev.token, id, 'unlock_results', {}, null);
  await db.query(`update teams set points = 500, final_points = 0, missions_completed = 0, battle_wins = 0 where arena_id = $1`, [id]);
  for (let i = 0; i < 2; i++) {
    await call('host_command', ev.token, id, 'lock_results', {}, null);
    const pod = (await call('spectator_state', a.spectator_token)).podium;
    assert.deepEqual(pod.map((x) => [x.rank, x.number, x.tie]), [[1, 1, true], [2, 2, true]]);
    if (i === 0) await call('host_command', ev.token, id, 'unlock_results', {}, null);
  }
  assert.equal((await call('my_memories', tok[2])).team.rank, 2, 'memories agree with the projector');
  assert.equal((await call('my_memories', tok[3])).team.rank, null);

  // a one-squad map has a champion and no runner-up
  const solo = await call('host_create_event', 'HRS3', 'Hours 3', 'hourspass123', 1);
  const [{ id: sid }] = (await db.query('select id from arenas where event_id = $1', [solo.event_id])).rows;
  const [sp] = await call('host_generate_teams', solo.token, 1);
  for (const k of ['A', 'B', 'C', 'D']) await call('join_team', 'HRS3', sp.number, sp.pin, `S${k}`, true, true, null);
  await db.query(`update arenas set phase = 'finale' where id = $1`, [sid]);
  assert.equal((await call('host_command', solo.token, sid, 'lock_results', {}, null)).ok, true);
  const one1 = await call('spectator_state', (await A(sid)).spectator_token);
  assert.equal(one1.podium.length, 1); assert.equal(one1.podium[0].rank, 1); assert.equal(one1.podium[0].tie, false);

  const log = (await db.query(`select error from audit_log where arena_id = $1 and actor = 'autopilot' and not ok`, [id])).rows;
  assert.deepEqual(log, [], 'no autopilot errors');
});
