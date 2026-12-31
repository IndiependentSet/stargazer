-- Applied to production automatically on merge to main (app/tools/migrate.sh;
-- see app/sql/README.md). Safe to run twice.
--
-- Why: profiles.email was a second copy of the address Supabase Auth already
-- keeps (auth.users), and nothing ever read it. Personal data nobody needs is
-- not kept (GDPR art. 5.1.c), so the copies go.
--
-- The column itself stays for now, always empty: a page opened before this
-- release (or kept offline by the service worker) still sends an email when it
-- creates or refreshes a profile, and must not fail. The trigger throws that
-- value away. A later migration can drop the column, its grants and this
-- trigger once those pages are gone.
--
-- Access: unchanged. Nobody could read the column before, either.

-- the original table was made by hand: make sure an empty value is allowed
alter table public.profiles alter column email drop not null;

create or replace function public.profiles_forget_email()
returns trigger language plpgsql set search_path = public as $$
begin
  new.email := null;
  return new;
end;
$$;
revoke all on function public.profiles_forget_email() from public, anon, authenticated;

drop trigger if exists trg_profiles_forget_email on public.profiles;
create trigger trg_profiles_forget_email
  before insert or update of email on public.profiles
  for each row execute function public.profiles_forget_email();

update public.profiles set email = null where email is not null;
