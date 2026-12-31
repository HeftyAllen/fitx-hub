-- Progress photos and measurements can now be sold apart from weight tracking ("body"). Without it someone still sees and
-- deletes what they saved before, and can't add more. No setting for it means it's open, like every other feature.
-- The other new ones (plans, ready, guided, history) only change what the app shows, so an administrator just needs to be able to give them.
do $$
declare rule text := pg_get_functiondef('fitx.can_write(text, text[], jsonb, jsonb)'::regprocedure); was text;
begin
  was := '(op = ''delete'' or fitx.collection_enabled(p[3]))';
  if position(was in rule) = 0 or position('"community","running"]' in rule) = 0 then raise exception 'the write rule has changed; update it by hand'; end if;
  rule := replace(rule, was, '(op = ''delete'' or (fitx.collection_enabled(p[3]) and (p[3] not in (''measurements'', ''progressPhotos'') or fitx.feature(''body''))))');
  execute replace(rule, '"community","running"]', '"community","running","plans","ready","guided","body","history"]');
end $$;
