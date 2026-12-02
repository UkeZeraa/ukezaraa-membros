-- ⚠️  NÃO RODE ESTE ARQUIVO NO SUPABASE.
-- Ele é só para um Postgres de teste no seu computador (psql). No Supabase ele
-- falha ou, pior, cria usuários e dados falsos no banco de verdade.

create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create publication supabase_realtime;
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
-- imita os privilégios padrão do Supabase
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
