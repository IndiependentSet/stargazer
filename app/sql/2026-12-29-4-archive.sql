-- Applied to production automatically on merge to main (app/tools/migrate.sh;
-- see app/sql/README.md). Safe to run twice.
--
-- Why: with payments on, the nights gone by are an archive that Stargazer+
-- opens. Tonight stays free and complete, and a night to come is nobody's to
-- read (2026-12-28-publish-nights-early.sql, whose rule this replaces). With payments off daily_levels and
-- site_clears behave as before, and the archive is shut to all but those who
-- hold Stargazer+ already.
--
--   daily_levels          with payments on, read directly only from yesterday
--                         on: yesterday because a page opened before midnight
--                         is still playing it. Never past today, payments on
--                         or off. Admins read every night up to today; the
--                         daily job is the service role, which RLS skips.
--   archive_days()        the past nights that can be opened (all seven skies
--                         published, up to yesterday), newest first. For
--                         everyone, on or off: it is only a list of numbers.
--   archive_week(day)     that night's seven levels, in site order. Needs
--                         Stargazer+ (PT402 'needs plus'). While payments
--                         are off whoever has it goes on using it, and the
--                         others get 0A000: there is nothing to buy.
--   archive_clears        a player's best on each archive sky, apart from
--                         site_clears so that no board, streak, badge or
--                         statistic can count it.
--   record_archive_clear(day, idx, nodes)   its only writer. The server takes
--                         the level from daily_levels and checks the stars lit
--                         against it, so par and difficulty are never the
--                         client's word. A worse replay changes nothing.
--                         Answers the row as it stands.
--   site_clears           with payments on, only last night and tonight can be
--                         recorded: otherwise the archive would be a way to
--                         fill old nights and climb the all-time board. The app
--                         only ever saves the night it was opened on, so a page
--                         left open past the following midnight is all that
--                         gets refused.
--
-- Access: a player reads only their own archive_clears and nobody writes them
-- directly.

drop policy if exists daily_levels_read on public.daily_levels;
create policy daily_levels_read on public.daily_levels for select to anon, authenticated using (
  day <= (select public.current_puzzle_day())
  and (
    (select not public.payments_on())
    or day >= (select public.current_puzzle_day() - 1)
    or (select public.is_admin())
  )
);

-- ============================================================
-- Reading the archive
-- ============================================================

create or replace function public.archive_days()
returns setof int language sql stable security definer set search_path = public as $$
  select day from public.daily_levels
   where day < public.current_puzzle_day()
   group by day having count(*) = 7
   order by day desc;
$$;

create or replace function public.archive_week(p_day int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  week jsonb;
begin
  if not public.has_access(auth.uid(), 'plus') then
    if not public.payments_on() then
      raise exception 'the archive is not open' using errcode = '0A000';
    end if;
    raise exception 'needs plus: past nights' using errcode = 'PT402';
  end if;
  select jsonb_agg(level order by idx) into week from public.daily_levels
   where day = p_day and day < public.current_puzzle_day();
  if week is null or jsonb_array_length(week) <> 7 then
    raise exception 'night % is not in the archive', p_day using errcode = 'P0002';
  end if;
  return week;
end;
$$;

revoke all on function public.archive_days() from public, anon, authenticated, service_role;
revoke all on function public.archive_week(int) from public, anon, authenticated, service_role;
grant execute on function public.archive_days() to anon, authenticated;
grant execute on function public.archive_week(int) to anon, authenticated;

-- ============================================================
-- Playing it
-- ============================================================

create table if not exists public.archive_clears (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day_number int not null check (day_number >= 1),
  site_index int not null check (site_index between 0 and 6),
  cats_used int not null check (cats_used >= 1),
  par int not null check (par >= 1),
  stars smallint not null check (stars between 1 and 3),
  cleared_at timestamptz not null default now(),
  primary key (user_id, day_number, site_index)
);

alter table public.archive_clears enable row level security;

drop policy if exists archive_clears_select_own on public.archive_clears;
create policy archive_clears_select_own on public.archive_clears
  for select to authenticated using (user_id = auth.uid());

revoke all on public.archive_clears from public, anon, authenticated, service_role;
grant select on public.archive_clears to authenticated;

create or replace function public.record_archive_clear(p_day int, p_idx int, p_nodes int[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  lv jsonb;
  v_par int;
  v_used int := cardinality(p_nodes);
  saved public.archive_clears%rowtype;
begin
  if uid is null then
    raise exception 'sign in first' using errcode = '28000';
  end if;
  if p_idx is null or p_idx not between 0 and 6 then
    raise exception 'a night has skies 0 to 6' using errcode = '22023';
  end if;
  if p_nodes is null then
    raise exception 'missing cats' using errcode = '22023';
  end if;
  lv := public.archive_week(p_day) -> p_idx;   -- asks for Stargazer+, and that the night is in the archive
  v_par := (lv ->> 'k')::int;
  -- one cat over par is the most the board lets a player hire (OVER_PAR_ALLOWANCE)
  if v_used > v_par + 1 then
    raise exception 'too many cats' using errcode = '22023';
  end if;
  if v_used < v_par then
    raise exception 'cover is smaller than par' using errcode = '22023';
  end if;
  if not public.cover_is_valid(lv, p_nodes) then   -- a repeated or unknown node too
    raise exception 'cats do not cover the level' using errcode = '22023';
  end if;

  insert into public.archive_clears as a (user_id, day_number, site_index, cats_used, par, stars)
  values (uid, p_day, p_idx, v_used, v_par, (lv ->> 'stars')::smallint)
  on conflict (user_id, day_number, site_index) do update set cats_used = least(a.cats_used, excluded.cats_used)
  returning * into saved;
  return jsonb_build_object('cats_used', saved.cats_used, 'par', saved.par, 'stars', saved.stars);
end;
$$;

revoke all on function public.record_archive_clear(int, int, int[]) from public, anon, authenticated, service_role;
grant execute on function public.record_archive_clear(int, int, int[]) to authenticated;

-- ============================================================
-- The nights that still count
-- ============================================================

create or replace function public.site_clears_open_nights()
returns trigger language plpgsql set search_path = public as $$
declare
  today int := public.current_puzzle_day();
begin
  if public.payments_on() and (
       new.day_number not between today - 1 and today
       or (tg_op = 'UPDATE' and old.day_number not between today - 1 and today)) then
    raise exception 'that night can no longer be recorded' using errcode = '22023';
  end if;
  return new;
end;
$$;

revoke all on function public.site_clears_open_nights() from public, anon, authenticated, service_role;

drop trigger if exists trg_site_clears_open_nights on public.site_clears;
create trigger trg_site_clears_open_nights
  before insert or update on public.site_clears
  for each row execute function public.site_clears_open_nights();
