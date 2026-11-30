-- Operation Coimbatore · database rollback (only if ever needed). Removes Coimbatore events, places, links and
-- challenges and turns the per-campus views back into the original tables. Siruseri data is not touched.
-- The help desk and the other wrappers stay (with no campus set they behave exactly like Siruseri).
begin;
delete from events where coalesce((settings ->> 'campus')::int, 0) = 1;
delete from mission_templates mt where tags @> array['coimbatore'] and not exists (select 1 from mission_instances mi where mi.template_id = mt.id);
update mission_templates set status = 'retired' where tags @> array['coimbatore'];
delete from edges_all where campus = 'coimbatore';
delete from locations_all where campus = 'coimbatore';
delete from campus_ids where campus = 'coimbatore';
delete from campus_zones where campus = 'coimbatore';
drop view if exists edges; drop view if exists buildings; drop view if exists locations;
alter table edges_all rename to edges; alter table edges drop column campus;
alter table buildings_all rename to buildings; alter table buildings drop column campus;
alter table locations_all rename to locations; alter table locations drop column campus;
commit;
