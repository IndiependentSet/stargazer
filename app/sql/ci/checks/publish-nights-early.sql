-- CI check for 2026-12-28-publish-nights-early.sql: tomorrow's week can be stored today, players can't read it before
-- it starts, and an admin can't change a night that is already published. Rolled back at the end.
begin;

create or replace function public.act_as(p_uid uuid) returns void
language sql as $$
  select set_config('request.uid', p_uid::text, true),
         set_config('request.jwt.claim.sub', p_uid::text, true),
         set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
$$;

insert into auth.users (id) values ('c6000000-0000-0000-0000-000000000001');
insert into public.profiles (id, username) values ('c6000000-0000-0000-0000-000000000001', 'ci_early_admin');
insert into public.admins (user_id) values ('c6000000-0000-0000-0000-000000000001');
delete from public.daily_levels;
delete from public.generation_configs;

do $$
declare
  lv jsonb := '{"nodes":[{"c":0,"r":0},{"c":1,"r":0},{"c":2,"r":0}],"edges":[[0,1],[1,2]],"adj":[[1],[0,2],[1]],"k":1,"sol":[1],"stars":1}';
  fig jsonb := '{"nodes":[{"c":0,"r":0},{"c":1,"r":0},{"c":2,"r":0}],"edges":[[0,1],[1,2]]}';
  sched jsonb := '{"version":1,"sites":[{},{},{},{},{},{},{}]}';
  today int := public.current_puzzle_day();
  who text;
  n int;
  cfg bigint;
  later bigint;
begin
  perform public.act_as('c6000000-0000-0000-0000-000000000001');

  -- before tomorrow is published, an admin can still change it
  set local role authenticated;
  cfg := public.save_generation_config('daily', today + 1, sched, '');
  later := public.save_generation_config('daily', today + 2, sched, '');
  perform public.save_daily_manual_level(today + 1, 0, lv, fig, '');
  reset role;

  set local role service_role;
  insert into public.daily_levels (day, idx, level) values (today - 1, 0, lv), (today, 0, lv), (today + 1, 0, lv);
  select count(*) into n from public.daily_levels;
  if n <> 3 then raise exception 'the job sees % of its 3 rows', n; end if;
  reset role;

  -- players (an admin too) see the nights that have started, and no other
  foreach who in array array['anon', 'authenticated'] loop
    execute 'set local role ' || who;
    select count(*) into n from public.daily_levels where day <= today;
    if n <> 2 then raise exception '% sees % of the 2 nights that have started', who, n; end if;
    if exists (select 1 from public.daily_levels where day > today) then
      raise exception '% can read tomorrow''s skies, answers included', who;
    end if;
    reset role;
  end loop;

  -- once it is published, nothing about tomorrow changes
  set local role authenticated;
  begin
    perform public.save_generation_config('daily', today + 1, sched, 'late');
    raise exception 'late' using errcode = 'ZZ001';
  exception when raise_exception then null;
    when sqlstate 'ZZ001' then raise exception 'a config was saved for a published night';
  end;
  begin
    perform public.delete_generation_config(cfg);
    raise exception 'late' using errcode = 'ZZ001';
  exception when raise_exception then null;
    when sqlstate 'ZZ001' then raise exception 'the config behind a published night was deleted';
  end;
  begin
    perform public.delete_daily_manual_level(today + 1, 0);
    raise exception 'late' using errcode = 'ZZ001';
  exception when invalid_parameter_value then null;
    when sqlstate 'ZZ001' then raise exception 'the drawing behind a published sky was deleted';
  end;
  -- the night after is still open
  perform public.save_generation_config('daily', today + 2, sched, 'again');
  perform public.delete_generation_config(later);
  reset role;
end $$;

rollback;
