-- Applied to production automatically on merge to main (app/tools/migrate.sh;
-- see app/sql/README.md). Safe to run twice.
--
-- Why: a player can take a copy of their data and delete their account by
-- themselves (GDPR art. 15, 17 and 20).
--
--   export_my_data()     everything kept about the CALLER, as one json object.
--   delete_my_account()  deletes the CALLER's sign-in account; their profile
--                        and everything that hangs from it goes with it.
--
-- Access: both for signed-in players, on themselves only (they read auth.uid()
-- and take no argument).
--
-- What happens to things shared with others when a profile goes, however it
-- goes (the button, or an account deleted in the Supabase dashboard), is the
-- trigger's job, profile_leaves():
--   an open duel      a challenge not yet accepted is void; one being played is
--                     won by the other player, as if the leaver had given up.
--   a finished duel   stays for the other player (their record, rating and
--                     season count on it) with the leaver's side empty:
--                     created_by, opponent_id and winner_id can now be null.
--                     With both players gone the duel is deleted.
--   a squad           passes to its longest-standing other member, who becomes
--                     foreman. With nobody else in it, it is deleted.

-- a duel outlives one of its players -----------------------------------------
alter table public.matches alter column created_by drop not null;
alter table public.matches alter column opponent_id drop not null;
alter table public.matches drop constraint if exists matches_created_by_fkey;
alter table public.matches add constraint matches_created_by_fkey
  foreign key (created_by) references public.profiles (id) on delete set null;
alter table public.matches drop constraint if exists matches_opponent_id_fkey;
alter table public.matches add constraint matches_opponent_id_fkey
  foreign key (opponent_id) references public.profiles (id) on delete set null;

create or replace function public.profile_leaves()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  m record;
  s record;
  heir uuid;
begin
  for m in
    select id, status, case when created_by = old.id then opponent_id else created_by end as other
      from public.matches
     where status in ('pending', 'active') and old.id in (created_by, opponent_id)
     order by id for update
  loop
    if m.status = 'pending' then
      perform public.finish_match(m.id);
    else
      update public.matches set status = 'done', ended_at = now(), winner_id = m.other where id = m.id;
      update public.match_players set result = case when user_id = old.id then 'lost' else 'won' end where match_id = m.id;
    end if;
  end loop;
  delete from public.matches
   where (created_by = old.id and opponent_id is null) or (opponent_id = old.id and created_by is null);

  for s in select id from public.squads where created_by = old.id loop
    select user_id into heir from public.squad_members
     where squad_id = s.id and user_id <> old.id order by joined_at, user_id limit 1;
    if heir is null then
      delete from public.squads where id = s.id;
    else
      update public.squads set created_by = heir where id = s.id;
      update public.squad_members set role = 'foreman' where squad_id = s.id and user_id = heir;
    end if;
  end loop;
  return old;
end;
$$;

drop trigger if exists trg_profile_leaves on public.profiles;
create trigger trg_profile_leaves
  before delete on public.profiles
  for each row execute function public.profile_leaves();

create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'sign in first' using errcode = '28000';
  end if;
  delete from auth.users where id = uid;
end;
$$;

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
    'loadout', (select coalesce(jsonb_agg(to_jsonb(l) - 'user_id'), '[]') from public.player_loadout l where l.user_id = me));
end;
$$;

revoke all on function public.profile_leaves() from public, anon, authenticated;
revoke all on function public.delete_my_account() from public, anon, authenticated;
revoke all on function public.export_my_data() from public, anon, authenticated;
grant execute on function public.delete_my_account() to authenticated;
grant execute on function public.export_my_data() to authenticated;
