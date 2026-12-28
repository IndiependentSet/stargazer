-- Applied to production automatically on merge to main (app/tools/migrate.sh;
-- see app/sql/README.md). Safe to run twice.
--
-- Why: friendships, squads and squad_members had no row level security
-- (a gap noted in 2026-09-08-crew-squads.sql). Any signed-in player could make
-- somebody their friend without being accepted, and so challenge them; read who
-- is friends with whom; list every squad with its invite code and walk in; and
-- rename, delete or empty other people's squads.
--
-- Access from now on, signed-in players only:
--   friendships    read and delete: the two people in it. Ask: as yourself, and
--                  only as a pending request. Accept: only the one who was asked.
--                  Who is in it never changes.
--   squads         read: whoever made it or is in it. Create: as yourself.
--   squad_members  read: the squad's own members. Enter: the maker, as foreman,
--                  or anyone with the code through join_squad(). Leave: yourself.
--   Nobody changes or deletes a squad, or changes a role, through the API: the
--   app never does.
--
--   join_squad(code)        enters the caller in the squad with that code and
--       answers it, or null when there is none. Already in: nothing changes, so
--       a foreman stays one.
--   is_squad_member(squad)  is the CALLER in it? For the policies, which would
--       otherwise have to read squad_members to decide who reads it.
--
-- create_match and the other server functions run as the tables' owner, which
-- row level security doesn't hold back. No existing row is touched.

create or replace function public.is_squad_member(p_squad bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.squad_members where squad_id = p_squad and user_id = auth.uid());
$$;

create or replace function public.join_squad(p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  s public.squads%rowtype;
begin
  if uid is null then
    raise exception 'sign in first' using errcode = '28000';
  end if;
  select * into s from public.squads where invite_code = upper(btrim(p_code));
  if not found then return null; end if;
  insert into public.squad_members (squad_id, user_id, role) values (s.id, uid, 'member')
  on conflict (squad_id, user_id) do nothing;
  return to_jsonb(s);
end;
$$;

revoke all on function public.is_squad_member(bigint) from public, anon, authenticated;
revoke all on function public.join_squad(text) from public, anon, authenticated;
grant execute on function public.is_squad_member(bigint) to authenticated;
grant execute on function public.join_squad(text) to authenticated;

-- friendships ---------------------------------------------------------------
alter table public.friendships enable row level security;

drop policy if exists "see own friendships" on public.friendships;
create policy "see own friendships" on public.friendships for select to authenticated
  using ((select auth.uid()) in (requester_id, addressee_id));

drop policy if exists "ask as yourself" on public.friendships;
create policy "ask as yourself" on public.friendships for insert to authenticated
  with check (requester_id = (select auth.uid()) and status = 'pending');

drop policy if exists "answer a request to you" on public.friendships;
create policy "answer a request to you" on public.friendships for update to authenticated
  using (addressee_id = (select auth.uid())) with check (addressee_id = (select auth.uid()));

drop policy if exists "end own friendships" on public.friendships;
create policy "end own friendships" on public.friendships for delete to authenticated
  using ((select auth.uid()) in (requester_id, addressee_id));

-- squads --------------------------------------------------------------------
alter table public.squads enable row level security;

drop policy if exists "see own squads" on public.squads;
create policy "see own squads" on public.squads for select to authenticated
  using (created_by = (select auth.uid()) or public.is_squad_member(id));

drop policy if exists "create as yourself" on public.squads;
create policy "create as yourself" on public.squads for insert to authenticated
  with check (created_by = (select auth.uid()));

-- squad members -------------------------------------------------------------
alter table public.squad_members enable row level security;

drop policy if exists "see squad mates" on public.squad_members;
create policy "see squad mates" on public.squad_members for select to authenticated
  using (public.is_squad_member(squad_id));

drop policy if exists "enter own squad" on public.squad_members;
create policy "enter own squad" on public.squad_members for insert to authenticated
  with check (user_id = (select auth.uid()) and role = 'foreman'
    and exists (select 1 from public.squads s where s.id = squad_id and s.created_by = (select auth.uid())));

drop policy if exists "leave a squad" on public.squad_members;
create policy "leave a squad" on public.squad_members for delete to authenticated
  using (user_id = (select auth.uid()));

-- grants --------------------------------------------------------------------
revoke all on public.friendships, public.squads, public.squad_members from public, anon, authenticated;
grant select, delete on public.friendships to authenticated;
grant insert (requester_id, addressee_id, status) on public.friendships to authenticated;
grant update (status, responded_at) on public.friendships to authenticated;
grant select on public.squads to authenticated;
grant insert (name, invite_code, created_by) on public.squads to authenticated;
grant select, delete on public.squad_members to authenticated;
grant insert (squad_id, user_id, role) on public.squad_members to authenticated;
