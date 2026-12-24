-- ---------------------------------------------------------------- what groceries really cost
-- Members note what they paid. Everyone else only ever sees a middle price, and only once three people agree on it.
create table fitx.prices (key text not null, uid text not null, price numeric(9, 2) not null, store text not null default '', day date not null default current_date, primary key (key, uid));
alter table fitx.prices enable row level security;
revoke all on fitx.prices from public, anon, authenticated;

create function public.fitx_price_save(p_key text, p_price numeric, p_store text default '') returns void language plpgsql volatile security definer set search_path = '' as $$
declare me text := fitx.uid();
begin
  if fitx.active_owner(me) is not true or fitx.feature('grocery') is not true then raise exception 'permission denied' using errcode = 'FX403'; end if;
  if coalesce(length(p_key), 0) not between 2 and 160 or p_price is null or p_price not between 0.5 and 20000 or length(coalesce(p_store, '')) > 40 then raise exception 'That price does not look right.' using errcode = 'FX400'; end if;
  insert into fitx.prices values (p_key, me, p_price, coalesce(p_store, ''), current_date) on conflict (key, uid) do update set price = excluded.price, store = excluded.store, day = excluded.day;
end $$;
create function public.fitx_prices(p_keys text[]) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me text := fitx.uid();
begin
  if fitx.active_owner(me) is not true then raise exception 'permission denied' using errcode = 'FX403'; end if;
  return coalesce((select jsonb_object_agg(key, entry) from (
    select key, jsonb_strip_nulls(jsonb_build_object('mine', max(price) filter (where uid = me), 'store', max(store) filter (where uid = me and store <> ''), 'day', max(day) filter (where uid = me),
      'typical', case when count(*) filter (where day > current_date - 120) >= 3 then round((percentile_cont(0.5) within group (order by price) filter (where day > current_date - 120))::numeric, 2) end,
      'people', count(*) filter (where day > current_date - 120))) as entry
    from fitx.prices where key = any(p_keys[1:300]) group by key) each_key), '{}');
end $$;

-- ---------------------------------------------------------------- community feed
-- Nobody appears here until they choose a name and join. Leaving removes everything they shared.
create table fitx.people (uid text primary key, name text not null, bio text not null default '', photo text not null default '', weekly boolean not null default false,
  joined_at timestamptz not null default now(), seen_at timestamptz not null default now());
create table fitx.posts (id uuid primary key, uid text not null references fitx.people on delete cascade, kind text not null, body text not null default '', photos text[] not null default '{}',
  details jsonb not null default '{}', created_at timestamptz not null default clock_timestamp(), hidden_at timestamptz);
create index posts_newest on fitx.posts (created_at desc); create index posts_person on fitx.posts (uid, created_at desc);
create table fitx.cheers (post uuid not null references fitx.posts on delete cascade, uid text not null references fitx.people on delete cascade, created_at timestamptz not null default now(), primary key (post, uid));
create table fitx.comments (id uuid primary key, post uuid not null references fitx.posts on delete cascade, uid text not null references fitx.people on delete cascade, body text not null, created_at timestamptz not null default clock_timestamp(), hidden_at timestamptz);
create index comments_post on fitx.comments (post, created_at);
create table fitx.follows (uid text not null references fitx.people on delete cascade, person text not null references fitx.people on delete cascade, created_at timestamptz not null default now(), primary key (uid, person), check (uid <> person));
create index follows_person on fitx.follows (person);
create table fitx.blocks (uid text not null references fitx.people on delete cascade, person text not null references fitx.people on delete cascade, primary key (uid, person), check (uid <> person));
create table fitx.reports (id uuid primary key default gen_random_uuid(), post uuid not null references fitx.posts on delete cascade, comment uuid references fitx.comments on delete cascade, uid text not null, reason text not null, created_at timestamptz not null default now(), done_at timestamptz, done_by text);
create unique index reports_once on fitx.reports (post, coalesce(comment, post), uid) where done_at is null;
alter table fitx.people enable row level security; alter table fitx.posts enable row level security; alter table fitx.cheers enable row level security; alter table fitx.comments enable row level security;
alter table fitx.follows enable row level security; alter table fitx.blocks enable row level security; alter table fitx.reports enable row level security;
revoke all on fitx.people, fitx.posts, fitx.cheers, fitx.comments, fitx.follows, fitx.blocks, fitx.reports from public, anon, authenticated;

