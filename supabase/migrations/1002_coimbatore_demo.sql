-- 1002 · Demo matches on either map: demo_create(maps, squads, length, campus)
do $$
declare src text;
begin
  if to_regprocedure('demo_create(integer,integer,text,text)') is not null then return; end if;
  src := pg_get_functiondef('demo_create(integer,integer,text)'::regprocedure);
  src := replace(src, 'p_length text DEFAULT ''quick''::text)', 'p_length text DEFAULT ''quick''::text, p_campus text DEFAULT NULL::text)');
  src := replace(src, 'update events set demo = true where id = v_ev;',
    'update events set demo = true where id = v_ev;
  if p_campus = ''coimbatore'' then
    update events set settings = settings || ''{"campus": 1}''::jsonb || coalesce((select cs.settings from campus_settings cs where cs.campus = ''coimbatore''), ''{}''::jsonb), name = ''Demo match · Operation Coimbatore'' where id = v_ev;
    perform _use_campus(v_ev);
  end if;');
  drop function demo_create(integer, integer, text);
  execute src;
end $$;
grant execute on function demo_create(integer, integer, text, text) to anon;
