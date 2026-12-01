// 1000 + 1010: Operation Coimbatore is the Siruseri map with Coimbatore names. Same buildings, places, coordinates,
// speeds and loot; the finale is on Floor 5 of Tower D; no Siruseri or Chennai name reaches a Coimbatore player;
// and a Siruseri event in the same database is not affected.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { FORBIDDEN, SIRUSERI_RX, PLACE_NAMES, BUILDING_NAMES } from '../content/cbe-campus.mjs';
import { LOCATIONS as SIR_LOCATIONS } from '../content/map.mjs';

let db;
const MIG = new URL(process.env.SQL_DIR || '../supabase/migrations/', import.meta.url);
const FILES = readdirSync(MIG).filter((f) => f.endsWith('.sql')).sort();
const sqlOf = (f) => readFileSync(new URL(f, MIG), 'utf8');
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
const campus = (c) => one(`select set_config('hexa.campus', $1, false)`, [c]);

// every text a person could read in a payload: all strings except ids (cbt_…), tag lists and tokens
const ID_KEYS = new Set(['id', 'tags', 'location', 'building', 'bldg', 'b', 'travel_to', 'travel_from', 'loot', 'token', 'template_id', 'kind', 'style', 'type', 'k']);
function texts(v, out = [], key = '') {
  if (typeof v === 'string') { if (!ID_KEYS.has(key) && !/^cbt_[a-z0-9_]+$/.test(v)) out.push(v); }
  else if (Array.isArray(v)) { if (!ID_KEYS.has(key)) v.forEach((x) => texts(x, out, key)); }
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) texts(x, out, k);
  return out;
}
const dirty = (v) => texts(v).filter((s) => FORBIDDEN.test(s) || SIRUSERI_RX.test(s));

async function setup(code, squads, campusNo) {
  const ev = await call('host_create_event', code, code, 'campuspass1', 1);
  await call('host_settings', ev.token, { campus: campusNo });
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
  for (const f of FILES) await db.exec(sqlOf(f));
  cbe = await setup('CBE1', 3, 1);
  sir = await setup('SIR1', 2, 0);
});

test('the Coimbatore map is the Siruseri map: same buildings, places and coordinates, ids prefixed cbt_', async () => {
  const c = await call('map_data', 'coimbatore');
  const s = await call('map_data', 'siruseri');
  assert.equal(c.campus, 'coimbatore'); assert.equal(s.campus, 'siruseri');
  assert.ok(c.locations.every((l) => l.id.startsWith('cbt_')) && c.buildings.every((b) => b.id.startsWith('cbt_')));
  assert.ok(!s.locations.some((l) => l.id.startsWith('cbt_')) && !s.buildings.some((b) => b.id.startsWith('cbt_')));
  const sOn = s.locations.filter((l) => l.enabled); const cOn = c.locations.filter((l) => l.enabled);
  assert.equal(cOn.length, sOn.length, 'same number of places');
  assert.equal(c.locations.length, cOn.length, 'no leftover (disabled) places of the old Coimbatore layout');
  assert.equal(c.buildings.length, s.buildings.length, 'same number of buildings');
  assert.equal(sOn.length, SIR_LOCATIONS.length);
  for (const l of sOn) {
    const m = c.locations.find((x) => x.id === `cbt_${l.id}`);
    assert.ok(m, `Coimbatore has ${l.id}`);
    assert.equal(m.x, l.x, `${l.id} x`); assert.equal(m.y, l.y, `${l.id} y`);
    assert.equal(m.kind, l.kind); assert.equal(m.drop, l.drop); assert.equal(m.risk, l.risk); assert.equal(m.collapse, l.collapse);
    assert.equal(m.building, l.building ? `cbt_${l.building}` : null);
    assert.deepEqual(m.tags, [...l.tags, 'coimbatore'], `${l.id}: Siruseri's tags plus coimbatore (the same challenges match)`);
    if (!['tr14', 'hx_odc'].includes(l.id)) assert.equal(m.level || 0, l.level || 0, `${l.id} storey`);
    assert.notEqual(m.name, l.name, `${l.id} has its own Coimbatore name`);
  }
  for (const b of s.buildings) {
    const m = c.buildings.find((x) => x.id === `cbt_${b.id}`);
    assert.ok(m, `Coimbatore has building ${b.id}`);
    for (const k of ['x0', 'y0', 'x1', 'y1', 'style']) assert.equal(m[k], b[k], `${b.id} ${k}`);
    assert.deepEqual(m.stairs, b.stairs); assert.deepEqual(m.door, b.door);
    assert.equal(m.floors, b.id === 'hexavarsity' ? 6 : b.floors, `${b.id} storeys`);
    assert.notEqual(m.name, b.name);
  }
  assert.deepEqual(c.edges.map((e) => [e[0], e[1]].sort().join('|')).sort(), s.edges.map((e) => [`cbt_${e[0]}`, `cbt_${e[1]}`].sort().join('|')).sort(), 'same links');
  // one rename row per Siruseri id
  assert.equal(Object.keys(PLACE_NAMES).length + Object.keys(BUILDING_NAMES).filter((b) => s.buildings.find((x) => x.id === b).floors > 1).length, sOn.length);
  // the player's state says which campus
  assert.equal((await call('player_state', cbe.toks[0])).campus, 'coimbatore');
  assert.equal((await call('player_state', sir.toks[0])).campus, 'siruseri');
  assert.equal((await call('host_overview', cbe.ev.token)).campus, 'coimbatore');
});

