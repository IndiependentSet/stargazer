-- Applied to production automatically on merge to main (app/tools/migrate.sh;
-- see app/sql/README.md). Safe to run twice.
-- Run AFTER 2026-12-31-your-data.sql (it remakes export_my_data()).
--
-- Why: handles and pictures are public, so a player can report one, a person
-- (an admin) decides, and both sides are told (Regulation (EU) 2022/2065, art.
-- 16 and 17).
--
--   player_reports     one report: who made it, about whom, the handle and
--                      picture as they were then, and how it ended:
--                        open      nobody has looked yet
--                        kept      looked at and left as it is
--                        removed   the picture was taken away, or the handle
--                                  replaced with a random one
--                        gone      the player had already changed it
--                      The picture is dropped once decided, and the whole row a
--                      year after that. It goes with either player's account.
--   report_player()    a signed-in player reports somebody else. Reporting the
--                      same thing again while it is open replaces the reason.
--                      20 a day at most.
--   my_messages()      what the CALLER should know: reports they made that were
--                      decided, and things of theirs that were removed (never
--                      by whom they were reported).
--   messages_seen()    marks those as read.
--   list_reports()     admins: what is open, and what was decided lately.
--   open_reports()     how many handles and pictures wait; 0 for non-admins.
--   decide_report()    admins: keep or remove. It settles every open report of
--                      that same handle or picture at once, and never touches
--                      one the player has changed since.
--
-- Access: the table through these functions only, each for signed-in players.

create table if not exists public.player_reports (
  id bigint generated always as identity primary key,
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  player_id uuid not null references public.profiles (id) on delete cascade,
  what text not null check (what in ('handle', 'picture')),
  reason text not null check (reason in ('illegal', 'abusive', 'impersonation', 'other')),
  details text not null default '' check (length(details) <= 500),
  handle text not null,
  picture text,
  status text not null default 'open' check (status in ('open', 'kept', 'removed', 'gone')),
  note text not null default '' check (length(note) <= 500),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references public.profiles (id) on delete set null,
  seen_by_reporter boolean not null default false,
  seen_by_player boolean not null default false,
  check (reporter_id <> player_id)
);
create unique index if not exists player_reports_one_open on public.player_reports (reporter_id, player_id, what) where status = 'open';
create index if not exists player_reports_player_idx on public.player_reports (player_id);

alter table public.player_reports enable row level security;
revoke all on public.player_reports from public, anon, authenticated;

create or replace function public.report_player(p_player uuid, p_what text, p_reason text, p_details text default '')
returns void language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  p public.profiles%rowtype;
begin
  if uid is null then
    raise exception 'sign in first' using errcode = '28000';
  end if;
  if p_player = uid then
    raise exception 'that is you' using errcode = '22023';
  end if;
  select * into p from public.profiles where id = p_player;
  if not found then
    raise exception 'no such player' using errcode = 'P0002';
  end if;
  -- the drawn icons are the game's own: only a photo can be reported
  if p_what = 'picture' and coalesce(p.avatar, '') not like 'data:%' then
    raise exception 'no picture to report' using errcode = 'P0002';
  end if;
  delete from public.player_reports where decided_at < now() - interval '1 year';
  if (select count(*) from public.player_reports where reporter_id = uid and created_at > now() - interval '1 day') >= 20 then
    raise exception 'too many reports today' using errcode = 'P0001';
  end if;
  insert into public.player_reports (reporter_id, player_id, what, reason, details, handle, picture)
  values (uid, p_player, p_what, p_reason, btrim(coalesce(p_details, '')), p.username, case when p_what = 'picture' then p.avatar end)
  on conflict (reporter_id, player_id, what) where status = 'open'
  do update set reason = excluded.reason, details = excluded.details, handle = excluded.handle, picture = excluded.picture;
end;
$$;

