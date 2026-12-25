-- ---------------------------------------------------------------- choosing the day a plan renews
-- Paystack can't move a subscription, so the days up to the new date are paid for now, and a new subscription takes over from that date.
-- The row says what was bought, so it finishes properly even when the answer only arrives later.
alter table fitx.pay_checkouts add column extra_days int check (extra_days between 1 and 62), add column moves_to timestamptz, add column moves_from text, add column moving_at timestamptz, add column moved_at timestamptz,
  add check ((extra_days is null) = (moves_to is null) and (moves_to is null) = (moves_from is null));

create function public.fitx_pay_day() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me text := fitx.uid(); sub fitx.pay_subs; joined timestamptz;
begin
  if me is null then return '{"status":"signed-out"}'; end if;
  if not fitx.pay_open(me) then return '{"status":"closed"}'; end if;
  select * into sub from fitx.pay_subs where uid = me and live = fitx.pay_live() and status = 'active' order by started_at desc limit 1; if not found then return '{"status":"none"}'; end if;
  -- One change at a time, or the same days could be paid for twice.
  if exists (select 1 from fitx.pay_checkouts where uid = me and live = fitx.pay_live() and moves_to is not null and moved_at is null and created_at > now() - case when paid_at is null then interval '2 minutes' else interval '1 day' end) then return '{"status":"moving"}'; end if;
  if (select count(*) from fitx.pay_checkouts where uid = me and created_at > now() - interval '1 hour') >= 10 then return '{"status":"limit"}'; end if;
  select paid_at into joined from fitx.pay_checkouts where uid = me and live = sub.live and plan = sub.plan and months = sub.months and paid_at is not null and moves_to is null and not once order by paid_at desc limit 1;
  return jsonb_build_object('status', 'ok', 'uid', me, 'code', sub.code, 'plan', sub.plan, 'months', sub.months, 'cents', sub.cents, 'joined', extract(day from coalesce(joined, sub.started_at) at time zone 'Africa/Johannesburg')::int);
end $$;
create function public.fitx_pay_move(p_ref text, p_live boolean, p_uid text, p_plan text, p_months int, p_cents bigint, p_days int, p_to timestamptz, p_from text) returns void language sql volatile security definer set search_path = '' as $$
  insert into fitx.pay_checkouts (ref, live, uid, plan, months, cents, extra_days, moves_to, moves_from) values (p_ref, p_live, p_uid, p_plan, p_months, p_cents, p_days, p_to, p_from) $$;
create function public.fitx_pay_move_failed(p_ref text) returns void language sql volatile security definer set search_path = '' as $$ delete from fitx.pay_checkouts where ref = p_ref and moves_to is not null and paid_at is null $$;
-- Hands the move to one caller at a time. If that one stops halfway, the next may try again.
create function public.fitx_pay_moving(p_ref text, p_live boolean) returns jsonb language sql volatile security definer set search_path = '' as $$
  update fitx.pay_checkouts set moving_at = clock_timestamp() where ref = p_ref and live = p_live and moves_to is not null and paid_at is not null and moved_at is null and (moving_at is null or moving_at < clock_timestamp() - interval '45 seconds')
    returning jsonb_build_object('uid', uid, 'from', moves_from, 'to', to_char(moves_to at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')) $$;
create function public.fitx_pay_moved(p_ref text) returns void language sql volatile security definer set search_path = '' as $$ update fitx.pay_checkouts set moved_at = now() where ref = p_ref and moves_to is not null $$;

create or replace function public.fitx_pay_settle(p_ref text, p_live boolean, p_cents bigint, p_currency text, p_customer text, p_plan_code text default null, p_method text default 'card') returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare sale fitx.pay_checkouts; first boolean; price fitx.pay_plans; fresh boolean; place text; spare interval; company text := case when p_live then 'paystack' else 'paystack-test' end;
begin
  perform pg_advisory_xact_lock(hashtextextended('pay:' || p_ref, 7));
  select * into sale from fitx.pay_checkouts where ref = p_ref and live = p_live; first := found;
  if not first then
    -- A renewal has a new reference, so it is matched by the customer who first paid and the plan it is for.
    select * into price from fitx.pay_plans where code = p_plan_code and live = p_live; if not found then return '{"result":"unknown"}'; end if;
    select * into sale from fitx.pay_checkouts where customer = p_customer and live = p_live and paid_at is not null order by paid_at desc limit 1; if not found then return '{"result":"unknown"}'; end if;
    sale.once := false; sale.plan := price.plan; sale.months := price.months; sale.cents := price.cents; sale.extra_days := null; sale.moves_to := null;
  end if;
  if p_currency is distinct from 'ZAR' or p_cents < sale.cents then return jsonb_build_object('result', 'short', 'uid', sale.uid); end if;
  if first then update fitx.pay_checkouts set customer = p_customer, paid_at = coalesce(paid_at, now()) where ref = p_ref; end if;
  -- Extra days aren't whole months, so the book gets the amount and a note, and the days are added below.
  fresh := public.fitx_money_event(company, p_ref, 'payment', 'paid', p_cents, sale.uid, case when sale.extra_days is null then sale.plan end, case when sale.extra_days is null then sale.months end, p_method);
  if sale.uid is null or fitx.has('users/' || sale.uid) is not true then return '{"result":"gone"}'; end if;
  if sale.extra_days is not null and fresh then
    update fitx.money set note = sale.extra_days || case when sale.extra_days = 1 then ' extra day' else ' extra days' end || ', to renew on the ' || extract(day from sale.moves_to at time zone 'Africa/Johannesburg') where provider = company and ref = p_ref;
  end if;
  -- Three spare days, given once, so a renewal that takes a while or needs a second try doesn't lock anyone out. Paying once has no renewal to wait for.
  spare := case when sale.extra_days is not null then make_interval(days => sale.extra_days) when first and not sale.once then interval '3 days' end;
  if fresh and spare is not null then
    place := 'memberAccess/' || sale.uid;
    perform pg_advisory_xact_lock(hashtextextended('access:' || sale.uid, 7));
    update fitx.docs set data = data || jsonb_build_object('expiresAt', fitx.ts(to_timestamp(fitx.micros(data->'expiresAt') / 1000000.0) + spare)), version = nextval('fitx.version_seq'), updated_at = now() where path = place and data->>'plan' = sale.plan and fitx.is_ts(data->'expiresAt');
  end if;
  return jsonb_build_object('result', case when fresh then 'paid' else 'again' end, 'uid', sale.uid, 'plan', sale.plan, 'months', sale.months, 'once', sale.once, 'moves', sale.moves_to is not null);
end $$;

revoke all on function public.fitx_pay_day() from public; grant execute on function public.fitx_pay_day() to anon, authenticated;
do $$ declare f text; begin
  foreach f in array array['fitx_pay_move(text,boolean,text,text,int,bigint,int,timestamptz,text)', 'fitx_pay_move_failed(text)', 'fitx_pay_moving(text,boolean)', 'fitx_pay_moved(text)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated'; execute 'grant execute on function public.' || f || ' to service_role'; end loop;
end $$;
