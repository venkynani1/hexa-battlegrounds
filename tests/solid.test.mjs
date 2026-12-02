// 1040 · solid world: routes round the buildings, doors, buggies at entrances and in parking aisles.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

let db; let host; let arena; let cap; let team;
const MIG = new URL(process.env.SQL_DIR || '../supabase/migrations/', import.meta.url);
async function call(fn, ...args) {
  const ph = args.map((_, i) => `$${i + 1}`).join(', ');
  const r = await db.query(`select ${fn}(${ph}) as r`, args.map((a) => (a !== null && typeof a === 'object' ? JSON.stringify(a) : a)));
  return r.rows[0].r;
}
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const all = async (sql, params = []) => (await db.query(sql, params)).rows;
// does the segment a→b pass through the inside of rectangle r?
const crosses = (a, b, r, pad = -0.0005) => {
  let t0 = 0; let t1 = 1;
  for (const [p, d, lo, hi] of [[a[0], b[0] - a[0], r.x0 - pad, r.x1 + pad], [a[1], b[1] - a[1], r.y0 - pad, r.y1 + pad]]) {
    if (Math.abs(d) < 1e-12) { if (p <= lo || p >= hi) return false; continue; }
    const u0 = (lo - p) / d; const u1 = (hi - p) / d;
    t0 = Math.max(t0, Math.min(u0, u1)); t1 = Math.min(t1, Math.max(u0, u1));
  }
  return t0 + 1e-9 < t1;
};
const pts = (flat) => Array.from({ length: flat.length / 2 }, (_, i) => [flat[2 * i], flat[2 * i + 1]]);
const place = async (x, y, veh = 'none') => db.query(`update teams set dropped = true, jump_at = null, land_at = null, state = 'idle', level = 0, bldg = null, travel_to = null,
  pos_x = $2::float8, pos_y = $3::float8, pos_at = now() - interval '1 second', vel_x = 0, vel_y = 0, vehicle = $4, buggy_x = $2::float8, buggy_y = $3::float8, hp = 100 where id = $1`, [team, x, y, veh]);

before(async () => {
  db = new PGlite();
  await db.exec('create role anon nologin; create role authenticated nologin;');
  for (const f of readdirSync(MIG).filter((f) => f.endsWith('.sql')).sort()) await db.exec(readFileSync(new URL(f, MIG), 'utf8'));
  host = (await call('host_create_event', 'SOLID', 'Solid world', 'flightpass', 1)).token;
  const cards = await call('host_fixed_cards', host, 'flightpass');
  arena = (await call('host_overview', host)).arenas[0].id;
  const toks = [];
  for (const nm of ['Asha', 'Ben', 'Chen']) toks.push((await call('join_flight', 'SOLID', 1, cards.squads[0].pin, nm, true, true, null)).token);
  await db.query(`update teams set ready = true where arena_id = $1 and number = 1`, [arena]);
  await db.query(`update arenas set phase = 'shuttle', shuttle_arrive_at = now() + interval '40 seconds' where id = $1`, [arena]);
  await db.query('select _tick($1, true)', [arena]);
  await call('claim_role', toks[0], 'captain'); cap = toks[0];
  await db.query(`update arenas set phase = 'roles', roles_deadline = now() where id = $1`, [arena]);
  await db.query('select _tick($1, true)', [arena]);
  team = (await one(`select id from teams where arena_id = $1 and number = 1`, [arena])).id;
});

