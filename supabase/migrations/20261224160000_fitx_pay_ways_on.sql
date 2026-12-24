-- Every way to pay is on until the administrator turns one off.
create or replace function fitx.pay_ways() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((select case when value = '' then '[]' else to_jsonb(string_to_array(value, ',')) end from fitx.config where key = 'pay_ways'), '["apple_pay", "google_pay", "capitec_pay", "eft", "qr"]') $$;
