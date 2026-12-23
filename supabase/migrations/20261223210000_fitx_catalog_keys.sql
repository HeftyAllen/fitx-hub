-- The recipe and exercise keys live in Supabase Vault, encrypted, as SPOONACULAR_KEY and RAPIDAPI_KEY.
-- Only the server function can read them: members and visitors cannot call this at all.
create function public.fitx_catalog_key(p_service text) returns text language sql stable security definer set search_path = '' as $$
  -- Spaces or quotes copied along with a key are ignored.
  select nullif(btrim(decrypted_secret, E' \t\r\n"'';'), '') from vault.decrypted_secrets
  where name = case p_service when 'recipes' then 'SPOONACULAR_KEY' when 'exercises' then 'RAPIDAPI_KEY' end limit 1
$$;
revoke all on function public.fitx_catalog_key(text) from public, anon, authenticated;
grant execute on function public.fitx_catalog_key(text) to service_role;
