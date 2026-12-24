-- Applied to production automatically on merge to main (app/tools/migrate.sh;
-- see app/sql/README.md). Safe to run twice.
--
-- Why: Stargazer will sell a subscription (Stargazer+) and the rest of the
-- Voyage through RevenueCat (plan-payments.md). This file is what the server
-- knows about who has paid. It starts switched OFF: while payments_on() is
-- false no rule in this file or the next ones asks anyone for anything.
--
--   billing_settings   one row: the switch, how many Voyage levels are free,
--                      how many Meteor Rush runs a day count, and when
--                      payments were turned on, the first time and the last.
--   entitlements       what a player may use: (user, key, source, environment)
--                      with an end date, null = for good. `plus` is Stargazer+,
--                      `voyage` the whole Voyage. The environment is part of
--                      the key, so a sandbox purchase can never overwrite or
--                      remove a real one.
--   billing_events     the RevenueCat webhook's log: an event id is stored
--                      once, which is how a repeated delivery is recognised.
--                      user_ids is everyone the event is about (a transfer names
--                      several players), user_id the first of them.
--                      They have no foreign key on purpose: an event about
--                      an account deleted since must still be accepted, or
--                      RevenueCat would go on sending it.
--   entitlement_syncs  how recent the RevenueCat state last applied is, per
--                      player and environment; it stays when the state was
--                      empty.
--   billing_sync_calls when a player last asked for a sync: at most ten times.
--
--   payments_on()              the switch, for everyone.
--   open_entitlements(uid)     internal: the player's rows that count now, the
--       one place that decides it. SANDBOX rows count only for admins, so a
--       test card unlocks nothing for anyone else. What RevenueCat gave stays
--       open for 24 hours past its end date: a renewal reaches us some time
--       after the period ends, and nobody who has paid should find the door
--       shut meanwhile. A state that no longer lists it closes it at once.
--   has_access(uid, key)       internal: is one of those rows for this key?
--       `plus` includes the Voyage. It says nothing about the switch, which is
--       for each gate to ask.
--   rush_runs_today()          how many Meteor Rush runs the caller has started
--       this UTC day (the count start_survival_run holds against the limit).
--       Runs from before payments were last turned on are not counted.
--   my_access()                all of the above for the caller, in one read.
--       plus_until is the real end date, so in those 24 hours it is past while
--       `plus` is still true.
--       voyage_source is where the Voyage comes from: 'revenuecat',
--       'early_player' or 'gift' for one held in its own right, 'plus' for one
--       that lasts as long as the subscription, null for none.
--   apply_entitlements(user, environment, state, fetched_at)   service role
--       only. `state` is ALL that RevenueCat says the player holds now, so it
--       replaces their 'revenuecat' rows of that environment and touches
--       nothing else. `fetched_at` is when the caller STARTED reading it: a
--       state read before the one already applied is ignored (answers false),
--       so a slow call cannot bring back a purchase refunded meanwhile. It is
--       remembered as no later than our own clock, so a caller whose clock runs
--       fast cannot make the next purchase look old.
--   billing_sync_allowed(user)   service role only: counts a sync the player
--       asked for and answers whether it may go ahead, ten in any ten minutes.
--   billing_reconcile_batch(limit)   service role only: up to `limit` (1 to
--       500) players with something from RevenueCat, the ones not synced for
--       longest first, for the job that re-reads them.
--   enable_payments()          the first time ever, whoever is past
--       the free levels keeps the Voyage for good ('early_player'). Only the
--       first time: campaign_clears is written by the client, so a second
--       snapshot would turn made-up clears into free Voyages. Answers how many
--       players it gave the Voyage to.
--   disable_payments()         entitlements stay as they are.
--       Both are for an admin signed in to the app, or for whoever is connected
--       to the database itself as postgres (the SQL editor). Requests to the
--       API never are: they all arrive on the `authenticator` login.
--
-- Access: RLS is on and players have no grant on any of these tables. The
-- service role (the Edge Functions) may read them, billing_sync_calls aside,
-- and write only billing_events; the rest changes through the functions here.
-- It may also read profiles.id, to tell a player from an account deleted since.

