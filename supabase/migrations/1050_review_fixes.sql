/* 1050 · Fixes from the pre-event review (gameplay, network). Idempotent; every patch checks it has applied. */
/*   • Unlocking results pauses the autopilot, so "unlock → correct a score → lock again" is not undone a second later. */
/*   • Tapping the place a squad is already running to again rebuilds its route from where it is (no snap back). */
/*   • captain_move answers with the route's real arrival time (routes round buildings take longer). */
/*   • Getting out of the buggy keeps the steering clock (no rubber-band on the first step on foot). */
/*   • Steering tolerates more network jitter; the door rule fits narrow buildings. */
/*   • A shot at the edge of the range or at a moving squad is judged with a little slack (the phone predicts movement). */

/* ── unlock pauses the autopilot until the host locks again ─────────────────── */
do $$
declare src text; out text;
begin
  src := pg_get_functiondef('_host_exec(uuid, uuid, text, jsonb, text)'::regprocedure);
  if position('1050 unlock' in src) > 0 then return; end if;
  out := _patch_src(src, '  elsif p_cmd = ''unlock_results'' then',
'  elsif p_cmd = ''unlock_results'' then
    /* 1050 unlock: the host is correcting scores; the autopilot waits for their lock instead of locking again at once */
    update arenas set autopilot = false, auto_next_at = null, overlay = overlay - ''auto'' where id = p_arena;');
  if out = src then raise exception '1050: could not patch _host_exec (unlock)'; end if;
  execute out;
end $$;

/* ── a second tap on the same destination rebuilds the route from where the squad is ── */
do $$
declare src text; out text;
begin
  src := pg_get_functiondef('_teams_route()'::regprocedure);
  if position('1050 retap' in src) > 0 then return; end if;
  out := _patch_src(src, 'or old.travel_to is distinct from new.travel_to) then',
    'or old.travel_to is distinct from new.travel_to /* 1050 retap */ or old.travel_fx is distinct from new.travel_fx or old.travel_fy is distinct from new.travel_fy) then');
  if out = src then raise exception '1050: could not patch _teams_route'; end if;
  execute out;
end $$;

/* ── captain_move reports the stored (route) arrival ────────────────────────── */
do $$ begin
  if to_regprocedure('_captain_move_v1050(text,text)') is null then alter function captain_move(text, text) rename to _captain_move_v1050; end if;
end $$;
create or replace function captain_move(p_token text, p_location text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb; t teams;
begin
  v := _captain_move_v1050(p_token, p_location);
  select tm.* into t from teams tm join players p on p.team_id = tm.id where p.id = (_auth_player(p_token)).id;
  if jsonb_typeof(v) = 'object' and t.state = 'traveling' and t.travel_arrive_at is not null then
    v := v || jsonb_build_object('arrive_at', t.travel_arrive_at,
      'seconds', round(extract(epoch from t.travel_arrive_at - now())::numeric, 1));
  end if;
  return v;
end $$;
revoke all on function _captain_move_v1050(text, text) from public;
do $$ begin execute 'revoke all on function _captain_move_v1050(text, text) from anon, authenticated'; exception when undefined_object then null; end $$;
revoke all on function captain_move(text, text) from public;
grant execute on function captain_move(text, text) to anon;

/* ── getting out of the buggy: the buggy stays where the captain is, the steering clock is not reset ── */
do $$
declare src text; out text;
begin
  src := pg_get_functiondef('captain_vehicle(text, boolean)'::regprocedure);
  if position('1050 out' in src) > 0 then return; end if;
  out := _patch_src(src, 'update teams set vehicle = ''parked'', buggy_x = cur[1], buggy_y = cur[2], vel_x = 0, vel_y = 0, pos_at = now() where id = t.id;',
    'update teams set vehicle = ''parked'', buggy_x = cur[1], buggy_y = cur[2], vel_x = 0, vel_y = 0 /* 1050 out */ where id = t.id;');
  if out = src then raise exception '1050: could not patch captain_vehicle'; end if;
  execute out;
end $$;

/* ── steering: more slack for network jitter; the door window never wider than the building's own doorway ── */
do $$
declare f regprocedure; src text; out text;
begin
  foreach f in array array[to_regprocedure('_captain_steer_v6(text, double precision, double precision, double precision, double precision)'),
                           to_regprocedure('captain_steer(text, double precision, double precision, double precision, double precision)')] loop
    if f is null then continue; end if;
    src := pg_get_functiondef(f); out := src;
    out := _patch_src(out, 'maxd := v_spd * dt * 1.25 + 0.003;', 'maxd := v_spd * dt * 1.25 + 0.006;');
    out := _patch_src(out, 'abs(nx - b.door_x) < 0.03 and abs(cur[1] - b.door_x) < 0.03',
                        'abs(nx - b.door_x) < least(0.03, (b.x1 - b.x0) * 0.3) and abs(cur[1] - b.door_x) < least(0.03, (b.x1 - b.x0) * 0.3)');
    if out <> src then execute out; end if;
  end loop;
end $$;

/* ── firing: 10 % range slack (the shooter's phone draws positions a moment ahead of the last steer) ── */
do $$
declare src text; out text; f regprocedure;
begin
  foreach f in array array[to_regprocedure('_squad_fire_v15(text, uuid)'), to_regprocedure('squad_fire(text, uuid)')] loop
    if f is null then continue; end if;
    src := pg_get_functiondef(f);
    if position('1050 range' in src) > 0 then continue; end if;
    out := _patch_src(src, 'if dist > (w ->> ''range'')::float8 then raise exception ''OUT_OF_RANGE''; end if;',
                        'if dist > (w ->> ''range'')::float8 * 1.1 /* 1050 range */ then raise exception ''OUT_OF_RANGE''; end if;');
    if out <> src then execute out; end if;
  end loop;
end $$;

/* ═══ level design ═══════════════════════════════════════════════════════════ */
/* the finale building also opens to the north (the plaza and the Central Steps lead straight to it) */
alter table buildings_all add column if not exists door_n boolean not null default false;
update buildings_all set door_n = true where id in ('hexavarsity', 'cbt_hexavarsity') and not door_n;
/* the per-campus view picks the new column up (a view keeps the columns it was created with) */
create or replace view buildings as select * from buildings_all where campus = _cur_campus();
revoke all on buildings from public;
do $$ begin execute 'revoke all on buildings from anon, authenticated'; exception when undefined_object then null; end $$;
do $$ begin
  if to_regprocedure('_map_data_v1050(text)') is null then alter function map_data(text) rename to _map_data_v1050; end if;
end $$;
create or replace function map_data(p_campus text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  v := _map_data_v1050(p_campus);
  if jsonb_typeof(v -> 'buildings') = 'array' then
    v := jsonb_set(v, '{buildings}', (select coalesce(jsonb_agg(case when b.door_n then e || jsonb_build_object('door_n', true) else e end order by o), '[]'::jsonb)
      from jsonb_array_elements(v -> 'buildings') with ordinality x(e, o) left join buildings_all b on b.id = e ->> 'id'));
  end if;
  return v;
end $$;
revoke all on function _map_data_v1050(text) from public;
do $$ begin execute 'revoke all on function _map_data_v1050(text) from anon, authenticated'; exception when undefined_object then null; end $$;
revoke all on function map_data(text) from public;
grant execute on function map_data(text) to anon;

/* routes use whichever door is nearer; a parked buggy waits clear of the entrance bollards (0.017 instead of 0.011) */
alter table nav_rects add column if not exists door_n boolean not null default false;
do $$
declare src text; out text;
begin
  src := pg_get_functiondef('_nav_path(text, double precision, double precision, double precision, double precision)'::regprocedure);
  if position('1050 doors' in src) > 0 then return; end if;
  out := _patch_src(src, '  if sb.id is not null then ax := sb.door_x; ay := sb.y1 + 0.011; pre := pre || array[sb.door_x, sb.y1 - 0.008, ax, ay]; end if;
  if eb.id is not null then qx := eb.door_x; qy := eb.y1 + 0.011; post := array[qx, qy, eb.door_x, eb.y1 - 0.008] || post; end if;',
'  /* 1050 doors: leave / enter by the door nearer the other end (the finale building also has a north door) */
  if sb.id is not null then
    if sb.door_n and abs(ex - sb.door_x) + abs(ey - (sb.y0 - 0.017)) < abs(ex - sb.door_x) + abs(ey - (sb.y1 + 0.017)) then
      ax := sb.door_x; ay := sb.y0 - 0.017; pre := pre || array[sb.door_x, sb.y0 + 0.008, ax, ay];
    else ax := sb.door_x; ay := sb.y1 + 0.017; pre := pre || array[sb.door_x, sb.y1 - 0.008, ax, ay]; end if;
  end if;
  if eb.id is not null then
    if eb.door_n and abs(ax - eb.door_x) + abs(ay - (eb.y0 - 0.017)) < abs(ax - eb.door_x) + abs(ay - (eb.y1 + 0.017)) then
      qx := eb.door_x; qy := eb.y0 - 0.017; post := array[qx, qy, eb.door_x, eb.y0 + 0.008] || post;
    else qx := eb.door_x; qy := eb.y1 + 0.017; post := array[qx, qy, eb.door_x, eb.y1 - 0.008] || post; end if;
  end if;');
  if out = src then raise exception '1050: could not patch _nav_path'; end if;
  execute out;
end $$;
do $$
declare src text; out text;
begin
  src := pg_get_functiondef('_teams_route()'::regprocedure);
  if position('b.y1 + 0.017' in src) > 0 then return; end if;
  out := _patch_src(src, 'new.buggy_y := b.y1 + 0.011;', 'new.buggy_y := b.y1 + 0.017;');
  if out = src then raise exception '1050: could not patch _teams_route (park)'; end if;
  execute out;
end $$;

/* steering on foot: the north door counts as a door too */
do $$
declare f regprocedure; src text; out text;
begin
  foreach f in array array[to_regprocedure('_captain_steer_v6(text, double precision, double precision, double precision, double precision)')] loop
    if f is null then continue; end if;
    src := pg_get_functiondef(f);
    if position('1050 north' in src) > 0 then continue; end if;
    out := _patch_src(src, 'least(ny, cur[2]) > b.y1 - 0.035)', '(least(ny, cur[2]) > b.y1 - 0.035 or (b.door_n /* 1050 north */ and greatest(ny, cur[2]) < b.y0 + 0.035)))');
    if out = src then raise exception '1050: could not patch the door rule'; end if;
    execute out;
  end loop;
end $$;

/* Data Center Parking: one row of cars, so a buggy fits down the aisle; the nav graph is rebuilt */
do $$
declare src text; out text;
begin
  src := pg_get_functiondef('_nav_build(text)'::regprocedure);
  if position('1050 dc' in src) > 0 then return; end if;
  out := _patch_src(src, 'from (values (0.34), (0.66)) r(f);', 'from (values (0.68)) r(f); /* 1050 dc: one row */');
  out := _patch_src(out, 'insert into nav_rects(campus, id, kind, x0, y0, x1, y1, door_x, door_y)
  select p_campus, b.id, ''building'', b.x0, b.y0, b.x1, b.y1, b.door_x, b.door_y from buildings_all b where b.campus = p_campus;',
  'insert into nav_rects(campus, id, kind, x0, y0, x1, y1, door_x, door_y, door_n)
  select p_campus, b.id, ''building'', b.x0, b.y0, b.x1, b.y1, b.door_x, b.door_y, b.door_n from buildings_all b where b.campus = p_campus;');
  if out = src or position('door_n from buildings_all' in out) = 0 then raise exception '1050: could not patch _nav_build'; end if;
  execute out;
end $$;

/* buggies: a third strip of bays in the north (on the cross road between the food court and the RTB block) */
create or replace function _buggy_bay(p_number integer, p_x double precision, p_y double precision) returns double precision[]
language plpgsql stable set search_path = public as $$
declare i int := (greatest(1, p_number) - 1) % 16; l record;
begin
  select * into l from (values (0.12, 0.83, 0.42, 0.95), (0.58, 0.83, 0.88, 0.95), (0.33, 0.300, 0.61, 0.340)) v(x0, y0, x1, y1)
   order by ((x0 + x1) / 2 - coalesce(p_x, 0.5)) ^ 2 + ((y0 + y1) / 2 - coalesce(p_y, 0.9)) ^ 2 limit 1;
  return array[l.x0 + (l.x1 - l.x0) * (0.08 + 0.84 * (i % 8) / 7.0), l.y0 + (l.y1 - l.y0) * (case when i < 8 then 0.44 else 0.56 end)];
end $$;
revoke all on function _buggy_bay(integer, double precision, double precision) from public;

/* loot never inside a prop: a crate that falls inside the fountain, pond, solar farm or a row of cars is moved out */
create or replace function _pickup_clear() returns trigger language plpgsql set search_path = public as $$
declare r nav_rects; c text;
begin
  if coalesce(new.level, 0) <> 0 then return new; end if;
  c := _cur_campus();
  select * into r from nav_rects where campus = c and kind = 'block' and new.x > x0 and new.x < x1 and new.y > y0 and new.y < y1 limit 1;
  if r.id is not null then
    if least(new.x - r.x0, r.x1 - new.x) < least(new.y - r.y0, r.y1 - new.y) then
      new.x := case when new.x - r.x0 < r.x1 - new.x then r.x0 - 0.004 else r.x1 + 0.004 end;
    else
      new.y := case when new.y - r.y0 < r.y1 - new.y then r.y0 - 0.004 else r.y1 + 0.004 end;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists pickups_clear on pickups;
create trigger pickups_clear before insert on pickups for each row execute function _pickup_clear();
revoke all on function _pickup_clear() from public;

/* landing in the fountain, the pond, the solar farm or on a row of cars puts the squad down beside it */
do $$
declare src text; out text;
begin
  src := pg_get_functiondef('_land(uuid)'::regprocedure);
  if position('1050 land' in src) > 0 then return; end if;
  out := _patch_src(src, '  if b.id is not null then x := b.door_x; y := b.door_y; end if;',
'  if b.id is not null then x := b.door_x; y := b.door_y; end if;
  /* 1050 land: never inside an open-ground obstacle */
  declare r nav_rects; begin
    select * into r from nav_rects where campus = _cur_campus() and kind = ''block'' and x > x0 and x < x1 and y > y0 and y < y1 limit 1;
    if r.id is not null then
      if least(x - r.x0, r.x1 - x) < least(y - r.y0, r.y1 - y) then x := case when x - r.x0 < r.x1 - x then r.x0 - 0.006 else r.x1 + 0.006 end;
      else y := case when y - r.y0 < r.y1 - y then r.y0 - 0.006 else r.y1 + 0.006 end; end if;
    end if;
  end;');
  if out = src then raise exception '1050: could not patch _land'; end if;
  execute out;
end $$;

/* ═══ game design ════════════════════════════════════════════════════════════ */
/* weapons: no gun is strictly better or worse (sniper a burst gun, shotgun the close-range king, SMG worth carrying) */
create or replace function _gun(p_id text) returns jsonb
language sql immutable as $$
  select case p_id
    when 'smg' then '{"id":"smg","name":"SMG","dmg":3,"range":0.04,"rate":350,"mag":30,"reload":2000,"ammo":"ammo_light"}'::jsonb
    when 'shotgun' then '{"id":"shotgun","name":"Shotgun","dmg":14,"range":0.028,"rate":950,"mag":2,"reload":1800,"ammo":"ammo_shell"}'::jsonb
    when 'ar' then '{"id":"ar","name":"Assault Rifle","dmg":4,"range":0.075,"rate":420,"mag":30,"reload":2300,"ammo":"ammo_rifle"}'::jsonb
    when 'sniper' then '{"id":"sniper","name":"Sniper","dmg":16,"range":0.11,"rate":2400,"mag":5,"reload":2600,"ammo":"ammo_rifle"}'::jsonb
    else '{"id":"pistol","name":"Pistol","dmg":3,"range":0.055,"rate":650,"mag":12,"reload":1600,"ammo":null}'::jsonb end
$$;
do $$
declare src text; out text;
begin
  src := pg_get_functiondef('_gun_starter_ammo()'::regprocedure);
  if position('when ''smg'' then 60' in src) = 0 then
    out := _patch_src(src, 'case new.item_id when ''shotgun'' then 10 when ''sniper'' then 10 else 30 end', 'case new.item_id when ''shotgun'' then 10 when ''sniper'' then 10 when ''smg'' then 60 else 30 end');
    if out = src then raise exception '1050: could not patch the starter ammo'; end if;
    execute out;
  end if;
end $$;

/* gunfights: sniper crits less; several squad members firing in the same second hit less each; a squad that is */
/* busy with a challenge takes half damage (puzzles are the heart of the game; a firefight must not wipe them out) */
do $$
declare src text; out text;
begin
  src := pg_get_functiondef('_squad_fire_v15(text, uuid)'::regprocedure);
  if position('1050 dmg' in src) > 0 then return; end if;
  out := _patch_src(src, 'then 0.3 else 0.12 end', 'then 0.2 else 0.12 end');
  out := _patch_src(out, '    v_dmg := (w ->> ''dmg'')::int * case when v_crit then 2 else 1 end;',
'    v_dmg := (w ->> ''dmg'')::int * case when v_crit then 2 else 1 end;
    /* 1050 dmg */
    v_dmg := greatest(1, round(v_dmg
      * (case (select count(*) from players q where q.team_id = t.id and q.id <> p.id and q.shot_at > now() - interval ''1 second'')
           when 0 then 1 when 1 then 0.75 when 2 then 0.6 else 0.5 end)
      * (case when exists (select 1 from mission_instances mi where mi.team_id = d.id and mi.status = ''active'' and mi.kind in (''mission'', ''relay''))
           then 0.5 else 1 end))::int);');
  if position('1050 dmg' in out) = 0 or position('then 0.2 else 0.12' in out) = 0 then raise exception '1050: could not patch squad_fire damage'; end if;
  execute out;
end $$;

/* a knockout is worth less than a solved challenge plus change (was 100) */
do $$ begin
  if to_regprocedure('_defaults_v1050()') is null then alter function _defaults() rename to _defaults_v1050; end if;
end $$;
create or replace function _defaults() returns jsonb language sql stable as $$
  select _defaults_v1050() || '{"kill_points": 60}'::jsonb $$;
revoke all on function _defaults_v1050(), _defaults() from public;

/* the 60-minute event: a little slack before the hour, and the zone moves steadily (no 9-minute lull then a rush) */
do $$ begin
  if to_regprocedure('_auto_preset_v1050(text)') is null then alter function _auto_preset(text) rename to _auto_preset_v1050; end if;
end $$;
create or replace function _auto_preset(p_length text) returns jsonb language sql immutable as $$
  select case when p_length = '60' then _auto_preset_v1050(p_length) || '{"finale_minute": 36, "zone_auto": 1, "zone_schedule": "12,17,24,31"}'::jsonb
              else _auto_preset_v1050(p_length) end $$;
revoke all on function _auto_preset_v1050(text), _auto_preset(text) from public;

/* Coimbatore squads get the same easy-first difficulty curve as Siruseri (the Coimbatore bank is only a final preference) */
do $$
declare src text; out text;
begin
  src := pg_get_functiondef('_pick_template(uuid, text, text[])'::regprocedure);
  if position('1050 pick' in src) > 0 then return; end if;
  out := _patch_src(src, 'order by (_cur_campus() = ''coimbatore'' and mt.tags @> array[''coimbatore'']) desc, ', 'order by ');
  out := _patch_src(out, 'md5(v_seed::text', '(_cur_campus() = ''coimbatore'' and mt.tags @> array[''coimbatore'']) desc /* 1050 pick */, md5(v_seed::text');
  if position('1050 pick' in out) = 0 then raise exception '1050: could not patch _pick_template'; end if;
  execute out;
end $$;

/* the podium marks a tie with anyone it leaves out (2nd and 3rd level), not only between 1st and 2nd */
create or replace function _podium(p_list jsonb) returns jsonb
language sql immutable as $$
  select case when jsonb_typeof(p_list) <> 'array' then null else (
    select coalesce(jsonb_agg(jsonb_build_object(
        'rank', o, 'id', e -> 'team_id', 'number', e -> 'number', 'name', e -> 'name', 'points', e -> 'points', 'arena', e -> 'arena',
        'tie', exists (select 1 from jsonb_array_elements(p_list) with ordinality y(f, k) where k <> o and (f -> 'rank') = (e -> 'rank'))) order by o), '[]'::jsonb)
      from jsonb_array_elements(p_list) with ordinality as x(e, o) where o <= 2) end
$$;

/* ═══ performance ════════════════════════════════════════════════════════════ */
/* demo dummies keep their route until their goal changes (one route per goal, not one per tick) */
alter table bots add column if not exists nav_key text;
alter table bots add column if not exists nav_path float8[];
do $$
declare src text; out text;
begin
  src := pg_get_functiondef('_bot_act(uuid)'::regprocedure);
  if position('1050 cache' in src) > 0 then return; end if;
  out := _patch_src(src, '    declare v_path float8[]; begin
      v_path := _nav_path(_cur_campus(), cur[1], cur[2], tx, ty);',
'    declare v_path float8[]; v_key text := round(tx::numeric, 4) || '','' || round(ty::numeric, 4); v_found boolean; begin
      /* 1050 cache: one route per goal; corners already reached are dropped; a squad far off its route gets a new one */
      select bb.nav_path, bb.nav_key = v_key into v_path, v_found from bots bb where bb.team_id = t.id;
      if not coalesce(v_found, false) or (v_path is not null and sqrt((v_path[1] - cur[1]) ^ 2 + (v_path[2] - cur[2]) ^ 2) > 0.08) then
        v_path := _nav_path(_cur_campus(), cur[1], cur[2], tx, ty);
        update bots set nav_key = v_key, nav_path = v_path where team_id = t.id;
      end if;
      while v_path is not null and array_length(v_path, 1) >= 6 and sqrt((v_path[3] - cur[1]) ^ 2 + (v_path[4] - cur[2]) ^ 2) < 0.0025 loop
        v_path := v_path[3:4] || v_path[5:];
        update bots set nav_path = v_path where team_id = t.id;
      end loop;');
  if out = src then raise exception '1050: could not patch _bot_act (cache)'; end if;
  execute out;
end $$;

/* Siruseri's links follow the same map file as Coimbatore's (the fountain and pond places moved out of the water, */
/* so a few nearest-neighbour links changed); the two campuses stay identical */
do $$ begin
  if exists (select 1 from edges_all where campus = 'coimbatore') then
    delete from edges_all where campus = 'siruseri';
    insert into edges_all(a, b, seconds, campus)
    select substr(e.a, 5), substr(e.b, 5), e.seconds, 'siruseri' from edges_all e
     where e.campus = 'coimbatore' and e.a like 'cbt\_%' and e.b like 'cbt\_%'
       and exists (select 1 from locations_all l where l.id = substr(e.a, 5)) and exists (select 1 from locations_all l where l.id = substr(e.b, 5))
    on conflict do nothing;
  end if;
end $$;
select _nav_build('siruseri');
select _nav_build('coimbatore');

/* ═══ more loot ══════════════════════════════════════════════════════════════ */
/* about half as much again scattered over the map … */
do $$ begin
  if to_regprocedure('_defaults_v1050b()') is null then alter function _defaults() rename to _defaults_v1050b; end if;
end $$;
create or replace function _defaults() returns jsonb language sql stable as $$
  select d || (select coalesce(jsonb_object_agg(k, to_jsonb(ceil((v #>> '{}')::numeric * 1.5)::int)), '{}'::jsonb)
                 from jsonb_each(d) e(k, v) where (k like 'loot\_%' or k in ('pickup_medkit', 'pickup_shield', 'pickup_coins')) and jsonb_typeof(v) = 'number')
    from (select _defaults_v1050b() d) x $$;
revoke all on function _defaults_v1050b(), _defaults() from public;

/* … and two crates beside every outdoor place, once per match (a squad always finds something where it lands or runs) */
do $$ begin
  if to_regprocedure('_spawn_pickups_v1050(uuid)') is null then alter function _spawn_pickups(uuid) rename to _spawn_pickups_v1050; end if;
end $$;
/* which places have had their crates this match (so a crate moved out of a prop never makes a place restock) */
create table if not exists pickup_stocked (arena_id uuid not null references arenas(id) on delete cascade, location_id text not null, primary key (arena_id, location_id));
alter table pickup_stocked enable row level security;
revoke all on pickup_stocked from public;
do $$ begin execute 'revoke all on pickup_stocked from anon, authenticated'; exception when undefined_object then null; end $$;
create or replace function _spawn_pickups(p_arena uuid) returns int
language plpgsql as $$
declare v_n int; a arenas; l record; k text; i int; ang float8; rad float8;
  kinds text[] := array['ammo_light', 'medkit', 'ammo_rifle', 'shield', 'gun_smg', 'ammo_shell', 'vest1', 'gun_ar', 'helmet1', 'gun_shotgun', 'medkit', 'ammo_rifle'];
begin
  v_n := _spawn_pickups_v1050(p_arena);
  select * into a from arenas where id = p_arena;
  perform _use_campus(a.event_id);
  for l in select * from locations loc where loc.enabled and coalesce(loc.level, 0) = 0 and loc.building is null and loc.kind not in ('start', 'stairs') loop
    insert into pickup_stocked(arena_id, location_id) values (p_arena, l.id) on conflict do nothing;
    if not found then continue; end if;
    for i in 1 .. 2 loop
      k := kinds[1 + floor(random() * array_length(kinds, 1))::int];
      ang := random() * 2 * pi(); rad := 0.002 + random() * 0.003;
      insert into pickups(arena_id, kind, x, y, level)
      values (p_arena, k, greatest(0.01, least(0.99, l.x + cos(ang) * rad)), greatest(0.01, least(0.99, l.y + sin(ang) * rad)), 0);
      v_n := v_n + 1;
    end loop;
  end loop;
  return v_n;
end $$;
revoke all on function _spawn_pickups_v1050(uuid), _spawn_pickups(uuid) from public;
do $$ begin execute 'revoke all on function _spawn_pickups_v1050(uuid), _spawn_pickups(uuid), _defaults_v1050b() from anon, authenticated'; exception when undefined_object then null; end $$;
