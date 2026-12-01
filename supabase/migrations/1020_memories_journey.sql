-- 1020 · Memories: the squad's journey
--  my_memories(p_token) gains one key, `journey`, with everything a player wants to keep from the match:
--    pass      the entry / boarding pass (passenger, squad, role, flight, gate, seat, boarding time)
--    zones     one entry per match phase the squad played through, each with the challenges the squad
--              SOLVED in it (title, category, place, points, time, hint used) and a count of the failed ones
--    places    the places the squad visited, in order of the first visit
--    duels     gunfights that ended in a knock-out (opponent squad + result)
--    airdrops  crates the squad claimed
--    finale    the synchronized finale rounds the squad played
--    summary   counts for the page and the LinkedIn post
--  Nothing here is secret: titles, categories and place names are what the squad saw on its own phones.
--  Answers, clues, hints and other squads' missions are never read.
--
--  How a challenge finds its zone
--   1. From now on every mission is stamped with the match phase it ENDED in (`played_phase`, set by a
--      trigger when its status leaves 'active'). That is exact, even when a phase changes in the same tick.
--   2. Matches played before this migration have no stamp: the phase is worked out from the public feed
--      (`phase.started` events, which carry the wall-clock time each phase began) against the time the
--      mission was solved / ran out.
--   3. If a match has neither (the feed was wiped), its challenges are listed under one "Whole match" zone.
--  The time window of each zone also comes from the `phase.started` feed events.
--
--  Places: `team_visits` is filled by a trigger whenever a squad's location changes (first visit only).
--  For older matches the list is completed from the feed (landings, arrivals) and the places of the
--  squad's own missions.

-- ── stamp: the phase a mission ended in ────────────────────────────────────
alter table mission_instances add column if not exists played_phase int;

create or replace function _mi_stamp_phase() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.played_phase is null and new.status in ('solved', 'failed', 'expired') then
    select case when a.phase = 'finale' then 5 else a.match_phase end into new.played_phase from arenas a where a.id = new.arena_id;
  end if;
  return new;
end $$;
drop trigger if exists mi_stamp_phase on mission_instances;
create trigger mi_stamp_phase before update of status on mission_instances
  for each row when (old.status = 'active' and new.status <> 'active') execute function _mi_stamp_phase();

-- ── places a squad has been to ─────────────────────────────────────────────
create table if not exists team_visits (
  team_id uuid not null references teams(id) on delete cascade,
  location_id text not null,
  first_at timestamptz not null default now(),
  seq bigserial,
  primary key (team_id, location_id)
);
alter table team_visits enable row level security;
revoke all on team_visits from public;
do $$ begin execute 'revoke all on team_visits from anon, authenticated'; exception when undefined_object then null; end $$;

create or replace function _team_visit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.location_id is not null then
    insert into team_visits(team_id, location_id) values (new.id, new.location_id) on conflict do nothing;
  elsif old.dropped and not new.dropped then
    delete from team_visits where team_id = new.id;   -- the arena was reset for a rehearsal
  end if;
  return null;
end $$;
drop trigger if exists team_visit on teams;
create trigger team_visit after update of location_id on teams
  for each row when (new.location_id is distinct from old.location_id) execute function _team_visit();

-- ── labels ─────────────────────────────────────────────────────────────────
create or replace function _phase_label(p_phase int) returns text
language sql immutable as $$
  select case p_phase when 0 then 'Deployment' when 1 then 'Exploration' when 2 then 'First Contact'
    when 3 then 'Conflict & Intelligence' when 4 then 'Final Convergence' when 5 then 'The Finale' else 'Whole match' end $$;

-- ── the journey of one player's squad ──────────────────────────────────────
create or replace function _memories_journey(p players) returns jsonb
language plpgsql stable set search_path = public as $$
declare t teams; a arenas; e events; v_role text; v_seat text; v_end timestamptz;
  v_zones jsonb; v_places jsonb; v_duels jsonb; v_air jsonb; v_fin jsonb; v_pass jsonb;
