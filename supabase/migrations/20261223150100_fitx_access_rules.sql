-- Who can read and write what. This is firestore.rules, rule for rule, and tests/postgres/rules.test.ts runs the
-- same checks against it. An unknown answer (null) counts as "no" for writes and for any record that exists.

create function fitx.uid() returns text language sql stable set search_path = '' as $$
  select case when c->>'iss' = 'https://securetoken.google.com/' || (select value from fitx.config where key = 'firebase_project')
    then nullif(c->>'sub', '') end
  from (select nullif(current_setting('request.jwt.claims', true), '')::jsonb c) claims
$$;
create function fitx.get(p text) returns jsonb language sql stable set search_path = '' as
  $$ select data from fitx.docs where path = p $$;
create function fitx.has(p text) returns boolean language sql stable set search_path = '' as
  $$ select exists (select 1 from fitx.docs where path = p) $$;
-- The record as it will be once every write in the same save has been applied.
create function fitx.get_after(p text) returns jsonb language plpgsql stable set search_path = '' as $$
declare pending jsonb := nullif(current_setting('fitx.after', true), '')::jsonb;
begin
  if pending ? p then return nullif(pending->p, 'null'::jsonb); end if;
  return fitx.get(p);
end $$;
create function fitx.request_time() returns jsonb language sql stable set search_path = '' as $$ select fitx.ts(now()) $$;

create function fitx.role_in(roles text[]) returns boolean language sql stable set search_path = '' as
  $$ select coalesce(fitx.get('admins/' || fitx.uid())->>'role' = any(roles), false) $$;
create function fitx.full_admin() returns boolean language sql stable set search_path = '' as $$ select fitx.role_in('{admin}') $$;
create function fitx.moderator() returns boolean language sql stable set search_path = '' as $$ select fitx.role_in('{admin,moderator}') $$;
create function fitx.support() returns boolean language sql stable set search_path = '' as $$ select fitx.role_in('{admin,moderator,staff}') $$;
create function fitx.content_author() returns boolean language sql stable set search_path = '' as $$ select fitx.role_in('{admin,coach}') $$;
create function fitx.owner(u text) returns boolean language sql stable set search_path = '' as $$ select coalesce(fitx.uid() = u, false) $$;
create function fitx.active_owner(u text) returns boolean language sql stable set search_path = '' as
  $$ select fitx.owner(u) and coalesce(fitx.get('users/' || u)->'suspended', 'false') <> 'true'::jsonb $$;

-- ---------------------------------------------------------------- plans and features
create function fitx.trial_active(m jsonb) returns boolean language sql stable set search_path = '' as
  $$ select coalesce(fitx.micros(fitx.request_time()) < fitx.micros(m->'trialStartedAt') + 14 * 86400000000::bigint, false) $$;
create function fitx.membership_grants(feature text, required text) returns boolean language plpgsql stable set search_path = '' as $$
declare m jsonb := fitx.get('memberAccess/' || fitx.uid()); expiry jsonb := coalesce(m->'expiresAt', 'null');
begin
  if m is null then return false; end if;
  if required in ('plus', 'pro') and fitx.trial_active(m) then return true; end if;
  if expiry <> 'null'::jsonb and not coalesce(fitx.micros(expiry) > fitx.micros(fitx.request_time()), false) then return false; end if;
  return coalesce((required = 'pro' and m->>'plan' = 'pro')
    or (required = 'plus' and m->>'plan' in ('plus', 'pro'))
    or (jsonb_typeof(m->'features') = 'array' and m->'features' ? feature), false);
end $$;
create function fitx.single_feature(feature text) returns boolean language plpgsql stable set search_path = '' as $$
declare policy jsonb := fitx.get('siteSettings/access')->'features'->feature; mode text;
begin
  -- Community is opt-in; every other tool is free unless an admin says otherwise.
  if policy is null then return feature <> 'community'; end if;
  mode := coalesce(policy->>'mode', 'free');
  return mode = 'free' or (mode = 'premium' and fitx.membership_grants(feature, coalesce(policy->>'requiredPlan', 'plus')));
