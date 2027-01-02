-- CI check for 2026-12-31-your-data.sql: a player exports and deletes only
-- themselves, nothing of theirs is left behind, and what they shared (duels,
-- squads) survives for the others. Rolled back at the end.
begin;

create or replace function public.act_as(p_uid uuid) returns void
language sql as $$
  select set_config('request.uid', coalesce(p_uid::text, ''), true),
         set_config('request.jwt.claim.sub', coalesce(p_uid::text, ''), true),
         set_config('request.jwt.claims', case when p_uid is null then '' else json_build_object('sub', p_uid, 'role', 'authenticated')::text end, true);
$$;

insert into auth.users (id, email) values
  ('da000000-0000-0000-0000-000000000001', 'ann@example.com'),
  ('da000000-0000-0000-0000-000000000002', 'bob@example.com'),
  ('da000000-0000-0000-0000-000000000003', 'cat@example.com');
insert into public.profiles (id, username, invite_code) values
  ('da000000-0000-0000-0000-000000000001', 'yd_ann', 'CAT-YANN'),
  ('da000000-0000-0000-0000-000000000002', 'yd_bob', 'CAT-YBOB'),
  ('da000000-0000-0000-0000-000000000003', 'yd_cat', 'CAT-YCAT');

do $$
declare
  ann uuid := 'da000000-0000-0000-0000-000000000001';
  bob uuid := 'da000000-0000-0000-0000-000000000002';
  cat uuid := 'da000000-0000-0000-0000-000000000003';
  lv jsonb := '{"nodes":[{"c":0,"r":0},{"c":1,"r":0},{"c":2,"r":0}],"edges":[[0,1],[1,2]],"k":1,"sol":[1],"stars":1}';
  won uuid; playing uuid; waiting uuid;
  shared bigint; alone bigint;
  d jsonb;
  col record;
  n int;
begin
  insert into public.site_clears (user_id, day_number, site_index, cats_used, par, on_budget, stars) values (ann, 5, 0, 2, 2, true, 1), (bob, 5, 0, 3, 2, false, 1);
  insert into public.friendships (requester_id, addressee_id, status) values (ann, bob, 'accepted');
  insert into public.squads (name, invite_code, created_by) values ('Shared', 'SITE-YSHR', ann) returning id into shared;
  insert into public.squads (name, invite_code, created_by) values ('Alone', 'SITE-YALN', ann) returning id into alone;
  insert into public.squad_members (squad_id, user_id, role, joined_at) values
    (shared, ann, 'foreman', now() - interval '3 days'), (shared, cat, 'member', now() - interval '1 day'),
    (shared, bob, 'member', now() - interval '2 days'), (alone, ann, 'foreman', now());

  -- a finished ranked duel ann won, one being played, and a challenge not yet accepted
  insert into public.matches (level, created_by, opponent_id, status, ranked) values (lv, ann, bob, 'active', true) returning id into won;
  insert into public.match_players (match_id, user_id) values (won, ann), (won, bob);
  update public.matches set status = 'done', winner_id = ann, ended_at = now() where id = won;
  update public.match_players set result = case when user_id = ann then 'won' else 'lost' end where match_id = won;
  insert into public.matches (level, created_by, opponent_id, status, ranked, starts_at, ends_at)
    values (lv, bob, ann, 'active', true, now(), now() + interval '5 minutes') returning id into playing;
  insert into public.match_players (match_id, user_id) values (playing, ann), (playing, bob);
  insert into public.matches (level, created_by, opponent_id) values (lv, ann, cat) returning id into waiting;
  insert into public.match_players (match_id, user_id) values (waiting, ann), (waiting, cat);

  -- signed out: neither
  set local role anon;
  perform public.act_as(null);
  begin perform public.export_my_data(); raise exception 'a signed-out caller exported'; exception when insufficient_privilege then null; end;
  begin perform public.delete_my_account(); raise exception 'a signed-out caller deleted'; exception when insufficient_privilege then null; end;
  reset role;

  -- the copy: ann's own things, nobody else's email
  set local role authenticated;
  perform public.act_as(ann);
  d := public.export_my_data();
  if d #>> '{account,email}' <> 'ann@example.com' or d #>> '{profile,username}' <> 'yd_ann' then raise exception 'the copy lacks the account: %', d; end if;
  if jsonb_array_length(d -> 'nights') <> 1 or jsonb_array_length(d -> 'duels') <> 3 or jsonb_array_length(d -> 'squads') <> 2
     or d #>> '{friends,0,handle}' <> 'yd_bob' then raise exception 'the copy is incomplete: %', d; end if;
  if d::text like '%bob@example.com%' then raise exception 'the copy holds somebody else''s email'; end if;

  perform public.delete_my_account();
  reset role;

  -- nothing left of ann, in any column that points at a profile
  if exists (select 1 from auth.users where id = ann) then raise exception 'the sign-in account is still there'; end if;
  for col in
    select c.conrelid::regclass as tab, a.attname as att from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f' and c.confrelid = 'public.profiles'::regclass
  loop
    execute format('select count(*) from %s where %I = $1', col.tab, col.att) into n using ann;
    if n <> 0 then raise exception '% rows of a deleted player left in %.%', n, col.tab, col.att; end if;
  end loop;

  -- the others keep theirs
  if (select count(*) from public.profiles where id in (bob, cat)) <> 2 or not exists (select 1 from public.site_clears where user_id = bob) then
    raise exception 'another player lost something';
  end if;
  if not exists (select 1 from public.match_players where match_id = won and user_id = bob and result = 'lost' and rating_after is not null) then
    raise exception 'the finished duel was lost for the other player';
  end if;
  if not exists (select 1 from public.matches m join public.match_players mp on mp.match_id = m.id
                  where m.id = playing and m.status = 'done' and m.winner_id = bob and mp.user_id = bob and mp.result = 'won' and mp.rating_after > mp.rating_before) then
    raise exception 'leaving in the middle of a duel did not give it to the other player';
  end if;
  if (select status from public.matches where id = waiting) <> 'void' then raise exception 'an open challenge outlived its maker'; end if;
  if (select created_by from public.squads where id = shared) is distinct from bob
     or (select role from public.squad_members where squad_id = shared and user_id = bob) <> 'foreman' then
    raise exception 'the squad did not pass to its longest-standing member';
  end if;
  if exists (select 1 from public.squads where id = alone) then raise exception 'an empty squad was left'; end if;

  -- the clock job and the reads still work on a duel with one side empty
  set local role authenticated;
  perform public.act_as(bob);
  perform public.close_expired_matches();
  perform public.player_stats();
  if not exists (select 1 from public.matches where id = won) then raise exception 'bob can no longer see his duel'; end if;
  reset role;

  -- deleted from the Supabase dashboard instead: same rules; with both gone the duels go too
  delete from auth.users where id = bob;
  if exists (select 1 from public.matches where id in (won, playing)) then raise exception 'a duel with no players was left'; end if;
end $$;

rollback;
