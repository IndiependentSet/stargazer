-- A player creates and changes only their own profile; everyone can still read
-- the public columns, and nobody an email. Rolled back at the end.
begin;

create or replace function public.act_as(p_uid uuid) returns void
language sql as $$
  select set_config('request.uid', p_uid::text, true),
         set_config('request.jwt.claim.sub', p_uid::text, true),
         set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
$$;
grant execute on function public.act_as(uuid) to authenticated;

/* raises unless the statement is refused for want of permission */
create or replace function public.t_refused(q text, what text) returns void language plpgsql as $$
begin
  begin
    execute q;
  exception when insufficient_privilege then return;
  end;
  raise exception 'a player could %', what;
end $$;

insert into auth.users (id) values
  ('5d000000-0000-0000-0000-000000000001'), ('5d000000-0000-0000-0000-000000000002'), ('5d000000-0000-0000-0000-000000000003');

set local role authenticated;
select public.act_as('5d000000-0000-0000-0000-000000000001');
-- as the app does: ensureProfile() (the email: as pages from before 2026-12-31 did), setUsername(), setAvatar()
insert into public.profiles (id, email, username, invite_code) values ('5d000000-0000-0000-0000-000000000001', 'ann@example.com', 'prof_ann', 'CAT-PANN');
update public.profiles set email = 'ann2@example.com' where id = '5d000000-0000-0000-0000-000000000001';
update public.profiles set username = 'prof_ann2' where id = '5d000000-0000-0000-0000-000000000001';
update public.profiles set avatar = 'icon:comet' where id = '5d000000-0000-0000-0000-000000000001';

select public.act_as('5d000000-0000-0000-0000-000000000002');
insert into public.profiles (id, email, username, invite_code) values ('5d000000-0000-0000-0000-000000000002', 'bob@example.com', 'prof_bob', 'CAT-PBOB');

do $$
declare
  ann constant text := '''5d000000-0000-0000-0000-000000000001''';
  bob constant text := '''5d000000-0000-0000-0000-000000000002''';
  cat constant text := '''5d000000-0000-0000-0000-000000000003''';
  col text;
  n int;
begin
  foreach col in array array['username = ''prof_hacked''', 'avatar = null', 'email = ''x@example.com'''] loop
    execute 'update public.profiles set ' || col || ' where id = ' || ann;
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'a player changed another''s profile: %', col; end if;
  end loop;

  perform public.t_refused('insert into public.profiles (id, email, username, invite_code) values (' || cat || ', null, ''prof_cat'', ''CAT-PCAT'')',
    'create somebody else''s profile');
  perform public.t_refused('update public.profiles set id = ' || cat || ' where id = ' || bob, 'change their id');
  perform public.t_refused('update public.profiles set invite_code = ''CAT-XXXX'' where id = ' || bob, 'change their invite code');
  perform public.t_refused('update public.profiles set created_at = now() where id = ' || bob, 'change their creation date');
  perform public.t_refused('delete from public.profiles where id = ' || bob, 'delete a profile');
  perform public.t_refused('select email from public.profiles', 'read an email');

  -- search and friends: another player's public columns
  if not exists (select id, username, invite_code, avatar from public.profiles
                  where username ilike '%prof_ann2%' and invite_code = 'CAT-PANN' and avatar = 'icon:comet') then
    raise exception 'another player''s profile can no longer be found, or was changed';
  end if;
  if not exists (select 1 from public.player_scores where name = 'prof_ann2') then
    raise exception 'another player''s name is gone from the scores';
  end if;
end $$;

-- a row that points at another player's profile still goes in
insert into public.friendships (requester_id, addressee_id) values ('5d000000-0000-0000-0000-000000000002', '5d000000-0000-0000-0000-000000000001');

reset role;
select set_config('request.uid', '', true), set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true);
do $$
begin
  -- pages from before 2026-12-31-profiles-without-email.sql still send one: accepted, never kept
  if exists (select 1 from public.profiles where email is not null) then
    raise exception 'an email was kept on a profile';
  end if;
end $$;

set local role anon;
do $$
begin
  if not exists (select id, username, invite_code, avatar from public.profiles where username = 'prof_ann2') then
    raise exception 'a signed-out player can no longer read a profile';
  end if;
  perform public.t_refused('select email from public.profiles', 'read an email signed out');
  perform public.t_refused('update public.profiles set username = ''prof_x''', 'rename players signed out');
end $$;

rollback;
