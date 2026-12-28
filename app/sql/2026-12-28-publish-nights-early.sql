-- Applied to production automatically on merge to main (app/tools/migrate.sh;
-- see app/sql/README.md). Safe to run twice.
--
-- Why: the daily job is set for 00:00 GMT, but GitHub starts it hours late
-- (03:57 to 05:50 in the last days of December 2026). Whoever plays before it
-- has run gets a week made on their device, and those clears are not recorded.
-- The job (app/tools/publish-daily.ts) now stores tomorrow's week the day
-- before. That needs two things here:
--
--   daily_levels  players read a day's levels only once the day has started
--       (current_puzzle_day(), GMT): a row holds the answer too. The service
--       role still reads them all.
--   save_generation_config, delete_generation_config, delete_daily_manual_level
--       refuse a night that is already published, which their change could no
--       longer reach (save_daily_manual_level already did). The rest of each
--       function is as it was.

drop policy if exists daily_levels_read on public.daily_levels;
create policy daily_levels_read on public.daily_levels for select to anon, authenticated
  using (day <= (select public.current_puzzle_day()));

create or replace function public.save_generation_config(
  p_mode text, p_effective_from_day integer, p_schedule jsonb, p_note text default ''
) returns bigint language plpgsql security definer set search_path = public as $$
declare
  saved_id bigint;
  last_published int;
begin
  if not public.is_admin() then
    raise exception 'only admins can change level generation' using errcode = '42501';
  end if;
  if p_effective_from_day <= public.current_puzzle_day() then
    raise exception 'a config can only take effect from tomorrow (day %) on', public.current_puzzle_day() + 1;
  end if;
  select max(day) into last_published from public.daily_levels;
  if p_mode = 'daily' and p_effective_from_day <= last_published then
    raise exception 'day % is already published: a config can take effect from day % on', p_effective_from_day, last_published + 1;
  end if;
  if jsonb_typeof(p_schedule) <> 'object'
     or p_schedule->>'version' is distinct from '1'
     or jsonb_typeof(p_schedule->'sites') <> 'array'
     or jsonb_array_length(p_schedule->'sites') <> 7 then
    raise exception 'not a schedule: expected version 1 with 7 sites';
  end if;

  insert into public.generation_configs (mode, effective_from_day, schedule, note, created_by)
  values (p_mode, p_effective_from_day, p_schedule, coalesce(p_note, ''), auth.uid())
  on conflict (mode, effective_from_day) do update
    set schedule = excluded.schedule, note = excluded.note,
        created_by = excluded.created_by, created_at = now()
  returning id into saved_id;
  return saved_id;
end;
$$;

create or replace function public.delete_generation_config(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'only admins can change level generation' using errcode = '42501';
  end if;
  delete from public.generation_configs
    where id = p_id and effective_from_day > public.current_puzzle_day()
      and not (mode = 'daily' and exists (select 1 from public.daily_levels where day >= effective_from_day));
  if not found then
    raise exception 'no scheduled config % (configs already in force, or already used for a published night, cannot be deleted)', p_id;
  end if;
end;
$$;

create or replace function public.delete_daily_manual_level(p_day int, p_idx int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'only admins can pin a hand-drawn sky' using errcode = '42501';
  end if;
  if exists (select 1 from public.daily_levels where day = p_day and idx = p_idx) then
    raise exception 'day % sky % is already published', p_day, p_idx using errcode = '22023';
  end if;
  delete from public.daily_manual_levels
    where day = p_day and idx = p_idx and day > public.current_puzzle_day();
  if not found then
    raise exception 'no upcoming hand-drawn sky for day % sky %', p_day, p_idx using errcode = 'P0002';
  end if;
end;
$$;