create or replace function public.my_messages()
returns table (id bigint, mine boolean, what text, handle text, reason text, status text, note text, decided_at timestamptz, seen boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'sign in first' using errcode = '28000';
  end if;
  return query
    select * from (
      -- one decision settles every report of a thing: its owner hears of it once
      (select distinct on (r.what, r.decided_at) r.id, true, r.what, r.handle, r.reason, r.status, r.note, r.decided_at, r.seen_by_player
         from public.player_reports r where r.player_id = me and r.status = 'removed' order by r.what, r.decided_at, r.id)
      union all
      select r.id, false, r.what, r.handle, r.reason, r.status, '', r.decided_at, r.seen_by_reporter
        from public.player_reports r where r.reporter_id = me and r.status <> 'open'
    ) m order by 8 desc limit 50;
end;
$$;

create or replace function public.messages_seen()
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '28000';
  end if;
  update public.player_reports set seen_by_player = true where player_id = auth.uid() and status <> 'open' and not seen_by_player;
  update public.player_reports set seen_by_reporter = true where reporter_id = auth.uid() and status <> 'open' and not seen_by_reporter;
end;
$$;

-- Internal: is the reported handle or picture still the player's?
create or replace function public.report_still_there(r public.player_reports)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = r.player_id
    and case when r.what = 'picture' then p.avatar is not distinct from r.picture else p.username = r.handle end);
$$;

