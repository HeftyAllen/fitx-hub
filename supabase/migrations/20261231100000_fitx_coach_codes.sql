-- Coaches invite their own people with a code, and share recipes of their own.

-- ---------------------------------------------------------------- codes
create table fitx.coach_codes (coach text primary key, code text not null unique, open boolean not null default true, made_at timestamptz not null default now());
-- Wrong guesses, so nobody can try codes until one fits. Only kept for an hour.
create table fitx.coach_tries (uid text not null, at timestamptz not null default now());
create index coach_tries_idx on fitx.coach_tries (uid, at);

-- No vowels, so a code never spells something, and nothing that looks like something else on a poster.
create function fitx.new_code() returns text language plpgsql volatile set search_path = '' as $$
declare letters constant text := 'BCDFGHJKMNPQRTVWXYZ2346789'; made text; dice bytea;
begin
  loop
    dice := uuid_send(gen_random_uuid()); made := '';
    for i in 0..5 loop made := made || substr(letters, 1 + get_byte(dice, i) % length(letters), 1); end loop;
    exit when not exists (select 1 from fitx.coach_codes c where c.code = made);
  end loop;
  return made;
end $$;
create function fitx.is_coach(p text) returns boolean language sql stable set search_path = '' as $$ select coalesce(fitx.get('admins/' || p)->>'role' = 'coach', false) $$;
create function fitx.name_of(p text, other text) returns text language sql stable set search_path = '' as $$ select coalesce(nullif(left(btrim(fitx.get('users/' || p)->>'name'), 80), ''), other) $$;
create function fitx.trail(p_action text, p_meta jsonb) returns void language sql volatile set search_path = '' as $$
  insert into fitx.docs (path, parent, id, data) select 'activityLogs/' || i, 'activityLogs', i, jsonb_build_object('userId', fitx.uid(), 'userEmail', null, 'action', p_action, 'meta', p_meta, 'createdAt', fitx.ts(now())) from (select gen_random_uuid()::text i) x $$;

-- A coach's own code. "show" makes one the first time, "new" replaces it, "open" and "close" switch it.
create function public.fitx_coach_code(p_action text default 'show') returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare me text := fitx.uid(); mine fitx.coach_codes;
begin
  if me is null or not fitx.is_coach(me) or p_action not in ('show', 'new', 'open', 'close') then raise exception 'permission denied' using errcode = 'FX403'; end if;
  perform pg_advisory_xact_lock(hashtextextended('coach-codes', 7));
  if p_action = 'new' then delete from fitx.coach_codes where coach = me; end if;
  if not exists (select 1 from fitx.coach_codes where coach = me) then insert into fitx.coach_codes (coach, code) values (me, fitx.new_code()); end if;
  if p_action in ('open', 'close') then update fitx.coach_codes set open = p_action = 'open' where coach = me; end if;
  select * into mine from fitx.coach_codes where coach = me;
  return jsonb_build_object('code', mine.code, 'open', mine.open);
end $$;
-- Administrators see every coach's code, to print or send for them.
create function public.fitx_coach_codes() returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if not fitx.full_admin() then raise exception 'permission denied' using errcode = 'FX403'; end if;
  perform pg_advisory_xact_lock(hashtextextended('coach-codes', 7));
  insert into fitx.coach_codes (coach, code) select id, fitx.new_code() from fitx.docs d where parent = 'admins' and data->>'role' = 'coach' and not exists (select 1 from fitx.coach_codes c where c.coach = d.id);
  return coalesce((select jsonb_agg(jsonb_build_object('coach', c.coach, 'code', c.code, 'open', c.open)) from fitx.coach_codes c where fitx.is_coach(c.coach)), '[]');
end $$;

-- Who a code belongs to. An answer rather than an error, because an error would also forget the wrong guess.
create function fitx.read_code(p_code text) returns jsonb language plpgsql volatile set search_path = '' as $$
declare me text := fitx.uid(); typed text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')); found fitx.coach_codes;
begin
  if me is null or not fitx.active_owner(me) or not fitx.has('users/' || me) then raise exception 'permission denied' using errcode = 'FX403'; end if;
  -- One at a time, so guesses sent together are all counted.
  perform pg_advisory_xact_lock(hashtextextended('coach-code:' || me, 7));
  delete from fitx.coach_tries where at < now() - interval '1 hour';
  if (select count(*) from fitx.coach_tries where uid = me) >= 10 then return '{"state":"wait"}'; end if;
  select * into found from fitx.coach_codes where code = typed;
  if found.coach is null or not found.open or not fitx.is_coach(found.coach) then
    insert into fitx.coach_tries (uid) values (me); return '{"state":"unknown"}';
  end if;
  return jsonb_build_object('coach', found.coach, 'name', fitx.name_of(found.coach, 'Your coach'), 'state',
    case when found.coach = me then 'self' when fitx.has('admins/' || me) then 'team'
      when fitx.get('coachAssignments/' || found.coach || '_' || me)->>'status' = 'active' then 'joined' else 'ready' end);