create table if not exists public.billing_settings (
  id boolean primary key default true check (id),   -- one row, ever
  enabled boolean not null default false,
  voyage_free_until int not null default 10 check (voyage_free_until between 0 and 100),
  rush_daily_runs int not null default 3 check (rush_daily_runs >= 0),
  first_enabled_at timestamptz,
  enabled_at timestamptz,   -- the last time it went from off to on
  updated_at timestamptz not null default now()
);
insert into public.billing_settings (id) values (true) on conflict (id) do nothing;

create table if not exists public.entitlements (
  user_id uuid not null references public.profiles (id) on delete cascade,
  key text not null check (key in ('plus', 'voyage')),
  source text not null check (source in ('revenuecat', 'early_player', 'gift')),
  environment text not null default 'PRODUCTION' check (environment in ('PRODUCTION', 'SANDBOX')),
  expires_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, key, source, environment)
);

create table if not exists public.billing_events (
  id text primary key,
  type text not null,
  user_id uuid,
  user_ids uuid[] not null default '{}',
  environment text check (environment in ('PRODUCTION', 'SANDBOX')),
  received_at timestamptz not null default now(),
  processed_at timestamptz
);

create table if not exists public.entitlement_syncs (
  user_id uuid not null references public.profiles (id) on delete cascade,
  environment text not null check (environment in ('PRODUCTION', 'SANDBOX')),
  fetched_at timestamptz not null,
  primary key (user_id, environment)
);

create table if not exists public.billing_sync_calls (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  calls timestamptz[] not null default '{}'
);

alter table public.entitlement_syncs enable row level security;
alter table public.billing_sync_calls enable row level security;
alter table public.billing_settings enable row level security;
alter table public.entitlements enable row level security;
alter table public.billing_events enable row level security;

revoke all on public.billing_settings, public.entitlements, public.billing_events, public.entitlement_syncs, public.billing_sync_calls
  from public, anon, authenticated, service_role;
grant select on public.billing_settings, public.entitlements, public.entitlement_syncs to service_role;
grant select, insert, update on public.billing_events to service_role;
grant select (id) on public.profiles to service_role;

-- ============================================================
-- Reading
-- ============================================================

create or replace function public.payments_on()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select enabled from public.billing_settings), false);
$$;

create or replace function public.open_entitlements(p_uid uuid)
returns setof public.entitlements language sql stable security definer set search_path = public as $$
  select e.* from public.entitlements e
   where e.user_id = p_uid
     and (e.expires_at is null
          or e.expires_at > now() - case when e.source = 'revenuecat' then interval '24 hours' else interval '0' end)
     and (e.environment = 'PRODUCTION' or exists (select 1 from public.admins a where a.user_id = p_uid));
$$;

create or replace function public.has_access(p_uid uuid, p_key text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.open_entitlements(p_uid) e
     where e.key = p_key or (p_key = 'voyage' and e.key = 'plus')
  );
$$;

create or replace function public.rush_runs_today()
returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from public.survival_runs
   where user_id = auth.uid()
     and started_at >= greatest(   -- which skips a null
           date_trunc('day', now() at time zone 'utc') at time zone 'utc',
           (select enabled_at from public.billing_settings));
$$;

create or replace function public.my_access()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  cfg public.billing_settings%rowtype;
  v_plus boolean := public.has_access(uid, 'plus');
  v_until timestamptz;
  v_source text;
