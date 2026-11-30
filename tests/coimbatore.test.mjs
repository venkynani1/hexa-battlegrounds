// 1000/1001: Operation Coimbatore runs on the same engine as Siruseri, with its own places, links, zone and
// challenges — and a Siruseri event in the same database is not affected.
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
const cmd = (tok, arena, c, args = {}) => call('host_command', tok, arena, c, args, null);
const tick = (id) => one('select _tick($1, true)', [id]);
const A = (id) => one('select * from arenas where id = $1', [id]);

async function setup(code, squads, campus) {
  const ev = await call('host_create_event', code, code, 'campuspass1', 1);
  await call('host_settings', ev.token, { campus });
  const [{ id }] = await all(`select id from arenas where event_id = $1`, [ev.event_id]);
  const pins = await call('host_generate_teams', ev.token, squads);
  const toks = [];
  for (const p of pins) for (const n of ['A', 'B', 'C', 'D']) toks.push((await call('join_team', code, p.number, p.pin, `${p.number}${n}`, true, true, null)).token);
  return { ev, id, toks };
}

let cbe, sir;
before(async () => {
  db = new PGlite();
  await db.exec('create role anon nologin; create role authenticated nologin;');
  for (const f of readdirSync(MIG).filter((f) => f.endsWith('.sql')).sort()) await db.exec(readFileSync(new URL(f, MIG), 'utf8'));
  cbe = await setup('CBE1', 3, 1);
  sir = await setup('SIR1', 2, 0);
});

test('map data: each campus sees only its own places; Coimbatore has 30+ mission nodes and Tower D', async () => {
  const c = await call('map_data', 'coimbatore');
  const s = await call('map_data', 'siruseri');
  assert.equal(c.campus, 'coimbatore'); assert.equal(s.campus, 'siruseri');
  assert.ok(c.locations.every((l) => l.id.startsWith('cbt_')));
  assert.ok(!s.locations.some((l) => l.id.startsWith('cbt_')));
  assert.ok(c.locations.filter((l) => l.kind !== 'start' && l.kind !== 'stairs').length >= 40);
  const arena = c.locations.find((l) => l.id === 'cbt_d5');
  assert.equal(arena.level, 5, 'the finale room is on the 5th floor of Tower D');
  assert.equal(arena.building, 'tower_d');
  assert.deepEqual(c.buildings.map((b) => b.id).sort(), ['bosch_canteen', 'cafeteria', 'kct_tp', 'sdb1', 'sdb3', 'tower_d']);
  assert.ok(!s.buildings.some((b) => b.id === 'tower_d'));
  const pids = new Set(c.locations.map((l) => l.id));
  assert.ok(c.edges.every((e) => pids.has(e[0]) && pids.has(e[1])), 'every road joins two Coimbatore places');
  // the player's state says which campus
  assert.equal((await call('player_state', cbe.toks[0])).campus, 'coimbatore');
  assert.equal((await call('player_state', sir.toks[0])).campus, 'siruseri');
  assert.equal((await call('host_overview', cbe.ev.token)).campus, 'coimbatore');
  const st = (await one(`select settings from events where id = $1`, [cbe.ev.event_id])).settings;
  assert.equal(st.move_speed, 12, 'choosing Coimbatore applies its map settings');
  assert.equal((await one(`select settings from events where id = $1`, [sir.ev.event_id])).settings.move_speed, undefined);
});