begin
  select * into t from teams where id = p.team_id;
  select * into a from arenas where id = t.arena_id;
  select * into e from events where id = t.event_id;
  v_role := coalesce(p.role, p.orig_role);
  -- the seat printed on the boarding pass (squad row + a letter by joining order; the id breaks ties)
  v_seat := lpad(t.number::text, 2, '0') || chr(65 + greatest(0, (select count(*)::int from players q where q.team_id = t.id and q.active and (q.joined_at, q.id) < (p.joined_at, p.id))) % 6);
  v_pass := jsonb_build_object(
    'passenger', p.display_name, 'squad', t.number, 'squad_name', t.name, 'role', v_role,
    'flight', 'HX 26' || a.number, 'map', a.number, 'gate', a.number::text, 'seat', v_seat,
    'boarding_at', coalesce(a.shuttle_departed_at, a.play_started_at),
    'landed_at', coalesce(t.land_at, a.play_started_at),
    'event', e.name);
  select min(f.at) into v_end from game_feed f where f.arena_id = a.id and f.type = 'results.locked';

  with ph as (   -- when each match phase began (public feed)
    select (f.payload ->> 'phase')::int as phase, min(f.at) as at
      from game_feed f where f.arena_id = a.id and f.type = 'phase.started' and f.payload ->> 'phase' ~ '^[0-5]$' group by 1),
  m as (
    select mi.id, mi.kind, mi.status, mi.location_id, mi.points_awarded, mi.solved_at, mi.started_at, mt.title, mt.category, mt.difficulty,
           (mi.hint_used or mi.revealed <> '{}'::jsonb) as hint,
           coalesce(mi.played_phase,
                    (select x.phase from ph x where x.at <= coalesce(mi.solved_at, mi.deadline, mi.started_at) order by x.at desc, x.phase desc limit 1),
                    (select x.phase from ph x order by x.at, x.phase limit 1), -1) as stage
      from mission_instances mi join mission_templates mt on mt.id = mi.template_id
     where mi.team_id = t.id and mi.status in ('solved', 'failed', 'expired')),
  st as (
    select phase, at from ph
    union all
    select s.stage, null::timestamptz from (select distinct stage from m) s where s.stage not in (select phase from ph)),
  win as (
    select st.phase, st.at as from_at, lead(st.at) over (order by st.phase) as to_at from st)
  select coalesce(jsonb_agg(jsonb_build_object(
      'stage', case when w.phase < 0 then null else w.phase end,
      'label', _phase_label(w.phase),
      'from', w.from_at, 'to', coalesce(w.to_at, case when w.from_at is not null then v_end end),
      'ring', (select max((f.payload ->> 'stage')::int) from game_feed f
                where f.arena_id = a.id and f.type = 'zone.collapsed' and f.payload ->> 'stage' ~ '^[0-9]+$' and (w.to_at is null or f.at < w.to_at)),
      'solved', (select coalesce(jsonb_agg(jsonb_build_object(
                     'title', m.title, 'category', m.category, 'kind', m.kind, 'difficulty', m.difficulty,
                     'place', l.name, 'building', b.name, 'floor', l.floor,
                     'points', m.points_awarded, 'at', m.solved_at, 'hint', m.hint) order by m.solved_at, m.started_at, m.id), '[]'::jsonb)
                   from m left join locations l on l.id = m.location_id left join buildings b on b.id = l.building
                  where m.stage = w.phase and m.status = 'solved'),
      'failed', (select count(*)::int from m where m.stage = w.phase and m.status <> 'solved'),
      'points', (select coalesce(sum(m.points_awarded), 0)::int from m where m.stage = w.phase and m.status = 'solved')
    ) order by w.phase), '[]'::jsonb)
    into v_zones from win w;

  with v as (
    select tv.location_id, tv.first_at as at, tv.seq from team_visits tv where tv.team_id = t.id
    union all   -- older matches: landings and arrivals from the public feed …
    select f.payload ->> 'location', f.at, null from game_feed f
     where f.arena_id = a.id and f.type in ('squad.landed', 'squad.arrived') and f.payload ->> 'team' = t.number::text and f.payload ->> 'location' is not null
    union all   -- … and the places of the squad's own missions
    select mi.location_id, mi.started_at, null from mission_instances mi where mi.team_id = t.id and mi.location_id is not null and mi.status <> 'cancelled'),
  d as (select v.location_id, min(v.at) as at, min(v.seq) as seq from v group by 1)
  select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'kind', l.kind, 'building', b.name, 'floor', l.floor,
                                               'x', round(l.x::numeric, 4), 'y', round(l.y::numeric, 4), 'at', d.at)
                            order by d.at, d.seq nulls last, l.name), '[]'::jsonb)
    into v_places
    from d join locations l on l.id = d.location_id left join buildings b on b.id = l.building;

  select coalesce(jsonb_agg(x.j order by x.at), '[]'::jsonb) into v_duels from (
    select f.at, jsonb_build_object(
             'opponent', case when f.payload ->> 'by' = t.number::text then (f.payload ->> 'team')::int else (f.payload ->> 'by')::int end,
             'opponent_name', (select o.name from teams o where o.arena_id = a.id
                                and o.number::text = case when f.payload ->> 'by' = t.number::text then f.payload ->> 'team' else f.payload ->> 'by' end),
             'result', case when f.payload ->> 'by' = t.number::text then 'won' else 'lost' end, 'at', f.at) as j
      from game_feed f
     where f.arena_id = a.id and f.type = 'squad.knocked' and t.number::text in (f.payload ->> 'by', f.payload ->> 'team')
       and f.payload ->> 'by' ~ '^[0-9]+$' and f.payload ->> 'team' ~ '^[0-9]+$'
    union all
    select bt.resolved_at, jsonb_build_object(
             'opponent', o.number, 'opponent_name', o.name,
             'result', case when bt.winner_id = t.id then 'won' when bt.winner_id is null then 'draw' else 'lost' end, 'at', bt.resolved_at)
      from battles bt join teams o on o.id = case when bt.attacker_id = t.id then bt.defender_id else bt.attacker_id end
     where bt.arena_id = a.id and bt.status = 'resolved' and t.id in (bt.attacker_id, bt.defender_id)
     order by 1 limit 20) x;

  select coalesce(jsonb_agg(jsonb_build_object('tier', d.tier, 'place', l.name, 'at', d.claimed_at) order by d.claimed_at), '[]'::jsonb)
    into v_air from airdrops d left join locations l on l.id = d.location_id where d.claimed_by = t.id;

  select coalesce(jsonb_agg(jsonb_build_object('stage', sr.stage, 'kind', mi.kind, 'title', mt.title, 'won', mi.status = 'solved',
                                               'points', mi.points_awarded, 'at', coalesce(mi.solved_at, mi.started_at)) order by sr.started_at, mi.started_at), '[]'::jsonb)
    into v_fin
    from mission_instances mi join sync_rounds sr on sr.id = mi.sync_round_id join mission_templates mt on mt.id = mi.template_id
   where mi.team_id = t.id and mi.status in ('solved', 'failed', 'expired');

  return jsonb_build_object('pass', v_pass, 'zones', v_zones, 'places', v_places, 'duels', v_duels, 'airdrops', v_air, 'finale', v_fin,
    'summary', jsonb_build_object(
      'zones', jsonb_array_length(v_zones),
      'solved', (select coalesce(sum(jsonb_array_length(z -> 'solved')), 0)::int from jsonb_array_elements(v_zones) z),
      'failed', (select coalesce(sum((z ->> 'failed')::int), 0)::int from jsonb_array_elements(v_zones) z),
      'places', jsonb_array_length(v_places),
      'duels_won', (select count(*)::int from jsonb_array_elements(v_duels) x where x ->> 'result' = 'won'),
      'finale_won', (select count(*)::int from jsonb_array_elements(v_fin) x where (x ->> 'won')::boolean)));
end $$;

-- ── my_memories: the same answer as before + `journey` ─────────────────────
do $$ begin
  if to_regprocedure('_my_memories_v1020(text)') is null then alter function my_memories(text) rename to _my_memories_v1020; end if;
end $$;
create or replace function my_memories(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb; p players; j jsonb;
begin
  v := _my_memories_v1020(p_token);
  begin
    p := _auth_player(p_token);
    j := _memories_journey(p);
  exception when others then j := null;   -- the journey is a bonus: the page still works without it
  end;
  return v || jsonb_build_object('journey', j);
end $$;

revoke all on function _my_memories_v1020(text), _memories_journey(players), _phase_label(int), _mi_stamp_phase(), _team_visit() from public;
do $$ begin execute 'revoke all on function _my_memories_v1020(text), _memories_journey(players), _phase_label(int), _mi_stamp_phase(), _team_visit() from anon'; exception when undefined_object then null; end $$;
revoke all on function my_memories(text) from public;
grant execute on function my_memories(text) to anon;
