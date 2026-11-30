-- 1003 · Choosing Operation Coimbatore also applies its map settings (bigger map: slower squads, tighter arrival radius),
-- unless the host sets those values explicitly in the same call.
create table if not exists campus_settings (campus text primary key, settings jsonb not null);
do $$ begin
  if to_regprocedure('host_settings_v1003(text,jsonb)') is null then alter function host_settings(text, jsonb) rename to host_settings_v1003; end if;
end $$;
create or replace function host_settings(p_token text, p_settings jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb; extra jsonb; c text;
begin
  v := host_settings_v1003(p_token, p_settings);
  if p_settings ? 'campus' then
    c := _campus_name((p_settings ->> 'campus')::int);
    select settings into extra from campus_settings where campus = c;
    if extra is not null then
      update events set settings = settings || (select coalesce(jsonb_object_agg(k, val), '{}'::jsonb) from jsonb_each(extra) e(k, val) where not p_settings ? k)
       where id = _auth_host(p_token);
    end if;
  end if;
  return (select _defaults() || settings from events where id = _auth_host(p_token));
end $$;
revoke all on function host_settings_v1003(text, jsonb) from public;
do $$ begin execute 'revoke all on function host_settings_v1003(text, jsonb) from anon'; exception when undefined_object then null; end $$;
grant execute on function host_settings(text, jsonb) to anon;
revoke all on campus_settings from public;
