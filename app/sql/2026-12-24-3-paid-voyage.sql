-- Applied to production automatically on merge to main (app/tools/migrate.sh;
-- see app/sql/README.md). Safe to run twice.
--
-- Why: with payments on, the Voyage is free up to
-- billing_settings.voyage_free_until (22, the Moon and Mercury) and the rest
-- needs the Voyage or Stargazer+. With payments off nothing here applies.
--
--   campaign_level(n)   past the free levels answers PT402 'needs voyage' to
--                       whoever has neither, signed out included. PT402 is how
--                       a function makes the API answer HTTP 402: every refusal
--                       in this set that buying something lifts uses it, and
--                       its message starts with 'needs voyage' or 'needs plus'.
--                       Which pool a level comes from is as in
--                       2026-10-29-campaign-pool-follows-player.sql.
--   campaign_clears     the client writes its own rows, so a trigger refuses
--                       the same levels there: no stars on the voyage board
--                       for levels the player could not have opened. Clears
--                       already saved stay, whatever happens to the
--                       subscription.

create or replace function public.campaign_level(p_level_no int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  v int;
  pool bigint;
  lv jsonb;
begin
  if p_level_no is null or p_level_no not between 1 and 100 then
    raise exception 'campaign levels are 1 to 100' using errcode = '22023';
  end if;
  if public.payments_on()
     and p_level_no > (select voyage_free_until from public.billing_settings)
     and not public.has_access(uid, 'voyage') then
    raise exception 'needs voyage: level % is not free', p_level_no using errcode = 'PT402';
  end if;
  if uid is not null then
    select pool_version into v from public.campaign_clears where user_id = uid and level_no = p_level_no;
    if v is null then v := public.campaign_pool_version(uid); end if;
    if v is not null then
      select id into pool from public.level_pools where mode = 'campaign' and version = v;
    end if;
  end if;
  if pool is null then pool := public.latest_pool('campaign'); end if;
  if pool is null then
    raise exception 'no campaign levels published' using errcode = 'P0002';
  end if;
  select level into lv from public.pool_levels where pool_id = pool and slot = p_level_no;
  if lv is null then
    raise exception 'campaign level % is missing from the pool', p_level_no using errcode = 'P0002';
  end if;
  return lv;
end;
$$;

revoke all on function public.campaign_level(int) from public, anon, authenticated, service_role;
grant execute on function public.campaign_level(int) to anon, authenticated;

-- security definer: it runs for the player, who may not call has_access
create or replace function public.campaign_clears_need_access()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.payments_on()
     and new.level_no > (select voyage_free_until from public.billing_settings)
     and not public.has_access(new.user_id, 'voyage') then
    raise exception 'needs voyage: level % is not free', new.level_no using errcode = 'PT402';
  end if;
  return new;
end;
$$;

revoke all on function public.campaign_clears_need_access() from public, anon, authenticated, service_role;

drop trigger if exists trg_campaign_clears_need_access on public.campaign_clears;
create trigger trg_campaign_clears_need_access
  before insert or update on public.campaign_clears
  for each row execute function public.campaign_clears_need_access();
