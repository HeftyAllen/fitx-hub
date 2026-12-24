-- ---------------------------------------------------------------- paying with Paystack
-- The secret key lives in Supabase Vault as PAYSTACK_SECRET_KEY. Only the server function may read it.
-- A test key keeps everything apart: only chosen testers can pay, and test money leaves the totals once a live key is in place.
create table fitx.pay_plans (live boolean not null, plan text not null check (plan in ('plus', 'pro')), months int not null check (months in (1, 12)), cents bigint not null check (cents > 0), code text not null unique, primary key (live, plan, months, cents));
create table fitx.pay_checkouts (ref text primary key, live boolean not null, uid text, plan text not null, months int not null, cents bigint not null, customer text, created_at timestamptz not null default now(), paid_at timestamptz);
create index pay_checkouts_uid on fitx.pay_checkouts (uid, created_at); create index pay_checkouts_customer on fitx.pay_checkouts (customer) where customer is not null;
create table fitx.pay_subs (code text primary key, live boolean not null, uid text not null, customer text not null, token text not null, plan text not null, months int not null, cents bigint not null, status text not null, next_at timestamptz, card text not null default '', started_at timestamptz not null, updated_at timestamptz not null default now());
create index pay_subs_uid on fitx.pay_subs (uid);
alter table fitx.pay_plans enable row level security; alter table fitx.pay_checkouts enable row level security; alter table fitx.pay_subs enable row level security;
revoke all on fitx.pay_plans, fitx.pay_checkouts, fitx.pay_subs from public, anon, authenticated;

create function fitx.pay_secret() returns text language sql stable security definer set search_path = '' as $$
  select nullif(btrim(decrypted_secret, E' \t\r\n"'';'), '') from vault.decrypted_secrets where name = 'PAYSTACK_SECRET_KEY' limit 1 $$;
-- True for a live key, false for a test key, null when there is none.
create function fitx.pay_live() returns boolean language sql stable security definer set search_path = '' as $$
  select case when fitx.pay_secret() like 'sk\_live\_%' then true when fitx.pay_secret() like 'sk\_test\_%' then false end $$;
create function fitx.pay_open(p_uid text) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(fitx.active_owner(p_uid) and (fitx.pay_live() or (fitx.pay_live() = false and (fitx.full_admin() or exists (select 1 from fitx.config where key = 'pay_testers' and p_uid = any (string_to_array(value, ',')))))), false) $$;

-- What a member may know about their own payments.
create function public.fitx_pay_mine() returns jsonb language sql stable security definer set search_path = '' as $$
  select case when fitx.uid() is null then null else jsonb_build_object('open', fitx.pay_open(fitx.uid()), 'test', fitx.pay_live() is false,
    'sub', (select jsonb_build_object('plan', plan, 'months', months, 'cents', cents, 'status', status, 'next', next_at, 'card', card) from fitx.pay_subs
      where uid = fitx.uid() and live = fitx.pay_live() and status in ('active', 'attention', 'non-renewing') and (status <> 'non-renewing' or next_at > now()) order by status = 'non-renewing', started_at desc limit 1)) end $$;
-- Who is asking, answered from their own sign-in. The server function trusts nothing else.
create function public.fitx_pay_who() returns jsonb language sql stable security definer set search_path = '' as $$
  select case when fitx.uid() is not null then jsonb_build_object('uid', fitx.uid(), 'admin', fitx.full_admin() is true) end $$;
create function public.fitx_pay_start(p_plan text, p_months int) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me text := fitx.uid(); mail text := nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'email';
begin
  if me is null then return '{"status":"signed-out"}'; end if;
  if p_plan is null or p_plan not in ('plus', 'pro') or p_months is null or p_months not in (1, 12) then return '{"status":"invalid"}'; end if;
  if not fitx.pay_open(me) or coalesce(mail, '') = '' then return '{"status":"closed"}'; end if;
  if exists (select 1 from fitx.pay_subs where uid = me and live = fitx.pay_live() and plan = p_plan and months = p_months and status in ('active', 'attention')) then return '{"status":"already"}'; end if;
  if (select count(*) from fitx.pay_checkouts where uid = me and created_at > now() - interval '1 hour') >= 10 then return '{"status":"limit"}'; end if;
  return jsonb_build_object('status', 'ok', 'uid', me, 'email', mail, 'live', fitx.pay_live(), 'membership', coalesce(fitx.get('siteSettings/access')->'membership', '{}'));
