-- CI check for 2026-12-29-4-archive.sql: with payments on, nights before
-- yesterday are read and played only with Stargazer+, what is played there
-- counts nowhere else, and old nights can no longer be recorded; with payments
-- off, all as before; and tomorrow's night is never readable. Rolled back at the end, so it leaves nothing.
begin;

create or replace function public.act_as(p_uid uuid) returns void
language sql as $$
  select set_config('request.uid', coalesce(p_uid::text, ''), true),
         set_config('request.jwt.claim.sub', coalesce(p_uid::text, ''), true),
         set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
$$;
-- Runs a statement as the current role and insists on the refusal: its code, and how its message starts.
create or replace function public.must_refuse(p_sql text, p_state text, p_message text default '') returns void
language plpgsql as $$
declare st text; msg text;
begin
  begin
    execute p_sql;
  exception when others then st := sqlstate; msg := sqlerrm;
  end;
  if st is null then raise exception 'went through: %', p_sql; end if;
  if st <> p_state or not starts_with(msg, p_message) then
    raise exception '% was refused with % "%", expected % "%"', p_sql, st, msg, p_state, p_message;
  end if;
end;
$$;
grant execute on function public.act_as(uuid), public.must_refuse(text, text, text) to anon, authenticated, service_role;

insert into auth.users (id) select ('b4000000-0000-0000-0000-00000000000' || i)::uuid from generate_series(1, 4) i;
insert into public.profiles (id, username) select ('b4000000-0000-0000-0000-00000000000' || i)::uuid, 'ci_arch_' || i from generate_series(1, 4) i;
insert into public.admins (user_id) values ('b4000000-0000-0000-0000-000000000001');

-- nights today-10 (whole), -9 (six skies only), -1, today and tomorrow; sky i is told apart by its row
insert into public.daily_levels (day, idx, level)
  select public.current_puzzle_day() + d, i, jsonb_build_object('nodes', jsonb_build_array(jsonb_build_object('c', 0, 'r', i),
           jsonb_build_object('c', 1, 'r', i), jsonb_build_object('c', 2, 'r', i)), 'edges', '[[0,1],[1,2]]'::jsonb, 'k', 1, 'sol', '[1]'::jsonb, 'stars', 2)
    from unnest(array[1, 0, -1, -9, -10]) d, generate_series(6, 0, -1) i
   where not (d = -9 and i = 6);

do $$
declare
  boss uuid := 'b4000000-0000-0000-0000-000000000001';
  free uuid := 'b4000000-0000-0000-0000-000000000002';
  sub uuid := 'b4000000-0000-0000-0000-000000000003';
  owner uuid := 'b4000000-0000-0000-0000-000000000004';
  today int := public.current_puzzle_day();
  clear text := 'insert into public.site_clears (user_id, day_number, site_index, cats_used, par, on_budget, stars) values (%L, %s, %s, 1, 1, true, 2)
                 on conflict (user_id, day_number, site_index) do update set cats_used = 1';
  r text;
  d int;
  week jsonb;
  before jsonb;
  got jsonb;
