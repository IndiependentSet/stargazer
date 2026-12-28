-- Friends are made by asking and accepting, squads entered with their code, and
-- neither is anyone else's to read or change. Rolled back at the end.
-- ann asks bob; cat is the outsider.
begin;

create or replace function public.act_as(p_uid uuid) returns void
language sql as $$
  select set_config('request.uid', p_uid::text, true),
         set_config('request.jwt.claim.sub', p_uid::text, true),
         set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
$$;
grant execute on function public.act_as(uuid) to authenticated;

/* raises unless the statement is refused for want of permission, or touches nothing */
create or replace function public.t_no_effect(q text, what text) returns void language plpgsql as $$
declare n int;
begin
  begin
    execute q;
    get diagnostics n = row_count;
  exception when insufficient_privilege then return;
  end;
  if n > 0 then raise exception 'a player could %', what; end if;
end $$;

insert into auth.users (id) values ('f0000000-0000-0000-0000-000000000001'), ('f0000000-0000-0000-0000-000000000002'), ('f0000000-0000-0000-0000-000000000003');
insert into public.profiles (id, username) values ('f0000000-0000-0000-0000-000000000001', 'crew_ann'), ('f0000000-0000-0000-0000-000000000002', 'crew_bob'), ('f0000000-0000-0000-0000-000000000003', 'crew_cat');

set local role authenticated;

-- friends -------------------------------------------------------------------
select public.act_as('f0000000-0000-0000-0000-000000000001');
-- the app's requestFriend(), twice
insert into public.friendships (requester_id, addressee_id, status) values ('f0000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000002', 'pending')
  on conflict (requester_id, addressee_id) do nothing;
insert into public.friendships (requester_id, addressee_id, status) values ('f0000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000002', 'pending')
  on conflict (requester_id, addressee_id) do nothing;
select public.t_no_effect('update public.friendships set status = ''accepted''', 'accept their own request');
select public.t_no_effect('insert into public.friendships (requester_id, addressee_id, status) values (''f0000000-0000-0000-0000-000000000001'', ''f0000000-0000-0000-0000-000000000003'', ''accepted'')', 'make a friend without asking');
select public.t_no_effect('insert into public.friendships (requester_id, addressee_id, status) values (''f0000000-0000-0000-0000-000000000003'', ''f0000000-0000-0000-0000-000000000001'', ''pending'')', 'ask in somebody else''s name');

select public.act_as('f0000000-0000-0000-0000-000000000003');
select public.t_no_effect('select 1 from public.friendships', 'read other people''s friendships');
select public.t_no_effect('update public.friendships set status = ''accepted''', 'accept for somebody else');
select public.t_no_effect('delete from public.friendships', 'end other people''s friendships');

select public.act_as('f0000000-0000-0000-0000-000000000002');
select public.t_no_effect('update public.friendships set requester_id = ''f0000000-0000-0000-0000-000000000003''', 'change who asked');
do $$
declare n int;
begin
  update public.friendships set status = 'accepted', responded_at = now() where requester_id = 'f0000000-0000-0000-0000-000000000001';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'the one who was asked could not accept'; end if;
end $$;

select public.act_as('f0000000-0000-0000-0000-000000000001');
insert into public.friendships (requester_id, addressee_id, status) values ('f0000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000002', 'pending')
  on conflict (requester_id, addressee_id) do nothing;
do $$
declare n int;
begin
  if (select status from public.friendships) is distinct from 'accepted' then raise exception 'asking a friend again undid the friendship'; end if;
  delete from public.friendships;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'a player could not end their own friendship'; end if;
end $$;

-- squads --------------------------------------------------------------------
-- the app's createSquad()
insert into public.squads (name, invite_code, created_by) values ('Owls', 'SITE-T3ST', 'f0000000-0000-0000-0000-000000000001') returning id, name, invite_code, created_by;
insert into public.squad_members (squad_id, user_id, role) select id, 'f0000000-0000-0000-0000-000000000001', 'foreman' from public.squads where invite_code = 'SITE-T3ST';
select public.t_no_effect('insert into public.squad_members (squad_id, user_id, role) select id, ''f0000000-0000-0000-0000-000000000003'', ''foreman'' from public.squads', 'put somebody else in a squad');
select set_config('t.squad', (select id::text from public.squads where invite_code = 'SITE-T3ST'), true);

select public.act_as('f0000000-0000-0000-0000-000000000003');
select public.t_no_effect('select 1 from public.squads', 'list squads and their codes');
select public.t_no_effect('select 1 from public.squad_members', 'read another squad''s members');
select public.t_no_effect('insert into public.squad_members (squad_id, user_id, role) values (' || current_setting('t.squad') || ', ''f0000000-0000-0000-0000-000000000003'', ''member'')', 'enter a squad without its code');
select public.t_no_effect('insert into public.squad_members (squad_id, user_id, role) values (' || current_setting('t.squad') || ', ''f0000000-0000-0000-0000-000000000003'', ''foreman'')', 'enter another''s squad as foreman');
select public.t_no_effect('insert into public.squads (name, invite_code, created_by) values (''x'', ''SITE-XXXX'', ''f0000000-0000-0000-0000-000000000001'')', 'make a squad in somebody else''s name');

select public.act_as('f0000000-0000-0000-0000-000000000002');
do $$
begin
  if public.join_squad('SITE-0000') is not null then raise exception 'a made-up code opened a squad'; end if;
  if public.join_squad(' site-t3st ') ->> 'name' is distinct from 'Owls' then raise exception 'the code did not open the squad'; end if;
  if (select count(*) from public.squad_members) <> 2 then raise exception 'a member does not see the squad''s members'; end if;
  if (select name from public.squads) is distinct from 'Owls' then raise exception 'a member does not see the squad'; end if;
end $$;
select public.t_no_effect('update public.squads set name = ''hacked''', 'rename a squad');
select public.t_no_effect('delete from public.squads', 'delete a squad');
select public.t_no_effect('update public.squad_members set role = ''foreman''', 'promote themselves');
select public.t_no_effect('delete from public.squad_members where user_id = ''f0000000-0000-0000-0000-000000000001''', 'throw somebody out');

select public.act_as('f0000000-0000-0000-0000-000000000001');
do $$
declare n int;
begin
  perform public.join_squad('SITE-T3ST');
  if (select role from public.squad_members where user_id = 'f0000000-0000-0000-0000-000000000001') is distinct from 'foreman' then
    raise exception 'joining again demoted the foreman';
  end if;
end $$;
select public.act_as('f0000000-0000-0000-0000-000000000002');
do $$
declare n int;
begin
  delete from public.squad_members where user_id = 'f0000000-0000-0000-0000-000000000002';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'a member could not leave'; end if;
end $$;

reset role;
do $$
begin   -- the server's own rule still reads the tables
  insert into public.friendships (requester_id, addressee_id, status) values ('f0000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000002', 'accepted');
  if not public.are_crew('f0000000-0000-0000-0000-000000000002', 'f0000000-0000-0000-0000-000000000001') or public.are_crew('f0000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000003') then
    raise exception 'who may be challenged came out wrong';
  end if;
end $$;

set local role anon;
select public.t_no_effect('select 1 from public.friendships', 'read friendships signed out');
select public.t_no_effect('select 1 from public.squads', 'read squads signed out');
select public.t_no_effect('select 1 from public.squad_members', 'read squad members signed out');
select public.t_no_effect('select public.join_squad(''SITE-T3ST'')', 'join a squad signed out');

rollback;
