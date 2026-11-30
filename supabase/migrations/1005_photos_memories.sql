-- 1005 · Squad photoshoot, memories and more game lengths
--  • Game lengths 45, 60, 75, 90, 105 and 120 minutes (45 / 75 / 105 are new). The length chosen at event
--    creation paces every phase, the zone, airdrops, lockdowns and the finale.
--  • Results reveal by themselves on the projector unless the event asks the host to reveal them
--    (auto_reveal = 0). New events are created with auto_reveal = 1.
--  • Squad photo: the captain (or anyone before roles are dealt) takes or uploads a group photo with the
--    consent of everyone pictured; it syncs to every squad phone, the projector and the results. A squad
--    may decline and keep its illustrated emblem. A photo is never required to start.
--  • my_memories: everything a player needs for the "Download memories" page after the match.

-- ── lengths ────────────────────────────────────────────────────────────────
do $$ begin
  if to_regprocedure('_auto_preset_v1005(text)') is null then alter function _auto_preset(text) rename to _auto_preset_v1005; end if;
end $$;
create or replace function _auto_preset(p_length text) returns jsonb
language sql immutable as $$
  select case p_length
    when '45' then _auto_preset_v1005('60') || jsonb_build_object(
      'phase_schedule', '2,8,15,22', 'finale_minute', 28, 'finale_battles', 2, 'zone_shrink', 40,
      'zone_warning', 40, 'airdrop_interval', 3, 'red_interval', 4, 'lock_interval', 140, 'lock_warning', 40,
      'recovery_seconds', 90, 'attack_cooldown', 65, 'protect_seconds', 90, 'boarding_seconds', 30, 'pickup_respawn', 65, 'game_minutes', 45)
    when '75' then _auto_preset_v1005('60') || jsonb_build_object(
      'phase_schedule', '3,14,26,38', 'finale_minute', 52, 'finale_battles', 3, 'zone_shrink', 60,
      'zone_warning', 55, 'airdrop_interval', 5, 'red_interval', 5, 'lock_interval', 200, 'lock_warning', 48,
      'recovery_seconds', 110, 'attack_cooldown', 80, 'protect_seconds', 110, 'boarding_seconds', 30, 'pickup_respawn', 80, 'game_minutes', 75)
    when '105' then _auto_preset_v1005('120') || jsonb_build_object(
      'phase_schedule', '4,20,38,56', 'finale_minute', 79, 'finale_battles', 4, 'zone_shrink', 80,
      'zone_warning', 70, 'airdrop_interval', 6, 'red_interval', 6, 'lock_interval', 260, 'lock_warning', 52,
      'recovery_seconds', 125, 'attack_cooldown', 95, 'protect_seconds', 125, 'boarding_seconds', 35, 'pickup_respawn', 95, 'game_minutes', 105)
    else _auto_preset_v1005(p_length)
  end
$$;
revoke all on function _auto_preset_v1005(text) from public;

-- the start buttons: accept the new lengths, keep the event's own reveal choice
do $$ begin
  if to_regprocedure('_host_online_start_v1005(text,text)') is null then alter function host_online_start(text, text) rename to _host_online_start_v1005; end if;
  if to_regprocedure('_host_online_auto_v1005(text,text,boolean)') is null then alter function host_online_auto(text, text, boolean) rename to _host_online_auto_v1005; end if;
end $$;
create or replace function host_online_start(p_token text, p_length text default 'standard') returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_ev uuid; v_len text := coalesce(nullif(p_length, ''), 'standard'); v_rev jsonb; r jsonb;
begin
  v_ev := _auth_host(p_token);
  select settings -> 'auto_reveal' into v_rev from events where id = v_ev;
  r := _host_online_start_v1005(p_token, case when v_len in ('45', '75') then '60' when v_len = '105' then '120' else v_len end);
  update events set settings = settings
      || case when v_len in ('45', '60', '75', '90', '105', '120') then _auto_preset(v_len) else '{}'::jsonb end
      || jsonb_build_object('auto_reveal', coalesce(v_rev, '1'::jsonb))
   where id = v_ev;
  return r;
end $$;
create or replace function host_online_auto(p_token text, p_length text default 'standard', p_on boolean default true) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_ev uuid; v_len text := coalesce(nullif(p_length, ''), 'standard'); v_rev jsonb;
begin
  v_ev := _auth_host(p_token);
  select settings -> 'auto_reveal' into v_rev from events where id = v_ev;
  perform _host_online_auto_v1005(p_token, case when v_len in ('45', '75') then '60' when v_len = '105' then '120' else v_len end, p_on);
  update events set settings = settings
      || case when coalesce(p_on, true) and v_len in ('45', '60', '75', '90', '105', '120') then _auto_preset(v_len) || jsonb_build_object('online_auto_length', v_len) else '{}'::jsonb end
      || jsonb_build_object('auto_reveal', coalesce(v_rev, '1'::jsonb))
   where id = v_ev;
  return host_online_summary(p_token);
