-- CI check for 2026-12-24-1-billing-entitlements.sql: payments start off, only
-- an admin turns them on, the early players' Voyage is given once, who holds
-- what follows dates and environments, and no player reads or writes any of it.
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

insert into auth.users (id) select ('b1000000-0000-0000-0000-00000000000' || i)::uuid from generate_series(1, 5) i;
insert into public.profiles (id, username) select ('b1000000-0000-0000-0000-00000000000' || i)::uuid, 'ci_bill_' || i from generate_series(1, 5) i;
insert into public.admins (user_id) values ('b1000000-0000-0000-0000-000000000001');
-- 2 is past the free levels, 3 is exactly at their end
insert into public.campaign_clears (user_id, level_no, cats_used, par, stars, campaign_stars, pool_version) values
  ('b1000000-0000-0000-0000-000000000002', 23, 3, 3, 1, 1, 1), ('b1000000-0000-0000-0000-000000000002', 24, 3, 3, 1, 1, 1),
  ('b1000000-0000-0000-0000-000000000003', 22, 3, 3, 1, 1, 1);

do $$
declare
  boss uuid := 'b1000000-0000-0000-0000-000000000001';
  early uuid := 'b1000000-0000-0000-0000-000000000002';
  late uuid := 'b1000000-0000-0000-0000-000000000003';
  buyer uuid := 'b1000000-0000-0000-0000-000000000004';
  other uuid := 'b1000000-0000-0000-0000-000000000005';
  soon text := to_char((now() + interval '7 days') at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
  past text := to_char((now() - interval '25 hours') at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
  r text;
  q text;
  late_by text := to_char((now() - interval '23 hours') at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
  a jsonb;
  n int;
  at timestamptz;
begin
  -- signed out, payments off
  set local role anon;
  perform public.act_as(null);
  if public.payments_on() then raise exception 'payments start on'; end if;
  if public.my_access() <> '{"payments_on":false,"plus":false,"plus_until":null,"voyage":false,"voyage_source":null,"voyage_free_until":22,"rush_daily_runs":3,"rush_runs_today":0}'::jsonb then
    raise exception 'my_access signed out: %', public.my_access();
  end if;
  reset role;

  -- no player touches the tables or the internal functions
  foreach r in array array['anon', 'authenticated'] loop
    execute format('set local role %I', r);
    perform public.act_as(case r when 'anon' then null else buyer end);
    foreach q in array array[
      'select * from public.entitlements', 'select * from public.billing_events', 'select * from public.billing_settings',
      format('insert into public.entitlements (user_id, key, source) values (%L, ''plus'', ''gift'')', buyer),
      'update public.entitlements set expires_at = null', 'delete from public.entitlements',
      'update public.billing_settings set enabled = true', 'insert into public.billing_events (id, type) values (''x'', ''y'')',
      format('select public.has_access(%L, ''plus'')', buyer),
      format('select public.apply_entitlements(%L, ''PRODUCTION'', ''[]'', now())', buyer),
      'select * from public.entitlement_syncs', 'select * from public.billing_sync_calls',
      format('select public.billing_sync_allowed(%L)', buyer), 'select public.may_switch_payments()',
      format('select public.open_entitlements(%L)', buyer), 'select public.billing_reconcile_batch(5)',
      'select public.enable_payments()', 'select public.disable_payments()'
    ] loop
      perform public.must_refuse(q, '42501');
    end loop;
    reset role;
  end loop;

  -- the service role logs events and reads, and writes entitlements only through the function
  set local role service_role;
  -- as receiveEvent in supabase/functions/_shared/database.ts sends it, columns and all; twice, like a repeated delivery
  for n in 1..2 loop
    insert into public.billing_events (id, type, user_id, user_ids, environment)
      select id, type, user_id, user_ids, environment from jsonb_populate_record(null::public.billing_events, jsonb_build_object(
        'id', 'evt_ci', 'type', 'TRANSFER', 'user_id', buyer, 'user_ids', jsonb_build_array(buyer, gen_random_uuid()), 'environment', 'SANDBOX'))
      on conflict (id) do nothing;
  end loop;
  if (select cardinality(user_ids) from public.billing_events where processed_at is null and received_at >= now() - interval '1 hour'
        and received_at < now() + interval '1 hour' order by received_at limit 5) <> 2 then raise exception 'the event lost its players'; end if;
  insert into public.billing_events (id, type) values ('evt_ci_nobody', 'TEST');
  if (select user_ids from public.billing_events where id = 'evt_ci_nobody') <> '{}' then raise exception 'an event about nobody is not an empty list'; end if;
  perform public.must_refuse('insert into public.billing_events (id, type) values (''evt_ci'', ''TEST'')', '23505');
  update public.billing_events set processed_at = now() where id = 'evt_ci';
  perform 1 from public.entitlements;
  if not exists (select 1 from public.billing_events where id = 'evt_ci' and processed_at is not null) then raise exception 'the event log cannot be read back'; end if;
  if not exists (select id from public.profiles where id = buyer) then raise exception 'the service role cannot tell who exists'; end if;
  perform public.must_refuse(format('insert into public.entitlements (user_id, key, source) values (%L, ''plus'', ''gift'')', buyer), '42501');

  -- what it refuses to apply
  perform public.must_refuse(format('select public.apply_entitlements(%L, ''PRODUCTION'', ''[]'', now())', gen_random_uuid()), 'P0002', 'unknown player');
  perform public.must_refuse(format('select public.apply_entitlements(%L, ''TEST'', ''[]'', now())', buyer), '22023');
  perform public.must_refuse(format('select public.apply_entitlements(%L, null, ''[]'', now())', buyer), '22023');
  perform public.must_refuse(format('select public.apply_entitlements(%L, ''PRODUCTION'', null, now())', buyer), '22023');
  foreach q in array array['{}', '["plus"]', '[{"key":"gold","expires_at":null}]', '[{"key":"plus"}]', '[{"key":"plus","expires_at":5}]',
                           '[{"key":"plus","expires_at":"infinity"}]', '[{"key":"plus","expires_at":"2030-01-01T00:00:00"}]',
                           '[{"key":"plus","expires_at":null},{"key":"plus","expires_at":null}]'] loop
    perform public.must_refuse(format('select public.apply_entitlements(%L, ''PRODUCTION'', %L, now())', buyer, q), '22023');
  end loop;

  perform public.must_refuse(format('select public.apply_entitlements(%L, ''PRODUCTION'', ''[]'', null)', buyer), '22023', 'bad fetch time');
  perform public.must_refuse(format('select public.apply_entitlements(%L, ''PRODUCTION'', ''[]'', now() + interval ''6 minutes'')', buyer), '22023', 'bad fetch time');

  -- a state read before the last one applied is ignored, also when that one was empty; each environment has its own clock
  if not public.apply_entitlements(other, 'PRODUCTION', '[]', now() - interval '1 minute') then raise exception 'the first state was not applied'; end if;
  if public.apply_entitlements(other, 'PRODUCTION', '[{"key":"voyage","expires_at":null}]', now() - interval '2 minutes') then raise exception 'an old state counted as applied'; end if;
  if public.has_access(other, 'voyage') then raise exception 'an old state brought a refunded voyage back'; end if;
  if not public.apply_entitlements(other, 'SANDBOX', '[]', now() - interval '2 minutes') then raise exception 'the sandbox shares the production clock'; end if;
  if (select count(*) from public.entitlement_syncs where user_id = other) <> 2 then raise exception 'the service role cannot read the sync times'; end if;

  -- a caller whose clock runs fast does not hide what comes after it
  perform public.apply_entitlements(other, 'PRODUCTION', '[]', now() + interval '4 minutes');
  if not public.apply_entitlements(other, 'PRODUCTION', '[{"key":"voyage","expires_at":null}]', now()) then raise exception 'a fast clock hid a purchase'; end if;
  if not public.has_access(other, 'voyage') then raise exception 'the purchase after a fast clock does not open'; end if;
  perform public.apply_entitlements(other, 'PRODUCTION', '[]', now());

  -- ten syncs in ten minutes, each player for themselves; a refused one does not count
  perform public.must_refuse(format('select public.billing_sync_allowed(%L)', gen_random_uuid()), 'P0002', 'unknown player');
  for n in 1..10 loop
    if not public.billing_sync_allowed(other) then raise exception 'sync % was refused', n; end if;
  end loop;
  if public.billing_sync_allowed(other) or public.billing_sync_allowed(other) then raise exception 'an eleventh sync was allowed'; end if;
  if not public.billing_sync_allowed(buyer) then raise exception 'one player''s syncs hold back another'; end if;
  reset role;
  update public.billing_sync_calls set calls[1] = now() - interval '10 minutes' where user_id = other;
  set local role service_role;
  if not public.billing_sync_allowed(other) or public.billing_sync_allowed(other) then raise exception 'the ten minutes do not roll'; end if;

  -- plus with an end date opens both keys; the next state replaces it whole
  perform public.apply_entitlements(buyer, 'PRODUCTION', jsonb_build_array(jsonb_build_object('key', 'plus', 'expires_at', soon)), now());
  if not public.has_access(buyer, 'plus') or not public.has_access(buyer, 'voyage') then raise exception 'plus does not open both'; end if;
  if public.has_access(other, 'plus') or public.has_access(null, 'plus') then raise exception 'someone else got plus'; end if;
  reset role;
  set local role authenticated;
  perform public.act_as(buyer);
  a := public.my_access();
  if not (a @> '{"plus":true,"voyage":true,"voyage_source":"plus"}') or (a ->> 'plus_until')::timestamptz <> soon::timestamptz then
    raise exception 'my_access with plus: %', a;
  end if;
  reset role;

  -- the renewal is late: open for a day past the end date, which is shown as it is; a gift has no such day
  set local role service_role;
  perform public.apply_entitlements(buyer, 'PRODUCTION', jsonb_build_array(jsonb_build_object('key', 'plus', 'expires_at', late_by)), now());
  if not public.has_access(buyer, 'plus') then raise exception 'a late renewal locks a subscriber out'; end if;
  reset role;
  set local role authenticated;
  a := public.my_access();
  if not (a @> '{"plus":true,"voyage":true,"voyage_source":"plus"}') or (a ->> 'plus_until')::timestamptz is distinct from late_by::timestamptz then
    raise exception 'my_access with a late renewal: %', a;
  end if;
  reset role;
  insert into public.entitlements (user_id, key, source, expires_at) values (late, 'plus', 'gift', now() - interval '1 minute');
  if public.has_access(late, 'plus') then raise exception 'a gift outlives its date'; end if;
  delete from public.entitlements where user_id = late;

  set local role service_role;
  perform public.apply_entitlements(buyer, 'PRODUCTION', jsonb_build_array(
    jsonb_build_object('key', 'plus', 'expires_at', past), jsonb_build_object('key', 'voyage', 'expires_at', null)), now());
  if public.has_access(buyer, 'plus') then raise exception 'an expired plus still opens'; end if;
  if not public.has_access(buyer, 'voyage') then raise exception 'the bought voyage went with plus'; end if;
  reset role;
  set local role authenticated;
  a := public.my_access();
  if not (a @> '{"plus":false,"plus_until":null,"voyage":true,"voyage_source":"revenuecat"}') then raise exception 'my_access with the voyage: %', a; end if;
  reset role;

  -- sandbox: apart from production, and worth something only to an admin
  set local role service_role;
  perform public.apply_entitlements(buyer, 'SANDBOX', '[{"key":"plus","expires_at":null}]', now());
  if public.has_access(buyer, 'plus') then raise exception 'a sandbox purchase opened plus for a player'; end if;
  perform public.apply_entitlements(buyer, 'SANDBOX', '[]', now());
  if not public.has_access(buyer, 'voyage') then raise exception 'a sandbox state removed a real purchase'; end if;
  perform public.apply_entitlements(boss, 'SANDBOX', '[{"key":"plus","expires_at":null}]', now());
  if not public.has_access(boss, 'plus') then raise exception 'an admin cannot test with the sandbox'; end if;
  reset role;

  -- the switch, and the early players' snapshot
  set local role authenticated;
  perform public.act_as(boss);
  if not (public.my_access() @> '{"plus":true,"plus_until":null,"voyage_source":"plus"}') then raise exception 'my_access for an admin in the sandbox: %', public.my_access(); end if;
  n := public.enable_payments();
  if n <> 1 then raise exception '% early players, expected 1', n; end if;
  if not public.payments_on() then raise exception 'payments did not turn on'; end if;
  perform public.act_as(early);
  if not (public.my_access() @> '{"payments_on":true,"plus":false,"voyage":true,"voyage_source":"early_player"}') then raise exception 'the early player: %', public.my_access(); end if;
  perform public.act_as(late);
  if (public.my_access() ->> 'voyage')::boolean then raise exception 'level 22 was enough for the free voyage'; end if;

  -- off, a made-up clear, on again: no second snapshot
  perform public.act_as(boss);
  perform public.disable_payments();
  if public.payments_on() then raise exception 'payments did not turn off'; end if;
  perform public.act_as(late);
  insert into public.campaign_clears (user_id, level_no, cats_used, par, stars, campaign_stars, pool_version) values (late, 100, 3, 3, 1, 1, 1);
  perform public.act_as(boss);
  n := public.enable_payments();
  perform public.act_as(late);
  if n <> 0 or (public.my_access() ->> 'voyage')::boolean then raise exception 'a clear made after the first switch-on got the voyage'; end if;
  reset role;

  -- turning payments on moves the date runs are counted from only when they were off
  update public.billing_settings set enabled_at = now() - interval '1 day' where id returning enabled_at into at;
  set local role authenticated;
  perform public.act_as(boss);
  perform public.enable_payments();
  reset role;
  if (select enabled_at from public.billing_settings) <> at then raise exception 'turning payments on twice moved the date'; end if;
  set local role authenticated;
  perform public.disable_payments();
  perform public.enable_payments();
  reset role;
  if (select enabled_at from public.billing_settings) <> now() then raise exception 'off and on did not move the date'; end if;

  -- the reconcile batch: only who has something from RevenueCat, the longest unsynced first, each once
  delete from public.entitlement_syncs;
  insert into public.entitlements (user_id, key, source, expires_at) values (other, 'plus', 'revenuecat', null), (other, 'voyage', 'revenuecat', null);
  insert into public.entitlement_syncs (user_id, environment, fetched_at) values
    (buyer, 'PRODUCTION', now() - interval '1 hour'), (other, 'PRODUCTION', now() - interval '2 hours'), (boss, 'PRODUCTION', now());
  set local role service_role;
  -- boss has only a sandbox row, and that one was never synced
  if array(select public.billing_reconcile_batch(500)) <> array[boss, other, buyer] then raise exception 'the reconcile batch: %', array(select public.billing_reconcile_batch(500)); end if;
  if array(select public.billing_reconcile_batch(2)) <> array[boss, other] or (select count(*) from public.billing_reconcile_batch(-3)) <> 1
     or (select count(*) from public.billing_reconcile_batch(null)) <> 1 then raise exception 'the reconcile limit is not kept'; end if;
  reset role;
  insert into auth.users (id) select md5('ci_batch' || i)::uuid from generate_series(1, 501) i;
  insert into public.profiles (id, username) select md5('ci_batch' || i)::uuid, 'ci_batch_' || i from generate_series(1, 501) i;
  insert into public.entitlements (user_id, key, source) select md5('ci_batch' || i)::uuid, 'plus', 'revenuecat' from generate_series(1, 501) i;
  if (select count(*) from public.billing_reconcile_batch(100000)) <> 500 then raise exception 'the reconcile batch has no top'; end if;

  -- RevenueCat's state never touches what it did not give; a deleted account takes everything with it
  set local role service_role;
  perform public.apply_entitlements(early, 'PRODUCTION', '[]', now());
  if not public.has_access(early, 'voyage') then raise exception 'an empty state removed the early player''s voyage'; end if;
  reset role;
  delete from public.profiles where id in (early, buyer, other);
  if exists (select 1 from public.entitlements where user_id in (early, buyer, other)) or exists (select 1 from public.entitlement_syncs where user_id in (early, buyer, other))
     or exists (select 1 from public.billing_sync_calls) then raise exception 'billing rows outlive the account'; end if;
end $$;

-- The SQL editor: a direct postgres connection with nobody signed in may switch payments; with somebody signed in
-- on it, being an admin is what counts.
select set_config('request.uid', '', true), set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true);
select public.disable_payments();
select public.enable_payments();
do $$
begin
  if not public.payments_on() then raise exception 'the SQL editor cannot turn payments on'; end if;
  perform public.act_as('b1000000-0000-0000-0000-000000000003');
  perform public.must_refuse('select public.enable_payments()', '42501', 'only admins');
  perform public.must_refuse('select public.disable_payments()', '42501', 'only admins');
end $$;

-- The API: the same request, with no JWT at all, on the login PostgREST uses. The grant on the function is not what
-- stops it here, the session is.
do $$ begin if not exists (select 1 from pg_roles where rolname = 'authenticator') then create role authenticator noinherit; end if; end $$;
grant anon, authenticated, service_role to authenticator;
select set_config('request.uid', '', true), set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true);
set local session authorization authenticator;
set local role authenticated;
do $$
begin
  if session_user <> 'authenticator' then raise exception 'not on the API login: %', session_user; end if;
  perform public.must_refuse('select public.enable_payments()', '42501', 'only admins');
  perform public.must_refuse('select public.disable_payments()', '42501', 'only admins');
  perform public.act_as('b1000000-0000-0000-0000-000000000003');
  perform public.must_refuse('select public.enable_payments()', '42501', 'only admins');
  perform public.act_as('b1000000-0000-0000-0000-000000000001');
  perform public.disable_payments();
  if public.payments_on() then raise exception 'an admin cannot switch payments through the API'; end if;
end $$;
reset session authorization;

rollback;
