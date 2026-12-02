-- 1030 · Results show by themselves (top 2), and boarding takes four seconds
--  A. The moment a map's results are locked — by the autopilot at the end of the finale, or by the host
--     pressing "Lock results" — the champion and the runner-up are revealed on that map's projector and on
--     the phones. Nobody presses Reveal, in any kind of event (in person, online, demo). With several maps
--     the grand champion is revealed as soon as every map that was played has its results. The host can
--     still unlock, correct scores and lock again: the reveal then shows the corrected top 2.
--       • `podium` (spectator_state, player_state): [{rank, id, number, name, points, arena, tie}] — rank 1
--         and 2 only, in the game's one ordering (the locked standings: points, final points, missions,
--         battle wins, then squad number). Nothing about any other squad's place or score leaves the server:
--         `results` / `grand` carry the same two rows, and the results phase no longer ships a leaderboard.
--       • my_memories marks the runner-up ("🥈 Runners-up", rank 2); everyone else still has no ranking.
--       • 'auto_reveal' stays in the settings for old clients but is always 1.
--  B. Boarding: four seconds from Start to take-off ('boarding_seconds', 2–5, default 4, the same for every
--     game length). `overlay.boarding` = {t0, t1} lets every screen play the pilot-boards-the-plane beat in
--     step with the server clock.
-- Idempotent: safe to run again.

-- ── settings ───────────────────────────────────────────────────────────────
do $$ begin
  if to_regprocedure('_defaults_v1030()') is null then alter function _defaults() rename to _defaults_v1030; end if;
end $$;
create or replace function _defaults() returns jsonb
language sql stable as $$
  select _defaults_v1030() || jsonb_build_object(
    'boarding_seconds', 4,   -- Start → take-off (2–5)
    'auto_reveal', 1)        -- results always reveal by themselves
$$;

create or replace function _boarding_secs(p_event uuid) returns int
language sql stable as $$
  select least(5, greatest(2, coalesce(_cfg(p_event, 'boarding_seconds'), 4)))
$$;

-- the length presets no longer carry a boarding time (it does not depend on the game length)
do $$ begin
  if to_regprocedure('_auto_preset_v1030(text)') is null then alter function _auto_preset(text) rename to _auto_preset_v1030; end if;
end $$;
create or replace function _auto_preset(p_length text) returns jsonb
language sql immutable as $$
  select _auto_preset_v1030(p_length) - 'boarding_seconds'
$$;

do $$ begin
  if to_regprocedure('host_settings_v1030(text,jsonb)') is null then alter function host_settings(text, jsonb) rename to host_settings_v1030; end if;