end $$;
revoke all on function _host_online_start_v1005(text, text), _host_online_auto_v1005(text, text, boolean) from public;
do $$ begin execute 'revoke all on function _host_online_start_v1005(text, text), _host_online_auto_v1005(text, text, boolean) from anon'; exception when undefined_object then null; end $$;
grant execute on function host_online_start(text, text), host_online_auto(text, text, boolean) to anon;

-- ── squad photos ───────────────────────────────────────────────────────────
create table if not exists squad_photos (
  team_id uuid primary key references teams(id) on delete cascade,
  event_id uuid not null references events(id) on delete cascade,
  data text,                       -- data:image/jpeg;base64,… (about 300 KB), null when declined
  consent boolean not null default false,
  declined boolean not null default false,
  by_player uuid references players(id) on delete set null,
  by_name text,
  v int not null default 0,
  updated_at timestamptz not null default now()
);
create index if not exists squad_photos_event on squad_photos(event_id);
alter table squad_photos enable row level security;
revoke all on squad_photos from public;
do $$ begin execute 'revoke all on squad_photos from anon, authenticated'; exception when undefined_object then null; end $$;

create or replace function squad_photo_set(p_token text, p_data text, p_consent boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p players; t teams; v_v int;
begin
  p := _auth_player(p_token);
  select * into t from teams where id = p.team_id;
  if not _help_ok(p) then raise exception 'NOT_CAPTAIN'; end if;
  if p_data is not null then
    if not coalesce(p_consent, false) then raise exception 'PHOTO_CONSENT'; end if;
    if p_data !~ '^data:image/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$' then raise exception 'BAD_IMAGE'; end if;
    if length(p_data) > 900000 then raise exception 'IMAGE_TOO_BIG'; end if;
  end if;
  insert into squad_photos(team_id, event_id, data, consent, declined, by_player, by_name, v, updated_at)
  values (t.id, t.event_id, p_data, p_data is not null and p_consent, p_data is null, p.id, p.display_name, 1, now())
  on conflict (team_id) do update set data = excluded.data, consent = excluded.consent, declined = excluded.declined,
    by_player = excluded.by_player, by_name = excluded.by_name, v = squad_photos.v + 1, updated_at = now()
  returning v into v_v;
  if t.arena_id is not null then
    begin
      perform _feed(t.arena_id, case when p_data is null then 'squad.emblem' else 'squad.photo' end, jsonb_build_object('team', t.number, 'name', t.name));
    exception when others then null;
    end;
  end if;
  return jsonb_build_object('v', v_v, 'has', p_data is not null);
end $$;

-- the picture itself, by squad id (an unguessable id that only squad phones, the projector and the
-- results carry); only consented photos are ever served
create or replace function squad_photo(p_team uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('v', v, 'data', data) from squad_photos where team_id = p_team and consent and data is not null),
                  jsonb_build_object('v', 0, 'data', null))
$$;

create or replace function _photo_info(p_team uuid) returns jsonb
language sql stable set search_path = public as $$
  select coalesce((select jsonb_build_object('v', v, 'has', consent and data is not null, 'declined', declined, 'by', by_name)
                     from squad_photos where team_id = p_team), jsonb_build_object('v', 0, 'has', false, 'declined', false))
$$;

-- every squad phone learns the photo version (and whether it may change it)
do $$ begin
  if to_regprocedure('_player_state_v1005(text)') is null then alter function player_state(text) rename to _player_state_v1005; end if;