end $$;
create function public.fitx_coach_peek(p_code text) returns jsonb language sql volatile security definer set search_path = '' as $$ select fitx.read_code(p_code) - 'coach' $$;
create function public.fitx_coach_join(p_code text, p_goal text default '') returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare me text := fitx.uid(); seen jsonb; coach text; goal text := left(btrim(coalesce(p_goal, '')), 300); key text;
begin
  perform pg_advisory_xact_lock(hashtextextended('coach-join:' || coalesce(me, ''), 7));
  seen := fitx.read_code(p_code); if seen->>'state' <> 'ready' then return seen - 'coach'; end if;
  if (select count(*) from fitx.docs where parent = 'coachAssignments' and data->>'memberId' = me and data->>'status' = 'active') >= 5 then return jsonb_build_object('state', 'full', 'name', seen->>'name'); end if;
  coach := seen->>'coach'; key := coach || '_' || me;
  insert into fitx.docs (path, parent, id, data) values ('coachAssignments/' || key, 'coachAssignments', key, jsonb_build_object('coachId', coach, 'memberId', me, 'memberName', fitx.name_of(me, 'Member'), 'coachName', seen->>'name',
      'goal', goal, 'status', 'active', 'createdAt', fitx.ts(now()), 'assignedBy', me, 'joinedWith', 'code'))
    on conflict (path) do update set data = fitx.docs.data || (excluded.data - case when goal = '' then 'goal' else '' end), version = nextval('fitx.version_seq'), updated_at = now();
  perform fitx.trail('coach.join', jsonb_build_object('uid', coach));
  return jsonb_build_object('state', 'joined', 'name', seen->>'name');
end $$;

-- Either side can end it. Nothing is deleted, but the coach's plans close for the member and the groups with them.
create function public.fitx_coach_end(p_assignment text) returns void language plpgsql volatile security definer set search_path = '' as $$
declare me text := fitx.uid(); a jsonb := fitx.get('coachAssignments/' || p_assignment);
begin
  if me is null or a is null or position('/' in p_assignment) > 0 or not (a->>'memberId' = me or fitx.assignment_access(p_assignment)) then raise exception 'permission denied' using errcode = 'FX403'; end if;
  if a->>'status' <> 'active' then return; end if;
  update fitx.docs set data = data || '{"status":"archived"}', version = nextval('fitx.version_seq'), updated_at = now() where path = 'coachAssignments/' || p_assignment;
  perform fitx.trail(case when a->>'memberId' = me then 'coach.leave' else 'coach.end' end, jsonb_build_object('uid', case when a->>'memberId' = me then a->>'coachId' else a->>'memberId' end));
end $$;
create function public.fitx_coach_goal(p_assignment text, p_goal text) returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if fitx.uid() is null or position('/' in p_assignment) > 0 or not fitx.has('coachAssignments/' || p_assignment) or not fitx.assignment_access(p_assignment) then raise exception 'permission denied' using errcode = 'FX403'; end if;
  if length(btrim(coalesce(p_goal, ''))) > 300 then raise exception 'Keep the goal under 300 letters.' using errcode = 'FX400'; end if;
  update fitx.docs set data = data || jsonb_build_object('goal', btrim(coalesce(p_goal, ''))), version = nextval('fitx.version_seq'), updated_at = now() where path = 'coachAssignments/' || p_assignment;
end $$;

