-- Whoever has a coach also gets that coach's groups, on every plan, unless Community is switched off for everyone. Each group
-- still checks that the member belongs to it and that its coach is theirs.
create function fitx.coached() returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from fitx.docs where parent = 'coachAssignments' and data->>'memberId' = fitx.uid() and data->>'status' = 'active') $$;
revoke all on function fitx.coached() from public, anon, authenticated;
create or replace function fitx.feature(f text) returns boolean language sql stable set search_path = '' as $$
  select fitx.uid() is not null and (fitx.full_admin()
    or (fitx.single_feature(f) and (f not in ('recipes', 'mealPlanner', 'grocery', 'barcode') or fitx.single_feature('nutrition')))
    or (f = 'community' and coalesce(fitx.get('siteSettings/access')->'features'->'community'->>'mode', '') = 'premium' and fitx.coached()))
$$;