end $$;
create or replace function player_state(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb; p players;
begin
  v := _player_state_v1005(p_token);
  if jsonb_typeof(v) <> 'object' or v -> 'team' ->> 'id' is null then return v; end if;
  begin
    p := _auth_player(p_token);
    v := v || jsonb_build_object('photo', _photo_info((v -> 'team' ->> 'id')::uuid) || jsonb_build_object('can', _help_ok(p)));
  exception when others then null;
  end;
  return v;
end $$;

-- the projector: which squads have photos (lobby tiles, results), and who played in each squad at the end
do $$ begin
  if to_regprocedure('spectator_state_v1005(text)') is null then alter function spectator_state(text) rename to spectator_state_v1005; end if;
end $$;
create or replace function spectator_state(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb; v_arena uuid;
begin
  v := spectator_state_v1005(p_token);
  v_arena := (v -> 'arena' ->> 'id')::uuid;
  if v_arena is null then return v; end if;
  v := v || jsonb_build_object('photos', (
    select coalesce(jsonb_agg(jsonb_build_object('number', t.number, 'id', t.id, 'v', sp.v) order by t.number), '[]'::jsonb)
      from teams t join squad_photos sp on sp.team_id = t.id
     where t.arena_id = v_arena and sp.consent and sp.data is not null));
  if v -> 'arena' ->> 'phase' in ('results', 'ended') then
    v := v || jsonb_build_object('members', (
      select coalesce(jsonb_object_agg(t.number::text, (select coalesce(jsonb_agg(pl.display_name order by pl.joined_at), '[]'::jsonb)
                                                          from players pl where pl.team_id = t.id and pl.active)), '{}'::jsonb)
        from teams t where t.arena_id = v_arena and t.ready));
  end if;
  return v;
end $$;

-- ── memories ───────────────────────────────────────────────────────────────
create or replace function my_memories(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p players; t teams; a arenas; e events; v_rank int; v_of int; v_ach jsonb := '[]'::jsonb; v_role text; v_done boolean;
begin
  p := _auth_player(p_token);
  select * into t from teams where id = p.team_id;
  select * into a from arenas where id = t.arena_id;
  select * into e from events where id = t.event_id;
  perform _use_campus(e.id);
  select r.rnk, r.n into v_rank, v_of from (
    select x.id, rank() over (order by x.points desc, x.final_points desc, x.missions_completed desc, x.battle_wins desc) rnk, count(*) over () n
      from teams x where x.arena_id = t.arena_id and x.ready) r where r.id = t.id;
  v_role := coalesce(p.role, p.orig_role);
  v_done := a.phase in ('results', 'ended') and (a.winner_revealed or _cfg(e.id, 'auto_reveal') = 1 or e.demo);
  if not v_done then v_rank := null; end if;
  -- only the winner is announced (no ranking for anyone else)
  if v_rank = 1 then v_ach := v_ach || '["🏆 Champions"]'::jsonb; else v_rank := null; end if;
  if t.missions_completed >= 8 then v_ach := v_ach || '["🧠 Master decoders"]'::jsonb; elsif t.missions_completed >= 3 then v_ach := v_ach || '["🔓 Code breakers"]'::jsonb; end if;
  if coalesce(t.kills, 0) >= 3 then v_ach := v_ach || '["🎯 Sharpshooters"]'::jsonb; end if;
  if t.battle_wins >= 1 then v_ach := v_ach || '["⚔ Finale battle won"]'::jsonb; end if;
  if v_done and t.state <> 'eliminated' then v_ach := v_ach || '["🛡 Survived the zone"]'::jsonb; end if;
  if (select count(*) from airdrops d where d.claimed_by = t.id) > 0 then v_ach := v_ach || '["📦 Airdrop claimed"]'::jsonb; end if;
  if v_role is not null then v_ach := v_ach || jsonb_build_array('🎖 Played as ' || initcap(v_role)); end if;
  return jsonb_build_object(
    'event', jsonb_build_object('name', e.name, 'code', e.code, 'date', coalesce(a.play_started_at, e.created_at)),
    'campus', _cur_campus(),
    'me', jsonb_build_object('name', p.display_name, 'role', v_role),
    'team', jsonb_build_object('id', t.id, 'number', t.number, 'name', t.name, 'points', t.points, 'missions', t.missions_completed,
      'battles', t.battle_wins, 'kills', coalesce(t.kills, 0), 'rank', v_rank, 'of', v_of, 'map', a.number),
    'squad', (select coalesce(jsonb_agg(jsonb_build_object('name', q.display_name, 'role', coalesce(q.role, q.orig_role), 'me', q.id = p.id) order by q.joined_at), '[]'::jsonb)
                from players q where q.team_id = t.id and q.active),
    'photo', _photo_info(t.id),
    'achievements', v_ach,
    'finished', v_done);
end $$;

revoke all on function _player_state_v1005(text), spectator_state_v1005(text), _photo_info(uuid) from public;
do $$ begin execute 'revoke all on function _player_state_v1005(text), spectator_state_v1005(text), _photo_info(uuid) from anon'; exception when undefined_object then null; end $$;
revoke all on function squad_photo_set(text, text, boolean), squad_photo(uuid), my_memories(text), player_state(text), spectator_state(text) from public;
grant execute on function squad_photo_set(text, text, boolean), squad_photo(uuid), my_memories(text), player_state(text), spectator_state(text) to anon;