end $$;
create function fitx.feature(f text) returns boolean language sql stable set search_path = '' as $$
  select fitx.uid() is not null and (fitx.full_admin()
    or (fitx.single_feature(f) and (f not in ('recipes', 'mealPlanner', 'grocery', 'barcode') or fitx.single_feature('nutrition'))))
$$;
create function fitx.collection_enabled(c text) returns boolean language sql stable set search_path = '' as $$
  select case
    when c in ('workoutLogs', 'workoutPlans') then fitx.feature('training')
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

-- ---------------------------------------------------------------- coaching
create function fitx.assignment_access(id text) returns boolean language sql stable set search_path = '' as $$
  select fitx.full_admin() or (fitx.role_in('{coach}') and coalesce(fitx.get('coachAssignments/' || id)->>'coachId' = fitx.uid(), false)) $$;
create function fitx.member_assignment(id text) returns boolean language sql stable set search_path = '' as $$
  select coalesce(a->>'memberId' = fitx.uid() and a->>'status' = 'active', false) from (select fitx.get('coachAssignments/' || id) a) x $$;
create function fitx.assignment_active(id text) returns boolean language sql stable set search_path = '' as $$
  select coalesce(fitx.get('coachAssignments/' || id)->>'status' = 'active', false) $$;
create function fitx.assignment_valid(d jsonb) returns boolean language sql stable set search_path = '' as $$
  select fitx.is_text(d->'coachId') and fitx.is_text(d->'memberId') and fitx.is_text(d->'memberName') and fitx.is_text(d->'goal')
    and d->>'status' in ('active', 'archived')
    and coalesce(fitx.get('admins/' || (d->>'coachId'))->>'role' = 'coach', false) and fitx.has('users/' || (d->>'memberId')) $$;
