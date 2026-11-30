-- 1006 · The 5-minute guided demo (/tour)
--  • demo_advance(token, phase): fast-forwards a demo match's clock until its first map reaches a phase
--    (boarding → shuttle → roles → play → finale → results), ticking the autopilot on the way (a few steps per
--    call: short requests suit the free hosting), so the tour
--    can show take-off, gameplay, the finale and the results inside five minutes. Demo events only.
--  • Coimbatore demos get Coimbatore's map settings (speeds, loot) — the 1002 patch could not reach an
--    already-patched demo_create.
--  • Demo results reveal by themselves.

create or replace function demo_advance(p_token text, p_phase text, p_max int default 10) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_ev uuid; a arenas; v_goal int; v_i int := 0;
  v_order text[] := array['lobby', 'boarding', 'shuttle', 'roles', 'play', 'finale', 'results', 'ended'];
begin
  v_ev := _auth_host(p_token);
  if not exists (select 1 from events where id = v_ev and demo) then raise exception 'NOT_DEMO'; end if;
  v_goal := array_position(v_order, p_phase);
  if v_goal is null then raise exception 'BAD_PHASE'; end if;
  perform _use_campus(v_ev);
  select * into a from arenas where event_id = v_ev order by number limit 1;
  while array_position(v_order, a.phase) < v_goal and v_i < least(60, greatest(1, coalesce(p_max, 10))) loop
    v_i := v_i + 1;
    if a.paused then update arenas set paused = false where id = a.id; end if;
    -- the finale is reached by the match clock; once there, battles and the reveal need a bigger push
    perform _shift_arena(a.id, -_secs(case when a.phase in ('finale', 'results') then 60 else 30 end));
    if a.phase = 'play' and p_phase in ('finale', 'results', 'ended') then
      update arenas set play_started_at = play_started_at - interval '3 minutes' where id = a.id;
    end if;
    perform _tick(a.id, true);
    select * into a from arenas where id = a.id;
  end loop;
  return jsonb_build_object('phase', a.phase, 'steps', v_i);
end $$;
revoke all on function demo_advance(text, text, int) from public;
grant execute on function demo_advance(text, text, int) to anon;

do $$
declare src text;
begin
  src := pg_get_functiondef('demo_create(integer,integer,text,text)'::regprocedure);
  if position('campus_settings' in src) = 0 then
    src := replace(src, 'update events set settings = settings || ''{"campus": 1}''::jsonb, name',
      'update events set settings = settings || ''{"campus": 1}''::jsonb || coalesce((select cs.settings from campus_settings cs where cs.campus = ''coimbatore''), ''{}''::jsonb), name');
  end if;
  if position('auto_reveal' in src) = 0 then
    src := replace(src, 'update events set demo = true where id = v_ev;',
      'update events set demo = true, settings = settings || ''{"auto_reveal": 1}''::jsonb where id = v_ev;');
  end if;
  execute src;
end $$;
grant execute on function demo_create(integer, integer, text, text) to anon;
