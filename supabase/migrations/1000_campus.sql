-- 1000 · Two campuses: Operation Siruseri (Chennai, the original) and Operation Coimbatore.
-- The map tables hold both campuses (column `campus`); the names the game already uses — locations,
-- buildings, edges — become views that show only the campus of the event being played.
-- Which campus that is comes from the event setting `campus` (0 = Siruseri, 1 = Coimbatore) and is set for
-- the transaction by every entry point (_auth_player, _auth_host, _tick, spectator_state, map_data).
-- Siruseri events behave exactly as before: with no campus set, the views show Siruseri.

-- ── settings ───────────────────────────────────────────────────────────────
do $$ begin
  if to_regprocedure('_defaults_v1000()') is null then alter function _defaults() rename to _defaults_v1000; end if;
end $$;
create or replace function _defaults() returns jsonb language sql stable as $$
  select _defaults_v1000() || '{"campus": 0}'::jsonb $$;

create or replace function _cur_campus() returns text
language sql stable set search_path = public as $$
  select coalesce(nullif(current_setting('hexa.campus', true), ''), 'siruseri') $$;

create or replace function _campus_name(p_code int) returns text
language sql immutable as $$ select case p_code when 1 then 'coimbatore' else 'siruseri' end $$;

create or replace function _use_campus(p_event uuid) returns text
language plpgsql set search_path = public as $$
declare c text;
begin
  c := _campus_name(coalesce((select (settings ->> 'campus')::int from events where id = p_event), 0));
  perform set_config('hexa.campus', c, true);
  return c;
end $$;

-- ── map tables → per-campus views ─────────────────────────────────────────
do $$ begin
  if to_regclass('locations_all') is null then
    alter table locations rename to locations_all;
    alter table locations_all add column campus text not null default 'siruseri';
    alter table buildings rename to buildings_all;
    alter table buildings_all add column campus text not null default 'siruseri';
    alter table edges rename to edges_all;
    alter table edges_all add column campus text not null default 'siruseri';
  end if;
end $$;
create index if not exists locations_all_campus on locations_all(campus);
create index if not exists buildings_all_campus on buildings_all(campus);
create index if not exists edges_all_campus on edges_all(campus);

create or replace view locations as select * from locations_all where campus = _cur_campus();
create or replace view buildings as select * from buildings_all where campus = _cur_campus();
create or replace view edges as select * from edges_all where campus = _cur_campus();
alter view locations set (security_barrier = false);
revoke all on locations_all, buildings_all, edges_all, locations, buildings, edges from public;
do $$ begin execute 'revoke all on locations_all, buildings_all, edges_all, locations, buildings, edges from anon, authenticated'; exception when undefined_object then null; end $$;

-- ── the special ids of Siruseri, per campus ────────────────────────────────
create table if not exists campus_ids (campus text not null, k text not null, v text not null, primary key (campus, k));
drop function if exists _campus_id(text);
create function _campus_id(p_key text) returns text
language plpgsql stable set search_path = public as $$
declare r text;
begin
  select c.v into r from campus_ids c where c.campus = _cur_campus() and c.k = p_key;
  return coalesce(r, p_key);
end $$;

create table if not exists campus_zones (campus text primary key, radii float8[] not null);
create or replace function _zone_radii() returns float8[]
language sql stable set search_path = public as $$
  select coalesce((select radii from campus_zones where campus = _cur_campus()), array[0.9, 0.5, 0.36, 0.24, 0.14, 0.035]::float8[]) $$;

