-- CI check for 2026-12-24-3-paid-voyage.sql: with payments off the whole Voyage
-- is open; with payments on, past level 10 it takes the Voyage or Stargazer+,
-- to read a level and to save a clear. Rolled back at the end, so it leaves nothing.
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

insert into auth.users (id) select ('b3000000-0000-0000-0000-00000000000' || i)::uuid from generate_series(1, 4) i;
insert into public.profiles (id, username) select ('b3000000-0000-0000-0000-00000000000' || i)::uuid, 'ci_paid_' || i from generate_series(1, 4) i;
insert into public.admins (user_id) values ('b3000000-0000-0000-0000-000000000001');

do $$
declare
  boss uuid := 'b3000000-0000-0000-0000-000000000001';
  free uuid := 'b3000000-0000-0000-0000-000000000002';
  owner uuid := 'b3000000-0000-0000-0000-000000000003';
  sub uuid := 'b3000000-0000-0000-0000-000000000004';
  clear text := 'insert into public.campaign_clears (user_id, level_no, cats_used, par, stars, campaign_stars) values (%L, %s, 4, 3, 1, 1)
                 on conflict (user_id, level_no) do update set cats_used = 3';
  campaign jsonb;
  n int;
  who uuid;
begin
  select jsonb_agg(jsonb_build_object('slot', s, 'tier', 0, 'level',
    '{"nodes":[{"c":0,"r":0},{"c":1,"r":0},{"c":2,"r":0}],"edges":[[0,1],[1,2]],"k":1,"sol":[1],"stars":1}'::jsonb || jsonb_build_object('n', s)))
    into campaign from generate_series(1, 100) s;
  set local role authenticated;
  perform public.act_as(boss);
  perform public.publish_level_pool('campaign', '{}', campaign, 'ci');

  -- payments off: everything, for everyone
  reset role;
  set local role anon;
  perform public.act_as(null);
  for n in 1..100 loop
    if (public.campaign_level(n) ->> 'n')::int <> n then raise exception 'payments off: level % is wrong', n; end if;
  end loop;
  reset role;
  set local role authenticated;
  perform public.act_as(sub);
  execute format(clear, sub, 30);

  perform public.act_as(boss);
  perform public.enable_payments();
  reset role;
  -- 30 made the subscriber an early player: take that away, this is about plus
  delete from public.entitlements;
  set local role service_role;
  perform public.apply_entitlements(owner, 'PRODUCTION', '[{"key":"voyage","expires_at":null}]', now());
  perform public.apply_entitlements(sub, 'PRODUCTION', '[{"key":"plus","expires_at":null}]', now());
  perform public.apply_entitlements(free, 'SANDBOX', '[{"key":"voyage","expires_at":null}]', now());
  reset role;

  -- signed out and free: 10 yes, 11 no
  set local role anon;
  perform public.act_as(null);
  for n in 1..10 loop perform public.campaign_level(n); end loop;
  perform public.must_refuse('select public.campaign_level(11)', 'PT402', 'needs voyage');
  perform public.must_refuse('select public.campaign_level(100)', 'PT402', 'needs voyage');
  reset role;
  set local role authenticated;
  perform public.act_as(free);
  perform public.campaign_level(10);
  execute format(clear, free, 10);
  for n in 11..100 loop
    perform public.must_refuse(format('select public.campaign_level(%s)', n), 'PT402', 'needs voyage');
  end loop;
  perform public.must_refuse(format(clear, free, 11), 'PT402', 'needs voyage');
  perform public.must_refuse('update public.campaign_clears set level_no = 11', 'PT402', 'needs voyage');

  -- either purchase opens it, clears included
  foreach who in array array[owner, sub] loop
    perform public.act_as(who);
    for n in 11..100 loop perform public.campaign_level(n); end loop;
    execute format(clear, who, 11);
    execute format(clear, who, 11);
    if (select cats_used from public.campaign_clears where user_id = who and level_no = 11) <> 3 then raise exception 'a better clear was not kept'; end if;
  end loop;
  reset role;

  -- the subscription ends: shut again, the stars stay
  set local role service_role;
  perform public.apply_entitlements(sub, 'PRODUCTION', '[{"key":"plus","expires_at":"2026-01-01T00:00:00Z"}]', now());
  reset role;
  set local role authenticated;
  perform public.act_as(sub);
  perform public.must_refuse('select public.campaign_level(11)', 'PT402', 'needs voyage');
  perform public.must_refuse(format(clear, sub, 30), 'PT402', 'needs voyage');
  if (select count(*) from public.campaign_clears) <> 2 then raise exception 'saved clears were lost'; end if;

  -- payments off again: open again
  perform public.act_as(boss);
  perform public.disable_payments();
  perform public.act_as(free);
  perform public.campaign_level(100);
  execute format(clear, free, 100);
  reset role;
end $$;

rollback;
