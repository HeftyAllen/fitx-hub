-- ---------------------------------------------------------------- runs, walks and rides
-- Someone's own runs are ordinary private records (users/…/runs and users/…/runTracks), so they need nothing new here except
-- a feature that can be switched off. What is new is sharing one, and a board of who went furthest on foot this week.
-- Being on that board is off until a member turns it on, and it only ever shows a distance.
alter table fitx.people add column runs boolean not null default false;

create or replace function fitx.collection_enabled(c text) returns boolean language sql stable set search_path = '' as $$
  select case
    when c in ('workoutLogs', 'workoutPlans') then fitx.feature('training')
    when c in ('runs', 'runTracks', 'runSettings') then fitx.feature('running')
    when c in ('foodLogs', 'nutritionLogs') then fitx.feature('nutrition')
    when c in ('mealPlan', 'mealPlans', 'mealPlanEntries') then fitx.feature('mealPlanner')
    when c = 'groceryList' then fitx.feature('grocery')
    when c in ('weightLogs', 'measurements', 'progressPhotos') then fitx.feature('progress')
    when c = 'personalRecords' then fitx.feature('records')
    when c = 'joinedChallenges' then fitx.feature('records') or fitx.feature('rewards')
    when c = 'calendarEntries' then fitx.feature('calendar')
    when c = 'libraryOptIns' then fitx.feature('library')
    else true end
$$;
-- "running" joins the features an admin can give one member. The rest of the rule stays word for word what it was.
do $$ declare rule text := pg_get_functiondef('fitx.can_write(text, text[], jsonb, jsonb)'::regprocedure);
begin
  if position('"library","community"]' in rule) = 0 then raise exception 'the membership rule has changed; add running to it by hand'; end if;
  execute replace(rule, '"library","community"]', '"library","community","running"]');
end $$;

create or replace function public.fitx_social_me() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me text := fitx.uid(); p fitx.people;
begin
  if not fitx.feed_open() then return '{"open":false}'; end if;
  select * into p from fitx.people where uid = me;
  if not found then return '{"open":true,"joined":false,"routes":true}'; end if;
  return fitx.card(p) || jsonb_build_object('open', true, 'joined', true, 'routes', true, 'bio', p.bio, 'weekly', p.weekly, 'live', p.live, 'runs', p.runs, 'unseen',
    (select count(*) from fitx.cheers c join fitx.posts o on o.id = c.post where o.uid = me and c.uid <> me and c.created_at > p.seen_at)
    + (select count(*) from fitx.comments c join fitx.posts o on o.id = c.post where o.uid = me and c.uid <> me and c.created_at > p.seen_at and c.hidden_at is null)
    + (select count(*) from fitx.follows where person = me and created_at > p.seen_at) + (select count(*) from fitx.nudges where person = me and created_at > p.seen_at));
end $$;
-- p_runs is left alone when it isn't sent, so an app from before this change can't switch it off by saving a profile.
drop function public.fitx_social_join(text, text, text, boolean, boolean);
create function public.fitx_social_join(p_name text, p_bio text default '', p_photo text default '', p_weekly boolean default false, p_live boolean default false, p_runs boolean default null) returns void language plpgsql volatile security definer set search_path = '' as $$
declare me text := fitx.uid(); clean text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  if not fitx.feed_open() then raise exception 'permission denied' using errcode = 'FX403'; end if;
  if length(clean) not between 2 and 40 or length(coalesce(p_bio, '')) > 160 then raise exception 'Use a name of 2 to 40 letters and a bio of up to 160.' using errcode = 'FX400'; end if;
  if coalesce(p_photo, '') <> '' and not fitx.own_photo(p_photo) and p_photo !~ '^https://lh[0-9]\.googleusercontent\.com/' then raise exception 'That photo can not be used here.' using errcode = 'FX400'; end if;
  insert into fitx.people (uid, name, bio, photo, weekly, live, runs) values (me, clean, btrim(coalesce(p_bio, '')), coalesce(p_photo, ''), coalesce(p_weekly, false), coalesce(p_live, false), coalesce(p_runs, false))
    on conflict (uid) do update set name = excluded.name, bio = excluded.bio, photo = excluded.photo, weekly = excluded.weekly, live = excluded.live, runs = coalesce(p_runs, fitx.people.runs);
  if p_live is not true then delete from fitx.training where uid = me; end if;
end $$;

