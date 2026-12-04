-- Simulación mínima de Supabase para probar db/esquema.sql en un PostgreSQL local.
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
create schema auth; create schema vault; create schema extensions;
create extension pgcrypto schema extensions;
create table auth.users (id uuid primary key, email text, created_at timestamptz default now(), last_sign_in_at timestamptz, banned_until timestamptz);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create view vault.decrypted_secrets as select 'clave_datos'::text as name, 'clave-de-prueba'::text as decrypted_secret
  union all select 'clave_cron', 'cron-de-prueba';
grant usage on schema auth, vault, extensions to anon, authenticated;
grant select on vault.decrypted_secrets to postgres;
alter database postgres set search_path = public, extensions;
