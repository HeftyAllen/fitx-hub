-- Recipes and exercises come from outside services that charge per request. The server function `catalog` holds the
-- keys; this decides who may use it, answers from a shared copy when it can, and counts what each person uses.
create table fitx.catalog_cache (key text primary key, data jsonb not null, expires_at timestamptz not null);
create index catalog_cache_expiry on fitx.catalog_cache (expires_at);
create table fitx.catalog_usage (day date not null, service text not null, uid text not null, used int not null default 0, primary key (day, service, uid));
alter table fitx.catalog_cache enable row level security;
alter table fitx.catalog_usage enable row level security;
revoke all on fitx.catalog_cache, fitx.catalog_usage from public, anon, authenticated;
insert into fitx.config values ('catalog_member_limit', '60'), ('catalog_recipes_limit', '140'), ('catalog_exercises_limit', '400') on conflict do nothing;

-- Runs as the signed-in member. Answers 'cached' with the data, or 'open' when the function may ask the service.
create function public.fitx_catalog_open(p_service text, p_key text) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare me text := fitx.uid(); saved jsonb; today date := (now() at time zone 'utc')::date; mine int; everyone int;
begin
  if me is null then return '{"status":"signed-out"}'; end if;
  if p_service not in ('recipes', 'exercises') or p_key is null or length(p_key) > 600 then return '{"status":"invalid"}'; end if;
  if fitx.active_owner(me) is not true or not coalesce(fitx.role_in('{admin,coach}'), false) and not coalesce(case p_service
    when 'recipes' then fitx.feature('recipes') or fitx.feature('mealPlanner') else fitx.feature('training') end, false) then return '{"status":"denied"}'; end if;
  select data into saved from fitx.catalog_cache where key = p_service || ':' || p_key and expires_at > now();
  if found then return jsonb_build_object('status', 'cached', 'data', saved); end if;
  -- One person at a time per service, so the daily limit cannot be overrun by requests that arrive together.
  perform pg_advisory_xact_lock(hashtext('catalog:' || p_service));
  select coalesce(sum(used), 0), coalesce(sum(used) filter (where uid = me), 0) into everyone, mine from fitx.catalog_usage where day = today and service = p_service;
  if mine >= (select value::int from fitx.config where key = 'catalog_member_limit')
    or everyone >= (select value::int from fitx.config where key = 'catalog_' || p_service || '_limit') then return '{"status":"limit"}'; end if;
  insert into fitx.catalog_usage as u values (today, p_service, me, 1) on conflict (day, service, uid) do update set used = u.used + 1;
  return '{"status":"open"}';
end $$;

-- Only the server function may add to the shared copy.
create function public.fitx_catalog_save(p_service text, p_key text, p_data jsonb) returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  insert into fitx.catalog_cache values (p_service || ':' || p_key, p_data, now() + interval '24 hours')
    on conflict (key) do update set data = excluded.data, expires_at = excluded.expires_at;
  delete from fitx.catalog_cache where expires_at < now();
  delete from fitx.catalog_usage where day < current_date - 30;
end $$;
-- What the whole app used today, for administrators.
create function public.fitx_catalog_usage() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if fitx.full_admin() is not true then raise exception 'permission denied' using errcode = 'FX403'; end if;
  return (select jsonb_object_agg(s, jsonb_build_object('used', (select coalesce(sum(used), 0) from fitx.catalog_usage where day = (now() at time zone 'utc')::date and service = s),
    'limit', (select value::int from fitx.config where key = 'catalog_' || s || '_limit'))) from unnest(array['recipes', 'exercises']) s);
end $$;
revoke all on function public.fitx_catalog_usage() from public, anon, authenticated;
grant execute on function public.fitx_catalog_usage() to anon, authenticated;
revoke all on function public.fitx_catalog_open(text, text), public.fitx_catalog_save(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.fitx_catalog_open(text, text) to anon, authenticated;
grant execute on function public.fitx_catalog_save(text, text, jsonb) to service_role;
