-- FitX app data. Moved from Firestore, so records keep their paths ("users/<uid>/workoutLogs/<id>") and shape.
-- Nothing here is reachable directly: the app only calls the four functions at the end, which check every
-- read and write against the access rules in the next migration. Firebase still signs people in.
create schema if not exists fitx;
revoke all on schema fitx from public;

create sequence fitx.version_seq;

create table fitx.docs (
  path text primary key,
  parent text not null,
  id text collate "C" not null,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  version bigint not null default nextval('fitx.version_seq'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (path = parent || '/' || id),
  check (id <> '' and id !~ '/')
);
create index docs_parent_idx on fitx.docs (parent, id);
-- The lookups the app makes across a whole collection.
create index docs_member_idx on fitx.docs (parent, (data->>'memberId')) where data ? 'memberId';
create index docs_coach_idx on fitx.docs (parent, (data->>'coachId')) where data ? 'coachId';
create index docs_user_idx on fitx.docs (parent, (data->>'userId')) where data ? 'userId';
create index docs_created_idx on fitx.docs (parent, (data->'createdAt') desc);

-- Saves that were already applied, so a save resent after a dropped connection never runs twice.
create table fitx.applied_commits (
  id uuid primary key,
  uid text,
  applied_at timestamptz not null default now()
);

create table fitx.config (key text primary key, value text not null);
insert into fitx.config values
  ('channel_secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')),
  ('firebase_project', 'fit-x-journey');

alter table fitx.docs enable row level security;
alter table fitx.applied_commits enable row level security;
alter table fitx.config enable row level security;
revoke all on all tables in schema fitx from public;
revoke all on all sequences in schema fitx from public;

-- ---------------------------------------------------------------- values
-- Times are stored as {"$ts": microseconds}. They compare and sort correctly as plain jsonb.
create function fitx.ts(t timestamptz) returns jsonb language sql immutable set search_path = '' as
  $$ select jsonb_build_object('$ts', (extract(epoch from t) * 1000000)::bigint) $$;
create function fitx.is_ts(v jsonb) returns boolean language sql immutable set search_path = '' as
  $$ select coalesce(jsonb_typeof(v) = 'object' and jsonb_typeof(v->'$ts') = 'number', false) $$;
create function fitx.micros(v jsonb) returns bigint language sql immutable set search_path = '' as
  $$ select case when fitx.is_ts(v) then (v->>'$ts')::bigint end $$;
create function fitx.is_text(v jsonb, lo int default 0, hi int default null) returns boolean language sql immutable set search_path = '' as
  $$ select coalesce(jsonb_typeof(v) = 'string' and length(v #>> '{}') >= lo and (hi is null or length(v #>> '{}') <= hi), false) $$;
create function fitx.is_int(v jsonb, lo bigint, hi bigint) returns boolean language sql immutable set search_path = '' as
  $$ select coalesce(case when jsonb_typeof(v) = 'number' and v::text ~ '^-?[0-9]{1,15}$' then v::text::bigint between lo and hi end, false) $$;
create function fitx.is_list(v jsonb, hi int default null) returns boolean language sql immutable set search_path = '' as
  $$ select coalesce(case when jsonb_typeof(v) = 'array' then hi is null or jsonb_array_length(v) <= hi end, false) $$;
create function fitx.is_map(v jsonb) returns boolean language sql immutable set search_path = '' as
  $$ select coalesce(jsonb_typeof(v) = 'object' and not v ? '$ts', false) $$;
create function fitx.only_keys(v jsonb, allowed text[]) returns boolean language sql immutable set search_path = '' as
  $$ select coalesce((v - allowed) = '{}'::jsonb, false) $$;
-- Keys added, removed or changed between two versions of a record.
create function fitx.changed(old jsonb, new jsonb) returns text[] language sql immutable set search_path = '' as $$
  select coalesce(array_agg(k), '{}') from (
    select jsonb_object_keys(coalesce(old, '{}')) k union select jsonb_object_keys(coalesce(new, '{}'))
  ) keys where (old->k) is distinct from (new->k)
$$;

-- Applies one field change, creating the maps on the way. A null value removes the field.
create function fitx.put(target jsonb, path text[], value jsonb) returns jsonb language plpgsql immutable set search_path = '' as $$
declare child jsonb;
begin
  if array_length(path, 1) = 1 then
    if value is null then return target - path[1]; end if;
    return target || jsonb_build_object(path[1], value);
  end if;
  child := target->path[1];
  if not fitx.is_map(child) then
    if value is null then return target; end if;
    child := '{}';
  end if;
  return target || jsonb_build_object(path[1], fitx.put(child, path[2:], value));
end $$;

-- ---------------------------------------------------------------- live updates
-- Listeners join a channel whose name only this function can produce, and only after a read was allowed.
-- Messages say that something changed, never what. The app then reads again, through the same checks.
create function fitx.channel(target text) returns text language sql stable set search_path = '' as $$
  select 'fx-' || substr(encode(sha256(convert_to(value || ':' || target || ':' || value, 'UTF8')), 'hex'), 1, 40)
  from fitx.config where key = 'channel_secret'
$$;
create function fitx.announce() returns trigger language plpgsql security definer set search_path = '' as $$
declare r fitx.docs := coalesce(new, old);
begin
  begin
    perform realtime.send('{}'::jsonb, 'change', fitx.channel(r.parent), false);
    perform realtime.send('{}'::jsonb, 'change', fitx.channel(r.path), false);
  exception when others then
    -- A live update must never block a save. The app also refreshes when it reconnects or is reopened.
    raise warning 'live update not sent: %', sqlerrm;
  end;
  return null;
end $$;
create trigger docs_announce after insert or update or delete on fitx.docs for each row execute function fitx.announce();
