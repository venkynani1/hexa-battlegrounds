/* 1040 · Solid world. Squads never cut through buildings any more: */
/*   • an auto-run (tap a place → run there, and every server-driven move) follows a route around the buildings, */
/*     the fountain, the pond, the solar farm and the rows of parked cars, and enters a building through its door; */
/*   • steering on foot can only cross a building's wall at its door (the phones enforce the exact walls; the */
/*     server refuses anything that is clearly not the doorway); */
/*   • a buggy told to drive to a place indoors is parked at the entrance when it arrives; */
/*   • buggies wait in the parking aisles (not inside a parked car); */
/*   • the two places that sat in the middle of water are moved to the bank. */
/* Idempotent. Works for both campuses (same geometry). */

/* Patching a function's source must work both on the migrations as written and on the one-file bundle, which */
/* squashes whitespace and strips comments inside function bodies: an exact match first, else the same text with any */
/* run of whitespace allowed to differ (all occurrences). */
create or replace function _patch_src(p_src text, p_old text, p_new text) returns text
language plpgsql immutable as $pp$
declare rx text;
begin
  if position(p_old in p_src) > 0 then return replace(p_src, p_old, p_new); end if;
  rx := regexp_replace(btrim(p_old), '([.^$*+?()\[\]{}|\\])', '\\\1', 'g');
  rx := regexp_replace(rx, '\s+', '\\s*', 'g');
  return regexp_replace(p_src, rx, replace(p_new, '\', '\\'), 'g');
end $pp$;
revoke all on function _patch_src(text, text, text) from public;
do $$ begin execute 'revoke all on function _patch_src(text, text, text) from anon, authenticated'; exception when undefined_object then null; end $$;

/* ── places that stood in the water: the fountain and the lotus pond ───────── */
update locations_all set y = 0.472 where level = 0 and building is null and abs(x - 0.47) < 0.002 and abs(y - 0.44) < 0.002;
update locations_all set x = 0.106 where level = 0 and building is null and abs(x - 0.06) < 0.002 and abs(y - 0.9) < 0.002;

/* ── buggies wait in the wide middle aisle of the nearest big parking yard ─── */
create or replace function _buggy_bay(p_number integer, p_x double precision, p_y double precision) returns double precision[]
language plpgsql stable set search_path = public as $$
declare i int := (greatest(1, p_number) - 1) % 16; l record;
begin
  select * into l from (values (0.12, 0.83, 0.42, 0.95), (0.58, 0.83, 0.88, 0.95)) v(x0, y0, x1, y1)
   order by ((x0 + x1) / 2 - coalesce(p_x, 0.5)) ^ 2 + ((y0 + y1) / 2 - coalesce(p_y, 0.9)) ^ 2 limit 1;
  return array[l.x0 + (l.x1 - l.x0) * (0.08 + 0.84 * (i % 8) / 7.0), l.y0 + (l.y1 - l.y0) * (case when i < 8 then 0.44 else 0.56 end)];
end $$;

/* ── navigation: obstacles, corner nodes and which corners see each other ──── */
create table if not exists nav_rects (
  campus text not null, id text not null, kind text not null,          /* kind: building | block */
  x0 float8 not null, y0 float8 not null, x1 float8 not null, y1 float8 not null,
  door_x float8, door_y float8, primary key (campus, id));
create table if not exists nav_nodes (campus text not null, n int not null, x float8 not null, y float8 not null, primary key (campus, n));
create table if not exists nav_edges (campus text not null, a int not null, b int not null, d float8 not null, primary key (campus, a, b));
revoke all on nav_rects, nav_nodes, nav_edges from public;
do $$ begin execute 'revoke all on nav_rects, nav_nodes, nav_edges from anon, authenticated'; exception when undefined_object then null; end $$;

/* does the straight line a→b pass through an obstacle (grown by p_pad)? Obstacles listed in p_skip are ignored. */
create or replace function _nav_hit(p_campus text, ax float8, ay float8, qx float8, qy float8, p_skip text[] default '{}', p_pad float8 default 0.004) returns boolean
language sql stable set search_path = public as $$
  select exists (
    select 1 from nav_rects r
     where r.campus = p_campus and not (r.id = any(p_skip))
       and greatest(0::float8,
             case when abs(qx - ax) < 1e-12 then (case when ax > r.x0 - p_pad and ax < r.x1 + p_pad then 0 else 2 end)
                  else least((r.x0 - p_pad - ax) / (qx - ax), (r.x1 + p_pad - ax) / (qx - ax)) end,
             case when abs(qy - ay) < 1e-12 then (case when ay > r.y0 - p_pad and ay < r.y1 + p_pad then 0 else 2 end)
                  else least((r.y0 - p_pad - ay) / (qy - ay), (r.y1 + p_pad - ay) / (qy - ay)) end)
         + 1e-7 <
           least(1::float8,
             case when abs(qx - ax) < 1e-12 then 1 else greatest((r.x0 - p_pad - ax) / (qx - ax), (r.x1 + p_pad - ax) / (qx - ax)) end,
             case when abs(qy - ay) < 1e-12 then 1 else greatest((r.y0 - p_pad - ay) / (qy - ay), (r.y1 + p_pad - ay) / (qy - ay)) end))
$$;

create or replace function _nav_build(p_campus text) returns int
language plpgsql set search_path = public as $$
declare v_pad float8 := 0.004; v_node float8 := 0.0065; v_n int;
begin
  delete from nav_edges where campus = p_campus; delete from nav_nodes where campus = p_campus; delete from nav_rects where campus = p_campus;
  insert into nav_rects(campus, id, kind, x0, y0, x1, y1, door_x, door_y)
  select p_campus, b.id, 'building', b.x0, b.y0, b.x1, b.y1, b.door_x, b.door_y from buildings_all b where b.campus = p_campus;
  /* open-ground obstacles of the shared layout (content/campus.mjs): fountain, pond, solar farm, rows of parked cars */
  insert into nav_rects(campus, id, kind, x0, y0, x1, y1)
  select p_campus, v.id, 'block', v.x0, v.y0, v.x1, v.y1 from (values
    ('~fountain', 0.448, 0.418, 0.492, 0.462), ('~pond', 0.022, 0.848, 0.098, 0.952), ('~solar', 0.822, 0.203, 0.898, 0.287)
  ) v(id, x0, y0, x1, y1);
  insert into nav_rects(campus, id, kind, x0, y0, x1, y1)
  select p_campus, '~cars_' || lot.id || '_' || r.f, 'block', lot.x0 + 0.004, lot.y0 + (lot.y1 - lot.y0) * r.f - 0.0042, lot.x1 - 0.004, lot.y0 + (lot.y1 - lot.y0) * r.f + 0.0042
    from (values ('sw', 0.12, 0.83, 0.42, 0.95), ('se', 0.58, 0.83, 0.88, 0.95)) lot(id, x0, y0, x1, y1),
         (values (0.17), (0.33), (0.67), (0.83)) r(f);
  insert into nav_rects(campus, id, kind, x0, y0, x1, y1)
  select p_campus, '~cars_dc_' || r.f, 'block', 0.704, 0.37 + 0.06 * r.f - 0.0042, 0.761, 0.37 + 0.06 * r.f + 0.0042 from (values (0.34), (0.66)) r(f);
  /* a node just off every corner of every obstacle (those that end up inside another obstacle are dropped) */
  insert into nav_nodes(campus, n, x, y)
  select p_campus, row_number() over (order by c.id, c.k), c.x, c.y from (
    select r.id, k, case when k in (1, 4) then r.x0 - v_node else r.x1 + v_node end x, case when k in (1, 2) then r.y0 - v_node else r.y1 + v_node end y
      from nav_rects r, generate_series(1, 4) k where r.campus = p_campus) c
   where c.x between 0.012 and 0.988 and c.y between 0.012 and 0.988
     and not exists (select 1 from nav_rects o where o.campus = p_campus and c.x > o.x0 - v_pad and c.x < o.x1 + v_pad and c.y > o.y0 - v_pad and c.y < o.y1 + v_pad);
  insert into nav_edges(campus, a, b, d)
  select p_campus, a.n, b.n, sqrt((a.x - b.x) ^ 2 + (a.y - b.y) ^ 2) from nav_nodes a join nav_nodes b on b.campus = a.campus and b.n <> a.n
   where a.campus = p_campus and not _nav_hit(p_campus, a.x, a.y, b.x, b.y);
  select count(*) into v_n from nav_edges where campus = p_campus;
  return v_n;
end $$;

/* The route on the ground from (sx, sy) to (ex, ey): a flat list x0, y0, x1, y1, … (start and end included), */
/* or null when the straight line is already clear. */
create or replace function _nav_path(p_campus text, sx float8, sy float8, ex float8, ey float8) returns float8[]
language plpgsql stable set search_path = public as $$
declare sb nav_rects; eb nav_rects; ax float8 := sx; ay float8 := sy; qx float8 := ex; qy float8 := ey;
  pre float8[] := array[sx, sy]; post float8[] := array[ex, ey]; mid float8[] := '{}'; skip text[];
  n int; nx float8[]; ny float8[]; dist float8[]; prev int[]; done boolean[]; ve boolean[];
  u int; best float8 := 'Infinity'; last int := 0; i int; dmin float8; r record; d float8; chain int[] := '{}';
begin
  if not exists (select 1 from nav_nodes where campus = p_campus) then return null; end if;
  select * into sb from nav_rects where campus = p_campus and kind = 'building' and sx > x0 and sx < x1 and sy > y0 and sy < y1 limit 1;
  select * into eb from nav_rects where campus = p_campus and kind = 'building' and ex > x0 and ex < x1 and ey > y0 and ey < y1 limit 1;
  if sb.id is not null and sb.id = eb.id then return null; end if;                    /* inside one building: its hall is open */
  if sb.id is not null then ax := sb.door_x; ay := sb.y1 + 0.011; pre := pre || array[sb.door_x, sb.y1 - 0.008, ax, ay]; end if;
  if eb.id is not null then qx := eb.door_x; qy := eb.y1 + 0.011; post := array[qx, qy, eb.door_x, eb.y1 - 0.008] || post; end if;
  /* an open-ground obstacle the run starts or ends inside (the solar farm, a row of cars) does not block it */
  select coalesce(array_agg(id), '{}') into skip from nav_rects
   where campus = p_campus and kind = 'block'
     and ((ax > x0 - 0.004 and ax < x1 + 0.004 and ay > y0 - 0.004 and ay < y1 + 0.004) or (qx > x0 - 0.004 and qx < x1 + 0.004 and qy > y0 - 0.004 and qy < y1 + 0.004));
  if _nav_hit(p_campus, ax, ay, qx, qy, skip) then
    select count(*), array_agg(x order by nn.n), array_agg(y order by nn.n) into n, nx, ny from nav_nodes nn where campus = p_campus;
    dist := array_fill('Infinity'::float8, array[n]); prev := array_fill(0, array[n]); done := array_fill(false, array[n]); ve := array_fill(false, array[n]);
    for i in 1 .. n loop
      if not _nav_hit(p_campus, ax, ay, nx[i], ny[i], skip) then dist[i] := sqrt((ax - nx[i]) ^ 2 + (ay - ny[i]) ^ 2); end if;
      ve[i] := not _nav_hit(p_campus, nx[i], ny[i], qx, qy, skip);
    end loop;
    loop
      u := 0; dmin := 'Infinity';
      for i in 1 .. n loop if not done[i] and dist[i] < dmin then dmin := dist[i]; u := i; end if; end loop;
      exit when u = 0 or dmin >= best;
      done[u] := true;
      if ve[u] then d := dmin + sqrt((qx - nx[u]) ^ 2 + (qy - ny[u]) ^ 2); if d < best then best := d; last := u; end if; end if;
      for r in select e.b, e.d from nav_edges e where e.campus = p_campus and e.a = u loop
        if not done[r.b] and dmin + r.d < dist[r.b] then dist[r.b] := dmin + r.d; prev[r.b] := u; end if;
      end loop;
    end loop;
    if last = 0 then return null; end if;                                              /* no way round: keep the old straight run */
    u := last;
    while u <> 0 loop chain := u || chain; u := prev[u]; end loop;
    foreach i in array chain loop mid := mid || array[nx[i], ny[i]]; end loop;
  elsif sb.id is null and eb.id is null then
    return null;
  end if;
  return pre || mid || post;
end $$;

alter table teams add column if not exists travel_path float8[];
alter table teams add column if not exists travel_path_to text;

/* where a squad is right now: along its route when it has one */
create or replace function _team_xy(t teams) returns float8[] language plpgsql stable as $$
declare d float8[]; p float8; n int; i int; total float8 := 0; seg float8; want float8; acc float8 := 0;
begin
  if t.state = 'traveling' and t.travel_to is not null and t.travel_arrive_at is not null then
    p := least(1, greatest(0, extract(epoch from now() - t.travel_started_at)
           / greatest(0.001, extract(epoch from t.travel_arrive_at - t.travel_started_at))));
    if t.travel_path is not null and t.travel_path_to = t.travel_to and array_length(t.travel_path, 1) >= 4 then
      n := array_length(t.travel_path, 1) / 2;
      for i in 1 .. n - 1 loop total := total + sqrt((t.travel_path[2 * i + 1] - t.travel_path[2 * i - 1]) ^ 2 + (t.travel_path[2 * i + 2] - t.travel_path[2 * i]) ^ 2); end loop;
      want := total * p;
      for i in 1 .. n - 1 loop
        seg := sqrt((t.travel_path[2 * i + 1] - t.travel_path[2 * i - 1]) ^ 2 + (t.travel_path[2 * i + 2] - t.travel_path[2 * i]) ^ 2);
        if acc + seg >= want or i = n - 1 then
          p := case when seg > 1e-9 then least(1, greatest(0, (want - acc) / seg)) else 1 end;
          return array[t.travel_path[2 * i - 1] + (t.travel_path[2 * i + 1] - t.travel_path[2 * i - 1]) * p, t.travel_path[2 * i] + (t.travel_path[2 * i + 2] - t.travel_path[2 * i]) * p];
        end if;
        acc := acc + seg;
      end loop;
    end if;
    d := _loc_xy(t.travel_to);
    if t.travel_fx is not null and d is not null then
      return array[t.travel_fx + (d[1] - t.travel_fx) * p, t.travel_fy + (d[2] - t.travel_fy) * p];
    end if;
  end if;
  if t.pos_x is not null then return array[t.pos_x::float8, t.pos_y::float8]; end if;
  return coalesce(_loc_xy(t.location_id), array[0.5, 0.93]);
end $$;

/* every run on the ground gets its route when it starts (captain's tap, bots, evacuations), and takes as long as */
/* the route is long; arriving indoors qy buggy parks the buggy at the entrance */
create or replace function _teams_route() returns trigger language plpgsql set search_path = public as $$
declare c text; l locations_all; path float8[]; n int; i int; total float8 := 0; straight float8; b buildings_all;
begin
  if new.state = 'traveling' and new.travel_to is not null and new.travel_fx is not null and new.dropped and coalesce(new.level, 0) = 0
     and (tg_op = 'INSERT' or old.state is distinct from 'traveling' or old.travel_to is distinct from new.travel_to) then
    new.travel_path := null; new.travel_path_to := null;
    select * into l from locations_all where id = new.travel_to;
    if l.id is not null and coalesce(l.level, 0) = 0 then
      c := _campus_name(coalesce((select (settings ->> 'campus')::int from events where id = new.event_id), 0));
      path := _nav_path(c, new.travel_fx, new.travel_fy, l.x, l.y);
      if path is not null then
        n := array_length(path, 1) / 2;
        for i in 1 .. n - 1 loop total := total + sqrt((path[2 * i + 1] - path[2 * i - 1]) ^ 2 + (path[2 * i + 2] - path[2 * i]) ^ 2); end loop;
        straight := sqrt((l.x - new.travel_fx) ^ 2 + (l.y - new.travel_fy) ^ 2);
        new.travel_path := array(select round(u::numeric, 4)::float8 from unnest(path) with ordinality as z(u, o) order by o); new.travel_path_to := new.travel_to;
        if straight > 1e-6 and total > straight and new.travel_arrive_at is not null and new.travel_started_at is not null then
          new.travel_arrive_at := new.travel_started_at + (new.travel_arrive_at - new.travel_started_at) * least(3.0, total / straight);
        end if;
      end if;
    end if;
  elsif new.state is distinct from 'traveling' and new.travel_path is not null then
    new.travel_path := null; new.travel_path_to := null;
  end if;
  /* arrived indoors with the buggy: it stays at the entrance */
  if tg_op = 'UPDATE' and old.state = 'traveling' and new.state = 'idle' and new.vehicle = 'in' and new.location_id is not null and coalesce(new.level, 0) = 0 then
    select bb.* into b from locations_all ll join buildings_all bb on bb.id = ll.building and bb.campus = ll.campus where ll.id = new.location_id;
    if b.id is not null then new.vehicle := 'parked'; new.buggy_x := b.door_x; new.buggy_y := b.y1 + 0.011; end if;
  end if;
  return new;
end $$;
drop trigger if exists teams_route on teams;
create trigger teams_route before insert or update on teams for each row execute function _teams_route();

/* phones: the route of the own squad, and of the rivals in the positions feed (so everybody draws the same run) */
do $$
declare src text;
begin
  src := pg_get_functiondef('_team_extra(teams)'::regprocedure);
  if position('travel_path' in src) = 0 then
    src := _patch_src(src, '''jump_at'', t.jump_at,', '''jump_at'', t.jump_at, ''travel_path'', case when t.state = ''traveling'' and t.travel_path_to = t.travel_to then to_jsonb(t.travel_path) end,');
    if position('travel_path' in src) = 0 then raise exception '1040: could not patch _team_extra'; end if;
    execute src;
  end if;
end $$;

do $$ begin
  if to_regprocedure('_arena_positions_v1040(text)') is null then alter function arena_positions(text) rename to _arena_positions_v1040; end if;
end $$;
create or replace function arena_positions(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  v := _arena_positions_v1040(p_token);
  if jsonb_typeof(v -> 'squads') <> 'array' or not exists (
       select 1 from jsonb_array_elements(v -> 'squads') q join teams tm on tm.id = (q ->> 'id')::uuid where tm.state = 'traveling' and tm.travel_path is not null) then
    return v;
  end if;
  return jsonb_set(v, '{squads}', (
    select jsonb_agg(case when tm.state = 'traveling' and tm.travel_path is not null and tm.travel_path_to = tm.travel_to
                          then q || jsonb_build_object('path', to_jsonb(tm.travel_path), 't0', tm.travel_started_at, 't1', tm.travel_arrive_at) else q end order by ord)
      from jsonb_array_elements(v -> 'squads') with ordinality e(q, ord) left join teams tm on tm.id = (q ->> 'id')::uuid));
end $$;
revoke all on function _arena_positions_v1040(text) from public;
do $$ begin execute 'revoke all on function _arena_positions_v1040(text) from anon, authenticated'; exception when undefined_object then null; end $$;
revoke all on function arena_positions(text) from public;
grant execute on function arena_positions(text) to anon;

/* ── steering on foot: a wall is crossed at the door or not at all ─────────── */
do $$
declare src text; fn regprocedure := to_regprocedure('_captain_steer_v6(text, double precision, double precision, double precision, double precision)');
begin
  if fn is null then raise exception '1040: _captain_steer_v6 not found'; end if;
  src := pg_get_functiondef(fn);
  if position('1040 door' in src) = 0 then
    src := _patch_src(src, '  v_vx := coalesce(p_vx, 0); v_vy := coalesce(p_vy, 0);',
      '  /* 1040 door: on foot, in or out of a building only near its doorway (south side) */
  if t.level = 0 and v_wall is null and not v_parked and v_veh <> ''in'' and t.state <> ''traveling'' then
    select bb.* into b from buildings bb
     where (nx > bb.x0 and nx < bb.x1 and ny > bb.y0 and ny < bb.y1) <> (cur[1] > bb.x0 and cur[1] < bb.x1 and cur[2] > bb.y0 and cur[2] < bb.y1) limit 1;
    if b.id is not null and not (abs(nx - b.door_x) < 0.03 and abs(cur[1] - b.door_x) < 0.03 and least(ny, cur[2]) > b.y1 - 0.035) then
      nx := cur[1]; ny := cur[2];
    end if;
  end if;
  v_vx := coalesce(p_vx, 0); v_vy := coalesce(p_vy, 0);');
    if position('1040 door' in src) = 0 then raise exception '1040: could not patch the steering function'; end if;
    execute src;
  end if;
end $$;

/* ── demo dummies walk the same routes (round the buildings, in through the door) ── */
do $$
declare src text; fn regprocedure := to_regprocedure('_bot_act(uuid)');
begin
  if fn is null then return; end if;
  src := pg_get_functiondef(fn);
  if position('1040 route' in src) > 0 then return; end if;
  src := _patch_src(src, '  d := sqrt((tx - cur[1]) ^ 2 + (ty - cur[2]) ^ 2);
  if v_dir <> 0 and d < 0.012 then',
'  /* 1040 route: head for the next corner of the route when a wall is in the way */
  if t.level = 0 then
    declare v_path float8[]; begin
      v_path := _nav_path(_cur_campus(), cur[1], cur[2], tx, ty);
      if v_path is not null and array_length(v_path, 1) >= 6 then
        tx := v_path[3]; ty := v_path[4]; v_final := false; v_dir := 0;
        if sqrt((tx - cur[1]) ^ 2 + (ty - cur[2]) ^ 2) < 0.0015 then tx := v_path[5]; ty := v_path[6]; end if;
      end if;
    end;
  end if;
  d := sqrt((tx - cur[1]) ^ 2 + (ty - cur[2]) ^ 2);
  if v_dir <> 0 and d < 0.012 then');
  if position('1040 route' in src) = 0 then raise exception '1040: could not patch _bot_act'; end if;
  execute src;
end $$;

revoke all on function _nav_hit(text, float8, float8, float8, float8, text[], float8), _nav_build(text), _nav_path(text, float8, float8, float8, float8), _teams_route(), _buggy_bay(integer, double precision, double precision) from public;
do $$ begin execute 'revoke all on function _nav_hit(text, float8, float8, float8, float8, text[], float8), _nav_build(text), _nav_path(text, float8, float8, float8, float8), _teams_route(), _buggy_bay(integer, double precision, double precision) from anon, authenticated'; exception when undefined_object then null; end $$;

select _nav_build('siruseri');
select _nav_build('coimbatore');
