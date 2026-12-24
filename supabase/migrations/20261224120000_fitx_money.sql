-- ---------------------------------------------------------------- the money book
-- Every payment, refund and cost. Administrators write cash and EFT entries by hand; a payment company writes through fitx_money_event.
-- Entries are never edited or removed. A mistake is cancelled, which keeps it on record but out of every total.
create table fitx.money (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('payment', 'refund', 'cost')),
  status text not null default 'paid' check (status in ('paid', 'pending', 'failed', 'cancelled')),
  cents bigint not null check (cents between 1 and 100000000), day date not null,
  uid text, name text not null default '', plan text check (plan in ('plus', 'pro')), months int check (months between 1 and 24),
  method text not null default 'other', note text not null default '',
  provider text not null default 'manual', ref text, by_uid text, created_at timestamptz not null default clock_timestamp(),
  check ((plan is null) = (months is null)), check (kind = 'payment' or plan is null));
create unique index money_ref on fitx.money (provider, ref) where ref is not null;
create index money_day on fitx.money (day desc, created_at desc); create index money_member on fitx.money (uid, day desc);
alter table fitx.money enable row level security;
revoke all on fitx.money from public, anon, authenticated;

create function fitx.money_row(m fitx.money) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', m.id, 'kind', m.kind, 'status', m.status, 'cents', m.cents, 'day', m.day, 'uid', m.uid, 'name', m.name, 'plan', m.plan, 'months', m.months, 'method', m.method, 'note', m.note, 'provider', m.provider) $$;

create function public.fitx_money_add(p_id uuid, p_kind text, p_cents bigint, p_day date, p_uid text default null, p_plan text default null, p_months int default null, p_method text default 'other', p_note text default '') returns void
language plpgsql volatile security definer set search_path = '' as $$
declare who text := '';
begin
  if fitx.full_admin() is not true then raise exception 'permission denied' using errcode = 'FX403'; end if;
  if p_id is null or p_kind is null or p_kind not in ('payment', 'refund', 'cost') or p_cents is null or p_cents not between 1 and 100000000 then raise exception 'Enter an amount between R0.01 and R1,000,000.' using errcode = 'FX400'; end if;
  if p_day is null or p_day not between date '2020-01-01' and current_date + 1 then raise exception 'Choose the day the money moved. It can''t be in the future.' using errcode = 'FX400'; end if;
  if (p_plan is null) <> (p_months is null) or coalesce(p_plan, 'plus') not in ('plus', 'pro') or coalesce(p_months, 1) not between 1 and 24 or (p_plan is not null and (p_kind <> 'payment' or p_uid is null)) then raise exception 'Choose a member, a plan and how many months it covers.' using errcode = 'FX400'; end if;
  if coalesce(p_method, '') not in ('cash', 'eft', 'card', 'other') or length(coalesce(p_note, '')) > 200 then raise exception 'Keep the note under 200 letters.' using errcode = 'FX400'; end if;
  if p_uid is not null then
    if fitx.has('users/' || p_uid) is not true then raise exception 'That member no longer has an account.' using errcode = 'FX404'; end if;
    who := left(coalesce(nullif(fitx.get('users/' || p_uid)->>'name', ''), 'Member'), 80);
  end if;
  insert into fitx.money (id, kind, cents, day, uid, name, plan, months, method, note, by_uid) values (p_id, p_kind, p_cents, p_day, p_uid, who, p_plan, p_months, p_method, coalesce(btrim(p_note), ''), fitx.uid()) on conflict (id) do nothing;
end $$;

create function public.fitx_money_cancel(p_id uuid) returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if fitx.full_admin() is not true then raise exception 'permission denied' using errcode = 'FX403'; end if;
  update fitx.money set status = 'cancelled' where id = p_id and provider = 'manual' and status <> 'cancelled';
  if not found and not exists (select 1 from fitx.money where id = p_id and status = 'cancelled') then raise exception 'Only entries added by hand can be cancelled here.' using errcode = 'FX404'; end if;
end $$;

-- Newest first, fifty at a time. p_skip counts the entries already shown.
create function public.fitx_money_list(p_kind text default null, p_from date default null, p_to date default null, p_skip int default 0, p_limit int default 50) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if fitx.full_admin() is not true then raise exception 'permission denied' using errcode = 'FX403'; end if;
  return coalesce((select jsonb_agg(row order by day desc, created_at desc, id) from (select fitx.money_row(m) as row, m.day, m.created_at, m.id from fitx.money m
    where (p_kind is null or m.kind = p_kind) and (p_from is null or m.day >= p_from) and (p_to is null or m.day <= p_to) order by m.day desc, m.created_at desc, m.id
    offset greatest(coalesce(p_skip, 0), 0) limit least(greatest(coalesce(p_limit, 50), 1), 2000)) page), '[]');
end $$;