test('navigation graph exists for both campuses and every ground place can be routed to from the main gate', async () => {
  for (const campus of ['siruseri', 'coimbatore']) {
    const n = await one(`select (select count(*) from nav_nodes where campus = $1) nodes, (select count(*) from nav_edges where campus = $1) edges`, [campus]);
    assert.ok(Number(n.nodes) > 40 && Number(n.edges) > 400, `${campus}: ${JSON.stringify(n)}`);
    const blds = await all(`select id, x0, y0, x1, y1, door_x from buildings_all where campus = $1`, [campus]);
    const gate = await one(`select x, y from locations_all where campus = $1 and kind = 'gate' order by y desc limit 1`, [campus]);
    const locs = await all(`select id, x, y, building from locations_all where campus = $1 and level = 0 and enabled and kind <> 'start'`, [campus]);
    for (const l of locs) {
      const path = (await one(`select _nav_path($1, $2, $3, $4, $5) p`, [campus, gate.x, Math.min(gate.y, 0.97), l.x, l.y])).p;
      const P = path ? pts(path) : [[gate.x, Math.min(gate.y, 0.97)], [l.x, l.y]];
      for (let i = 0; i < P.length - 1; i++) for (const b of blds) {
        if (!crosses(P[i], P[i + 1], b)) continue;
        // the only wall a route may cross is the destination's own doorway
        const door = b.id === l.building && Math.abs(P[i][0] - b.door_x) < 0.002 && Math.abs(P[i + 1][0] - b.door_x) < 0.002;
        const inside = b.id === l.building && P[i][1] < b.y1 && P[i + 1][1] < b.y1 && P[i][1] > b.y0 && P[i + 1][1] > b.y0;
        assert.ok(door || inside, `${campus}: route to ${l.id} cuts through ${b.id} (leg ${i}: ${P[i]} → ${P[i + 1]})`);
      }
    }
  }
});

test('an auto-run follows the route, takes longer than the straight line and never puts the squad inside another building', async () => {
  const from = await one(`select x, y from locations where id = _campus_id('gate_1')`);
  await place(from.x, 0.93);
  // a ground-floor room on the far side of other buildings
  const dest = await one(`select l.id, l.x, l.y, l.building from locations l where l.level = 0 and l.building is not null and l.kind <> 'stairs' and l.enabled order by l.y limit 1`);
  const r = await call('captain_move', cap, dest.id);
  const t = await one(`select travel_path, travel_path_to, travel_started_at, travel_arrive_at, travel_fx, travel_fy from teams where id = $1`, [team]);
  assert.ok(t.travel_path && t.travel_path.length >= 8, 'a route was stored');
  assert.equal(t.travel_path_to, dest.id);
  const straight = Math.hypot(dest.x - t.travel_fx, dest.y - t.travel_fy);
  const speed = straight / Number(r.seconds);
  const P = pts(t.travel_path); let len = 0; for (let i = 0; i < P.length - 1; i++) len += Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]);
  assert.ok(len > straight * 1.02, 'the route is longer than the straight line');
  const secs = (new Date(t.travel_arrive_at) - new Date(t.travel_started_at)) / 1000;
  assert.ok(Math.abs(secs - len / speed) / secs < 0.05, `travel time follows the route length (${secs} vs ${len / speed})`);
  const blds = await all(`select id, x0, y0, x1, y1 from buildings`);
  for (let k = 1; k < 20; k++) {
    await db.query(`update teams set travel_started_at = now() - ($2 || ' seconds')::interval, travel_arrive_at = now() + ($3 || ' seconds')::interval where id = $1`, [team, String(secs * k / 20), String(secs * (1 - k / 20))]);
    const xy = (await one(`select _team_xy(t) p from teams t where id = $1`, [team])).p;
    for (const b of blds) if (b.id !== dest.building) assert.ok(!(xy[0] > b.x0 + 0.001 && xy[0] < b.x1 - 0.001 && xy[1] > b.y0 + 0.001 && xy[1] < b.y1 - 0.001), `at ${k}/20 the squad is inside ${b.id}`);
  }
  const st = await call('player_state', cap);
  assert.ok(Array.isArray(st.team.travel_path), 'the phone gets the route');
  const pos = await call('arena_positions', cap);
  assert.ok(pos.squads.find((q) => q.id === team)?.path, 'the positions feed carries the route');
  // arriving clears it
  await db.query(`update teams set travel_arrive_at = now() - interval '1 second' where id = $1`, [team]);
  await db.query('select _tick($1, true)', [arena]);
  const done = await one(`select state, travel_path, location_id from teams where id = $1`, [team]);
  assert.equal(done.state, 'idle'); assert.equal(done.travel_path, null); assert.equal(done.location_id, dest.id);
});