-- Open to every plan unless an admin turns Community off. Coach groups keep their own plan check.
create function fitx.feed_open() returns boolean language sql stable set search_path = '' as $$
  select coalesce(fitx.active_owner(fitx.uid()) and (fitx.moderator() or coalesce(fitx.get('siteSettings/access')->'features'->'community'->>'mode', 'disabled') <> 'disabled'), false) $$;
create function fitx.person_visible(p text) returns boolean language sql stable set search_path = '' as $$
  select coalesce(fitx.get('users/' || p)->'suspended', 'false') <> 'true'::jsonb
    and not exists (select 1 from fitx.blocks where (uid = fitx.uid() and person = p) or (uid = p and person = fitx.uid())) $$;
create function fitx.post_visible(p uuid) returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from fitx.posts where id = p and hidden_at is null and fitx.person_visible(uid)) $$;
create function fitx.need_person() returns text language plpgsql stable set search_path = '' as $$
begin
  if not fitx.feed_open() then raise exception 'permission denied' using errcode = 'FX403'; end if;
  if not exists (select 1 from fitx.people where uid = fitx.uid()) then raise exception 'Join the community first.' using errcode = 'FX403'; end if;
  return fitx.uid();
end $$;
create function fitx.card(p fitx.people) returns jsonb language sql stable set search_path = '' as $$ select jsonb_build_object('uid', p.uid, 'name', p.name, 'photo', p.photo) $$;
-- Only the person's own uploads, so a post can never load something from a stranger's server.
create function fitx.own_photo(p text) returns boolean language sql stable set search_path = '' as $$
  select coalesce(length(p) < 1000 and starts_with(regexp_replace(p, '^https://firebasestorage\.googleapis\.com/v0/b/[a-z0-9.-]+/o/', '@'), '@users%2F' || fitx.uid() || '%2F'), false) $$;

create function public.fitx_social_me() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me text := fitx.uid(); p fitx.people;
begin
  if not fitx.feed_open() then return '{"open":false}'; end if;
  select * into p from fitx.people where uid = me;
  if not found then return '{"open":true,"joined":false}'; end if;
  return fitx.card(p) || jsonb_build_object('open', true, 'joined', true, 'bio', p.bio, 'weekly', p.weekly, 'unseen',
    (select count(*) from fitx.cheers c join fitx.posts o on o.id = c.post where o.uid = me and c.uid <> me and c.created_at > p.seen_at)
    + (select count(*) from fitx.comments c join fitx.posts o on o.id = c.post where o.uid = me and c.uid <> me and c.created_at > p.seen_at and c.hidden_at is null)
    + (select count(*) from fitx.follows where person = me and created_at > p.seen_at));
end $$;
create function public.fitx_social_join(p_name text, p_bio text default '', p_photo text default '', p_weekly boolean default false) returns void language plpgsql volatile security definer set search_path = '' as $$
declare me text := fitx.uid(); clean text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  if not fitx.feed_open() then raise exception 'permission denied' using errcode = 'FX403'; end if;
  if length(clean) not between 2 and 40 or length(coalesce(p_bio, '')) > 160 then raise exception 'Use a name of 2 to 40 letters and a bio of up to 160.' using errcode = 'FX400'; end if;
  if coalesce(p_photo, '') <> '' and not fitx.own_photo(p_photo) and p_photo !~ '^https://lh[0-9]\.googleusercontent\.com/' then raise exception 'That photo can not be used here.' using errcode = 'FX400'; end if;
  insert into fitx.people (uid, name, bio, photo, weekly) values (me, clean, btrim(coalesce(p_bio, '')), coalesce(p_photo, ''), coalesce(p_weekly, false))
    on conflict (uid) do update set name = excluded.name, bio = excluded.bio, photo = excluded.photo, weekly = excluded.weekly;
end $$;
create function public.fitx_social_leave() returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if fitx.uid() is null then raise exception 'permission denied' using errcode = 'FX403'; end if;
  delete from fitx.people where uid = fitx.uid();
end $$;

