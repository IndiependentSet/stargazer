-- Applied to production automatically on merge to main (app/tools/migrate.sh;
-- see app/sql/README.md). Safe to run twice.
--
-- Why: any signed-in player could insert and change any row of profiles, so
-- one player could rename another, swap their picture or overwrite their email
-- (a gap noted since 2026-09-07-profiles-email-privacy.sql).
--
-- Access from now on:
--   read    everyone, signed out included: id, username, invite_code and
--           avatar, as before. Search, friends, duels and boards show them.
--           Email stays unreadable; the column grants see to that.
--   create  a signed-in player, their own row: what ensureProfile() writes
--           (id, email, username, invite_code).
--   change  a signed-in player, their own row: email, username and avatar.
--           The id, invite code and creation date are fixed once written.
--   delete  nobody through the API, as before.
--
-- No existing row is touched. Views, security definer functions and foreign
-- keys go by the table's owner, which row level security doesn't hold back.

alter table public.profiles enable row level security;

drop policy if exists "profiles are public" on public.profiles;
create policy "profiles are public" on public.profiles for select to anon, authenticated using (true);

drop policy if exists "create own profile" on public.profiles;
create policy "create own profile" on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));

drop policy if exists "change own profile" on public.profiles;
create policy "change own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- a table-wide revoke takes the column grants with it, so they are all given again
revoke all on public.profiles from public, anon, authenticated;
grant select (id, username, invite_code, avatar) on public.profiles to anon, authenticated;
grant insert (id, email, username, invite_code) on public.profiles to authenticated;
grant update (email, username, avatar) on public.profiles to authenticated;
