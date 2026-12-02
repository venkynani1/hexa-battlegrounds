// 1020: the squad's journey in my_memories — entry pass, zones with the solved challenges, places visited.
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
const all = async (sql, params = []) => (await db.query(sql, params)).rows;

let demo; let arena; const squads = {}; const mem = {};
// run the game clock as if `secs` seconds passed between ticks (the dummies play by the normal rules)
async function run(ticks, secs = 3) {
  for (let i = 0; i < ticks; i++) {
    await db.query(`update bot_clock set at = at - make_interval(secs => $2) where arena_id = $1`, [arena, secs]);
    await db.query(`update teams set pos_at = pos_at - make_interval(secs => $2) where arena_id = $1 and pos_at is not null`, [arena, secs]);
    await db.query(`update bots set think_until = think_until - make_interval(secs => $2), wait_until = wait_until - make_interval(secs => $2) where arena_id = $1`, [arena, secs * 4]);
    await db.query(`update teams set travel_arrive_at = now() where arena_id = $1 and state = 'traveling'`, [arena]);
    await db.query(`update teams set land_at = land_at - make_interval(secs => $2) where arena_id = $1 and land_at is not null`, [arena, secs * 2]);
    await db.query(`update arenas set last_tick_at = null where id = $1`, [arena]);
    await db.query('select _tick($1, true)', [arena]);
  }
}
const token = async (n, role = 'captain') => (await call('demo_view', demo.token, n, role)).token;
const solvedOf = (m) => m.journey.zones.flatMap((z) => z.solved.map((c) => ({ ...c, stage: z.stage })));

before(async () => {
  db = new PGlite();
  await db.exec('create role anon nologin; create role authenticated nologin;');
  for (const f of readdirSync(MIG).filter((f) => f.endsWith('.sql')).sort()) await db.exec(readFileSync(new URL(f, MIG), 'utf8'));
  // a real match on the demo dummies: plane → drop → phase 0 → phase 2 → finale
  demo = await call('demo_create', 1, 6, 'quick');
  arena = (await call('host_extras', demo.token)).maps[0].id;
  for (const r of await all(`select id, number from teams where arena_id = $1`, [arena])) squads[r.number] = r.id;
  await db.query(`update arenas set phase = 'shuttle', shuttle_arrive_at = now() + interval '30 seconds' where id = $1`, [arena]);
  for (let i = 0; i < 30; i++) await db.query('select _tick($1, true)', [arena]);
  await db.query(`update arenas set phase = 'roles', roles_deadline = now(), shuttle_arrive_at = now(), last_tick_at = null where id = $1`, [arena]);
  await db.query('select _tick($1, true)', [arena]);
  await db.query(`update arenas set zone_hold = true, plane_t0 = now() - interval '24 seconds', plane_t1 = now() + interval '31 seconds' where id = $1`, [arena]);
  await run(150);
  await db.query(`select host_command($1, $2, 'set_phase', '{"phase": 2}'::jsonb, null)`, [demo.token, arena]);
  await run(70);
  await db.query(`select host_command($1, $2, 'begin_finale', '{}'::jsonb, null)`, [demo.token, arena]);
  await db.query(`select host_command($1, $2, 'launch_sync', '{"kind": "finale_battle"}'::jsonb, null)`, [demo.token, arena]);
  await run(40);
  for (const n of [1, 2, 3, 4, 5, 6]) mem[n] = await call('my_memories', await token(n));
});

test('the old answer is unchanged and the journey is added', async () => {
  const m = mem[1];
  for (const k of ['event', 'campus', 'me', 'team', 'squad', 'photo', 'achievements', 'finished', 'journey']) assert.ok(k in m, `key ${k}`);
  assert.ok(m.journey, 'the journey was built (not swallowed by an error)');
  assert.deepEqual(Object.keys(m.journey).sort(), ['airdrops', 'duels', 'finale', 'pass', 'places', 'summary', 'zones']);
  const t = await one(`select points, missions_completed from teams where id = $1`, [squads[1]]);
  assert.equal(m.team.points, t.points); assert.equal(m.team.missions, t.missions_completed);
});