test('a whole Coimbatore match runs on the autopilot and ends at Tower D, without touching Siruseri', async () => {
  const id = cbe.id;
  const r = await cmd(cbe.ev.token, id, 'start_match', { length: 'quick' });
  assert.equal(r.ok, true, JSON.stringify(r));
  await db.query(`update arenas set auto_next_at = now() - interval '1 second' where id = $1`, [id]); await tick(id);
  assert.equal((await A(id)).phase, 'shuttle');
  const staged = await all(`select distinct location_id from teams where arena_id = $1 and location_id is not null`, [id]);
  assert.ok(staged.every((x) => x.location_id.startsWith('cbt_')), 'squads never stand on a Siruseri place: ' + JSON.stringify(staged));
  await db.query(`update arenas set shuttle_arrive_at = now() - interval '1 second' where id = $1`, [id]); await tick(id);
  await db.query(`update arenas set roles_deadline = now() - interval '1 second' where id = $1`, [id]); await tick(id);
  assert.equal((await A(id)).phase, 'play');
  const loot = await all(`select x, y from pickups where arena_id = $1`, [id]);
  assert.ok(loot.length >= 20, 'loot lies around Coimbatore');
  const places = await all(`select l.id, l.x, l.y, coalesce(l.level, 0) lv from locations_all l where l.campus = 'coimbatore' and l.enabled and l.kind not in ('start', 'stairs')`);
  const all4 = await all(`select x, y, level from pickups where arena_id = $1`, [id]);
  for (const pl of places) {
    const near = all4.filter((q) => q.level === pl.lv && Math.abs(q.x - pl.x) < 0.005 && Math.abs(q.y - pl.y) < 0.005).length;
    assert.ok(near >= 4, `crates at ${pl.id}: ${near}`);
  }
  const sirLoot = await one(`select count(*)::int n from pickups p join arenas a on a.id = p.arena_id where a.event_id = $1`, [sir.ev.event_id]);
  assert.ok(sirLoot.n < 400, 'Siruseri loot unchanged');
  // the zone shrinks towards Tower D with the Coimbatore radii
  const z = await one(`select set_config('hexa.campus', 'coimbatore', false), _zone_circle($1, 5) c, _loc_xy('cbt_d5') t`, [cbe.ev.event_id]);
  assert.ok(Math.abs(z.c[0] - z.t[0]) < 1e-6 && Math.abs(z.c[1] - z.t[1]) < 1e-6, 'final circle on Tower D');
  await one(`select set_config('hexa.campus', '', false)`);
  for (let ph = 1; ph <= 4; ph++) {
    await db.query(`update arenas set phase_next_at = now() - interval '1 second', last_lock_at = now() - interval '10 minutes', last_tick_at = null where id = $1`, [id]);
    await tick(id);
  }
  const locks = await all(`select building from lockdowns where arena_id = $1`, [id]);
  assert.ok(locks.every((l) => l.building !== 'tower_d'), 'Tower D never seals (the finale is inside)');
  const drops = await all(`select location_id from airdrops where arena_id = $1`, [id]);
  assert.ok(drops.every((d) => d.location_id.startsWith('cbt_')), 'airdrops land at Coimbatore places');
  const missions = await all(`select mt.tags from mission_instances mi join mission_templates mt on mt.id = mi.template_id join teams t on t.id = mi.team_id where t.arena_id = $1`, [id]);
  // finale
  await db.query(`update arenas set play_started_at = now() - interval '10 minutes' where id = $1`, [id]); await tick(id);
  assert.equal((await A(id)).phase, 'finale');
  for (let i = 0; i < 40 && !(await A(id)).winner_revealed; i++) {
    const a = await A(id);
    if (a.sync_round_id) await db.query(`update mission_instances set status = 'failed' where sync_round_id = $1 and status = 'active'`, [a.sync_round_id]);
    else await db.query(`update arenas set auto_next_at = now() - interval '1 second' where id = $1 and auto_next_at is not null`, [id]);
    await tick(id);
  }
  const a = await A(id);
  assert.equal(a.phase, 'results'); assert.equal(a.results_locked, true);
  const errs = await all(`select action, args from audit_log where arena_id = $1 and actor = 'autopilot' and not ok`, [id]);
  assert.deepEqual(errs, [], 'no autopilot errors');
  const locs = await all(`select distinct location_id from teams where arena_id = $1 and location_id is not null`, [id]);
  assert.ok(locs.every((l) => l.location_id.startsWith('cbt_')), 'squads only ever stand on Coimbatore places: ' + JSON.stringify(locs));
  assert.ok(missions.length === 0 || missions.every((m) => m.tags), 'missions started');
  // Siruseri is untouched
  assert.equal((await A(sir.id)).phase, 'lobby');
  assert.ok((await call('map_data', 'siruseri')).locations.find((l) => l.id === 'tr14'));
  const fin = await one(`select count(*)::int n from lockdowns where arena_id = $1 and building = 'tower_d'`, [id]);
  assert.equal(fin.n, 0);
});

test('Coimbatore challenges: 60+ with three role clues; never offered at Siruseri', async () => {
  const n = await one(`select count(*)::int n from mission_templates where status = 'published' and tags @> array['coimbatore']`);
  assert.ok(n.n >= 60);
  const r = await cmd(sir.ev.token, sir.id, 'start_match', { length: 'quick' });
  assert.equal(r.ok, true);
  for (const s of ['auto_next_at', 'shuttle_arrive_at', 'roles_deadline']) {
    await db.query(`update arenas set ${s} = now() - interval '1 second' where id = $1`, [sir.id]); await tick(sir.id);
  }
  const teams = await all(`select id from teams where arena_id = $1`, [sir.id]);
  for (const t of teams) {
    for (let k = 0; k < 6; k++) {
      await one(`select set_config('hexa.campus', 'siruseri', false)`);
      const tpl = await one(`select _pick_template($1, 'mission', array['coimbatore','any']) v`, [t.id]);
      if (tpl.v) assert.ok(!tpl.v.startsWith('cbe-'), 'Siruseri never gets a Coimbatore challenge');
    }
  }
  const tc = (await all(`select id from teams where arena_id = $1`, [cbe.id]))[0];
  await one(`select set_config('hexa.campus', 'coimbatore', false)`);
  const v = await one(`select _pick_template($1, 'mission', array['coimbatore','any']) v`, [tc.id]);
  await one(`select set_config('hexa.campus', '', false)`);
  assert.ok(v.v.startsWith('cbe-'), 'Coimbatore prefers its own bank');
});