end $$;

-- For the administrator's screen.
create function public.fitx_pay_admin() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if fitx.full_admin() is not true then raise exception 'permission denied' using errcode = 'FX403'; end if;
  return jsonb_build_object('key', case when fitx.pay_live() then 'live' when fitx.pay_live() = false then 'test' when fitx.pay_secret() is not null then 'wrong' else 'none' end,
    'heard', (select value from fitx.config where key = 'pay_heard'), 'testers', coalesce((select to_jsonb(string_to_array(nullif(value, ''), ',')) from fitx.config where key = 'pay_testers'), '[]'),
    'subs', coalesce((select jsonb_agg(jsonb_build_object('uid', uid, 'plan', plan, 'months', months, 'cents', cents, 'status', status, 'next', next_at, 'card', card) order by started_at desc) from fitx.pay_subs where live = fitx.pay_live() and status in ('active', 'attention')), '[]'));
end $$;
create function public.fitx_pay_testers(p_uids text[]) returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if fitx.full_admin() is not true then raise exception 'permission denied' using errcode = 'FX403'; end if;
  if cardinality(p_uids) > 20 or exists (select 1 from unnest(p_uids) u where fitx.has('users/' || u) is not true) then raise exception 'Choose up to 20 members.' using errcode = 'FX400'; end if;
  insert into fitx.config values ('pay_testers', array_to_string(p_uids, ',')) on conflict (key) do update set value = excluded.value;
end $$;

