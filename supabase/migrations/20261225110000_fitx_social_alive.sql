-- ---------------------------------------------------------------- a community that feels alive
-- More ways to react, who is training right now, cheering someone on while they do, and one goal everyone fills together.
-- Being seen while training is off until a member turns it on, like the weekly board.
alter table fitx.people add column live boolean not null default false, add column here_at timestamptz;
alter table fitx.cheers add column kind text not null default 'cheer' check (kind in ('cheer', 'fire', 'strong', 'respect'));
create table fitx.training (uid text primary key references fitx.people on delete cascade, what text not null, started_at timestamptz not null default now(), seen_at timestamptz not null default now());
create table fitx.nudges (uid text not null references fitx.people on delete cascade, person text not null references fitx.people on delete cascade, created_at timestamptz not null default clock_timestamp(), told_at timestamptz, primary key (uid, person, created_at), check (uid <> person));
create index nudges_person on fitx.nudges (person, created_at desc);
alter table fitx.training enable row level security; alter table fitx.nudges enable row level security; revoke all on fitx.training, fitx.nudges from public, anon, authenticated;
-- A phone that goes quiet for four minutes is no longer training.
create function fitx.training_now(p text) returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from fitx.training t join fitx.people q on q.uid = t.uid where t.uid = p and q.live and t.seen_at > now() - interval '4 minutes') $$;
create function fitx.week_start(p_back int default 0) returns bigint language sql stable set search_path = '' as $$
  select extract(epoch from (date_trunc('week', now() at time zone 'Africa/Johannesburg') - make_interval(weeks => p_back)) at time zone 'Africa/Johannesburg')::bigint * 1000000 $$;

create or replace function public.fitx_social_me() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me text := fitx.uid(); p fitx.people;
begin
  if not fitx.feed_open() then return '{"open":false}'; end if;
  select * into p from fitx.people where uid = me;
  if not found then return '{"open":true,"joined":false}'; end if;
  return fitx.card(p) || jsonb_build_object('open', true, 'joined', true, 'bio', p.bio, 'weekly', p.weekly, 'live', p.live, 'unseen',
    (select count(*) from fitx.cheers c join fitx.posts o on o.id = c.post where o.uid = me and c.uid <> me and c.created_at > p.seen_at)
    + (select count(*) from fitx.comments c join fitx.posts o on o.id = c.post where o.uid = me and c.uid <> me and c.created_at > p.seen_at and c.hidden_at is null)
    + (select count(*) from fitx.follows where person = me and created_at > p.seen_at) + (select count(*) from fitx.nudges where person = me and created_at > p.seen_at));
end $$;
drop function public.fitx_social_join(text, text, text, boolean);
create function public.fitx_social_join(p_name text, p_bio text default '', p_photo text default '', p_weekly boolean default false, p_live boolean default false) returns void language plpgsql volatile security definer set search_path = '' as $$
declare me text := fitx.uid(); clean text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  if not fitx.feed_open() then raise exception 'permission denied' using errcode = 'FX403'; end if;
  if length(clean) not between 2 and 40 or length(coalesce(p_bio, '')) > 160 then raise exception 'Use a name of 2 to 40 letters and a bio of up to 160.' using errcode = 'FX400'; end if;
  if coalesce(p_photo, '') <> '' and not fitx.own_photo(p_photo) and p_photo !~ '^https://lh[0-9]\.googleusercontent\.com/' then raise exception 'That photo can not be used here.' using errcode = 'FX400'; end if;
  insert into fitx.people (uid, name, bio, photo, weekly, live) values (me, clean, btrim(coalesce(p_bio, '')), coalesce(p_photo, ''), coalesce(p_weekly, false), coalesce(p_live, false))
    on conflict (uid) do update set name = excluded.name, bio = excluded.bio, photo = excluded.photo, weekly = excluded.weekly, live = excluded.live;
  if p_live is not true then delete from fitx.training where uid = me; end if;
end $$;