test('entry pass: passenger, squad, role, flight, gate, a seat of their own and the boarding time', async () => {
  const seats = new Set();
  for (const role of ['captain', 'scout', 'decoder', 'intel']) {
    const m = await call('my_memories', await token(3, role));
    const p = m.journey.pass;
    assert.equal(p.passenger, m.me.name); assert.equal(p.role, role); assert.equal(p.squad, 3);
    assert.equal(p.flight, 'HX 261'); assert.equal(p.map, 1); assert.equal(p.gate, '1');
    assert.match(p.seat, /^03[A-F]$/); seats.add(p.seat);
    assert.ok(!Number.isNaN(Date.parse(p.boarding_at)), 'boarding time');
    assert.equal((await call('my_memories', await token(3, role))).journey.pass.seat, p.seat, 'the seat never changes');
  }
  assert.equal(seats.size, 4, 'four players, four seats');
});

test('zones: one per match phase, in order, each with the challenges this squad solved in it', async () => {
  let total = 0;
  for (const n of [1, 2, 3, 4, 5, 6]) {
    const j = mem[n].journey;
    assert.deepEqual(j.zones.map((z) => z.stage), [0, 2, 5], `squad ${n} played Deployment, First Contact and the finale`);
    assert.deepEqual(j.zones.map((z) => z.label), ['Deployment', 'First Contact', 'The Finale']);
    for (let i = 0; i < j.zones.length; i++) {
      const z = j.zones[i];
      assert.ok(!Number.isNaN(Date.parse(z.from)));
      if (i < j.zones.length - 1) { assert.equal(z.to, j.zones[i + 1].from, 'a zone ends where the next begins'); assert.ok(Date.parse(z.to) >= Date.parse(z.from)); }
      assert.equal(z.points, z.solved.reduce((s, c) => s + c.points, 0));
    }
    // exactly this squad's solved missions, in the phase they were solved in (stamped by the trigger)
    const rows = await all(`select mt.title, mi.points_awarded, mi.played_phase, mi.kind from mission_instances mi join mission_templates mt on mt.id = mi.template_id
                             where mi.team_id = $1 and mi.status = 'solved' order by mi.solved_at, mi.started_at, mi.id`, [squads[n]]);
    const got = solvedOf(mem[n]);
    assert.equal(got.length, rows.length, `squad ${n}: every solved challenge is listed once`);
    assert.ok(rows.every((r) => r.played_phase !== null), 'solved missions carry the phase they ended in');
    assert.deepEqual(got.map((c) => [c.title, c.points, c.stage]).sort(), rows.map((r) => [r.title, r.points_awarded, r.played_phase]).sort());
    assert.equal(j.summary.solved, rows.length);
    const failed = Number((await one(`select count(*) n from mission_instances where team_id = $1 and status in ('failed', 'expired')`, [squads[n]])).n);
    assert.equal(j.summary.failed, failed); assert.equal(j.zones.reduce((s, z) => s + z.failed, 0), failed);
    for (const c of got) {
      assert.ok(c.title && c.category, 'title and category');
      assert.ok(c.place, `the place of "${c.title}" has a name`);
      assert.equal(typeof c.hint, 'boolean'); assert.ok(!Number.isNaN(Date.parse(c.at)));
      for (const k of Object.keys(c)) assert.ok(['title', 'category', 'kind', 'difficulty', 'place', 'building', 'floor', 'points', 'at', 'hint', 'stage'].includes(k), `unexpected key ${k}`);
    }
    total += rows.length;
  }
  assert.ok(total >= 8, `the dummies solved challenges: ${total}`);
  assert.ok(Object.values(mem).some((m) => m.journey.zones[0].solved.length > 0), 'challenges solved during Deployment');
  assert.ok(Object.values(mem).some((m) => m.journey.zones[2].solved.some((c) => c.kind === 'finale_battle')), 'finale rounds sit in the finale zone');
});

