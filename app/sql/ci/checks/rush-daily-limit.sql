-- CI check for 2026-12-24-5-rush-daily-limit.sql, and for what survival_level
-- (2026-12-24-2-close-level-reads.sql) shows with payments on: with payments on, three
-- counted Meteor Rush runs a UTC day for everyone, and levels only for a run on
-- the clock or with Stargazer+, whose practice plays past nights and never the
-- survival pool; with payments off, no limit. Two calls at once
-- need two sessions, which a check does not have: it settles for seeing the
-- per-player lock held. Rolled back at the end, so it leaves nothing.
begin;

create or replace function public.act_as(p_uid uuid) returns void
language sql as $$
  select set_config('request.uid', coalesce(p_uid::text, ''), true),
         set_config('request.jwt.claim.sub', coalesce(p_uid::text, ''), true),
         set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
$$;
-- Runs a statement as the current role and insists on the refusal: its code, and how its message starts.
create or replace function public.must_refuse(p_sql text, p_state text, p_message text default '') returns void
language plpgsql as $$
declare st text; msg text;
begin
  begin
    execute p_sql;
  exception when others then st := sqlstate; msg := sqlerrm;
  end;
  if st is null then raise exception 'went through: %', p_sql; end if;
  if st <> p_state or not starts_with(msg, p_message) then
    raise exception '% was refused with % "%", expected % "%"', p_sql, st, msg, p_state, p_message;
  end if;
end;
$$;
grant execute on function public.act_as(uuid), public.must_refuse(text, text, text) to anon, authenticated, service_role;

insert into auth.users (id) select ('b5000000-0000-0000-0000-00000000000' || i)::uuid from generate_series(1, 4) i;
insert into public.profiles (id, username) select ('b5000000-0000-0000-0000-00000000000' || i)::uuid, 'ci_limit_' || i from generate_series(1, 4) i;
insert into public.admins (user_id) values ('b5000000-0000-0000-0000-000000000001');

do $$
declare
  boss uuid := 'b5000000-0000-0000-0000-000000000001';
  free uuid := 'b5000000-0000-0000-0000-000000000002';
  sub uuid := 'b5000000-0000-0000-0000-000000000003';
  other uuid := 'b5000000-0000-0000-0000-000000000004';
  lv jsonb := '{"nodes":[{"c":0,"r":0},{"c":1,"r":0},{"c":2,"r":0}],"edges":[[0,1],[1,2]],"k":1,"sol":[1],"stars":1}';
  pool1 jsonb;
  pool2 jsonb;
  who uuid;
  run uuid;
  i int;
  practised jsonb;
  counted jsonb;
  ends timestamptz;
