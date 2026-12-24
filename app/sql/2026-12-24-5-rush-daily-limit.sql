-- Applied to production automatically on merge to main (app/tools/migrate.sh;
-- see app/sql/README.md). Safe to run twice.
--
-- Why: with payments on, a player has billing_settings.rush_daily_runs (3)
-- Meteor Rush runs a UTC day that count, the same for everyone: Stargazer+
-- buys practice, never another go at the board. With payments off
-- nothing here applies.
--
--   start_survival_run(seed)    refuses once today's runs are used up. A run
--       given up counts, or a player would start over until one went well. This
--       is not something buying lifts, so it is not a PT402: P0001 'no counted
--       runs left today'. A lock per player makes two calls at once wait for
--       each other, so they cannot both take the last run. The seed decides
--       the order of the skies, so a player cannot start on one they have
--       already used (22023). Except for a run still on the clock: asking for
--       it again answers the same run, for an app that never got the first
--       reply. It costs no second run and its clock goes on as it was.
--
-- rush_runs_today() is in 2026-12-24-1-billing-entitlements.sql, and what a run
-- or practice is shown, survival_level, in 2026-12-24-2-close-level-reads.sql.

create or replace function public.start_survival_run(p_seed text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  rid uuid;
  pool bigint := public.latest_pool('survival');
begin
  if uid is null then
    raise exception 'sign in to rank a survival run' using errcode = '28000';
  end if;
  if p_seed is null or length(p_seed) = 0 or length(p_seed) > 64 then
    raise exception 'bad survival request' using errcode = '22023';
  end if;
  if pool is null then
    raise exception 'no survival levels published' using errcode = 'P0002';
  end if;

  if public.payments_on() then
    perform pg_advisory_xact_lock(hashtextextended('rush:' || uid, 0));
    select id into rid from public.survival_runs
     where user_id = uid and seed = p_seed and status = 'running' and ends_at >= now()
     order by started_at desc limit 1;
    if rid is not null then return rid; end if;
    if public.rush_runs_today() >= (select rush_daily_runs from public.billing_settings) then
      raise exception 'no counted runs left today' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.survival_runs where user_id = uid and seed = p_seed) then
      raise exception 'that run seed was already used' using errcode = '22023';
    end if;
  end if;

  -- a run left open whose clock has run out is over
  update public.survival_runs set status = 'done'
   where user_id = uid and status = 'running' and ends_at < now();

  insert into public.survival_runs (user_id, ends_at, seed, pool_id)
  values (uid, now() + interval '180 seconds', p_seed, pool)
  returning id into rid;
  return rid;
end;
$$;

revoke all on function public.start_survival_run(text) from public, anon, authenticated, service_role;
grant execute on function public.start_survival_run(text) to authenticated;
