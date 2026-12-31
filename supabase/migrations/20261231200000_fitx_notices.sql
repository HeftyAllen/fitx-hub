-- What goes under the bell. Nothing is stored: each time, it's put together from what really happened, so it can't go stale or be missed.
-- What someone has read or cleared is kept in their own users/<uid>/inbox/state document.
create function fitx.at(v jsonb) returns timestamptz language sql immutable set search_path = '' as $$ select to_timestamp(fitx.micros(v) / 1000000.0) $$;
create function public.fitx_notices(p_today date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me text := fitx.uid(); own text := 'users/' || fitx.uid(); today date := case when abs(p_today - current_date) <= 1 then p_today else current_date end; dawn timestamptz; monday date; answer jsonb;
begin
  if fitx.active_owner(me) is not true then raise exception 'permission denied' using errcode = 'FX403'; end if;
  dawn := (today + time '06:00') at time zone 'Africa/Johannesburg'; monday := today - (extract(isodow from today)::int - 1);
  select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'what', n.what, 'at', n.at) || jsonb_strip_nulls(n.more) order by n.at desc), '[]') into answer from (select * from (
    select 'ann_' || a.id as id, 'announcement' as what, fitx.at(a.data->'createdAt') as at, jsonb_build_object('title', left(a.data->>'title', 160), 'text', left(a.data->>'body', 600), 'label', left(a.data->>'ctaLabel', 60), 'url', left(a.data->>'ctaUrl', 500), 'tone', a.data->>'severity') as more
      from fitx.docs a where a.parent = 'announcements' and (fitx.full_admin() or coalesce(a.data->>'audience', '') <> 'admins')
    -- Cheers on one post are one line. A new cheer makes it news again.
    union all select 'cheer_' || c.post || '_' || count(*), 'cheer', max(c.created_at), jsonb_build_object('post', c.post, 'count', count(*), 'by', (array_agg(fitx.card(p) order by c.created_at desc))[1], 'kind', min(o.kind))
      from fitx.cheers c join fitx.posts o on o.id = c.post join fitx.people p on p.uid = c.uid where o.uid = me and c.uid <> me and o.hidden_at is null and fitx.feed_open() and fitx.person_visible(c.uid) group by c.post
    union all select 'comment_' || c.id, 'comment', c.created_at, jsonb_build_object('post', c.post, 'by', fitx.card(p), 'text', left(c.body, 160))
      from fitx.comments c join fitx.posts o on o.id = c.post join fitx.people p on p.uid = c.uid where o.uid = me and c.uid <> me and c.hidden_at is null and o.hidden_at is null and fitx.feed_open() and fitx.person_visible(c.uid)
    union all select 'follow_' || f.uid, 'follow', f.created_at, jsonb_build_object('by', fitx.card(p)) from fitx.follows f join fitx.people p on p.uid = f.uid where f.person = me and fitx.feed_open() and fitx.person_visible(f.uid)
    union all select 'nudge_' || n.uid || '_' || extract(epoch from max(n.created_at))::bigint, 'nudge', max(n.created_at), jsonb_build_object('by', (array_agg(fitx.card(p)))[1])
      from fitx.nudges n join fitx.people p on p.uid = n.uid where n.person = me and fitx.feed_open() and fitx.person_visible(n.uid) group by n.uid, date_trunc('day', n.created_at)
    -- Support answered last, so it's their turn.
    union all select 'support_' || t.id || '_' || m.id, 'support', fitx.at(m.data->'createdAt'), jsonb_build_object('title', left(t.data->>'subject', 120), 'text', left(m.data->>'body', 200))
      from fitx.docs t cross join lateral (select id, data from fitx.docs where parent = t.path || '/messages' order by fitx.micros(data->'createdAt') desc limit 1) m where t.parent = 'supportTickets' and t.data->>'userId' = me and m.data->>'authorId' <> me
    union all select 'coach_' || g.id, 'coach', fitx.at(g.data->'createdAt'), jsonb_build_object('title', left(g.data->>'title', 120), 'kind', g.data->>'kind', 'name', left(a.data->>'coachName', 60))
      from fitx.docs a join fitx.docs g on g.parent = a.path || '/programmes' where a.parent = 'coachAssignments' and a.data->>'memberId' = me and a.data->>'status' = 'active' and g.data->>'status' = 'published'
    union all (select 'plan_' || today || '_' || w.id, 'plan', least(now(), dawn), jsonb_build_object('title', left(w.data->>'name', 120), 'count', case when jsonb_typeof(w.data->'exercises') = 'array' then jsonb_array_length(w.data->'exercises') end)
      from fitx.docs w where w.parent = own || '/workoutPlans' and fitx.feature('training') and (w.data->'days' ? trim(to_char(today, 'Dy')) or exists (select 1 from fitx.docs e where e.parent = own || '/calendarEntries' and e.data->>'date' = today::text and e.data->>'planId' = w.id and coalesce(e.data->>'completed', 'false') <> 'true'))
        and not exists (select 1 from fitx.docs l where l.parent = own || '/workoutLogs' and (fitx.at(l.data->'date') at time zone 'Africa/Johannesburg')::date = today) order by w.id limit 1)
    union all select 'record_' || r.id || '_' || coalesce(r.data->>'value', ''), 'record', fitx.at(r.data->'date'), jsonb_build_object('title', left(r.data->>'exerciseName', 120), 'value', r.data->'value', 'unit', left(r.data->>'unit', 12)) from fitx.docs r where r.parent = own || '/personalRecords' and fitx.feature('records')
    union all select 'week_' || monday, 'week', (monday + time '06:00') at time zone 'Africa/Johannesburg', jsonb_build_object('count', count(*), 'minutes', round(coalesce(sum(case when jsonb_typeof(l.data->'duration') = 'number' then (l.data->>'duration')::numeric end), 0) / 60), 'metres', round(coalesce(sum(case when jsonb_typeof(l.data->'run'->'distance') = 'number' then (l.data->'run'->>'distance')::numeric end), 0)))
      from fitx.docs l where l.parent = own || '/workoutLogs' and (fitx.at(l.data->'date') at time zone 'Africa/Johannesburg')::date between monday - 7 and monday - 1 having count(*) > 0
    union all select case when t.ends > now() then 'trial_soon' else 'trial_over' end, case when t.ends > now() then 'trial_soon' else 'trial_over' end, case when t.ends > now() then t.ends - interval '3 days' else t.ends end, jsonb_build_object('ends', t.ends)
      from (select fitx.at(data->'trialStartedAt') + interval '14 days' as ends from fitx.docs where path = 'memberAccess/' || me and data->>'plan' = 'free' and fitx.is_ts(data->'trialStartedAt')) t
      where t.ends < now() + interval '3 days' and exists (select 1 from jsonb_each(fitx.get('siteSettings/access')->'features') f where f.value->>'mode' = 'premium')
    union all select 'pay_' || s.code || '_' || coalesce(extract(epoch from s.next_at)::bigint::text, ''), 'pay', now(), '{}'::jsonb from fitx.pay_subs s where s.uid = me and s.status = 'attention' and s.live is not distinct from fitx.pay_live()
  ) every where every.at is not null and every.at <= now() and every.at > now() - (case when every.what in ('announcement', 'support', 'coach') then interval '60 days' when every.what in ('record', 'week') then interval '7 days' else interval '30 days' end)
  order by every.at desc limit 60) n;
  return answer;
end $$;
revoke all on function fitx.at(jsonb) from public, anon, authenticated;
revoke all on function public.fitx_notices(date) from public; grant execute on function public.fitx_notices(date) to anon, authenticated;
