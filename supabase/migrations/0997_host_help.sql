-- 0997 · Help desk: captains ask the host questions from their phone, the host answers from the console.
-- Before roles are dealt (lobby, boarding) any player may ask; once a squad has a captain, only the captain.
-- The host can also send one message to every captain at once (team_id null).
-- Also: player_state tells the phone whether this is a Segue event (no Teams buttons there).

create table if not exists host_help (
  id bigserial primary key,
  event_id uuid not null references events(id) on delete cascade,
  team_id uuid references teams(id) on delete cascade,      -- null = host message to every captain
  player_id uuid references players(id) on delete set null,
  from_host boolean not null default false,
  name text,
  body text not null,
  at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists host_help_event on host_help(event_id, id);
create index if not exists host_help_team on host_help(team_id, id);
alter table host_help enable row level security;
revoke all on host_help from public;
do $$ begin execute 'revoke all on host_help from anon, authenticated'; exception when undefined_object then null; end $$;

-- may this player write to the host?
create or replace function _help_ok(p players) returns boolean
language sql stable set search_path = public as $$
  select coalesce(p.role = 'captain', false) or coalesce(p.role2 = 'captain', false)
      or not exists (select 1 from players q where q.team_id = p.team_id and q.active and (q.role = 'captain' or q.role2 = 'captain'))
$$;

create or replace function help_send(p_token text, p_body text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p players; t teams; v_body text := trim(coalesce(p_body, '')); v_id bigint;
begin
  p := _auth_player(p_token);
  select * into t from teams where id = p.team_id;
  if not _help_ok(p) then raise exception 'NOT_CAPTAIN'; end if;
  if char_length(v_body) < 1 or char_length(v_body) > 280 then raise exception 'BAD_MESSAGE'; end if;
  if (select count(*) from host_help where team_id = t.id and not from_host and at > now() - interval '30 seconds') >= 3 then
    raise exception 'SLOW_DOWN';
  end if;
  insert into host_help(event_id, team_id, player_id, from_host, name, body)
  values (t.event_id, t.id, p.id, false, p.display_name, v_body) returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;

-- the squad's thread with the host, plus the host's messages to every captain
create or replace function help_thread(p_token text, p_after bigint default 0) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p players; t teams;
begin
  p := _auth_player(p_token);
  select * into t from teams where id = p.team_id;
  return jsonb_build_object('ok', _help_ok(p), 'messages', (
    select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'host', h.from_host, 'all', h.team_id is null,
             'name', case when h.from_host then 'Host' else h.name end, 'me', h.player_id = p.id, 'body', h.body, 'at', h.at) order by h.id), '[]'::jsonb)
      from (select * from host_help h
             where h.event_id = t.event_id and (h.team_id = t.id or (h.team_id is null and h.from_host)) and h.id > coalesce(p_after, 0)
             order by h.id desc limit 60) h));
end $$;

-- phones learn about host replies through their regular state refresh
do $$ begin
  if to_regprocedure('_player_state_v17(text)') is null then
    alter function player_state(text) rename to _player_state_v17;
  end if;
end $$;
revoke all on function _player_state_v17(text) from public;
do $$ begin execute 'revoke all on function _player_state_v17(text) from anon'; exception when undefined_object then null; end $$;

create or replace function player_state(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb; p players; t teams;
begin
  v := _player_state_v17(p_token);
  if jsonb_typeof(v) <> 'object' then return v; end if;
  select * into p from players where session_hash = _hash(p_token) and active limit 1;
  if p.id is null then return v; end if;
  select * into t from teams where id = p.team_id;
  return v || jsonb_build_object(
    'segue', _cfg(t.event_id, 'segue') = 1,
    'help', jsonb_build_object('ok', _help_ok(p),
      'last', (select max(id) from host_help h where h.event_id = t.event_id and h.from_host and (h.team_id = t.id or h.team_id is null))));
end $$;
grant execute on function player_state(text) to anon;

-- ── host side ────────────────────────────────────────────────────────────────
create or replace function host_help_inbox(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_ev uuid;
begin
  v_ev := _auth_host(p_token);
  return jsonb_build_object(
    'unread', (select count(*) from host_help where event_id = v_ev and not from_host and read_at is null),
    'threads', (select coalesce(jsonb_agg(x order by (x ->> 'unread')::int > 0 desc, x ->> 'last_at' desc), '[]'::jsonb) from (
      select jsonb_build_object(
        'team_id', t.id, 'number', t.number, 'name', t.name,
        'map', (select a.name from arenas a where a.id = t.arena_id),
        'captain', (select display_name from players q where q.team_id = t.id and q.active and (q.role = 'captain' or q.role2 = 'captain') limit 1),
        'unread', (select count(*) from host_help h where h.team_id = t.id and not h.from_host and h.read_at is null),
        'last_at', (select max(at) from host_help h where h.team_id = t.id),
        'messages', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'host', m.from_host, 'name', m.name, 'body', m.body, 'at', m.at) order by m.id), '[]'::jsonb)
                       from (select * from host_help h where h.team_id = t.id order by h.id desc limit 40) m)) as x
        from teams t where t.event_id = v_ev and exists (select 1 from host_help h where h.team_id = t.id)) s),
    'broadcasts', (select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'body', h.body, 'at', h.at) order by h.id), '[]'::jsonb)
                     from (select * from host_help where event_id = v_ev and team_id is null order by id desc limit 20) h));
end $$;

create or replace function host_help_reply(p_token text, p_team uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_ev uuid; v_body text := trim(coalesce(p_body, '')); v_id bigint;
begin
  v_ev := _auth_host(p_token);
  if char_length(v_body) < 1 or char_length(v_body) > 400 then raise exception 'BAD_MESSAGE'; end if;
  if p_team is not null and not exists (select 1 from teams where id = p_team and event_id = v_ev) then raise exception 'NOT_FOUND'; end if;
  insert into host_help(event_id, team_id, from_host, name, body) values (v_ev, p_team, true, 'Host', v_body) returning id into v_id;
  if p_team is not null then
    update host_help set read_at = now() where team_id = p_team and not from_host and read_at is null;
  end if;
  return jsonb_build_object('id', v_id);
end $$;

create or replace function host_help_read(p_token text, p_team uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_ev uuid;
begin
  v_ev := _auth_host(p_token);
  update host_help set read_at = now() where event_id = v_ev and team_id = p_team and not from_host and read_at is null;
  return jsonb_build_object('ok', true);
end $$;

-- the console's badge
do $$ begin
  if to_regprocedure('_host_overview_v17(text)') is null then
    alter function host_overview(text) rename to _host_overview_v17;
  end if;
end $$;
revoke all on function _host_overview_v17(text) from public;
do $$ begin execute 'revoke all on function _host_overview_v17(text) from anon'; exception when undefined_object then null; end $$;
create or replace function host_overview(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb; v_ev uuid;
begin
  v := _host_overview_v17(p_token);
  v_ev := (v -> 'event' ->> 'id')::uuid;
  return v || jsonb_build_object('help_unread', (select count(*) from host_help where event_id = v_ev and not from_host and read_at is null));
end $$;

revoke all on function _help_ok(players) from public;
grant execute on function help_send(text, text), help_thread(text, bigint), host_help_inbox(text),
  host_help_reply(text, uuid, text), host_help_read(text, uuid), host_overview(text) to anon;
