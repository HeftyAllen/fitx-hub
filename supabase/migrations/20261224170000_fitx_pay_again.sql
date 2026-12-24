-- When a renewal fails, Paystack only tries again a whole month later. Paying again now has to be possible, and it replaces the old subscription.
create or replace function public.fitx_pay_start(p_plan text, p_months int) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me text := fitx.uid(); mail text := nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'email';
begin
  if me is null then return '{"status":"signed-out"}'; end if;
  if p_plan is null or p_plan not in ('plus', 'pro') or p_months is null or p_months not in (1, 12) then return '{"status":"invalid"}'; end if;
  if not fitx.pay_open(me) or coalesce(mail, '') = '' then return '{"status":"closed"}'; end if;
  if exists (select 1 from fitx.pay_subs where uid = me and live = fitx.pay_live() and plan = p_plan and months = p_months and status = 'active') then return '{"status":"already"}'; end if;
  if (select count(*) from fitx.pay_checkouts where uid = me and created_at > now() - interval '1 hour') >= 10 then return '{"status":"limit"}'; end if;
  return jsonb_build_object('status', 'ok', 'uid', me, 'email', mail, 'live', fitx.pay_live(), 'ways', fitx.pay_ways(), 'membership', coalesce(fitx.get('siteSettings/access')->'membership', '{}'));
end $$;