test('on foot a wall is crossed only at the door', async () => {
  const b = await one(`select * from buildings where floors > 1 order by id limit 1`);
  // against the west wall, well away from the door
  await place(b.x0 - 0.004, (b.y0 + b.y1) / 2);
  let r = await call('captain_steer', cap, b.x0 + 0.004, (b.y0 + b.y1) / 2, 0, 0);
  assert.ok(r.x < b.x0, `walking through the west wall is refused (x = ${r.x})`);
  // in through the doorway
  await place(b.door_x, b.y1 + 0.004);
  r = await call('captain_steer', cap, b.door_x, b.y1 - 0.004, 0, 0);
  assert.ok(r.y < b.y1, 'walking in through the door is allowed');
  // and out again; but not out through the back wall
  await db.query(`update teams set pos_at = now() - interval '1 second' where id = $1`, [team]);
  r = await call('captain_steer', cap, b.door_x, b.y1 + 0.004, 0, 0);
  assert.ok(r.y > b.y1, 'walking out through the door is allowed');
  await place(b.door_x, b.y0 + 0.004);
  r = await call('captain_steer', cap, b.door_x, b.y0 - 0.004, 0, 0);
  assert.ok(r.y > b.y0, 'walking out through the back wall is refused');
});

test('a buggy sent to a place indoors is parked at the entrance when it arrives', async () => {
  const dest = await one(`select l.id, b.door_x, b.y1 from locations l join buildings b on b.id = l.building where l.level = 0 and l.kind = 'building' and l.enabled order by l.id limit 1`);
  await place(0.47, 0.8, 'in');
  await call('captain_move', cap, dest.id);
  await db.query(`update teams set travel_arrive_at = now() - interval '1 second' where id = $1`, [team]);
  await db.query('select _tick($1, true)', [arena]);
  const t = await one(`select vehicle, buggy_x, buggy_y, location_id from teams where id = $1`, [team]);
  assert.equal(t.location_id, dest.id); assert.equal(t.vehicle, 'parked');
  assert.ok(Math.abs(t.buggy_x - dest.door_x) < 0.001 && t.buggy_y > dest.y1, 'the buggy waits outside the door');
});

test('buggies wait in a parking aisle, and no ground place stands in the water', async () => {
  for (let n = 1; n <= 16; n++) {
    const p = (await one(`select _buggy_bay($1, 0.3, 0.8) p`, [n])).p;
    const f = (p[1] - 0.83) / 0.12;
    assert.ok(f > 0.4 && f < 0.6, `squad ${n}: bay in the middle aisle (${f})`);
  }
  for (const campus of ['siruseri', 'coimbatore']) {
    const wet = await all(`select id from locations_all where campus = $1 and level = 0 and building is null
       and ((x - 0.47) ^ 2 + (y - 0.44) ^ 2 < 0.022 ^ 2 or ((x - 0.06) / 0.035) ^ 2 + ((y - 0.9) / 0.05) ^ 2 < 1)`, [campus]);
    assert.deepEqual(wet, [], `${campus}: places in the fountain or the pond`);
  }
});

test('tapping the same destination again mid-run keeps the squad where it is, and the answer gives the real route time', async () => {
  const from = await one(`select x, y from locations where id = _campus_id('gate_1')`);
  await place(from.x, 0.93);
  const dest = await one(`select l.id from locations l where l.level = 0 and l.building is not null and l.kind <> 'stairs' and l.enabled order by l.y limit 1`);
  const r1 = await call('captain_move', cap, dest.id);
  const stored = await one(`select extract(epoch from travel_arrive_at - now()) s from teams where id = $1`, [team]);
  assert.ok(Math.abs(Number(r1.seconds) - Number(stored.s)) < 1, `the answer (${r1.seconds}s) is the stored route time (${stored.s}s)`);
  // half way along
  const secs = Number(stored.s);
  await db.query(`update teams set travel_started_at = now() - ($2 || ' seconds')::interval, travel_arrive_at = now() + ($2 || ' seconds')::interval where id = $1`, [team, String(secs / 2)]);
  const mid = (await one(`select _team_xy(t) p from teams t where id = $1`, [team])).p;
  await call('captain_move', cap, dest.id).catch(() => null);
  const after = (await one(`select _team_xy(t) p, travel_path from teams t where id = $1`, [team]));
  assert.ok(Math.hypot(after.p[0] - mid[0], after.p[1] - mid[1]) < 0.003, `no snap back: ${mid} → ${after.p}`);
  if (after.travel_path) assert.ok(Math.hypot(after.travel_path[0] - mid[0], after.travel_path[1] - mid[1]) < 0.003, 'the new route starts where the squad is');
});

