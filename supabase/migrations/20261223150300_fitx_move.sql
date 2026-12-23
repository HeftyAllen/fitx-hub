-- Moving data across from Firestore. The admin copy only works for the one account named in fitx.config, and
-- only while that entry exists. Records are stored exactly as they were, so the save rules do not apply.
create function fitx.store_as_is(rows jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare r jsonb; parts text[];
begin
  for r in select * from jsonb_array_elements(rows) loop
    parts := fitx.doc_path(r->>'path');
    insert into fitx.docs (path, parent, id, data)
    values (r->>'path', array_to_string(parts[1:array_length(parts, 1) - 1], '/'), parts[array_length(parts, 1)], r->'data')
    on conflict (path) do update set data = excluded.data, version = nextval('fitx.version_seq'), updated_at = now() where fitx.docs.data is distinct from excluded.data;
  end loop;
end $$;

-- Saves the records, or with verify_only compares them. Returns the paths that do not match exactly.
create function public.fitx_import(rows jsonb, verify_only boolean default false) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if fitx.uid() is null or not exists (select 1 from fitx.config where key = 'import_uid' and value = fitx.uid()) then
    raise exception 'permission denied' using errcode = 'FX403';
  end if;
  if not verify_only then perform fitx.store_as_is(rows); end if;
  return jsonb_build_object('different', coalesce((select jsonb_agg(r->>'path') from jsonb_array_elements(rows) r
    left join fitx.docs d on d.path = r->>'path' where d.data is distinct from r->'data'), '[]'::jsonb));
end $$;

-- A member the admin copy missed brings their own records the first time they sign in. It only works while they have
-- nothing here yet, only for their own records, and never for roles, invitations or a suspension being lifted.
create function public.fitx_bring_own(rows jsonb) returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare me text := fitx.uid();
begin
  if me is null then raise exception 'permission denied' using errcode = 'FX403'; end if;
  perform pg_advisory_xact_lock(hashtextextended('bring:' || me, 7));
  if fitx.has('users/' || me || '/profile/data') then return false; end if;
  if exists (select 1 from jsonb_array_elements(rows) r where coalesce(r->>'path', '') <> 'users/' || me
      and (not starts_with(coalesce(r->>'path', ''), 'users/' || me || '/') or split_part(r->>'path', '/', 3) = 'adminInvites')) then raise exception 'permission denied' using errcode = 'FX403'; end if;
  -- Whatever an admin already recorded here about this person wins, including a suspension.
  -- Old accounts can still carry an unused role field, which must not come along.
  perform fitx.store_as_is(coalesce((select jsonb_agg(case when split_part(r->>'path', '/', 3) in ('', 'profile') then jsonb_set(r, '{data}', (r->'data') - 'role') else r end) from jsonb_array_elements(rows) r where not fitx.has(r->>'path')), '[]'::jsonb));
  return true;
end $$;

revoke all on function fitx.store_as_is(jsonb) from public;
revoke all on function public.fitx_import(jsonb, boolean), public.fitx_bring_own(jsonb) from public;
grant execute on function public.fitx_import(jsonb, boolean), public.fitx_bring_own(jsonb) to anon, authenticated;
