-- The parts of Supabase the migrations rely on, for a plain local PostgreSQL.
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
create schema realtime;
create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language sql as
  $$ select pg_notify('realtime', topic) $$;

-- Supabase Vault, without the encryption.
create schema if not exists vault;
create table vault.decrypted_secrets (name text, decrypted_secret text);
