-- ---------------------------------------------------------------- more ways to pay
-- Card, Apple Pay and Google Pay can renew by themselves. Capitec Pay, instant EFT and Scan to Pay can only pay once, so a member can choose to pay once.
-- Which ways are on is kept here, because each one has to be switched on in Paystack first. Card is always on.
alter table fitx.pay_checkouts add column once boolean not null default false;
create function fitx.pay_ways() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((select to_jsonb(string_to_array(nullif(value, ''), ',')) from fitx.config where key = 'pay_ways'), '[]') $$;
revoke all on function fitx.pay_ways() from public, anon, authenticated;
create function public.fitx_pay_ways(p_ways text[]) returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if fitx.full_admin() is not true then raise exception 'permission denied' using errcode = 'FX403'; end if;
  if p_ways is null or not p_ways <@ array['apple_pay', 'google_pay', 'capitec_pay', 'eft', 'qr'] then raise exception 'That way to pay isn''t known.' using errcode = 'FX400'; end if;
  insert into fitx.config values ('pay_ways', array_to_string(array(select distinct unnest(p_ways) order by 1), ',')) on conflict (key) do update set value = excluded.value;
end $$;
revoke all on function public.fitx_pay_ways(text[]) from public; grant execute on function public.fitx_pay_ways(text[]) to anon, authenticated;

create or replace function public.fitx_pay_mine() returns jsonb language sql stable security definer set search_path = '' as $$
  select case when fitx.uid() is null then null else jsonb_build_object('open', fitx.pay_open(fitx.uid()), 'test', fitx.pay_live() is false, 'ways', fitx.pay_ways(),
    'sub', (select jsonb_build_object('plan', plan, 'months', months, 'cents', cents, 'status', status, 'next', next_at, 'card', card) from fitx.pay_subs
      where uid = fitx.uid() and live = fitx.pay_live() and status in ('active', 'attention', 'non-renewing') and (status <> 'non-renewing' or next_at > now()) order by status = 'non-renewing', started_at desc limit 1)) end $$;
create or replace function public.fitx_pay_start(p_plan text, p_months int) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me text := fitx.uid(); mail text := nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'email';
begin
  if me is null then return '{"status":"signed-out"}'; end if;
  if p_plan is null or p_plan not in ('plus', 'pro') or p_months is null or p_months not in (1, 12) then return '{"status":"invalid"}'; end if;
  if not fitx.pay_open(me) or coalesce(mail, '') = '' then return '{"status":"closed"}'; end if;
  if exists (select 1 from fitx.pay_subs where uid = me and live = fitx.pay_live() and plan = p_plan and months = p_months and status in ('active', 'attention')) then return '{"status":"already"}'; end if;
  if (select count(*) from fitx.pay_checkouts where uid = me and created_at > now() - interval '1 hour') >= 10 then return '{"status":"limit"}'; end if;
  return jsonb_build_object('status', 'ok', 'uid', me, 'email', mail, 'live', fitx.pay_live(), 'ways', fitx.pay_ways(), 'membership', coalesce(fitx.get('siteSettings/access')->'membership', '{}'));
end $$;
create or replace function public.fitx_pay_admin() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if fitx.full_admin() is not true then raise exception 'permission denied' using errcode = 'FX403'; end if;
  return jsonb_build_object('key', case when fitx.pay_live() then 'live' when fitx.pay_live() = false then 'test' when fitx.pay_secret() is not null then 'wrong' else 'none' end,
    'heard', (select value from fitx.config where key = 'pay_heard'), 'testers', coalesce((select to_jsonb(string_to_array(nullif(value, ''), ',')) from fitx.config where key = 'pay_testers'), '[]'),
    'ways', fitx.pay_ways(), 'subs', coalesce((select jsonb_agg(jsonb_build_object('uid', uid, 'plan', plan, 'months', months, 'cents', cents, 'status', status, 'next', next_at, 'card', card) order by started_at desc) from fitx.pay_subs where live = fitx.pay_live() and status in ('active', 'attention')), '[]'));
end $$;

drop function public.fitx_pay_checkout(text, boolean, text, text, int, bigint);
create function public.fitx_pay_checkout(p_ref text, p_live boolean, p_uid text, p_plan text, p_months int, p_cents bigint, p_once boolean default false) returns void language sql volatile security definer set search_path = '' as $$
  insert into fitx.pay_checkouts (ref, live, uid, plan, months, cents, once) values (p_ref, p_live, p_uid, p_plan, p_months, p_cents, p_once) $$;
create or replace function public.fitx_pay_settle(p_ref text, p_live boolean, p_cents bigint, p_currency text, p_customer text, p_plan_code text default null, p_method text default 'card') returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare sale fitx.pay_checkouts; first boolean; price fitx.pay_plans; fresh boolean; place text;
begin
  perform pg_advisory_xact_lock(hashtextextended('pay:' || p_ref, 7));
  select * into sale from fitx.pay_checkouts where ref = p_ref and live = p_live; first := found;
  if not first then
    -- A renewal has a new reference, so it is matched by the customer who first paid and the plan it is for.
    select * into price from fitx.pay_plans where code = p_plan_code and live = p_live; if not found then return '{"result":"unknown"}'; end if;
    select * into sale from fitx.pay_checkouts where customer = p_customer and live = p_live and paid_at is not null order by paid_at desc limit 1; if not found then return '{"result":"unknown"}'; end if;
    sale.once := false; sale.plan := price.plan; sale.months := price.months; sale.cents := price.cents;
  end if;
  if p_currency is distinct from 'ZAR' or p_cents < sale.cents then return jsonb_build_object('result', 'short', 'uid', sale.uid); end if;
  if first then update fitx.pay_checkouts set customer = p_customer, paid_at = coalesce(paid_at, now()) where ref = p_ref; end if;
  fresh := public.fitx_money_event(case when p_live then 'paystack' else 'paystack-test' end, p_ref, 'payment', 'paid', p_cents, sale.uid, sale.plan, sale.months, p_method);
  if sale.uid is null or fitx.has('users/' || sale.uid) is not true then return '{"result":"gone"}'; end if;
  -- Three spare days, given once, so a renewal that takes a while or needs a second try doesn't lock anyone out. Paying once has no renewal to wait for.
  if first and fresh and not sale.once then
    place := 'memberAccess/' || sale.uid;
    update fitx.docs set data = data || jsonb_build_object('expiresAt', fitx.ts(to_timestamp(fitx.micros(data->'expiresAt') / 1000000.0) + interval '3 days')), version = nextval('fitx.version_seq'), updated_at = now() where path = place;
  end if;
  return jsonb_build_object('result', case when fresh then 'paid' else 'again' end, 'uid', sale.uid, 'plan', sale.plan, 'months', sale.months, 'once', sale.once);
end $$;
-- Someone who pays once stops the renewals they had before it. One they start afterwards is left alone, however late the message arrives.
create function public.fitx_pay_older(p_ref text, p_live boolean) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', s.code, 'token', s.token)), '[]') from fitx.pay_checkouts c join fitx.pay_subs s on s.uid = c.uid and s.live = c.live and s.started_at < c.created_at
    where c.ref = p_ref and c.live = p_live and c.once and c.paid_at is not null and s.status in ('active', 'attention') $$;
revoke all on function public.fitx_pay_checkout(text, boolean, text, text, int, bigint, boolean), public.fitx_pay_older(text, boolean) from public, anon, authenticated;
grant execute on function public.fitx_pay_checkout(text, boolean, text, text, int, bigint, boolean), public.fitx_pay_older(text, boolean) to service_role;
