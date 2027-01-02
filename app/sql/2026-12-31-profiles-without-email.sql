-- Applied to production automatically on merge to main (app/tools/migrate.sh;
-- see app/sql/README.md). Safe to run twice.
--
-- Why: profiles.email was a second copy of the address Supabase Auth already
-- keeps (auth.users), and nothing ever read it. Personal data nobody needs is
-- not kept (GDPR art. 5.1.c), so the column goes, and its grants with it.
-- Signing in doesn't change: it never used this copy.
--
-- A page opened before this release still sends an email when it creates a
-- profile: that fails until the page is reloaded.

-- The first tables were made by hand, outside this folder. Should a trigger
-- made the same way still copy the address into profiles, every new sign-up
-- would fail once the column is gone: stop here instead, and name it.
do $$
declare
  f text;
begin
  select string_agg(p.oid::regprocedure::text, ', ') into f from pg_proc p
   where p.prorettype = 'trigger'::regtype and p.prosrc ~* '\mprofiles\M' and p.prosrc ~* '\memail\M';
  if f is not null then
    raise exception 'these trigger functions still write profiles.email: %', f;
  end if;
end $$;

alter table public.profiles drop column if exists email;
