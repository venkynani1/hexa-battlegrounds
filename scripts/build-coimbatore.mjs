// Generates supabase/migrations/1010_coimbatore_campus_v2.sql from content/cbe-campus.mjs (the Siruseri layout with
// Coimbatore names) and content/missions-coimbatore.mjs. Migrations 1001–1004 (the earlier 6 km layout) stay as they
// were; 1010 runs after them — on a new database and every time the whole bundle is run again — and replaces what they set up.
// Run: node scripts/build-coimbatore.mjs
import { writeFileSync } from 'node:fs';
import { LOCATIONS, EDGES, ID_MAP, BUILDINGS, building, WORDS, SIRUSERI_RX_SQL, SIRUSERI_SQUEEZED, wordRx, FORBIDDEN, SIRUSERI_RX } from '../content/cbe-campus.mjs';
import { LOCATIONS as SIR_LOCATIONS } from '../content/map.mjs';
import { BUILDINGS as SIR_BUILDINGS } from '../content/campus.mjs';
import { buildMissionsCbe } from '../content/missions-coimbatore.mjs';

const q = (v) => (v === null || v === undefined ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
const arr = (a) => `array[${a.map(q).join(',')}]::text[]`;
const json = (o) => `${q(JSON.stringify(o))}::jsonb`;

// ── checks ──
const ids = new Set(LOCATIONS.map((l) => l[0]));
for (const [a, b] of EDGES) if (!ids.has(a) || !ids.has(b)) throw new Error(`edge ${a}-${b}`);
for (const [k, v] of Object.entries(ID_MAP)) if (!ids.has(v) && k !== 'hexavarsity') throw new Error(`id map ${v}`);
if (!BUILDINGS.some((b) => b[0] === ID_MAP.hexavarsity)) throw new Error('finale building missing');
if (LOCATIONS.length !== SIR_LOCATIONS.length || BUILDINGS.length !== SIR_BUILDINGS.length) throw new Error('Coimbatore must have exactly the places and buildings of Siruseri');
const fin = LOCATIONS.find((l) => l[0] === ID_MAP.tr14);
if (fin[13] !== 5 || fin[2] !== ID_MAP.hexavarsity || building(fin[2]).floors !== 6) throw new Error('the finale room must be on Floor 5 of Tower D (G + 5)');
for (const [, name] of [...LOCATIONS, ...BUILDINGS]) if (FORBIDDEN.test(name) || SIRUSERI_RX.test(name)) throw new Error(`"${name}" is a Siruseri name`);

const missions = buildMissionsCbe();
const seen = new Set();
for (const m of missions) {
  if (seen.has(m.id)) throw new Error(`duplicate ${m.id}`); seen.add(m.id);
  if (!m.tags.includes('coimbatore')) throw new Error(`${m.id} must be tagged coimbatore`);
  for (const r of ['scout', 'decoder', 'intel']) if (!m.clues[r]?.body) throw new Error(`${m.id}: missing ${r} clue`);
  if (SIRUSERI_RX.test(JSON.stringify(m).replace(/\\n/g, ' '))) throw new Error(`${m.id} names a Siruseri place`);
}

// settings the 6 km layout applied to Coimbatore events (1001 + 1004): removed again where an event still carries them
const OLD_SETTINGS = { move_speed: 12, foot_speed: 8, glide_speed: 12, loc_radius: 6, red_radius: 40,
  loot_vest1: 15, loot_vest2: 10, loot_vest3: 5, loot_gun_ar: 13, loot_jammer: 8, loot_gun_smg: 13, loot_helmet1: 15, loot_helmet2: 10, loot_helmet3: 5,
  loot_ammo_light: 35, loot_ammo_rifle: 35, loot_ammo_shell: 20, loot_gun_sniper: 5, loot_gun_shotgun: 10, pickup_medkit: 48, pickup_shield: 24, pickup_coins: 24 };

const chunks = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const missionInsert = (ms) => `insert into mission_templates(id, family, kind, title, category, difficulty, tags, objective, clues, parts, relay,
  attempts, time_limit, hint, explanation, points, coins, status) values
${ms.map((m) => `(${q(m.id)}, ${q(m.family)}, ${q(m.kind)}, ${q(m.title)}, ${q(m.category)}, ${m.difficulty}, ${arr(m.tags)}, ${q(m.objective)}, ${json(m.clues)}, ${json(m.parts)}, ${m.relay}, ${m.attempts}, ${m.time_limit}, ${q(m.hint)}, ${q(m.explanation)}, ${m.points ?? 'null'}, ${m.coins}, ${q(m.status)})`).join(',\n')}
on conflict (id) do update set family = excluded.family, kind = excluded.kind, title = excluded.title, category = excluded.category,
  difficulty = excluded.difficulty, tags = excluded.tags, objective = excluded.objective, clues = excluded.clues, parts = excluded.parts,
  relay = excluded.relay, attempts = excluded.attempts, time_limit = excluded.time_limit, hint = excluded.hint,
  explanation = excluded.explanation, points = excluded.points, coins = excluded.coins, status = excluded.status, updated_at = now();
`;
const NEW_IDS = LOCATIONS.map((l) => q(l[0])).join(', ');

// ── the rules part (hand-written SQL; String.raw keeps the backslashes of the patterns) ──
const RULES = String.raw`
-- ── 4 · same rules as Siruseri: no extra crates, the buggy waits in the car park ─────────────────────
do $$ begin
  if to_regprocedure('_spawn_pickups_v1004(uuid)') is not null then
    execute 'create or replace function _spawn_pickups(p_arena uuid) returns int language plpgsql as $f$ begin return _spawn_pickups_v1004(p_arena); end $f$';
  end if;
end $$;
create or replace function _buggy_bay(p_number integer, p_x double precision, p_y double precision) returns double precision[]
language plpgsql stable set search_path = public as $$
begin
  return _buggy_bay_v1000(p_number, p_x, p_y);   -- the car parks are in the same spots on both maps
end $$;

-- ── 5 · Siruseri words never reach a Coimbatore player ───────────────────────────────────────────────
-- (a) the pattern "this text names a Siruseri place" and the word table
create or replace function _cw_rx() returns text language sql immutable as $$ select __RX__::text $$;
create or replace function _cw_squeezed() returns text[] language sql immutable as $$ select __SQUEEZED__ $$;
create table if not exists campus_words (campus text not null, w_from text not null, w_to text not null, rx text not null, ord int not null, primary key (campus, w_from));
revoke all on campus_words from public;
delete from campus_words where campus = 'coimbatore';
__WORDS__

-- every string inside a json value, joined (for pattern checks)
create or replace function _jtext(j jsonb) returns text language sql immutable as $$
  select coalesce(string_agg(x #>> '{}', ' '), '') from jsonb_path_query(coalesce(j, 'null'::jsonb), 'strict $.**') x where jsonb_typeof(x) = 'string' $$;

-- _cw(text): the text as a Coimbatore player may see it (other campuses: unchanged)
create or replace function _cw(p text, p_campus text default null) returns text
language plpgsql stable set search_path = public as $$
declare c text := coalesce(p_campus, _cur_campus()); w record; o text := p; pass int;
begin
  if p is null or c <> 'coimbatore' or p !~* _cw_rx() then return p; end if;
  for pass in 1 .. 2 loop                       -- 1: as written · 2: any other capitals
    for w in select cw.rx, cw.w_to from campus_words cw where cw.campus = c order by cw.ord loop
      o := regexp_replace(o, w.rx, w.w_to, case pass when 1 then 'g' else 'gi' end);
    end loop;
    exit when o !~* _cw_rx();
  end loop;
  return o;
end $$;
create or replace function _cw_json(j jsonb, p_campus text default null) returns jsonb
language plpgsql stable set search_path = public as $$
begin
  return case jsonb_typeof(j)
    when 'string' then to_jsonb(_cw(j #>> '{}', p_campus))
    when 'array' then (select coalesce(jsonb_agg(_cw_json(e, p_campus) order by n), '[]'::jsonb) from jsonb_array_elements(j) with ordinality x(e, n))
    when 'object' then (select coalesce(jsonb_object_agg(k, _cw_json(v, p_campus)), '{}'::jsonb) from jsonb_each(j) x(k, v))
    else j end;
end $$;

-- (b) challenges: a template that names a Siruseri place (or whose answer is one) belongs to Siruseri only;
--     templates tagged coimbatore belong to Coimbatore only; everything else is shared. Kept up to date by a trigger.
alter table mission_templates add column if not exists site text;
create or replace function _tpl_site() returns trigger language plpgsql set search_path = public as $$
declare txt text; ans text;
begin
  txt := concat_ws(' ', new.title, new.objective, _jtext(new.clues), _jtext(new.parts), new.hint, new.explanation);
  ans := upper(regexp_replace(_jtext(new.parts), '[^A-Za-z0-9 ]', '', 'g'));
  new.site := case when new.tags @> array['coimbatore'] then 'coimbatore'
                   when txt ~* _cw_rx() or string_to_array(ans, ' ') && _cw_squeezed() then 'siruseri' end;
  return new;
end $$;
drop trigger if exists tpl_site on mission_templates;
create trigger tpl_site before insert or update on mission_templates for each row execute function _tpl_site();
update mission_templates set id = id;
create index if not exists mission_templates_site_idx on mission_templates(kind, status, site);

-- every place that picks a challenge by itself takes only the event's own and the shared ones
do $$
declare f record; src text; o text;
begin
  for f in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
            and pg_get_functiondef(p.oid) like '%mission_templates%' and pg_get_functiondef(p.oid) like '%status = ''published''%'
            and pg_get_functiondef(p.oid) not like '%site, _cur_campus())%' loop
    src := pg_get_functiondef(f.oid);
    o := regexp_replace(src, '((?:mt\.)?)status = ''published''', '\1status = ''published'' and coalesce(\1site, _cur_campus()) = _cur_campus()', 'g');
    o := replace(o, ' IMMUTABLE', ' STABLE');
    if o <> src then execute o; end if;
  end loop;
end $$;

-- (c) stories (Squad 00's lines, the final lockdown, host transmissions) are stored in the event's own words
create or replace function _story_words() returns trigger language plpgsql set search_path = public as $$
declare c text;
begin
  select _campus_name(coalesce((e.settings ->> 'campus')::int, 0)) into c from arenas a join events e on e.id = a.event_id where a.id = new.arena_id;
  if c = 'coimbatore' then new.title := _cw(new.title, c); new.body := _cw(new.body, c); end if;
  return new;
end $$;
drop trigger if exists story_words on story_events;
create trigger story_words before insert or update on story_events for each row execute function _story_words();
update story_events s set title = _cw(s.title, 'coimbatore'), body = _cw(s.body, 'coimbatore')
  from arenas a join events e on e.id = a.event_id
 where a.id = s.arena_id and coalesce((e.settings ->> 'campus')::int, 0) = 1 and concat_ws(' ', s.title, s.body) ~* _cw_rx();

-- (d) safety net on what phones and the projector receive: challenge, duel, result, round and story texts
create or replace function _cw_state(v jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare k text;
begin
  if _cur_campus() <> 'coimbatore' or jsonb_typeof(v) <> 'object' then return v; end if;
  foreach k in array array['mission', 'battle', 'last_result', 'sync', 'story', 'results'] loop
    if jsonb_typeof(v -> k) in ('object', 'array') and regexp_replace((v -> k)::text, '\\[nrt"]', ' ', 'g') ~* _cw_rx() then
      v := jsonb_set(v, array[k], _cw_json(v -> k));
    end if;
  end loop;
  return v;
end $$;
do $$ begin
  if to_regprocedure('_player_state_v1010(text)') is null then alter function player_state(text) rename to _player_state_v1010; end if;
  if to_regprocedure('spectator_state_v1010(text)') is null then alter function spectator_state(text) rename to spectator_state_v1010; end if;
  if to_regprocedure('captain_hint_v1010(text,uuid)') is null then alter function captain_hint(text, uuid) rename to captain_hint_v1010; end if;
end $$;
create or replace function player_state(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  return _cw_state(_player_state_v1010(p_token));
end $$;
create or replace function spectator_state(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  return _cw_state(spectator_state_v1010(p_token));
end $$;
create or replace function captain_hint(p_token text, p_instance uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  v := captain_hint_v1010(p_token, p_instance);
  return case when _cur_campus() = 'coimbatore' then _cw_json(v) else v end;
end $$;

revoke all on function _player_state_v1010(text), spectator_state_v1010(text), captain_hint_v1010(text, uuid), _cw(text, text), _cw_json(jsonb, text), _cw_state(jsonb),
  _cw_rx(), _cw_squeezed(), _jtext(jsonb), _tpl_site(), _story_words(), _keep_used_places(), _buggy_bay(integer, double precision, double precision), _spawn_pickups(uuid) from public;
do $$ begin execute 'revoke all on function _player_state_v1010(text), spectator_state_v1010(text), captain_hint_v1010(text, uuid), _cw(text, text), _cw_json(jsonb, text), _cw_state(jsonb), _buggy_bay(integer, double precision, double precision), _spawn_pickups(uuid) from anon'; exception when undefined_object then null; end $$;
revoke all on function player_state(text), spectator_state(text), captain_hint(text, uuid) from public;
grant execute on function player_state(text), spectator_state(text), captain_hint(text, uuid) to anon;
`;

const wordRows = chunks(WORDS.map(([from, to], i) => `('coimbatore', ${q(from)}, ${q(to)}, ${q(`(?<![[:alnum:]])${wordRx(from)}(?![[:alnum:]])`)}, ${i + 1})`), 40)
  .map((rows) => `insert into campus_words(campus, w_from, w_to, rx, ord) values\n${rows.join(',\n')};`).join('\n');
const rules = RULES.replace('__RX__', () => q(SIRUSERI_RX_SQL)).replace('__SQUEEZED__', () => arr(SIRUSERI_SQUEEZED)).replace('__WORDS__', () => wordRows);

const sql = `-- GENERATED by scripts/build-coimbatore.mjs from content/cbe-campus.mjs and content/missions-coimbatore.mjs — do not edit.
-- 1010 · Operation Coimbatore v2: the SAME map as Operation Siruseri with Coimbatore names
-- (${BUILDINGS.length} buildings, ${LOCATIONS.length} places, ${EDGES.length} links — exactly Siruseri's, ids prefixed cbt_), the finale on Floor 5 of Tower D,
-- Siruseri's speeds, ranges and loot, and no Siruseri or Chennai name in anything a Coimbatore player reads.
-- Replaces the 6 km layout of 1001–1004. Safe to run again, also after 1001–1004 have been run again.

-- ── 1 · the map ──────────────────────────────────────────────────────────────────────────────────────
-- running 1001 again must not fail on (or remove) a place that a played event's airdrops still point at
create or replace function _keep_used_places() returns trigger language plpgsql set search_path = public as $$
begin
  if old.campus = 'coimbatore' and exists (select 1 from airdrops d where d.location_id = old.id) then return null; end if;
  return old;
end $$;
drop trigger if exists keep_used_places on locations_all;
create trigger keep_used_places before delete on locations_all for each row execute function _keep_used_places();

-- demo matches are throwaway: the ones on the old layout go (real events are never deleted)
delete from events e where coalesce((e.settings ->> 'campus')::int, 0) = 1 and e.demo and (
  exists (select 1 from teams t where t.event_id = e.id and t.location_id is not null and t.location_id not in (${NEW_IDS}))
  or exists (select 1 from arenas a join airdrops d on d.arena_id = a.id where a.event_id = e.id and d.location_id not in (${NEW_IDS})));

delete from edges_all where campus in ('coimbatore', 'coimbatore_v1');
-- places of the old layout: removed where nothing points at them, otherwise parked out of sight (campus coimbatore_v1, disabled)
delete from locations_all l where l.campus in ('coimbatore', 'coimbatore_v1') and l.id not in (${NEW_IDS})
  and not exists (select 1 from airdrops d where d.location_id = l.id)
  and not exists (select 1 from teams t where l.id in (t.location_id, t.travel_to, t.travel_from))
  and not exists (select 1 from mission_instances mi where mi.location_id = l.id)
  and not exists (select 1 from battles b where b.location_id = l.id);
update locations_all set enabled = false, campus = 'coimbatore_v1' where campus = 'coimbatore' and id not in (${NEW_IDS});
delete from buildings_all where campus = 'coimbatore' and id not in (${BUILDINGS.map((b) => q(b[0])).join(', ')});
delete from campus_zones where campus = 'coimbatore';

insert into buildings_all(id, name, x0, y0, x1, y1, floors, stair_x, stair_y, door_x, door_y, style, campus) values
${BUILDINGS.map(([id]) => { const b = building(id); return `(${q(id)}, ${q(b.name)}, ${b.x0}, ${b.y0}, ${b.x1}, ${b.y1}, ${b.floors}, ${b.stairs[0]}, ${b.stairs[1]}, ${b.door[0]}, ${b.door[1]}, ${q(b.style)}, 'coimbatore')`; }).join(',\n')}
on conflict (id) do update set name = excluded.name, x0 = excluded.x0, y0 = excluded.y0, x1 = excluded.x1, y1 = excluded.y1, floors = excluded.floors,
  stair_x = excluded.stair_x, stair_y = excluded.stair_y, door_x = excluded.door_x, door_y = excluded.door_y, style = excluded.style, campus = 'coimbatore';
${chunks(LOCATIONS, 28).map((ls) => `insert into locations_all(id, name, building, floor, x, y, kind, collapse_stage, risk, reward, tags, drop_zone, loot, level, enabled, campus) values
${ls.map(([id, name, b, floor, x, y, kind, col, risk, reward, tags, drop, loot, level]) =>
  `(${q(id)}, ${q(name)}, ${q(b)}, ${q(floor)}, ${x}, ${y}, ${q(kind)}, ${col}, ${risk}, ${q(reward)}, ${arr(tags)}, ${drop}, ${arr(loot)}, ${level}, true, 'coimbatore')`).join(',\n')}
on conflict (id) do update set name = excluded.name, building = excluded.building, floor = excluded.floor, x = excluded.x, y = excluded.y, kind = excluded.kind,
  collapse_stage = excluded.collapse_stage, risk = excluded.risk, reward = excluded.reward, tags = excluded.tags, drop_zone = excluded.drop_zone,
  loot = excluded.loot, level = excluded.level, enabled = true, campus = 'coimbatore';`).join('\n')}
insert into edges_all(a, b, seconds, campus) values
${EDGES.map(([a, b, s]) => `(${q(a)}, ${q(b)}, ${s}, 'coimbatore')`).join(',\n')}
on conflict do nothing;

-- ── 2 · the special places of the rules (see _campus_id in 1000): finale room = Tower D · Floor 5 ─────
delete from campus_ids where campus = 'coimbatore';
insert into campus_ids(campus, k, v) values
${Object.entries(ID_MAP).map(([k, v]) => `('coimbatore', ${q(k)}, ${q(v)})`).join(',\n')};

-- ── 3 · Siruseri's speeds, ranges and loot: no Coimbatore overrides any more ─────────────────────────
create table if not exists campus_settings (campus text primary key, settings jsonb not null);
insert into campus_settings(campus, settings) values ('coimbatore', '{}'::jsonb)
on conflict (campus) do update set settings = '{}'::jsonb;
-- Coimbatore events that still carry the old overrides fall back to the defaults (values a host chose differently stay)
update events e set settings = (select coalesce(jsonb_object_agg(s.k, s.v), '{}'::jsonb) from jsonb_each(e.settings) s(k, v)
                                 where not (${json(OLD_SETTINGS)} -> s.k is not distinct from s.v))
 where coalesce((e.settings ->> 'campus')::int, 0) = 1
   and exists (select 1 from jsonb_each(e.settings) s(k, v) where ${json(OLD_SETTINGS)} -> s.k = s.v);
${rules}
-- ── 6 · the Coimbatore challenge bank (${missions.length} challenges, places of the new map) ─────────────────────────────
${chunks(missions, 10).map((ms) => missionInsert(ms)).join('\n')}`;
writeFileSync(new URL('../supabase/migrations/1010_coimbatore_campus_v2.sql', import.meta.url), sql);
console.log(`Wrote 1010_coimbatore_campus_v2.sql — ${BUILDINGS.length} buildings, ${LOCATIONS.length} places, ${EDGES.length} links, ${WORDS.length} words, ${missions.length} challenges`);