-- Twelve months of totals, and who has paid for today. p_today is the administrator's own date.
create function public.fitx_money_summary(p_today date default current_date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare first_month date := date_trunc('month', p_today)::date - interval '11 months';
begin
  if fitx.full_admin() is not true then raise exception 'permission denied' using errcode = 'FX403'; end if;
  return jsonb_build_object(
    'months', (select jsonb_agg(jsonb_build_object('month', to_char(step, 'YYYY-MM'), 'in', coalesce(t.paid, 0), 'back', coalesce(t.back, 0), 'out', coalesce(t.cost, 0)) order by step)
      from generate_series(first_month, date_trunc('month', p_today), interval '1 month') step
      left join (select date_trunc('month', day) as month, sum(cents) filter (where kind = 'payment') as paid, sum(cents) filter (where kind = 'refund') as back, sum(cents) filter (where kind = 'cost') as cost
        from fitx.money where status = 'paid' and day >= first_month group by 1) t on t.month = step),
    'paying', coalesce((select jsonb_agg(jsonb_build_object('uid', uid, 'plan', plan, 'monthly', round(cents::numeric / months), 'until', (day + make_interval(months => months))::date)) from (
      select distinct on (uid) uid, plan, cents, months, day from fitx.money
      where kind = 'payment' and status = 'paid' and plan is not null and uid is not null and day + make_interval(months => months) > p_today order by uid, day + make_interval(months => months) desc, created_at desc) cover), '[]'),
    'waiting', (select count(*) from fitx.money where status = 'pending'), 'failed', (select count(*) from fitx.money where status = 'failed' and day > p_today - 30));
end $$;

-- For the payment company's messages, called by our own server code after it has checked the message is genuine. Never reachable from a browser.
-- The same message can arrive many times: the member's plan is extended once, when a payment first becomes paid.
create function public.fitx_money_event(p_provider text, p_ref text, p_kind text, p_status text, p_cents bigint, p_uid text default null, p_plan text default null, p_months int default null, p_method text default 'card') returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare was text; have jsonb; start timestamptz; place text := 'memberAccess/' || p_uid; member boolean := p_uid is not null and fitx.has('users/' || p_uid);
begin
  if coalesce(p_provider, 'manual') = 'manual' or coalesce(p_ref, '') = '' or p_kind not in ('payment', 'refund') or p_status not in ('paid', 'pending', 'failed') then raise exception 'incomplete message' using errcode = 'FX400'; end if;
  perform pg_advisory_xact_lock(hashtextextended('money:' || p_provider || ':' || p_ref, 7));
  select status into was from fitx.money where provider = p_provider and ref = p_ref;
  if was = 'paid' or was = p_status then return false; end if;
  insert into fitx.money (kind, status, cents, day, uid, name, plan, months, method, provider, ref)
    values (p_kind, p_status, p_cents, (now() at time zone 'Africa/Johannesburg')::date, case when member then p_uid end, case when member then left(coalesce(nullif(fitx.get('users/' || p_uid)->>'name', ''), 'Member'), 80) else '' end,
      case when member and p_kind = 'payment' then p_plan end, case when member and p_kind = 'payment' then p_months end, p_method, p_provider, p_ref)
    on conflict (provider, ref) where ref is not null do update set status = excluded.status, cents = excluded.cents, day = excluded.day;
  if p_kind = 'payment' and p_status = 'paid' and p_plan is not null and member then
    perform pg_advisory_xact_lock(hashtextextended('access:' || p_uid, 7));
    have := coalesce(fitx.get(place), '{}');
    -- Paying again early adds to the time left on the same plan. A different plan starts today.
    start := greatest(now(), case when have->>'plan' = p_plan and fitx.is_ts(have->'expiresAt') then to_timestamp(fitx.micros(have->'expiresAt') / 1000000.0) end);
    insert into fitx.docs (path, parent, id, data) values (place, 'memberAccess', p_uid, jsonb_build_object('plan', p_plan, 'features', coalesce(have->'features', '[]'), 'expiresAt', fitx.ts(start + make_interval(months => p_months)),
      'trialStartedAt', coalesce(have->'trialStartedAt', 'null'), 'updatedAt', fitx.ts(now()), 'updatedBy', 'payments'))
      on conflict (path) do update set data = excluded.data, version = nextval('fitx.version_seq'), updated_at = now();
  end if;
  return true;
end $$;

revoke all on function fitx.money_row(fitx.money) from public, anon, authenticated;
revoke all on function public.fitx_money_add(uuid, text, bigint, date, text, text, int, text, text), public.fitx_money_cancel(uuid), public.fitx_money_list(text, date, date, int, int), public.fitx_money_summary(date), public.fitx_money_event(text, text, text, text, bigint, text, text, int, text) from public;
grant execute on function public.fitx_money_add(uuid, text, bigint, date, text, text, int, text, text), public.fitx_money_cancel(uuid), public.fitx_money_list(text, date, date, int, int), public.fitx_money_summary(date) to anon, authenticated;
revoke all on function public.fitx_money_event(text, text, text, text, bigint, text, text, int, text) from anon, authenticated;
grant execute on function public.fitx_money_event(text, text, text, text, bigint, text, text, int, text) to service_role;

-- The books must still add up after someone deletes their account, so the amounts stay and the person goes.
create function fitx.erase_money() returns trigger language plpgsql security definer set search_path = '' as $$
begin update fitx.money set uid = null, name = 'Former member', note = '' where uid = new.uid; return new; end $$;
revoke all on function fitx.erase_money() from public, anon, authenticated;
create trigger erase_money after insert or update on fitx.erased for each row execute function fitx.erase_money();
