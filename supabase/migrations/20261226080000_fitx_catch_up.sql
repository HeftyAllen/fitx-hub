-- ---------------------------------------------------------------- copying again without losing anything
-- The first copy filled an empty database. Before going live there is a second one, to bring what members did in the old
-- version since. By then the new version has settings, plans and records of its own, which the copy must not touch. So each
-- record remembers the version it had when it came across: while that hasn't changed, the old version still owns it.
create table fitx.moved (path text primary key, version bigint not null);
alter table fitx.moved enable row level security;
revoke all on fitx.moved from public, anon, authenticated;
-- The copy of 23 December ended before 16:30 (UTC). Nothing had used the new database until then.
insert into fitx.moved select path, version from fitx.docs where updated_at < '2026-12-23 16:30:00+00' on conflict do nothing;

create or replace function public.fitx_import(rows jsonb, verify_only boolean default false) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare r jsonb; p text; mine bigint; came bigint; kept text[] := '{}'; ours jsonb := '[]';
begin
  if fitx.uid() is null or not exists (select 1 from fitx.config where key = 'import_uid' and value = fitx.uid()) then
    raise exception 'permission denied' using errcode = 'FX403';
  end if;
  for r in select * from jsonb_array_elements(rows) loop
    p := r->>'path'; mine := null; came := null;
    select version into mine from fitx.docs where path = p; select version into came from fitx.moved where path = p;
    -- Changed here, deleted here, or belonging to someone who asked to be forgotten here.
    if (mine is not null and mine is distinct from came) or (mine is null and came is not null)
      or (p like 'users/%' and exists (select 1 from fitx.erased e where e.uid = split_part(p, '/', 2))) then kept := kept || p; else ours := ours || r; end if;
  end loop;
  if not verify_only then
    perform fitx.store_as_is(ours);
    insert into fitx.moved select d.path, d.version from jsonb_array_elements(ours) x join fitx.docs d on d.path = x->>'path' on conflict (path) do update set version = excluded.version;
  end if;
  return jsonb_build_object('kept', to_jsonb(kept), 'different', coalesce((select jsonb_agg(x->>'path') from jsonb_array_elements(ours) x
    left join fitx.docs d on d.path = x->>'path' where d.data is distinct from x->'data'), '[]'::jsonb));
end $$;

-- Whatever a member removed in the old version since the first copy goes here too. `still_there` is every path the old
-- version has. It refuses when that would take away more than a fifth, because then the list is more likely to be wrong.
create function public.fitx_import_gone(still_there jsonb) returns integer language plpgsql volatile security definer set search_path = '' as $$
declare gone text[]; everything integer;
begin
  if fitx.uid() is null or not exists (select 1 from fitx.config where key = 'import_uid' and value = fitx.uid()) then raise exception 'permission denied' using errcode = 'FX403'; end if;
  select coalesce(array_agg(d.path), '{}') into gone from fitx.moved m join fitx.docs d on d.path = m.path and d.version = m.version where not still_there ? m.path;
  select count(*) into everything from fitx.moved;
  if cardinality(gone) > 5 and cardinality(gone) * 5 > everything then raise exception 'That would remove % of % records. Nothing was removed.', cardinality(gone), everything using errcode = 'FX400'; end if;
  delete from fitx.docs where path = any(gone); delete from fitx.moved where path = any(gone);
  return cardinality(gone);
end $$;
revoke all on function public.fitx_import_gone(jsonb) from public;
grant execute on function public.fitx_import_gone(jsonb) to anon, authenticated;