end $$;
create or replace function host_settings(p_token text, p_settings jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb := coalesce(p_settings, '{}'::jsonb);
begin
  if v ? 'boarding_seconds' then
    v := v || jsonb_build_object('boarding_seconds', least(5, greatest(2, coalesce((v ->> 'boarding_seconds')::numeric::int, 4))));
  end if;
  if v ? 'auto_reveal' then v := v || jsonb_build_object('auto_reveal', 1); end if;
  return host_settings_v1030(p_token, v);
end $$;

-- ── the podium: the first two rows of a standings list ───────────────────────────────────────────
create or replace function _podium(p_list jsonb) returns jsonb
language sql immutable as $$
  select case when jsonb_typeof(p_list) <> 'array' then null else (
    select coalesce(jsonb_agg(jsonb_build_object(
        'rank', o, 'id', e -> 'team_id', 'number', e -> 'number', 'name', e -> 'name', 'points', e -> 'points', 'arena', e -> 'arena',
        -- level on every tie-breaker with the other squad on the podium (placed by squad number)
        'tie', jsonb_array_length(p_list) > 1 and (p_list -> 0 -> 'rank') = (p_list -> 1 -> 'rank')) order by o), '[]'::jsonb)
      from jsonb_array_elements(p_list) with ordinality as x(e, o) where o <= 2) end
$$;

-- reveal one map's result; the grand champion follows once every played map has one
create or replace function _reveal_now(p_ev uuid, p_arena uuid) returns void
language plpgsql as $$
declare a arenas; r record;
begin
  update arenas set winner_revealed = true where id = p_arena and results_locked and not winner_revealed returning * into a;
  if a.id is not null then
    perform _feed(a.id, 'winner.revealed', jsonb_build_object('team', a.results -> 0 -> 'number', 'second', a.results -> 1 -> 'number'));
  end if;
  if (select count(*) from arenas x where x.event_id = p_ev and exists (select 1 from teams where arena_id = x.id and ready)) > 1
     and not exists (select 1 from arenas x where x.event_id = p_ev and not x.winner_revealed
                     and exists (select 1 from teams where arena_id = x.id and ready)) then
    update events set grand_revealed = true where id = p_ev and not grand_revealed;
    if found then
      for r in select id from arenas where event_id = p_ev loop perform _ping_arena(r.id, 'grand'); end loop;
    end if;
  end if;
end $$;

-- ── host commands: lock = reveal; opening boarding stamps the boarding beat ────────────────────────
do $$ begin
  if to_regprocedure('_host_exec_v1030(uuid,uuid,text,jsonb,text)') is null then
    alter function _host_exec(uuid, uuid, text, jsonb, text) rename to _host_exec_v1030;
  end if;
end $$;
create or replace function _host_exec(p_ev uuid, p_arena uuid, p_cmd text, p_args jsonb, p_reason text) returns jsonb
language plpgsql as $$
declare r jsonb; v_was text; x record;
begin
  if p_arena is not null and p_cmd in ('open_boarding', 'assign_buses') then
    select phase into v_was from arenas where id = p_arena;
  end if;
  r := _host_exec_v1030(p_ev, p_arena, p_cmd, p_args, p_reason);
  if p_arena is null then return r; end if;
  if p_cmd in ('open_boarding', 'assign_buses') and v_was = 'lobby' then
    update arenas set overlay = overlay || jsonb_build_object('boarding',
        jsonb_build_object('t0', now(), 't1', now() + _secs(_boarding_secs(p_ev))))
     where id = p_arena and phase = 'boarding';
  elsif p_cmd = 'lock_results' then
    perform _reveal_now(p_ev, p_arena);
  elsif p_cmd = 'unlock_results' then
    -- scores are being corrected: the grand champion is announced again when this map locks again
    update events set grand_revealed = false where id = p_ev and grand_revealed;
    if found then
      for x in select id from arenas where event_id = p_ev and id <> p_arena loop perform _ping_arena(x.id, 'grand'); end loop;
    end if;
  end if;
  return r;
end $$;

-- ── the autopilot: boarding time is clamped; nothing waits for a reveal ───────────────────────────
do $$
declare src text; out text;
begin
  src := pg_get_functiondef('_autopilot(uuid)'::regprocedure);
  if position('_boarding_secs' in src) = 0 then
    out := replace(src, '_secs(coalesce(_cfg(v_ev, ''boarding_seconds''), 18))', '_secs(_boarding_secs(v_ev))');
    if out = src then raise exception 'autopilot patch (boarding) did not apply'; end if;
    src := out;
    out := replace(src, 'elsif v_pos = 5 + v_n and _cfg(v_ev, ''auto_reveal'') = 1 then', 'elsif v_pos = 5 + v_n then');
    if out = src then raise exception 'autopilot patch (reveal) did not apply'; end if;
    src := out;
    out := replace(src, 'elsif v_pos = 6 + v_n and _cfg(v_ev, ''auto_reveal'') = 1 then', 'elsif v_pos = 6 + v_n then');
    if out = src then raise exception 'autopilot patch (grand) did not apply'; end if;
    src := out;
    -- log a finale step once, not on every tick while a map waits for the others
    out := replace(src, 'if (v_pos < 5 + v_n or _cfg(v_ev, ''auto_reveal'') = 1) or (select grand_revealed from events where id = v_ev) then',
      'if v_pos < 6 + v_n or (v_pos = 6 + v_n and (select grand_revealed from events where id = v_ev)) then');
    if out = src then raise exception 'autopilot patch (log) did not apply'; end if;
    execute out;
  end if;
  src := pg_get_functiondef('_auto_resync(uuid)'::regprocedure);
  if position('_boarding_secs' in src) = 0 then
    out := replace(src, '_secs(coalesce(_cfg(a.event_id, ''boarding_seconds''), 18))', '_secs(_boarding_secs(a.event_id))');
    if out = src then raise exception 'auto_resync patch did not apply'; end if;
    execute out;
  end if;
end $$;

create or replace function _auto_step_name(p_pos int, p_n int) returns text language sql immutable as $$
  select case when p_pos <= 0 then 'Finale entry round' when p_pos = 1 then 'Exchange round'
    when p_pos <= 1 + p_n then 'Finale battle ' || p_pos when p_pos = 2 + p_n then 'Final lockdown'
    when p_pos = 3 + p_n then 'Final code' when p_pos = 4 + p_n then 'Results'
    when p_pos = 5 + p_n then 'Champion and runner-up' when p_pos = 6 + p_n then 'Grand champion' else 'Match complete' end
$$;

-- ── the projector ──────────────────────────────────────────────────────────
do $$ begin
  if to_regprocedure('spectator_state_v1030(text)') is null then alter function spectator_state(text) rename to spectator_state_v1030; end if;
end $$;
create or replace function spectator_state(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb; v_pod jsonb;
begin
  v := spectator_state_v1030(p_token);
  if jsonb_typeof(v) <> 'object' or v -> 'arena' is null then return v; end if;
  v_pod := _podium(v -> 'results');
  v := v || jsonb_build_object('podium', v_pod, 'results', v_pod);
  if jsonb_typeof(v -> 'grand') = 'array' then v := v || jsonb_build_object('grand', _podium(v -> 'grand')); end if;
  if v -> 'arena' ->> 'phase' in ('results', 'ended') then
    -- only the top two are announced: no scores or places for anyone else
    v := v - 'leaderboard';
    if jsonb_typeof(v -> 'squads') = 'array' then
      v := jsonb_set(v, '{squads}', (select coalesce(jsonb_agg(s - 'points' - 'final_points' - 'rank' order by o), '[]'::jsonb)
                                       from jsonb_array_elements(v -> 'squads') with ordinality as x(s, o)));
    end if;
  end if;
  return v;
end $$;

-- ── the phones ─────────────────────────────────────────────────────────────
do $$ begin
  if to_regprocedure('_player_state_v1030(text)') is null then alter function player_state(text) rename to _player_state_v1030; end if;
end $$;
create or replace function player_state(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb; v_pod jsonb; v_me jsonb; v_num jsonb;
begin
  v := _player_state_v1030(p_token);
  if jsonb_typeof(v) <> 'object' or v -> 'arena' is null then return v; end if;
  if jsonb_typeof(v -> 'results') = 'array' then
    v_num := v -> 'team' -> 'number';
    select e into v_me from jsonb_array_elements(v -> 'results') e where e -> 'number' = v_num limit 1;
    v_pod := _podium(v -> 'results');
    v := v || jsonb_build_object('podium', v_pod, 'results', v_pod,
      -- this squad's own numbers; a place only if it is on the podium
      'mine', jsonb_build_object('points', v_me -> 'points', 'missions', v_me -> 'missions', 'battles', v_me -> 'battles',
        'rank', (select e -> 'rank' from jsonb_array_elements(v_pod) e where e -> 'number' = v_num limit 1)));
  end if;
  if v -> 'arena' ->> 'phase' in ('results', 'ended') then v := v - 'leaderboard'; end if;
  return v;
end $$;

-- ── memories: the runner-up is marked too ──────────────────────────────────────────────────────────
do $$ begin
  if to_regprocedure('_my_memories_v1030(text)') is null then alter function my_memories(text) rename to _my_memories_v1030; end if;
end $$;
create or replace function my_memories(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare m jsonb; p players; t teams; a arenas; v_pos int; v_ach jsonb;
begin
  m := _my_memories_v1030(p_token);
  p := _auth_player(p_token);
  select * into t from teams where id = p.team_id;
  select * into a from arenas where id = t.arena_id;
  if a.winner_revealed and a.phase in ('results', 'ended') then
    select (e ->> 'rank')::int into v_pos from jsonb_array_elements(coalesce(_podium(a.results), '[]'::jsonb)) e
     where e ->> 'id' = t.id::text;
  end if;
  -- the same two squads the projector shows, in the same order
  select coalesce(jsonb_agg(x order by o), '[]'::jsonb) into v_ach
    from jsonb_array_elements(coalesce(m -> 'achievements', '[]'::jsonb)) with ordinality as e(x, o)
   where x #>> '{}' not in ('🏆 Champions', '🥈 Runners-up');
  if v_pos = 1 then v_ach := '["🏆 Champions"]'::jsonb || v_ach;
  elsif v_pos = 2 then v_ach := '["🥈 Runners-up"]'::jsonb || v_ach;
  end if;
  return jsonb_set(jsonb_set(m, '{achievements}', v_ach), '{team,rank}', coalesce(to_jsonb(v_pos), 'null'::jsonb));
end $$;

-- ── events that already exist ───────────────────────────────────────────────────────────────────
update events set settings = settings || '{"auto_reveal": 1}'::jsonb where settings ->> 'auto_reveal' is distinct from '1' and settings ? 'auto_reveal';
update events set settings = settings - 'boarding_seconds'
 where settings ? 'boarding_seconds' and not coalesce((settings ->> 'boarding_seconds')::numeric between 2 and 5, false);
-- a boarding countdown that is already running keeps to the new limit
update arenas a set auto_next_at = least(a.auto_next_at, now() + _secs(_boarding_secs(a.event_id)))
 where a.phase = 'boarding' and a.autopilot and a.auto_next_at is not null;
-- results that were waiting for a host
do $$
declare r record;
begin
  for r in select id, event_id from arenas where results_locked and not winner_revealed loop
    perform _reveal_now(r.event_id, r.id);
  end loop;
end $$;

-- ── execute rights ─────────────────────────────────────────────────────────
revoke all on function _defaults_v1030(), _auto_preset_v1030(text), host_settings_v1030(text, jsonb), _host_exec_v1030(uuid, uuid, text, jsonb, text),
  spectator_state_v1030(text), _player_state_v1030(text), _my_memories_v1030(text), _boarding_secs(uuid), _podium(jsonb), _reveal_now(uuid, uuid),
  _defaults(), _auto_preset(text), _host_exec(uuid, uuid, text, jsonb, text), _auto_step_name(int, int), _autopilot(uuid), _auto_resync(uuid) from public;
do $$ begin
  execute 'revoke all on function _defaults_v1030(), _auto_preset_v1030(text), host_settings_v1030(text, jsonb), _host_exec_v1030(uuid, uuid, text, jsonb, text),
    spectator_state_v1030(text), _player_state_v1030(text), _my_memories_v1030(text), _boarding_secs(uuid), _podium(jsonb), _reveal_now(uuid, uuid),
    _defaults(), _auto_preset(text), _host_exec(uuid, uuid, text, jsonb, text), _auto_step_name(int, int), _autopilot(uuid), _auto_resync(uuid) from anon, authenticated';
exception when undefined_object then null; end $$;
revoke all on function host_settings(text, jsonb), spectator_state(text), player_state(text), my_memories(text) from public;
do $$ begin
  execute 'grant execute on function host_settings(text, jsonb), spectator_state(text), player_state(text), my_memories(text) to anon, authenticated';
exception when undefined_object then null; end $$;