-- ---------------------------------------------------------------- recipes
create table fitx.recipes (id uuid primary key, coach text not null, data jsonb not null, everyone boolean not null default false, published boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index recipes_coach_idx on fitx.recipes (coach);

create function fitx.recipe_ok(d jsonb) returns boolean language plpgsql stable set search_path = '' as $$
declare item jsonb;
begin
  if not coalesce(fitx.only_keys(d, '{title,note,type,minutes,servings,ingredients,steps,per,diets,contains,photo}') and fitx.is_text(d->'title', 2, 120) and fitx.is_text(d->'note', 0, 500)
    and d->>'type' in ('breakfast', 'main course', 'salad', 'soup', 'snack', 'side dish', 'dessert') and fitx.is_int(d->'minutes', 1, 1440) and fitx.is_int(d->'servings', 1, 50)
    and fitx.is_list(d->'ingredients', 40) and jsonb_array_length(d->'ingredients') > 0 and fitx.is_list(d->'steps', 30) and jsonb_array_length(d->'steps') > 0
    and fitx.is_list(d->'per', 5) and jsonb_array_length(d->'per') = 5 and fitx.is_list(d->'diets', 5) and fitx.is_list(d->'contains', 10) and fitx.is_text(d->'photo', 0, 999), false) then return false; end if;
  for item in select * from jsonb_array_elements(d->'ingredients') loop
    if not coalesce(fitx.is_map(item) and fitx.only_keys(item, '{t,n,g,q,u}') and fitx.is_text(item->'t', 1, 160) and fitx.is_text(item->'n', 1, 120) and jsonb_typeof(item->'g') = 'number' and (item->>'g')::numeric between 0 and 20000
      and jsonb_typeof(item->'q') = 'number' and (item->>'q')::numeric between 0 and 20000 and item->>'u' in ('', 'g', 'ml', 'tsp', 'tbsp', 'cup'), false) then return false; end if; end loop;
  for item in select * from jsonb_array_elements(d->'steps') loop if not fitx.is_text(item, 1, 800) then return false; end if; end loop;
  for item in select * from jsonb_array_elements(d->'per') loop if jsonb_typeof(item) <> 'number' or not (item::text)::numeric between 0 and 5000 then return false; end if; end loop;
  return (select coalesce(bool_and(v in ('vegetarian', 'vegan', 'gluten free', 'dairy free', 'pescetarian')), true) from jsonb_array_elements_text(d->'diets') v)
    and (select coalesce(bool_and(v in ('milk', 'egg', 'gluten', 'peanuts', 'tree nuts', 'soya', 'sesame', 'mustard', 'fish', 'shellfish')), true) from jsonb_array_elements_text(d->'contains') v);
end $$;
create function public.fitx_recipe_save(p_id uuid, p_data text, p_everyone boolean, p_published boolean) returns void language plpgsql volatile security definer set search_path = '' as $$
declare me text := fitx.uid(); d jsonb; before fitx.recipes;
begin
  if me is null or not fitx.content_author() or not fitx.active_owner(me) then raise exception 'permission denied' using errcode = 'FX403'; end if;
  begin d := p_data::jsonb; exception when others then d := null; end;
  if length(coalesce(p_data, '')) > 40000 or fitx.recipe_ok(d) is not true then raise exception 'Something in this recipe is missing or too long.' using errcode = 'FX400'; end if;
  perform pg_advisory_xact_lock(hashtextextended('recipe:' || p_id, 7));
  select * into before from fitx.recipes where id = p_id;
  if before.id is not null and before.coach <> me and not fitx.full_admin() then raise exception 'permission denied' using errcode = 'FX403'; end if;
  if d->>'photo' <> '' and d->>'photo' is distinct from before.data->>'photo' and not fitx.own_photo(d->>'photo') then raise exception 'That photo can not be used here.' using errcode = 'FX400'; end if;
  if before.id is null and (select count(*) from fitx.recipes where coach = me) >= 200 then raise exception 'You have 200 recipes. Delete one you no longer use first.' using errcode = 'FX400'; end if;
  insert into fitx.recipes (id, coach, data, everyone, published) values (p_id, me, d, coalesce(p_everyone, false), coalesce(p_published, false))
    on conflict (id) do update set data = excluded.data, everyone = excluded.everyone, published = excluded.published, updated_at = now();
end $$;
create function public.fitx_recipe_remove(p_id uuid) returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if fitx.uid() is null or not fitx.content_author() then raise exception 'permission denied' using errcode = 'FX403'; end if;
  delete from fitx.recipes where id = p_id and (coach = fitx.uid() or fitx.full_admin());
end $$;
create function fitx.coaching_off() returns boolean language sql stable set search_path = '' as $$ select coalesce(fitx.get('siteSettings/access')->'features'->'library'->>'mode' = 'disabled', false) $$;
-- What this person may cook from: their own coaches' recipes, and the ones meant for everyone. With p_mine, what they wrote (an administrator sees all).
create function public.fitx_recipes(p_mine boolean default false) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me text := fitx.uid(); coaches text[]; pages boolean; whole boolean := fitx.full_admin();
begin
  if me is null then raise exception 'permission denied' using errcode = 'FX403'; end if;
  if p_mine then
    if not fitx.content_author() then raise exception 'permission denied' using errcode = 'FX403'; end if;
  else
    if not fitx.active_owner(me) then return '[]'; end if;
    select coalesce(array_agg(data->>'coachId'), '{}') into coaches from fitx.docs where parent = 'coachAssignments' and data->>'memberId' = me and data->>'status' = 'active';
    pages := fitx.feature('recipes'); if fitx.coaching_off() then coaches := '{}'; end if;
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'by', fitx.name_of(r.coach, 'A coach'), 'mine', r.coach = me, 'yours', r.coach = any(coalesce(coaches, '{}')), 'coach', case when r.coach = any(coalesce(coaches, '{}')) then r.coach end, 'everyone', r.everyone, 'published', r.published, 'data', r.data) order by r.created_at desc)
    from (select * from fitx.recipes r where case when p_mine then r.coach = me or whole
      else r.published and fitx.get('admins/' || r.coach)->>'role' in ('admin', 'coach') and (r.coach = any(coaches) or (r.everyone and pages)) end order by r.created_at desc limit 400) r), '[]');
