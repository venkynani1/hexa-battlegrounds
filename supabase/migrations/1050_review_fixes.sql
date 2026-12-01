-- 1050 · Fixes from the pre-event review (gameplay, network). Idempotent; every patch checks it has applied.
--   • Unlocking results pauses the autopilot, so "unlock → correct a score → lock again" is not undone a second later.
--   • Tapping the place a squad is already running to again rebuilds its route from where it is (no snap back).
--   • captain_move answers with the route's real arrival time (routes round buildings take longer).
--   • Getting out of the buggy keeps the steering clock (no rubber-band on the first step on foot).
--   • Steering tolerates more network jitter; the door rule fits narrow buildings.
--   • A shot at the edge of the range or at a moving squad is judged with a little slack (the phone predicts movement).

-- ── unlock pauses the autopilot until the host locks again ───────────────────
do $$
declare src text; out text;
begin
  src := pg_get_functiondef('_host_exec(uuid, uuid, text, jsonb, text)'::regprocedure);
  if position('1050 unlock' in src) > 0 then return; end if;
  out := replace(src, '  elsif p_cmd = ''unlock_results'' then',
'  elsif p_cmd = ''unlock_results'' then
    -- 1050 unlock: the host is correcting scores; the autopilot waits for their lock instead of locking again at once
    update arenas set autopilot = false, auto_next_at = null, overlay = overlay - ''auto'' where id = p_arena;');
  if out = src then raise exception '1050: could not patch _host_exec (unlock)'; end if;
  execute out;
end $$;

-- ── a second tap on the same destination rebuilds the route from where the squad is ──
do $$
declare src text; out text;
begin
  src := pg_get_functiondef('_teams_route()'::regprocedure);
  if position('1050 retap' in src) > 0 then return; end if;
  out := replace(src, 'or old.travel_to is distinct from new.travel_to) then',
    'or old.travel_to is distinct from new.travel_to /* 1050 retap */ or old.travel_fx is distinct from new.travel_fx or old.travel_fy is distinct from new.travel_fy) then');
  if out = src then raise exception '1050: could not patch _teams_route'; end if;
  execute out;
end $$;

-- ── captain_move reports the stored (route) arrival ──────────────────────────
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

-- ── getting out of the buggy: the buggy stays where the captain is, the steering clock is not reset ──
do $$
declare src text; out text;
begin
  src := pg_get_functiondef('captain_vehicle(text, boolean)'::regprocedure);
  if position('1050 out' in src) > 0 then return; end if;
  out := replace(src, 'update teams set vehicle = ''parked'', buggy_x = cur[1], buggy_y = cur[2], vel_x = 0, vel_y = 0, pos_at = now() where id = t.id;',
    'update teams set vehicle = ''parked'', buggy_x = cur[1], buggy_y = cur[2], vel_x = 0, vel_y = 0 /* 1050 out */ where id = t.id;');
  if out = src then raise exception '1050: could not patch captain_vehicle'; end if;
  execute out;
end $$;

-- ── steering: more slack for network jitter; the door window never wider than the building's own doorway ──
do $$
declare f regprocedure; src text; out text;
begin
  foreach f in array array[to_regprocedure('_captain_steer_v6(text, double precision, double precision, double precision, double precision)'),
                           to_regprocedure('captain_steer(text, double precision, double precision, double precision, double precision)')] loop
    if f is null then continue; end if;
    src := pg_get_functiondef(f); out := src;
    out := replace(out, 'maxd := v_spd * dt * 1.25 + 0.003;', 'maxd := v_spd * dt * 1.25 + 0.006;');
    out := replace(out, 'abs(nx - b.door_x) < 0.03 and abs(cur[1] - b.door_x) < 0.03',
                        'abs(nx - b.door_x) < least(0.03, (b.x1 - b.x0) * 0.3) and abs(cur[1] - b.door_x) < least(0.03, (b.x1 - b.x0) * 0.3)');
    if out <> src then execute out; end if;
  end loop;
end $$;

-- ── firing: 10 % range slack (the shooter's phone draws positions a moment ahead of the last steer) ──
do $$
declare src text; out text; f regprocedure;
begin
  foreach f in array array[to_regprocedure('_squad_fire_v15(text, uuid)'), to_regprocedure('squad_fire(text, uuid)')] loop
    if f is null then continue; end if;
    src := pg_get_functiondef(f);
    if position('1050 range' in src) > 0 then continue; end if;
    out := replace(src, 'if dist > (w ->> ''range'')::float8 then raise exception ''OUT_OF_RANGE''; end if;',
                        'if dist > (w ->> ''range'')::float8 * 1.1 /* 1050 range */ then raise exception ''OUT_OF_RANGE''; end if;');
    if out <> src then execute out; end if;
  end loop;
end $$;