create function public.fitx_social_feed(p_tab text default 'everyone', p_person text default null, p_before timestamptz default null, p_post uuid default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me text := fitx.need_person();
begin
  return coalesce((select jsonb_agg(row order by at desc) from (
    select o.created_at at, jsonb_build_object('id', o.id, 'by', fitx.card(p), 'kind', o.kind, 'body', o.body, 'photos', to_jsonb(o.photos), 'details', o.details, 'at', o.created_at, 'mine', o.uid = me,
      'cheers', (select count(*) from fitx.cheers where post = o.id), 'cheered', exists (select 1 from fitx.cheers where post = o.id and uid = me),
      'comments', (select count(*) from fitx.comments c where c.post = o.id and c.hidden_at is null and fitx.person_visible(c.uid)),
      'following', exists (select 1 from fitx.follows where uid = me and person = o.uid)) as row
    from fitx.posts o join fitx.people p on p.uid = o.uid
    where o.hidden_at is null and (p_before is null or o.created_at < p_before) and fitx.person_visible(o.uid) and case
      when p_post is not null then o.id = p_post when p_person is not null then o.uid = p_person
      when p_tab = 'following' then o.uid = me or exists (select 1 from fitx.follows where uid = me and person = o.uid) else true end
    order by o.created_at desc limit 15) page), '[]');
end $$;

create function public.fitx_social_post(p_id uuid, p_kind text, p_body text, p_photos text[] default '{}', p_details jsonb default '{}') returns void language plpgsql volatile security definer set search_path = '' as $$
declare me text := fitx.need_person(); words text := btrim(coalesce(p_body, '')); photo text; k text; v jsonb;
begin
  -- Pressing Share twice, or a retry after a lost connection, posts once.
  if exists (select 1 from fitx.posts where id = p_id and uid = me) then return; end if;
  if p_kind not in ('post', 'workout', 'record', 'meal') or length(words) > 1000 or coalesce(array_length(p_photos, 1), 0) > 4 or (words = '' and coalesce(array_length(p_photos, 1), 0) = 0 and p_kind = 'post')
    then raise exception 'Write something or add up to 4 photos.' using errcode = 'FX400'; end if;
  foreach photo in array coalesce(p_photos, '{}') loop if not fitx.own_photo(photo) then raise exception 'That photo can not be used here.' using errcode = 'FX400'; end if; end loop;
  if jsonb_typeof(p_details) <> 'object' or not fitx.only_keys(p_details, '{title,minutes,sets,exercises,volumeKg,weightKg,reps,calories,protein}') or (p_kind = 'post' and p_details <> '{}') then raise exception 'Those details can not be shared.' using errcode = 'FX400'; end if;
  for k, v in select * from jsonb_each(p_details) loop
    if (k = 'title' and not fitx.is_text(v, 1, 120)) or (k <> 'title' and (jsonb_typeof(v) <> 'number' or (v::text)::numeric not between 0 and 1000000)) then raise exception 'Those details can not be shared.' using errcode = 'FX400'; end if;
  end loop;
  if (select count(*) from fitx.posts where uid = me and created_at > now() - interval '1 day') >= 20 then raise exception 'That is a lot of posts for one day. Try again tomorrow.' using errcode = 'FX400'; end if;
  insert into fitx.posts (id, uid, kind, body, photos, details) values (p_id, me, p_kind, words, coalesce(p_photos, '{}'), p_details);
end $$;
create function public.fitx_social_remove(p_post uuid, p_comment uuid default null) returns void language plpgsql volatile security definer set search_path = '' as $$
declare me text := fitx.uid();
begin
  if fitx.active_owner(me) is not true then raise exception 'permission denied' using errcode = 'FX403'; end if;
  if p_comment is null then delete from fitx.posts where id = p_post and uid = me;
  -- The writer of a post may also clear comments under it.
  else delete from fitx.comments c using fitx.posts o where c.id = p_comment and c.post = p_post and o.id = c.post and me in (c.uid, o.uid); end if;
  if not found then raise exception 'permission denied' using errcode = 'FX403'; end if;
end $$;
create function public.fitx_social_cheer(p_post uuid, p_on boolean) returns void language plpgsql volatile security definer set search_path = '' as $$
declare me text := fitx.need_person();
begin
  if not fitx.post_visible(p_post) then raise exception 'This post is no longer here.' using errcode = 'FX404'; end if;
  if p_on then insert into fitx.cheers (post, uid) values (p_post, me) on conflict do nothing; else delete from fitx.cheers where post = p_post and uid = me; end if;
end $$;
create function public.fitx_social_comments(p_post uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me text := fitx.need_person();
begin
  if not fitx.post_visible(p_post) then raise exception 'This post is no longer here.' using errcode = 'FX404'; end if;
  return coalesce((select jsonb_agg(row order by at) from (select c.created_at at, jsonb_build_object('id', c.id, 'by', fitx.card(p), 'body', c.body, 'at', c.created_at, 'mine', c.uid = me) as row
    from fitx.comments c join fitx.people p on p.uid = c.uid where c.post = p_post and c.hidden_at is null and fitx.person_visible(c.uid) order by c.created_at desc limit 100) latest), '[]');
end $$;
create function public.fitx_social_comment(p_id uuid, p_post uuid, p_body text) returns void language plpgsql volatile security definer set search_path = '' as $$
declare me text := fitx.need_person();
begin
  if exists (select 1 from fitx.comments where id = p_id and uid = me) then return; end if;
  if not fitx.post_visible(p_post) then raise exception 'This post is no longer here.' using errcode = 'FX404'; end if;
  if length(btrim(coalesce(p_body, ''))) not between 1 and 500 then raise exception 'Write a comment of up to 500 letters.' using errcode = 'FX400'; end if;
  if (select count(*) from fitx.comments where uid = me and created_at > now() - interval '1 day') >= 200 then raise exception 'That is a lot of comments for one day. Try again tomorrow.' using errcode = 'FX400'; end if;
  insert into fitx.comments (id, post, uid, body) values (p_id, p_post, me, btrim(p_body));
end $$;
create function public.fitx_social_follow(p_person text, p_on boolean) returns void language plpgsql volatile security definer set search_path = '' as $$
declare me text := fitx.need_person();
begin
  if not p_on then delete from fitx.follows where uid = me and person = p_person; return; end if;
  if p_person = me or not exists (select 1 from fitx.people where uid = p_person) or not fitx.person_visible(p_person) then raise exception 'This person is no longer here.' using errcode = 'FX404'; end if;
  insert into fitx.follows (uid, person) values (me, p_person) on conflict do nothing;
end $$;
-- Neither person sees the other again, and neither is told.
create function public.fitx_social_block(p_person text, p_on boolean) returns void language plpgsql volatile security definer set search_path = '' as $$
declare me text := fitx.need_person();
begin
  if not p_on then delete from fitx.blocks where uid = me and person = p_person; return; end if;
  if p_person = me or not exists (select 1 from fitx.people where uid = p_person) then raise exception 'This person is no longer here.' using errcode = 'FX404'; end if;
  insert into fitx.blocks values (me, p_person) on conflict do nothing;
  delete from fitx.follows where (uid = me and person = p_person) or (uid = p_person and person = me);
end $$;
create function public.fitx_social_blocked() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me text := fitx.need_person();
begin return coalesce((select jsonb_agg(fitx.card(p) order by p.name) from fitx.blocks b join fitx.people p on p.uid = b.person where b.uid = me), '[]'); end $$;
create function public.fitx_social_person(p_person text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me text := fitx.need_person(); p fitx.people;
begin
  select * into p from fitx.people where uid = p_person;
  if not found or not fitx.person_visible(p_person) then raise exception 'This person is no longer here.' using errcode = 'FX404'; end if;
  return fitx.card(p) || jsonb_build_object('bio', p.bio, 'me', p.uid = me, 'posts', (select count(*) from fitx.posts where uid = p.uid and hidden_at is null), 'followers', (select count(*) from fitx.follows where person = p.uid),
    'follows', (select count(*) from fitx.follows where uid = p.uid), 'following', exists (select 1 from fitx.follows where uid = me and person = p.uid));
end $$;
-- People to follow: a search by name, or the most active people when nothing is typed.
create function public.fitx_social_people(p_query text default '') returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me text := fitx.need_person(); wanted text := replace(replace(replace(btrim(coalesce(p_query, '')), '\', '\\'), '%', '\%'), '_', '\_');
begin
  return coalesce((select jsonb_agg(row) from (select fitx.card(p) || jsonb_build_object('bio', p.bio, 'following', exists (select 1 from fitx.follows where uid = me and person = p.uid)) as row
    from fitx.people p where p.uid <> me and fitx.person_visible(p.uid) and (p.name ilike '%' || wanted || '%') and (wanted <> '' or not exists (select 1 from fitx.follows where uid = me and person = p.uid))
    order by (select count(*) from fitx.posts where uid = p.uid and hidden_at is null and created_at > now() - interval '30 days') desc, p.joined_at desc limit 20) found), '[]');
end $$;
-- Workouts finished since Monday, for people who chose to be on the board.
create function public.fitx_social_week() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me text := fitx.need_person(); monday bigint := extract(epoch from date_trunc('week', now() at time zone 'Africa/Johannesburg') at time zone 'Africa/Johannesburg') * 1000000;
begin
  return coalesce((select jsonb_agg(row) from (select fitx.card(p) || jsonb_build_object('workouts', done.n, 'me', p.uid = me) as row from fitx.people p
    cross join lateral (select count(*) n from fitx.docs where parent = 'users/' || p.uid || '/workoutLogs' and fitx.micros(data->'date') >= monday) done
    where p.weekly and done.n > 0 and fitx.person_visible(p.uid) order by done.n desc, p.name limit 10) board), '[]');
end $$;
create function public.fitx_social_news() returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare me text := fitx.need_person(); answer jsonb;
begin
  select coalesce(jsonb_agg(row order by at desc), '[]') into answer from (select n.at, jsonb_build_object('by', fitx.card(p), 'what', n.what, 'post', n.post, 'text', n.text, 'at', n.at) as row from (
      select c.created_at at, c.uid, 'cheer' what, c.post, null::text as text from fitx.cheers c join fitx.posts o on o.id = c.post where o.uid = me and c.uid <> me
      union all select c.created_at, c.uid, 'comment', c.post, left(c.body, 80) from fitx.comments c join fitx.posts o on o.id = c.post where o.uid = me and c.uid <> me and c.hidden_at is null
      union all select created_at, uid, 'follow', null, null from fitx.follows where person = me) n join fitx.people p on p.uid = n.uid
    where fitx.person_visible(n.uid) order by n.at desc limit 40) latest;
  update fitx.people set seen_at = now() where uid = me;
  return answer;
end $$;

create function public.fitx_social_report(p_post uuid, p_reason text, p_comment uuid default null) returns void language plpgsql volatile security definer set search_path = '' as $$
declare me text := fitx.need_person();
begin
  if not fitx.post_visible(p_post) or (p_comment is not null and not exists (select 1 from fitx.comments where id = p_comment and post = p_post)) then raise exception 'This post is no longer here.' using errcode = 'FX404'; end if;
  if length(btrim(coalesce(p_reason, ''))) not between 1 and 300 or (select count(*) from fitx.reports where uid = me and created_at > now() - interval '1 day') >= 20 then raise exception 'That report could not be sent.' using errcode = 'FX400'; end if;
  insert into fitx.reports (post, comment, uid, reason) values (p_post, p_comment, me, btrim(p_reason)) on conflict do nothing;
end $$;
create function public.fitx_social_reports() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not fitx.moderator() then raise exception 'permission denied' using errcode = 'FX403'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'reason', r.reason, 'at', r.created_at, 'by', fitx.card(p), 'body', coalesce(c.body, o.body), 'photos', case when c.id is null then to_jsonb(o.photos) else '[]' end, 'comment', c.id is not null) order by r.created_at)
    from fitx.reports r join fitx.posts o on o.id = r.post left join fitx.comments c on c.id = r.comment join fitx.people p on p.uid = coalesce(c.uid, o.uid) where r.done_at is null), '[]');
end $$;
create function public.fitx_social_resolve(p_report uuid, p_hide boolean) returns void language plpgsql volatile security definer set search_path = '' as $$
declare r fitx.reports;
begin
  if not fitx.moderator() then raise exception 'permission denied' using errcode = 'FX403'; end if;
  select * into r from fitx.reports where id = p_report and done_at is null;
  if not found then return; end if;
  if p_hide then
    if r.comment is null then update fitx.posts set hidden_at = now() where id = r.post; else update fitx.comments set hidden_at = now() where id = r.comment; end if;
  end if;
  update fitx.reports set done_at = now(), done_by = fitx.uid() where post = r.post and comment is not distinct from r.comment and done_at is null;
end $$;

do $$ declare f text; begin
  for f in select p.oid::regprocedure::text from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'fitx\_social\_%' or p.proname in ('fitx_price_save', 'fitx_prices')) loop
    execute 'revoke all on function ' || f || ' from public'; execute 'grant execute on function ' || f || ' to anon, authenticated';
  end loop;
end $$;

-- Deleting an account also takes back what the person shared here.
create function fitx.erase_shared() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from fitx.people where uid = new.uid; delete from fitx.prices where uid = new.uid; delete from fitx.reports where uid = new.uid;
  return new;
end $$;
revoke all on function fitx.erase_shared() from public, anon, authenticated;
create trigger erase_shared after insert or update on fitx.erased for each row execute function fitx.erase_shared();