test('another squad never sees this squad’s challenges', async () => {
  // take a challenge one squad solved: every other squad lists it only as often as it solved it itself
  const mine = await one(`select mi.team_id, mt.title from mission_instances mi join mission_templates mt on mt.id = mi.template_id
                           where mi.arena_id = $1 and mi.status = 'solved' and mi.sync_round_id is null order by mi.solved_at limit 1`, [arena]);
  assert.ok(mine, 'somebody solved a challenge on the campus');
  const count = (m) => solvedOf(m).filter((c) => c.title === mine.title).length;
  let seen = 0;
  for (const n of [1, 2, 3, 4, 5, 6]) {
    const theirs = Number((await one(`select count(*) n from mission_instances mi join mission_templates mt on mt.id = mi.template_id where mi.team_id = $1 and mi.status = 'solved' and mt.title = $2`, [squads[n], mine.title])).n);
    assert.equal(count(mem[n]), theirs, `squad ${n} sees only its own "${mine.title}"`);
    seen += theirs;
  }
  assert.ok(seen >= 1);
  // points listed = points this squad was awarded for missions (never another squad's)
  for (const n of [1, 2, 3, 4, 5, 6]) {
    const sum = Number((await one(`select coalesce(sum(points_awarded), 0) s from mission_instances where team_id = $1 and status = 'solved'`, [squads[n]])).s);
    assert.equal(mem[n].journey.zones.reduce((s, z) => s + z.points, 0), sum);
  }
});

test('places: the squad’s own visits, by name, in the order of the first visit', async () => {
  for (const n of [1, 2, 3, 4, 5, 6]) {
    const pl = mem[n].journey.places;
    const want = await all(`select l.name from team_visits v join locations_all l on l.id = v.location_id and l.campus = 'siruseri' where v.team_id = $1 order by v.first_at, v.seq`, [squads[n]]);
    assert.ok(want.length >= 1, `squad ${n} went somewhere`);
    assert.deepEqual(pl.map((p) => p.name), want.map((w) => w.name), `squad ${n}: places in visit order`);
    assert.equal(new Set(pl.map((p) => p.id)).size, pl.length, 'each place once');
    for (let i = 1; i < pl.length; i++) assert.ok(Date.parse(pl[i].at) >= Date.parse(pl[i - 1].at));
    for (const p of pl) { assert.ok(p.name && p.kind); assert.ok(p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1); }
    // every place a challenge was solved at is a place the squad visited
    for (const c of solvedOf(mem[n])) assert.ok(pl.some((p) => p.name === c.place), `"${c.place}" is in squad ${n}'s places`);
    assert.equal(mem[n].journey.summary.places, pl.length);
  }
  assert.equal(mem[1].journey.places.at(-1).name, 'Training Room 14 — Final Battleground', 'the finale room is the last stop');
});

test('finale rounds, duels and airdrops are short lists of the squad’s own results', async () => {
  for (const n of [1, 2, 3, 4, 5, 6]) {
    const j = mem[n].journey;
    const f = await all(`select mi.status from mission_instances mi where mi.team_id = $1 and mi.sync_round_id is not null and mi.status in ('solved', 'failed', 'expired')`, [squads[n]]);
    assert.equal(j.finale.length, f.length);
    assert.equal(j.summary.finale_won, f.filter((r) => r.status === 'solved').length);
    for (const r of j.finale) { assert.equal(r.stage, 'A'); assert.equal(typeof r.won, 'boolean'); }
    assert.ok(Array.isArray(j.duels) && Array.isArray(j.airdrops));
  }
  // a knock-out is told from both sides; a claimed crate shows where it was
  await db.query(`insert into game_feed(arena_id, type, payload) values ($1, 'squad.knocked', '{"team": 4, "by": 2, "weapon": "pistol", "shooter": "X"}')`, [arena]);
  await db.query(`insert into airdrops(arena_id, location_id, tier, template_id, expires_at, claimed_by, claimed_at, status)
                  select $1, 'fountain', 'rare', (select id from mission_templates where kind = 'airdrop' limit 1), now(), $2, now(), 'claimed'`, [arena, squads[2]]);
  const a = (await call('my_memories', await token(2))).journey; const b = (await call('my_memories', await token(4))).journey;
  // (the dummies may have fought or looted on their own: compare with what each squad had before)
  const had = (n, f) => mem[n].journey.duels.filter(f).length;
  assert.equal(a.duels.filter((d) => d.opponent === 4 && d.result === 'won').length, had(2, (d) => d.opponent === 4 && d.result === 'won') + 1);
  assert.equal(a.duels.find((d) => d.opponent === 4).opponent_name, mem[4].team.name);
  assert.equal(b.duels.filter((d) => d.opponent === 2 && d.result === 'lost').length, had(4, (d) => d.opponent === 2 && d.result === 'lost') + 1);
  assert.equal(a.summary.duels_won, mem[2].journey.summary.duels_won + 1); assert.equal(b.summary.duels_won, mem[4].journey.summary.duels_won);
  assert.equal(a.airdrops.length, mem[2].journey.airdrops.length + 1);
  assert.ok(a.airdrops.some((d) => d.tier === 'rare' && d.place === 'Central Fountain'));
  assert.equal(b.airdrops.length, mem[4].journey.airdrops.length);
  const c = (await call('my_memories', await token(5))).journey;
  assert.deepEqual(c.duels, mem[5].journey.duels, 'a squad that was not in the fight sees nothing new');
  assert.ok(c.duels.every((d) => d.opponent !== 5), 'never itself');
});