end $$;

-- ---------------------------------------------------------------- closing up
alter table fitx.coach_codes enable row level security; alter table fitx.coach_tries enable row level security; alter table fitx.recipes enable row level security;
revoke all on fitx.coach_codes, fitx.coach_tries, fitx.recipes from public, anon, authenticated;
revoke all on function fitx.new_code(), fitx.is_coach(text), fitx.name_of(text, text), fitx.trail(text, jsonb), fitx.read_code(text), fitx.recipe_ok(jsonb), fitx.coaching_off() from public, anon, authenticated;
do $$ declare f text; begin
  for f in select p.oid::regprocedure::text from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'fitx\_coach\_%' or p.proname in ('fitx_recipe_save', 'fitx_recipe_remove', 'fitx_recipes')) loop
    execute 'revoke all on function ' || f || ' from public'; execute 'grant execute on function ' || f || ' to anon, authenticated'; end loop;
end $$;
create function fitx.erase_coaching() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from fitx.recipes where coach = new.uid; delete from fitx.coach_codes where coach = new.uid; delete from fitx.coach_tries where uid = new.uid;
  return new;
end $$;
revoke all on function fitx.erase_coaching() from public, anon, authenticated;
create trigger erase_coaching after insert or update on fitx.erased for each row execute function fitx.erase_coaching();

-- Coaches from different gyms share one library. Each can change only the plans they wrote; administrators can change any.
create function fitx.own_plan() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if fitx.role_in('{coach}') and old.data->>'createdBy' is distinct from fitx.uid() then raise exception 'permission denied' using errcode = 'FX403'; end if;
  return coalesce(new, old);
end $$;
revoke all on function fitx.own_plan() from public, anon, authenticated;
create trigger docs_own_plan before update or delete on fitx.docs for each row when (old.parent in ('library_workouts', 'library_mealPlans')) execute function fitx.own_plan();

-- Whoever has a coach gets what that coach shares, on every plan. Only switching the coach library off for everyone stops it.
create or replace function fitx.programme_response_valid(assignment text, programme text, d jsonb) returns boolean language plpgsql stable set search_path = '' as $$
declare p jsonb := fitx.get('coachAssignments/' || assignment || '/programmes/' || programme);
begin
  return fitx.member_assignment(assignment) and fitx.active_owner(fitx.uid())
    and p->>'status' = 'published' and not fitx.coaching_off()
    and fitx.feature(case when p->>'kind' = 'nutrition' then 'nutrition' else 'training' end)
    and fitx.only_keys(d, '{memberId,status,feedback,updatedAt}')
    and d->>'memberId' = fitx.uid() and d->>'status' in ('seen', 'completed')
    and fitx.is_text(d->'feedback', 0, 2000) and d->'updatedAt' = fitx.request_time();
end $$;
