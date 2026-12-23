-- Deleting an account deletes the person's records, not only their sign-in.
-- Remembers who was erased, so their old Firestore copy is never brought back. It holds an account id and nothing else.
create table fitx.erased (uid text primary key, erased_at timestamptz not null default now());
alter table fitx.erased enable row level security;
revoke all on fitx.erased from public, anon, authenticated;

-- A member may erase themselves and an admin may erase anyone. Answers how many records went.
-- With p_check it only says whether it would be allowed, so the app can ask before it deletes any photos.
create function public.fitx_erase_member(p_uid text, p_check boolean default false) returns int language plpgsql volatile security definer set search_path = '' as $$
declare me text := fitx.uid(); gone int; own text := 'users/' || p_uid;
begin
  if me is null or coalesce(p_uid, '') = '' or position('/' in p_uid) > 0 or (me <> p_uid and not fitx.full_admin()) then raise exception 'permission denied' using errcode = 'FX403'; end if;
  perform pg_advisory_xact_lock(hashtextextended('bring:' || p_uid, 7));
  perform pg_advisory_xact_lock(hashtextextended('admins', 7));
  if fitx.get('admins/' || p_uid)->>'role' = 'admin' and not exists (select 1 from fitx.docs where parent = 'admins' and id <> p_uid and data->>'role' = 'admin') then
    raise exception 'Make someone else an administrator first. The app needs at least one.' using errcode = 'FX400';
  end if;
  if p_check then return 0; end if;
  insert into fitx.erased (uid) values (p_uid) on conflict (uid) do update set erased_at = now();
  with mine as (
    select path from fitx.docs where (parent = 'coachAssignments' and data->>'memberId' = p_uid) or (parent = 'supportTickets' and data->>'userId' = p_uid)
  ), removed as (
    delete from fitx.docs d where d.path in (own, 'memberAccess/' || p_uid, 'admins/' || p_uid, 'communityMemberships/' || p_uid)
      or starts_with(d.path, own || '/') or starts_with(d.path, 'communityMemberships/' || p_uid || '/')
      or (d.parent = 'activityLogs' and d.data->>'userId' = p_uid)
      or (d.path like 'communityGroups/%' and (d.path like 'communityGroups/%/members/%' and d.id = p_uid or p_uid in (d.data->>'senderId', d.data->>'memberId', d.data->>'reporterId', d.data->>'userId')))
      or exists (select 1 from mine where d.path = mine.path or starts_with(d.path, mine.path || '/'))
    returning 1
  ) select count(*) into gone from removed;
  delete from fitx.catalog_usage where uid = p_uid;
  delete from fitx.applied_commits where uid = p_uid;
  insert into fitx.docs (path, parent, id, data) select 'activityLogs/' || i, 'activityLogs', i,
    jsonb_build_object('userId', me, 'userEmail', null, 'action', case when me = p_uid then 'account.delete' else 'admin.user.delete' end, 'meta', '{}'::jsonb, 'createdAt', fitx.ts(now())) from (select gen_random_uuid()::text i) x;
  return gone;
end $$;
revoke all on function public.fitx_erase_member(text, boolean) from public;
grant execute on function public.fitx_erase_member(text, boolean) to anon, authenticated;

create or replace function public.fitx_bring_own(rows jsonb) returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare me text := fitx.uid();
begin
  if me is null then raise exception 'permission denied' using errcode = 'FX403'; end if;
  perform pg_advisory_xact_lock(hashtextextended('bring:' || me, 7));
  if fitx.has('users/' || me || '/profile/data') or exists (select 1 from fitx.erased where uid = me) then return false; end if;
  if exists (select 1 from jsonb_array_elements(rows) r where coalesce(r->>'path', '') <> 'users/' || me
      and (not starts_with(coalesce(r->>'path', ''), 'users/' || me || '/') or split_part(r->>'path', '/', 3) = 'adminInvites')) then raise exception 'permission denied' using errcode = 'FX403'; end if;
  -- Whatever an admin already recorded here about this person wins, including a suspension.
  -- Old accounts can still carry an unused role field, which must not come along.
  perform fitx.store_as_is(coalesce((select jsonb_agg(case when split_part(r->>'path', '/', 3) in ('', 'profile') then jsonb_set(r, '{data}', (r->'data') - 'role') else r end) from jsonb_array_elements(rows) r where not fitx.has(r->>'path')), '[]'::jsonb));
  return true;
end $$;