begin
  select * into cfg from public.billing_settings;

  -- a null end date wins, it never ends
  select case when bool_or(e.expires_at is null) then null else max(e.expires_at) end into v_until
    from public.open_entitlements(uid) e where e.key = 'plus';

  select e.source into v_source
    from public.open_entitlements(uid) e where e.key = 'voyage'
   order by e.expires_at desc nulls first, array_position(array['revenuecat', 'early_player', 'gift'], e.source)
   limit 1;
  if v_source is null and v_plus then v_source := 'plus'; end if;

  return jsonb_build_object(
    'payments_on', public.payments_on(),
    'plus', v_plus,
    'plus_until', v_until,
    'voyage', public.has_access(uid, 'voyage'),
    'voyage_source', v_source,
    'voyage_free_until', cfg.voyage_free_until,
    'rush_daily_runs', cfg.rush_daily_runs,
    'rush_runs_today', public.rush_runs_today()
  );
end;
$$;

-- ============================================================
-- What RevenueCat says
-- ============================================================

create or replace function public.apply_entitlements(p_user uuid, p_environment text, p_entitlements jsonb, p_fetched_at timestamptz)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if p_environment is null or p_environment not in ('PRODUCTION', 'SANDBOX') then
    raise exception 'unknown billing environment' using errcode = '22023';
  end if;
  -- a date ahead of the clock would make every later state look old
  if p_fetched_at is null or p_fetched_at > now() + interval '5 minutes' then
    raise exception 'bad fetch time' using errcode = '22023';
  end if;
  if jsonb_typeof(p_entitlements) is distinct from 'array' then
    raise exception 'entitlements must be a list' using errcode = '22023';
  end if;
  -- expires_at has to be there, null included: a missing date must not read as "for good"
  if exists (
    select 1 from jsonb_array_elements(p_entitlements) as x
    where jsonb_typeof(x) is distinct from 'object'
       or coalesce(x ->> 'key', '') not in ('plus', 'voyage')
       or not (x ? 'expires_at')
       or (jsonb_typeof(x -> 'expires_at') <> 'null'
           and (jsonb_typeof(x -> 'expires_at') <> 'string'
                or x ->> 'expires_at' !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:?\d{2})$'))
  ) then
    raise exception 'an entitlement is malformed' using errcode = '22023';
  end if;
  if (select count(distinct x ->> 'key') <> count(*) from jsonb_array_elements(p_entitlements) as x) then
    raise exception 'an entitlement is listed twice' using errcode = '22023';
  end if;

  -- one call at a time for a player
  perform pg_advisory_xact_lock(hashtextextended('entitlements:' || p_user, 0));
  perform 1 from public.profiles where id = p_user for key share;
  if not found then
    raise exception 'unknown player' using errcode = 'P0002';
  end if;

  if exists (select 1 from public.entitlement_syncs
              where user_id = p_user and environment = p_environment and fetched_at > p_fetched_at) then
    return false;
  end if;
  insert into public.entitlement_syncs as s (user_id, environment, fetched_at)
  values (p_user, p_environment, least(p_fetched_at, now()))
  on conflict (user_id, environment) do update set fetched_at = greatest(s.fetched_at, excluded.fetched_at);

  delete from public.entitlements
   where user_id = p_user and source = 'revenuecat' and environment = p_environment;
  insert into public.entitlements (user_id, key, source, environment, expires_at)
  select p_user, x ->> 'key', 'revenuecat', p_environment, (x ->> 'expires_at')::timestamptz
    from jsonb_array_elements(p_entitlements) as x;
  return true;
end;
$$;

-- A refused call is not counted, so asking again and again does not push the wait further away.
create or replace function public.billing_sync_allowed(p_user uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  recent timestamptz[];
begin
  if not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'unknown player' using errcode = 'P0002';
  end if;
  insert into public.billing_sync_calls (user_id) values (p_user) on conflict (user_id) do nothing;
  -- the row lock makes two calls at once take turns
  select calls into recent from public.billing_sync_calls where user_id = p_user for update;
  recent := array(select t from unnest(recent) t where t > now() - interval '10 minutes');
  if cardinality(recent) >= 10 then return false; end if;
  update public.billing_sync_calls set calls = recent || now() where user_id = p_user;
  return true;
end;
$$;

-- A player whose purchases are in both environments goes by the one synced longer ago; never synced comes first.
create or replace function public.billing_reconcile_batch(p_limit int)
returns setof uuid language sql stable security definer set search_path = public as $$
  select e.user_id
    from public.entitlements e
    left join public.entitlement_syncs s on s.user_id = e.user_id and s.environment = e.environment
   where e.source = 'revenuecat'
   group by e.user_id
   order by min(coalesce(s.fetched_at, '-infinity')), e.user_id
   limit least(greatest(coalesce(p_limit, 1), 1), 500);
$$;

-- ============================================================
-- The switch
-- ============================================================

-- An admin, or a direct postgres connection with no signed-in user on it. session_user is the login the
-- connection was opened with: security definer and `set role` do not change it.
create or replace function public.may_switch_payments()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin()
      or (session_user = 'postgres'
          and coalesce(current_setting('request.jwt.claims', true), '') = ''
          and coalesce(current_setting('request.jwt.claim.sub', true), '') = '');
$$;

create or replace function public.enable_payments()
returns int language plpgsql security definer set search_path = public as $$
declare
  cfg public.billing_settings%rowtype;
  given int := 0;
begin
  if not public.may_switch_payments() then
    raise exception 'only admins can turn payments on' using errcode = '42501';
  end if;
  select * into cfg from public.billing_settings for update;

  if cfg.first_enabled_at is null then
    -- a clear being saved right now lands either in the snapshot or after the switch, never in between
    lock table public.campaign_clears in share row exclusive mode;
    insert into public.entitlements (user_id, key, source)
    select distinct user_id, 'voyage', 'early_player' from public.campaign_clears
     where level_no > cfg.voyage_free_until
    on conflict do nothing;
    get diagnostics given = row_count;
  end if;

  update public.billing_settings
     set enabled = true, first_enabled_at = coalesce(first_enabled_at, now()),
         enabled_at = case when enabled then enabled_at else now() end,   -- turning it on twice moves nothing
         updated_at = now()
   where id;
  return given;
end;
$$;

create or replace function public.disable_payments()
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.may_switch_payments() then
    raise exception 'only admins can turn payments off' using errcode = '42501';
  end if;
  update public.billing_settings set enabled = false, updated_at = now() where id;
end;
$$;

revoke all on function public.payments_on() from public, anon, authenticated, service_role;
revoke all on function public.open_entitlements(uuid) from public, anon, authenticated, service_role;
revoke all on function public.billing_reconcile_batch(int) from public, anon, authenticated, service_role;
revoke all on function public.has_access(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.rush_runs_today() from public, anon, authenticated, service_role;
revoke all on function public.my_access() from public, anon, authenticated, service_role;
revoke all on function public.apply_entitlements(uuid, text, jsonb, timestamptz) from public, anon, authenticated, service_role;
revoke all on function public.billing_sync_allowed(uuid) from public, anon, authenticated, service_role;
revoke all on function public.may_switch_payments() from public, anon, authenticated, service_role;
revoke all on function public.enable_payments() from public, anon, authenticated, service_role;
revoke all on function public.disable_payments() from public, anon, authenticated, service_role;
grant execute on function public.payments_on() to anon, authenticated, service_role;
grant execute on function public.has_access(uuid, text) to service_role;
grant execute on function public.rush_runs_today() to authenticated;
grant execute on function public.my_access() to anon, authenticated;
grant execute on function public.apply_entitlements(uuid, text, jsonb, timestamptz) to service_role;
grant execute on function public.billing_sync_allowed(uuid) to service_role;
grant execute on function public.billing_reconcile_batch(int) to service_role;
grant execute on function public.enable_payments() to authenticated;
grant execute on function public.disable_payments() to authenticated;