test('no answers, clues or hints leak; nothing private about other squads', async () => {
  const tpls = await all(`select distinct mt.id, mt.parts, mt.clues, mt.hint, mt.explanation, mt.objective from mission_instances mi join mission_templates mt on mt.id = mi.template_id where mi.arena_id = $1`, [arena]);
  const keys = (await all(`select relay_key from mission_instances where arena_id = $1 and relay_key is not null`, [arena])).map((r) => r.relay_key);
  for (const n of [1, 2, 3, 4, 5, 6]) {
    const text = JSON.stringify(mem[n]);
    const values = new Set(); const walk = (v) => { if (typeof v === 'string') values.add(v.toLowerCase()); else if (v && typeof v === 'object') Object.values(v).forEach(walk); }; walk(mem[n]);
    for (const k of ['"accept"', '"parts"', '"clues"', '"explanation"', '"objective"', '"relay_key"', '"answer"', '"pin', '"session', '"spectator']) assert.ok(!text.includes(k), `squad ${n}: ${k} in the answer`);
    for (const t of tpls) {
      // no value anywhere in the answer is an accepted answer (values, not JSON keys such as "code")
      for (const p of t.parts) for (const a of p.accept) if (a && a.length > 3 && !/^\d+$/.test(a)) assert.ok(!values.has(String(a).toLowerCase()), `squad ${n}: leaks answer ${a}`);
      if (t.hint && t.hint.length > 12) assert.ok(!text.includes(t.hint), 'hint text');
      if (t.explanation && t.explanation.length > 12) assert.ok(!text.includes(t.explanation), 'explanation text');
      if (t.objective && t.objective.length > 12) assert.ok(!text.includes(t.objective), 'objective text');
    }
    for (const k of keys) if (k.length > 3) assert.ok(!text.includes(k), 'relay key');
    // other squads appear only as members of nothing: no other squad's id, players or points
    for (const o of [1, 2, 3, 4, 5, 6]) if (o !== n) assert.ok(!text.includes(squads[o]), `squad ${n} does not get squad ${o}'s id`);
  }
  const priv = await one(`select has_table_privilege('anon', 'team_visits', 'select') t, has_function_privilege('anon', '_memories_journey(players)', 'execute') f,
    has_function_privilege('anon', '_my_memories_v1020(text)', 'execute') o, has_function_privilege('anon', 'my_memories(text)', 'execute') m`);
  assert.deepEqual(priv, { t: false, f: false, o: false, m: true });
});

test('hints are told apart; a squad that solved nothing still gets a pass, zones and places', async () => {
  const id = (await one(`select id from mission_instances where team_id = $1 and status = 'solved' order by solved_at limit 1`, [squads[1]])).id;
  await db.query(`update mission_instances set hint_used = true where id = $1`, [id]);
  const m = await call('my_memories', await token(1));
  assert.equal(solvedOf(m).filter((c) => c.hint).length, 1);
  // a late squad that never solved anything
  await db.query(`update mission_instances set status = 'expired', points_awarded = 0, solved_at = null where team_id = $1 and status = 'solved'`, [squads[6]]);
  const z = await call('my_memories', await token(6));
  assert.equal(z.journey.summary.solved, 0);
  assert.deepEqual(z.journey.zones.map((x) => x.stage), [0, 2, 5]);
  assert.ok(z.journey.zones.every((x) => x.solved.length === 0));
  assert.ok(z.journey.summary.failed >= 1);
  assert.equal(z.journey.pass.squad, 6);
});