create function fitx.link_ok(v jsonb) returns boolean language sql immutable set search_path = '' as $$
  select fitx.is_text(v, 0, 1000) and (v #>> '{}' = '' or v #>> '{}' ~ '^https://[^ ]+$') $$;
-- Shared by coaching programmes and community activities.
create function fitx.session_valid(d jsonb, kinds text[], no_exercises text[]) returns boolean language sql stable set search_path = '' as $$
  select fitx.is_text(d->'title', 1, 120) and fitx.is_text(d->'kind') and d->>'kind' = any(kinds)
    and fitx.is_text(d->'details', 1, 10000) and fitx.is_list(d->'exercises', 20)
    and (d->>'kind' <> 'workout' or jsonb_array_length(d->'exercises') > 0)
    and (not (d->>'kind' = any(no_exercises)) or jsonb_array_length(d->'exercises') = 0)
    and fitx.is_int(d->'durationMinutes', 5, 180)
    and fitx.is_text(d->'startsAt', 0, 40) and (d->>'kind' <> 'class' or d->>'startsAt' <> '')
    and fitx.link_ok(d->'meetingUrl') $$;
create function fitx.programme_valid(d jsonb) returns boolean language sql stable set search_path = '' as $$
  select fitx.only_keys(d, '{title,kind,details,exercises,durationMinutes,startsAt,meetingUrl,status,createdBy,createdAt,updatedAt}')
    and fitx.session_valid(d, '{workout,class,nutrition}', '{nutrition}')
    and d->>'createdBy' = fitx.uid() and d->'createdAt' = fitx.request_time() and d->'updatedAt' = fitx.request_time() and d->>'status' = 'published' $$;
create function fitx.programme_response_valid(assignment text, programme text, d jsonb) returns boolean language plpgsql stable set search_path = '' as $$
declare p jsonb := fitx.get('coachAssignments/' || assignment || '/programmes/' || programme);
begin
  return fitx.member_assignment(assignment) and fitx.active_owner(fitx.uid())
    and p->>'status' = 'published' and fitx.feature('library')
    and fitx.feature(case when p->>'kind' = 'nutrition' then 'nutrition' else 'training' end)
    and fitx.only_keys(d, '{memberId,status,feedback,updatedAt}')
    and d->>'memberId' = fitx.uid() and d->>'status' in ('seen', 'completed')
    and fitx.is_text(d->'feedback', 0, 2000) and d->'updatedAt' = fitx.request_time();
end $$;

-- ---------------------------------------------------------------- community
create function fitx.group_doc(g text) returns jsonb language sql stable set search_path = '' as $$ select fitx.get('communityGroups/' || g) $$;
create function fitx.group_manager(g text) returns boolean language sql stable set search_path = '' as $$
  select fitx.full_admin() or (fitx.role_in('{coach}') and coalesce(fitx.group_doc(g)->>'coachId' = fitx.uid(), false)) $$;
create function fitx.group_manager_after(g text) returns boolean language sql stable set search_path = '' as $$
  select fitx.full_admin() or (fitx.role_in('{coach}') and coalesce(fitx.get_after('communityGroups/' || g)->>'coachId' = fitx.uid(), false)) $$;
create function fitx.group_active(g text) returns boolean language sql stable set search_path = '' as $$
  select coalesce(fitx.group_doc(g)->>'status' = 'active', false) $$;
create function fitx.assigned_member(g text) returns boolean language plpgsql stable set search_path = '' as $$
declare m jsonb := fitx.get('communityGroups/' || g || '/members/' || fitx.uid()); a jsonb;
begin
  if not coalesce(m->>'uid' = fitx.uid() and m->>'role' = 'member' and m->>'status' = 'active', false) then return false; end if;
  a := fitx.get('coachAssignments/' || (m->>'assignmentId'));
  return coalesce(a->>'memberId' = fitx.uid() and a->>'status' = 'active' and a->>'coachId' = fitx.group_doc(g)->>'coachId', false);
end $$;
create function fitx.group_viewer(g text) returns boolean language sql stable set search_path = '' as $$
  select fitx.uid() is not null and (fitx.moderator() or fitx.group_manager(g)
    or (fitx.feature('community') and fitx.active_owner(fitx.uid()) and fitx.group_active(g) and fitx.assigned_member(g))) $$;
create function fitx.group_writer(g text) returns boolean language sql stable set search_path = '' as $$ select fitx.group_viewer(g) and fitx.group_active(g) $$;
create function fitx.member_mirror(g text, u text, d jsonb) returns boolean language sql stable set search_path = '' as $$
  select coalesce(m->>'uid' = u and m->>'groupId' = g and m->'status' = d->'status' and m->'joinedAt' = d->'joinedAt', false)
  from (select fitx.get_after('communityMemberships/' || u || '/groups/' || g) m) x $$;
create function fitx.enrolment_valid(g text, u text, d jsonb) returns boolean language plpgsql stable set search_path = '' as $$
declare grp jsonb := fitx.get_after('communityGroups/' || g); a jsonb;
begin
  if not coalesce(fitx.only_keys(d, '{uid,name,role,assignmentId,status,joinedAt,lastReadAt,typingUntil}')
    and d->>'uid' = u and fitx.is_text(d->'name', 1, 80) and d->>'status' in ('active', 'removed')
    and fitx.is_ts(d->'joinedAt') and fitx.is_text(d->'assignmentId') and fitx.member_mirror(g, u, d), false) then return false; end if;
  if d->>'role' = 'coach' then return u = grp->>'coachId' and d->>'assignmentId' = ''; end if;
  a := fitx.get('coachAssignments/' || (d->>'assignmentId'));
  return d->>'role' = 'member' and d->>'assignmentId' <> '' and a->>'coachId' = grp->>'coachId' and a->>'memberId' = u
    and a->>'status' = 'active' and d->'name' = a->'memberName';
end $$;
create function fitx.group_fields_valid(d jsonb) returns boolean language sql stable set search_path = '' as $$
  select fitx.only_keys(d, '{name,description,tone,coachId,status,createdBy,createdAt,updatedAt,lastMessageAt}')
    and fitx.is_text(d->'name', 2, 80) and fitx.is_text(d->'description', 0, 500)
    and d->>'tone' in ('mint', 'blue', 'violet', 'amber') and d->>'status' in ('active', 'archived')
    and fitx.is_text(d->'coachId') and fitx.is_text(d->'createdBy') and fitx.is_ts(d->'createdAt')
    and (not d ? 'lastMessageAt' or fitx.is_ts(d->'lastMessageAt')) and d->'updatedAt' = fitx.request_time() $$;
create function fitx.message_valid(g text, d jsonb) returns boolean language plpgsql stable set search_path = '' as $$
declare name jsonb := fitx.get('communityGroups/' || g || '/members/' || fitx.uid())->'name';
begin
  return fitx.only_keys(d, '{senderId,senderName,senderRole,text,replyTo,reactions,status,createdAt}')
    and d->>'senderId' = fitx.uid() and fitx.is_text(d->'senderName', 1, 80) and fitx.is_text(d->'text', 1, 3000)
    and fitx.is_text(d->'replyTo', 0, 128)
    and (d->>'replyTo' = '' or (d->>'replyTo' !~ '/' and fitx.has('communityGroups/' || g || '/messages/' || (d->>'replyTo'))))
    and d->'reactions' = '{}'::jsonb and d->>'status' = 'visible' and d->'createdAt' = fitx.request_time()
    and ((d->>'senderRole' = 'admin' and fitx.full_admin())
      or (d->>'senderRole' = 'moderator' and fitx.role_in('{moderator}'))
      or (d->>'senderRole' = 'coach' and fitx.role_in('{coach}') and fitx.group_manager(g) and d->'senderName' = name)
      or (d->>'senderRole' = 'member' and fitx.assigned_member(g) and d->'senderName' = name));
end $$;
create function fitx.message_edit(o jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $$
  select o->>'senderId' = fitx.uid() and o->>'status' = 'visible'
    and fitx.micros(fitx.request_time()) <= fitx.micros(o->'createdAt') + 900000000
    and fitx.changed(o, d) <@ '{text,editedAt}' and fitx.is_text(d->'text', 1, 3000) and d->'editedAt' = fitx.request_time() $$;
create function fitx.message_reaction(o jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $$
  select o->>'status' = 'visible' and fitx.changed(o, d) <@ '{reactions}' and fitx.is_map(d->'reactions')
    and fitx.changed(o->'reactions', d->'reactions') <@ array[fitx.uid()]
    and (not (d->'reactions') ? fitx.uid() or d->'reactions'->>fitx.uid() in ('👍', '❤️', '😂', '🔥', '💪', '🎉', '👏', '😮')) $$;
create function fitx.message_removal(g text, o jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $$
  select (o->>'senderId' = fitx.uid() or fitx.group_manager(g) or fitx.moderator())
    and fitx.changed(o, d) <@ '{status,text,reactions,removedAt,removedBy}'
    and d->>'status' = 'removed' and d->>'text' = '' and d->'reactions' = '{}'::jsonb
    and d->>'removedBy' = fitx.uid() and d->'removedAt' = fitx.request_time() $$;
create function fitx.activity_fields_valid(d jsonb) returns boolean language sql stable set search_path = '' as $$
  select fitx.only_keys(d, '{title,kind,details,exercises,durationMinutes,startsAt,meetingUrl,status,createdBy,createdAt,updatedAt,updatedBy}')
    and fitx.session_valid(d, '{workout,class,nutrition,challenge,announcement}', '{nutrition,challenge,announcement}')
    and d->>'status' in ('draft', 'published', 'withdrawn') and fitx.is_text(d->'createdBy') and fitx.is_ts(d->'createdAt')
    and d->>'updatedBy' = fitx.uid() and d->'updatedAt' = fitx.request_time() $$;
create function fitx.activity_response_valid(g text, response text, d jsonb) returns boolean language plpgsql stable set search_path = '' as $$
declare a jsonb; m jsonb; kind text;
begin
  if not coalesce(fitx.only_keys(d, '{activityId,userId,name,status,feedback,updatedAt}') and fitx.is_text(d->'activityId', 1), false) then return false; end if;
  a := fitx.get('communityGroups/' || g || '/activities/' || (d->>'activityId'));
  m := fitx.get('communityGroups/' || g || '/members/' || fitx.uid());
  kind := a->>'kind';
  return response = (d->>'activityId') || '_' || fitx.uid() and d->>'userId' = fitx.uid()
    and m->>'status' = 'active' and d->'name' = m->'name' and a->>'status' = 'published'
    and (fitx.group_manager(g) or kind = 'announcement' or case kind when 'nutrition' then fitx.feature('nutrition')
      when 'challenge' then fitx.feature('records') or fitx.feature('rewards') else fitx.feature('training') end)
    and case kind when 'class' then d->>'status' in ('going', 'not_going', 'completed') when 'challenge' then d->>'status' in ('joined', 'completed')
      when 'announcement' then d->>'status' = 'seen' else d->>'status' in ('seen', 'completed') end
    and fitx.is_text(d->'feedback', 0, 2000) and d->'updatedAt' = fitx.request_time();
end $$;

-- ---------------------------------------------------------------- reads
-- d is null when a whole collection is being listed and nothing matched. Only a definite "no" is refused then.
create function fitx.can_read(p text[], d jsonb, listing boolean) returns boolean language plpgsql stable set search_path = '' as $$
declare n int := array_length(p, 1); me text := fitx.uid();
begin
  case p[1]
  when 'siteSettings', 'featureFlags' then return n = 2;
  when 'users' then
    if n = 2 then return fitx.owner(p[2]) or fitx.role_in('{admin,moderator,readonly}'); end if;
    return n % 2 = 0 and (fitx.owner(p[2]) or fitx.full_admin()) and (n = 4 or p[3] not in ('profile', 'adminInvites'));
  when 'admins' then return n = 2 and (fitx.owner(p[2]) or fitx.role_in('{admin,moderator}'));
  when 'library_workouts' then return n = 2 and (fitx.content_author() or (fitx.feature('library') and fitx.feature('training')));
  when 'library_mealPlans' then return n = 2 and (fitx.content_author() or (fitx.feature('library') and fitx.feature('mealPlanner')));
  when 'activityLogs' then return n = 2 and fitx.role_in('{admin,moderator,readonly}');
  when 'announcements' then return n = 2 and me is not null;
  when 'supportTickets' then
    if me is null then return false; end if;
    if n = 2 then return fitx.support() or (d->>'userId' = me); end if;
    return n = 4 and p[3] = 'messages' and (fitx.support() or coalesce(fitx.get('supportTickets/' || p[2])->>'userId' = me, false));
  when 'coachAssignments' then
    if me is null then return false; end if;
    if n = 2 then return fitx.full_admin() or (fitx.role_in('{coach}') and d->>'coachId' = me) or (d->>'memberId' = me and d->>'status' = 'active'); end if;
    if n <> 4 then return false; end if;
    return case p[3] when 'checkIns' then fitx.assignment_access(p[2])
      when 'programmes' then fitx.assignment_access(p[2]) or (fitx.member_assignment(p[2]) and d->>'status' = 'published')
      when 'responses' then fitx.assignment_access(p[2]) or fitx.member_assignment(p[2]) else false end;
  when 'settingsHistory' then return n = 2 and fitx.full_admin();
  when 'memberAccess' then return n = 2 and (fitx.owner(p[2]) or fitx.full_admin());
  when 'communityGroups' then
    if me is null then return false; end if;
    if n = 2 then return fitx.moderator() or (fitx.role_in('{coach}') and d->>'coachId' = me)
      or (not listing and fitx.feature('community') and fitx.active_owner(me) and fitx.assigned_member(p[2])); end if;
    if n <> 4 then return false; end if;
    return case p[3] when 'members' then (not listing and fitx.owner(p[4])) or fitx.group_viewer(p[2])
      when 'messages' then fitx.group_viewer(p[2]) when 'activities' then fitx.group_viewer(p[2]) when 'responses' then fitx.group_viewer(p[2])
      when 'reports' then fitx.moderator() else false end;
  when 'communityMemberships' then return n = 4 and p[3] = 'groups' and (fitx.owner(p[2]) or fitx.full_admin());
  else return false;
  end case;
end $$;

-- ---------------------------------------------------------------- writes
-- op is create, update or delete. o is the record before, d the record after.
create function fitx.can_write(op text, p text[], o jsonb, d jsonb) returns boolean language plpgsql stable set search_path = '' as $$
declare
  n int := array_length(p, 1); me text := fitx.uid(); changes text[]; t jsonb := fitx.request_time();
  roles constant text[] := '{admin,moderator,staff,coach,readonly}'; own boolean; invite jsonb;
begin
  if me is null then return false; end if;
  changes := case when op = 'update' then fitx.changed(o, d) else '{}' end;
  case p[1]
  when 'users' then
    own := fitx.owner(p[2]);
    if n = 2 or (n = 4 and p[3] = 'profile') then
      if fitx.full_admin() then return true; end if;
      if op = 'delete' then return n = 4 and fitx.active_owner(p[2]); end if;
      if op = 'create' then
        return ((case when n = 2 then own else fitx.active_owner(p[2]) end) and not d ?| '{role,suspended}')
          or (n = 4 and fitx.moderator() and fitx.has('users/' || p[2]) and not fitx.has('admins/' || p[2])
            and fitx.only_keys(d, '{suspended}') and jsonb_typeof(d->'suspended') = 'boolean');
      end if;
      return (fitx.active_owner(p[2]) and not changes && '{role,suspended}')
        or (fitx.moderator() and not fitx.has('admins/' || p[2]) and changes <@ '{suspended}' and jsonb_typeof(d->'suspended') = 'boolean');
    end if;
    if p[3] = 'adminInvites' then
      if n <> 4 then return false; end if;
      if op = 'delete' then return own or fitx.full_admin(); end if;
      return fitx.full_admin() and d->>'role' = any(roles);
    end if;
    if n < 4 or n % 2 <> 0 or p[3] = 'profile' then return false; end if;
    return fitx.full_admin() or (fitx.active_owner(p[2]) and (op = 'delete' or fitx.collection_enabled(p[3])));
  when 'admins' then
    if n <> 2 then return false; end if;
    if op = 'delete' then return fitx.full_admin(); end if;
    if not coalesce(d->>'role' = any(roles), false) then return false; end if;
    if fitx.full_admin() then return true; end if;
    if op <> 'create' or not fitx.owner(p[2]) or not fitx.only_keys(d, '{role,grantedAt,grantedFromInvite}') or not d ?& '{role,grantedAt,grantedFromInvite}'
      or not fitx.is_text(d->'grantedFromInvite', 1) or d->'grantedAt' <> t then return false; end if;
    invite := fitx.get('users/' || p[2] || '/adminInvites/' || (d->>'grantedFromInvite'));
    return invite->'role' = d->'role' and fitx.get_after('users/' || p[2] || '/adminInvites/' || (d->>'grantedFromInvite')) is null;
  when 'library_workouts', 'library_mealPlans' then return n = 2 and fitx.content_author();
  when 'activityLogs' then
    if n <> 2 then return false; end if;
    if op = 'create' then return d->>'userId' = me and d ?& '{userId,action,createdAt}'; end if;
    return fitx.full_admin();
  when 'announcements', 'siteSettings', 'featureFlags' then return n = 2 and fitx.full_admin();
  when 'supportTickets' then
    if n = 2 then
      if op = 'create' then return d->>'userId' = me; end if;
      if op = 'delete' then return fitx.full_admin(); end if;
      return (o->>'userId' = me or fitx.support()) and d->'userId' = o->'userId';
    end if;
    if n <> 4 or p[3] <> 'messages' then return false; end if;
    if op <> 'create' then return fitx.full_admin(); end if;
    own := coalesce(fitx.get('supportTickets/' || p[2])->>'userId' = me, false);
    return fitx.has('supportTickets/' || p[2]) and (own or fitx.support()) and d->>'authorId' = me and fitx.is_text(d->'body')
      and (d->>'body' <> '' or (fitx.is_text(d->'attachmentURL') and d->>'attachmentURL' ~ '^https://[^ ]+$'))
      and ((d->>'authorRole' = 'admin' and fitx.support()) or (d->>'authorRole' = 'user' and own));
  when 'coachAssignments' then
    if n = 2 then
      return fitx.full_admin() and (op = 'delete' or fitx.assignment_valid(d)
        or (op = 'update' and changes <@ '{status}' and d->>'status' = 'archived'));
    end if;
    if n <> 4 then return false; end if;
    if p[3] = 'checkIns' then
      if op <> 'create' then return fitx.full_admin(); end if;
      return fitx.assignment_access(p[2]) and fitx.assignment_active(p[2]) and fitx.only_keys(d, '{coachId,body,nextDate,createdAt}')
        and d->>'coachId' = me and d->'createdAt' = t and fitx.is_text(d->'body', 1, 4000);
    elsif p[3] = 'programmes' then
      if op = 'delete' then return fitx.full_admin(); end if;
      if not (fitx.assignment_access(p[2]) and fitx.assignment_active(p[2])) then return false; end if;
      if op = 'create' then return fitx.programme_valid(d); end if;
      return changes <@ '{status,updatedAt}' and d->>'status' in ('published', 'withdrawn') and d->'updatedAt' = t;
    elsif p[3] = 'responses' then
      if op = 'delete' then return fitx.full_admin(); end if;
      return fitx.programme_response_valid(p[2], p[4], d);
    end if;
    return false;
  when 'settingsHistory' then
    if n <> 2 or op = 'update' then return false; end if;
    return fitx.full_admin() and (op = 'delete' or (d->>'kind' in ('branding', 'access') and fitx.is_map(d->'settings') and d->>'updatedBy' = me));
  when 'memberAccess' then
    if n <> 2 then return false; end if;
    if op = 'delete' then return fitx.full_admin(); end if;
    if not coalesce(fitx.only_keys(d, '{plan,features,expiresAt,trialStartedAt,updatedAt,updatedBy}') and d->>'updatedBy' = me and d->'updatedAt' = t, false) then return false; end if;
    -- Create only: a member can start their trial once and can never restart or extend it.
    if op = 'create' and fitx.active_owner(p[2]) and d->>'plan' = 'free' and d->'features' = '[]'::jsonb
      and d->'expiresAt' = 'null'::jsonb and d->'trialStartedAt' = t then return true; end if;
    return fitx.full_admin() and (coalesce(d->'trialStartedAt', 'null') = 'null'::jsonb or fitx.is_ts(d->'trialStartedAt'))
      and d->>'plan' in ('free', 'plus', 'pro') and fitx.is_list(d->'features')
      and d->'features' <@ '["training","nutrition","recipes","mealPlanner","barcode","grocery","progress","records","calendar","rewards","library","community"]'::jsonb
      and (d->'expiresAt' = 'null'::jsonb or fitx.is_ts(d->'expiresAt'));
  when 'communityGroups' then
    if n = 2 then
      if op = 'delete' then return fitx.full_admin(); end if;
      if op = 'create' then
        return fitx.content_author() and fitx.group_fields_valid(d) and d->>'createdBy' = me and d->'createdAt' = t and d->>'status' = 'active'
          and (fitx.full_admin() or d->>'coachId' = me) and fitx.get('admins/' || (d->>'coachId'))->>'role' = 'coach';
      end if;
      return (fitx.group_manager(p[2]) and fitx.group_fields_valid(d) and changes <@ '{name,description,tone,status,updatedAt}')
        or (fitx.group_writer(p[2]) and changes <@ '{lastMessageAt}' and d->'lastMessageAt' = t);
    end if;
    if n <> 4 then return false; end if;
    if p[3] = 'members' then
      if op = 'delete' then return false; end if;
      if op = 'create' then return fitx.group_manager_after(p[2]) and fitx.enrolment_valid(p[2], p[4], d); end if;
      return (fitx.group_manager(p[2]) and fitx.enrolment_valid(p[2], p[4], d))
        or (fitx.moderator() and o->>'role' = 'member' and changes <@ '{status}' and d->>'status' = 'removed' and fitx.member_mirror(p[2], p[4], d))
        or (fitx.owner(p[4]) and o->>'status' = 'active' and fitx.group_writer(p[2]) and changes <@ '{lastReadAt,typingUntil}'
          and (not 'lastReadAt' = any(changes) or d->'lastReadAt' = t)
          and (not 'typingUntil' = any(changes) or fitx.micros(d->'typingUntil') <= fitx.micros(t) + 15000000));
    elsif p[3] = 'messages' then
      if op = 'delete' then return fitx.full_admin(); end if;
      if op = 'create' then return fitx.group_writer(p[2]) and fitx.message_valid(p[2], d); end if;
      return (fitx.group_writer(p[2]) and (fitx.message_edit(o, d) or fitx.message_reaction(o, d))) or (fitx.group_viewer(p[2]) and fitx.message_removal(p[2], o, d));
    elsif p[3] = 'activities' then
      if op = 'delete' then return fitx.full_admin(); end if;
      if not (fitx.group_writer(p[2]) and coalesce(fitx.activity_fields_valid(d), false)) then return false; end if;
      own := fitx.assigned_member(p[2]) and fitx.feature('training') and d->>'kind' = 'workout' and d->>'status' = 'draft';
      if op = 'create' then return d->>'createdBy' = me and d->'createdAt' = t and ((fitx.group_manager(p[2]) and d->>'status' = 'published') or own); end if;
      return changes <@ '{title,details,exercises,durationMinutes,startsAt,meetingUrl,status,updatedAt,updatedBy}'
        and (fitx.group_manager(p[2]) or (own and o->>'kind' = 'workout' and o->>'status' = 'draft'));
    elsif p[3] = 'responses' then
      if op = 'delete' then return fitx.full_admin(); end if;
      return fitx.group_writer(p[2]) and fitx.activity_response_valid(p[2], p[4], d);
    elsif p[3] = 'reports' then
      if op = 'delete' then return fitx.full_admin(); end if;
      if op = 'create' then
        return fitx.group_writer(p[2]) and fitx.only_keys(d, '{messageId,reporterId,reason,status,createdAt}') and d->>'reporterId' = me
          and d->>'status' = 'open' and fitx.is_text(d->'reason', 1, 300) and d->'createdAt' = t and fitx.is_text(d->'messageId')
          and fitx.has('communityGroups/' || p[2] || '/messages/' || (d->>'messageId'));
      end if;
      return fitx.moderator() and changes <@ '{status,resolvedBy,resolvedAt}' and d->>'status' = 'resolved' and d->>'resolvedBy' = me and d->'resolvedAt' = t;
    end if;
    return false;
  when 'communityMemberships' then
    if n <> 4 or p[3] <> 'groups' or op = 'delete' then return false; end if;
    invite := fitx.get_after('communityGroups/' || p[4] || '/members/' || p[2]);
    return fitx.only_keys(d, '{groupId,uid,status,joinedAt}') and d->>'groupId' = p[4] and d->>'uid' = p[2]
      and d->>'status' in ('active', 'removed') and d->'status' = invite->'status' and invite->>'uid' = p[2] and d->'joinedAt' = invite->'joinedAt'
      and (fitx.group_manager_after(p[4]) or (fitx.moderator() and invite->>'role' = 'member' and d->>'status' = 'removed'));
  else return false;
  end case;
end $$;