test('no Coimbatore place or building carries a Siruseri or Chennai name', async () => {
  const rows = await all(`select id, name from locations_all where campus = 'coimbatore' union all select id, name from buildings_all where campus = 'coimbatore'`);
  assert.equal(rows.length, 82 + 10);
  for (const r of rows) assert.ok(!FORBIDDEN.test(r.name) && !SIRUSERI_RX.test(r.name), `${r.id}: ${r.name}`);
  const sNames = new Set((await all(`select name from locations_all where campus = 'siruseri' union select name from buildings_all where campus = 'siruseri'`)).map((r) => r.name));
  assert.deepEqual(rows.filter((r) => sNames.has(r.name)), [], 'no name is shared with Siruseri');
  for (const want of ['Tower D', 'KGISL Tower', 'TIDEL Park Block', 'Sathy Road Gate', 'Valankulam Lake', 'Saravanampatti Entrance']) assert.ok(rows.some((r) => r.name === want), want);
  // the database's own pattern agrees
  const bad = await one(`select count(*)::int n from locations_all where campus = 'coimbatore' and name ~* _cw_rx()`);
  assert.equal(bad.n, 0);
});

test('the finale room is Floor 5 of Tower D (6 storeys), and the rules point at it', async () => {
  const c = await call('map_data', 'coimbatore');
  const ids = Object.fromEntries((await all(`select k, v from campus_ids where campus = 'coimbatore'`)).map((r) => [r.k, r.v]));
  assert.deepEqual(ids, { tr14: 'cbt_tr14', gate_1: 'cbt_gate_1', hx_lobby: 'cbt_hx_lobby', hexavarsity: 'cbt_hexavarsity', sipcot: 'cbt_sipcot' });
  const fin = c.locations.find((l) => l.id === ids.tr14);
  const tower = c.buildings.find((b) => b.id === ids.hexavarsity);
  assert.equal(tower.name, 'Tower D'); assert.equal(tower.floors, 6);
  assert.equal(fin.level, 5); assert.equal(fin.floor, '5'); assert.equal(fin.building, tower.id);
  assert.match(fin.name, /^Tower D · Floor 5/);
  assert.equal(fin.collapse, 99, 'the zone never takes the finale room');
  assert.deepEqual([...new Set(c.locations.filter((l) => l.building === tower.id).map((l) => l.level || 0))].sort(), [0, 1, 2, 3, 4, 5], 'a place on every storey');
  assert.ok(c.locations.filter((l) => l.building).every((l) => (l.level || 0) < c.buildings.find((b) => b.id === l.building).floors), 'no room above a roof');
  // Siruseri keeps Training Room 14 on level 3 of a 4-storey Hexavarsity
  const s = await call('map_data', 'siruseri');
  assert.equal(s.locations.find((l) => l.id === 'tr14').level, 3);
  assert.equal(s.buildings.find((b) => b.id === 'hexavarsity').floors, 4);
  // the zone closes on the finale room; lockdowns never target Tower D
  await campus('coimbatore');
  const z = await one(`select _zone_circle($1, 5) c, _loc_xy('cbt_tr14') t, _zone_radii() r`, [cbe.ev.event_id]);
  assert.ok(Math.abs(z.c[0] - z.t[0]) < 1e-6 && Math.abs(z.c[1] - z.t[1]) < 1e-6, 'final circle on Tower D');
  assert.deepEqual(z.r.map(Number), [0.9, 0.5, 0.36, 0.24, 0.14, 0.035], 'Siruseri zone sizes');
  const lt = await all(`select building, level from _lock_targets()`);
  assert.ok(lt.length > 10 && lt.every((x) => x.building.startsWith('cbt_') && x.building !== 'cbt_hexavarsity'));
  await campus('siruseri');
  const ls = await all(`select building, level from _lock_targets()`);
  assert.deepEqual(lt.map((x) => [x.building.replace('cbt_', ''), x.level]), ls.map((x) => [x.building, x.level]), 'the campus collapses in the same order');
  await campus('');
});