create or replace function public.fitx_social_post(p_id uuid, p_kind text, p_body text, p_photos text[] default '{}', p_details jsonb default '{}') returns void language plpgsql volatile security definer set search_path = '' as $$
declare me text := fitx.need_person(); words text := btrim(coalesce(p_body, '')); photo text; k text; v jsonb; ok boolean;
begin
  -- Pressing Share twice, or a retry after a lost connection, posts once.
  if exists (select 1 from fitx.posts where id = p_id and uid = me) then return; end if;
  if p_kind not in ('post', 'workout', 'record', 'meal', 'run') or length(words) > 1000 or coalesce(array_length(p_photos, 1), 0) > 4 or (words = '' and coalesce(array_length(p_photos, 1), 0) = 0 and p_kind = 'post')
    then raise exception 'Write something or add up to 4 photos.' using errcode = 'FX400'; end if;
  foreach photo in array coalesce(p_photos, '{}') loop if not fitx.own_photo(photo) then raise exception 'That photo can not be used here.' using errcode = 'FX400'; end if; end loop;
  if jsonb_typeof(p_details) <> 'object' or (p_kind = 'post' and p_details <> '{}')
    or not fitx.only_keys(p_details, case when p_kind = 'run' then '{title,sport,distanceM,seconds,climbM,route,place}'::text[] else '{title,minutes,sets,exercises,volumeKg,weightKg,reps,calories,protein,ready}'::text[] end)
    or (p_kind = 'run' and not p_details ?& '{sport,distanceM,seconds}') then raise exception 'Those details can not be shared.' using errcode = 'FX400'; end if;
  for k, v in select * from jsonb_each(p_details) loop
    ok := case k when 'title' then fitx.is_text(v, 1, 120)
      -- "ready" names one of the app's own workouts, so others can do the same one.
      when 'ready' then jsonb_typeof(v) = 'string' and v #>> '{}' ~ '^ready-[a-z]{2,20}-(easy|medium|hard)$'
      when 'sport' then jsonb_typeof(v) = 'string' and v #>> '{}' in ('run', 'walk', 'hike', 'ride', 'treadmill')
      -- A drawing of the way, packed as text. Only the letters that packing can make, and only as long as a light sketch.
      when 'route' then fitx.is_text(v, 4, 1600) and v #>> '{}' ~ '^[?-~]+$'
      when 'place' then v = 'true'::jsonb and p_details ? 'route'
      else jsonb_typeof(v) = 'number' and (v::text)::numeric between 0 and 1000000 end;
    if ok is not true then raise exception 'Those details can not be shared.' using errcode = 'FX400'; end if;
  end loop;
  if (select count(*) from fitx.posts where uid = me and created_at > now() - interval '1 day') >= 20 then raise exception 'That is a lot of posts for one day. Try again tomorrow.' using errcode = 'FX400'; end if;
  insert into fitx.posts (id, uid, kind, body, photos, details) values (p_id, me, p_kind, words, coalesce(p_photos, '{}'), p_details);
end $$;

-- One run as metres on foot, or nothing when it can't be true: a bike, a slip of the finger, or faster than anyone runs.
create function fitx.foot_metres(d jsonb) returns numeric language sql immutable set search_path = '' as $$
  select case when d->>'sport' in ('run', 'walk', 'hike', 'treadmill') and jsonb_typeof(d->'distance') = 'number' and jsonb_typeof(d->'seconds') = 'number'
    and (d->>'distance')::numeric between 1 and 200000 and (d->>'seconds')::numeric > 0 and (d->>'distance')::numeric / (d->>'seconds')::numeric <= 7.5 then (d->>'distance')::numeric end $$;
-- Who went furthest on foot since Monday, and how far everyone on the board went together.
create function public.fitx_social_runs() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me text := fitx.need_person();
begin
  return (with far as (select p, sum(fitx.foot_metres(d.data)) metres, count(*) runs from fitx.people p join fitx.docs d on d.parent = 'users/' || p.uid || '/runs'
      where p.runs and fitx.micros(d.data->'date') between fitx.week_start() and extract(epoch from now() + interval '1 day')::bigint * 1000000 and fitx.foot_metres(d.data) is not null and fitx.person_visible(p.uid) group by p)
    select jsonb_build_object('metres', coalesce(sum(metres), 0)::bigint, 'people', count(*), 'runs', coalesce(sum(runs), 0),
      'list', coalesce((select jsonb_agg(row) from (select fitx.card(p) || jsonb_build_object('metres', metres::bigint, 'runs', runs, 'me', (p).uid = me) as row from far order by metres desc, (p).name limit 10) top), '[]')) from far);
end $$;
revoke all on function fitx.foot_metres(jsonb) from public, anon, authenticated;
do $$ declare f text; begin
  for f in select p.oid::regprocedure::text from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'fitx\_social\_%' loop
    execute 'revoke all on function ' || f || ' from public'; execute 'grant execute on function ' || f || ' to anon, authenticated'; end loop;
end $$;