create or replace function public.fitx_social_feed(p_tab text default 'everyone', p_person text default null, p_before timestamptz default null, p_post uuid default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me text := fitx.need_person();
begin
  return coalesce((select jsonb_agg(row order by at desc) from (
    select o.created_at at, jsonb_build_object('id', o.id, 'by', fitx.card(p), 'kind', o.kind, 'body', o.body, 'photos', to_jsonb(o.photos), 'details', o.details, 'at', o.created_at, 'mine', o.uid = me,
      'cheers', (select count(*) from fitx.cheers where post = o.id), 'cheered', exists (select 1 from fitx.cheers where post = o.id and uid = me),
      'reactions', coalesce((select jsonb_object_agg(kind, n) from (select kind, count(*) n from fitx.cheers where post = o.id group by kind) k), '{}'), 'reaction', (select kind from fitx.cheers where post = o.id and uid = me),
      -- Names of people you follow come first, since those are the ones you know.
      'who', coalesce((select jsonb_agg(name) from (select q.name from fitx.cheers c join fitx.people q on q.uid = c.uid where c.post = o.id and c.uid <> me and fitx.person_visible(c.uid) order by exists (select 1 from fitx.follows where uid = me and person = c.uid) desc, c.created_at desc limit 2) names), '[]'),
      'talk', coalesce((select jsonb_agg(talk order by said) from (select c.created_at said, jsonb_build_object('id', c.id, 'by', fitx.card(q), 'body', left(c.body, 160)) talk from fitx.comments c join fitx.people q on q.uid = c.uid where c.post = o.id and c.hidden_at is null and fitx.person_visible(c.uid) order by c.created_at desc limit 2) latest), '[]'),
      'comments', (select count(*) from fitx.comments c where c.post = o.id and c.hidden_at is null and fitx.person_visible(c.uid)),
      'following', exists (select 1 from fitx.follows where uid = me and person = o.uid), 'training', fitx.training_now(o.uid)) as row
    from fitx.posts o join fitx.people p on p.uid = o.uid
    where o.hidden_at is null and (p_before is null or o.created_at < p_before) and fitx.person_visible(o.uid) and case
      when p_post is not null then o.id = p_post when p_person is not null then o.uid = p_person
      when p_tab = 'following' then o.uid = me or exists (select 1 from fitx.follows where uid = me and person = o.uid) else true end
    order by o.created_at desc limit 15) page), '[]');
end $$;

create or replace function public.fitx_social_post(p_id uuid, p_kind text, p_body text, p_photos text[] default '{}', p_details jsonb default '{}') returns void language plpgsql volatile security definer set search_path = '' as $$
declare me text := fitx.need_person(); words text := btrim(coalesce(p_body, '')); photo text; k text; v jsonb;
begin
  -- Pressing Share twice, or a retry after a lost connection, posts once.
  if exists (select 1 from fitx.posts where id = p_id and uid = me) then return; end if;
  if p_kind not in ('post', 'workout', 'record', 'meal') or length(words) > 1000 or coalesce(array_length(p_photos, 1), 0) > 4 or (words = '' and coalesce(array_length(p_photos, 1), 0) = 0 and p_kind = 'post')
    then raise exception 'Write something or add up to 4 photos.' using errcode = 'FX400'; end if;
  foreach photo in array coalesce(p_photos, '{}') loop if not fitx.own_photo(photo) then raise exception 'That photo can not be used here.' using errcode = 'FX400'; end if; end loop;
  if jsonb_typeof(p_details) <> 'object' or not fitx.only_keys(p_details, '{title,minutes,sets,exercises,volumeKg,weightKg,reps,calories,protein,ready}') or (p_kind = 'post' and p_details <> '{}') then raise exception 'Those details can not be shared.' using errcode = 'FX400'; end if;
  for k, v in select * from jsonb_each(p_details) loop
    -- "ready" names one of the app's own workouts, so others can do the same one.
    if (k = 'title' and not fitx.is_text(v, 1, 120)) or (k = 'ready' and (jsonb_typeof(v) <> 'string' or v #>> '{}' !~ '^ready-[a-z]{2,20}-(easy|medium|hard)$'))
      or (k not in ('title', 'ready') and (jsonb_typeof(v) <> 'number' or (v::text)::numeric not between 0 and 1000000)) then raise exception 'Those details can not be shared.' using errcode = 'FX400'; end if;
  end loop;
  if (select count(*) from fitx.posts where uid = me and created_at > now() - interval '1 day') >= 20 then raise exception 'That is a lot of posts for one day. Try again tomorrow.' using errcode = 'FX400'; end if;
  insert into fitx.posts (id, uid, kind, body, photos, details) values (p_id, me, p_kind, words, coalesce(p_photos, '{}'), p_details);
end $$;
drop function public.fitx_social_cheer(uuid, boolean);
create function public.fitx_social_cheer(p_post uuid, p_on boolean, p_kind text default 'cheer') returns void language plpgsql volatile security definer set search_path = '' as $$
declare me text := fitx.need_person();
begin
  if not fitx.post_visible(p_post) then raise exception 'This post is no longer here.' using errcode = 'FX404'; end if;
  if p_kind is null or p_kind not in ('cheer', 'fire', 'strong', 'respect') then raise exception 'That reaction isn''t known.' using errcode = 'FX400'; end if;
  -- One reaction each. Picking another one swaps it without counting as news again.
  if p_on then insert into fitx.cheers (post, uid, kind) values (p_post, me, p_kind) on conflict (post, uid) do update set kind = excluded.kind; else delete from fitx.cheers where post = p_post and uid = me; end if;
end $$;

-- Sent every minute during a workout by people who chose to be seen. Answers with whoever cheered them on since last time.
create function public.fitx_social_training(p_what text, p_on boolean default true) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare me text := fitx.uid(); answer jsonb;
begin
  if fitx.feed_open() is not true or not exists (select 1 from fitx.people where uid = me and live) then return '[]'; end if;
  if p_on is not true then delete from fitx.training where uid = me; return '[]'; end if;
  insert into fitx.training (uid, what) values (me, left(coalesce(nullif(btrim(p_what), ''), 'Workout'), 60))
    on conflict (uid) do update set what = excluded.what, started_at = case when fitx.training.seen_at < now() - interval '15 minutes' then now() else fitx.training.started_at end, seen_at = now();
  with told as (update fitx.nudges set told_at = now() where person = me and told_at is null and created_at > now() - interval '30 minutes' returning uid)
    select coalesce(jsonb_agg(distinct p.name), '[]') into answer from told join fitx.people p on p.uid = told.uid where fitx.person_visible(p.uid);
  return answer;
end $$;
create function public.fitx_social_nudge(p_person text) returns void language plpgsql volatile security definer set search_path = '' as $$
declare me text := fitx.need_person();
begin
  if p_person = me or fitx.person_visible(p_person) is not true or not fitx.training_now(p_person) then raise exception 'They have just finished. Cheer their next one.' using errcode = 'FX404'; end if;
  -- Once per workout is a boost. More than that is noise.
  if exists (select 1 from fitx.nudges where uid = me and person = p_person and created_at > now() - interval '30 minutes') then return; end if;
  if (select count(*) from fitx.nudges where uid = me and created_at > now() - interval '1 day') >= 60 then raise exception 'That is a lot of cheering for one day. Try again tomorrow.' using errcode = 'FX400'; end if;
  insert into fitx.nudges (uid, person) values (me, p_person);
end $$;
-- What is going on right now. Asked again every so often while the page is open, which is also how it knows who is here.
create function public.fitx_social_pulse(p_since timestamptz default null) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare me text := fitx.need_person(); midnight bigint := extract(epoch from date_trunc('day', now() at time zone 'Africa/Johannesburg') at time zone 'Africa/Johannesburg')::bigint * 1000000;
begin
  update fitx.people set here_at = now() where uid = me and (here_at is null or here_at < now() - interval '40 seconds');
  return jsonb_build_object(
    'here', (select count(*) from fitx.people where here_at > now() - interval '3 minutes'),
    'fresh', case when p_since is null then 0 else (select count(*) from fitx.posts where hidden_at is null and created_at > p_since and uid <> me and fitx.person_visible(uid)) end,
    'now', coalesce((select jsonb_agg(row) from (select fitx.card(p) || jsonb_build_object('me', p.uid = me, 'what', t.what, 'minutes', greatest(0, floor(extract(epoch from now() - t.started_at) / 60))::int, 'nudged', exists (select 1 from fitx.nudges n where n.uid = me and n.person = p.uid and n.created_at > now() - interval '30 minutes')) as row
      from fitx.training t join fitx.people p on p.uid = t.uid where p.live and t.seen_at > now() - interval '4 minutes' and fitx.person_visible(p.uid) order by exists (select 1 from fitx.follows where uid = me and person = p.uid) desc, t.started_at desc limit 12) busy), '[]'),
    'today', coalesce((select jsonb_agg(row) from (select fitx.card(p) || jsonb_build_object('me', p.uid = me) as row from fitx.people p where p.weekly and fitx.person_visible(p.uid)
      and exists (select 1 from fitx.docs where parent = 'users/' || p.uid || '/workoutLogs' and fitx.micros(data->'date') >= midnight) order by exists (select 1 from fitx.follows where uid = me and person = p.uid) desc, p.name limit 12) done), '[]'),
    'week', (select jsonb_build_object('workouts', count(*) filter (where day >= fitx.week_start()), 'before', count(*) filter (where day < fitx.week_start()), 'mine', count(*) filter (where uid = me and day >= fitx.week_start()), 'people', count(distinct uid) filter (where day >= fitx.week_start()))
      from (select p.uid, fitx.micros(d.data->'date') as day from fitx.people p join fitx.docs d on d.parent = 'users/' || p.uid || '/workoutLogs' where p.weekly and fitx.micros(d.data->'date') >= fitx.week_start(1)) logs));
end $$;
create or replace function public.fitx_social_news() returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare me text := fitx.need_person(); answer jsonb;
begin
  select coalesce(jsonb_agg(row order by at desc), '[]') into answer from (select n.at, jsonb_build_object('by', fitx.card(p), 'what', n.what, 'post', n.post, 'text', n.text, 'at', n.at) as row from (
      select c.created_at at, c.uid, 'cheer' what, c.post, null::text as text from fitx.cheers c join fitx.posts o on o.id = c.post where o.uid = me and c.uid <> me
      union all select c.created_at, c.uid, 'comment', c.post, left(c.body, 80) from fitx.comments c join fitx.posts o on o.id = c.post where o.uid = me and c.uid <> me and c.hidden_at is null
      union all select created_at, uid, 'nudge', null, null from fitx.nudges where person = me
      union all select created_at, uid, 'follow', null, null from fitx.follows where person = me) n join fitx.people p on p.uid = n.uid
    where fitx.person_visible(n.uid) order by n.at desc limit 40) latest;
  update fitx.people set seen_at = now() where uid = me;
  return answer;
end $$;
revoke all on function fitx.training_now(text), fitx.week_start(int) from public, anon, authenticated;
do $$ declare f text; begin
  for f in select p.oid::regprocedure::text from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'fitx\_social\_%' loop
    execute 'revoke all on function ' || f || ' from public'; execute 'grant execute on function ' || f || ' to anon, authenticated'; end loop;
end $$;