test('Coimbatore plays with Siruseri settings: no speed, radius or loot overrides', async () => {
  const st = (await one(`select settings from events where id = $1`, [cbe.ev.event_id])).settings;
  for (const k of ['move_speed', 'foot_speed', 'glide_speed', 'loc_radius', 'red_radius', 'loot_gun_ar', 'pickup_medkit']) assert.equal(st[k], undefined, k);
  assert.deepEqual((await one(`select settings from campus_settings where campus = 'coimbatore'`)).settings, {});
  const eff = async (ev, k) => (await one(`select _cfg($1, $2) v`, [ev, k])).v;
  for (const k of ['move_speed', 'foot_speed', 'loc_radius', 'red_radius', 'loot_gun_ar', 'pickup_medkit', 'engage_range'])
    assert.equal(await eff(cbe.ev.event_id, k), await eff(sir.ev.event_id, k), `${k} is the same on both maps`);
  // buggies park in the same car parks
  await campus('coimbatore'); const b1 = await one(`select _buggy_bay(3, 0.3, 0.8) v`);
  await campus('siruseri'); const b2 = await one(`select _buggy_bay(3, 0.3, 0.8) v`);
  await campus('');
  assert.deepEqual(b1.v, b2.v);
  assert.ok(b1.v[0] > 0.12 && b1.v[0] < 0.42 && b1.v[1] > 0.83 && b1.v[1] < 0.95, 'inside the south-west car park');
});