test('after the results and after the event ends every player still downloads, on their own token', async () => {
  const ORDER = ['lobby', 'boarding', 'shuttle', 'roles', 'play', 'finale', 'results', 'ended'];
  let r; for (let i = 0; i < 12; i++) { r = await call('demo_advance', demo.token, 'results', 10); if (ORDER.indexOf(r.phase) >= ORDER.indexOf('results')) break; }
  assert.ok(['results', 'ended'].includes(r.phase));
  const before = solvedOf(mem[3]).map((c) => c.title);
  const m = await call('my_memories', await token(3, 'scout'));
  assert.equal(m.finished, true);
  assert.deepEqual(solvedOf(m).filter((c) => c.kind !== 'finale_battle' || before.includes(c.title)).map((c) => c.title).slice(0, before.length), before, 'the journey is kept');
  assert.ok(m.journey.zones.at(-1).to, 'the last zone closes when the results lock');
  await db.query(`select host_command($1, $2, 'end_game', '{}'::jsonb, null)`, [demo.token, arena]);
  assert.equal((await one(`select phase from arenas where id = $1`, [arena])).phase, 'ended');
  const e = await call('my_memories', await token(3, 'scout'));
  assert.equal(e.finished, true); assert.equal(e.journey.summary.solved, m.journey.summary.solved);
  // a squad knocked out at the end (0 HP, in recovery) downloads like everyone else
  await db.query(`update teams set hp = 0, state = 'recovery' where id = $1`, [squads[5]]);
  const k = await call('my_memories', await token(5, 'intel'));
  assert.equal(k.journey.pass.squad, 5); assert.equal(k.journey.summary.solved, mem[5].journey.summary.solved);
});

test('matches played before this migration: zones from the public feed times, places from the feed and the missions', async () => {
  const want = solvedOf(await call('my_memories', await token(3))).map((c) => [c.title, c.stage]);
  await db.query(`update mission_instances set played_phase = null where arena_id = $1`, [arena]);
  await db.query(`delete from team_visits where team_id in (select id from teams where arena_id = $1)`, [arena]);
  const m = await call('my_memories', await token(3));
  assert.deepEqual(m.journey.zones.map((z) => z.stage), [0, 2, 5]);
  const got = solvedOf(m);
  assert.equal(got.length, want.length);
  // without the stamp the phase comes from the time: a challenge can only move to a neighbouring phase when it
  // was solved in the very tick the phase changed
  for (const c of got) assert.ok([0, 2, 5].includes(c.stage));
  assert.ok(got.filter((c) => c.kind.startsWith('finale')).every((c) => c.stage === 5));
  assert.ok(m.journey.places.length >= 1, 'places rebuilt from the feed and the missions');
  for (const c of got) assert.ok(m.journey.places.some((p) => p.name === c.place));
  // the feed was wiped too: one "Whole match" zone
  await db.query(`delete from game_feed where arena_id = $1`, [arena]);
  const w = await call('my_memories', await token(3));
  assert.deepEqual(w.journey.zones.map((z) => [z.stage, z.label]), [[null, 'Whole match']]);
  assert.equal(w.journey.zones[0].solved.length, want.length);
});

test('the Coimbatore edition names its own places', async () => {
  const d = await call('demo_create', 1, 3, 'quick', 'coimbatore');
  let r; for (let i = 0; i < 12; i++) { r = await call('demo_advance', d.token, 'results', 10); if (['results', 'ended'].includes(r.phase)) break; }
  const m = await call('my_memories', (await call('demo_view', d.token, 1, 'captain')).token);
  assert.equal(m.campus, 'coimbatore');
  assert.ok(m.journey.zones.length >= 1); assert.equal(m.journey.zones.at(-1).label, 'The Finale');
  const names = (await all(`select name from locations_all where campus = 'coimbatore'`)).map((x) => x.name);
  const sir = (await all(`select name from locations_all where campus = 'siruseri' and name not in (select name from locations_all where campus = 'coimbatore')`)).map((x) => x.name);
  assert.ok(m.journey.places.length >= 1, 'the finale room at least');
  for (const p of m.journey.places) { assert.ok(names.includes(p.name), p.name); assert.ok(!sir.includes(p.name)); }
});

test('the migration can be applied twice', async () => {
  await db.exec(readFileSync(new URL('1020_memories_journey.sql', MIG), 'utf8'));
  const m = await call('my_memories', await token(1));
  assert.ok(m.journey && m.team.number === 1);
});