create or replace function public.list_reports()
returns table (id bigint, player_id uuid, what text, reason text, details text, handle text, handle_now text, picture text,
               still_there boolean, reporter text, status text, note text, created_at timestamptz, decided_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return query
    select r.id, r.player_id, r.what, r.reason, r.details, r.handle, p.username, r.picture,
           r.status = 'open' and public.report_still_there(r), w.username, r.status, r.note, r.created_at, r.decided_at
      from public.player_reports r
      join public.profiles p on p.id = r.player_id
      join public.profiles w on w.id = r.reporter_id
     where r.status = 'open' or r.decided_at > now() - interval '30 days'
     order by r.status = 'open' desc, r.decided_at desc nulls first, r.created_at;
end;
$$;

create or replace function public.open_reports()
returns int language sql stable security definer set search_path = public as $$
  select case when public.is_admin()
    then (select count(distinct (player_id, what, coalesce(picture, handle)))::int from public.player_reports where status = 'open') else 0 end;
$$;

create or replace function public.decide_report(p_id bigint, p_remove boolean, p_note text default '')
returns text language plpgsql security definer set search_path = public as $$
declare
  r public.player_reports%rowtype;
  outcome text := 'kept';
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  select * into r from public.player_reports where id = p_id for update;
  if not found or r.status <> 'open' then
    raise exception 'that report is already settled' using errcode = 'P0002';
  end if;

  if p_remove and not public.report_still_there(r) then
    outcome := 'gone';
  elsif p_remove then
    outcome := 'removed';
    if r.what = 'picture' then
      update public.profiles set avatar = null where id = r.player_id;
    else
      loop
        begin
          update public.profiles set username = 'star_' || substr(md5(random()::text || clock_timestamp()::text), 1, 6) where id = r.player_id;
          exit;
        exception when unique_violation then null;   -- taken: draw again
        end;
      end loop;
    end if;
  end if;

  update public.player_reports
     set status = outcome, note = btrim(coalesce(p_note, '')), decided_at = now(), decided_by = auth.uid(), picture = null
   where status = 'open' and player_id = r.player_id and what = r.what
     and case when r.what = 'picture' then picture is not distinct from r.picture else handle = r.handle end;
  return outcome;
end;
$$;

-- the player's copy of their data gains the reports (the rest is as in 2026-12-31-your-data.sql)
create or replace function public.export_my_data()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  account jsonb;
begin
  if me is null then
    raise exception 'sign in first' using errcode = '28000';
  end if;
  -- picked key by key: the row also holds sign-in tokens, which are secrets, not a copy of your data
  select to_jsonb(u) into account from auth.users u where u.id = me;
  return jsonb_build_object(
    'exported_at', now(),
    'account', jsonb_build_object(
      'id', me,
      'email', account -> 'email',
      'created_at', account -> 'created_at',
      'last_sign_in_at', account -> 'last_sign_in_at',
      'sign_in_methods', account #> '{raw_app_meta_data,providers}',
      'details_from_sign_in', account -> 'raw_user_meta_data'),
    'profile', (select to_jsonb(p) - 'id' - 'email' from public.profiles p where p.id = me),
    'nights', (select coalesce(jsonb_agg(to_jsonb(c) - 'user_id' order by c.day_number, c.site_index), '[]') from public.site_clears c where c.user_id = me),
    'constellations', (select coalesce(jsonb_agg(to_jsonb(n) - 'user_id' order by n.day_number), '[]') from public.sky_names n where n.user_id = me),
    'voyage', (select coalesce(jsonb_agg(to_jsonb(c) - 'user_id'), '[]') from public.campaign_clears c where c.user_id = me),
    'meteor_rush', (select coalesce(jsonb_agg(to_jsonb(r) - 'user_id' || jsonb_build_object('skies',
        (select coalesce(jsonb_agg(to_jsonb(k) - 'run_id'), '[]') from public.survival_clears k where k.run_id = r.id))), '[]')
      from public.survival_runs r where r.user_id = me),
    'duels', (select coalesce(jsonb_agg(to_jsonb(mp) - 'user_id' || jsonb_build_object(
        'created_at', m.created_at, 'ended_at', m.ended_at, 'status', m.status, 'ranked', m.ranked) order by m.created_at), '[]')
      from public.match_players mp join public.matches m on m.id = mp.match_id where mp.user_id = me),
    'duel_rating', (select to_jsonb(r) - 'user_id' from public.match_ratings r where r.user_id = me),
    'friends', (select coalesce(jsonb_agg(jsonb_build_object(
        'handle', p.username, 'status', f.status, 'asked_by_me', f.requester_id = me, 'created_at', to_jsonb(f) -> 'created_at')), '[]')
      from public.friendships f
      join public.profiles p on p.id = case when f.requester_id = me then f.addressee_id else f.requester_id end
      where me in (f.requester_id, f.addressee_id)),
    'squads', (select coalesce(jsonb_agg(jsonb_build_object('name', s.name, 'role', sm.role, 'joined_at', sm.joined_at)), '[]')
      from public.squad_members sm join public.squads s on s.id = sm.squad_id where sm.user_id = me),
    'badges', (select coalesce(jsonb_agg(to_jsonb(b) - 'user_id'), '[]') from public.player_badges b where b.user_id = me),
    'cosmetics', (select coalesce(jsonb_agg(to_jsonb(c) - 'user_id'), '[]') from public.player_cosmetics c where c.user_id = me),
    'loadout', (select coalesce(jsonb_agg(to_jsonb(l) - 'user_id'), '[]') from public.player_loadout l where l.user_id = me),
    'reports_i_made', (select coalesce(jsonb_agg(jsonb_build_object('about', r.handle, 'what', r.what, 'reason', r.reason, 'details', r.details,
        'created_at', r.created_at, 'outcome', r.status, 'decided_at', r.decided_at) order by r.created_at), '[]')
      from public.player_reports r where r.reporter_id = me),
    -- never who reported: that is the other person's data
    'decisions_about_me', (select coalesce(jsonb_agg(d.x order by d.decided_at), '[]') from (
        select distinct on (r.what, r.decided_at) r.decided_at, jsonb_build_object('what', r.what, 'handle', r.handle, 'reason', r.reason,
          'outcome', r.status, 'note', r.note, 'decided_at', r.decided_at) as x
          from public.player_reports r where r.player_id = me and r.status <> 'open' order by r.what, r.decided_at, r.id) d));
end;
$$;

revoke all on function public.report_player(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.my_messages() from public, anon, authenticated;
revoke all on function public.messages_seen() from public, anon, authenticated;
revoke all on function public.report_still_there(public.player_reports) from public, anon, authenticated;
revoke all on function public.list_reports() from public, anon, authenticated;
revoke all on function public.open_reports() from public, anon, authenticated;
revoke all on function public.decide_report(bigint, boolean, text) from public, anon, authenticated;
revoke all on function public.export_my_data() from public, anon, authenticated;
grant execute on function public.report_player(uuid, text, text, text) to authenticated;
grant execute on function public.my_messages() to authenticated;
grant execute on function public.messages_seen() to authenticated;
grant execute on function public.list_reports() to authenticated;
grant execute on function public.open_reports() to authenticated;
grant execute on function public.decide_report(bigint, boolean, text) to authenticated;
grant execute on function public.export_my_data() to authenticated;
