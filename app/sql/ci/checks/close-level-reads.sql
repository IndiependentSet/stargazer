-- CI check for 2026-12-24-2-close-level-reads.sql: no player reads a pool's
-- levels directly, by pool_pick or in the drawings of its curve, while every
-- way the game asks for a level goes on working. Payments are off throughout.
-- Rolled back at the end, so it leaves nothing.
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

insert into auth.users (id) values ('b2000000-0000-0000-0000-000000000001'), ('b2000000-0000-0000-0000-000000000002'), ('b2000000-0000-0000-0000-000000000003');
insert into public.profiles (id, username) values ('b2000000-0000-0000-0000-000000000001', 'ci_close_admin'),
  ('b2000000-0000-0000-0000-000000000002', 'ci_close_a'), ('b2000000-0000-0000-0000-000000000003', 'ci_close_b');
insert into public.admins (user_id) values ('b2000000-0000-0000-0000-000000000001');
insert into public.friendships (requester_id, addressee_id, status)
  values ('b2000000-0000-0000-0000-000000000002', 'b2000000-0000-0000-0000-000000000003', 'accepted');

do $$
declare
  lv jsonb := '{"nodes":[{"c":0,"r":0},{"c":1,"r":0},{"c":2,"r":0}],"edges":[[0,1],[1,2]],"k":1,"sol":[1],"stars":1}';
  curve jsonb := '{"version":1,"seed":7,"tiers":[{"count":1,"size":5},{"count":1,"size":3,"manual":[{"nodes":[{"c":0,"r":0},{"c":1,"r":0}],"edges":[[0,1]]}]}]}';
  campaign jsonb;
  pool jsonb;
  pid bigint;
  r text;
  run uuid;
begin
  select jsonb_agg(jsonb_build_object('slot', s, 'tier', 0, 'level', lv)) into campaign from generate_series(1, 100) s;
  select jsonb_agg(jsonb_build_object('slot', s, 'tier', s / 2, 'level', lv)) into pool from generate_series(0, 3) s;
  set local role authenticated;
  perform public.act_as('b2000000-0000-0000-0000-000000000001');
  perform public.publish_level_pool('campaign', curve, campaign, 'ci');
  perform public.publish_level_pool('survival', '{}', pool, 'ci');
  perform public.publish_level_pool('match', '{}', pool, 'ci');
  reset role;
  pid := public.latest_pool('survival');

  foreach r in array array['anon', 'authenticated'] loop
    execute format('set local role %I', r);
    perform public.act_as(case r when 'anon' then null else 'b2000000-0000-0000-0000-000000000002'::uuid end);
    perform public.must_refuse('select * from public.pool_levels', '42501');
    perform public.must_refuse(format('select public.pool_pick(%s, ''x'', 0)', pid), '42501');
    -- the call above would fail on pool_levels alone: the function itself has to be out of reach
    if has_function_privilege(r, 'public.pool_pick(bigint, text, int)', 'execute') then raise exception '% may call pool_pick', r; end if;
    perform public.must_refuse('select * from public.level_pool_drawings', '42501');
    -- the app still sees what is published, without the drawings
    if (select count(*) from public.level_pools) <> 3 then raise exception '% cannot see the published pools', r; end if;
    if (select p.curve from public.level_pools p where p.mode = 'campaign') <> jsonb_set(curve, '{tiers,1,manual}', '[]') then
      raise exception '% reads the drawings: %', r, (select p.curve from public.level_pools p where p.mode = 'campaign');
    end if;
    if public.survival_level('seed', 1) <> lv or public.campaign_level(57) <> lv then raise exception '% cannot get a level', r; end if;
    reset role;
  end loop;
  if (select d.curve from public.level_pool_drawings d) <> curve then raise exception 'the drawings were lost'; end if;

  -- a run and both kinds of duel still find their levels
  set local role authenticated;
  perform public.act_as('b2000000-0000-0000-0000-000000000002');
  run := public.start_survival_run('seed');
  if (public.submit_survival_site(run, 0, array[1]) ->> 'sites')::int <> 1 then raise exception 'the run was not banked'; end if;
  if public.create_match('b2000000-0000-0000-0000-000000000003', 1) is null then raise exception 'a challenge was not made'; end if;
  perform public.find_match(0);
  perform public.act_as('b2000000-0000-0000-0000-000000000003');
  if public.find_match(0) is null then raise exception 'the opponent search made no match'; end if;
  reset role;

  -- the publish jobs still read
  set local role service_role;
  if (select count(*) from public.pool_levels) <> 108 then raise exception 'the service role cannot read the pools'; end if;
  reset role;
end $$;

rollback;
