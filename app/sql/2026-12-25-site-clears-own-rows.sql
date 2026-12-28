-- Applied to production automatically on merge to main (app/tools/migrate.sh;
-- see app/sql/README.md). Safe to run twice.
--
-- Why: site_clears, a night's results, had no row level security: the grants
-- let any signed-in player insert and change rows, and nothing said whose. So
-- a player could write a night for somebody else (and read theirs), and with it
-- move their points, streak, badges and place on the boards.
--
-- Access from now on: a signed-in player reads and writes their own rows only;
-- signed-out players nothing, and nobody deletes through the API, as before.
-- The boards, streaks, stats and badges read everyone's rows as they did: they
-- are views and security definer functions of the table's owner, which row level
-- security doesn't hold back.
--
-- Not changed: what a player says about their own night is still taken on
-- trust. No existing row is touched.

alter table public.site_clears enable row level security;

drop policy if exists "own site clears" on public.site_clears;
create policy "own site clears" on public.site_clears for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on public.site_clears from public, anon;
revoke all on public.site_clears from authenticated;
grant select, insert, update on public.site_clears to authenticated;