-- patch every function that names a Siruseri location or building, and the zone radii
do $$
declare f record; src text; out text; k text;
begin
  for f in select p.oid, p.oid::regprocedure as sig from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
              and p.proname not in ('_campus_id', '_zone_radii', '_buggy_bay')
              and (pg_get_functiondef(p.oid) ~ '''(tr14|gate_1|hx_lobby|hexavarsity)'''
                   or pg_get_functiondef(p.oid) like '%array[0.9, 0.5, 0.36, 0.24, 0.14, 0.035]%') loop
    src := pg_get_functiondef(f.oid); out := src;
    foreach k in array array['tr14', 'gate_1', 'hx_lobby', 'hexavarsity'] loop
      out := replace(out, '''' || k || '''', '_campus_id(''' || k || ''')');
    end loop;
    out := replace(out, 'array[0.9, 0.5, 0.36, 0.24, 0.14, 0.035]', '_zone_radii()');
    out := replace(out, ' IMMUTABLE', ' STABLE');
    if out <> src then execute out; end if;
  end loop;
end $$;

-- buggies park in Siruseri's car parks; elsewhere the buggy waits beside the squad
do $$ begin
  if to_regprocedure('_buggy_bay_v1000(integer,double precision,double precision)') is null then
    alter function _buggy_bay(integer, double precision, double precision) rename to _buggy_bay_v1000;
  end if;
end $$;
create or replace function _buggy_bay(p_number integer, p_x double precision, p_y double precision) returns double precision[]
language plpgsql stable set search_path = public as $$
declare i int := (greatest(1, p_number) - 1) % 16;
begin
  if _cur_campus() = 'siruseri' then return _buggy_bay_v1000(p_number, p_x, p_y); end if;
  return array[least(0.99, greatest(0.01, coalesce(p_x, 0.5) + 0.004 * cos(i * 0.785))), least(0.99, greatest(0.01, coalesce(p_y, 0.5) + 0.004 * sin(i * 0.785)))];
end $$;

-- Coimbatore-only challenges never appear at Siruseri
do $$
declare src text;
begin
  src := pg_get_functiondef('_pick_template(uuid,text,text[])'::regprocedure);
  if position('_cur_campus()' in src) = 0 then
    src := replace(src, 'mt.status = ''published''', 'mt.status = ''published'' and (_cur_campus() = ''coimbatore'' or not (mt.tags @> array[''coimbatore'']))');
    src := replace(src, 'order by (mt.tags && coalesce(p_tags, ''{}'')) desc', 'order by (_cur_campus() = ''coimbatore'' and mt.tags @> array[''coimbatore'']) desc, (mt.tags && coalesce(p_tags, ''{}'')) desc');
    execute src;
  end if;
end $$;

-- ── entry points set the campus for the transaction ───────────────────────
do $$ begin
  if to_regprocedure('_auth_player_v1000(text)') is null then alter function _auth_player(text) rename to _auth_player_v1000; end if;
  if to_regprocedure('_auth_host_v1000(text)') is null then alter function _auth_host(text) rename to _auth_host_v1000; end if;
  if to_regprocedure('_tick_v1000(uuid,boolean)') is null then alter function _tick(uuid, boolean) rename to _tick_v1000; end if;
  if to_regprocedure('spectator_state_v1000(text)') is null then alter function spectator_state(text) rename to spectator_state_v1000; end if;
  if to_regprocedure('map_data_v1000()') is null then alter function map_data() rename to map_data_v1000; end if;
end $$;

create or replace function _auth_player(p_token text) returns players
language plpgsql set search_path = public as $$
declare p players;
begin
  p := _auth_player_v1000(p_token);
  perform _use_campus((select event_id from teams where id = p.team_id));
  return p;
end $$;

create or replace function _auth_host(p_token text) returns uuid
language plpgsql set search_path = public as $$
declare v uuid;
begin
  v := _auth_host_v1000(p_token);
  perform _use_campus(v);
  return v;
end $$;

create or replace function _tick(p_arena uuid, p_force boolean default false) returns void
language plpgsql set search_path = public as $$
begin
  perform _use_campus((select event_id from arenas where id = p_arena));
  perform _tick_v1000(p_arena, p_force);
end $$;

create or replace function spectator_state(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform _use_campus((select event_id from arenas where spectator_token = p_token limit 1));
  return spectator_state_v1000(p_token) || jsonb_build_object('campus', _cur_campus());
end $$;

-- map_data(campus): the client asks for the map of its event's campus
create or replace function map_data(p_campus text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if p_campus in ('siruseri', 'coimbatore') then perform set_config('hexa.campus', p_campus, true); end if;
  return map_data_v1000() || jsonb_build_object('campus', _cur_campus());
end $$;

-- the phone and the host console learn the campus with their state
do $$ begin
  if to_regprocedure('_player_state_v1000(text)') is null then alter function player_state(text) rename to _player_state_v1000; end if;
  if to_regprocedure('_host_overview_v1000(text)') is null then alter function host_overview(text) rename to _host_overview_v1000; end if;
end $$;
create or replace function player_state(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  v := _player_state_v1000(p_token);
  if jsonb_typeof(v) = 'object' then v := v || jsonb_build_object('campus', _cur_campus()); end if;
  return v;
end $$;
create or replace function host_overview(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  return _host_overview_v1000(p_token) || jsonb_build_object('campus', _cur_campus());
end $$;

-- online check-in shows which operation the event is
do $$ begin
  if to_regprocedure('online_event_info_v1000(text)') is null then alter function online_event_info(text) rename to online_event_info_v1000; end if;
end $$;
create or replace function online_event_info(p_event_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  v := online_event_info_v1000(p_event_code);
  if jsonb_typeof(v) = 'object' then
    v := v || jsonb_build_object('campus', _campus_name(coalesce((select (settings ->> 'campus')::int from events where upper(code) = upper(trim(p_event_code)) limit 1), 0)));
  end if;
  return v;
end $$;

revoke all on function _auth_player_v1000(text), _auth_host_v1000(text), _tick_v1000(uuid, boolean), spectator_state_v1000(text),
  map_data_v1000(), _player_state_v1000(text), _host_overview_v1000(text), online_event_info_v1000(text), _buggy_bay_v1000(integer, double precision, double precision),
  _defaults_v1000(), _use_campus(uuid), _campus_id(text), _zone_radii(), _cur_campus(), _campus_name(int) from public;
do $$ begin execute 'revoke all on function _auth_player_v1000(text), _auth_host_v1000(text), _tick_v1000(uuid, boolean), spectator_state_v1000(text), map_data_v1000(), _player_state_v1000(text), _host_overview_v1000(text), online_event_info_v1000(text) from anon'; exception when undefined_object then null; end $$;
revoke all on function _auth_player(text), _auth_host(text), _tick(uuid, boolean), _buggy_bay(integer, double precision, double precision) from public;
do $$ begin execute 'revoke all on function _auth_player(text), _auth_host(text), _tick(uuid, boolean), _buggy_bay(integer, double precision, double precision), _campus_id(text), _use_campus(uuid) from anon'; exception when undefined_object then null; end $$;
grant execute on function player_state(text), host_overview(text), spectator_state(text), map_data(text), online_event_info(text) to anon;
revoke all on campus_ids, campus_zones from public;
