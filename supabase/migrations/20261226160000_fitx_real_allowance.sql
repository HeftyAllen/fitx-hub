-- The recipe and exercise services say in every answer how much of the allowance is gone. That is kept here, so the
-- limits follow the real plan with each service instead of a number typed in by hand.
create table fitx.catalog_quota (service text primary key, used numeric not null, allowance numeric not null, resets_at timestamptz not null, seen_at timestamptz not null default now());
alter table fitx.catalog_quota enable row level security;
revoke all on fitx.catalog_quota from public, anon, authenticated;
-- About 25 recipe searches a day are free for the whole app, so one member cannot use them all.
insert into fitx.config values ('catalog_recipes_member_limit', '8') on conflict do nothing;

create function public.fitx_catalog_quota(p_service text, p_used numeric, p_allowance numeric, p_resets_in int) returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_service not in ('recipes', 'exercises') or p_used is null or p_allowance is null or p_allowance <= 0 or p_used < 0 then return; end if;
  insert into fitx.catalog_quota as q values (p_service, p_used, p_allowance, now() + make_interval(secs => least(greatest(coalesce(p_resets_in, 60), 60), 2764800)), now())
    on conflict (service) do update set used = excluded.used, allowance = excluded.allowance, resets_at = excluded.resets_at, seen_at = excluded.seen_at;
end $$;
revoke all on function public.fitx_catalog_quota(text, numeric, numeric, int) from public, anon, authenticated;
grant execute on function public.fitx_catalog_quota(text, numeric, numeric, int) to service_role;

create or replace function public.fitx_catalog_open(p_service text, p_key text) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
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
  if mine >= coalesce((select value::int from fitx.config where key = 'catalog_' || p_service || '_member_limit'), (select value::int from fitx.config where key = 'catalog_member_limit'))
    or everyone >= (select value::int from fitx.config where key = 'catalog_' || p_service || '_limit')
    or exists (select 1 from fitx.catalog_quota where service = p_service and used >= allowance and resets_at > now()) then return '{"status":"limit"}'; end if;
  insert into fitx.catalog_usage as u values (today, p_service, me, 1) on conflict (day, service, uid) do update set used = u.used + 1;
  return '{"status":"open"}';
end $$;

-- `real` is what the service itself last said, and is left out once that allowance has started again.
create or replace function public.fitx_catalog_usage() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if fitx.full_admin() is not true then raise exception 'permission denied' using errcode = 'FX403'; end if;
  return (select jsonb_object_agg(s, jsonb_build_object('used', (select coalesce(sum(used), 0) from fitx.catalog_usage where day = (now() at time zone 'utc')::date and service = s),
    'limit', (select value::int from fitx.config where key = 'catalog_' || s || '_limit'))
    || coalesce((select jsonb_build_object('real', jsonb_build_object('used', used, 'allowance', allowance, 'resetsAt', extract(epoch from resets_at)::bigint * 1000)) from fitx.catalog_quota where service = s and resets_at > now()), '{}'::jsonb)) from unnest(array['recipes', 'exercises']) s);
end $$;
