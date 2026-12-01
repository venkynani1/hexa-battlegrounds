/* 1060 · Demo dummies (AI review): no shuttling, no walking into walls. Idempotent. */
/*   A. Walk or take the buggy is decided once per goal and vehicle state (latched in bots.leg), measured to where the */
/*      squad really heads (the stairs for an upper floor). Before, it was re-decided every tick and a dummy could */
/*      swing between two points for minutes on the projector. */
/*   B. A route that starts or ends just outside a building wall (inside its clearance band) first steps out of the band, */
/*      so the search always finds a way round instead of steering into the wall. */
alter table bots add column if not exists leg text;
alter table bots add column if not exists leg_key text;

do $$
declare d text; n text;
  old text := '(sqrt((g.x - cur[1]) ^ 2 + (g.y - cur[2]) ^ 2) > 0.08 or (g.building is null and sqrt((g.x - cur[1]) ^ 2 + (g.y - cur[2]) ^ 2) > 0.03))';
begin
  d := pg_get_functiondef('_bot_act(uuid)'::regprocedure);
  if position('1060 leg' in d) > 0 then return; end if;
  n := _patch_src(d, old, 'b.leg = ''buggy''');
  if position('b.leg = ''buggy''' in n) = 0 then raise exception '1060: walk-or-buggy test not found'; end if;
  n := _patch_src(n, 'if t.level = 0 and t.vehicle <> ''in'' and t.buggy_x is not null', '  /* 1060 leg: walk or buggy, decided once per goal and vehicle state */
  if b.leg_key is distinct from (g.id || '':'' || t.vehicle) then
    declare ex float8 := g.x; ey float8 := g.y; begin
      if g.level > 0 then select coalesce(bz.stair_x, g.x), coalesce(bz.stair_y, g.y) into ex, ey from buildings bz where bz.id = g.building; end if;
      b.leg := case when sqrt((ex - cur[1]) ^ 2 + (ey - cur[2]) ^ 2) > 0.08 or (g.building is null and sqrt((ex - cur[1]) ^ 2 + (ey - cur[2]) ^ 2) > 0.03)
                    then ''buggy'' else ''foot'' end;
      update bots set leg = b.leg, leg_key = g.id || '':'' || t.vehicle where team_id = t.id;
    end;
  end if;
  if t.level = 0 and t.vehicle <> ''in'' and t.buggy_x is not null');
  if position('1060 leg' in n) = 0 then raise exception '1060: move anchor not found'; end if;
  execute n;
end $$;

do $$
declare p text; np text; a2 text := 'select coalesce(array_agg(id), ''{}'') into skip from nav_rects';
begin
  p := pg_get_functiondef('_nav_path(text, double precision, double precision, double precision, double precision)'::regprocedure);
  if position('1060 band' in p) > 0 then return; end if;
  np := _patch_src(p, a2, '  /* 1060 band: out of a building''s clearance band first (start and end) */
  for r in select * from nav_rects z where z.campus = p_campus and z.kind = ''building''
             and ax > z.x0 - 0.004 and ax < z.x1 + 0.004 and ay > z.y0 - 0.004 and ay < z.y1 + 0.004 loop
    if least(ax - (r.x0 - 0.0045), r.x1 + 0.0045 - ax) < least(ay - (r.y0 - 0.0045), r.y1 + 0.0045 - ay) then
      ax := case when ax - r.x0 < r.x1 - ax then r.x0 - 0.0045 else r.x1 + 0.0045 end;
    else ay := case when ay - r.y0 < r.y1 - ay then r.y0 - 0.0045 else r.y1 + 0.0045 end; end if;
    pre := pre || array[ax, ay];
  end loop;
  for r in select * from nav_rects z where z.campus = p_campus and z.kind = ''building''
             and qx > z.x0 - 0.004 and qx < z.x1 + 0.004 and qy > z.y0 - 0.004 and qy < z.y1 + 0.004 loop
    if least(qx - (r.x0 - 0.0045), r.x1 + 0.0045 - qx) < least(qy - (r.y0 - 0.0045), r.y1 + 0.0045 - qy) then
      qx := case when qx - r.x0 < r.x1 - qx then r.x0 - 0.0045 else r.x1 + 0.0045 end;
    else qy := case when qy - r.y0 < r.y1 - qy then r.y0 - 0.0045 else r.y1 + 0.0045 end; end if;
    post := array[qx, qy] || post;
  end loop;
  ' || a2);
  if position('1060 band' in np) = 0 then raise exception '1060: _nav_path anchor not found'; end if;
  execute np;
end $$;
