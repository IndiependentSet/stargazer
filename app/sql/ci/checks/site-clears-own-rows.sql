-- A player reads and writes only their own nights; boards, streaks, stats and
-- badges still see everyone's.
begin;

insert into auth.users (id) values
  ('5c000000-0000-0000-0000-000000000001'), ('5c000000-0000-0000-0000-000000000002');
insert into public.profiles (id, username) values
  ('5c000000-0000-0000-0000-000000000001', 'clears_ann'), ('5c000000-0000-0000-0000-000000000002', 'clears_bob');

-- the app's own upsert (repositories/siteClears.ts recordClear)
create or replace function public.act_as(p_uid uuid) returns void
language sql as $$
  select set_config('request.uid', p_uid::text, true),
         set_config('request.jwt.claim.sub', p_uid::text, true),
         set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
$$;
grant execute on function public.act_as(uuid) to authenticated;

create function public.t_clear(who uuid, used int, site int default 0) returns void language sql as $$
  insert into public.site_clears (user_id, day_number, site_index, cats_used, par, stars, on_budget)
  values (who, 90210, site, used, 2, 3, used <= 2)
  on conflict (user_id, day_number, site_index) do update set
    cats_used = excluded.cats_used, par = excluded.par, stars = excluded.stars, on_budget = excluded.on_budget;
$$;

set local role authenticated;
select public.act_as('5c000000-0000-0000-0000-000000000001');
do $$
declare
  ann uuid := '5c000000-0000-0000-0000-000000000001';
  bob uuid := '5c000000-0000-0000-0000-000000000002';
begin
  perform public.t_clear(ann, 4);
  perform public.t_clear(ann, 2);
  if (select cats_used from public.site_clears where user_id = ann and day_number = 90210 and site_index = 0) is distinct from 2 then
    raise exception 'a player could not improve their own night';
  end if;
  -- the whole night at par, which earns a badge
  for i in 1..6 loop perform public.t_clear(ann, 2, i); end loop;
  begin
    perform public.t_clear(bob, 2);
    raise exception 'a player recorded a night for somebody else';
  exception when insufficient_privilege then null;
  end;
  begin   -- a plain insert is judged by the policy's `with check` alone
    insert into public.site_clears (user_id, day_number, site_index, cats_used, par, stars, on_budget)
    values (bob, 90210, 1, 2, 2, 3, true);
    raise exception 'a player inserted a night for somebody else';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.site_clears set user_id = bob where user_id = ann;
    raise exception 'a player gave their night to somebody else';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.site_clears where user_id = ann;
    raise exception 'a player deleted a night';
  exception when insufficient_privilege then null;
  end;
end $$;

select public.act_as('5c000000-0000-0000-0000-000000000002');
do $$
declare
  ann uuid := '5c000000-0000-0000-0000-000000000001';
  bob uuid := '5c000000-0000-0000-0000-000000000002';
  n int;
begin
  if exists (select 1 from public.site_clears where user_id = ann) then
    raise exception 'a player read somebody else''s nights';
  end if;
  update public.site_clears set cats_used = 9, on_budget = false where user_id = ann;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'a player changed somebody else''s night'; end if;
  begin
    perform public.t_clear(ann, 1);
    raise exception 'an upsert overwrote somebody else''s night';
  exception when insufficient_privilege then null;
  end;

  -- what everyone may see is still everyone's
  if not exists (select 1 from public.leaderboard_alltime where user_id = ann and score > 0) then
    raise exception 'the all-time board lost another player';
  end if;
  if not exists (select 1 from public.player_scores where user_id = ann) then
    raise exception 'a friend''s score is gone';
  end if;
  if not exists (select 1 from public.player_streaks where user_id = ann) then
    raise exception 'another player''s streak is gone';
  end if;
  if not exists (select 1 from public.board_rows('night', 90210, null, 50) b where b.user_id = ann) then
    raise exception 'the night board lost another player';
  end if;
end $$;

reset role;
do $$
begin
  if not exists (select 1 from public.player_badges where user_id = '5c000000-0000-0000-0000-000000000001' and badge_id = 'purrfect-shift') then
    raise exception 'a night no longer earns its badge';
  end if;
end $$;

select set_config('request.uid', '', true), set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true);
set local role anon;
do $$
begin
  begin
    perform 1 from public.site_clears;
    raise exception 'a signed-out player read the nights';
  exception when insufficient_privilege then null;
  end;
  if not exists (select 1 from public.leaderboard_alltime where user_id = '5c000000-0000-0000-0000-000000000001') then
    raise exception 'the board is empty for a signed-out player';
  end if;
end $$;

rollback;