begin
  -- payments off: every night that has started is readable, any night can be recorded, the archive is shut
  foreach r in array array['anon', 'authenticated'] loop
    execute format('set local role %I', r);
    perform public.act_as(case r when 'anon' then null else free end);
    if exists (select 1 from public.daily_levels where day > today) then raise exception 'payments off: % reads tomorrow''s night', r; end if;
    if (select count(*) from public.daily_levels) <> 27 then raise exception 'payments off: % reads % levels', r, (select count(*) from public.daily_levels); end if;
    perform public.must_refuse(format('select public.archive_week(%s)', today - 10), '0A000');
    reset role;
  end loop;
  set local role authenticated;
  execute format(clear, free, today - 10, 0);
  execute format(clear, free, today - 10, 0);
  perform public.must_refuse(format('select public.record_archive_clear(%s, 0, array[1])', today - 10), '0A000');

  perform public.act_as(boss);
  perform public.enable_payments();
  if (select count(*) from public.daily_levels) <> 27 then raise exception 'an admin lost the old nights, or reads tomorrow''s'; end if;
  reset role;
  set local role service_role;
  if (select count(*) from public.daily_levels) <> 34 then raise exception 'the daily job lost the old nights'; end if;
  perform public.apply_entitlements(sub, 'PRODUCTION', '[{"key":"plus","expires_at":null}]', now());
  perform public.apply_entitlements(owner, 'PRODUCTION', '[{"key":"voyage","expires_at":null}]', now());
  reset role;

  -- payments on: yesterday and tonight only, for a subscriber too; the list of nights is for everyone
  foreach r in array array['anon', 'authenticated'] loop
    execute format('set local role %I', r);
    perform public.act_as(case r when 'anon' then null else sub end);
    if exists (select 1 from public.daily_levels where day < today - 1) then raise exception '% reads an old night directly', r; end if;
    if exists (select 1 from public.daily_levels where day > today) then raise exception 'payments on: % reads tomorrow''s night', r; end if;
    if (select count(*) from public.daily_levels where day in (today - 1, today)) <> 14 then raise exception '% cannot read tonight and last night', r; end if;
    if array(select public.archive_days()) <> array[today - 1, today - 10] then raise exception 'archive_days: %', array(select public.archive_days()); end if;
    reset role;
  end loop;

  -- the archive takes plus: not signed out, not free, not with the voyage alone
  set local role anon;
  perform public.act_as(null);
  perform public.must_refuse(format('select public.archive_week(%s)', today - 10), 'PT402', 'needs plus');
  perform public.must_refuse(format('select public.record_archive_clear(%s, 0, array[1])', today - 10), '42501');
  reset role;
  set local role authenticated;
  perform public.must_refuse(format('select public.record_archive_clear(%s, 0, array[1])', today - 10), '28000');
  perform public.act_as(free);
  perform public.must_refuse(format('select public.archive_week(%s)', today - 10), 'PT402', 'needs plus');
  perform public.must_refuse(format('select public.record_archive_clear(%s, 0, array[1])', today - 10), 'PT402', 'needs plus');
  perform public.act_as(owner);
  perform public.must_refuse(format('select public.archive_week(%s)', today - 10), 'PT402', 'needs plus');

  perform public.act_as(sub);
  week := public.archive_week(today - 10);
  if jsonb_array_length(week) <> 7 then raise exception 'the week has % skies', jsonb_array_length(week); end if;
  for d in 0..6 loop
    if (week -> d #>> '{nodes,0,r}')::int <> d then raise exception 'sky % is out of order', d; end if;
  end loop;
  foreach r in array array[today - 9, today - 5, today, today + 1, null]::text[] loop
    perform public.must_refuse(format('select public.archive_week(%L)', r), 'P0002');
    perform public.must_refuse(format('select public.record_archive_clear(%L, 0, array[1])', r), 'P0002');
  end loop;

  -- a clear is judged on the server, keeps the best, and shows up nowhere else
  execute format(clear, sub, today, 0);
  before := jsonb_build_object('stats', public.player_stats(), 'board', (select jsonb_agg(b) from public.board_rows('alltime', today, null, 50) b),
    'streak', (select to_jsonb(s) from public.player_streaks s where s.user_id = sub), 'badges', (select count(*) from public.player_badges where user_id = sub));
  foreach r in array array['array[]::int[]', 'array[0]', 'array[0,1,2]', 'array[1,1]', 'array[1,7]', 'null'] loop
    perform public.must_refuse(format('select public.record_archive_clear(%s, 0, %s)', today - 10, r), '22023');
  end loop;
  perform public.must_refuse(format('select public.record_archive_clear(%s, 7, array[1])', today - 10), '22023');
  got := public.record_archive_clear(today - 10, 0, array[0, 1]);
  if got <> '{"cats_used":2,"par":1,"stars":2}' then raise exception 'the clear: %', got; end if;
  perform public.record_archive_clear(today - 10, 0, array[1]);
  got := public.record_archive_clear(today - 10, 0, array[0, 1]);
  if got <> '{"cats_used":1,"par":1,"stars":2}' then raise exception 'the best was not kept: %', got; end if;
  for d in 1..6 loop perform public.record_archive_clear(today - 10, d, array[1]); end loop;
  if (select count(*) from public.archive_clears) <> 7 then raise exception 'the player cannot read their archive'; end if;
  if before is distinct from jsonb_build_object('stats', public.player_stats(), 'board', (select jsonb_agg(b) from public.board_rows('alltime', today, null, 50) b),
    'streak', (select to_jsonb(s) from public.player_streaks s where s.user_id = sub), 'badges', (select count(*) from public.player_badges where user_id = sub)) then
    raise exception 'an archive clear changed a board, the streak, the stats or a badge';
  end if;
  perform public.must_refuse(format('insert into public.archive_clears (user_id, day_number, site_index, cats_used, par, stars) values (%L, 5, 0, 1, 1, 3)', sub), '42501');
  perform public.must_refuse('update public.archive_clears set cats_used = 1', '42501');
  perform public.must_refuse('delete from public.archive_clears', '42501');
  perform public.act_as(free);
  if exists (select 1 from public.archive_clears) then raise exception 'a player reads someone else''s archive'; end if;

  -- only last night and tonight are recorded, by insert, by replay and by moving a row
  foreach d in array array[today - 1, today] loop
    execute format(clear, free, d, 1);
    execute format(clear, free, d, 1);
  end loop;
  foreach d in array array[1, today - 10, today - 2, today + 1] loop
    perform public.must_refuse(format(clear, free, d, 0), '22023', 'that night');
  end loop;
  perform public.must_refuse(format('update public.site_clears set day_number = %s where day_number = %s', today - 3, today), '22023', 'that night');
  perform public.must_refuse(format('update public.site_clears set day_number = %s, site_index = 6 where day_number = %s', today, today - 10), '22023', 'that night');
  perform public.act_as(boss);
  perform public.disable_payments();
  perform public.act_as(free);
  execute format(clear, free, today - 3, 0);

  -- payments off again: who has plus keeps the archive, the others find it shut
  perform public.must_refuse(format('select public.archive_week(%s)', today - 10), '0A000');
  perform public.act_as(owner);
  perform public.must_refuse(format('select public.record_archive_clear(%s, 0, array[1])', today - 10), '0A000');
  perform public.act_as(sub);
  if jsonb_array_length(public.archive_week(today - 10)) <> 7 then raise exception 'plus lost the archive with payments off'; end if;
  perform public.record_archive_clear(today - 10, 0, array[1]);
  reset role;
  set local role anon;
  perform public.act_as(null);
  perform public.must_refuse(format('select public.archive_week(%s)', today - 10), '0A000');
  reset role;

  delete from public.profiles where id = sub;
  if exists (select 1 from public.archive_clears) then raise exception 'archive clears outlive the account'; end if;
end $$;

rollback;