test('a whole Coimbatore match runs on the autopilot and ends in Tower D, without touching Siruseri', async () => {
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
  // loot like Siruseri: start the Siruseri match too and compare how much lies around
  const rs = await cmd(sir.ev.token, sir.id, 'start_match', { length: 'quick' });
  assert.equal(rs.ok, true);
  for (const s of ['auto_next_at', 'shuttle_arrive_at', 'roles_deadline']) {
    await db.query(`update arenas set ${s} = now() - interval '1 second' where id = $1`, [sir.id]); await tick(sir.id);
  }
  assert.equal((await A(sir.id)).phase, 'play');
  const nLoot = async (arena) => (await one(`select count(*)::int n from pickups where arena_id = $1`, [arena])).n;
  const lc = await nLoot(id); const ls = await nLoot(sir.id);
  assert.ok(lc >= 20, 'loot lies around Coimbatore');
  assert.ok(Math.abs(lc - ls) <= Math.max(10, ls * 0.15), `the same amount of loot on both maps (Coimbatore ${lc}, Siruseri ${ls})`);
  const lootB = await all(`select distinct bldg from pickups where arena_id = $1 and bldg is not null`, [id]);
  assert.ok(lootB.every((x) => x.bldg.startsWith('cbt_')));
  // a squad can ride the lift all the way to Floor 5 of Tower D
  const cap = (await all(`select t.id team from players p join teams t on t.id = p.team_id where t.arena_id = $1 and p.role = 'captain' limit 1`, [id]))[0];
  await db.query(`update teams set pos_x = b.stair_x, pos_y = b.stair_y, pos_at = now() - interval '5 seconds', state = 'idle', travel_to = null, level = 0, bldg = null, vehicle = 'none', dropped = true, jump_at = null, land_at = null
                    from buildings_all b where b.id = 'cbt_hexavarsity' and teams.id = $1`, [cap.team]);
  let capTok = null;
  for (const t of cbe.toks) { const st = await call('player_state', t); if (st.me.role === 'captain' && st.team.id === cap.team) capTok = t; }
  assert.ok(capTok, 'found the captain');
  for (let lv = 1; lv <= 5; lv++) {
    const up = await call('captain_stairs', capTok, 1);
    assert.equal((await one(`select level from teams where id = $1`, [cap.team])).level, lv, `climbed to floor ${lv}: ${JSON.stringify(up)}`);
    await db.query(`update teams set pos_at = now() - interval '5 seconds', state = 'idle' where id = $1`, [cap.team]);
  }
  await assert.rejects(call('captain_stairs', capTok, 1), /NO_FLOOR/, 'Floor 5 is the top');
  assert.equal((await one(`select bldg from teams where id = $1`, [cap.team])).bldg, 'cbt_hexavarsity');
  assert.equal((await call('captain_lift', capTok, 0)).level, 0, 'the lift goes down to the ground floor');
  const ride = await call('captain_lift', capTok, 5);
  assert.equal(ride.level, 5); assert.equal(ride.floors, 5, 'the lift rides five floors up to the Hexaware Arena');
  await call('captain_lift', capTok, 0);

  for (let ph = 1; ph <= 4; ph++) {
    await db.query(`update arenas set phase_next_at = now() - interval '1 second', last_lock_at = now() - interval '10 minutes', last_tick_at = null where id = $1`, [id]);
    await tick(id);
  }
  const locks = await all(`select building from lockdowns where arena_id = $1`, [id]);
  assert.ok(locks.length > 0 && locks.every((l) => l.building.startsWith('cbt_') && l.building !== 'cbt_hexavarsity'), 'Tower D never seals (the finale is inside): ' + JSON.stringify(locks));
  const drops = await all(`select location_id from airdrops where arena_id = $1`, [id]);
  assert.ok(drops.every((d) => d.location_id.startsWith('cbt_')), 'airdrops land at Coimbatore places');
  // finale
  await db.query(`update arenas set play_started_at = now() - interval '10 minutes' where id = $1`, [id]); await tick(id);
  assert.equal((await A(id)).phase, 'finale');
  const inFinal = await all(`select location_id, level, bldg from teams where arena_id = $1 and ready`, [id]);
  assert.ok(inFinal.every((t) => t.location_id === 'cbt_tr14' && t.level === 5 && t.bldg === 'cbt_hexavarsity'), 'every squad converges on Floor 5 of Tower D: ' + JSON.stringify(inFinal));
  const seenTexts = [];
  for (let i = 0; i < 40 && !(await A(id)).winner_revealed; i++) {
    const a = await A(id);
    seenTexts.push(await call('player_state', cbe.toks[i % cbe.toks.length]), await call('spectator_state', a.spectator_token));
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
  assert.equal((await one(`select count(*)::int n from lockdowns where arena_id = $1 and building = 'cbt_hexavarsity'`, [id])).n, 0);
  // the story of the match, the finale rounds and everything else on phones and the projector: Coimbatore words only
  seenTexts.push(await call('player_state', cbe.toks[0]), await call('spectator_state', a.spectator_token), await call('host_overview', cbe.ev.token));
  const stories = await all(`select title, body from story_events where arena_id = $1`, [id]);
  assert.ok(stories.length >= 1, 'the final lockdown was announced');
  assert.deepEqual(dirty(stories), []);
  assert.ok(stories.some((s) => /Tower D/.test(s.body)), 'the final lockdown names Tower D: ' + JSON.stringify(stories.map((s) => s.body)));
  assert.deepEqual([...new Set(seenTexts.flatMap(dirty))], [], 'no Siruseri word in any state sent during the finale');
  const used = await all(`select distinct mt.id, mt.site from mission_instances mi join mission_templates mt on mt.id = mi.template_id join teams t on t.id = mi.team_id where t.arena_id = $1`, [id]);
  assert.ok(used.length > 0 && used.every((u) => u.site !== 'siruseri'), 'no Siruseri-only challenge was used: ' + JSON.stringify(used.filter((u) => u.site === 'siruseri')));
  // Siruseri is untouched: its own places, its own story words
  assert.equal((await A(sir.id)).phase, 'play');
  const sLocs = await all(`select distinct location_id from teams where arena_id = $1 and location_id is not null`, [sir.id]);
  assert.ok(sLocs.every((l) => !l.location_id.startsWith('cbt_')));
});

test('challenges: nothing a Coimbatore squad can be given names a Siruseri place; Siruseri never gets a Coimbatore one', async () => {
  // the whole bank a Coimbatore event can draw from
  const bank = await all(`select id, kind, site, title, objective, clues, parts, hint, explanation from mission_templates where status = 'published' and coalesce(site, 'coimbatore') = 'coimbatore'`);
  assert.ok(bank.length > 700, `shared + Coimbatore bank: ${bank.length}`);
  for (const t of bank) assert.deepEqual(dirty([t.title, t.objective, t.clues, t.parts, t.hint, t.explanation]), [], t.id);
  const own = bank.filter((t) => t.site === 'coimbatore');
  assert.ok(own.length >= 60, 'the Coimbatore bank');
  for (const t of own) for (const r of ['scout', 'decoder', 'intel']) assert.ok(t.clues[r]?.body, `${t.id}: ${r} clue`);
  const kinds = new Set(bank.map((t) => t.kind));
  for (const k of ['mission', 'recovery', 'airdrop', 'battle', 'relay', 'finale_entry', 'finale_exchange', 'finale_battle', 'final_code']) assert.ok(kinds.has(k), `Coimbatore still has ${k} challenges`);
  // Siruseri-only: templates that name a Siruseri place (their answers may depend on it)
  const sOnly = await all(`select id from mission_templates where site = 'siruseri'`);
  assert.ok(sOnly.length >= 20 && sOnly.length < 80, `Siruseri-only templates: ${sOnly.length}`);
  // a new template is classified when it is saved
  await db.query(`insert into mission_templates(id, family, kind, title, category, difficulty, tags, objective, clues, parts, status)
    values ('t-site-1', 'x', 'mission', 'Lobby count', 'logic', 1, array['any'], 'Count the chairs in the Hexavarsity Lobby.', '{"scout":{"body":"a"},"decoder":{"body":"b"},"intel":{"body":"c"}}', '[{"label":"n","accept":["4"]}]', 'published'),
           ('t-site-2', 'x', 'mission', 'Name the block', 'logic', 1, array['any'], 'Which block?', '{"scout":{"body":"a"},"decoder":{"body":"b"},"intel":{"body":"c"}}', '[{"label":"n","accept":["RATANTATA"]}]', 'published'),
           ('t-site-3', 'x', 'mission', 'Plain sums', 'logic', 1, array['any'], 'Add 2 and 2 at Gate 12.', '{"scout":{"body":"a"},"decoder":{"body":"b"},"intel":{"body":"c"}}', '[{"label":"n","accept":["4"]}]', 'published')`);
  const cls = Object.fromEntries((await all(`select id, site from mission_templates where id like 't-site-%'`)).map((r) => [r.id, r.site]));
  assert.deepEqual(cls, { 't-site-1': 'siruseri', 't-site-2': 'siruseri', 't-site-3': null });
  await db.query(`delete from mission_templates where id like 't-site-%'`);

  // what the pickers hand out, per campus
  const tc = (await all(`select id from teams where arena_id = $1 order by number`, [cbe.id]))[0];
  const ts = (await all(`select id from teams where arena_id = $1 order by number`, [sir.id]))[0];
  await campus('coimbatore');
  const first = await one(`select _pick_template($1, 'mission', array['coimbatore','any']) v`, [tc.id]);
  assert.ok(first.v.startsWith('cbe-'), 'Coimbatore prefers its own bank');
  for (const kind of ['mission', 'recovery', 'airdrop', 'battle', 'relay']) {
    for (let k = 0; k < 40; k++) {
      await db.query(`update teams set mission_counter = mission_counter + 1 where id = $1`, [tc.id]);
      const tpl = await one(`select v, (select site from mission_templates where id = v) site from (select _pick_template($1, $2, array['hexavarsity','costa','phase2','any']) v) x`, [tc.id, kind]);
      if (tpl.v) assert.notEqual(tpl.site, 'siruseri', `${kind}: ${tpl.v}`);
    }
  }
  await campus('siruseri');
  for (const kind of ['mission', 'recovery', 'airdrop', 'battle']) {
    for (let k = 0; k < 40; k++) {
      await db.query(`update teams set mission_counter = mission_counter + 1 where id = $1`, [ts.id]);
      const tpl = await one(`select _pick_template($1, $2, array['coimbatore','any']) v`, [ts.id, kind]);
      if (tpl.v) assert.ok(!tpl.v.startsWith('cbe-'), 'Siruseri never gets a Coimbatore challenge');
    }
  }
  await campus('');
  // airdrops and vaults pick their crate challenge the same way
  for (const [ev, pre, not] of [[cbe, 'coimbatore', 'siruseri'], [sir, 'siruseri', 'coimbatore']]) {
    await campus(pre);
    const loc = (await one(`select id from locations where enabled and kind = 'amenity' and level = 0 order by id limit 1`)).id;
    for (let k = 0; k < 25; k++) await one(`select _spawn_airdrop($1, $2, 'common')`, [ev.id, loc]);
    const sites = await all(`select distinct coalesce(mt.site, 'shared') site from airdrops d join mission_templates mt on mt.id = d.template_id where d.arena_id = $1`, [ev.id]);
    assert.ok(!sites.some((x) => x.site === not), `${pre} airdrops: ${JSON.stringify(sites)}`);
  }
  await campus('');
});

test('texts delivered to Coimbatore players: 150 challenges on four phones, a forced Siruseri challenge and host words', async () => {
  const team = (await all(`select id from teams where arena_id = $1 order by number`, [cbe.id]))[1];
  const toks = [];
  for (const t of cbe.toks) { const st = await call('player_state', t); if (st.team.id === team.id) toks.push(t); }
  assert.equal(toks.length, 4);
  await db.query(`update arenas set phase = 'play', paused = false where id = $1`, [cbe.id]);
  const bad = new Set(); let shown = 0;
  await campus('coimbatore');
  for (let i = 0; i < 150; i++) {
    const kind = i % 10 === 9 ? 'recovery' : 'mission';
    await db.query(`update mission_instances set status = 'failed' where team_id = $1 and status = 'active'`, [team.id]);
    await db.query(`update teams set mission_counter = mission_counter + 1, state = 'idle' where id = $1`, [team.id]);
    const tpl = (await one(`select _pick_template($1, $2, (select tags from locations where id = $3)) v`, [team.id, kind, ['cbt_hx_costa', 'cbt_p2_lobby', 'cbt_rt_lobby', 'cbt_hexadine', 'cbt_gate_3'][i % 5]])).v;
    if (!tpl) continue;
    const inst = (await one(`select _start_instance($1, $2, 'cbt_fountain') v`, [team.id, tpl])).v;
    for (const t of toks) {
      const st = await call('player_state', t);
      if (st.mission) shown++;
      dirty([st.mission, st.battle, st.last_result, st.story]).forEach((s) => bad.add(`${tpl}: ${s.slice(0, 80)}`));
    }
    if (i % 15 === 0) { const cap = toks[0]; try { dirty(await call('captain_hint', cap, inst)).forEach((s) => bad.add(`hint ${tpl}: ${s}`)); } catch { /* not the captain */ } }
  }
  assert.ok(shown >= 400, `challenges were shown on the phones (${shown})`);
  assert.deepEqual([...bad], []);
  // a host can still launch any template by hand: a Siruseri one reaches the phones in Coimbatore words
  await db.query(`update mission_instances set status = 'failed' where team_id = $1 and status = 'active'`, [team.id]);
  const forced = (await one(`select id, title, objective, clues from mission_templates where site = 'siruseri' and kind = 'mission' order by id limit 1`));
  assert.ok(dirty([forced.title, forced.objective, forced.clues]).length > 0, 'the template itself names a Siruseri place');
  await one(`select _start_instance($1, $2, 'cbt_fountain') v`, [team.id, forced.id]);
  for (const t of toks) { const st = await call('player_state', t); assert.ok(st.mission, 'the mission is on the phone'); assert.deepEqual(dirty(st.mission), [], JSON.stringify(st.mission).slice(0, 300)); }
  await db.query(`update mission_instances set status = 'failed' where team_id = $1 and status = 'active'`, [team.id]);
  await campus('');
  // a transmission typed with Siruseri words is stored in Coimbatore words; at Siruseri it is stored as typed
  const said = 'Squads, Training Room 14 in Hexavarsity is closed. Meet at Gate 3 near the Ratan Tata Building, then SIPCOT.';
  await db.query(`insert into story_events(arena_id, kind, title, body) values ($1, 'transmission', 'From Chennai HQ', $2), ($3, 'transmission', 'From Chennai HQ', $2)`, [cbe.id, said, sir.id]);
  const sc = await one(`select title, body from story_events where arena_id = $1 order by at desc limit 1`, [cbe.id]);
  const ss = await one(`select title, body from story_events where arena_id = $1 order by at desc limit 1`, [sir.id]);
  assert.deepEqual(dirty(sc), []);
  assert.equal(sc.body, 'Squads, Tower D · Floor 5 in Tower D is closed. Meet at Keeranatham Gate near the TIDEL Park Block, then Saravanampatti.');
  assert.equal(sc.title, 'From Coimbatore HQ');
  assert.equal(ss.body, said); assert.equal(ss.title, 'From Chennai HQ');
  // _cw leaves other campuses and unrelated text alone
  const w = await one(`select _cw('Gate 12 and EB10 near hexavarsity', 'coimbatore') a, _cw('Hexavarsity', 'siruseri') b, _cw('Nothing to change here', 'coimbatore') c`);
  assert.equal(w.a, 'Gate 12 and EB10 near Tower D'); assert.equal(w.b, 'Hexavarsity'); assert.equal(w.c, 'Nothing to change here');
});

test('Siruseri is unchanged: its names, its finale room, its story words and its players\' texts', async () => {
  const s = await call('map_data', 'siruseri');
  for (const [id, name, , , x, y, , , , , , , , level] of SIR_LOCATIONS) {
    const l = s.locations.find((q) => q.id === id);
    assert.ok(l, id); assert.equal(l.name, name); assert.equal(l.x, x); assert.equal(l.y, y); assert.equal(l.level || 0, level);
  }
  assert.equal(s.buildings.find((b) => b.id === 'hexavarsity').name, 'Hexavarsity');
  const st = (await one(`select settings from events where id = $1`, [sir.ev.event_id])).settings;
  assert.equal(st.move_speed, undefined);
  // run the Siruseri match to its finale: Training Room 14, and the lockdown story in Siruseri words
  const id = sir.id;
  for (let ph = 1; ph <= 4; ph++) {
    await db.query(`update arenas set phase_next_at = now() - interval '1 second', last_tick_at = null where id = $1`, [id]); await tick(id);
  }
  await db.query(`update arenas set play_started_at = now() - interval '10 minutes' where id = $1`, [id]); await tick(id);
  assert.equal((await A(id)).phase, 'finale');
  const inFinal = await all(`select location_id, level from teams where arena_id = $1 and ready`, [id]);
  assert.ok(inFinal.every((t) => t.location_id === 'tr14' && t.level === 3), JSON.stringify(inFinal));
  for (let i = 0; i < 40 && !(await A(id)).winner_revealed; i++) {
    const a = await A(id);
    if (a.sync_round_id) await db.query(`update mission_instances set status = 'failed' where sync_round_id = $1 and status = 'active'`, [a.sync_round_id]);
    else await db.query(`update arenas set auto_next_at = now() - interval '1 second' where id = $1 and auto_next_at is not null`, [id]);
    await tick(id);
  }
  assert.equal((await A(id)).phase, 'results');
  assert.deepEqual(await all(`select action, args from audit_log where arena_id = $1 and actor = 'autopilot' and not ok`, [id]), []);
  const stories = (await all(`select body from story_events where arena_id = $1`, [id])).map((r) => r.body).join(' ');
  assert.match(stories, /Hexavarsity/); assert.match(stories, /Training Room 14/);
  const used = await all(`select distinct mt.site from mission_instances mi join mission_templates mt on mt.id = mi.template_id join teams t on t.id = mi.team_id where t.arena_id = $1`, [id]);
  assert.ok(!used.some((u) => u.site === 'coimbatore'));
});

test('upgrade: a database with the old 6 km layout in use, and running the migrations again', async () => {
  const main = db;
  try {
    db = new PGlite();
    await db.exec('create role anon nologin; create role authenticated nologin;');
    const v2 = FILES.find((f) => f.startsWith('1010_'));
    for (const f of FILES) if (f < v2) await db.exec(sqlOf(f));
    // a real event played on the old layout (an airdrop and a squad still point at old places) and a demo
    const old = await setup('OLD1', 2, 1);
    assert.equal((await one(`select settings from events where id = $1`, [old.ev.event_id])).settings.move_speed, 12, 'the old layout applied its own speed');
    await db.query(`update events set settings = settings || '{"loc_radius": 9}'::jsonb where id = $1`, [old.ev.event_id]);   // the host's own choice
    await campus('coimbatore');
    await one(`select _spawn_airdrop($1, 'cbt_plaza', 'common')`, [old.id]);
    await db.query(`update teams set location_id = 'cbt_gate' where arena_id = $1`, [old.id]);
    await campus('');
    const demo = await call('demo_create', 1, 3, 'quick', 'coimbatore');
    assert.ok(demo, 'demo on the old layout');
    await db.query(`update teams set location_id = 'cbt_start' where event_id in (select id from events where demo)`);
    for (const f of FILES) if (f >= v2) await db.exec(sqlOf(f));
    const check = async (label) => {
      const c = await call('map_data', 'coimbatore');
      assert.equal(c.locations.length, 82, `${label}: 82 places`); assert.equal(c.buildings.length, 10, `${label}: 10 buildings`);
      assert.ok(c.locations.every((l) => l.enabled && !['cbt_plaza', 'cbt_gate', 'cbt_d5'].includes(l.id)), `${label}: no old place is on the map`);
      assert.ok(c.edges.length > 100 && c.edges.every((e) => c.locations.some((l) => l.id === e[0]) && c.locations.some((l) => l.id === e[1])));
      assert.deepEqual((await all(`select id, campus, enabled from locations_all where id like 'cbt\\_%' and campus <> 'coimbatore' order by id`)),
        [{ id: 'cbt_gate', campus: 'coimbatore_v1', enabled: false }, { id: 'cbt_plaza', campus: 'coimbatore_v1', enabled: false }], `${label}: only the two old places still in use are kept, out of sight`);
      assert.equal((await one(`select count(*)::int n from events where id = $1`, [old.ev.event_id])).n, 1, `${label}: the real event is still there`);
      const st = (await one(`select settings from events where id = $1`, [old.ev.event_id])).settings;
      assert.equal(st.move_speed, undefined, `${label}: old speed override removed`); assert.equal(st.loot_gun_ar, undefined); assert.equal(st.loc_radius, 9, `${label}: the host's own value stays`); assert.equal(st.campus, 1);
      assert.equal((await one(`select count(*)::int n from mission_templates where site = 'coimbatore'`)).n, 68);
    };
    await check('first run');
    assert.equal((await one(`select count(*)::int n from events where demo and coalesce((settings ->> 'campus')::int, 0) = 1`)).n, 0, 'the demo on the old layout is gone');
    // a new event on the new map, with an airdrop; then every Coimbatore migration again (as the full upgrade file does)
    const neu = await setup('NEW1', 2, 1);
    await campus('coimbatore'); await one(`select _spawn_airdrop($1, 'cbt_fountain', 'common')`, [neu.id]); await campus('');
    const before1 = await call('map_data', 'coimbatore');
    for (const f of FILES) if (f >= '1000_') await db.exec(sqlOf(f));
    await check('second run');
    assert.deepEqual(await call('map_data', 'coimbatore'), before1, 'running the migrations again changes nothing');
    assert.equal((await one(`select count(*)::int n from airdrops where arena_id = $1 and location_id = 'cbt_fountain'`, [neu.id])).n, 1);
    // and the game still starts on it
    const r = await cmd(neu.ev.token, neu.id, 'start_match', { length: 'quick' });
    assert.equal(r.ok, true, JSON.stringify(r));
    const d2 = await call('demo_create', 1, 3, 'quick', 'coimbatore');
    assert.ok(d2);
    assert.equal((await one(`select count(*)::int n from pg_proc where proname = '_spawn_pickups_v1004'`)).n, 1);
  } finally { await db.close?.(); db = main; }
});