begin
  select jsonb_agg(jsonb_build_object('slot', s, 'tier', 0, 'level', lv || jsonb_build_object('v', 1, 's', s, 'stars', s % 3 + 1))) into pool1 from generate_series(0, 29) s;
  select jsonb_agg(jsonb_build_object('slot', s, 'tier', 0, 'level', lv || jsonb_build_object('v', 2, 's', s))) into pool2 from generate_series(0, 29) s;
  set local role authenticated;
  perform public.act_as(boss);
  perform public.publish_level_pool('survival', '{}', pool1, 'ci');

  -- payments off: no limit, and any seed answers, signed out too
  perform public.act_as(other);
  for i in 1..5 loop perform public.start_survival_run('off' || i); end loop;
  if public.rush_runs_today() <> 5 then raise exception 'runs today: %', public.rush_runs_today(); end if;
  perform public.survival_level('anything', 0);
  reset role;
  set local role anon;
  perform public.act_as(null);
  perform public.survival_level('anything', 0);
  perform public.must_refuse('select public.rush_runs_today()', '42501');
  reset role;
  if exists (select 1 from pg_locks where locktype = 'advisory' and pid = pg_backend_pid() and objsubid = 1
             and ((classid::bigint << 32) | objid::bigint) = hashtextextended('rush:' || other, 0)) then
    raise exception 'payments off takes the lock';
  end if;

  set local role authenticated;
  perform public.act_as(boss);
  perform public.enable_payments();
  reset role;
  set local role service_role;
  perform public.apply_entitlements(sub, 'PRODUCTION', '[{"key":"plus","expires_at":null}]', now());
  reset role;
  -- yesterday's runs, up to the last second (UTC), do not count
  insert into public.survival_runs (user_id, started_at, ends_at, seed, pool_id)
    select free, date_trunc('day', now() at time zone 'utc') at time zone 'utc' - interval '1 second', now() - interval '1 minute', 'yesterday', public.latest_pool('survival')
      from generate_series(1, 3);

  set local role authenticated;
  -- practice with no past nights says so; the internal function is out of reach
  perform public.act_as(sub);
  perform public.must_refuse('select public.survival_level(''run1'', 0)', 'P0002', 'no past nights');
  perform public.must_refuse('select public.practice_level(''run1'', 0)', '42501');
  reset role;
  -- twelve whole nights up to the day before yesterday, and three that practice must leave alone:
  -- one with six skies, yesterday and today
  insert into public.daily_levels (day, idx, level)
    select public.current_puzzle_day() - d, n, lv || jsonb_build_object('night', d, 'sky', n)
      from generate_series(0, 14) d, generate_series(0, 6) n where not (d = 14 and n = 6);
  set local role authenticated;
  -- steps 0 to 4 climb the night's skies, then stay on the fifth; no night twice until they run out, then the same order
  select jsonb_agg(public.survival_level('run1', n) order by n) into practised from generate_series(0, 27) n;
  if exists (select 1 from jsonb_array_elements(practised) with ordinality x(l, n) where not (l ? 'night') or l ? 'v') then
    raise exception 'practice serves the survival pool: %', practised;
  end if;
  if exists (select 1 from jsonb_array_elements(practised) with ordinality x(l, n) where (l ->> 'sky')::int <> least(n - 1, 4)) then
    raise exception 'practice does not climb: %', practised;
  end if;
  if (select count(distinct l ->> 'night') from jsonb_array_elements(practised) with ordinality x(l, n) where n <= 12) <> 12
     or (select count(distinct l ->> 'night') from jsonb_array_elements(practised) with ordinality x(l, n) where n between 5 and 16) <> 12 then
    raise exception 'practice repeats a night too soon';
  end if;
  if exists (select 1 from jsonb_array_elements(practised) l where (l ->> 'night')::int not between 2 and 13) then
    raise exception 'practice plays a night it should not';
  end if;
  if practised <> (select jsonb_agg(public.survival_level('run1', n) order by n) from generate_series(0, 27) n) then
    raise exception 'practice is not stable';
  end if;
  if practised = (select jsonb_agg(public.survival_level('another', n) order by n) from generate_series(0, 27) n) then
    raise exception 'every practice run is the same';
  end if;
  -- a seed already used, before payments too, is refused
  perform public.act_as(other);
  reset role;
  -- played a moment before the switch: today's, but not one of the three
  update public.survival_runs set started_at = started_at - interval '1 second', status = 'done' where user_id = other;
  set local role authenticated;
  perform public.must_refuse('select public.start_survival_run(''off1'')', '22023', 'that run seed was already used');
  if public.rush_runs_today() <> 0 then raise exception 'a run from before the switch, or a refused seed, used up a run'; end if;
  -- from here payments have been on for days, so only the UTC day decides
  reset role;
  update public.billing_settings set enabled_at = now() - interval '3 days' where id;
  set local role authenticated;

  -- three runs, then no more, with or without plus
  foreach who in array array[free, sub] loop
    perform public.act_as(who);
    for i in 1..3 loop
      if (public.my_access() ->> 'rush_runs_today')::int <> i - 1 then raise exception 'my_access counts % runs before run %', public.my_access() ->> 'rush_runs_today', i; end if;
      run := public.start_survival_run('run' || i);
      -- the reply was lost: asked again, the same run, at no cost
      if public.start_survival_run('run' || i) <> run then raise exception 'asking for run % again started another', i; end if;
      if public.rush_runs_today() <> i then raise exception 'asking for run % again used up a run', i; end if;
    end loop;
    perform public.must_refuse('select public.start_survival_run(''run4'')', 'P0001', 'no counted runs left today');
  end loop;
  reset role;
  if not exists (select 1 from pg_locks where locktype = 'advisory' and pid = pg_backend_pid() and objsubid = 1
                 and ((classid::bigint << 32) | objid::bigint) = hashtextextended('rush:' || free, 0)) then
    raise exception 'a run is started without the per-player lock';
  end if;

  -- the counted order is the seed's own, the one submit_survival_site works out again
  set local role authenticated;
  perform public.act_as(sub);
  select jsonb_agg(public.survival_level('run1', n) order by n) into counted from generate_series(0, 29) n;
  select id into run from public.survival_runs where seed = 'run1';
  for i in 0..29 loop perform public.submit_survival_site(run, i, array[1]); end loop;
  if exists (select 1 from public.survival_clears c where c.run_id = run and c.stars <> (counted -> c.step ->> 'stars')::int) then
    raise exception 'a counted run is judged by other levels than it was shown';
  end if;
  select id into run from public.survival_runs where seed = 'run3';
  reset role;
  if counted <> (select jsonb_agg(public.pool_pick(public.latest_pool('survival'), 'run1', n) order by n) from generate_series(0, 29) n) then
    raise exception 'a counted run does not walk its seed''s order';
  end if;

  -- a run on the clock reads its levels, from its own pool even after a republish, and is judged by them
  set local role authenticated;
  perform public.act_as(boss);
  perform public.publish_level_pool('survival', '{}', pool2, 'ci');
  perform public.act_as(sub);
  if (public.survival_level('run3', 0) ->> 'v')::int <> 1 then raise exception 'the run changed pool half way'; end if;
  if (public.submit_survival_site(run, 0, array[1]) ->> 'sites')::int <> 1 then raise exception 'the run was not banked'; end if;
  if not (public.survival_level('practice', 0) ? 'night') then raise exception 'practice left the past nights'; end if;
  perform public.act_as(free);
  perform public.survival_level('run3', 5);
  perform public.must_refuse('select public.survival_level(''practice'', 0)', 'PT402', 'needs plus');
  perform public.must_refuse('select public.survival_level(''off1'', 0)', 'PT402', 'needs plus');        -- someone else's run
  perform public.must_refuse('select public.survival_level(''yesterday'', 0)', 'PT402', 'needs plus');   -- its clock ran out
  reset role;

  -- a few seconds past the end the levels still come, a minute past they do not
  update public.survival_runs set ends_at = now() - interval '10 seconds' where user_id = free and seed = 'run1';
  update public.survival_runs set ends_at = now() - interval '1 minute' where user_id = free and seed = 'run2';
  update public.survival_runs set status = 'done' where user_id = free and seed = 'run3';
  set local role authenticated;
  perform public.survival_level('run1', 0);
  perform public.must_refuse('select public.survival_level(''run2'', 0)', 'PT402', 'needs plus');
  perform public.must_refuse('select public.survival_level(''run3'', 0)', 'PT402', 'needs plus');
  reset role;

  -- asked again part way through, with none left: the same run, its clock and its skies as they were; over, or
  -- someone else's, it is a used-up day like any other, and a used seed once there are runs again
  update public.survival_runs set started_at = started_at - interval '1 minute', ends_at = ends_at - interval '1 minute'
   where user_id = sub and seed = 'run3' returning id, ends_at into run, ends;
  set local role authenticated;
  perform public.act_as(sub);
  if public.start_survival_run('run3') <> run then raise exception 'a run under way was not found again'; end if;
  if not exists (select 1 from public.survival_runs where id = run and ends_at = ends and sites_cleared = 1) then raise exception 'asking again changed the run'; end if;
  perform public.act_as(free);
  for i in 1..3 loop   -- run1 ended seconds ago, run2 a minute ago, run3 is done
    perform public.must_refuse(format('select public.start_survival_run(''run%s'')', i), 'P0001', 'no counted runs left today');
  end loop;
  reset role;
  update public.billing_settings set rush_daily_runs = 10 where id;
  set local role authenticated;
  for i in 1..3 loop
    perform public.must_refuse(format('select public.start_survival_run(''run%s'')', i), '22023', 'that run seed was already used');
  end loop;
  reset role;

  -- signed out: neither, whatever the seed
  set local role anon;
  perform public.act_as(null);
  perform public.must_refuse('select public.survival_level(''run1'', 0)', '28000');
  reset role;
end $$;

rollback;