-- ---------------------------------------------------------------- only for the server function
create function public.fitx_pay_key() returns text language sql stable security definer set search_path = '' as $$ select case when fitx.pay_live() is not null then fitx.pay_secret() end $$;
create function public.fitx_pay_heard() returns void language sql volatile security definer set search_path = '' as $$
  insert into fitx.config values ('pay_heard', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')) on conflict (key) do update set value = excluded.value $$;
create function public.fitx_pay_plan(p_live boolean, p_plan text, p_months int, p_cents bigint, p_code text default null) returns text language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_code is not null then insert into fitx.pay_plans values (p_live, p_plan, p_months, p_cents, p_code) on conflict (live, plan, months, cents) do nothing; end if;
  return (select code from fitx.pay_plans where live = p_live and plan = p_plan and months = p_months and cents = p_cents);
end $$;
create function public.fitx_pay_checkout(p_ref text, p_live boolean, p_uid text, p_plan text, p_months int, p_cents bigint) returns void language sql volatile security definer set search_path = '' as $$
  insert into fitx.pay_checkouts (ref, live, uid, plan, months, cents) values (p_ref, p_live, p_uid, p_plan, p_months, p_cents) $$;

-- Records a payment Paystack confirmed, and opens or extends the plan. Whose it is comes from our own checkout, never from the message.
create function public.fitx_pay_settle(p_ref text, p_live boolean, p_cents bigint, p_currency text, p_customer text, p_plan_code text default null, p_method text default 'card') returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare sale fitx.pay_checkouts; first boolean; price fitx.pay_plans; fresh boolean; place text;
begin
  perform pg_advisory_xact_lock(hashtextextended('pay:' || p_ref, 7));
  select * into sale from fitx.pay_checkouts where ref = p_ref and live = p_live; first := found;
  if not first then
    -- A renewal has a new reference, so it is matched by the customer who first paid and the plan it is for.
    select * into price from fitx.pay_plans where code = p_plan_code and live = p_live; if not found then return '{"result":"unknown"}'; end if;
    select * into sale from fitx.pay_checkouts where customer = p_customer and live = p_live and paid_at is not null order by paid_at desc limit 1; if not found then return '{"result":"unknown"}'; end if;
    sale.plan := price.plan; sale.months := price.months; sale.cents := price.cents;
  end if;
  if p_currency is distinct from 'ZAR' or p_cents < sale.cents then return jsonb_build_object('result', 'short', 'uid', sale.uid); end if;
  if first then update fitx.pay_checkouts set customer = p_customer, paid_at = coalesce(paid_at, now()) where ref = p_ref; end if;
  fresh := public.fitx_money_event(case when p_live then 'paystack' else 'paystack-test' end, p_ref, 'payment', 'paid', p_cents, sale.uid, sale.plan, sale.months, p_method);
  if sale.uid is null or fitx.has('users/' || sale.uid) is not true then return '{"result":"gone"}'; end if;
  -- Three spare days, given once, so a renewal that takes a while or needs a second try doesn't lock anyone out.
  if first and fresh then
    place := 'memberAccess/' || sale.uid;
    update fitx.docs set data = data || jsonb_build_object('expiresAt', fitx.ts(to_timestamp(fitx.micros(data->'expiresAt') / 1000000.0) + interval '3 days')), version = nextval('fitx.version_seq'), updated_at = now() where path = place;
  end if;
  return jsonb_build_object('result', case when fresh then 'paid' else 'again' end, 'uid', sale.uid, 'plan', sale.plan, 'months', sale.months);
end $$;

create function public.fitx_pay_sub(p_live boolean, p_code text, p_token text, p_customer text, p_plan_code text, p_status text, p_next timestamptz, p_card text, p_started timestamptz) returns text language plpgsql volatile security definer set search_path = '' as $$
declare owner text; price fitx.pay_plans;
begin
  select * into price from fitx.pay_plans where code = p_plan_code and live = p_live; if not found then return null; end if;
  select uid into owner from fitx.pay_checkouts where customer = p_customer and live = p_live and paid_at is not null and uid is not null order by paid_at desc limit 1; if owner is null then return null; end if;
  insert into fitx.pay_subs values (p_code, p_live, owner, p_customer, p_token, price.plan, price.months, price.cents, p_status, p_next, coalesce(p_card, ''), coalesce(p_started, now()), now())
    on conflict (code) do update set token = excluded.token, status = excluded.status, next_at = coalesce(excluded.next_at, fitx.pay_subs.next_at), card = case when excluded.card = '' then fitx.pay_subs.card else excluded.card end, updated_at = now();
  return owner;
end $$;
-- Subscriptions that are still charging this member. With p_replaced, all but the one they started last.
create function public.fitx_pay_subs(p_uid text, p_live boolean, p_replaced boolean default false) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', code, 'token', token) order by place), '[]') from (select code, token, row_number() over (order by started_at desc, code) as place from fitx.pay_subs where uid = p_uid and live = p_live and status in ('active', 'attention')) s where not p_replaced or place > 1 $$;
-- Money sent back from Paystack. The plan is left alone, because only a person can decide that.
create function public.fitx_pay_refund(p_ref text, p_refund text, p_live boolean, p_cents bigint) returns void language plpgsql volatile security definer set search_path = '' as $$
declare company text := case when p_live then 'paystack' else 'paystack-test' end; sale fitx.money;
begin
  select * into sale from fitx.money where provider = company and ref = p_ref and kind = 'payment';
  if found then perform public.fitx_money_event(company, 'refund-' || p_refund, 'refund', 'paid', least(p_cents, sale.cents), sale.uid, null, null, sale.method); end if;
end $$;

do $$ declare f text; begin
  foreach f in array array['fitx_pay_mine()', 'fitx_pay_who()', 'fitx_pay_start(text,int)', 'fitx_pay_admin()', 'fitx_pay_testers(text[])'] loop
    execute 'revoke all on function public.' || f || ' from public'; execute 'grant execute on function public.' || f || ' to anon, authenticated'; end loop;
  foreach f in array array['fitx_pay_key()', 'fitx_pay_heard()', 'fitx_pay_plan(boolean,text,int,bigint,text)', 'fitx_pay_checkout(text,boolean,text,text,int,bigint)', 'fitx_pay_settle(text,boolean,bigint,text,text,text,text)',
    'fitx_pay_sub(boolean,text,text,text,text,text,timestamptz,text,timestamptz)', 'fitx_pay_subs(text,boolean,boolean)', 'fitx_pay_refund(text,text,boolean,bigint)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated'; execute 'grant execute on function public.' || f || ' to service_role'; end loop;
end $$;
revoke all on function fitx.pay_secret(), fitx.pay_live(), fitx.pay_open(text) from public, anon, authenticated;

-- When an account is deleted the link to the person goes. The customer code stays, so a stray charge can still be recognised and stopped.
create function fitx.erase_pay() returns trigger language plpgsql security definer set search_path = '' as $$
begin update fitx.pay_checkouts set uid = null where uid = new.uid; delete from fitx.pay_subs where uid = new.uid; return new; end $$;
revoke all on function fitx.erase_pay() from public, anon, authenticated;
create trigger erase_pay after insert or update on fitx.erased for each row execute function fitx.erase_pay();

-- The money book leaves out test payments as soon as a live key is in place.
create function fitx.money_counts(p_provider text) returns boolean language sql stable security definer set search_path = '' as $$ select p_provider <> 'paystack-test' or fitx.pay_live() is not true $$;
revoke all on function fitx.money_counts(text) from public, anon, authenticated;
create or replace function public.fitx_money_list(p_kind text default null, p_from date default null, p_to date default null, p_skip int default 0, p_limit int default 50) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if fitx.full_admin() is not true then raise exception 'permission denied' using errcode = 'FX403'; end if;
  return coalesce((select jsonb_agg(row order by day desc, created_at desc, id) from (select fitx.money_row(m) as row, m.day, m.created_at, m.id from fitx.money m
    where fitx.money_counts(m.provider) and (p_kind is null or m.kind = p_kind) and (p_from is null or m.day >= p_from) and (p_to is null or m.day <= p_to) order by m.day desc, m.created_at desc, m.id
    offset greatest(coalesce(p_skip, 0), 0) limit least(greatest(coalesce(p_limit, 50), 1), 2000)) page), '[]');
end $$;
create or replace function public.fitx_money_summary(p_today date default current_date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare first_month date := date_trunc('month', p_today)::date - interval '11 months';
begin
  if fitx.full_admin() is not true then raise exception 'permission denied' using errcode = 'FX403'; end if;
  return jsonb_build_object(
    'months', (select jsonb_agg(jsonb_build_object('month', to_char(step, 'YYYY-MM'), 'in', coalesce(t.paid, 0), 'back', coalesce(t.back, 0), 'out', coalesce(t.cost, 0)) order by step)
      from generate_series(first_month, date_trunc('month', p_today), interval '1 month') step
      left join (select date_trunc('month', day) as month, sum(cents) filter (where kind = 'payment') as paid, sum(cents) filter (where kind = 'refund') as back, sum(cents) filter (where kind = 'cost') as cost
        from fitx.money where fitx.money_counts(provider) and status = 'paid' and day >= first_month group by 1) t on t.month = step),
    'paying', coalesce((select jsonb_agg(jsonb_build_object('uid', uid, 'plan', plan, 'monthly', round(cents::numeric / months), 'until', (day + make_interval(months => months))::date)) from (
      select distinct on (uid) uid, plan, cents, months, day from fitx.money
      where fitx.money_counts(provider) and kind = 'payment' and status = 'paid' and plan is not null and uid is not null and day + make_interval(months => months) > p_today order by uid, day + make_interval(months => months) desc, created_at desc) cover), '[]'),
    'waiting', (select count(*) from fitx.money where fitx.money_counts(provider) and status = 'pending'), 'failed', (select count(*) from fitx.money where fitx.money_counts(provider) and status = 'failed' and day > p_today - 30));
end $$;
