-- Applied to production automatically on merge to main (app/tools/migrate.sh;
-- see app/sql/README.md). Safe to run twice.
--
-- Why: every level of every pool could be read straight from pool_levels, or
-- by calling pool_pick on any pool, so asking for payment in campaign_level
-- alone would have closed nothing. The app reads neither: it asks
-- campaign_level and survival_level. Closing them applies whether or not
-- payments are on (the one rule of this set that does).
--
--   pool_levels       no longer readable by players. The service role keeps
--                     its read (2026-10-24-service-role-reads.sql).
--   pool_pick         internal: only survival_level and submit_survival_site
--                     call it, both as their owner.
--   survival_level    now security definer, because it read pool_levels with
--                     the caller's rights. Same answers as before while
--                     payments are off; with payments on, see below. The
--                     other readers of the table (campaign_level,
--                     submit_survival_site, create_match, pick_match_level and
--                     the publish functions) already ran as their owner.
--
-- With payments on:
--
--   survival_level(seed, step)  needs a signed-in player (signing out would
--       otherwise be free practice). While a run of theirs with that seed is
--       on the clock it serves that run, from the pool the run was started on,
--       which is the one submit_survival_site judges by. Any other seed is
--       practice: PT402 'needs plus'. So the app must start the run before
--       it asks for the first level. The run's levels stay readable for 30 s
--       past its end, because the player's own clock starts a moment after the
--       server's; nothing can be banked in that time.
--   practice_level(seed, step)  internal: what practice plays. Never the
--       survival pool, which is small enough to learn by heart: practising it
--       would be paying for a better score. It plays past nights instead, which
--       Stargazer+ opens anyway, up to the day before yesterday. Steps 0 to 4
--       take a night's skies 0 to 4, about the ramp of a counted run, and every
--       later step a fifth sky. Each step is a different night, in an order
--       shuffled by the seed, until the nights run out; then they start over.
--       The order for a seed holds until another night joins the list. P0002
--       when there are no past nights yet.
--
-- There was a second way in to the pools: level_pools stays readable (the app
-- looks there to see whether a mode has levels), and its `curve` holds the
-- skies an admin drew by hand, tiers[].manual, which ARE levels. The app reads
-- the column but uses nothing in it, so the column stays and the drawings go:
--
--   level_pool_drawings   the curve as published, for pools that had drawings.
--                         Nobody reads it through the API.
--   a trigger on level_pools does the move for each new pool, and the end of
--   this file for those already published. What is left is the same curve with
--   `manual: []`, which the curve's own rules refuse, so it can never be taken
--   for the whole one and published again.

drop policy if exists pool_levels_read on public.pool_levels;
revoke all on public.pool_levels from public, anon, authenticated;
grant select on public.pool_levels to service_role;

revoke all on function public.pool_pick(bigint, text, int) from public, anon, authenticated, service_role;

create or replace function public.practice_level(p_seed text, p_step int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  nights int[];
  lv jsonb;
begin
  select array_agg(day order by hashtext(p_seed || ':' || day), day) into nights
    from (select day from public.daily_levels
           where day <= public.current_puzzle_day() - 2
           group by day having count(*) = 7) as past;
  if nights is null then
    raise exception 'no past nights to practise on yet' using errcode = 'P0002';
  end if;
  select level into lv from public.daily_levels
   where day = nights[1 + p_step % cardinality(nights)] and idx = least(p_step, 4);
  return lv;
end;
$$;

revoke all on function public.practice_level(text, int) from public, anon, authenticated, service_role;

create or replace function public.survival_level(p_seed text, p_step int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  pool bigint;
begin
  if p_seed is null or length(p_seed) = 0 or length(p_seed) > 64 or p_step is null or p_step < 0 then
    raise exception 'bad survival request' using errcode = '22023';
  end if;
  if public.payments_on() then
    if uid is null then
      raise exception 'sign in to play a survival run' using errcode = '28000';
    end if;
    select r.pool_id into pool from public.survival_runs r
     where r.user_id = uid and r.seed = p_seed and r.status = 'running' and r.ends_at > now() - interval '30 seconds'
     order by r.started_at desc limit 1;
    if pool is null then
      if not public.has_access(uid, 'plus') then
        raise exception 'needs plus: Meteor Rush practice' using errcode = 'PT402';
      end if;
      return public.practice_level(p_seed, p_step);
    end if;
  else
    pool := public.latest_pool('survival');
    if pool is null then
      raise exception 'no survival levels published' using errcode = 'P0002';
    end if;
  end if;
  return public.pool_pick(pool, p_seed, p_step);
end;
$$;

revoke all on function public.survival_level(text, int) from public, anon, authenticated, service_role;
grant execute on function public.survival_level(text, int) to anon, authenticated;

-- ============================================================
-- The drawings inside a pool's curve
-- ============================================================

create table if not exists public.level_pool_drawings (
  pool_id bigint primary key references public.level_pools (id) on delete cascade,
  curve jsonb not null
);

alter table public.level_pool_drawings enable row level security;
revoke all on public.level_pool_drawings from public, anon, authenticated, service_role;

-- The same curve with every tier's drawings taken out (untouched when it has none).
create or replace function public.curve_without_drawings(p_curve jsonb)
returns jsonb language sql immutable set search_path = public as $$
  select case when jsonb_typeof(p_curve -> 'tiers') = 'array' and jsonb_array_length(p_curve -> 'tiers') > 0
    then jsonb_set(p_curve, '{tiers}', (
      select jsonb_agg(case when jsonb_typeof(t) = 'object' and t ? 'manual' then t || '{"manual":[]}' else t end order by i)
        from jsonb_array_elements(p_curve -> 'tiers') with ordinality as x(t, i)))
    else p_curve end;
$$;

create or replace function public.level_pools_hide_drawings()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  open_curve jsonb := public.curve_without_drawings(new.curve);
begin
  if open_curve is distinct from new.curve then
    insert into public.level_pool_drawings (pool_id, curve) values (new.id, new.curve);
    update public.level_pools set curve = open_curve where id = new.id;
  end if;
  return null;
end;
$$;

revoke all on function public.curve_without_drawings(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.level_pools_hide_drawings() from public, anon, authenticated, service_role;

drop trigger if exists trg_level_pools_hide_drawings on public.level_pools;
create trigger trg_level_pools_hide_drawings
  after insert on public.level_pools
  for each row execute function public.level_pools_hide_drawings();

-- the pools already published
insert into public.level_pool_drawings (pool_id, curve)
  select id, curve from public.level_pools where public.curve_without_drawings(curve) is distinct from curve
  on conflict (pool_id) do nothing;
update public.level_pools set curve = public.curve_without_drawings(curve)
  where public.curve_without_drawings(curve) is distinct from curve;
