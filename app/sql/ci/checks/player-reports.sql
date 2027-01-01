-- CI check for 2027-01-01-player-reports.sql: players report others, only an
-- admin sees and settles the reports, and nobody learns who reported them.
-- Rolled back at the end.
begin;

create or replace function public.act_as(p_uid uuid) returns void
language sql as $$
  select set_config('request.uid', coalesce(p_uid::text, ''), true),
         set_config('request.jwt.claim.sub', coalesce(p_uid::text, ''), true),
         set_config('request.jwt.claims', case when p_uid is null then '' else json_build_object('sub', p_uid, 'role', 'authenticated')::text end, true);
$$;
create or replace function public.t_fails(q text, code text, what text) returns void language plpgsql as $$
begin
  begin
    execute q;
  exception when others then
    if sqlstate = code then return; end if;
    raise exception '%: failed with % (%) instead of %', what, sqlstate, sqlerrm, code;
  end;
  raise exception 'not refused: %', what;
end $$;

insert into auth.users (id, email) select ('4e000000-0000-0000-0000-00000000000' || n)::uuid, 'r' || n || '@example.com' from generate_series(1, 4) n;
insert into public.profiles (id, username, avatar) values
  ('4e000000-0000-0000-0000-000000000001', 'pr_admin', null), ('4e000000-0000-0000-0000-000000000002', 'pr_ann', 'icon:comet'),
  ('4e000000-0000-0000-0000-000000000003', 'pr_bob', null), ('4e000000-0000-0000-0000-000000000004', 'pr_rude', 'data:image/jpeg;base64,AAAA');
insert into public.admins (user_id) values ('4e000000-0000-0000-0000-000000000001');

do $$
declare
  admin uuid := '4e000000-0000-0000-0000-000000000001';
  ann uuid := '4e000000-0000-0000-0000-000000000002';
  bob uuid := '4e000000-0000-0000-0000-000000000003';
  rude uuid := '4e000000-0000-0000-0000-000000000004';
  rep bigint;
  n int;
  m record;
  d jsonb;
begin
  set local role anon;
  perform public.act_as(null);
  perform public.t_fails(format('select public.report_player(%L, ''handle'', ''abusive'')', rude), '42501', 'reporting signed out');
  reset role;

  set local role authenticated;
  perform public.act_as(ann);
  perform public.report_player(rude, 'picture', 'abusive', 'first');
  perform public.report_player(rude, 'picture', 'illegal', ' again ');
  perform public.report_player(rude, 'handle', 'abusive');
  perform public.t_fails(format('select public.report_player(%L, ''handle'', ''abusive'')', ann), '22023', 'reporting yourself');
  perform public.t_fails(format('select public.report_player(%L, ''picture'', ''abusive'')', bob), 'P0002', 'reporting a picture that is not there');
  perform public.t_fails(format('select public.report_player(%L, ''handle'', ''boring'')', bob), '23514', 'a made-up reason');
  perform public.t_fails('select * from public.player_reports', '42501', 'reading the table');
  perform public.t_fails('select * from public.list_reports()', '42501', 'a player listing reports');
  perform public.t_fails('select public.decide_report(1, true)', '42501', 'a player settling a report');
  if public.open_reports() <> 0 then raise exception 'a player counted the reports'; end if;
  if exists (select 1 from public.my_messages()) then raise exception 'a message before any decision'; end if;
  perform public.act_as(bob);
  perform public.report_player(rude, 'picture', 'abusive');

  perform public.act_as(admin);
  if public.open_reports() <> 2 then raise exception 'expected a picture and a handle waiting, got %', public.open_reports(); end if;
  select count(*) into n from public.list_reports() l where l.status = 'open' and l.still_there;
  if n <> 3 then raise exception 'expected 3 open reports, got %', n; end if;
  select l.id into rep from public.list_reports() l where l.reporter = 'pr_ann' and l.what = 'picture' and l.reason = 'illegal' and l.details = 'again';
  if rep is null then raise exception 'reporting again did not replace the reason'; end if;
  if public.decide_report(rep, true, 'not ok') <> 'removed' then raise exception 'the picture was not removed'; end if;
  if (select avatar from public.profiles where id = rude) is not null then raise exception 'the picture is still there'; end if;
  perform public.t_fails(format('select public.decide_report(%s, false)', rep), 'P0002', 'settling twice');
  if public.open_reports() <> 1 then raise exception 'bob''s report of the same picture was left open'; end if;
  if exists (select 1 from public.list_reports() l where l.status <> 'open' and l.picture is not null) then raise exception 'a settled report kept the picture'; end if;

  -- the owner hears once, with the note, and never by whom
  perform public.act_as(rude);
  select count(*) into n from public.my_messages();
  if n <> 1 then raise exception 'the owner got % messages', n; end if;
  select * into m from public.my_messages();
  if not m.mine or m.note <> 'not ok' or m.seen then raise exception 'wrong message for the owner: %', m; end if;
  d := public.export_my_data();
  if jsonb_array_length(d -> 'decisions_about_me') <> 1 or d::text ~ 'pr_ann|pr_bob' then raise exception 'the copy is wrong, or says who reported: %', d; end if;
  perform public.messages_seen();
  if exists (select 1 from public.my_messages() x where not x.seen) then raise exception 'still unread'; end if;

  -- a handle changed since the report is left alone
  update public.profiles set username = 'pr_polite' where id = rude;
  perform public.act_as(admin);
  select l.id into rep from public.list_reports() l where l.status = 'open';
  if public.decide_report(rep, true) <> 'gone' then raise exception 'acted on a handle that had changed'; end if;
  if (select username from public.profiles where id = rude) <> 'pr_polite' then raise exception 'the new handle was replaced'; end if;

  -- removing a handle gives a random one; keeping changes nothing, and only the reporter hears
  perform public.act_as(bob);
  perform public.report_player(rude, 'handle', 'impersonation');
  perform public.report_player(ann, 'handle', 'abusive');
  perform public.act_as(admin);
  perform public.decide_report((select l.id from public.list_reports() l where l.status = 'open' and l.player_id = rude), true);
  perform public.decide_report((select l.id from public.list_reports() l where l.status = 'open'), false);
  if (select username from public.profiles where id = rude) !~ '^star_[a-z0-9]{6}$' then raise exception 'the handle was not replaced'; end if;
  if (select username from public.profiles where id = ann) <> 'pr_ann' then raise exception 'a kept handle changed'; end if;
  perform public.act_as(ann);
  if exists (select 1 from public.my_messages() x where x.mine) then raise exception 'told about a report that came to nothing'; end if;
  perform public.act_as(bob);
  select count(*) into n from public.my_messages() x where not x.mine and not x.seen;
  if n <> 3 then raise exception 'the reporter should have 3 answers, got %', n; end if;

  -- a deleted account takes its reports along
  perform public.delete_my_account();
  reset role;
  if exists (select 1 from public.player_reports where bob in (reporter_id, player_id)) then raise exception 'reports of a deleted player were left'; end if;
end $$;

rollback;
