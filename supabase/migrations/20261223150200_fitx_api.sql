-- The only doors into the data. Each runs as the owner of the schema and applies the access rules itself.

create function fitx.doc_path(p text) returns text[] language plpgsql immutable set search_path = '' as $$
declare parts text[] := string_to_array(p, '/');
begin
  if p is null or length(p) > 1500 or coalesce(array_length(parts, 1), 1) % 2 <> 0 or '' = any(parts) then
    raise exception 'invalid path' using errcode = 'FX400';
  end if;
  return parts;
end $$;

-- Reads single records. Each answers for itself, so one refused record does not hide the others.
create function public.fitx_get(paths text[]) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb := '[]'; p text; r fitx.docs; allowed boolean;
begin
  if coalesce(array_length(paths, 1), 0) > 100 then raise exception 'too many records' using errcode = 'FX400'; end if;
  foreach p in array paths loop
    r := null;
    select * into r from fitx.docs where path = p;
    allowed := fitx.can_read(fitx.doc_path(p), r.data, false);
    if allowed is true then
      result := result || jsonb_build_array(jsonb_build_object('path', p, 'version', r.version, 'data', r.data, 'channel', fitx.channel(p)));
    else
      result := result || jsonb_build_array(jsonb_build_object('path', p, 'denied', true));
    end if;
  end loop;
  return result;
end $$;

