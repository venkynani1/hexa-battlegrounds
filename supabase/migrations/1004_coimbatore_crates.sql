-- 1004 · Operation Coimbatore: more loot. Every place on the Coimbatore map gets its own cluster of crates
-- (ammo, medkits, shields, a gun or armour) right next to it, once per match, on top of the usual scattered
-- loot — and the scattered loot itself is 2.5× Siruseri's (the map is bigger). Siruseri is unchanged.
update campus_settings set settings = settings || jsonb_build_object(
  'loot_vest1', 15, 'loot_vest2', 10, 'loot_vest3', 5, 'loot_gun_ar', 13, 'loot_jammer', 8, 'loot_gun_smg', 13,
  'loot_helmet1', 15, 'loot_helmet2', 10, 'loot_helmet3', 5, 'loot_ammo_light', 35, 'loot_ammo_rifle', 35, 'loot_ammo_shell', 20,
  'loot_gun_sniper', 5, 'loot_gun_shotgun', 10, 'pickup_medkit', 48, 'pickup_shield', 24, 'pickup_coins', 24)
 where campus = 'coimbatore';
-- events already set to Coimbatore pick the new numbers up too (unless the host changed them)
update events e set settings = e.settings || (select jsonb_object_agg(k, v) from jsonb_each((select settings from campus_settings where campus = 'coimbatore')) s(k, v)
                                              where k like 'loot\_%' or k like 'pickup\_%')
 where coalesce((e.settings ->> 'campus')::int, 0) = 1;

do $$ begin
  if to_regprocedure('_spawn_pickups_v1004(uuid)') is null then alter function _spawn_pickups(uuid) rename to _spawn_pickups_v1004; end if;
end $$;
create or replace function _spawn_pickups(p_arena uuid) returns int
language plpgsql as $$
declare v_n int; a arenas; l record; b buildings; v_near int; k text; i int; ang float8; rad float8; px float8; py float8;
  kinds text[] := array['ammo_light', 'medkit', 'ammo_rifle', 'shield', 'gun_smg', 'ammo_shell', 'vest1', 'gun_ar', 'helmet1', 'gun_shotgun'];
begin
  v_n := _spawn_pickups_v1004(p_arena);
  select * into a from arenas where id = p_arena;
  if _use_campus(a.event_id) <> 'coimbatore' then return v_n; end if;
  for l in select * from locations loc where loc.enabled and loc.kind not in ('start', 'stairs')
             and not (loc.building is not null and _sealed(p_arena, loc.building, loc.level)) loop
    -- crates ever placed at this place this match (taken ones count: a place is stocked once)
    select count(*) into v_near from pickups p where p.arena_id = p_arena and p.level = coalesce(l.level, 0)
       and abs(p.x - l.x) < 0.005 and abs(p.y - l.y) < 0.005;
    for i in 1 .. greatest(0, 4 - v_near) loop
      k := kinds[1 + floor(random() * array_length(kinds, 1))::int];
      ang := random() * 2 * pi(); rad := 0.0014 + random() * 0.0028;
      px := l.x + cos(ang) * rad; py := l.y + sin(ang) * rad;
      if coalesce(l.level, 0) > 0 then
        select * into b from buildings where id = l.building;
        px := greatest(b.x0 + 0.002, least(b.x1 - 0.002, px)); py := greatest(b.y0 + 0.002, least(b.y1 - 0.002, py));
      end if;
      insert into pickups(arena_id, kind, x, y, level, bldg)
      values (p_arena, k, greatest(0.01, least(0.99, px)), greatest(0.01, least(0.99, py)), coalesce(l.level, 0), case when coalesce(l.level, 0) > 0 then l.building end);
      v_n := v_n + 1;
    end loop;
  end loop;
  return v_n;
end $$;
revoke all on function _spawn_pickups_v1004(uuid) from public;
revoke all on function _spawn_pickups(uuid) from public;
do $$ begin execute 'revoke all on function _spawn_pickups_v1004(uuid) from anon'; execute 'revoke all on function _spawn_pickups(uuid) from anon'; exception when undefined_object then null; end $$;