test('the finale building has a north door: routes from the plaza use it, and walking in from the north is allowed', async () => {
  const b = await one(`select * from buildings where id = _campus_id('hexavarsity')`);
  assert.equal(b.door_n, true);
  const md = await call('map_data', null);
  assert.equal(md.buildings.find((x) => x.id === b.id).door_n, true, 'the phones learn about the north door');
  const path = (await one(`select _nav_path('siruseri', 0.47, 0.53, $1::float8, ($2::float8 + $3::float8) / 2) p`, [b.door_x, b.y0, b.y1])).p;
  assert.ok(path && Math.abs(path[path.length - 4] - b.door_x) < 0.001 && path[path.length - 3] < b.y0 + 0.01, `enters from the north: ${path}`);
  await place(b.door_x, b.y0 - 0.004);
  const r = await call('captain_steer', cap, b.door_x, b.y0 + 0.004, 0, 0);
  assert.ok(r.y > b.y0, 'walking in through the north door is allowed');
});

test('loot never spawns inside the fountain, the pond, the solar farm or a row of cars', async () => {
  await db.query(`insert into pickups(arena_id, kind, x, y, level) values ($1, 'medkit', 0.47, 0.44, 0), ($1, 'medkit', 0.86, 0.245, 0)`, [arena]);
  const rows = await all(`select x, y from pickups where arena_id = $1 and kind = 'medkit' order by id desc limit 2`, [arena]);
  const blocks = await all(`select * from nav_rects where campus = 'siruseri' and kind = 'block'`);
  for (const p of rows) for (const r of blocks) assert.ok(!(p.x > r.x0 && p.x < r.x1 && p.y > r.y0 && p.y < r.y1), `crate at ${p.x},${p.y} inside ${r.id}`);
});

test('more loot: scattered amounts are about half as much again, and every outdoor place has crates beside it', async () => {
  const d = (await one(`select _defaults() d`)).d;
  assert.ok(d.pickup_medkit >= 36 && d.loot_gun_sniper >= 3, JSON.stringify({ medkit: d.pickup_medkit, sniper: d.loot_gun_sniper }));
  await db.query('select _spawn_pickups($1)', [arena]);
  // beside = within 0.012, or just outside the prop the place stands in (solar farm)
  const bare = await all(`select l.id from locations l where l.enabled and l.level = 0 and l.building is null and l.kind not in ('start', 'stairs')
     and (select count(*) from pickups p where p.arena_id = $1 and p.level = 0 and (
            (abs(p.x - l.x) < 0.012 and abs(p.y - l.y) < 0.012)
         or exists (select 1 from nav_rects r where r.campus = 'siruseri' and r.kind = 'block' and l.x between r.x0 and r.x1 and l.y between r.y0 and r.y1
                      and p.x between r.x0 - 0.01 and r.x1 + 0.01 and p.y between r.y0 - 0.01 and r.y1 + 0.01))) < 2`, [arena]);
  assert.deepEqual(bare.map((r) => r.id), [], 'outdoor places without crates beside them');
  // stocked once per match: spawning again adds no clusters
  const n1 = Number((await one(`select count(*) n from pickups where arena_id = $1`, [arena])).n);
  await db.query(`update arenas set last_tick_at = null where id = $1`, [arena]).catch(() => {});
  const before = Number((await one(`select count(*) n from pickup_stocked where arena_id = $1`, [arena])).n);
  await db.query('select _spawn_pickups($1)', [arena]);
  assert.equal(Number((await one(`select count(*) n from pickup_stocked where arena_id = $1`, [arena])).n), before, 'no place is stocked twice');
  assert.ok(Number((await one(`select count(*) n from pickups where arena_id = $1`, [arena])).n) - n1 < 40, 'a second spawn only tops up scattered loot');
});