-- Lists one collection. Like Firestore, it refuses the whole list if any match is off limits instead of hiding it.
create function public.fitx_query(
  parent text, filters jsonb default '[]', ordering jsonb default '[]', max_rows int default null, after_values jsonb default null, since bigint default null
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  sql text := 'select d.path, d.id, d.data, d.version from fitx.docs d where d.parent = $1';
  f jsonb; o jsonb; i int; sorts text[] := '{}'; keys text[] := '{}'; dirs text[] := '{}'; field text; expr text; cursor_sql text; same text := '';
  r record; docs jsonb := '[]'; found boolean := false; base text[] := string_to_array(parent, '/'); per_path boolean;
begin
  if parent is null or coalesce(array_length(base, 1), 0) % 2 <> 1 or '' = any(base) then raise exception 'invalid collection' using errcode = 'FX400'; end if;
  for f in select * from jsonb_array_elements(filters) loop
    if f->>0 !~ '^[A-Za-z0-9_]{1,60}$' or f->>1 <> '==' then raise exception 'unsupported filter' using errcode = 'FX400'; end if;
    sql := sql || format(' and d.data->%L = %L::jsonb', f->>0, f->2);
    -- Lets the member, coach and owner indexes do the work.
    if f->>0 in ('memberId', 'coachId', 'userId') then sql := sql || format(' and d.data ? %L and d.data->>%L = %L', f->>0, f->>0, f->>2); end if;
  end loop;
  for o in select * from jsonb_array_elements(ordering) loop
    field := o->>0;
    if field = '__name__' then expr := 'd.id';
    elsif field ~ '^[A-Za-z0-9_]{1,60}$' then expr := format('d.data->%L', field); sql := sql || format(' and d.data ? %L', field);
    else raise exception 'unsupported order' using errcode = 'FX400'; end if;
    keys := keys || expr; dirs := dirs || case when o->>1 = 'desc' then 'desc' else 'asc' end;
  end loop;
  if after_values is not null then
    for i in 1 .. least(jsonb_array_length(after_values), coalesce(array_length(keys, 1), 0)) loop
      expr := case when keys[i] = 'd.id' then format('%L', after_values->>(i - 1)) else format('%L::jsonb', after_values->(i - 1)) end;
      cursor_sql := concat_ws(' or ', cursor_sql, format('(%s%s %s %s)', same, keys[i], case when dirs[i] = 'desc' then '<' else '>' end, expr));
      same := same || format('%s = %s and ', keys[i], expr);
    end loop;
    sql := sql || ' and (' || coalesce(cursor_sql, 'true') || ')';
  end if;
  for i in 1 .. coalesce(array_length(keys, 1), 0) loop sorts := sorts || (keys[i] || ' ' || dirs[i]); end loop;
  if not 'd.id' = any(keys) then sorts := sorts || ('d.id ' || coalesce(dirs[array_length(dirs, 1)], 'asc')); end if;
  sql := sql || ' order by ' || array_to_string(sorts, ', ') || ' limit ' || least(greatest(coalesce(max_rows, 10000), 0), 10000);

  -- Most collections are decided by their path alone, so they need one check and not one per record.
  per_path := fitx.can_read(base || ''::text, null, true);
  if per_path is false then raise exception 'permission denied' using errcode = 'FX403'; end if;
  for r in execute sql using parent loop
    if per_path is null and fitx.can_read(base || r.id, r.data, true) is not true then raise exception 'permission denied' using errcode = 'FX403'; end if;
    docs := docs || jsonb_build_array(case when since is not null and r.version <= since then jsonb_build_array(r.id, r.version) else jsonb_build_array(r.id, r.version, r.data) end);
  end loop;
  return jsonb_build_object('docs', docs, 'channel', fitx.channel(parent));
end $$;

-- Saves one or more changes. Either all of them are allowed and applied, or none are.
create function public.fitx_commit(commit_id uuid, writes jsonb) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  me text := fitx.uid(); w jsonb; p text; parts text[]; before jsonb := '{}'; after jsonb := '{}'; old jsonb; new jsonb; change jsonb; op text;
  stamp text := fitx.ts(now())::text; row fitx.docs; saved jsonb := '[]';
begin
  if coalesce(jsonb_typeof(writes), '') <> 'array' or jsonb_array_length(writes) > 500 then raise exception 'invalid save' using errcode = 'FX400'; end if;
  insert into fitx.applied_commits (id, uid) values (commit_id, me) on conflict do nothing;
  if not found then
    -- The first attempt was saved but its answer got lost. Report the current state instead of applying it again.
    if (select uid from fitx.applied_commits where id = commit_id) is distinct from me then raise exception 'permission denied' using errcode = 'FX403'; end if;
    return jsonb_build_object('repeat', true, 'docs', '[]'::jsonb);
  end if;
  -- Always lock in the same order, so two saves can never wait on each other.
  for p in select distinct x->>'path' from jsonb_array_elements(writes) x order by 1 loop
    perform fitx.doc_path(p);
    perform pg_advisory_xact_lock(hashtextextended(p, 7));
    row := null; select * into row from fitx.docs where path = p;
    before := before || jsonb_build_object(p, row.data);
    for w in select x from jsonb_array_elements(writes) x where x->>'path' = p and x ? 'expect' loop
      if coalesce(row.version, 0) <> (w->>'expect')::bigint then raise exception 'changed since it was read' using errcode = 'FX409'; end if;
    end loop;
  end loop;
  after := before;
  -- "now" in the app becomes one shared time. Quotes inside real text are escaped in jsonb, so only the marker matches.
  writes := replace(writes::text, '{"$now": true}', stamp)::jsonb;
  for w in select * from jsonb_array_elements(writes) loop
    p := w->>'path'; old := nullif(after->p, 'null'::jsonb);
    case w->>'op'
    when 'check' then continue;
    when 'delete' then new := null;
    when 'set' then new := w->'data';
    when 'merge', 'update' then
      if w->>'op' = 'update' and old is null then raise exception 'no record to update' using errcode = 'FX404'; end if;
      new := coalesce(old, '{}');
      for change in select * from jsonb_array_elements(w->'fields') loop
        new := fitx.put(new, array(select jsonb_array_elements_text(change->0)), case when jsonb_array_length(change) > 1 then change->1 end);
      end loop;
    else raise exception 'invalid save' using errcode = 'FX400';
    end case;
    if octet_length(new::text) > 1048576 then raise exception 'record too large' using errcode = 'FX400'; end if;
    after := after || jsonb_build_object(p, new);
  end loop;
  perform set_config('fitx.after', after::text, true);
  for p in select distinct x->>'path' from jsonb_array_elements(writes) x where x->>'op' <> 'check' order by 1 loop
    old := nullif(before->p, 'null'::jsonb); new := nullif(after->p, 'null'::jsonb); parts := fitx.doc_path(p);
    op := case when new is null then 'delete' when old is null then 'create' else 'update' end;
    if fitx.can_write(op, parts, old, new) is not true then raise exception 'permission denied' using errcode = 'FX403'; end if;
  end loop;
  perform set_config('fitx.after', '', true);
  for p in select distinct x->>'path' from jsonb_array_elements(writes) x where x->>'op' <> 'check' order by 1 loop
    old := nullif(before->p, 'null'::jsonb); new := nullif(after->p, 'null'::jsonb); parts := fitx.doc_path(p); row := null;
    if new is null then delete from fitx.docs where path = p;
    elsif old is null then
      insert into fitx.docs (path, parent, id, data) values (p, array_to_string(parts[1:array_length(parts, 1) - 1], '/'), parts[array_length(parts, 1)], new) returning * into row;
    else update fitx.docs set data = new, version = nextval('fitx.version_seq'), updated_at = now() where path = p returning * into row;
    end if;
    saved := saved || jsonb_build_array(jsonb_build_object('path', p, 'version', row.version) || case when new is null then '{"data": null}'::jsonb else jsonb_build_object('data', new) end);
  end loop;
  -- Only echo back what this person may read.
  select coalesce(jsonb_agg(case when s->'data' = 'null'::jsonb or fitx.can_read(string_to_array(s->>'path', '/'), s->'data', false) is true then s
    else jsonb_build_object('path', s->'path', 'hidden', true) end), '[]') into saved from jsonb_array_elements(saved) s;
  if random() < 0.01 then delete from fitx.applied_commits where applied_at < now() - interval '30 days'; end if;
  return jsonb_build_object('docs', saved);
end $$;

revoke all on all functions in schema fitx from public;
revoke all on function public.fitx_get(text[]), public.fitx_query(text, jsonb, jsonb, int, jsonb, bigint), public.fitx_commit(uuid, jsonb) from public;
grant execute on function public.fitx_get(text[]), public.fitx_query(text, jsonb, jsonb, int, jsonb, bigint), public.fitx_commit(uuid, jsonb) to anon, authenticated;
